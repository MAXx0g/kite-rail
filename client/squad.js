import * as T from './vendor/three.module.min.js'
import { actorDepth, actorMaterial, lookKey, runner } from './runner.js'
import { SEAT_COLORS } from './roster.js'

const formations = [
  [],
  [[0, 0]],
  [
    [-0.62, 0],
    [0.68, -0.58],
  ],
  [
    [0, 0],
    [-1.19, -1.38],
    [1.19, -1.38],
  ],
  [
    [0, 0],
    [-1.23, -1.65],
    [1.19, -1.23],
    [2.6, -2.53],
  ],
]
const ease = (n) => T.MathUtils.smoothstep(n, 0, 1)

// The default model supplies an articulated pose. Only its batch submission
// adapter knows how those local parts are represented by the renderer.
function teammate(member, submit) {
  return runner(false, member.id, submit, member.gear, false, null, true)
}
export function squad(scene, contact, glints) {
  const material = actorMaterial(false),
    batches = new Map()
  const root = new T.Object3D(),
    product = new T.Matrix4(),
    point = new T.Vector3()
  const layer = document.createElement('div')
  layer.className = 'squadNames'
  layer.setAttribute('aria-hidden', 'true')
  document.getElementById('modelArea')?.append(layer)
  const slots = Array.from({ length: 4 }, () => {
    const tag = document.createElement('div')
    tag.innerHTML = '<b></b><small></small>'
    layer.append(tag)
    return { tag, idle: { idle: true }, readyAt: -100, position: new T.Vector3() }
  })
  function submit(geo, parts) {
    let draw = batches.get(geo)
    if (!draw) {
      draw = new T.InstancedMesh(geo, material, 384)
      draw.frustumCulled = false
      draw.castShadow = true
      draw.customDepthMaterial = actorDepth
      draw.instanceMatrix.setUsage(T.DynamicDrawUsage)
      draw.count = 0
      scene.add(draw)
      batches.set(geo, draw)
    }
    for (const part of parts) {
      const n = draw.count++
      draw.setMatrixAt(n, product.multiplyMatrices(root.matrix, part.mesh.matrixWorld))
      draw.setColorAt(n, part.color)
    }
  }
  const frame = { count: 1, x: 0, target: 0, span: 0, raise: 0 }
  let previousMembers
  let last = 0,
    elapsed = 0,
    previousCount = 0
  function arrange(layout, time, preview) {
    const members = preview ? null : layout.members
    const count = members?.length || 1
    const formation = formations[count]
    const dt = Math.min(0.1, Math.max(0, time - last))
    last = time
    elapsed = time
    const blend = !previousCount || preview || layout !== frame.layout ? 1 : 1 - Math.exp(-dt * 10)
    frame.count = count
    frame.layout = layout
    frame.target = T.MathUtils.lerp(frame.target, count === 4 ? 0.51 : 0, blend)
    frame.x = T.MathUtils.lerp(frame.x, formation[0][0], blend)
    frame.span = T.MathUtils.lerp(frame.span, [0, 0, 2.46, 3.44, 4.3][count], blend)
    frame.raise = T.MathUtils.lerp(frame.raise, count > 1 ? 1 : 0, blend)
    previousCount = count
    if (members && members !== previousMembers) {
      // Keep the same animated body when somebody else leaves the row.
      for (let i = 1; i < count; i++) {
        const index = slots.findIndex(
          (slot, j) => j >= i && slot.member?.presenceId === members[i].presenceId,
        )
        if (index > i) [slots[i], slots[index]] = [slots[index], slots[i]]
      }
    }
    previousMembers = members
    for (let i = 0; i < 4; i++) {
      const slot = slots[i],
        m = members?.[i]
      const hidden = !m || count < 2
      if (slot.tag.hidden !== hidden) slot.tag.hidden = hidden
      if (!m) {
        slot.member = null
        continue
      }
      const old = slot.member
      const enter = old?.presenceId !== m.presenceId
      if (enter) {
        slot.spawn = time
        slot.readyAt = -100
      }
      if (m.ready && !enter && !old.ready) slot.readyAt = time
      if (enter || m !== old) {
        slot.tag.firstChild.textContent = m.name
        slot.tag.lastChild.textContent = m.ready && m.role !== 'BOT' ? '✓ READY' : m.role
        slot.tag.style.setProperty('--team', SEAT_COLORS[m.seat])
        slot.tag.className = m.ready && m.role !== 'BOT' ? 'ready' : ''
      }
      slot.member = m
      const [x, z] = formation[i]
      const pos = slot.position
      pos.x = T.MathUtils.lerp(pos.x, x, enter ? 1 : blend)
      pos.z = T.MathUtils.lerp(pos.z, z, enter ? 1 : blend)
      if (i && slot.key !== lookKey(m.id, m.gear)) {
        slot.key = lookKey(m.id, m.gear)
        slot.model = teammate(m, submit)
      }
    }
    frame.cheer = Math.sin(Math.PI * ease((time - slots[0].readyAt) / 0.83))
    return frame
  }
  function draw(camera, exit = 0) {
    for (const batch of batches.values()) batch.count = 0
    if (exit === 1 && layer.hidden && !batches.size) return
    if (layer.hidden !== (frame.count < 2 || exit > 0)) layer.hidden = frame.count < 2 || exit > 0
    if (frame.count > 1 && exit < 1) {
      camera.updateMatrixWorld()
      const { width, height, x, y } = frame.layout
      const cell = (width - 106) / frame.count
      const tagW = Math.max(42, Math.min(90, cell - 5))
      const order = frame.count === 4 ? [1, 0, 2, 3] : frame.count === 3 ? [1, 0, 2] : [0, 1]
      let right = 51
      for (const i of order) {
        const slot = slots[i],
          { position: pos, member: m, tag, idle } = slot
        const age = elapsed - slot.spawn
        const enter = ease(age / 0.46)
        const pulse = Math.sin(Math.PI * ease((elapsed - slot.readyAt) / 0.83))
        if (i) {
          root.position.copy(pos)
          root.position.z -= 0.65 * (1 - enter)
          root.rotation.y = Math.PI + 0.1 - pos.x * 0.16 + 0.065 * Math.sin(elapsed * 1.3 + i * 5)
          const scale = enter * (1 - exit)
          root.scale.setScalar(scale)
          root.updateMatrix()
          idle.breath = elapsed * (2.03 + i * 0.32) + i * 2
          idle.emote = Math.max(pulse, 0.46 * Math.sin(Math.PI * enter))
          slot.model.pose(idle.breath, 0, 0, 0, idle)
          contact(root.position, 0, scale)
        }
        glints.arrival(pos, SEAT_COLORS[m.seat], age, pulse, 1 - exit)
        if (exit) continue
        point.set(pos.x, 2.19, pos.z).project(camera)
        const cx = width * 0.5 + (point.x + 1) * innerWidth * 0.5 - x
        const cy = height * 0.5 + (1 - point.y) * innerHeight * 0.5 - y
        const left = Math.max(
          right,
          Math.min(cx - tagW / 2, width - 51 - (frame.count - order.indexOf(i)) * (tagW + 3)),
        )
        right = left + tagW + 3
        const tx = Math.round(left),
          ty = Math.max(1, Math.round(cy - 33))
        if (slot.width !== tagW) {
          tag.style.width = tagW + 'px'
          slot.width = tagW
        }
        if (slot.x !== tx || slot.y !== ty) {
          tag.style.transform = 'translate(' + tx + 'px,' + ty + 'px)'
          slot.x = tx
          slot.y = ty
        }
      }
    }
    flush()
  }
  function flush() {
    for (const batch of batches.values()) {
      batch.visible = batch.count > 0
      if (batch.visible) batch.instanceMatrix.needsUpdate = batch.instanceColor.needsUpdate = true
    }
  }
  // Reuse the lobby's full-detail instance streams for the whole podium.
  function winners(entries, elapsed, quality) {
    layer.hidden = true
    for (const batch of batches.values()) batch.count = 0
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i],
        slot = slots[i],
        p = e.player
      const key = lookKey(p.runnerId, p.gear)
      if (slot.key !== key) {
        slot.key = key
        slot.model = teammate({ id: p.runnerId, gear: p.gear }, submit)
      }
      root.position.set(e.x, e.y, e.z)
      root.rotation.y = Math.PI - 0.085 * e.x
      root.scale.setScalar(e.scale)
      root.updateMatrix()
      const pose = slot.idle
      pose.victory = e.clip
      pose.elapsed = e.time
      slot.model.pose(elapsed, 0, 0, 0, pose, quality)
      pose.victory = null
      contact(root.position, e.y - 0.072, e.scale)
    }
    flush()
  }
  return { arrange, draw, frame, winners }
}
