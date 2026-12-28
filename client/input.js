import { canJump } from './motion.js'
// Gameplay resolves diagonals on the threshold-crossing move.
export function direction(x, y, dominant = false) {
  const w = Math.abs(x),
    h = Math.abs(y)
  if (Math.max(w, h) < 24 || (!dominant && Math.max(w, h) < Math.min(w, h) * 1.18)) return ''
  return w >= h ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up'
}
// Suppress repeats during a long straight swipe. Follow the finger along
// the fired axis so a turn or reversal can start anywhere on that stroke.
export function drag(anchor, x, y) {
  const d = direction(x - anchor.x, y - anchor.y, true)
  if (!d) return ''
  const repeat = d === anchor.last
  if (!repeat || d === 'left' || d === 'right') anchor.x = x
  if (!repeat || d === 'up' || d === 'down') anchor.y = y
  anchor.last = d
  return repeat ? '' : d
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
  fire(player, tick, now, allowChain = false) {
    const t = Math.floor(tick)
    if (player.out || t < 0) return ''
    for (let i = 0; i < this.queue.length; i++) {
      const a = this.queue[i],
        d = a.dir
      if (now > a.until) {
        this.queue.splice(i--, 1)
        continue
      }
      const lateral = d === 'left' || d === 'right'
      if (now < a.since || t < this.last ||
          (t === this.last && (!allowChain || lateral === this.lateral))) continue
      if (d === 'up' && !canJump(player, tick)) continue
      if ((d === 'left' || d === 'right') && t < player.moveAt) continue
      this.queue.splice(i--, 1)
      if ((d === 'left' && player.lane === 0) || (d === 'right' && player.lane === 2)) continue
      this.lateral = lateral
      this.last = t
      return d
    }
    return ''
  }
}
