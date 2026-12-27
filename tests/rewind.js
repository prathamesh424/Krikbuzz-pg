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
let browser
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 840 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const capture = async (name) => {
    if (process.env.REVIEW_SHOTS) await page.screenshot({ path: '.testing/' + name + '.png' })
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  const origin = 'http://127.0.0.1:' + app.server.address().port
  await page.goto(origin)
  await page.waitForSelector('.live')
  await page.evaluate(() => document.fonts.ready)
  await capture('phone')
  const history = page.locator('.historyTrack')
  const over = page.locator('.feedHead h2')
  const feed = page.locator('.feed')
  assert.equal(await over.textContent(), 'Over 9')
  assert.equal(await feed.locator('.delivery').count(), 3)
  await button('Older overs').click()
  await page.waitForFunction(() => document.querySelector('.historyTrack').scrollLeft > 0)
  const sixth = history.getByRole('button', { name: /^India over 6, 8 runs/ })
  await sixth.press('Enter')
  await button('Back to live').waitFor()
  assert.equal(await over.textContent(), 'Over 6')
  assert.equal(await feed.locator('.delivery').count(), 7)
  assert.equal(await feed.locator('.bWd').count(), 1)
  await page.getByLabel('Filter commentary').selectOption('Boundaries')
  assert.equal(await feed.locator('.delivery').count(), 1)
  await page.getByLabel('Filter commentary').selectOption('All balls')
  const pinned = await feed.innerText()
  const liveBall = app.tick(true)
  await page.waitForFunction(
    (seq) => JSON.parse(localStorage['last-match-v1']).state.seq === seq,
    liveBall.seq,
  )
  assert.equal(await feed.innerText(), pinned)
  await button('Back to live').click()
  assert.equal(await feed.locator('.num').first().textContent(), liveBall.label)
  await button('Rewind').first().click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  await capture('phone-replay')
  const position = dialog.getByRole('slider')
  const start = Number(await position.inputValue())
  await button('Next delivery').click()
  assert.equal(Number(await position.inputValue()), start + 1)
  await button('Previous delivery').click()
  await button('Highlights only').click()
  await button('Play replay').click()
  await page.waitForTimeout(2300)
  await dialog.locator('.overChart button').first().click()
  assert.equal(Number(await position.inputValue()), 0)
  const saved = await dialog.locator('.replayMoment').textContent()
  const next = app.tick(true)
  await page.waitForFunction(
    (seq) => JSON.parse(localStorage['last-match-v1']).state.seq === seq,
    next.seq,
  )
  assert.equal(await dialog.locator('.replayMoment').textContent(), saved)
  await button('Back to live').click()
  await dialog.waitFor({ state: 'hidden' })

  // Use real scoring rules to exercise a long second innings and both score columns.
  while (!app.db.state().cards[0].ended) app.db.tick(true, Date.now(), 2)
  for (let i = 0; i < 106; i++)
    app.db.tick(true, Date.now(), i === 19 || i === 32 ? 'W' : i === 65 ? 6 : 1)
  await page.reload()
  await page.waitForSelector('.live')
  assert.equal(await history.getByRole('button', { name: /^(India|Australia) over 6,/ }).count(), 2)
  for (const width of [320, 390, 430, 540, 768, 820, 1024, 1366]) {
    await page.setViewportSize({ width, height: 930 })
    await page.evaluate(() => document.fonts.ready)
    const coords = await page
      .locator('.bigscore')
      .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().toJSON()))
    assert.equal(coords.length, 2)
    assert.ok(coords[0].right < coords[1].left)
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    await capture('chase' + width)
  }
  await page.locator('.pulse .overChart button').last().click()
  await dialog.waitFor()
  await capture('desktop-replay')
  await dialog.getByRole('button', { name: 'India', exact: true }).click()
  assert.match(await dialog.locator('.replayMoment').innerText(), /India/)
  await page.keyboard.press('Escape')
  await page.locator('.replayBall').first().click()
  await dialog.waitFor()
  assert.match(await dialog.locator('.replayMoment').innerText(), /Australia/)
  assert.deepEqual(errors, [])
  console.log(
    'Rewind passed for mobile and desktop, both innings, playback, highlights, over selection and live updates.',
  )
} finally {
  await browser?.close()
  await app.close()
}
