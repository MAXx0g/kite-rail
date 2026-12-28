import * as T from './vendor/three.module.min.js'

// Scene, horizontal bright pass, vertical blur and final display transform.
// Keep renderer.info cumulative so the profiler includes shadows and all passes.
export function finish(renderer) {
  const hdr =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float')
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType
  const frame = new T.WebGLRenderTarget(1, 1, { type })
  const ping = new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false })
  const pong = ping.clone()
  const uniforms = {
    source: { value: frame.texture },
    glare: { value: pong.texture },
    pixel: { value: new T.Vector2() },
    stride: { value: new T.Vector2() },
    threshold: { value: hdr ? 1.96 : 0.91 },
    night: { value: 0 },
    velocity: { value: 0 },
    strength: { value: 0 },
  }
  const camera = new T.Camera(),
    tri = new T.BufferGeometry()
  tri.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  function pass(shader, display = false) {
    const material = new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: display,
      vertexShader: `varying vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position,1.);}`,
      fragmentShader:
        `varying vec2 v;uniform sampler2D source,glare;
    uniform float night,velocity,threshold,strength;uniform vec2 stride,pixel;\n` + shader,
    })
    const mesh = new T.Mesh(tri, material)
    mesh.frustumCulled = false
    return mesh
  }
  const blur = pass(`
 vec3 tap(float offset){
  vec3 c=texture2D(source,v+offset*stride).rgb;
  float high=dot(c,vec3(.27,.62,.11));
  if(stride.x>0.) c=min(c,vec3(6.))*smoothstep(threshold*.8,threshold*1.6,high);
  return c;
 }
 void main(){
  vec3 c=.227027*tap(0.)+.316216*(tap(-1.384615)+tap(1.384615))+.07027*(tap(-3.23077)+tap(3.23077));
  gl_FragColor=vec4(c,1.);
 }`)
  const composite = pass(
    `
 void main(){
  vec2 r=v*2.-1.;
  vec3 c=texture2D(source,v).rgb;
  vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
  vec3 a=texture2D(source,v-dx).rgb,b=texture2D(source,v+dx).rgb;
  vec3 l=texture2D(source,v-dy).rgb,h=texture2D(source,v+dy).rgb;
  vec3 axis=dot(abs(a-b),vec3(1.))<dot(abs(l-h),vec3(1.))?a+b:l+h;
  float edge=smoothstep(.18,.85,length(a-b)+length(l-h));
  c=mix(c,axis*.5,.22*edge);
  float speed=velocity*smoothstep(.62,1.08,abs(r.x))*smoothstep(.12,.78,1.-v.y);
  if(speed>.001){
   vec2 delta=.009*r*speed;
   c=mix(c,(texture2D(source,v-delta).rgb+texture2D(source,v-2.*delta).rgb)*.5,.54*speed);
  }
  if(strength>0.)c+=texture2D(glare,v).rgb*strength;
  float key=smoothstep(.04,.88,dot(c,vec3(.213,.715,.072)));
  c*=mix(vec3(.95,1.02,1.11),vec3(1.045,1.,.955),key);
  c+=mix(vec3(.002,.003,.008),vec3(.003,.005,.018),night)*(1.-key);
  c*=mix(vec3(1.),vec3(.9,.98,1.12),night*(1.-key));
  c*=1.-.156*smoothstep(.46,2.,dot(r,r));
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
    true,
  )
  renderer.info.autoReset = false
  // Compile against the linear scene target. Compiling for the default
  // framebuffer instead creates an unused set of display-space programs.
  draw.prepare = (scene, view) => {
    renderer.setRenderTarget(frame)
    renderer.compile(scene, view)
    renderer.setRenderTarget(null)
  }
  return draw
  function draw(scene, view, level, night, velocity) {
    const { width: w, height: h } = renderer.domElement
    uniforms.pixel.value.set(1 / w, 1 / h)
    frame.setSize(w, h)
    renderer.info.reset()
    scene.userData.clouds(renderer, view, level, w, h)
    renderer.setRenderTarget(frame)
    renderer.render(scene, view)
    const scale = level === 2 ? 0.5 : 0.375
    if (level) {
      const bw = Math.max(1, Math.round(w * scale)),
        bh = Math.max(1, Math.round(h * scale))
      ping.setSize(bw, bh)
      pong.setSize(bw, bh)
      uniforms.stride.value.set(1 / bw, 0)
      uniforms.source.value = frame.texture
      renderer.setRenderTarget(ping)
      renderer.render(blur, camera)
      uniforms.stride.value.set(0, 1 / bh)
      uniforms.source.value = ping.texture
      renderer.setRenderTarget(pong)
      renderer.render(blur, camera)
    }
    uniforms.source.value = frame.texture
    uniforms.strength.value = level ? (hdr ? 0.087 : 0.098) : 0
    uniforms.night.value = night
    uniforms.velocity.value = level ? velocity : 0
    renderer.setRenderTarget(null)
    renderer.render(composite, camera)
  }
}
