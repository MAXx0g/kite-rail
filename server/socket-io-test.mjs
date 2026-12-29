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
    for (const player of state.players) {
      assert.equal(player.powerMask, 0)
      assert.deepEqual(player.powerEnds, { surge: 0, spring: 0, magnet: 0, shield: 0 })
    }
    assert.ok(state.players.every((p) => p.lastAckSeq === p.seq))
    assert.equal(state.players[0].lane, 0)
    assert.ok(state.players.every((p) => p.alive && p.runnerId && p.warnTimer === 0))
  }
  peers[1].disconnect()
  const resumed = await join({ ...request, token: guest.token })
  assert.equal(resumed.index, guest.index)
  assert.equal(resumed.inMatch, true)
  console.log('Four Socket.IO players, polling, synchronized Rush, input and seat recovery passed.')
  for (const peer of peers) peer.disconnect()
  peers.length = 0

  // Direct a real client to the first two pickups and check the peer's
  // independent WebSocket stream. A stumble delays the next pickup in wall time.
  const room = await join({ type: 'create', capacity: 2, mode: 'classic', vote: false })
  await join({ type: 'join', code: room.code })
  const opening = waitFor(peers[0], (m) => m.type === 'state' && m.track)
  for (const peer of peers) peer.emit('rail', { type: 'ready', loaded: true })
  const { track } = await opening
  const items = track.rows.flatMap((r) => r.items).filter((item) => item.kind !== 'coin')
  let seq = 0
  for (const item of items.slice(0, 2)) {
    const { state } = await waitFor(
      peers[0],
      (m) => m.type === 'state' && m.state.players[0].progress >= item.tick - 21,
    )
    const delta = item.lane - state.players[0].lane
    for (let i = 0; i < Math.abs(delta); i++)
      peers[0].emit('rail', {
        type: 'input',
        dir: delta < 0 ? 'left' : 'right',
        seq: ++seq,
        estTick: state.tick,
      })
  }
  const results = await Promise.all(
    peers.map((peer) =>
      waitFor(peer, (m) => m.type === 'state' && m.state.players[0].progress >= items[1].tick),
    ),
  )
  for (const { state } of results) {
    const p = state.players[0]
    assert.equal(p.powerMask, 6)
    assert.equal(p.powerEnds.magnet, items[0].tick + 160)
    // The runner is back at full speed well before the second pickup.
    const crossed = state.tick - Math.floor(p.progress - items[1].tick)
    assert.equal(p.powerEnds.spring, crossed + 160)
    assert.deepEqual(p.powerEnds, results[0].state.players[0].powerEnds)
  }
  console.log('Two players saw the same live Magnet + Spring stack and expiries.')
} finally {
  for (const peer of peers) peer.disconnect()
}
