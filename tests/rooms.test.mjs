import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { VERSION } from '../client/course.js'
import { setTimeout as sleep } from 'node:timers/promises'

test(
  'four real sockets, countdown reset, validation, grace, host forfeit and rematch',
  { timeout: 26000 },
  async (t) => {
    const port = 18000 + Math.floor(Math.random() * 10000)
    const server = spawn(process.execPath, ['--experimental-strip-types', 'server.ts'], {
      cwd: new URL('../server/', import.meta.url),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port) },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const peers = []
    t.after(() => {
      for (const p of peers) p.ws.close()
      server.kill()
    })
    await once(server.stdout, 'data')
    async function open(request) {
      const ws = new WebSocket('ws://127.0.0.1:' + port),
        messages = []
      const peer = {
        ws,
        send: (m) => ws.send(JSON.stringify(m)),
        async wait(type, filter = () => true) {
          for (let i = 0; i < 850; i++) {
            const index = messages.findIndex((m) => m.type === type && filter(m))
            if (index >= 0) return messages.splice(index, 1)[0]
            await sleep(10)
          }
          throw Error('Missing ' + type)
        },
      }
      peers.push(peer)
      ws.onmessage = (e) => messages.push(JSON.parse(e.data))
      await once(ws, 'open')
      peer.send({ ...request, version: VERSION })
      return peer
    }
    const a = await open({ type: 'create', vote: true })
    const seat = await a.wait('seat'),
      code = seat.code
    assert.match(code, /^[A-Z2-9]{6}$/)
    const join = (token) => open({ type: 'join', code, token })
    const b = await join(),
      c = await join(),
      d = await join()
    const dSeat = await d.wait('seat')
    const ready = (p) => p.send({ type: 'ready', loaded: true })
    ;[a, b, c, d].forEach(ready)
    const initial = await a.wait('state')
    assert.equal(initial.state.tick, -60)
    assert.equal(initial.track.vote, true)
    d.ws.close()
    await a.wait('cancel')
    const d2 = await join(dSeat.token)
    assert.equal((await d2.wait('seat')).index, 3)
    ;[a, b, c, d2].forEach(ready)
    const go = await b.wait('state', (m) => m.state.tick === 0)
    const late = await join()
    assert.match((await late.wait('error')).message, /progress/)
    b.send({ type: 'input', dir: 'left', seq: 1, estTick: 999 })
    b.send({ type: 'input', dir: 'right', seq: 2, estTick: go.state.tick })
    b.send({ type: 'input', dir: 'left', seq: 2, estTick: go.state.tick })
    assert.equal((await b.wait('state', (m) => m.state.tick >= 4)).state.players[1].lane, 2)
    a.ws.close()
    await sleep(280)
    const resumed = await join(seat.token)
    assert.equal((await resumed.wait('seat')).index, 0)
    const sync = await resumed.wait('state')
    assert.equal(sync.start, go.start)
    assert.ok(sync.track.rows.length > 0)
    resumed.ws.close()
    const out = await b.wait('state', (m) => m.state.players[0].cause === 'Disconnected')
    assert.ok(out.state.tick >= sync.state.tick + 100)
    assert.equal(out.state.over, false)
    c.send({ type: 'leave' })
    d2.send({ type: 'leave' })
    const end = await b.wait('state', (m) => m.state.over)
    assert.equal(end.state.players[1].rank, 1)
    const fresh = await Promise.all([join(), join(), join()])
    ;[b, ...fresh].forEach(ready)
    assert.ok((await b.wait('state', (m) => m.start > end.start)).track)
  },
)
