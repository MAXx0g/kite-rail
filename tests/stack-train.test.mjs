import test from 'node:test'
import assert from 'node:assert/strict'
import { match, move, step } from '../client/rules.js'
import { distance } from '../client/course.js'
import { active, collect, durations, updatePower } from '../client/powers.js'
import { deckTopY, trains, stepTolerance, trainPart } from '../client/train.js'
import { livePose } from '../client/motion.js'

test('one pass collects all four, with independent expiry and refresh', () => {
  const game = match(24, 1),
    p = game.state.players[0]
  game.state.tick = 0
  game.track.rows = [
    {
      tick: 5,
      pattern: '...',
      items: [
        ...Object.keys(durations).map((kind) => ({ tick: 1, kind, lane: 1 })),
        { tick: 1, kind: 'coin', lane: 2 },
      ],
    },
  ]
  step(game)
  assert.equal(p.powerMask, 15)
  assert.equal(p.coins, 1)
  move(p, 'up', 1)
  step(game)
  assert.ok(p.springJump && p.rate > 1)
  collect(p, 'spring', 80)
  updatePower(p, 101)
  assert.equal(p.rate, 1)
  assert.equal(p.powerMask, 14)
  updatePower(p, 161)
  assert.equal(p.powerMask, 10)
  updatePower(p, 240)
  assert.equal(p.powerMask, 8)
  updatePower(p, 241)
  assert.equal(p.powerMask, 0)
})

test('surge absorbs a hit before shield, shield breaks once without clearing magnet', () => {
  const game = match(4, 1),
    p = game.state.players[0]
  game.track.rows = [1, 2, 3].map((tick) => ({ tick, pattern: 'www' }))
  game.state.tick = 0
  for (const kind of ['surge', 'shield', 'magnet']) collect(p, kind, 0)
  step(game)
  assert.ok(active(p, 'shield'))
  p.powerEnds.surge = 2
  step(game)
  assert.equal(p.shieldBreak, 2)
  assert.equal(p.powerMask, 4)
  step(game)
  assert.equal(p.hits, 1)
})
function trainCase(at, difficulty = 'standard') {
  const game = match(11, 1, false, 'JUMPS', { difficulty })
  const row = {
    tick: at,
    z: distance(at, game.track),
    ramp: 1,
    pattern: 'w.w',
    variant: 'roof',
    token: 1,
  }
  game.track.rows = [row]
  return { game, row, p: game.state.players[0] }
}
for (const difficulty of ['standard', 'hard', 'pro'])
  for (const boost of [false, true]) {
    test('continuous ramp and coupler support ' + difficulty + ' boost=' + boost, () => {
      const { game, row, p } = trainCase(1740, difficulty)
      game.state.tick = p.progress = row.tick - 18
      if (boost) collect(p, 'surge', game.state.tick)
      const touched = new Set()
      for (let i = 0; i < 35; i++) {
        step(game)
        const z = distance(p.progress, game.track) - row.z
        const part = trainPart(row, p.lane, z)
        if (!part) continue
        touched.add(part)
        if (part === trains[1].ramp) continue
        assert.equal(livePose(p, game.state.tick).y, deckTopY)
        assert.equal(p.roofFall, 0)
      }
      for (const part of ['ramp', 'first', 'second']) assert.ok(touched.has(trains[1][part]))
      assert.equal(p.hits, 0)
    })
  }
for (const allowed of [true, false]) {
  test(
    'second coach entry ' + (allowed ? 'within step tolerance lands' : 'below tolerance hits once'),
    () => {
      const { game, row, p } = trainCase(300)
      let at = 300
      while (distance(at + 1, game.track) < row.z + trains[1].second.minZ) at++
      game.state.tick = p.progress = at
      p.next = game.state.next = 1
      p.roof = deckTopY - stepTolerance - (allowed ? 0 : 0.01)
      step(game)
      if (allowed) assert.equal(p.roof, deckTopY)
      else assert.equal(p.hitCause, 'Hit freight coach')
      for (let i = 0; i < 5; i++) step(game)
      assert.equal(p.hits, allowed ? 0 : 1)
    },
  )
}
