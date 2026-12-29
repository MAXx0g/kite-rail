import { LANE_CENTERS, GROUND_Y } from './lanes.js'
import * as T from './vendor/three.module.min.js'
import { materials } from './textures.js'
import { bridge } from './bridge.js'
import { Motion, nearMiss, clearance } from './motion.js'
import { sound } from './audio.js'
import { runner, wardrobe } from './runner.js'
import { rivals } from './rivals.js'
import { distance } from './course.js'
import { sudden } from './rules.js'
import { replayTick } from './records.js'
import { obstacles } from './obstacles.js'
import { active } from './powers.js'
import { festivities } from './podium.js'
import { squad } from './squad.js'
import { environment } from './atmosphere.js'
import { effects } from './effects.js'
import { presence, lantern } from './presence.js'

import {
  contactPart,
  rampHeight,
  trains,
  runnerRadius,
  stepTolerance,
  noseClearance,
  isTrain,
} from './train.js'
import { intro, ease, stridePhase } from './intro.js'
import { finish } from './finish.js'

export const presets = ['60 FPS', 'Balanced', 'Ultra']
export function createScene(canvas, initial = 1) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
  })
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.09
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(62, 1, 0.1, 360)
  scene.fog = new T.FogExp2(0xcd8592, 0.0148)
  environment(renderer, scene)
  const display = finish(renderer)
  const sun = new T.DirectionalLight(0xffb361, 4.16)
  sun.position.set(-6.8, 7.7, -25)
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.5, far: 56 })
  sun.shadow.normalBias = 0.018
  sun.shadow.bias = -0.00032
  const siren = new T.PointLight(0xff0022, 0, 8, 2)
  scene.add(siren, sun, sun.target, new T.HemisphereLight(0xa39ade, 0x5eaeb5, 1.57))
  const m = materials(),
    world = bridge(scene, m),
    hazards = obstacles(scene, m)
  const cop = runner(true),
    hero = wardrobe(cop),
    pack = rivals(scene, canvas),
    motion = new Motion()
  hero.select()
  scene.add(hero.root, cop.root)
  const dusk = new T.Color(0xcd8592),
    midnight = new T.Color(0x393357)
  const warm = new T.Color(0xffae73),
    cool = new T.Color(0x9995ff)
  let lastNight = -1
  function lighting(night) {
    if (lastNight === night) return
    lastNight = night
    renderer.toneMappingExposure = 1.01 + 0.08 * night
    scene.environmentIntensity = 0.91 - 0.26 * night
    sun.intensity = 4.45 - 2.91 * night
    sun.color.copy(warm).lerp(cool, night)
    scene.fog.color.copy(dusk).lerp(midnight, night)
  }
  const ghosts = new Map(),
    ghostMotion = new Motion(),
    sample = { hits: 0, out: false, rank: 0 }
  const aqua = new T.MeshBasicMaterial({
    color: 0x74fff6,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    toneMapped: false,
  })
  let ghost,
    lastGhostTick = -1
  function replay(game, t, d, reset) {
    const pb = game.best,
      frames = pb?.frames
    if (ghost) ghost.root.visible = false
    if (!frames || game.state.over) return
    t = replayTick(frames, t * 50 + game.state.penalty)
    if (t >= frames.length - 1) return
    if (!ghosts.has(pb.runnerId)) {
      const rig = runner(false, pb.runnerId, null, null, true)
      for (const mesh of rig.root.children) {
        mesh.material = aqua
        mesh.instanceColor = null
        mesh.castShadow = false
      }
      ghosts.set(pb.runnerId, rig)
      scene.add(rig.root)
    }
    ghost = ghosts.get(pb.runnerId)
    const n = Math.floor(t),
      f = frames[n],
      dist = f[0] + (frames[n + 1][0] - f[0]) * (t - n)
    sample.lane = f[1]
    sample.jump = f[2]
    sample.roof = T.MathUtils.clamp(Number(pb.roofs?.[n]) || 0, 0, 2.4)
    sample.jumpBase = T.MathUtils.clamp(Number(pb.roofs?.[f[2]]) || 0, 0, 2.4)
    sample.slide = f[3]
    const phase = stridePhase(t, dist)
    const pose = ghostMotion.update(
      sample,
      t,
      Math.min(0.08, Math.max(0, (t - lastGhostTick) / 20)),
      phase,
      reset || t - lastGhostTick > 3 || t < lastGhostTick,
    )
    lastGhostTick = t
    const z = d - dist
    ghost.root.visible = z < 3 && z > -66
    if (ghost.root.visible) {
      ghost.root.position.set(pose.x, GROUND_Y + pose.roof + pose.height + pose.hop, z)
      ghost.pose(phase, pose.bank, pose.jump, pose.slide, pose, 0)
    }
  }
  cop.root.visible = false
  const animateEffects = effects(scene, hero, cop)
  const glints = presence(scene, animateEffects.contact),
    party = squad(scene, animateEffects.contact, glints),
    beam = lantern(scene)
  const collar = new T.Vector3(),
    targetLight = new T.Vector3()
  let captureAt = -1,
    dustReleased = false,
    captureOfficer = 0,
    coins = 0,
    pickup = -1,
    smash = -1,
    grazed = -2
  const impact = document.getElementById('impact'),
    speedLines = document.getElementById('speedLines')
  let quality = -1,
    last = 0,
    x = 0,
    officer = 6,
    slide = 0,
    height = 0,
    camX = 0,
    camLift = 0,
    velocity = 0,
    tilt = 0
  let lastTrack,
    lastId,
    hits = 0,
    tokens = 0,
    freeze = 0,
    impactAt = -1000
  const mobile = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches
  let ratio = 1,
    meanMs = 0,
    recoveryStart = 0,
    budgetStart = 0,
    samples = 0
  function resize() {
    camera.aspect = innerWidth / innerHeight
    ratio = Math.min(devicePixelRatio, [1.1, 1.35, mobile ? 1.5 : 2][quality])
    renderer.setPixelRatio(ratio)
    meanMs = budgetStart = recoveryStart = samples = 0
    renderer.setSize(innerWidth, innerHeight, false)
  }
  function scaleUltra(now, elapsed) {
    if (elapsed <= 0 || elapsed > 250) {
      meanMs = recoveryStart = budgetStart = 0
      return
    }
    meanMs = meanMs ? meanMs + (elapsed - meanMs) * 0.08 : elapsed
    // Small, infrequent steps avoid reallocating the HDR targets each frame.
    const ceiling = Math.min(1.45, devicePixelRatio)
    const floor = Math.min(1, ceiling)
    const slow = meanMs > 19
    const fast = meanMs < 17.2
    budgetStart = slow ? budgetStart || now : 0
    recoveryStart = fast ? recoveryStart || now : 0
    let next = ratio
    if (slow && ratio > floor && now - budgetStart >= 1500)
      next = Math.max(floor, Math.min(ceiling, Math.round((ratio - 0.1) * 20) / 20))
    if (fast && ratio < ceiling && now - recoveryStart >= 4000)
      next = Math.min(ceiling, Math.round((ratio + 0.05) * 20) / 20)
    if (next !== ratio) {
      ratio = next
      renderer.setPixelRatio(ratio)
      recoveryStart = budgetStart = meanMs = 0
    }
  }
  function setQuality(level) {
    if (level === quality) return
    quality = level
    if (sun.shadow.map) {
      sun.shadow.map.dispose()
      sun.shadow.map = null
    }
    renderer.shadowMap.enabled = sun.castShadow = level !== 0
    const size = level === 2 ? 1024 : 512
    sun.shadow.mapSize.set(size, size)
    const radius = mobile && level === 2 ? 7 : 10
    Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius })
    sun.shadow.camera.updateProjectionMatrix()
    resize()
    display.prepare(scene, camera)
  }
  setQuality(initial)
  window.addEventListener('resize', resize)
  let rowIndex = 0,
    staging = false
  const ring = new T.Mesh(
    new T.RingGeometry(0.808, 0.832, 72),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.88, toneMapped: false }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.096
  scene.add(ring)
  const alertPos = new T.Vector3(),
    fillPos = new T.Vector3(-1.35, 2.53, 2.14),
    warmFill = new T.Color(0xffdfb5)
  const shot = {},
    chase = { reach: 0 },
    origin = { position: new T.Vector3(), view: null }
  const approach = intro(0).travel
  let yaw = 0,
    breath = 0,
    emote = 0,
    launch = false,
    opening = false,
    lead = 0
  const idle = { idle: true, emote: 0 }
  let awards
  function ceremony(entries, now, reduced, panel) {
    awards ??= festivities(scene, camera, party)
    awards.begin(entries, now, reduced, panel)
    pack.hide()
    beam(null, null, 0)
    lighting(0)
    sun.target.position.set(0, 0, 0)
    sun.position.set(-6.8, 7.7, -25)
    siren.position.set(-0.3, 4.3, 1.42)
    siren.color.setHex(0xffdc90)
    siren.intensity = 14
    if (ghost) ghost.root.visible = false
    ring.visible = hero.root.visible = cop.root.visible = false
    hazards(null, 0, 0, 0)
    glints.begin(now * 0.001)
    glints.end()
    if (impact) impact.style.opacity = 0
    if (speedLines) speedLines.style.opacity = 0
    staging = true
  }
  function podium(now) {
    animateEffects(0, now * 0.001, quality, 0, false, false, true, null)
    world(6.2, now * 0.001, quality)
    awards.draw(now, quality)
    display(scene, camera, quality, 0, 0)
  }
  // Compile alone does not upload instance streams and textures. Exercise the
  // first pursuit draw under the loading cover before starting any race clock.
  function primeTrack() {
    camera.position.set(0, 3.44, 5.62)
    camera.rotation.x = -0.223
    camera.updateProjectionMatrix()
    hero.select().pose(0, 0, 0, 0, null, quality)
    cop.root.visible = true
    cop.root.position.set(-0.81, 0.08, 1.43)
    cop.pose(0, 0, 0, 0, null, quality)
    world(6.2, 0, quality)
    hazards(
      {
        rows: [
          { pattern: 'cwb', token: 0, z: 9 },
          { pattern: '.t.', tick: 30, token: 0, z: 24 },
        ],
      },
      0,
      0,
      0,
    )
    animateEffects(0.016, 0, quality, 0, true, false, true, {
      trailGain: 1,
      slide: 0,
      jump: 0,
      dodge: 0,
    })
    display(scene, camera, quality, 0, 0)
    cop.root.visible = false
  }
  primeTrack()
  function stage(id, now, layout, switched, gear = null, preview = false) {
    awards?.hide()
    hero.root.visible = true
    idle.victory = preview ? layout.victory : null
    idle.elapsed = idle.victory != null ? Math.max(0, now - layout.start) * 0.001 : 0
    if (idle.victory === 6) {
      awards ??= festivities(scene, camera, party)
      awards.preview(6, idle.elapsed)
    }
    pack.hide()
    glints.begin(now * 0.001)
    beam(null, null, 0)
    staging = true
    ring.material.opacity = 0.88
    cop.root.rotation.y = 0
    lighting(0)
    if (ghost) ghost.root.visible = false
    const model = hero.select(id, gear)
    const group = party.arrange(layout, now * 0.001, preview)
    hero.root.position.set(group.x, GROUND_Y, 0)
    ring.position.x = group.x
    model.suit.userData.aura.value.setScalar(0)
    sun.target.position.set(0, 0, 0)
    sun.position.set(-6.8, 7.7, -25)
    const age = (now - switched) * 0.001
    idle.emote = age >= 0 && age < 0.8 ? Math.sin((age * Math.PI) / 0.8) : 0
    idle.emote = Math.max(idle.emote, group.cheer)
    hero.root.rotation.y = preview
      ? Math.PI + (idle.victory != null ? 0.14 : now * 0.00083)
      : Math.PI + 0.23 + Math.sin(now * 0.00052) * (group.count > 1 ? 0.2 : 0.53) + idle.emote * 0.27
    model.pose(now * 0.0027, 0, 0, 0, idle)
    cop.root.visible = false
    siren.position.set(-1.35, 2.53, 2.14)
    siren.color.setHex(0xffdfb5)
    siren.intensity = 6.3
    hazards(null, 0, 0, 0)
    ring.visible = true
    ring.material.color.setHex(model.profile.accent)
    world(6.2, now / 1000, quality)
    idle.preview = preview
    idle.trail = gear?.trail || 0
    idle.trailGain = 1
    idle.slide = idle.dodge = idle.jump = 0
    animateEffects(
      0.015,
      now / 1000,
      quality,
      0,
      false,
      false,
      true,
      preview && idle.trail ? idle : null,
    )
    const w = innerWidth,
      h = innerHeight
    const size = Math.max(92, layout.height - 36 * group.raise)
    const z =
      (h / (2 * Math.tan(0.4))) *
      Math.max(
        (idle.victory != null ? 3.28 : 2.34) / size,
        group.span / Math.max(155, (layout.width || w) - 104),
      )
    camera.fov = (0.8 * 180) / Math.PI
    camera.setViewOffset(w, h, w * 0.5 - layout.x, h * 0.5 - layout.y - 17 * group.raise, w, h)
    camera.position.set(
      group.target + (-0.19 + 0.145 * group.raise) * z,
      1.38 + Math.min(0.145 * z, 2.1) * group.raise,
      z,
    )
    camera.lookAt(group.target, idle.victory != null ? 1.44 : 1.14, 0)
    party.draw(camera)
    glints.end()
    origin.position.copy(camera.position)
    origin.fov = camera.fov
    origin.view ??= {}
    Object.assign(origin.view, camera.view)
    yaw = hero.root.rotation.y
    breath = now * 0.0027
    emote = idle.emote
    display(scene, camera, quality, 0, 0)
  }
  function render(game, p, tick, now, reduce = false, blur = true, ghostLevel = 'On') {
    if (staging) {
      awards?.hide()
      hero.root.visible = true
      staging = false
      camera.clearViewOffset()
      camera.aspect = innerWidth / innerHeight
      hero.root.rotation.y = 0
      lastTrack = null
    }
    const cue = intro(tick, shot),
      cut = game.quickStart
    const cinematic = tick < 0 && !cut && !!origin.view
    ring.visible = cinematic && cue.fade < 1
    ring.material.opacity = 0.88 * (1 - cue.fade)
    const seat = game.state.players.indexOf(p)
    const route = game.tracks[seat]
    const next = seat ? p.next : game.state.next
    const contact = seat ? p.contactTick : game.state.contactTick
    const newRace = lastTrack !== game.track
    const reset = newRace || lastId !== p.id
    if (reset) {
      meanMs = recoveryStart = budgetStart = samples = 0
      lastId = p.id
      lastTrack = game.track
      tokens = p.tokens
      coins = p.coins || 0
      smash = p.smashTick ?? -1
      pickup = p.pickupTick ?? -1
      captureAt = -1
      grazed = -2
      hits = p.hits
      rowIndex = next
      hero.select(p.runnerId, p.gear)
      x = LANE_CENTERS[p.lane]
      velocity = height = slide = tilt = freeze = 0
      impactAt = -1000
      // A camera handoff keeps the original approach distance. Resetting
      // it here would make the bridge and scenery jump backwards.
      if (newRace) {
        camX = x
        opening = cinematic
        lead = opening ? distance(1, game.track) * 20 : 0
      }
      launch = false
      officer = 6
      cop.root.rotation.y = 0
      if (impact) impact.style.opacity = 0
    }
    // Freeze presentation only. The referee, swipes and predicted clock continue.
    if (p.out && captureAt < 0) {
      captureAt = now
      dustReleased = false
      captureOfficer = officer
      freeze = now + 200
      sound('whistle')
    }
    if (p.hits > hits) {
      hits = p.hits
      freeze = Math.max(freeze, now + (reduce ? 20 : 40))
      impactAt = now
      if (impact) {
        impact.style.setProperty('--edgeX', [10, 50, 90][p.lane] + '%')
        impact.style.opacity = reduce ? 0.3 : 0.78
      }
    }
    if (now < freeze) return
    const busted = captureAt >= 0
    const outro = busted ? Math.max(0, (now - captureAt) * 0.001 - 0.2) : 0
    const grab = ease(outro, 0.7, 1.29)
    const sinceImpact = (now - impactAt) * 0.001
    const lunge =
      !busted && p.until > tick ? ease(sinceImpact, 0, 0.27) * (1 - ease(sinceImpact, 0.32, 0.88)) : 0
    const skid = busted
      ? ease(outro, 0.42, 0.7) * (1 - ease(outro, 0.78, 1.13))
      : lunge * ease(sinceImpact, 0.2, 0.39)
    const fallDust = busted && !dustReleased && outro >= 0.43
    if (fallDust) {
      dustReleased = true
      sound('slam')
    }
    // The presets are pixel-ratio ceilings. Reduce only on sustained pressure,
    // never during a hit, tab suspension or initial warm-up.
    const minRatio = quality === 0 ? 0.8 : 0.9
    if (mobile && quality === 2 && tick > 0 && !busted) scaleUltra(now, now - last)
    if (quality !== 2 && ratio > minRatio && tick > 20) {
      if (!budgetStart || now - last > 200) {
        budgetStart = now
        samples = 0
      } else if (++samples >= 90) {
        const fps = (samples * 1000) / (now - budgetStart)
        if (fps < 56) {
          ratio = Math.max(minRatio, Math.floor(ratio * Math.sqrt(fps / 63) * 10) / 10)
          renderer.setPixelRatio(ratio)
        }
        samples = 0
        budgetStart = now
      }
    }
    const dt = Math.max(0.001, Math.min(0.08, (now - last) / 1000))
    last = now
    const pre = cinematic ? (cue.travel - approach) * lead : 0
    const trial = game.track.mode === 'trial',
      state = game.state
    const t = Math.max(0, tick),
      progress =
        Math.floor(tick) <= p.trainUntil
          ? p.trainStop
          : game.prediction && seat === game.localIndex && !busted
            ? game.prediction.progress
            : trial
              ? state.progress +
                Math.max(0, tick - state.tick) * (tick < state.slowUntil ? 0.64 : 1 + state.flow)
              : state.tick < 0 || p.progress == null
                ? t
                : p.progress + (busted ? 0 : Math.max(0, tick - state.tick) * (p.rate ?? 1)),
      travelZ = distance(progress, game.track)
    let d = trial ? Math.min(1000, travelZ) : travelZ
    // Between 20 Hz contacts the interpolated camera must not advance
    // into the nose, or a rising deck move through the runner's shoes.
    if (
      p.enteredFrom < 0 &&
      !p.climb &&
      p.roof + clearance(p, tick) < trains[p.lane].wagon.maxY - stepTolerance
    ) {
      for (let i = next - 1; i <= next; i++) {
        const row = route.rows[i]
        if (!isTrain(row)) continue
        const train = trains[p.lane]
        const part = contactPart(row, p.lane, d - row.z)
        if (
          !part ||
          part === train.ramp ||
          part === train.coupler ||
          (part === train.first && p.roofLane === p.lane)
        )
          continue
        d = Math.min(d, row.z + part.minZ - noseClearance)
      }
    }
    const phase = stridePhase(cinematic ? tick : t, d + pre)
    const night = game.track.mode === 'free' ? T.MathUtils.smoothstep(d, 350, 2100) : 0
    lighting(night)
    if (trial && tick >= 0) replay(game, t, d, reset || t < 1)
    else if (ghost) ghost.root.visible = false
    const danger = tick >= 0 && (sudden(game.track, t) || t < p.until) && !p.out && !game.state.over,
      target = LANE_CENTERS[p.lane]
    motion.update(p, tick, dt, phase, reset)
    motion.dt = dt
    motion.resetPose = reset && !cinematic
    chase.dt = dt
    chase.resetPose = !cop.root.visible
    motion.shot = cinematic ? cue : null
    motion.ready = tick < 0 && !cinematic
    motion.breath = breath + cue.time * 2.7
    motion.emote = cinematic ? emote * (1 - cue.fade) : 0
    const rate =
      (distance(progress + 1, game.track) - distance(progress, game.track)) * 20 * (p.rate ?? 1)
    camLift = reset ? motion.roof : T.MathUtils.damp(camLift, motion.roof, 12, dt)
    motion.trail = p.gear?.trail || 0
    if (busted) {
      motion.endTime = outro
      motion.slide = motion.jump = motion.roll = motion.stumble = motion.bank = motion.compression = 0
      motion.dive = false
      motion.height *= 1 - ease(outro, 0, 0.32)
    }
    motion.pace = ease(rate, 13, 40)
    hero.root.rotation.y = cinematic ? yaw * (1 - cue.turn) : 0
    x = motion.x + motion.sideBump * 0.68
    for (let i = next - 1; i <= next; i++) {
      const row = route.rows[i]
      if (!isTrain(row) || Math.abs(d - row.z) > 13) continue
      const z = d - row.z
      for (let lane = 0; lane < trains.length; lane++) {
        const train = trains[lane]
        const part = contactPart(row, lane, z)
        if (!part) continue
        const top = part === train.ramp ? rampHeight(part, z) : part.maxY
        if (part.lane === p.lane && p.roofLane === p.lane && !p.roofFall && !p.climb) {
          motion.height = Math.max(0, motion.height + motion.roof - top)
          motion.roof = top
        }
        // The rendered dash trails the discrete lane change. Constrain
        // its intermediate X until the runner has cleared the side face.
        if (
          motion.roof + motion.height >= top - stepTolerance ||
          (part.lane === p.lane && p.enteredFrom < 0)
        )
          continue
        const origin = p.enteredFrom >= 0 ? p.enteredFrom : p.lane
        if (origin < part.lane) x = Math.min(x, part.minX - runnerRadius)
        if (origin > part.lane) x = Math.max(x, part.maxX + runnerRadius)
      }
    }
    slide = motion.slide
    height = motion.height + motion.hop + (cinematic ? cue.hop * 0.21 : 0)
    const air = motion.jump
    const leave = cinematic ? ease(cue.time, 0, 0.6) : 1
    hero.root.position.set(x + party.frame.x * (1 - leave), GROUND_Y + height + motion.roof, 0)
    ring.position.x = hero.root.position.x
    if (mobile && quality === 2) {
      sun.target.position.set(x, motion.roof, 0)
      sun.position.set(x - 6.8, motion.roof + 7.7, -25)
    }
    const actor = hero.select(p.runnerId, p.gear)
    actor.pose(phase, motion.bank, air, slide, motion, cinematic && cue.run === 0 ? 2 : quality)
    const newCoin = p.coins > coins
    const shattered = (p.smashTick ?? -1) > smash
    if (newCoin) sound('coin')
    if ((p.pickupTick ?? -1) > pickup) sound('power')
    if (shattered) sound('slam')
    coins = p.coins || 0
    smash = p.smashTick ?? -1
    pickup = p.pickupTick ?? -1
    if (cinematic && !launch && cue.time >= 0.55) {
      sound('gasp')
      launch = true
    }
    if (motion.foot) sound('step', motion.foot)
    if (motion.landed) sound(motion.slam ? 'slam' : 'land')
    if (next < rowIndex) rowIndex = next
    if (next > rowIndex) {
      const row = route.rows[next - 1]
      if (row && p.hitTick !== (contact ?? row.tick) && !p.out) {
        const side = nearMiss(row, p, motion, contact)
        if (side) {
          sound('near', side)
          if (motion.dodgeTime < 0.16) {
            motion.stumbleTime = 0.04
            grazed = now * 0.001
          }
        }
      }
      rowIndex = next
    }
    const pursuit = opening && tick < 40 && !p.out && !state.over
    officer = busted
      ? T.MathUtils.lerp(captureOfficer, -0.28, ease(outro, 0.05, 0.92))
      : cinematic
        ? -16 + 12 * cue.arrival + 5.43 * cue.pursuit
        : T.MathUtils.damp(officer, danger || pursuit ? 1.43 - 0.69 * lunge : 6, 5 + 5 * lunge, dt)
    cop.root.visible = cinematic ? cue.time > 0.43 : officer < 4.65
    chase.reach = cinematic ? cue.look : 0
    chase.grab = grab
    chase.skid = skid
    chase.pace = motion.pace
    const side = cinematic
      ? -0.81 + 0.13 * Math.max(0, -officer)
      : busted
        ? -0.59
        : x < -0.6
          ? 0.81
          : -0.81
    const aim = x + side
    if (reset || cinematic) {
      chase.x = aim
      chase.bank = 0
    }
    chase.x = T.MathUtils.damp(chase.x, aim, busted ? 10 : 8, dt)
    chase.bank = T.MathUtils.damp(
      chase.bank,
      T.MathUtils.clamp((chase.x - aim) * 0.32, -0.34, 0.34) * (1 - grab),
      13,
      dt,
    )
    if (cop.root.visible) {
      cop.root.rotation.y = cinematic ? Math.PI * (1 - cue.pursuit) : 0
      cop.root.position.set(chase.x, motion.roof, officer)
      if (busted) {
        targetLight.setFromMatrixPosition(actor.neck.matrixWorld).add(hero.root.position)
        chase.collar = collar.copy(targetLight).sub(cop.root.position)
        chase.grabSide = 1
      }
      const patrolPhase = stridePhase(t, d + pre - officer)
      cop.pose(patrolPhase, chase.bank, 0, 0, chase, quality)
      if (!cinematic) actor.joinPatrol(hero.root.position)
    }
    beam(cop, targetLight, grab)
    const flash = !reduce && Math.sin(tick * 0.65) > 0
    siren.position.set(cop.root.position.x + (flash ? 0.22 : -0.22), 1.57, officer + 0.21)
    siren.color.setHex(flash ? 0xff1028 : 0x006fff)
    siren.intensity = (danger || pursuit) && cop.root.visible ? (reduce ? 0.75 : 2.35) : 0
    siren.position.y += motion.roof
    if (busted) {
      siren.position.set(x - 0.43, 0.96 + motion.roof, officer - 0.21)
      siren.color.setHex(grab > 0.3 ? 0xffd979 : reduce || outro < 0.39 ? 0xff273b : 0x287dff)
      siren.intensity = reduce ? 1.2 : 2.9
    }
    if (cinematic && cue.time < 1.45) {
      const w = ease(cue.time, 0, 0.17) * (1 - ease(cue.time, 0.94, 1.45))
      siren.position.lerp(alertPos.set(Math.sin(tick * 0.46) * 2.3, 1.06, -1.65), w)
      siren.intensity += w * (reduce ? 3 : 14)
      if (cue.time < 0.17) {
        siren.color.lerp(warmFill, 1 - w)
        siren.position.lerp(fillPos, 1 - w)
        siren.intensity += 6.3 * (1 - w)
      }
    }
    if (reset) motion.kicked = false
    const kick = cinematic && cue.run > 0.48 && !motion.kicked
    if (kick) {
      motion.kicked = true
      sound('slam')
    }
    motion.trailGain = cinematic ? cue.run : 1
    motion.skidX = motion.sideBump
      ? x + Math.sign(motion.sideBump) * 0.37
      : skid
        ? cop.root.position.x
        : null
    motion.skidZ = motion.sideBump ? 0 : skid ? officer : null
    const graze = 1 - ease(now * 0.001 - grazed, 0, 0.28)
    animateEffects(
      dt,
      now * 0.001,
      quality,
      Math.max(slide, skid, graze, Math.abs(motion.sideBump)),
      p.tokens > tokens || newCoin || (shattered && active(p, 'surge')),
      motion.landed || kick || fallDust,
      reset,
      motion,
    )
    tokens = p.tokens
    world(
      d + pre + (opening ? 6.2 + approach * lead : 0),
      now / 1000,
      quality,
      night,
      // Include 9:16 phones in the portrait chase budget. Keep both banks
      // during side-on camera moves and retain the full Ultra frustum.
      !busted && camera.aspect <= (quality === 2 ? 0.5 : 9 / 16) && (!cinematic || cue.orbit === 1),
    )
    if (ghost?.root.visible) animateEffects.contact(ghost.root.position, sample.roof, 0.63)
    glints.begin(now * 0.001, tick, reset)
    // Closed-form critical damping stays stable during uneven frame times.
    const follow = target * (camera.aspect < 0.8 ? 0.836 : 0.46),
      offset = camX - follow
    const w = 19,
      decay = Math.exp(-w * dt),
      change = velocity + w * offset
    camX = follow + (offset + change * dt) * decay
    velocity = (velocity - w * change * dt) * decay
    tilt = T.MathUtils.damp(tilt, Math.max(-0.043, Math.min(0.043, -velocity * 0.004)), 10, dt)
    const age = (now - impactAt) / 1000,
      shake = reduce ? 0 : (age < 0.68 ? Math.exp(-age * 9) : 0) + 0.28 * graze
    if (impact && (age < 0.68 || impact.style.opacity !== '0'))
      impact.style.opacity = age < 0.68 ? (reduce ? 0.32 : 1) * Math.exp(-age * 9) : 0
    const speed = Math.min(1, t / 2000)

    const blurGain =
      tick < 0 || reduce || !blur || !quality || busted
        ? 0
        : Math.max(T.MathUtils.smoothstep(rate, 23, 39), sudden(game.track, t) ? 0.62 : 0)
    if (speedLines) {
      const opacity = (blurGain * 0.3).toFixed(3)
      if (+speedLines.style.opacity !== +opacity) speedLines.style.opacity = opacity
    }
    camera.position.set(
      camX + 0.132 * shake * Math.sin(age * 157),
      3.44 +
        (reduce ? 0 : Math.sin(phase * 2) * 0.023) +
        0.12 * height +
        camLift -
        (reduce ? 0 : 0.12 * motion.compression) +
        shake * 0.105 * Math.sin(age * 111),
      5.62,
    )
    camera.rotation.set(
      -0.223 + 0.021 * shake * Math.sin(age * 87),
      0,
      (reduce ? 0 : tilt) + 0.026 * shake * Math.cos(age * 113),
    )
    camera.fov =
      (camera.aspect < 0.85 ? 65 : 56) +
      speed * 5.7 +
      air * 2 +
      slide +
      1.65 * shake +
      (reduce ? 0 : 4.2 * ease(p.rate || 1, 1, 1.38))
    if (cinematic && cue.orbit < 1) {
      const u = cue.orbit,
        v = 1 - u,
        sweep = reduce ? 0 : Math.sin(Math.PI * u)
      const framing = origin.view
      const offset = party.frame.target
      const angle = Math.atan2(origin.position.x - offset, origin.position.z) * v + sweep * 1.56
      const radius = T.MathUtils.lerp(Math.hypot(origin.position.x - offset, origin.position.z), 5.62, u)
      const r = Math.min(
        T.MathUtils.lerp(radius, 3.59, sweep * sweep),
        3.66 / Math.max(0.01, Math.abs(Math.sin(angle))),
      )
      camera.position.set(
        Math.sin(angle) * r + offset * v,
        origin.position.y * v + camera.position.y * u - 0.56 * sweep,
        Math.cos(angle) * r,
      )
      camera.lookAt(
        offset * v,
        1.14 * v + (camera.position.y - Math.tan(-camera.rotation.x) * r) * u,
        0.42 * sweep * sweep,
      )
      camera.fov = origin.fov * v + camera.fov * u + 19 * sweep * sweep + (reduce ? 0 : 5 * cue.look)
      const off = 1 - ease(cue.time, 0.45, 1.23)
      camera.setViewOffset(
        innerWidth,
        innerHeight,
        framing.offsetX * off,
        framing.offsetY * off,
        innerWidth,
        innerHeight,
      )
    } else if (camera.view?.enabled) camera.clearViewOffset()
    if (busted) {
      const zoom = ease(outro, 0.08, 1.24)
      // Frame the whole arrest, including the planted feet, on narrow phones.
      const portrait = 1 - ease(camera.aspect, 0.43, 0.83)
      const azimuth = zoom * (reduce ? 0.34 : x > 1 ? 0.41 : 1.04)
      const radius = T.MathUtils.lerp(5.62, 3.34 + 0.7 * portrait, zoom)
      camera.position.set(
        x - 0.25 * zoom + radius * Math.sin(azimuth),
        motion.roof + T.MathUtils.lerp(3.44, 1.67, zoom),
        -0.51 * zoom + radius * Math.cos(azimuth),
      )
      camera.lookAt(x - 0.25 * zoom, motion.roof + T.MathUtils.lerp(2.12, 0.71, zoom), -0.51 * zoom)
      camera.fov = T.MathUtils.lerp(camera.fov, 51 + 19 * portrait, zoom)
    }
    camera.updateProjectionMatrix()
    hazards(route, progress, d + pre, next, p, tick, glints, camera.position.z)
    if (cinematic || reset) party.draw(camera, leave)
    glints.add(p, hero.root.position, actor, 1, motion)
    pack.update(
      camera,
      state.players,
      seat,
      tick,
      dt,
      phase,
      reset,
      ghostLevel,
      reduce,
      cinematic ? cue.hud : busted ? 1 - ease(outro, 0, 0.53) : 1,
      motion.pace,
      glints,
      game,
      hero.root.position,
    )
    glints.end()
    display(scene, camera, quality, night, blurGain)
  }
  return {
    render,
    stage,
    ceremony,
    podium,
    setQuality,
    info: renderer.info,
    get proximity() {
      return Math.max(0, Math.min(1, (6 - officer) / 4.57))
    },
  }
}
