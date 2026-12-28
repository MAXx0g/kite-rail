import { chromium } from 'playwright'
import { io } from 'socket.io-client'
import assert from 'node:assert/strict'
import { VERSION } from '../client/course.js'
const base = process.env.BASE_URL || 'http://127.0.0.1:8080'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const guests = [],
  errors = []
const offline = process.argv.includes('--offline')
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, offline })
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message.slice(0, 160))
  })
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) {
      errors.push(m.text())
      console.log(m.text().slice(-550))
    }
  })
  p.setDefaultTimeout(18000)
  const shot = async (name) => {
    await p.waitForTimeout(820)
    await p.screenshot({ path: '../test-output/sq-' + (offline ? 'file-' : '') + name + '.png' })
  }
  await p.goto(offline ? new URL('../KITE-RAIL.html', import.meta.url).href : base)
  await p.locator('#cover').waitFor({ state: 'hidden' })
  const check = async (n, name) => {
    await p.waitForFunction(
      (n) => document.querySelectorAll('.squadNames > div:not([hidden])').length === n,
      n,
    )
    await shot(name)
    const overlap = await p.evaluate(() => {
      const tags = [...document.querySelectorAll('.squadNames > div:not([hidden])')].map((t) =>
        t.getBoundingClientRect(),
      )
      const obstacles = [...document.querySelectorAll('#modelArea button,#wallet,#dock')].map((t) =>
        t.getBoundingClientRect(),
      )
      return tags.some((t, i) =>
        [...tags.slice(i + 1), ...obstacles].some(
          (r) => r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top,
        ),
      )
    })
    console.log(name, n, overlap)
    assert.ok(!overlap)
  }
  if (!offline) {
    await p.waitForFunction(() => document.querySelector('#connection').textContent.includes('ONLINE'))
    const code = await p.innerText('#code')
    for (let i = 0; i < 3; i++) {
      const guest = io(base, { transports: ['websocket'] })
      guests.push(guest)
      guest.emit('rail', {
        type: 'join',
        version: VERSION,
        code,
        runnerId: ['aarav', 'kabir', 'dev'][i],
        name: ['Neel', 'Ishaani', 'Viren'][i],
        gear: { hat: i + 1, trail: i + 1 },
      })
      await check(i + 2, 'friends' + (i + 2))
      if (!i) guest.emit('rail', { type: 'ready', loaded: true })
    }
    assert.equal(await p.locator('.squadNames .ready').count(), 1)
    await p.setViewportSize({ width: 1280, height: 720 })
    await check(4, 'desktop')
    await p.setViewportSize({ width: 360, height: 640 })
    await check(4, 'small')
    guests.pop().emit('rail', { type: 'leave' })
    await check(3, 'leave')
  } else {
    await check(4, 'bots')
    await p.locator('#store').tap()
    assert.equal(await p.locator('#catalog [data-type=outfit]').count(), 0)
    await p.locator('#newer').tap()
    await shot('hat')
    await p.locator('[data-type=trail]').tap()
    await p.locator('#newer').tap()
    await shot('trail')
    await p.locator('[data-type=daily]').tap()
    await p.locator('#claim').tap()
    await shot('daily')
  }
  assert.deepEqual(errors, [])
} finally {
  for (const guest of guests) guest.disconnect()
  await browser.close()
}
