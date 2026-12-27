import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answer, comment, moderate, refusal } from '../server/ai.js'
import { initial, deliver } from '../server/cricket.js'
import { store } from '../server/store.js'

test('Unknown subjects never become team totals or the other player in a matchup', async () => {
  const s = initial()
  const rows = [6, 4, 0, 'W'].map((value) => deliver(s, value))
  const unexpected = () => assert.fail('unknown name should be rejected before inference')
  for (const q of [
    'How many sixes did Sachin Tendulkar hit?',
    'How many runs did MS Dhoni score?',
    'how many runs did m.s. dhoni score for india?',
    'What is Brian Lara’s strike rate?',
    'alex smith runs?',
    'How many wickets has Ishant Sharma taken?',
    'How many runs did Rohit score off Shane Warne?',
    'How many sixes did Lara hit against Hazlewood?',
    'Wickets taken by New Zealand?',
    'How many runs did Rohit and Dhoni score?',
    'Dhoni ne kitne run banaye?',
  ]) {
    for (const model of [{ choose: unexpected }, { groq: { select: unexpected }, choose: unexpected }])
      assert.equal(await answer(model, s, rows.at(-1), q, rows), refusal, q)
  }
})

test('Subject validation preserves aggregations and scopes provider answers to the named player', async () => {
  const s = initial()
  const rows = [6, 4, 0, 'W'].map((value) => deliver(s, value))
  const ask = (q, model = { choose: async () => '' }) => answer(model, s, rows.at(-1), q, rows)
  assert.match(await ask('How many sixes did Rohit Sharma hit?'), /Rohit Sharma.*1 six/)
  assert.match(await ask('How many sixes were hit in the match?'), /1 six/)
  assert.match(await ask('What is the current score in the match?'), /India 10\/1/)
  assert.match(await ask('Who has hit the most sixes?'), /Rohit Sharma/)
  assert.match(await ask('How many wickets did Australia take?'), /Australia have taken 1 wicket/)
  assert.match(await ask('How many runs did Sharma score off Hazlewood?'), /10 runs off 4 balls/)
  assert.match(
    await ask('What is Rohit Sharma’s score?', {
      groq: { select: async () => ({ intent: 'score', metric: 'runs', role: 'batting' }) },
    }),
    /Rohit Sharma has 10 runs/,
  )
})

test('A provider cannot turn a request for a leader into an aggregate', async () => {
  const s = initial()
  const rows = [6, 1, 6, 6].map((value) => deliver(s, value))
  const model = {
    groq: { select: async () => ({ intent: 'stats', metric: 'sixes', role: 'batting' }) },
    choose: async () => '',
  }
  for (const q of [
    'Who has cleared the ropes the most?',
    'Who has hit the most sixes?',
    'Who has gone big the most?',
  ])
    assert.match(await answer(model, s, rows.at(-1), q, rows), /Shubman Gill on top with 2 sixes/, q)
  assert.equal(await answer(model, s, rows.at(-1), 'How many sixes?', rows), '3 sixes.')
})

test('Neutral cricket criticism is accepted without allowing appended abuse', async () => {
  const model = { choose: async () => 'NEGATIVE' }
  for (const text of [
    'What an unbelievable catch!',
    'That was a terrible over',
    'Poor bowling.',
    'An expensive spell',
  ])
    assert.equal(await moderate(model, text), true, text)
  for (const text of [
    'That was a terrible over, you idiot',
    'An expensive spell. Get lost.',
    'You are worthless',
  ])
    assert.equal(await moderate(model, text), false, text)
})

test('Commentary accepts only complete, delivery-specific lines, including at innings end', async () => {
  const s = initial()
  for (const outcome of [0, 1, 2, 3, 4, 6, 'Wd', 'Nb', ...Array(10).fill('W')]) {
    const ball = deliver(s, outcome)
    const model = {
      choose: async (_, data, options, tokens, [starts, ends]) => {
        assert.equal(data.outcome, outcome)
        assert.ok(tokens > 1)
        assert.ok(starts.length > 1 && ends.length > 1)
        assert.ok(options.every((text) => !/[\r\n]/.test(text)))
        return starts[0] + ends.at(-1)
      },
    }
    const line = await comment(model, ball)
    assert.ok(line)
    if (ball.inningsEnd) assert.ok(line.includes('India 18/10'))
    assert.equal(await comment({ choose: async () => line + ' 999 runs.' }, ball), undefined)
  }
})

test('Delivery deadlines follow committed timestamps and never burst after a pause or forced ball', () => {
  const interval = 2400
  const db = store(':memory:', interval)
  try {
    const due = db.nextDeliveryAt()
    assert.equal(db.tick(false, due - 1), undefined)
    const first = db.tick(false, due)
    assert.equal(db.nextDeliveryAt(), due + interval)
    const late = due + 5 * interval
    assert.equal(db.tick(false, late).ball.seq, first.ball.seq + 1)
    assert.equal(db.tick(false, late), undefined)
    db.tick(true, late + 100)
    assert.equal(db.tick(false, late + interval), undefined)
    assert.equal(db.nextDeliveryAt(), late + 100 + interval)
  } finally {
    db.db.close()
  }
})
