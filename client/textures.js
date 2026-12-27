import * as T from './vendor/three.module.min.js'
import { random } from './course.js'

export function paint(w, h, draw, color = true) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const map = new T.CanvasTexture(c)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 2
  if (color) map.colorSpace = T.SRGBColorSpace
  return map
}
// BoxGeometry UVs are normalized per face. Convert them to metres BEFORE
// the individual texture transforms, including for nonuniform instance scales.
export function metricUV(mat, tile) {
  mat.defaultAttributeValues = { faceAxis: [0, 0, 0] }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tileSize = { value: tile }
    shader.vertexShader =
      'uniform float tileSize; attribute vec3 faceAxis;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #ifdef USE_INSTANCING
        vec3 span=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vec3 face=abs(dot(faceAxis,faceAxis)>.5?faceAxis:normal);
        vec2 metres=vec2(face.x>.7?span.z:span.x,face.y>.7?span.z:span.y);
        vec2 tiled=(uv-.5)*metres/tileSize+.5;
        #define uv tiled
      #endif
      #include <uv_vertex>
      #undef uv
    `,
      )
  }
  mat.customProgramCacheKey = () => 'metric'
  return mat
}
let lensMap
export function luminous(color, power = 2) {
  lensMap ??= paint(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 5, 32, 32, 42)
    g.addColorStop(0, 'white')
    g.addColorStop(0.72, '#dedede')
    g.addColorStop(1, '#888')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
    c.fillStyle = '#0001'
    for (let i = 0; i < 64; i += 4) c.fillRect(i, 0, 1, 64)
  })
  const mat = new T.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveMap: lensMap,
    emissiveIntensity: power,
    metalness: 0.23,
    roughness: 0.16,
  })
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
    #include <emissivemap_fragment>
    #ifdef USE_COLOR
      totalEmissiveRadiance*=vColor.rgb;
    #endif
   `,
    )
  }
  return mat
}
export function materials() {
  const rng = random(7823)
  const result = {}
  const specs = {
    timber: ['#52382e', 0.74, 0.06],
    steel: ['#d6ced0', 0.18, 0.92],
    rust: ['#623525', 0.71, 0.54],
    gravel: ['#484349', 0.9, 0],
    deck: ['#79777a', 0.67, 0.1],
    truss: ['#42475b', 0.53, 0.69],
    crate: ['#cb5121', 0.75, 0.32],
    beam: ['#ffb313', 0.45, 0.6],
    wall: ['#ede6dc', 0.3, 0.44],
    water: ['#4a527a', 0.22, 0.65],
  }
  for (const [name, [base, rough, metalness]] of Object.entries(specs)) {
    const w = name === 'gravel' ? 1024 : 512,
      h = w
    const map = paint(w, h, (c) => {
      const rect = (color, ...args) => {
        c.fillStyle = color
        c.fillRect(...args)
      }
      rect(base, 0, 0, w, h)
      if (name === 'timber' || name === 'steel' || name === 'rust' || name === 'crate') {
        const wood = name === 'timber' || name === 'crate'
        for (let i = 0; i < 1500; i++) {
          const x = rng() * w,
            y = rng() * h
          c.beginPath()
          c.moveTo(x, y)
          c.quadraticCurveTo(x + 120, y + (wood ? 18 : 1) * rng(), x + 400 * rng(), y)
          c.strokeStyle = rng() < 0.5 ? '#160a082b' : '#fff4d520'
          c.stroke()
        }
        if (wood) {
          for (let x of [95, 417]) {
            const stain = c.createLinearGradient(x - 64, 0, x + 64, 0)
            stain.addColorStop(0, '#210e0c00')
            stain.addColorStop(0.5, '#110808c8')
            stain.addColorStop(1, '#210e0c00')
            rect(stain, x - 64, 0, 128, h)
          }
          for (let i = 0; i < 38; i++) {
            const x = i % 2 ? w : 0,
              sign = x ? -1 : 1,
              y = rng() * h
            c.beginPath()
            c.moveTo(x, y)
            c.lineTo(x + sign * 34, y + 3)
            c.lineTo(x + sign * (50 + rng() * 150), y + 13 * rng())
            c.lineTo(x + sign * 28, y + 7)
            c.lineTo(x, y + 8)
            c.fillStyle = '#150d0ba0'
            c.fill()
          }
        } else if (name === 'rust')
          for (let i = 0; i < 680; i++)
            rect('#97472165', rng() * w, rng() ** 5 * h, 20 * rng(), 4 * rng())
      }
      if (name === 'gravel') {
        for (let i = 0; i < 24800; i++) {
          const x = rng() * w,
            y = rng() * h,
            s = (3 + rng() * 13) * (i > 19500 ? 0.49 : 1),
            v = 39 + Math.floor(rng() * 86)
          c.beginPath()
          for (let j = 0; j < 5; j++) {
            const a = j * 1.257,
              sr = s * (0.55 + rng() * 0.5)
            c.lineTo(x + sr * Math.cos(a), y + sr * Math.sin(a))
          }
          c.closePath()
          c.fillStyle = 'rgb(' + v + ',' + (v - 6) + ',' + (v - 9) + ')'
          c.fill()
          c.strokeStyle = '#221918aa'
          c.stroke()
        }
        for (const lane of [0.18, 0.5, 0.82]) {
          for (let x of [lane - 0.096, lane, lane + 0.096]) {
            const shade = c.createLinearGradient((x - 0.05) * w, 0, (x + 0.05) * w, 0)
            shade.addColorStop(0, '#140e1000')
            shade.addColorStop(0.5, x === lane ? '#17142471' : '#0f0a11cc')
            shade.addColorStop(1, '#140e1000')
            rect(shade, (x - 0.05) * w, 0, 0.1 * w, h)
          }
          for (let i = 0; i < 42; i++) {
            c.beginPath()
            c.ellipse(
              (lane + 0.048 * (rng() - 0.5)) * w,
              rng() * h,
              5 + rng() * 19,
              14 + rng() * 44,
              0,
              0,
              7,
            )
            c.fillStyle = '#0c0c1735'
            c.fill()
          }
        }
      }
      if (name === 'deck' || name === 'truss') {
        rect('#170e18', 0, 0, 8, h)
        rect('#ffffff80', 8, 0, 3, h)
        if (name === 'deck') {
          for (let y = 0; y < h; y += 128) {
            rect('#1a171cda', 0, y, w, 3)
            rect('#e0ced795', 0, y + 3, w, 1)
          }
          for (let i = 0; i < 150; i++) rect('#1c252a17', rng() * w, rng() * h, rng() * 140, rng() * 48)
        } else
          for (let y of [24, 488]) {
            rect('#19162299', 0, y - 12, w, 5)
            for (let x = 35; x < w; x += 90) {
              c.fillStyle = '#211925'
              c.beginPath()
              c.arc(x, y, 11, 0, 7)
              c.fill()
              c.fillStyle = '#928371'
              c.beginPath()
              c.arc(x, y - 2, 8, 0, 7)
              c.fill()
            }
          }
      }
      if (name === 'wall' || name === 'beam') {
        c.transform(1, 0, -0.5, 1, 0, 0)
        for (let i = 0; i < 900; i += 128) rect(name === 'wall' ? '#ed1a25' : '#15131b', i, 0, 64, h)
        c.resetTransform()
      }
      if (name === 'water') {
        for (let i = 0; i < 4200; i++) {
          const x = rng() * w,
            y = rng() * h
          c.strokeStyle = '#ffbf8b49'
          c.beginPath()
          c.moveTo(x, y)
          c.quadraticCurveTo(x + 12, y + 5, x + 55 * rng(), y)
          c.stroke()
        }
      }
      for (let i = 0; i < 8300; i++)
        rect(i % 2 ? '#140f183d' : '#fff3dc33', rng() * w, rng() * h, 1 + rng() * 5, 1 + rng() * 2)
    })
    const src = map.image.getContext('2d').getImageData(0, 0, w, h).data
    const heights = new Float32Array(w * h)
    for (let i = 0; i < heights.length; i++)
      heights[i] = (src[4 * i] + src[4 * i + 1] + src[4 * i + 2]) / 765
    // One linear texture holds cavity occlusion (R) roughness (G) and exposed metal (B).
    const roughnessMap = paint(
      w,
      h,
      (c) => {
        const data = c.createImageData(w, h)
        for (let i = 0; i < heights.length; i++) {
          const edge = i % w < 4 || i % w >= w - 4 || i < 4 * w || i >= w * (h - 4)
          const cavity = edge
            ? 0
            : Math.max(
                0,
                (heights[i - 4] + heights[i + 4] + heights[i - 4 * w] + heights[i + 4 * w]) * 0.25 -
                  heights[i],
              )
          data.data[i * 4] = 255 * (1 - Math.min(0.7, cavity * 1.85))
          const wet = name === 'deck' || name === 'gravel'
          data.data[i * 4 + 1] =
            rough * 255 + (rng() - 0.5) * 18 + (wet ? Math.min(0, heights[i] - 0.37) * 275 : 0)
          data.data[i * 4 + 2] = 255 * (0.82 + 0.18 * heights[i] - 0.35 * cavity)
          data.data[i * 4 + 3] = 255
        }
        c.putImageData(data, 0, 0)
      },
      false,
    )
    const normalMap = paint(
      w,
      h,
      (c) => {
        const data = c.createImageData(w, h)
        for (let i = 0; i < heights.length; i++) {
          const x = heights[i] - heights[(i + 1) % heights.length],
            y = heights[i] - heights[(i + w) % heights.length]
          const amount =
            name === 'gravel' ? 0.49 : name === 'water' ? 0.24 : name === 'timber' ? 0.62 : 1.8
          const l = 127 / Math.sqrt(x * x + y * y + amount * amount)
          data.data[i * 4] = 128 + x * l
          data.data[i * 4 + 1] = 128 - y * l
          data.data[i * 4 + 2] = 128 + amount * l
          data.data[i * 4 + 3] = 255
        }
        c.putImageData(data, 0, 0)
      },
      false,
    )
    if (name === 'steel')
      for (const tex of [map, normalMap, roughnessMap]) {
        tex.rotation = Math.PI / 2
        tex.repeat.set(1, 1)
      }
    result[name] = new T.MeshStandardMaterial({
      map,
      normalMap,
      roughnessMap,
      metalnessMap: roughnessMap,
      aoMap: roughnessMap,
      roughness: 1,
      metalness,
    })
  }
  for (const [name, scale] of Object.entries({
    steel: 1.8,
    timber: 2.28,
    deck: 4,
    truss: 2.5,
    rust: 2,
    crate: 2.04,
    beam: 2.4,
    wall: 2.26,
    gravel: 7.5,
  }))
    metricUV(result[name], scale)
  return result
}
