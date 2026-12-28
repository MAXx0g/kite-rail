export const VERSION = 'kr-4',
  HZ = 20,
  END = 2400,
  DEATH = 1600
export const speedCurve = { start: 12, max: 24, rampSeconds: 100 }
export function distance(tick, track) {
  if (track?.difficulty) return travel(tick, track)
  const t = tick / HZ,
    r = Math.min(100, t)
  return 12 * t + 0.06 * r * r + 12 * (t - r)
}
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
// A preserves the original seed for replays. Mix the other three offsets
// before feeding the course RNG, whose first sample selects the opener.
export function seatSeed(seed, index) {
  let n = Math.imul(index, 0x9e3779b9)
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b)
  return (seed ^ n ^ (n >>> 13)) >>> 0
}
export function routes(base, players) {
  return players.map((p, i) => (i ? course(p.seatSeed, base.vote, base.preset, base) : base))
}
// Each row is one decision across the three lanes. Mirroring preserves exits.
export const sections = [
  ['.c.'],
  ['bbb'],
  ['w..'],
  ['c.c'],
  ['bbb', '.ww'],
  ['ww.', 'w.w', '.ww'],
  ['ccc', 'bbb'],
  ['cw.', 'b.w', '.wc'],

  ['ccc', 'bbb'],
  ['.ww', 'w.w', 'ww.', 'w.w'],
  ['wwc', 'cww'],
  ['c.b', 'b.c', 'c.b'],
  ['.t.', 'wc.'],
  ['wbc', 'cwb', 'b.c'],
]
export const difficulties = ['standard', 'hard', 'pro']
export const levelOf = (d) => (difficulties.includes(d) ? d : 'standard')
export const TRIAL_SEED = 0x4b495445
// Piecewise linear velocity. Integrate each leg analytically, including a
// slow asymptotic night ramp for long free runs.
const curves = [
  [14, 17, 21, 26, 31],
  [16, 19.5, 24.5, 30, 34],
  [18, 22, 27, 33, 37],
]
export function travel(tick, track) {
  const speeds = curves[difficulties.indexOf(track.difficulty)]
  const rush = track.mode === 'rush'
  let s = Math.max(0, tick / 20),
    dist = 0
  for (let i = 0; i < 4 && s > 0; i++) {
    const dt = Math.min(s, 25),
      v = speeds[i]
    dist += dt * (v + ((speeds[i + 1] - v) * dt) / 50)
    s -= dt
  }
  if (s > 0) dist += speeds[4] * s + 4 * (s + 90 * Math.expm1(-s / 90))
  if (rush) dist += 5 * Math.min(100, tick / 20) * (1 - Math.min(100, tick / 20) / 200)
  return dist
}
export const MAX_SPEED = 41,
  SIGHT = 68
export function spacing(id, index, gap) {
  if (!index) return gap
  return id === 8 ? 10 : id === 9 ? 17 : id === 11 ? 22 : gap
}
// Seed-only calls retain the eight-section v1 route for old route previews.
export function course(seed, vote = false, preset = 'JUMPS', options) {
  const expanded = !!options
  const mode = options?.mode || 'classic'
  const track = {
    version: VERSION,
    seed: mode === 'trial' ? TRIAL_SEED : seed,
    vote: vote && ['classic', 'solo'].includes(mode),
    preset,
    rows: [],
    order: [],
    speedCurve,
  }
  if (expanded) {
    track.mode = mode
    track.difficulty = levelOf(options.difficulty)
    track.speedCurve = curves[difficulties.indexOf(track.difficulty)]
  }
  const gen = {
    tick: 80,
    bag: [],
    choice: 0,
    cycle: 0,
    serial: 0,
    powers: 0,
    limit: mode === 'free' ? 1000 : END,
  }
  extend(track, gen, gen.limit)
  if (expanded && mode !== 'trial') track.generator = gen
  validate(track)
  return track
}
// Both endpoints prune on the same boundary, even when snapshots skip
// the precise tick at which a window is extended.
export function syncRoutes(tracks, players) {
  for (let i = 0; i < tracks.length; i++) {
    const route = tracks[i],
      gen = route.generator
    if (!gen) continue
    while (players[i].progress >= gen.limit - 180) {
      const cutoff = gen.limit - 640
      let remove = 0
      while (route.rows[remove]?.tick < cutoff) remove++
      route.rows.splice(0, remove)
      route.order = route.order.filter((o) => o.tick >= cutoff)
      gen.limit += 800
      extend(route, gen, gen.limit)
      validate(route)
    }
  }
}
export function trolleyRate(tick) {
  return 0.3 + 0.21 * Math.min(1, Math.max(0, tick - 1400) / 1600)
}
const powers = ['magnet', 'spring', 'shield', 'surge']
// Each section keeps its validated jump/slide/weave signature. Optional
// roof paths and alternate silhouettes never close its original exits.
function decorate(row, gen, track, first) {
  const { pattern, token, section, tick } = row
  const serial = gen.serial++
  if (!row.slot) {
    if (section === 2) {
      row.ramp = token
      row.variant = 'roof'
    } else if (section === 3) row.variant = 'gap'
    else if (section === 11) row.variant = 'split'
    else if (section === 0 || section === 10) row.variant = 'stripe'
  }
  const items = (row.items = [])
  function item(kind, dt, lane, y) {
    const at = tick + dt
    items.push({ kind, tick: at, z: distance(at, track), lane, y })
  }
  if (row.variant === 'roof') {
    for (const dt of [-4, -2, 0, 2, 4, 6]) item('coin', dt, token, 3.32)
  } else if (pattern[token] === 'c') {
    for (let dt = -6; dt <= 6; dt += 3) item('coin', dt, token, 2.5 - 0.04 * dt * dt)
  } else {
    for (let dt = -6; dt <= 3; dt += 3) item('coin', dt, token, pattern[token] === 'b' ? 0.56 : 1.02)
  }
  const inChain = track.mode !== 'trial' && gen.powers % 4 !== 0
  if ((first || inChain) && !row.slot && (track.mode !== 'solo' || tick >= 310)) {
    if (first && serial % 3 === 1)
      for (let lane = 0; lane < 3; lane++) if (lane !== token) item('coin', -6, lane, 1)
    if (!gen.powers || serial >= gen.nextPower) {
      const kind = powers[gen.powers % 4]
      if (kind === 'surge' && track.vote && tick < 830) return
      if (track.mode !== 'trial' || kind === 'magnet') {
        const lane = (token + 1 + ((track.seed + serial) & 1)) % 3
        item(kind, -8, lane, 1.24)
      }
      gen.powers++
      // Offer a chain of four, then leave a longer unpowered stretch.
      gen.nextPower = serial + (track.mode === 'trial' ? 5 : gen.powers % 4 ? 1 : 8)
    }
  }
}
export function extend(track, gen, limit) {
  const expanded = !!track.difficulty,
    level = expanded ? difficulties.indexOf(track.difficulty) : 0
  const rng = random(track.seed + Math.imul(gen.cycle++, 7919))
  while (gen.tick < limit) {
    const { tick } = gen
    const gap = expanded
      ? Math.max(tick >= 1800 ? 24 : 27, 42 - level * 3 - Math.floor(tick / 145))
      : Math.round(42 - Math.min(12, tick / 155))
    const trolleyOpen = track.mode === 'free' ? distance(tick, track) >= 820 : tick > 700
    let slot = 0,
      id
    if (track.vote && tick >= 825 && gen.choice < 2) {
      slot = ++gen.choice
      id = 0
    } else {
      if (!gen.bag.length) gen.bag = Array.from({ length: expanded ? 14 : 8 }, (_, i) => i)
      let eligible = gen.bag.filter((i) => (i !== 12 || trolleyOpen) && (i < 8 || tick >= 280))
      if (!eligible.length) eligible = [0, 1, 2, 3]
      id =
        eligible.includes(12) && !track.order.some((o) => o.id === 12)
          ? 12
          : eligible[Math.floor(rng() * eligible.length)]
      if (track.vote && tick < 825 && tick + (sections[id].length - 1) * gap >= 675) {
        gen.tick = 825
        continue
      }
      const pick = gen.bag.indexOf(id)
      if (pick >= 0) gen.bag.splice(pick, 1)
    }
    if (track.mode === 'trial' && distance(tick, track) >= 986) break
    track.order.push({ id, tick, slot })
    const mirror = rng() < 0.5
    for (let j = 0; j < sections[id].length; j++) {
      if (j) gen.tick += spacing(id, j, gap)
      const at = gen.tick,
        z = distance(at, track)
      if ((!expanded && at >= END) || (track.mode === 'trial' && z >= 986)) break
      let pattern = sections[id][j]
      if (mirror) pattern = pattern.split('').reverse().join('')
      if (slot) pattern = track.preset === 'JUMPS' ? 'ccc' : 'bbb'
      const risky = [0, 1, 2].filter((i) => 'cb'.includes(pattern[i]))
      const token = risky.length ? risky[Math.floor(rng() * risky.length)] : pattern.indexOf('.')
      const row = { tick: at, z, pattern, slot, token, section: id }
      if (expanded) decorate(row, gen, track, j === 0)
      track.rows.push(row)
    }
    gen.tick += gap
  }
}
// The distance between contacts can be short inside a combo. The follow-up
// beam is already visible over the crates. Down cancels every jump state.
// Reserve 6 ticks to react and 4 ticks per crossover, including recovery.
export function validatePair(prev, pattern, gap, speed = MAX_SPEED) {
  if (!/^[.cbwt]{3}$/.test(pattern) || pattern.split('t').length > 2) throw Error('Invalid hazard')
  const available = Math.min(
    gap,
    Math.floor((SIGHT * 20) / (speed + (pattern.includes('t') ? 10.2 : 0))),
  )
  for (let start = 0; start < 3; start++) {
    const reachable = [0, 1, 2].some((lane) => {
      const h = pattern[lane]
      if (h === 't' || h === 'w') return false
      const cross = 4 * Math.abs(lane - start)
      if (h === 'c') return gap >= 20 && available >= 6 + cross + 3
      if (h === 'b') return available >= 6 + cross + 2
      return available >= 6 + cross
    })
    if (!reachable) throw Error('Unreachable lane ' + start + ' at ' + pattern)
  }
  if (gap < 16 && !(prev === 'ccc' && pattern === 'bbb' && gap >= 10)) throw Error('Unreadable join')
  return true
}
export function validate(track) {
  let prev = 0,
    last = ''
  for (const row of track.rows) {
    const { tick, pattern, z, token } = row
    if (
      !Number.isFinite(z) ||
      Math.abs(z - distance(tick, track)) > 0.001 ||
      !'.cb'.includes(pattern[token]) ||
      (track.vote && tick >= 700 && tick < 760) ||
      (pattern.includes('t') && (track.mode === 'free' ? z < 820 : tick <= 700))
    )
      throw Error('Unsafe row at ' + tick)
    validatePair(last, pattern, tick - prev)
    if (row.ramp != null && (pattern[row.ramp] !== '.' || tick - prev < 20)) throw Error('Unsafe ramp')
    if (row.items)
      for (const item of row.items)
        if (
          item.lane < 0 ||
          item.lane > 2 ||
          !Number.isFinite(item.z) ||
          Math.abs(item.tick - tick) > 9 ||
          item.y <= 0
        )
          throw Error('Unsafe pickup')
    last = pattern
    prev = tick
  }
  return true
}
export function applyVote(track, winner) {
  for (const row of track.rows)
    if (row.slot) {
      row.pattern = winner === 'JUMPS' ? 'ccc' : 'bbb'
      if (row.items)
        for (const item of row.items)
          item.y = winner === 'JUMPS' ? 2.5 - 0.04 * (item.tick - row.tick) ** 2 : 0.56
    }
}
