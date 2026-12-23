'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, Mic, MicOff, Phone, PhoneOff, Send, Volume2 } from 'lucide-react'
import { CallDoc, CallMessage, SupportedLang } from '@/lib/types'
import { getSpeechLocale, HAZARD_META } from '@/lib/i18n'
import { markCallOutcome, updateCallAfterTurn } from '@/lib/db'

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

function speakText(text: string, lang: SupportedLang) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    utter.lang = getSpeechLocale(lang)
    utter.rate = 0.98
    window.speechSynthesis.speak(utter)
  } catch {
    // noop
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
  const [messages, setMessages] = useState<CallMessage[]>(call.history || [])
  const [input, setInput] = useState('')
  const [listening, setListening] = useState(false)
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(false)
  const [lastProvider, setLastProvider] = useState<string | null>(call.aiProvider)
  const recRef = useRef<SpeechRecLike | null>(null)
  const meta = HAZARD_META[call.hazard]

  // 30-second auto-escalation persisted straight to Firestore
  useEffect(() => {
    if (stage !== 'ringing') return
    if (secondsLeft <= 0) {
      markCallOutcome(
        call.campaignId,
        call,
        'no_answer',
        'No answer after 30 seconds — auto-escalated for physical welfare check.',
        hazardScore
      )
        .catch(() => {})
        .finally(() => setStage('ended'))
      return
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [stage, secondsLeft, call, hazardScore])

  const handleAnswer = () => {
    setStage('connected')
    speakText(call.openingPrompt, lang)
  }

  const handleDecline = async () => {
    window.speechSynthesis?.cancel()
    await markCallOutcome(
      call.campaignId,
      call,
      'no_answer',
      'Call declined/unanswered during active hazard — escalated for welfare check.',
      hazardScore
    ).catch(() => {})
    onClose()
  }

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim()
    if (!text || sending) return
    setSending(true)
    setInput('')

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
        }),
      })
      if (res.ok) {
        const json = await res.json()
        const aiReply = json.ai?.reply || 'Thank you, we have updated emergency dispatch.'
        const aiMsg: CallMessage = { role: 'ai', text: aiReply, timestamp: new Date().toISOString() }
        const fullHistory = [...nextHistory, aiMsg]
        setMessages(fullHistory)
        setLastProvider(json.ai?.provider || null)
        setDone(Boolean(json.ai?.done))
        speakText(aiReply, lang)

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
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: 'Connection interrupted. Please dial local emergency services if in immediate danger.',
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
      alert('Speech recognition is not supported in this browser — type your reply below or use Chrome/Edge.')
      return
    }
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

  return (
    <div className="fixed inset-0 z-[1000] grid place-items-center bg-slate-950/85 p-4 backdrop-blur-md">
      <div className="flex h-[620px] w-full max-w-[360px] flex-col overflow-hidden rounded-[38px] border-[6px] border-slate-900 bg-gradient-to-b from-slate-900 via-[#0a1326] to-slate-950 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-3 text-[11px] font-semibold text-slate-300">
          <span>LifelineX Voice AI</span>
          <span className="rounded-full px-2 py-0.5" style={{ color: meta.color, background: meta.bg }}>
            {meta.short}
          </span>
        </div>

        {stage === 'ringing' && (
          <div className="flex flex-1 flex-col items-center justify-between px-6 py-10 text-center">
            <div>
              <div className="relative mx-auto mb-6 grid h-24 w-24 place-items-center">
                <span className="animate-pulse-ring absolute inset-0 rounded-full border-2 border-sky-400/70" />
                <span className="grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-sky-500 to-blue-700 shadow-lg shadow-sky-500/35">
                  <Phone className="h-9 w-9 text-white" />
                </span>
              </div>
              <h2 className="text-2xl font-extrabold text-white">LifelineX Check-In</h2>
              <p className="mt-1 text-xs font-medium text-sky-300">Proactive {meta.label} Call</p>
              <div className="mt-4 inline-block rounded-full border border-red-400/40 bg-red-500/15 px-3 py-1 text-xs font-bold text-red-200">
                Auto-escalates in {secondsLeft}s if unanswered
              </div>
            </div>

            <div className="flex w-full justify-around pt-6">
              <button type="button" onClick={handleDecline} className="flex cursor-pointer flex-col items-center gap-1.5">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/40 hover:bg-red-500">
                  <PhoneOff className="h-7 w-7" />
                </span>
                <span className="text-[11px] font-semibold text-slate-300">Decline</span>
              </button>
              <button type="button" onClick={handleAnswer} className="flex cursor-pointer flex-col items-center gap-1.5">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/40 hover:bg-emerald-400">
                  <Phone className="h-7 w-7" />
                </span>
                <span className="text-[11px] font-semibold text-slate-300">Answer</span>
              </button>
            </div>
          </div>
        )}

        {stage === 'connected' && (
          <div className="flex flex-1 flex-col overflow-hidden px-4 pb-4">
            <div className="mb-2 flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] text-emerald-300">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                Live AI Call (Synced to Firestore)
              </span>
              {lastProvider && <span className="text-[10px] uppercase">{lastProvider}</span>}
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
              {messages.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                      m.role === 'user' ? 'bg-sky-600 text-white' : 'border border-slate-700 bg-slate-800/90 text-slate-100'
                    }`}
                  >
                    {m.role === 'ai' && (
                      <button
                        type="button"
                        onClick={() => speakText(m.text, lang)}
                        className="mb-0.5 flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-sky-300"
                      >
                        <Volume2 className="h-3 w-3" /> LifelineX AI
                      </button>
                    )}
                    {m.text}
                  </div>
                </div>
              ))}
              {sending && (
                <div className="flex items-center gap-1.5 px-2 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> AI triaging your response…
                </div>
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMic}
                className={`grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full text-white transition ${
                  listening ? 'bg-red-500 shadow-lg shadow-red-500/50' : 'bg-sky-600 hover:bg-sky-500'
                }`}
              >
                {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') sendMessage()
                }}
                placeholder="Speak or type your status…"
                className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => sendMessage()}
                disabled={sending || !input.trim()}
                className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                onClick={() => sendMessage(meta.samplePrompt)}
                className="flex-1 cursor-pointer rounded-lg border border-red-400/35 bg-red-500/15 px-2 py-1 text-[10px] font-semibold text-red-200 hover:bg-red-500/25"
              >
                Sample: Need Help
              </button>
              <button
                type="button"
                onClick={() => sendMessage('I am safe right now with water and shelter.')}
                className="flex-1 cursor-pointer rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                Sample: I&apos;m Safe
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                window.speechSynthesis?.cancel()
                onClose()
              }}
              className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-800 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              <PhoneOff className="h-3.5 w-3.5 text-red-400" />
              {done ? 'Finish Call (Saved to Firestore)' : 'End Call'}
            </button>
          </div>
        )}

        {stage === 'ended' && (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 grid h-16 w-16 place-items-center rounded-full border border-amber-400/40 bg-amber-500/15 text-amber-300">
              <PhoneOff className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-extrabold text-white">No Answer — Escalated</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Because the call went unanswered for 30 seconds during an active hazard, LifelineX automatically escalated this case in Firestore to the responder welfare-check queue.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full cursor-pointer rounded-xl bg-sky-600 py-2.5 text-xs font-bold text-white hover:bg-sky-500"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
