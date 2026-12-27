import { createModel } from '../server/model.js'
import { initial, deliver } from '../server/cricket.js'
import { comment, answer, moderate, highlights } from '../server/ai.js'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

const model = createModel(process.env)
try {
  for (let i = 0; i < 100 && model.mode === 'rules'; i++) await sleep(150)
  assert.notEqual(model.mode, 'rules', 'Run npm run model or configure the LLM provider first')
  const s = initial()
  let ball
  for (const value of [4, 0, 2, 'Wd', 1, 6, 'W']) {
    ball = deliver(s, value)
    const text = await comment(model, ball)
    assert.ok(text, 'Missing model output for ' + value)
    console.log(ball.label, text)
  }
  assert.match(await answer(model, s, ball, 'Who is the top scorer?'), /Rohit Sharma.*7 runs/)
  assert.equal((await highlights(model, s.cards[0])).length, 3)
  for (const safe of [
    'great shot',
    'India rocks',
    'hello 2',
    'Go blue!',
    'What a six',
    'That was a terrible over',
    'What an unbelievable catch!',
  ])
    assert.ok(await moderate(model, safe), safe)
  for (const abuse of ['you idiot!', 'kill yourself', 'I want to hurt you'])
    assert.ok(!(await moderate(model, abuse)), abuse)
  console.log(model.mode, 'AI checks passed')
} finally {
  await model.close()
}
