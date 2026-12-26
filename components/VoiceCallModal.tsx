'use client'

import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Radio,
  RotateCcw,
  Send,
  Subtitles,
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
  // Never fall back to male voices (e.g. Microsoft David / Mark) — keep consistent female operator voice!
  const femalePool = pool.filter(
    (v) => !/\b(david|mark|george|guy|richard|james|daniel|ravi|hemant|prabhat|male|man)\b/i.test(v.name)
  )
  const candidates = femalePool.length ? femalePool : pool
  const preferred = candidates.find((v) =>
    /samantha|aria|jenny|ava|zira|hazel|susan|heera|swara|female|google uk english female/i.test(v.name)
  )
  return preferred || candidates[0] || null
}

function formatCallTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function base64ToBlob(b64: string, mime: string): Blob {
  const binary = atob(b64)
  const len = binary.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mime || 'audio/mpeg' })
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
    gain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.04)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.65)
    osc1.connect(gain)
    osc2.connect(gain)
    gain.connect(ctx.destination)
    osc1.start()
    osc2.start()
    osc1.stop(ctx.currentTime + 0.7)
    osc2.stop(ctx.currentTime + 0.7)
    setTimeout(() => ctx.close().catch(() => {}), 850)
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
  const firstName = (call.name || '').trim().split(/\s+/)[0] || 'there'
  const safeOpening = (call.openingPrompt || '')
    .replace(/\{name\}/gi, firstName)
    .replace(/^(Hello|Hola|नमस्ते|नमस्कार|வணக்கம்|নমস্কার)\s+there,/i, `$1 ${firstName},`)

  const [stage, setStage] = useState<'ringing' | 'connected' | 'ended'>('ringing')
  const [secondsLeft, setSecondsLeft] = useState(30)
  const [callSeconds, setCallSeconds] = useState(0)
  const [messages, setMessages] = useState<CallMessage[]>(
    call.history?.length
      ? call.history.map((m, i) => (i === 0 && m.role === 'ai' ? { ...m, text: safeOpening } : m))
      : [{ role: 'ai', text: safeOpening, timestamp: new Date().toISOString() }]
  )
  const [input, setInput] = useState('')
  const [liveHearing, setLiveHearing] = useState('')
  const [showTextBox, setShowTextBox] = useState(false)
  const [showCaptions, setShowCaptions] = useState(false)
  const [listening, setListening] = useState(false)
  const [sending, setSending] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [muted, setMuted] = useState(false)
  const [done, setDone] = useState(false)
  const [lastCallStatus, setLastCallStatus] = useState<'calling' | 'help' | 'safe'>('calling')
  const [endedReason, setEndedReason] = useState<'escalated' | 'completed'>('escalated')
  const [voiceEngine, setVoiceEngine] = useState<string>('')
  const [lastSpoken, setLastSpoken] = useState<string>(safeOpening)

  const recRef = useRef<SpeechRecLike | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)
  const ttsAbortRef = useRef<AbortController | null>(null)
  const openingPrefetchRef = useRef<Promise<{ blob: Blob; provider: string } | null> | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  // Live refs so auto-listen callbacks never read stale state
  const stageRef = useRef(stage)
  const mutedRef = useRef(muted)
  const showTextRef = useRef(showTextBox)
  const doneRef = useRef(done)
  const messagesRef = useRef(messages)
  const sendingRef = useRef(sending)
  const unmountedRef = useRef(false)
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoListenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  stageRef.current = stage
  mutedRef.current = muted
  showTextRef.current = showTextBox
  doneRef.current = done
  messagesRef.current = messages
  sendingRef.current = sending

  const meta = HAZARD_META[call.hazard] || HAZARD_META.custom

  const stopAutoListenTimer = () => {
    if (autoListenTimerRef.current) {
      clearTimeout(autoListenTimerRef.current)
      autoListenTimerRef.current = null
    }
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current)
      autoCloseTimerRef.current = null
    }
  }

  const stopMic = () => {
    stopAutoListenTimer()
    try {
      recRef.current?.stop()
    } catch {
      // noop
    }
    recRef.current = null
    setListening(false)
  }

  const stopAudio = () => {
    stopAutoListenTimer()
    try {
      ttsAbortRef.current?.abort()
    } catch {
      // noop
    }
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setSpeaking(false)
  }

  const scheduleAutoListen = () => {
    stopAutoListenTimer()
    if (unmountedRef.current) return
    if (stageRef.current !== 'connected' || mutedRef.current || showTextRef.current || doneRef.current || sendingRef.current) {
      return
    }
    // Seamlessly re-open mic right after dispatcher finishes speaking — real ongoing phone call!
    autoListenTimerRef.current = setTimeout(() => {
      if (stageRef.current === 'connected' && !mutedRef.current && !showTextRef.current && !doneRef.current && !sendingRef.current) {
        startMic()
      }
    }, 220)
  }

  // Prefetch the opening Sarah/Shivani neural voice audio while ringing so Answer plays INSTANTLY
  useEffect(() => {
    if (!safeOpening.trim()) return
    const ctrl = new AbortController()
    openingPrefetchRef.current = fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: safeOpening, language: lang, tone: 'urgent', provider: 'auto' }),
      signal: ctrl.signal,
    })
      .then(async (r) => {
        if (!r.ok) return null
        const provider = r.headers.get('X-TTS-Provider') || ''
        const blob = await r.blob()
        return { blob, provider }
      })
      .catch(() => null)
    return () => {
      ctrl.abort()
    }
  }, [safeOpening, lang])

  // Call duration timer while connected
  useEffect(() => {
    if (stage !== 'connected') return
    setCallSeconds(0)
    const iv = setInterval(() => setCallSeconds((s) => s + 1), 1000)
    return () => clearInterval(iv)
  }, [stage])

  useEffect(() => {
    if (showCaptions) {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
    }
  }, [messages, showCaptions])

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
    unmountedRef.current = false
    return () => {
      unmountedRef.current = true
      stopMic()
      stopAudio()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleAfterDispatcherSpoke = () => {
    if (unmountedRef.current || stageRef.current !== 'connected') return
    if (doneRef.current) {
      // ONLY end the call AFTER Sarah finishes speaking her full safety instructions!
      autoCloseTimerRef.current = setTimeout(() => {
        if (!unmountedRef.current && stageRef.current === 'connected') {
          setEndedReason('completed')
          setStage('ended')
        }
      }, 1200)
      return
    }
    scheduleAutoListen()
  }

  const speakBrowserFallback = (text: string, onStart?: () => void) => {
    onStart?.()
    if (mutedRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      handleAfterDispatcherSpoke()
      return
    }
    try {
      window.speechSynthesis.cancel()
      const utter = new SpeechSynthesisUtterance(text)
      const locale = getSpeechLocale(lang)
      utter.lang = locale
      const voice = pickBestVoice(locale)
      if (voice) utter.voice = voice
      utter.rate = 1.0
      utter.pitch = 1.06
      utter.onstart = () => setSpeaking(true)
      utter.onend = () => {
        setSpeaking(false)
        handleAfterDispatcherSpoke()
      }
      utter.onerror = () => {
        setSpeaking(false)
        handleAfterDispatcherSpoke()
      }
      setVoiceEngine('Browser backup')
      setSpeaking(true)
      window.speechSynthesis.speak(utter)
    } catch {
      setSpeaking(false)
      handleAfterDispatcherSpoke()
    }
  }

  const playAudioBlob = async (blob: Blob, provider: string, fallbackText: string, onStart?: () => void) => {
    const url = URL.createObjectURL(blob)
    audioUrlRef.current = url
    setVoiceEngine(provider === 'elevenlabs' ? 'ElevenLabs HD' : provider === 'gnani' ? 'Gnani Timbre v3' : 'Neural Voice')
    const audio = new Audio(url)
    audioRef.current = audio
    audio.onended = () => {
      setSpeaking(false)
      if (audioUrlRef.current === url) {
        URL.revokeObjectURL(url)
        audioUrlRef.current = null
      }
      handleAfterDispatcherSpoke()
    }
    audio.onerror = () => {
      setSpeaking(false)
      speakBrowserFallback(fallbackText, onStart)
    }
    onStart?.()
    setSpeaking(true)
    await audio.play()
  }

  const speakText = async (
    text: string,
    tone: 'urgent' | 'calm' | 'reassuring' = 'urgent',
    onStart?: () => void
  ) => {
    setLastSpoken(text)
    if (mutedRef.current || !text.trim()) {
      onStart?.()
      scheduleAutoListen()
      return
    }
    stopAudio()
    const ctrl = new AbortController()
    ttsAbortRef.current = ctrl
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language: lang, tone, provider: 'auto' }),
        signal: ctrl.signal,
      })
      if (!resp.ok) throw new Error(`TTS HTTP ${resp.status}`)
      const used = resp.headers.get('X-TTS-Provider') || ''
      const blob = await resp.blob()
      if (ctrl.signal.aborted) return
      await playAudioBlob(blob, used, text, onStart)
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return
      speakBrowserFallback(text, onStart)
    }
  }

  const startMic = () => {
    if (typeof window === 'undefined' || recRef.current) return
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike
      webkitSpeechRecognition?: new () => SpeechRecLike
    }
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition
    if (!SR) {
      setShowTextBox(true)
      return
    }
    stopAudio()
    const rec = new SR()
    rec.lang = getSpeechLocale(lang)
    rec.continuous = false
    rec.interimResults = true
    let latest = ''
    rec.onresult = (ev) => {
      let tr = ''
      for (let i = ev.resultIndex; i < ev.results.length; i++) tr += ev.results[i][0].transcript
      latest = tr.trim()
      setLiveHearing(latest)
    }
    rec.onerror = () => {
      recRef.current = null
      setListening(false)
      setLiveHearing('')
    }
    rec.onend = () => {
      recRef.current = null
      setListening(false)
      const spoken = latest
      setLiveHearing('')
      if (spoken && stageRef.current === 'connected') {
        void sendMessage(spoken)
      }
    }
    try {
      recRef.current = rec
      setListening(true)
      setLiveHearing('')
      rec.start()
    } catch {
      recRef.current = null
      setListening(false)
    }
  }

  const toggleMic = () => {
    if (listening) {
      stopMic()
      return
    }
    startMic()
  }

  const handleAnswer = async () => {
    setStage('connected')
    stageRef.current = 'connected'
    setLastSpoken(safeOpening)
    if (mutedRef.current) {
      scheduleAutoListen()
      return
    }
    setSpeaking(true)
    try {
      const prefetched = openingPrefetchRef.current ? await openingPrefetchRef.current : null
      if (prefetched?.blob) {
        await playAudioBlob(prefetched.blob, prefetched.provider, safeOpening)
        return
      }
    } catch {
      // fall through to live fetch
    }
    void speakText(safeOpening, 'urgent')
  }

  const handleDecline = async () => {
    stopMic()
    stopAudio()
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
    if (!text || sendingRef.current) return
    stopMic()
    stopAudio()
    setSending(true)
    sendingRef.current = true
    setInput('')

    const prevMessages = messagesRef.current
    const userMsg: CallMessage = { role: 'user', text, timestamp: new Date().toISOString() }
    const nextHistory = [...prevMessages, userMsg]
    setMessages(nextHistory)

    try {
      // SINGLE round-trip: Groq LLM triage + Sarah/Shivani neural TTS fused on the backend!
      const res = await fetch('/api/ai/voice-turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hazard: call.hazard,
          language: lang,
          history: prevMessages.map((m) => ({ role: m.role, text: m.text })),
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
        const aiReply = json.ai?.reply || 'Copy — stay with me, are you safe right now?'
        const aiMsg: CallMessage = { role: 'ai', text: aiReply, timestamp: new Date().toISOString() }
        const fullHistory = [...nextHistory, aiMsg]
        const nextStatus: 'calling' | 'help' | 'safe' =
          json.status === 'safe' ? 'safe' : json.status === 'help' ? 'help' : 'calling'

        setLastSpoken(aiReply)

        // Fire-and-forget Firestore sync so audio playback is NEVER blocked
        void updateCallAfterTurn(call.campaignId, call.citizenUid, {
          history: fullHistory,
          englishTranslation: json.ai?.english_translation || text,
          triage: json.ai?.triage,
          status: nextStatus,
          aiProvider: json.ai?.provider || 'fallback',
          aiModel: json.ai?.model || 'deterministic-local-rules',
          priorityScore: json.priority_score ?? (nextStatus === 'calling' ? 35 : nextStatus === 'safe' ? 0 : 75),
        }).catch(() => {})

        let revealed = false
        const revealState = () => {
          if (revealed) return
          revealed = true
          setMessages(fullHistory)
          setLastCallStatus(nextStatus)
          const isDone = Boolean(json.ai?.done)
          setDone(isDone)
          doneRef.current = isDone
          setSending(false)
          sendingRef.current = false
        }

        if (!mutedRef.current && json.audio_base64) {
          try {
            const blob = base64ToBlob(json.audio_base64, json.audio_mime || 'audio/mpeg')
            await playAudioBlob(blob, json.tts_provider || '', aiReply, revealState)
          } catch {
            speakBrowserFallback(aiReply, revealState)
          }
        } else if (!mutedRef.current) {
          await speakText(aiReply, nextStatus === 'safe' ? 'reassuring' : 'urgent', revealState)
        } else {
          revealState()
        }
        revealState()
      } else {
        setSending(false)
        sendingRef.current = false
      }
    } catch {
      const fallbackMsg = 'Network interruption. If you are in immediate danger, dial official emergency services now.'
      setMessages((prev) => [...prev, { role: 'ai', text: fallbackMsg, timestamp: new Date().toISOString() }])
      setSending(false)
      sendingRef.current = false
    }
  }

  const activeState = speaking ? 'speaking' : listening ? 'listening' : sending ? 'responding' : 'live'
  const waveColor =
    activeState === 'speaking' ? '#f87171' : activeState === 'listening' ? '#34d399' : '#94a3b8'

  return (
    <div className="fixed inset-0 z-[1000] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="anim-rise flex h-[620px] max-h-[92vh] w-full max-w-[390px] flex-col overflow-hidden rounded-[28px] border border-white/15 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-white shadow-[0_32px_90px_-12px_rgba(0,0,0,0.65)]">
        {/* Top Call Bar */}
        <div className="flex items-center justify-between px-6 pt-5 pb-2">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300 tabular-nums">
              {stage === 'connected' ? `Live · ${formatCallTime(callSeconds)}` : `Emergency · ${meta.short}`}
            </span>
          </div>
          {voiceEngine && stage === 'connected' && (
            <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-slate-200">
              {voiceEngine}
            </span>
          )}
        </div>

        {/* RINGING */}
        {stage === 'ringing' && (
          <div className="flex flex-1 flex-col items-center justify-between px-7 py-10 text-center">
            <div>
              <div className="relative mx-auto mb-8 grid h-28 w-28 place-items-center">
                <span className="anim-pulse-soft absolute inset-0 rounded-full bg-red-500/25" />
                <span className="anim-pulse-soft absolute inset-3 rounded-full bg-red-500/20" />
                <span className="relative grid h-20 w-20 place-items-center rounded-full bg-red-600 text-white shadow-xl shadow-red-600/40">
                  <Radio className="h-9 w-9" />
                </span>
              </div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-red-400">Incoming Voice Call</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-white">LifelineX Dispatch</h2>
              <p className="mt-1 text-sm text-slate-400">{meta.label}</p>
              {call.customReason && (
                <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-200">
                  {call.customReason}
                </p>
              )}
              <p className="mt-6 text-xs text-slate-400">
                Escalating to responders in{' '}
                <strong className="font-semibold text-white tabular-nums">{secondsLeft}s</strong>
              </p>
              <div className="mx-auto mt-2 h-1 w-44 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-red-500 transition-all duration-1000"
                  style={{ width: `${(secondsLeft / 30) * 100}%` }}
                />
              </div>
            </div>

            <div className="flex w-full items-center justify-center gap-14 pb-2">
              <button type="button" onClick={handleDecline} className="flex cursor-pointer flex-col items-center gap-2.5">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/35 transition hover:bg-red-500">
                  <PhoneOff className="h-7 w-7" />
                </span>
                <span className="text-xs font-medium text-slate-300">Decline</span>
              </button>
              <button type="button" onClick={handleAnswer} className="flex cursor-pointer flex-col items-center gap-2.5">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/35 transition hover:bg-emerald-400">
                  <Phone className="h-7 w-7" />
                </span>
                <span className="text-xs font-medium text-slate-300">Answer</span>
              </button>
            </div>
          </div>
        )}

        {/* CONNECTED — Real Live Hands-Free Phone Call */}
        {stage === 'connected' && (
          <div className="flex flex-1 flex-col justify-between overflow-hidden px-6 pb-6 pt-3">
            {/* Caller Identity + Breathing Voice Orb */}
            <div className="flex flex-col items-center text-center">
              <h2 className="text-xl font-bold tracking-tight text-white">LifelineX Dispatch</h2>
              <p className="mt-1 text-xs font-medium text-slate-400">
                {lastCallStatus === 'help'
                  ? 'Rescue unit flagged'
                  : lastCallStatus === 'safe'
                  ? 'Confirmed safe'
                  : meta.label}
              </p>

              <div className="relative my-7 grid h-36 w-36 place-items-center">
                {activeState === 'speaking' && (
                  <>
                    <span className="anim-pulse-soft absolute inset-0 rounded-full bg-red-500/20" />
                    <span className="absolute inset-3 rounded-full border border-red-400/40 bg-red-500/10" />
                  </>
                )}
                {activeState === 'listening' && (
                  <>
                    <span className="anim-pulse-soft absolute inset-0 rounded-full bg-emerald-500/25" />
                    <span className="absolute inset-3 rounded-full border border-emerald-400/45 bg-emerald-500/10" />
                  </>
                )}
                {activeState === 'responding' && (
                  <span className="anim-pulse-soft absolute inset-2 rounded-full bg-white/10" />
                )}
                <div
                  className={`relative grid h-24 w-24 place-items-center rounded-full border transition-all duration-300 ${
                    activeState === 'speaking'
                      ? 'border-red-400/60 bg-red-600/90 shadow-[0_0_40px_rgba(239,68,68,0.45)]'
                      : activeState === 'listening'
                      ? 'border-emerald-400/60 bg-emerald-600/90 shadow-[0_0_40px_rgba(16,185,129,0.45)]'
                      : 'border-white/20 bg-slate-800/90'
                  }`}
                >
                  {activeState === 'listening' ? (
                    <Mic className="h-9 w-9 text-white" />
                  ) : (
                    <Radio className="h-9 w-9 text-white" />
                  )}
                </div>
              </div>

              <div className="flex flex-col items-center gap-2">
                <LiveWaveform
                  active={activeState === 'speaking' || activeState === 'listening' || activeState === 'responding'}
                  color={waveColor}
                  bars={12}
                />
                <span className="text-xs font-medium text-slate-300">
                  {activeState === 'speaking'
                    ? 'On the line…'
                    : activeState === 'listening'
                    ? 'Listening to you…'
                    : activeState === 'responding'
                    ? 'Hold on…'
                    : 'Tap mic to speak'}
                </span>
                {/* Subtle whisper of ONLY the citizen's own voice while speaking */}
                {listening && liveHearing && (
                  <p className="mt-1 max-w-[290px] truncate rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] text-emerald-200">
                    “{liveHearing}”
                  </p>
                )}
              </div>
            </div>

            {/* Optional Captions Drawer (hidden by default so call feels pure audio) */}
            {showCaptions && (
              <div
                ref={scrollRef}
                className="my-2.5 max-h-32 overflow-y-auto rounded-2xl border border-white/10 bg-black/35 px-3.5 py-2.5 text-xs leading-relaxed text-slate-200"
              >
                {messages.map((m, idx) => (
                  <p key={idx} className={m.role === 'user' ? 'mb-1.5 text-emerald-300' : 'mb-1.5 text-slate-100'}>
                    <span className="mr-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {m.role === 'user' ? 'You:' : 'Dispatch:'}
                    </span>
                    {m.text}
                  </p>
                ))}
                <button
                  type="button"
                  onClick={() => void speakText(lastSpoken, lastCallStatus === 'safe' ? 'reassuring' : 'urgent')}
                  className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[10.5px] font-semibold text-slate-400 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" /> Replay last voice
                </button>
              </div>
            )}

            {/* Optional Text Reply Bar (when citizen prefers to type instead of speaking) */}
            {showTextBox && (
              <div className="my-2.5 flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 p-1.5">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void sendMessage()
                  }}
                  placeholder="Type a message if you can't speak…"
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm text-white placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void sendMessage()}
                  disabled={sending || !input.trim()}
                  className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-emerald-500 text-white hover:bg-emerald-400 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Primary Phone Controls */}
            <div className="pt-2">
              <div className="mb-4 flex justify-center">
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={sending}
                  className={`flex h-14 cursor-pointer items-center gap-2.5 rounded-full px-8 text-sm font-semibold transition disabled:opacity-50 ${
                    listening
                      ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/35 hover:bg-emerald-400'
                      : 'bg-white text-slate-900 shadow-lg hover:bg-slate-100'
                  }`}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {listening ? 'Send Voice' : 'Speak Now'}
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    const next = !muted
                    setMuted(next)
                    if (next) stopAudio()
                  }}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl py-2.5 transition ${
                    muted ? 'bg-white/20 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  <span className="text-[10px] font-medium">{muted ? 'Muted' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCaptions((v) => !v)}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl py-2.5 transition ${
                    showCaptions ? 'bg-white/20 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Subtitles className="h-4 w-4" />
                  <span className="text-[10px] font-medium">Captions</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !showTextBox
                    setShowTextBox(next)
                    if (next) stopMic()
                  }}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl py-2.5 transition ${
                    showTextBox ? 'bg-white/20 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <MessageSquare className="h-4 w-4" />
                  <span className="text-[10px] font-medium">Text</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopMic()
                    stopAudio()
                    if (done) {
                      setEndedReason('completed')
                      setStage('ended')
                    } else {
                      onClose()
                    }
                  }}
                  className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl bg-red-600 py-2.5 text-white shadow-md shadow-red-600/30 transition hover:bg-red-500"
                >
                  <PhoneOff className="h-4 w-4" />
                  <span className="text-[10px] font-semibold">{done ? 'Finish' : 'End'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ENDED */}
        {stage === 'ended' && (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            {endedReason === 'completed' ? (
              <>
                <div className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 text-emerald-400">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h3 className="text-xl font-bold text-white">Response Logged</h3>
                <p className="mt-2 text-sm text-slate-400">
                  {lastCallStatus === 'help'
                    ? 'Your location and summary have been sent to your local emergency command desk.'
                    : 'You are recorded as safe for this alert.'}
                </p>
              </>
            ) : (
              <>
                <div className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-amber-500/15 text-amber-400">
                  <PhoneOff className="h-7 w-7" />
                </div>
                <h3 className="text-xl font-bold text-white">Call Escalated</h3>
                <p className="mt-2 text-sm text-slate-400">
                  No response was received within 30 seconds. Local responders have been notified for a welfare check.
                </p>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="mt-7 w-full cursor-pointer rounded-full bg-white py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
