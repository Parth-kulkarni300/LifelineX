'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CheckCircle2, Globe, Phone, PhoneCall, ShieldCheck, UserCheck } from 'lucide-react'
import { AppStateSnapshot, SupportedLang } from '@/lib/types'
import { LANGUAGES } from '@/lib/i18n'
import { HazardBadge } from './HazardBadge'
import { VoiceCallModal } from './VoiceCallModal'

const TAG_OPTIONS = [
  { id: 'elderly', label: 'Elderly (65+)' },
  { id: 'living_alone', label: 'Living Alone' },
  { id: 'wheelchair', label: 'Mobility / Wheelchair' },
  { id: 'medical_oxygen', label: 'Medical Device' },
]

export function ResidentPhone({
  state,
  onBack,
  onSwitchToCommand,
  onRefresh,
}: {
  state: AppStateSnapshot
  onBack: () => void
  onSwitchToCommand: () => void
  onRefresh: () => void
}) {
  const [deviceId] = useState(() => `live_${Math.random().toString(36).slice(2, 8)}`)
  const [name, setName] = useState('Jordan Rivera')
  const [lang, setLang] = useState<SupportedLang>('en')
  const [tags, setTags] = useState<string[]>(['living_alone'])
  const [registered, setRegistered] = useState(false)
  const [dismissedCallId, setDismissedCallId] = useState<string | null>(null)

  const register = async () => {
    await fetch('/api/resident/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: deviceId,
        name: name.trim() || 'Resident',
        language: lang,
        tags,
        address_note: `Live phone inside ${state.zone.name}`,
      }),
    })
    setRegistered(true)
    onRefresh()
  }

  // Auto-register once on mount so two-tab demos work instantly
  useEffect(() => {
    register()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const myCall = useMemo(
    () => state.calls.find((c) => c.resident_id === deviceId) || null,
    [state.calls, deviceId]
  )

  const callKey = myCall ? `${state.campaign?.id}_${myCall.resident_id}` : null
  const showModal = Boolean(myCall && myCall.status === 'calling' && callKey !== dismissedCallId)

  const toggleTag = (id: string) => {
    setTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))
  }

  const hz = state.last_hazards

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col px-4 py-5">
      <header className="mb-4 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-sky-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Home
        </button>
        <button
          type="button"
          onClick={onSwitchToCommand}
          className="cursor-pointer rounded-xl border border-sky-400/35 bg-sky-500/10 px-3 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/20"
        >
          Command Center
        </button>
      </header>

      <div className="glass-card flex-1 rounded-[32px] border-2 border-slate-800 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">Resident / Senior Phone</p>
            <h1 className="text-xl font-black text-white">
              Lifeline<span className="text-sky-400">X</span>
            </h1>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" /> {registered ? 'Protected' : 'Connecting…'}
          </span>
        </div>

        {/* Standby / Active Hazard Status */}
        <div className="mt-4 rounded-2xl border border-slate-700/70 bg-slate-950/60 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200">{state.zone.name}</span>
            {state.campaign ? (
              <HazardBadge mode={state.campaign.hazard} />
            ) : (
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                Standby · All Clear
              </span>
            )}
          </div>
          {hz && (
            <div className="mt-2.5 flex flex-wrap gap-3 text-xs text-slate-400">
              <span>Risk: <strong className="text-slate-100">{hz.overall_score}/100</strong></span>
              <span>{hz.weather.temperature_c}°C</span>
              <span>Rain {hz.weather.precipitation_mm} mm</span>
              <span>AQI {hz.air_quality.us_aqi}</span>
            </div>
          )}
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            You do not need to remember to dial us. When Open-Meteo detects a severe hazard or a verified authority/caregiver launches a check-in, your phone rings automatically in your language.
          </p>
        </div>

        {/* Status of user's latest call */}
        {myCall && myCall.status !== 'calling' && (
          <div className="mt-4 rounded-2xl border border-slate-700 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <CheckCircle2 className={`h-4 w-4 ${myCall.status === 'safe' ? 'text-emerald-400' : myCall.status === 'no_answer' ? 'text-amber-300' : 'text-red-400'}`} />
              Last Call Status: <span className="uppercase">{myCall.status.replace('_', ' ')}</span>
            </div>
            {myCall.triage && (
              <p className="mt-1.5 text-xs text-slate-300">{myCall.triage.recommended_action}</p>
            )}
          </div>
        )}

        {/* 1-Time Profile Setup */}
        <div className="mt-5 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
            <UserCheck className="h-4 w-4 text-sky-400" />
            1-Time Safety Profile
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">Your Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-400">
              <Globe className="h-3 w-3" /> Preferred Call Language
            </label>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as SupportedLang)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native} ({l.label})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold text-slate-400">
              Optional Vulnerability Tags (helps AI prioritize)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {TAG_OPTIONS.map((t) => {
                const active = tags.includes(t.id)
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTag(t.id)}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'border-purple-400/50 bg-purple-500/20 text-purple-200'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={register}
            className="w-full cursor-pointer rounded-xl bg-sky-600 py-2.5 text-xs font-bold text-white hover:bg-sky-500"
          >
            Update Profile & Sync with Command Center
          </button>
        </div>

        {/* Honest direct emergency dialer */}
        <div className="mt-5 border-t border-slate-800 pt-4">
          <div className="flex gap-2">
            <a
              href={`tel:${state.zone.emergency_number}`}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 py-2.5 text-xs font-bold text-red-200 hover:bg-red-500/25"
            >
              <Phone className="h-3.5 w-3.5" /> Call {state.zone.emergency_number} Directly
            </a>
            {myCall && myCall.status === 'calling' && (
              <button
                type="button"
                onClick={() => setDismissedCallId(null)}
                className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500"
              >
                <PhoneCall className="h-3.5 w-3.5" /> Re-open Incoming Call
              </button>
            )}
          </div>
          <p className="mt-2 text-center text-[10px] text-slate-500">
            LifelineX complements — never replaces — official emergency numbers ({state.zone.emergency_number}).
          </p>
        </div>
      </div>

      {showModal && myCall && (
        <VoiceCallModal
          call={myCall}
          lang={lang}
          onClose={() => setDismissedCallId(callKey)}
          onTurnComplete={onRefresh}
        />
      )}
    </div>
  )
}
