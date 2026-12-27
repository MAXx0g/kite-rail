import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 500))
  })
  await p.route('**/main.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }))
  await p.goto('http://127.0.0.1:8080')
  await p.evaluate(async () => {
    const { createScene } = await import('./scene.js'),
      { match } = await import('./rules.js'),
      { distance } = await import('./course.js')
    document.getElementById('cover').hidden = document.getElementById('home').hidden = true
    const scene = createScene(document.getElementById('world'), 1)
    const game = match(54, 1, false, 'JUMPS', { difficulty: 'pro', mode: 'free' })
    const real = match(37, 1, false, 'JUMPS', { difficulty: 'pro', mode: 'classic' })
    window.previewHazard = (variant) => {
      const { track, state } = real
      const index = track.rows.findIndex(row => row.variant === variant)
      if (index < 0) throw Error('Missing ' + variant)
      const p = state.players[0]
      const tick = track.rows[index].tick - (variant === 'roof' ? 16 : 8)
      p.progress = state.tick = tick
      p.next = state.next = index
      scene.render(real, p, tick, 200000 + performance.now())
      return scene.info.render.calls
    }
    window.capture = (t, h, token) => {
      game.track.rows = [{ tick: t + 9, pattern: h, z: distance(t + 9, game.track), token }]
      game.state.tick = t
      game.state.players[0].progress = t
      scene.render(game, game.state.players[0], t, t * 50)
    }
  })
  for (const [name, t, h, k] of [
    ['dusk', 180, 'wc.', 1],
    ['twilight', 1090, 'bbb', 1],
    ['night', 3100, 'cw.', 0],
    ['trolley', 2580, '.t.', 2],
    ['cart', 780, '.t.', 0],
  ]) {
    await p.evaluate(([t, h, k]) => window.capture(t, h, k), [t, h, k])
    await p.screenshot({ path: '../test-output/' + name + '.png' })
  }
  for (const variant of ['roof', 'gap', 'stripe', 'split']) {
    const count = await p.evaluate((id) => window.previewHazard(id), variant)
    assert.ok(count > 0 && count < 50, variant + ' calls ' + count)
    await p.screenshot({ path: '../test-output/v2-' + variant + '.png' })
  }
  assert.deepEqual(errors, [])
  console.log('Day cycle, peak-speed hazards and trolley rendered without browser diagnostics.')
} finally {
  await b.close()
}
