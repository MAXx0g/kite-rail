import { createServer } from 'node:http'
import { development, allowedOrigin, securityHeaders, serve } from './http.ts'
import { MAX_ROOMS, MAX_PACKET, IDLE_MS, reserve, hasCapacity, validPacket, alphabet } from './policy.ts'
import { randomInt, randomUUID } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import { Server } from 'socket.io'
import { dirs, match, move, step } from '../client/rules.js'
import { VERSION, levelOf } from '../client/course.js'
import { livePose } from '../client/motion.js'

import { runnerId, runners } from '../client/roster.js'
import { cleanGear, cleanName } from '../client/profile.js'

type Peer = { write: (packet: object) => void; close: (code?: number) => void }
type Seat = {
  queued: { seq: number; dir: string }[]
  round?: number
  runnerId: string
  name: string
  gear: ReturnType<typeof cleanGear>
  equippedEmote: number
  token: string
  presenceId: string
  ws: Peer | null
  ready: boolean
  until: number
  last: number
}
type Room = {
  code: string
  activity: number
  authorized?: Seat
  host?: Seat
  seats: (Seat | null)[]
  fillBots: boolean
  vote: boolean
  difficulty: string
  mode: string
  preset: string
  game: ReturnType<typeof match> | null
  start: number
}
const rooms = new Map<string, Room>()
const http = createServer(serve)
http.maxConnections = 320
http.headersTimeout = 10000
http.requestTimeout = 15000
http.keepAliveTimeout = 5000
const io = new Server(http, {
  serveClient: false,
  destroyUpgrade: false,
  maxHttpBufferSize: MAX_PACKET,
  connectTimeout: 5000,
  pingInterval: 2500,
  pingTimeout: 3000,
  allowRequest: (req, done) => done(null, allowedOrigin(req) && hasCapacity(req)),
})
// Socket.IO replaces the original request listener, so install these after attach.
http.prependListener('request', (req, res) => {
  for (const [key, value] of Object.entries(securityHeaders(req))) res.setHeader(key, value)
})
io.engine.on('headers', (headers, req) => Object.assign(headers, securityHeaders(req)))
io.engine.on('connection', (conn) => {
  const release = reserve(conn.request)
  if (!release) return conn.close(true)
  conn.once('close', release)
  // Include transport packets which never reach the game event handler.
  let credit = 64,
    stamp = Date.now()
  conn.on('packet', (packet: { type: string; data?: unknown }) => {
    if (packet.type !== 'message') return
    const now = Date.now()
    credit = Math.min(64, credit + Math.max(0, now - stamp) * 0.035) - 1
    stamp = now
    if (credit < 0 || typeof packet.data !== 'string') conn.close(true)
  })
})
// The original root WebSocket endpoint and Engine.IO share the HTTP listener.
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_PACKET,
  perMessageDeflate: false,
  verifyClient: ({ req }: { req: import('node:http').IncomingMessage }) =>
    allowedOrigin(req) && hasCapacity(req),
})
http.on('upgrade', (req, socket, head) => {
  if (req.url?.startsWith('/socket.io/')) return
  if (req.url?.split('?')[0] !== '/') return socket.destroy()
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
})
function send(ws: Peer | null, data: object) {
  ws?.write(data)
}
function writeLegacy(ws: WebSocket, data: object) {
  if (ws.readyState !== WebSocket.OPEN) return
  // Crossing the queue limit must trigger a full resync. Dropping the only
  // course or podium packet would leave the connection permanently stale.
  if (ws.bufferedAmount >= 65536) {
    ws.terminate()
    return
  }
  ws.send(JSON.stringify(data))
}
function broadcast(room: Room, data: object) {
  for (const s of room.seats) if (s) send(s.ws, data)
}
function appearance(packet: any, current?: Seat) {
  return {
    runnerId: runnerId(packet.runnerId, current?.runnerId),
    name: packet.name === undefined ? (current?.name ?? '') : cleanName(packet.name),
    equippedEmote: packet.equippedEmote ?? current?.equippedEmote ?? 0,
    gear: cleanGear(packet.gear === undefined ? current?.gear : packet.gear),
  }
}
function capacity(value: unknown, fallback = 4) {
  return value === 2 || value === 3 || value === 4 ? value : fallback
}
function botPreviews(r: Room) {
  const taken = new Set(r.seats.map((s) => s?.runnerId))
  return r.seats.map((s) => {
    if (s || !r.fillBots) return null
    const id = runners.find((runner) => !taken.has(runner.id))!.id
    taken.add(id)
    return { runnerId: id, name: '', gear: cleanGear({}), equippedEmote: taken.size % 7, bot: true }
  })
}
function sendSeat(r: Room, seat: Seat) {
  const inMatch = !!r.game && seat.round === r.start
  send(seat.ws, { type: 'seat', code: r.code, index: r.seats.indexOf(seat), token: seat.token, inMatch })
  return inMatch
}
// Preserve stable letter assignments unless an occupied seat would be
// removed. In that case move everyone together, retaining private tokens.
function resize(r: Room, size: number) {
  if (size === r.seats.length) return true
  if (r.seats.slice(size).some(Boolean)) {
    const occupied = r.seats.filter((s): s is Seat => s !== null)
    if (occupied.length > size) return false
    r.seats = occupied
    // A previously completed snapshot is indexed by the old seats.
    r.game = null
    for (const s of occupied) sendSeat(r, s)
  }
  while (r.seats.length < size) r.seats.push(null)
  r.seats.length = size
  return true
}
function lobby(r: Room) {
  if (!r.host?.ws) {
    r.host = r.seats.find((s): s is Seat => !!s?.ws)
    r.authorized = undefined
    if (r.host) r.host.ready = false
  }
  broadcast(r, {
    type: 'room',
    hostIndex: r.host ? r.seats.indexOf(r.host) : -1,
    code: r.code,
    vote: r.vote,
    difficulty: r.difficulty,
    mode: r.mode,
    preset: r.preset,
    capacity: r.seats.length,
    fillBots: r.fillBots,
    bots: botPreviews(r),
    seats: r.seats.map((s) =>
      s
        ? {
            presenceId: s.presenceId,
            online: !!s.ws,
            ready: s.ready,
            runnerId: s.runnerId,
            name: s.name,
            gear: s.gear,
            equippedEmote: s.equippedEmote,
          }
        : null,
    ),
  })
}
function snapshot(r: Room, full = false) {
  const { state, matchSeed } = r.game!
  return {
    type: 'state',
    matchSeed,
    state: {
      ...state,
      players: state.players.map((p) => ({ ...p, lastAckSeq: p.seq, ...livePose(p, state.tick) })),
    },
    track: full ? r.game!.track : undefined,
    start: r.start,
    now: Date.now(),
  }
}
function maybeBegin(r: Room) {
  if (r.game && !r.game.state.over) return
  if (!r.host?.ws || r.authorized !== r.host || !r.host.ready) return
  if (!r.seats.some(Boolean) || !r.seats.every((s) => (s ? s.ws && s.ready : r.fillBots))) return
  r.authorized = undefined
  const bots = botPreviews(r)
  const game = (r.game = match(randomInt(2 ** 32), r.seats.length, r.vote, r.preset, {
    mode: r.mode,
    difficulty: r.difficulty,
  }))
  game.botMask = 0
  // Copy cosmetics into the round snapshot. Later rematch choices only edit the seats.
  game.state.players.forEach((player, i) => {
    const { runnerId, name, gear, equippedEmote } = r.seats[i] ?? bots[i]!
    if (bots[i]) game.botMask |= 1 << i
    Object.assign(player, { runnerId, name, gear, equippedEmote, bot: !!bots[i] })
  })
  r.start = Date.now() + 3000
  for (const s of r.seats)
    if (s) {
      s.round = r.start
      s.queued.length = 0
      s.ready = false
      s.last = -100
    }
  broadcast(r, snapshot(r, true))
}
function advance(r: Room, now: number) {
  const g = r.game
  if (!g || g.state.over) return
  const target = Math.floor((now - r.start) / 50)
  while (g.state.tick < target && !g.state.over) {
    let lost = 0
    for (let i = 0; i < g.state.players.length; i++) {
      if (g.botMask & (1 << i)) continue
      const s = r.seats[i]
      if (!s || (!s.ws && s.until <= r.start + (g.state.tick + 1) * 50)) lost |= 1 << i
    }
    step(g, g.botMask !== 0, lost)
    // Deliver a burst in sequence at no more than one input per 50 ms.
    // Acknowledge only after applying, never when adding to this queue.
    if (!g.state.over)
      for (let i = 0; i < g.state.players.length; i++) {
        const seat = r.seats[i]
        if (!seat?.queued.length) continue
        const action = seat.queued.shift()!
        const p = g.state.players[i]
        seat.last = g.state.tick
        p.seq = action.seq
        move(p, action.dir, seat.last)
      }
    if (g.state.over) r.activity = now
    if (g.state.tick % 2 === 0 || g.state.over) broadcast(r, snapshot(r))
  }
}
io.on('connection', (socket) => {
  const close = () => socket.disconnect(true)
  let pending = 0
  socket.conn.on('drain', () => {
    pending = 0
  })
  const session = accept({
    close,
    write(packet) {
      if (++pending > 32) return void close()
      socket.emit('rail', packet)
    },
  })
  socket.on('rail', session.receive)
  socket.once('disconnect', session.leave)
})
wss.on('connection', (ws, req) => {
  const release = reserve(req)
  if (!release) return ws.terminate()
  ws.once('close', release)
  const session = accept({ write: (packet) => writeLegacy(ws, packet), close: (code) => ws.close(code) })
  let alive = true
  const timer = setInterval(() => {
    if (!alive) return ws.terminate()
    alive = false
    ws.ping()
  }, 3000)
  ws.on('pong', () => (alive = true))
  ws.on('error', () => ws.terminate())
  ws.on('message', (raw, binary) => {
    if (binary) return ws.close(1003)
    let packet
    try {
      packet = JSON.parse(raw.toString())
    } catch {
      return ws.close(1003)
    }
    session.receive(packet)
  })
  ws.once('close', () => {
    clearInterval(timer)
    session.leave()
  })
})
function accept(ws: Peer) {
  let room: Room | undefined,
    seat: Seat | undefined,
    budget = 45,
    stamp = Date.now()
  const timer = setTimeout(() => ws.close(), 3000)
  const error = (message: string) => send(ws, { type: 'error', message })
  function receive(m: any) {
    const now = Date.now()
    budget = Math.min(45, budget + (now - stamp) * 0.025) - 1
    stamp = now
    if (budget < 0) return ws.close(1008)
    if (!validPacket(m)) {
      if (!room) error(m?.type === 'join' ? 'Room not found. Check the code.' : 'Invalid room request.')
      return
    }
    if (!room) {
      let index: number
      if (m.version !== VERSION) return error('Track changed. Reload to play.')
      let r = rooms.get(m.code)
      if (m.type === 'create') {
        if (rooms.size >= MAX_ROOMS || process.memoryUsage().rss > 384 * 1024 * 1024)
          return error('Rooms full. Try again later.')
        let code
        do {
          code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
        } while (rooms.has(code))
        r = {
          code,
          activity: now,
          seats: Array(capacity(m.capacity)).fill(null),
          fillBots: m.fillBots === true,
          game: null,
          start: 0,
          vote: m.vote === true && m.mode !== 'rush',
          mode: m.mode === 'rush' ? 'rush' : 'classic',
          difficulty: levelOf(m.difficulty),
          preset: randomInt(2) ? 'JUMPS' : 'SLIDES',
        }
        rooms.set(code, r)
      } else if (m.type !== 'join') return
      if (!r) return error('Room not found. Check the code.')
      advance(r, now)
      if (m.token) {
        index = r.seats.findIndex((s) => s !== null && s.token === m.token && (!!s.ws || s.until > now))
        if (index < 0) return error('Your seat expired.')
        seat = r.seats[index]!
        const old = seat.ws
        seat.ws = ws
        old?.close()
      } else {
        if (r.game && !r.game.state.over) return error('Match in progress.')
        index = r.seats.indexOf(null)
        if (index < 0) return error('Room full.')
        seat = {
          queued: [],
          ws,
          ...appearance(m),
          token: randomUUID(),
          // Public lobby identity survives seat compaction. Never expose the reconnect token.
          presenceId: randomUUID(),
          ready: false,
          until: 0,
          last: -100,
        }
        r.seats[index] = seat
      }
      room = r
      r.activity = now
      clearTimeout(timer)
      const inMatch = sendSeat(r, seat)
      lobby(r)
      if (inMatch) send(ws, snapshot(r, true))
      return
    }
    const r = room
    if (!seat || seat.ws !== ws) return
    const index = r.seats.indexOf(seat)
    if (index < 0) return
    advance(r, now)
    const g = r.game
    if (m.type !== 'input') r.activity = now
    if (m.type === 'configure' || m.type === 'vote') {
      if ((g && !g.state.over) || r.host !== seat || seat.ready) {
        lobby(r)
        return
      }
      if (m.type === 'configure') {
        if (!resize(r, capacity(m.capacity, r.seats.length))) return lobby(r)
        if (typeof m.fillBots === 'boolean') r.fillBots = m.fillBots
        if (m.difficulty !== undefined) r.difficulty = levelOf(m.difficulty)
        if (m.mode !== undefined) r.mode = m.mode === 'rush' ? 'rush' : 'classic'
        if (r.mode === 'rush') r.vote = false
      } else if (r.mode === 'classic' && typeof m.enabled === 'boolean') r.vote = m.enabled
      r.authorized = undefined
      for (const s of r.seats) if (s) s.ready = false
      lobby(r)
      return
    }
    if (m.type === 'choose' && !seat.ready && (!g || g.state.over)) {
      Object.assign(seat, appearance(m, seat))
      lobby(r)
    }
    if (m.type === 'start' && r.host !== seat) return
    if ((m.type === 'ready' || m.type === 'start') && (!g || g.state.over)) {
      // Older clients use the host's Ready button as their start request.
      // Guests can acknowledge readiness but cannot authorize the round.
      if (r.host === seat) r.authorized = m.loaded ? seat : undefined
      if (!seat.ready) Object.assign(seat, appearance(m, seat))
      seat.ready = m.loaded === true
      lobby(r)
      maybeBegin(r)
    }
    if (m.type === 'input' && g && !g.state.over && g.state.tick >= 0) {
      const t = g.state.tick,
        p = g.state.players[index]
      if (
        p.out ||
        !dirs.includes(m.dir) ||
        !Number.isSafeInteger(m.seq) ||
        m.seq <= (seat.queued.at(-1)?.seq ?? p.seq) ||
        m.seq > p.seq + 64
      )
        return
      // Up to 250 ms each way plus one broadcast interval. Never roll
      // back contacts or awards, even for a delayed but valid command.
      if (!Number.isInteger(m.estTick) || t - m.estTick > 12 || m.estTick - t > 8) return
      if (t === seat.last) {
        if (seat.queued.length < 3) seat.queued.push({ seq: m.seq, dir: m.dir })
        return
      }
      p.seq = m.seq
      seat.last = t
      move(p, m.dir, t)
    }
    if (m.type === 'leave') {
      seat.until = -1
      ws.close()
    }
  }
  function leave() {
    clearTimeout(timer)
    if (!room || !seat || seat.ws !== ws) return
    const r = room
    advance(r, Date.now())
    seat.ws = null
    seat.queued.length = 0
    seat.ready = false
    if (r.game && r.game.state.tick < 0) {
      r.game = null
      broadcast(r, { type: 'cancel' })
    }
    if (seat.until === -1) r.seats[r.seats.indexOf(seat)] = null
    else seat.until = Date.now() + 5000
    lobby(r)
    maybeBegin(r)
  }
  return { receive, leave }
}
setInterval(() => {
  const now = Date.now()
  for (const r of rooms.values()) {
    advance(r, now)
    if ((!r.game || r.game.state.over) && now - r.activity > IDLE_MS) {
      rooms.delete(r.code)
      for (const seat of r.seats)
        if (seat?.ws) {
          const peer = seat.ws
          seat.ws = null
          peer.write({ type: 'error', message: 'Room expired after inactivity.' })
          peer.close(1001)
        }
      continue
    }
    for (let i = 0; i < r.seats.length; i++) {
      const s = r.seats[i]
      if (s && !s.ws && s.until <= now) {
        r.seats[i] = null
        lobby(r)
        maybeBegin(r)
      }
    }
    if (!r.seats.some(Boolean)) rooms.delete(r.code)
  }
}, 10).unref()
http.listen(
  Number(process.env.PORT || 8080),
  development ? '127.0.0.1' : process.env.HOST || '0.0.0.0',
  () => {
    const bound = http.address()
    console.log('KITE RAIL listening on port', bound && typeof bound === 'object' ? bound.port : bound)
  },
)
