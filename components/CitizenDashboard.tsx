'use client'

import { useEffect, useMemo, useState } from 'react'
import { signOut } from 'firebase/auth'
import {
  BellRing,
  CheckCircle2,
  CloudRain,
  Gauge,
  History,
  Languages,
  LayoutDashboard,
  MapPin,
  Phone,
  RefreshCw,
  Save,
  ShieldCheck,
  Thermometer,
  UserCheck,
  Wind,
} from 'lucide-react'
import { CallDoc, CampaignDoc, LiveHazards, SupportedLang, UserProfile } from '@/lib/types'
import { HAZARD_META, LANGUAGES } from '@/lib/i18n'
import { getFirebaseAuth } from '@/lib/firebase'
import {
  normalizeCityKey,
  subscribeActiveCampaignForCity,
  subscribeCitizenCall,
  subscribeCitizenCallHistory,
  updateUserProfile,
} from '@/lib/db'
import { AppShell } from './AppShell'
import { CityPicker, SelectedCity } from './CityPicker'
import { LeafletZoneMap } from './LeafletZoneMap'
import { VoiceCallModal } from './VoiceCallModal'

const OPTIONAL_TAGS = [
  { id: 'elderly', label: 'Older adult (65+)' },
  { id: 'living_alone', label: 'Living alone' },
  { id: 'wheelchair', label: 'Wheelchair / mobility help' },
]

function historyStatusMeta(call: CallDoc, activeCampaignId?: string | null): { label: string; cls: string } {
  const isCurrentActive = Boolean(activeCampaignId && call.campaignId === activeCampaignId)
  if (call.status === 'safe') return { label: 'Safe', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
  if (call.status === 'help') return { label: 'Assistance Requested', cls: 'bg-red-50 text-red-700 border-red-200' }
  if (call.status === 'no_answer') return { label: 'Unanswered', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
  if (call.status === 'skipped_out_of_zone') return { label: 'Outside Zone', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
  if (isCurrentActive) return { label: 'In Progress', cls: 'bg-blue-50 text-blue-700 border-blue-200' }
  return { label: 'Ended / Missed', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
}

export function CitizenDashboard({
  profile,
  onProfileUpdated,
}: {
  profile: UserProfile
  onProfileUpdated: (next: UserProfile) => void
}) {
  const [nav, setNav] = useState<'overview' | 'history' | 'location'>('overview')
  const [hazards, setHazards] = useState<LiveHazards | null>(null)
  const [loadingHz, setLoadingHz] = useState(false)
  const [activeCampaign, setActiveCampaign] = useState<CampaignDoc | null>(null)
  const [activeCall, setActiveCall] = useState<CallDoc | null>(null)
  const [history, setHistory] = useState<CallDoc[]>([])
  const [dismissedCallKey, setDismissedCallKey] = useState<string | null>(null)

  // Location & Safety tab form state
  const [name, setName] = useState(profile.name)
  const [phone, setPhone] = useState(profile.phone || '')
  const [language, setLanguage] = useState<SupportedLang>(profile.language || 'en')
  const [tags, setTags] = useState<string[]>(profile.tags || [])
  const [emergencyContact, setEmergencyContact] = useState(profile.emergencyContact || '')
  const [selectedCity, setSelectedCity] = useState<SelectedCity>({
    cityDisplay: profile.cityDisplay,
    shortName: profile.cityDisplay.split(',')[0],
    cityName: profile.city,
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
    return subscribeActiveCampaignForCity(profile.city, setActiveCampaign, {
      lat: profile.lat,
      lon: profile.lon,
    })
  }, [profile.city, profile.lat, profile.lon])

  useEffect(() => {
    if (!activeCampaign) {
      setActiveCall(null)
      return
    }
    return subscribeCitizenCall(activeCampaign.id, profile.uid, setActiveCall)
  }, [activeCampaign, profile.uid])

  useEffect(() => {
    return subscribeCitizenCallHistory(profile.uid, profile.city, setHistory)
  }, [profile.uid, profile.city])

  const callKey = useMemo(
    () => (activeCall ? `${activeCall.campaignId}_${activeCall.citizenUid}` : null),
    [activeCall]
  )
  const showRealCallModal = Boolean(activeCall && activeCall.status === 'calling' && callKey !== dismissedCallKey)
  const visibleHistory = useMemo(() => history.filter((h) => h.status !== 'skipped_out_of_zone'), [history])

  const toggleTag = (id: string) => {
    setTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))
  }

  const handleSave = async () => {
    setSaving(true)
    setSavedNotice(false)
    try {
      const nextCityKey = normalizeCityKey(selectedCity.cityName || selectedCity.cityDisplay)
      const patch: Partial<UserProfile> = {
        name: name.trim() || profile.name,
        phone: phone.trim(),
        language,
        tags,
        emergencyContact: emergencyContact.trim(),
        city: nextCityKey || profile.city,
        cityDisplay: selectedCity.cityDisplay,
        lat: selectedCity.lat,
        lon: selectedCity.lon,
        emergencyNumber: selectedCity.emergencyNumber,
      }
      await updateUserProfile(profile.uid, patch)
      onProfileUpdated({ ...profile, ...patch, updatedAt: new Date().toISOString() })
      setSavedNotice(true)
      setTimeout(() => setSavedNotice(false), 2600)
    } finally {
      setSaving(false)
    }
  }

  const firstName = (profile.name || 'Resident').split(' ')[0]
  const langLabel = LANGUAGES.find((l) => l.code === profile.language)?.label || 'English'

  const navItems = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    {
      id: 'history',
      label: 'Alert History',
      icon: <History className="h-4 w-4" />,
      badge: visibleHistory.length,
      badgeTone: 'neutral' as const,
    },
    { id: 'location', label: 'Location & Safety', icon: <MapPin className="h-4 w-4" /> },
  ]

  const headerMeta: Record<string, { title: string; subtitle: string }> = {
    overview: { title: `Safety Overview`, subtitle: `Live monitoring for ${firstName} · ${profile.cityDisplay}` },
    history: { title: 'Alert & Call History', subtitle: 'Records of emergency verification calls sent to you' },
    location: { title: 'Location & Safety', subtitle: 'Changes sync immediately to your city authority map' },
  }

  return (
    <AppShell
      roleLabel="Citizen Safety"
      userName={profile.name}
      userSubtitle={profile.phone || profile.email}
      cityLabel={profile.cityDisplay}
      items={navItems}
      activeId={nav}
      onSelect={(id) => setNav(id as 'overview' | 'history' | 'location')}
      onSignOut={() => signOut(getFirebaseAuth())}
      headerTitle={headerMeta[nav].title}
      headerSubtitle={headerMeta[nav].subtitle}
      headerActions={
        <>
          <button
            type="button"
            onClick={() => fetchHazards(profile.lat, profile.lon)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingHz ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <a
            href={`tel:${profile.emergencyNumber || '112'}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
          >
            <Phone className="h-3.5 w-3.5" /> Call {profile.emergencyNumber || '112'}
          </a>
        </>
      }
      sidebarFooter={
        <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Helpline Ready
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">Official dispatch: {profile.emergencyNumber || '112'}</p>
        </div>
      }
    >
      {/* TAB 1: OVERVIEW */}
      {nav === 'overview' && (
        <div className="space-y-5">
          {/* Status Hero */}
          {activeCampaign ? (
            <section className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-gradient-to-r from-red-600 to-rose-700 p-6 text-white shadow-md shadow-red-600/15">
              <div className="flex items-start gap-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/15">
                  <BellRing className="h-6 w-6" />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-red-100">Active Emergency Dispatch</p>
                  <h2 className="mt-0.5 text-xl font-bold">
                    {HAZARD_META[activeCampaign.hazard]?.label || 'Emergency Alert'} — {activeCampaign.cityDisplay}
                  </h2>
                  {activeCampaign.customReason && (
                    <p className="mt-1 text-sm font-medium text-white/95">{activeCampaign.customReason}</p>
                  )}
                  <p className="mt-1 text-xs text-red-100">
                    Issued by {activeCampaign.triggeredBy} · Radius {activeCampaign.radiusKm} km
                  </p>
                </div>
              </div>
              {activeCall && activeCall.status === 'calling' && (
                <button
                  type="button"
                  onClick={() => setDismissedCallKey(null)}
                  className="cursor-pointer rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-red-700 shadow-sm hover:bg-red-50"
                >
                  Answer Call
                </button>
              )}
            </section>
          ) : (
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 border-l-4 border-l-emerald-600 bg-white px-6 py-5">
              <div className="flex items-center gap-3.5">
                <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900">All clear in your zone</h2>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      Monitored
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-slate-500">
                    Your live pin is synced to your city authority map. You&apos;ll receive a voice call in <strong className="text-slate-800">{langLabel}</strong> if an alert covers your area.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNav('location')}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Update GPS pin
              </button>
            </section>
          )}

          {/* Clean Telemetry Grid */}
          <section className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Thermometer className="h-3.5 w-3.5 text-slate-400" /> Temperature
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{hazards ? `${hazards.weather.temperature_c}°C` : '—'}</p>
              <p className="text-xs text-slate-400">{hazards ? `Feels like ${hazards.weather.apparent_temperature_c}°C` : 'Loading'}</p>
            </div>
            <div className="p-5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <CloudRain className="h-3.5 w-3.5 text-slate-400" /> Rain &amp; river
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{hazards ? `${hazards.weather.precipitation_mm} mm` : '—'}</p>
              <p className="text-xs text-slate-400">{hazards ? `Flow ${hazards.flood.river_discharge_m3s} m³/s` : 'Loading'}</p>
            </div>
            <div className="p-5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Wind className="h-3.5 w-3.5 text-slate-400" /> Wind gusts
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{hazards ? `${hazards.weather.wind_gusts_kmh}` : '—'} <span className="text-xs font-normal text-slate-400">km/h</span></p>
              <p className="text-xs text-slate-400">{hazards ? hazards.weather.condition : 'Loading'}</p>
            </div>
            <div className="p-5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Gauge className="h-3.5 w-3.5 text-slate-400" /> Air quality
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{hazards ? hazards.air_quality.us_aqi : '—'} <span className="text-xs font-normal text-slate-400">AQI</span></p>
              <p className="text-xs text-slate-400">{hazards ? `PM2.5 ${hazards.air_quality.pm2_5} µg/m³` : 'Loading'}</p>
            </div>
          </section>

          {/* Live Map + Readiness Card */}
          <div className="grid items-stretch gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <LeafletZoneMap
                centerLat={activeCampaign ? activeCampaign.lat : profile.lat}
                centerLon={activeCampaign ? activeCampaign.lon : profile.lon}
                cityDisplay={profile.cityDisplay}
                radiusKm={activeCampaign ? activeCampaign.radiusKm : 1.5}
                citizens={[profile]}
                calls={activeCall ? [activeCall] : []}
                interactiveHint={
                  activeCampaign
                    ? `Active ${activeCampaign.radiusKm} km alert zone`
                    : `Live registered pin: ${profile.lat.toFixed(5)}, ${profile.lon.toFixed(5)}`
                }
                heightClass="h-[340px]"
              />
            </div>

            <aside className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs lg:col-span-4">
              <div className="space-y-4">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-bold text-slate-900">Safety Profile</h3>
                  <p className="text-xs text-slate-500">Synced live with your city command desk.</p>
                </div>

                <dl className="space-y-3.5 text-sm">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                    <div>
                      <dt className="text-xs font-medium text-slate-500">Current area</dt>
                      <dd className="font-semibold text-slate-900">{profile.cityDisplay}</dd>
                      <dd className="text-[11px] text-slate-400 tabular-nums">
                        {profile.lat.toFixed(5)}, {profile.lon.toFixed(5)}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Languages className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    <div>
                      <dt className="text-xs font-medium text-slate-500">Call language</dt>
                      <dd className="font-semibold text-slate-900">{langLabel}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    <div>
                      <dt className="text-xs font-medium text-slate-500">Emergency contact</dt>
                      <dd className="font-semibold text-slate-900">{profile.emergencyContact || 'Not added'}</dd>
                    </div>
                  </div>
                </dl>
              </div>

              <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setNav('location')}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <MapPin className="h-3.5 w-3.5" /> Change location / GPS
                </button>
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* TAB 2: ALERT HISTORY */}
      {nav === 'history' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Alert &amp; Call Log</h2>
              <p className="text-xs text-slate-500">Verified history of emergency check-ins for your account.</p>
            </div>
            <span className="text-xs font-medium text-slate-500 tabular-nums">{visibleHistory.length} total</span>
          </div>

          {visibleHistory.length === 0 ? (
            <div className="px-6 py-16 text-center text-sm text-slate-500">
              No emergency check-in calls have been sent to your account yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Date &amp; Time</th>
                    <th className="px-4 py-3">Alert</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleHistory.map((h) => {
                    const st = historyStatusMeta(h, activeCampaign?.id)
                    return (
                      <tr key={`${h.campaignId}_${h.citizenUid}`} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-6 py-3.5 text-xs text-slate-500 tabular-nums">
                          {new Date(h.updatedAt).toLocaleString()}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 font-medium text-slate-900">
                          {HAZARD_META[h.hazard]?.short || h.hazard}
                          {h.customReason && (
                            <span className="ml-1.5 text-xs font-normal text-slate-500">({h.customReason})</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${st.cls}`}>
                            {st.label}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-xs text-slate-600">
                          {h.englishTranslation
                            ? `"${h.englishTranslation}"`
                            : h.triage?.reasoning || 'No response recorded'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: LOCATION & SAFETY (Full clean page, live GPS + map pin picker!) */}
      {nav === 'location' && (
        <div className="mx-auto max-w-3xl space-y-5">
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <div className="mb-5 border-b border-slate-100 pb-4">
              <h2 className="text-base font-bold text-slate-900">Live Location &amp; GPS Pin</h2>
              <p className="text-xs text-slate-500">
                Use GPS, search your street, or click the map. Saving updates your live dot on the authority dashboard instantly.
              </p>
            </div>

            <CityPicker
              value={selectedCity.cityDisplay}
              onSelect={setSelectedCity}
              showGpsButton
              showMapPicker
              initialLat={selectedCity.lat}
              initialLon={selectedCity.lon}
            />
          </section>

          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <h2 className="mb-4 text-base font-bold text-slate-900">Contact &amp; Preferences</h2>

            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Full name</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Preferred call language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as SupportedLang)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.native}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Emergency contact (optional)</label>
                  <input
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    placeholder="Name & phone number"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700">Optional priority assistance</label>
                <div className="flex flex-wrap gap-2">
                  {OPTIONAL_TAGS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTag(t.id)}
                      className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        tags.includes(t.id)
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save & sync live'}
                </button>
                {savedNotice && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" /> Saved — updated live on authority map
                  </span>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Real Incoming Emergency Call */}
      {showRealCallModal && activeCall && activeCampaign && (
        <VoiceCallModal
          call={activeCall}
          hazardScore={activeCampaign.hazardScore}
          lang={language}
          onClose={() => setDismissedCallKey(callKey)}
        />
      )}
    </AppShell>
  )
}
