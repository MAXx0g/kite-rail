// The referee owns tick zero. Everything before it is presentation only.
export function ease(t, a, b) {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
export function intro(tick, out = {}) {
  const t = tick / 20 + 3
  out.time = t
  out.live = tick >= 0
  out.fade = ease(t, 0, 0.44)
  out.numeral = ease(t, 0.29, 0.47)
  // Round the presentation clock to microseconds so timer drift cannot reveal the HUD early.
  out.hud = ease(Math.round(t * 1e6), 2520000, 2980000)
  out.look = ease(t, 0.43, 0.62) * (1 - ease(t, 0.8, 1.14))
  out.flinch = ease(t, 0.54, 0.73) * (1 - ease(t, 0.81, 1.09))
  out.hop = Math.sin(Math.PI * ease(t, 0.62, 0.95))
  out.turn = ease(t, 0.76, 1.19)
  out.run = ease(t, 1.04, 1.32)
  out.orbit = ease(t, 1.15, 2.55)
  out.arrival = ease(t, 0.43, 0.84)
  out.pursuit = ease(t, 0.79, 1.42)
  // The last second of the approach travels at race speed.
  const ramp = Math.max(0, Math.min(0.48, t - 1.08))
  out.travel = (ramp * ramp) / 0.96 + Math.max(0, Math.min(3, t) - 1.56)
  return out
}
// The ground is the clock. Stop the sleepers and a planted foot stops too.
export const strideRadians = Math.PI / 4.2
export const stridePhase = (_ticks, metres) => metres * strideRadians
export const canSteer = (tick) => tick >= 0
