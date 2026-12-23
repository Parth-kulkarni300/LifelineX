'use client'

import { CloudLightning, Flame, HeartHandshake, Waves } from 'lucide-react'
import { HazardMode } from '@/lib/types'
import { HAZARD_META } from '@/lib/i18n'

export function HazardIcon({ mode, className = 'h-5 w-5' }: { mode: HazardMode; className?: string }) {
  if (mode === 'flood') return <Waves className={className} />
  if (mode === 'heatwave') return <Flame className={className} />
  if (mode === 'storm') return <CloudLightning className={className} />
  return <HeartHandshake className={className} />
}

export function HazardBadge({ mode }: { mode: HazardMode }) {
  const meta = HAZARD_META[mode]
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{ color: meta.color, background: meta.bg, border: `1px solid ${meta.border}` }}
    >
      <HazardIcon mode={mode} className="h-3.5 w-3.5" />
      {meta.short}
    </span>
  )
}

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    calling: { label: 'Calling…', cls: 'bg-sky-500/15 text-sky-300 border-sky-400/35' },
    safe: { label: 'Confirmed Safe', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35' },
    help: { label: 'Needs Help', cls: 'bg-red-500/15 text-red-300 border-red-400/40' },
    no_answer: { label: 'No Answer — Escalated', cls: 'bg-amber-500/15 text-amber-300 border-amber-400/40' },
    skipped_out_of_zone: { label: 'Outside 3 km Zone', cls: 'bg-slate-500/15 text-slate-400 border-slate-500/30' },
  }
  const s = map[status] || { label: status, cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' }
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span>
}
