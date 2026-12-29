import * as T from './vendor/three.module.min.js'
import { mesh } from './bridge.js'
import { softSpot } from './obstacles.js'

// Immutable particle IDs. A burst only changes its origin and start time.
// Interleave the three emitters so a shorter draw range thins them equally.
function showers(scene) {
  const geo = new T.BufferGeometry()
  const seeds = new Float32Array(3 * 3 * 48)
  for (let i = 0; i < 144; i++) {
    seeds[3 * i] = i % 3
    seeds[3 * i + 1] = Math.floor(i / 3) * 2.39996
    seeds[3 * i + 2] = ((i + 1) * 0.618034) % 1
  }
  geo.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const uniforms = {
    clock: { value: 0 },
    slide: { value: 0 },
    foot: { value: new T.Vector3() },
    pickup: { value: new T.Vector4(0, 0, 0, -5) },
    dust: { value: new T.Vector4(0, 0, 0, -5) },
    weight: { value: 1 },
  }
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
    uniform vec3 foot;
    uniform vec4 dust,pickup;
    uniform float clock,slide,weight;
    varying vec4 tint;
    varying float spark;
    void main(){
      float kind=position.x, a=position.y, hash=position.z;
      vec3 origin,vel; float drag,gravity,age,life,size;
      spark=0.;
      if(kind<.5){
        float side=hash>.5?1.:-1.;
        origin=foot+vec3(.18*side,0.,.13);
        life=.24;age=fract(clock/life+hash)*life;
        vel=vec3(side*(.7+1.6*hash),1.15+1.45*hash,6.+hash*6.);
        drag=2.2;gravity=12.;size=6.+hash*7.;
        tint=vec4(mix(vec3(5.,.68,.04),vec3(6.,4.8,2.1),hash*hash),slide);
        spark=1.;
      }else if(kind<1.5){
        origin=dust.xyz;life=.38;age=clock-dust.w;
        vel=weight*vec3(4.6*cos(a),.82+hash,4.+2.*sin(a));
        drag=3.;gravity=2.3;size=21.+83.*max(age,0.);
        tint=vec4(.83,.53,.32,.32);
      }else{
        origin=pickup.xyz;life=.45;age=clock-pickup.w;
        vel=vec3(5.*cos(a),2.+5.*sin(a),3.+hash*4.);
        drag=2.7;gravity=6.;size=8.+7.*hash;
        tint=vec4(1.7+1.52*cos(vec3(0.,2.1,4.2)+a+clock*5.),.94);
      }
      if(age<0.||age>=life||tint.a<=.001){
        gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
      }
      float travel=(1.-exp(-drag*age))/drag;
      vec3 p=origin+vel*travel;
      p.y=max(.092,p.y-gravity*(age-travel)/drag);
      vec4 eye=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*eye;
      gl_PointSize=clamp(size*5./max(1.,-eye.z),1.,72.);
      tint.a*=1.-smoothstep(.05,1.,age/life);
    }`,
    fragmentShader: `
      varying vec4 tint;varying float spark;
      void main(){
        vec2 p=gl_PointCoord-.5;
        p.x*=1.+2.7*spark;
        gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.06,.5,length(p))));
      }`,
  })
  const points = new T.Points(geo, mat)
  points.frustumCulled = false
  scene.add(points)
  return (pos, time, quality, slide, pickup, landing, reset, motion) => {
    if (reset) uniforms.dust.value.w = uniforms.pickup.value.w = time - 1
    if (pickup) uniforms.pickup.value.set(pos.x, pos.y + 0.78, 0, time)
    if (landing || (motion?.dashed && !motion.airborne)) {
      uniforms.dust.value.set(pos.x, (motion?.roof || 0) + 0.12, 0.16, time)
      uniforms.weight.value = motion?.slam ? 1.5 : 1
    }
    uniforms.clock.value = time
    uniforms.foot.value.set(motion?.skidX ?? pos.x, (motion?.roof || 0) + 0.112, motion?.skidZ ?? 0)
    uniforms.slide.value = slide
    points.visible =
      !!motion &&
      (slide > 0.05 || time - uniforms.dust.value.w < 0.38 || time - uniforms.pickup.value.w < 0.45)
    geo.setDrawRange(0, quality === 2 ? 144 : quality === 1 ? 90 : 42)
  }
}

// Each pair of vertices samples the same joint. The shader extrudes a tapered,
// fluttering ribbon along its actual history, including through lane reversals.
function ribbons(scene, hero, cop) {
  const n = 14,
    geometry = new T.BufferGeometry(),
    path = new Float32Array(4 * n * 6),
    data = new Float32Array(path.length),
    indices = []
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 2
      data.set([i / (n - 1), -1, j, i / (n - 1), 1, j], k * 3)
      if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1)
    }
  const positions = new T.BufferAttribute(path, 3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('trail', new T.BufferAttribute(data, 3))
  geometry.setIndex(indices)
  const uniforms = {
    accent: { value: new T.Color() },
    clock: { value: 0 },
    gain: { value: 0 },
    chase: { value: 0 },
    style: { value: 0 },
    preview: { value: 0 },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `attribute vec3 trail; uniform float gain,chase,clock,style,preview;uniform vec3 accent;
     varying vec4 tint;varying float across;
     void main(){
       float u=trail.x;across=trail.y;
       bool officer=trail.z>1.5;
       vec3 p=position;
       p.x+=across*(1.-u)*(officer?.082:(style>0.?.115:.048))+.016*u*sin(clock*23.+u*7.);
       p.y+=.027*u*sin(clock*14.+u*6.+trail.z);
       p.z+=u*(officer?1.88:1.56);
       vec3 color=officer?(trail.z<2.5?vec3(.02,1.7,3.):vec3(3.,.02,.1)):accent*2.1;
       if(!officer){
         if(style==1.)color=vec3(3.,1.56,.08);
         if(style==2.)color=vec3(.03,1.87,2.9)*(.8+.55*sin(clock*21.-u*18.));
         if(style==3.)color=mix(vec3(4.,1.5,.1),vec3(3.,.03,.02),u);
         if(style==4.)color=1.48+1.45*cos(vec3(0.,2.1,4.2)+u*6.28-clock*4.);
         if(preview>.5){
          float side=trail.z<.5?-1.:1.;
          p.x+=side*.68*u+.069*sin(clock*6.+u*8.)*u;
          p.y+=.64*u*u+.14*sin(clock*4.+u*8.)*u;
          p.z-=u*1.29;
         }
       }
       tint=vec4(color,(officer?chase:gain)*(1.-u));
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     }`,
    fragmentShader: `varying vec4 tint; varying float across;
   void main(){gl_FragColor=vec4(tint.rgb,tint.a*(1.-across*across));}`,
  })
  mat.forceSinglePass = true
  const strip = mesh(scene, geometry, mat)
  strip.frustumCulled = false
  const foot = new T.Vector3()
  let chasing = false
  function push(j, x, y, z, clear) {
    const start = j * n * 6
    if (!clear) path.copyWithin(start + 6, start, start + (n - 1) * 6)
    for (let i = start; i < start + (clear ? n : 1) * 6; i += 3) {
      path[i] = x
      path[i + 1] = y
      path[i + 2] = z
    }
  }
  return (time, motion, reset) => {
    strip.visible = !!motion && !motion.ready && !motion.captured && !motion.won
    if (!strip.visible) {
      chasing = false
      strip.userData.live = false
      return
    }
    const pos = hero.root.position
    uniforms.clock.value = time
    uniforms.style.value = motion.trail || 0
    uniforms.preview.value = motion.preview ? 1 : 0
    uniforms.gain.value =
      motion.trailGain *
      (motion.trail ? 0.94 : 0.17 + 0.59 * Math.max(motion.slide, motion.jump, motion.dodge))
    uniforms.chase.value = cop.root.visible ? 0.86 : 0
    uniforms.accent.value.setHex(hero.profile.accent)
    for (let i = 0; i < 2; i++) {
      foot
        .setFromMatrixPosition(hero.legs[i].shoe.matrixWorld)
        .applyQuaternion(hero.root.quaternion)
        .add(pos)
      push(
        i,
        foot.x,
        Math.max(pos.y + 0.025, foot.y - 0.035),
        foot.z + 0.093,
        reset || !strip.userData.live,
      )
      if (cop.root.visible) {
        foot
          .setFromMatrixPosition(cop.legs[i].shoe.matrixWorld)
          .applyQuaternion(cop.root.quaternion)
          .add(cop.root.position)
        push(i + 2, foot.x, Math.max(0.105, foot.y - 0.085), foot.z + 0.106, reset || !chasing)
      }
    }
    strip.userData.live = true
    chasing = cop.root.visible
    positions.needsUpdate = true
  }
}

export function effects(scene, hero, cop) {
  const shade = new T.MeshBasicMaterial({
    map: softSpot(),
    transparent: true,
    depthWrite: false,
    color: 0x0a0613,
  })
  // One depth-tested contact layer for the runner, guard and squad.
  const ground = new T.InstancedMesh(new T.PlaneGeometry(), shade, 18)
  const pad = new T.Object3D()
  pad.rotation.x = -Math.PI / 2
  ground.frustumCulled = false
  ground.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(ground)
  function spot(x, y, z, w, h) {
    pad.position.set(x, y + 0.084, z)
    pad.scale.set(w, h, 1)
    pad.updateMatrix()
    ground.setMatrixAt(ground.count++, pad.matrix)
  }
  function contact(pos, roof = 0, shadow = 1, slide = 0) {
    const s = shadow / (1 + Math.max(0, pos.y - roof) * 0.61)
    spot(pos.x, roof, pos.z + 0.08, 1.34 * s, (1.51 + slide) * s)
    if (pos.y - roof < 0.24) {
      for (let side = -1; side <= 1; side += 2)
        spot(pos.x + side * 0.205, roof, pos.z, 0.52 * s, 0.72 * s)
    }
    ground.instanceMatrix.needsUpdate = true
  }
  const particles = showers(scene),
    tails = ribbons(scene, hero, cop)
  function animate(delta, time, quality, slide, pickup, landing, reset, motion) {
    const pos = hero.root.position
    ground.count = 0
    if (hero.root.visible) contact(pos, motion?.roof || 0, 1, slide)
    if (cop.root.visible) contact(cop.root.position, motion?.roof || 0)
    particles(pos, time, quality, slide, pickup, landing, reset, motion)
    tails(time, motion, reset)
  }
  animate.contact = contact
  return animate
}
