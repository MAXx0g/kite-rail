import test from 'node:test'
import assert from 'node:assert/strict'
import { match, step, move, raceOrder, relativeZ } from '../client/rules.js'
import { collect } from '../client/powers.js'
import { distance } from '../client/course.js'
import { livePose } from '../client/motion.js'
import { LANE_CENTERS } from '../client/lanes.js'
import { Local } from '../client/net.js'
import { Prediction } from '../client/prediction.js'
import { wallet, catalog, validEmote } from '../client/profile.js'
import { victoryPose } from '../client/victory.js'
import { Object3D } from '../client/vendor/three.module.min.js'

test('countdown, delayed GO and bot fill always use one centred start', () => {
  for (const mode of ['classic', 'rush'])
    for (const n of [2, 3, 4]) {
      const g = match(22, n, false, 'JUMPS', { mode, difficulty: 'pro' })
      const s = g.state
      const prediction = new Prediction(s, 1, 3000)
      prediction.receive(s)
      prediction.frame(g, 3400, 3000)
      assert.equal(prediction.progress, 0)
      while (s.tick < -1) {
        for (const p of s.players) {
          move(p, 'left', s.tick)
          assert.equal(p.distance, 0)
          assert.equal(p.progress, 0)
        }
        step(g, true)
      }
      Object.assign(s.players[0], { lane: 2, roof: 2.4, progress: 20, distance: 15, rate: 1.3 })
      step(g, true)
      for (const p of s.players) {
        assert.deepEqual(
          [LANE_CENTERS[p.lane], livePose(p, 0).y, relativeZ(s.players[1], p), p.distance, p.rate],
          [0, 0, 0, 0, 1],
        )
      }
      step(g, true)
      assert.deepEqual(
        s.players.map((p) => p.distance),
        Array(n).fill(distance(1, g.track)),
      )
      assert.deepEqual([...s.players].reverse().sort(raceOrder), s.players)
    }
})

test('boost and real stumble change the same metre gap for spectators and race order', () => {
  const g = match(6, 4),
    s = g.state
  const [a, b, c, d] = s.players
  g.tracks[2].rows = [
    { tick: 3, z: distance(3, g.track), pattern: '.c.', token: 0 },
    { tick: 9, z: distance(9, g.track), pattern: '...', token: 1 },
  ]
  while (s.tick < 0) step(g)
  collect(b, 'surge', 0)
  for (let i = 0; i < 16; i++) step(g)
  assert.equal(c.hits, 1)
  assert.equal(c.next, 2)
  assert.ok(b.distance > a.distance && a.distance > c.distance)
  assert.deepEqual([...s.players].sort(raceOrder), [b, a, d, c])
  for (const player of s.players) {
    assert.equal(player.distance, distance(player.progress, g.track))
    assert.equal(relativeZ(a, player), a.distance - player.distance)
    assert.equal(relativeZ(c, player), c.distance - player.distance)
  }
})
test('legacy wallets default to free fist pump, purchase once, reload and equip all seven', () => {
  let save = JSON.stringify({ balance: 1000, owned: [], gear: { hat: 0 } })
  const storage = { getItem: () => save, setItem: (_, v) => (save = v) }
  const w = wallet(storage)
  assert.equal(w.data.equippedEmote, 0)
  assert.equal(catalog.emote.length, 7)
  for (const id of [-1, 7, '1', NaN, 0.5, null, {}]) {
    assert.equal(validEmote(id), false)
    assert.equal(w.equip('emote', id), false)
  }
  for (let i = 0; i < 7; i++) {
    assert.ok(w.equip('emote', i))
    const balance = w.data.balance
    assert.equal(wallet(storage).data.equippedEmote, i)
    assert.ok(w.equip('emote', i))
    assert.equal(w.data.balance, balance)
    const local = new Local('bot', false, 'dev', 'standard', w.data)
    assert.equal(local.game.state.players[0].equippedEmote, i)
    assert.ok(local.game.state.players.every((p) => validEmote(p.equippedEmote)))
  }
  save = JSON.stringify({ equippedEmote: 6, owned: [] })
  assert.equal(wallet(storage).data.equippedEmote, 0)
})
test('all clips articulate limbs with finite joint rotations and distinct motion', () => {
  const joint = () => new Object3D()
  const legs = [-1, 1].map((side) => ({
    side,
    leg: joint(),
    arm: joint(),
    elbow: joint(),
    shoe: joint(),
    knee: joint(),
    hand: joint(),
  }))
  const hips = joint(),
    body = joint(),
    head = joint(),
    scarf = joint()
  const poses = new Set()
  for (let i = 0; i < 8; i++) {
    let peak = 0,
      turn = 0
    const arms = new Set(),
      knees = new Set()
    for (let frame = 0; frame < 240; frame++) {
      victoryPose(i, frame / 60, hips, body, head, legs, scarf)
      for (const q of [hips, body, head, legs[0].arm, legs[1].knee])
        assert.ok(q.quaternion.toArray().every(Number.isFinite))
      arms.add(legs[0].arm.quaternion.toArray().join(','))
      knees.add(legs[1].knee.rotation.x)
      peak = Math.max(peak, hips.position.y)
      turn = Math.max(turn, hips.rotation.x)
    }
    if (i === 1) assert.ok(peak > 1.9 && turn >= Math.PI * 2)
    assert.ok(arms.size > 1)
    assert.ok(knees.size > 1)
    poses.add([...arms].join('|'))
  }
  assert.equal(poses.size, 8)
})
