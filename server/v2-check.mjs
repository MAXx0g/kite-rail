import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const offline = process.argv.includes('--offline')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, offline })
  const dev = await page.context().newCDPSession(page)
  await dev.send('Performance.enable')
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.stack?.slice(0, 380))
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) {
      errors.push(m.text().slice(0, 200))
      console.log(errors.at(-1))
    }
  })
  page.setDefaultTimeout(18000)
  await page.goto(offline ? new URL('../KITE-RAIL.html', import.meta.url).href : 'http://127.0.0.1:8080')
  await page.locator('#cover').waitFor({ state: 'hidden' })
  const tap = (s) => page.locator(s).tap()
  const wallet = () => page.evaluate(() => JSON.parse(localStorage.getItem('kr.wallet.v2')))
  const shot = async (n) => {
    await page.waitForTimeout(470)
    await page.screenshot({ path: '../test-output/v2-' + (offline ? 'file-' : '') + n + '.png' })
  }
  const close = () => page.keyboard.press('Escape')
  await shot('lobby')
  await tap('#editName')
  await page.fill('#customName', 'Sky Runner')
  await tap('#saveName')
  await tap('#daily')
  await shot('daily')
  await tap('#claim')
  assert.ok(await page.locator('#claim').isDisabled())
  await close()
  await tap('#store')
  assert.deepEqual(await page.locator('#catalog button').allTextContents(), [
    'Hats & headgear',
    'Trails',
    'Daily rewards',
  ])
  await page.locator('#catalog [data-type=hat]').tap()
  await tap('#newer')
  await shot('store')
  await tap('#buy')
  assert.equal(await page.innerText('#buy').then((t) => t.toLowerCase()), 'equipped')
  await page.locator('#catalog [data-type=daily]').tap()
  await page.locator('#calendar').waitFor()
  await close()
  await tap('#store')
  await page.locator('#catalog [data-type=trail]').tap()
  await tap('#newer')
  await shot('trail')
  await tap('#closeStore')
  await page.reload()
  await page.locator('#cover').waitFor({ state: 'hidden' })
  assert.equal(await page.locator('#runnerName').textContent(), 'Sky Runner')
  await page.setViewportSize({ width: 360, height: 640 })
  await shot('small')
  await tap('#private')
  await page.locator('#sizes button').nth(1).tap()
  if (!offline) await tap('#fillBots')
  await shot('room')
  await tap('#confirmRoom')
  await page.waitForFunction(() => document.querySelector('#seats').children.length === 3)
  if (offline)
    await page.evaluate(() => {
      const random = crypto.getRandomValues.bind(crypto)
      crypto.getRandomValues = (a) =>
        a instanceof Uint32Array && a.length === 1 ? a.fill(2) : random(a)
    })
  await tap('#bot')
  await page.waitForFunction(() => document.querySelector('time').textContent === '00:01')
  await shot('race')
  assert.equal(await page.locator('#badges button').count(), 3)
  if (offline) {
    await page.locator('#powerHud').waitFor()
    assert.match(await page.textContent('#powerHud'), /Magnet/)
    await shot('power')
  }
  await page.waitForFunction(() => !document.querySelector('#captureTitle').hidden, null, {
    timeout: 55000,
  })
  await shot('capture')
  await page.waitForFunction(
    () => !document.querySelector('#watch').hidden || !!document.querySelector('#rematch'),
  )
  if (await page.locator('#watch').isVisible()) {
    await shot('spectate')
    const text = await page.textContent('#watching')
    await tap('#prevWatch')
    assert.notEqual(text, await page.textContent('#watching'))
    await tap('#switch')
    assert.equal(text, await page.textContent('#watching'))
    await page.locator('#badges button:enabled').last().tap()
    await tap('#exitWatch')
    await page.locator('#home').waitFor()
    assert.equal((await wallet()).receipts.length, 1)
  } else if (offline) {
    assert.fail('Expected two surviving rivals')
  }
  if (offline) {
    const before = await wallet()
    await tap('#private')
    await page.locator('#sizes button').first().tap()
    await tap('#confirmRoom')
    await tap('#bot')
    await page.locator('#earnings').waitFor()
    await shot('podium')
    const after = await wallet()
    assert.equal(after.receipts.length, 2)
    assert.equal(after.balance - before.balance, 9 + 6 + 35)
    assert.match(await page.textContent('#earnings'), /\+50 Kite Coins/)
    await page.reload()
    await page.locator('#cover').waitFor({ state: 'hidden' })
    assert.equal((await wallet()).balance, after.balance)
  }
  assert.deepEqual(errors, [])
  console.log('V2 verified', offline ? 'offline' : 'online')
} finally {
  await browser.close()
}
