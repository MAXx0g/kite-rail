import * as T from './vendor/three.module.min.js'

// Each instance chooses a contour in the static template. Collapse the
// unused triangles before rasterization, including in the shadow pass.
// Keeping boxes separate prevents a bolt's vertex cost on every rail.
function template(shapes) {
  const vertices = [],
    normals = [],
    faces = [],
    uvs = [],
    ids = [],
    indices = []
  for (const [id, geo] of shapes.entries()) {
    const at = ids.length
    const { position, normal, faceAxis, uv } = geo.attributes
    vertices.push(...position.array)
    normals.push(...normal.array)
    faces.push(...(faceAxis || normal).array)
    uvs.push(...uv.array)
    for (let i = 0; i < position.count; i++) ids.push(id)
    if (geo.index) for (const i of geo.index.array) indices.push(at + i)
    else for (let i = 0; i < position.count; i++) indices.push(at + i)
  }
  const geo = new T.BufferGeometry()
  for (const [key, data, size] of [
    ['position', vertices, 3],
    ['normal', normals, 3],
    ['faceAxis', faces, 3],
    ['uv', uvs, 2],
    ['shapeIndex', ids, 1],
  ])
    geo.setAttribute(key, new T.Float32BufferAttribute(data, size))
  geo.setIndex(indices)
  return geo
}

function shapeShader(shader) {
  shader.vertexShader =
    'attribute float shapeIndex; attribute vec3 partInfo;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      if(abs(shapeIndex-partInfo.x)>.5) transformed=vec3(0.);
    `,
    )
}

// Keep the existing base, normal and ORM textures at their authored
// resolution. Sampler names are constants, including on mobile WebGL 2.
function surfaces(layers) {
  const coat = layers.some((mat) => mat.clearcoat)
  const result = coat ? new T.MeshPhysicalMaterial({ clearcoat: 1 }) : new T.MeshStandardMaterial()
  const base = layers.find((m) => m.normalMap)
  if (base) result.normalMap = base.normalMap
  result.customProgramCacheKey = () => 'rail-surfaces-' + layers.map((m) => m.id).join('-')
  result.onBeforeCompile = (shader) => {
    shapeShader(shader)
    const maps = []
    function tex(map) {
      let index = maps.indexOf(map)
      if (index === -1) {
        index = maps.length
        maps.push(map)
      }
      return 'texture2D(railMap' + index + ',vNormalMapUv)'
    }
    const value = (n) => Number(n).toFixed(5)
    const branches = layers
      .map((m, i) => {
        let body =
          'roughnessFactor=' +
          value(m.roughness ?? 1) +
          ';metalnessFactor=' +
          value(m.metalness ?? 0) +
          ';'
        if (m.map) body += 'diffuseColor*=' + tex(m.map) + ';'
        if (m.roughnessMap)
          body +=
            'vec3 orm=' +
            tex(m.roughnessMap) +
            '.rgb; railAO=orm.r; roughnessFactor*=orm.g; metalnessFactor*=orm.b;'
        if (m.normalMap) body += 'railNormal=' + tex(m.normalMap) + '.xyz*2.-1.;'
        if (m.emissiveMap) {
          const c = m.emissive.clone().multiplyScalar(m.emissiveIntensity)
          body +=
            'totalEmissiveRadiance=vec3(' +
            c.toArray().map(value).join(',') +
            ')*' +
            tex(m.emissiveMap) +
            '.rgb;'
          if (m.emissive.getHex() === 0xffffff) body += 'totalEmissiveRadiance*=vColor.rgb;'
        }
        if (m.clearcoat) body += 'railCoat=' + value(m.clearcoat) + ';'
        if (m.isMeshBasicMaterial) body += 'unlit=1.;'
        return (i ? 'else ' : '') + 'if(railLayer<' + value(i + 0.5) + '){' + body + '}'
      })
      .join('\n')
    const variables = maps
      .map((tex, i) => {
        shader.uniforms['railMap' + i] = { value: tex }
        return 'uniform sampler2D railMap' + i + ';'
      })
      .join('\n')
    shader.vertexShader =
      'attribute vec3 faceAxis; varying float railLayer;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
        railLayer=partInfo.y;
        vec3 span=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vec3 axis=abs(faceAxis);
        vec2 size=vec2(axis.x>.7?span.z:span.x,axis.y>.7?span.z:span.y);
        vec2 tile=partInfo.z==0.?uv:(uv-.5)*size/max(.01,abs(partInfo.z))+.5;
        if(partInfo.z<0.)tile=vec2(tile.y,-tile.x);
        vNormalMapUv=tile;
      `,
      )
    shader.fragmentShader =
      variables +
      '\nvarying float railLayer;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        float railAO=1., roughnessFactor=1., metalnessFactor=0., railCoat=0., unlit=0.;
        vec3 railNormal=vec3(0.,0.,1.);
        ${branches}
      `,
        )
        .replace('#include <roughnessmap_fragment>', '')
        .replace('#include <metalnessmap_fragment>', '')
        .replace('#include <normal_fragment_maps>', base ? 'normal=normalize(tbn*railNormal);' : '')
        .replace(
          '#include <lights_physical_fragment>',
          T.ShaderChunk.lights_physical_fragment.replace(
            'material.clearcoat = clearcoat;',
            'material.clearcoat = railCoat;',
          ),
        )
        .replace(
          '#include <aomap_fragment>',
          `
        reflectedLight.indirectDiffuse*=railAO;
        #ifdef USE_ENVMAP
          reflectedLight.indirectSpecular*=computeSpecularOcclusion(saturate(dot(geometryNormal,geometryViewDir)),railAO,material.roughness);
        #endif
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        if(unlit>.5)outgoingLight=diffuseColor.rgb;
        #include <opaque_fragment>
      `,
        )
  }
  return result
}

export function groupParts(recipes, groups, tiles) {
  for (const pool of groups) {
    if (!pool.layers) continue
    pool.mat = surfaces(pool.layers)
    pool.geo = template(pool.shapes)
  }
  for (const recipe of Object.values(recipes))
    for (const part of recipe) {
      const { b, material, shape } = part
      if (!b.layers) continue
      part.shapeId = b.shapes.indexOf(shape)
      part.layer = b.layers.indexOf(material)
      part.tile = tiles.get(material) || 0
      part.tint.multiply(material.color)
    }
}

export function addPart(groups, material, geometry, category) {
  let b = groups.find((batch) => batch.category === category)
  if (!b) {
    b = { category, geo: geometry, mat: material }
    if (!material.transparent) {
      b.layers = []
      b.shapes = []
    }
    groups.push(b)
  }
  if (b.layers) {
    if (!b.layers.includes(material)) b.layers.push(material)
    if (!b.shapes.includes(geometry)) b.shapes.push(geometry)
  }
  return b
}

export function allocateParts(pool) {
  if (!pool.layers) return
  pool.meta = new T.InstancedBufferAttribute(new Float32Array(pool.capacity * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  pool.geo.setAttribute('partInfo', pool.meta)
  if (pool.category === 'caster') {
    pool.mesh.castShadow = true
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
    depth.onBeforeCompile = shapeShader
    pool.mesh.customDepthMaterial = depth
  }
}
