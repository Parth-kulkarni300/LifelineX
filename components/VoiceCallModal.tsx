'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Bot,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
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

function playRingTone() {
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
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.05)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.85)
    osc1.connect(gain)
    osc2.connect(gain)
    gain.connect(ctx.destination)
    osc1.start()
    osc2.start()
    osc1.stop(ctx.currentTime + 0.9)
    osc2.stop(ctx.currentTime + 0.9)
    setTimeout(() => ctx.close().catch(() => {}), 1050)
  } catch {
    // browsers may block audio before user gesture
  }
}

export function VoiceCallModal({
  call,
  hazardScore,
  lang,
  onClose,
  isPreview = false,
}: {
  call: CallDoc
  hazardScore: number
  lang: SupportedLang
  onClose: () => void
  isPreview?: boolean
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
  const [lastSeverity, setLastSeverity] = useState<string | null>(call.triage?.severity || null)
  const [lastProvider, setLastProvider] = useState<string | null>(call.aiProvider)
  const [endedReason, setEndedReason] = useState<'escalated' | 'completed'>('escalated')
  const recRef = useRef<SpeechRecLike | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const meta = HAZARD_META[call.hazard] || HAZARD_META.custom

  // Auto-scroll transcript to bottom
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, sending])

  // Gentle incoming ringtone pulse
  useEffect(() => {
    if (stage !== 'ringing' || muted) return
    playRingTone()
    const iv = setInterval(() => playRingTone(), 2600)
    return () => clearInterval(iv)
  }, [stage, muted])

  // 30s escalation countdown
  useEffect(() => {
    if (stage !== 'ringing') return
    if (secondsLeft <= 0) {
      setEndedReason('escalated')
      if (isPreview) {
        setStage('ended')
        return
      }
      markCallOutcome(
        call.campaignId,
        call,
        'no_answer',
        'No answer after 30 seconds — escalated for a welfare check.',
        hazardScore
      )
        .catch(() => {})
        .finally(() => setStage('ended'))
      return
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [stage, secondsLeft, call, hazardScore, isPreview])

  // Cleanup TTS on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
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
      utter.lang = getSpeechLocale(lang)
      utter.rate = 0.98
      utter.onstart = () => setSpeaking(true)
      utter.onend = () => setSpeaking(false)
      utter.onerror = () => setSpeaking(false)
      setSpeaking(true)
      window.speechSynthesis.speak(utter)
      // Fallback clear in case browser doesn't fire onend reliably
      const estMs = Math.max(2500, Math.min(12000, text.length * 75))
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
    if (!isPreview) {
      await markCallOutcome(
        call.campaignId,
        call,
        'no_answer',
        'Call declined/unanswered during active alert — escalated for welfare check.',
        hazardScore
      ).catch(() => {})
    }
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
        const aiReply = json.ai?.reply || 'Thank you, emergency dispatch has your update.'
        const aiMsg: CallMessage = { role: 'ai', text: aiReply, timestamp: new Date().toISOString() }
        const fullHistory = [...nextHistory, aiMsg]
        setMessages(fullHistory)
        setLastProvider(json.ai?.provider || null)
        setLastSeverity(json.ai?.triage?.severity || null)
        setDone(Boolean(json.ai?.done))
        speakText(aiReply)

        if (!isPreview) {
          await updateCallAfterTurn(call.campaignId, call.citizenUid, {
            history: fullHistory,
            englishTranslation: json.ai?.english_translation || text,
            triage: json.ai?.triage,
            status: json.status === 'safe' ? 'safe' : 'help',
            aiProvider: json.ai?.provider || 'fallback',
            aiModel: json.ai?.model || 'deterministic-local-rules',
            priorityScore: json.priority_score ?? 50,
          })
        }
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: 'Connection issue. Please dial official emergency services if you are in danger.',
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
      alert('Voice input is not supported in this browser — type your message below or use Chrome/Edge.')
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

  const orbState = sending ? 'thinking' : speaking ? 'speaking' : listening ? 'listening' : 'idle'
  const orbStatusText =
    orbState === 'speaking'
      ? 'AI is speaking…'
      : orbState === 'listening'
      ? 'Listening to your voice…'
      : orbState === 'thinking'
      ? 'Thinking with AI…'
      : 'Connected · Ready'
  const orbColor =
    orbState === 'speaking' ? '#e11d48' : orbState === 'listening' ? '#059669' : orbState === 'thinking' ? '#4f46e5' : '#64748b'

  return (
    <div className="fixed inset-0 z-[1000] grid place-items-center bg-slate-900/55 p-4 backdrop-blur-md">
      <div className="anim-rise flex h-[680px] max-h-[92vh] w-full max-w-[400px] flex-col overflow-hidden rounded-[36px] border border-white/70 bg-white shadow-2xl">
        {/* Top Phone Bar */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-extrabold text-slate-900">
              Lifeline<span className="text-rose-600">X</span>
            </span>
            {isPreview && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                Test Call
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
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
              className="grid h-7 w-7 cursor-pointer place-items-center rounded-full bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
              title={muted ? 'Unmute voice' : 'Mute voice'}
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
            <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
              {meta.short} Alert
            </span>
          </div>
        </div>

        {/* STAGE 1: RINGING */}
        {stage === 'ringing' && (
          <div className="flex flex-1 flex-col items-center justify-between px-6 py-10 text-center">
            <div>
              <div className="relative mx-auto mb-7 grid h-32 w-32 place-items-center">
                <span className="anim-pulse-soft absolute inset-0 rounded-full bg-rose-500/25" />
                <span className="anim-pulse-soft absolute inset-3 rounded-full bg-rose-500/25" style={{ animationDelay: '0.6s' }} />
                <span className="relative grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-rose-500 to-rose-700 text-white shadow-xl shadow-rose-600/35">
                  <Phone className="h-9 w-9" />
                </span>
              </div>
              <p className="text-xs font-bold uppercase tracking-wider text-rose-600">Incoming AI Safety Call</p>
              <h2 className="mt-1 text-2xl font-extrabold text-slate-900">{meta.label}</h2>
              {call.customReason && (
                <p className="mx-auto mt-2 max-w-[280px] rounded-2xl bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800">
                  &ldquo;{call.customReason}&rdquo;
                </p>
              )}
              <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-amber-50 px-4 py-1.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                Escalates in {secondsLeft}s if unanswered
              </div>
              <div className="mx-auto mt-3 h-1.5 w-48 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-1000"
                  style={{ width: `${(secondsLeft / 30) * 100}%` }}
                />
              </div>
            </div>

            <div className="flex w-full justify-around pt-6">
              <button type="button" onClick={handleDecline} className="flex cursor-pointer flex-col items-center gap-2">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-rose-100 text-rose-600 transition hover:bg-rose-600 hover:text-white">
                  <PhoneOff className="h-7 w-7" />
                </span>
                <span className="text-xs font-semibold text-slate-600">Decline</span>
              </button>
              <button type="button" onClick={handleAnswer} className="flex cursor-pointer flex-col items-center gap-2">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-600/35 transition hover:scale-105 hover:bg-emerald-500">
                  <Phone className="h-7 w-7" />
                </span>
                <span className="text-xs font-semibold text-slate-600">Answer</span>
              </button>
            </div>
          </div>
        )}

        {/* STAGE 2: CONNECTED — LIVE AI SPEAKING ORB + CONVERSATION */}
        {stage === 'connected' && (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Hero AI Speaking Orb Panel */}
            <div className="flex flex-col items-center border-b border-slate-100 bg-gradient-to-b from-slate-50 to-white px-4 pb-4 pt-5">
              <div className="relative mb-3 grid h-20 w-20 place-items-center">
                <span
                  className={`absolute inset-0 rounded-full ${
                    orbState === 'speaking'
                      ? 'bg-gradient-to-br from-rose-500 via-rose-600 to-orange-500 anim-orb-speak'
                      : orbState === 'listening'
                      ? 'bg-gradient-to-br from-emerald-500 to-teal-600 anim-orb-listen'
                      : orbState === 'thinking'
                      ? 'bg-gradient-to-br from-indigo-500 to-violet-600 anim-spin-slow'
                      : 'bg-gradient-to-br from-slate-700 to-slate-900'
                  }`}
                />
                <span className="relative z-10 grid h-16 w-16 place-items-center rounded-full bg-white/15 text-white backdrop-blur-sm">
                  {orbState === 'thinking' ? (
                    <Loader2 className="h-7 w-7 animate-spin" />
                  ) : orbState === 'listening' ? (
                    <Mic className="h-7 w-7" />
                  ) : (
                    <Bot className="h-7 w-7" />
                  )}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span
                  className={`text-xs font-extrabold ${
                    orbState === 'speaking'
                      ? 'text-rose-600'
                      : orbState === 'listening'
                      ? 'text-emerald-600'
                      : orbState === 'thinking'
                      ? 'text-indigo-600'
                      : 'text-slate-600'
                  }`}
                >
                  {orbStatusText}
                </span>
                {lastProvider && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500">
                    {lastProvider}
                  </span>
                )}
              </div>

              <div className="mt-2">
                <LiveWaveform active={orbState !== 'idle'} color={orbColor} bars={16} />
              </div>
            </div>

            {/* Live transcript */}
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {messages.map((m, idx) => (
                <div key={idx} className={`anim-rise flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'rounded-br-md bg-slate-900 text-white'
                        : 'rounded-bl-md bg-slate-100 text-slate-800'
                    }`}
                  >
                    {m.role === 'ai' && (
                      <button
                        type="button"
                        onClick={() => speakText(m.text)}
                        className="mb-1 flex cursor-pointer items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700"
                      >
                        <Volume2 className="h-3.5 w-3.5" /> Replay voice
                      </button>
                    )}
                    {m.text}
                  </div>
                </div>
              ))}
              {sending && (
                <div className="flex items-center gap-2 px-2 text-xs font-medium text-indigo-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> AI is analyzing your reply…
                </div>
              )}
            </div>

            {/* Input bar */}
            <div className="border-t border-slate-100 bg-white p-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full transition ${
                    listening
                      ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/35'
                      : 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                  }`}
                  title="Speak with microphone"
                >
                  {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') sendMessage()
                  }}
                  placeholder={listening ? 'Listening…' : 'Tap mic or type reply…'}
                  className="min-w-0 flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => sendMessage()}
                  disabled={sending || !input.trim()}
                  className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => sendMessage(meta.samplePrompt)}
                  className="flex-1 cursor-pointer rounded-full bg-rose-50 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                >
                  Sample: Need Help
                </button>
                <button
                  type="button"
                  onClick={() => sendMessage('I am safe right now with water and shelter.')}
                  className="flex-1 cursor-pointer rounded-full bg-emerald-50 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  Sample: I&apos;m Safe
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
                className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-slate-100 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                {done ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Finish Call
                  </>
                ) : (
                  <>
                    <PhoneOff className="h-3.5 w-3.5 text-rose-600" /> End Call
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* STAGE 3: ENDED */}
        {stage === 'ended' && (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            {endedReason === 'completed' ? (
              <>
                <div className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h3 className="text-xl font-bold text-slate-900">Check-In Logged</h3>
                {lastSeverity && (
                  <span
                    className={`mt-2 rounded-full px-3 py-1 text-xs font-bold ${
                      lastSeverity === 'CRITICAL'
                        ? 'bg-rose-100 text-rose-700'
                        : lastSeverity === 'WARNING'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    AI Status: {lastSeverity}
                  </span>
                )}
                <p className="mt-3 text-sm leading-relaxed text-slate-500">
                  {isPreview
                    ? 'Preview call complete! In a real emergency alert, this triage summary syncs straight to your city authority queue.'
                    : 'Your update has been shared in real time with your local emergency command desk.'}
                </p>
              </>
            ) : (
              <>
                <div className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-amber-100 text-amber-700">
                  <PhoneOff className="h-7 w-7" />
                </div>
                <h3 className="text-xl font-bold text-slate-900">Unanswered — Escalated</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-500">
                  No one answered within 30 seconds, so this case was escalated to local responders for a welfare check.
                </p>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full cursor-pointer rounded-full bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
