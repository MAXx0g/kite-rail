import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.stack)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  // Add test access in Chrome only. Release builds expose no simulation controls.
  await page.route('**/main.js', async (r) => {
    const res = await r.fetch()
    await r.fulfill({
      response: res,
      body:
        (await res.text()) +
        `
window.testReady=()=>!loading
window.preview=()=>{
 cancelAnimationFrame(frame)
 localStart('bot')
 client.game.quickStart=true
 client.frame=()=>client.game.state.tick
 start()
 world.setQuality(2)
 let time=performance.now()
 window.drawRace=(dt=50)=>run(time+=dt)
 return client.game
}
`,
    })
  })
  await page.route('**/scene.js', async (r) => {
    const res = await r.fetch()
    await r.fulfill({
      response: res,
      body: (await res.text()).replace(
        'glints.end()\n    display(scene, camera, quality, night',
        'glints.end(); window.guard={x:cop.root.position.x,y:cop.root.position.y,z:officer,bank:chase.bank,grab,skid,visible:cop.root.visible,knees:cop.legs.map(l=>l.knee.rotation.x)}\n    display(scene, camera, quality, night',
      ),
    })
  })
  await page.goto('http://127.0.0.1:8080')
  await page.waitForFunction(() => window.testReady?.(), null, { timeout: 90000 })
  const shot = async (name) =>
    page.screenshot({ path: '../test-output/check-' + name + '.png', scale: 'css' })
  await page.evaluate(async () => {
    const { collect, powerKinds } = await import('./powers.js')
    const g = (window.game = preview()),
      s = g.state
    s.tick = 120
    s.players.forEach((p, i) => {
      p.progress = 120 - i * 2
      p.lane = [1, 0, 2, 1][i]
      for (const kind of powerKinds) collect(p, kind, 106)
    })
    s.players[0].powerEnds.magnet = 145
    drawRace()
  })
  const badges = page.locator('#badges button')
  assert.equal(await badges.count(), 4)
  assert.equal(await page.locator('#powerHud div:visible').count(), 4)
  assert.equal(await page.locator('#powerHud .expiring').count(), 1)
  assert.equal(await page.locator('#stats time').isVisible(), false)
  const first = await badges.nth(0).boundingBox(),
    second = await badges.nth(1).boundingBox()
  assert.ok(first.y + first.height <= second.y)
  await shot('stack')
  const moved = await page.evaluate(() => {
    const s = game.state
    s.players[1].progress = 125
    s.players[3].out = true
    s.players[3].rank = 4
    s.tick++
    drawRace()
    return document
      .querySelector('#badges')
      .getAnimations({ subtree: true })
      .map((a) => a.transitionProperty)
  })
  assert.ok(moved.includes('transform'))
  await page.waitForTimeout(400)
  assert.equal(await badges.nth(1).locator('em').innerText(), '1')
  assert.equal(await badges.nth(3).locator('em').innerText(), 'OUT')
  assert.ok((await badges.nth(1).boundingBox()).y < (await badges.nth(0).boundingBox()).y)
  await shot('pass')
  const decks = await page.evaluate(async () => {
    const { step } = await import('./rules.js'),
      { distance } = await import('./course.js')
    const g = (window.game = preview()),
      s = g.state,
      p = s.players[0]
    const row = {
      tick: 300,
      z: distance(300, g.track),
      variant: 'roof',
      ramp: 1,
      pattern: 'w.w',
      token: 1,
    }
    g.track.rows = [row]
    s.tick = p.progress = 280
    let deck = []
    window.drive = () => {
      step(g)
      drawRace()
      const z = distance(p.progress, g.track) - row.z
      if (z >= -4 && z < 11) deck.push(p.roof)
      return z
    }
    while (drive() < 5) {}
    return deck
  })
  assert.ok(decks.length > 5 && decks.every((y) => y === 2.4))
  await shot('coach')
  const chase = await page.evaluate(() => {
    const { state: s, track } = game,
      p = s.players[0]
    while (drive() < 15) {}
    track.rows = []
    s.next = p.next = 0
    p.hits = 1
    p.hitTick = s.tick
    p.until = s.tick + 160
    const frames = []
    for (let i = 0; i < 14; i++) {
      if (i === 8) p.lane = 2
      drive()
      frames.push(window.guard)
    }
    return frames
  })
  assert.ok(chase.some((f) => f.visible && f.skid > 0.4))
  assert.ok(chase.some((f) => Math.abs(f.bank) > 0.05))
  assert.ok(chase.at(-1).knees.every((v) => v < 0))
  await shot('chase')
  const pose = await page.evaluate(() => {
    const p = game.state.players[0]
    p.out = true
    p.rank = 4
    p.hits = 2
    p.hitTick = ++game.state.tick
    for (let i = 0; i < 19; i++) drawRace(90)
    return window.guard
  })
  assert.ok(pose.grab > 0.98 && pose.y === 0)
  await shot('grab')
  assert.deepEqual(errors, [])
  console.log(
    'Four rings, expiry, rank swap, OUT, coach decks, skid, banking, knee flex and capture passed. No Chrome errors.',
  )
} finally {
  await browser.close()
}
