import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { catalog } from '../client/profile.js'
import { WebSocket } from 'ws'
import { VERSION } from '../client/course.js'
const dev = process.argv.includes('--dev')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const origin = process.env.BASE_URL || 'http://127.0.0.1:' + (dev ? 8082 : 8080)
let remote
try {
  for (const offline of dev ? [false] : [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      offline,
    })
    const errors = []
    const tag = dev ? 'dev' : offline ? 'file' : 'online'
    const shot = (name) =>
      page.screenshot({ path: '../test-output/victory-' + tag + '-' + name + '.png' })
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 200))
    })
    page.on('pageerror', (e) => {
      console.log(e.stack.slice(0, 330))
      errors.push(e.message)
    })
    page.setDefaultTimeout(55000)
    await page.addInitScript(() => {
      if (!localStorage.getItem('kr.wallet.v2'))
        localStorage.setItem(
          'kr.wallet.v2',
          JSON.stringify({
            name: 'Mira',
            balance: 1200,
            gear: { hat: 5, trail: 3 },
            owned: ['hat/5', 'trail/3'],
          }),
        )
    })
    if (dev) {
      for (const file of ['main', 'scene', 'rivals']) {
        await page.route('**/' + file + '.js', async (r) => {
          const response = await r.fetch()
          let body = await response.text()
          if (file === 'rivals')
            body = body.replace('return { update, hide }', 'window.slots=slots;return { update, hide }')
          if (file === 'scene')
            body = body.replace('pack.update(', 'window.localPosition=hero.root.position;pack.update(')
          if (file === 'main')
            body += `
window.measureRace=async()=>{
  const {step}=await import('./rules.js')
  const {collect}=await import('./powers.js')
  cancelAnimationFrame(frame)
  localStart('bot')
  const g=client.game,s=g.state
  client.frame=()=>s.tick
  let time=performance.now()
  const snap=()=>{
    run(time+=50)
    return s.players.map((p,i)=>[...(i===0?localPosition:slots[i].rig.root.position).toArray(),p.distance,Number($('badges').children[i].style.getPropertyValue('--place'))])
  }
  while(s.tick<0)step(g,true)
  const go=snap()
  collect(s.players[1],'surge',0)
  for(let i=0;i<10;i++)step(g,true)
  const boost=snap()
  s.players[2].stumbleUntil=18
  for(let i=0;i<8;i++)step(g,true)
  return {go,boost,stumble:snap()}
}
window.finalScene=(count)=>{
  capacity=count
  localStart('bot')
  const g=client.game,s=g.state
  s.tick=200
  s.over=true
  s.players.forEach((p,i)=>Object.assign(p,{rank:i+1,out:i!==0,outTick:i?200-i*4:-1,equippedEmote:[1,2,6,4][i],gear:{hat:[5,1,7,2][i],trail:i+1}}))
  finish(s)
  frame=requestAnimationFrame(loop)
}
window.stopScene=()=>cancelAnimationFrame(frame)
`
          await r.fulfill({ response, body })
        })
      }
    }
    await page.goto(offline ? new URL('../KITE-RAIL.html', import.meta.url).href : origin)
    const tap = (sel) => page.locator(sel).tap()
    await page.locator('#cover').waitFor({ state: 'hidden' })
    if (!offline)
      await page.waitForFunction(() =>
        document.querySelector('#connection').textContent.includes('ONLINE'),
      )
    await tap('#store')
    await tap('#catalog [data-type=emote]')
    const wallet = () => page.evaluate(() => JSON.parse(localStorage.getItem('kr.wallet.v2')))
    for (let id = 0; id < 7; id++) {
      if (id) await tap('#newer')
      assert.equal(await page.textContent('#piece'), catalog.emote[id].name)
      await page.waitForTimeout(dev ? 555 : 280)
      if (dev || id === 2) await shot('emote-' + id)
      if (id) await tap('#buy')
      assert.equal(await page.textContent('#buy'), 'Equipped')
      if (id) assert.equal((await wallet()).equippedEmote, id)
    }
    await tap('#older')
    await tap('#buy')
    assert.equal((await wallet()).balance, 1200 - catalog.emote.reduce((n, o) => n + o.price, 0))
    await tap('#closeStore')
    await page.reload()
    await page.locator('#cover').waitFor({ state: 'hidden' })
    assert.equal((await wallet()).equippedEmote, 5)
    if (dev) {
      const race = await page.evaluate(() => window.measureRace())
      for (const [i, row] of race.go.entries()) assert.deepEqual(row, [0, 0, 0, 0, i])
      for (const rows of [race.boost, race.stumble])
        for (const row of rows) assert.equal(row[2], rows[0][3] - row[3])
      assert.equal(race.boost[1][4], 0)
      assert.ok(race.boost[1][2] < 0 && race.stumble[2][2] > 0)
      console.log('GO and overtakes', race)
      await shot('overtake')
      for (const [n, width, height] of [
        [4, 390, 844],
        [3, 360, 640],
        [2, 430, 932],
        [4, 960, 540],
      ]) {
        await page.setViewportSize({ width, height })
        await page.evaluate((n) => window.finalScene(n), n)
        await page.waitForTimeout(1790)
        await shot('podium-' + width)
        assert.equal(await page.locator('#medals span').count(), n)
        await page.evaluate(() => window.stopScene())
      }
    } else {
      if (!offline)
        await page.waitForFunction(() =>
          document.querySelector('#connection').textContent.includes('ONLINE'),
        )
      await tap('#modePicker')
      await tap('#pick-rush')
      await tap('#private')
      await tap('#sizes button:first-child')
      await tap('#confirmRoom')
      await page.waitForFunction(() => document.querySelector('#seats').children.length === 2)
      if (!offline) {
        const code = await page.textContent('#code')
        remote = new WebSocket(origin.replace(/^http/, 'ws'))
        remote.on('open', () =>
          remote.send(
            JSON.stringify({
              type: 'join',
              code,
              version: VERSION,
              equippedEmote: 2,
              name: 'Nila',
              runnerId: 'zoya',
            }),
          ),
        )
        let started = false
        remote.on('message', (raw) => {
          const m = JSON.parse(raw)
          if (m.type === 'seat') remote.send(JSON.stringify({ type: 'ready', loaded: true }))
          if (m.state && m.state.tick === 0) {
            assert.deepEqual(
              m.state.players.map((p) => p.equippedEmote),
              [5, 2],
            )
            for (const p of m.state.players)
              assert.deepEqual([p.distance, p.progress, p.y, p.lane, p.rate], [0, 0, 0, 1, 1])
            started = true
          }
        })
        await page.getByText('Nila', { exact: true }).first().waitFor()
        await tap('#bot')
        await page.waitForFunction(() => document.querySelector('time').textContent === '00:01')
        assert.ok(started)
      } else await tap('#bot')
      await page.locator('#earnings').waitFor()
      await page.waitForTimeout(1870)
      assert.equal(await page.locator('#medals span').count(), 2)
      assert.ok((await page.textContent('#medals')).includes('Mira'))
      if (!offline) assert.ok((await page.textContent('#medals')).includes('Nila'))
      await shot('podium')
      await page.locator('#panel footer .pair button').tap()
      await page.locator('#home').waitFor()
      remote?.close()
    }
    assert.deepEqual(errors, [])
    console.log(tag, 'store purchases, equip, podium passed', errors)
    await page.close()
  }
} finally {
  remote?.close()
  await browser.close()
}
