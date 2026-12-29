import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, readdir } from 'node:fs/promises'
import { cleanName } from '../client/profile.js'
import { VERSION } from '../client/course.js'
import WebSocket from '../server/node_modules/ws/wrapper.mjs'
import { io } from '../server/node_modules/socket.io-client/build/esm/index.js'

test('names remove complete tags and controls before length enforcement', () => {
  assert.equal(cleanName('<b>Mi\u0000ra</b>'), 'Mira')
  assert.equal(cleanName('<i>A</i>', 'Dev'), 'Dev')
  assert.equal(cleanName('આકાશ'), 'આકાશ')
})
test('production has a single JS file, identical offline payload, no source maps', async () => {
  const dir = new URL('../dist/client/', import.meta.url)
  const files = await readdir(dir, { recursive: true })
  assert.deepEqual(files.sort(), ['app.min.js', 'index.html'])
  const bundle = await readFile(new URL('app.min.js', dir), 'utf8')
  assert.doesNotMatch(bundle, /sourceMappingURL=|function advanceSurface\b|function localStart\b/)
  assert.match(bundle, /_0x[a-f\d]{4,}/)
  const offline = await readFile(new URL('../KITE-RAIL.html', import.meta.url), 'utf8')
  assert.ok(offline.includes(bundle))
})
async function launch(t, settings = {}) {
  const child = spawn(process.execPath, ['--experimental-strip-types', 'server.ts'], {
    cwd: new URL('../server/', import.meta.url),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: '0',
      HOST: '127.0.0.1',
      ORIGIN: '',
      MAX_ROOMS: '1',
      MAX_CONNECTIONS_PER_IP: '3',
      ...settings,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const clients = []
  t.after(() => {
    for (const c of clients) c.close()
    child.kill()
  })
  const [line] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('Production server exited before binding')
    }),
  ])
  const url = 'http://127.0.0.1:' + String(line).trim().split(' ').at(-1)
  return { url, clients }
}

test('expired lobbies release the single room slot', { timeout: 15000 }, async (t) => {
  const { url, clients } = await launch(t, { ROOM_IDLE_MS: '500' })
  async function create() {
    const sock = new WebSocket(url.replace('http:', 'ws:'))
    clients.push(sock)
    await once(sock, 'open')
    const first = once(sock, 'message')
    sock.send(JSON.stringify({ type: 'create', version: VERSION }))
    assert.equal(JSON.parse((await first)[0]).type, 'seat')
    return sock
  }
  const first = await create()
  assert.equal((await once(first, 'close'))[0], 1001)
  await create()
})

test('production HTTP and room policy', { timeout: 20000 }, async (t) => {
  const { url, clients } = await launch(t)
  const html = await fetch(url)
  assert.equal(html.status, 200)
  for (const k of [
    'content-security-policy',
    'permissions-policy',
    'x-content-type-options',
    'referrer-policy',
    'x-frame-options',
  ])
    assert.ok(html.headers.has(k), k)
  assert.match(await html.text(), /app\.min\.js/)
  for (const path of [
    '/main.js',
    '/client/main.js',
    '/server/server.ts',
    '/foo.map',
    '/.env',
    '/package.json',
    '/README.md',
    '/.git/config',
    '/%2e%2e%2fserver.ts',
    '/vendor/three.module.min.js',
  ])
    assert.equal((await fetch(url + path)).status, 404, path)
  assert.equal((await fetch(url + '/app.min.js')).status, 200)
  const wsUrl = url.replace('http:', 'ws:')
  const bad = new WebSocket(wsUrl)
  await once(bad, 'open')
  const closed = once(bad, 'close')
  bad.send('{')
  assert.equal((await closed)[0], 1003)
  const oversized = new WebSocket(wsUrl)
  await once(oversized, 'open')
  const rejected = once(oversized, 'close')
  oversized.send(' '.repeat(8193))
  assert.equal((await rejected)[0], 1009)
  const denied = new WebSocket(wsUrl, { origin: 'https://other.invalid' })
  assert.match(await new Promise((resolve) => denied.once('error', (e) => resolve(e.message))), /40[13]/)
  function peer() {
    const sock = io(url, { forceNew: true, reconnection: false, transports: ['websocket'] })
    clients.push(sock)
    const wait = (match) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          sock.off('rail', on)
          reject(Error('Missing room packet ' + match))
        }, 8000)
        function on(m) {
          if (match(m)) {
            clearTimeout(timer)
            sock.off('rail', on)
            resolve(m)
          }
        }
        sock.on('rail', on)
      })
    return { sock, wait, send: (m) => sock.emit('rail', { version: VERSION, ...m }) }
  }
  const a = peer()
  const invalid = a.wait((m) => m.type === 'error')
  a.send({ type: 'create', capacity: '2' })
  await invalid
  const badEmote = a.wait((m) => m.type === 'error')
  a.send({ type: 'create', equippedEmote: 7 })
  await badEmote
  const seat = a.wait((m) => m.type === 'seat')
  a.send({ type: 'create', capacity: 2, equippedEmote: 6 })
  const { code } = await seat
  const b = peer()
  const full = b.wait((m) => m.type === 'error')
  b.send({ type: 'create' })
  assert.match((await full).message, /full/i)
  const joined = a.wait((m) => m.seats?.[1])
  b.send({ type: 'join', code, name: '<b>Ravi</b>', gear: { hat: -1, trail: 99 } })
  const lobby = await joined
  assert.equal(lobby.seats[1].name, 'Ravi')
  assert.equal(lobby.seats[1].gear.hat, 0)
  assert.equal(lobby.seats[1].gear.trail, 0)
  assert.equal(lobby.seats[0].equippedEmote, 6)
  b.send({ type: 'choose', equippedEmote: 3 })
  await a.wait((m) => m.seats?.[1]?.equippedEmote === 3)
  b.send({ type: 'choose', equippedEmote: '1' })
  const c = peer()
  await once(c.sock, 'connect')
  const d = peer()
  await new Promise((resolve, reject) => {
    d.sock.once('connect_error', resolve)
    d.sock.once('connect', () => reject(Error('connection limit')))
  })
  const events = []
  b.sock.on('rail', (m) => events.push(m))
  b.send({ type: 'start', loaded: true })
  b.send({ type: 'ready', loaded: true })
  await a.wait((m) => m.seats?.[1]?.ready)
  assert.ok(!events.some((m) => m.type === 'state'))
  const start = b.wait((m) => m.track)
  a.send({ type: 'start', loaded: true })
  const first = await start
  assert.equal(first.state.players[1].coins, 0)
  assert.deepEqual(
    first.state.players.map((p) => p.equippedEmote),
    [6, 3],
  )
  const live = b.wait((m) => m.state?.tick >= 0)
  const go = (await live).state
  assert.equal(go.tick, 0)
  for (const p of go.players) assert.deepEqual([p.distance, p.y, p.lane, p.rate], [0, 0, 1, 1])
  const later = b.wait((m) => m.state?.tick >= 4)
  b.send({ type: 'input', dir: 'right', estTick: 0, seq: 1, coins: 999, distance: 10000, powerMask: 15 })
  const p = (await later).state.players[1]
  assert.equal(p.coins, 0)
  assert.equal(p.powerMask, 0)
  assert.equal(p.seq, 0)
  assert.ok(p.progress < 20)
})
