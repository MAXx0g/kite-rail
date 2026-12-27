import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { VERSION } from '../client/course.js'
import { setTimeout as sleep } from 'node:timers/promises'

test(
  'four clients sync choices on join, change, ready, lock and reconnect',
  { timeout: 26000 },
  async (t) => {
    const port = 31000 + Math.floor(Math.random() * 10000)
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

    const ids = ['aarav', 'riya', 'kabir', 'zoya']
    const a = await open({ type: 'create', runnerId: ids[0] })
    const { code } = await a.wait('seat')
    const clients = [a]
    for (let i = 1; i < 4; i++) clients.push(await open({ type: 'join', code, runnerId: ids[i] }))
    for (const c of clients)
      assert.deepEqual(
        (await c.wait('room', (m) => m.seats.every(Boolean))).seats.map((s) => s.runnerId),
        ids,
      )
    clients[1].send({ type: 'choose', runnerId: 'dev' })
    ids[1] = 'dev'
    for (const c of clients)
      assert.deepEqual(
        (await c.wait('room', (m) => m.seats[1]?.runnerId === 'dev')).seats.map((s) => s.runnerId),
        ids,
      )
    const seat = await clients[1].wait('seat')
    ids[2] = 'riya'
    for (let i = 0; i < 4; i++)
      clients[i].send({ type: 'ready', loaded: true, runnerId: i === 3 ? 'unknown' : ids[i] })
    for (const c of clients)
      assert.deepEqual(
        (await c.wait('state')).state.players.map((p) => p.runnerId),
        ids,
      )
    clients[1].send({ type: 'choose', runnerId: 'aarav' })
    await a.wait('state', (m) => m.state.tick >= 0)
    clients[1].ws.close()
    await sleep(160)
    const rejoined = await open({ type: 'join', code, token: seat.token, runnerId: 'kabir' })
    const snapshot = await rejoined.wait('state')
    assert.deepEqual(
      snapshot.state.players.map((p) => p.runnerId),
      ids,
    )
    assert.ok(snapshot.state.players.every((p) => p.lane === 1 && p.hits === 0))
  },
)
