import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 1250, height: 720 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 1000))
      errors.push(m.text().slice(0, 100))
    }
  })
  // This harness owns the renderer. Keep the live lobby off the test canvas.
  await p.route('**/main.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8080')
  await p.evaluate(async () => {
    const T = await import('./vendor/three.module.min.js')
    const { environment } = await import('./atmosphere.js'),
      { materials } = await import('./textures.js'),
      { bridge } = await import('./bridge.js')
    document.body.innerHTML = ''
    const renderer = new T.WebGLRenderer({ antialias: true })
    document.body.appendChild(renderer.domElement)
    renderer.setSize(innerWidth, innerHeight)
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 360)
    scene.fog = new T.FogExp2(0xdf8371, 0.0132)
    environment(renderer, scene)
    const sun = new T.DirectionalLight(0xffb361, 4.16)
    sun.position.set(-6.8, 7.7, -25)
    scene.add(sun, new T.HemisphereLight(0xc8dbff, 0x967aab, 1.42))
    const draw = bridge(scene, materials())
    window.capture = (x, y, z, tx, ty, tz, level) => {
      camera.position.set(x, y, z)
      camera.lookAt(tx, ty, tz)
      draw(138, 12, level)
      renderer.render(scene, camera)
    }
  })
  for (const [name, view] of [
    ['river', [10, 3, 2, 8, 0, -42, 2]],
    ['bank', [-28, 1, 5, -45, -1, -20, 2]],
    ['litesky', [11, 4, 3, 10, 1, -45, 0]],
  ]) {
    await p.evaluate((v) => window.capture(...v), view)
    await p.screenshot({ path: '../test-output/' + name + '.png' })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
