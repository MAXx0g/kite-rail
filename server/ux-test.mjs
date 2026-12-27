import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const errors = []
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  p.setDefaultTimeout(45000)
  p.on('pageerror', (e) => {
    console.log(e.message, e.stack)
    errors.push(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.log(m.text().slice(0, 400))
    }
  })
  await p.addInitScript(() => {
    window.audioCount = 0
    window.AudioContext = class extends AudioContext {
      constructor(opts) {
        super(opts)
        window.audioCount++
      }
    }
  })
  const shot = async (name) => p.screenshot({ path: '../test-output/' + name + '.png' })
  const tap = async (sel) => p.locator(sel).tap()
  const swipe = async (x, y, dx, dy) => {
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy)
    await p.mouse.up()
  }
  const check = async () =>
    assert.deepEqual(
      await p.evaluate(() => {
        const ids = [...document.querySelectorAll('[id]')].map((e) => e.id)
        const out = [...document.querySelectorAll('button:not([hidden])')]
          .filter((e) => {
            const b = e.getBoundingClientRect()
            return (
              b.width &&
              (b.left < -0.5 || b.right > innerWidth + 0.5 || b.width < 47.5 || b.height < 47.5)
            )
          })
          .map((e) => e.id || e.textContent)
        return [
          new Set(ids).size === ids.length,
          document.documentElement.scrollWidth <= innerWidth,
          out,
        ]
      }),
      [true, true, []],
    )
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8080')
  await p.locator('#cover').waitFor({ state: 'hidden' })
  await p.waitForTimeout(750)
  await shot('stage')
  assert.equal(await p.evaluate(() => window.audioCount), 0)
  await check()
  for (const [width, height] of [
    [360, 640],
    [375, 812],
    [412, 915],
    [430, 932],
    [1280, 720],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(380)
    await shot('stage' + width)
    await check()
  }
  await p.setViewportSize({ width: 390, height: 844 })
  for (const name of ['Kabir', 'Zoya', 'Dev', 'Aarav']) {
    if (name === 'Kabir') await swipe(189, 223, -32, 5)
    else await tap('#nextRunner')
    await p.waitForTimeout(270)
    assert.equal(await p.locator('#runnerName').textContent(), name)
    await shot(name)
  }
  assert.equal(await p.evaluate(() => window.audioCount), 1)
  assert.equal(await p.evaluate(() => localStorage.getItem('runnerId')), 'aarav')
  await tap('#mute')
  await tap('#mute')
  await tap('#help')
  await p.getByText('Got it', { exact: true }).tap()
  await tap('#settingsBtn')
  await check()
  await shot('options')
  for (const k of ['Ambience', 'Haptics', 'Reduced screen shake', 'SFX'])
    await p.locator('#panel button').filter({ hasText: k }).tap()
  await p.getByText('Done', { exact: true }).tap()
  await tap('#joinBtn')
  await p.fill('#join', 'abCd23')
  assert.equal(await p.inputValue('#join'), 'ABCD23')
  await p.fill('#join', 'ABC')
  await p.getByText('Join room', { exact: true }).tap()
  assert.match(await p.locator('#error').textContent(), /six-character/)
  await p.getByText('Back', { exact: true }).tap()
  await tap('#solo')
  await p.waitForFunction(() => document.querySelector('time').textContent === '00:01')
  assert.ok(
    await p.evaluate(() =>
      [...document.querySelectorAll('#hud button')].every(
        (el) => el.getBoundingClientRect().bottom <= innerHeight * 0.45,
      ),
    ),
  )
  await swipe(192, 660, -36, 6)
  await p.waitForTimeout(240)
  await swipe(170, 707, 32, -5)
  await p.waitForTimeout(380)
  assert.equal(await p.evaluate(() => localStorage.getItem('kr.trained')), 'yes')
  await p.keyboard.press('ArrowUp')
  await p.waitForTimeout(210)
  await shot('vault')
  await p.keyboard.press('ArrowDown')
  await p.waitForTimeout(250)
  await shot('dive')
  await p.waitForFunction(() => !document.querySelector('#patrol').hidden)
  await shot('alert')
  await p.locator('#rematch').waitFor()
  await shot('timeline')
  await p.getByText('Change runner', { exact: true }).tap()
  await tap('#prev')
  assert.equal(await p.locator('#runnerName').textContent(), 'Dev')
  assert.deepEqual(errors, [])
  console.log(
    'Responsive dock, switching, controls, one gesture-gated audio context, practice and results passed.',
  )
} finally {
  await browser.close()
}
