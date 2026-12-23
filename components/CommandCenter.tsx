'use client'

import { useEffect, useMemo, useState } from 'react'
import { signOut } from 'firebase/auth'
import {
  Activity,
  Loader2,
  LogOut,
  MapPin,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Volume2,
} from 'lucide-react'
import { CallDoc, CampaignDoc, DspMetrics, HazardMode, LiveHazards, UserProfile } from '@/lib/types'
import { HAZARD_META } from '@/lib/i18n'
import { getFirebaseAuth } from '@/lib/firebase'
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

function buildNoisyTestWav(): Blob {
  const sr = 16000
  const n = Math.floor(sr * 1.6)
  const samples = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const rumble = 4200 * Math.sin(2 * Math.PI * 90 * t) + 2800 * Math.sin(2 * Math.PI * 140 * t)
    const active = (t > 0.3 && t < 0.65) || (t > 0.95 && t < 1.35)
    const voice = active ? 9500 * Math.sin(2 * Math.PI * 820 * t) + 4500 * Math.sin(2 * Math.PI * 1240 * t) : 0
    const hiss = (Math.random() - 0.5) * 1400
    samples[i] = Math.max(-32768, Math.min(32767, Math.round(rumble + voice + hiss)))
  }
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const ws = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i))
  }
  ws(0, 'RIFF')
  v.setUint32(4, 36 + n * 2, true)
  ws(8, 'WAVE')
  ws(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, sr, true)
  v.setUint32(28, sr * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  ws(36, 'data')
  v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, samples[i], true)
  return new Blob([buf], { type: 'audio/wav' })
}

export function CommandCenter({ profile }: { profile: UserProfile }) {
  const [hazards, setHazards] = useState<LiveHazards | null>(null)
  const [loadingHz, setLoadingHz] = useState(false)
  const [citizens, setCitizens] = useState<UserProfile[]>([])
  const [campaign, setCampaign] = useState<CampaignDoc | null>(null)
  const [calls, setCalls] = useState<CallDoc[]>([])
  const [selectedHazard, setSelectedHazard] = useState<HazardMode>('flood')
  const [launching, setLaunching] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [aiProvider, setAiProvider] = useState<string>('fallback')
  const [dspResult, setDspResult] = useState<DspMetrics | null>(null)
  const [dspTesting, setDspTesting] = useState(false)

  const fetchHazards = async () => {
    setLoadingHz(true)
    try {
      const [hzRes, healthRes] = await Promise.all([
        fetch(`/api/hazards/live?lat=${profile.lat}&lon=${profile.lon}`),
        fetch('/api/health'),
      ])
      if (hzRes.ok) setHazards(await hzRes.json())
      if (healthRes.ok) {
        const h = await healthRes.json()
        setAiProvider(h.ai_provider || 'fallback')
      }
    } finally {
      setLoadingHz(false)
    }
  }

  useEffect(() => {
    fetchHazards()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.lat, profile.lon])

  // Real-time Firestore listener — ONLY citizens inside THIS authority's assigned city!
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
  const hasDemoResidents = useMemo(() => citizens.some((c) => c.isDemo), [citizens])

  const handleSeedDemo = async () => {
    setSeeding(true)
    try {
      await seedDemoResidentsInCity(profile)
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
    if (citizens.length === 0) {
      alert('No registered citizens in your city yet. Click "Seed 4 Demo Residents" or sign up a Citizen in this same city!')
      return
    }
    setLaunching(true)
    try {
      const score = hazards?.scores[selectedHazard]?.score ?? (selectedHazard === 'elderly' ? 40 : 82)
      const trigger = selectedHazard === 'elderly' ? 'caregiver_schedule' : 'authority'
      await launchFirestoreCampaign(profile, citizens, selectedHazard, trigger, score)
    } finally {
      setLaunching(false)
    }
  }

  const handleReset = async () => {
    if (!campaign) return
    await endCampaign(campaign.id)
  }

  const handleSimulate = async (call: CallDoc, scenario: 'trapped' | 'dizzy_heat' | 'safe' | 'no_answer') => {
    const score = campaign?.hazardScore ?? 50
    if (scenario === 'no_answer') {
      await markCallOutcome(call.campaignId, call, 'no_answer', 'Simulated 30s unanswered call during active hazard.', score)
      return
    }
    const phrases: Record<string, Record<string, string>> = {
      trapped: {
        en: 'Water is rising inside the ground floor, 3 of us are trapped and my mother uses a wheelchair!',
        es: '¡El agua está entrando en la planta baja, somos 3 personas atrapadas y mi madre usa silla de ruedas!',
        hi: 'नीचे की मंजिल में पानी भर रहा है, हम 3 लोग फंसे हैं और मेरी माँ व्हीलचेयर पर हैं!',
      },
      dizzy_heat: {
        en: 'My air conditioning stopped working, I feel dizzy, and I missed my morning medication.',
        es: 'Mi aire acondicionado dejó de funcionar, estoy mareado y no tomé mi medicina.',
        hi: 'एसी बंद हो गया है, मुझे बहुत चक्कर आ रहे हैं और मेरी सुबह की दवा छूट गई।',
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

  const testDsp = async () => {
    setDspTesting(true)
    try {
      const fd = new FormData()
      fd.append('audio', buildNoisyTestWav(), 'noisy_sample.wav')
      const res = await fetch('/api/audio/denoise', { method: 'POST', body: fd })
      if (res.ok) {
        const json = await res.json()
        setDspResult(json.metrics)
      }
    } finally {
      setDspTesting(false)
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-7xl px-4 py-5 sm:px-6">
      {/* Navbar */}
      <header className="glass-card mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-black text-white">
              Lifeline<span className="text-sky-400">X</span> Command Center
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
              <ShieldCheck className="h-3 w-3" /> Verified Authority
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            <MapPin className="mr-1 inline h-3 w-3 text-sky-400" />
            Jurisdiction: <strong className="text-slate-100">{profile.cityDisplay}</strong> ·{' '}
            {profile.agencyName || profile.name} · AI: <strong className="text-slate-200">{aiProvider}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedDemo}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
          >
            <UserPlus className="h-3.5 w-3.5" /> Seed 4 Demo Residents
          </button>
          {hasDemoResidents && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleClearDemo}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-red-400 hover:text-red-200"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear Demo
            </button>
          )}
          <button
            type="button"
            onClick={fetchHazards}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-sky-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingHz ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => signOut(getFirebaseAuth())}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-red-400 hover:text-red-200"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </header>

      {/* City-Only Live Open-Meteo Telemetry */}
      {hazards && (
        <section className="glass-card mb-5 grid grid-cols-2 gap-2.5 rounded-2xl p-4 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">City Risk</div>
            <div className={`mt-1 text-xl font-black ${hazards.overall_score >= 70 ? 'text-red-400' : hazards.overall_score >= 45 ? 'text-amber-300' : 'text-emerald-400'}`}>
              {hazards.overall_score}/100
            </div>
            <div className="text-[10px] text-slate-400">{hazards.overall_level} · {hazards.source}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Temperature</div>
            <div className="mt-1 text-xl font-black text-orange-300">{hazards.weather.temperature_c}°C</div>
            <div className="text-[10px] text-slate-400">Feels {hazards.weather.apparent_temperature_c}°C · {hazards.weather.humidity_pct}% RH</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Rain / River</div>
            <div className="mt-1 text-xl font-black text-sky-300">{hazards.weather.precipitation_mm} mm</div>
            <div className="text-[10px] text-slate-400">Flow {hazards.flood.river_discharge_m3s} m³/s</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Wind Gusts</div>
            <div className="mt-1 text-xl font-black text-yellow-300">{hazards.weather.wind_gusts_kmh} km/h</div>
            <div className="text-[10px] text-slate-400">{hazards.weather.condition}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Air Quality</div>
            <div className="mt-1 text-xl font-black text-purple-300">AQI {hazards.air_quality.us_aqi}</div>
            <div className="text-[10px] text-slate-400">PM2.5: {hazards.air_quality.pm2_5} µg/m³</div>
          </div>
        </section>
      )}

      {/* Real OpenStreetMap Leaflet Map — Full Width for Clarity */}
      <div className="mb-5">
        <LeafletZoneMap
          centerLat={profile.lat}
          centerLon={profile.lon}
          cityDisplay={profile.cityDisplay}
          radiusKm={profile.radiusKm || 3}
          citizens={citizens}
          calls={visibleCalls}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Launch Control + DSP Proof */}
        <div className="space-y-5 lg:col-span-4">
          <section className="glass-card rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Launch Check-In Campaign</h2>
              <span className="text-[11px] font-semibold text-sky-300">{citizens.length} in city</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['flood', 'heatwave', 'storm', 'elderly'] as HazardMode[]).map((m) => {
                const meta = HAZARD_META[m]
                const score = hazards?.scores[m]?.score ?? null
                const active = selectedHazard === m
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSelectedHazard(m)}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                      active ? 'bg-slate-800/90' : 'border-slate-800 bg-slate-950/50 hover:border-slate-600'
                    }`}
                    style={active ? { borderColor: meta.color } : undefined}
                  >
                    <div className="flex items-center justify-between">
                      <span style={{ color: meta.color }}>
                        <HazardIcon mode={m} className="h-4 w-4" />
                      </span>
                      {score !== null && (
                        <span className="text-[10px] font-bold text-slate-400">{m === 'elderly' ? 'Daily' : score}</span>
                      )}
                    </div>
                    <div className="mt-2 text-xs font-bold text-white">{meta.short}</div>
                  </button>
                )
              })}
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-400">{HAZARD_META[selectedHazard].description}</p>

            <div className="mt-4 space-y-2">
              <button
                type="button"
                disabled={launching}
                onClick={handleLaunch}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-3 text-xs font-extrabold text-white shadow-lg shadow-sky-500/25 hover:brightness-110 disabled:opacity-50"
              >
                {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneCall className="h-4 w-4" />}
                {selectedHazard === 'elderly' ? 'Start Scheduled Elderly Check-In' : 'Launch AI Check-In Calls (City)'}
              </button>

              {campaign && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> End Active Campaign
                </button>
              )}
            </div>
          </section>

          <section className="glass-card rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Volume2 className="h-4 w-4 text-emerald-400" />
                Acoustic DSP Filter Proof
              </h3>
              <button
                type="button"
                disabled={dspTesting}
                onClick={testDsp}
                className="cursor-pointer rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
              >
                {dspTesting ? 'Filtering…' : 'Run SNR Test'}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Runs real <code className="text-slate-300">scipy</code> 4th-order Butterworth bandpass (220–3400 Hz) + noise gate on a noisy WAV clip.
            </p>
            {dspResult && (
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-2.5 text-center">
                <div>
                  <div className="text-[9px] uppercase text-slate-400">Before</div>
                  <div className="text-sm font-black text-slate-200">{dspResult.snr_before_db} dB</div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-slate-400">After</div>
                  <div className="text-sm font-black text-emerald-300">{dspResult.snr_after_db} dB</div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-slate-400">Noise Cut</div>
                  <div className="text-sm font-black text-sky-300">{dspResult.noise_reduction_pct}%</div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right: Counters + AI-Ranked Queue */}
        <div className="space-y-5 lg:col-span-8">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">In-Zone Calls</div>
              <div className="mt-1 text-2xl font-black text-sky-300">{counts.total}</div>
              <div className="text-[10px] text-slate-500">{counts.skipped} outside zone</div>
            </div>
            <div className="glass-card rounded-2xl border-red-500/30 p-3.5">
              <div className="text-[10px] font-bold uppercase text-red-300">Needs Rescue</div>
              <div className="mt-1 text-2xl font-black text-red-400">{counts.help}</div>
              <div className="text-[10px] text-slate-500">AI-triaged distress</div>
            </div>
            <div className="glass-card rounded-2xl border-amber-500/30 p-3.5">
              <div className="text-[10px] font-bold uppercase text-amber-300">No Answer (30s)</div>
              <div className="mt-1 text-2xl font-black text-amber-300">{counts.no_answer}</div>
              <div className="text-[10px] text-slate-500">Welfare check queued</div>
            </div>
            <div className="glass-card rounded-2xl border-emerald-500/30 p-3.5">
              <div className="text-[10px] font-bold uppercase text-emerald-300">Confirmed Safe</div>
              <div className="mt-1 text-2xl font-black text-emerald-400">{counts.safe}</div>
              <div className="text-[10px] text-slate-500">Cleared</div>
            </div>
          </div>

          <section className="glass-card rounded-2xl p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
                  <Activity className="h-4 w-4 text-sky-400" />
                  AI-Prioritized Rescue & Welfare Queue
                </h2>
                <p className="text-xs text-slate-400">
                  {campaign
                    ? `Live Firestore Campaign · ${campaign.triggeredBy} · ${campaign.cityDisplay}`
                    : `Showing registered citizens in ${profile.cityDisplay} only — launch a campaign to start calls.`}
                </p>
              </div>
              {campaign && <HazardBadge mode={campaign.hazard} />}
            </div>

            {visibleCalls.length === 0 ? (
              citizens.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 px-6 py-12 text-center">
                  <UserPlus className="mx-auto mb-3 h-9 w-9 text-slate-600" />
                  <p className="text-sm font-bold text-white">No Citizens Registered in {profile.cityDisplay} Yet</p>
                  <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
                    Sign up a Citizen account in <strong>{profile.cityDisplay}</strong>, or click <strong>Seed 4 Demo Residents</strong> above to write 4 real demo citizen docs to Firebase Firestore around your city.
                  </p>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {citizens.map((c) => (
                    <div key={c.uid} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">{c.name}</span>
                        <span className="text-[10px] uppercase text-slate-400">{c.language}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {c.tags.length ? c.tags.join(', ').replace(/_/g, ' ') : 'Standard resident'}
                        {c.isDemo ? ' · Demo Firestore Doc' : ' · Real User'}
                      </p>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="space-y-3">
                {visibleCalls.map((c) => (
                  <TriageCard key={c.id} call={c} onSimulate={handleSimulate} />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
