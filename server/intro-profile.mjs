import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text())
  })
  await p.goto('http://127.0.0.1:8080/')
  await p.locator('#cover').waitFor({ state: 'hidden', timeout: 60000 })
  const result = await p.evaluate(async () => {
    const canvas = document.querySelector('#world')
    const width = canvas.width
    const samples = []
    const next = () => new Promise(requestAnimationFrame)
    await next()
    let last = await next()
    const start = last
    document.querySelector('#bot').click()
    while (last - start < 3000) {
      const frame = await next()
      samples.push(frame - last)
      last = frame
    }
    samples.sort((a, b) => a - b)
    return {
      width,
      fps: (samples.length * 1000) / (last - start),
      frames: samples.length,
      p95: samples[Math.floor(samples.length * 0.95)],
      max: samples.at(-1),
      over50: samples.filter((v) => v > 50).length,
    }
  })
  console.log('Live intro', result)
  assert.equal(result.width, 526)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
