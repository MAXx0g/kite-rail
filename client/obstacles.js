import { trains, centerZ, lengthOf, widthOf, isTrain } from './train.js'
import { active } from './powers.js'
import { LANE_CENTERS, LANE_WIDTH } from './lanes.js'
import * as T from './vendor/three.module.min.js'
import { paint, luminous, metricUV } from './textures.js'

import { bevel } from './bevel.js'
import { trolleyRate, MAX_SPEED } from './course.js'
import { groupParts, addPart, allocateParts } from './hazard-batch.js'
export function softSpot() {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#fff')
    g.addColorStop(0.29, '#ffffffb0')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
}
export function obstacles(scene, m) {
  const amber = metricUV(m.truss.clone(), 1.6),
    panel = bevel(),
    plane = new T.PlaneGeometry(),
    cube = new T.BoxGeometry()
  amber.map = null
  amber.color.setHex(0xff9b12)
  const iron = metricUV(m.truss.clone(), 1.8)
  iron.metalness = 0.76
  iron.color.setHex(0xb7bfca)
  const emissive = luminous(0xffffff, 1.75)
  const arrow = new T.MeshBasicMaterial({
    map: paint(256, 192, (c) => {
      c.fillStyle = '#111125'
      c.fillRect(0, 0, 256, 192)
      c.lineWidth = 23
      c.strokeStyle = '#ffdf54'
      for (let y of [15, 84]) {
        c.beginPath()
        c.moveTo(38, y)
        c.lineTo(128, y + 69)
        c.lineTo(218, y)
        c.stroke()
      }
    }),
  })
  const spot = softSpot()
  const glow = new T.MeshBasicMaterial({
    map: spot,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const shadow = new T.MeshBasicMaterial({
    map: spot,
    color: 0x100717,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  })
  // Vote bands and contact shadows use the same transparent floor pass.
  // Negative green tags a band, keeping its untextured RGB independent
  // of the soft contact map without a draw for each lane.
  const voteOpacity = { value: 0 }
  shadow.onBeforeCompile = (shader) => {
    shader.uniforms.voteOpacity = voteOpacity
    shader.fragmentShader =
      'uniform float voteOpacity;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        'if (vColor.g < 0.) diffuseColor = vec4(abs(vColor.rgb), voteOpacity);',
      )
  }
  const bolt = new T.CylinderGeometry(0.5, 0.5, 1, 6).rotateX(Math.PI / 2)
  const round = new T.SphereGeometry(0.5, 10, 7)
  // Recipes share instanced draws across the entire visible route.
  const recipes = {
      c: [],
      b: [],
      w: [],
      t: [],
      kite: [],
      coin: [],
      stripe: [],
      gap: [],
      gate: [],
      wagon: [],
      roof: [],
      surge: [],
      magnet: [],
      spring: [],
      shield: [],
    },
    batches = []
  const pose = new T.Object3D()
  function add(
    kind,
    material,
    x,
    y,
    z,
    w,
    h,
    d,
    rz = 0,
    rx = 0,
    geo = cube,
    tint = 0xffffff,
    pulse = 0,
  ) {
    const category = material.transparent
      ? material
      : material === m.crate || material === m.wall || material === m.beam
        ? 'caster'
        : geo === cube || geo === plane
          ? 'frame'
          : 'detail'
    const b = addPart(batches, material, geo, category)
    pose.position.set(x, y, z)
    pose.scale.set(w, h, d)
    pose.rotation.set(rx, 0, rz)
    pose.updateMatrix()
    recipes[kind].push({
      b,
      material,
      shape: geo,
      matrix: pose.matrix.clone(),
      tint: new T.Color(tint),
      pulse,
    })
  }
  // Recessed timber, perimeter stiles and a screen-printed cargo label.
  const label = new T.MeshStandardMaterial({
    map: paint(512, 88, (c) => {
      c.fillStyle = '#461e14'
      c.fillRect(0, 0, 512, 88)
      c.fillStyle = '#ffefc1'
      c.font = 'bold 59px monospace'
      c.fillText('KR 07  ↑↑', 15, 66)
      for (let i = 0; i < 12; i++) c.fillRect(366 + i * 11, 15, i % 3 ? 5 : 8, 57)
    }),
    roughness: 0.66,
  })
  add('c', label, 0, 0.323, 0.59, 1.02, 0.176, 1, 0, 0, plane)
  add('c', iron, 0, 0.65, -0.024, 2, 1.23, 1.13)
  for (let i = 0; i < 6; i++)
    add('c', m.crate, 0, 0.151 + i * 0.2, 0.545, 1.91, 0.193, 0.085, 0, 0, panel)
  for (const s of [-1, 1]) {
    add('c', m.crate, s * 0.953, 0.65, 0, 0.14, 1.25, 1.16, 0, 0, panel)
    add('c', m.crate, 0, 0.65 + s * 0.562, 0, 2.04, 0.139, 1.16, 0, 0, panel)
    add('c', iron, s * 0.72, 0.65, 0.592, 0.058, 1.22, 0.022)
    add('c', iron, s * 0.72, 1.284, 0, 0.058, 0.018, 1.14)
  }
  for (const s of [-1, 1]) {
    add('c', emissive, s * 0.213, 0.77, 0.61, 0.59, 0.085, 0.025, -s * 0.61, 0, cube, 0xaaff4f)
    add('c', emissive, s * 0.89, 1.205, 0.62, 0.18, 0.047, 0.035, 0, 0, cube, 0xeaffe6)
    add('w', emissive, s * 0.986, 1, 0.381, 0.045, 1.67, 0.036, 0, 0, cube, 0xff4738)
  }
  // The nose reaches z=0 exactly on the referee's contact tick.
  add('t', shadow, 0, 0.082, -1, 3.1, 4, 1, 0, -Math.PI / 2, plane)
  add('t', iron, 0, 0.43, -1.14, 2.12, 0.39, 2.58)
  add('t', amber, 0, 1.01, -1.22, 2.02, 0.94, 2.41, 0, 0, panel)
  add('t', m.wall, 0, 0.49, 0.144, 2.1, 0.27, 0.11)
  add('t', iron, 0, 1.95, -1.46, 1.83, 1.04, 1.68)
  add('t', amber, 0, 2.52, -1.43, 2.13, 0.14, 2.02, 0, 0, panel)
  add('t', emissive, 0, 2.71, -1.22, 0.24, 0.25, 0.24, 0, 0, round, 0xff6308, -1)
  add('t', glow, 0, 2.74, -1.06, 1.25, 1.25, 1, 0, 0, plane, 0xff8708, -1)
  const axle = new T.CylinderGeometry(0.5, 0.5, 1, 14).rotateZ(Math.PI / 2)
  const glass = new T.MeshPhysicalMaterial({
    color: 0x17304a,
    metalness: 0.35,
    roughness: 0.12,
    clearcoat: 0.94,
  })
  for (let side of [-1, 1]) {
    add('t', iron, side * 0.895, 0.403, 0.18, 0.32, 0.216, 0.23)
    add('t', amber, side * 0.91, 1.926, -0.56, 0.09, 1.1, 0.11)
    add('t', m.steel, side * 0.42, 1.862, -0.51, 0.029, 0.55, 0.022, side * 0.93)
    add('t', iron, side * 0.65, 1.34, 0.095, 0.53, 0.07, 0.16)
    add('t', amber, side * 0.964, 0.71, -1.12, 0.1, 0.14, 2.29)
    add('t', m.steel, side * 0.44, 1.95, -0.606, 0.79, 0.75, 0.055)
    add('t', glass, side * 0.44, 1.91, -0.561, 0.71, 0.63, 0.061)
    add('t', iron, side * 0.69, 1.09, 0.035, 0.54, 0.54, 0.18, 0, 0, round)
    add('t', emissive, side * 0.69, 1.09, 0.146, 0.4, 0.4, 0.06, 0, 0, round, 0xffec95)
    add('t', glow, side * 0.69, 1.09, 0.19, 2.1, 2.1, 1, 0, 0, plane, 0xff9c20)
    add('t', glow, side * 0.69, 0.1, 1.7, 1.6, 4, 1, 0, -Math.PI / 2, plane, 0xff9c20)
    for (let z of [-0.44, -1.94]) {
      add('t', iron, side * 0.716, 0.314, z, 0.2, 0.5, 0.5, 0, 0, axle)
      add('t', m.steel, side * 0.83, 0.314, z, 0.04, 0.32, 0.32, 0, 0, axle)
      add('t', iron, side * 0.872, 0.314, z, 0.1, 0.092, 0.31, 0, 0, cube, 0xffffff, 2)
      add('t', iron, side * 0.889, 0.47, z, 0.18, 0.115, 0.69)
    }
  }
  for (let j = 0; j < 3; j++) add('t', iron, 0, 0.89 + j * 0.15, 0.03, 0.64, 0.068, 0.135)
  add('c', shadow, 0, 0.079, 0, 3.14, 2.65, 1, 0, -Math.PI / 2, plane)
  for (let s of [-1, 1]) {
    for (let y of [0.17, 1.13]) {
      add('c', iron, s * 0.938, y, 0.57, 0.16, 0.28, 0.083)
      add('c', iron, s * 0.838, y + (y > 0.5 ? 0.087 : -0.087), 0.58, 0.31, 0.101, 0.073)
      add('c', m.steel, s * 0.94, y, 0.627, 0.055, 0.055, 0.027, 0, 0, bolt)
    }
    add('c', m.crate, s * 0.82, 0.65, 0.584, 0.057, 1.1, 0.038, 0, 0, panel)
    add('b', iron, 1.12 * s, 1.17, 0, 0.13, 2.34, 0.25)
    // Gussets, flanges and the lattice over each signal.
    for (const y of [1.12, 2.29]) {
      add('b', iron, s * 0.61, y, 0.248, 1.18, 0.072, 0.1)
      for (const x of [0.48, 1.11]) add('b', m.steel, s * x, y, 0.309, 0.05, 0.05, 0.03, 0, 0, bolt)
    }
    add('b', iron, s * 0.91, 2.51, 0.217, 0.43, 0.064, 0.29)
    add('b', iron, s * 0.61, 2.54, 0, 1.21, 0.061, 0.19)
    for (let j = 0; j < 3; j++)
      add('b', iron, s * (0.16 + 0.287 * j), 2.423, 0, 0.05, 0.365, 0.08, (j % 2 ? 1 : -1) * s * 0.94)
    add('b', iron, 0.955 * s, 1.02, 0, 0.078, 0.45, 0.14, -0.84 * s)
    add('b', iron, s * 0.915, 2.33, 0, 0.36, 0.36, 0.55)
    add(
      'b',
      emissive,
      s * 0.915,
      2.33,
      0.288,
      0.208,
      0.208,
      0.089,
      0,
      0,
      round,
      s > 0 ? 0x53ffac : 0xff3829,
    )
    add('b', glow, s * 0.915, 2.33, 0.342, 0.54, 0.54, 1, 0, 0, plane, s > 0 ? 0x146549 : 0xb71b0a)
    add('b', emissive, s * 0.5, 1.094, 0.14, 0.56, 0.035, 0.19, 0, 0, cube, 0xffda89)
    add('b', glow, s * 0.5, 0.091, 0, 1.59, 2.28, 1, 0, -Math.PI / 2, plane, 0x764607)
    add('b', shadow, s * 1.12, 0.081, 0, 0.84, 1.8, 1, 0, -Math.PI / 2, plane)
    add('w', iron, s * 0.48, 0.99, -0.09, 0.11, 1.38, 0.11, -s * 0.87)
    add('w', iron, s * 0.86, 0.095, 0.5, 0.42, 0.14, 0.32)
    for (let f of [-1, 1]) add('w', iron, s * 0.86, 0.986, 0, 0.128, 2.023, 0.16, 0, f * 0.241)
    add('w', iron, s * 0.86, 0.113, 0, 0.21, 0.109, 1.19)
    add('w', shadow, s * 0.86, 0.079, 0, 1.4, 2.1, 1, 0, -Math.PI / 2, plane)
    add('w', iron, s * 0.86, 1.89, 0, 0.29, 0.114, 0.24)
    add('w', emissive, s * 0.86, 2, 0, 0.22, 0.227, 0.234, 0, 0, round, 0xff9208, s)
    add('w', glow, s * 0.86, 2, 0.129, 0.83, 0.83, 1, 0, 0, plane, 0xff7707, s)
    for (let y of [0.54, 1.42]) add('w', m.steel, s * 0.96, y, 0.301, 0.072, 0.072, 0.036, 0, 0, bolt)
  }
  add('b', m.beam, 0, 1.72, 0, LANE_WIDTH, 1.23, 0.48, 0, 0, panel)
  add('b', arrow, 0, 1.73, 0.25, 0.78, 0.62, 1, 0, 0, plane)
  for (let y of [0.54, 1.42]) {
    add('w', iron, 0, y, 0.064, 2.286, 0.705, 0.38)
    add('w', m.wall, 0, y, 0.128, 2.28, 0.65, 0.31, 0, 0, panel)
  }
  const gold = new T.MeshStandardMaterial({
    color: 0xffb91a,
    roughness: 0.22,
    metalness: 0.78,
    emissive: 0xfd7606,
    emissiveMap: emissive.emissiveMap,
    emissiveIntensity: 1.7,
  })
  add('kite', gold, 0, 0, 0, 1, 1.34, 0.34, 0, 0, new T.OctahedronGeometry(0.38))
  add('kite', glow, 0, 0, -0.17, 1.54, 1.79, 1, 0, 0, plane, 0xff8a0d)
  for (let s of [-1, 1])
    for (let v of [-1, 1])
      add(
        'kite',
        emissive,
        0.19 * s,
        0.25 * v,
        0.018,
        0.032,
        0.633,
        0.03,
        s * v * 0.645,
        0,
        cube,
        0xffef83,
      )
  add('kite', emissive, 0, 0, 0.132, 0.116, 0.116, 0.025, 0.785, 0, cube, 0xfffae5)
  // Keep power icons in the existing brushed metal, lamp and halo batches.
  const coin = new T.CylinderGeometry(0.245, 0.245, 0.077, 14).rotateX(Math.PI / 2)
  add('coin', gold, 0, 0, 0, 1, 1, 1, 0, 0, coin)
  for (const side of [-1, 1])
    add('coin', emissive, 0, 0, side * 0.041, 0.188, 0.188, 0.012, Math.PI / 4, 0, cube, 0xfff490)
  add('coin', glow, 0, 0, 0, 0.92, 0.92, 1, 0, 0, plane, 0xffad19)
  for (const [name, tint] of Object.entries({
    magnet: 0xffbd37,
    shield: 0x76abff,
    spring: 0x56efff,
    surge: 0xff6321,
  })) {
    add(name, glow, 0, 0, -0.05, 3.15, 3.15, 1, 0, 0, plane, tint)
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6
      add(
        name,
        k % 3 ? emissive : iron,
        0.51 * Math.sin(a),
        0.51 * Math.cos(a),
        0,
        0.268,
        0.077,
        0.125,
        -a,
        0,
        cube,
        tint,
      )
    }
    for (const s of [-1, 1]) {
      if (name === 'magnet') {
        add(name, emissive, s * 0.194, 0.035, 0, 0.114, 0.385, 0.153, 0, 0, cube, tint)
        add(name, emissive, s * 0.194, 0.237, 0, 0.117, 0.12, 0.15, 0, 0, cube, 0xfff8f4)
        add(name, emissive, s * 0.11, -0.19, 0, 0.255, 0.135, 0.15, 0.56 * s, 0, cube, tint)
      }
      if (name === 'spring')
        for (const y of [-0.15, 0.1])
          add(name, emissive, s * 0.12, y, 0, 0.33, 0.09, 0.14, -s * 0.59, 0, cube, tint)
      if (name === 'surge')
        add(name, emissive, s * 0.092, s * 0.142, 0, 0.365, 0.119, 0.129, 1.088, 0, cube, tint)
      if (name === 'shield') {
        add(name, emissive, s * 0.21, 0.105, 0, 0.07, 0.36, 0.12, 0, 0, cube, tint)
        add(name, emissive, s * 0.112, -0.165, 0, 0.32, 0.079, 0.12, s * 0.79, 0, cube, tint)
      }
    }
    if (name === 'shield') add(name, emissive, 0, 0.25, 0, 0.469, 0.073, 0.12, 0, 0, cube, tint)
    if (name === 'surge') add(name, emissive, 0, 0, 0, 0.349, 0.103, 0.145, 0, 0, cube, 0xffffff)
  }
  for (let s of [-1, 1]) {
    add('stripe', iron, s * 0.83, 0.56, -0.04, 0.12, 1.14, 0.25)
    add('stripe', iron, s * 0.83, 0.147, -0.04, 0.37, 0.17, 0.66)
    add('stripe', emissive, s * 0.84, 1.22, 0, 0.21, 0.21, 0.22, 0, 0, round, 0xff7712, s)
    // A purely horizontal strip disappears into the rails at chase height.
    // Give both torn edges a low vertical face and an illuminated diagonal.
    add('gap', iron, 0, 0.19, s * 1.68, 2.21, 0.26, 0.32)
    add('gap', emissive, s * 0.99, 0.39, 1.68, 0.16, 0.16, 0.16, 0, 0, cube, 0xff3612)
    add('gap', glow, s * 0.99, 0.39, 1.77, 1.03, 1.03, 1, 0, 0, plane, 0xff4a0d)
    for (let j = -3; j <= 3; j++) {
      add('gap', emissive, j * 0.295, 0.21, s * 1.68, 0.145, 0.28, 0.35, -0.51, 0, cube, 0xffa809)
      add(
        'gap',
        emissive,
        s * 0.97,
        0.3 + (j + 3) * 0.085,
        j * 0.472,
        0.048,
        0.15,
        0.048,
        j * 0.43,
        0,
        cube,
        0xff7816,
        j % 2 ? -s : s,
      )
    }
    add('gate', iron, s * 1.09, 1.52, 0, 0.086, 3, 0.16)
    add('gate', emissive, s * 1.097, 1.52, 0.11, 0.061, 2.88, 0.06, 0, 0, cube, 0xff7309)
  }
  add('gate', iron, 0, 3.04, 0, 2.28, 0.28, 0.16)
  add('gate', emissive, 0, 2.99, 0.11, 1.99, 0.08, 0.08, 0, 0, cube, 0xffac11)
  add('gap', shadow, 0, 0.069, 0, 3.2, 4.6, 1, 0, -Math.PI / 2, plane)
  for (let y of [0.52, 0.94]) {
    add('stripe', iron, 0, y, 0, 2.14, 0.31, 0.114)
    for (let j = -3; j <= 3; j++)
      add('stripe', emissive, j * 0.282, y, 0.081, 0.142, 0.339, 0.053, -0.55, 0, cube, 0xffad0d)
  }
  function coach(kind, part) {
    const z = centerZ(part),
      len = lengthOf(part)
    const height = part.maxY - part.minY - 0.14,
      width = widthOf(part)
    add(kind, iron, 0, part.minY + height / 2, z, width - 0.05, height, len)
    add(kind, amber, 0, 1.4, z, width - 0.03, 1.71, len)
    add(kind, iron, 0, part.deckTopY - 0.07, z, width, 0.14, len)
    for (let s of [-1, 1]) {
      add(kind, emissive, s * 1.036, part.deckTopY, z, 0.054, 0.039, len, 0, 0, cube, 0xffd143)
      add(kind, iron, s * 0.94, 1.43, z + len / 2 + 0.044, 0.117, 1.89, 0.13)
      add(kind, emissive, s * 0.73, 2.18, z + len / 2 + 0.071, 0.25, 0.129, 0.043, 0, 0, cube, 0xff3814)
      for (let j = 0; j < 6; j++)
        add(kind, iron, s * (width / 2 - 0.043), 1.46, z + ((j - 2.5) * len) / 6, 0.086, 1.71, 0.098)
      for (let f of [-1, 1])
        add(kind, iron, s * 0.718, 0.307, z + f * (len / 2 - 0.77), 0.23, 0.56, 0.56, 0, 0, axle)
    }
    for (let i = 0; i < 6; i++)
      add(kind, iron, 0, 0.65 + i * 0.21, z + len / 2 + 0.037, 1.72, 0.067, 0.087)
  }
  const { wagon, first, second, ramp, coupler } = trains[0]
  coach('wagon', wagon)
  coach('roof', first)
  coach('roof', second)
  const thickness = coupler.deckTopY - coupler.minY
  add(
    'roof',
    iron,
    0,
    coupler.minY + thickness / 2,
    centerZ(coupler),
    widthOf(coupler),
    thickness,
    lengthOf(coupler),
  )
  const rise = ramp.deckTopY - ramp.minY,
    incline = Math.atan2(rise, lengthOf(ramp))
  const slopeLength = Math.hypot(lengthOf(ramp), rise)
  add(
    'roof',
    iron,
    0,
    ramp.minY + rise / 2 - 0.06 / Math.cos(incline),
    centerZ(ramp),
    widthOf(ramp),
    0.12,
    slopeLength,
    0,
    incline,
  )
  for (let s of [-1, 1]) {
    add(
      'roof',
      emissive,
      s * 0.98,
      rise / 2 + 0.04,
      centerZ(ramp),
      0.095,
      0.052,
      slopeLength,
      0,
      incline,
      cube,
      0x6fff8c,
    )
    for (let k = -2; k <= 2; k++)
      add(
        'roof',
        emissive,
        s * 0.3,
        rise / 2 + 0.06 + k * 1.2 * Math.tan(incline),
        centerZ(ramp) - k * 1.2,
        0.75,
        0.06,
        0.133,
        s * 0.17,
        incline,
        cube,
        0xc8ff87,
      )
  }
  // Measure the rearmost (negative local Z) vertex envelope once, before
  // batching. Spinning pickups can turn their full X span into depth.
  const depth = Object.create(null)
  const bounds = new T.Box3()
  let maxDepth = 0
  for (const [kind, parts] of Object.entries(recipes)) {
    let extent = 0
    for (const part of parts) {
      if (!part.shape.boundingBox) part.shape.computeBoundingBox()
      bounds.copy(part.shape.boundingBox).applyMatrix4(part.matrix)
      const { min, max } = bounds
      const radius = Math.hypot(
        Math.max(Math.abs(min.x), Math.abs(max.x)),
        Math.max(Math.abs(min.z), Math.abs(max.z)),
      )
      extent = Math.max(extent, radius)
    }
    depth[kind] = extent
    maxDepth = Math.max(maxDepth, extent)
  }
  // Course validation bounds collectible offsets to nine ticks in either direction.
  const rowTail = maxDepth + (9 * MAX_SPEED) / 20
  let retireAt = 26
  groupParts(
    recipes,
    batches,
    new Map([
      [m.steel, -1.8],
      [amber, 1.6],
      [iron, 1.8],
      [m.crate, 2.04],
      [m.beam, 2.4],
      [m.wall, 2.26],
    ]),
  )
  for (const b of batches) {
    // Include trailing rows, tight combos, plus the vote overlay.
    const count = (kind) => recipes[kind].reduce((n, r) => n + Number(r.b === b), 0)
    b.capacity =
      12 *
      (count('kite') +
        7 * count('coin') +
        Math.max(...['shield', 'magnet', 'spring', 'surge'].map(count)) +
        3 *
          (count('gate') +
            Math.max(...['c', 'b', 'w', 't', 'stripe', 'gap', 'wagon', 'roof'].map(count))))
    if (b.mat === shadow) b.capacity += 3
    b.mesh = new T.InstancedMesh(b.geo, b.mat, b.capacity)
    allocateParts(b)
    if (b.mat === glow || b.mat === shadow || b.meta) {
      b.mesh.setColorAt(0, new T.Color())
      b.mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    }
    b.mesh.frustumCulled = false
    b.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(b.mesh)
  }
  const matrix = new T.Matrix4(),
    base = new T.Matrix4()
  const color = new T.Color(),
    rotation = new T.Matrix4()
  let flash = 1
  function stamp(kind, x, y, z, turn = 0) {
    const entityBackZ = z - depth[kind]
    if (entityBackZ > retireAt) return
    base.makeRotationY(turn).setPosition(x, y, z)
    for (const item of recipes[kind]) {
      const instance = item.b.mesh
      const i = instance.count++
      matrix.multiplyMatrices(base, item.matrix)
      if (item.pulse === 2) {
        const elements = matrix.elements
        const y = elements[13],
          z = elements[14]
        matrix.premultiply(rotation).setPosition(elements[12], y, z)
      }
      instance.setMatrixAt(i, matrix)
      if (item.b.meta) item.b.meta.setXYZ(i, item.shapeId, item.layer, item.tile)
      if (instance.instanceColor)
        instance.setColorAt(
          i,
          color
            .copy(item.tint)
            .multiplyScalar(Math.abs(item.pulse) === 1 && item.pulse !== flash ? 0.068 : 1),
        )
    }
  }
  const floor = batches.find((b) => b.mat === shadow).mesh
  const zones = [0x30ffe6, 0xffffff, 0xffae00].map((hex, i) => {
    const tint = new T.Color(hex)
    tint.g *= -1
    pose.position.set(LANE_CENTERS[i], 0.09, -9)
    pose.scale.set(2.26, 21, 1)
    pose.rotation.set(-Math.PI / 2, 0, 0)
    pose.updateMatrix()
    return { tint, matrix: pose.matrix.clone() }
  })
  return (track, t, d, index, p, clock = t, glints, cameraZ = 5.62) => {
    retireAt = Math.max(26, cameraZ + 16)
    m.breakTrack?.(-1, 0)
    flash = t % 10 < 5 ? 1 : -1
    rotation.makeRotationX(t * 1.2)
    for (const b of batches) b.mesh.count = 0
    if (track?.vote && clock >= 700 && clock < 760) {
      voteOpacity.value = 0.38 + Math.sin(t) * 0.1
      for (const zone of zones) {
        floor.setColorAt(floor.count, zone.tint)
        floor.setMatrixAt(floor.count++, zone.matrix)
      }
    }
    const rows = track?.rows
    let first = Math.min(index, rows?.length || 0)
    while (first > 0 && d - rows[first - 1].z - rowTail <= retireAt) first--
    for (let i = first; i < (rows?.length || 0); i++) {
      const row = rows[i]
      if (row.z - d >= 80 + (9 * MAX_SPEED) / 20 || (row.slot && clock < 760)) break
      const z = d - row.z
      if (z - rowTail > retireAt) continue
      const taken = p?.taken?.[row.tick] || 0
      const train = isTrain(row)
      for (let lane = 0; lane < 3; lane++) {
        const x = LANE_CENTERS[lane]
        let h = row.pattern[lane]
        if (z < -80) break
        if (train && row.ramp === lane) stamp('roof', x, 0, z)
        if (h === '.') continue
        if (h === 't') {
          stamp('t', x, 0, z - trolleyRate(row.tick) * (row.tick - t))
          continue
        }
        if (train && h === 'w') h = 'wagon'
        if (h === 'c' && (row.variant === 'stripe' || row.variant === 'gap')) h = row.variant
        if (h === 'gap') m.breakTrack?.(lane, z)
        if (row.variant === 'split') {
          stamp('gate', x, 0, z)
          if (h === 'c') h = 'stripe'
        }
        stamp(h, x, 0, z)
      }
      if (row.items)
        for (let j = 0; j < row.items.length; j++) {
          const pickup = row.items[j]
          if (taken & (1 << j) || pickup.z - d >= 68 || d - pickup.z - depth[pickup.kind] > retireAt)
            continue
          const power = pickup.kind !== 'coin'
          const pull =
            !power && pickup.z >= d && active(p, 'magnet') ? Math.max(0, 1 - (pickup.z - d) / 14) : 0
          const x = T.MathUtils.lerp(
            LANE_CENTERS[pickup.lane],
            LANE_CENTERS[p?.lane ?? pickup.lane],
            pull * pull,
          )
          const height =
            pickup.y +
            (power ? 0.126 * Math.sin(t * 0.17) : 0.048 * Math.sin(t * 0.17 + j)) +
            pull * (1 - pull) * 3.6 +
            pull * pull * ((p?.roof ?? 0) + 1 - pickup.y)
          if (pull > 0)
            glints?.coin(
              x,
              height,
              (d - pickup.z) * (1 - pull * pull),
              pull,
              LANE_CENTERS[pickup.lane] - x,
            )
          stamp(
            pickup.kind,
            x,
            height,
            (d - pickup.z) * (1 - pull * pull),
            power ? Math.sin(t * 0.107) * 0.67 : t * 0.152 + j * 0.51,
          )
        }
      if (z < -80 || taken & 0x1000) continue
      const h = row.pattern[row.token]
      stamp(
        'kite',
        LANE_CENTERS[row.token],
        train ? 3.43 : h === 'c' ? 2.08 : h === 'b' ? 0.53 : 1.1,
        z + 0.71,
        Math.sin(t * 0.112) * 0.57,
      )
    }
    for (const b of batches) {
      const o = b.mesh
      o.visible = o.count > 0
      if (o.visible) {
        o.instanceMatrix.needsUpdate = true
        if (b.meta) b.meta.needsUpdate = true
        if (o.instanceColor) o.instanceColor.needsUpdate = true
      }
    }
  }
}
