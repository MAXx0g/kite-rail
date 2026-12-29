import { VERSION, applyVote, distance, validate, routes, syncRoutes } from './course.js'
import { cleanGear, cleanName, validEmote } from './profile.js'
import { best } from './records.js'
import { dressLocal } from './roster.js'
import { match, step, move } from './rules.js'
import { Prediction } from './prediction.js'
import { io } from './vendor/socket.io.esm.min.js'

export class Local {
  constructor(mode, vote, runnerId, difficulty = 'standard', profile = {}) {
    this.index = 0
    this.mode = mode
    const type = mode === 'bot' ? 'classic' : mode
    const capacity = [2, 3, 4].includes(profile.capacity) ? profile.capacity : 4
    this.game = match(
      crypto.getRandomValues(new Uint32Array(1))[0],
      ['solo', 'trial', 'free'].includes(mode) ? 1 : capacity,
      vote,
      'JUMPS',
      { mode: type, difficulty },
    )
    this.game.best = best(type, difficulty)
    this.game.localIndex = this.index
    dressLocal(this.game, runnerId)
    this.game.state.players.forEach((p, i) =>
      Object.assign(p, {
        name: i ? '' : cleanName(profile.name),
        gear: cleanGear(i ? {} : profile.gear),
        equippedEmote: i
          ? (this.game.matchSeed + i) % 7
          : validEmote(profile.equippedEmote)
            ? profile.equippedEmote
            : 0,
        bot: i !== 0,
      }),
    )
    if (mode === 'solo') {
      const track = this.game.track
      const intro = [
        { tick: 80, pattern: '.c.', token: 1 },
        { tick: 170, pattern: 'bbb', token: 1 },
        { tick: 260, pattern: '.w.', token: 2 },
      ]
      track.rows = [
        ...intro.map((r) => ({ ...r, z: distance(r.tick, track), slot: 0 })),
        ...track.rows.filter((r) => r.tick >= 310),
      ]
      track.order = [
        ...intro.map((r, id) => ({ tick: r.tick, id, slot: 0 })),
        ...track.order.filter((r) => r.tick >= 310),
      ]
      validate(track)
    }
    this.start = performance.now() + 3000
  }
  input(dir) {
    const { state, frames } = this.game,
      p = state.players[0]
    move(p, dir, state.tick)
    // Inputs can arrive after the simulation sampled this exact tick.
    const frame = frames[state.tick]
    if (frame) {
      frame[1] = p.lane
      frame[2] = p.jump
      frame[3] = p.slide
    }
  }
  frame(now, afterTick) {
    // Keep an exact 50 ms boundary after subtracting fractional timer origins.
    const tick = (now - this.start) / 50 + 1e-9
    const s = this.game.state
    while (s.tick < Math.floor(tick) && !s.over) {
      step(this.game, this.mode === 'bot' || this.mode === 'rush')
      if (afterTick && !s.over) afterTick(s, s.tick, this.start + 50 * s.tick)
    }
    return s.over ? s.tick : tick
  }
  pause() {
    this.paused = performance.now()
  }
  resume() {
    this.start += performance.now() - this.paused
  }
  close() {}
}
export class Online {
  mode = 'room'
  seq = 0
  pending = []
  constructor(url, request, notify) {
    // Socket.IO derives ws/wss and polling URLs from the page's origin.
    // An explicit ws(s) origin still selects the raw WebSocket endpoint.
    this.url = url || location.origin
    this.legacy = /^wss?:/i.test(this.url)
    this.request = request
    this.notify = notify
    this.connect()
  }
  send(m) {
    if (this.legacy) {
      if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m))
    } else if (this.ws?.connected) this.ws.emit('rail', m)
  }
  connect() {
    let ws
    try {
      // One retry owner: the existing five-second seat recovery loop below.
      ws = this.ws = this.legacy
        ? new WebSocket(this.url)
        : io(this.url, {
            autoConnect: false,
            reconnection: false,
            forceNew: true,
            transports: ['websocket', 'polling'],
            tryAllTransports: true,
          })
    } catch {
      return queueMicrotask(() => this.fail('Invalid room server URL.'))
    }
    const timeout = setTimeout(() => disconnected(), this.token ? 1300 : 4000)
    const opened = () => this.send({ ...this.request, version: VERSION })
    const receive = (m) => {
      clearTimeout(timeout)
      if (this.closed || this.ws !== ws) return
      if (m.type === 'error') return this.fail(m.message)
      if (m.type === 'seat') {
        clearTimeout(this.expiry)
        this.index = m.index
        this.token = m.token
        this.request = { type: 'join', token: m.token, code: m.code }
        this.lost = 0
        if (this.game && !m.inMatch && !this.game.state.over) {
          this.game = null
          this.notify({ type: 'cancel' })
        }
      }
      if (m.type === 'cancel') this.game = null
      if (m.type === 'state') {
        if (!m.track && (!this.game || this.round !== m.start)) {
          ws.close()
          return
        }
        const fresh = m.track && (!this.game || this.round !== m.start)
        if (!fresh && m.state.tick < this.game.state.tick) return
        const now = performance.now()
        const reset = fresh || !!m.track || m.state.tick - this.game.state.tick >= 24
        if (fresh) {
          this.round = m.start
          this.seq = 0
          this.pending.length = 0
        }
        if (reset) {
          this.start = now + m.start - m.now
          this.prediction = new Prediction(m.state, this.index, this.start)
        } else {
          // Filter one-way jitter. Never retime a jump to match a late packet.
          const drift = now - this.start - (m.now - m.start)
          this.start += Math.max(-2, Math.min(2, drift * 0.04))
        }
        // A reconnect inside the same round keeps the existing rig and
        // camera origin. Only the authoritative pose and cursors change.
        const track = fresh ? m.track : this.game.track
        const s = m.state,
          p = s.players[this.index]
        const tracks = fresh ? routes(track, s.players) : this.game.tracks
        syncRoutes(tracks, s.players)
        if (s.winner && (fresh || !this.game.state.winner))
          for (const route of tracks) applyVote(route, s.winner)
        const ack = p.lastAckSeq ?? p.seq
        this.seq = Math.max(this.seq, ack)
        // Include the referee's three-tick burst queue in the expiry window.
        while (
          this.pending.length &&
          (reset ||
            p.out ||
            s.over ||
            this.pending[0].seq <= ack ||
            s.tick - this.pending[0].estTick > 15)
        )
          this.pending.shift()
        this.prediction.receive(
          s,
          !reset && this.game.state.players[this.index],
          this.pending.length > 0,
        )
        this.game = {
          prediction: this.prediction,
          localIndex: this.index,
          matchSeed: m.matchSeed,
          track,
          tracks,
          state: s,
          quickStart: !fresh && this.game?.quickStart,
        }
        if (fresh) this.notify({ type: 'start' })
        return
      }
      this.notify(m)
    }
    let ended = false
    const disconnected = () => {
      clearTimeout(timeout)
      if (ended) return
      ended = true
      ws.close()
      if (this.closed || this.ws !== ws) return
      this.pending.length = 0
      if (!this.token) return this.fail('Room server unavailable.')
      if (!this.lost) {
        this.lost = Date.now()
        this.expiry = setTimeout(() => this.fail('Connection lost. Your seat expired.'), 5000)
        this.notify({ type: 'lost' })
      }
      if (Date.now() - this.lost > 5000) return this.fail('Connection lost. Your seat expired.')
      setTimeout(() => {
        if (!this.closed) this.connect()
      }, 420)
    }
    if (this.legacy) {
      ws.onopen = opened
      ws.onmessage = (e) => {
        let packet
        try {
          packet = JSON.parse(e.data)
        } catch {
          return ws.close()
        }
        if (!packet || typeof packet.type !== 'string') return ws.close()
        receive(packet)
      }
      ws.onclose = disconnected
    } else {
      ws.on('connect', opened)
      ws.on('rail', receive)
      ws.on('disconnect', disconnected)
      ws.on('connect_error', disconnected)
      ws.connect()
    }
  }
  frame(now) {
    return this.prediction.frame(this.game, now, this.start)
  }
  input(dir, now = performance.now()) {
    const s = this.game.state,
      p = s.players[this.index]
    if (p.out || s.over || s.tick < 0 || this.lost || this.pending.length >= 12) return
    const estTick = Math.floor(this.frame(now))
    const a = {
      type: 'input',
      dir,
      seq: ++this.seq,
      timestamp: now,
      estTick,
      tickSeq: this.prediction.physics.seq,
      tickTime: this.prediction.physics.timestamp,
    }
    this.pending.push(a)
    move(p, dir, a.estTick)
    this.send(a)
  }
  fail(message) {
    if (this.closed) return
    this.close()
    this.notify({ type: 'error', message })
  }
  close() {
    clearTimeout(this.expiry)
    this.closed = true
    this.send({ type: 'leave' })
    this.ws?.close()
  }
}
