// Deterministic draw-count regression guard. Keep wall-clock FPS in the separate
// endurance test since headless Chrome speed depends on the test host.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    deviceScaleFactor: 3,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 300))
  })
  await p.route('**/main.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }))
  await p.goto('http://127.0.0.1:8080')
  const stats = await p.evaluate(async () => {
    const { createScene } = await import('./scene.js'),
      { match } = await import('./rules.js')
    const canvas = document.getElementById('world')
    document.body.replaceChildren(canvas)
    canvas.hidden = false
    const view = createScene(canvas, 1)
    const game = match(37, 4, false, 'SKIES', { difficulty: 'pro', mode: 'rush' })
    const actor = game.state.players[0]
    const state = JSON.stringify(game.state)
    let peak = 0,
      draws = 0,
      n = 0
    const widths = []
    for (const quality of [1, 0, 2, 1]) {
      view.setQuality(quality)
      widths.push(canvas.width)
      for (let i = 0; i < 24; i++) {
        const t = 15 + i * 28
        game.state.next = game.track.rows.findIndex((row) => row.tick > t)
        view.render(game, actor, t, 1000 + t * 50)
        if (quality === 1) {
          const calls = view.info.render.calls
          peak = Math.max(peak, calls)
          draws += calls
          n++
        }
      }
    }
    // Feed real Ultra draws a monotonic 40 FPS interval, then healthy
    // frame times. No quality toggle or simulated WebGL context needed.
    view.setQuality(2)
    const adaptive = [canvas.width]
    let now = 40000
    const simulate = (frames, ms) => {
      for (let i = 0; i < frames; i++) {
        now += ms
        const t = (now - 39000) / 50
        game.state.next = game.track.rows.findIndex((row) => row.tick > t)
        view.render(game, actor, t, now)
      }
      adaptive.push(canvas.width)
    }
    simulate(55, 25)
    simulate(10, 25)
    simulate(285, 16)
    game.state.next = JSON.parse(state).next
    // Exercise the real ghost batches in isolation, including rooms in
    // which all three rivals chose the same high-detail outfit.
    const T = await import('./vendor/three.module.min.js')
    const { rivals } = await import('./rivals.js')
    const { runners } = await import('./roster.js')
    const scene = new T.Scene()
    const camera = new T.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 360)
    camera.position.set(0, 3.44, 5.62)
    const pack = rivals(scene, canvas)
    const tags = canvas.nextElementSibling
    const players = structuredClone(game.state.players)
    const { LANE_CENTERS } = await import('./lanes.js')
    const { SEAT_COLORS } = await import('./roster.js')
    const probe = {
      add(player, position) {
        if (position.x !== LANE_CENTERS[player.lane] || position.y !== 0)
          throw Error('Ghost left its lane or sleeper surface')
      },
    }
    for (let lane = 0; lane < 3; lane++) {
      for (const player of players) player.lane = lane
      for (let seat = 0; seat < 4; seat++) {
        camera.position.x = LANE_CENTERS[seat % 3]
        pack.update(camera, players, seat, 40, 0.05, 10, true, 'On', false, 1, 0.5, probe)
        const colors = scene.children[0].material.uniforms.colors.value
        if (colors.some((color, i) => '#' + color.getHexString() !== SEAT_COLORS[i]))
          throw Error('Ghost palette differs from HUD')
      }
    }
    camera.position.x = 0
    for (const player of players) player.lane = 1
    const pose = (seat, level = 'On', reset = false) =>
      pack.update(camera, players, seat, 40, 0.05, 10, reset, level, false, 1, 0.5)
    for (const profile of runners) {
      for (const p of players) p.runnerId = profile.id
      for (let seat = 0; seat < 4; seat++) {
        pose(seat, 'On', true)
        const visible = [...tags.children]
          .filter((el) => !el.hidden)
          .map((el) => el.textContent[0])
          .join('')
        if (visible !== 'ABCD'.replace(players[seat].id, '')) throw Error('Incorrect ghost POV')
        const draws = scene.children.filter((o) => o.visible)
        if (
          draws.length !== 3 ||
          draws.some(
            (o) =>
              o.castShadow ||
              o.material.depthWrite ||
              !o.material.transparent ||
              o.material.opacity !== 0.34 ||
              !o.count,
          )
        )
          throw Error('Invalid ghost material or batch count')
      }
    }
    players[1].until = 200
    pose(0, 'Subtle', true)
    if (!tags.children[1].classList.contains('pursuit') || scene.children[0].material.opacity >= 0.34)
      throw Error('Missing chase tag or subtle opacity')
    const count = () => scene.children.reduce((n, o) => n + o.count, 0)
    const before = count()
    players[1].out = true
    pose(0)
    if (!tags.children[1].hidden || count() !== before) throw Error('Capture should hide the tag first')
    for (let i = 0; i < 12; i++) pose(0)
    if (count() * 3 !== 2 * before) throw Error('Dissolved runner still submitted')
    pose(0, 'Off')
    if (!tags.hidden || scene.children.some((o) => o.visible))
      throw Error('Ghost visibility setting ignored')
    return {
      widths,
      adaptive,
      mean: draws / n,
      peak,
      unchanged: JSON.stringify(game.state) === state,
      programs: view.info.programs.length,
    }
  })
  console.log('Pro Rush', stats)
  assert.deepEqual(errors, [])
  assert.deepEqual(stats.widths, [526, 429, 585, 526])
  assert.equal(stats.adaptive[0], stats.adaptive[1])
  assert.ok(stats.adaptive[2] >= 390 && stats.adaptive[2] < stats.adaptive[1])
  assert.ok(stats.adaptive[3] > stats.adaptive[2] && stats.adaptive[3] <= 390 * 1.45)
  assert.ok(stats.unchanged)
  assert.ok(stats.mean < 45 && stats.peak < 45, 'Balanced must stay below 45 draw calls')
} finally {
  await browser.close()
}
