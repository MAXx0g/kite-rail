// All angles are in the runner's frame, facing -Z. The same clip is used
// in the locker and on the bridge, with no animation files or pose arrays.
const tau = 2 * Math.PI
const { sin, cos, max, min } = Math
export const periods = [2, 3, 2.4, 2, 3.6, 3.2, 3.4, 3.4]
function smooth(t, a, b) {
  const u = max(0, min(1, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
function pulse(t, a, b, c, d) {
  return smooth(t, a, b) - smooth(t, c, d)
}
export function victoryPhase(id, time) {
  return (max(0, time) / periods[id]) % 1
}

export function victoryPose(id, time, hips, body, head, legs, scarf) {
  const u = victoryPhase(id, time)
  const beat = u * tau,
    step = sin(2 * beat),
    bounce = (1 - cos(4 * beat)) / 2
  let bend = 0.025,
    lift = 0,
    sway = 0,
    spin = 0,
    flip = 0
  let lean = 0,
    tilt = 0,
    nod = 0,
    twist = 0,
    tuck = 0
  let a = 0,
    b = 0
  switch (id) {
    case 0: // dip, jump, punch twice
      a = pulse(u, 0.04, 0.23, 0.32, 0.46)
      b = pulse(u, 0.41, 0.56, 0.71, 0.94)
      bend += 0.14 * pulse(u, 0, 0.08, 0.08, 0.16) + 0.1 * pulse(u, 0.33, 0.4, 0.42, 0.52)
      lift = 0.33 * max(0, 1 - ((u - 0.26) / 0.14) ** 2)
      sway = -0.08 * step
      tilt = -0.14 * a + 0.13 * b
      twist = 0.25 * (a - b)
      nod = 0.15 * (a + b)
      break
    case 1: {
      // load, rotate about the pelvis, absorb landing, flex
      const air = max(0, min(1, (u - 0.16) / 0.36))
      flip = tau * smooth(air, 0.01, 0.99)
      lift = 4 * air * (1 - air) * 1.06
      tuck = pulse(air, 0.05, 0.36, 0.65, 0.96)
      a = pulse(u, 0.03, 0.11, 0.11, 0.16)
      b = pulse(u, 0.55, 0.66, 0.89, 1)
      const land = pulse(u, 0.48, 0.55, 0.55, 0.66)
      bend += 0.25 * a + 0.23 * land
      lean = -0.65 * (a + land) + 0.16 * b - 0.35 * tuck
      nod = 0.18 * b
      break
    }
    case 2: // alternating knees, shoulder accents
      lift = 0.08 * bounce
      bend += 0.06 * (1 - bounce)
      tilt = 0.14 * step
      sway = 0.115 * step
      twist = 0.18 * cos(beat * 2)
      nod = 0.16 * sin(beat * 4)
      break
    case 3: // heel-toe groove
      sway = 0.17 * step
      bend += 0.09 * bounce
      twist = -0.36 * step
      lean = -0.18
      tilt = 0.09 * step
      nod = -0.19 * sin(beat * 4)
      break
    case 4: // two brushes across the shoulder, then fold both arms
      a = pulse(u, 0.04, 0.15, 0.19, 0.28) + pulse(u, 0.27, 0.34, 0.37, 0.48)
      b = pulse(u, 0.46, 0.61, 0.9, 1)
      twist = 0.42 * a - 0.25 * b
      tilt = 0.14 * a - 0.095 * b
      lean = 0.08 * b
      nod = -0.22 * a + 0.19 * b
      sway = 0.09 * b
      bend += 0.045 * a
      break
    case 5: // downrock, low sweep, freeze and rebound
      a = pulse(u, 0.01, 0.22, 0.65, 0.78)
      b = pulse(u, 0.32, 0.5, 0.63, 0.76)
      spin = tau * smooth(u, 0.12, 0.57)
      bend += 0.5 * a + 0.1 * pulse(u, 0.85, 0.9, 0.91, 1)
      lift = 0.26 * max(0, 1 - ((u - 0.815) / 0.08) ** 2)
      lean = -0.6 * a
      tilt = -0.68 * b
      nod = 0.38 * a
      break
    case 6: // open out, hold high, lower
      a = pulse(u, 0.03, 0.39, 0.76, 0.97)
      b = pulse(u, 0.36, 0.52, 0.74, 0.93)
      lean = 0.15 * a
      nod = 0.34 * a - 0.15 * b
      bend += 0.07 * pulse(u, 0, 0.16, 0.18, 0.32)
      break
    default: // fourth place catches their breath
      a = pulse(u, 0.16, 0.32, 0.73, 0.94)
      b = pulse(u, 0, 0.15, 0.86, 1)
      bend += (0.1 + 0.03 * sin(beat * 2)) * b
      lean = (-0.49 - 0.07 * sin(beat * 2)) * b
      nod = -0.27 * a
      tilt = -0.13 * a
  }
  hips.position.set(sway, 0.963 - bend + lift, 0)
  hips.rotation.set(flip, spin, 0)
  body.rotation.set(lean, twist, tilt)
  head.rotation.set(nod, -0.5 * twist, -0.55 * tilt)
  scarf.rotation.set(1.12 + 0.23 * sin(2 * beat), -0.4 + 0.18 * step, 0.28 * cos(2 * beat))
  for (const l of legs) {
    const s = l.side
    const high = max(0, s * step)
    let arm = -0.14,
      wide = 0.23,
      elbow = 0.64,
      inward = 0,
      shoulder = 0
    let kneeLift = 0,
      stride = 0,
      spread = 0.1
    switch (id) {
      case 0:
        arm += 2.99 * (s > 0 ? a + b : b * 0.86)
        elbow += 0.79 * (1 - a - b)
        wide += 0.18 * (a + b)
        kneeLift = lift * (s > 0 ? 1.1 : 0.35)
        break
      case 1:
        arm += -a + 2.9 * sin(Math.PI * smooth(u, 0.11, 0.31)) + 0.93 * tuck + 1.55 * b
        wide += 1.2 * b
        elbow += 0.87 * b + 0.38 * tuck
        kneeLift = 0.64 * tuck
        stride = 1.27 * tuck
        break
      case 2:
        wide = 2.03 + 0.59 * s * step
        arm = 0.24 + 0.15 * cos(beat * 4)
        elbow = 0.7 + 0.46 * s * step
        shoulder = 0.055 * bounce
        kneeLift = 0.34 * high
        stride = 0.42 * high
        break
      case 3:
        stride = 0.43 * s * step
        kneeLift = 0.19 * high
        spread += 0.16 * s * cos(beat * 2)
        arm = -0.12 - 0.88 * s * step
        elbow = 1.02 + 0.19 * step
        wide = 0.32 + 0.32 * high
        break
      case 4:
        arm += (s > 0 ? 1.8 * a : -0.28 * a) + 1.04 * b
        wide -= 0.5 * b
        inward = s * ((s > 0 ? 1.15 * a : 0) + 1.08 * b)
        elbow += 0.56 * a + (0.95 + 0.26 * s) * b
        break
      case 5:
        arm = 0.21 + a * (s > 0 ? 0.44 : 1.5)
        wide += a * (s > 0 ? -0.2 : 1.28)
        elbow *= 1 - a
        if (s < 0) {
          spread += b * 1.22
          kneeLift = 0.18 * b
          stride = 0.53 * b
        }
        break
      case 6:
        wide += 1.29 * a + 0.96 * b
        elbow -= 0.46 * a
        shoulder = 0.04 * b
        break
      default:
        arm += s > 0 ? 1.38 * a : (0.5 + 0.1 * sin(beat)) * b
        elbow += s > 0 ? 1.4 * a : -0.3 * b
        inward = s > 0 ? 0.54 * a : 0
    }
    // Two-link planted leg. Compress both joints during the dip rather
    // than sinking straight legs through the pedestal.
    const y = max(0.1, 0.883 - bend - kneeLift)
    const reach = min(1, y / (0.883 * max(0.25, cos(stride) * cos(spread))))
    const curl = Math.acos(reach)
    l.leg.rotation.set(curl + stride, 0, s * spread - sway)
    l.knee.rotation.x = -2 * curl
    l.shoe.rotation.x = curl - stride
    l.arm.position.y = 0.565 + shoulder
    l.arm.rotation.set(arm, inward, s * wide)
    l.elbow.rotation.x = elbow
    l.hand.rotation.x = -0.15
  }
}
