'use client'

import { useEffect, useMemo, useState } from 'react'
import { signOut } from 'firebase/auth'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  Gauge,
  Loader2,
  LogOut,
  MapPin,
  PhoneCall,
  PhoneIncoming,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
import { HazardBadge, HazardIcon } from './HazardBadge'
import { LeafletZoneMap } from './LeafletZoneMap'
import { TriageCard } from './TriageCard'

const LAUNCH_MODES: HazardMode[] = ['flood', 'heatwave', 'storm', 'custom']
const CUSTOM_SUGGESTIONS = ['Building fire', 'Gas leak', 'Evacuation order', 'Road collapse']

function aqiLabel(aqi: number): { text: string; cls: string } {
  if (aqi <= 50) return { text: 'Good', cls: 'bg-emerald-50 text-emerald-700' }
  if (aqi <= 100) return { text: 'Moderate', cls: 'bg-amber-50 text-amber-800' }
  if (aqi <= 150) return { text: 'Sensitive', cls: 'bg-orange-50 text-orange-700' }
  return { text: 'Unhealthy', cls: 'bg-rose-50 text-rose-700' }
}

function windLabel(gusts: number): { text: string; cls: string } {
  if (gusts < 25) return { text: 'Calm', cls: 'bg-emerald-50 text-emerald-700' }
  if (gusts < 45) return { text: 'Breezy', cls: 'bg-sky-50 text-sky-700' }
  if (gusts < 65) return { text: 'Strong', cls: 'bg-amber-50 text-amber-800' }
  return { text: 'Severe', cls: 'bg-rose-50 text-rose-700' }
}

export function CommandCenter({ profile }: { profile: UserProfile }) {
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
  const [queueTab, setQueueTab] = useState<'action' | 'calling' | 'safe' | 'all'>('all')
  const [launching, setLaunching] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [aiProvider, setAiProvider] = useState<string>('groq')
  const [aiModel, setAiModel] = useState<string>('qwen/qwen3.8-27b')
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const fetchHazards = async () => {
    setLoadingHz(true)
    try {
      const [hzRes, healthRes] = await Promise.all([
        fetch(`/api/hazards/live?lat=${targetLat}&lon=${targetLon}`),
        fetch('/api/health'),
      ])
      if (hzRes.ok) setHazards(await hzRes.json())
      if (healthRes.ok) {
        const h = await healthRes.json()
        setAiProvider(h.ai_provider || 'fallback')
        setAiModel(h.ai_model || '')
      }
    } finally {
      setLoadingHz(false)
    }
  }

  useEffect(() => {
    fetchHazards()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetLat, targetLon])

  useEffect(() => {
    const unsubCitizens = subscribeCityCitizens(profile.city, setCitizens)
    const unsubCamp = subscribeActiveCampaignForCity(profile.city, setCampaign)
    return () => {
      unsubCitizens()
      unsubCamp()
    }
  }, [profile.city])

  useEffect(() => {
    if (!campaign) {
      setCalls([])
      return
    }
    const unsub = subscribeCampaignCalls(campaign.id, setCalls)
    return () => unsub()
  }, [campaign])

  const inZoneCitizens = useMemo(
    () => citizens.filter((c) => haversineKm(targetLat, targetLon, c.lat, c.lon) <= radiusKm),
    [citizens, targetLat, targetLon, radiusKm]
  )

  const counts = useMemo(() => {
    const c = { total: 0, calling: 0, safe: 0, help: 0, no_answer: 0, skipped: 0 }
    for (const call of calls) {
      if (call.status === 'skipped_out_of_zone') c.skipped++
      else {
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

  const handleSeedDemo = async () => {
    setSeeding(true)
    setFeedback(null)
    try {
      const added = await seedDemoResidentsInCity({ ...profile, lat: targetLat, lon: targetLon })
      setFeedback({ type: 'ok', text: `Added ${added} demo residents around your selected map pin.` })
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to add demo residents.' })
    } finally {
      setSeeding(false)
    }
  }

  const handleClearDemo = async () => {
    setSeeding(true)
    setFeedback(null)
    try {
      const removed = await clearDemoResidentsInCity(profile.city)
      setFeedback({ type: 'ok', text: `Removed ${removed} demo resident(s).` })
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to remove demo residents.' })
    } finally {
      setSeeding(false)
    }
  }

  const handleLaunch = async () => {
    setFeedback(null)
    if (citizens.length === 0) {
      setFeedback({
        type: 'err',
        text: 'No citizens are registered in this city yet. Click "Add 4 Demo Residents" or sign up a Citizen tab in this city.',
      })
      return
    }
    if (selectedHazard === 'custom' && !customReason.trim()) {
      setFeedback({
        type: 'err',
        text: 'Please enter a short emergency reason for a Custom alert before calling citizens.',
      })
      return
    }
    if (inZoneCitizens.length === 0) {
      setFeedback({
        type: 'err',
        text: `0 of ${citizens.length} registered citizens are inside the ${radiusKm} km circle. Slide the radius wider or move the map pin closer.`,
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
        text: `Live AI call launched to ${inZoneCitizens.length} citizen(s) within ${radiusKm} km${customReason.trim() ? ` · "${customReason.trim()}"` : ''}.`,
      })
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not launch campaign. Check Firestore rules and try again.',
      })
    } finally {
      setLaunching(false)
    }
  }

  const handleSimulate = async (call: CallDoc, scenario: 'trapped' | 'dizzy_heat' | 'safe' | 'no_answer') => {
    const score = campaign?.hazardScore ?? 50
    if (scenario === 'no_answer') {
      await markCallOutcome(call.campaignId, call, 'no_answer', 'Simulated 30s unanswered call during active alert.', score)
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
      await updateCallAfterTurn(call.campaignId, call.citizenUid, {
        history: [
          ...call.history,
          { role: 'user', text, timestamp: now },
          { role: 'ai', text: json.ai?.reply || 'Updated.', timestamp: now },
        ],
        englishTranslation: json.ai?.english_translation || text,
        triage: json.ai?.triage,
        status: json.status === 'safe' ? 'safe' : 'help',
        aiProvider: json.ai?.provider || 'fallback',
        aiModel: json.ai?.model || 'deterministic-local-rules',
        priorityScore: json.priority_score ?? 50,
      })
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-7xl px-5 py-6 sm:px-8">
      {/* Command Header */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/20">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                Lifeline<span className="text-rose-600">X</span> Command
              </h1>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                {profile.agencyName || 'Verified Authority'}
              </span>
              <span className="hidden items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 sm:inline-flex">
                <Sparkles className="h-3 w-3" /> {aiProvider}
                {aiModel ? ` · ${aiModel.split('/').pop()}` : ''}
              </span>
            </div>
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-slate-500">
              <MapPin className="h-3.5 w-3.5 text-rose-500" />
              {profile.cityDisplay} · Jurisdiction scoped
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedDemo}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs ring-1 ring-slate-200 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <UserPlus className="h-3.5 w-3.5 text-emerald-600" /> Add 4 Demo Residents
          </button>
          {hasDemoResidents && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleClearDemo}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-slate-500 shadow-xs ring-1 ring-slate-200 transition hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear Demo
            </button>
          )}
          <button
            type="button"
            onClick={fetchHazards}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-xs ring-1 ring-slate-200 transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingHz ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => signOut(getFirebaseAuth())}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-xs ring-1 ring-slate-200 transition hover:text-rose-600"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </header>

      {/* Open-Meteo Threshold ADVISORY BANNER (Strictly advisory-only) */}
      {weatherAdvisory && hazards && (
        <div className="anim-rise mb-5 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 p-5 shadow-sm">
          <div className="flex items-start gap-3.5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-500 text-white shadow-sm">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
                Open-Meteo Advisory Alert · No Calls Placed Automatically
              </p>
              <h2 className="mt-0.5 text-base font-extrabold text-slate-900">
                Elevated {HAZARD_META[hazards.dominant_hazard].label} risk ({hazards.overall_score}/100)
              </h2>
              <p className="text-xs text-amber-900/80">
                Review the live readings below. Only you can authorize launching AI check-in calls.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedHazard(hazards.dominant_hazard)}
            className="cursor-pointer rounded-full bg-amber-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700"
          >
            Select {HAZARD_META[hazards.dominant_hazard].short}
          </button>
        </div>
      )}

      {/* Proper Open-Meteo Live Weather & Risk Panel */}
      <section className="soft-card mb-6 overflow-hidden rounded-3xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5">
              <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${weatherAdvisory ? 'bg-amber-500' : 'bg-emerald-500'}`} />
              <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${weatherAdvisory ? 'bg-amber-500' : 'bg-emerald-500'}`} />
            </span>
            <h2 className="text-sm font-extrabold text-slate-900">Open-Meteo Live Environmental Intelligence</h2>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">
              Advisory only · Never auto-calls
            </span>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {hazards ? `Pinned: ${targetLat.toFixed(3)}, ${targetLon.toFixed(3)} · ${hazards.weather.condition}` : 'Loading live feed…'}
          </span>
        </div>

        <div className="grid grid-cols-2 divide-y divide-slate-100 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
          {/* Overall risk gauge */}
          <div className="col-span-2 p-5 sm:col-span-1">
            <div className="flex items-center justify-between">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white">
                <Activity className="h-4 w-4" />
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  weatherAdvisory ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {hazards ? hazards.overall_level : '—'}
              </span>
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-500">Risk Index</p>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {hazards ? hazards.overall_score : '—'}
              </span>
              <span className="text-xs font-medium text-slate-400">/ {hazards?.auto_trigger_threshold ?? 70} alert</span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  weatherAdvisory ? 'bg-gradient-to-r from-amber-500 to-rose-500' : 'bg-gradient-to-r from-emerald-500 to-sky-500'
                }`}
                style={{ width: `${riskPct}%` }}
              />
            </div>
          </div>

          {/* Temperature */}
          <div className="p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <Thermometer className="h-4 w-4" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                {hazards ? `${hazards.weather.humidity_pct}% RH` : '—'}
              </span>
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-500">Temperature</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {hazards ? `${hazards.weather.temperature_c}°C` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {hazards ? `Feels like ${hazards.weather.apparent_temperature_c}°C` : 'Fetching…'}
            </p>
          </div>

          {/* Rain & River */}
          <div className="p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <CloudRain className="h-4 w-4" />
              </span>
              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
                24h: {hazards ? `${hazards.weather.next_24h_rain_mm}mm` : '—'}
              </span>
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-500">Rain &amp; River</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {hazards ? `${hazards.weather.precipitation_mm} mm` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {hazards ? `Flow ${hazards.flood.river_discharge_m3s} m³/s` : 'Fetching…'}
            </p>
          </div>

          {/* Wind */}
          <div className="p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                <Wind className="h-4 w-4" />
              </span>
              {hazards && (
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${windLabel(hazards.weather.wind_gusts_kmh).cls}`}>
                  {windLabel(hazards.weather.wind_gusts_kmh).text}
                </span>
              )}
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-500">Wind Gusts</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {hazards ? `${hazards.weather.wind_gusts_kmh}` : '—'}
              <span className="ml-1 text-xs font-semibold text-slate-400">km/h</span>
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {hazards ? `Sustained ${hazards.weather.wind_kmh} km/h` : 'Fetching…'}
            </p>
          </div>

          {/* Air Quality */}
          <div className="p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <Gauge className="h-4 w-4" />
              </span>
              {hazards && (
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${aqiLabel(hazards.air_quality.us_aqi).cls}`}>
                  {aqiLabel(hazards.air_quality.us_aqi).text}
                </span>
              )}
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-500">Air Quality</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {hazards ? `${hazards.air_quality.us_aqi}` : '—'}
              <span className="ml-1 text-xs font-semibold text-slate-400">AQI</span>
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {hazards ? `PM2.5 ${hazards.air_quality.pm2_5} µg/m³` : 'Fetching…'}
            </p>
          </div>
        </div>
      </section>

      {/* Main Split: Real OpenStreetMap + Redesigned Launch Panel */}
      <div className="mb-6 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 xl:col-span-8">
          <LeafletZoneMap
            centerLat={targetLat}
            centerLon={targetLon}
            cityDisplay={profile.cityDisplay}
            radiusKm={radiusKm}
            citizens={citizens}
            calls={visibleCalls}
            onCenterChange={(lat, lon) => {
              setTargetLat(lat)
              setTargetLon(lon)
            }}
            interactiveHint={`Click anywhere on the map to reposition the ${radiusKm.toFixed(1)} km alert zone`}
            heightClass="h-[460px]"
          />
        </div>

        <aside className="soft-card flex flex-col justify-between overflow-hidden rounded-3xl lg:col-span-5 xl:col-span-4">
          <div>
            {/* Panel header */}
            <div className="border-b border-slate-100 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 px-6 py-5 text-white">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-rose-200">
                  <Radio className="h-3 w-3" /> Authority Dispatch
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                  <Users className="h-3.5 w-3.5" /> {inZoneCitizens.length}/{citizens.length} in zone
                </span>
              </div>
              <h2 className="mt-2.5 text-lg font-extrabold">Launch safety check-in</h2>
              <p className="mt-0.5 text-xs text-slate-300">
                Calls every citizen inside your chosen circle in their saved language.
              </p>
            </div>

            <div className="space-y-5 p-6">
              {/* Step 1: Emergency type (NO Wellness Check) */}
              <div>
                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
                  1. Emergency type
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {LAUNCH_MODES.map((m) => {
                    const active = selectedHazard === m
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSelectedHazard(m)}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left text-xs font-bold transition ${
                          active
                            ? 'border-rose-600 bg-rose-600 text-white shadow-md shadow-rose-600/20'
                            : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <HazardIcon mode={m} className="h-4 w-4 shrink-0" />
                        <span>{HAZARD_META[m].short}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Step 2: Optional / Custom Reason */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    2. Reason / alert note
                  </label>
                  <span className="text-[11px] font-medium text-slate-400">
                    {selectedHazard === 'custom' ? 'Required for custom' : 'Optional'}
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  placeholder={
                    selectedHazard === 'custom'
                      ? 'e.g., Gas leak near Sitabuldi market — please evacuate north.'
                      : 'Optional detail spoken by AI (e.g., Dam gate opened near riverbank)'
                  }
                  className="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-rose-500 focus:bg-white focus:outline-none"
                />
                {selectedHazard === 'custom' && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {CUSTOM_SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setCustomReason(s)}
                        className="cursor-pointer rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        + {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Step 3: Smooth Radius Slider */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    3. Target radius
                  </label>
                  <span className="rounded-full bg-rose-50 px-3 py-0.5 text-sm font-extrabold text-rose-600 tabular-nums ring-1 ring-rose-200">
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
                    background: `linear-gradient(to right, #e11d48 0%, #e11d48 ${sliderPct}%, #e2e8f0 ${sliderPct}%, #e2e8f0 100%)`,
                  }}
                />
                <div className="mt-1.5 flex justify-between text-[11px] font-medium text-slate-400 tabular-nums">
                  <span>0.5 km</span>
                  <span>5 km</span>
                  <span>15 km</span>
                  <span>25 km</span>
                </div>
                <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <strong className={inZoneCitizens.length > 0 ? 'text-emerald-700' : 'text-amber-700'}>
                    {inZoneCitizens.length} of {citizens.length}
                  </strong>{' '}
                  registered citizen(s) in {profile.cityDisplay} fall inside this circle.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-100 bg-slate-50/50 p-5">
            {feedback && (
              <div
                className={`flex items-start gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-semibold ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                    : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                }`}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <button
              type="button"
              disabled={launching}
              onClick={handleLaunch}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-600 to-rose-700 py-3.5 text-sm font-bold text-white shadow-lg shadow-rose-600/25 transition hover:from-rose-700 hover:to-rose-800 active:scale-[0.98] disabled:opacity-50"
            >
              {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneCall className="h-4 w-4" />}
              Call {inZoneCitizens.length > 0 ? `${inZoneCitizens.length} citizen${inZoneCitizens.length === 1 ? '' : 's'} in zone` : 'citizens in zone'}
            </button>

            {campaign && (
              <button
                type="button"
                onClick={() => endCampaign(campaign.id)}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-white py-2.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" /> End active campaign
              </button>
            )}
          </div>
        </aside>
      </div>

      {/* Rich KPI Summary Cards */}
      <section className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="soft-card soft-card-hover flex items-center justify-between rounded-2xl p-5">
          <div>
            <p className="text-xs font-semibold text-slate-500">Needs rescue</p>
            <p className="mt-1 text-3xl font-extrabold text-rose-600 tabular-nums">{counts.help}</p>
          </div>
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </span>
        </div>
        <div className="soft-card soft-card-hover flex items-center justify-between rounded-2xl p-5">
          <div>
            <p className="text-xs font-semibold text-slate-500">No answer (30s)</p>
            <p className="mt-1 text-3xl font-extrabold text-amber-600 tabular-nums">{counts.no_answer}</p>
          </div>
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-600">
            <AlertTriangle className="h-6 w-6" />
          </span>
        </div>
        <div className="soft-card soft-card-hover flex items-center justify-between rounded-2xl p-5">
          <div>
            <p className="text-xs font-semibold text-slate-500">Currently calling</p>
            <p className="mt-1 text-3xl font-extrabold text-sky-600 tabular-nums">{counts.calling}</p>
          </div>
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-sky-50 text-sky-600">
            <PhoneIncoming className="h-6 w-6" />
          </span>
        </div>
        <div className="soft-card soft-card-hover flex items-center justify-between rounded-2xl p-5">
          <div>
            <p className="text-xs font-semibold text-slate-500">Confirmed safe</p>
            <p className="mt-1 text-3xl font-extrabold text-emerald-600 tabular-nums">{counts.safe}</p>
          </div>
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" />
          </span>
        </div>
      </section>

      {/* Exception-Only Queue with Clean Filter Tabs */}
      <section className="soft-card rounded-3xl p-6 sm:p-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-extrabold text-slate-900">Response queue</h2>
            {campaign && <HazardBadge mode={campaign.hazard} />}
            {campaign?.customReason && (
              <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
                &ldquo;{campaign.customReason}&rdquo;
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-full bg-slate-100 p-1">
            {[
              { id: 'action', label: `Needs Action (${counts.help + counts.no_answer})` },
              { id: 'calling', label: `Calling (${counts.calling})` },
              { id: 'safe', label: `Safe (${counts.safe})` },
              { id: 'all', label: `All (${counts.total})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setQueueTab(t.id as 'action' | 'calling' | 'safe' | 'all')}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  queueTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {visibleCalls.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 px-6 py-12 text-center">
            <p className="text-sm font-bold text-slate-800">
              {citizens.length === 0 ? `No citizens registered in ${profile.cityDisplay} yet` : 'Ready to launch check-in calls'}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              {citizens.length === 0
                ? 'Click "Add 4 Demo Residents" above to populate real Firestore citizens inside your map circle, or register a Citizen account in this city.'
                : 'Choose an emergency type, slide the target radius, and click "Call citizens in zone" to start live AI safety calls.'}
            </p>
          </div>
        ) : filteredCalls.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 px-6 py-10 text-center text-sm text-slate-500">
            No callers in this filter right now.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredCalls.map((c) => (
              <TriageCard key={c.id} call={c} onSimulate={handleSimulate} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
