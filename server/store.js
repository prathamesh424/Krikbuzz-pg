import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { deliver, initial, points, predictionWindow } from './cricket.js'
import { line } from './ai.js'

export function store(path, interval) {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,password TEXT,role TEXT);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user INTEGER REFERENCES users,expires INTEGER);
    CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY,json TEXT,ts INTEGER);
    CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY,json TEXT);
    CREATE INDEX IF NOT EXISTS pending_commentary ON balls(seq) WHERE json_extract(json,'$.source')='rules';
    CREATE TABLE IF NOT EXISTS predictions(
      user INTEGER REFERENCES users,cycle INTEGER,innings INTEGER,num INTEGER,bucket TEXT,points INTEGER,
      PRIMARY KEY(user,cycle,innings,num));
    CREATE INDEX IF NOT EXISTS settlement ON predictions(cycle,innings,num);
    CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,user INTEGER REFERENCES users,text TEXT,ts INTEGER);
    CREATE TABLE IF NOT EXISTS attempts(user INTEGER,ts INTEGER);
    CREATE TABLE IF NOT EXISTS summaries(cycle INTEGER,innings INTEGER,json TEXT,PRIMARY KEY(cycle,innings));
    CREATE TABLE IF NOT EXISTS push(endpoint TEXT PRIMARY KEY,json TEXT);
    CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY,json TEXT);
  `)
  const get = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      db.exec('COMMIT')
      return value
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const state = () => JSON.parse(get('SELECT json FROM state WHERE id=1').json)
  const after = (seq, limit = -1) =>
    all('SELECT json FROM balls WHERE seq>? ORDER BY seq LIMIT ?', seq, limit).map((x) =>
      JSON.parse(x.json),
    )
  // Walk the primary key backwards only as far as the current match. Extras can
  // make an innings longer than 120 records, so a fixed UI window is insufficient.
  function matchBalls({ cycle, seq }) {
    const balls = []
    while (seq > 0) {
      const rows = all('SELECT seq,json FROM balls WHERE seq<=? ORDER BY seq DESC LIMIT 128', seq)
      if (!rows.length) break
      for (const row of rows) {
        const ball = JSON.parse(row.json)
        if (ball.cycle !== cycle) return balls.reverse()
        balls.push(ball)
        seq = row.seq - 1
      }
    }
    return balls.reverse()
  }
  const board = () =>
    all(`SELECT users.id,users.name,coalesce(sum(points),0) points,
    count(points) played,sum(CASE WHEN points=10 THEN 1 ELSE 0 END) correct
    FROM predictions JOIN users ON users.id=user GROUP BY user ORDER BY points DESC,correct DESC,users.id LIMIT 100`)
  function writeDelivery(force, ts, outcome) {
    const saved = get('SELECT * FROM state WHERE id=1')
    if (!force && saved && ts - saved.ts < interval) return
    const s = saved ? JSON.parse(saved.json) : initial()
    const ball = deliver(s, outcome, ts)
    ball.commentary = line(ball)
    ball.source = 'rules'
    run('INSERT INTO balls VALUES (?,?)', ball.seq, JSON.stringify(ball))
    run('INSERT OR REPLACE INTO state VALUES(1,?,?)', JSON.stringify(s), ts)
    if (ball.overEnd || ball.inningsEnd) {
      const key = [s.cycle, s.innings, ball.over]
      for (const { bucket } of all(
        'SELECT DISTINCT bucket FROM predictions WHERE cycle=? AND innings=? AND num=?',
        ...key,
      )) {
        run(
          'UPDATE predictions SET points=? WHERE cycle=? AND innings=? AND num=? AND bucket=?',
          points(bucket, ball.overRuns),
          ...key,
          bucket,
        )
      }
      if (ball.inningsEnd)
        run('DELETE FROM predictions WHERE cycle=? AND innings=? AND points IS NULL', s.cycle, s.innings)
    }
    return { s, ball }
  }
  function tick(force = false, ts = Date.now(), outcome) {
    if (!force && ts - get('SELECT ts FROM state WHERE id=1').ts < interval) return
    return transaction(() => writeDelivery(force, ts, outcome))
  }
  transaction(() => {
    if (get('SELECT id FROM state')) return
    const seed = [
      1,
      0,
      4,
      1,
      2,
      0,
      0,
      6,
      1,
      1,
      4,
      0,
      1,
      1,
      0,
      2,
      1,
      1,
      0,
      1,
      'W',
      4,
      1,
      2,
      1,
      0,
      0,
      1,
      6,
      2,
      1,
      'Wd',
      4,
      1,
      0,
      0,
      1,
      0,
      0,
      1,
      2,
      4,
      0,
      1,
      6,
      0,
      1,
      1,
      0,
      4,
      1,
      0,
    ]
    const now = Date.now()
    for (let i = 0; i < seed.length; i++)
      writeDelivery(true, now - (seed.length - 1 - i) * interval, seed[i])
  })
  function predict(id, { cycle, innings, over, bucket }) {
    return transaction(() => {
      const s = state(),
        w = predictionWindow(s)
      if ((cycle !== undefined && cycle !== w.cycle) || innings !== w.innings || over !== w.over)
        return 'This over is locked. Pick the next open over.'
      const result = run(
        'INSERT OR IGNORE INTO predictions VALUES(?,?,?,?,?,NULL)',
        id,
        w.cycle,
        innings,
        over,
        bucket,
      )
      if (!result.changes) return 'You already predicted this over.'
    })
  }
  return { db, transaction, run, get, all, state, after, matchBalls, tick, board, predict }
}
