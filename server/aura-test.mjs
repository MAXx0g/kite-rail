import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(-500))
  })
  await p.route('**/main.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }))
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8080')
  await p.evaluate(async () => {
    const { createScene } = await import('./scene.js'),
      { match } = await import('./rules.js'),
      { dressLocal } = await import('./roster.js')
    document.body.replaceChildren(document.querySelector('#world'))
    const canvas = document.querySelector('canvas')
    canvas.hidden = false
    const view = createScene(canvas, 2),
      game = match(37, 4)
    dressLocal(game, 'riya')
    const [actor, b, c, d] = game.state.players
    b.lane = 0
    c.lane = 2
    d.lane = 0
    b.power = 'shield'
    c.power = 'spring'
    d.power = 'surge'
    let now = 2000
    window.effect = (power) => {
      const t = game.track.rows[2].tick - 12
      for (const p of game.state.players) {
        p.progress = t
        p.powerUntil = t + 70
        p.pickupTick = t - 10
      }
      game.state.tick = t
      game.state.next = actor.next = 2
      actor.power = power
      actor.rate = power === 'surge' ? 1.38 : 1
      if (!power) actor.smashTick = t
      for (let i = 0; i < 10; i++) view.render(game, actor, t, (now += 16.67))
      return view.info.render.calls
    }
  })
  for (const power of ['surge', 'spring', 'magnet', 'shield', '']) {
    console.log(power, await p.evaluate((power) => window.effect(power), power))
    await p.screenshot({ path: '../test-output/sq-' + (power || 'shatter') + '.png', scale: 'css' })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
