import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const errors = []
  p.on('pageerror', (e) => {
    console.log(e)
    errors.push(e.message)
  })
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 800))
    if (m.type() === 'error') errors.push(m.text().slice(0, 160))
  })
  p.setDefaultTimeout(35000)
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8080')
  const shot = async (name) => p.screenshot({ path: '../test-output/' + name + '.png', timeout: 30000 })
  await p.evaluate(() => document.fonts.ready)
  await shot('mobile')
  await p.locator('#graphics').tap()
  assert.equal(await p.locator('#panel .primary').textContent(), 'Balanced')
  await p.getByText('Live FPS · Off', { exact: true }).tap()
  await shot('settings')
  await p.getByText('Done', { exact: true }).tap()
  await p.locator('#vote').tap()
  await p.locator('#solo').tap()
  await p.locator('#world').waitFor()
  await p.locator('#pauseBtn').tap()
  await p.getByText('Resume', { exact: true }).tap()
  await p.waitForFunction(
    () =>
      document.getElementById('count').textContent === '' &&
      document.querySelector('time').textContent.length > 0,
  )
  await shot('track')
  assert.match(await p.locator('#fps').textContent(), /^[0-9]+ FPS$/)
  await p.keyboard.press('Space')
  await p.waitForTimeout(330)
  await shot('jump')
  await p.setViewportSize({ width: 960, height: 540 })
  await p.waitForTimeout(1400)
  await shot('wide')
  await p.keyboard.press('Escape')
  await p.getByText(/^(Leave match|Main menu)$/).tap()
  await p.locator('#graphics').tap()
  for (const name of ['Ultra', '60 FPS', 'Balanced']) {
    await p.getByText(name, { exact: true }).tap()
    assert.equal(await p.locator('#panel .primary').textContent(), name)
  }
  await p.getByText('Done', { exact: true }).tap()
  await p.locator('#private').tap()
  await p.getByText('Create room', { exact: true }).tap()
  await p.locator('#code').waitFor()
  await shot('room')
  console.log('Room created', await p.locator('#code').textContent())
  await p.getByText('Leave room').tap()
  await p.locator('#bot').tap()
  await p.locator('#badges .badge').nth(3).waitFor()
  await p.waitForTimeout(3700)
  await shot('bot')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
