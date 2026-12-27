import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { start } from '../server/index.js'
import { initial, deliver } from '../server/cricket.js'

const app = await start({
  PORT: '0',
  HOST: '127.0.0.1',
  PAUSE: '1',
  DB_PATH: ':memory:',
  LOCAL_AI: 'off',
})
let browser
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
  for (const [outcome, expected] of [
    ['W', 'India won by 1 run.'],
    [2, 'Australia won by 1 wicket.'],
    [0, 'Match tied.'],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(5000)
    const state = initial()
    const balls = [1, ...Array(8).fill('W')].map((x) => deliver(state, x))
    await page.route('**/api/matches/demo/state', (route) =>
      route.fulfill({ json: { state, balls, chat: [], leaderboard: [], summaries: [], picks: [] } }),
    )
    let socket
    await page.routeWebSocket('**/ws?**', (ws) => {
      socket = ws
      ws.send(JSON.stringify({ type: 'state', state }))
    })
    await page.addInitScript(() => {
      window.calls = []
      window.cancels = 0
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          speak(speech) {
            window.calls.push(speech.text)
            window.lastSpeech = speech
          },
          cancel() {
            window.cancels++
            window.lastSpeech = null
          },
        },
      })
    })
    await page.goto('http://127.0.0.1:' + app.server.address().port)
    await page.waitForSelector('.live')
    const control = page.getByRole('button', { name: 'Listen to live deliveries' })
    const click = (tab) => page.getByRole('link', { name: tab, exact: true }).first().click()
    const pressed = async (on) => page.waitForSelector('.listen[aria-pressed="' + on + '"]')
    function play(x) {
      const b = deliver(state, x)
      balls.push(b)
      socket.send(JSON.stringify({ ...b, state }))
    }
    await control.click()
    await pressed(true)
    for (const [i, tab] of ['Scorecard', 'Fan chat', 'Ask the match'].entries()) {
      await click(tab)
      await pressed(true)
      play('W')
      await page.waitForFunction((n) => window.calls.length === n, i + 2)
    }
    assert.equal(await page.evaluate(() => window.cancels), 0)
    await control.click()
    await click('Commentary')
    await pressed(false)
    assert.equal(await page.evaluate(() => window.cancels), 1)
    await control.click()
    await pressed(true)
    await click('Fan chat')
    for (let i = 0; i < 8; i++) play('W')
    if (outcome === 0) play(1)
    play(outcome === 0 ? 'W' : outcome)
    assert.ok(state.result)
    await page.waitForFunction((text) => window.calls.at(-1).endsWith(text), expected)
    const report = page.getByRole('dialog', { name: 'Match report' })
    await report.waitFor()
    assert.equal(await report.locator('.reportHero h3').textContent(), expected.slice(0, -1))
    play(6)
    await page.waitForFunction(() =>
      document.querySelector('.team0 .bigscore').textContent.includes('6/'),
    )
    assert.equal(await report.locator('.reportHero h3').textContent(), expected.slice(0, -1))
    await report.getByRole('button', { name: 'Join next match' }).click()
    await click('Commentary')
    await pressed(true)
    assert.equal(await page.evaluate(() => window.cancels), 1)
    await page.evaluate(() => window.lastSpeech.onend())
    await pressed(false)
    play(4)
    await page.waitForFunction(() =>
      document.querySelector('.team0 .bigscore').textContent.includes('10/'),
    )
    const calls = await page.evaluate(() => window.calls)
    assert.equal(calls.filter((x) => x.endsWith(expected)).length, 1)
    assert.ok(calls.at(-1).endsWith(expected))
    console.log('Voice lifecycle passed:', expected)
    await page.close()
  }

  const page = await browser.newPage({ serviceWorkers: 'block' })
  const state = initial()
  const balls = [deliver(state, 4)]
  await page.route('**/api/matches/demo/state', (route) =>
    route.fulfill({ json: { state, balls, chat: [], leaderboard: [], summaries: [], picks: [] } }),
  )
  let socket
  await page.routeWebSocket('**/ws?**', (ws) => {
    socket = ws
    ws.send(JSON.stringify({ type: 'state', state }))
  })
  await page.addInitScript(() => {
    window.calls = []
    window.voices = [{ lang: 'en-IN' }]
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text
      }
    }
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => window.voices,
        speak: ({ text, lang, voice }) => window.calls.push({ text, lang, voice }),
        cancel() {},
      },
    })
  })
  await page.goto('http://127.0.0.1:' + app.server.address().port)
  await page.waitForSelector('.live')
  await page.getByRole('button', { name: 'Match settings' }).click()
  await page.getByLabel('Commentary language').selectOption('hi')
  await page.keyboard.press('Escape')
  const listen = page.getByRole('button', { name: 'Listen to live deliveries' })
  await listen.click()
  assert.match(await listen.getAttribute('aria-description'), /Hindi voice unavailable/)
  assert.equal(await listen.getAttribute('aria-pressed'), 'false')
  assert.deepEqual(await page.evaluate(() => window.calls), [])

  await page.evaluate(() => window.voices.push({ lang: 'hi' }, { lang: 'hi-IN' }))
  await listen.click()
  assert.deepEqual(await page.evaluate(() => window.calls[0]), {
    text: 'चौका, शर्मा के लिए।',
    lang: 'hi-IN',
    voice: { lang: 'hi-IN' },
  })
  for (const [i, [outcome, call]] of [
    [0, 'कोई रन नहीं'],
    [1, 'एक रन'],
    [2, 'दो रन'],
    [3, 'तीन रन'],
    [6, 'छक्का'],
    ['W', 'विकेट'],
    ['Wd', 'वाइड गेंद'],
    ['Nb', 'नो बॉल'],
  ].entries()) {
    const b = deliver(state, outcome)
    socket.send(JSON.stringify({ ...b, state }))
    await page.waitForFunction((n) => window.calls.length === n, i + 2, { timeout: 5000 })
    const { text, voice } = await page.evaluate(() => window.calls.at(-1))
    assert.ok(text.startsWith(call), text)
    assert.doesNotMatch(text, /[a-z]/i)
    assert.equal(voice.lang, 'hi-IN')
  }
  console.log('Hindi speech passed for all delivery outcomes and missing-voice handling.')
  await page.close()
} finally {
  await browser?.close()
  await app.close()
}
