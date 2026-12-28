import {
  course,
  applyVote,
  random,
  END,
  DEATH,
  distance,
  syncRoutes,
  seatSeed,
  routes,
} from './course.js'
import { deckTopY, trains, trainPart, rampHeight, stepTolerance } from './train.js'
import { active, collect, removePower, updatePower } from './powers.js'
import { bots } from './ai.js'
import { canJump, clearance, flightTicks } from './motion.js'
export function sudden(track, t) {
  return (
    t >= 0 && (track.mode === 'rush' || (track.mode !== 'free' && track.mode !== 'trial' && t >= DEATH))
  )
}
export const dirs = ['left', 'right', 'up', 'down']
export function match(seed, count = 4, vote = false, preset = 'JUMPS', options = {}) {
  const game = {
    matchSeed: seed,
    botMask: 14,
    frames: [],
    track: course(seed, vote, preset, options),
    rng: random(seed ^ 784),
    state: {
      tick: -60,
      meters: 0,
      progress: 0,
      flow: 0,
      slowUntil: 0,
      penalty: 0,
      score: 0,
      streak: 0,
      multiplier: 1,
      bonus: 0,
      finishMs: 0,
      over: false,
      winner: '',
      next: 0,
      players: Array.from({ length: count }, (_, i) => ({
        id: 'ABCD'[i],
        seatSeed: seatSeed(seed, i),
        coins: 0,
        progress: 0,
        rate: 1,
        roof: 0,
        roofLane: -1,
        blockedTrain: -1,
        roofFall: 0,
        leftRoofAt: -99,
        springJump: false,
        jumpBase: 0,
        powerMask: 0,
        powerEnds: { surge: 0, spring: 0, magnet: 0, shield: 0 },
        powerSince: { surge: -100, spring: -100, magnet: -100, shield: -100 },
        surgeStart: -100,
        shieldBreak: -100,
        power: '',
        powerUntil: 0,
        smashTick: -100,
        pickupTick: -100,
        next: 0,
        lane: 1,
        moveAt: -1,
        queued: 0,
        jump: -99,
        slide: -99,
        hits: 0,
        tokens: 0,
        until: 0,
        out: false,
        cause: '',
        hitCause: '',
        hitTick: -1,
        outTick: -1,
        rank: 0,
        seq: 0,
      })),
    },
  }
  return { ...game, tracks: routes(game.track, game.state.players) }
}
export function move(p, dir, t) {
  if (p.out || t < 0) return
  if (dir === 'down') {
    p.jump = -99
    p.jumpBase = 0
    p.springJump = false
    p.slide = t
  }
  if (dir === 'up' && canJump(p, t)) {
    p.slide = -99
    p.jump = t
    p.jumpBase = p.roof || 0
    p.springJump = active(p, 'spring') && (p.powerEnds?.spring || p.powerUntil) > t
  }
  if (dir === 'left' || dir === 'right') {
    const d = dir === 'left' ? -1 : 1
    if (t < p.moveAt) {
      p.queued = d
      return
    }
    p.queued = 0
    const lane = p.lane + d
    if (lane >= 0 && lane < 3) {
      p.lane = lane
      p.moveAt = t + 4
    }
  }
}
export function advanceLane(p, t) {
  if (p.queued && t >= p.moveAt) move(p, p.queued < 0 ? 'left' : 'right', t)
}
function surface(p, row, t, progress, track, prevY, supported) {
  if (row?.ramp == null || Math.abs(row.tick - progress) >= 20) return false
  const z = distance(progress, track) - row.z
  const part = trainPart(row, p.lane, z)
  if (!part) return false
  const train = trains[part.lane]
  const onRamp = part === train.ramp
  const above = Math.max(prevY, p.roof + clearance(p, t)) >= part.deckTopY - stepTolerance
  // Keep support across the coupler, even when a boosted tick skips
  // the entire gap. Never grant a free elevator from underneath it.
  if (!onRamp && !above && !(supported && part === train.first)) {
    if (part === train.coupler || part === train.wagon || p.blockedTrain === row.tick) return false
    p.blockedTrain = row.tick
    return true
  }
  p.roofLane = part.lane
  p.roofFall = 0
  p.roof = onRamp ? rampHeight(part, z) : part.deckTopY
  return false
}
// Both the referee and the predicting client simulate the same deck contacts.
// Item awards and collisions stay exclusively in step().
export function advanceSurface(p, t, progress, route, next) {
  advanceLane(p, t)
  const prevY = p.roof + clearance(p, t - 1)
  const supported = p.roofLane === p.lane && !p.roofFall
  p.roofLane = -1
  if (p.roof > 0) {
    if (!p.roofFall) p.leftRoofAt = t
    p.roofFall += 0.08
    p.roof = Math.max(0, p.roof - p.roofFall)
    if (!p.roof) p.roofLane = -1
  }
  return (
    surface(p, route.rows[next - 1], t, progress, route, prevY, supported) ||
    surface(p, route.rows[next], t, progress, route, prevY, supported)
  )
}
export function landOnDeck(p, t) {
  if (p.roof > 0 && p.jump >= 0 && t - p.jump > flightTicks(p) / 2 && !clearance(p, t)) {
    p.jump = -99
    p.springJump = false
    p.jumpBase = 0
  }
}
function pickUp(p, row, t, from) {
  if (!row.items) return
  const age = t - p.jump
  for (let j = 0; j < row.items.length; j++) {
    const item = row.items[j]
    if (item.tick <= from || item.tick > p.progress) continue
    if (item.kind === 'coin') {
      if (
        active(p, 'magnet') ||
        (item.lane === p.lane && (item.y < 1.5 || p.roof >= item.y - 1.65 || (age >= 2 && age <= 16)))
      )
        p.coins++
    } else if (item.lane === p.lane) {
      collect(p, item.kind, t)
    }
  }
}
function hit(p, h, t, track, variant) {
  if (
    !h ||
    h === '.' ||
    (h === 'c' &&
      ((p.jumpBase > 0 && clearance(p, t) >= 0.7) ||
        (t - p.jump >= 2 && t - p.jump <= flightTicks(p) - 2))) ||
    (h === 'w' &&
      (variant === 'roof' ? p.roof >= deckTopY : p.springJump && t - p.jump >= 5 && t - p.jump <= 19)) ||
    (h === 'b' && t - p.slide < 16)
  )
    return false
  if (active(p, 'surge') || active(p, 'shield')) {
    if (!active(p, 'surge')) {
      removePower(p, 'shield')
      p.shieldBreak = t
    }
    p.smashTick = t
    return false
  }
  p.hits++
  p.hitCause = { b: 'Hit low beam', c: 'Hit crate', w: 'Hit lane barrier', t: 'Hit trolley' }[h]
  p.hitTick = t
  if (variant === 'gap' && h === 'c') p.hitCause = 'Missed the gap'
  if (variant === 'stripe' && h === 'c') p.hitCause = 'Hit striped rail'
  if (variant === 'roof' && h === 'w') p.hitCause = 'Hit freight coach'
  if (variant === 'split' && h !== '.') p.hitCause = 'Hit split gate'
  p.suddenHit = sudden(track, t)
  if (track.mode === 'trial') return true
  if (sudden(track, t) || t < p.until) {
    p.out = true
    p.cause = { b: 'Hit low beam', c: 'Hit cargo crate', w: 'Hit barricade', t: 'Hit trolley' }[h]
    if (variant) p.cause = p.hitCause
  } else p.until = t + 160
  return true
}
function compare(a, b) {
  return a.hits - b.hits || b.tokens - a.tokens
}
function place(group, offset) {
  group.sort(compare)
  for (let i = 0; i < group.length; i++) {
    group[i].rank = i && !compare(group[i - 1], group[i]) ? group[i - 1].rank : offset + i + 1
  }
}
export function step(game, ai = false, forfeits = 0) {
  const { track, state: s } = game
  if (s.over) return
  const t = ++s.tick
  if (t < 0) return
  const trial = track.mode === 'trial',
    free = track.mode === 'free'
  const before = s.meters
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i]
    if (p.out) continue
    updatePower(p, t)
    if (!i) p.next = s.next
    p.progress = trial
      ? s.progress + (t === 0 ? 0 : t < s.slowUntil ? 0.64 : 1 + s.flow)
      : Math.max(t, p.progress + (t === 0 ? 0 : p.rate))
    const gen = game.tracks[i].generator
    if (gen && p.progress >= gen.limit - 180 && track.rows[0]?.z != null) {
      const nextRow = game.tracks[i].rows[p.next]
      syncRoutes(game.tracks, s.players)
      p.next = Math.max(0, game.tracks[i].rows.indexOf(nextRow))
    }
    if (!i) s.next = p.next
  }
  s.progress = s.players[0].progress
  s.meters = distance(s.progress, track)
  if (ai) bots(game, move)
  let left = 0,
    fallen = null,
    votes = 0
  const scripted = track.rows[0]?.z == null && track.rows.length > 0
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i]
    // Unpositioned, hand-scripted drills use a common pattern sheet.
    const route = scripted ? track : game.tracks[i]
    // A seek into a race must not replay contacts from skipped ticks.
    if (!trial) while (route.rows[p.next]?.tick < t) p.next++
    const row = route.rows[p.next]
    const contact = row && p.progress >= row.tick
    if (p.out) continue
    const blocked = advanceSurface(p, t, p.progress, route, p.next)
    const prev = route.rows[p.next - 1]
    const from = trial ? s.progress - (t < s.slowUntil ? 0.64 : 1 + s.flow) : p.progress - p.rate
    if (prev && p.progress - prev.tick < 20) pickUp(p, prev, t, from)
    if (row && row.tick - p.progress < 20) pickUp(p, row, t, from)
    if (contact) {
      p.next++
      p.contactTick = t
      if (!i) {
        s.next = p.next
        s.contactTick = t
      }
    }
    if (forfeits & (1 << i)) {
      p.out = true
      p.cause = 'Disconnected'
    } else if (blocked) {
      if (hit(p, 'w', t, route, 'roof') && trial) {
        s.penalty += 2000
        s.flow = 0
        s.slowUntil = t + 21
      }
    } else if (contact) {
      const crashed = hit(p, row.pattern[p.lane], t, route, row.variant)
      const collected = !crashed && p.lane === row.token
      if (collected) p.tokens++
      if (free) {
        s.streak = collected ? s.streak + 1 : 0
        s.multiplier = 1 + Math.min(4, Math.floor(s.streak / 3))
        if (collected) s.bonus += 100 * s.multiplier
      }
      if (trial) {
        if (crashed) {
          s.penalty += 2000
          s.flow = 0
          s.slowUntil = t + 21
        } else s.flow = Math.min(0.09, s.flow + (collected ? 0.02 : 0.01))
      }
    }
    // Touchdown on a raised deck can be earlier than the flat-ground timer.
    landOnDeck(p, t)
    if (p.out) {
      p.outTick = t
      ;(fallen ??= []).push(p)
    } else {
      left++
      votes += 1 - p.lane
    }
  }
  if (free) s.score = Math.floor(s.meters * 10) + s.bonus
  if (trial) {
    if (s.meters >= 1000) {
      s.finishMs = Math.round((t - 1 + (1000 - before) / (s.meters - before)) * 50) + s.penalty
      s.meters = 1000
    }
    const p = s.players[0]
    if (p.roof > 0) (game.roofs ??= {})[t] = p.roof
    game.frames.push([Math.round(s.meters * 100) / 100, p.lane, p.jump, p.slide, s.penalty])
  }
  if (track.vote && t === 760) {
    s.winner = votes === 0 ? track.preset : votes > 0 ? 'JUMPS' : 'SLIDES'
    for (const route of game.tracks) applyVote(route, s.winner)
  }
  if (fallen) place(fallen, left)
  if (
    left === 0 ||
    (left === 1 && s.players.length > 1) ||
    (trial ? s.finishMs : (scripted || track.mode === 'solo') && t >= END)
  ) {
    place(
      s.players.filter((p) => !p.out),
      0,
    )
    s.over = true
  }
}
