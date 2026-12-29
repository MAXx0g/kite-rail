import test from 'node:test'
import assert from 'node:assert/strict'
import { match, step, move } from '../client/rules.js'
import { trains, overlaps, runnerRadius, contactPart } from '../client/train.js'
import { collect, active } from '../client/powers.js'
import { distance } from '../client/course.js'
import { clearance } from '../client/motion.js'
import { Prediction } from '../client/prediction.js'
import { LANE_CENTERS } from '../client/lanes.js'

function fixture(offset, lane, pattern = 'w.w', at = 300) {
  const game = match(37, 1, false, 'JUMPS', { mode: 'free', difficulty: 'pro' })
  const row = { tick: at, z: distance(at, game.track), variant: 'roof', ramp: 1, pattern, token: 1 }
  game.track.rows = [row]
  game.track.generator = null
  const p = game.state.players[0]
  p.lane = lane
  game.state.tick = p.progress = at + offset
  p.next = game.state.next = offset >= 0 ? 1 : 0
  const z = () => distance(p.progress, game.track) - row.z
  return { game, row, p, z }
}
for (const lane of [0, 2]) {
  const direction = lane === 0 ? 'left' : 'right'
  test('wagon nose blocks and holds until feet clear, lane ' + lane, () => {
    const { game, p, z } = fixture(-4, lane)
    for (let n = 0; n < 24; n++) {
      step(game)
      const part = trains[lane].wagon
      assert.equal(overlaps(part, LANE_CENTERS[lane], p.roof, z(), 1.86), false)
      if (z() >= part.minZ && z() < part.maxZ) assert.equal(p.roof, part.maxY)
    }
    assert.equal(p.hits, 1)
    assert.ok(p.until > game.state.tick)
  })
  test('blocked swipe returns to origin, lane ' + lane, () => {
    const { game, p, row } = fixture(2, 1, lane === 0 ? 'w..' : '..w')
    row.ramp = 2 - lane
    move(p, direction, game.state.tick)
    step(game)
    assert.equal(p.lane, 1)
    assert.equal(p.bumpSide, lane - 1)
    assert.equal(p.hits, 1)
    assert.equal(p.hitCause, 'Hit train side')
    assert.equal(p.roof, 0)
    assert.ok(p.until > game.state.tick)
  })
  test('continuous transfer to adjacent wagon on ' + direction + ' then jump off', () => {
    const { game, p } = fixture(-15, 1)
    for (let i = 0; i < 17; i++) step(game)
    move(p, direction, game.state.tick)
    step(game)
    assert.equal(p.roof, 2.4)
    assert.equal(p.lane, lane)
    assert.equal(p.hits, 0)
    move(p, 'up', game.state.tick)
    for (let i = 0; i < 7; i++) step(game)
    assert.ok(p.roof + clearance(p, game.state.tick) > 2.4)
  })
}
for (const power of ['shield', 'surge']) {
  test(power + ' protects against damage but cannot phase through a coach', () => {
    const { game, p, z } = fixture(-5, 0)
    collect(p, power, game.state.tick)
    for (let i = 0; i < 17; i++) {
      step(game)
      if (p.roof < 2.4) assert.ok(z() < -runnerRadius || z() >= 9.5)
    }
    assert.equal(p.hits, 0)
    assert.equal(active(p, power), power === 'surge')
  })
}
test('both tails block until the entire runner clears the coach', () => {
  const { row } = fixture(0, 1)
  for (const part of [trains[0].wagon, trains[1].second]) {
    assert.equal(contactPart(row, part.lane, part.maxZ + runnerRadius / 2), part)
    assert.equal(contactPart(row, part.lane, part.maxZ + runnerRadius + 0.001), null)
  }
})

test('standalone wagon with no ramp still has a solid front', () => {
  const { game, p, row } = fixture(-4, 0, 'w..')
  delete row.ramp
  for (let i = 0; i < 6; i++) step(game)
  assert.equal(p.hits, 1)
  assert.ok(p.progress < row.tick)
})

test('both coaches reject side entry, second impact captures', () => {
  const { game, p } = fixture(-4, 2, 'w..')
  move(p, 'left', game.state.tick)
  step(game)
  assert.equal(p.lane, 2)
  assert.equal(p.hits, 1)
  while (game.state.tick < 305) step(game)
  move(p, 'left', game.state.tick)
  step(game)
  assert.equal(p.lane, 2)
  assert.ok(p.out)
})
test('swiping off a roof into open space drops with gravity', () => {
  const { game, p } = fixture(-14, 1, 'w..')
  for (let i = 0; i < 14; i++) step(game)
  move(p, 'right', game.state.tick)
  let y = 2.4
  for (let i = 0; i < 8; i++) {
    step(game)
    assert.ok(p.roof <= y && y - p.roof < 0.7)
    y = p.roof
  }
  assert.equal(y, 0)
  assert.equal(p.hits, 0)
})
test('at terminal Pro speed plus Surge both decks support a full crossing and launch', () => {
  const { game, p, z } = fixture(-7, 1, 'w.w', 40000)
  collect(p, 'surge', game.state.tick - 12)
  let first = false,
    second = false
  for (let i = 0; i < 12 && z() < 7; i++) {
    step(game)
    if (z() >= -4 && z() < 11) {
      assert.equal(p.roof, 2.4)
      if (z() < 3) first = true
      if (z() >= 5) second = true
    }
  }
  assert.ok(first && second)
  move(p, 'up', game.state.tick)
  step(game)
  assert.ok(clearance(p, game.state.tick) + p.roof > 2.4)
  assert.equal(p.hits, 0)
})
test('client prediction rejects a lateral entry before the next referee snapshot', () => {
  const { game, p, row } = fixture(1, 1, 'w..')
  row.ramp = 2
  const sim = new Prediction(game.state, 0, 0)
  sim.receive(game.state)
  move(p, 'left', 301)
  sim.frame(game, 302 * 50, 0)
  assert.equal(p.lane, 1)
  assert.equal(p.bumpSide, -1)
  assert.equal(p.hits, 0)
})
test('record only actual collections, even after a lane change', () => {
  const { game, p, row } = fixture(-15, 1, 'w..')
  row.items = [
    { kind: 'coin', tick: 299, lane: 0, y: 1 },
    { kind: 'coin', tick: 299, lane: 1, y: 1 },
    { kind: 'shield', tick: 299, lane: 2, y: 1 },
  ]
  for (let i = 0; i < 15; i++) step(game)
  move(p, 'right', 300)
  step(game)
  assert.equal(p.taken[300], 0x1002)
  assert.equal(p.coins, 1)
})
