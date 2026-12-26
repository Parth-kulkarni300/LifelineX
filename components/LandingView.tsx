'use client'

import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Phone,
  PhoneCall,
  ShieldCheck,
} from 'lucide-react'
import { UserRole } from '@/lib/types'
import { LiveWaveform } from './HazardBadge'

const CALL_STATES = ['Incoming AI Call · Ringing…', 'Incoming AI Call · Connected']

export function LandingView({ onSelectRole }: { onSelectRole: (role: UserRole) => void }) {
  const [callIdx, setCallIdx] = useState(0)
  const [citizenHovered, setCitizenHovered] = useState(false)

  useEffect(() => {
    const iv = setInterval(() => setCallIdx((i) => (i + 1) % CALL_STATES.length), 3200)
    return () => clearInterval(iv)
  }, [])

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#eef3f7] text-slate-900">
      {/* Rich pastel daylight map backdrop: rivers, lakes, parks, city blocks, radar rings */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
        >
          <defs>
            <radialGradient id="heroReadability" cx="50%" cy="34%" r="48%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.62" />
              <stop offset="70%" stopColor="#f8fafc" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#e2e8f0" stopOpacity="0.08" />
            </radialGradient>
          </defs>

          {/* Soft base land */}
          <rect width="1440" height="900" fill="#eef2f6" />

          {/* Subtle city block tiles */}
          <g fill="#ffffff" opacity="0.72">
            <rect x="65" y="95" width="110" height="72" rx="8" />
            <rect x="195" y="95" width="140" height="72" rx="8" />
            <rect x="70" y="210" width="95" height="95" rx="8" />
            <rect x="190" y="215" width="130" height="82" rx="8" />
            <rect x="1080" y="100" width="130" height="78" rx="8" />
            <rect x="1235" y="100" width="145" height="90" rx="8" />
            <rect x="1095" y="220" width="115" height="95" rx="8" />
            <rect x="1235" y="220" width="145" height="88" rx="8" />
            <rect x="70" y="645" width="135" height="95" rx="8" />
            <rect x="235" y="665" width="150" height="82" rx="8" />
            <rect x="1065" y="625" width="160" height="98" rx="8" />
            <rect x="1250" y="610" width="130" height="125" rx="8" />
            <rect x="520" y="690" width="160" height="85" rx="8" />
            <rect x="760" y="680" width="140" height="90" rx="8" />
          </g>

          {/* Soft sage green parks */}
          <g fill="#bbf7d0" opacity="0.58">
            <path d="M980 120 Q1055 95 1070 165 Q1060 220 995 215 Q945 190 980 120 Z" />
            <path d="M120 400 Q205 375 245 435 Q230 505 150 495 Q90 465 120 400 Z" />
            <path d="M1195 360 Q1295 330 1355 415 Q1340 495 1245 485 Q1170 450 1195 360 Z" />
            <path d="M390 735 Q455 700 495 755 Q475 815 410 805 Q365 785 390 735 Z" />
            <circle cx="885" cy="145" r="42" />
          </g>

          {/* Light sky-blue lake & winding river */}
          <path
            d="M475 110 C525 55, 625 75, 645 150 C658 205, 585 268, 515 248 C455 232, 435 160, 475 110 Z"
            fill="#bae6fd"
            stroke="#7dd3fc"
            strokeWidth="2"
            opacity="0.72"
          />
          <path
            d="M-60 565 C150 485, 290 610, 495 535 C700 460, 825 570, 1020 495 C1210 422, 1320 495, 1520 430"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="36"
            strokeLinecap="round"
            opacity="0.75"
          />
          <path
            d="M-60 565 C150 485, 290 610, 495 535 C700 460, 825 570, 1020 495 C1210 422, 1320 495, 1520 430"
            fill="none"
            stroke="#7dd3fc"
            strokeWidth="2.5"
            opacity="0.55"
          />
          {/* Secondary river tributary */}
          <path
            d="M640 165 C740 220, 795 315, 760 510"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="14"
            strokeLinecap="round"
            opacity="0.62"
          />

          {/* Secondary white streets */}
          <g stroke="#ffffff" strokeWidth="5.5" fill="none" opacity="0.92">
            <path d="M0 185 L1440 205" />
            <path d="M0 335 L1440 315" />
            <path d="M0 620 L1440 600" />
            <path d="M0 780 L1440 765" />
            <path d="M180 0 L170 900" />
            <path d="M365 0 L375 900" />
            <path d="M1070 0 L1055 900" />
            <path d="M1225 0 L1235 900" />
          </g>

          {/* Soft pastel arterial highways */}
          <g fill="none" strokeLinecap="round">
            <path d="M-20 110 Q420 260 720 355 T1480 280" stroke="#fde68a" strokeWidth="8" opacity="0.65" />
            <path d="M-20 110 Q420 260 720 355 T1480 280" stroke="#fbbf24" strokeWidth="1.2" opacity="0.45" />
            <path d="M290 920 Q530 560 720 355 T1180 -30" stroke="#fecaca" strokeWidth="7" opacity="0.62" />
            <path d="M290 920 Q530 560 720 355 T1180 -30" stroke="#f87171" strokeWidth="1" opacity="0.38" />
          </g>

          {/* Subtle radar arcs centered behind headline */}
          <g transform="translate(720 340)" fill="none" stroke="#64748b" opacity="0.22">
            <circle r="155" strokeWidth="1.2" />
            <circle r="270" strokeWidth="1.2" strokeDasharray="5 7" />
            <circle r="395" strokeWidth="1.1" />
            <circle r="535" strokeWidth="1" opacity="0.6" />
          </g>

          <rect width="1440" height="900" fill="url(#heroReadability)" />
        </svg>

        {/* Expanding live radar pulse behind the headline */}
        <div className="absolute left-1/2 top-[34%] h-[310px] w-[310px] -translate-x-1/2 -translate-y-1/2">
          <span className="anim-radar-ring absolute left-1/2 top-1/2 h-[310px] w-[310px] rounded-full border border-rose-500/30" />
          <span
            className="anim-radar-ring absolute left-1/2 top-1/2 h-[310px] w-[310px] rounded-full border border-sky-500/25"
            style={{ animationDelay: '2.1s' }}
          />
        </div>
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1180px] flex-col justify-between px-5 pb-12 pt-5 sm:px-8">
        {/* 1. FLOATING GLASS NAVBAR */}
        <header className="glass-panel flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-rose-50 text-[#dc2626] ring-1 ring-rose-200/80">
              <Activity className="h-4.5 w-4.5" />
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-slate-900">
              Lifeline<span className="text-[#dc2626]">X</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-rose-200/90 bg-rose-50/90 px-3 py-1.5 text-[11.5px] font-bold text-rose-700 sm:inline-flex">
              <Phone className="h-3 w-3" /> Helpline: 112 / 911
            </span>
            <button
              type="button"
              onClick={() => onSelectRole('citizen')}
              className="group inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-[12px] font-bold text-slate-900 ring-1 ring-slate-200/90 shadow-2xs transition hover:bg-slate-950 hover:text-white hover:ring-slate-950"
            >
              Launch Portal
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        </header>

        {/* 2. CLEAN HERO WITH INTERACTIVE ANIMATED HEADLINE */}
        <section className="relative mx-auto my-auto w-full max-w-4xl py-8 text-center sm:py-12">
          {/* Animated Word-by-Word Headline + Continuous Shimmer + Interactive Hover */}
          <h1 className="group inline-block cursor-default text-[42px] font-extrabold leading-[1.06] tracking-[-0.035em] text-slate-950 transition-transform duration-300 hover:scale-[1.025] sm:text-[56px] lg:text-[64px]">
            <span className="block transition-all duration-300 group-hover:tracking-[-0.02em] group-hover:text-slate-800">
              <span className="anim-word-up mr-[0.26em]" style={{ animationDelay: '0ms' }}>No</span>
              <span className="anim-word-up mr-[0.26em]" style={{ animationDelay: '90ms' }}>Voice</span>
              <span className="anim-word-up" style={{ animationDelay: '180ms' }}>Unheard.</span>
            </span>
            <span className="relative mt-1 block">
              <span className="anim-text-shimmer bg-gradient-to-r from-[#dc2626] via-[#f43f5e] to-[#b91c1c] bg-clip-text text-transparent transition-all duration-300 group-hover:drop-shadow-[0_6px_18px_rgba(220,38,38,0.28)]">
                No Citizen Left Behind.
              </span>
              <svg
                viewBox="0 0 320 14"
                preserveAspectRatio="none"
                className="pointer-events-none mx-auto -mt-1 block h-3 w-[68%] max-w-[430px] transition-all duration-300 group-hover:w-[78%] group-hover:opacity-100"
                aria-hidden
              >
                <path
                  d="M4 9 Q 95 2, 180 7 T 316 5"
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                  opacity="0.55"
                  className="anim-underline-draw transition-all duration-300 group-hover:opacity-90"
                />
              </svg>
            </span>
          </h1>

          <p
            className="anim-hero-text mx-auto mt-5 max-w-2xl rounded-2xl bg-white/55 px-4 py-2 text-[15px] font-bold leading-relaxed text-slate-900 backdrop-blur-[2px] sm:text-[16px]"
            style={{ animationDelay: '220ms' }}
          >
            Geo-fenced AI voice calls for floods, heatwaves, storms, or gas leaks. We verify every caller in their own
            language so rescue teams immediately know who needs help.
          </p>

          {/* 3. TWO SIGNATURE PORTAL CARDS */}
          <div className="mx-auto mt-10 grid w-full max-w-[1000px] gap-6 text-left md:grid-cols-2">
            {/* LEFT CARD — CITIZEN SAFETY PORTAL */}
            <div
              onMouseEnter={() => setCitizenHovered(true)}
              onMouseLeave={() => setCitizenHovered(false)}
              className="portal-card-citizen anim-rise group relative overflow-hidden rounded-[22px] border border-slate-200/90 border-t-[4px] border-t-[#059669] bg-white/95 p-6 shadow-[0_18px_46px_-18px_rgba(15,23,42,0.16)] backdrop-blur-md sm:p-7"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="relative grid h-14 w-14 place-items-center">
                  <span className="anim-ping-soft absolute inset-0 rounded-full bg-emerald-400/35" />
                  <span
                    className="anim-ping-soft absolute inset-1.5 rounded-full bg-emerald-400/25"
                    style={{ animationDelay: '0.85s' }}
                  />
                  <span className="relative grid h-12 w-12 place-items-center rounded-full border border-emerald-200 bg-emerald-50 text-[#059669] shadow-sm transition group-hover:scale-105 group-hover:bg-[#059669] group-hover:text-white">
                    <PhoneCall className="anim-phone-ring h-5.5 w-5.5" />
                  </span>
                </div>

                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50/80 px-3 py-1.5 shadow-2xs">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-80" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                  </span>
                  <span className="whitespace-nowrap text-[11px] font-bold text-emerald-800">
                    {CALL_STATES[callIdx]}
                  </span>
                  <LiveWaveform active color="#059669" bars={6} />
                </div>
              </div>

              <h2 className="mt-5 text-[22px] font-extrabold tracking-tight text-slate-900">
                Citizen Safety Portal
              </h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600">
                Get live AI safety voice calls in your language. Share your exact GPS pin, check local Open-Meteo
                weather, or trigger a one-tap Emergency SOS.
              </p>

              {/* Single horizontal row of 3 pills */}
              <div className="mt-5 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5">
                {['Multilingual Voice', 'Live GPS Sync', 'One-Tap SOS'].map((feat) => (
                  <span
                    key={feat}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200/90 bg-slate-50 px-2.5 py-1 text-[10.5px] font-semibold text-slate-700 transition group-hover:border-emerald-200 group-hover:bg-emerald-50/40"
                  >
                    <CheckCircle2 className="h-3 w-3 shrink-0 text-[#059669]" />
                    {feat}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onSelectRole('citizen')}
                className="cta-sheen mt-6 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#059669] to-[#10b981] py-3.5 text-[14px] font-bold text-white shadow-lg shadow-emerald-600/25 transition hover:from-[#047857] hover:to-[#059669]"
              >
                Login as Citizen
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>
              <p className="mt-2.5 text-center text-[11px] font-medium text-slate-400">
                Free for all citizens · Voice &amp; text call support
              </p>
            </div>

            {/* RIGHT CARD — AUTHORITY / GOVT COMMAND */}
            <div
              className={`portal-card-authority anim-rise anim-delay-1 group relative overflow-hidden rounded-[22px] border border-t-[4px] border-t-[#dc2626] bg-white/95 p-6 backdrop-blur-md sm:p-7 ${
                citizenHovered
                  ? '-translate-y-2 border-red-300 shadow-[0_26px_56px_-18px_rgba(220,38,38,0.26),0_8px_20px_-8px_rgba(15,23,42,0.10)]'
                  : 'border-slate-200/90 shadow-[0_18px_46px_-18px_rgba(15,23,42,0.16)]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="relative grid h-14 w-14 place-items-center">
                  <span className="anim-ping-soft absolute inset-0 rounded-full bg-rose-400/25" style={{ animationDelay: '0.4s' }} />
                  <span className="relative grid h-12 w-12 place-items-center rounded-full border border-rose-200 bg-rose-50 text-[#dc2626] shadow-sm transition group-hover:scale-105 group-hover:bg-[#dc2626] group-hover:text-white">
                    <ShieldCheck className="h-5.5 w-5.5" />
                  </span>
                </div>

                <div className="inline-flex items-center gap-2 rounded-full border border-rose-200/80 bg-rose-50/80 px-3 py-1.5 shadow-2xs">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#dc2626]" />
                  <span className="whitespace-nowrap text-[11px] font-bold text-rose-800">
                    0.5–25 km Radius · Priority Ranked
                  </span>
                </div>
              </div>

              <h2 className="mt-5 text-[22px] font-extrabold tracking-tight text-slate-900">
                Authority / Govt Command
              </h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600">
                Pin hazard zones on OpenStreetMap. Launch multilingual AI calls, track Open-Meteo advisories, and send
                rescue teams straight to verified GPS coordinates.
              </p>

              {/* Single horizontal row of 3 pills */}
              <div className="mt-5 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5">
                {['Geo-Fence Control', 'Live Triage Map', 'Maps Handoff'].map((feat) => (
                  <span
                    key={feat}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200/90 bg-slate-50 px-2.5 py-1 text-[10.5px] font-semibold text-slate-700 transition group-hover:border-rose-200 group-hover:bg-rose-50/40"
                  >
                    <CheckCircle2 className="h-3 w-3 shrink-0 text-[#dc2626]" />
                    {feat}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onSelectRole('authority')}
                className="cta-sheen mt-6 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#e11d48] py-3.5 text-[14px] font-bold text-white shadow-lg shadow-red-600/25 transition hover:from-[#b91c1c] hover:to-[#dc2626]"
              >
                Login as Authority (Govt)
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>
              <p className="mt-2.5 text-center text-[11px] font-medium text-slate-400">
                City-scoped dispatch · Live rescue coordination
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
