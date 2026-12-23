'use client'

import { useCallback, useEffect, useState } from 'react'
import { AppStateSnapshot, ViewMode } from '@/lib/types'
import { connectLifelineWs } from '@/lib/ws'
import { LandingView } from '@/components/LandingView'
import { CommandCenter } from '@/components/CommandCenter'
import { ResidentPhone } from '@/components/ResidentPhone'

export default function HomePage() {
  const [view, setView] = useState<ViewMode>('landing')
  const [state, setState] = useState<AppStateSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state')
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as AppStateSnapshot
      setState(data)
      setError(null)
    } catch {
      setError('Connecting to LifelineX backend on port 8000…')
    }
  }, [])

  useEffect(() => {
    fetchState()
    const stopWs = connectLifelineWs((msg) => {
      if (msg && msg.data && (msg.type === 'state_update' || msg.type === 'campaign_launched' || msg.type === 'call_updated')) {
        setState(msg.data as AppStateSnapshot)
        setError(null)
      }
    })
    return () => stopWs()
  }, [fetchState])

  if (view === 'landing') {
    return <LandingView aiProvider={state?.ai_provider || 'fallback'} onEnter={setView} />
  }

  if (!state) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div className="glass-card max-w-sm rounded-2xl p-6">
          <p className="text-sm font-bold text-white">Starting LifelineX…</p>
          <p className="mt-2 text-xs text-slate-400">{error || 'Loading live hazard telemetry and zone state.'}</p>
        </div>
      </div>
    )
  }

  if (view === 'command') {
    return (
      <CommandCenter
        state={state}
        onBack={() => setView('landing')}
        onSwitchToResident={() => setView('resident')}
        onRefresh={fetchState}
      />
    )
  }

  return (
    <ResidentPhone
      state={state}
      onBack={() => setView('landing')}
      onSwitchToCommand={() => setView('command')}
      onRefresh={fetchState}
    />
  )
}
