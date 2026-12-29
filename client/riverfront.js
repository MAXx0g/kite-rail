import { LANE_CENTERS, RAIL_OFFSET } from './lanes.js'
import * as T from './vendor/three.module.min.js'
import { trees } from './skyline.js'
import { random } from './course.js'
import { paint, luminous, metricUV } from './textures.js'

// The distant bridge furniture, embankment, arches and traffic all use
// unlit boxes. Keep their independently animated offsets on the GPU and
// order the instances so an entire shore can be skipped in portrait.
function scenery(scene, batch) {
  const records = []
  const offsets = new Float32Array(6)
  function group(motion, tint, fog, build) {
    const color = new T.Color(tint)
    build((...matrix) => records.push({ matrix, color, motion, fog }))
  }
  function finish(deckMap, stainMap) {
    // 0 fixed, 1 repeating spans, 2 aerials, 3 bank, 4 and 5 traffic.
    records.sort((a, b) => a.motion - b.motion)
    const attr = new T.InstancedBufferAttribute(new Float32Array(records.length * 2), 2)
    const box = new T.BoxGeometry()
    box.setAttribute('motionFog', attr)
    const mat = new T.ShaderMaterial({
      fog: true,
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        offsets: { value: offsets },
        deckMap: { value: deckMap },
        stainMap: { value: stainMap },
      },
      vertexShader: `
        varying vec2 tex;
        attribute vec2 motionFog;
        uniform float offsets[6];
        varying vec3 tint;
        varying vec3 haze;
        void main(){
          vec4 world=instanceMatrix*vec4(position,1.);
          world.z+=offsets[int(motionFog.x)];
          vec4 p=modelViewMatrix*world;
          haze=vec3(-p.z, world.y, motionFog.y);
          tex=uv;
          tint=instanceColor;
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader: `
        varying vec3 tint;
        varying vec3 haze;
        varying vec2 tex;
        uniform sampler2D deckMap, stainMap;
        uniform vec3 fogColor;
        uniform float fogDensity;
        void main(){
          gl_FragColor=vec4(tint,1.);
          if(haze.z>3.5) gl_FragColor.rgb*=texture2D(stainMap,tex).rgb;
          else if(haze.z>2.5) gl_FragColor.rgb*=texture2D(deckMap,tex).rgb;
          if(haze.z>-.5){
            #include <tonemapping_fragment>
          }
          #include <colorspace_fragment>
          if(haze.z>.5){
            float density=fogDensity;
            if(haze.z<1.5 || haze.z>2.5) density*=.49+.24*exp(-max(haze.y+7.,0.)*.105);
            float thickness=density*haze.x;
            gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-thickness*thickness));
          }
        }`,
    })
    const draw = batch(
      scene,
      mat,
      (add) => {
        for (const r of records) add(...r.matrix)
      },
      box,
    )
    const count = new Uint16Array(6)
    records.forEach((r, i) => {
      attr.setXY(i, r.motion, r.fog)
      draw.setColorAt(i, r.color)
      count[r.motion] = i + 1
    })
    records.length = 0
    draw.frustumCulled = false
    return (d, t, quality, narrow, bankZ) => {
      offsets[1] = d % 12
      offsets[2] = quality ? 0 : 1000
      offsets[3] = bankZ
      offsets[4] = (d * 0.25 - t * 5.5) % 36
      offsets[5] = (d * 0.25 + t * 4.7) % 36
      draw.count = narrow ? count[quality ? 2 : 1] : count[quality ? 5 : 3]
    }
  }
  return { group, finish }
}

export function riverfront(scene, g, m, batch, glow) {
  const rng = random(231)
  // Near-bank surfaces share the scene fog but lift toward the warm mist
  // close to the river. Keep distant trusses readable through the haze.
  function mist(mat) {
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying float altitude;\n' +
        shader.vertexShader.replace(
          '#include <fog_vertex>',
          `
      #include <fog_vertex>
      altitude=(modelMatrix*instanceMatrix*vec4(transformed,1.)).y;`,
        )
      shader.fragmentShader =
        'varying float altitude;\n' +
        shader.fragmentShader.replace(
          '#include <fog_fragment>',
          `
      float bankDensity=fogDensity*(.49+.24*exp(-max(altitude+7.,0.)*.105));
      float bankFog=1.-exp(-bankDensity*bankDensity*vFogDepth*vFogDepth);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,bankFog);`,
        )
    }
    return mat
  }
  const { group, finish } = scenery(scene, batch)
  const dry = 0x252033,
    lights = 0xffcb78
  // The unlit bank, foundations and pier stains share the scenery stream.
  // Fog codes 3 and 4 preserve the two original textured surfaces.

  const bank = new T.Group()
  scene.add(bank)
  group(3, 0xba9292, 3, (add) => {
    for (let s of [-1, 1]) {
      for (let j = 0; j < 10; j++) add(s * (50 + j * 0.85), -7 + j * 0.405, -46, 1, 0.47, 160)
      add(s * 63, -3.46, -46, 10, 1.2, 160)
      add(s * 63, -3.05, -46, 10, 0.29, 160)
      for (let z = 32; z > -118; z -= 16) {
        add(s * 57.4, -4.69, z, 0.38, 4.4, 1.03)
        add(s * 54, -4.84, z, 7.6, 0.44, 1.18)
      }
    }
  })
  // An 8 x 12 metre facade tile. Keep glazing and emissive cells registered.
  const windows = paint(128, 192, (c) => {
    c.fillStyle = '#030208'
    c.fillRect(0, 0, 128, 192)
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 6; i++) {
        c.fillStyle = rng() < 0.56 ? '#08081a' : rng() < 0.68 ? '#ffac46' : j % 3 ? '#81caff' : '#ee528c'
        c.fillRect(4 + 21 * i, 7 + 32 * j, 13, 15)
      }
  })
  const facade = metricUV(
    new T.MeshStandardMaterial({
      map: m.deck.map,
      normalMap: m.deck.normalMap,
      roughnessMap: m.deck.roughnessMap,
      metalnessMap: m.deck.metalnessMap,
      aoMap: m.deck.aoMap,
      metalness: 0.18,
      color: 0x494465,
      emissive: 0xffffff,
      emissiveMap: windows,
    }),
    10,
  )
  batch(scene, facade, (add) => {
    for (const side of [-1, 1])
      for (let j = 0; j < 26; j++) {
        const x = side * (j < 16 ? 72 + rng() * 11 : 25 + (j - 16) * 5.7)
        const z = j < 16 ? 30 - 10 * j : -132 - rng() * 12
        let y = -4,
          w = 6 + rng() * 5
        for (let tier = 0; tier < 3; tier++) {
          const h = (tier === 0 ? 9 : 2) + rng() * (tier === 0 ? 13 : 4)
          add(x, y + h * 0.5, z, w, h, w * 0.93)
          y += h
          w *= 0.72
        }
      }
  })
  group(3, 0x927167, 1, (add) => {
    for (let s of [-1, 1]) {
      for (let j = 0; j < 10; j++)
        add(s * (49.53 + j * 0.85), -6.776 + j * 0.405, -46, 0.145, 0.082, 160)
      for (let z = -118; z < 32; z += 8) add(s * 58.24, -2.65, z, 0.115, 0.61, 0.115)
      add(s * 58.24, -2.34, -46, 0.139, 0.114, 160)
    }
  })
  const groves = new T.MeshBasicMaterial({
    map: trees(),
    alphaTest: 0.37,
    side: T.DoubleSide,
    fog: false,
  })
  const treesMesh = batch(
    bank,
    groves,
    (add) => {
      for (const s of [-1, 1]) {
        for (let z = -97; z < 70; z += 76) add(s * 64, 2.1, z, 76, 10, 1)
        add(s * 62, 2, -99, 84, 10, 1)
      }
    },
    new T.PlaneGeometry(),
  )
  const treePose = new T.Matrix4(),
    yaw = new T.Matrix4()
  for (let i = 0; i < treesMesh.count; i++) {
    treesMesh.getMatrixAt(i, treePose)
    const e = treePose.elements
    if (e[14] === -99) continue
    yaw.makeRotationY((-Math.sign(e[12]) * Math.PI) / 2)
    const x = e[12],
      z = e[14]
    treePose.premultiply(yaw).setPosition(x, 2.1, z)
    treesMesh.setMatrixAt(i, treePose)
  }
  group(3, dry, 1, (add) => {
    for (let s of [-1, 1])
      for (let z = 26; z > -117; z -= 12) {
        add(s * 58, -0.75, z, 0.136, 4.42, 0.136)
        add(s * 57.54, 1.43, z, 1.13, 0.12, 0.12)
      }
  })
  group(3, lights, -1, (add) => {
    for (let s of [-1, 1]) for (let z = 26; z > -117; z -= 12) add(s * 57.07, 1.32, z, 0.37, 0.26, 0.32)
  })
  for (const direction of [-1, 1]) {
    group(direction < 0 ? 4 : 5, direction < 0 ? 0xf2481c : 0xffe6ac, -1, (add) => {
      for (let s of [-1, 1])
        for (let z = -145; z < 65; z += 36) {
          for (let j = 0; j < 3; j++) {
            const a = z + j * 7 + rng() * 2
            for (const side of [-1, 1])
              add(s * (61 + direction * 1.3) + side * 0.72, -2.1, a, 0.16, 0.125, 1.36)
          }
        }
    })
  }
  // Tapered antennae and aviation warning lamps stand above the silhouettes.
  const aviation = new T.Group()
  scene.add(aviation)
  const towers = [
    [-28, 24, -148],
    [34, 23, -144],
    [-84, 32, -173],
    [68, 35, -140],
  ]
  group(2, dry, 1, (add) => {
    for (const [x, y, z] of towers) {
      add(x, y - 14, z, 0.147, 28, 0.12)
      for (let s of [-1, 1]) {
        add(x + s * 0.49, y - 13, z, 0.138, 25, 0.19, 0, s * 0.037)
        add(x + s * 0.31, y - 1.68, z, 0.28, 1.34, 0.36)
      }
    }
  })
  const beacon = new T.MeshBasicMaterial({
    color: 0xff3622,
    toneMapped: false,
    fog: false,
    transparent: true,
    depthWrite: false,
  })
  batch(
    aviation,
    beacon,
    (add) => {
      for (const [x, y, z] of towers) add(x, y, z, 0.395, 0.395, 0.395)
    },
    new T.SphereGeometry(0.5, 6, 4),
  )
  // Arch viaduct and strings of warm bulbs on the far bank.
  group(0, 0x6b4756, 0, (add) => {
    add(0, -1.4, -106, 252, 0.8, 4)
    for (let x = -120; x <= 120; x += 15) {
      add(x, -4, -106, 1.35, 7, 4)
      for (let j = 0; j < 12; j++) {
        const theta = ((j + 0.5) * Math.PI) / 12
        add(
          x + 7.5 + 7.5 * Math.cos(theta),
          -6 + 4.65 * Math.sin(theta),
          -104,
          2.05,
          0.42,
          0.6,
          0,
          Math.atan2(-4.65 * Math.cos(theta), 7.5 * Math.sin(theta)),
        )
      }
    }
  })
  group(0, lights, -1, (add) => {
    for (let x = -120; x < 120; x += 1.25)
      add(x, -0.48 + 0.26 * Math.cos(x * 0.419), -103, 0.23, 0.22, 0.23)
  })
  const spans = [-21, 21, 42]
  batch(g, mist(m.deck.clone()), (add) => {
    for (let z = 6; z > -114; z -= 12)
      for (let x of spans) {
        add(x, -1, z, 6.8, 0.94, 12)
        add(x, -4.34, z, 2.12, 7.33, 2.3)
        add(x, -2.25, z, 3.44, 0.47, 2.31)
        add(x, -1.77, z, 5, 0.63, 2.3)
      }
  })
  const stain = paint(512, 512, (c) => {
    const gradient = c.createLinearGradient(0, 0, 0, 512)
    gradient.addColorStop(0, '#50434a')
    gradient.addColorStop(0.47, '#231e27')
    gradient.addColorStop(1, '#141a20')
    c.fillStyle = gradient
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 3200; i++) {
      c.fillStyle = rng() < 0.5 ? '#88806431' : '#0a0e1744'
      c.fillRect(512 * rng(), 512 * rng(), rng() * 7, 164 * rng())
    }
  })
  group(1, 0xffffff, 4, (add) => {
    for (let z = 6; z > -114; z -= 12) {
      for (let x of spans) add(x, -6.82, z, 2.17, 1.81, 2.36)
      add(0, -6.82, z, 2.17, 1.81, 2.36)
    }
  })
  group(1, 0xba9292, 3, (add) => {
    for (let z = 6; z > -114; z -= 12) {
      add(0, -4.34, z, 2.12, 7.33, 2.3)
      add(0, -0.99, z, 8.55, 0.94, 2.6)
      add(0, -1.97, z, 5.3, 1, 2.31)
    }
  })
  group(1, dry, 1, (add) => {
    for (let z = 12; z > -110; z -= 12)
      for (let x of spans)
        for (let side of [-1, 1]) {
          const at = x + side * 3
          add(at, 1.92, z, 0.26, 4.8, 0.24)
          if (side === 1) add(x, 4.34, z, 6.21, 0.22, 0.21)
          add(at, 4.34, z - 6, 0.21, 0.23, 12)
          add(at, -0.38, z - 6, 0.26, 0.39, 12)
          add(at, 1.63, z - 6, 0.108, 0.143, 12)
          add(x + side * 0.78, -0.46, z - 6, 0.13, 0.119, 12)
          for (let j of [-1, 1])
            add(at, 1.91, z - 6 + j * 3, 0.19, 7.67, 0.173, -j * Math.atan(6 / 4.81))
        }
  })
  group(1, lights, -1, (add) => {
    for (let z = 10; z > -110; z -= 6) for (let x of spans) add(x, 4.54, z, 0.24, 0.22, 0.27)
  })
  contactWires(group)
  const updateScenery = finish(m.deck.map, stain)
  return (d, t, quality, narrow, night) => {
    facade.emissiveIntensity = 0.88 + night * 2.7
    // The river banks are beyond the portrait chase frustum.
    bank.visible = !narrow

    bank.position.z = Math.sin(d * 0.011) * 4.6
    aviation.visible = quality > 0
    beacon.opacity = 0.16 + 0.84 * Math.pow(Math.max(0, Math.cos(t * 2.38)), 4)
    updateScenery(d, t, quality, narrow, bank.position.z)
  }
}

export function hardware(g, m, batch, scene, glow) {
  const post = metricUV(m.truss.clone(), 1.6)
  post.color.setHex(0xbda8a3)
  batch(g, m.rust, (add) => {
    for (const center of LANE_CENTERS)
      for (let side of [-1, 1]) {
        const x = center + side * RAIL_OFFSET
        for (let z = 6; z > -99; z -= 12) {
          add(x, -0.013, z, 0.061, 0.09, 12)
          add(x, -0.039, z, 0.158, 0.029, 12)
        }
      }
    for (let z = 36; z > -76; z -= 12)
      for (let s of [-1, 1]) {
        add(s * 4.21, 0.83, z, 0.11, 1.66, 0.76)
        add(s * 4.21, 7.9, z, 0.11, 1.43, 0.76)
      }
  })
  batch(g, post, (add) => {
    for (let z = 10; z > -42; z -= 0.75)
      for (const center of LANE_CENTERS)
        for (let s of [-1, 1]) {
          const x = center + s * RAIL_OFFSET
          add(x, -0.039, z, 0.35, 0.032, 0.189)
          for (let side of [-1, 1]) add(x + side * 0.111, -0.001, z, 0.105, 0.035, 0.09, 0, -side * 0.46)
        }
  })
  batch(
    g,
    m.steel,
    (add) => {
      for (let z = 12; z > -65; z -= 12)
        for (let side of [-1, 1])
          for (let j = 0; j < 5; j++)
            for (let s of [-1, 1]) {
              add(side * 4.139, 0.26 + j * 0.286, z + 0.277 * s, 0.061, 0.095, 0.095)
              add(side * 4.139, 7.42 + j * 0.221, z + 0.277 * s, 0.061, 0.095, 0.095)
            }
    },
    new T.CylinderGeometry(0.5, 0.5, 1, 6).rotateZ(Math.PI / 2),
  )
  batch(
    g,
    new T.MeshStandardMaterial({ color: 0x93b1b8, roughness: 0.26 }),
    (add) => {
      for (let s of [-1, 1])
        for (let z = 12; z > -70; z -= 12)
          for (let i = 0; i < 4; i++) add(s * 2.49, 7.63 + i * 0.105, z, 0.217, 0.069, 0.217)
    },
    new T.CylinderGeometry(0.38, 0.5, 1, 8),
  )
  return lampsAndHalos(scene, post, batch, glow)
}

function contactWires(group) {
  group(1, 0x30233a, 2, (add) => {
    for (let s of [-1, 1])
      for (let z = 36; z > -94; z -= 12) {
        const x = s * 2.49
        add(x, 7.75, z, 0.061, 1.31, 0.06)
        for (let j = 0; j < 8; j++) {
          const a = 7.18 - 0.54 * Math.sin((j * Math.PI) / 8),
            b = 7.18 - 0.54 * Math.sin(((j + 1) * Math.PI) / 8)
          add(
            x,
            (a + b) * 0.5,
            z - (j + 0.5) * 1.5,
            0.024,
            0.024,
            Math.hypot(1.5, a - b),
            Math.atan2(b - a, 1.5),
          )
        }
      }
  })
}
function lampsAndHalos(scene, post, batch, glow) {
  const lamps = new T.Group()
  scene.add(lamps)
  function pairs(fn) {
    for (let z = 30; z > -111; z -= 30) for (let s of [-1, 1]) fn(s, z)
  }
  batch(lamps, post, (add) =>
    pairs((s, z) => {
      add(s * 4.16, 2.27, z, 0.097, 4.7, 0.096)
      add(s * 3.78, 4.57, z, 0.83, 0.082, 0.1)
      add(s * 3.46, 4.39, z, 0.55, 0.29, 0.6)
    }),
  )
  batch(lamps, luminous(0xffbc62, 2.85), (add) =>
    pairs((s, z) => add(s * 3.46, 4.21, z, 0.46, 0.13, 0.49)),
  )
  // All light cones, glass cores, ground pools and distant glows share
  // one additive pass. The bank, bridge and street lamps move independently.
  const values = new T.Vector4(),
    limits = new T.Vector2()
  const bloom = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    fog: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      travel: { value: values },
      limits: { value: limits },
      glow: { value: glow },
    },
    vertexShader: `
      uniform vec4 travel;
      uniform vec2 limits;
      varying vec2 v;
      varying float viewFade;
      varying float depth;
      flat varying int style;
      void main(){
        int i=gl_InstanceID;
        style=i<10?0:i<44?1:i<64?2:i<124?3:4;
        vec4 p=instanceMatrix*vec4(position,1.);
        p.z+=style==0||style==2?travel.x:style==4?travel.z:travel.y;
        v=uv;
        viewFade=1.-smoothstep(.62,.995,abs(normalize(cameraPosition-p.xyz).y));
        vec4 eye=viewMatrix*p;
        depth=-eye.z;
        gl_Position=projectionMatrix*eye;
        if((style==2&&float(i-44)>=limits.x)||(style==3&&float(i-64)>=limits.y))
          gl_Position=vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: `
      uniform sampler2D glow;
      uniform vec4 travel;
      uniform vec3 fogColor;
      uniform float fogDensity;
      varying float depth;
      varying vec2 v;
      flat varying int style;
      varying float viewFade;
      void main(){
        if(style==0){
          float r=abs(v.x-.5)/(.06+.44*(1.-v.y));
          float density=(1.-smoothstep(.0,1.,r))*v.y*v.y*viewFade;
          gl_FragColor=vec4(1.,.5,.11,.15*density);
          return;
        }
        vec4 sampleGlow=texture2D(glow,v);
        if(style==1){
          float core=1.-smoothstep(.066,.083,length(v-.5));
          sampleGlow.a*=travel.w;
          sampleGlow+=vec4(2.1,1.35,.51,.33)*core;
        }
        if(style==2) sampleGlow*=vec4(1.,.81,.6,.37);
        if(style>=3) sampleGlow*=vec4(1.,.79,.56,.63);
        gl_FragColor=sampleGlow;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        if(style<3) gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-pow(fogDensity*max(0.,depth),2.)));
      }`,
  })
  const lampsFx = batch(
    scene,
    bloom,
    (add) => {
      pairs((s, z) => add(s * 3.46, 2.1, z, 4, 4.16, 1))
      for (let z = 6; z > -96; z -= 6) for (let s of [-1, 1]) add(s * 4.045, 1.16, z, 1.23, 1.23, 1)
      pairs((s, z) => {
        add(s * 3.46, 4.21, z + 0.25, 1.72, 1.72, 1)
        add(s * 3.41, 0.083, z, 3.2, 6, 1, -Math.PI / 2)
      })
      for (let z = 10; z > -108; z -= 6)
        for (let x of [-21, 21, 42]) add(x, 4.54, z + 0.1, 2.42, 2.42, 1)
      for (let s of [-1, 1]) for (let z = 26; z > -117; z -= 12) add(s * 57.07, 1.32, z, 3.1, 3.1, 1)
    },
    new T.PlaneGeometry(),
  )
  lampsFx.frustumCulled = false
  // Only the nearest pair overlaps the playable deck. Fade at handover
  // so the two physical lights can be recycled without a visible jump.
  const pair = [-1, 1].map((s) => {
    const light = new T.PointLight(0xffa14a, 0, 12, 2)
    light.position.set(s * 3.46, 4.09, 0)
    scene.add(light)
    return light
  })
  return (d, quality, night, narrow) => {
    const z = ((d + 15) % 30) - 15
    for (let i = 0; i < 2; i++) {
      pair[i].position.z = z
      pair[i].intensity = (quality === 0 ? 15 : 24) * (1 - T.MathUtils.smoothstep(Math.abs(z), 8, 15))
    }
    lamps.position.z = d % 30
    values.set(d % 30, d % 12, Math.sin(d * 0.011) * 4.6, 0.74 + 0.26 * night)
    limits.set(
      quality === 2 ? 20 : quality === 1 ? 16 : 12,
      quality === 2 ? 60 : quality === 1 ? 42 : 21,
    )
    lampsFx.count = quality && !narrow ? 148 : 64 + limits.y
  }
}
