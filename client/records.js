import { VERSION } from './course.js'
export const modes = {
  classic: ['Knockout', 'Last runner standing wins.'],
  free: ['Free Run', 'Keep the kite streak alive through festival night.'],
  trial: ['Time Trials', 'Race your ghost over 1,000 m. Each hit adds 2s.'],
  rush: ['Sudden Death Rush', 'One hit and you’re out.'],
  solo: ['Solo Practice', 'Learn each obstacle at your own pace.'],
}
export function clockTime(ms) {
  const cs = Math.round(ms / 10)
  return Math.floor(cs / 6000) + ':' + ((cs % 6000) / 100).toFixed(2).padStart(5, '0')
}
export const limits = {
  standard: [53500, 57500, 63000],
  hard: [47800, 51500, 57000],
  pro: [43600, 47000, 53000],
}
export function medal(ms, level) {
  return ['Gold', 'Silver', 'Bronze'][limits[level].findIndex((goal) => ms <= goal)] || 'Finisher'
}
const key = (mode, level) => 'kr.' + VERSION + '.' + mode + '.' + level
export function best(mode, level, storage) {
  try {
    const db = storage || globalThis.window?.localStorage
    const data = JSON.parse(db.getItem(key(mode, level)) ?? db.getItem('kr.kr-3.' + mode + '.' + level))
    if (!data || !Number.isFinite(data.ms) || data.ms <= 0) return null
    if (!Number.isInteger(data.rank) || data.rank < 1 || data.rank > 4 || !Number.isInteger(data.tokens))
      return null
    if (mode === 'free' && (!Number.isFinite(data.score) || !Number.isFinite(data.distance))) return null
    if (
      mode === 'trial' &&
      (!Array.isArray(data.frames) ||
        data.frames.length < 2 ||
        data.frames.length > 3000 ||
        data.frames.at(-1)?.[0] !== 1000 ||
        data.frames.some(
          (a, i) =>
            !Array.isArray(a) ||
            a.length !== 5 ||
            !a.every(Number.isFinite) ||
            !Number.isInteger(a[1]) ||
            a[1] < 0 ||
            a[1] > 2 ||
            (i && (a[0] < data.frames[i - 1][0] || a[4] < data.frames[i - 1][4])),
        ))
    )
      return null
    return data
  } catch {
    return null
  }
}
export function record(game, index, storage) {
  const { track, state: s } = game,
    p = s.players[index],
    mode = track.mode,
    level = track.difficulty
  const old = best(mode, level, storage)
  const ms = mode === 'trial' ? s.finishMs : Math.max(1, (p.out ? p.outTick : s.tick) * 50)
  const entry = { ms, rank: p.rank, tokens: p.tokens }
  let improved =
    !old ||
    p.rank < old.rank ||
    (p.rank === old.rank && (ms > old.ms || (ms === old.ms && p.tokens > old.tokens)))
  if (mode === 'trial') {
    entry.frames = game.frames
    if (game.roofs) entry.roofs = game.roofs
    entry.runnerId = p.runnerId
    improved = !!s.finishMs && (!old || ms < old.ms)
  } else if (mode === 'free') {
    entry.distance = Math.max(old?.distance || 0, Math.floor(s.meters))
    entry.score = Math.max(old?.score || 0, s.score)
    improved = !old || entry.distance > old.distance || entry.score > old.score
  }
  if (!improved) return { best: old, improved: false }
  try {
    ;(storage || globalThis.window?.localStorage).setItem(key(mode, level), JSON.stringify(entry))
    return { best: entry, improved: true, first: !old }
  } catch {
    return { best: entry, improved: true, unsaved: true }
  }
}
export function summary(mode, data) {
  if (!data) return 'No record yet'
  if (mode === 'trial') return 'Best ' + clockTime(data.ms)
  if (mode === 'free') return data.distance + ' m · ' + data.score + ' pts'
  return (
    (mode === 'solo' ? 'Best ' : '#' + data.rank + ' · ') +
    (data.ms / 1000).toFixed(1) +
    's · ◆ ' +
    data.tokens
  )
}
// The ghost and split share the penalty-adjusted race clock. A recorded
// penalty holds the ghost at the point of impact until its clock catches up.
export function replayTick(frames, ms) {
  let lo = 0,
    hi = frames.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (mid * 50 + frames[mid][4] <= ms) lo = mid
    else hi = mid
  }
  return lo + Math.min(1, Math.max(0, (ms - lo * 50 - frames[lo][4]) / 50))
}
export function split(frames, d, ms) {
  let lo = 0,
    hi = frames.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (frames[mid][0] < d) lo = mid
    else hi = mid
  }
  const a = frames[lo],
    b = frames[hi],
    f = Math.max(0, Math.min(1, (Math.round(d * 100) / 100 - a[0]) / (b[0] - a[0] || 1)))
  return ms - ((lo + f) * 50 + (f < 1 ? a[4] : b[4]))
}
