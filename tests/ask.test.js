import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answer, refusal } from '../server/ai.js'
import { initial, deliver } from '../server/cricket.js'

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
