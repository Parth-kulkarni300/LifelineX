'use client'

import { CloudLightning, Flame, HeartHandshake, Megaphone, Waves } from 'lucide-react'
import { HazardMode } from '@/lib/types'
import { HAZARD_META } from '@/lib/i18n'

export function HazardIcon({ mode, className = 'h-4 w-4' }: { mode: HazardMode; className?: string }) {
  if (mode === 'flood') return <Waves className={className} />
  if (mode === 'heatwave') return <Flame className={className} />
  if (mode === 'storm') return <CloudLightning className={className} />
  if (mode === 'custom') return <Megaphone className={className} />
  return <HeartHandshake className={className} />
}

export function HazardBadge({ mode }: { mode: HazardMode }) {
  const styles: Record<HazardMode, string> = {
    flood: 'bg-sky-50 text-sky-700 border-sky-200',
    heatwave: 'bg-orange-50 text-orange-700 border-orange-200',
    storm: 'bg-amber-50 text-amber-800 border-amber-200',
    custom: 'bg-rose-50 text-rose-700 border-rose-200',
    elderly: 'bg-violet-50 text-violet-700 border-violet-200',
  }
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${styles[mode]}`}>
      <HazardIcon mode={mode} className="h-3.5 w-3.5" />
      {HAZARD_META[mode].short}
    </span>
  )
}

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, { label: string; dot: string; cls: string }> = {
    calling: { label: 'Calling…', dot: 'bg-sky-500 animate-ping', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
    safe: { label: 'Confirmed Safe', dot: 'bg-emerald-500', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    help: { label: 'Needs Help', dot: 'bg-rose-500 animate-ping', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
    no_answer: { label: 'No Answer (30s)', dot: 'bg-amber-500 animate-pulse', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    skipped_out_of_zone: { label: 'Outside Zone', dot: 'bg-slate-400', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  }
  const s = map[status] || { label: status, dot: 'bg-slate-400', cls: 'bg-slate-100 text-slate-700 border-slate-200' }
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${s.cls}`}>
      <span className="relative flex h-2 w-2">
        <span className={`absolute inline-flex h-full w-full rounded-full ${s.dot}`} />
        <span className={`relative inline-flex h-2 w-2 rounded-full ${s.dot.split(' ')[0]}`} />
      </span>
      {s.label}
    </span>
  )
}

export function LiveWaveform({ active = true, color = '#e11d48', bars = 14 }: { active?: boolean; color?: string; bars?: number }) {
  const heights = [40, 68, 95, 50, 82, 100, 58, 76, 94, 46, 86, 62, 74, 42]
  return (
    <div className="flex h-7 items-center gap-[3px]" aria-hidden="true">
      {Array.from({ length: bars }).map((_, i) => (
        <span
          key={i}
          className={active ? 'wave-bar block w-[3px] rounded-full' : 'block w-[3px] rounded-full opacity-30'}
          style={{
            height: `${heights[i % heights.length]}%`,
            backgroundColor: color,
            animationDelay: `${(i * 75) % 680}ms`,
            animationDuration: `${780 + (i * 89) % 420}ms`,
          }}
        />
      ))}
    </div>
  )
}
