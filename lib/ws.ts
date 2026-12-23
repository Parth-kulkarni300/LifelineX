export function getWsUrl(): string {
  const configured = process.env.NEXT_PUBLIC_BACKEND_URL
  if (configured && configured.trim().length > 0) {
    return configured.replace(/^http/i, 'ws').replace(/\/$/, '') + '/ws'
  }
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const host = window.location.hostname
    const port = host === 'localhost' || host === '127.0.0.1' ? ':8000' : (window.location.port ? `:${window.location.port}` : '')
    return `${proto}://${host}${port}/ws`
  }
  return 'ws://127.0.0.1:8000/ws'
}

export function connectLifelineWs(onMessage: (payload: { type: string; data: unknown; resident_id?: string }) => void): () => void {
  let ws: WebSocket | null = null
  let closed = false
  let retryTimer: ReturnType<typeof setTimeout> | null = null

  const open = () => {
    if (closed) return
    try {
      ws = new WebSocket(getWsUrl())
      ws.onmessage = (ev) => {
        try {
          onMessage(JSON.parse(ev.data))
        } catch {
          // ignore malformed frames
        }
      }
      ws.onclose = () => {
        if (!closed) retryTimer = setTimeout(open, 2500)
      }
      ws.onerror = () => {
        try {
          ws?.close()
        } catch {
          // noop
        }
      }
    } catch {
      if (!closed) retryTimer = setTimeout(open, 2500)
    }
  }

  open()
  return () => {
    closed = true
    if (retryTimer) clearTimeout(retryTimer)
    try {
      ws?.close()
    } catch {
      // noop
    }
  }
}
