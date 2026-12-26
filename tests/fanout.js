import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { start } from '../server/index.js'
const app = process.env.LIVE_URL
  ? null
  : await start({ HOST: '127.0.0.1', PORT: '0', LOCAL_AI: process.env.LOCAL_AI, DB_PATH: ':memory:' })
const url = app ? 'http://127.0.0.1:' + app.server.address().port : process.env.LIVE_URL
const clients = [],
  delays = []
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  const {
    matches: [match],
  } = await (await fetch(url + '/api/matches')).json()
  const connect = (since) => {
    const ws = new WebSocket(url.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since)
    const client = { ws, seqs: [], error: null }
    ws.on('message', (data) => {
      const b = JSON.parse(data)
      if (b.type !== 'ball') return
      if (clients.length <= 50) delays.push(Date.now() - b.ts)
      client.seqs.push(b.seq)
    })
    ws.on('error', (e) => (client.error = e))
    clients.push(client)
    return client
  }
  for (let i = 0; i < 50; i++) connect(match.seq)
  const until = async (fn) => {
    const limit = Date.now() + 16000
    while (!fn()) {
      const failure = clients.find((c) => c.error)
      if (failure) throw failure.error
      if (Date.now() > limit) throw Error('Client timed out')
      await wait(30)
    }
  }
  await until(() => clients.every((c) => c.seqs.length >= 4))
  const seqs = clients[0].seqs.slice(0, 4)
  assert.deepEqual(
    seqs,
    [1, 2, 3, 4].map((n) => n + match.seq),
  )
  for (const c of clients) assert.deepEqual(c.seqs.slice(0, 4), seqs)
  delays.sort((a, b) => a - b)
  console.log(
    '50 clients, ' +
      delays.length +
      ' events, p95 ' +
      delays[Math.floor(0.95 * delays.length)] +
      ' ms, max ' +
      delays.at(-1) +
      ' ms',
  )
  assert.ok(delays.at(-1) < 1000)
  clients[0].ws.terminate()
  await until(() => clients[1].seqs.length >= 6)
  const again = connect(seqs.at(-1))
  await until(() => again.seqs.length >= 3)
  assert.deepEqual(
    again.seqs.slice(0, 3),
    [5, 6, 7].map((n) => n + match.seq),
  )
  console.log('Reconnect replayed two missing deliveries then received the next live ball.')
  if (app) {
    const balls = app.db.after(match.seq)
    console.log('Commentary sources:', balls.map((b) => b.source).join(', '))
  }
} finally {
  for (const c of clients) c.ws.terminate()
  await app?.close()
}
