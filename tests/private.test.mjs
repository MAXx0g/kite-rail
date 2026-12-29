import test from 'node:test'
import assert from 'node:assert/strict'
import { match, step } from '../client/rules.js'
import { course, validate } from '../client/course.js'
import { livePose, Motion } from '../client/motion.js'

test('observer poses follow the same vault, slide, chase and capture clock as the renderer', () => {
  const player = match(18).state.players[3]
  player.jump = 20
  const motion = new Motion()
  for (let tick = 20; tick <= 38; tick++) {
    const pose = livePose(player, tick)
    const height = motion.update(player, tick, 0.05, 0).height
    assert.ok(Math.abs(pose.y - height) < 0.001)
    assert.equal(pose.animState, tick === 38 ? 'run' : 'jump')
  }
  player.slide = 40
  assert.equal(livePose(player, 55).animState, 'slide')
  player.hitTick = 60
  player.until = 220
  assert.equal(livePose(player, 60).animState, 'stumble')
  assert.equal(livePose(player, 60).warnTimer, 8)
  assert.equal(livePose(player, 80).warnTimer, 7)
  player.out = true
  assert.deepEqual(livePose(player, 90), { y: 0, animState: 'caught', warnTimer: 0, alive: false })
})

test('private routes reproduce from the broadcast seeds, with a common vote and pace', () => {
  for (const difficulty of ['standard', 'hard', 'pro'])
    for (const mode of ['rush', 'classic'])
      for (let seed = 0; seed < 24; seed++) {
        const g = match(seed, 4, true, 'JUMPS', { mode, difficulty })
        assert.equal(g.matchSeed, seed)
        assert.equal(new Set(g.tracks.map((t) => JSON.stringify(t.rows))).size, 4)
        for (const [i, t] of g.tracks.entries()) {
          assert.ok(validate(t))
          assert.deepEqual(t, course(g.state.players[i].seatSeed, true, 'JUMPS', { mode, difficulty }))
          assert.deepEqual(t.speedCurve, g.track.speedCurve)
        }
        if (mode === 'classic') {
          while (g.state.tick < 0) step(g)
          for (const p of g.state.players) {
            assert.equal(p.lane, 1)
            p.lane = 2
          }
          while (g.state.tick < 760 && !g.state.over) {
            for (const p of g.state.players) p.until = 0
            step(g)
          }
          for (const t of g.tracks)
            assert.deepEqual(
              t.rows.filter((r) => r.slot).map((r) => r.pattern),
              ['bbb', 'bbb'],
            )
        }
      }
})
test('each seat collides and collects only on its own rows at its own ticks', () => {
  const g = match(42)
  assert.ok(g.tracks)
  for (const [i, t] of g.tracks.entries())
    t.rows = [{ tick: i + 1, z: i + 1, pattern: i % 2 ? '...' : '.w.', token: 1 }]
  g.state.tick = 0
  for (let i = 0; i < 4; i++) {
    step(g)
    for (const [j, p] of g.state.players.entries()) {
      assert.equal(p.hits, Number(j <= i && j % 2 === 0))
      assert.equal(p.tokens, Number(j <= i && j % 2 === 1))
    }
  }
})
test('bots plan different actions against simultaneous private hazards', () => {
  const g = match(14, 4, false, 'JUMPS', { difficulty: 'pro' })
  assert.ok(g.tracks)
  for (const [i, t] of g.tracks.entries())
    t.rows = [{ tick: 80, z: 64, pattern: ['...', 'ccc', 'bbb', '.t.'][i], token: i === 3 ? 0 : 1 }]
  while (g.state.tick < 80) step(g, true)
  const [a, b, c, d] = g.state.players
  assert.ok(b.jump > 0 && c.slide > 0 && d.lane !== 1)
  assert.deepEqual([a.hits, b.hits, c.hits, d.hits], [0, 0, 0, 0])
})
