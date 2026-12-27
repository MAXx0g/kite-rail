import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { VERSION } from '../client/course.js'

test(
  '2P/3P/4P private rooms synchronize appearance, reconnect, host migration and opt-in AI',
  { timeout: 30000 },
  async (t) => {
    const server = spawn(process.execPath, ['--experimental-strip-types', 'server.ts'], {
      cwd: new URL('../server/', import.meta.url),
      env: { ...process.env, HOST: '127.0.0.1', PORT: '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const clients = []
    t.after(() => {
      for (const c of clients) c.socket.close()
      server.kill()
    })
    const [banner] = await once(server.stdout, 'data')
    const port = Number(banner.toString().trim().split(' ').at(-1))
    assert.ok(port > 0, 'server must report the assigned port')
    async function open(request) {
      const socket = new WebSocket('ws://127.0.0.1:' + port)
      const packets = []
      const c = {
        socket,
        packets,
        send: (packet) => socket.send(JSON.stringify(packet)),
        async take(type, check = () => true) {
          for (let i = 0; i < 700; i++) {
            const at = packets.findIndex((m) => m.type === type && check(m))
            if (at >= 0) return packets.splice(at, 1)[0]
            await sleep(10)
          }
          throw Error('Timeout waiting for ' + type)
        },
      }
      clients.push(c)
      socket.onmessage = (e) => packets.push(JSON.parse(e.data))
      await once(socket, 'open')
      c.send({ ...request, version: VERSION })
      return c
    }
    const gear = { outfit: 2, hat: 3, trail: 4 }
    const ready = { type: 'ready', loaded: true }
    for (const n of [2, 3, 4]) {
      const a = await open({ type: 'create', capacity: n, name: 'Arun', gear })
      const { code, token } = await a.take('seat')
      const room = await a.take('room')
      assert.equal(room.capacity, n)
      assert.equal(room.fillBots, false)
      assert.equal(room.seats.length, n)
      assert.equal(room.seats[0].name, 'Arun')
      assert.deepEqual(room.seats[0].gear, gear)
      const players = [a]
      for (let i = 1; i < n; i++)
        players.push(
          await open({
            type: 'join',
            code,
            name: '<img>Guest',
            gear: { hat: 999, outfit: -1, trail: 'abc' },
          }),
        )
      await a.take('room', (m) => m.seats.every(Boolean))
      const late = await open({ type: 'join', code })
      assert.match((await late.take('error')).message, /full/)
      late.socket.close()
      const guest = players[1]
      guest.send({ type: 'configure', capacity: 4, fillBots: true })
      const unchanged = await a.take('room')
      assert.equal(unchanged.capacity, n)
      assert.equal(unchanged.fillBots, false)
      assert.doesNotMatch(unchanged.seats[1].name, /[<>]/)
      assert.deepEqual(unchanged.seats[1].gear, { outfit: 0, hat: 0, trail: 0 })
      guest.send({ type: 'choose', name: 'Mira', gear })
      await a.take('room', (m) => m.seats[1]?.name === 'Mira')
      for (const peer of players) peer.send(ready)
      const round = await a.take('state')
      assert.equal(round.state.players.length, n)
      assert.equal(round.state.players[1].name, 'Mira')
      assert.deepEqual(round.state.players[1].gear, gear)
      assert.ok(round.state.players.every((p) => !p.bot))
      for (const peer of players.slice(1))
        assert.deepEqual((await peer.take('state')).state, round.state)
      const resume = await open({ type: 'join', code, token, name: 'Override', gear: { hat: 4 } })
      const restored = (await resume.take('state')).state
      assert.equal(restored.players[0].name, 'Arun')
      assert.deepEqual(restored.players[0].gear, gear)
      resume.socket.close()
      for (const peer of players.slice(1)) peer.socket.close()
    }

    const host = await open({ type: 'create', mode: 'rush', difficulty: 'pro' })
    const { code } = await host.take('seat')
    const b = await open({ type: 'join', code, name: 'Neo' })
    const c = await open({ type: 'join', code, name: 'Anu' })
    await b.take('seat')
    await c.take('seat')
    await host.take('room', (m) => m.seats.filter(Boolean).length === 3)
    host.send({ type: 'configure', capacity: 2 })
    assert.equal((await host.take('room')).capacity, 4)
    host.send({ type: 'leave' })
    await b.take('room', (m) => m.seats[0] === null)
    const replacement = await open({ type: 'join', code, name: 'Late' })
    assert.equal((await replacement.take('seat')).index, 0)
    assert.equal((await replacement.take('room')).hostIndex, 1)
    replacement.send({ type: 'leave' })
    await b.take('room', (m) => m.hostIndex === 1 && !m.seats[0])
    b.send({ type: 'configure', capacity: 2 })
    assert.equal((await b.take('seat')).index, 0)
    assert.equal((await c.take('seat')).index, 1)
    const compact = await c.take('room', (m) => m.capacity === 2)
    assert.deepEqual(
      compact.seats.map((p) => p.name),
      ['Neo', 'Anu'],
    )
    assert.equal(compact.mode, 'rush')
    assert.equal(compact.difficulty, 'pro')
    b.send({ type: 'configure', capacity: 4, fillBots: true })
    const filled = await c.take('room', (m) => m.fillBots)
    assert.equal(filled.bots.filter(Boolean).length, 2)
    b.send(ready)
    c.send(ready)
    const initial = (await b.take('state')).state
    assert.deepEqual(
      initial.players.map((p) => p.bot),
      [false, false, true, true],
    )
    assert.equal(initial.players[3].runnerId, filled.bots[3].runnerId)
    const running = (await b.take('state', (m) => m.state.tick >= 2)).state
    assert.ok(running.players.every((p) => !p.out))
    c.send({ type: 'input', dir: 'right', seq: 1, estTick: running.tick })
    const ack = await b.take('state', (m) => m.state.players[1].seq === 1)
    assert.equal(ack.state.players[1].lane, 2)
  },
)

test('local field respects chosen capacity only in multi-runner modes', async () => {
  const { Local } = await import('../client/net.js')
  const gear = { outfit: 3, hat: 4, trail: 2 }
  for (const mode of ['bot', 'rush', 'free', 'trial', 'solo']) {
    const p = new Local(mode, false, 'riya', 'standard', { capacity: 3, name: 'Kavya', gear }).game.state
      .players
    assert.equal(p.length, ['bot', 'rush'].includes(mode) ? 3 : 1)
    assert.equal(p[0].name, 'Kavya')
    assert.deepEqual(p[0].gear, gear)
    assert.ok(p.slice(1).every((actor) => actor.bot))
  }
})

test('online seat C rebuilds independent course windows on a late join and a missed update', async (t) => {
  const { Online } = await import('../client/net.js')
  const { syncRoutes } = await import('../client/course.js')
  const { match } = await import('../client/rules.js')
  const original = globalThis.WebSocket
  class Socket {
    readyState = 1
    send() {}
    close() {}
    receive(data) {
      this.onmessage({ data: JSON.stringify(data) })
    }
  }
  globalThis.WebSocket = Socket
  const client = new Online('wss://rail.invalid', { type: 'join' }, () => {})
  t.after(() => {
    client.close()
    globalThis.WebSocket = original
  })
  const server = match(119, 3, false, 'JUMPS', { mode: 'classic', difficulty: 'pro' })
  const { state, matchSeed, track, tracks } = server
  client.ws.receive({ type: 'seat', token: 't', code: 'KITES2', index: 2, inMatch: true })
  for (const tick of [2620, 4210]) {
    state.tick = tick
    for (const [i, p] of state.players.entries()) {
      p.progress = i === 0 ? 220 : tick + 75 * i
      p.out = i === 0
      p.seq = 14 + i
    }
    syncRoutes(tracks, state.players)
    client.ws.receive({
      type: 'state',
      state,
      matchSeed,
      start: 100,
      now: 100 + tick * 50,
      track: tick === 2620 ? track : undefined,
    })
    assert.equal(client.game.localIndex, 2)
    assert.equal(client.seq, 16)
    assert.deepEqual(client.game.tracks, tracks)
  }
  // Unacknowledged input is predicted only within the server's acceptance
  // and queue horizon. No further inputs are needed to restore the pose.
  client.input('up')
  assert.equal(client.pending.length, 1)
  state.tick += 24
  client.ws.receive({ type: 'state', state, matchSeed, start: 100, now: 100 + state.tick * 50 })
  assert.equal(client.pending.length, 0)
  assert.equal(client.game.state.players[2].jump, state.players[2].jump)
})
