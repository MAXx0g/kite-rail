import { LANE_CENTERS, RAIL_OFFSET, GROUND_Y, LANE_WIDTH } from './lanes.js'
import * as T from './vendor/three.module.min.js'
import { atmosphere } from './atmosphere.js'
import { riverfront, hardware } from './riverfront.js'
import { paint } from './textures.js'
import { random } from './course.js'
const cube = new T.BoxGeometry()
export function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat)
  parent.add(m)
  m.position.set(x, y, z)
  return m
}
export const flat = (color) => new T.MeshBasicMaterial({ color })
export function box(parent, mat, x, y, z, w, h, d) {
  const m = mesh(parent, cube, mat, x, y, z)
  m.scale.set(w, h, d)
  return m
}
function batch(parent, mat, build, geo = cube) {
  const matrices = [],
    o = new T.Object3D()
  build((x, y, z, w, h, d, rx = 0, rz = 0) => {
    o.position.set(x, y, z)
    o.scale.set(w, h, d)
    o.rotation.set(rx, 0, rz)
    o.updateMatrix()
    matrices.push(o.matrix.clone())
  })
  const m = new T.InstancedMesh(geo, mat, matrices.length)
  const weather = random(matrices.length + 32)
  const tint = new T.Color()
  for (let i = 0; i < matrices.length; i++) {
    m.setMatrixAt(i, matrices[i])
    if (mat.isMeshStandardMaterial && !mat.emissiveMap) {
      const v = 0.79 + 0.24 * weather()
      m.setColorAt(i, tint.setRGB(v, v * (0.95 + 0.06 * weather()), v * (0.92 + 0.09 * weather())))
    }
  }
  m.frustumCulled = false
  m.receiveShadow = true
  parent.add(m)
  return m
}
export function bridge(scene, m) {
  const g = new T.Group()
  scene.add(g)
  const rng = random(7)
  m.steel.roughness = 0.205
  m.steel.envMapIntensity = 1.24
  batch(g, m.gravel, (add) => {
    for (let z = 9; z > -105; z -= 6) add(0, -0.23, z, 7.5, 0.12, 6)
  })
  batch(g, m.deck, (add) => {
    for (let z = 6; z > -108; z -= 12) {
      add(0, -0.59, z, 9, 0.58, 12)
      for (let s of [-1, 1]) {
        add(4 * s, -0.15, z, 0.84, 0.3, 12)
      }
    }
  })
  const tieY = GROUND_Y - 0.12 / 2
  const sleepers = batch(g, m.timber, (add) => {
    for (let z = 10; z > -98; z -= 0.75)
      for (const x of LANE_CENTERS) add(x, tieY, z, LANE_WIDTH - 0.12, 0.12, 0.31)
  })
  // Move only the sleepers under visible breaks. The repeating bridge
  // keeps the same instance buffer, including through spectator switches.
  const hiddenTies = new Int16Array(128)
  let nHidden = 0
  sleepers.instanceMatrix.setUsage(T.DynamicDrawUsage)
  m.breakTrack = (lane, z) => {
    const buffer = sleepers.instanceMatrix
    if (lane < 0) {
      if (nHidden) buffer.needsUpdate = true
      while (nHidden) buffer.array[hiddenTies[--nHidden]] = tieY
      return
    }
    const centre = Math.round((10 + g.position.z - z) / 0.75)
    for (let n = centre - 2; n <= centre + 2; n++) {
      if (n < 0 || n * LANE_CENTERS.length + lane >= sleepers.count) continue
      const index = (n * LANE_CENTERS.length + lane) * 16 + 13
      hiddenTies[nHidden++] = index
      buffer.array[index] = -4
    }
    buffer.needsUpdate = true
  }
  batch(g, m.steel, (add) => {
    for (const x of LANE_CENTERS)
      for (let s of [-1, 1]) {
        for (let z = 6; z > -102; z -= 12) add(x + s * RAIL_OFFSET, 0.042, z, 0.116, 0.052, 12)
        for (let z = 10; z > -62; z -= 0.75) add(x + s * 0.832, -0.021, z, 0.095, 0.07, 0.14)
      }
    for (let s of [-1, 1]) for (let y of [0.51, 1.02]) add(s * 4.08, y, -48, 0.098, 0.1, 120)
  })
  batch(g, m.truss, (add) => {
    // One wrap advances twelve metres. Keep complete spans past the chase camera.
    for (let z = 36; z > -103; z -= 12) {
      add(0, 8.55, z, 9.25, 0.38, 0.43)
      add(0, 8.29, z, 9.25, 0.12, 0.57)
      for (let s of [-1, 1]) {
        const x = s * 4.45
        add(x, 4.22, z, 0.41, 8.55, 0.43)
        add(x, 8.55, z - 6, 0.41, 0.38, 12)
        for (let j of [-1, 1]) {
          add(x, 4.24, z - 6 + j * 3, 0.24, 10.42, 0.25, -j * Math.atan(6 / 8.5))
          add(x - s * 0.12, 4.24, z - 6 + j * 3, 0.069, 10.42, 0.34, -j * Math.atan(6 / 8.5))
        }
        add(x, 0.09, z - 6, 0.41, 0.42, 12)
        add(x - s * 0.83, 7.58, z, 0.28, 2.65, 0.26, 0, -s * 0.785)
        for (let i = 0; i < 4; i++) add(s * 4.1, 0.52, z - i * 3, 0.1, 1.09, 0.12)
      }
    }
  }).castShadow = true
  const glow = paint(64, 64, (c) => {
    const grad = c.createRadialGradient(32, 32, 1, 32, 32, 32)
    grad.addColorStop(0, '#ffdd88')
    grad.addColorStop(0.25, '#ff7b2288')
    grad.addColorStop(1, '#ff401100')
    c.fillStyle = grad
    c.fillRect(0, 0, 64, 64)
  })
  const flags = new T.BufferGeometry(),
    verts = [],
    colors = []
  for (let z = 36; z > -100; z -= 12)
    for (let s of [-1, 1]) {
      for (let j = 0; j < 13; j++) {
        const y = 5.65 - 0.88 * Math.sin((j / 13) * Math.PI),
          a = z - j * 0.92,
          x = s * 4.24
        verts.push(x, y, a, x + 0.04, y - 0.44, a - 0.38, x, y, a - 0.62)
        const color = new T.Color([0xf52437, 0xffca2c, 0x20ccd1, 0xf35913][j % 4])
        for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b)
      }
    }
  flags.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  flags.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const cloth = mesh(g, flags, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))
  const horizon = atmosphere(scene, m.water.normalMap)
  const lights = hardware(g, m, batch, scene, glow)
  const city = riverfront(scene, g, m, batch, glow)
  // Batch the backlit paper and ribbon tails into one animated draw.
  const paper = new T.BufferGeometry(),
    positions = [],
    offsets = [],
    shades = [],
    triangles = []
  {
    const add = (a, b, c, light) => {
      positions.push(a, b, Math.max(0, c))
      offsets.push(a, b, c)
      shades.push(light, light, light)
    }
    let n = positions.length / 3
    // Curvature follows the arch of the two flexible paper panels.
    const start = n
    for (let row = 0; row <= 8; row++) {
      const v = row * 0.25 - 1
      for (let j = 0; j <= 8; j++) {
        const u = (j * 0.25 - 1) * (1 - Math.abs(v))
        add(
          0.87 * u,
          v < 0 ? v * 1.2 : v,
          0.31 * (1 - u * u) * (1 - Math.abs(v)),
          0.94 + 0.36 * u + 0.16 * v,
        )
        if (j && row) {
          const a = start + row * 9 + j
          triangles.push(a - 10, a - 1, a, a - 10, a, a - 9)
        }
      }
    }
    // The bowed horizontal spar follows the paper camber.
    for (let j = 0; j <= 12; j++) {
      const u = j / 6 - 1
      n = positions.length / 3
      const y = 0.24 * (1 - u * u),
        z = 0.31 * (1 - u * u) * (1 - y) + 0.025
      add(0.87 * u, y, z, 0.13)
      add(0.87 * u, y + 0.026, z, 0.16)
      if (j) triangles.push(n - 2, n - 1, n, n, n - 1, n + 1)
    }
    for (let j = 0; j < 3; j++) {
      const y = [1, 0, -1.2][j]
      n = positions.length / 3
      add(-0.014, y, j === 1 ? 0.32 : 0.02, 0.21)
      add(0.014, y, j === 1 ? 0.32 : 0.02, 0.21)
      if (j) triangles.push(n - 2, n - 1, n, n, n - 1, n + 1)
    }
    for (let j = 0; j <= 9; j++) {
      n = positions.length / 3
      add(-0.055, -1.2 - 0.24 * j, -j, 1)
      add(0.055, -1.2 - 0.24 * j, -j, 1)
      if (j) triangles.push(n - 2, n - 1, n, n, n - 1, n + 1)
    }
  }
  paper.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  paper.setAttribute('offset', new T.Float32BufferAttribute(offsets, 3))
  paper.setAttribute('shade', new T.Float32BufferAttribute(shades, 3))
  paper.setIndex(triangles)
  const fabric = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 } },
    vertexShader: `attribute vec3 offset,shade;uniform float time;varying vec3 ink;varying float opacity;
      void main(){
        vec3 center=instanceMatrix[3].xyz;
        float phase=time+center.x;vec3 p=offset;
        float wave=max(0.,-p.z);p.z=max(0.,p.z);
        p.x+=wave*.046*sin(wave*.64+phase*4.);
        float a=.44*sin(phase*.9);
        p.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;
        p.z+=p.x*.38*sin(phase)+.09*cos(phase*3.+p.y);
        p.y+=.9*cos(phase*.72);
        float haze=smoothstep(23.,106.,-center.z);
        float backLight=1.-smoothstep(0.,.58,length(normalize(center)-vec3(-.035,.067,-.997)));
        vec3 paper=instanceColor*shade*(.84+.16*sin(phase))+vec3(.072,.014,.011)*backLight;
        ink=mix(paper,vec3(.67,.265,.225),haze*.41);
        opacity=.92-.36*haze;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec3 ink;varying float opacity;void main(){gl_FragColor=vec4(ink,opacity);
      #include <colorspace_fragment>
    }`,
  })
  fabric.forceSinglePass = true
  const kites = batch(
    scene,
    fabric,
    (add) => {
      for (let i = 0; i < 26; i++) {
        const x = (i % 2 ? 1 : -1) * (7.6 + rng() * 19),
          y = 10.7 + rng() * 12,
          z = -23 - rng() * 75,
          scale = 0.6 + rng() * 1.3
        add(x, y, z, scale, scale, scale)
      }
    },
    paper,
  )
  for (let i = 0; i < 26; i++)
    kites.setColorAt(i, new T.Color([0xff262d, 0xffbe12, 0x14efdc, 0xff4690][i % 4]))
  const particles = new T.BufferGeometry()
  const motes = new Float32Array(96 * 3)
  for (let i = 0; i < 96; i++) {
    motes[i * 3] = (i % 2 ? 1 : -1) * (3.89 + rng() * 2.62)
    motes[i * 3 + 1] = 0.46 + 7.5 * rng()
    motes[i * 3 + 2] = rng() * 42
  }
  particles.setAttribute('position', new T.BufferAttribute(motes, 3))
  const drift = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time: { value: 0 }, travel: { value: 0 } },
    vertexShader: `uniform float time,travel;varying float opacity;
      void main(){
        vec3 p=position;
        p.x+=.16*sin(time*1.3+p.y);p.y+=.44*cos(time+p.z);
        p.z=mod(p.z+travel,42.)-39.;
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(64./max(1.,-v.z),1.,5.);
        opacity=(.47+.26*sin(2.*time+p.x*7.))*smoothstep(-39.,-22.,p.z);
      }`,
    fragmentShader: `varying float opacity;void main(){
      float a=1.-smoothstep(.0,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(2.5,1.4,.35,a*opacity);
    }`,
  })
  const dust = new T.Points(particles, drift)
  dust.frustumCulled = false
  scene.add(dust)
  // Freeze local transforms only. Parent scroll, per-instance buffers,
  // uniforms, lights and the animated cloth keep updating normally.
  scene.traverse((object) => {
    if ((object.isMesh || object.isPoints) && object !== cloth) {
      object.updateMatrix()
      object.matrixAutoUpdate = false
    }
  })
  return (d, t, quality, night = 0, narrow = false) => {
    g.position.z = d % 12
    cloth.position.y = 0.07 * Math.sin(t * 4)
    horizon(d, t, quality, night)
    lights(d, quality, night, narrow)
    city(d, t, quality, narrow, night)
    particles.setDrawRange(0, 24 + quality * 36)
    drift.uniforms.time.value = t
    drift.uniforms.travel.value = d
    fabric.uniforms.time.value = t
  }
}
