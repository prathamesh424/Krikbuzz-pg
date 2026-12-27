import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answer, refusal } from '../server/ai.js'
import { initial, deliver } from '../server/cricket.js'
import { store } from '../server/store.js'

test('Natural questions combine periods, players, teams and statistics', async () => {
  const s = initial()
  const balls = ['Wd', 4, 0, 6, 0, 'W', 2, 1, 1, 1, 1, 1, 1].map((value) => deliver(s, value))
  const ask = (q, choice = '') => answer({ choose: async () => choice }, s, balls.at(-1), q, balls)
  assert.match(await ask('In the opening two overs, how many dot balls did India play?'), /2 dot balls/)
  assert.match(await ask('How many runs were scored in overs 1 to 2?'), /19 runs/)
  assert.match(await ask('Who was the most economical bowler?'), /Adam Zampa.*6\.00/)
  assert.match(await ask('How many boundaries has Rohit hammered in the powerplay?'), /2 boundaries/)
  assert.match(await ask('How many runs did Sharma score off Hazlewood?'), /10 runs off 5 balls/)
  assert.match(await ask('Who sent Rohit back?'), /Hazlewood dismissed Rohit Sharma/)
  assert.match(await ask('What happened at 0.3?'), /Hazlewood to Rohit Sharma.*6 runs/)
  assert.match(await ask('Which over was the most expensive?'), /India over 1.*13 runs/)
  assert.match(await ask('Who is batting and who is bowling?'), /on strike.*is bowling now/)
  assert.match(await ask('Who has cleared the ropes the most?'), /Rohit Sharma.*1 six/)
  assert.match(await ask('How much did the opening pair put together?'), /11 runs/)
  assert.match(await ask('What was the score after 19 overs?'), /yet to finish/)
  assert.equal(await ask('Who will score the most runs tomorrow?', 'leader'), refusal)
  assert.equal(await ask('Tell me a joke', '1234'), refusal)
  assert.equal(await ask('How many runs has Dhoni scored?'), refusal)
  assert.match(await ask('Who has gone big the most?', 'sixes hit over the rope'), /Rohit Sharma.*1 six/)
  assert.match(await ask('Has anyone made a fifty yet?'), /No matching batter has reached 50/)
  assert.match(await ask('How did Yadav do?'), /Which player/)
})

test('Delivery history is pinned to the match and source sequence even beyond one page', () => {
  const db = store(':memory:', 3000)
  try {
    for (let seq = 1; seq <= 260; seq++)
      db.run(
        'INSERT OR REPLACE INTO balls VALUES(?,?)',
        seq,
        JSON.stringify({ cycle: seq < 5 ? 1 : 2, seq }),
      )
    const rows = db.matchBalls({ cycle: 2, seq: 258 })
    assert.deepEqual(
      rows.map((b) => b.seq),
      Array.from({ length: 254 }, (_, i) => i + 5),
    )
  } finally {
    db.db.close()
  }
})

test('Team wickets distinguish bowling from batting across both innings', async () => {
  const state = initial()
  let last
  const play = (outcome) => {
    last = deliver(state, outcome)
  }
  // A generic model classification must never swap the teams.
  const ask = (question) => answer({ choose: async () => 'score' }, state, last, question)
  play(4)
  assert.equal(await ask('How many wickets did Australia take?'), 'Australia have taken 0 wickets.')
  play('W')
  assert.equal(await ask('How many wickets did Australia take?'), 'Australia have taken 1 wicket.')
  assert.equal(await ask('How many wickets did Australia lose?'), 'Australia have yet to bat.')
  assert.equal(await ask('How many wickets did India take?'), 'India have yet to bowl.')
  play('W')
  for (let i = 3; i < 120; i++) play(0)
  play('W')
  for (const q of [
    'How many wickets did Australia take?',
    'Wickets taken by AUS?',
    'How many wickets has Australia taken so far?',
  ]) {
    assert.equal(await ask(q), 'Australia have taken 2 wickets.')
  }
  assert.equal(await ask('How many wickets did Australia lose?'), 'Australia have lost 1 wicket.')
  assert.equal(await ask('How many wickets did India take?'), 'India have taken 1 wicket.')
  assert.equal(await ask('How many wickets did Australia take yesterday?'), refusal)
})

test('Current batter, bowler and previous over come from the scorecard', async () => {
  const state = initial()
  let last
  for (const outcome of ['Wd', 4, 0, 'W', 1, 2, 0, 6]) last = deliver(state, outcome)
  const ask = (question) => answer({ choose: async () => '' }, state, last, question)
  assert.match(await ask('Who is the current batsman?'), /is on strike/)
  assert.match(await ask('Who is bowling?'), /is bowling now/)
  assert.match(await ask('What happened in the last over?'), /8 runs and lost 1 wicket/)
})
