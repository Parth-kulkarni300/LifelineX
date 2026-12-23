'use client'

import { ArrowRight, CheckCircle2, CloudLightning, Flame, HeartHandshake, PhoneCall, ShieldAlert, ShieldCheck, User, Waves } from 'lucide-react'
import { UserRole } from '@/lib/types'

export function LandingView({
  onSelectRole,
}: {
  onSelectRole: (role: UserRole) => void
}) {
  const hazards = [
    {
      icon: <Waves className="h-5 w-5 text-sky-400" />,
      title: 'Flash Floods & Surges',
      desc: 'Live Open-Meteo river discharge & rain trigger proactive calls before water traps residents.',
      cls: 'border-sky-500/25 bg-sky-500/5',
    },
    {
      icon: <Flame className="h-5 w-5 text-orange-400" />,
      title: 'Extreme Heatwaves',
      desc: 'Checks cooling/AC access, hydration, and dizziness during dangerous heat-index spikes.',
      cls: 'border-orange-500/25 bg-orange-500/5',
    },
    {
      icon: <CloudLightning className="h-5 w-5 text-yellow-400" />,
      title: 'Storms & Wildfire Smoke',
      desc: 'Monitors wind gusts and AQI/PM2.5 to verify indoor safety, power loss, and breathing issues.',
      cls: 'border-yellow-500/25 bg-yellow-500/5',
    },
    {
      icon: <HeartHandshake className="h-5 w-5 text-purple-400" />,
      title: 'Elderly Live-Alone Checks',
      desc: 'Scheduled daily AI voice check-ins covering medication, falls, hydration, and confusion.',
      cls: 'border-purple-500/25 bg-purple-500/5',
    },
  ]

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-6 py-10">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 shadow-lg shadow-sky-500/30">
            <PhoneCall className="h-5 w-5 text-white" />
          </span>
          <div>
            <span className="text-lg font-black tracking-tight text-white">
              Lifeline<span className="text-sky-400">X</span>
            </span>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">ForgeHacks Dec 2026</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 font-semibold text-emerald-300">
            Firebase Auth + Firestore
          </span>
          <span className="hidden rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 font-semibold text-sky-300 sm:inline-flex">
            OpenStreetMap + Open-Meteo
          </span>
        </div>
      </header>

      <section className="my-12 grid items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3.5 py-1 text-xs font-bold text-sky-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            AI for Social Good · Proactive Early-Warning Agent
          </div>

          <h1 className="text-4xl font-black leading-[1.08] tracking-tight text-white sm:text-5xl">
            911 waits for you to call.
            <br />
            <span className="bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400 bg-clip-text text-transparent">
              We call you first.
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300">
            Mass SMS warnings are one-way — authorities never know who is safe, who is trapped, or who missed the alert.
            <strong className="text-white"> LifelineX</strong> connects verified city authorities with citizens in their jurisdiction,
            proactively calling vulnerable residents in their native language, triaging their voice with AI, and auto-escalating unanswered calls after 30 seconds.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onSelectRole('citizen')}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-sky-500/30 transition hover:brightness-110"
            >
              <User className="h-4 w-4" />
              Citizen / Senior Sign In
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectRole('authority')}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-6 py-3.5 text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              <ShieldCheck className="h-4 w-4" />
              Authority / Govt Sign In
            </button>
          </div>

          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> City-scoped authority access (1 city per account)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Live OpenStreetMap geofence pins
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Real Butterworth DSP + SNR proof
            </span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5">
          {hazards.map((h) => (
            <div key={h.title} className={`glass-card rounded-2xl border p-4 ${h.cls}`}>
              <div className="mb-2.5 grid h-10 w-10 place-items-center rounded-xl bg-slate-900/80">{h.icon}</div>
              <h3 className="text-sm font-bold text-white">{h.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{h.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-4 text-xs text-slate-500">
        <span>Open source (MIT) · Firebase · OpenStreetMap · Open-Meteo · Live LLM Voice Triage</span>
        <span>Demo Authority Code: <code className="text-slate-300">LIFELINE-AUTH-2026</code></span>
      </footer>
    </main>
  )
}
