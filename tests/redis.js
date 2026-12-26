import { start } from '../server/index.js'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

const config = {
  REDIS_URL: process.env.TEST_REDIS_URL || 'redis://127.0.0.1:6379',
  HOST: '127.0.0.1',
  PORT: '0',
  PAUSE: '1',
  LOCAL_AI: 'off',
  DB_PATH: join(mkdtempSync(join(tmpdir(), 'live-test-')), 'test.sqlite'),
}
const a = await start(config),
  b = await start(config)
const sockets = [a, b].map(
  (app) =>
    new WebSocket(
      'ws://127.0.0.1:' + app.server.address().port + '/ws?matchId=demo&since=' + a.db.state().seq,
    ),
)
const logs = sockets.map((ws) => {
  const log = []
  ws.on('message', (raw) => log.push(JSON.parse(raw)))
  return log
})
try {
  await Promise.all(sockets.map((ws) => once(ws, 'open')))
  const first = a.tick(true)
  await delay(100)
  const next = b.tick(true)
  const path = 'http://127.0.0.1:' + a.server.address().port
  const post = (endpoint, body, token) =>
    fetch(path + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    })
  const { token } = await (
    await post('/api/auth/signup', { name: 'Test', email: 'test@example.org', password: 'test123' })
  ).json()
  await post('/api/matches/demo/chat', { text: 'Great shot' }, token)
  await delay(500)
  for (const log of logs) {
    const balls = log.filter((e) => e.type === 'ball')
    assert.deepEqual(
      balls.map((e) => e.seq),
      [first.seq, next.seq],
    )
    assert.equal(balls.at(-1).state.seq, next.seq)
    assert.equal(log.filter((e) => e.type === 'chat').length, 1)
  }
  console.log(
    'Two hubs received both balls in order, updated their scorecards and shared chat via Redis.',
  )
} finally {
  sockets.forEach((ws) => ws.terminate())
  await Promise.all([a.close(), b.close()])
}
