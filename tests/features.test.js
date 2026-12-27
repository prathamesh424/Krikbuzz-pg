import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initial, deliver, predictionWindow } from '../server/cricket.js'
import { store } from '../server/store.js'
import { overInsight } from '../server/ai.js'
import { forecast, milestone, partnership, resultStats } from '../client/metrics.js'
import { hindi, spokenResult } from '../client/language.js'

test('Stand includes extras, resets at a wicket and counts both partners', () => {
  const s = initial()
  const rows = [1, 2, 'W', 4, 'Wd', 1, 2].map((x) => deliver(s, x))
  const p = partnership(s.cards[0], rows)
  assert.equal(p.runs, 8)
  assert.equal(p.extras, 1)
  assert.equal(p.legal, 3)
  assert.deepEqual(
    p.pair.map((x) => x.runs),
    [2, 5],
  )
  const b = deliver(s, 'W')
  assert.equal(partnership(s.cards[0], [...rows, b]).runs, 0)
  assert.match(hindi(b), /आउट/)
  assert.match(spokenResult('Australia won by 1 wickets'), /1 विकेट/)
})

test('Forecast is repeatable, respects wickets, remaining deliveries and tie outcomes', () => {
  const s = initial()
  for (let i = 0; i < 120; i++) deliver(s, 1)
  assert.equal(forecast(s).projection, 120)
  deliver(s, 2)
  const odds = forecast(s)
  assert.deepEqual(odds, forecast(s))
  assert.equal(odds.ind + odds.tie + odds.aus, 100)
  for (let i = 0; i < 118; i++) deliver(s, 1)
  const last = deliver(s, 0)
  assert.equal(forecast(s).tie, 100)
  const result = resultStats(s, [{ cycle: 1, innings: 2, over: 20, bucket: '0-5', points: null }], last)
  assert.equal(result.points, 10)
  assert.equal(result.highlights.length, 3)
  assert.equal(result.star.score, result.star.runs + 25 * result.star.wickets)
})

test('Milestones are single crossings and model output never supplies insight text', async () => {
  const s = initial()
  const rows = Array.from({ length: 12 }, () => deliver(s, 4))
  const card = s.cards[0]
  const insight = await overInsight({ mode: 'local', choose: async () => '999 runs' }, card, rows)
  assert.equal(insight.ai, false)
  assert.doesNotMatch(insight.text, /999/)
  const ai = await overInsight({ mode: 'local', choose: async () => 'form' }, card, rows)
  assert.equal(ai.ai, true)
  assert.match(ai.text, /48 for 0/)
  card.batters[0].runs = 48
  const b = deliver(s, 4)
  assert.match(milestone(b, card), /50/)
  assert.equal(milestone(deliver(s, 2), card), null)
})

test('Existing prediction history backfills once and streaks settle atomically', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'krikbuzz-standings-'))
  const file = join(dir, 'scores.db')
  let d = store(file, 2500)
  t.after(() => {
    d.db.close()
    rmSync(dir, { force: true, recursive: true })
  })
  d.run("INSERT INTO users(id,name) VALUES(1,'Jay'),(2,'Asha')")
  for (let n = 1; n <= 10; n++) d.run("INSERT INTO predictions VALUES(1,0,1,?,'0-5',10)", n)
  d.run("INSERT INTO predictions VALUES(2,0,1,1,'0-5',3)")
  d.db.exec('DROP TABLE standings')
  d.db.close()
  d = store(file, 2500)
  assert.equal(d.profile(2).rank, 2)
  assert.equal(d.profile(1).streak, 10)
  assert.equal(d.profile(1).led, 1)
  const pick = predictionWindow(d.state())
  d.predict(1, { ...pick, bucket: '11+' })
  for (let i = 0; i < 9; i++) d.tick(true, Date.now(), 0)
  assert.equal(d.profile(1).streak, 0)
  assert.equal(d.profile(1).best, 10)
  d.db.close()
  d = store(file, 2500)
  assert.equal(d.profile(1).played, 11)
  assert.equal(d.profile(1).points, 100)
})
