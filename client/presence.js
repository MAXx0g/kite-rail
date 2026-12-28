import { active, powerBits, powerKinds, expires } from './powers.js'
import * as T from './vendor/three.module.min.js'

// One transparent instanced stream. The vertex shader bends a unit grid
// into shells, shoulder wakes and ribbons. Each slot reuses its burst state.
const powers = { surge: 0xff9134, spring: 0x46edff, magnet: 0xffc137, shield: 0x80bfff }
const trails = [0, 0xffc328, 0x30edff, 0xff4720, 0xffffff]
export function presence(scene, contact) {
  const capacity = 224
  const geo = new T.PlaneGeometry(1, 1, 20, 12)
  const style = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(
    T.DynamicDrawUsage,
  )
  geo.setAttribute('style', style)
  const material = new T.ShaderMaterial({
    uniforms: { clock: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `
    uniform float clock;
    attribute vec4 style;
    varying vec2 v;
    varying vec3 energy;
    flat varying vec4 fx;
    varying float rim;
    void main(){
      fx=style;v=uv;energy=instanceColor;rim=0.;
      vec3 p=position;
      float a=6.283185*uv.x;
      float u=uv.y;
      if(style.x==5.){
        float lat=3.14159*(u-.5);
        p=vec3(cos(a)*cos(lat),sin(lat),sin(a)*cos(lat));
        vec3 view=normalize(cameraPosition-(instanceMatrix*vec4(p,1.)).xyz);
        rim=pow(1.-abs(dot(p,view)),2.5);
      }else if(style.x==6.){
        float r=.09+.55*u;
        p=vec3(r*cos(a),r*sin(a),u);
      }else if(style.x==7.||style.x==10.){
        p.x+=style.w*u*u+sin(6.*u-clock*7.+style.z)*u*.26;
        p.z=0.;
      }
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    uniform float clock;
    varying vec2 v;
    varying vec3 energy;
    flat varying vec4 fx;
    varying float rim;
    void main(){
      float k=fx.x;
      vec2 d=2.*v-1.;
      float alpha=0.;
      vec3 c=energy;
      if(k==5.){
        vec2 tile=vec2(v.x*36.+v.y*17.,v.x*36.-v.y*17.);
        vec2 q=abs(fract(tile)-.5);
        float seam=smoothstep(.447,.493,max(q.x,q.y));
        float flare=pow(max(0.,cos(12.*v.x+3.*v.y-clock*.79)),16.);
        alpha=.022+rim*(.45+flare*.66)+seam*(.022+.19*rim);
        c=mix(c,vec3(.77,1.,1.),rim);
      }else if(k==6.){
        float wind=pow(.5+.5*cos(v.x*44.+v.y*2.-clock*5.),9.);
        alpha=(.09+.26*wind)*sin(v.y*3.14159)*(1.-.65*v.y);
      }else if(k==7.||k==10.){
        alpha=exp(-7.*abs(d.x))*pow(1.-v.y,1.32);
        c=mix(c,vec3(1.),alpha*.75);
      }else if(k==8.){
        float r=length(d);
        float line=abs(r-.69-.1*sin(clock*9.+fx.z));
        alpha=.78*exp(-line*28.)+.14*exp(-line*6.);
      }else if(k==9.){
        // Contours of equal angle to a pair of poles under the runner.
        vec2 a=d-vec2(0.,.24),b=d+vec2(0.,.24);
        float angle=atan(a.x*b.y-a.y*b.x,dot(a,b));
        float field=angle*22.+1.8*sin(clock*2.-3.*d.y);
        float wave=.54+.46*cos(clock*4.+8.*d.y+angle);
        float edge=1.-smoothstep(.46,1.,dot(d,d));
        alpha=(.021+.26*pow(.5+.5*cos(field),12.))*edge*wave;
      }else if(k==11.){
        float r=length(d);
        alpha=exp(-abs(r-.76)*24.)*(.61+.33*sin(atan(d.y,d.x)*13.+fx.z));
      }else if(k==12.){
        alpha=1.-smoothstep(.25,.93,abs(d.x)+abs(d.y));
        c=mix(c,vec3(1.),.43);
      }else if(k==13.){
        float r=dot(d,d);
        alpha=.34*exp(-4.*r)*(1.-smoothstep(.45,1.,r));
      }else{
        if(k==4.)c=.51+.48*cos(vec3(0.,2.1,4.2)+v.y*6.28-clock*4.);
        alpha=.76*(1.-smoothstep(.0,.91,abs(d.x)))*v.y;
      }
      gl_FragColor=vec4(c*1.85,alpha*fx.y);
    }`,
  })
  material.forceSinglePass = true
  const draw = new T.InstancedMesh(geo, material, capacity)
  const color = new T.Color(),
    pose = new T.Object3D(),
    foot = new T.Vector3(),
    blend = new T.Color()
  const slots = Array.from({ length: 4 }, () => ({ burst: -100, shatter: -100, smash: -100 }))
  const floor = -Math.PI / 2
  draw.frustumCulled = false
  draw.visible = false
  draw.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(draw)
  let time = 0,
    tick = 0
  function stamp(tint, kind, gain, x, y, z, w, h, rx = 0, rz = 0, depth = 1, phase = 0, curve = 0) {
    if (gain <= 0.001 || draw.count >= capacity) return
    const i = draw.count++
    pose.position.set(x, y, z)
    pose.scale.set(w, h, depth)
    pose.rotation.set(rx, 0, rz)
    pose.updateMatrix()
    draw.setMatrixAt(i, pose.matrix)
    draw.setColorAt(i, color.setHex(tint))
    style.setXYZW(i, kind, gain, phase, curve)
  }
  function burst(pos, tint, u, gain, shards) {
    if (u < 0 || u >= 1) return
    const r = (shards ? 1.8 : 0.66) * (1 - (1 - u) ** 2)
    for (let i = 0; i < (shards ? 19 : 10); i++) {
      const a = i * 2.4
      stamp(
        tint,
        12,
        gain * (1 - u),
        pos.x + r * Math.sin(a),
        pos.y + (shards ? 1 : 0.14) + u * (0.9 + Math.sin(i * 15) * 0.8) - u * u * 0.75,
        pos.z + r * Math.cos(a),
        shards ? 0.11 : 0.05,
        shards ? 0.27 : 0.1,
        0,
        a + u * 6,
      )
    }
  }
  return {
    begin(now, t = 0, reset = false) {
      time = now
      tick = t
      draw.count = 0
      draw.visible = false
      material.uniforms.clock.value = time
      if (reset)
        for (const s of slots) {
          s.burst = s.shatter = s.smash = -100
          s.air = false
        }
    },
    arrival(pos, tint, age, pulse, opacity) {
      burst(pos, tint, age / 0.65, opacity, false)
      stamp(
        pulse > 0.001 ? 0x39ffae : tint,
        11,
        opacity * (0.25 + pulse * 0.72 + 0.7 * Math.max(0, 1 - age * 2)),
        pos.x,
        0.095,
        pos.z,
        1.5 + pulse * 0.36,
        1.3 + pulse * 0.36,
        floor,
      )
    },
    coin(x, y, z, u, dx) {
      stamp(
        powers.magnet,
        10,
        0.89 * Math.sin(u * 3.14),
        x,
        y,
        z - 0.69,
        0.19,
        1.4,
        floor,
        0,
        1,
        u,
        dx * 1.5,
      )
    },
    add(p, pos, rig, opacity = 1, motion) {
      const hero = !!rig.suit
      const s = slots['ABCD'.indexOf(p.id)] || slots[0]
      const { x, y, z } = pos
      if (hero) rig.suit.userData.aura.value.setScalar(0)
      else contact(pos, motion.roof || 0, 0.74)
      if (p.shieldBreak > s.smash && tick - p.shieldBreak < 10) s.shatter = time
      s.smash = p.shieldBreak ?? -100
      if (!active(p, 'spring')) s.air = motion.airborne
      if (p.out) return
      burst(pos, powers.shield, (time - s.shatter) / 0.52, opacity, true)
      const trail = hero ? 0 : p.gear?.trail
      if (trail)
        for (const leg of rig.legs) {
          foot.setFromMatrixPosition(leg.shoe.matrixWorld).add(pos)
          stamp(trails[trail], trail, opacity, foot.x, foot.y, foot.z + 0.78, 0.17, 1.56, floor)
        }
      if (!p.powerMask && !p.power) return
      let count = 0
      for (const kind of powerKinds) if (active(p, kind)) count++
      const weight = 1 / Math.sqrt(count || 1)
      for (const power of powerKinds) {
        if (!active(p, power)) continue
        const tint = powers[power],
          offset = powerBits[power] * 0.003
        const ground = (motion.roof || 0) + 0.093 + offset
        const end = expires(p, power)
        const life = end ? Math.max(0, Math.min(1, (end - tick) / 30)) : 1
        const pickup = Math.max(0, 1 - (tick - (p.powerSince?.[power] ?? p.pickupTick)) / 9) ** 2
        const gain =
          opacity *
          (0.9 + 0.1 * Math.sin(time * 2.9) + 0.87 * pickup) *
          life *
          (1 - (1 - life) * 0.4 * (1 + Math.sin(time * 24)))
        if (tint) {
          if (hero) rig.suit.userData.aura.value.add(blend.setHex(tint).multiplyScalar(gain * weight))
          stamp(
            tint,
            13,
            (gain * weight) / (1 + y - ground),
            x,
            ground,
            z,
            1.68 + offset * 22,
            2.38 + offset * 28,
            floor,
          )
          if (power === 'shield') {
            const radius = 1 + 0.021 * Math.sin(time * 2.9)
            stamp(
              tint,
              5,
              gain * (hero ? 0.67 : 0.34),
              x,
              y + 1 - motion.slide * 0.45,
              z,
              radius,
              1.21 * radius - motion.slide * 0.41,
              0,
              0,
              radius,
            )
          } else if (power === 'magnet') {
            stamp(tint, 9, gain, x, ground, z - 1, 5.44, 6.1, floor)
          } else if (power === 'spring') {
            if (motion.airborne !== s.air || motion.landed) s.burst = time
            s.air = motion.airborne
            const u = (time - s.burst) / 0.41
            if (u < 1)
              stamp(
                tint,
                11,
                gain * (1 - u),
                x,
                ground,
                z,
                0.43 + 3.5 * u,
                0.43 + 3.5 * u,
                floor,
                0,
                1,
                u,
              )
          }
          if (power === 'surge' || power === 'spring') {
            for (let j = 0; j < (hero ? 12 : 4); j++) {
              const u = (time * 2.54 + j * 0.618) % 1,
                a = j * 2.4
              const wind = power === 'surge'
              stamp(
                tint,
                12,
                gain * Math.sin(u * 3.14),
                x + Math.sin(a) * (wind ? 0.57 : 0.3),
                y + (wind ? 0.94 + 0.77 * Math.cos(a) : u * 0.92),
                z + (wind ? u * 2.1 : Math.cos(a) * 0.25),
                0.026,
                wind ? 0.52 : 0.24,
                wind ? floor : 0,
              )
            }
          }
        }
        if (power !== 'spring' && power !== 'surge') continue
        for (let i = 0; i < 2; i++) {
          const side = i ? 1 : -1
          foot.setFromMatrixPosition(rig.legs[i].shoe.matrixWorld).add(pos)
          if (power === 'spring') {
            stamp(tint, 8, gain, foot.x, foot.y + 0.076, foot.z, 0.62, 0.62, floor, 0, 1, i * 3)
            stamp(tint, 7, gain, foot.x, foot.y + 0.26, foot.z, 0.25, 0.61, 0, 0, 1, i, side * 0.82)
          }
          if (power === 'surge') {
            stamp(
              tint,
              6,
              gain,
              x + 0.31 * side,
              y + 1.46 - motion.slide * 0.86,
              z,
              0.58,
              0.74,
              0,
              0,
              1.81,
            )
            stamp(
              tint,
              7,
              gain,
              x + 0.38 * side,
              y + 1.51 - motion.slide * 0.86,
              z + 0.9,
              0.15,
              2.27,
              floor,
              0,
              1,
              i,
              side * 1.7,
            )
            stamp(tint, 7, gain, foot.x, foot.y, foot.z + 0.74, 0.13, 1.51, floor, 0, 1, i, side * 0.88)
          }
        }
      }
    },
    end() {
      if (!draw.count) return
      draw.visible = true
      draw.instanceMatrix.needsUpdate = draw.instanceColor.needsUpdate = style.needsUpdate = true
    },
  }
}

// Volumetric flashlight cone, local origin at the lens, +Z along the beam.
export function lantern(scene) {
  const geometry = new T.ConeGeometry(0.58, 1, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    uniforms: { alpha: { value: 0 } },
    vertexShader: `varying float z; void main(){z=position.z;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying float z; uniform float alpha;
    void main(){gl_FragColor=vec4(1.8,1.23,.5,alpha*.14*(1.-z));}`,
  })
  material.forceSinglePass = true
  const beam = new T.Mesh(geometry, material)
  beam.visible = false
  scene.add(beam)
  return (cop, target, gain) => {
    beam.visible = gain > 0.01
    if (!beam.visible) return
    beam.position.setFromMatrixPosition(cop.legs[0].hand.matrixWorld).add(cop.root.position)
    beam.lookAt(target)
    beam.scale.z = beam.position.distanceTo(target) + 0.3
    material.uniforms.alpha.value = gain
  }
}
