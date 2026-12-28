import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 300))
  })
  // This harness owns the renderer. Keep the live lobby off the test canvas.
  await page.route('**/main.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8080')
  await page.evaluate(async () => {
    const audio = await import('./audio.js')
    audio.prepareMusic()
    document.addEventListener('pointerup', audio.unlock, { once: true })
  })
  await page.touchscreen.tap(90, 90)
  const result = await page.evaluate(async () => {
    const { soundtrack } = await import('./audio.js')
    const { createScene } = await import('./scene.js'),
      { match } = await import('./rules.js'),
      { dressLocal } = await import('./roster.js')
    const canvas = document.getElementById('world')
    document.getElementById('home').hidden = document.getElementById('cover').hidden = true
    document.body.className = 'running'
    document.getElementById('hud').hidden = canvas.hidden = false
    const scene = createScene(canvas, 1),
      game = match(74, 4, true, 'JUMPS', { mode: 'classic', difficulty: 'standard' }),
      p = game.state.players[0]
    dressLocal(game, 'riya')
    const powers = ['magnet', 'shield', 'surge', 'spring']
    for (const [i, actor] of game.state.players.entries()) {
      actor.gear = { outfit: i + 1, hat: i + 1, trail: i + 1 }
      actor.power = powers[i]
    }
    document.getElementById('free').textContent = '04 FREE'
    document.getElementById('tokens').textContent = '03'
    document.getElementById('badges').innerHTML = ['A', 'B', 'C', 'D']
      .map((id) => '<span class="badge">' + id + '</span>')
      .join('')
    const lanes = [1, 2, 1, 0],
      samples = [],
      mem = []
    const raf = () => new Promise(requestAnimationFrame)
    // As in the client, preload before starting the gameplay clock.
    scene.render(game, p, 0, performance.now())
    await raf()
    const initialWidth = canvas.width
    const start = await raf()
    let last = start,
      draws = 0,
      peak = 0,
      second = -1
    for (;;) {
      const now = await raf(),
        elapsed = (now - start) / 1000,
        t = elapsed * 20
      if (elapsed >= 120) break
      // Loop all visual states independently of capture, using the real course and renderer.
      const phase = Math.floor(elapsed / 3)
      game.state.tick = t
      for (let i = 0; i < game.state.players.length; i++) game.state.players[i].progress = t
      p.lane = lanes[phase % 4]
      p.power = powers[Math.floor(elapsed / 6) % 4]
      soundtrack(
        p.power === 'surge' || (elapsed >= 30 && elapsed < 38) || elapsed >= 80 ? 'chase' : 'run',
      )
      p.until = elapsed >= 30 && elapsed < 38 ? 760 : 0
      p.hits = Number(elapsed >= 30)
      p.tokens = Math.floor(elapsed / 4)
      p.jump = phase % 3 === 1 ? phase * 60 : -99
      p.slide = phase % 3 === 2 ? phase * 60 : -99
      while (game.track.rows[game.state.next]?.tick < t) game.state.next++
      p.next = game.state.next
      if (Math.floor(elapsed) !== second) {
        second = Math.floor(elapsed)
        document.querySelector('time').textContent =
          Math.floor(second / 60) + ':' + String(second % 60).padStart(2, '0')
        document.getElementById('patrol').textContent =
          p.until > t ? 'PATROL CLOSE ' + (38 - second) + 's' : ''
        if (second % 10 === 0)
          mem.push({
            second,
            ...scene.info.memory,
            programs: scene.info.programs.length,
            heapMiB: Math.round((performance.memory.usedJSHeapSize / 1048576) * 10) / 10,
          })
      }
      scene.render(game, p, t, now)
      if (elapsed > 1) {
        samples.push(now - last)
        draws += scene.info.render.calls
        peak = Math.max(peak, scene.info.render.calls)
      }
      last = now
    }
    samples.sort((a, b) => a - b)
    const at = (q) => samples[Math.floor((samples.length - 1) * q)]
    return {
      initialWidth,
      width: canvas.width,
      height: canvas.height,
      frames: samples.length,
      fps: samples.length / 119,
      p95: at(0.95),
      p99: at(0.99),
      maximum: at(1),
      above50ms: samples.filter((n) => n > 50).length,
      calls: draws / samples.length,
      peak,
      mem,
    }
  })
  console.log(JSON.stringify(result))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
