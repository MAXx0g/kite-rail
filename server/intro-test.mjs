import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const reduced of [false, true]) {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    })
    const errors = []
    p.on('pageerror', (e) => {
      console.error(e)
      errors.push(e.message)
    })
    p.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) errors.push(m.text())
    })
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('Performance.enable')
    await p.addInitScript(() => {
      let now = 0,
        queue = []
      performance.now = () => now
      window.requestAnimationFrame = (fn) => queue.push(fn)
      window.at = (t) => {
        now = t
        const pending = queue
        queue = []
        for (const fn of pending) fn(t)
      }
    })
    await p.goto(reduced ? new URL('../KITE-RAIL.html', import.meta.url).href : process.env.BASE_URL || 'http://127.0.0.1:8080/')
    await p.evaluate(() => {
      at(0)
      at(100)
      at(200)
    })
    const folder = '../test-output/' + (reduced ? 'reduced' : 'normal')
    await mkdir(folder, { recursive: true })
    const report = { reducedMotion: reduced, viewport: p.viewportSize(), frames: [], findings: [] }
    const snap = async (name, timestamp = -1) => {
      const file = 'intro-' + (reduced ? 'reduced-' : '') + name + '.png'
      const frame = await p.evaluate(() => {
        const opacity = (id) => {
          const el = document.getElementById(id)
          return el.hidden ? 0 : Number(getComputedStyle(el).opacity)
        }
        return {
          home: opacity('home'),
          hud: opacity('stats'),
          broadcast: opacity('broadcast'),
          count: document.querySelector('#count').textContent,
          reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        }
      })
      assert.equal(frame.reduced, reduced)
      report.frames.push({ file: '../' + file, timestamp, ...frame })
      await p.screenshot({ path: '../test-output/' + file })
    }
    await snap('lobby')
    await p.evaluate(() => {
      document.getElementById('bot').click()
      at(200)
    })
    let last = 0
    for (const [name, t] of Object.entries({
      initial: 0,
      lock: 50,
      dissolve: 220,
      cleared: 450,
      alert: 720,
      turn: 952,
      launch: 1240,
      orbit: 1840,
      lastOrbit: 2520,
      chase: 2550,
      settle: 2650,
      revealing: 2770,
      ready: 2990,
      go: 3010,
      sprint: 3440,
    })) {
      await p.evaluate(
        ([start, t]) => {
          for (let v = start + 40; v < t; v += 40) at(200 + v)
          at(200 + t)
        },
        [last, t],
      )
      last = t
      await snap(name, t)
      if (name === 'go') assert.equal(await p.locator('#count').textContent(), 'GO!')
    }
    assert.deepEqual(errors, [])
    const at = (t) => report.frames.find((f) => f.timestamp === t)
    assert.equal(at(0).home, 1)
    assert.equal(at(450).home, 0)
    assert.ok(at(220).home > 0.4 && at(220).home < 0.6)
    assert.equal(at(2520).hud, 0)
    assert.ok(at(2770).hud > 0.4 && at(2770).hud < 0.7)
    assert.equal(at(2990).hud, 1)
    report.findings.push(
      'Lobby cleared by 450 ms, orbit settles at 2550 ms, HUD visible before GO. No browser diagnostics.',
    )
    await writeFile(folder + '/report.json', JSON.stringify(report, null, 2))
    assert.equal(await p.locator('#home').isHidden(), true)
    console.log(
      reduced ? 'Reduced offline' : 'Hosted',
      (await cdp.send('Performance.getMetrics')).metrics.filter((m) => m.name === 'LayoutCount'),
    )
    await p.close()
  }
} finally {
  await browser.close()
}
