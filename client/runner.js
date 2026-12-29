import { victoryPose } from './victory.js'
import { character, defaultId } from './roster.js'
import * as T from './vendor/three.module.min.js'
import { paint, luminous } from './textures.js'
import { bevel } from './bevel.js'
import { strideRadians } from './intro.js'

let fabric
function weave() {
  if (fabric) return fabric
  const map = paint(128, 128, (c) => {
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, 128, 128)
    c.fillStyle = '#e7e6ec'
    for (let i = -128; i < 128; i += 4) for (let j = 0; j < 128; j++) c.fillRect(i + j, j, 1, 1)
  })
  const normalMap = paint(
    128,
    128,
    (c) => {
      c.fillStyle = '#8080ff'
      c.fillRect(0, 0, 128, 128)
      for (let i = 0; i < 128; i += 4) {
        c.fillStyle = '#7d8bff'
        c.fillRect(0, i, 128, 1)
        c.fillStyle = '#8978ff'
        c.fillRect(i, 0, 1, 128)
      }
    },
    false,
  )
  const orm = paint(
    64,
    64,
    (c) => {
      c.fillStyle = '#ffcd16'
      c.fillRect(0, 0, 64, 64)
      c.fillStyle = '#e9ba14'
      for (let i = 0; i < 64; i += 4) c.fillRect(0, i, 64, 1)
    },
    false,
  )
  fabric = { map, normalMap, aoMap: orm, metalnessMap: orm, roughnessMap: orm }
  return fabric
}
const ball = new T.SphereGeometry(1, 12, 10),
  limb = new T.CapsuleGeometry(0.5, 1, 4, 10)
// The runners are small in the chase camera. Keep full detail for the stage.
const lightBall = new T.SphereGeometry(1, 8, 6),
  lightLimb = new T.CapsuleGeometry(0.5, 1, 2, 8)
// A capsule's unit normals trace a sphere. Using those as positions for
// round parts shares a single topology without losing the full-detail head.
const bodyShape = new T.CapsuleGeometry(0.5, 1, 5, 12),
  lightBodyShape = new T.CapsuleGeometry(0.5, 1, 3, 8)
const compactBlock = new T.BoxGeometry(),
  block = bevel(),
  wheel = new T.CylinderGeometry(0.06, 0.06, 0.04, 12)
const cloth = (color) => new T.MeshStandardMaterial({ color, roughness: 0.66 })
const dark = cloth(0x15172a),
  skin = cloth(0x9e512b),
  white = cloth(0xeeeeec),
  hair = cloth(0x1b111b)
const red = new T.MeshBasicMaterial({ color: 0xff3830 }),
  blue = new T.MeshBasicMaterial({ color: 0x29faff })
export function lookKey(id, gear) {
  return id + ':' + (gear?.hat || 0)
}
// Static instance red is linear [0,1]. Even-numbered offsets encode
// fabric, metal, reflector and lens. Bit 3 switches to a round part.
function shapeProgram(shader) {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
    if (instanceColor.r >= 8.) transformed = normal;`,
  )
}
const actorDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
actorDepth.onBeforeCompile = shapeProgram
export { actorDepth }
export function actorMaterial(cop) {
  const mat = luminous(0xffffff, cop ? 2.5 : 0.56)
  Object.assign(mat, weave(), { roughness: 0.88, metalness: 0.23 })
  const aura = (mat.userData.aura = { value: new T.Color(0) })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.aura = aura
    shader.uniforms.retro = { value: new T.Color(0x819aa1) }
    shapeProgram(shader)
    shader.vertexShader =
      'flat varying float finishId,patrolPart;\n' +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        `#include <color_vertex>
      float code = floor(instanceColor.r * 0.5);
      finishId = mod(code, 4.);
      patrolPart=step(1.5,vColor.g);
      if(patrolPart>.5)vColor.g-=2.;
      vColor.r -= code * 2.;
      if(patrolPart>.5 && finishId==3.) finishId=7.;`,
      )
    shader.fragmentShader =
      'flat varying float finishId,patrolPart;\nuniform vec3 retro,aura;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `if (finishId == 0.) {
        #include <map_fragment>
      }`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
        if (finishId != 0.) {
          roughnessFactor = finishId == 1. ? .22 : finishId == 2. ? .25 : .16;
          metalnessFactor = finishId == 1. ? .79 : finishId == 2. ? .46 : .23;
        }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `if (finishId == 0.) {
        #include <normal_fragment_maps>
      }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `if (finishId == 3. || finishId == 7.) {
        #include <emissivemap_fragment>
        totalEmissiveRadiance *= vColor.rgb * (finishId == 7. ? 2.5/.56 : 1.);
      } else totalEmissiveRadiance = finishId == 2. ? retro : vec3(0.);`,
        )
        .replace(
          '#include <aomap_fragment>',
          `if (finishId == 0.) {
        #include <aomap_fragment>
      }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `if (finishId == 0.) {
        float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        vec3 worldN=inverseTransformDirection(normal,viewMatrix);
        float horizon=smoothstep(-.68,.54,dot(worldN,normalize(vec3(-.32,.61,-.79))));
        outgoingLight+=edge*(vec3(1.35,.52,.19)*horizon+vec3(.04,.075,.14));
        outgoingLight+=(1.-patrolPart)*aura*(edge*1.45+.09*max(0.,-worldN.y));
      }
      #include <opaque_fragment>`,
        )
  }
  return mat
}
export function runner(
  cop = false,
  id = defaultId,
  submitGhost = null,
  gear = null,
  replay = false,
  patrol = null,
  squad = false,
) {
  const root = new T.Group(),
    hips = new T.Group(),
    body = new T.Group()
  const groups = []
  hips.add(body)
  const packed = (!submitGhost || squad) && !replay
  const suit = packed && !squad ? actorMaterial(cop) : null
  const chrome = cloth(0xdde9ff),
    reflector = cloth(0xe6fbff)
  // Only headgear alters the mesh. Legacy clothing stays in saved profiles.
  const hat = gear?.hat || 0
  const profile = character(id)
  const coat = cloth(cop ? 0x233d73 : profile.coat)
  const lime = new T.MeshBasicMaterial({ color: profile.accent })
  const cap = hat === 1 || (!hat && id === 'kabir'),
    scarfed = id === 'riya',
    hood = id === 'aarav',
    phones = !hat && id === 'zoya',
    festival = id === 'dev'
  const trim = scarfed ? red : lime
  let hoodPiece, head
  function part(parent, geo, mat, x, y, z, w = 1, h = 1, d = 1) {
    // Keep the articulated hierarchy for animation, submit only batched shapes.
    const mesh = new T.Object3D()
    // Omit tiny trim, laces and face details that show through the back
    // of a translucent model. Preserve joint anchors and main silhouettes.
    if (
      submitGhost &&
      !squad &&
      (Math.max(w, h, d) < 0.115 || Math.min(w, h, d) < 0.028) &&
      !(parent === head && hat && Math.max(w, h, d) > 0.08)
    )
      return mesh
    const color = mat.color.clone()
    if (packed) {
      color.r += mat === chrome ? 2 : mat === reflector ? 4 : mat.isMeshBasicMaterial ? 6 : 0
      if (geo === ball) color.r += 8
      if (geo === ball || geo === limb) geo = bodyShape
    }
    let group = groups.find((g) => g.geo === geo)
    if (!group) {
      group = { geo, parts: [] }
      groups.push(group)
    }
    group.parts.push({ mesh, color })
    parent.add(mesh)
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    mesh.castShadow = true
    return mesh
  }
  function joint(parent, x, y, z) {
    const g = new T.Group()
    parent.add(g)
    g.position.set(x, y, z)
    return g
  }
  part(body, ball, dark, 0, 0.02, 0, 0.235, 0.17, 0.164)
  part(body, limb, coat, 0, 0.37, 0, 0.55, 0.365, 0.374)
  part(body, ball, coat, 0, 0.55, 0, 0.324, 0.18, 0.184)
  part(body, ball, dark, 0, 0.105, 0, 0.28, 0.042, 0.193)
  part(body, ball, skin, 0, 0.745, 0, 0.104, 0.17, 0.106)
  const neck = joint(body, 0, 0.736, -0.015)
  head = joint(neck, 0, 0.181, -0.025)
  part(head, ball, skin, 0, 0, 0, 0.169, 0.21, 0.184)
  part(head, ball, hair, 0, 0.054, 0.033, 0.188, 0.198, 0.189)
  for (const side of [-1, 1]) part(head, ball, skin, side * 0.163, -0.02, 0.013, 0.035, 0.052, 0.03)
  part(head, ball, cop ? chrome : trim, 0, 0.047, 0.025, 0.199, 0.045, 0.212)
  if (cop) {
    part(head, ball, dark, 0, 0.13, 0, 0.22, 0.158, 0.238)
    part(head, block, blue, 0, 0.092, 0.228, 0.26, 0.03, 0.02)
    part(body, block, dark, 0, 0.45, 0.16, 0.425, 0.35, 0.09)
    for (const s of [-1, 1]) {
      part(body, block, reflector, s * 0.101, 0.492, 0.211, 0.193, 0.048, 0.012).rotation.z = s * 0.3
      part(body, block, reflector, s * 0.222, 0.48, 0.124, 0.041, 0.35, 0.053).rotation.z = -s * 0.21
    }
    part(body, block, reflector, 0, 0.333, 0.217, 0.38, 0.036, 0.015)
    part(head, ball, coat, 0, 0.159, 0.06, 0.194, 0.114, 0.188)
    part(body, block, red, -0.13, 0.61, 0.218, 0.11, 0.04, 0.03)
    part(body, block, blue, 0.13, 0.61, 0.218, 0.11, 0.04, 0.03)
  } else {
    // Front-facing sculpt and eye line for the rotating wardrobe preview.
    for (let s of [-1, 1]) {
      part(head, ball, dark, 0.064 * s, -0.016, -0.168, 0.017, 0.022, 0.012)
      part(head, block, hair, 0.064 * s, 0.024, -0.175, 0.063, 0.012, 0.014).rotation.z = 0.1 * s
      part(head, ball, white, 0.064 * s, -0.009, -0.18, 0.006, 0.006, 0.004)
    }
    part(head, ball, skin, 0, -0.046, -0.176, 0.024, 0.028, 0.022)
    part(head, ball, dark, 0, -0.099, -0.159, 0.044, 0.009, 0.008)
    part(body, block, dark, 0, 0.405, -0.185, 0.014, 0.416, 0.016)
    for (let s of [-1, 1]) {
      part(body, block, white, s * 0.061, 0.546, -0.185, 0.012, 0.161, 0.017).rotation.z = -s * 0.12
      part(body, block, dark, s * 0.124, 0.265, -0.166, 0.114, 0.018, 0.019).rotation.set(
        0,
        -s * 0.33,
        s * 0.48,
      )
    }
    // Enamel kite crest and contrasting collar lining.
    part(body, block, dark, -0.14, 0.532, -0.16, 0.082, 0.082, 0.015).rotation.set(0, 0.36, Math.PI / 4)
    part(body, block, trim, -0.144, 0.532, -0.17, 0.057, 0.057, 0.012).rotation.set(0, 0.36, Math.PI / 4)
    // Wearables share the existing three instance shapes. Decorations
    // follow the neck and head joints, even through a dive or fall.
    if (hat === 2) {
      const yarn = cloth(0xe31336)
      part(head, ball, yarn, 0, 0.149, 0.025, 0.221, 0.184, 0.224)
      part(head, ball, yarn, 0, 0.08, 0.019, 0.235, 0.074, 0.238)
      part(head, ball, white, 0, 0.341, 0.043, 0.067, 0.069, 0.067)
      part(head, block, white, 0, 0.101, -0.209, 0.084, 0.052, 0.019)
    } else if (hat === 3) {
      const sand = cloth(0xc9975d)
      part(head, limb, sand, 0, 0.182, 0.004, 0.422, 0.161, 0.425)
      part(head, ball, sand, 0, 0.102, 0.008, 0.309, 0.056, 0.302)
      part(head, ball, dark, 0, 0.155, 0, 0.234, 0.04, 0.239)
    } else if (hat === 4) {
      part(head, ball, dark, 0, 0.038, -0.112, 0.226, 0.093, 0.134)
      part(head, ball, blue, 0, 0.027, -0.126, 0.232, 0.052, 0.137)
      for (const s of [-1, 1]) part(head, block, blue, 0.193 * s, 0.042, 0.003, 0.042, 0.037, 0.235)
    } else if (hat === 5) {
      const rose = cloth(0xfe2957)
      for (let i = 0; i < 4; i++)
        part(
          head,
          ball,
          i === 2 ? lime : rose,
          0,
          0.103 + 0.046 * i,
          0.022,
          0.253 - i * 0.009,
          0.094,
          0.238,
        ).rotation.z = i % 2 ? 0.22 : -0.22
      part(head, block, rose, 0.19, 0.014, 0.224, 0.097, 0.41, 0.04).rotation.z = 0.34
      part(head, ball, lime, 0, 0.143, -0.214, 0.043, 0.066, 0.032)
    } else if (hat === 6) {
      for (let i = -5; i <= 5; i++) {
        const a = i * 0.282
        part(
          head,
          block,
          dark,
          0.221 * Math.sin(a),
          0.232 * Math.cos(a),
          0.026,
          0.079,
          0.047,
          0.083,
        ).rotation.z = -a
      }
      for (const s of [-1, 1]) {
        part(head, ball, dark, 0.212 * s, 0, 0.014, 0.079, 0.133, 0.115)
        part(head, ball, blue, 0.248 * s, 0, 0.014, 0.063, 0.114, 0.094)
        part(head, ball, chrome, 0.27 * s, 0, 0.014, 0.057, 0.078, 0.069)
      }
    } else if (hat === 7) {
      const gold = cloth(0xffba0d)
      part(head, ball, gold, 0, 0.139, 0.012, 0.234, 0.103, 0.234)
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4
        part(
          head,
          block,
          gold,
          0.195 * Math.sin(a),
          0.231 + 0.024 * (i % 2),
          0.012 + 0.195 * Math.cos(a),
          0.142,
          0.142,
          0.042,
        ).rotation.set(0, a, 0.785)
        part(
          head,
          ball,
          i % 2 ? red : blue,
          0.201 * Math.sin(a),
          0.34 + 0.024 * (i % 2),
          0.012 + 0.201 * Math.cos(a),
          0.025,
          0.035,
          0.025,
        )
      }
    }
    if (cap) {
      part(head, ball, coat, 0, 0.157, 0.03, 0.218, 0.147, 0.224)
      part(head, ball, dark, 0, 0.091, 0.223, 0.194, 0.023, 0.168)
      part(head, block, white, 0, 0.158, -0.187, 0.078, 0.078, 0.018).rotation.z = 0.785
      for (let y of [0.152, 0.197]) part(body, ball, white, 0, y, 0, 0.262, 0.017, 0.176)
    }
    if (hood && !hat) {
      part(head, ball, trim, 0, 0.061, -0.169, 0.225, 0.025, 0.167)
      part(head, ball, dark, 0, 0.006, -0.141, 0.186, 0.048, 0.058)
      part(body, ball, coat, 0, 0.72, 0.157, 0.253, 0.195, 0.18)
    }
    if (phones || scarfed) {
      if (!hat) {
        part(head, ball, hair, 0, 0.171, 0.204, 0.137, 0.148, 0.148)
        part(head, ball, trim, 0, 0.134, 0.201, 0.126, 0.041, 0.157)
      }
      if (scarfed) {
        part(body, ball, trim, 0, 0.167, 0, 0.283, 0.022, 0.197)
        part(body, block, trim, 0.141, 0.688, -0.145, 0.116, 0.248, 0.035).rotation.z = 0.42
      }
    }
    if (phones)
      for (let s of [-1, 1]) {
        part(body, ball, dark, s * 0.196, 0.712, -0.095, 0.087, 0.116, 0.106)
        part(body, ball, lime, s * 0.221, 0.71, -0.112, 0.075, 0.074, 0.085)
        part(body, ball, dark, s * 0.23, 0.71, -0.137, 0.058, 0.054, 0.066)
      }
    if (festival) {
      part(body, limb, coat, 0, 0.077, 0, 0.548, 0.248, 0.346)
      part(body, ball, lime, 0, -0.068, 0, 0.268, 0.028, 0.185)
      for (let j = 0; j < 12; j++) {
        const a = (Math.PI * j) / 6
        part(
          head,
          block,
          coat,
          0.202 * Math.sin(a),
          0.047,
          0.03 + 0.212 * Math.cos(a),
          0.033,
          0.033,
          0.025,
        ).rotation.set(0, a, 0.785)
      }
      for (let j = 0; j < 5; j++)
        part(body, block, trim, 0, 0.53 - j * 0.058, -0.195, 0.025, 0.025, 0.016).rotation.z = 0.785
    }
    if (!cap && !phones && !hat)
      for (let i = 0; i < 9; i++)
        part(
          head,
          ball,
          hair,
          0.135 * Math.sin(i * 1.4),
          0.18 + 0.025 * Math.sin(i * 4),
          0.12 * Math.cos(i * 1.4),
          0.092,
          scarfed ? 0.078 : festival ? 0.091 : 0.121,
          0.105,
        ).rotation.z = -0.62
    hoodPiece = part(body, ball, coat, 0, 0.634, 0.098, 0.27, 0.126, 0.159)
    part(body, ball, trim, 0, 0.737, 0.04, 0.191, 0.065, 0.178)
    const pack = cloth(0x28263a)
    part(body, limb, pack, 0, 0.365, 0.179, 0.352, 0.219, 0.164)
    part(body, block, lime, 0, 0.383, 0.264, 0.122, 0.122, 0.017).rotation.z = Math.PI * 0.25
    part(body, block, coat, 0, 0.225, 0.25, 0.236, 0.014, 0.02)
    for (let s of [-1, 1]) {
      part(body, block, dark, s * 0.185, 0.407, 0.146, 0.041, 0.385, 0.046).rotation.z = -s * 0.19
      part(body, block, chrome, s * 0.168, 0.276, 0.193, 0.042, 0.05, 0.018)
      part(body, block, pack, s * 0.129, 0.341, 0.233, 0.021, 0.162, 0.02)
      part(body, limb, hair, s * 0.112, 0.01, 0.171, 0.078, 0.11, 0.066).rotation.z = -s * 0.21
    }
  }
  const scarf = joint(body, 0, 0.74, 0.16)
  if (!cop && (scarfed || festival)) {
    part(scarf, block, trim, 0, 0, 0.295, 0.112, 0.022, 0.59)
    part(scarf, block, trim, 0.11, 0.026, 0.21, 0.09, 0.022, 0.43).rotation.y = 0.34
  }
  const legs = []
  for (const side of [-1, 1]) {
    const leg = joint(hips, (cop ? 0.121 : 0.105) * side, 0, 0)
    part(leg, limb, dark, 0, -0.22, 0, 0.229, 0.29, 0.245)
    part(leg, block, coat, 0.106 * side, -0.21, 0, 0.017, 0.22, 0.064)
    if (cop) {
      part(leg, block, dark, side * 0.102, -0.18, 0.015, 0.057, 0.19, 0.174)
      part(leg, block, coat, side * 0.124, -0.145, 0.015, 0.024, 0.06, 0.177)
    }
    const knee = joint(leg, 0, -0.438, 0)
    part(knee, limb, dark, 0, -0.191, 0, 0.174, 0.258, 0.174)
    part(knee, limb, white, 0, -0.385, 0, 0.138, 0.09, 0.135)
    if (cop) {
      part(knee, ball, coat, 0, -0.045, -0.06, 0.107, 0.134, 0.069)
      part(knee, block, dark, 0, -0.155, 0.065, 0.115, 0.2, 0.048)
      part(knee, block, side > 0 ? red : blue, 0, -0.166, 0.092, 0.067, 0.018, 0.013)
    } else {
      part(knee, limb, coat, 0, -0.25, 0, 0.17, 0.025, 0.173)
      part(knee, block, trim, side * 0.079, -0.236, 0, 0.014, 0.103, 0.032)
    }
    const shoe = joint(knee, 0, -0.445, -0.031)
    // Heel counter, pull tab, toe bumper and separate skate blade.
    part(shoe, ball, cop ? coat : dark, 0, 0.027, 0.098, 0.099, 0.083, 0.062)
    part(shoe, block, cop ? white : trim, 0, 0.079, 0.148, 0.04, 0.081, 0.019).rotation.x = 0.21
    part(shoe, ball, cop ? dark : coat, 0, -0.014, -0.175, 0.095, 0.052, 0.081)
    if (cop) part(shoe, block, chrome, 0, -0.082, -0.037, 0.049, 0.041, 0.37)
    if (cap) shoe.scale.setScalar(1.16)
    part(shoe, ball, cop ? dark : white, 0, 0.022, -0.041, 0.106, 0.106, 0.195)
    part(shoe, block, cop ? dark : lime, 0, -0.037, -0.044, 0.178, 0.047, 0.34)
    part(shoe, block, dark, 0, -0.063, -0.044, 0.18, 0.012, 0.336)
    part(shoe, block, cop ? blue : trim, 0, 0.045, 0.135, 0.128, 0.035, 0.016)
    if (!cop)
      for (let j = 0; j < 3; j++)
        part(
          shoe,
          block,
          j === 0 ? trim : coat,
          0,
          0.122 - j * 0.009,
          -0.065 - j * 0.032,
          0.124,
          0.012,
          0.014,
        )
    for (let k = 0; k < 5; k++)
      part(shoe, block, white, 0, -0.071, k * 0.059 - 0.16, 0.155, 0.007, 0.015)
    part(knee, limb, coat, 0, -0.327, 0, 0.159, 0.016, 0.155)
    if (cop) {
      const glow = side > 0 ? red : blue
      for (let j = 0; j < 3; j++) {
        part(shoe, wheel, chrome, 0, -0.106, j * 0.12 - 0.15, 1, 0.86, 1).rotation.z = Math.PI / 2
        part(shoe, wheel, glow, 0, -0.106, j * 0.12 - 0.15, 0.66, 1.11, 0.66).rotation.z = Math.PI / 2
      }
    }
    const arm = joint(body, 0.297 * side, 0.565, 0)
    part(arm, limb, !cop && cap ? white : coat, 0, -0.155, 0, 0.18, 0.238, 0.18)
    if (cop) {
      part(arm, ball, dark, side * 0.036, -0.036, 0, 0.114, 0.108, 0.131)
      part(arm, block, reflector, side * 0.132, -0.048, 0.006, 0.021, 0.054, 0.123)
    } else {
      part(arm, limb, trim, 0, -0.12, 0, 0.189, 0.012, 0.191)
      part(arm, limb, coat, 0, -0.167, 0, 0.192, 0.018, 0.191)
    }
    const elbow = joint(arm, 0, -0.319, 0)
    part(
      elbow,
      limb,
      cop || hood || phones || festival ? coat : cap ? white : skin,
      0,
      -0.124,
      0,
      0.125,
      0.174,
      0.125,
    )
    part(elbow, limb, dark, 0, -0.228, 0, 0.134, 0.051, 0.135)
    const hand = joint(elbow, 0, -0.323, -0.019)
    part(hand, ball, cop ? dark : skin, 0, 0, 0, 0.071, 0.101, 0.076)
    if (cop && side < 0) {
      // Hand lamp shares the uniform's packed geometry.
      part(hand, block, dark, 0, -0.055, 0, 0.073, 0.32, 0.083)
      part(hand, block, chrome, 0, -0.204, 0, 0.11, 0.075, 0.11)
      part(hand, block, white, 0, -0.246, 0, 0.091, 0.014, 0.09)
    }
    part(arm, limb, dark, 0, -0.256, 0, 0.164, 0.031, 0.164)
    part(arm, limb, cop ? white : coat, 0, -0.292, 0, 0.15, 0.014, 0.15)
    legs.push({ side, leg, knee, shoe, arm, elbow, hand })
  }
  for (const group of groups) {
    if (!submitGhost) {
      // Share opaque and depth draws for matching chase geometry. The cop's
      // wheels and independently rotated intro still use their own batches.
      const peer = patrol?.root.children.find((mesh) => mesh.userData.shape === group.geo)
      const draw = new T.InstancedMesh(group.geo, suit, group.parts.length + (peer?.count || 0))
      draw.count = group.parts.length
      draw.userData.shape = group.geo
      if (peer) {
        group.peer = peer
        const colors = peer.instanceColor.array
        for (let i = 0; i < peer.count; i++) {
          const color = new T.Color().fromArray(colors, i * 3)
          color.g += 2
          draw.setColorAt(i + draw.count, color)
        }
      }
      group.draw = draw
      draw.castShadow = packed && group.geo !== wheel
      if (packed) draw.customDepthMaterial = actorDepth
      draw.frustumCulled = false
      draw.instanceMatrix.setUsage(T.DynamicDrawUsage)
      root.add(draw)
    }
    for (let i = 0; i < group.parts.length; i++) {
      const { mesh, color } = group.parts[i]
      if (submitGhost) group.parts[i].light = 0.3 * color.r + 0.5 * color.g + 0.2 * color.b
      else group.draw.setColorAt(i, color)
      // Joints and hood are animated. Rigid pieces keep their local
      // transforms while inheriting the parent's changing world matrix.
      if (mesh !== hoodPiece) {
        mesh.updateMatrix()
        mesh.matrixAutoUpdate = false
      }
    }
  }
  const joints = [hips, body, neck, head, scarf]
  for (const l of legs) joints.push(l.leg, l.knee, l.shoe, l.arm, l.elbow, l.hand)
  const previous = joints.map((j) => j.quaternion.clone())
  const aim = new T.Vector3(),
    down = new T.Vector3(0, -1, 0),
    aimQ = new T.Quaternion(),
    inverse = new T.Quaternion()
  let posed = false
  return {
    root,
    suit,
    legs,
    neck,
    profile,
    joinPatrol(origin) {
      const pos = patrol.root.position
      for (const group of groups) {
        const { draw, peer } = group
        if (!peer || peer.geometry !== draw.geometry) continue
        const data = draw.instanceMatrix.array
        const offset = draw.count * 16
        data.set(peer.instanceMatrix.array, offset)
        draw.count += peer.count
        for (let j = offset; j < draw.count * 16; j += 16) {
          data[j + 12] += pos.x - origin.x
          data[j + 13] += pos.y - origin.y
          data[j + 14] += pos.z - origin.z
        }
        peer.visible = false
      }
    },
    pose(phase, bank, jump, slide, motion = null, quality = 2) {
      const shot = motion?.shot,
        idle = motion?.idle ? 1 : shot ? 1 - shot.run : 0,
        ready = 0,
        recoil = shot?.flinch || 0,
        look = shot?.look || 0,
        reach = motion?.reach || 0,
        breath = motion?.breath ?? phase,
        t = motion?.endTime || 0
      const fall = motion?.captured ? T.MathUtils.smoothstep(t, 0, 0.53) : 0
      const brake = cop ? motion?.skid || 0 : 0
      const grab = cop ? motion?.grab || 0 : 0
      const win = motion?.won ? Math.min(1, t * 3.8) : 0
      const cheer = win * (0.8 + 0.2 * Math.sin(t * 11)) + (motion?.emote || 0)
      const run = (1 - slide) * (1 - ready) * (1 - idle) * (1 - fall) * (1 - win) * (1 - grab)
      const spring = motion?.compression || 0,
        drive = motion?.launch || 0,
        turn = motion?.direction || 0
      const stumble = motion?.stumble || 0,
        glance = motion?.glance || 0
      const dive = motion?.dive ? 1 : 0,
        roll = motion?.roll || 0
      const spin = Math.sin(roll * Math.PI)
      const pace = motion?.pace || 0
      const bob = -0.037 * Math.cos(2 * phase) * run * (1 - jump)
      const twist = (cop ? 0.26 : 0.19) * Math.sin(phase) * run
      const bend = 0.25 * ready + 0.21 * spring + 0.095 * drive + 0.13 * stumble
      hips.position.y =
        (cop ? 0.958 - 0.113 * brake : 0.963) +
        bob -
        bend -
        0.685 * slide -
        0.74 * fall * (1 - slide) -
        0.28 * grab +
        0.19 * spin +
        0.009 * idle * Math.sin(breath) -
        0.072 * recoil +
        0.035 * (shot?.hop || 0)
      hips.position.x =
        idle * 0.023 * Math.sin(breath * 0.64) + (cop ? 0.035 * Math.cos(phase) * run : 0)
      body.scale.y = 1 - 0.068 * recoil + 0.046 * (shot?.hop || 0)
      hips.rotation.set(
        -Math.PI * 2 * roll - 1.43 * fall,
        cop ? 0 : twist + bank * (jump ? 0.96 : 0.63) + 0.49 * slide + 0.15 * fall,
        cop ? 0 : 0.14 * bank - 0.12 * fall,
      )
      body.rotation.set(
        -(cop ? 0.3 + 0.14 * pace - 0.43 * brake : 0.21 + 0.155 * pace) * run -
          0.92 * grab +
          0.245 * recoil -
          0.18 * reach -
          0.44 * ready +
          1.14 * slide -
          0.51 * jump -
          0.46 * spring -
          0.71 * stumble -
          0.66 * dive -
          0.72 * spin +
          0.16 * cheer,
        -2 * twist - 0.89 * look - bank * 0.76 - 0.76 * glance + 0.15 * idle + 0.13 * slide,
        bank * 0.86 + 0.19 * stumble + 0.31 * slide + 0.11 * cheer,
      )
      head.rotation.set(
        (cop ? 0.32 : 0.17 + 0.129 * pace) * run -
          0.94 * slide +
          0.4 * jump +
          0.3 * ready -
          0.26 * stumble +
          0.59 * fall +
          0.29 * grab,
        twist + 0.12 * Math.sin(breath) * idle - 1.24 * look - 0.94 * glance,
        -0.19 * bank,
      )
      neck.rotation.x = -0.19 * recoil
      if (hoodPiece) hoodPiece.position.y = 0.634 + 0.012 * Math.sin(phase * 1.9) * run
      const clothPhase = idle * breath + run * phase
      scarf.rotation.set(
        0.29 * Math.sin(phase * 1.5) * run + 1.25 * (idle + ready + win),
        -0.56 + 0.22 * Math.cos(clothPhase) + bank,
        0.23 * Math.sin(clothPhase * 1.72),
      )
      for (const l of legs) {
        const s = l.side,
          f = -s * Math.sin(phase),
          lead = s > 0
        const cross = bank * s,
          flex = bend * 2.3
        // Contact at phase 0 and pi. Flex peaks after toe-off, before the next knee drive.
        const recovery = Math.max(0, s * Math.sin(phase - 0.94))
        const push = Math.max(0, -f)
        const driveAngle = 0.18 + (0.8 + 0.18 * pace) * f
        const point = cop && !lead ? Math.max(reach, 0.32 * run) : 0
        l.arm.position.y = 0.565 + 0.083 * recoil
        l.hand.rotation.x = -0.15 * run + 0.47 * recoil
        l.leg.rotation.set(
          run * (driveAngle + jump * (1.15 + 0.42 * s - 0.75 * f) + drive * 0.62 * s) +
            0.44 * recoil +
            flex +
            slide * (lead ? 1.59 : 1.08) +
            spin * 0.52 +
            fall * 0.14 +
            grab * (lead ? 1.17 : 0.41),
          slide * s * 0.32 + cross * 0.5,
          s * (-0.018 + 0.091 * idle + 0.1 * win) +
            bank * (0.34 + 0.29 * f) +
            slide * (lead ? 0.025 : -0.64),
        )
        l.knee.rotation.x =
          run * (-0.262 - 1.396 * recovery * recovery - jump * (0.94 - 0.22 * s)) -
          0.78 * recoil -
          2 * flex -
          slide * (lead ? 0.16 : 1.96) -
          fall * (0.33 + 0.16 * s) -
          grab * 1.32 -
          0.73 * spin
        l.arm.rotation.set(
          ((cop ? -0.84 : -1.05) * f - 0.46) * run * (1 - point) +
            1.94 * point +
            1.14 * recoil +
            cross * 1.49 +
            (lead ? 0.47 : -1.07) * ready +
            0.87 * jump +
            slide * (lead ? 0.73 : -0.73) +
            fall * (2.15 + 0.28 * s) +
            grab * 0.68 +
            (lead ? 2.7 * cheer : -0.29 * cheer) -
            0.18 * idle,
          -0.52 * bank - s * 0.26 * Math.max(0, -f) * run,
          s *
            (0.11 +
              0.45 * recoil +
              0.99 * jump +
              0.38 * dive +
              0.25 * cheer +
              0.83 * stumble +
              (lead ? 0.59 : 0.24) * slide) +
            bank * 1.04,
        )
        l.elbow.rotation.x =
          (1.65 - 0.17 * f) * run * (1 - point) +
          0.16 * point +
          0.77 * recoil +
          0.86 * ready -
          0.62 * jump +
          0.62 * idle +
          0.63 * win +
          slide * (lead ? 0.55 : 0.14) +
          spin * 1.45 +
          fall * 0.37 +
          (cop && !lead ? 1.6 * grab : 0)
        l.shoe.rotation.x = cop
          ? -(l.leg.rotation.x + l.knee.rotation.x)
          : (-0.44 * push + 0.22 * recovery) * run - 0.33 * jump + flex - 0.51 * slide
      }
      if (motion?.victory != null)
        victoryPose(motion.victory, motion.elapsed, hips, body, head, legs, scarf)
      // A 100 ms settling window. Keep full stride amplitude between transitions.
      const weight = motion?.dt && posed && !motion.resetPose ? 1 - Math.exp(-motion.dt * 35) : 1
      for (let j = 0; j < joints.length; j++) {
        const q = joints[j].quaternion
        if (weight < 1) q.slerp(previous[j], 1 - weight)
        previous[j].copy(q)
      }
      // Solve thigh and calf from a ground-space ankle target during
      // stance. A metre of forward travel moves the planted shoe back
      // one metre. Blend to the recovery arc after the toe rolls off.
      if (cop) {
        // Solve in the travel plane. The wheels sit .166 m below the
        // ankle, and the ankle joint is .031 m behind the shin axis.
        const shin = Math.hypot(0.445, 0.031),
          offset = Math.atan2(0.031, 0.445)
        const plant = Math.max(brake, grab, idle)
        for (const l of legs) {
          const angle = phase - (l.side > 0 ? 0 : Math.PI)
          const swing = Math.sin(angle)
          const travel = Math.atan2(swing, Math.cos(angle)) / strideRadians
          const excursion = 0.22 + 0.19 * Math.tanh((Math.abs(travel) - 0.22) / 0.19)
          const sweep = 1 - T.MathUtils.smoothstep(Math.PI - Math.abs(travel) * strideRadians, 0, 0.84)
          const back = Math.abs(travel) <= 0.22 ? travel : Math.sign(swing) * excursion * (1 - sweep)
          const lift =
            0.39 *
            (0.5 - 0.5 * Math.cos(angle)) *
            (1 + 0.53 * swing) *
            T.MathUtils.smoothstep(Math.abs(travel), 0.22, 0.81)
          const z = T.MathUtils.lerp(back, -l.side * 0.285, plant)
          const y = hips.position.y - 0.166 - lift * (1 - plant)
          const knee = -Math.acos(
            T.MathUtils.clamp((y * y + z * z - 0.438 ** 2 - shin ** 2) / (2 * 0.438 * shin), -1, 1),
          )
          const thigh =
            Math.atan2(-z, y) - Math.atan2(shin * Math.sin(knee), 0.438 + shin * Math.cos(knee))
          l.leg.rotation.set(thigh, 0, 0)
          l.knee.rotation.x = knee - offset
          l.shoe.rotation.x = -thigh - l.knee.rotation.x - lift * 0.83 * (1 - plant)
        }
      } else if (run > 0.5 && !motion?.airborne && Math.abs(bank) < 0.06) {
        for (const l of legs) {
          const angle = phase - (l.side > 0 ? 0 : Math.PI)
          const z = Math.atan2(Math.sin(angle), Math.cos(angle)) / strideRadians
          const contact = (1 - T.MathUtils.smoothstep(Math.abs(z), 0.19, 0.56)) * run
          if (!contact) continue
          const y = hips.position.y - 0.079,
            zLocal = z + 0.031 + Math.sin(hips.rotation.y) * l.leg.position.x
          const bend = -Math.acos(
            T.MathUtils.clamp(
              (y * y + zLocal * zLocal - 0.438 ** 2 - 0.445 ** 2) / (2 * 0.438 * 0.445),
              -1,
              1,
            ),
          )
          const thigh =
            Math.atan2(-zLocal, y) - Math.atan2(0.445 * Math.sin(bend), 0.438 + 0.445 * Math.cos(bend))
          l.leg.rotation.x = T.MathUtils.lerp(l.leg.rotation.x, thigh, contact)
          l.knee.rotation.x = T.MathUtils.lerp(l.knee.rotation.x, bend, contact)
          l.shoe.rotation.x = T.MathUtils.lerp(
            l.shoe.rotation.x,
            -thigh - bend - 0.58 * T.MathUtils.smoothstep(z, 0.16, 0.43),
            contact,
          )
        }
      }
      posed = true
      hips.updateMatrixWorld(true)
      if (grab > 0 && motion.collar) {
        // Reach the actual animated collar in the guard's local space.
        const l = legs[motion.grabSide]
        inverse.setFromRotationMatrix(body.matrixWorld).invert()
        aim.setFromMatrixPosition(l.arm.matrixWorld).sub(motion.collar).negate().applyQuaternion(inverse)
        const reach = Math.min(0.642, aim.length())
        const angle = Math.acos(
          T.MathUtils.clamp((reach * reach - 0.319 ** 2 - 0.323 ** 2) / (2 * 0.319 * 0.323), -1, 1),
        )
        aimQ.setFromUnitVectors(down.set(0, -1, 0), aim.normalize())
        l.arm.quaternion.slerp(aimQ, grab)
        l.arm.rotateX(-0.5 * angle * grab)
        l.elbow.rotation.x = T.MathUtils.lerp(l.elbow.rotation.x, angle, grab)
        l.arm.updateMatrixWorld(true)
      }
      for (const group of groups) {
        const low = quality === 0 || (cop && quality === 1)
        const geometry =
          low && group.geo === bodyShape
            ? lightBodyShape
            : low && group.geo === ball
              ? lightBall
              : low && group.geo === limb
                ? lightLimb
                : group.geo === block && quality < 2 && !motion?.idle
                  ? compactBlock
                  : group.geo
        if (submitGhost) {
          submitGhost(geometry, group.parts, root.position)
          continue
        }
        group.draw.visible = true
        group.draw.count = group.parts.length
        group.draw.geometry = geometry
        for (let i = 0; i < group.parts.length; i++)
          group.draw.setMatrixAt(i, group.parts[i].mesh.matrixWorld)
        group.draw.instanceMatrix.needsUpdate = true
      }
    },
  }
}

export function wardrobe(patrol) {
  const root = new T.Group(),
    models = new Map()
  let active
  function select(id, gear) {
    const actual = character(id).id
    if (active?.profile.id === actual && active.hat === (gear?.hat || 0)) return active
    const key = lookKey(actual, gear)
    if (active) active.root.visible = false
    if (!models.has(key)) {
      if (models.size >= 9) {
        const oldest = models.keys().next().value
        const evicted = models.get(oldest)
        root.remove(evicted.root)
        for (const draw of evicted.root.children) draw.dispose()
        evicted.root.children[0].material.dispose()
        models.delete(oldest)
      }
      const model = runner(false, actual, null, gear, false, patrol)
      model.hat = gear?.hat || 0
      root.add(model.root)
      models.set(key, model)
    }
    active = models.get(key)
    active.root.visible = true
    return active
  }
  return {
    root,
    select,
    get legs() {
      return active.legs
    },
    get profile() {
      return active.profile
    },
  }
}
