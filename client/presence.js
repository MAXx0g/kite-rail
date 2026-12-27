import * as T from './vendor/three.module.min.js'

// All power rings and the three ghost pairs of shoe streaks share one draw.
// Each seat contributes at most three instances. Billboard rings remain
// legible through banking while the streaks follow actual foot positions.
const powers = { surge: 0xff6321, spring: 0x64ffb4, magnet: 0xf25cff, shield: 0xffd42f }
const trails = [0, 0xffc328, 0x30edff, 0xff4720, 0xffffff]
export function presence(scene) {
  const geo = new T.PlaneGeometry(1, 1)
  const style = new T.InstancedBufferAttribute(new Float32Array(12 * 2), 2).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('style', style)
  const material = new T.ShaderMaterial({
    uniforms: { clock: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
     attribute vec2 style;
     varying vec2 uvw;
     varying vec3 glow;
     varying vec2 mode;
     void main(){
       uvw=uv; mode=style; glow=instanceColor;
       vec4 pos=instanceMatrix*vec4(position,1.);
       if(style.x<.5){
         vec4 center=modelViewMatrix*instanceMatrix[3];
         center.xy+=position.xy*2.26;
         gl_Position=projectionMatrix*center;
       }else gl_Position=projectionMatrix*modelViewMatrix*pos;
     }`,
    fragmentShader: `
     uniform float clock;
     varying vec2 uvw;
     varying vec3 glow;
     varying vec2 mode;
     void main(){
       vec2 d=2.*uvw-1.;
       vec3 c=glow;
       float fade;
       if(mode.x<.5){
         float r=length(d);
         float edge=abs(r-.87-.018*sin(clock*6.));
         float arc=.55+.45*cos(atan(d.y,d.x)*4.+clock*3.);
         fade=(.07+.27*arc)*exp(-edge*10.)+.7*exp(-edge*95.)*arc;
       }else{
         if(mode.x==4.)c=.51+.48*cos(vec3(0.,2.1,4.2)+uvw.y*6.28-clock*4.);
         if(mode.x==2.)c*=.88+.45*sin(clock*21.-uvw.y*18.);
         fade=.82*(1.-smoothstep(.0,.91,abs(d.x)))*uvw.y;
       }
       gl_FragColor=vec4(c*2.18,fade*mode.y);
     }`,
  })
  const draw = new T.InstancedMesh(geo, material, 12),
    color = new T.Color(),
    pose = new T.Object3D(),
    foot = new T.Vector3()
  draw.frustumCulled = false
  draw.visible = false
  draw.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(draw)
  function stamp(tint, kind, strength) {
    const i = draw.count++
    pose.updateMatrix()
    draw.setMatrixAt(i, pose.matrix)
    draw.setColorAt(i, color.setHex(tint))
    style.setXY(i, kind, strength)
  }
  return {
    begin(time) {
      draw.count = 0
      draw.visible = false
      material.uniforms.clock.value = time
    },
    add(p, pos, rig, opacity = 1) {
      if (p.out) return
      if (powers[p.power]) {
        pose.position.set(pos.x, pos.y + 0.96, pos.z)
        stamp(powers[p.power], 0, opacity)
      }
      const trail = p.power === 'surge' ? 3 : p.power === 'spring' ? 2 : p.gear?.trail
      if (!rig || !trail) return
      pose.rotation.x = -Math.PI / 2
      pose.scale.set(0.17, 1.56, 1)
      for (let i = 0; i < 2; i++) {
        foot.setFromMatrixPosition(rig.legs[i].shoe.matrixWorld).add(pos)
        pose.position.set(foot.x, Math.max(pos.y + 0.03, foot.y - 0.04), foot.z + 0.79)
        stamp(trails[trail], trail, opacity)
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
