import { io } from 'socket.io-client'
import assert from 'node:assert/strict'
import { VERSION, routes } from '../client/course.js'

const url = process.env.BASE_URL || 'http://127.0.0.1:8080'
const peers = []
function waitFor(socket, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Missing room event')), 12000)
    const receive = (packet) => {
      if (packet.type !== 'error' && !predicate(packet)) return
      clearTimeout(timer)
      socket.off('rail', receive)
      if (packet.type === 'error') reject(new Error(packet.message))
      else resolve(packet)
    }
    socket.on('rail', receive)
  })
}
async function join(request, transport = 'websocket') {
  const socket = io(url, { transports: [transport], reconnection: false, forceNew: true })
  peers.push(socket)
  const seat = waitFor(socket, (m) => m.type === 'seat')
  socket.emit('rail', { version: VERSION, ...request })
  return seat
}
// Local test referee only. Each seat has an independently seeded track.
const scenarios = ['ramp', 'front', 'side']
assert.ok(/^http:\/\/(127\.0\.0\.1|localhost):/.test(url))
for (let attempt = 0; attempt < 32 && scenarios.length; attempt++) {
  try {
    const { code } = await join({ type: 'create', capacity: 4, mode: 'classic', vote: false })
    for (let i = 1; i < 4; i++) await join({ type: 'join', code })
    const start = waitFor(peers[0], (m) => m.type === 'state' && m.track)
    for (const peer of peers) peer.emit('rail', { type: 'ready', loaded: true })
    const { track, state } = await start
    const tests = []
    for (const [i, route] of routes(track, state.players).entries()) {
      if (!scenarios.length) break
      const row = route.rows[0]
      if (row.ramp == null) continue
      const type = scenarios.shift()
      const lane =
        type === 'ramp' ? row.ramp : type === 'front' ? row.pattern.indexOf('w') : row.ramp + 1
      tests.push({ i, lane, type })
    }
    if (!tests.length) continue
    const at = async (t) =>
      (await waitFor(peers[0], (m) => m.type === 'state' && m.state.tick >= t)).state
    const command = (i, dir, seq, estTick) => peers[i].emit('rail', { type: 'input', dir, seq, estTick })
    const live = await at(15)
    for (const { i, lane } of tests)
      if (lane !== 1) command(i, lane === 0 ? 'left' : 'right', 1, live.tick)
    const first = await at(80)
    for (const { i, type } of tests) if (type === 'side') command(i, 'left', 2, first.tick)
    const second = await at(88)
    for (const { i, lane, type } of tests) {
      const a = first.players[i],
        b = second.players[i]
      if (type === 'ramp') {
        assert.equal(a.y, 2.4)
        assert.equal(b.y, 2.4)
        assert.equal(b.hits, 0)
        command(i, 'up', 2, second.tick)
      }
      if (type === 'front') {
        assert.equal(a.hits, 1)
        assert.ok(a.progress < 80)
        assert.equal(b.hits, 1)
        assert.equal(b.roof, 2.4)
      }
      if (type === 'side') {
        assert.equal(b.lane, lane)
        assert.equal(b.bumpSide, -1)
        assert.equal(b.hits, 1)
        assert.ok(b.warnTimer > 0)
      }
      console.log('Live WebSocket verified', type)
    }
    const jump = await at(93)
    for (const { i, type } of tests) if (type === 'ramp') assert.ok(jump.players[i].y > 2.4)
  } finally {
    for (const peer of peers) {
      peer.emit('rail', { type: 'leave' })
      peer.disconnect()
    }
    peers.length = 0
  }
}
assert.deepEqual(scenarios, [])
