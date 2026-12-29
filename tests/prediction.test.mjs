import test from 'node:test'
import assert from 'node:assert/strict'
import { drag, IntentBuffer } from '../client/input.js'
import { canJump, Motion } from '../client/motion.js'
import { LANE_CENTERS } from '../client/lanes.js'
import { match, move, advanceSurface } from '../client/rules.js'
import { Online } from '../client/net.js'

test('24px turns chain immediately without lifting or repeating straight swipes', () => {
  const touch = { x: 100, y: 100 }
  assert.equal(drag(touch, 77, 100), '')
  assert.equal(drag(touch, 76, 100), 'left')
  assert.equal(drag(touch, 40, 100), '')
  assert.equal(drag(touch, 40, 76), 'up')
  assert.equal(drag(touch, 40, 100), 'down')
  const p = match(7).state.players[0]
  const buffer = new IntentBuffer()
  for (const dir of ['left', 'up']) {
    buffer.push(dir, 1000)
    assert.equal(buffer.fire(p, 20, 1000, true), dir)
    move(p, dir, 20)
  }
  assert.equal(p.lane, 0)
  assert.equal(p.jump, 20)
})

test('leaving a roof grants 90ms of grace, then buffers until touchdown', () => {
  const p = match(9).state.players[0]
  const route = { rows: [] }
  p.roof = 2.4
  p.roofLane = 1
  advanceSurface(p, 20, 20, route, 0)
  advanceSurface(p, 21, 21, route, 0)
  assert.equal(canJump(p, 21.79), true)
  assert.equal(canJump(p, 21.81), false)
  const b = new IntentBuffer()
  b.push('up', 1220)
  for (let tick = 22; tick < 28; tick++) {
    advanceSurface(p, tick, tick, route, 0)
    assert.equal(b.fire(p, tick, 50 * tick), tick === 27 ? 'up' : '')
  }
})

for (const lag of [150, 200, 250]) {
  test('online prediction holds through stale and late ACK poses at ' + lag + ' ms RTT', (t) => {
    let now = 0
    const sent = []
    const original = globalThis.WebSocket
    class Socket {
      readyState = 1
      send(body) {
        sent.push(JSON.parse(body))
      }
      receive(packet) {
        this.onmessage({ data: JSON.stringify(packet) })
      }
      close() {}
    }
    globalThis.WebSocket = Socket
    t.mock.method(performance, 'now', () => now)
    const c = new Online('ws://local.test', {}, () => {})
    t.after(() => {
      c.close()
      globalThis.WebSocket = original
    })
    c.ws.receive({ type: 'seat', index: 1, token: 'b', code: 'x', inMatch: true })
    const { state, track, matchSeed } = match(74, 2)
    const [remote, local] = state.players
    const actor = new Motion(),
      ghost = new Motion()
    let ack = 0
    let top = 0,
      lands = 0,
      prevX = 0,
      prevY = 0,
      prevProgress = 0
    for (now = 0; now <= 2000; now += 10) {
      if (now % 100 === 0) {
        const tick = (state.tick = now / 50)
        for (const p of state.players) p.progress = tick
        if (now === 200) {
          move(remote, 'left', tick)
          move(remote, 'up', tick)
        }
        if (now === 600) remote.coins = local.coins = 12
        while (ack < sent.length && now >= sent[ack].timestamp + lag) {
          const a = sent[ack++]
          local.lastAckSeq = local.seq = a.seq
          // Referee sees a later launch than the local prediction.
          move(local, a.dir, Math.floor((a.timestamp + lag) / 50))
        }
        c.ws.receive({
          type: 'state',
          start: 1000,
          now: 1000 + now,
          state,
          matchSeed,
          track: now ? undefined : track,
        })
      }
      const tick = c.frame(now)
      const p = c.game.state.players[1]
      if (now === 60) c.input('up')
      if (now === 310) c.input('right')
      if (now === 1150) c.input('down')
      const m = actor.update(p, tick, 0.01, 0)
      if (now === 60) assert.ok(m.height > 0)
      if (now === 310) assert.ok(m.x > 0)
      if (now === 1150) assert.ok(m.slide > 0)
      if (now >= 60 && now <= 1000) {
        assert.equal(p.jump, 1)
        if (now <= 500) assert.ok(m.height >= top)
        else assert.ok(m.height <= top)
        top = m.height
      }
      if (m.landed) lands++
      if (now >= 310) assert.equal(p.lane, 2)
      if (now >= 1150) assert.equal(p.slide, 23)
      if (now >= 600) assert.equal(p.coins, 12)
      const { ghosts, ghostTick } = c.prediction
      const g = ghost.update(ghosts[0], ghostTick, 0.01, 0)
      assert.ok(g.x <= prevX && prevX - g.x < 0.31)
      assert.ok(Math.abs(g.height - prevY) < 0.1)
      assert.ok(ghosts[0].progress >= prevProgress)
      prevProgress = ghosts[0].progress
      prevX = g.x
      prevY = g.height
    }
    assert.equal(lands, 1)
    assert.equal(ghost.x, LANE_CENTERS[0])
    assert.equal(actor.x, LANE_CENTERS[2])
    assert.equal(c.pending.length, 0)
    assert.deepEqual(
      sent.map((a) => a.seq),
      [1, 2, 3],
    )
    assert.ok(sent.every((a, i) => a.timestamp >= a.tickTime && (!i || a.tickSeq > sent[i - 1].tickSeq)))
  })
}

test('a rejected train contact reconciles once input is acknowledged, never during pending input', async () => {
  const { Prediction } = await import('../client/prediction.js')
  const game = match(1, 2),
    state = game.state
  state.tick = 122
  state.players[0].progress = 122
  const sim = new Prediction(state, 0, 0)
  const local = {
    ...state.players[0],
    lane: 0,
    bumpAt: 120,
    trainStop: 119,
    trainUntil: 127,
    climb: true,
    roof: 1,
    jump: 119,
  }
  const packet = structuredClone(state)
  sim.receive(packet, local, true)
  assert.equal(packet.players[0].jump, 119)
  assert.equal(packet.players[0].trainUntil, 127)
  sim.receive(state, packet.players[0], false)
  assert.equal(state.players[0].lane, 1)
  assert.equal(state.players[0].trainUntil, -1)
  assert.equal(state.players[0].roof, 0)
  assert.equal(sim.progress, 122)
})
