'use client'

import { useEffect, useMemo, useState } from 'react'
import { signOut } from 'firebase/auth'
import {
  Activity,
  BellRing,
  CheckCircle2,
  CloudRain,
  Gauge,
  History,
  Languages,
  LogOut,
  MapPin,
  Phone,
  PhoneCall,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Thermometer,
  UserCheck,
  Wind,
  X,
} from 'lucide-react'
import { CallDoc, CampaignDoc, LiveHazards, SupportedLang, UserProfile } from '@/lib/types'
import { LANGUAGES } from '@/lib/i18n'
import { getFirebaseAuth } from '@/lib/firebase'
import {
  normalizeCityKey,
  subscribeActiveCampaignForCity,
  subscribeCampaignCalls,
  subscribeCitizenCallHistory,
  updateUserProfile,
} from '@/lib/db'
import { CityPicker, SelectedCity } from './CityPicker'
import { HazardBadge, LiveWaveform, StatusPill } from './HazardBadge'
import { LeafletZoneMap } from './LeafletZoneMap'
import { VoiceCallModal } from './VoiceCallModal'

const OPTIONAL_TAGS = [
  { id: 'elderly', label: 'Older adult (65+)' },
  { id: 'living_alone', label: 'Living alone' },
  { id: 'wheelchair', label: 'Wheelchair / mobility help' },
]

function aqiBadge(aqi: number): { text: string; cls: string } {
  if (aqi <= 50) return { text: 'Good', cls: 'bg-emerald-50 text-emerald-700' }
  if (aqi <= 100) return { text: 'Moderate', cls: 'bg-amber-50 text-amber-800' }
  if (aqi <= 150) return { text: 'Sensitive', cls: 'bg-orange-50 text-orange-700' }
  return { text: 'Unhealthy', cls: 'bg-rose-50 text-rose-700' }
}

export function CitizenDashboard({
  profile,
  onProfileUpdated,
}: {
  profile: UserProfile
  onProfileUpdated: (next: UserProfile) => void
}) {
  const [hazards, setHazards] = useState<LiveHazards | null>(null)
  const [loadingHz, setLoadingHz] = useState(false)
  const [activeCampaign, setActiveCampaign] = useState<CampaignDoc | null>(null)
  const [activeCall, setActiveCall] = useState<CallDoc | null>(null)
  const [previewCall, setPreviewCall] = useState<CallDoc | null>(null)
  const [history, setHistory] = useState<CallDoc[]>([])
  const [dismissedCallKey, setDismissedCallKey] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [launchingTest, setLaunchingTest] = useState(false)

  // Settings modal state
  const [name, setName] = useState(profile.name)
  const [phone, setPhone] = useState(profile.phone || '')
  const [language, setLanguage] = useState<SupportedLang>(profile.language || 'en')
  const [tags, setTags] = useState<string[]>(profile.tags || [])
  const [emergencyContact, setEmergencyContact] = useState(profile.emergencyContact || '')
  const [selectedCity, setSelectedCity] = useState<SelectedCity>({
    cityDisplay: profile.cityDisplay,
    shortName: profile.cityDisplay.split(',')[0],
    lat: profile.lat,
    lon: profile.lon,
    emergencyNumber: profile.emergencyNumber,
  })
  const [saving, setSaving] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)

  const fetchHazards = async (lat: number, lon: number) => {
    setLoadingHz(true)
    try {
      const res = await fetch(`/api/hazards/live?lat=${lat}&lon=${lon}`)
      if (res.ok) setHazards(await res.json())
    } finally {
      setLoadingHz(false)
    }
  }

  useEffect(() => {
    fetchHazards(profile.lat, profile.lon)
  }, [profile.lat, profile.lon])

  useEffect(() => {
    return subscribeActiveCampaignForCity(profile.city, setActiveCampaign)
  }, [profile.city])

  useEffect(() => {
    if (!activeCampaign) {
      setActiveCall(null)
      return
    }
    return subscribeCampaignCalls(activeCampaign.id, (calls) => {
      setActiveCall(calls.find((c) => c.citizenUid === profile.uid) || null)
    })
  }, [activeCampaign, profile.uid])

  useEffect(() => {
    return subscribeCitizenCallHistory(profile.uid, profile.city, setHistory)
  }, [profile.uid, profile.city])

  const callKey = useMemo(
    () => (activeCall ? `${activeCall.campaignId}_${activeCall.citizenUid}` : null),
    [activeCall]
  )
  const showRealCallModal = Boolean(activeCall && activeCall.status === 'calling' && callKey !== dismissedCallKey)

  const toggleTag = (id: string) => {
    setTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))
  }

  const handleTestAiCall = async () => {
    setLaunchingTest(true)
    try {
      const lang = profile.language || 'en'
      let opening = 'This is LifelineX Safety Check-In. This is a live voice test call. Are you safe right now?'
      try {
        const res = await fetch(`/api/ai/opening?hazard=flood&language=${lang}`)
        if (res.ok) {
          const j = await res.json()
          opening = j.opening_prompt || opening
        }
      } catch {
        // keep fallback
      }
      const now = new Date().toISOString()
      setPreviewCall({
        id: 'preview',
        campaignId: 'preview',
        citizenUid: profile.uid,
        name: profile.name,
        phone: profile.phone,
        language: lang,
        tags: profile.tags || [],
        addressNote: profile.cityDisplay,
        city: profile.city,
        lat: profile.lat,
        lon: profile.lon,
        distanceKm: 0,
        bearing: 'N',
        isDemo: true,
        hazard: hazards?.dominant_hazard || 'flood',
        status: 'calling',
        openingPrompt: opening,
        history: [{ role: 'ai', text: opening, timestamp: now }],
        englishTranslation: null,
        triage: null,
        aiProvider: null,
        aiModel: null,
        dspMetrics: null,
        priorityScore: 50,
        updatedAt: now,
      })
    } finally {
      setLaunchingTest(false)
    }
  }

  const handleSaveSettings = async () => {
    setSaving(true)
    setSavedNotice(false)
    try {
      const patch: Partial<UserProfile> = {
        name: name.trim() || profile.name,
        phone: phone.trim(),
        language,
        tags,
        emergencyContact: emergencyContact.trim(),
        city: normalizeCityKey(selectedCity.cityDisplay),
        cityDisplay: selectedCity.cityDisplay,
        lat: selectedCity.lat,
        lon: selectedCity.lon,
        emergencyNumber: selectedCity.emergencyNumber,
      }
      await updateUserProfile(profile.uid, patch)
      onProfileUpdated({ ...profile, ...patch, updatedAt: new Date().toISOString() })
      setSavedNotice(true)
      setTimeout(() => {
        setSavedNotice(false)
        setShowSettings(false)
      }, 900)
    } finally {
      setSaving(false)
    }
  }

  const firstName = (profile.name || 'there').split(' ')[0]
  const langLabel = LANGUAGES.find((l) => l.code === profile.language)?.label || 'English'

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-5 py-6 sm:px-8">
      {/* Header */}
      <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-rose-500 to-rose-700 text-white shadow-md shadow-rose-600/20">
            <PhoneCall className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">Hi, {firstName}</h1>
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <MapPin className="h-3.5 w-3.5 text-rose-500" />
              {profile.cityDisplay}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={launchingTest}
            onClick={handleTestAiCall}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5 text-rose-400" /> Test AI Voice Call
          </button>
          <a
            href={`tel:${profile.emergencyNumber || '112'}`}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700"
          >
            <Phone className="h-3.5 w-3.5" /> Call {profile.emergencyNumber || '112'}
          </a>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs ring-1 ring-slate-200 transition hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5" /> Settings
          </button>
          <button
            type="button"
            onClick={() => signOut(getFirebaseAuth())}
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-white text-slate-500 shadow-xs ring-1 ring-slate-200 transition hover:text-rose-600"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Hero Safety Banner */}
      {activeCampaign ? (
        <section className="anim-rise mb-7 overflow-hidden rounded-3xl bg-gradient-to-br from-rose-600 via-rose-600 to-orange-600 p-7 text-white shadow-xl shadow-rose-600/20 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <span className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15">
                <BellRing className="h-7 w-7 text-white" />
                <span className="anim-pulse-soft absolute inset-0 rounded-2xl bg-white/25" />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-rose-100">Active Emergency Alert</p>
                <h2 className="mt-1 text-2xl font-extrabold sm:text-3xl">
                  Safety check-in active in {activeCampaign.cityDisplay}
                </h2>
                {activeCampaign.customReason && (
                  <p className="mt-2 inline-block rounded-xl bg-white/15 px-3.5 py-1.5 text-sm font-semibold text-white">
                    Reason: {activeCampaign.customReason}
                  </p>
                )}
                <p className="mt-2 text-sm text-rose-100">
                  Launched by {activeCampaign.triggeredBy} · Radius: {activeCampaign.radiusKm} km
                </p>
              </div>
            </div>
            {activeCall && activeCall.status === 'calling' && (
              <button
                type="button"
                onClick={() => setDismissedCallKey(null)}
                className="cursor-pointer rounded-2xl bg-white px-6 py-3.5 text-sm font-extrabold text-rose-700 shadow-lg transition hover:bg-rose-50"
              >
                Answer AI Call Now
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="soft-card anim-rise mb-7 overflow-hidden rounded-3xl bg-gradient-to-br from-white via-white to-emerald-50/60 p-7 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="relative grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-600/20">
                <ShieldCheck className="h-8 w-8" />
                <span className="anim-pulse-soft absolute inset-0 rounded-2xl bg-emerald-400/40" />
              </div>
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> All Clear · Listening for alerts
                </span>
                <h2 className="mt-2 text-2xl font-extrabold text-slate-900">You&apos;re protected</h2>
                <p className="mt-1 text-sm text-slate-500">
                  When local authorities trigger an alert in {profile.cityDisplay}, our AI will ring you live in{' '}
                  <strong className="text-slate-800">{langLabel}</strong>.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-end gap-2">
              <div className="rounded-2xl bg-white px-5 py-3 shadow-xs ring-1 ring-slate-100">
                <LiveWaveform active color="#059669" bars={12} />
              </div>
              <button
                type="button"
                onClick={handleTestAiCall}
                className="cursor-pointer text-xs font-bold text-rose-600 hover:text-rose-700"
              >
                Preview how the AI speaks →
              </button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2.5 border-t border-slate-100 pt-5 text-xs font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 ring-1 ring-slate-200">
              <Languages className="h-3.5 w-3.5 text-indigo-600" /> Voice: {langLabel}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 ring-1 ring-slate-200">
              <Activity className="h-3.5 w-3.5 text-emerald-600" />
              Local Risk: {hazards ? `${hazards.overall_score}/100 (${hazards.overall_level})` : 'Checking…'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 ring-1 ring-slate-200">
              <UserCheck className="h-3.5 w-3.5 text-sky-600" />
              Emergency Contact: {profile.emergencyContact ? 'Saved' : 'Optional — add in Settings'}
            </span>
          </div>
        </section>
      )}

      {/* Rich 4-Card Local Conditions */}
      <section className="mb-7">
        <div className="mb-3 flex items-center justify-between px-1">
          <h3 className="text-sm font-extrabold text-slate-900">Current local conditions</h3>
          <button
            type="button"
            onClick={() => fetchHazards(profile.lat, profile.lon)}
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingHz ? 'animate-spin' : ''}`} />
            {hazards ? 'Live from Open-Meteo' : 'Loading…'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="soft-card soft-card-hover rounded-2xl p-5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <Thermometer className="h-4 w-4" />
            </span>
            <p className="mt-3 text-xs font-semibold text-slate-500">Temperature</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {hazards ? `${hazards.weather.temperature_c}°C` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {hazards ? `Feels like ${hazards.weather.apparent_temperature_c}°C` : 'Loading'}
            </p>
          </div>
          <div className="soft-card soft-card-hover rounded-2xl p-5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <CloudRain className="h-4 w-4" />
            </span>
            <p className="mt-3 text-xs font-semibold text-slate-500">Rain &amp; River</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {hazards ? `${hazards.weather.precipitation_mm} mm` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {hazards ? `River ${hazards.flood.river_discharge_m3s} m³/s` : 'Loading'}
            </p>
          </div>
          <div className="soft-card soft-card-hover rounded-2xl p-5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <Wind className="h-4 w-4" />
            </span>
            <p className="mt-3 text-xs font-semibold text-slate-500">Wind Gusts</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {hazards ? `${hazards.weather.wind_gusts_kmh}` : '—'}
              <span className="ml-1 text-xs font-semibold text-slate-400">km/h</span>
            </p>
            <p className="mt-1 text-xs text-slate-400">{hazards ? hazards.weather.condition : 'Loading'}</p>
          </div>
          <div className="soft-card soft-card-hover rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <Gauge className="h-4 w-4" />
              </span>
              {hazards && (
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${aqiBadge(hazards.air_quality.us_aqi).cls}`}>
                  {aqiBadge(hazards.air_quality.us_aqi).text}
                </span>
              )}
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-500">Air Quality</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {hazards ? `${hazards.air_quality.us_aqi}` : '—'}
              <span className="ml-1 text-xs font-semibold text-slate-400">AQI</span>
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {hazards ? `PM2.5 ${hazards.air_quality.pm2_5} µg/m³` : 'Loading'}
            </p>
          </div>
        </div>
      </section>

      {/* Map + Quick Action Split */}
      <section className="mb-7 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <LeafletZoneMap
            centerLat={activeCampaign ? activeCampaign.lat : profile.lat}
            centerLon={activeCampaign ? activeCampaign.lon : profile.lon}
            cityDisplay={profile.cityDisplay}
            radiusKm={activeCampaign ? activeCampaign.radiusKm : profile.radiusKm || 3}
            citizens={[profile]}
            calls={activeCall ? [activeCall] : []}
            interactiveHint={
              activeCampaign
                ? `Active ${activeCampaign.radiusKm} km alert zone around your city`
                : 'Your registered monitoring area (OpenStreetMap)'
            }
            heightClass="h-[290px]"
          />
        </div>

        <div className="soft-card flex flex-col justify-between rounded-3xl p-6 lg:col-span-5">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-bold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" /> Interactive AI Voice Check-In
            </span>
            <h3 className="mt-3 text-lg font-extrabold text-slate-900">Hear how LifelineX calls you</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
              Experience the real animated AI voice orb, spoken check-in prompt in <strong className="text-slate-700">{langLabel}</strong>, and live microphone reply anytime.
            </p>
          </div>

          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              disabled={launchingTest}
              onClick={handleTestAiCall}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 py-3.5 text-sm font-bold text-white shadow-md transition hover:from-slate-800 hover:to-slate-700 disabled:opacity-60"
            >
              <PhoneCall className="h-4 w-4 text-rose-400" />
              {launchingTest ? 'Dialing AI…' : 'Try Live AI Voice Call'}
            </button>
            <a
              href={`tel:${profile.emergencyNumber || '112'}`}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-50 py-3 text-sm font-bold text-rose-700 transition hover:bg-rose-100"
            >
              <Phone className="h-4 w-4" /> Call Official {profile.emergencyNumber || '112'}
            </a>
          </div>
        </div>
      </section>

      {/* Check-In History */}
      <section className="soft-card rounded-3xl p-6 sm:p-7">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-slate-500" />
            <h3 className="text-base font-bold text-slate-900">Your check-in history</h3>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
            {history.length} {history.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {history.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 px-6 py-10 text-center">
            <p className="text-sm font-semibold text-slate-700">No emergency check-ins yet</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Every call you answer (or miss) during an alert in {profile.cityDisplay} will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {history.map((h) => (
              <div key={`${h.campaignId}_${h.citizenUid}`} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <HazardBadge mode={h.hazard} />
                    <StatusPill status={h.status} />
                    {h.customReason && (
                      <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                        {h.customReason}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-400">{new Date(h.updatedAt).toLocaleString()}</span>
                </div>
                {h.englishTranslation && (
                  <p className="mt-2 text-sm text-slate-800">&ldquo;{h.englishTranslation}&rdquo;</p>
                )}
                {h.triage && <p className="mt-1 text-xs text-slate-500">{h.triage.recommended_action}</p>}
              </div>
            ))}
          </div>
        )}

        <p className="mt-6 text-center text-xs text-slate-400">
          LifelineX complements — never replaces — official emergency services ({profile.emergencyNumber || '112'}).
        </p>
      </section>

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 z-[900] grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="soft-card anim-rise max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl p-6 sm:p-7">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">Safety settings</h2>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">Full name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">Location (city or exact GPS)</label>
                <CityPicker value={selectedCity.cityDisplay} onSelect={setSelectedCity} showGpsButton />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-700">Phone</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-700">Call language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as SupportedLang)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.native}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">Emergency contact (optional)</label>
                <input
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  placeholder="Name & phone number"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">Optional priority assistance</label>
                <div className="flex flex-wrap gap-2">
                  {OPTIONAL_TAGS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTag(t.id)}
                      className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        tags.includes(t.id)
                          ? 'border-violet-300 bg-violet-100 text-violet-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={handleSaveSettings}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save changes'}
              </button>
              {savedNotice && (
                <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-emerald-600">
                  <CheckCircle2 className="h-4 w-4" /> Saved
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Real incoming Firestore campaign call */}
      {showRealCallModal && activeCall && activeCampaign && (
        <VoiceCallModal
          call={activeCall}
          hazardScore={activeCampaign.hazardScore}
          lang={language}
          onClose={() => setDismissedCallKey(callKey)}
        />
      )}

      {/* Local preview / test AI voice call */}
      {previewCall && !showRealCallModal && (
        <VoiceCallModal
          call={previewCall}
          hazardScore={hazards?.overall_score ?? 65}
          lang={profile.language || 'en'}
          onClose={() => setPreviewCall(null)}
          isPreview
        />
      )}
    </div>
  )
}
