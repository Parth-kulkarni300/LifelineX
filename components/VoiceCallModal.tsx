'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Captions,
  Keyboard,
  MicOff,
  Phone,
  RotateCcw,
  Send,
  Volume2,
} from 'lucide-react'
import { CallDoc, CallMessage, SupportedLang } from '@/lib/types'
import { getSpeechLocale, HAZARD_META } from '@/lib/i18n'
import { markCallAnswered, markCallOutcome, updateCallAfterTurn } from '@/lib/db'

interface SpeechRecLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((ev?: { error?: string }) => void) | null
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
  onHold,
}: {
  call: CallDoc
  hazardScore: number
  lang: SupportedLang
  onClose: () => void
  onHold: () => void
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
  const [showTextBox, setShowTextBox] = useState(false)
  const [showCaptions, setShowCaptions] = useState(false)
  const [listening, setListening] = useState(false)
  const [sending, setSending] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [muted, setMuted] = useState(false)
  const [micOff, setMicOff] = useState(false)
  const [done, setDone] = useState(false)
  const [lastCallStatus, setLastCallStatus] = useState<'calling' | 'help' | 'safe'>('calling')
  // Whether the citizen's latest status has reached the command desk
  const [saveState, setSaveState] = useState<'idle' | 'sending' | 'saved' | 'failed'>('idle')
  const saveSeqRef = useRef(0)
  const escalatedRef = useRef(false)
  const [endedReason, setEndedReason] = useState<'escalated' | 'completed'>('escalated')
  const [lastSpoken, setLastSpoken] = useState<string>(safeOpening)

  const recRef = useRef<SpeechRecLike | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const ringAudioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)
  const ttsAbortRef = useRef<AbortController | null>(null)
  const turnAbortRef = useRef<AbortController | null>(null)
  const priorityQuoteRef = useRef<string>(call.priorityQuote || '')
  const openingPrefetchRef = useRef<Promise<{ blob: Blob; provider: string } | null> | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  // Live refs so auto-listen callbacks never read stale state
  const stageRef = useRef(stage)
  const mutedRef = useRef(muted)
  const micOffRef = useRef(micOff)
  const showTextRef = useRef(showTextBox)
  const doneRef = useRef(done)
  const messagesRef = useRef(messages)
  const sendingRef = useRef(sending)
  const callStatusRef = useRef(call.status)
  const unmountedRef = useRef(false)
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoListenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  stageRef.current = stage
  mutedRef.current = muted
  micOffRef.current = micOff
  showTextRef.current = showTextBox
  doneRef.current = done
  messagesRef.current = messages
  sendingRef.current = sending
  callStatusRef.current = call.status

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
    try {
      turnAbortRef.current?.abort()
    } catch {
      // noop
    }
    if (ringAudioRef.current) {
      ringAudioRef.current.pause()
      ringAudioRef.current.currentTime = 0
      ringAudioRef.current = null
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

  const scheduleAutoListen = (delay = 220) => {
    stopAutoListenTimer()
    if (unmountedRef.current) return
    autoListenTimerRef.current = setTimeout(() => {
      if (stageRef.current === 'connected' && !micOffRef.current && !showTextRef.current && !doneRef.current && !sendingRef.current) {
        startMic()
      }
    }, delay)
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

  // Play user's loud emergency alarm MP3 while ringing (falls back gently if autoplay blocked)
  useEffect(() => {
    if (stage !== 'ringing' || muted) return
    const ring = new Audio('/emergency-ring.mp3')
    ring.loop = true
    ring.volume = 0.85
    ringAudioRef.current = ring
    ring.play().catch(() => {
      playUrgentRing()
    })
    return () => {
      ring.pause()
      ring.currentTime = 0
      if (ringAudioRef.current === ring) ringAudioRef.current = null
    }
  }, [stage, muted])

  // Retries a write and reports failure. A newer save supersedes an older one, so a retry never restores stale status.
  // Offline writes neither resolve nor reject, so anything unconfirmed after 8s counts as not delivered.
  const saveCall = (write: () => Promise<void>): Promise<boolean> => {
    const seq = ++saveSeqRef.current
    const isLatest = () => seq === saveSeqRef.current
    const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
    setSaveState((prev) => (prev === 'failed' ? prev : 'sending'))
    const slow = setTimeout(() => {
      if (isLatest()) setSaveState('failed')
    }, 8000)
    const attempts = (async () => {
      for (let attempt = 1; attempt <= 3 && isLatest(); attempt++) {
        try {
          await write()
          if (isLatest()) setSaveState('saved')
          return true
        } catch (err) {
          console.error('[LifelineX] saving call status failed:', err)
          if (attempt < 3) await pause(attempt * 1000)
        }
      }
      if (isLatest()) setSaveState('failed')
      return false
    })().finally(() => clearTimeout(slow))
    return Promise.race([attempts, pause(8000).then(() => false)])
  }

  useEffect(() => {
    if (stage !== 'ringing') return
    if (secondsLeft <= 0) {
      // The write updates `call`, which re-runs this effect: escalate only once
      if (escalatedRef.current) return
      escalatedRef.current = true
      onHold()
      setEndedReason('escalated')
      setStage('ended')
      void saveCall(() =>
        markCallOutcome(
          call.campaignId,
          call,
          'no_answer',
          'No answer after 30 seconds — escalated for welfare check.',
          hazardScore
        )
      )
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
    if (unmountedRef.current || stageRef.current !== 'connected') return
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
      setSpeaking(true)
      window.speechSynthesis.speak(utter)
    } catch {
      setSpeaking(false)
      handleAfterDispatcherSpoke()
    }
  }

  const playAudioBlob = async (blob: Blob, provider: string, fallbackText: string, onStart?: () => void) => {
    if (unmountedRef.current || stageRef.current !== 'connected') {
      onStart?.()
      return
    }
    const url = URL.createObjectURL(blob)
    audioUrlRef.current = url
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
    if (typeof window === 'undefined' || recRef.current || micOffRef.current) return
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
    }
    rec.onerror = (ev) => {
      // Silence is normal on a phone line; anything else means the mic cannot be used
      if (ev?.error === 'no-speech' || ev?.error === 'aborted') return
      micOffRef.current = true
      setMicOff(true)
      setShowTextBox(true)
    }
    rec.onend = () => {
      // recRef is cleared first when we stop the mic ourselves (mute, hang up, typing)
      if (recRef.current !== rec) return
      recRef.current = null
      setListening(false)
      if (stageRef.current !== 'connected') return
      if (latest) void sendMessage(latest)
      else scheduleAutoListen(800)
    }
    try {
      recRef.current = rec
      setListening(true)
      rec.start()
    } catch {
      recRef.current = null
      setListening(false)
    }
  }

  const toggleMic = () => {
    const next = !micOff
    setMicOff(next)
    micOffRef.current = next
    if (next) stopMic()
    else if (!speaking) scheduleAutoListen()
  }

  const handleAnswer = async () => {
    onHold()
    void saveCall(() => markCallAnswered(call.campaignId, call.citizenUid))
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
    escalatedRef.current = true
    stopMic()
    stopAudio()
    onHold()
    setEndedReason('escalated')
    setStage('ended')
    const saved = await saveCall(() =>
      markCallOutcome(
        call.campaignId,
        call,
        'no_answer',
        'Call declined during active emergency alert — escalated for welfare check.',
        hazardScore
      )
    )
    // Stay open when it failed, so the citizen sees that nobody was told
    if (saved) onClose()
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
      const turnCtrl = new AbortController()
      turnAbortRef.current = turnCtrl
      // SINGLE round-trip: Groq LLM triage + Sarah/Shivani neural TTS fused on the backend!
      const res = await fetch('/api/ai/voice-turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: turnCtrl.signal,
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
          hazard_area: call.hazardArea || '',
          distance_km: typeof call.distanceKm === 'number' ? call.distanceKm : undefined,
        }),
      })
      if (turnCtrl.signal.aborted || unmountedRef.current || stageRef.current !== 'connected') {
        setSending(false)
        sendingRef.current = false
        return
      }
      if (res.ok) {
        const json = await res.json()
        if (turnCtrl.signal.aborted || unmountedRef.current || stageRef.current !== 'connected') {
          setSending(false)
          sendingRef.current = false
          return
        }
        const aiReply = json.ai?.reply || 'Copy — stay with me, are you safe right now?'
        const aiMsg: CallMessage = { role: 'ai', text: aiReply, timestamp: new Date().toISOString() }
        const fullHistory = [...nextHistory, aiMsg]
        // A follow-up reply that is merely inconclusive must not pull someone out of the rescue queue
        const nextStatus: 'calling' | 'help' | 'safe' =
          json.status === 'safe' ? 'safe' : json.status === 'help' || callStatusRef.current === 'help' ? 'help' : 'calling'

        const translatedQuote = json.ai?.english_translation || text
        // Lock the exact line that flagged them into priority so later answers never overwrite it!
        if (nextStatus === 'help' && !priorityQuoteRef.current) {
          priorityQuoteRef.current = translatedQuote
        } else if (nextStatus === 'safe') {
          priorityQuoteRef.current = translatedQuote
        }

        setLastSpoken(aiReply)

        // Fire-and-forget Firestore sync so audio playback is NEVER blocked
        void saveCall(() => updateCallAfterTurn(call.campaignId, call.citizenUid, {
          history: fullHistory,
          englishTranslation: translatedQuote,
          priorityQuote: priorityQuoteRef.current || translatedQuote,
          triage: json.ai?.triage,
          status: nextStatus,
          aiProvider: json.ai?.provider || 'fallback',
          aiModel: json.ai?.model || 'deterministic-local-rules',
          priorityScore: json.priority_score ?? (nextStatus === 'calling' ? 35 : nextStatus === 'safe' ? 0 : 75),
        }))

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
        setSaveState('failed')
        setSending(false)
        sendingRef.current = false
        scheduleAutoListen()
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError' || unmountedRef.current || stageRef.current !== 'connected') {
        setSending(false)
        sendingRef.current = false
        return
      }
      const fallbackMsg = 'Network interruption. If you are in immediate danger, dial official emergency services now.'
      setMessages((prev) => [...prev, { role: 'ai', text: fallbackMsg, timestamp: new Date().toISOString() }])
      setSaveState('failed')
      setSending(false)
      sendingRef.current = false
      scheduleAutoListen()
    }
  }

  const short = '[@media(max-height:640px)]:'
  const roundKey = (active: boolean) =>
    `grid h-[56px] w-[56px] cursor-pointer place-items-center rounded-full transition [@media(max-height:640px)]:h-11 [@media(max-height:640px)]:w-11 ${
      active ? 'bg-white text-slate-900' : 'bg-white/15 text-white hover:bg-white/25'
    }`
  const callKeys = [
    { label: 'mute', icon: <MicOff className="h-5.5 w-5.5" />, active: micOff, press: toggleMic },
    {
      label: 'keyboard',
      icon: <Keyboard className="h-5.5 w-5.5" />,
      active: showTextBox,
      press: () => {
        const next = !showTextBox
        setShowTextBox(next)
        showTextRef.current = next
        if (next) stopMic()
        else scheduleAutoListen()
      },
    },
    {
      label: 'speaker',
      icon: <Volume2 className="h-5.5 w-5.5" />,
      active: !muted,
      press: () => {
        const next = !muted
        setMuted(next)
        mutedRef.current = next
        if (next) {
          stopAudio()
          scheduleAutoListen()
        }
      },
    },
    { label: 'captions', icon: <Captions className="h-5.5 w-5.5" />, active: showCaptions, press: () => setShowCaptions((v) => !v) },
    {
      label: 'repeat',
      icon: <RotateCcw className="h-5.5 w-5.5" />,
      active: false,
      press: () => {
        stopMic()
        void speakText(lastSpoken, lastCallStatus === 'safe' ? 'reassuring' : 'urgent')
      },
    },
  ]
  const hangUp = () => {
    stageRef.current = 'ended'
    stopMic()
    stopAudio()
    if (done || saveState === 'sending' || saveState === 'failed') {
      setEndedReason('completed')
      setStage('ended')
    } else {
      onClose()
    }
  }
  const roundCall = `grid h-[64px] w-[64px] place-items-center rounded-full text-white transition ${short}h-14 ${short}w-14`

  return (
    <div className="fixed inset-0 z-[1000] grid grid-cols-1 grid-rows-1 place-items-center bg-black/70 sm:p-4">
      <div className="anim-rise flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#3a4250] via-[#1d222b] to-[#0b0d11] text-white sm:h-[630px] sm:max-h-full sm:max-w-[325px] sm:rounded-[38px] sm:border-[5px] sm:border-black sm:shadow-2xl">
        {/* Caller identity */}
        <div className={`shrink-0 px-6 pt-12 text-center ${short}pt-5`}>
          <h2 className="text-[28px] font-light leading-tight tracking-tight [@media(max-height:640px)]:text-2xl">LifelineX</h2>
          <p className="mt-1 text-base text-white/65 tabular-nums">
            {stage === 'connected'
              ? formatCallTime(callSeconds)
              : stage === 'ended'
              ? 'call ended'
              : `Emergency · ${call.customReason || meta.label}`}
          </p>
        </div>

        {saveState === 'failed' && (
          <p role="alert" className="mx-5 mt-4 shrink-0 rounded-2xl bg-[#ff3b30] px-4 py-2.5 text-center text-sm font-medium">
            Your status has not reached the command desk. If you are in danger, call 112 / 911 now.
          </p>
        )}

        {stage === 'ringing' && (
          <div className={`flex min-h-0 flex-1 flex-col justify-end px-10 pb-14 ${short}pb-5`}>
            <p className="mb-8 text-center text-xs text-white/45 tabular-nums [@media(max-height:640px)]:mb-4">
              Responders are alerted if unanswered in {secondsLeft}s
            </p>
            <div className="flex items-end justify-between">
              <button type="button" onClick={handleDecline} className="flex cursor-pointer flex-col items-center gap-2.5">
                <span className={`${roundCall} bg-[#ff3b30] hover:brightness-110`}>
                  <Phone className="h-8 w-8 rotate-[135deg] fill-current" />
                </span>
                <span className="text-sm">Decline</span>
              </button>
              <button type="button" onClick={handleAnswer} className="flex cursor-pointer flex-col items-center gap-2.5">
                <span className={`${roundCall} bg-[#34c759] hover:brightness-110`}>
                  <Phone className="h-8 w-8 fill-current" />
                </span>
                <span className="text-sm">Accept</span>
              </button>
            </div>
          </div>
        )}

        {stage === 'connected' && (
          <div className={`flex min-h-0 flex-1 flex-col px-6 pb-12 ${short}pb-4`}>
            <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto">
              {showCaptions && (
                <div ref={scrollRef} className="my-3 max-h-40 overflow-y-auto text-sm leading-relaxed">
                  {messages.map((m, idx) => (
                    <p key={idx} className="mb-2">
                      <span className="mr-1.5 text-white/45">{m.role === 'user' ? 'You' : 'LifelineX'}</span>
                      {m.text}
                    </p>
                  ))}
                </div>
              )}
              {showTextBox && (
                <div className="my-3 flex shrink-0 items-center gap-2 rounded-full bg-white/15 p-1.5">
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void sendMessage()
                    }}
                    placeholder="Type if you can't speak"
                    autoFocus
                    className="min-w-0 flex-1 bg-transparent px-3 py-1.5 text-sm placeholder:text-white/45 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Send"
                    onClick={() => void sendMessage()}
                    disabled={sending || !input.trim()}
                    className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full bg-[#34c759] disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap justify-center gap-y-5 py-4 [@media(max-height:640px)]:gap-y-2 [@media(max-height:640px)]:py-2">
              {callKeys.map((k) => (
                <div key={k.label} className="flex w-1/3 flex-col items-center gap-1.5 [@media(max-height:640px)]:w-1/5">
                  <button type="button" aria-label={k.label} aria-pressed={k.active} onClick={k.press} className={roundKey(k.active)}>
                    {k.icon}
                  </button>
                  <span className="text-[13px] text-white/80">{k.label}</span>
                </div>
              ))}
            </div>

            <div className="flex shrink-0 justify-center pt-2">
              <button type="button" aria-label="End call" onClick={hangUp} className={`${roundCall} cursor-pointer bg-[#ff3b30] hover:brightness-110`}>
                <Phone className="h-8 w-8 rotate-[135deg] fill-current" />
              </button>
            </div>
          </div>
        )}

        {stage === 'ended' && (
          <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-8 py-6 text-center [justify-content:safe_center]">
            <p className="text-sm leading-relaxed text-white/75">
              {saveState === 'failed'
                ? 'Responders may not know your status. Contact emergency services directly.'
                : saveState === 'sending'
                ? 'Sending your status…'
                : endedReason === 'escalated'
                ? 'The call was not answered. Local responders have been notified for a welfare check.'
                : lastCallStatus === 'help'
                ? 'Your location and details have been sent to the emergency command desk.'
                : lastCallStatus === 'safe'
                ? 'You are recorded as safe for this alert.'
                : 'Your reply was received, but you are not yet marked safe.'}
            </p>
            <button type="button" onClick={onClose} className="mt-8 w-full cursor-pointer rounded-full bg-white/15 py-3 text-sm font-medium hover:bg-white/25">
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
