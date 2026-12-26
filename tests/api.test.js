import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { start } from '../server/index.js'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cfg = { PORT: '0', HOST: '127.0.0.1', DB_PATH: ':memory:', LOCAL_AI: 'off', PAUSE: '1' }
const base = '/api/matches/demo'
function request(app) {
  return async (path, body, token, status = 200) => {
    const res = await fetch(
      'http://127.0.0.1:' + app.server.address().port + (path.startsWith('/api') ? path : base + path),
      {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', Authorization: token ? 'Bearer ' + token : '' },
        body: body && JSON.stringify(body),
      },
    )
    const result = await res.json()
    assert.equal(res.status, status, path + ' ' + JSON.stringify(result).slice(0, 100))
    return result
  }
}
const connect = (a, since) =>
  new WebSocket('ws://127.0.0.1:' + a.server.address().port + '/ws?matchId=demo&since=' + since)
test(
  'Contract, server roles, moderation, rate limits, scoring and persistent sessions',
  { timeout: 20000 },
  async (t) => {
    const env = {
      ...cfg,
      DB_PATH: join(mkdtempSync(join(tmpdir(), 'krikbuzz-')), 'live.sqlite'),
      ADMIN_EMAIL: 'boss@example.org',
      ADMIN_PASSWORD: 'admin-test-password',
    }
    let app = await start(env)
    t.after(() => app.close())
    let call = request(app)
    assert.deepEqual(await call('/api/health'), { status: 'ok' })
    const creds = { email: 'user@example.org', password: 'test1234', name: 'Jay', role: 'admin' }
    const { token, user } = await call('/api/auth/signup', creds)
    assert.equal(user.role, 'fan')
    assert.equal(user.password, undefined)
    await call('/api/auth/signup', creds, null, 409)
    await call('/api/auth/login', { ...creds, password: 'wrong' }, null, 401)
    assert.ok((await call('/api/auth/login', creds)).token)
    await call('/simulate', {}, null, 401)
    await call('/simulate', {}, token, 403)
    const admin = await call('/api/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })
    await call('/simulate', {}, admin.token)
    const match = (await call('/api/matches')).matches[0]
    assert.equal(match.id, 'demo')
    const pick = { ...match.next, bucket: '0-5' }
    await call('/predictions', pick, null, 401)
    await call('/predictions', { ...pick, bucket: '0' }, token, 400)
    await call('/predictions', pick, token)
    await call('/predictions', pick, token, 409)
    // The admin delivery can be an extra, leaving one more legal ball.
    const remaining = pick.over * 6 - match.cards[0].legalBalls
    for (let i = 0; i < remaining; i++) app.db.tick(true, Date.now(), 0)
    assert.equal((await call('/leaderboard')).leaderboard[0].points, 10)
    const { state } = await call('/state', null, token)
    assert.deepEqual(
      (await call('/balls?since=' + match.seq)).balls.map((b) => b.seq),
      Array.from({ length: remaining }, (_, i) => match.seq + i + 1),
    )
    await call('/balls?since=-1', null, token, 400)
    await call('/api/matches/fake/balls', null, token, 404)
    assert.match(
      (await call('/ask', { question: 'Current score?' })).answer,
      new RegExp(state.cards[0].runs + '/'),
    )
    const socket = connect(app, state.seq)
    const messages = []
    socket.on('message', (raw) => messages.push(JSON.parse(raw)))
    await once(socket, 'open')
    await call('/chat', { text: 'you are an idiot' }, token, 422)
    for (let i = 0; i < 4; i++) await call('/chat', { text: 'great shot ' + i }, token)
    await call('/chat', { text: 'fifth' }, token, 429)
    assert.equal(messages.filter((e) => e.type === 'chat').length, 4)
    socket.close()
    await app.close()
    app = await start(env)
    call = request(app)
    const saved = await call('/state', null, token)
    assert.equal(saved.user.name, 'Jay')
    assert.equal(saved.state.seq, state.seq)
    assert.equal(saved.chat.length, 4)
    assert.equal(saved.picks[0].points, 10)
    await call('/api/auth/logout', {}, token)
    await call('/chat', { text: 'test' }, token, 401)
  },
)
test(
  'Paged WebSocket replay then live broadcast, gapless even across match boundaries',
  { timeout: 6000 },
  async (t) => {
    const app = await start(cfg)
    t.after(() => app.close())
    for (let i = 0; i < 290; i++) app.db.tick(true, Date.now(), 1)
    const ws = connect(app, 5),
      received = []
    const finished = new Promise((resolve) =>
      ws.on('message', (raw) => {
        const m = JSON.parse(raw)
        if (m.type === 'ball') received.push(m.seq)
        if (m.type === 'state') app.tick(true)
        if (received.length === 338) resolve()
      }),
    )
    await finished
    assert.deepEqual(
      received,
      Array.from({ length: 338 }, (_, i) => i + 6),
    )
    ws.close()
  },
)
