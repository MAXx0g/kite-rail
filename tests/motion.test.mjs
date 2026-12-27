import test from 'node:test'
import assert from 'node:assert/strict'
import { Motion, nearMiss } from '../client/motion.js'
import { match, move } from '../client/rules.js'
import { Local } from '../client/net.js'
import { IntentBuffer, direction } from '../client/input.js'
import { runners } from '../client/roster.js'
test('left and right crossovers settle without changing authoritative lane coordinates', () => {
  const p = match(1).state.players[0],
    m = new Motion()
  const draw = (t) => m.update(p, t, 0.05, t * 0.6)
  assert.equal(draw(-10).state, 'ready')
  assert.equal(draw(0).state, 'sprint')
  move(p, 'left', 1)
  assert.equal(draw(1).state, 'left')
  assert.ok(draw(3).bank > 0)
  for (let i = 4; i < 14; i++) draw(i)
  assert.ok(Math.abs(m.x + 2.4) < 0.01)
  move(p, 'right', 14)
  assert.equal(draw(14).state, 'right')
  assert.ok(draw(16).bank < 0)
  assert.equal(p.lane, 1)
  assert.equal(nearMiss({ tick: 16, pattern: 'c..' }, p, m), -1)
})
test('jump, midair twist, fastFall, slide, landing and recovery', () => {
  const p = match(2).state.players[0],
    m = new Motion()
  const draw = (t) => m.update(p, t, 0.05, t)
  draw(0)
  move(p, 'up', 1)
  assert.equal(draw(2).state, 'jump')
  move(p, 'right', 5)
  draw(5)
  draw(6)
  assert.ok(m.airborne && m.bank < 0)
  assert.equal(m.foot, 0)
  move(p, 'down', 7)
  assert.equal(draw(7).state, 'fastFall')
  draw(8)
  draw(9)
  assert.ok(draw(10).landed && m.slam)
  for (let i = 11; i < 19; i++) draw(i)
  assert.equal(m.state, 'slide')
  assert.equal(m.foot, 0)
  for (let i = 19; i < 32; i++) draw(i)
  assert.equal(m.state, 'sprint')
  move(p, 'down', 35)
  assert.equal(draw(36).state, 'slide')
  move(p, 'up', 55)
  draw(56)
  assert.equal(draw(73).state, 'landing')
  p.hits++
  assert.equal(draw(74).state, 'stumble')
  p.out = true
  assert.equal(draw(75).state, 'captured')
  p.out = false
  p.rank = 1
  assert.equal(draw(76).state, 'victory')
})
test('24px dominant axis and 180ms buffered dispatch at first legal tick', () => {
  assert.equal(direction(23, 5), '')
  assert.equal(direction(25, 24), '')
  assert.equal(direction(25, 24, true), 'right')
  assert.equal(direction(-26, 4), 'left')
  assert.equal(direction(3, -29), 'up')
  const b = new IntentBuffer(),
    p = match(9).state.players[0]
  move(p, 'up', 0)
  b.push('up', 760)
  assert.equal(b.fire(p, 17, 850), '')
  assert.equal(b.fire(p, 18, 900), 'up')
  p.moveAt = 22
  b.push('left', 930)
  assert.equal(b.fire(p, 20, 1000), '')
  assert.equal(b.fire(p, 22, 1100), 'left')
  b.push('down', 1120)
  assert.equal(b.fire(p, 22, 1130), '')
  assert.equal(b.fire(p, 23, 1150), 'down')
  b.push('right', 1200)
  assert.equal(b.fire(p, 28, 1381), '')
})
test('all cosmetics leave rules and bot identities independent', () => {
  for (const r of runners) {
    const game = new Local('bot', true, r.id).game
    const ids = game.state.players.map((p) => p.runnerId)
    assert.equal(ids[0], r.id)
    assert.equal(new Set(ids).size, 4)
    const orig = match(game.track.seed, 4, true)
    assert.deepEqual(game.track, orig.track)
    assert.equal(game.rng(), orig.rng())
  }
  const solo = new Local('solo', false).game
  assert.deepEqual(
    solo.track.rows.filter((r) => r.tick < 300).map((r) => r.pattern),
    ['.c.', 'bbb', '.w.'],
  )
})
