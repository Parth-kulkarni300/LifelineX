'use client'

import { useEffect, useMemo, useState } from 'react'
import { signOut } from 'firebase/auth'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  Crosshair,
  Gauge,
  Loader2,
  Map as MapIcon,
  PhoneCall,
  PhoneIncoming,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Thermometer,
  Trash2,
  UserPlus,
  Users,
  Wind,
} from 'lucide-react'
import { CallDoc, CampaignDoc, HazardMode, LiveHazards, UserProfile } from '@/lib/types'
import { HAZARD_META } from '@/lib/i18n'
import { getFirebaseAuth } from '@/lib/firebase'
import { haversineKm } from '@/lib/geo'
import {
  clearDemoResidentsInCity,
  endCampaign,
  launchFirestoreCampaign,
  markCallOutcome,
  seedDemoResidentsInCity,
  subscribeActiveCampaignForCity,
  subscribeCampaignCalls,
  subscribeCityCitizens,
  updateCallAfterTurn,
} from '@/lib/db'
import { AppShell } from './AppShell'
import { HazardBadge, HazardIcon } from './HazardBadge'
import { LeafletZoneMap } from './LeafletZoneMap'
import { TriageCard } from './TriageCard'

const LAUNCH_MODES: HazardMode[] = ['flood', 'heatwave', 'storm', 'custom']
const CUSTOM_SUGGESTIONS = ['Building fire', 'Gas leak', 'Evacuation order', 'Road collapse']

export function CommandCenter({ profile }: { profile: UserProfile }) {
  const [nav, setNav] = useState<'map' | 'queue' | 'residents'>('map')
  const [hazards, setHazards] = useState<LiveHazards | null>(null)
  const [loadingHz, setLoadingHz] = useState(false)
  const [citizens, setCitizens] = useState<UserProfile[]>([])
  const [campaign, setCampaign] = useState<CampaignDoc | null>(null)
  const [calls, setCalls] = useState<CallDoc[]>([])
  const [selectedHazard, setSelectedHazard] = useState<HazardMode>('flood')
  const [customReason, setCustomReason] = useState('')
  const [radiusKm, setRadiusKm] = useState<number>(3)
  const [targetLat, setTargetLat] = useState<number>(profile.lat)
  const [targetLon, setTargetLon] = useState<number>(profile.lon)
  const [targetLabel, setTargetLabel] = useState<string>(profile.cityDisplay)
  const [queueTab, setQueueTab] = useState<'action' | 'calling' | 'safe' | 'all'>('all')
  const [launching, setLaunching] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Quick area search bar on Authority map
  const [areaQuery, setAreaQuery] = useState('')
  const [areaResults, setAreaResults] = useState<Array<{ name: string; short_name: string; lat: number; lon: number }>>([])
  const [searchingArea, setSearchingArea] = useState(false)
  const [areaError, setAreaError] = useState<string | null>(null)

  const fetchHazards = async () => {
    setLoadingHz(true)
    try {
      const hzRes = await fetch(`/api/hazards/live?lat=${targetLat}&lon=${targetLon}`)
      if (hzRes.ok) setHazards(await hzRes.json())
    } finally {
      setLoadingHz(false)
    }
  }

  useEffect(() => {
    fetchHazards()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetLat, targetLon])

  useEffect(() => {
    const unsubCitizens = subscribeCityCitizens(profile.city, setCitizens, {
      lat: profile.lat,
      lon: profile.lon,
      maxKm: 60,
    })
    const unsubCamp = subscribeActiveCampaignForCity(profile.city, setCampaign, {
      lat: profile.lat,
      lon: profile.lon,
    })
    return () => {
      unsubCitizens()
      unsubCamp()
    }
  }, [profile.city, profile.lat, profile.lon])

  useEffect(() => {
    if (!campaign) {
      setCalls([])
      return
    }
    return subscribeCampaignCalls(campaign.id, setCalls)
  }, [campaign])

  const inZoneCitizens = useMemo(
    () => citizens.filter((c) => haversineKm(targetLat, targetLon, c.lat, c.lon) <= radiusKm),
    [citizens, targetLat, targetLon, radiusKm]
  )

  const counts = useMemo(() => {
    const c = { total: 0, calling: 0, safe: 0, help: 0, no_answer: 0 }
    for (const call of calls) {
      if (call.status !== 'skipped_out_of_zone') {
        c.total++
        if (call.status in c) c[call.status as 'calling' | 'safe' | 'help' | 'no_answer']++
      }
    }
    return c
  }, [calls])

  const visibleCalls = useMemo(() => calls.filter((c) => c.status !== 'skipped_out_of_zone'), [calls])
  const filteredCalls = useMemo(() => {
    if (queueTab === 'action') return visibleCalls.filter((c) => c.status === 'help' || c.status === 'no_answer')
    if (queueTab === 'calling') return visibleCalls.filter((c) => c.status === 'calling')
    if (queueTab === 'safe') return visibleCalls.filter((c) => c.status === 'safe')
    return visibleCalls
  }, [visibleCalls, queueTab])

  const hasDemoResidents = useMemo(() => citizens.some((c) => c.isDemo), [citizens])
  const weatherAdvisory = Boolean(hazards && hazards.overall_score >= hazards.auto_trigger_threshold)
  const riskPct = hazards ? Math.min(100, Math.round((hazards.overall_score / hazards.auto_trigger_threshold) * 100)) : 0
  const sliderPct = ((radiusKm - 0.5) / (25 - 0.5)) * 100
  const cityShort = profile.cityDisplay.split(',')[0].trim()

  const searchCityArea = async () => {
    const raw = areaQuery.trim()
    if (raw.length < 2) return
    setSearchingArea(true)
    setAreaError(null)
    try {
      // Automatically scope query to this city if user didn't type it
      const q = raw.toLowerCase().includes(cityShort.toLowerCase()) ? raw : `${raw}, ${cityShort}`
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`)
      if (!res.ok) throw new Error('Search failed')
      const j = await res.json()
      const items = j.results || []
      setAreaResults(items)
      if (items.length === 0) setAreaError(`No matching area found in ${cityShort}.`)
    } catch {
      setAreaError('Could not reach location search.')
    } finally {
      setSearchingArea(false)
    }
  }

  const handleSeedDemo = async () => {
    setSeeding(true)
    setFeedback(null)
    try {
      const added = await seedDemoResidentsInCity({ ...profile, lat: targetLat, lon: targetLon })
      setFeedback({ type: 'ok', text: `Added ${added} sample residents around ${targetLabel}.` })
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to add residents.' })
    } finally {
      setSeeding(false)
    }
  }

  const handleClearDemo = async () => {
    setSeeding(true)
    setFeedback(null)
    try {
      const removed = await clearDemoResidentsInCity(profile.city)
      setFeedback({ type: 'ok', text: `Removed ${removed} sample resident(s).` })
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to remove residents.' })
    } finally {
      setSeeding(false)
    }
  }

  const handleLaunch = async () => {
    setFeedback(null)
    if (citizens.length === 0) {
      setFeedback({ type: 'err', text: 'No citizens registered in this city yet.' })
      return
    }
    if (selectedHazard === 'custom' && !customReason.trim()) {
      setFeedback({ type: 'err', text: 'Enter a reason before launching a custom alert.' })
      return
    }
    if (inZoneCitizens.length === 0) {
      setFeedback({
        type: 'err',
        text: `0 of ${citizens.length} citizens are inside the ${radiusKm} km circle. Slide wider or move the pin.`,
      })
      return
    }

    setLaunching(true)
    try {
      const score = hazards?.scores[selectedHazard]?.score ?? hazards?.overall_score ?? 80
      await launchFirestoreCampaign(profile, citizens, selectedHazard, score, {
        centerLat: targetLat,
        centerLon: targetLon,
        radiusKm,
        customReason: customReason.trim(),
      })
      setQueueTab('all')
      setFeedback({
        type: 'ok',
        text: `Dispatched live calls to ${inZoneCitizens.length} citizen(s) within ${radiusKm} km.`,
      })
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Dispatch failed. Check Firestore rules.' })
    } finally {
      setLaunching(false)
    }
  }

  const handleSimulate = async (call: CallDoc, scenario: 'trapped' | 'dizzy_heat' | 'safe' | 'no_answer') => {
    const score = campaign?.hazardScore ?? 50
    if (scenario === 'no_answer') {
      await markCallOutcome(call.campaignId, call, 'no_answer', 'Unanswered after 30s — escalated for welfare check.', score)
      return
    }
    const phrases: Record<string, Record<string, string>> = {
      trapped: {
        en: 'Water is rising inside the ground floor, 3 of us are trapped and my mother uses a wheelchair!',
        es: '¡El agua está entrando en la planta baja, somos 3 personas atrapadas y mi madre usa silla de ruedas!',
        hi: 'नीचे की मंजिल में पानी भर रहा है, हम 3 लोग फंसे हैं और मेरी माँ व्हीलचेयर पर हैं!',
      },
      dizzy_heat: {
        en: 'My air conditioning stopped working, I feel dizzy, and I ran out of drinking water.',
        es: 'Mi aire acondicionado dejó de funcionar, estoy mareado y se me acabó el agua.',
        hi: 'एसी बंद हो गया है, मुझे बहुत चक्कर आ रहे हैं और पानी खत्म हो गया है।',
      },
      safe: {
        en: 'We are safe on the upper floor with power, food, and drinking water.',
        es: 'Estamos a salvo en el piso superior con luz, comida y agua potable.',
        hi: 'हम ऊपर की मंजिल पर पूरी तरह सुरक्षित हैं और हमारे पास पानी व बिजली है।',
      },
    }
    const text = phrases[scenario][call.language] || phrases[scenario].en
    const res = await fetch('/api/ai/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hazard: call.hazard,
        language: call.language,
        history: call.history.map((m) => ({ role: m.role, text: m.text })),
        transcript: text,
        resident_name: call.name,
        tags: call.tags,
        address_note: call.addressNote,
        hazard_score: score,
        custom_reason: call.customReason || '',
      }),
    })
    if (res.ok) {
      const json = await res.json()
      const now = new Date().toISOString()
      const nextStatus: 'calling' | 'help' | 'safe' =
        json.status === 'safe' ? 'safe' : json.status === 'help' ? 'help' : 'calling'
      await updateCallAfterTurn(call.campaignId, call.citizenUid, {
        history: [
          ...call.history,
          { role: 'user', text, timestamp: now },
          { role: 'ai', text: json.ai?.reply || 'Logged.', timestamp: now },
        ],
        englishTranslation: json.ai?.english_translation || text,
        triage: json.ai?.triage,
        status: nextStatus,
        aiProvider: json.ai?.provider || 'fallback',
        aiModel: json.ai?.model || 'deterministic-local-rules',
        priorityScore: json.priority_score ?? 50,
      })
    }
  }

  const navItems = [
    { id: 'map', label: 'Live Map & Dispatch', icon: <MapIcon className="h-4 w-4" /> },
    {
      id: 'queue',
      label: 'Response Queue',
      icon: <PhoneIncoming className="h-4 w-4" />,
      badge: counts.help + counts.no_answer,
      badgeTone: 'danger' as const,
    },
    {
      id: 'residents',
      label: 'Citizens Directory',
      icon: <Users className="h-4 w-4" />,
      badge: citizens.length,
      badgeTone: 'neutral' as const,
    },
  ]

  const pageMeta: Record<string, { title: string; subtitle: string }> = {
    map: {
      title: 'Live Map & Dispatch',
      subtitle: `${citizens.length} citizen location(s) synced live in ${cityShort}`,
    },
    queue: {
      title: 'Response Queue',
      subtitle: campaign ? `Active ${HAZARD_META[campaign.hazard]?.short || campaign.hazard} dispatch` : 'No active dispatch',
    },
    residents: {
      title: 'Citizens Directory',
      subtitle: `Registered residents synced in real time with ${cityShort} authority`,
    },
  }

  return (
    <AppShell
      roleLabel="Command Center"
      userName={profile.name}
      userSubtitle={profile.agencyName || 'Verified Authority'}
      cityLabel={profile.cityDisplay}
      items={navItems}
      activeId={nav}
      onSelect={(id) => setNav(id as 'map' | 'queue' | 'residents')}
      onSignOut={() => signOut(getFirebaseAuth())}
      headerTitle={pageMeta[nav].title}
      headerSubtitle={pageMeta[nav].subtitle}
      headerActions={
        <>
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 sm:inline-flex">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
            Live sync
          </span>
          <button
            type="button"
            onClick={fetchHazards}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingHz ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </>
      }
      sidebarFooter={
        campaign ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-700">
              <Radio className="h-3.5 w-3.5 animate-pulse" /> Dispatch Active
            </div>
            <p className="mt-1 text-xs font-medium text-red-900">
              {HAZARD_META[campaign.hazard]?.short} · {campaign.radiusKm} km
            </p>
            <button
              type="button"
              onClick={() => endCampaign(campaign.id)}
              className="mt-2 w-full cursor-pointer rounded-lg bg-white py-1.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100"
            >
              End dispatch
            </button>
          </div>
        ) : null
      }
    >
      {/* TAB 1: LIVE MAP & DISPATCH */}
      {nav === 'map' && (
        <div className="space-y-5">
          {/* Open-Meteo Advisory Alert (Strictly advisory) */}
          {weatherAdvisory && hazards && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <p className="text-sm font-bold text-amber-950">
                    Open-Meteo Advisory: {HAZARD_META[hazards.dominant_hazard].label} ({hazards.overall_score}/100)
                  </p>
                  <p className="text-xs text-amber-900/80">
                    Threshold reached. No calls placed automatically — review conditions before dispatching.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHazard(hazards.dominant_hazard)}
                className="cursor-pointer rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Select {HAZARD_META[hazards.dominant_hazard].short}
              </button>
            </div>
          )}

          {/* Clean Telemetry Strip */}
          <section className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
            <div className="col-span-2 p-4 sm:col-span-1">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">Risk index</p>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    weatherAdvisory ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {hazards?.overall_level || '—'}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="text-2xl font-semibold text-slate-900 tabular-nums">{hazards ? hazards.overall_score : '—'}</span>
                <span className="text-xs text-slate-400">/ {hazards?.auto_trigger_threshold ?? 70}</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${weatherAdvisory ? 'bg-amber-500' : 'bg-blue-600'}`}
                  style={{ width: `${riskPct}%` }}
                />
              </div>
            </div>

            <div className="p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Thermometer className="h-3.5 w-3.5 text-slate-400" /> Temperature
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{hazards ? `${hazards.weather.temperature_c}°C` : '—'}</p>
              <p className="text-xs text-slate-400">{hazards ? `Feels ${hazards.weather.apparent_temperature_c}°C` : '—'}</p>
            </div>

            <div className="p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <CloudRain className="h-3.5 w-3.5 text-slate-400" /> Rain &amp; river
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{hazards ? `${hazards.weather.precipitation_mm} mm` : '—'}</p>
              <p className="text-xs text-slate-400">{hazards ? `Flow ${hazards.flood.river_discharge_m3s} m³/s` : '—'}</p>
            </div>

            <div className="p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Wind className="h-3.5 w-3.5 text-slate-400" /> Wind gusts
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{hazards ? `${hazards.weather.wind_gusts_kmh}` : '—'} <span className="text-xs font-normal text-slate-400">km/h</span></p>
              <p className="text-xs text-slate-400">{hazards ? hazards.weather.condition : '—'}</p>
            </div>

            <div className="p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Gauge className="h-3.5 w-3.5 text-slate-400" /> Air quality
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{hazards ? hazards.air_quality.us_aqi : '—'} <span className="text-xs font-normal text-slate-400">AQI</span></p>
              <p className="text-xs text-slate-400">{hazards ? `PM2.5 ${hazards.air_quality.pm2_5}` : '—'}</p>
            </div>
          </section>

          {/* City Area Quick Search Bar */}
          <div className="relative flex flex-wrap items-center gap-2">
            <div className="relative min-w-[260px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={areaQuery}
                onChange={(e) => {
                  setAreaQuery(e.target.value)
                  if (areaError) setAreaError(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') searchCityArea()
                }}
                placeholder={`Jump to any street or area in ${cityShort} (e.g., Dharampeth, Sitabuldi, Kharbi)…`}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={searchCityArea}
              disabled={searchingArea}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {searchingArea ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Search
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetLat(profile.lat)
                setTargetLon(profile.lon)
                setTargetLabel(profile.cityDisplay)
                setAreaQuery('')
                setAreaResults([])
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Crosshair className="h-3.5 w-3.5" /> Reset center
            </button>

            {areaError && <p className="w-full text-xs font-medium text-amber-700">{areaError}</p>}

            {areaResults.length > 0 && (
              <div className="absolute left-0 right-0 top-12 z-40 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                {areaResults.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setTargetLat(r.lat)
                      setTargetLon(r.lon)
                      setTargetLabel(r.name)
                      setAreaQuery(r.name)
                      setAreaResults([])
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100"
                  >
                    <span className="font-medium text-slate-900">{r.name}</span>
                    <span className="ml-2 shrink-0 text-xs text-slate-400 tabular-nums">
                      {r.lat.toFixed(4)}, {r.lon.toFixed(4)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Main Split: Live Map + Dispatch Panel */}
          <div className="grid items-stretch gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <LeafletZoneMap
                centerLat={targetLat}
                centerLon={targetLon}
                cityDisplay={targetLabel}
                radiusKm={radiusKm}
                citizens={citizens}
                calls={visibleCalls}
                onCenterChange={(lat, lon) => {
                  setTargetLat(lat)
                  setTargetLon(lon)
                  setTargetLabel(`Pinned zone (${lat.toFixed(4)}, ${lon.toFixed(4)})`)
                }}
                interactiveHint={`Click anywhere to move zone · Black dots show live citizen GPS locations`}
                heightClass="h-[460px]"
              />
            </div>

            <aside className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white lg:col-span-4">
              <div className="flex-1 space-y-5 p-5">
                <div className="border-b border-slate-100 pb-3.5">
                  <h2 className="text-sm font-semibold text-slate-900">Dispatch safety check-in</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Calls citizens inside the dashed perimeter in their saved language.
                  </p>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-medium text-slate-700">Emergency category</label>
                  <div className="grid grid-cols-2 gap-2">
                    {LAUNCH_MODES.map((m) => {
                      const active = selectedHazard === m
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSelectedHazard(m)}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <HazardIcon mode={m} className="h-3.5 w-3.5 shrink-0" />
                          <span>{HAZARD_META[m].short}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">Alert reason</label>
                    <span className="text-[11px] text-slate-400">{selectedHazard === 'custom' ? 'Required' : 'Optional'}</span>
                  </div>
                  <textarea
                    rows={2}
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    placeholder={
                      selectedHazard === 'custom'
                        ? 'e.g., Gas leak near Sitabuldi Market'
                        : 'Spoken context for dispatch operator'
                    }
                    className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                  {selectedHazard === 'custom' && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {CUSTOM_SUGGESTIONS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setCustomReason(s)}
                          className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">Target radius</label>
                    <span className="rounded-md bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700 tabular-nums">
                      {radiusKm % 1 === 0 ? `${radiusKm} km` : `${radiusKm.toFixed(1)} km`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={25}
                    step={0.5}
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    className="radius-slider w-full"
                    style={{
                      background: `linear-gradient(to right, #dc2626 0%, #dc2626 ${sliderPct}%, #e2e8f0 ${sliderPct}%, #e2e8f0 100%)`,
                    }}
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-slate-400 tabular-nums">
                    <span>0.5 km</span>
                    <span>5 km</span>
                    <span>15 km</span>
                    <span>25 km</span>
                  </div>
                  <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    <strong className="text-slate-900 tabular-nums">
                      {inZoneCitizens.length} of {citizens.length}
                    </strong>{' '}
                    live citizen(s) inside this zone.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-slate-100 px-5 py-4">
                {feedback && (
                  <div
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                      feedback.type === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {feedback.type === 'ok' ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{feedback.text}</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={launching}
                  onClick={handleLaunch}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-red-600 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                >
                  {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneCall className="h-4 w-4" />}
                  Dispatch calls ({inZoneCitizens.length})
                </button>
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* TAB 2: RESPONSE QUEUE */}
      {nav === 'queue' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Needs assistance</p>
              <p className="mt-1 text-3xl font-semibold text-red-600 tabular-nums">{counts.help}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">No answer (30s)</p>
              <p className="mt-1 text-3xl font-semibold text-amber-600 tabular-nums">{counts.no_answer}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Active calls</p>
              <p className="mt-1 text-3xl font-semibold text-slate-900 tabular-nums">{counts.calling}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Confirmed safe</p>
              <p className="mt-1 text-3xl font-semibold text-emerald-600 tabular-nums">{counts.safe}</p>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {campaign ? (
                  <>
                    <HazardBadge mode={campaign.hazard} />
                    {campaign.customReason && <span className="text-xs font-medium text-slate-600">· {campaign.customReason}</span>}
                    <button
                      type="button"
                      onClick={() => endCampaign(campaign.id)}
                      className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3 w-3" /> End dispatch
                    </button>
                  </>
                ) : (
                  <span className="text-sm font-semibold text-slate-600">No active dispatch campaign</span>
                )}
              </div>

              <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
                {[
                  { id: 'action', label: `Needs Action (${counts.help + counts.no_answer})` },
                  { id: 'calling', label: `Active (${counts.calling})` },
                  { id: 'safe', label: `Safe (${counts.safe})` },
                  { id: 'all', label: `All (${counts.total})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setQueueTab(t.id as 'action' | 'calling' | 'safe' | 'all')}
                    className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition ${
                      queueTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredCalls.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 px-6 py-12 text-center text-sm text-slate-500">
                {visibleCalls.length === 0
                  ? 'Launch a check-in from Live Map & Dispatch to populate the response queue.'
                  : 'No calls match this filter.'}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredCalls.map((c) => (
                  <TriageCard key={c.id} call={c} onSimulate={handleSimulate} />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: CITIZENS DIRECTORY */}
      {nav === 'residents' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Registered Citizens ({citizens.length})</h2>
              <p className="text-xs text-slate-500">Updates automatically when a citizen changes their GPS or street pin.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedDemo}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" /> Add 4 sample citizens
              </button>
              {hasDemoResidents && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleClearDemo}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Clear
                </button>
              )}
            </div>
          </div>

          {citizens.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              No citizens registered in {cityShort} yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Citizen</th>
                    <th className="px-4 py-3">Live Street / Area</th>
                    <th className="px-4 py-3">Distance</th>
                    <th className="px-4 py-3">Language</th>
                    <th className="px-4 py-3">Optional Priority</th>
                    <th className="px-6 py-3 text-right">Map</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {citizens.map((c) => {
                    const dist = haversineKm(targetLat, targetLon, c.lat, c.lon)
                    const inZone = dist <= radiusKm
                    return (
                      <tr key={c.uid} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3.5">
                          <div className="font-semibold text-slate-900">{c.name}</div>
                          <div className="text-xs text-slate-400">{c.phone || c.email}</div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-slate-800">{c.cityDisplay}</div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {c.lat.toFixed(5)}, {c.lon.toFixed(5)}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                              inZone ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {dist.toFixed(2)} km {inZone ? '· In zone' : ''}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold uppercase text-slate-600">{c.language}</td>
                        <td className="px-4 py-3.5 text-xs text-slate-500">
                          {c.tags?.length ? c.tags.join(', ').replace(/_/g, ' ') : '—'}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setTargetLat(c.lat)
                              setTargetLon(c.lon)
                              setTargetLabel(c.cityDisplay)
                              setNav('map')
                            }}
                            className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Focus
                          </button>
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
    </AppShell>
  )
}
