import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    offline: true,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 500))
  })
  p.on('request', (r) => {
    if (/^http/.test(r.url())) errors.push('External request ' + r.url())
  })
  await p.goto(new URL('../KITE-RAIL.html', import.meta.url).href)
  await p.evaluate(() => document.fonts.ready)
  assert.ok(
    await p.locator('#cover').evaluate(async (el) => {
      const url = getComputedStyle(el).backgroundImage
      if (!url.startsWith('url("data:image/png')) return false
      const image = new Image()
      image.src = url.slice(5, -2)
      await image.decode()
      return image.naturalWidth > 1000
    }),
  )
  await p.screenshot({ path: '../test-output/offline.png' })
  await p.locator('#bot').tap()
  await p.waitForFunction(
    () =>
      document.querySelector('time').textContent === '00:01' ||
      document.querySelector('time').textContent === '00:02',
  )
  await p.screenshot({ path: '../test-output/offline-run.png' })
  assert.equal(await p.locator('#badges .badge').count(), 4)
  assert.deepEqual(await p.locator('.rivalTags span:visible').allTextContents(), [
    'B · Kabir',
    'C · Zoya',
    'D · Dev',
  ])
  for (const [level, count] of [
    ['Off', 0],
    ['Subtle', 3],
    ['On', 3],
  ]) {
    await p.locator('#pauseBtn').tap()
    await p.locator('#rivalGhosts').getByRole('button', { name: level, exact: true }).tap()
    assert.equal(await p.evaluate(() => localStorage.getItem('kr.rivalGhosts')), level)
    await p.keyboard.press('Escape')
    await p.waitForFunction(
      (n) => document.querySelectorAll('.rivalTags:not([hidden]) span:not([hidden])').length === n,
      count,
    )
  }
  assert.deepEqual(errors, [])
  console.log('Offline bot match loaded with no external requests or page errors')
} finally {
  await browser.close()
}
