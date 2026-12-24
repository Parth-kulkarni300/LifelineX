'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, PhoneCall, ShieldCheck, User } from 'lucide-react'
import { UserRole } from '@/lib/types'
import { LiveWaveform } from './HazardBadge'

const CALL_DEMOS = [
  {
    badge: 'Flash Flood · Austin, TX',
    caller: 'Carlos Mendez',
    lang: 'Spanish → English',
    said: '“Water is entering the ground floor — 3 of us need help getting out.”',
    result: 'Flagged Critical · Priority 98',
    tone: 'text-rose-700 bg-rose-50 border-rose-200',
    wave: '#e11d48',
  },
  {
    badge: 'Heatwave · Phoenix, AZ',
    caller: 'Sunita Deshmukh',
    lang: 'Hindi → English',
    said: '“Our power went out, it is very hot, and I feel dizzy.”',
    result: 'Flagged Warning · Priority 86',
    tone: 'text-amber-800 bg-amber-50 border-amber-200',
    wave: '#d97706',
  },
  {
    badge: 'Storm Alert · London, UK',
    caller: 'David Chen',
    lang: 'English',
    said: '“We are inside on the 3rd floor with power and water. All good.”',
    result: 'Confirmed Safe · No Dispatch Needed',
    tone: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    wave: '#059669',
  },
]

export function LandingView({ onSelectRole }: { onSelectRole: (role: UserRole) => void }) {
  const [idx, setIdx] = useState(0)

  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % CALL_DEMOS.length), 4600)
    return () => clearInterval(t)
  }, [])

  const demo = CALL_DEMOS[idx]

  return (
    <div className="min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-6 py-8 sm:px-8">
        {/* Clean Nav */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-rose-600 text-white shadow-md shadow-rose-600/25">
              <PhoneCall className="h-5 w-5" />
            </span>
            <span className="text-xl font-extrabold tracking-tight text-slate-900">
              Lifeline<span className="text-rose-600">X</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-600 shadow-xs ring-1 ring-slate-200 sm:inline-block">
              ForgeHacks Dec 2026
            </span>
            <button
              type="button"
              onClick={() => onSelectRole('authority')}
              className="cursor-pointer rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Authority Login
            </button>
          </div>
        </header>

        {/* Spacious Split Hero */}
        <main className="my-12 grid items-center gap-12 lg:grid-cols-12">
          <div className="anim-rise lg:col-span-7">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-rose-50 px-4 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
              <span className="relative flex h-2 w-2">
                <span className="anim-pulse-soft absolute inline-flex h-full w-full rounded-full bg-rose-500" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-600" />
              </span>
              Proactive AI Emergency Check-In
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              Alerts tell people
              <br />
              danger is coming.
              <br />
              <span className="text-rose-600">We check who&apos;s safe.</span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              One-way emergency texts leave authorities blind. <strong className="text-slate-900">LifelineX</strong> lets
              verified agencies call every citizen in a danger zone in their own language, triage voice replies with live AI,
              and escalate unanswered calls after 30 seconds.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onSelectRole('citizen')}
                className="group inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-slate-900 px-6 py-4 text-sm font-bold text-white shadow-lg shadow-slate-900/15 transition hover:bg-slate-800 active:scale-[0.98]"
              >
                <User className="h-4 w-4" />
                Citizen Sign In
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={() => onSelectRole('authority')}
                className="group inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-white px-6 py-4 text-sm font-bold text-slate-900 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50 hover:ring-slate-300 active:scale-[0.98]"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Authority Command Center
              </button>
            </div>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Authority-only call launch
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Live Open-Meteo risk alerts
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> 6 spoken languages
              </span>
            </div>
          </div>

          {/* Clean Floating Live Call Preview Card */}
          <div className="anim-rise anim-delay-1 lg:col-span-5">
            <div className="soft-card anim-float rounded-3xl p-6 sm:p-7">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                  {demo.badge}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Live AI Call
                </span>
              </div>

              <div className="mt-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-400">Speaking with</p>
                  <h3 className="text-xl font-bold text-slate-900">{demo.caller}</h3>
                  <p className="text-xs text-slate-500">{demo.lang}</p>
                </div>
                <div className="rounded-2xl bg-slate-50 px-4 py-3">
                  <LiveWaveform active color={demo.wave} bars={10} />
                </div>
              </div>

              <div key={idx} className="anim-rise mt-5 rounded-2xl bg-slate-50 p-4">
                <p className="text-sm leading-relaxed text-slate-700">{demo.said}</p>
              </div>

              <div className={`mt-4 rounded-2xl border px-4 py-3 text-sm font-bold ${demo.tone}`}>
                {demo.result}
              </div>

              <div className="mt-5 flex gap-1.5">
                {CALL_DEMOS.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setIdx(i)}
                    aria-label={`Show demo ${i + 1}`}
                    className={`h-1.5 flex-1 cursor-pointer rounded-full transition-all ${
                      i === idx ? 'bg-slate-900' : 'bg-slate-200 hover:bg-slate-300'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </main>

        {/* Clean 3-step explanation */}
        <footer className="grid gap-6 border-t border-slate-200 pt-6 text-sm sm:grid-cols-3">
          <div>
            <p className="font-bold text-slate-900">1. Open-Meteo warns the authority</p>
            <p className="mt-1 text-slate-500">Live weather &amp; flood thresholds alert officers — never placing accidental calls on their own.</p>
          </div>
          <div>
            <p className="font-bold text-slate-900">2. Authority picks the exact zone</p>
            <p className="mt-1 text-slate-500">Click the affected area on OpenStreetMap, pick a radius, and launch multilingual AI check-ins.</p>
          </div>
          <div>
            <p className="font-bold text-slate-900">3. Responders see only who needs help</p>
            <p className="mt-1 text-slate-500">Safe callers clear automatically. Demo authority code: <code className="rounded bg-slate-200/70 px-1.5 py-0.5 text-xs font-semibold text-slate-800">LIFELINE-AUTH-2026</code></p>
          </div>
        </footer>
      </div>
    </div>
  )
}
