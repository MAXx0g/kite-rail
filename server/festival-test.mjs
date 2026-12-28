import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const offline = process.argv.includes('--offline')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 640 }, offline, hasTouch: true })
  p.setDefaultTimeout(25000)
  const dev = await p.context().newCDPSession(p)
  const errors = []
  await dev.send('Log.enable')
  await dev.send('WebAudio.enable')
  let contexts = 0
  dev.on('WebAudio.contextCreated', () => contexts++)
  dev.on('Log.entryAdded', ({ entry }) => {
    if (['warning', 'error'].includes(entry.level)) errors.push(entry.text.slice(0, 160))
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 160))
  })
  await p.addInitScript(() => {
    const routes = new WeakMap(),
      bus = []
    const connect = AudioNode.prototype.connect,
      start = AudioBufferSourceNode.prototype.start
    let context,
      monitor,
      cheers = 0
    AudioNode.prototype.connect = function (target, ...rest) {
      routes.set(this, target)
      return connect.call(this, target, ...rest)
    }
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.sampleRate === 24024) {
        if (this.loop) {
          bus.push(routes.get(this))
          if (!monitor) {
            context = this.context
            monitor = context.createAnalyser()
            monitor.fftSize = 4096
            connect.call(routes.get(bus[0]), monitor)
          }
        } else cheers++
      }
      return start.apply(this, args)
    }
    window.report = () => {
      if (!monitor) return {}
      const samples = new Float32Array(monitor.fftSize)
      monitor.getFloatTimeDomainData(samples)
      const rms = Math.sqrt(samples.reduce((n, x) => n + x * x, 0) / samples.length)
      const [lobby, run, chase] = bus.map((b) => b.gain.value)
      return {
        state: context.state,
        stems: bus.length,
        master: routes.get(bus[0]).gain.value,
        lobby,
        run,
        chase,
        cheers,
        rms,
      }
    }
  })
  const tap = (id) => p.locator('#' + id).tap()
  const shot = (name) =>
    p.screenshot({ path: '../test-output/festival-' + (offline ? 'file-' : '') + name + '.png' })
  const state = () => p.evaluate(() => report())
  const wait = (fn) => p.waitForFunction(fn)
  await p.goto(offline ? new URL('../KITE-RAIL.html', import.meta.url).href : 'http://127.0.0.1:8080')
  await p.locator('#cover').waitFor({ state: 'hidden' })
  assert.equal(contexts, 0)
  await tap('settingsBtn')
  await wait(() => report().state === 'running' && report().rms > 0.01 && report().lobby > 0.8)
  const lobby = await state()
  assert.equal(lobby.stems, 3)
  await p.waitForTimeout(300)
  await shot('settings')
  await tap('musicToggle')
  await wait(() => report().master < 0.001 && report().rms < 0.001)
  assert.equal(await p.getAttribute('#sfxToggle', 'aria-checked'), 'true')
  await tap('musicToggle')
  await p.locator('#musicVolume').fill('46')
  await p.locator('#sfxVolume').fill('71')
  await tap('sfxToggle')
  await wait(() => Math.abs(report().master - 0.46) < 0.001 && report().rms > 0.01)
  await p.keyboard.press('Escape')
  await tap('mute')
  await wait(() => report().rms < 0.001)
  await tap('mute')
  await wait(() => report().rms > 0.01)
  await tap('daily')
  await tap('claim')
  await wait(() => report().cheers === 1)
  await p.keyboard.press('Escape')
  await p.reload()
  await p.locator('#cover').waitFor({ state: 'hidden' })
  await tap('settingsBtn')
  assert.equal(await p.inputValue('#musicVolume'), '46')
  assert.equal(await p.getAttribute('#sfxToggle', 'aria-checked'), 'false')
  await tap('sfxToggle')
  assert.equal(await p.inputValue('#sfxVolume'), '71')
  await p.keyboard.press('Escape')
  // A repeatable local three-opponent run on both versions.
  await p.evaluate(() => {
    const rng = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = (a) => (a instanceof Uint32Array && a.length === 1 ? a.fill(2) : rng(a))
  })
  await tap('bot')
  await wait(() => document.querySelector('time').textContent === '00:01' && report().run > 0.7)
  await tap('pauseBtn')
  await wait(() => report().run < 0.2)
  await p.waitForTimeout(300)
  await shot('pause')
  await p.getByText('Resume', { exact: true }).tap()
  await wait(() => report().run > 0.7 && report().chase > 0.7)
  const chase = await state()
  await p.locator('#captureTitle').waitFor()
  assert.ok((await state()).run < 0.25)
  await p.locator('#caught').waitFor()
  await shot('notice')
  await p.locator('#caught').waitFor({ state: 'hidden', timeout: 4200 })
  await p.waitForFunction(() => document.querySelector('time').textContent === '00:11')
  await shot('clear')
  const metrics = await p.evaluate(() => {
    const rect = (id) => document.getElementById(id).getBoundingClientRect()
    const box = rect('watch')
    return {
      height: innerHeight,
      top: box.top,
      bottom: box.bottom,
      notice: rect('caught').height,
      broadcast: rect('broadcast').height,
      width: document.documentElement.scrollWidth,
    }
  })
  assert.ok(metrics.top > metrics.height * 0.85 && metrics.bottom <= metrics.height)
  assert.deepEqual([metrics.notice, metrics.broadcast, metrics.width], [0, 0, 360])
  const name = await p.textContent('#watchName')
  await tap('switch')
  assert.notEqual(name, await p.textContent('#watchName'))
  assert.equal(await p.isVisible('#caught'), false)
  await tap('results')
  await p.locator('#live').waitFor()
  await p.keyboard.press('Escape')
  await tap('exitWatch')
  if (offline) {
    await tap('private')
    await p.locator('#sizes button').first().tap()
    await tap('confirmRoom')
    await tap('bot')
    await p.locator('#earnings').waitFor()
    await wait(() => report().cheers === 1)
  }
  assert.equal(contexts, 2)
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ offline, contexts, lobby, chase, metrics, errors }))
} finally {
  await browser.close()
}
