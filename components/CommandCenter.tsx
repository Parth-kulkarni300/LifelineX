'use client'

import { useEffect, useMemo, useState } from 'react'
import { signOut } from 'firebase/auth'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Copy,
  ExternalLink,
  Gauge,
  Loader2,
  LogOut,
  MapPin,
  Phone,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Trash2,
  UserPlus,
  Wind,
  X,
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
  redialSingleCall,
  seedDemoResidentsInCity,
  subscribeActiveCampaignForCity,
  subscribeCampaignCalls,
  subscribeCityCitizens,
} from '@/lib/db'
import { HazardIcon } from './HazardBadge'
import { LeafletZoneMap } from './LeafletZoneMap'

const LAUNCH_MODES: HazardMode[] = ['flood', 'heatwave', 'storm', 'custom']
const PRESET_RADII = [1, 3, 5]

export function CommandCenter({ profile }: { profile: UserProfile }) {
  const [hazards, setHazards] = useState<LiveHazards | null>(null)
  const [loadingHz, setLoadingHz] = useState(false)
  const [citizens, setCitizens] = useState<UserProfile[]>([])
  const [campaign, setCampaign] = useState<CampaignDoc | null>(null)
  const [calls, setCalls] = useState<CallDoc[]>([])
  const [selectedHazard, setSelectedHazard] = useState<HazardMode>('custom')
  const [customReason, setCustomReason] = useState('')
  const [radiusKm, setRadiusKm] = useState<number>(3)
  const [targetLat, setTargetLat] = useState<number>(profile.lat)
  const [targetLon, setTargetLon] = useState<number>(profile.lon)
  const [targetLabel, setTargetLabel] = useState<string>(profile.cityDisplay)
  const [focusPoint, setFocusPoint] = useState<{ lat: number; lon: number; key: number } | null>(null)
  const epicenterLocked = Boolean(campaign)
  const [dispatchInfo, setDispatchInfo] = useState<{
    name: string
    statusLabel: string
    phone: string
    tags: string[]
    area: string
    lat: number
    lon: number
    note: string
    reasoning?: string
    language?: string
    distanceKm?: number
  } | null>(null)
  const [copiedKey, setCopiedKey] = useState<string>('')
  const [launching, setLaunching] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  useEffect(() => {
    if (window.innerWidth < 768) {
      setLeftOpen(false)
      setRightOpen(false)
    }
  }, [])
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Quick area search bar inside left sidebar above hazards
  const [areaQuery, setAreaQuery] = useState('')
  const [areaResults, setAreaResults] = useState<Array<{ name: string; short_name: string; lat: number; lon: number }>>([])
  const [searchingArea, setSearchingArea] = useState(false)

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
    // Keep epicenter pinned & locked to the active campaign's exact zone
    if (Number.isFinite(campaign.lat) && Number.isFinite(campaign.lon)) {
      setTargetLat(campaign.lat)
      setTargetLon(campaign.lon)
    }
    if (Number.isFinite(campaign.radiusKm)) {
      setRadiusKm(campaign.radiusKm)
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

  // Right sidebar shows CITIZEN SOS alerts immediately + danger/unanswered callers during an active campaign
  const liveSosCitizens = useMemo(() => citizens.filter((c) => Boolean(c.sosActive)), [citizens])

  const dangerCalls = useMemo(
    () =>
      campaign
        ? visibleCalls
            .filter((c) => c.status === 'help' || c.status === 'no_answer')
            .sort((a, b) => {
              const aNear = (a.distanceKm ?? 999) < 1 ? 1 : 0
              const bNear = (b.distanceKm ?? 999) < 1 ? 1 : 0
              if (bNear !== aNear) return bNear - aNear
              return (b.priorityScore || 0) - (a.priorityScore || 0) || (b.updatedAt || '').localeCompare(a.updatedAt || '')
            })
        : [],
    [campaign, visibleCalls]
  )

  const totalQueueCount = liveSosCitizens.length + dangerCalls.length

  const hasDemoResidents = useMemo(() => citizens.some((c) => c.isDemo), [citizens])
  const weatherAdvisory = Boolean(hazards && hazards.overall_score >= hazards.auto_trigger_threshold)
  const sliderPct = ((radiusKm - 0.5) / (25 - 0.5)) * 100
  const cityShort = profile.cityDisplay.split(',')[0].trim()

  const searchCityArea = async () => {
    const raw = areaQuery.trim()
    if (raw.length < 2) return
    setSearchingArea(true)
    try {
      const q = raw.toLowerCase().includes(cityShort.toLowerCase()) ? raw : `${raw}, ${cityShort}`
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`)
      if (res.ok) {
        const j = await res.json()
        setAreaResults(j.results || [])
      }
    } finally {
      setSearchingArea(false)
    }
  }

  const handleSeedDemo = async () => {
    setSeeding(true)
    setFeedback(null)
    try {
      const added = await seedDemoResidentsInCity({ ...profile, lat: targetLat, lon: targetLon })
      setFeedback({ type: 'ok', text: `Added ${added} sample residents nearby.` })
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to add residents.' })
    } finally {
      setSeeding(false)
    }
  }

  const handleClearDemo = async () => {
    setSeeding(true)
    try {
      await clearDemoResidentsInCity(profile.city)
    } finally {
      setSeeding(false)
    }
  }

  const handleLaunch = async () => {
    setFeedback(null)
    if (citizens.length === 0) {
      setFeedback({ type: 'err', text: 'No citizens registered yet. Add sample citizens or sign up a Citizen tab.' })
      return
    }
    if (selectedHazard === 'custom' && !customReason.trim()) {
      setFeedback({ type: 'err', text: 'Enter an alert reason for Custom mode (e.g., Gas Leak).' })
      return
    }
    if (inZoneCitizens.length === 0) {
      setFeedback({ type: 'err', text: `0 citizens inside ${radiusKm} km. Expand radius or click closer on map.` })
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
        hazardArea: targetLabel,
      })
      setFeedback({ type: 'ok', text: `AI calls initiated to ${inZoneCitizens.length} citizen(s).` })
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Dispatch failed.' })
    } finally {
      setLaunching(false)
    }
  }

  const handleMarkSafe = async (call: CallDoc) => {
    await markCallOutcome(
      call.campaignId,
      call,
      'safe',
      'Marked safe by command dispatcher.',
      campaign?.hazardScore ?? 60
    )
  }

  return (
    <div className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-slate-100">
      {/* FULL-SPREAD OPENSTREETMAP FILLING 100% OF VIEWPORT */}
      <div className="absolute inset-0 isolate z-0 [&_.leaflet-bottom.leaflet-right]:bottom-[74px] md:[&_.leaflet-bottom.leaflet-right]:bottom-0">
        <LeafletZoneMap
          centerLat={targetLat}
          centerLon={targetLon}
          cityDisplay={targetLabel}
          radiusKm={radiusKm}
          citizens={citizens}
          calls={visibleCalls}
          focusPoint={focusPoint}
          onCenterChange={
            epicenterLocked
              ? undefined
              : (lat, lon) => {
                  setTargetLat(lat)
                  setTargetLon(lon)
                  setTargetLabel(`Pinned (${lat.toFixed(4)}, ${lon.toFixed(4)})`)
                }
          }
          fullBleed
          radarRings
        />
      </div>

      {/* PANEL 1: TOP FROSTED GLASS BAR */}
      <header className="glass-panel relative z-30 mx-2.5 mt-2.5 flex h-13 shrink-0 items-center justify-between gap-2 rounded-2xl px-3 sm:mx-3 sm:mt-3 sm:h-14 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#dc2626] text-white shadow-sm shadow-red-600/30">
              <Activity className="h-4.5 w-4.5" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-slate-900">
              Lifeline<span className="text-[#dc2626]">X</span>
            </span>
          </div>
          <span className="hidden h-5 w-px bg-slate-300/70 md:block" />
          <div className="hidden min-w-0 items-center gap-2.5 md:flex">
            <span className="truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              Command Center // {cityShort}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-300/80 bg-emerald-50/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              System Online
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedDemo}
            className="hidden cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-700 backdrop-blur-sm transition hover:bg-white sm:inline-flex"
            title="Add 4 demo citizens nearby"
          >
            <UserPlus className="h-3.5 w-3.5" /> Add Demo
          </button>
          {hasDemoResidents && (
            <button
              type="button"
              onClick={handleClearDemo}
              className="grid h-8 w-8 cursor-pointer place-items-center rounded-xl border border-slate-200/90 bg-white/80 text-slate-500 hover:bg-white hover:text-red-600"
              title="Clear demo citizens"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!epicenterLocked) {
                setTargetLat(profile.lat)
                setTargetLon(profile.lon)
                setTargetLabel(profile.cityDisplay)
              }
              fetchHazards()
            }}
            className="grid h-8 w-8 cursor-pointer place-items-center rounded-xl border border-slate-200/90 bg-white/80 text-slate-600 hover:bg-white"
            title={epicenterLocked ? 'Refresh weather (epicenter locked)' : 'Reset center & refresh'}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingHz ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => signOut(getFirebaseAuth())}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white hover:text-red-600"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      {/* FLOATING MIDDLE WORKSPACE: LEFT GLASS + OPEN CENTER MAP + RIGHT GLASS */}
      <div className="pointer-events-none relative z-20 flex min-h-0 flex-1 items-stretch justify-between gap-2 p-2.5 sm:gap-3 sm:p-3">
        {/* PANEL 2: LEFT FLOATING GLASS SIDEBAR (COLLAPSIBLE + VISIBLE SCROLLBAR) */}
        {leftOpen ? (
          <aside className="glass-panel custom-scroll pointer-events-auto absolute inset-y-2.5 left-2.5 right-2.5 z-40 flex max-w-[340px] flex-col rounded-2xl p-4 transition-all md:static md:inset-auto md:z-auto md:w-[260px] md:max-w-full md:shrink-0 lg:w-[305px]">
            <div className="mb-3 flex items-center justify-between border-b border-slate-200/80 pb-2.5">
              <h2 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-900">
                Hazard Response Controls
              </h2>
              <button
                type="button"
                onClick={() => setLeftOpen(false)}
                className="grid h-6 w-6 cursor-pointer place-items-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                title="Collapse controls"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
            </div>

          {/* Search Bar above Hazard Types */}
          <div className="relative mb-4 space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Search Area</label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={areaQuery}
                  onChange={(e) => setAreaQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') searchCityArea()
                  }}
                  placeholder={`Area in ${cityShort}…`}
                  className="w-full rounded-xl border border-slate-200/90 bg-white/85 py-2 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={searchCityArea}
                disabled={searchingArea}
                className="cursor-pointer rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {searchingArea ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Go'}
              </button>
            </div>
            {areaResults.length > 0 && (
              <div className="absolute left-0 right-0 top-[66px] z-50 max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                {areaResults.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      if (epicenterLocked) {
                        setFocusPoint({ lat: r.lat, lon: r.lon, key: Date.now() })
                        setAreaResults([])
                        setFeedback({ type: 'ok', text: 'Map moved to searched area. Unlock epicenter to move the hazard circle.' })
                        return
                      }
                      setTargetLat(r.lat)
                      setTargetLon(r.lon)
                      setTargetLabel(r.name)
                      setAreaQuery(r.short_name)
                      setAreaResults([])
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-100"
                  >
                    <span className="truncate font-medium text-slate-900">{r.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Hazard Type */}
          <div className="space-y-2">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Hazard Type</label>
            <div className="grid grid-cols-2 gap-1.5">
              {LAUNCH_MODES.map((m) => {
                const active = selectedHazard === m
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSelectedHazard(m)}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11.5px] font-bold transition ${
                      active
                        ? 'border-red-300 bg-red-50/90 text-red-700 shadow-xs'
                        : 'border-slate-200/80 bg-white/75 text-slate-700 hover:bg-white'
                    }`}
                  >
                    <HazardIcon mode={m} className="h-3.5 w-3.5 shrink-0" />
                    <span>{HAZARD_META[m].short}</span>
                  </button>
                )
              })}
            </div>

            <input
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder={
                selectedHazard === 'custom'
                  ? 'Reason (e.g., Gas Leak / Fire)'
                  : 'Optional detail for call'
              }
              className="w-full rounded-xl border border-slate-200/90 bg-white/85 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Radius Selection */}
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Radius Selection</label>
              <span className="font-mono text-xs font-bold text-red-600 tabular-nums">{radiusKm.toFixed(1)} km</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {PRESET_RADII.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRadiusKm(r)}
                  className={`cursor-pointer rounded-xl border py-1.5 font-mono text-xs font-bold transition ${
                    radiusKm === r
                      ? 'border-red-400 bg-red-50/90 text-red-700 ring-1 ring-red-400/40'
                      : 'border-slate-200/80 bg-white/75 text-slate-600 hover:bg-white'
                  }`}
                >
                  {r} km
                </button>
              ))}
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
                background: `linear-gradient(to right, #dc2626 0%, #dc2626 ${sliderPct}%, rgba(148,163,184,0.35) ${sliderPct}%, rgba(148,163,184,0.35) 100%)`,
              }}
            />
          </div>

          {/* Target Audience */}
          <div className="mt-4 rounded-xl border border-slate-200/80 bg-white/65 px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Target Audience</div>
            <div className="mt-0.5 text-xs text-slate-700">
              Affected Citizens:{' '}
              <strong className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                {inZoneCitizens.length}
              </strong>{' '}
              <span className="text-[11px] text-slate-500">/ {citizens.length} in city</span>
            </div>
          </div>

          {feedback && (
            <div
              className={`mt-3 flex items-start gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800'
                  : 'border-red-200 bg-red-50/90 text-red-700'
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

          {/* Larger Primary Crimson Call Button */}
          <button
            type="button"
            disabled={launching}
            onClick={handleLaunch}
            className="mt-4 flex w-full shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#ef4444] py-4 text-[13px] font-extrabold uppercase tracking-wider text-white shadow-lg shadow-red-600/30 transition hover:from-[#b91c1c] hover:to-[#dc2626] disabled:opacity-50"
          >
            {launching ? <Loader2 className="h-5 w-5 animate-spin" /> : <PhoneCall className="h-5 w-5" />}
            Initiate AI Voice Calls
          </button>

          {campaign && (
            <button
              type="button"
              onClick={() => endCampaign(campaign.id)}
              className="mt-2.5 flex w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/80 py-2 text-[11px] font-semibold text-slate-700 hover:bg-white"
            >
              <RotateCcw className="h-3 w-3" /> End Active Campaign
            </button>
          )}

          {/* Call Metrics Ledger */}
          <div className="mt-5 border-t border-slate-200/70 pt-3.5">
            <div className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-600">Call Metrics</div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Total Dialed</dt>
                <dd className="font-mono font-bold text-slate-900 tabular-nums">{counts.total}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">In Danger / No Answer</dt>
                <dd className="font-mono font-bold text-red-600 tabular-nums">{counts.help + counts.no_answer}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Safe Verified</dt>
                <dd className="font-mono font-bold text-emerald-600 tabular-nums">{counts.safe}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">In Progress</dt>
                <dd className="font-mono font-bold text-blue-600 tabular-nums">{counts.calling}</dd>
              </div>
            </dl>
          </div>
        </aside>
        ) : (
          <div className={`pointer-events-auto flex shrink-0 items-start ${rightOpen ? 'hidden md:flex' : ''}`}>
            <button
              type="button"
              onClick={() => {
                setLeftOpen(true)
                if (window.innerWidth < 768) setRightOpen(false)
              }}
              className="glass-panel inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 transition hover:bg-white"
              title="Open controls"
            >
              Controls <ChevronRight className="h-4 w-4 text-slate-600" />
            </button>
          </div>
        )}

        {/* PANEL 4: CENTER BOTTOM FLOATING GLASS OPEN-METEO BAR */}
        <div className="@container hidden min-w-0 flex-1 items-end justify-center self-end md:flex">
          <section className="glass-panel pointer-events-auto max-h-full w-full max-w-[820px] overflow-y-auto rounded-2xl px-4 py-4 @2xl:px-6">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${weatherAdvisory ? 'animate-pulse bg-amber-500' : 'bg-emerald-500'}`} />
                <span className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-800">
                  Open-Meteo Live Telemetry &amp; Early Warning
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {targetLat.toFixed(4)}, {targetLon.toFixed(4)}
              </span>
            </div>

            {hazards ? (
              <div className="grid grid-cols-2 gap-x-3 gap-y-3 @md:grid-cols-3 @2xl:grid-cols-5">
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <Gauge className="h-3.5 w-3.5 text-slate-500" /> Air Quality
                  </div>
                  <div className="mt-0.5 font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                    {hazards.air_quality.us_aqi} <span className="text-[11px] font-semibold text-slate-500">AQI</span>
                  </div>
                  <div className="text-[10.5px] text-slate-600">PM2.5 {hazards.air_quality.pm2_5}</div>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <Thermometer className="h-3.5 w-3.5 text-orange-500" /> Apparent Temp
                  </div>
                  <div className="mt-0.5 font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                    {hazards.weather.apparent_temperature_c}°C
                  </div>
                  <div className="truncate text-[10.5px] text-slate-600">{hazards.weather.condition}</div>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <CloudRain className="h-3.5 w-3.5 text-sky-500" /> Rainfall Rate
                  </div>
                  <div className="mt-0.5 font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                    {hazards.weather.precipitation_mm} <span className="text-[11px] font-semibold text-slate-500">mm/h</span>
                  </div>
                  <div className="text-[10.5px] text-slate-600">24h: {hazards.weather.next_24h_rain_mm} mm</div>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <Wind className="h-3.5 w-3.5 text-teal-500" /> Risk Index
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-xl font-extrabold tabular-nums ${
                      weatherAdvisory ? 'text-red-600' : 'text-slate-900'
                    }`}
                  >
                    {hazards.overall_score}%
                  </div>
                  <div className="text-[10.5px] font-semibold text-slate-600">{hazards.overall_level}</div>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Trigger Advisory
                  </div>
                  <div className={`mt-1 text-sm font-extrabold ${weatherAdvisory ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {weatherAdvisory ? 'Approval Ready' : 'Standby'}
                  </div>
                  <div className="text-[10.5px] text-slate-600">
                    {weatherAdvisory ? 'Above 70 threshold' : 'Authority-only calls'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-2 text-xs text-slate-600">Loading live Open-Meteo conditions…</div>
            )}
          </section>
        </div>

        {/* PANEL 3: RIGHT FLOATING GLASS SIDEBAR (COLLAPSIBLE, DANGER ONLY!) */}
        {rightOpen ? (
          <aside className="glass-panel pointer-events-auto absolute inset-y-2.5 right-2.5 z-40 ml-auto flex w-[calc(100%-20px)] max-w-[340px] flex-col overflow-hidden rounded-2xl md:static md:inset-auto md:z-auto md:w-[260px] md:max-w-full md:shrink-0 lg:w-[325px]">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200/80 px-4 py-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRightOpen(false)}
                  className="grid h-6 w-6 cursor-pointer place-items-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                  title="Collapse queue"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <AlertTriangle className={`h-4 w-4 ${totalQueueCount > 0 ? 'animate-pulse text-red-600' : 'text-slate-400'}`} />
                <h2 className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-900">
                  Rescue Triage Queue
                </h2>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                  totalQueueCount > 0 ? 'bg-red-600 text-white' : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                {totalQueueCount}
              </span>
            </div>

          <div className="custom-scroll flex-1 space-y-3 p-4">
            {/* Live Citizen-Triggered SOS Cards */}
            {liveSosCitizens.map((c) => (
              <div
                key={`sos_${c.uid}`}
                className="rounded-xl border-2 border-red-400 bg-red-50 p-4 shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0 animate-pulse text-red-600" />
                    <h4 className="text-sm font-extrabold text-red-950">{c.name}</h4>
                  </div>
                  <span className="rounded-md bg-red-600 px-2 py-0.5 text-[9.5px] font-extrabold uppercase text-white">
                    Citizen SOS
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-900/80">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{c.cityDisplay}</span>
                </div>
                {c.sosNote && (
                  <p className="mt-2 rounded-lg bg-white px-3 py-2 text-xs italic text-slate-800 ring-1 ring-red-200">
                    &ldquo;{c.sosNote}&rdquo;
                  </p>
                )}
                <div className="mt-3 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFocusPoint({ lat: c.lat, lon: c.lon, key: Date.now() })
                      setDispatchInfo({
                        name: c.name,
                        statusLabel: 'CITIZEN SOS',
                        phone: c.phone || '',
                        tags: c.tags || [],
                        area: c.cityDisplay,
                        lat: c.lat,
                        lon: c.lon,
                        note: c.sosNote || 'Emergency SOS triggered by citizen.',
                        language: c.language,
                      })
                    }}
                    className="flex-1 cursor-pointer rounded-lg bg-red-600 py-2 text-xs font-bold text-white hover:bg-red-700"
                  >
                    Locate Pin
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const { updateUserProfile } = await import('@/lib/db')
                        await updateUserProfile(c.uid, { sosActive: false, sosNote: '', sosAt: '' })
                      } catch {
                        // ignore if rules not republished yet
                      }
                    }}
                    className="cursor-pointer rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}

            {totalQueueCount === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/80 bg-white/40 px-5 py-12 text-center">
                <span className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-white/80 text-emerald-600 shadow-xs">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <p className="text-xs font-bold text-slate-800">
                  {campaign ? 'No citizens in danger' : 'Queue Standing By'}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  {campaign
                    ? 'Active calls are running. Only callers needing rescue or unanswered after 30s will appear here.'
                    : 'Initiate AI voice calls to monitor alerts. Only citizens in danger will appear here.'}
                </p>
              </div>
            ) : (
              dangerCalls.map((call) => (
                <div
                  key={call.id}
                  className="rounded-xl border border-red-200/90 bg-white/85 p-4 shadow-sm backdrop-blur-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                      <h4 className="text-sm font-bold text-slate-900">{call.name}</h4>
                    </div>
                    <span className="rounded-md bg-red-100 px-2 py-0.5 text-[9.5px] font-bold uppercase text-red-700">
                      {call.status === 'no_answer' ? 'No Answer' : 'Emergency'}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                      {call.addressNote?.split(',')[0] || cityShort} ({call.distanceKm} km)
                      {call.distanceKm < 1 && (
                        <span className="ml-1 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                          &lt;1 km
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-[10px] font-semibold uppercase text-slate-500">{call.language}</span>
                  </div>

                  {(call.priorityQuote || call.englishTranslation) && (
                    <p className="mt-2 rounded-lg bg-red-50/70 px-3 py-2 text-xs italic text-slate-800 ring-1 ring-red-100">
                      &ldquo;{call.priorityQuote || call.englishTranslation}&rdquo;
                    </p>
                  )}

                  {call.triage?.reasoning && (
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{call.triage.reasoning}</p>
                  )}

                  <div className="mt-3 flex gap-1.5">
                    {call.status === 'no_answer' && (
                      <button
                        type="button"
                        onClick={() => {
                          void redialSingleCall(call.campaignId, call, campaign?.hazardScore ?? 60)
                          setFeedback({ type: 'ok', text: `Redialing ${call.name}…` })
                        }}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                        title={`Call ${call.name} again`}
                      >
                        <PhoneCall className="h-3.5 w-3.5" /> Call
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const liveCitizen = citizens.find((c) => c.uid === call.citizenUid)
                        setFocusPoint({ lat: call.lat, lon: call.lon, key: Date.now() })
                        setDispatchInfo({
                          name: call.name,
                          statusLabel: call.status === 'no_answer' ? 'NO ANSWER' : 'EMERGENCY',
                          phone: liveCitizen?.phone || call.phone || '',
                          tags: liveCitizen?.tags?.length ? liveCitizen.tags : call.tags || [],
                          area: liveCitizen?.cityDisplay || call.addressNote || cityShort,
                          lat: call.lat,
                          lon: call.lon,
                          note: call.priorityQuote || call.englishTranslation || '',
                          reasoning: call.triage?.reasoning,
                          language: call.language,
                          distanceKm: call.distanceKm,
                        })
                      }}
                      className="flex-1 cursor-pointer rounded-lg bg-red-600 py-2 text-xs font-bold text-white hover:bg-red-700"
                    >
                      Dispatch / Locate
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMarkSafe(call)}
                      className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Safe
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
        ) : (
          <div className={`pointer-events-auto ml-auto flex shrink-0 items-start ${leftOpen ? 'hidden md:flex' : ''}`}>
            <button
              type="button"
              onClick={() => {
                setRightOpen(true)
                if (window.innerWidth < 768) setLeftOpen(false)
              }}
              className="glass-panel inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 transition hover:bg-white"
              title="Open rescue queue"
            >
              <ChevronLeft className="h-4 w-4 text-slate-600" />
              Queue
              {totalQueueCount > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  {totalQueueCount}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* COMPACT MOBILE OPEN-METEO STRIP (visible only on < md when both drawers are closed) */}
      {!leftOpen && !rightOpen && (
        <div className="pointer-events-none relative z-20 px-2.5 pb-2.5 md:hidden">
          <div className="glass-panel pointer-events-auto flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5">
            {hazards ? (
              <>
                <div className="flex flex-col leading-tight">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">AQI</span>
                  <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">{hazards.air_quality.us_aqi}</span>
                </div>
                <span className="h-6 w-px bg-slate-200/80" />
                <div className="flex flex-col leading-tight">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Feels</span>
                  <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">{hazards.weather.apparent_temperature_c}°C</span>
                </div>
                <span className="h-6 w-px bg-slate-200/80" />
                <div className="flex flex-col leading-tight">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Rain</span>
                  <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">{hazards.weather.precipitation_mm}<span className="text-[10px] font-semibold text-slate-500">mm</span></span>
                </div>
                <span className="h-6 w-px bg-slate-200/80" />
                <div className="flex flex-col leading-tight">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Risk</span>
                  <span className={`font-mono text-sm font-extrabold tabular-nums ${weatherAdvisory ? 'text-red-600' : 'text-emerald-700'}`}>{hazards.overall_score}%</span>
                </div>
              </>
            ) : (
              <span className="text-[11px] font-medium text-slate-600">Loading live Open-Meteo telemetry…</span>
            )}
          </div>
        </div>
      )}

      {/* COMPACT DISPATCH / LOCATE BRIEF MODAL */}
      {dispatchInfo && (() => {
        const coordsStr = `${dispatchInfo.lat.toFixed(6)}, ${dispatchInfo.lon.toFixed(6)}`
        const gmapsUrl = `https://www.google.com/maps?q=${dispatchInfo.lat.toFixed(6)},${dispatchInfo.lon.toFixed(6)}`
        const tagLabelMap: Record<string, string> = {
          elderly: 'Older adult (65+)',
          living_alone: 'Living alone',
          mobility: 'Wheelchair / mobility help',
          wheelchair: 'Wheelchair / mobility help',
          medical_device: 'Medical device dependent',
        }
        const copyText = (val: string, key: string) => {
          navigator.clipboard?.writeText(val).catch(() => {})
          setCopiedKey(key)
          setTimeout(() => setCopiedKey(''), 1800)
        }
        const briefText = [
          `LIFELINEX DISPATCH — ${dispatchInfo.statusLabel}`,
          `Citizen: ${dispatchInfo.name}`,
          `Phone: ${dispatchInfo.phone || 'Not provided'}`,
          `Area: ${dispatchInfo.area}`,
          `GPS: ${coordsStr}`,
          `Google Maps: ${gmapsUrl}`,
          dispatchInfo.tags.length > 0 ? `Priority: ${dispatchInfo.tags.map((t) => tagLabelMap[t] || t.replace(/_/g, ' ')).join(', ')}` : '',
          dispatchInfo.note ? `Report: "${dispatchInfo.note}"` : '',
        ].filter(Boolean).join('\n')

        return (
          <div className="fixed inset-0 z-[1000] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-xs">
            <div className="anim-rise w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-start justify-between border-b border-slate-100 bg-red-50/80 px-5 py-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    <AlertTriangle className="h-3 w-3" /> {dispatchInfo.statusLabel}
                  </span>
                  <h3 className="mt-2 text-lg font-extrabold text-slate-900">{dispatchInfo.name}</h3>
                  <p className="text-xs text-slate-600">
                    {dispatchInfo.area}
                    {typeof dispatchInfo.distanceKm === 'number' ? ` · ${dispatchInfo.distanceKm} km from epicenter` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDispatchInfo(null)}
                  className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3.5 p-5">
                {/* Exact GPS Coordinates */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Exact GPS Coordinates</div>
                    <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">{coordsStr}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(coordsStr, 'gps')}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Copy className="h-3 w-3" /> {copiedKey === 'gps' ? 'Copied' : 'Copy'}
                  </button>
                </div>

                {/* Phone Number */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Citizen Phone</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">
                      {dispatchInfo.phone || 'Not provided'}
                    </div>
                  </div>
                  {dispatchInfo.phone && (
                    <a
                      href={`tel:${dispatchInfo.phone}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                    >
                      <Phone className="h-3 w-3" /> Call
                    </a>
                  )}
                </div>

                {/* Optional Priority Tags (shown ONLY if citizen added them) */}
                {dispatchInfo.tags.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Optional Priority</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {dispatchInfo.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-900"
                        >
                          {tagLabelMap[t] || t.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Report quote & reasoning */}
                {(dispatchInfo.note || dispatchInfo.reasoning) && (
                  <div className="rounded-xl border border-red-100 bg-red-50/50 px-3.5 py-2.5">
                    {dispatchInfo.note && (
                      <p className="text-xs font-medium italic text-slate-900">&ldquo;{dispatchInfo.note}&rdquo;</p>
                    )}
                    {dispatchInfo.reasoning && (
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{dispatchInfo.reasoning}</p>
                    )}
                  </div>
                )}

                {/* Primary Google Maps Action + Copy Brief */}
                <div className="flex gap-2 pt-1">
                  <a
                    href={gmapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Open in Google Maps
                  </a>
                  <button
                    type="button"
                    onClick={() => copyText(briefText, 'brief')}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" /> {copiedKey === 'brief' ? 'Copied!' : 'Copy Brief'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
