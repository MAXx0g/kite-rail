import test from 'node:test'
import assert from 'node:assert/strict'
import { livePose, Motion } from '../client/motion.js'
import { stridePhase } from '../client/intro.js'
import { match, move, step } from '../client/rules.js'
import { IntentBuffer } from '../client/input.js'

const athlete = { lane: 1, jump: 0, slide: -99, hits: 0, out: false, hitTick: -1, until: 0, moveAt: 0 }
test('entering a train lane does not double the height of a ground spring jump', () => {
  const g = match(1, 1)
  const row = g.track.rows.find((r) => r.ramp != null && r.pattern.includes('w'))
  const p = g.state.players[0],
    motion = new Motion()
  g.track.rows = [row]
  g.state.tick = row.tick - 11
  p.lane = row.pattern.indexOf('w')
  p.power = 'spring'
  p.powerUntil = row.tick + 100
  move(p, 'up', g.state.tick)
  let peak = 0,
    roof = 0
  for (let i = 0; i < 36; i++) {
    step(g)
    const pose = motion.update(p, g.state.tick, 0.05, 1)
    peak = Math.max(peak, pose.height + p.roof)
    roof = Math.max(roof, p.roof)
    assert.ok(Math.abs(livePose(p, g.state.tick).y - pose.height - p.roof) < 0.001)
  }
  assert.equal(peak, 3.6)
  assert.equal(roof, 2.4)
  assert.equal(p.hits, 0)
})
test('roof launch retains its altitude after leaving the train', () => {
  const p = match(1, 1).state.players[0]
  p.roof = 2.4
  move(p, 'up', 2)
  p.roof = 0
  const motion = new Motion()
  assert.ok(Math.abs(motion.update(p, 11, 0.05, 1).height - 4.22) < 0.001)
  assert.ok(Math.abs(livePose(p, 20).y - 2.4) < 0.001)
  assert.equal(livePose(p, 28).y, 0)
})
test('a late spring re-jump stays buffered until tick 24 unless the runner dives', () => {
  const p = { ...athlete, springJump: true },
    input = new IntentBuffer()
  move(p, 'up', 18)
  assert.equal(p.jump, 0)
  input.push('up', 1050)
  assert.equal(input.fire(p, 21, 1050), '')
  assert.equal(input.fire(p, 24, 1200), 'up')
  move(p, 'down', 22)
  move(p, 'up', 23)
  assert.equal(p.jump, 23)
})
test('stride follows metres travelled, not the presentation timer', () => {
  assert.equal(stridePhase(32, 80), stridePhase(320, 80))
  assert.ok(stridePhase(10, 40) > stridePhase(10, 20))
})
test('spring jump has full 24 tick arc and matches the wire pose', () => {
  const m = new Motion(),
    p = { ...athlete, springJump: true }
  for (let i = 0; i <= 24; i++) {
    m.update(p, i, 0.05, 0)
    assert.ok(Math.abs(m.height - livePose(p, i).y) < 0.001)
    if (i === 12) assert.equal(m.height, 3.6)
    if (i === 24) assert.equal(m.height, 0)
  }
})
test('lateral spring settles without overshooting the target rail', () => {
  const m = new Motion(),
    p = { ...athlete, jump: -99 }
  m.update(p, 0, 0.05, 0)
  p.lane = 2
  for (let i = 1; i < 18; i++) assert.ok(m.update(p, i, 0.02, 0).x <= 2.4)
  assert.ok(m.x > 2.39)
})
