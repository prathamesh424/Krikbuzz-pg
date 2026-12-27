import { useState, useEffect, useRef } from 'react'
export const url = '/api/matches/demo'
export async function api(path, body) {
  const token = localStorage.token
  const res = await fetch(path.startsWith('/api/') ? path : url + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  })
  const value = await res.json()
  if (!res.ok) throw Error(value.error || 'Request failed. Please retry.')
  return value
}
const cacheKey = 'last-match-v1'
function cached() {
  try {
    return JSON.parse(localStorage.getItem(cacheKey))
  } catch {
    return null
  }
}
export function useLive() {
  const [data, set] = useState(cached),
    [status, setStatus] = useState('Connecting')
  const cursor = useRef(0),
    restart = useRef(() => {})
  async function refresh() {
    const value = await api('/state')
    set((d) =>
      d && d.state.seq > value.state.seq ? { ...value, state: d.state, balls: d.balls } : value,
    )
    return value
  }
  useEffect(() => {
    if (!data) return
    const { state, balls, summaries, ai } = data
    try {
      localStorage.setItem(
        cacheKey,
        JSON.stringify({
          state,
          balls: balls.slice(-60),
          summaries,
          ai,
          leaderboard: [],
          chat: [],
          picks: [],
        }),
      )
    } catch {}
  }, [data?.state, data?.balls, data?.summaries, data?.ai])
  useEffect(() => {
    let closed = false,
      ws,
      retry,
      delay = 700,
      attempt = 0,
      watchdog
    function lost() {
      if (closed) return
      clearTimeout(retry)
      clearTimeout(watchdog)
      setStatus(navigator.onLine ? 'Reconnecting' : 'Offline')
      retry = setTimeout(connect, delay)
      delay = Math.min(7000, delay * 1.6)
    }
    async function connect() {
      const id = ++attempt
      clearTimeout(retry)
      if (ws) {
        ws.onclose = null
        ws.close()
      }
      try {
        if (!cursor.current) {
          const initial = await refresh()
          cursor.current = initial.state.seq
        }
        if (closed || id !== attempt) return
        ws = new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') +
            location.host +
            '/ws?matchId=demo&since=' +
            cursor.current,
        )
        ws.onclose = lost
        function resetWatchdog() {
          clearTimeout(watchdog)
          watchdog = setTimeout(() => ws.close(), 9000)
        }
        resetWatchdog()
        ws.onmessage = ({ data: raw }) => {
          if (id !== attempt) return
          const e = JSON.parse(raw)
          if (e.type === 'state') {
            resetWatchdog()
            delay = 700
            setStatus('Live')
            set((d) => ({ ...d, state: e.state }))
            refresh().catch(() => {})
          }
          if (e.type === 'ball') {
            resetWatchdog()
            if (e.seq <= cursor.current) return
            if (e.seq !== cursor.current + 1) {
              ws.close()
              return
            }
            cursor.current = e.seq
            const { state, ...ball } = e
            set((d) => ({
              ...d,
              state: state || d.state,
              balls: [...d.balls.filter((b) => b.seq < ball.seq), ball].slice(-260),
            }))
          }
          if (e.type === 'commentary')
            set((d) => ({
              ...d,
              ai: e.source,
              balls: d.balls.map((b) =>
                b.seq === e.seq ? { ...b, source: e.source, commentary: e.commentary } : b,
              ),
            }))
          if (e.type === 'leaderboard') {
            set((d) => ({ ...d, leaderboard: e.leaderboard }))
            if (e.settled && localStorage.token)
              api('/predictions')
                .then(({ picks, profile }) => set((d) => ({ ...d, picks, profile })))
                .catch(() => {})
          }
          if (e.type === 'insight') set((d) => ({ ...d, insight: e.insight }))
          if (e.type === 'chat')
            set((d) => ({
              ...d,
              chat: [...d.chat.filter((m) => m.id !== e.message.id), e.message].slice(-60),
            }))
          if (e.type === 'summary') set((d) => ({ ...d, summaries: [e, ...d.summaries].slice(0, 2) }))
        }
      } catch {
        lost()
      }
    }
    restart.current = connect
    function offline() {
      ws?.close()
      lost()
    }
    window.addEventListener('online', connect)
    window.addEventListener('offline', offline)
    connect()
    return () => {
      closed = true
      ws?.close()
      clearTimeout(retry)
      clearTimeout(watchdog)
      window.removeEventListener('online', connect)
      window.removeEventListener('offline', offline)
    }
  }, [])
  return { data, status, refresh, retry: () => restart.current() }
}
