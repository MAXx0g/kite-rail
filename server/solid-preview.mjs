import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const errors = []
const open = async (offline) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, offline })
  page.on('pageerror', (e) => {
    console.log(e.message)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  return page
}
try {
  const page = await open(false)
  // Instrument the existing batches without modifying production JavaScript.
  await page.route('**/main.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.route('**/obstacles.js', async (r) => {
    const response = await r.fetch()
    const body = (await response.text())
      .replace(
        'base.makeRotationY(turn)',
        'window.visibleParts.push({kind,z,entityBackZ});base.makeRotationY(turn)',
      )
      .replace(
        'o.visible = o.count > 0',
        'if(o.frustumCulled||o.count>o.instanceMatrix.count)throw Error("Invalid pool");o.visible = o.count > 0',
      )
    await r.fulfill({ response, body })
  })
  await page.route('**/scene.js', async (r) => {
    const response = await r.fetch()
    const body = (await response.text()).replace(
      'camera.updateProjectionMatrix()\n    hazards(route',
      'window.actor={x:hero.root.position.x,y:hero.root.position.y,z:d,fov:camera.fov};camera.updateProjectionMatrix()\n    hazards(route',
    )
    await r.fulfill({ response, body })
  })
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8080')
  const shot = async (p, name) =>
    p.screenshot({ path: '../test-output/solid-' + name + '.png', scale: 'css' })
  await page.evaluate(async () => {
    window.visibleParts = []
    const { createScene } = await import('./scene.js'),
      { match, step, move } = await import('./rules.js'),
      { collect } = await import('./powers.js'),
      { distance } = await import('./course.js'),
      { dressLocal } = await import('./roster.js')
    const canvas = document.getElementById('world')
    document.body.replaceChildren(canvas)
    canvas.hidden = false
    const world = createScene(canvas, 2)
    let time = 100000
    window.setup = (lane = 1, boost = true, pattern = 'w.w') => {
      const g = match(37, 1, false, 'JUMPS', { mode: 'free', difficulty: 'pro' })
      dressLocal(g, 'riya')
      g.track.generator = null
      const t = 40000,
        z = distance(t, g.track)
      const row = {
        tick: t,
        z,
        pattern,
        variant: 'roof',
        ramp: 1,
        token: 1,
        items: [
          { kind: 'coin', tick: t, lane: 2, y: 1, z },
          { kind: 'spring', tick: t, lane: 0, y: 1, z },
        ],
      }
      const p = g.state.players[0]
      g.track.rows = [row]
      g.state.tick = p.progress = t - 8
      p.lane = lane
      if (boost) collect(p, 'surge', t - 20)
      window.advance = (dir) => {
        if (dir) move(p, dir, g.state.tick)
        step(g)
        window.visibleParts = []
        world.render(g, p, g.state.tick, (time += 55))
        return {
          ...window.actor,
          z: window.actor.z - z,
          hit: p.hits,
          lane: p.lane,
          roof: p.roof,
          parts: visibleParts.map((i) => i.kind),
        }
      }
      window.back = (offset, kind) => {
        const pattern = kind === 'split' ? 'c.b' : kind === 'roof' ? 'w.w' : 'cbt'
        const clone = {
          ...row,
          pattern,
          variant: kind,
          z: z - offset,
          items: row.items.map((item) => ({ ...item, z: z - offset })),
        }
        g.track.rows = [
          clone,
          { z: z - 2, pattern: '...', items: [], token: 0 },
          { z: z - 1, pattern: '...', items: [], token: 0 },
        ]
        g.state.next = p.next = 3
        p.progress = g.state.tick = t
        window.visibleParts = []
        world.render(g, p, t, (time += 55))
        return visibleParts.map((i) => i.kind)
      }
    }
    setup()
  })
  const run = (dir) => page.evaluate((dir) => advance(dir), dir)
  let frame
  do {
    frame = await run()
  } while (frame.z < 0)
  assert.equal(frame.y, 2.4)
  await shot(page, 'boost-roof')
  do {
    frame = await run()
  } while (frame.z < 5)
  assert.equal(frame.y, 2.4)
  assert.ok(
    frame.parts.includes('roof') &&
      frame.parts.includes('wagon') &&
      frame.parts.includes('coin') &&
      frame.parts.includes('spring'),
  )
  await shot(page, 'coach-two')
  frame = await run('up')
  assert.ok(frame.y > 2.4)
  const verify = await page.evaluate(() => {
    setup()
    const near = back(20, 'regular'),
      gate = back(20, 'split'),
      car = back(35, 'roof'),
      old = back(45, 'roof')
    return { near, gate, car, old }
  })
  for (const kind of ['c', 'b', 't', 'kite', 'coin', 'spring'])
    assert.ok(verify.near.includes(kind), kind)
  assert.ok(verify.gate.includes('gate'))
  assert.ok(verify.car.includes('roof') && verify.car.includes('wagon'))
  assert.ok(!verify.old.includes('roof') && !verify.old.includes('wagon'))
  for (const lane of [0, 2]) {
    await page.evaluate((l) => setup(l, false), lane)
    for (let i = 0; i < 10; i++) frame = await run()
    assert.equal(frame.hit, 1)
    assert.ok(frame.z <= -0.32)
    await page.evaluate((l) => setup(l, false, '...'), lane)
    for (let i = 0; i < 8; i++) frame = await run()
    frame = await run(lane === 0 ? 'right' : 'left')
    assert.equal(frame.lane, lane)
    assert.equal(frame.hit, 1)
    frame = await run()
    assert.ok(Math.abs(frame.x) > 1.42)
  }
  await shot(page, 'side')
  await page.close()
  console.log(
    'Ultra terminal speed + Surge, retained meshes, pool bounds, Coach 2, front and both side contacts passed.',
  )
  const f = await open(true)
  const offlineURL = new URL('../KITE-RAIL.html', import.meta.url).href
  for (const type of ['roof', 'front', 'side']) {
    await f.goto(offlineURL)
    await f.locator('#cover').waitFor({ state: 'hidden', timeout: 90000 })
    await f.evaluate(async () => {
      const rng = crypto.getRandomValues.bind(crypto)
      crypto.getRandomValues = (a) => (a instanceof Uint32Array && a.length === 1 ? a.fill(36) : rng(a))
      const raf = window.requestAnimationFrame.bind(window)
      const frames = []
      window.requestAnimationFrame = (cb) => frames.push(cb)
      await new Promise((resolve) => raf(() => raf(resolve)))
      const start = performance.now()
      let now = start
      performance.now = () => now
      document.querySelector('#bot').click()
      window.tickAt = (t) => {
        now = start + 3000 + t * 50 + 0.01
        for (const fn of frames.splice(0)) fn(now)
      }
      tickAt(0)
      tickAt(35)
    })
    const advanceTo = (t) => f.evaluate((t) => window.tickAt(t), t)
    if (type !== 'roof') await f.keyboard.press(type === 'front' ? 'ArrowLeft' : 'ArrowRight')
    for (const tick of [40, 55, 68, 74, 79, 80, 81, 82]) await advanceTo(tick)
    if (type === 'side') await f.keyboard.press('ArrowLeft')
    for (const tick of [83, 84, 85, 86, 87]) await advanceTo(tick)
    const info = await f.evaluate(() => ({
      warning: document.querySelector('#badges button').classList.contains('warn'),
      time: document.querySelector('time').textContent,
    }))
    assert.equal(info.time, '00:04')
    assert.equal(info.warning, type !== 'roof', type)
    await shot(f, 'offline-' + type)
    if (type === 'roof') {
      await f.keyboard.press('ArrowUp')
      await advanceTo(90)
      await shot(f, 'offline-jump')
    }
  }
  assert.deepEqual(errors, [])
  console.log('Standalone file:// seeded ramp, jump, side bump, front stop, no Chrome errors.')
} finally {
  await browser.close()
}
