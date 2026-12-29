import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const offline = process.argv.includes('--offline')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true, offline })
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Runtime.enable')
  await cdp.send('Log.enable')
  await cdp.send('Performance.enable')
  const errors = []
  cdp.on('Log.entryAdded', ({ entry }) => {
    if (['error', 'warning'].includes(entry.level)) errors.push(entry.text.slice(0, 250))
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 250))
  })
  p.on('requestfailed', (r) => errors.push(r.url().slice(0, 100)))
  p.setDefaultTimeout(65000)
  await p.goto(offline ? new URL('../KITE-RAIL.html', import.meta.url).href : process.env.BASE_URL || 'http://127.0.0.1:8080/')
  await p.locator('#cover').waitFor({ state: 'hidden' })
  const tap = (sel) => p.locator(sel).tap()
  const drawer = (name) => p.locator('#panel').getByText(name, { exact: true }).tap()
  async function check(name, shot = true) {
    await p.waitForTimeout(350)
    const issues = await p.evaluate(() => {
      const result = []
      const active = document.getElementById('overlay').hidden
      const scope = active ? (document.getElementById('hud').hidden ? '#home' : '#hud') : '#panel'
      if (document.documentElement.scrollWidth > innerWidth) result.push('scroll')
      for (const b of document.querySelectorAll(scope + ' button')) {
        const r = b.getBoundingClientRect()
        if (!r.width) continue
        if (
          r.left < -0.5 ||
          r.right > innerWidth + 0.5 ||
          r.height < 47.5 ||
          r.width < 47.5 ||
          (scope === '#hud' && r.bottom > innerHeight * 0.45) ||
          (scope === '#home' && r.bottom > innerHeight + 0.5)
        )
          result.push(b.id || b.textContent)
      }
      const seen = [...document.querySelectorAll('[id]')].map((el) => el.id)
      if (seen.length !== new Set(seen).size) result.push('duplicate')
      return result
    })
    if (shot) await p.screenshot({ path: '../test-output/' + name + '.png' })
    assert.deepEqual(issues, [], name + ' ' + JSON.stringify(issues))
  }
  await tap('#modePicker')
  for (const [width, height] of [
    [360, 640],
    [375, 812],
    [390, 844],
    [412, 915],
    [430, 932],
  ]) {
    await p.setViewportSize({ width, height })
    await check('switch' + width, width === 360 || width === 430)
  }
  await tap('#pick-trial')
  await p.setViewportSize({ width: 360, height: 640 })
  await tap('#difficulty')
  await check('tiers')
  await tap('#pick-pro')
  await check('timeLobby')
  await tap('#bot')
  await p.waitForFunction(
    () =>
      document.querySelector('#metric').textContent.includes('Flow') &&
      !document.getElementById('count').textContent,
  )
  await check('trial')
  await p.locator('#rematch').waitFor({ timeout: 100000 })
  await check('trialFinish')
  await tap('#rematch')
  await p.waitForFunction(
    () =>
      document.querySelector('#split').textContent.includes('Ghost') &&
      document.querySelector('time').textContent.startsWith('0:01'),
  )
  await p.keyboard.press('ArrowRight')
  await check('ghost')
  await tap('#pauseBtn')
  await check('pause360')
  await drawer('Leave match')
  for (const id of ['free', 'rush', 'solo', 'classic']) {
    await tap('#modePicker')
    await tap('#pick-' + id)
    await check(id + 'Lobby')
    await tap('#bot')
    await p.waitForFunction(
      () =>
        document.querySelector('time').textContent === '00:01' ||
        (document.querySelector('time').textContent.endsWith(' pts') &&
          !document.getElementById('count').textContent),
    )
    if (id === 'free') assert.match(await p.textContent('#metric'), /×/)
    if (id === 'rush') assert.equal(await p.textContent('#seconds'), '1 HIT')
    if (id === 'classic') assert.equal(await p.locator('#badges .badge').count(), 4)
    await check(id + 'HUD')
    await tap('#pauseBtn')
    await drawer('Leave match')
  }
  const { metrics } = await cdp.send('Performance.getMetrics')
  console.log(
    'All modes, ghost, responsive layout and HUD checks',
    offline ? 'file' : 'hosted',
    metrics.filter((m) => ['Nodes', 'JSHeapUsedSize', 'LayoutCount'].includes(m.name)),
    errors,
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
