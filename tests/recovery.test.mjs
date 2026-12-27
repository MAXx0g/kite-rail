import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { replayTick, split, clockTime } from '../client/records.js'
import { Local, Online } from '../client/net.js'
import { VERSION } from '../client/course.js'
import { IntentBuffer } from '../client/input.js'
test('a buffered crossover fires at tick 4 during a catch-up frame before tick 5 contact', () => {
  const c = new Local('solo', false, 'riya')
  const b = new IntentBuffer(),
    p = c.game.state.players[0]
  c.start = 0
  c.frame(0)
  p.lane = 0
  c.game.track.rows = [{ tick: 5, pattern: 'ww.', token: 2 }]
  const flush = (state, t, now) => {
    const d = b.fire(p, t, now)
    if (d) c.input(d)
  }
  b.push('right', 0)
  flush(c.game.state, 0, 0)
  b.push('right', 95)
  c.frame(170, flush)
  c.frame(255, flush)
  assert.equal(p.hits, 0)
  assert.equal(p.lane, 2)
})

test('ghost keeps inputs on the sampled tick, includes penalties and rolls minutes correctly', () => {
  const local = new Local('trial', false, 'dev', 'pro')
  local.frame(local.start + 100)
  local.input('left')
  assert.equal(local.game.frames[2][1], 0)
  const f = [
    [0, 1, 0, 0, 0],
    [1, 1, 0, 0, 0],
    [2, 0, 0, 0, 2000],
    [3, 0, 0, 0, 2000],
  ]
  assert.equal(replayTick(f, 1000), 2)
  assert.equal(replayTick(f, 2125), 2.5)
  assert.equal(split(f, 1.998, 2100), 0)
  assert.equal(clockTime(59999), '1:00.00')
})
test('lost inputs cannot be predicted again after a reconnect', async (t) => {
  class Stub {
    readyState = 1
    send() {}
    close() {}
  }
  const original = globalThis.WebSocket
  globalThis.WebSocket = Stub
  t.after(() => {
    globalThis.WebSocket = original
  })
  const client = new Online('ws://localhost', {}, () => {})
  t.after(() => client.close())
  client.token = 'seat'
  client.seq = 15
  client.pending.push({ seq: 15, dir: 'up', estTick: 45 })
  client.ws.onclose()
  assert.equal(client.pending.length, 0)
  assert.equal(client.seq, 15)
  client.close()
})
test(
  'host-only Pro Rush, reset readiness, double forfeit, replacement seat cannot inherit old results',
  { timeout: 20000 },
  async (t) => {
    const server = spawn(process.execPath, ['--experimental-strip-types', 'server.ts'], {
      cwd: new URL('../server/', import.meta.url),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(41000 + Math.floor(Math.random() * 5000)) },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const peers = []
    t.after(() => {
      for (const c of peers) c.ws.close()
      server.kill()
    })
    const [line] = await once(server.stdout, 'data')
    const port = line.toString().match(/(\d+)\s*$/)[1]
    async function open(request) {
      const ws = new WebSocket('ws://127.0.0.1:' + port),
        msgs = []
      const send = (obj) => ws.send(JSON.stringify(obj))
      ws.onmessage = (e) => msgs.push(JSON.parse(e.data))
      const take = async (type, match = () => true) => {
        for (let n = 0; n < 600; n++) {
          const i = msgs.findIndex((m) => m.type === type && match(m))
          if (i >= 0) return msgs.splice(i, 1)[0]
          await wait(10)
        }
        throw Error(type + ' timed out')
      }
      await once(ws, 'open')
      send({ ...request, version: VERSION })
      const seat = await take('seat')
      const c = { seat, ws, send, take, msgs }
      peers.push(c)
      return c
    }
    const a = await open({ type: 'create', vote: true }),
      code = a.seat.code
    const join = (token) => open({ type: 'join', code, token })
    const b = await join(),
      c = await join(),
      d = await join()
    const ready = { type: 'ready', loaded: true }
    b.send(ready)
    await a.take('room', (m) => m.seats[1]?.ready)
    a.send({ type: 'configure', mode: 'rush', difficulty: 'pro' })
    for (const p of peers) {
      const cfg = await p.take('room', (m) => m.mode === 'rush')
      assert.equal(cfg.vote, false)
      assert.equal(cfg.difficulty, 'pro')
      assert.ok(cfg.seats.every((s) => !s.ready))
    }
    // Only inspect the response to the rejected guest update, not earlier
    // lobby messages queued as the other three seats joined.
    b.msgs.length = 0
    b.send({ type: 'configure', mode: 'classic', difficulty: 'standard' })
    const retained = await b.take('room')
    assert.equal(retained.mode, 'rush')
    for (const p of peers) p.send(ready)
    const first = await a.take('state')
    assert.equal(first.track.mode, 'rush')
    assert.equal(first.track.difficulty, 'pro')
    await a.take('state', (m) => m.state.tick >= 0)
    a.send({ type: 'input', dir: 'right', seq: 1, estTick: 0 })
    a.send({ type: 'input', dir: 'down', seq: 2, estTick: 1 })
    const pair = (await a.take('state', (m) => m.state.tick >= 4)).state.players[0]
    assert.equal(pair.lane, 2)
    assert.ok(pair.slide >= 1)
    assert.equal(pair.seq, 2)
    for (const p of [b, c, d]) p.send({ type: 'leave' })
    await a.take('state', (m) => m.state.over)
    const replacement = await join()
    assert.equal(replacement.seat.inMatch, false)
    replacement.ws.close()
    await once(replacement.ws, 'close')
    const reconnected = await join(replacement.seat.token)
    assert.equal(reconnected.seat.inMatch, false)
    await wait(120)
    assert.equal(
      reconnected.msgs.some((m) => m.type === 'state'),
      false,
    )
  },
)
