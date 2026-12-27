import test from 'node:test'
import assert from 'node:assert/strict'
import { match, move, step } from '../client/rules.js'
import * as course from '../client/course.js'

test('private infinite windows survive 10 minutes, reconnect and simultaneous forfeit', () => {
  const g = match(534, 3, true, 'JUMPS', { mode: 'classic', difficulty: 'pro' })
  const fresh = structuredClone(g.track)
  for (let i = 0; i < 12000 && !g.state.over; i++) {
    for (const p of g.state.players) {
      p.power = 'surge'
      p.powerUntil = 15000
    }
    step(g)
  }
  assert.ok(g.state.tick > 11000 && !g.state.over)
  const tracks = course.routes(fresh, g.state.players)
  course.syncRoutes(tracks, g.state.players)
  for (const [i, t] of g.tracks.entries()) {
    assert.ok(t.rows.length < 145 && t.rows[g.state.players[i].next].tick > g.state.players[i].progress)
    assert.ok(course.validate(t))
    assert.deepEqual(t, tracks[i])
  }
  step(g, false, 6)
  assert.ok(g.state.over && g.state.players[0].rank === 1)
})

test('every route has readable gaps, split gates, ramps, coins, and all four powers', () => {
  for (const difficulty of course.difficulties)
    for (let seed = 0; seed < 24; seed++) {
      const track = course.course(seed, true, 'JUMPS', { mode: 'classic', difficulty })
      assert.ok(track.rows.some((r) => r.ramp != null))
      assert.ok(track.rows.some((r) => r.variant === 'gap'))
      assert.ok(track.rows.some((r) => r.variant === 'split'))
      assert.ok(track.rows.some((r) => r.items?.some((i) => i.kind === 'coin')))
      assert.equal(
        new Set(
          track.rows
            .flatMap((r) => r.items ?? [])
            .filter((i) => i.kind !== 'coin')
            .map((i) => i.kind),
        ).size,
        4,
      )
    }
})
function drill(kind, h = '.w.') {
  const g = match(4, 1, false, 'JUMPS', { mode: 'rush' })
  g.state.tick = 0
  g.track.rows = [
    {
      tick: 10,
      pattern: h,
      token: 0,
      items: [
        { tick: 1, lane: 1, kind, y: 1 },
        { tick: 2, lane: 0, kind: 'coin', y: 1 },
        { tick: 3, lane: 2, kind: 'coin', y: 1 },
      ],
    },
  ]
  step(g)
  const p = g.state.players[0]
  assert.equal(p.power, kind)
  return { g, p }
}
test('surge speeds only the collector, smashes a blocker, and eases out', () => {
  const { g, p } = drill('surge')
  while (!g.state.over && g.state.tick < 90) step(g)
  assert.ok(p.progress > g.state.tick && p.rate > 1 && p.smashTick >= 0 && !p.out)
  while (!g.state.over && g.state.tick < 102) step(g)
  assert.equal(p.power, '')
  assert.equal(p.rate, 1)
})
test('shield absorbs just one contact without invoking patrol', () => {
  const { g, p } = drill('shield')
  g.track.rows.push({ tick: 40, pattern: '.w.' })
  while (!g.state.over && g.state.tick < 11) step(g)
  assert.equal(p.hits, 0)
  assert.equal(p.power, '')
  assert.equal(p.until, 0)
  while (!g.state.over && g.state.tick < 41) step(g)
  assert.ok(p.out)
})
test('magnet sweeps all lanes and spring jumps tall barriers', () => {
  const a = drill('magnet', '...'),
    b = drill('spring')
  move(b.p, 'up', 2)
  for (let t = 0; t < 12; t++) {
    step(a.g)
    step(b.g)
  }
  assert.equal(a.p.coins, 2)
  assert.equal(b.p.hits, 0)
  assert.equal(b.p.springJump, true)
})
test('boarding ramp elevates the runner, drops to track and awards roof coins', () => {
  const g = match(23, 1)
  const row = g.track.rows.find((r) => r.ramp != null)
  g.track.rows = [row]
  g.state.tick = row.tick - 30
  const p = g.state.players[0]
  p.lane = row.ramp
  while (g.state.tick < row.tick) step(g)
  assert.ok(p.roof > 2 && p.coins > 0)
  while (g.state.tick < row.tick + 40) step(g)
  assert.equal(p.roof, 0)
})
