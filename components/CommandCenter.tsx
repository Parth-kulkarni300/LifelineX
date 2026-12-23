'use client'

import { useState } from 'react'
import {
  Activity,
  ArrowLeft,
  Loader2,
  MapPin,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Volume2,
} from 'lucide-react'
import { AppStateSnapshot, DspMetrics, HazardMode } from '@/lib/types'
import { HAZARD_META } from '@/lib/i18n'
import { HazardBadge, HazardIcon } from './HazardBadge'
import { ZoneMap } from './ZoneMap'
import { TriageCard } from './TriageCard'

function buildNoisyTestWav(): Blob {
  const sr = 16000
  const dur = 1.6
  const n = Math.floor(sr * dur)
  const samples = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    // Low-frequency rumble/hum (90 Hz + 140 Hz) across full clip
    const rumble = 4200 * Math.sin(2 * Math.PI * 90 * t) + 2800 * Math.sin(2 * Math.PI * 140 * t)
    // Simulated speech bursts at 0.3–0.65s and 0.95–1.35s in vocal band (700–1300 Hz)
    const active = (t > 0.3 && t < 0.65) || (t > 0.95 && t < 1.35)
    const voice = active ? 9500 * Math.sin(2 * Math.PI * 820 * t) + 4500 * Math.sin(2 * Math.PI * 1240 * t) : 0
    const hiss = (Math.random() - 0.5) * 1400
    samples[i] = Math.max(-32768, Math.min(32767, Math.round(rumble + voice + hiss)))
  }
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  v.setUint32(4, 36 + n * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, sr, true)
  v.setUint32(28, sr * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  writeStr(36, 'data')
  v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, samples[i], true)
  return new Blob([buf], { type: 'audio/wav' })
}

export function CommandCenter({
  state,
  onBack,
  onSwitchToResident,
  onRefresh,
}: {
  state: AppStateSnapshot
  onBack: () => void
  onSwitchToResident: () => void
  onRefresh: () => void
}) {
  const [selectedHazard, setSelectedHazard] = useState<HazardMode>('flood')
  const [launching, setLaunching] = useState(false)
  const [loadingWeather, setLoadingWeather] = useState(false)
  const [searchQ, setSearchQ] = useState('')
  const [searchResults, setSearchResults] = useState<{ name: string; short_name: string; lat: number; lon: number }[]>([])
  const [dspResult, setDspResult] = useState<DspMetrics | null>(null)
  const [dspTesting, setDspTesting] = useState(false)

  const hz = state.last_hazards
  const campaign = state.campaign
  const activeCounts = state.counts

  const refreshHazards = async () => {
    setLoadingWeather(true)
    try {
      await fetch(`/api/hazards/live?lat=${state.zone.lat}&lon=${state.zone.lon}`)
      onRefresh()
    } finally {
      setLoadingWeather(false)
    }
  }

  const pickZone = async (name: string, lat: number, lon: number, emergency_number = '911') => {
    setLoadingWeather(true)
    setSearchResults([])
    setSearchQ('')
    try {
      await fetch('/api/zone/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, lat, lon, emergency_number, radius_km: 3.0 }),
      })
      onRefresh()
    } finally {
      setLoadingWeather(false)
    }
  }

  const runSearch = async () => {
    if (searchQ.trim().length < 2) return
    const res = await fetch(`/api/geocode?q=${encodeURIComponent(searchQ.trim())}`)
    if (res.ok) {
      const json = await res.json()
      setSearchResults(json.results || [])
    }
  }

  const launchCampaign = async (triggerSource: 'authority' | 'auto_sensor' | 'caregiver_schedule') => {
    setLaunching(true)
    try {
      const label =
        triggerSource === 'auto_sensor'
          ? 'Open-Meteo Automated Threshold Trigger'
          : triggerSource === 'caregiver_schedule'
          ? 'Registered Caregiver Daily Schedule'
          : 'Verified City Emergency Authority'
      await fetch('/api/campaign/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hazard: selectedHazard,
          trigger_source: triggerSource,
          triggered_by: label,
        }),
      })
      onRefresh()
    } finally {
      setLaunching(false)
    }
  }

  const resetCampaign = async () => {
    await fetch('/api/campaign/reset', { method: 'POST' })
    onRefresh()
  }

  const simulateNeighbor = async (residentId: string, scenario: 'trapped' | 'dizzy_heat' | 'safe' | 'no_answer') => {
    await fetch('/api/call/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resident_id: residentId, scenario }),
    })
    onRefresh()
  }

  const testDsp = async () => {
    setDspTesting(true)
    try {
      const wav = buildNoisyTestWav()
      const fd = new FormData()
      fd.append('audio', wav, 'noisy_sample.wav')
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
      {/* Top Navbar */}
      <header className="glass-card mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-xl border border-slate-700 bg-slate-900 text-slate-300 hover:border-sky-400"
            title="Back to Home"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-black text-white">
                Lifeline<span className="text-sky-400">X</span> Command Center
              </h1>
              <span className="hidden rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300 sm:inline">
                Authority / Caregiver View
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              AI Engine: <strong className="text-slate-200">{state.ai_provider}</strong> ({state.ai_model}) · Trusted Triggers Only
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSwitchToResident}
            className="cursor-pointer rounded-xl border border-sky-400/35 bg-sky-500/10 px-3 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/20"
          >
            Open Resident Phone View
          </button>
          <button
            type="button"
            onClick={refreshHazards}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-sky-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingWeather ? 'animate-spin' : ''}`} />
            Refresh Open-Meteo
          </button>
        </div>
      </header>

      {/* Global Zone Switcher & Live Open-Meteo Strip */}
      <section className="glass-card mb-5 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
              <MapPin className="h-4 w-4 text-sky-400" />
              Active Zone:
            </span>
            {state.presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => pickZone(p.short_name, p.lat, p.lon, p.emergency_number)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  state.zone.name === p.short_name
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.short_name}
              </button>
            ))}
          </div>

          <div className="relative flex items-center gap-1.5">
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runSearch()
              }}
              placeholder="Search any city worldwide…"
              className="w-52 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={runSearch}
              className="grid h-8 w-8 cursor-pointer place-items-center rounded-xl bg-slate-800 text-slate-200 hover:bg-slate-700"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
            {searchResults.length > 0 && (
              <div className="absolute right-0 top-10 z-20 w-64 rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-xl">
                {searchResults.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => pickZone(r.short_name, r.lat, r.lon, '112')}
                    className="block w-full cursor-pointer rounded-lg px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Live Telemetry Cards */}
        {hz && (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Overall Risk</div>
              <div className={`mt-1 text-xl font-black ${hz.overall_score >= 70 ? 'text-red-400' : hz.overall_score >= 45 ? 'text-amber-300' : 'text-emerald-400'}`}>
                {hz.overall_score}/100
              </div>
              <div className="text-[10px] text-slate-400">{hz.overall_level} · {hz.source}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Temperature</div>
              <div className="mt-1 text-xl font-black text-orange-300">{hz.weather.temperature_c}°C</div>
              <div className="text-[10px] text-slate-400">Feels {hz.weather.apparent_temperature_c}°C · {hz.weather.humidity_pct}% RH</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Rain / River</div>
              <div className="mt-1 text-xl font-black text-sky-300">{hz.weather.precipitation_mm} mm</div>
              <div className="text-[10px] text-slate-400">Flow {hz.flood.river_discharge_m3s} m³/s</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Wind Gusts</div>
              <div className="mt-1 text-xl font-black text-yellow-300">{hz.weather.wind_gusts_kmh} km/h</div>
              <div className="text-[10px] text-slate-400">{hz.weather.condition}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Air Quality</div>
              <div className="mt-1 text-xl font-black text-purple-300">AQI {hz.air_quality.us_aqi}</div>
              <div className="text-[10px] text-slate-400">PM2.5: {hz.air_quality.pm2_5} µg/m³</div>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column: Launch Control + Radar + DSP Proof */}
        <div className="space-y-5 lg:col-span-4">
          <section className="glass-card rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">1. Select Hazard Mode</h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" /> Auth Trigger
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['flood', 'heatwave', 'storm', 'elderly'] as HazardMode[]).map((m) => {
                const meta = HAZARD_META[m]
                const score = hz?.scores[m]?.score ?? null
                const active = selectedHazard === m
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSelectedHazard(m)}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                      active ? 'bg-slate-800/90' : 'border-slate-800 bg-slate-950/50 hover:border-slate-600'
                    }`}
                    style={active ? { borderColor: meta.color, boxShadow: `0 0 0 1px ${meta.border}` } : undefined}
                  >
                    <div className="flex items-center justify-between">
                      <span style={{ color: meta.color }}>
                        <HazardIcon mode={m} className="h-4 w-4" />
                      </span>
                      {score !== null && (
                        <span className="text-[10px] font-bold text-slate-400">{m === 'elderly' ? 'Daily' : `${score}`}</span>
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
                onClick={() => launchCampaign(selectedHazard === 'elderly' ? 'caregiver_schedule' : 'authority')}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-3 text-xs font-extrabold text-white shadow-lg shadow-sky-500/25 hover:brightness-110 disabled:opacity-50"
              >
                {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneCall className="h-4 w-4" />}
                {selectedHazard === 'elderly' ? 'Start Scheduled Elderly Check-In' : 'Launch AI Check-In Calls (3 km)'}
              </button>

              {campaign && (
                <button
                  type="button"
                  onClick={resetCampaign}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Campaign to Standby
                </button>
              )}
            </div>
          </section>

          <ZoneMap zoneName={state.zone.name} radiusKm={state.zone.radius_km} calls={state.calls} residents={state.residents} />

          {/* Real Audio DSP Proof Widget */}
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
              Tests our real <code className="text-slate-300">scipy</code> 4th-order Butterworth bandpass filter (220–3400 Hz) + noise gate on a noisy storm-audio WAV sample.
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

        {/* Right Column: Live Call Counters + AI-Prioritized Rescue Queue */}
        <div className="space-y-5 lg:col-span-8">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">In-Zone Calls</div>
              <div className="mt-1 text-2xl font-black text-sky-300">{activeCounts.total}</div>
              <div className="text-[10px] text-slate-500">{activeCounts.skipped_out_of_zone} skipped (&gt;3 km)</div>
            </div>
            <div className="glass-card rounded-2xl border-red-500/30 p-3.5">
              <div className="text-[10px] font-bold uppercase text-red-300">Needs Rescue</div>
              <div className="mt-1 text-2xl font-black text-red-400">{activeCounts.help}</div>
              <div className="text-[10px] text-slate-500">AI-triaged distress</div>
            </div>
            <div className="glass-card rounded-2xl border-amber-500/30 p-3.5">
              <div className="text-[10px] font-bold uppercase text-amber-300">No Answer (30s)</div>
              <div className="mt-1 text-2xl font-black text-amber-300">{activeCounts.no_answer}</div>
              <div className="text-[10px] text-slate-500">Welfare check queued</div>
            </div>
            <div className="glass-card rounded-2xl border-emerald-500/30 p-3.5">
              <div className="text-[10px] font-bold uppercase text-emerald-300">Confirmed Safe</div>
              <div className="mt-1 text-2xl font-black text-emerald-400">{activeCounts.safe}</div>
              <div className="text-[10px] text-slate-500">Cleared — no dispatch</div>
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
                    ? `Active: ${campaign.triggered_by} · ${campaign.zone_name}`
                    : 'No active check-in campaign. Launch a mode on the left to start proactive AI calls.'}
                </p>
              </div>
              {campaign && <HazardBadge mode={campaign.hazard} />}
            </div>

            {state.calls.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 px-6 py-14 text-center">
                <PhoneCall className="mx-auto mb-3 h-9 w-9 text-slate-600" />
                <p className="text-sm font-bold text-slate-200">Standby — Monitoring {state.zone.name}</p>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
                  Click <strong>Launch AI Check-In Calls</strong> to ring every resident inside the 3.0 km geofence (and any connected Resident Phone tab). Residents outside 3.0 km are automatically skipped.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {state.calls.map((c) => (
                  <TriageCard key={c.resident_id} call={c} onSimulate={simulateNeighbor} />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
