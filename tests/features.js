import { chromium } from 'playwright'
import { start } from '../server/index.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const app = await start({
  PORT: '0',
  HOST: '127.0.0.1',
  DB_PATH: ':memory:',
  LOCAL_AI: 'off',
  PAUSE: '1',
})
let browser
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
  const page = await browser.newPage({ viewport: { width: 390, height: 840 }, serviceWorkers: 'block' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(6000)
  await page.addInitScript(() => {
    window.buzz = []
    Object.defineProperty(navigator, 'vibrate', { value: (n) => window.buzz.push(n) })
    Object.defineProperty(navigator, 'canShare', { value: () => false })
  })
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const close = async () => {
    await page.keyboard.press('Escape')
    await page.locator('dialog').waitFor({ state: 'hidden' })
  }
  const url = 'http://127.0.0.1:' + app.server.address().port
  await page.goto(url)
  await page.waitForSelector('.live')
  await button('Focus mode').click()
  await page.waitForSelector('.focused')
  assert.equal(await page.locator('aside').count(), 0)
  await page.keyboard.press('Escape')
  await page.waitForSelector('aside', { state: 'attached' })
  await button('Match settings').click()
  await page.getByLabel('Commentary language').selectOption('hi')
  await page.getByRole('checkbox').check()
  await close()
  await page.waitForSelector('.delivery p[lang=hi]')
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  await button('Return to scoreboard').click()
  await button('Share scorecard').click()
  const downloading = page.waitForEvent('download')
  await button('Share image').click()
  const download = await downloading
  const png = readFileSync(await download.path())
  assert.equal(png.readUint32BE(16), 1080)
  assert.equal(png.readUint32BE(20), 1080)
  await close()
  await button('Partnership and match analysis').click()
  await page.waitForSelector('.standSplit')
  await close()
  await button('Sign up').click()
  await page.getByLabel('Name', { exact: true }).fill('Test fan')
  await page.getByLabel('Email').fill('match@example.com')
  await page.getByLabel('Password').fill('fake-password-1')
  await page.keyboard.press('Enter')
  await button('Test fan').waitFor()
  await page.getByRole('link', { name: 'Predict', exact: true }).click()
  await button('View prediction achievements').click()
  assert.equal(await page.locator('.badge').count(), 4)
  await close()
  await page.getByRole('link', { name: 'Match centre', exact: true }).click()
  const next = app.db.tick(true, Date.now(), 'W')
  app.tick(true)
  await page.waitForFunction(() => window.buzz.some(Array.isArray))
  assert.ok(next.ball.wicket)
  while (!app.db.state().cards[0].ended) app.db.tick(true, Date.now(), 2)
  for (let i = 0; i < 80; i++) app.db.tick(true, Date.now(), i === 22 ? 'W' : 1)
  await page.reload()
  await page.waitForSelector('.delivery p[lang=hi]')
  await button('Open forecast and charts').click()
  await page.locator('dialog select').selectOption('Rates')
  await page.locator('.curve button').first().click()
  await page.waitForSelector('.review')
  assert.match(await page.locator('.replayMoment').innerText(), /Australia/)
  await close()
  for (const width of [320, 360, 390, 430, 768, 940, 950, 1024, 1366]) {
    await page.setViewportSize({ width, height: 890 })
    assert.ok(
      await page.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          document.querySelector('.matchTools').scrollWidth <=
            document.querySelector('.matchTools').clientWidth,
      ),
      'Layout at ' + width,
    )
  }
  await page.locator('aside .chartMode select').selectOption('Score trends')
  await page.locator('aside .curve button').first().click()
  await page.waitForSelector('.review')
  assert.match(await page.locator('.replayMoment').innerText(), /India/)
  await close()
  assert.deepEqual(errors, [])
  console.log(
    'Passed focus, Hindi, vibration callback, sticky score, PNG, partnership, badges, charts, replay and nine widths.',
  )
} finally {
  await browser?.close()
  await app.close()
}
