import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deliver, initial, points, predictionWindow } from '../server/cricket.js'
import { answer, refusal, moderate, comment, highlights } from '../server/ai.js'
import { store } from '../server/store.js'

test('Extras count as runs and lock an over before a legal ball', () => {
  const s = initial()
  assert.equal(predictionWindow(s).over, 1)
  assert.equal(deliver(s, 'Wd').legal, false)
  assert.equal(predictionWindow(s).over, 2)
  deliver(s, 'Nb')
  for (const x of [0, 4, 1, 1, 'W', 2]) deliver(s, x)
  const c = s.cards[0]
  assert.deepEqual(
    [c.runs, c.extras, c.wickets, c.legalBalls, c.overs, c.runRate],
    [10, 2, 1, 6, '1.0', 10],
  )
  assert.deepEqual([c.batters[0].runs, c.batters[0].balls, c.batters[0].out], [5, 4, true])
  assert.equal(predictionWindow(s).over, 2)
  assert.equal(deliver(s, 0).bowler, c.bowlers[1].name)
})
test('All out, chase on a wide and restart without resetting sequence', () => {
  const s = initial()
  for (let i = 0; i < 10; i++) deliver(s, 'W')
  assert.equal(s.cards[0].ended, true)
  assert.equal(deliver(s, 'Wd').innings, 2)
  assert.match(s.result, /Australia won/)
  const next = deliver(s, 0)
  assert.deepEqual([next.cycle, next.innings, next.seq], [2, 1, 12])
})
test('20 overs, tie, change of innings and new match prediction windows', () => {
  const s = initial()
  for (let i = 0; i < 120; i++) deliver(s, 1)
  assert.deepEqual(predictionWindow(s), { cycle: 1, innings: 2, over: 1 })
  for (let i = 0; i < 120; i++) deliver(s, 1)
  assert.equal(s.result, 'Match tied')
  assert.deepEqual(predictionWindow(s), { cycle: 2, innings: 1, over: 1 })
})
test('Points matrix, unique predictions and transactional settlement', () => {
  for (const r of [0, 5, 6, 10, 11, 35])
    assert.deepEqual(
      ['0-5', '6-10', '11+'].map((b) => points(b, r)),
      r < 6 ? [10, 3, 0] : r <= 10 ? [3, 10, 3] : [0, 3, 10],
    )
  const d = store(':memory:', 2500)
  const w = predictionWindow(d.state())
  for (const [id, bucket] of [
    [1, '0-5'],
    [2, '6-10'],
    [3, '11+'],
  ]) {
    d.run('INSERT INTO users(id,name) VALUES(?,?)', id, 'test' + id)
    assert.equal(d.predict(id, { ...w, bucket }), undefined)
    assert.match(d.predict(id, { ...w, bucket }), /already/)
  }
  for (let i = 0; i < 9; i++) d.tick(true, Date.now(), 0)
  assert.deepEqual(
    d.board().map((x) => x.points),
    [10, 3, 0],
  )
  assert.match(d.predict(3, { ...w, bucket: '11+' }), /locked/)
  d.db.close()
})
test('Untrusted model text cannot become a statistic, and unknowns are refused', async () => {
  const model = { choose: async () => '999 made-up runs' }
  const s = initial(),
    b = deliver(s, 6)
  assert.match(await answer(model, s, b, 'Who is the top scorer?'), /Rohit Sharma.*6 runs/)
  assert.equal(await answer(model, s, b, 'Weather tomorrow?'), refusal)
  assert.equal(await answer(model, s, b, 'Who will win?'), refusal)
  assert.equal(await comment(model, b), undefined)
  for (let i = 0; i < 5; i++) deliver(s, 0)
  assert.equal((await highlights(model, s.cards[0])).length, 3)
  assert.equal(await moderate(model, 'you idiot'), false)
  assert.equal(await moderate(model, 'Great shot!'), true)
})

test('Off-topic scores and uncertain moderation stay out of the live feed', async () => {
  const model = { choose: async () => '' }
  const s = initial()
  const b = deliver(s, 'W')
  for (const q of [
    'What is the score in hockey?',
    'Who is the top scorer in Brazil?',
    'What is the credit score?',
  ])
    assert.equal(await answer(model, s, b, q), refusal)
  assert.match(await answer(model, s, b, 'Who is the best bowler for Australia?'), /Hazlewood/)
  assert.equal(await moderate(model, 'An unclassified message'), null)
  assert.equal(await moderate(model, 'you i.d.i.o.t'), false)
  assert.equal(await moderate(model, 'hello'), true)
  assert.equal(await moderate({ choose: async () => 'NEGATIVE' }, 'a hostile comment'), false)
})

test('Ask handles current bowler, bowler stats, innings-1 bowling wickets, extras and pluralization', async () => {
  const model = { choose: async (_, __, options) => options[0] }
  const s = initial()
  deliver(s, 4)
  deliver(s, 6)
  deliver(s, 'Wd')
  const last = deliver(s, 'W')
  assert.equal(await answer(model, s, last, 'How many fours and sixes?'), '1 four and 1 six.')
  assert.match(
    await answer(model, s, last, 'Who is bowling right now?'),
    /Hazlewood is bowling now with 1-11 in 0\.3 overs\./,
  )
  assert.match(
    await answer(model, s, last, 'How many wickets did Australia take?'),
    /Australia have taken 1 wicket\./,
  )
  assert.match(await answer(model, s, last, 'How many extras?'), /India have 1 extra\./)
  assert.match(
    await answer(model, s, last, 'What is Hazlewood economy?'),
    /Josh Hazlewood has 1 wicket for 11 runs in 0\.3 overs/,
  )
  assert.equal(await answer(model, s, last, 'Who is ahead?'), refusal)
  const c1 = await comment(model, { ...last, seq: 1 })
  const c2 = await comment(model, { ...last, seq: 4 })
  assert.notEqual(c1, c2)
})
