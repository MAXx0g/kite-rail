import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Run the built file with all network access disabled. Verify the user's
// preference survives two automatic overrides and a page reload.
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
    if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 440))
  })
  await p.goto(new URL('../KITE-RAIL.html', import.meta.url).href)
  const open = async (capture = false) => {
    await p.locator('#cover').waitFor({ state: 'hidden', timeout: 60000 })
    if (capture) await p.screenshot({ path: '../test-output/renderer-lobby.png' })
    await p.locator('#settingsBtn').tap()
  }
  await open(true)
  const blur = p.locator('#motionBlur')
  const reduced = p.locator('#panel button').filter({ hasText: 'Reduced screen shake' })
  const level = (name) => p.locator('#panel .seg button').filter({ hasText: name }).tap()
  const check = async (checked, disabled) => {
    assert.equal(await blur.getAttribute('aria-checked'), String(checked))
    assert.equal(await blur.isDisabled(), disabled)
  }
  await check(true, false)
  await reduced.tap()
  await check(false, true)
  await reduced.tap()
  await check(true, false)
  await level('60 FPS')
  await check(false, true)
  await level('Balanced')
  await check(true, false)
  await blur.tap()
  await check(false, false)
  await p.reload()
  await open()
  await check(false, false)
  await p.screenshot({ path: '../test-output/blur-setting.png' })
  assert.deepEqual(errors, [])
  console.log(
    'Offline motion preference, preset override, Reduced Motion override and persistence passed.',
  )
} finally {
  await browser.close()
}
