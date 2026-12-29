import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(45000)
  // Capture the outgoing share payload locally without invoking the OS share sheet.
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data) => {
        window.sharePayload = data
      },
    })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
        readText: async () => window.copied.toLowerCase(),
      },
    })
  })
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8080')
  const tap = (selector) => p.locator(selector).tap()
  const drawer = (name) => p.locator('#panel').getByText(name, { exact: true }).tap()
  await p.waitForFunction(() => document.getElementById('connection').textContent.includes('ONLINE'))
  const code = await p.locator('#code').textContent()
  await tap('#share')
  const data = await p.evaluate(() => window.sharePayload)
  assert.equal(new URL(data.url).searchParams.get('room'), code)
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined })
  })
  await tap('#share')
  assert.equal(await p.evaluate(() => window.copied), code)
  await tap('#joinBtn')
  await tap('#paste')
  assert.equal(await p.inputValue('#join'), code)
  await p.fill('#join', 'IIIIII')
  await drawer('Join room')
  await p.getByText('Code not found.', { exact: true }).waitFor()
  await drawer('Back')
  // A locally rejected code must not eject a host or strand invited friends.
  assert.equal(await p.textContent('#code'), code)
  assert.match(await p.textContent('#cta'), /Ready/)
  await tap('#leave')
  await p.waitForFunction(() => document.querySelector('#cta').textContent.includes('Start bot match'))
  await tap('#settingsBtn')
  await drawer('Signal vote (35s) · Off')
  await drawer('Done')
  assert.equal(await p.getAttribute('#vote', 'aria-checked'), 'true')
  // Count real frames during repeated runner swaps, separate from idle lobby frames.
  const perf = await p.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame)
    const samples = []
    for (let i = 0; i < 6; i++) {
      document.getElementById('nextRunner').click()
      const start = await frame()
      let last = start
      while (last - start < 450) {
        const next = await frame()
        samples.push(next - last)
        last = next
      }
    }
    return {
      fps: Math.round((10000 * samples.length) / samples.reduce((s, x) => s + x, 0)) / 10,
      longestMs: Math.round(Math.max(...samples)),
    }
  })
  console.log('Runner transitions', perf)
  await tap('#bot')
  await tap('#pauseBtn')
  await drawer('Restart')
  await p.waitForFunction(
    () =>
      document.getElementById('overlay').hidden &&
      /^[123]$/.test(document.getElementById('count').textContent),
  )
  await tap('#pauseBtn')
  await drawer('Leave match')
  await p.locator('#home').waitFor()
  assert.deepEqual(errors, [])
  console.log('Share and clipboard adapters, paste, invalid code, vote setting and restart passed.')
} finally {
  await browser.close()
}
