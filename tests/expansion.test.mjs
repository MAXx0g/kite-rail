import test from 'node:test'
import assert from 'node:assert/strict'
import {
  sections,
  spacing,
  validatePair,
  validate,
  MAX_SPEED,
  difficulties,
  distance,
  course,
  END,
} from '../client/course.js'
import { match, step, move } from '../client/rules.js'
import { best, record, medal, split } from '../client/records.js'
import { IntentBuffer } from '../client/input.js'
import { path, rivals } from '../client/ai.js'

test('14 sections and all mirrored joins admit a timed escape from each lane at peak speed', () => {
  assert.equal(sections.length, 14)
  const variants = sections.flatMap((seq, id) =>
    [seq, seq.map((s) => [...s].reverse().join(''))].map((rows) => ({ rows, id })),
  )
  for (const a of variants)
    for (const b of variants) {
      let prev = a.rows.at(-1)
      for (const [j, h] of b.rows.entries()) {
        const gap = spacing(b.id, j, 27)
        assert.ok(validatePair(prev, h, gap, MAX_SPEED))
        // Replay actual action windows from every lane, including a jump just
        // begun and a crossover still cooling down at the preceding contact.
        for (let start = 0; start < 3; start++) {
          const g = match(5, 1),
            p = g.state.players[0]
          g.state.tick = 0
          g.track.rows = [{ tick: gap, pattern: h }]
          p.lane = start
          p.jump = 0
          p.moveAt = 4
          const lane = [0, 1, 2]
            .filter((i) => '.bc'.includes(h[i]))
            .sort((x, y) => Math.abs(x - start) - Math.abs(y - start))[0]
          for (let t = 0; t < gap; t++) {
            if (t >= 6 && p.lane !== lane && t >= p.moveAt) move(p, lane > p.lane ? 'right' : 'left', t)
            else if (t === gap - 2 && h[lane] === 'c') move(p, 'up', t)
            else if (t === gap - 1 && h[lane] === 'b') move(p, 'down', t)
            step(g)
          }
          assert.equal(p.hits, 0, prev + ' to ' + h + ' from ' + start)
        }
        prev = h
      }
    }
  for (const h of ['www', 'tt.', 'wtw']) assert.throws(() => validatePair('...', h, 30))
  assert.throws(() => validatePair('ccc', 'wwc', 10))
})
test('seeded course coverage, speed ramp, vote gap and moving trolley gates', () => {
  for (const difficulty of difficulties)
    for (let seed = 0; seed < 90; seed++) {
      const track = course(seed, !!(seed % 2), 'JUMPS', { mode: 'classic', difficulty })
      assert.ok(validate(track))
      assert.equal(new Set(track.order.map((o) => o.id)).size, 14)
      assert.ok(track.rows.some((r) => r.pattern.includes('t') && r.tick > 700))
      const speed = (t) => distance(t + 20, track) - distance(t, track)
      assert.ok(
        speed(0) > 12 && speed(500) < speed(1000) && speed(1000) < speed(1500) && speed(2000) > 24,
      )
    }
})
test('trolley cannot be vaulted. Rush is lethal at GO. Two captures share placement.', () => {
  const g = match(3, 4, false, 'JUMPS', { mode: 'rush' })
  g.track.rows = [{ tick: 8, pattern: '.t.', token: 0 }]
  g.state.tick = 0
  move(g.state.players[0], 'up', 1)
  move(g.state.players[1], 'down', 1)
  move(g.state.players[2], 'left', 1)
  move(g.state.players[3], 'right', 1)
  while (g.state.tick < 8) step(g)
  assert.deepEqual(
    g.state.players.map((p) => p.rank),
    [3, 3, 0, 0],
  )
  assert.equal(g.state.players[0].cause, 'Hit trolley')
})
test('lookahead considers the next cluster and never steers into a trolley', () => {
  const player = { lane: 1 }
  const rows = [
    { section: 0, pattern: '...', token: 1 },
    { section: 1, pattern: 'ww.', token: 2 },
    { section: 2, pattern: '.t.', token: 2 },
  ]
  assert.equal(path(rows, 1, player, rivals[0], false), 2)
  assert.notEqual(path(rows, 2, player, rivals[0], false), 1)
  const bait = { section: 0, pattern: '.c.', token: 1 }
  assert.equal(path([bait], 0, player, rivals[1], false), 1)
  assert.equal(path([bait, ...rows.slice(1)], 0, player, rivals[1], false), 2)
})
test('300 seeded matches show increasing accuracy, survival and legal movement', () => {
  let last = 0
  for (const difficulty of difficulties) {
    let alive65 = 0,
      alive80 = 0,
      hits = 0,
      count = 0
    for (let seed = 0; seed < 100; seed++) {
      const g = match(seed, 4, true, 'JUMPS', { difficulty }),
        s = g.state
      while (!s.over) {
        step(g, true)
        if (s.tick === 1300) alive65 += s.players.slice(1).filter((p) => !p.out).length
        if (s.tick === 1600) alive80 += s.players.slice(1).filter((p) => !p.out).length
      }
      for (const p of s.players.slice(1)) {
        count += g.track.rows.filter((r) => r.tick <= (p.out ? p.outTick : s.tick)).length
        hits += p.hits
      }
    }
    const accuracy = 1 - hits / count
    console.log({ difficulty, accuracy, alive65, alive80 })
    assert.ok(accuracy > last && accuracy > 0.84)
    if (difficulty !== 'standard') assert.ok(alive65 > 150 && alive80 > 120 && accuracy > 0.92)
    last = accuracy
  }
})
function storage() {
  const db = new Map()
  return { getItem: (k) => db.get(k), setItem: (k, v) => db.set(k, v) }
}
test('Free Run streams bounded track beyond 120s with no sudden death, streak and PB', () => {
  const g = match(9, 1, false, 'JUMPS', { mode: 'free' }),
    s = g.state,
    db = storage()
  const p = s.players[0]
  s.tick = 0
  g.track.rows.splice(
    0,
    3,
    ...[20, 40, 60].map((tick) => ({ tick, pattern: '...', token: 1, z: distance(tick, g.track) })),
  )
  while (s.tick < 60) step(g)
  assert.equal(s.streak, 3)
  assert.equal(s.multiplier, 2)
  assert.equal(s.score, Math.floor(s.meters * 10) + 400)
  while (s.tick < END * 5) {
    const row = g.track.rows[s.next]
    if (row) {
      const left = row.tick - s.tick,
        lane = row.token,
        h = row.pattern[lane]
      if (left <= 15 && p.lane !== lane && s.tick >= p.moveAt)
        move(p, lane > p.lane ? 'right' : 'left', s.tick)
      if (left === 5 && h !== '.') move(p, h === 'c' ? 'up' : 'down', s.tick)
    }
    step(g)
    assert.ok(!s.over)
    assert.ok(g.track.rows.length < 150)
  }
  const row = g.track.rows[s.next]
  row.pattern = 'www'
  while (s.tick < row.tick) step(g)
  assert.equal(p.hits, 1)
  assert.equal(s.streak, 0)
  assert.equal(s.over, false)
  const second = g.track.rows[s.next]
  second.pattern = 'www'
  while (!s.over && s.tick <= second.tick) step(g)
  assert.ok(s.over && p.rank === 1 && p.hits === 2)
  record(g, 0, db)
  assert.equal(best('free', 'standard', db).score, s.score)
  assert.equal(best('free', 'hard', db), null)
})
test('trial seed, clean flow, 2s penalties, medal and ghost retention', () => {
  const db = storage()
  for (const difficulty of difficulties) {
    const make = (seed) => match(seed, 1, false, 'JUMPS', { mode: 'trial', difficulty })
    const clean = make(1),
      bad = make(7)
    assert.deepEqual(clean.track, bad.track)
    for (const row of clean.track.rows) {
      row.pattern = '...'
      row.token = 1
    }
    while (!clean.state.over) step(clean)
    while (!bad.state.over) step(bad)
    assert.equal(clean.state.meters, 1000)
    assert.equal(medal(clean.state.finishMs, difficulty), 'Gold')
    assert.equal(bad.state.penalty, 2000 * bad.state.players[0].hits)
    assert.ok(bad.state.tick > clean.state.tick && bad.state.finishMs > clean.state.finishMs)
    record(clean, 0, db)
    record(bad, 0, db)
    const pb = best('trial', difficulty, db)
    assert.deepEqual(pb.frames, clean.frames)
    assert.equal(split(pb.frames, pb.frames[25][0], 1250), 0)
    assert.ok(
      record(clean, 0, {
        getItem() {
          throw Error()
        },
        setItem() {
          throw Error()
        },
      }).unsaved,
    )
  }
})
test('a committed fast fall supersedes a queued re-jump and a stale pointer cannot fire', () => {
  const b = new IntentBuffer(),
    p = match(4).state.players[0]
  p.jump = 0
  b.push('up', 780)
  b.push('down', 810)
  assert.equal(b.fire(p, 16, 820), 'down')
  move(p, 'down', 16)
  assert.equal(b.fire(p, 17, 865), '')
  b.push('left', 900)
  b.reset()
  assert.equal(b.fire(p, 18, 901), '')
})
