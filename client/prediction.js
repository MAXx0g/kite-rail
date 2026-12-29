import { deckTopY } from './train.js'
import { distance } from './course.js'
import { advanceSurface, landOnDeck } from './rules.js'
import { clearance } from './motion.js'

// Lane X, jump velocity and dives are derived by Motion from these stamps.
// Never re-launch an action at the receipt time of a snapshot or its ACK.
const poseKeys = [
  'lane',
  'moveAt',
  'queued',
  'jump',
  'slide',
  'jumpBase',
  'springJump',
  'roof',
  'roofLane',
  'enteredFrom',
  'bumpAt',
  'bumpSide',
  'trainStop',
  'trainUntil',
  'climb',
  'roofFall',
  'leftRoofAt',
]
function copyPose(to, from) {
  for (const key of poseKeys) to[key] = from[key]
}

export class Prediction {
  samples = []
  physics = { seq: 0, timestamp: 0 }
  constructor(state, seat, start) {
    this.seat = seat
    this.time = this.tick = state.tick
    this.physics.seq = state.tick + 60
    this.physics.timestamp = start + state.tick * 50
    this.progress = state.players[seat].progress
    this.ghosts = state.players.map(() => ({}))
    this.ghostTick = state.tick
  }
  receive(state, previous, pending = false) {
    const me = state.players[this.seat]
    if (previous && !state.over && !me.out) {
      // Once the server has reached the contact tick and acknowledged our
      // inputs, correct either a new contact or a rejected prediction.
      const differentContact = me.bumpAt !== previous.bumpAt || me.bumpSide !== previous.bumpSide
      const settled = !pending && state.tick >= previous.bumpAt
      if (differentContact && settled) {
        this.progress = me.progress + Math.max(0, this.time - state.tick) * me.rate
      } else copyPose(me, previous)
      me.y = me.roof + clearance(me, this.time)
    }
    if (this.samples.at(-1)?.tick === state.tick) this.samples.pop()
    this.samples.push(state)
    if (this.samples.length > 5) this.samples.shift()
  }
  frame(game, now, start) {
    const s = game.state,
      me = s.players[this.seat]
    // A late packet can slow the presentation clock, never reverse it.
    const t = Math.max(this.time, Math.min(s.tick < 0 ? -0.001 : s.tick + 6, (now - start) / 50))
    const dt = t - this.time
    this.time = t
    const route = game.tracks[this.seat]
    const target = me.progress + Math.max(0, t - Math.max(0, s.tick)) * me.rate
    this.progress += Math.max(0, Math.min(dt, t)) * me.rate
    const error = distance(target, route) - distance(this.progress, route)
    if (Math.abs(error) >= 0.35) this.progress += (target - this.progress) * Math.min(1, dt * 0.14)
    let next = me.next
    while (this.tick < Math.floor(t)) {
      const tick = ++this.tick
      this.physics.seq++
      this.physics.timestamp = Math.max(this.physics.timestamp, start + tick * 50)
      if (tick < 0 || me.out) continue
      const progress = this.progress - (t - tick) * me.rate
      while (next && route.rows[next - 1]?.tick > progress) next--
      while (route.rows[next]?.tick < progress) next++
      advanceSurface(me, tick, progress, route, next)
      if (tick <= me.trainUntil) this.progress = me.trainStop
      landOnDeck(me, tick)
    }
    if (this.tick <= me.trainUntil) this.progress = me.trainStop
    if (!me.out) me.y = me.roof + clearance(me, t)
    this.sampleGhosts(t)
    return t
  }
  sampleGhosts(t) {
    // One snapshot of delay, plus 25 ms of jitter allowance. On a missed
    // packet, coast for at most 100 ms using the last movement velocity.
    const samples = this.samples
    const newest = samples[samples.length - 1]
    const at = (this.ghostTick = Math.max(this.ghostTick, Math.min(t - 2.5, newest.tick + 2)))
    let i = samples.length - 1
    while (i > 0 && samples[i].tick > at) i--
    const a = samples[i],
      b = samples[i + 1]
    const u = b ? Math.max(0, (at - a.tick) / (b.tick - a.tick)) : 0
    for (let j = 0; j < this.ghosts.length; j++) {
      if (j === this.seat) continue
      const p = this.ghosts[j],
        from = a.players[j],
        to = b?.players[j]
      copyPose(p, from)
      if (to) {
        // Start discrete moves at their original tick. Motion integrates
        // lane velocity towards the exact same rail centres as the hero.
        if (to.moveAt - 4 <= at) p.lane = to.lane
        if (to.jump > from.jump && to.jump <= at) {
          p.jump = to.jump
          p.jumpBase = to.jumpBase
          p.springJump = to.springJump
          p.slide = -99
        }
        if (to.slide > from.slide && to.slide <= at) {
          p.slide = to.slide
          p.jump = -99
        }
        p.progress = from.progress + (to.progress - from.progress) * u
        p.roof = from.roof + (to.roof - from.roof) * u
      } else {
        p.progress = from.progress + Math.max(0, at - Math.max(0, a.tick)) * from.rate
        const prev = samples[i - 1]
        if (prev && from.roof > 0) {
          const vy = (from.roof - prev.players[j].roof) / (a.tick - prev.tick)
          p.roof = Math.max(0, Math.min(deckTopY, from.roof + vy * (at - a.tick)))
        }
      }
      if (at <= 0) p.progress = 0
      p.out = newest.players[j].out
      p.hits = from.hits
      p.rank = newest.players[j].rank
    }
  }
}
