import { LANE_CENTERS } from './lanes.js'
// Animation consumes a referee snapshot, never mutates it. All times here are
// in seconds except the unmodified simulation tick fields on the player.
const clamp = (x) => Math.max(0, Math.min(1, x))
export const flightTicks = (p) => (p.springJump ? 24 : 18)
// Solve from the launch surface, then clamp to the current deck. Continuing
// the descending parabola below launch level lets a roof jump reach the rails.
export function clearance(p, tick) {
  if (!(p.jump >= 0) || tick < p.jump) return 0
  const a = (tick - p.jump) / flightTicks(p)
  return Math.max(0, (p.jumpBase || 0) - (p.roof || 0) + (p.springJump ? 14.4 : 7.28) * a * (1 - a))
}
export function canJump(p, tick) {
  // Roof gravity keeps the feet above the ground for several ticks after
  // losing support. Only the first 90 ms of that drop count as grounded.
  if (p.roof > 0 && p.roofFall > 0 && tick - p.leftRoofAt > 1.8) return false
  return tick - p.jump >= flightTicks(p) && clearance(p, tick) === 0
}
// Wire summary for observers. Tick stamps let the renderer sample the
// same jump parabola between packets without quantizing it to 10 Hz.
export function livePose(p, tick) {
  const height = clearance(p, tick)
  const animState = p.out
    ? 'caught'
    : tick < 0
      ? 'ready'
      : p.hitTick >= 0 && tick - p.hitTick < 8
        ? 'stumble'
        : tick === p.jump || height > 0
          ? 'jump'
          : tick - p.slide < 16
            ? 'slide'
            : tick < p.moveAt
              ? 'dash'
              : 'run'
  return {
    y: Math.round(1000 * (height + (p.roof || 0))) / 1000,
    animState,
    warnTimer: p.out ? 0 : Math.max(0, p.until - Math.max(0, tick)) / 20,
    alive: !p.out,
  }
}
const smooth = (x) => {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}
export class Motion {
  constructor() {
    this.initial = false
  }
  update(p, tick, dt, phase, reset = false) {
    const fresh = reset || !this.initial
    if (fresh) {
      this.initial = true
      this.hits = p.hits
      this.lane = p.lane
      this.from = p.lane
      this.lastFoot = -1
      this.x = LANE_CENTERS[p.lane]
      this.velocity = 0
      this.height = 0
      this.roof = p.roof || 0
      this.airborne = false
      this.direction = 0
      this.dodgeTime = this.landTime = this.stumbleTime = this.fallTime = 10
      this.lastSlide = p.slide
      this.endTime = 0
      this.slam = false
      this.fallFrom = 0
    }
    this.landed = false
    this.dashed = false
    this.foot = 0
    this.dodgeTime += dt
    this.landTime += dt
    this.stumbleTime += dt
    this.fallTime += dt
    const jumpAge = tick - p.jump,
      slideAge = tick - p.slide
    const duration = flightTicks(p)
    const rise = clearance(p, tick)
    const jumping = jumpAge === 0 || rise > 0
    this.ready = tick < 0
    this.captured = p.out
    this.won = !p.out && p.rank === 1
    this.endTime = this.captured || this.won ? this.endTime + dt : 0
    if (p.hits > this.hits && !p.out) this.stumbleTime = 0
    this.hits = p.hits
    if (this.lane !== p.lane) {
      this.direction = Math.sign(p.lane - this.lane)
      this.from = this.lane
      this.lane = p.lane
      this.dashed = true
      this.dodgeTime = 0
    }
    if (
      p.slide !== this.lastSlide &&
      slideAge >= 0 &&
      slideAge < 5 &&
      this.airborne &&
      this.fallTime > 0.35
    ) {
      this.fallFrom = this.height + this.roof
      this.fallTime = 0
      this.slam = true
    }
    this.lastSlide = p.slide
    if (jumping) {
      this.fallTime = 10
      this.slam = false
    }
    const target = LANE_CENTERS[this.lane]
    // Closed-form critically damped motion remains stable on uneven frame times.
    const frequency = 33,
      decay = Math.exp(-frequency * dt)
    const dx = this.x - target,
      b = this.velocity + frequency * dx
    this.x = target + decay * (dx + b * dt)
    this.velocity = decay * (this.velocity - frequency * b * dt)
    if (Math.abs(this.x - target) < 1e-5 && Math.abs(this.velocity) < 1e-3) {
      this.x = target
      this.velocity = 0
    }
    const bumpAge = tick - p.bumpAt
    this.sideBump =
      p.bumpSide && bumpAge >= 0 && bumpAge < 6
        ? p.bumpSide * Math.sin(Math.PI * Math.sqrt(bumpAge / 6))
        : 0
    this.air = jumping ? clamp(jumpAge / duration) : 0
    this.jump = 4 * this.air * (1 - this.air)
    this.launch = jumping ? 1 - smooth(jumpAge / 4) : 0
    this.dive = this.fallTime < 0.135
    this.roll = this.fallTime < 0.44 ? smooth((this.fallTime - 0.07) / 0.36) : 0
    this.roof = p.roof || 0
    this.height = this.dive
      ? Math.max(0, this.fallFrom - this.roof) * (1 - (this.fallTime / 0.135) ** 2)
      : rise
    const up = jumping || this.dive
    if (this.airborne && !up) {
      this.landed = true
      this.landTime = 0
    }
    this.airborne = up
    this.compression = this.landTime < 0.24 ? Math.sin((Math.PI * this.landTime) / 0.24) : 0
    this.slide =
      slideAge >= 0 && slideAge < 16 && !this.dive
        ? smooth((slideAge + 0.5) / 2.4) * (1 - smooth((slideAge - 13) / 3))
        : 0
    this.dodge = this.dodgeTime < 0.32 ? Math.sin(Math.PI * Math.pow(this.dodgeTime / 0.32, 0.72)) : 0
    this.bank = (-this.direction * this.dodge * Math.PI * 22) / 180 + 0.33 * this.sideBump
    this.hop = up || this.slide > 0 ? 0 : 0.176 * this.dodge
    this.stumble = this.stumbleTime < 0.68 ? Math.sin((Math.PI * this.stumbleTime) / 0.68) : 0
    this.glance =
      this.stumbleTime < 0.81 ? Math.sin(Math.PI * clamp((this.stumbleTime - 0.15) / 0.66)) : 0
    this.state = this.captured
      ? 'captured'
      : this.won
        ? 'victory'
        : this.ready
          ? 'ready'
          : this.dive || this.roll > 0
            ? 'fastFall'
            : this.stumbleTime < 0.68
              ? 'stumble'
              : this.slide > 0
                ? 'slide'
                : this.dodgeTime < 0.29
                  ? this.direction < 0
                    ? 'left'
                    : 'right'
                  : jumping
                    ? 'jump'
                    : this.landTime < 0.2
                      ? 'landing'
                      : 'sprint'
    const foot = Math.floor((phase - 0.18) / Math.PI)
    if (!fresh && foot !== this.lastFoot && (this.state === 'sprint' || (this.ready && tick > -33)))
      this.foot = foot % 2 ? -1 : 1
    this.lastFoot = foot
    return this
  }
}
// Tight legal evasions only. Check the row actually passed, including late
// obstacle clearance in the same lane, independently of visual interpolation.
export function nearMiss(row, p, motion, contact = row.tick) {
  const h = row.pattern[p.lane]
  if (motion.dodgeTime < 0.16 && row.pattern[motion.from] !== '.') return -motion.direction
  if (h === 'c' && [2, 3, 15, 16].includes(contact - p.jump)) return 1
  if (h === 'b' && (contact - p.slide <= 1 || contact - p.slide >= 14)) return -1
  return 0
}
