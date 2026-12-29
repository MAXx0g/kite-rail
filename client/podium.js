import * as T from './vendor/three.module.min.js'
import { bevel } from './bevel.js'
import { victoryPhase, periods } from './victory.js'
import { catalog } from './profile.js'
import { ease } from './intro.js'

const medal = ['#ffc33b', '#deefff', '#ff8650', '#b69ce5']
const confetti = ['#ff316b', '#ffda36', '#3effbd', '#27c9ff', '#ff9039', '#e266ff']
const { sin, cos, PI } = Math
const x = [0, -1.55, 1.55, 3.04]
const height = [1.24, 0.86, 0.6, 0.08]

// A single reusable pool for streamers, kite diamonds and the salute burst.
export function festivities(scene, camera, party) {
  const base = new T.Group()
  scene.add(base)
  const stamp = new T.Object3D(),
    color = new T.Color(),
    point = new T.Vector3()
  function pool(geo, material, size) {
    const mesh = new T.InstancedMesh(geo, material, size)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    base.add(mesh)
    return mesh
  }
  const paint = new T.MeshBasicMaterial({ side: T.DoubleSide })
  const metal = pool(bevel(), new T.MeshStandardMaterial({ metalness: 0.52, roughness: 0.29 }), 16)
  metal.receiveShadow = true
  const trim = pool(new T.BoxGeometry(), paint, 32)
  const bits = pool(new T.PlaneGeometry(), paint, 320)
  function place(mesh, tint, px, py, pz, w, h, d, rotation = 0, yaw = 0, brightness = 1) {
    stamp.position.set(px, py, pz)
    stamp.rotation.set(0, yaw, rotation)
    stamp.scale.set(w, h, d)
    stamp.updateMatrix()
    mesh.setMatrixAt(mesh.count, stamp.matrix)
    mesh.setColorAt(mesh.count++, color.set(tint).multiplyScalar(brightness))
  }
  function upload(mesh) {
    mesh.visible = !!mesh.count
    if (mesh.count) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
  }
  function salute(px, py, pz, t) {
    const u = (victoryPhase(6, t) - 0.43) * 4.5
    if (u < 0 || u >= 1) return
    for (let j = 0; j < 21; j++) {
      const a = j * 2.4,
        r = 0.47 + u * (0.51 + 0.11 * (j % 4))
      const s = 0.058 * (1 - u)
      place(
        bits,
        '#ffcb36',
        px + cos(a) * r,
        py + 1.85 + sin(a) * r + 0.28 * u,
        pz + 0.13,
        s,
        s * 2,
        1,
        a + u * 4,
        0,
        4,
      )
    }
  }
  function preview(clip, time) {
    base.visible = clip === 6
    if (!base.visible) return
    metal.visible = trim.visible = false
    bits.count = 0
    salute(0, 0, 0, time)
    upload(bits)
  }
  const previous = new T.Vector3(),
    orientation = new T.Quaternion()
  let lastFov, entries, start, reduced, span, center, panel
  let viewport
  function fit() {
    if (!panel) return
    const wide = panel.offsetLeft > innerWidth * 0.46
    const w = wide ? panel.offsetLeft : innerWidth
    const h = wide ? innerHeight : panel.offsetTop
    const margin = Math.min(96, h * 0.21)
    viewport = { w, h, margin }
    panel.parentNode.style.setProperty('--awards-width', w + 'px')
  }
  const observer = new ResizeObserver(fit)
  window.addEventListener('resize', fit)
  function begin(results, now, reduce, drawer) {
    panel = drawer
    panel.parentNode.querySelector('#honors').hidden = false
    start = now
    entries = results
    reduced = reduce
    center = entries.length === 2 ? -0.78 : entries.length === 4 ? 0.74 : 0
    span = entries.length === 2 ? 3.9 : entries.length === 4 ? 6.9 : 5.36
    previous.copy(camera.position)
    orientation.copy(camera.quaternion)
    lastFov = camera.fov
    for (const [i, e] of entries.entries()) {
      e.x = x[i]
      e.y = height[i]
      e.z = i === 3 ? 0.24 : 0
      e.badge.style.setProperty('--medal', medal[e.player.rank - 1])
    }
    observer.observe(panel)
    fit()
    base.visible = true
  }
  function hide() {
    base.visible = false
    if (panel) {
      observer.disconnect()
      panel = entries = null
      party.draw(camera, 1)
      camera.clearViewOffset()
    }
  }
  function draw(now, quality) {
    const elapsed = (now - start) / 1000
    const u = reduced ? 1 : ease(elapsed, 0, 1.15)
    const { w, h, margin } = viewport
    const scale = Math.min(w / span, (h - margin - 28) / 4.45)
    const fov = 43
    const z = innerHeight / (2 * Math.tan((fov * PI) / 360) * Math.max(1, scale))
    const orbit = reduced ? 0 : sin(PI * u)
    camera.fov = lastFov + (fov - lastFov) * u
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      (innerWidth - w) * 0.5 * u,
      (innerHeight - h - margin + 12) * 0.5 * u,
      innerWidth,
      innerHeight,
    )
    camera.position.set(center, 2.55 + 0.05 * z, z)
    camera.lookAt(center, 1.94, 0)
    camera.quaternion.slerp(orientation, 1 - u)
    camera.position.lerp(previous, 1 - u)
    camera.position.x += orbit * 0.84
    camera.position.y += orbit * 0.53
    camera.updateMatrixWorld()
    metal.count = trim.count = bits.count = 0
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i],
        p = e.player
      const rise = reduced ? 1 : ease(elapsed, 0.05 + i * 0.065, 0.76 + i * 0.065)
      const px = e.x,
        y = (e.y = 0.08 + (height[i] - 0.08) * rise)
      e.scale = rise
      e.clip = p.equippedEmote || 0
      e.time = elapsed
      if (i === 3 && p.rank === 4) {
        const cycle = elapsed % (periods[7] + 2 * periods[e.clip])
        if (cycle < periods[7]) {
          e.clip = 7
          e.time = cycle
        } else e.time = cycle - periods[7]
      }
      const tint = medal[p.rank - 1]
      if (i < 3) {
        const high = Math.max(0.001, y - 0.075)
        place(metal, tint, px, 0.07 + high * 0.5, 0, 1.54, high, 1.57)
        place(metal, '#4a163d', px, y - 0.087, 0, 1.54, 0.116, 1.6)
        place(trim, tint, px, y - 0.033, 0, 1.535, 0.05, 1.61, 0, 0, 2.4)
        place(trim, tint, px, 0.119, 0, 1.53, 0.05, 1.61, 0, 0, 1.7)
        for (const side of [-1, 1])
          place(trim, tint, px + side * 0.59, y * 0.5 + 0.02, 0.795, 0.11, 0.11, 0.025, PI / 4, 0, 2.5)
      }
      if (e.clip === 6 && !reduced) salute(px, y, e.z, e.time)
      // A ribbon of moving diamonds in the equipped trail colour.
      const trail = p.gear?.trail
      if (trail)
        for (let j = 0; j < 17; j++) {
          const a = elapsed * 2.6 - j * 0.17,
            r = 0.55 + 0.065 * sin(a * 3)
          place(
            bits,
            trail === 4 ? confetti[j % 6] : catalog.trail[trail].tint,
            px + r * cos(a),
            y + 0.24 + 0.12 * sin(a * 2),
            e.z + r * sin(a),
            0.1 - j * 0.004,
            0.065 - j * 0.003,
            1,
            a,
            0,
            2,
          )
        }
      point.set(px, y - 0.18, 0.84).project(camera)
      const labelWidth = Math.min(128, 1.44 * scale, w / entries.length - 5)
      const left = Math.max(
        labelWidth / 2 + 1,
        Math.min(w - 1 - labelWidth / 2, ((1 + point.x) * innerWidth) / 2),
      )
      const top = Math.min(h - 54, ((1 - point.y) * innerHeight) / 2)
      if (e.width !== labelWidth) {
        e.badge.style.width = labelWidth + 'px'
        e.width = labelWidth
      }
      if (e.left !== Math.round(left) || e.top !== Math.round(top)) {
        e.left = Math.round(left)
        e.top = Math.round(top)
        e.badge.style.transform = 'translate(' + e.left + 'px,' + e.top + 'px) translate(-50%,-10%)'
      }
    }
    if (!reduced)
      for (let i = 0; i < (quality ? 100 : 54); i++) {
        const a = i * 2.39996,
          speed = 0.72 + 0.2 * cos(i * 3)
        const time = (elapsed - 0.42 - (i % 13) * 0.028) * speed
        if (time < 0) continue
        const burst = time < 2.3
        const t = burst ? time : (time - 2.3) % 4.5
        const px =
          center + (burst ? sin(a) * (0.3 + t * 3.1) : sin(a) * span * 0.65 + 0.17 * cos(t * 4 + a))
        const py = burst ? 1 + (0.63 * cos(a) + 6.3) * t - 3.2 * t * t : 6 - t * 1.62
        if (py < 0.18) continue
        const s = 0.051 + 0.025 * cos(i * 1.47)
        place(
          bits,
          confetti[i % 6],
          px,
          py,
          -1.2 + sin(i * 14.2) * 1.6,
          s,
          s * 1.48,
          1,
          PI / 4 + a + 0.65 * sin(4 * t + a),
          a + t * 2,
          1.85,
        )
      }
    upload(metal)
    upload(trim)
    upload(bits)
    party.winners(entries, elapsed, quality)
  }
  return { begin, draw, hide, preview }
}
