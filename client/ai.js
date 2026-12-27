import { difficulties } from './course.js'
export const rivals = [
  { name: 'Hunter', reward: 1.5, travel: 0.23, risk: 0.14, error: 1.16 },
  { name: 'Clutch', reward: 0.48, travel: 0.39, risk: 0.42, error: 0.92 },
  { name: 'All-rounder', reward: 0.86, travel: 0.3, risk: 0.29, error: 1 },
]
// Discounted path cost over three section clusters, with three ending lanes
// per row. Recompute only when committing to the next obstacle.
export function path(rows, index, player, style, warned) {
  let end = index,
    clusters = 0,
    prev
  while (end < rows.length && end - index < 12) {
    const r = rows[end]
    if (end === index || r.section !== prev || r.start) {
      if (++clusters > 3) break
    }
    prev = r.section
    end++
  }
  let future = [0, 0, 0],
    pick = player.lane
  for (let j = end - 1; j >= index; j--) {
    const r = rows[j],
      scores = []
    for (let from = 0; from < 3; from++) {
      let best = -Infinity
      for (let to = 0; to < 3; to++) {
        const h = r.pattern[to]
        if (h === 'w' || h === 't') continue
        const forced = j + 1 < end && 'wt'.includes(rows[j + 1].pattern[to])
        const cost =
          style.travel * Math.abs(to - from) +
          (h === '.' ? 0 : style.risk) +
          (forced ? style.risk * 0.48 : 0)
        const score =
          (to === r.token ? style.reward * (warned ? 0.53 : 1) : 0) - cost + 0.79 * future[to]
        if (score > best) {
          best = score
          if (j === index && from === player.lane) pick = to
        }
      }
      scores.push(best)
    }
    future = scores
  }
  return pick
}
export function bots(game, move) {
  const { track, state: s, rng } = game,
    t = s.tick
  const level = difficulties.indexOf(track.difficulty)
  const memory = (game.plans ??= [])
  for (let i = 0; i < s.players.length; i++) {
    if (!(game.botMask & (1 << i))) continue
    const p = s.players[i],
      style = rivals[(i + 2) % 3]
    if (p.out) continue
    const rows = game.tracks[i].rows,
      row = rows[p.next]
    if (track.vote && t === 718) move(p, rng() < 0.5 ? 'left' : 'right', t)
    if (!row || row.tick <= p.progress || row.tick - p.progress > 20) continue
    const remaining = row.tick - p.progress
    let plan = memory[i]
    if (plan?.row !== row) {
      const lane = path(rows, p.next, p, style, t < p.until)
      const pressure = t >= 1600 ? 1.75 : 1 + t / 4300
      const fail =
        [0.135, 0.062, 0.032][level] * style.error * pressure * (i === 2 && t > 1100 ? 0.64 : 1)
      const hesitant = rng() < fail
      plan = memory[i] = {
        row,
        lane,
        start: Math.min(remaining, 14 + level + Math.floor(rng() * 4)),
        action: Math.min(remaining - 1, 6 + Math.floor(rng() * 5)),
        hesitant,
        acted: false,
      }
    }
    if (remaining > plan.start) continue
    // A hesitation delays a dodge or misses a vault. Never write a lane,
    // grant invulnerability, or change the referee's cooldowns.
    if (plan.hesitant && (row.pattern[p.lane] === 'w' || row.pattern[p.lane] === 't')) continue
    if (p.lane !== plan.lane && t >= p.moveAt) {
      move(p, p.lane < plan.lane ? 'right' : 'left', t)
      continue
    }
    if (!plan.acted && !plan.hesitant && remaining <= plan.action) {
      const h = row.pattern[plan.lane]
      if (h === 'b' || h === 'c') move(p, h === 'c' ? 'up' : 'down', t)
      plan.acted = true
    }
  }
}
