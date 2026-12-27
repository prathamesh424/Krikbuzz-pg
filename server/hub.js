import { WebSocketServer, WebSocket } from 'ws'
import { createClient } from 'redis'
import { randomUUID } from 'node:crypto'

export function hub(server, db, redisUrl) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: { serverNoContextTakeover: true, clientNoContextTakeover: true, threshold: 1024, zlibDeflateOptions: { level: 1 } } })
  const origin = randomUUID(),
    channel = 'krikbuzz:demo'
  let pub,
    sub,
    head = db.state().seq
  const send = (ws, json) => {
    if (ws.readyState !== WebSocket.OPEN) return false
    if (ws.bufferedAmount > 1024 * 1024) {
      ws.close(1013, 'Reconnect to resume')
      return false
    }
    ws.send(json)
    return true
  }
  const emit = (event) => {
    const json = JSON.stringify(event)
    for (const ws of sockets.clients) {
      if (event.type === 'ball') {
        if (ws.replaying || ws.cursor >= event.seq) continue
        if (send(ws, json)) ws.cursor = event.seq
      } else if (!ws.replaying) send(ws, json)
    }
  }
  function sync() {
    const backlog = db.after(head)
    if (!backlog.length) return
    const state = db.state()
    for (const ball of backlog) {
      emit(ball.seq === state.seq ? { ...ball, state } : ball)
      head = ball.seq
    }
  }
  function publish(event) {
    if (event.type === 'ball') {
      if (event.seq === head + 1) {
        head = event.seq
        emit(event)
      } else sync()
    } else emit(event)
    if (pub?.isReady) pub.publish(channel, JSON.stringify({ origin, event })).catch(() => {})
  }
  async function connectRedis() {
    if (!redisUrl) return
    pub = createClient({ url: redisUrl })
    sub = pub.duplicate()
    for (const client of [pub, sub]) client.on('error', (e) => console.warn('Redis:', e.message))
    await Promise.all([pub.connect(), sub.connect()])
    await sub.subscribe(channel, (raw) => {
      const msg = JSON.parse(raw)
      if (msg.origin === origin) return
      if (msg.event.type === 'ball') sync()
      else emit(msg.event)
    })
  }
  const repair = redisUrl ? setInterval(sync, 400) : null
  server.on('upgrade', (req, socket, buffer) => {
    let url
    try {
      url = new URL(req.url, 'http://localhost')
    } catch {
      return socket.destroy()
    }
    const rawSince = url.searchParams.get('since')
    const since = rawSince === null || rawSince === '' ? db.state().seq : Number(rawSince)
    if (
      url.pathname !== '/ws' ||
      url.searchParams.get('matchId') !== 'demo' ||
      !Number.isSafeInteger(since) ||
      since < 0
    )
      return socket.destroy()
    sockets.handleUpgrade(req, socket, buffer, (ws) => {
      ws.on('error', () => ws.terminate())
      ws.alive = true
      ws.on('pong', () => {
        ws.alive = true
      })
      ws.replaying = true
      ws.cursor = since
      // Read the next committed page until caught up. No await between the
      // final read and switching this socket into the broadcast set.
      function replay() {
        if (ws.readyState !== WebSocket.OPEN) return
        if (ws.bufferedAmount > 256 * 1024) return setTimeout(replay, 25)
        const page = db.after(ws.cursor, 128)
        for (const ball of page) {
          if (!send(ws, JSON.stringify(ball))) return
          ws.cursor = ball.seq
        }
        if (page.length === 128) return setImmediate(replay)
        ws.replaying = false
        send(ws, JSON.stringify({ type: 'state', state: db.state() }))
      }
      replay()
    })
  })
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate()
      else {
        ws.alive = false
        ws.ping()
      }
    }
  }, 15000)
  return {
    ready: connectRedis(),
    publish,
    async close() {
      clearInterval(heartbeat)
      clearInterval(repair)
      for (const ws of sockets.clients) ws.terminate()
      sockets.close()
      for (const c of [pub, sub]) if (c?.isOpen) c.destroy()
    },
  }
}
