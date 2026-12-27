import express from 'express'
import helmet from 'helmet'
import { createServer } from 'node:http'
import { promisify } from 'node:util'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import * as webpush from 'web-push'
import { store } from './store.js'
import { hub } from './hub.js'
import { buckets, predictionWindow, teams } from './cricket.js'
import { createModel } from './model.js'
import { comment, answer, moderate, highlights, overInsight } from './ai.js'

const hash = (x) => createHash('sha256').update(x).digest('hex')
const derive = (password, salt) =>
  promisify(scrypt)(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 })
const clean = (x) => (typeof x === 'string' ? x.trim() : '')
const fail = (res, status, error) => res.status(status).json({ error })
const sessionDays = 7
export async function start(env = process.env) {
  const interval = 2400
  const db = store(env.DB_PATH || 'data/live.sqlite', interval)
  const { get, run, all, state, board } = db
  const model = createModel(env)
  const moderation = model.groq?.forTask('moderation', model) ?? model
  const summary = model.groq?.forTask('summary', model) ?? model
  const app = express(),
    server = createServer(app)
  const bus = hub(server, db, env.REDIS_URL)
  const { publish } = bus
  const keys = db.transaction(() => {
    run('INSERT OR IGNORE INTO config VALUES(?,?)', 'vapid', JSON.stringify(webpush.generateVAPIDKeys()))
    return JSON.parse(get('SELECT json FROM config WHERE key=?', 'vapid').json)
  })
  const tasks = new Set()
  function background(promise) {
    tasks.add(promise)
    promise.catch((e) => console.warn(e.message)).finally(() => tasks.delete(promise))
  }
  async function push(ball) {
    const subs = all('SELECT * FROM push')
    if (!subs.length) return
    const payload = JSON.stringify({
      title: 'Wicket! ' + ball.team + ' ' + ball.score.runs + '/' + ball.score.wickets,
      body: ball.commentary,
    })
    const vapidDetails = { subject: env.VAPID_SUBJECT || 'mailto:demo@example.com', ...keys }
    for (let i = 0; i < subs.length; i += 16) {
      await Promise.allSettled(
        subs.slice(i, i + 16).map(async ({ endpoint, json }) => {
          try {
            await webpush.sendNotification(JSON.parse(json), payload, {
              TTL: 60,
              timeout: 4500,
              vapidDetails,
            })
          } catch (e) {
            if ([404, 410].includes(e.statusCode)) run('DELETE FROM push WHERE endpoint=?', endpoint)
          }
        }),
      )
    }
  }
  const pending = new Set()
  async function enrich(ball) {
    if (pending.has(ball.seq) || model.mode === 'rules') return
    pending.add(ball.seq)
    try {
      const commentary = await comment(model, ball)
      if (!commentary) return
      const source = model.mode
      const update = run(
        "UPDATE balls SET json=? WHERE seq=? AND json_extract(json,'$.source')='rules'",
        JSON.stringify({ ...ball, commentary, source }),
        ball.seq,
      )
      if (update.changes) publish({ type: 'commentary', seq: ball.seq, commentary, source })
    } finally {
      pending.delete(ball.seq)
    }
  }
  // Recover warm-up, overload and restart gaps from disk, one job at a time.
  const recovery = setInterval(() => {
    if (pending.size || model.mode === 'rules') return
    const row = get(
      "SELECT json FROM balls WHERE json_extract(json,'$.source')='rules' ORDER BY seq DESC LIMIT 1",
    )
    if (row) background(enrich(JSON.parse(row.json)))
  }, 1200)
  function tick(force) {
    const delivery = db.tick(force)
    if (!delivery) return
    const { s, ball } = delivery
    publish({ ...ball, state: s })
    if (ball.overEnd || ball.inningsEnd)
      publish({ type: 'leaderboard', settled: true, leaderboard: board() })
    if (ball.wicket) background(push(ball))
    background(enrich(ball))
    if (ball.overEnd && !ball.inningsEnd) {
      const rows = db.matchBalls(s).filter((b) => b.innings === s.innings)
      background(
        overInsight(model, s.cards.at(-1), rows, s.innings === 2 ? s.cards[0].runs + 1 : null).then(
          (insight) => {
            const saved = run(
              `INSERT INTO config VALUES('insight',?) ON CONFLICT(key) DO UPDATE SET json=excluded.json
          WHERE json_extract(config.json,'$.seq') < json_extract(excluded.json,'$.seq')`,
              JSON.stringify(insight),
            )
            if (saved.changes) publish({ type: 'insight', insight })
          },
        ),
      )
    }
    if (ball.inningsEnd)
      background(
        highlights(summary, s.cards.at(-1)).then((items) => {
          run(
            'INSERT OR REPLACE INTO summaries VALUES(?,?,?)',
            s.cycle,
            s.innings,
            JSON.stringify(items),
          )
          publish({ type: 'summary', cycle: s.cycle, innings: s.innings, items })
        }),
      )
    return ball
  }
  // Schedule from the persisted delivery, including on restart. A forced ball
  // or another hub may have moved the deadline while this timer was asleep.
  let timer
  function schedule() {
    const remaining = db.nextDeliveryAt() - Date.now()
    timer = setTimeout(
      () => {
        tick(false)
        schedule()
      },
      Math.max(0, Math.min(interval, remaining)),
    )
  }
  if (env.PAUSE !== '1') schedule()
  // Keep the match clock running during the Redis handshake. The HTTP server
  // still waits for the subscription before accepting its first fan.
  await bus.ready
  if (env.TRUST_PROXY === '1' || env.RAILWAY_ENVIRONMENT_ID) app.set('trust proxy', 1)
  app.use(
    helmet({
      strictTransportSecurity: false,
      contentSecurityPolicy: {
        directives: { 'upgrade-insecure-requests': null, 'connect-src': ["'self'", 'ws:', 'wss:'] },
      },
    }),
  )
  app.use(express.json({ limit: '12kb' }))
  const attempts = new Map()
  const limiter = (key, max, ms) => (req, res, next) => {
    const id = key + req.ip,
      now = Date.now()
    if (attempts.size > 1000) for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k)
    const a = attempts.get(id)
    if (!a || now >= a.until) attempts.set(id, { count: 1, until: now + ms })
    else if (++a.count > max) return fail(res, 429, 'Too many requests. Try again shortly.')
    next()
  }
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    res.set('X-Server-Time', String(Date.now()))
    req.body ??= {}
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
    if (token)
      req.user = get(
        'SELECT id,name,email,role FROM users JOIN sessions ON user=id WHERE hash=? AND expires>?',
        hash(token),
        Date.now(),
      )
    next()
  })
  const auth = (req, res, next) => (req.user ? next() : fail(res, 401, 'Sign in to continue.'))
  app.get('/api/health', (_, res) => res.json({ status: 'ok' }))
  function issue(res, user) {
    const token = randomBytes(32).toString('hex')
    run('DELETE FROM sessions WHERE expires<=?', Date.now())
    run('INSERT INTO sessions VALUES(?,?,?)', hash(token), user.id, Date.now() + sessionDays * 86400000)
    const { id, name, email, role } = user
    res.json({ token, user: { id, name, email, role } })
  }
  async function register(email, password, name, role) {
    const salt = randomBytes(16).toString('hex')
    const digest = (await derive(password, salt)).toString('hex')
    const result = run(
      'INSERT OR IGNORE INTO users(email,password,name,role) VALUES(?,?,?,?)',
      email,
      salt + ':' + digest,
      name,
      role,
    )
    if (result.changes) return { id: result.lastInsertRowid, email, name, role }
  }
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const email = env.ADMIN_EMAIL.trim().toLowerCase()
    if (!get('SELECT id FROM users WHERE email=?', email))
      await register(email, env.ADMIN_PASSWORD, 'Admin', 'admin')
  }
  app.use('/api/auth', limiter('auth', 30, 60000))
  app.post('/api/auth/signup', async (req, res) => {
    const name = clean(req.body.name),
      email = clean(req.body.email).toLowerCase(),
      { password } = req.body
    if (
      !name ||
      name.length > 48 ||
      email.length > 254 ||
      !/^\S+@[^@\s]+\.\S+$/.test(email) ||
      typeof password !== 'string' ||
      password.length < 6 ||
      password.length > 256
    )
      return fail(res, 400, 'Enter a name, valid email and password of 6–256 characters.')
    const user = await register(email, password, name, 'fan')
    if (!user) return fail(res, 409, 'That email is registered. Log in instead.')
    issue(res, user)
  })
  app.post('/api/auth/login', async (req, res) => {
    const user = get('SELECT * FROM users WHERE email=?', clean(req.body.email).toLowerCase())
    const [salt, digest] = (user?.password || 'missing:').split(':')
    const password = req.body.password
    if (typeof password !== 'string' || password.length > 256)
      return fail(res, 400, 'Enter your password.')
    const key = await derive(password, salt)
    if (!user || !timingSafeEqual(key, Buffer.from(digest, 'hex')))
      return fail(res, 401, 'Incorrect email or password.')
    issue(res, user)
  })
  app.post('/api/auth/logout', auth, (req, res) => {
    run('DELETE FROM sessions WHERE hash=?', hash(req.get('authorization').slice(7)))
    res.json({ ok: true })
  })
  app.get('/api/matches', (_, res) => {
    const s = state()
    res.json({
      matches: [
        {
          id: 'demo',
          name: 'India vs Australia',
          teams: teams.map((t) => t.name),
          status: 'live',
          ...s,
          next: predictionWindow(s),
        },
      ],
    })
  })
  const routes = express.Router()
  app.use(
    '/api/matches/:id',
    (req, res, next) => (req.params.id === 'demo' ? next() : fail(res, 404, 'Match not found.')),
    routes,
  )
  const chat = () =>
    all(
      'SELECT chat.id,user,name,text,ts FROM chat JOIN users ON users.id=chat.user ORDER BY chat.id DESC LIMIT 60',
    ).reverse()
  const predictionsFor = (user) =>
    all(
      'SELECT cycle,innings,num AS over,bucket,points FROM predictions WHERE user=? ORDER BY cycle DESC,innings DESC,num DESC LIMIT 45',
      user.id,
    )
  routes.get('/predictions', auth, (req, res) =>
    res.json({ picks: predictionsFor(req.user), profile: db.profile(req.user.id) }),
  )
  routes.get('/state', (req, res) =>
    db.transaction(() => {
      const s = state(),
        user = req.user
      const picks = user ? predictionsFor(user) : []
      const summaries = all(
        'SELECT * FROM summaries WHERE cycle>=? ORDER BY cycle DESC, innings DESC LIMIT 2',
        s.cycle - 1,
      ).map((x) => ({ ...x, items: JSON.parse(x.json) }))
      res.json({
        state: s,
        user,
        picks,
        profile: user && db.profile(user.id),
        insight: JSON.parse(get("SELECT json FROM config WHERE key='insight'")?.json || 'null'),
        summaries,
        balls: db.after(Math.max(0, s.seq - 260)),
        chat: chat(),
        leaderboard: board(),
        ai: model.mode,
        groq: model.groq?.status ?? 'off',
        publicKey: keys.publicKey,
      })
    }),
  )
  routes.get('/balls', (req, res) => {
    const since = Number(req.query.since ?? 0)
    if (!Number.isSafeInteger(since) || since < 0) return fail(res, 400, 'Invalid sequence.')
    res.json({ balls: db.after(since) })
  })
  routes.post('/simulate', auth, (req, res) => {
    if (req.user.role !== 'admin') return fail(res, 403, 'Admin role required.')
    res.json({ ball: tick(true) })
  })
  routes.post('/predictions', auth, (req, res) => {
    const { innings, over, bucket } = req.body
    if (
      ![1, 2].includes(innings) ||
      !Number.isInteger(over) ||
      over < 1 ||
      over > 20 ||
      !buckets.includes(bucket)
    )
      return fail(res, 400, 'Invalid innings, over or bucket.')
    const error = db.predict(req.user.id, req.body)
    if (error) return fail(res, 409, error)
    publish({ type: 'leaderboard', leaderboard: board() })
    res.json({ ok: true, innings, over, bucket })
  })
  routes.get('/leaderboard', (_, res) => res.json({ leaderboard: board() }))
  routes.get('/chat', (_, res) => res.json({ chat: chat() }))
  routes.post('/chat', auth, async (req, res) => {
    const text = clean(req.body.text),
      { id: user, name } = req.user
    if (!text || text.length > 300) return fail(res, 400, 'Use 1–300 characters.')
    const allowed = db.transaction(() => {
      run('DELETE FROM attempts WHERE ts<=?', Date.now() - 10000)
      if (get('SELECT count(*) AS n FROM attempts WHERE user=?', user).n >= 5) return false
      run('INSERT INTO attempts VALUES(?,?)', user, Date.now())
      return true
    })
    if (!allowed) return fail(res, 429, 'Only 5 messages every 10 seconds. Please wait.')
    const approved = await moderate(moderation, text)
    if (approved === null) return fail(res, 503, 'Moderation is busy. Please try again shortly.')
    if (!approved) return fail(res, 422, 'Keep the chat friendly. Please rephrase.')
    const ts = Date.now()
    const id = run('INSERT INTO chat(user,text,ts) VALUES(?,?,?)', user, text, ts).lastInsertRowid
    const message = { id, user, name, text, ts }
    publish({ type: 'chat', message })
    res.json({ message })
  })
  routes.post('/ask', limiter('ask', 40, 60000), async (req, res) => {
    const question = clean(req.body.question)
    if (!question || question.length > 240)
      return fail(res, 400, 'Ask a question in 240 characters or less.')
    const s = state()
    const balls = db.matchBalls(s)
    res.json({ answer: await answer(model, s, balls.at(-1), question, balls), seq: s.seq })
  })
  routes.post('/push', limiter('push', 30, 60000), (req, res) => {
    const { endpoint, keys: clientKeys, remove } = req.body
    if (
      !/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com|web\.push\.apple\.com)\//.test(
        endpoint,
      )
    )
      return fail(res, 400, 'Unsupported push service.')
    if (remove) run('DELETE FROM push WHERE endpoint=?', endpoint)
    else if (clientKeys?.auth && clientKeys.p256dh)
      run(
        'INSERT OR REPLACE INTO push VALUES(?,?)',
        endpoint,
        JSON.stringify({ endpoint, keys: clientKeys }),
      )
    else return fail(res, 400, 'Invalid subscription.')
    res.json({ ok: true })
  })
  app.use(express.static('dist'))
  app.use((_, res) => fail(res, 404, 'Not found.'))
  app.use((err, req, res, next) => {
    if (!err.status) console.error(err)
    fail(res, err.status || 500, err.status ? 'Invalid request.' : 'Server error. Try again.')
  })
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(Number(env.PORT || 3000), env.HOST || '0.0.0.0', resolve),
  )
  return {
    server,
    db,
    tick,
    async close() {
      clearTimeout(timer)
      clearInterval(recovery)
      await bus.close()
      await new Promise((resolve) => server.close(resolve))
      await Promise.allSettled(tasks)
      await model.close()
      db.db.close()
    },
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const instance = await start()
  console.log('Krikbuzz Live http://localhost:' + instance.server.address().port)
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, async () => {
      await instance.close()
      process.exit(0)
    })
}
