'use client'

import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Radio,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { CallDoc, CallMessage, SupportedLang } from '@/lib/types'
import { getSpeechLocale, HAZARD_META } from '@/lib/i18n'
import { markCallOutcome, updateCallAfterTurn } from '@/lib/db'
import { LiveWaveform } from './HazardBadge'

interface SpeechRecLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

function pickBestVoice(locale: string): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return null
  const prefix = locale.split('-')[0].toLowerCase()
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix))
  const pool = matching.length ? matching : voices
  // Prefer higher-quality neural/natural voices when available
  const preferred = pool.find((v) =>
    /natural|neural|google|microsoft|samantha|aria|jenny|ava|swara|madhur/i.test(v.name)
  )
  return preferred || pool[0] || null
}

function playUrgentRing() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc1 = ctx.createOscillator()
    const osc2 = ctx.createOscillator()
    const gain = ctx.createGain()
    osc1.type = 'sine'
    osc2.type = 'sine'
    osc1.frequency.value = 440
    osc2.frequency.value = 480
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.055, ctx.currentTime + 0.04)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.7)
    osc1.connect(gain)
    osc2.connect(gain)
    gain.connect(ctx.destination)
    osc1.start()
    osc2.start()
    osc1.stop(ctx.currentTime + 0.75)
    osc2.stop(ctx.currentTime + 0.75)
    setTimeout(() => ctx.close().catch(() => {}), 900)
  } catch {
    // autoplay may block before gesture
  }
}

export function VoiceCallModal({
  call,
  hazardScore,
  lang,
  onClose,
}: {
  call: CallDoc
  hazardScore: number
  lang: SupportedLang
  onClose: () => void
}) {
  const [stage, setStage] = useState<'ringing' | 'connected' | 'ended'>('ringing')
  const [secondsLeft, setSecondsLeft] = useState(30)
  const [messages, setMessages] = useState<CallMessage[]>(
    call.history?.length ? call.history : [{ role: 'ai', text: call.openingPrompt, timestamp: new Date().toISOString() }]
  )
  const [input, setInput] = useState('')
  const [listening, setListening] = useState(false)
  const [sending, setSending] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [muted, setMuted] = useState(false)
  const [done, setDone] = useState(false)
  const [lastCallStatus, setLastCallStatus] = useState<'calling' | 'help' | 'safe'>('calling')
  const [endedReason, setEndedReason] = useState<'escalated' | 'completed'>('escalated')
  const recRef = useRef<SpeechRecLike | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const meta = HAZARD_META[call.hazard] || HAZARD_META.custom

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, sending])

  useEffect(() => {
    if (stage !== 'ringing' || muted) return
    playUrgentRing()
    const iv = setInterval(() => playUrgentRing(), 2400)
    return () => clearInterval(iv)
  }, [stage, muted])

  useEffect(() => {
    if (stage !== 'ringing') return
    if (secondsLeft <= 0) {
      setEndedReason('escalated')
      markCallOutcome(
        call.campaignId,
        call,
        'no_answer',
        'No answer after 30 seconds — escalated for welfare check.',
        hazardScore
      )
        .catch(() => {})
        .finally(() => setStage('ended'))
      return
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [stage, secondsLeft, call, hazardScore])

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
      try {
        recRef.current?.stop()
      } catch {
        // noop
      }
    }
  }, [])

  const speakText = (text: string) => {
    if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return
    try {
      window.speechSynthesis.cancel()
      const utter = new SpeechSynthesisUtterance(text)
      const locale = getSpeechLocale(lang)
      utter.lang = locale
      const voice = pickBestVoice(locale)
      if (voice) utter.voice = voice
      // Slightly brisker, serious emergency dispatch cadence
      utter.rate = 1.04
      utter.pitch = 0.96
      utter.onstart = () => setSpeaking(true)
      utter.onend = () => setSpeaking(false)
      utter.onerror = () => setSpeaking(false)
      setSpeaking(true)
      window.speechSynthesis.speak(utter)
      const estMs = Math.max(2000, Math.min(12000, text.length * 70))
      setTimeout(() => {
        if (!window.speechSynthesis.speaking) setSpeaking(false)
      }, estMs)
    } catch {
      setSpeaking(false)
    }
  }

  const handleAnswer = () => {
    setStage('connected')
    speakText(call.openingPrompt)
  }

  const handleDecline = async () => {
    window.speechSynthesis?.cancel()
    setSpeaking(false)
    await markCallOutcome(
      call.campaignId,
      call,
      'no_answer',
      'Call declined during active emergency alert — escalated for welfare check.',
      hazardScore
    ).catch(() => {})
    onClose()
  }

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim()
    if (!text || sending) return
    setSending(true)
    setInput('')
    window.speechSynthesis?.cancel()
    setSpeaking(false)

    const userMsg: CallMessage = { role: 'user', text, timestamp: new Date().toISOString() }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)

    try {
      const res = await fetch('/api/ai/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hazard: call.hazard,
          language: lang,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          transcript: text,
          resident_name: call.name,
          tags: call.tags,
          address_note: call.addressNote,
          hazard_score: hazardScore,
          custom_reason: call.customReason || '',
        }),
      })
      if (res.ok) {
        const json = await res.json()
        const aiReply = json.ai?.reply || 'Copy. Confirm immediately if you are safe or need rescue.'
        const aiMsg: CallMessage = { role: 'ai', text: aiReply, timestamp: new Date().toISOString() }
        const fullHistory = [...nextHistory, aiMsg]
        const nextStatus: 'calling' | 'help' | 'safe' =
          json.status === 'safe' ? 'safe' : json.status === 'help' ? 'help' : 'calling'

        setMessages(fullHistory)
        setLastCallStatus(nextStatus)
        setDone(Boolean(json.ai?.done))
        speakText(aiReply)

        await updateCallAfterTurn(call.campaignId, call.citizenUid, {
          history: fullHistory,
          englishTranslation: json.ai?.english_translation || text,
          triage: json.ai?.triage,
          status: nextStatus,
          aiProvider: json.ai?.provider || 'fallback',
          aiModel: json.ai?.model || 'deterministic-local-rules',
          priorityScore: json.priority_score ?? (nextStatus === 'calling' ? 35 : nextStatus === 'safe' ? 0 : 75),
        })
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: 'Network interruption. If you are in immediate danger, dial official emergency services now.',
          timestamp: new Date().toISOString(),
        },
      ])
    } finally {
      setSending(false)
    }
  }

  const toggleMic = () => {
    if (listening) {
      try {
        recRef.current?.stop()
      } catch {
        // noop
      }
      setListening(false)
      return
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike
      webkitSpeechRecognition?: new () => SpeechRecLike
    }
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition
    if (!SR) {
      alert('Speech recognition is unavailable in this browser. Type your response below or use Chrome/Edge.')
      return
    }
    window.speechSynthesis?.cancel()
    setSpeaking(false)
    const rec = new SR()
    rec.lang = getSpeechLocale(lang)
    rec.continuous = false
    rec.interimResults = true
    let latest = ''
    rec.onresult = (ev) => {
      let tr = ''
      for (let i = ev.resultIndex; i < ev.results.length; i++) tr += ev.results[i][0].transcript
      latest = tr.trim()
      setInput(latest)
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => {
      setListening(false)
      if (latest) sendMessage(latest)
    }
    recRef.current = rec
    setListening(true)
    rec.start()
  }

  const activeState = sending ? 'processing' : speaking ? 'speaking' : listening ? 'listening' : 'standby'
  const waveColor =
    activeState === 'speaking' ? '#dc2626' : activeState === 'listening' ? '#059669' : '#64748b'

  return (
    <div className="fixed inset-0 z-[1000] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm">
      <div className="anim-rise flex h-[640px] max-h-[92vh] w-full max-w-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Urgent Top Bar */}
        <div className="flex items-center justify-between bg-slate-950 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Emergency Dispatch · {meta.short}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !muted
              setMuted(next)
              if (next) {
                window.speechSynthesis?.cancel()
                setSpeaking(false)
              }
            }}
            className="grid h-7 w-7 cursor-pointer place-items-center rounded-md bg-white/10 text-slate-200 hover:bg-white/20"
            title={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* RINGING */}
        {stage === 'ringing' && (
          <div className="flex flex-1 flex-col items-center justify-between px-7 py-10 text-center">
            <div>
              <div className="relative mx-auto mb-7 grid h-24 w-24 place-items-center">
                <span className="anim-pulse-soft absolute inset-0 rounded-full bg-red-500/25" />
                <span className="relative grid h-20 w-20 place-items-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/30">
                  <Radio className="h-9 w-9" />
                </span>
              </div>
              <p className="text-xs font-bold uppercase tracking-widest text-red-600">Incoming Safety Verification</p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">{meta.label}</h2>
              {call.customReason && (
                <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
                  {call.customReason}
                </p>
              )}
              <p className="mt-5 text-xs font-medium text-slate-500">
                Auto-escalates to local responders in{' '}
                <strong className="font-bold text-slate-900 tabular-nums">{secondsLeft}s</strong> if unanswered
              </p>
              <div className="mx-auto mt-2.5 h-1.5 w-52 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-red-600 transition-all duration-1000"
                  style={{ width: `${(secondsLeft / 30) * 100}%` }}
                />
              </div>
            </div>

            <div className="flex w-full items-center justify-center gap-12 pt-6">
              <button type="button" onClick={handleDecline} className="flex cursor-pointer flex-col items-center gap-2">
                <span className="grid h-14 w-14 place-items-center rounded-full border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-600 hover:text-white">
                  <PhoneOff className="h-6 w-6" />
                </span>
                <span className="text-xs font-medium text-slate-600">Decline</span>
              </button>
              <button type="button" onClick={handleAnswer} className="flex cursor-pointer flex-col items-center gap-2">
                <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-600 text-white shadow-md transition hover:bg-emerald-700">
                  <Phone className="h-6 w-6" />
                </span>
                <span className="text-xs font-medium text-slate-600">Answer</span>
              </button>
            </div>
          </div>
        )}

        {/* CONNECTED */}
        {stage === 'connected' && (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Compact Operator Audio Strip */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
              <div className="flex items-center gap-3">
                <span
                  className={`grid h-9 w-9 place-items-center rounded-lg text-white ${
                    activeState === 'speaking'
                      ? 'bg-red-600'
                      : activeState === 'listening'
                      ? 'bg-emerald-600'
                      : activeState === 'processing'
                      ? 'bg-slate-900'
                      : 'bg-slate-700'
                  }`}
                >
                  {activeState === 'processing' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : activeState === 'listening' ? (
                    <Mic className="h-4 w-4" />
                  ) : (
                    <Radio className="h-4 w-4" />
                  )}
                </span>
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {activeState === 'speaking'
                      ? 'Operator speaking'
                      : activeState === 'listening'
                      ? 'Listening…'
                      : activeState === 'processing'
                      ? 'Analyzing response…'
                      : 'Line open'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Status:{' '}
                    {lastCallStatus === 'help'
                      ? 'Assistance flagged'
                      : lastCallStatus === 'safe'
                      ? 'Confirmed safe'
                      : 'Awaiting confirmation'}
                  </div>
                </div>
              </div>
              <LiveWaveform active={activeState === 'speaking' || activeState === 'listening'} color={waveColor} bars={10} />
            </div>

            {/* Transcript */}
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {messages.map((m, idx) => (
                <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                  <span className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {m.role === 'user' ? 'You' : 'Dispatch'}
                  </span>
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-900'
                    }`}
                  >
                    {m.text}
                    {m.role === 'ai' && (
                      <button
                        type="button"
                        onClick={() => speakText(m.text)}
                        className="mt-1.5 flex cursor-pointer items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                      >
                        <Volume2 className="h-3 w-3" /> Replay audio
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Controls */}
            <div className="border-t border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg border transition ${
                    listening
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                  title="Hold/toggle microphone"
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') sendMessage()
                  }}
                  placeholder={listening ? 'Listening…' : 'Speak or type your status…'}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => sendMessage()}
                  disabled={sending || !input.trim()}
                  className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  window.speechSynthesis?.cancel()
                  setSpeaking(false)
                  if (done) {
                    setEndedReason('completed')
                    setStage('ended')
                  } else {
                    onClose()
                  }
                }}
                className="mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {done ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Close Logged Call
                  </>
                ) : (
                  <>
                    <PhoneOff className="h-3.5 w-3.5 text-red-600" /> End Call
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ENDED */}
        {stage === 'ended' && (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            {endedReason === 'completed' ? (
              <>
                <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-700">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">Response Logged</h3>
                <p className="mt-2 text-sm text-slate-500">
                  {lastCallStatus === 'help'
                    ? 'Your location and distress summary have been escalated to your local emergency command desk.'
                    : 'You are recorded as safe for this alert.'}
                </p>
              </>
            ) : (
              <>
                <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-amber-50 text-amber-700">
                  <PhoneOff className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">Call Escalated</h3>
                <p className="mt-2 text-sm text-slate-500">
                  No response was received within 30 seconds. Local responders have been notified for a welfare check.
                </p>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full cursor-pointer rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
