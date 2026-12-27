// Read-only deployment checks. Never create test accounts or publish chat here.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

const origin = new URL(process.env.LIVE_URL || 'http://127.0.0.1:3000').origin
async function get(path, body) {
  const res = await fetch(origin + '/api/' + path, {
    signal: AbortSignal.timeout(15000),
    ...(body && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  assert.equal(res.status, 200, path)
  return res.json()
}
assert.deepEqual(await get('health'), { status: 'ok' })
const match = (await get('matches')).matches.find((m) => m.id === 'demo')
assert.ok(match)
const base = 'matches/demo/'
const ask = (question) => get(base + 'ask', { question })
const since = (seq) => get(base + 'balls?since=' + seq).then((r) => r.balls)
for (const q of [
  'How many sixes did Sachin Tendulkar hit?',
  'How many runs did MS Dhoni score?',
  'Who won the toss?',
]) {
  assert.match((await ask(q)).answer, /can.t answer.*recorded match data/i, q)
}
const result = await ask('How many wickets did Australia take?')
const leader = await ask('Who has cleared the ropes the most?')
assert.match(leader.answer, /on top with \d+ six|No sixes yet/)
const state = await get(base + 'state')
const at = state.balls.find((row) => row.seq === result.seq)
assert.ok(at)
const india = state.balls.findLast(
  (b) => b.cycle === at.cycle && b.team === 'India' && b.seq <= result.seq,
)
assert.ok(india)
assert.match(result.answer, new RegExp('taken ' + india.score.wickets + ' wicket'))
console.log('Health, roster refusals and wickets at sequence', result.seq, 'passed.')

// Only measure newly generated deliveries. History can include old deployments.
const start = state.state.seq
const deadline = Date.now() + 45000
let rows
do {
  await sleep(3000)
  rows = (await since(start)).slice(0, 7)
  if (rows.length === 7 && rows.every((b) => b.source !== 'rules')) break
} while (Date.now() < deadline)
assert.equal(rows.length, 7)
let prev = state.balls.at(-1)
let maxGap = 0
for (const b of rows) {
  assert.equal(b.seq, prev.seq + 1)
  assert.ok(b.ts > prev.ts)
  maxGap = Math.max(maxGap, b.ts - prev.ts)
  const last = prev.inningsEnd ? { runs: 0, wickets: 0, legalBalls: 0 } : prev.score
  const runs = last.runs + b.runs
  const legal = last.legalBalls + Number(b.legal)
  assert.equal(b.score.runs, runs)
  assert.equal(b.score.wickets, last.wickets + Number(b.wicket))
  assert.equal(b.score.legalBalls, legal)
  assert.equal(b.score.overs, Math.floor(legal / 6) + '.' + (legal % 6))
  assert.equal(b.score.runRate, legal ? Number(((runs * 6) / legal).toFixed(2)) : 0)
  assert.ok(['local', 'provider'].includes(b.source), 'Missing AI commentary for ' + b.seq)
  assert.match(b.commentary, /^[^\r\n]+$/)
  prev = b
}
console.log('Seven scores and AI lines through', prev.seq, 'passed. Maximum gap (ms)', maxGap)
assert.ok(maxGap <= 3000)
