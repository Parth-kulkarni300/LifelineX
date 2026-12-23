'use client'

import { Activity, AlertTriangle, Languages, MapPin, ShieldCheck, Users } from 'lucide-react'
import { CallRecord } from '@/lib/types'
import { StatusPill } from './HazardBadge'

export function TriageCard({
  call,
  onSimulate,
}: {
  call: CallRecord
  onSimulate?: (residentId: string, scenario: 'trapped' | 'dizzy_heat' | 'safe' | 'no_answer') => void
}) {
  const triage = call.triage
  const borderClass =
    triage?.severity === 'CRITICAL'
      ? 'border-red-500/45 bg-red-950/20'
      : call.status === 'no_answer'
      ? 'border-amber-500/45 bg-amber-950/15'
      : call.status === 'safe'
      ? 'border-emerald-500/35 bg-emerald-950/15'
      : 'border-slate-700/60 bg-slate-900/50'

  return (
    <div className={`rounded-2xl border p-4 transition ${borderClass}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-bold text-slate-100">{call.name}</h4>
            {!call.is_simulated && (
              <span className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                Live Device
              </span>
            )}
            <StatusPill status={call.status} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3" />
              {call.distance_km} km {call.bearing}
            </span>
            <span className="inline-flex items-center gap-1 uppercase">
              <Languages className="h-3 w-3" />
              {call.language}
            </span>
            {call.tags.length > 0 && (
              <span className="text-slate-400">Tags: {call.tags.join(', ').replace(/_/g, ' ')}</span>
            )}
          </div>
        </div>

        <div className="text-right">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Priority</div>
          <div
            className={`text-xl font-black tabular-nums ${
              call.priority_score >= 75
                ? 'text-red-400'
                : call.priority_score >= 55
                ? 'text-amber-300'
                : call.priority_score === 0
                ? 'text-emerald-400'
                : 'text-sky-300'
            }`}
          >
            {call.priority_score}
          </div>
        </div>
      </div>

      {call.english_translation && (
        <div className="mt-3 rounded-xl border border-slate-700/60 bg-slate-950/50 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
            Caller Transcript (English Translation)
          </div>
          <p className="mt-0.5 text-xs text-slate-200">&ldquo;{call.english_translation}&rdquo;</p>
        </div>
      )}

      {triage && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-bold ${
                triage.severity === 'CRITICAL'
                  ? 'bg-red-500/20 text-red-300'
                  : triage.severity === 'WARNING'
                  ? 'bg-amber-500/20 text-amber-200'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {triage.severity === 'SAFE' ? <ShieldCheck className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
              {triage.severity}
            </span>
            {triage.people_at_risk > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-slate-200">
                <Users className="h-3 w-3" />
                {triage.people_at_risk} at risk
              </span>
            )}
            {triage.mobility_issue && (
              <span className="rounded-md bg-purple-500/20 px-2 py-0.5 font-semibold text-purple-200">
                Mobility assistance
              </span>
            )}
            {triage.needs_tags.map((tag) => (
              <span key={tag} className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-slate-300">
                {tag.replace(/_/g, ' ')}
              </span>
            ))}
          </div>

          <p className="text-xs leading-relaxed text-slate-300">
            <span className="font-semibold text-slate-100">AI Reasoning: </span>
            {triage.reasoning}
          </p>
          <p className="text-xs text-sky-300">
            <span className="font-semibold">Next Action: </span>
            {triage.recommended_action}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] text-slate-400">
            {call.ai_provider && (
              <span className="inline-flex items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5">
                <Activity className="h-2.5 w-2.5 text-sky-400" />
                AI: {call.ai_provider} ({call.ai_model})
              </span>
            )}
            {call.dsp_metrics?.processed && (
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">
                DSP SNR: {call.dsp_metrics.snr_before_db}→{call.dsp_metrics.snr_after_db} dB (+{call.dsp_metrics.snr_gain_db} dB)
              </span>
            )}
          </div>
        </div>
      )}

      {onSimulate && call.is_simulated && call.status === 'calling' && (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-800 pt-2.5">
          <span className="mr-1 self-center text-[10px] font-semibold uppercase text-slate-500">Demo Reply:</span>
          <button
            type="button"
            onClick={() => onSimulate(call.resident_id, 'trapped')}
            className="cursor-pointer rounded-md border border-red-500/40 bg-red-500/15 px-2 py-1 text-[11px] font-semibold text-red-200 hover:bg-red-500/25"
          >
            Trapped
          </button>
          <button
            type="button"
            onClick={() => onSimulate(call.resident_id, 'dizzy_heat')}
            className="cursor-pointer rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
          >
            Dizzy / No AC
          </button>
          <button
            type="button"
            onClick={() => onSimulate(call.resident_id, 'safe')}
            className="cursor-pointer rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
          >
            Safe
          </button>
          <button
            type="button"
            onClick={() => onSimulate(call.resident_id, 'no_answer')}
            className="cursor-pointer rounded-md border border-slate-600 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
          >
            30s No Answer
          </button>
        </div>
      )}
    </div>
  )
}
