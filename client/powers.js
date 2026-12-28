// Absolute referee ticks survive missed snapshots, spectator changes and reconnects.
export const powerBits = { surge: 1, spring: 2, magnet: 4, shield: 8 }
export const durations = { surge: 100, spring: 160, magnet: 160, shield: 240 }
export const powerKinds = Object.keys(powerBits)
export function active(p, kind) {
  return !!((p?.powerMask || powerBits[p?.power]) & powerBits[kind])
}
export function expires(p, kind) {
  return p.powerEnds?.[kind] || (p.power === kind ? p.powerUntil : 0)
}
export function collect(p, kind, t) {
  if (!powerBits[kind]) return
  if (kind === 'surge' && !active(p, kind)) p.surgeStart = t
  p.powerMask |= powerBits[kind]
  p.powerEnds[kind] = t + durations[kind]
  p.powerSince[kind] = t
  p.pickupTick = t
  // Compatibility fields for older replay readers.
  p.power = kind
  p.powerUntil = p.powerEnds[kind]
}
export function removePower(p, kind) {
  p.powerMask &= ~powerBits[kind]
  p.powerEnds[kind] = 0
  if (p.power === kind) {
    p.power = ''
    for (const candidate of powerKinds)
      if (p.powerEnds[candidate] && (!p.power || p.powerSince[candidate] > p.powerSince[p.power]))
        p.power = candidate
    p.powerUntil = p.powerEnds[p.power] || 0
  }
}
export function updatePower(p, t) {
  // Import a single-power legacy frame once.
  if (p.power && !(p.powerMask & powerBits[p.power])) {
    p.powerMask |= powerBits[p.power]
    p.powerEnds[p.power] = p.powerUntil || t + durations[p.power]
    p.powerSince[p.power] = t
  }
  if (p.powerMask)
    for (const k of powerKinds) {
      if (p.powerEnds[k] && t >= p.powerEnds[k]) removePower(p, k)
    }
  const left = p.powerEnds.surge - t
  p.rate = left > 0 ? 1 + 0.38 * Math.min(1, left / 18, (t - p.surgeStart + 1) / 6) : 1
}
