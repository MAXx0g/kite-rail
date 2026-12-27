import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanName, cleanGear, wallet, rewards, catalog } from '../client/profile.js'
function storage() {
  const map = new Map()
  return { getItem: (k) => map.get(k), setItem: (k, v) => map.set(k, v) }
}
test('player identity rejects markup, invalid equipment and one-letter names', () => {
  assert.equal(cleanName('  No<>or   24! '), 'Noor 24')
  assert.equal(cleanName('A', 'Dev'), 'Dev')
  assert.equal([...cleanName('abcdefghijklmnop')].length, 14)
  assert.deepEqual(cleanGear({ outfit: 5, hat: -2, trail: '4' }), { outfit: 5, hat: 0, trail: 0 })
})
test('calendar handles month boundaries, reloads, duplicate claims, skips and exclusive unlock', () => {
  const store = storage()
  const day = (d) => new Date(2026, 11, 28 + d, 23)
  for (let d = 0; d < 7; d++) {
    const w = wallet(store)
    assert.equal(w.daily(day(d)).index, d)
    assert.ok(w.claim(day(d)))
    assert.equal(wallet(store).claim(day(d)), false)
  }
  const w = wallet(store)
  assert.ok(w.owns('hat', 7))
  assert.equal(w.daily(day(7)).index, 0)
  assert.ok(w.claim(day(7)))
  assert.equal(w.daily(day(9)).index, 0)
  assert.equal(w.claim(day(1)), false)
})
test('podium receipt pays once and purchases survive reload without recharging', () => {
  const db = storage(),
    w = wallet(db)
  const award = rewards({ out: true, outTick: 260, coins: 17, rank: 2 }, 300, 4)
  assert.equal(award.coins, 17)
  assert.equal(award.survival, 13)
  assert.ok(award.placement > 0)
  assert.ok(w.pay('round1', award))
  assert.equal(wallet(db).pay('round1', award), false)
  assert.equal(w.data.balance, award.total)
  assert.equal(w.equip('hat', 7), false)
  assert.equal(wallet(storage()).equip('outfit', 4), false)
  const cost = catalog.hat[1].price
  assert.ok(w.equip('hat', 1))
  assert.ok(w.equip('hat', 0))
  assert.ok(w.equip('hat', 1))
  assert.equal(wallet(db).data.balance, award.total - cost)
  assert.equal(wallet(db).data.gear.hat, 1)
})
