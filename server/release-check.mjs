import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const chrome = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const origin = process.env.BASE_URL || 'http://127.0.0.1:8091'
try {
  for (const offline of [false, true]) {
    const page = await chrome.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, offline })
    const cdp = await page.context().newCDPSession(page)
    const errors = [],
      scripts = new Set(),
      network = new Set(),
      contexts = new Map()
    cdp.on('Network.requestWillBeSent', ({ request }) => {
      if (/^https?:/.test(request.url)) network.add(new URL(request.url).pathname)
    })
    cdp.on('Debugger.scriptParsed', (e) => {
      if (/^https?:/.test(e.url)) scripts.add(new URL(e.url).pathname)
      if (e.sourceMapURL) errors.push('source map detected')
    })
    cdp.on('WebAudio.contextCreated', ({ context }) =>
      contexts.set(context.contextId, context.contextState),
    )
    cdp.on('WebAudio.contextChanged', ({ context }) =>
      contexts.set(context.contextId, context.contextState),
    )
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 240))
    })
    page.on('pageerror', (e) => errors.push(e.stack.slice(0, 400)))
    let worker = false
    page.on('worker', (w) => {
      worker ||= w.url().startsWith('blob:')
    })
    for (const name of ['Network', 'Debugger', 'WebAudio']) await cdp.send(name + '.enable')
    page.setDefaultTimeout(75000)
    try {
      await page.goto(offline ? new URL('../KITE-RAIL.html', import.meta.url).href : origin)
      await page.locator('#cover').waitFor({ state: 'hidden' })
      assert.deepEqual(errors, [])
      if (!offline)
        await page.waitForFunction(() => document.querySelector('#connection').textContent.includes('ONLINE'))
      await page.locator('#bot').tap()
      await page.waitForFunction(() => document.querySelector('time').textContent?.match(/^00:0[1-9]/))
      await page.locator('#pauseBtn').tap()
      await page.keyboard.press('Escape')
      await page.waitForFunction(() => document.querySelector('#overlay').hidden)
      await page.waitForTimeout(1000)
      const timing = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const samples = []
            let prev
            function frame(t) {
              if (prev) samples.push(t - prev)
              prev = t
              if (samples.length < 60) requestAnimationFrame(frame)
              else resolve(Math.round(60000 / samples.reduce((a, b) => a + b)))
            }
            requestAnimationFrame(frame)
          }),
      )
      console.log({
        offline,
        network: [...network],
        scripts: [...scripts],
        contexts: [...contexts.values()],
        worker,
        debugSampleFPS: timing,
        errors,
      })
      assert.deepEqual(errors, [])
      assert.deepEqual([...scripts], offline ? [] : ['/app.min.js'])
      for (const path of network)
        assert.ok(!offline && ['/', '/app.min.js', '/socket.io/'].includes(path), path)
      assert.ok(worker)
      assert.equal(contexts.size, 1)
      assert.ok([...contexts.values()].includes('running'))
      if (process.argv.includes('--profile')) {
        // Compare the same uninterrupted course with no Debugger instrumentation.
        await cdp.detach()
        await page.reload()
        await page.locator('#cover').waitFor({ state: 'hidden' })
        await page.locator('#modePicker').tap()
        await page.locator('#pick-trial').tap()
        await page.locator('#bot').tap()
        await page.waitForFunction(() => document.querySelector('time').textContent.startsWith('0:02'))
        const sample = await page.evaluate(async () => {
          const frame = () => new Promise(requestAnimationFrame)
          const start = await frame()
          let last = start
          const times = []
          while (last - start < 20000) {
            const now = await frame()
            times.push(now - last)
            last = now
          }
          times.sort((a, b) => a - b)
          return {
            preset: document.querySelector('#qualityLabel').textContent,
            clock: document.querySelector('time').textContent,
            fps: Math.round((10000 * times.length) / (last - start)) / 10,
            p95: Math.round(times[Math.floor(times.length * 0.95)] * 10) / 10,
            over50: times.filter((t) => t > 50).length,
          }
        })
        console.log({ offline, trial: sample })
        assert.deepEqual(errors, [])
      }
    } catch (e) {
      console.log(errors)
      throw e
    } finally {
      await page.close()
    }
  }
} finally {
  await chrome.close()
}
