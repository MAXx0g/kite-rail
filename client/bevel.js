import * as T from './vendor/three.module.min.js'
export function bevel() {
  const geo = new T.BoxGeometry(1, 1, 1, 3, 3, 3)
  const p = geo.attributes.position,
    n = geo.attributes.normal,
    uv = geo.attributes.uv
  const v = new T.Vector3(),
    core = new T.Vector3()
  geo.setAttribute('faceAxis', n.clone())
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i),
      t = uv.getY(i)
    uv.setXY(
      i,
      u > 0.2 && u < 0.4 ? 0.036 : u > 0.6 && u < 0.8 ? 0.964 : u,
      t > 0.2 && t < 0.4 ? 0.036 : t > 0.6 && t < 0.8 ? 0.964 : t,
    )
    v.fromBufferAttribute(p, i).multiplyScalar(2.784).clampScalar(-0.5, 0.5)
    core.copy(v).clampScalar(-0.464, 0.464)
    v.sub(core)
    if (v.lengthSq() === 0) continue
    v.normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    core.addScaledVector(v, 0.036)
    p.setXYZ(i, core.x, core.y, core.z)
  }
  return geo
}
