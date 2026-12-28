// Exercise the real Socket.IO client, referee, swipe listeners and Three.js pose.
// Delay each direction independently. Keep all probes out of shipping code.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 3,
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error' || e.type() === 'warning') errors.push(e.text().slice(0, 300))
  })
  await page.addInitScript(() => localStorage.setItem('kr.graphics', 'Ultra'))
  await page.route('**/main.js', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body:
        (await response.text()) +
        `
      window.session = () => client
      window.startRoom = () => {
        client.send({type:'configure',mode:'classic',fillBots:true,capacity:4})
        ready()
      }`,
    })
  })
  await page.route('**/scene.js', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace(
        'motion.update(p, tick, dt, phase, reset)',
        `motion.update(p, tick, dt, phase, reset)
      if(tick>=0) (window.poses ??= []).push({tick, x: motion.x, height: motion.height,
        slide: motion.slide, landed: motion.landed, jump: p.jump, ack: p.lastAckSeq})`,
      ),
    })
  })
  const delays = [150, 200, 250]
  let sent = 0,
    received = 0
  await page.routeWebSocket(/socket\.io/, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((packet) => {
      if (String(packet).includes('"type":"input"'))
        setTimeout(() => server.send(packet), delays[sent++ % 3])
      else server.send(packet)
    })
    server.onMessage((packet) => {
      if (String(packet).includes('"type":"state"'))
        setTimeout(() => socket.send(packet), delays[received++ % 3])
      else socket.send(packet)
    })
  })
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8080')
  await page.waitForFunction(() => window.session?.()?.token && document.getElementById('cover').hidden)
  await page.evaluate(() => window.startRoom())
  await page.waitForFunction(() => window.poses?.length >= 2)
  const swipe = async (first) =>
    page.evaluate((first) => {
      const game = window.session().game
      const target = document.getElementById('world')
      const emit = (name, x, y) =>
        target.dispatchEvent(
          new PointerEvent(name, {
            bubbles: true,
            isPrimary: true,
            pointerType: 'touch',
            pointerId: 7,
            clientX: x,
            clientY: y,
          }),
        )
      const index = window.poses.length
      if (first) {
        emit('pointerdown', 200, 430)
        emit('pointermove', 176, 430)
        emit('pointermove', 176, 406)
      } else emit('pointermove', 176, 430)
      const { lane, jump, slide, lastAckSeq } = game.state.players[0]
      return { index, lane, jump, slide, lastAckSeq }
    }, first)
  const start = await swipe(true)
  assert.equal(start.lane, 0)
  assert.ok(start.jump >= 0 && start.lastAckSeq === 0)
  await page.waitForFunction(() => window.poses.some((p) => p.landed))
  const dive = await swipe(false)
  assert.ok(dive.slide >= 0)
  await page.waitForFunction(() => window.poses.at(-1).ack === 3, null, { timeout: 5000 })
  const { poses, width } = await page.evaluate(() => ({
    poses: window.poses,
    width: document.getElementById('world').width,
  }))
  const arc = poses.slice(start.index, dive.index)
  assert.ok(arc[0].x < 0 && arc[0].jump === start.jump)
  assert.ok(poses[dive.index].slide > 0)
  assert.ok(arc.some((p) => p.ack < 2 && p.height > 0))
  assert.ok(arc.every((p) => p.jump === start.jump))
  assert.equal(arc.filter((p) => p.landed).length, 1)
  assert.ok(Math.abs(arc.at(-1).x + 2.4) < 1e-5)
  const peak = Math.max(...arc.map((p) => p.height))
  const apex = arc.findIndex((p) => p.height === peak)
  for (let i = 1; i < arc.length; i++) {
    assert.ok(i <= apex ? arc[i].height >= arc[i - 1].height : arc[i].height <= arc[i - 1].height)
  }
  assert.ok(peak > 1.6)
  assert.ok(width <= 540 && width >= 360)
  assert.equal(sent, 3)
  assert.deepEqual(errors, [])
  await page.screenshot({ path: '../test-output/lag-online.png' })
  console.log({
    delaysPerDirectionMs: delays,
    sent,
    received,
    firstFrame: true,
    arcFrames: arc.length,
    peak,
    landings: 1,
    width,
    errors,
  })
} finally {
  await browser.close()
}
