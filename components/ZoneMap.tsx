'use client'

import { CallRecord, ResidentRecord } from '@/lib/types'

function bearingToXY(distKm: number, bearingStr: string, radiusKm: number): { x: number; y: number } {
  const map: Record<string, number> = {
    N: 0,
    NE: 45,
    E: 90,
    SE: 135,
    S: 180,
    SW: 225,
    W: 270,
    NW: 315,
  }
  const deg = map[bearingStr] ?? 45
  const rad = ((deg - 90) * Math.PI) / 180
  const maxR = 112
  const r = Math.min(maxR, Math.max(18, (distKm / Math.max(radiusKm, 0.5)) * maxR))
  return { x: 140 + Math.cos(rad) * r, y: 140 + Math.sin(rad) * r }
}

function pinColor(status?: string): string {
  if (status === 'help') return '#ef4444'
  if (status === 'no_answer') return '#f59e0b'
  if (status === 'safe') return '#10b981'
  if (status === 'calling') return '#38bdf8'
  return '#64748b'
}

export function ZoneMap({
  zoneName,
  radiusKm,
  calls,
  residents,
}: {
  zoneName: string
  radiusKm: number
  calls: CallRecord[]
  residents: ResidentRecord[]
}) {
  const hasCampaign = calls.length > 0

  return (
    <div className="glass-card flex flex-col items-center rounded-2xl p-4">
      <div className="mb-2 flex w-full items-center justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">Live Geofence Radar</p>
          <p className="text-sm font-bold text-slate-100">{zoneName}</p>
        </div>
        <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
          {radiusKm.toFixed(1)} km Zone
        </span>
      </div>

      <svg viewBox="0 0 280 280" className="h-64 w-64 select-none">
        <defs>
          <radialGradient id="radarGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(56,189,248,0.18)" />
            <stop offset="70%" stopColor="rgba(14,165,233,0.06)" />
            <stop offset="100%" stopColor="rgba(2,6,23,0)" />
          </radialGradient>
        </defs>

        <circle cx="140" cy="140" r="126" fill="url(#radarGrad)" stroke="rgba(56,189,248,0.28)" strokeWidth="1.2" />
        <circle cx="140" cy="140" r="84" fill="none" stroke="rgba(148,163,184,0.18)" strokeDasharray="4 4" />
        <circle cx="140" cy="140" r="42" fill="none" stroke="rgba(148,163,184,0.16)" strokeDasharray="3 3" />
        <line x1="140" y1="14" x2="140" y2="266" stroke="rgba(148,163,184,0.12)" />
        <line x1="14" y1="140" x2="266" y2="140" stroke="rgba(148,163,184,0.12)" />

        <g className="animate-radar" style={{ transformOrigin: '140px 140px' }}>
          <path d="M140,140 L140,16 A124,124 0 0,1 228,52 Z" fill="rgba(56,189,248,0.14)" />
        </g>

        <circle cx="140" cy="140" r="5" fill="#38bdf8" />
        <text x="140" y="10" textAnchor="middle" fill="#64748b" fontSize="9" fontWeight="700">N</text>
        <text x="140" y="278" textAnchor="middle" fill="#64748b" fontSize="9" fontWeight="700">S</text>
        <text x="274" y="143" textAnchor="middle" fill="#64748b" fontSize="9" fontWeight="700">E</text>
        <text x="6" y="143" textAnchor="middle" fill="#64748b" fontSize="9" fontWeight="700">W</text>

        {hasCampaign
          ? calls.map((c) => {
              const { x, y } = bearingToXY(c.distance_km, c.bearing, radiusKm)
              const color = pinColor(c.status)
              return (
                <g key={c.resident_id}>
                  {(c.status === 'help' || c.status === 'no_answer' || c.status === 'calling') && (
                    <circle cx={x} cy={y} r="10" fill={color} opacity="0.22" />
                  )}
                  <circle cx={x} cy={y} r="5.5" fill={color} stroke="#0f172a" strokeWidth="1.5" />
                  <text x={x} y={y - 10} textAnchor="middle" fill="#e2e8f0" fontSize="8.5" fontWeight="700">
                    {c.name.split(' ')[0]}
                  </text>
                </g>
              )
            })
          : residents.slice(0, 4).map((r, i) => {
              const dirs = ['NE', 'SE', 'SW', 'NW']
              const { x, y } = bearingToXY(0.6 + i * 0.55, dirs[i % 4], radiusKm)
              return (
                <g key={r.id}>
                  <circle cx={x} cy={y} r="4.5" fill="#64748b" stroke="#0f172a" strokeWidth="1.2" />
                  <text x={x} y={y - 9} textAnchor="middle" fill="#94a3b8" fontSize="8">
                    {r.name.split(' ')[0]}
                  </text>
                </g>
              )
            })}
      </svg>

      <div className="mt-2 flex flex-wrap justify-center gap-3 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" />Help</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" />No Answer</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-sky-400" />Calling</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" />Safe</span>
      </div>
    </div>
  )
}
