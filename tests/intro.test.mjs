import test from 'node:test'
import assert from 'node:assert/strict'
import { intro, stridePhase, canSteer } from '../client/intro.js'
import { Local } from '../client/net.js'
test('cinematic holds the lobby, pivots, settles and hands off exactly on the referee tick', () => {
  const a = intro(-60)
  assert.equal(a.fade + a.hud + a.orbit + a.turn + a.travel, 0)
  assert.equal(intro(-46).flinch > 0.9, true)
  assert.equal(intro(-37).orbit, 0)
  assert.ok(Math.abs(intro(-23).orbit - 0.5) < 1e-9)
  assert.equal(intro(-9).orbit, 1)
  for (let t = -60; t < 0; t += 0.25) {
    assert.equal(canSteer(t), false)
    const step = intro(t + 0.25).travel - intro(t).travel
    assert.ok(step >= 0 && step < 0.01251)
  }
  assert.equal(intro(-9.6 + 1e-9).hud, 0)
  const end = intro(0)
  assert.ok(canSteer(0) && end.live && end.hud === 1 && end.run === 1 && end.turn === 1)
  assert.ok(Math.abs(stridePhase(-0.0001, (intro(-0.0001).travel - end.travel) * 18)) < 0.001)
  for (const kind of ['bot', 'free', 'trial', 'rush', 'solo']) {
    const client = new Local(kind, false, 'riya', 'standard')
    client.frame(client.start - 1)
    assert.equal(client.game.state.tick, -1)
    client.frame(client.start)
    assert.equal(client.game.state.tick, 0)
    assert.equal(client.game.state.meters, 0)
    client.input('left')
    assert.equal(client.game.state.players[0].lane, 0)
  }
})
