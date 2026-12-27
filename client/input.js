import { canJump } from './motion.js'
// Classify once per pointer. For close diagonals wait for more evidence
// until release, then resolve to the stronger component.
export function direction(x, y, up = false) {
  const w = Math.abs(x),
    h = Math.abs(y)
  if (Math.max(w, h) < 24 || (!up && Math.max(w, h) < Math.min(w, h) * 1.18)) return ''
  return w >= h ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up'
}
export class IntentBuffer {
  queue = []
  last = -100
  reset() {
    this.queue.length = 0
    this.last = -100
  }
  push(dir, now) {
    // A dive explicitly cancels any pending re-jump. A later up swipe
    // remains a new action and can still pop out of the slide.
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].until < now || (dir === 'down' && this.queue[i].dir === 'up'))
        this.queue.splice(i, 1)
    }
    if (this.queue.length < 5) this.queue.push({ dir, since: now, until: now + 180 })
  }
  fire(player, tick, now) {
    const t = Math.floor(tick)
    if (player.out || t < 0) return ''
    for (let i = 0; i < this.queue.length; i++) {
      const a = this.queue[i],
        d = a.dir
      if (now > a.until) {
        this.queue.splice(i--, 1)
        continue
      }
      if (now < a.since || t <= this.last) continue
      if (d === 'up' && !canJump(player, t)) continue
      if ((d === 'left' || d === 'right') && t < player.moveAt) continue
      this.queue.splice(i--, 1)
      if ((d === 'left' && player.lane === 0) || (d === 'right' && player.lane === 2)) continue
      this.last = t
      return d
    }
    return ''
  }
}
