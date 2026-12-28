import { io } from 'socket.io-client'
import assert from 'node:assert/strict'
import { VERSION } from '../client/course.js'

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
try {
  const host = await join({ type: 'create', mode: 'rush', difficulty: 'hard' })
  const request = { type: 'join', code: host.code }
  const guest = await join(request, 'polling')
  const identities = waitFor(peers[0], (m) => m.type === 'room' && m.seats.filter(Boolean).length === 4)
  await join(request)
  await join(request)
  const { seats } = await identities
  assert.ok(seats.every((s) => s.presenceId && !s.token))
  assert.equal(new Set(seats.map((s) => s.presenceId)).size, 4)
  assert.notEqual(seats[0].presenceId, host.token)
  const starts = peers.map((socket) => waitFor(socket, (m) => m.type === 'state' && m.track))
  for (const peer of peers) peer.emit('rail', { type: 'ready', loaded: true })
  const matches = await Promise.all(starts)
  for (const match of matches) {
    assert.equal(match.matchSeed, match.track.seed)
    assert.equal(new Set(match.state.players.map((p) => p.seatSeed)).size, 4)
    assert.equal(match.start, matches[0].start)
    assert.equal(match.track.mode, 'rush')
    assert.deepEqual(match.track, matches[0].track)
  }
  const live = await waitFor(peers[0], (m) => m.type === 'state' && m.state.tick >= 0)
  const ack = waitFor(peers[3], (m) => m.type === 'state' && m.state.players[0].seq === 1)
  peers[0].emit('rail', { type: 'input', dir: 'left', seq: 1, estTick: live.state.tick })
  assert.equal((await ack).state.players[0].lane, 0)
  const jumping = peers.map((peer) =>
    waitFor(peer, (m) => m.type === 'state' && m.state.players[2].y > 0),
  )
  peers[2].emit('rail', { type: 'input', dir: 'up', seq: 1, estTick: live.state.tick + 2 })
  const poses = await Promise.all(jumping)
  for (const { state } of poses) {
    assert.deepEqual(state.players, poses[0].state.players)
    assert.equal(state.players[2].animState, 'jump')
    assert.equal(state.players[2].lastAckSeq, 1)
    assert.ok(state.players.every((p) => p.lastAckSeq === p.seq))
    assert.equal(state.players[0].lane, 0)
    assert.ok(state.players.every((p) => p.alive && p.runnerId && p.warnTimer === 0))
  }
  peers[1].disconnect()
  const resumed = await join({ ...request, token: guest.token })
  assert.equal(resumed.index, guest.index)
  assert.equal(resumed.inMatch, true)
  console.log('Four Socket.IO players, polling, synchronized Rush, input and seat recovery passed.')
} finally {
  for (const peer of peers) peer.disconnect()
}
