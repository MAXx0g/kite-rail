import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    deviceScaleFactor: Number(process.env.DPR || 1),
  })
  const errors = []
  p.on('pageerror', (err) => {
    console.log(err)
    errors.push(err.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 800))
      errors.push(m.text().slice(0, 100))
    }
  })
  // This harness owns the renderer. Keep the live lobby off the test canvas.
  await p.route('**/main.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8080')
  await p.evaluate(async () => {
    const { createScene } = await import('./scene.js'),
      { match } = await import('./rules.js')
    document.getElementById('cover').hidden =
      document.getElementById('home').hidden =
      document.querySelector('header').hidden =
        true
    const canvas = document.getElementById('world')
    canvas.hidden = false
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' }),
      ext = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    const start = performance.now(),
      scene = createScene(canvas, 1),
      game = match(234)
    window.probe = {
      gpu,
      scene,
      game,
      ms: performance.now() - start,
      draw(t, frameTime = performance.now()) {
        game.state.next = game.track.rows.findIndex((row) => row.tick > t)
        if (game.state.next < 0) game.state.next = game.track.rows.length
        scene.render(game, game.state.players[0], t, frameTime)
      },
    }
  })
  console.log(
    await p.evaluate(() => {
      const { gpu, ms, scene, game, draw } = window.probe
      const frames = []
      for (const t of [0, 25, 90, 100]) {
        game.state.players[0].until = t > 30 ? 150 : 0
        draw(t, t * 50)
        frames.push([scene.info.render.calls, scene.info.render.triangles])
      }
      return { gpu, ms, frames }
    }),
  )
  for (const [name, tick, hazard] of [
    ['crate', 71, 'ccc'],
    ['slide', 72, 'bbb'],
    ['chase', 63, 'c.w'],
  ]) {
    await p.evaluate(
      ({ tick, hazard, name }) => {
        const { game, draw } = window.probe
        game.track.rows[0].pattern = hazard
        game.track.rows[0].token = 0
        const p = game.state.players[0]
        p.until = name === 'chase' ? 155 : 0
        p.slide = name === 'slide' ? 65 : -99
        for (let j = 0; j < 12; j++) draw(tick, performance.now() + j * 50)
      },
      { tick, hazard, name },
    )
    await p.screenshot({ path: '../test-output/' + name + '.png' })
  }
  for (const level of [1, 0, 2]) {
    console.log(
      await p.evaluate(async (level) => {
        const { scene, game, draw } = window.probe,
          player = game.state.players[0]
        scene.setQuality(level)
        const next = () => new Promise((resolve) => requestAnimationFrame(resolve))
        let start = 0,
          end = 0,
          frames = 0,
          draws = 0,
          high = 0
        for (let i = 0; i < 100; i++) {
          const now = await next()
          if (i === 15) start = now
          if (i > 15) {
            frames++
            high = Math.max(high, now - end)
          }
          end = now
          player.until = i < 50 ? 0 : 155
          draw(20 + i * 0.54, now)
          draws += scene.info.render.calls
        }
        return {
          level,
          fps: Math.round((frames * 10000) / (end - start)) / 10,
          meanCalls: draws / 100,
          longestFrameMs: high,
          memory: scene.info.memory,
        }
      }, level),
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
