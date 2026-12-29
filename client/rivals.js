import { relativeZ } from './rules.js'
import { GROUND_Y } from './lanes.js'
import * as T from './vendor/three.module.min.js'
import { Motion } from './motion.js'
import { runner, lookKey } from './runner.js'
import { distance } from './course.js'
import { stridePhase } from './intro.js'
import { character, SEAT_COLORS } from './roster.js'

// One unlit pass per shape. All of a runner's articulated parts share
// one material and the opaque track still occludes the whole silhouette.
function silhouette() {
  return new T.ShaderMaterial({
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    uniforms: {
      alpha: { value: 0.34 },
      colors: { value: SEAT_COLORS.map((hex) => new T.Color(hex)) },
      flash: { value: 1 },
    },
    vertexShader: `
      uniform vec3 colors[4];
      varying vec3 tint;
      varying float age;
      varying float edge;
      varying float light;
      void main(){
        mat3 b=mat3(instanceMatrix);
        vec3 n=normalize(normalMatrix*b*(normal/vec3(dot(b[0],b[0]),dot(b[1],b[1]),dot(b[2],b[2]))));
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        edge=pow(1.-clamp(dot(n,normalize(-p.xyz)),0.,1.),2.);
        tint=colors[int(instanceColor.x)];
        light=.32+.17*n.y+.63*instanceColor.y;
        age=instanceColor.z;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      uniform float alpha,flash;
      varying float age;
      varying vec3 tint;
      varying float edge;
      varying float light;
      void main(){
        vec3 c=tint*(light+edge*1.25)+vec3(.016+edge*.21);
        if(age>0.){
          float noise=fract(52.982*fract(dot(floor(gl_FragCoord.xy/3.),vec2(.06711,.00584))));
          if(noise<smoothstep(.2,1.,age)) discard;
          vec3 siren=age<.21?vec3(3.,.01,.06):vec3(.02,.4,3.);
          c=mix(c,siren,flash*(1.-smoothstep(.32,.68,age)));
        }
        // Soften foreground runners as they approach the chase camera.
        float nearFade=smoothstep(1.7,5.4,1./gl_FragCoord.w);
        gl_FragColor=vec4(c,alpha*(1.-age*age)*nearFade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
export function rivals(scene, canvas) {
  // One instance stream per shape for the whole pack. The three color
  // channels carry the palette index, part luminance and dissolve time.
  const material = silhouette(),
    batches = new Map()
  function submit(geo, parts, origin, seat, age) {
    let draw = batches.get(geo)
    if (!draw) {
      const capacity = 3 * 64
      draw = new T.InstancedMesh(geo, material, capacity)
      draw.frustumCulled = false
      draw.castShadow = draw.receiveShadow = false
      draw.count = 0
      draw.instanceMatrix.setUsage(T.DynamicDrawUsage)
      draw.instanceColor = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(
        T.DynamicDrawUsage,
      )
      scene.add(draw)
      batches.set(geo, draw)
    }
    if (parts.length + draw.count > draw.instanceMatrix.count) throw Error('Rival shape budget exceeded')
    const buffer = draw.instanceMatrix.array
    for (let j = 0; j < parts.length; j++) {
      const i = draw.count++,
        part = parts[j]
      draw.setMatrixAt(i, part.mesh.matrixWorld)
      buffer[16 * i + 12] += origin.x
      buffer[16 * i + 13] += origin.y
      buffer[16 * i + 14] += origin.z
      draw.instanceColor.setXYZ(i, seat, part.light, age)
    }
  }
  const point = new T.Vector3()
  const layer = document.createElement('div')
  layer.className = 'rivalTags'
  layer.setAttribute('aria-hidden', 'true')
  layer.hidden = true
  canvas.after(layer)
  const slots = Array.from({ length: 4 }, (_, index) => {
    const tag = document.createElement('span')
    layer.append(tag)
    tag.hidden = true
    const slot = { tag, motion: new Motion(), models: new Map(), age: 0 }
    slot.submit = (geo, parts, pos) => submit(geo, parts, pos, index, slot.age)
    return slot
  })
  function drop(s) {
    if (!s.tag.hidden) s.tag.hidden = true
    if (s.rig) s.rig.root.visible = false
  }
  function hide() {
    if (layer.hidden) return
    layer.hidden = true
    for (const draw of batches.values()) draw.visible = false
    for (const s of slots) drop(s)
  }
  function update(
    camera,
    players,
    seat,
    tick,
    dt,
    phase,
    reset,
    level,
    reduce,
    fade,
    pace,
    glints,
    game,
    hero,
  ) {
    if (players.length < 2 || level === 'Off' || !fade) return hide()
    if (layer.hidden) layer.hidden = false
    for (const draw of batches.values()) draw.count = 0
    for (let i = players.length; i < slots.length; i++) drop(slots[i])
    material.uniforms.alpha.value = material.opacity = (level === 'Subtle' ? 0.155 : 0.34) * fade
    material.uniforms.flash.value = reduce ? 0.18 : 1
    camera.updateMatrixWorld()
    for (let i = 0; i < players.length; i++) {
      const p = players[i],
        s = slots[i],
        { tag } = s
      const fresh = reset || !s.rig?.root.visible
      if (i === seat || (p.out && (fresh || s.motion.endTime >= 0.52))) {
        drop(s)
        continue
      }
      if (fresh || s.id !== p.runnerId || s.name !== p.name || s.hat !== p.gear?.hat) {
        drop(s)
        s.id = p.runnerId
        s.name = p.name
        s.hat = p.gear?.hat
        const profile = character(s.id)
        const key = lookKey(profile.id, p.gear)
        if (!s.models.has(key)) {
          const model = runner(false, profile.id, s.submit, p.gear)
          if (s.models.size >= 5) s.models.delete(s.models.keys().next().value)
          s.models.set(key, model)
        }
        s.rig = s.models.get(key)
        s.rig.root.visible = true
        tag.textContent = p.id + ' · ' + (p.name || profile.name)
        s.half = Math.min(53, Math.max(34, tag.textContent.length * 3.8 + 6))
        tag.style.setProperty('--seat', SEAT_COLORS[i])
      }
      const prediction = game?.prediction
      const sample = prediction?.ghosts[i]
      const pose = sample?.lane != null && i !== game.localIndex ? sample : p
      const time = pose === p ? tick : prediction.ghostTick
      const stride =
        (pose !== p
          ? stridePhase(time, distance(pose.progress, game.track))
          : game && p.progress != null && tick > 0
            ? stridePhase(
                tick,
                distance(p.progress + Math.max(0, tick - game.state.tick) * (p.rate ?? 1), game.track),
              )
            : phase) +
        i * 1.73
      const m = s.motion.update(pose, time, dt, stride, fresh)
      m.pace = pace
      m.dt = dt
      m.resetPose = fresh
      // Only pose interpolation is delayed. Depth uses both distances
      // from the very same referee tick, including during spectator swaps.
      const pos = s.rig.root.position
      pos.x = m.x
      pos.z = relativeZ(players[seat], p)
      pos.y = GROUND_Y + m.height + m.hop + m.roof
      s.age = p.out ? Math.min(1, m.endTime / 0.52) : 0
      // A perfectly overlapping transparent mesh would obscure the local
      // runner. Keep the tag, and reveal the mesh as soon as they separate.
      const overlap =
        Math.abs(pos.z) < 0.38 && Math.abs(pos.x - hero.x) < 0.38 && Math.abs(pos.y - hero.y) < 0.45
      if (!overlap) s.rig.pose(stride, m.bank, m.jump, m.slide, m, 0)
      const hidden = p.out || pos.z >= camera.position.z - 0.4
      if (tag.hidden !== hidden) tag.hidden = hidden
      if (hidden) continue
      glints?.add(p, pos, s.rig, material.opacity * 1.25, m)
      point.set(pos.x, pos.y + 2.09 - m.slide * 1.05, pos.z).project(camera)
      let projectedX = (point.x + 1) * innerWidth * 0.5
      if (pos.z >= 0 && Math.abs(pos.x - hero.x) < 0.75)
        projectedX += (i % 2 ? 1 : -1) * Math.min(115, innerWidth * 0.27)
      const tx = T.MathUtils.clamp(projectedX, s.half, innerWidth - s.half)
      let ty = Math.max(90, (1 - point.y) * innerHeight * 0.5)
      for (let j = 0; j < i; j++) {
        const other = slots[j]
        if (
          !other.tag.hidden &&
          Math.abs(tx - other.tx) < s.half + other.half &&
          Math.abs(ty - other.ty) < 21
        )
          ty = other.ty - 22
      }
      s.tx = tx
      s.ty = ty
      const pursuit = p.until > Math.max(0, tick)
      if (s.pursuit !== pursuit) tag.classList.toggle('pursuit', (s.pursuit = pursuit))
      const x = Math.round(tx),
        y = Math.round(ty)
      if (s.x !== x || s.y !== y) {
        s.x = x
        s.y = y
        tag.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-100%)'
      }
    }
    for (const draw of batches.values()) {
      draw.visible = draw.count > 0
      if (draw.visible) draw.instanceMatrix.needsUpdate = draw.instanceColor.needsUpdate = true
    }
    const opacity = String(fade * (level === 'Subtle' ? 0.54 : 0.88))
    if (layer.style.opacity !== opacity) layer.style.opacity = opacity
  }
  return { update, hide }
}
