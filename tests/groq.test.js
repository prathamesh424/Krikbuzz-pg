import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGroq } from '../server/groq.js'
import { createModel } from '../server/model.js'
import { initial, deliver } from '../server/cricket.js'
import { answer, comment, moderate, highlights, refusal } from '../server/ai.js'

const env = { GROQ_API_KEY: 'fake-test-key' }
const completion = (result) =>
  Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] })
const local = { choose: async (instruction, input, options) => options[0] }

test('Groq plans a grounded query and handles only ambiguous chat and summary ranking', async () => {
  const tasks = []
  const model = {
    ...local,
    groq: createGroq(env, async (url, init) => {
      assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions')
      assert.equal(init.headers.Authorization, 'Bearer fake-test-key')
      assert.ok(init.signal)
      const body = JSON.parse(init.body)
      const schema = body.response_format.json_schema
      assert.equal(schema.strict, true)
      tasks.push(schema.name)
      if (schema.name === 'ask')
        return completion({ intent: 'stats', metric: 'wickets', role: 'bowling' })
      return completion({ choice: schema.name === 'summary' ? 'over' : 'NEGATIVE' })
    }),
  }
  const s = initial()
  const balls = [4, 0, 1, 'W', 1, 2].map((x) => deliver(s, x))
  const last = balls.at(-1)
  assert.ok(await comment(model, last))
  assert.equal(
    await answer(model, s, last, 'How many wickets did Australia take?', balls),
    'Australia have taken 1 wicket.',
  )
  const chat = model.groq.forTask('moderation', model)
  assert.equal(await moderate(chat, 'great shot'), true)
  assert.equal(await moderate(chat, 'you idiot'), false)
  assert.deepEqual(tasks, [])
  assert.equal(
    await answer(model, s, last, 'Australia ne kitne wicket liye?', balls),
    'Australia have taken 1 wicket.',
  )
  assert.equal(await moderate(chat, 'Go crawl into a hole'), false)
  const lines = await highlights(model.groq.forTask('summary', model), s.cards[0])
  assert.equal(lines.length, 3)
  assert.match(lines[0], /Over 1 .*8 runs/)
  assert.deepEqual(tasks, ['ask', 'moderation', 'summary'])
})

test('Key is optional, Groq takes precedence over generic provider, errors fall back locally', async () => {
  assert.equal(createGroq({}), null)
  const model = createModel({
    ...env,
    LOCAL_AI: 'off',
    LLM_MODEL: 'other',
    LLM_BASE_URL: 'https://example.invalid',
  })
  assert.equal(model.mode, 'rules')
  assert.equal(model.groq.status, 'configured')
  for (const failure of [
    async () => new Response(null, { status: 429, headers: { 'retry-after': '10' } }),
    async () => new Response(null, { status: 401 }),
    async () => {
      throw new DOMException('Timeout', 'TimeoutError')
    },
    async () => completion({ choice: '1234' }),
    async () => completion({ choice: 'NEGATIVE', extra: 42 }),
    async () => new Response('malformed'),
  ]) {
    let calls = 0
    const groq = createGroq(env, () => {
      calls++
      return failure()
    })
    const chat = groq.forTask('moderation', local)
    assert.equal(await moderate(chat, 'Enjoying this spell'), true)
    assert.equal(groq.status, 'fallback')
    assert.equal(await moderate(chat, 'Enjoying this spell'), true)
    assert.equal(calls, 1)
  }
})

test('Invalid Groq output uses local Ask logic and unknown requests are refused', async () => {
  const s = initial()
  const b = deliver(s, 6)
  const ask = (result) =>
    answer(
      {
        groq: createGroq(env, async () => completion(result)),
        choose: async () => 'brief recap of the game',
      },
      s,
      b,
      'Give me a rundown',
      [b],
    )
  assert.match(
    await ask({ intent: 'summary', metric: 'none', role: 'unspecified', answer: '999' }),
    /India 6\/0/,
  )
  assert.equal(await ask({ intent: 'unknown', metric: 'none', role: 'unspecified' }), refusal)
})

test('Rolling task budgets keep unattended summaries from using the Ask allowance', async () => {
  let time = 0,
    count = 0
  const groq = createGroq(
    env,
    async () => {
      count++
      return completion({ choice: 'over' })
    },
    () => time,
  )
  const select = (task) => groq.select(task, 'test', {}, { choice: ['over'] })
  for (let i = 0; i < 10; i++) await select('summary')
  assert.equal(await select('ask'), null)
  time += 61000
  assert.equal(await select('summary'), null)
  assert.ok(await select('ask'))
  time += 86400000
  assert.ok(await select('summary'))
  assert.equal(count, 12)
})
