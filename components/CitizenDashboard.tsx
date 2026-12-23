'use client'

import { useEffect, useMemo, useState } from 'react'
import { signOut } from 'firebase/auth'
import {
  BellRing,
  CheckCircle2,
  Clock,
  Globe,
  History,
  LogOut,
  MapPin,
  Phone,
  PhoneCall,
  RefreshCw,
  Save,
  ShieldCheck,
  UserCheck,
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
import { HazardBadge, StatusPill } from './HazardBadge'
import { VoiceCallModal } from './VoiceCallModal'

const TAG_OPTIONS = [
  { id: 'elderly', label: 'Elderly (65+)' },
  { id: 'living_alone', label: 'Living Alone' },
  { id: 'wheelchair', label: 'Mobility / Wheelchair' },
  { id: 'medical_oxygen', label: 'Medical Device' },
]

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
  const [history, setHistory] = useState<CallDoc[]>([])
  const [dismissedCallKey, setDismissedCallKey] = useState<string | null>(null)

  // Editable profile fields
  const [name, setName] = useState(profile.name)
  const [phone, setPhone] = useState(profile.phone || '')
  const [language, setLanguage] = useState<SupportedLang>(profile.language || 'en')
  const [tags, setTags] = useState<string[]>(profile.tags || [])
  const [emergencyContact, setEmergencyContact] = useState(profile.emergencyContact || '')
  const [dailyCheckInTime, setDailyCheckInTime] = useState(profile.dailyCheckInTime || '')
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

  // Real-time Firestore listener for active campaign in THIS citizen's city
  useEffect(() => {
    const unsub = subscribeActiveCampaignForCity(profile.city, (camp) => {
      setActiveCampaign(camp)
    })
    return () => unsub()
  }, [profile.city])

  // Real-time listener for THIS citizen's call inside active campaign
  useEffect(() => {
    if (!activeCampaign) {
      setActiveCall(null)
      return
    }
    const unsub = subscribeCampaignCalls(activeCampaign.id, (calls) => {
      const mine = calls.find((c) => c.citizenUid === profile.uid) || null
      setActiveCall(mine)
    })
    return () => unsub()
  }, [activeCampaign, profile.uid])

  // Real-time call history from Firestore
  useEffect(() => {
    const unsub = subscribeCitizenCallHistory(profile.uid, profile.city, (list) => {
      setHistory(list)
    })
    return () => unsub()
  }, [profile.uid, profile.city])

  const callKey = useMemo(
    () => (activeCall ? `${activeCall.campaignId}_${activeCall.citizenUid}` : null),
    [activeCall]
  )
  const showCallModal = Boolean(activeCall && activeCall.status === 'calling' && callKey !== dismissedCallKey)

  const toggleTag = (id: string) => {
    setTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))
  }

  const handleSaveProfile = async () => {
    setSaving(true)
    setSavedNotice(false)
    try {
      const patch: Partial<UserProfile> = {
        name: name.trim() || profile.name,
        phone: phone.trim(),
        language,
        tags,
        emergencyContact: emergencyContact.trim(),
        dailyCheckInTime: dailyCheckInTime.trim(),
        city: normalizeCityKey(selectedCity.cityDisplay),
        cityDisplay: selectedCity.cityDisplay,
        lat: selectedCity.lat,
        lon: selectedCity.lon,
        emergencyNumber: selectedCity.emergencyNumber,
      }
      await updateUserProfile(profile.uid, patch)
      onProfileUpdated({ ...profile, ...patch, updatedAt: new Date().toISOString() })
      setSavedNotice(true)
      setTimeout(() => setSavedNotice(false), 3000)
    } finally {
      setSaving(false)
    }
  }

  const handleLogout = async () => {
    await signOut(getFirebaseAuth())
  }

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-5 sm:px-6">
      {/* Header */}
      <header className="glass-card mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-black text-white">
              Lifeline<span className="text-sky-400">X</span> Citizen Dashboard
            </h1>
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
              <ShieldCheck className="mr-1 inline h-3 w-3" /> Protected
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Signed in as <strong className="text-slate-200">{profile.name}</strong> · {profile.cityDisplay}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`tel:${profile.emergencyNumber || '112'}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-bold text-red-200 hover:bg-red-500/25"
          >
            <Phone className="h-3.5 w-3.5" /> Call {profile.emergencyNumber || '112'}
          </a>
          <button
            type="button"
            onClick={() => fetchHazards(profile.lat, profile.lon)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-sky-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingHz ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-red-400 hover:text-red-200"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </header>

      {/* Active City Alert Banner */}
      {activeCampaign && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/45 bg-gradient-to-r from-red-950/60 to-amber-950/40 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-500/20 text-red-300">
              <BellRing className="h-5 w-5 animate-pulse" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-extrabold text-white">Active Emergency Check-In in {activeCampaign.cityDisplay}</h2>
                <HazardBadge mode={activeCampaign.hazard} />
              </div>
              <p className="mt-0.5 text-xs text-red-100/90">
                Triggered by: <strong>{activeCampaign.triggeredBy}</strong> · Risk Score: {activeCampaign.hazardScore}/100
              </p>
            </div>
          </div>
          {activeCall && activeCall.status === 'calling' && (
            <button
              type="button"
              onClick={() => setDismissedCallKey(null)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg hover:bg-emerald-400"
            >
              <PhoneCall className="h-4 w-4" /> Answer AI Call Now
            </button>
          )}
        </div>
      )}

      {/* Live Hazard Cards for Citizen's City */}
      <section className="glass-card mb-5 rounded-2xl p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-bold text-white">Live Conditions in {profile.cityDisplay}</h2>
          </div>
          <span className="text-[11px] text-slate-400">{hazards?.source || 'Loading Open-Meteo…'}</span>
        </div>

        {hazards ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">City Risk Score</div>
              <div className={`mt-1 text-2xl font-black ${hazards.overall_score >= 70 ? 'text-red-400' : hazards.overall_score >= 45 ? 'text-amber-300' : 'text-emerald-400'}`}>
                {hazards.overall_score}/100
              </div>
              <div className="text-[10px] text-slate-400">{hazards.overall_level}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Temperature</div>
              <div className="mt-1 text-xl font-black text-orange-300">{hazards.weather.temperature_c}°C</div>
              <div className="text-[10px] text-slate-400">Feels {hazards.weather.apparent_temperature_c}°C</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Rain / Flood</div>
              <div className="mt-1 text-xl font-black text-sky-300">{hazards.weather.precipitation_mm} mm</div>
              <div className="text-[10px] text-slate-400">River {hazards.flood.river_discharge_m3s} m³/s</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Wind Gusts</div>
              <div className="mt-1 text-xl font-black text-yellow-300">{hazards.weather.wind_gusts_kmh} km/h</div>
              <div className="text-[10px] text-slate-400">{hazards.weather.condition}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Air Quality</div>
              <div className="mt-1 text-xl font-black text-purple-300">AQI {hazards.air_quality.us_aqi}</div>
              <div className="text-[10px] text-slate-400">PM2.5: {hazards.air_quality.pm2_5}</div>
            </div>
          </div>
        ) : (
          <div className="py-4 text-xs text-slate-400">Fetching real-time Open-Meteo telemetry for your city…</div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Safety Profile & Senior Wellness Schedule */}
        <section className="glass-card rounded-2xl p-5 lg:col-span-5">
          <div className="mb-4 flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-bold text-white">Your Safety Profile (Synced to Firebase)</h2>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-400">Full Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-400">Home City</label>
              <CityPicker value={selectedCity.cityDisplay} onSelect={setSelectedCity} />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1-555-0199"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                  <Globe className="h-3 w-3" /> Call Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as SupportedLang)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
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
              <label className="mb-1 block text-[11px] font-semibold text-slate-400">Emergency Contact / Caregiver</label>
              <input
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                placeholder="e.g., Family member & phone"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                <Clock className="h-3 w-3 text-purple-300" /> Scheduled Daily Wellness Call (Optional)
              </label>
              <input
                type="time"
                value={dailyCheckInTime}
                onChange={(e) => setDailyCheckInTime(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white focus:border-purple-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-slate-400">Vulnerability Tags</label>
              <div className="flex flex-wrap gap-1.5">
                {TAG_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTag(t.id)}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                      tags.includes(t.id)
                        ? 'border-purple-400/50 bg-purple-500/20 text-purple-200'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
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
              onClick={handleSaveProfile}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-2.5 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save Safety Profile'}
            </button>
            {savedNotice && (
              <p className="flex items-center justify-center gap-1 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Saved to Firebase Firestore
              </p>
            )}
          </div>
        </section>

        {/* Right: Check-In History & Standby Guidance */}
        <section className="glass-card rounded-2xl p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <History className="h-4 w-4 text-sky-400" />
              Your Safety Check-In History
            </h2>
            <span className="text-[11px] text-slate-400">{history.length} records</span>
          </div>

          {history.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 px-6 py-12 text-center">
              <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-emerald-400/70" />
              <p className="text-sm font-bold text-white">You&apos;re Protected — All Clear</p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-400">
                No emergency check-in calls have been triggered for {profile.cityDisplay} yet. When your city authority or Open-Meteo launches an alert, your phone will ring right here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((h) => (
                <div key={`${h.campaignId}_${h.citizenUid}`} className="rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <HazardBadge mode={h.hazard} />
                      <StatusPill status={h.status} />
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {new Date(h.updatedAt).toLocaleString()}
                    </span>
                  </div>
                  {h.englishTranslation && (
                    <p className="mt-2 text-xs text-slate-200">&ldquo;{h.englishTranslation}&rdquo;</p>
                  )}
                  {h.triage && (
                    <p className="mt-1 text-xs text-slate-400">
                      <strong className="text-slate-300">Outcome:</strong> {h.triage.recommended_action}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-[11px] leading-relaxed text-slate-400">
            <strong className="text-slate-200">Important:</strong> LifelineX proactively checks in during verified hazards and scheduled elderly wellness checks. It complements — never replaces — official emergency hotlines ({profile.emergencyNumber || '112'}).
          </div>
        </section>
      </div>

      {showCallModal && activeCall && activeCampaign && (
        <VoiceCallModal
          call={activeCall}
          hazardScore={activeCampaign.hazardScore}
          lang={language}
          onClose={() => setDismissedCallKey(callKey)}
        />
      )}
    </div>
  )
}
