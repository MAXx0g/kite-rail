import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { VERSION, routes } from '../client/course.js'
const base = process.env.BASE_URL || 'http://127.0.0.1:8080'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const sockets = [],
  errors = []
let evade = true,
  latest
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 740 }, hasTouch: true })
  p.setDefaultTimeout(50000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 250))
  })
  await p.addInitScript(() => {
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args)
        window.connectionUnderTest = this
      }
    }
  })
  await p.goto(base)
  await p.waitForFunction(() => document.getElementById('connection').textContent.includes('ONLINE'))
  const code = await p.locator('#code').textContent()
  const shot = async (name) => p.screenshot({ path: '../test-output/' + name + '.png' })
  for (const runnerId of ['dev', 'aarav', 'zoya']) {
    const w = new WebSocket(base.replace(/^http/, 'ws'))
    sockets.push(w)
    await new Promise((resolve, reject) => {
      let index,
        track,
        seq = 0
      w.on('open', () => w.send(JSON.stringify({ type: 'join', code, runnerId, version: VERSION })))
      w.on('error', reject)
      w.on('message', (raw) => {
        const m = JSON.parse(raw)
        if (m.type === 'error') reject(new Error(m.message))
        if (m.type === 'seat') {
          index = m.index
          resolve()
        }
        if (m.type !== 'state' || !evade || m.state.over) return
        latest = m.state
        if (m.track) {
          track = routes(m.track, m.state.players)[index]
          seq = 0
        }
        const { tick, players } = m.state
        const r = track.rows[players[index].next]
        if (!r || players[index].out) return
        const lane = players[index].lane,
          delta = (r.tick - players[index].progress) / (players[index].rate || 1)
        let dir
        if (delta >= 10 && delta <= 20 && lane !== r.token && tick >= players[index].moveAt)
          dir = lane < r.token ? 'right' : 'left'
        if (delta >= 7 && delta < 10) dir = { c: 'up', b: 'down' }[r.pattern[lane]]
        if (dir) w.send(JSON.stringify({ type: 'input', seq: ++seq, estTick: tick, dir }))
      })
    })
  }
  const peersReady = () =>
    sockets.forEach((w) => w.send(JSON.stringify({ type: 'ready', loaded: true })))
  await p.getByText('FRIEND', { exact: true }).nth(2).waitFor()
  assert.deepEqual(await p.locator('#seats b').allTextContents(), ['Riya', 'Dev', 'Aarav', 'Zoya'])
  await p.locator('#bot').tap()
  await p.waitForFunction(() => document.getElementById('cta').textContent.includes('1/4'))
  await shot('ready')
  peersReady()
  await p.waitForFunction(() => document.querySelector('time').textContent === '00:01')
  async function checkTags(expected) {
    const tags = await p.locator('.rivalTags span:visible').allTextContents()
    console.log(
      'At tick',
      latest.tick,
      'survivors',
      latest.players.filter((q) => !q.out).map((q) => q.id),
      'tags',
      tags,
    )
    assert.deepEqual(errors, [])
    assert.deepEqual(tags, expected)
  }
  await checkTags(['B · Dev', 'C · Aarav', 'D · Zoya'])
  await shot('online-rivals')
  await p.evaluate(() => {
    window.firstSocket = window.connectionUnderTest
    window.firstSocket.close()
  })
  await p.waitForFunction(
    () =>
      window.firstSocket !== window.connectionUnderTest &&
      window.connectionUnderTest.readyState === 1 &&
      document.getElementById('lost').hidden,
  )
  await p.locator('#watch').waitFor()
  const before = await p.locator('#watching').textContent()
  assert.match(before, /Dev/)
  await checkTags(['C · Aarav', 'D · Zoya'])
  await p.locator('#switch').tap()
  assert.match(await p.locator('#watching').textContent(), /Aarav/)
  await p.locator('.rivalTags').getByText('B · Dev', { exact: true }).waitFor()
  await checkTags(['B · Dev', 'D · Zoya'])
  for (const [width, height] of [
    [430, 932],
    [412, 915],
    [390, 844],
    [375, 812],
    [360, 640],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(300)
    assert.ok(
      await p.evaluate(() =>
        [...document.querySelectorAll('#hud button')].every((b) => {
          const r = b.getBoundingClientRect()
          return (
            r.width >= 48 &&
            r.height >= 48 &&
            r.left >= 0 &&
            r.right <= innerWidth &&
            (b.closest('#watch')
              ? r.top >= innerHeight * 0.85 && r.bottom <= innerHeight
              : r.bottom <= innerHeight * 0.45)
          )
        }),
      ),
    )
  }
  await shot('broadcast')
  await p.locator('#results').tap()
  assert.equal(await p.locator('#live .timeline').count(), 4)
  await p.getByText('Back to race', { exact: true }).tap()
  evade = false
  await p.locator('#rematch').waitFor()
  await p.waitForTimeout(330)
  await shot('podium')
  assert.equal(await p.locator('.timeline').count(), 4)
  assert.match(await p.locator('#rematch').textContent(), /0\/4/)
  await p.locator('#rematch').tap()
  await p.waitForFunction(() => document.getElementById('rematch')?.textContent.includes('1/4'))
  peersReady()
  await p.locator('#panel').waitFor({ state: 'hidden' })
  await p.locator('#pauseBtn').tap()
  await p.locator('#panel').getByText('Leave room', { exact: true }).tap()
  await p.locator('#home').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Four seats, Ready, live reconnect, spectator switching, timeline, same-room rematch and exit passed.',
  )
} finally {
  for (const w of sockets) w.close()
  await browser.close()
}
