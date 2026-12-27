import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true })
  const diag = []
  p.on('pageerror', (e) => diag.push(e.message))
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) diag.push(m.text().slice(0, 200))
  })
  const dev = await p.context().newCDPSession(p)
  await p.goto('http://127.0.0.1:8080/')
  await p.locator('#cover').waitFor({ state: 'hidden', timeout: 60000 })
  await p.waitForFunction(() => document.getElementById('connection').textContent.includes('ONLINE'))
  const tap = (sel) => p.locator(sel).tap()
  const drawer = (name) => p.locator('#panel').getByText(name, { exact: true }).tap()
  const sizes = [
    [360, 640],
    [375, 812],
    [390, 844],
    [412, 915],
    [430, 932],
  ]
  const defects = []
  let checks = 0
  async function audit(name, scope) {
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      const issues = await p.evaluate(async (scope) => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const root = document.querySelector(scope),
          bad = []
        if (root.scrollWidth > root.clientWidth + 1) bad.push('horizontal overflow')
        if (root.hidden || root.parentElement.hidden) bad.push('not visible')
        for (const b of root.querySelectorAll('button')) {
          const rect = b.getBoundingClientRect()
          if (!rect.width) continue
          if (
            rect.left < -0.5 ||
            rect.right > innerWidth + 0.5 ||
            b.offsetHeight < 48 ||
            b.offsetWidth < 48 ||
            (scope === '#hud' && rect.bottom > innerHeight * 0.45) ||
            (scope === '#home' && rect.bottom > innerHeight + 0.5)
          )
            bad.push(b.id || b.textContent)
        }
        if (scope === '#panel' && document.activeElement.id !== 'title') bad.push('lost focus')
        return bad
      }, scope)
      checks++
      if (issues.length) defects.push({ name, width, issues })
    }
  }
  await audit('lobby', '#home')
  await dev.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } })
  await p.waitForTimeout(500)
  await p.screenshot({ path: '../test-output/safe-area.png' })
  assert.ok(
    await p.evaluate(
      () =>
        document.getElementById('head').getBoundingClientRect().top >= 47 &&
        document.getElementById('dock').getBoundingClientRect().bottom <= innerHeight - 34,
    ),
  )
  await dev.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
  await p.locator('#modePicker').focus()
  await p.keyboard.press('Enter')
  await audit('picker', '#panel')
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(() => document.activeElement.id), 'modePicker')
  await tap('#settingsBtn')
  await audit('settings', '#panel')
  await drawer('Done')
  // Verify the invite switches the CTA before any external sheet could open.
  await p.evaluate(
    () =>
      Object.defineProperty(navigator, 'share', { value: async () => {}, configurable: true }) && true,
  )
  await tap('#share')
  assert.match(await p.textContent('#cta'), /Ready/)
  assert.equal(await p.locator('#seats').getByText('OPEN', { exact: true }).count(), 3)
  await tap('#leave')
  await tap('#solo')
  await audit('practice', '#hud')
  await p.locator('#rematch').waitFor({ timeout: 35000 })
  await audit('results', '#panel')
  assert.ok(!(await p.textContent('#panel')).includes('1st'))
  console.log({ checks, defects, diag })
  assert.deepEqual(defects, [])
  assert.deepEqual(diag, [])
} finally {
  await browser.close()
}
