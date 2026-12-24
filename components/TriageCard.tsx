'use client'

import { AlertTriangle, Languages, MapPin, ShieldCheck, Users } from 'lucide-react'
import { CallDoc } from '@/lib/types'
import { StatusPill } from './HazardBadge'

export function TriageCard({
  call,
  onSimulate,
}: {
  call: CallDoc
  onSimulate?: (call: CallDoc, scenario: 'trapped' | 'dizzy_heat' | 'safe' | 'no_answer') => void
}) {
  const triage = call.triage
  const accentBar =
    triage?.severity === 'CRITICAL'
      ? 'bg-rose-500'
      : call.status === 'no_answer'
      ? 'bg-amber-500'
      : call.status === 'safe'
      ? 'bg-emerald-500'
      : 'bg-sky-500'

  return (
    <div className="soft-card anim-rise relative overflow-hidden rounded-2xl p-5 pl-6">
      <span className={`absolute bottom-0 left-0 top-0 w-1.5 ${accentBar}`} />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h4 className="text-base font-bold text-slate-900">{call.name}</h4>
            <StatusPill status={call.status} />
            {call.isDemo && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">Demo</span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {call.distanceKm} km {call.bearing}
            </span>
            <span className="inline-flex items-center gap-1 uppercase">
              <Languages className="h-3.5 w-3.5" />
              {call.language}
            </span>
            {call.customReason && (
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700">
                Reason: {call.customReason}
              </span>
            )}
            {call.tags.length > 0 && (
              <span className="rounded-full bg-violet-50 px-2.5 py-0.5 font-medium text-violet-700">
                Optional priority: {call.tags.join(', ').replace(/_/g, ' ')}
              </span>
            )}
          </div>
        </div>

        <div className="text-right">
          <div className="text-xs font-medium text-slate-400">Priority</div>
          <div
            className={`text-2xl font-extrabold tabular-nums ${
              call.priorityScore >= 75
                ? 'text-rose-600'
                : call.priorityScore >= 55
                ? 'text-amber-600'
                : call.priorityScore === 0
                ? 'text-emerald-600'
                : 'text-sky-600'
            }`}
          >
            {call.priorityScore}
          </div>
        </div>
      </div>

      {call.englishTranslation && (
        <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3">
          <div className="text-xs font-semibold text-slate-500">Caller said (English translation)</div>
          <p className="mt-1 text-sm font-medium text-slate-800">&ldquo;{call.englishTranslation}&rdquo;</p>
        </div>
      )}

      {triage && (
        <div className="mt-4 space-y-2.5">
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 ${
                triage.severity === 'CRITICAL'
                  ? 'bg-rose-50 text-rose-700'
                  : triage.severity === 'WARNING'
                  ? 'bg-amber-50 text-amber-800'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {triage.severity === 'SAFE' ? <ShieldCheck className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
              {triage.severity}
            </span>
            {triage.people_at_risk > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-slate-700">
                <Users className="h-3.5 w-3.5" />
                {triage.people_at_risk} at risk
              </span>
            )}
            {triage.mobility_issue && (
              <span className="rounded-full bg-violet-50 px-3 py-1 text-violet-700">Mobility assistance needed</span>
            )}
          </div>

          <p className="text-sm text-slate-600">
            <strong className="text-slate-900">Why:</strong> {triage.reasoning}
          </p>
          <p className="text-sm font-medium text-rose-700">
            <strong>Next step:</strong> {triage.recommended_action}
          </p>

          {call.aiProvider && (
            <p className="text-xs text-slate-400">
              Triaged live by {call.aiProvider} ({call.aiModel})
            </p>
          )}
        </div>
      )}

      {onSimulate && call.isDemo && call.status === 'calling' && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="mr-1 text-xs font-medium text-slate-400">Test reply:</span>
          <button
            type="button"
            onClick={() => onSimulate(call, 'trapped')}
            className="cursor-pointer rounded-full bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
          >
            Trapped
          </button>
          <button
            type="button"
            onClick={() => onSimulate(call, 'dizzy_heat')}
            className="cursor-pointer rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
          >
            Dizzy / Heat
          </button>
          <button
            type="button"
            onClick={() => onSimulate(call, 'safe')}
            className="cursor-pointer rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
          >
            I&apos;m Safe
          </button>
          <button
            type="button"
            onClick={() => onSimulate(call, 'no_answer')}
            className="cursor-pointer rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200"
          >
            30s No Answer
          </button>
        </div>
      )}
    </div>
  )
}
