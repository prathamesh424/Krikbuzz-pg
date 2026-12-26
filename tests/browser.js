import { chromium } from 'playwright'
import { start } from '../server/index.js'
import assert from 'node:assert/strict'

const app = await start({
  PORT: '0',
  HOST: '127.0.0.1',
  PAUSE: '1',
  DB_PATH: ':memory:',
  LOCAL_AI: 'off',
})
const errors = []
let browser
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true })
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  page.on('pageerror', (e) => errors.push(e.message))
  const byText = (text) => page.getByText(text, { exact: true }).first()
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  await page.goto('http://127.0.0.1:' + app.server.address().port)
  await page.waitForSelector('.live')
  await button('Sign up').click()
  await page.getByLabel('Name', { exact: true }).fill('Cricket fan')
  await page.getByLabel('Email').fill('fan@example.com')
  await page.getByLabel('Password').fill('demo-password')
  await page.keyboard.press('Enter')
  await button('Cricket fan').waitFor()
  await byText('Predict').click()
  await button('6–10').click()
  await button('Lock prediction').click()
  await button('Prediction locked').waitFor()
  await byText('Match centre').click()
  await byText('Fan chat').click()
  await page.getByPlaceholder('Write a message…').fill('Great shot!')
  await page.keyboard.press('Enter')
  await byText('Great shot!').waitFor()
  await byText('Ask the match').click()
  await byText('Who is the top scorer?').click()
  await page.getByText(/on top with/).waitFor()
  await byText('Scorecard').click()
  await page.getByRole('table').first().waitFor()
  for (const width of [320, 390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 850 })
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'overflow at ' + width)
  }
  await button('Wicket alerts').click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.evaluate(() =>
    Promise.race([
      navigator.serviceWorker.ready.then(() => true),
      new Promise((_, reject) => setTimeout(() => reject(Error('Service worker not ready')), 6000)),
    ]),
  )
  const seq = app.db.state().seq
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('table').first().waitFor()
  await page.getByText(/Showing the last saved score/).waitFor()
  app.tick(true)
  app.tick(true)
  await context.setOffline(false)
  await page.waitForSelector('.live')
  await page.waitForFunction(
    (seq) => JSON.parse(localStorage['last-match-v1']).state.seq === seq,
    seq + 2,
  )
  await button('Cricket fan').click()
  await button('Log out').click()
  await button('Log in').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Passed signup, prediction, chat, Q&A, scorecard, keyboard, offline reload, reconnect, logout and five viewport widths.',
  )
} finally {
  await browser?.close()
  await app.close()
}
