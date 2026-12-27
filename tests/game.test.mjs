import test from 'node:test'
import assert from 'node:assert/strict'
import { course, distance, validate } from '../client/course.js'
import { match, move, step } from '../client/rules.js'
function setup(rows, count = 4) {
  const g = match(32, count)
  g.state.tick = 0
  g.track.rows = rows.map(([tick, pattern, token = 1]) => ({ tick, pattern, token }))
  return g
}
function to(g, t) {
  while (g.state.tick < t && !g.state.over) step(g)
}
test('seed, section coverage, spacing, visibility and exits', () => {
  for (let seed = 0; seed < 500; seed++) {
    const track = course(seed, seed % 2 === 0)
    assert.deepEqual(track, course(seed, seed % 2 === 0))
    assert.equal(new Set(track.order.map((s) => s.id)).size, 8)
    assert.ok(validate(track))
    for (const row of track.rows) assert.ok(row.z - distance(row.tick - 24) < 68)
  }
})
test('an input can buffer a second lane change', () => {
  const g = setup([]),
    p = g.state.players[0]
  p.lane = 0
  move(p, 'right', 0)
  move(p, 'right', 1)
  to(g, 3)
  assert.equal(p.lane, 1)
  to(g, 4)
  assert.equal(p.lane, 2)
})
test('8 seconds clean restores safety, one tick earlier captures, no repeated contact', () => {
  const g = setup(
      [
        [1, '.c.'],
        [161, '.b.'],
        [320, '.w.'],
      ],
      1,
    ),
    p = g.state.players[0]
  to(g, 160)
  assert.equal(p.hits, 1)
  assert.equal(p.until, 161)
  step(g)
  assert.equal(p.hits, 2)
  assert.equal(p.out, false)
  to(g, 321)
  assert.equal(p.out, true)
  assert.equal(p.cause, 'Hit barricade')
})
test('jump, fast-fall, slide and token collection', () => {
  const g = setup(
      [
        [10, 'ccc'],
        [16, 'bbb'],
      ],
      1,
    ),
    p = g.state.players[0]
  move(p, 'up', 0)
  to(g, 10)
  move(p, 'down', 10)
  to(g, 16)
  assert.equal(p.hits, 0)
  assert.equal(p.tokens, 2)
  assert.equal(p.jump, -99)
})
test('same tick resolves fewer hits, more kites, then shared placement', () => {
  for (const [hits, tokens, ranks] of [
    [2, 0, [2, 3, 3, 1]],
    [1, 1, [3, 2, 3, 1]],
    [1, 0, [2, 2, 2, 1]],
  ]) {
    const g = setup([[1, '.b.']]),
      ps = g.state.players
    for (const p of ps) {
      p.hits = hits
      p.until = 40
    }
    ps[0].hits = 1
    ps[1].tokens = tokens
    ps[3].lane = 0
    step(g)
    assert.equal(g.state.over, true)
    assert.deepEqual(
      ps.map((p) => p.rank),
      ranks,
    )
  }
})
test('capture sequence locks places', () => {
  const g = setup([])
  step(g, false, 4)
  step(g, false, 1)
  step(g, false, 2)
  assert.deepEqual(
    g.state.players.map((p) => p.rank),
    [3, 2, 4, 1],
  )
})
test('vote is safe and applies the preset or majority to exactly two rows', () => {
  for (let lane = 0; lane < 3; lane++) {
    const g = match(12, 4, true, 'SLIDES')
    g.state.tick = 699
    g.state.next = g.track.rows.findIndex((r) => r.tick > 699)
    g.state.players[1].lane = lane
    to(g, 760)
    const chosen = g.track.rows.filter((r) => r.slot)
    assert.equal(chosen.length, 2)
    assert.ok(chosen.every((r) => r.pattern === (lane === 0 ? 'ccc' : 'bbb')))
  }
})
test('sudden death starts at tick 1600 and timeout ranks survivors', () => {
  const g = setup([
      [1599, 'w..'],
      [1600, '.c.'],
    ]),
    ps = g.state.players
  ps[0].lane = 0
  ps[2].lane = 2
  ps[3].lane = 2
  ps[3].tokens = 1
  to(g, 1599)
  assert.equal(ps[0].out, false)
  step(g)
  assert.equal(ps[1].out, true)
  to(g, 2400)
  assert.deepEqual(
    ps.map((p) => p.rank),
    [3, 4, 2, 1],
  )
})
