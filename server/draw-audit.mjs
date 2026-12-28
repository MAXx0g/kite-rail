import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await b.newPage({
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 3,
    hasTouch: true,
  })
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 500))
  })
  p.on('pageerror', (e) => console.log(e.message))
  await p.route('**/main.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }))
  await p.route('**/scene.js', async (r) => {
    const response = await r.fetch()
    await r.fulfill({
      response,
      body: (await response.text()).replace(
        'const cop = runner(true)',
        'window.renderer=renderer;window.graph=scene;window.mats=m; const cop = runner(true)',
      ),
    })
  })
  await p.goto('http://127.0.0.1:8080')
  const r = await p.evaluate(async (quality) => {
    const { createScene } = await import('./scene.js'),
      { match } = await import('./rules.js'),
      { dressLocal } = await import('./roster.js')
    document.body.replaceChildren(world)
    const scene = createScene(document.querySelector('canvas'), quality)
    let calls = []
    const draw = renderer.renderBufferDirect
    renderer.renderBufferDirect = function (c, s, g, m, o, ...args) {
      calls.push(
        [
          m.type.replace('Material', ''),
          Object.keys(mats).find((k) => mats[k] === m) || m.id,
          g.type,
          o.count || '',
          o.parent?.id,
          o.id,
        ].join(' '),
      )
      return draw.call(this, c, s, g, m, o, ...args)
    }
    const game = match(37, 4, false, 'JUMPS', { difficulty: 'pro', mode: 'rush' })
    dressLocal(game, 'riya')
    for (const [i, runner] of game.state.players.entries()) {
      runner.gear = { hat: i + 1, outfit: i + 1, trail: i + 1 }
      runner.power = ['surge', 'shield', 'magnet', 'spring'][i]
    }
    const actor = game.state.players[0]
    let sum = 0,
      peak = 0,
      tally
    for (let i = 0; i < 55; i++) {
      const t = 15 + i * 29
      game.state.tick = t
      for (const runner of game.state.players) runner.progress = t
      game.state.next = actor.next = game.track.rows.findIndex((r) => r.tick > t)
      calls = []
      scene.render(game, actor, t, 1000 + t * 50)
      sum += scene.info.render.calls
      if (scene.info.render.calls > peak) {
        peak = scene.info.render.calls
        tally = calls
      }
    }
    return { mean: sum / 55, peak, tally }
  }, process.argv.includes('--ultra') ? 2 : 1)
  console.log(r.mean, r.peak, r.tally.join('\n'))
  assert.ok(Number.isFinite(r.mean) && r.peak < 45, 'Equipped field exceeded the draw budget')
} finally {
  await b.close()
}
