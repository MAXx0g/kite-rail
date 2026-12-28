import { cityBand } from './skyline.js'
import * as T from './vendor/three.module.min.js'

// Radiance stays linear and unclipped until after PMREM convolution.
export function environment(renderer, scene) {
  const width = 512,
    height = 256,
    pixels = new Uint16Array(width * height * 4)
  const half = T.DataUtils.toHalfFloat
  for (let y = 0; y < height; y++) {
    const lat = ((y + 0.5) / height - 0.5) * Math.PI,
      h = Math.sin(lat),
      sky = Math.max(0, h)
    const horizon = Math.exp(-Math.abs(h) * 7),
      above = h >= 0
    for (let x = 0; x < width; x++) {
      const a = ((x + 0.5) / width - 0.5) * 2 * Math.PI + Math.PI / 2 + 0.035
      const r = 2 - 2 * Math.cos(a),
        glare = Math.exp(-r * 2.5) * horizon
      const solar = 32 * Math.exp(-420 * (r + (h - 0.067) ** 2)) + 2.7 * glare
      const bounce = h < 0 ? 0.14 * Math.exp(-r * 6) : 0
      const i = 4 * (y * width + x)
      pixels[i] = half((above ? 0.096 : 0.13) + 0.63 * horizon + solar + bounce)
      pixels[i + 1] = half((above ? 0.13 : 0.205) + 0.285 * horizon + solar * 0.48 + bounce * 0.66)
      pixels[i + 2] = half((above ? 0.37 : 0.28) + 0.08 * sky + 0.14 * horizon + solar * 0.115)
      pixels[i + 3] = half(1)
    }
  }
  const hdr = new T.DataTexture(pixels, width, height, T.RGBAFormat, T.HalfFloatType)
  hdr.mapping = T.EquirectangularReflectionMapping
  hdr.colorSpace = T.LinearSRGBColorSpace
  hdr.needsUpdate = true
  const bake = new T.PMREMGenerator(renderer)
  const env = bake.fromEquirectangular(hdr)
  scene.environment = env.texture
  scene.environmentIntensity = 1.05
  bake.dispose()
  hdr.dispose()
}

// All colours in the shared panorama are authored in display space. Reflection
// and absorption are mixed in linear light in the water pass.
const panorama = `
uniform sampler2D midCity,farCity,field;
uniform float time,travel,detail,night;
const vec3 sunDir=vec3(-.0349,.067,-.99714);
float noise(vec2 p){return texture2D(field,(p+.5)/256.).r;}
float cloudField(vec2 p){
  float f=0.,weight=.53;
  for(int i=0;i<6;i++){
    if(float(i)>2.+detail*1.5)break;
    f+=weight*noise(p);p=mat2(1.91,.74,-.74,1.91)*p+17.31;weight*=.49;
  }
  return f;
}
// Advect the cloud base and shear the upper layers in a second direction.
vec4 cloudBank(vec3 ray,float mu,float radius){
  if(ray.y<.012)return vec4(0.);
  vec2 slope=ray.xz/(.17+ray.y)*vec2(4.35,6.45);
  vec2 wind=vec2(time*.032,0.);
  float forwardPhase=.32/pow(max(.02,1.46-1.356*mu),1.5);
  vec3 hot=mix(vec3(.95,.38,.32),vec3(1.,.74,.31),exp(-4.*radius));
  vec3 cold=mix(vec3(.18,.16,.30),vec3(.43,.28,.39),exp(-3.8*ray.y));
  float fade=smoothstep(.014,.136,ray.y);
  if(detail<.5){
    vec2 p=slope+wind;
    float f=noise(p)*.67+noise(p*2.1)*.33;
    float a=smoothstep(.43,.73,f)*fade;
    return vec4(mix(hot,cold,smoothstep(.45,.76,f))*a,a);
  }
  int steps=detail>1.5?12:6;
  float ds=1./float(steps);
  vec4 acc=vec4(0.);
  float cover=noise(slope*.43+wind*.4);
  for(int i=0;i<12;i++){
    if(i>=steps||acc.a>.986)break;
    float y=(float(i)+.5)*ds;
    vec2 p=slope*(.94+.12*y)+wind+vec2(.36*y,.87*cover);
    float f=.54*noise(p)+.27*noise(p*2.13+vec2(-y,y))+.13*noise(p*4.78+y*1.63)+.06*cover;
    float mass=max(0.,f-.425-.34*(y-.44)*(y-.44));
    float opacity=1.-exp(-ds*mass*16.);
    float warm=(1.-smoothstep(.015,.295,mass+.12*y))*.86+.014*forwardPhase;
    vec3 light=mix(cold,hot,clamp(warm,0.,1.))+vec3(.018,.01,.002)*forwardPhase*exp(-9.*mass);
    acc+=vec4(light,1.)*((1.-acc.a)*opacity);
  }
  return acc*fade;
}
vec3 dusk(vec3 d){
  float h=max(0.,d.y),mu=clamp(dot(d,sunDir),-1.,1.);
  float rayleigh=.75*(1.+mu*mu);
  float g=.836;
  float mie=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);
  vec3 zenith=vec3(10.,18.,36.)/255.;
  vec3 mauve=vec3(53.,43.,74.)/255.;
  vec3 apricot=vec3(232.,122.,62.)/255.;
  vec3 gold=vec3(255.,208.,138.)/255.;
  vec3 c=mix(mauve,zenith,smoothstep(.31,.9,h));
  c=mix(c,vec3(.71,.31,.345),1.-smoothstep(.08,.38,h));
  c=mix(c,apricot,1.-smoothstep(.04,.19,h));
  c=mix(c,gold,1.-smoothstep(.003,.083,h));
  c+=vec3(.018,.021,.065)*rayleigh*exp(-6.*h);
  c+=vec3(.009,.0052,.0018)*mie;
  return c;
}
vec3 city(vec3 d,vec3 c,float blur){
  if(d.y>.43)return c;
  float u=atan(d.x,-d.z)/2.48+.5;
  float v=.091+d.y*2.26;
  float radial=length(d-sunDir);
  float haze=exp(-max(0.,d.y)*7.);
  vec3 fog=mix(vec3(.64,.369,.432),vec3(1.,.617,.344),haze);
  fog=mix(fog,vec3(.175,.14,.32),night);
  vec3 light=vec3(1.,.49,.117)*exp(-radial*10.)*(1.-night);
  float path=travel*.00083-cameraPosition.x*.0027;
  vec2 uv=vec2(u+.004*sin(path)+cameraPosition.x*.0018,v);
  if(detail>.5){
    vec4 farBand=texture2D(farCity,uv,blur);
    vec3 back=pow(farBand.rgb,vec3(.4545));
    c=mix(c,mix(back,fog,.35+.27*haze)+light*.33,farBand.a);
  }
  vec2 nearUV=vec2(u+.007*sin(path*1.87)+cameraPosition.x*.0038,v);
  vec4 front=texture2D(midCity,nearUV,blur);
  vec3 wall=pow(front.rgb,vec3(.4545));
  wall=mix(wall,fog,.09+.29*haze)+light*.2;
  return mix(c,wall,front.a);
}
`
export function atmosphere(scene, normal) {
  // A small tile of uncorrelated samples lets the texture unit interpolate FBM.
  const bytes = new Uint8Array(256 * 256)
  let seed = 545
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    bytes[i] = seed >>> 24
  }
  const noise = new T.DataTexture(bytes, 256, 256, T.RedFormat)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.minFilter = noise.magFilter = T.LinearFilter
  noise.needsUpdate = true
  const clock = { value: 0 },
    travel = { value: 0 },
    detail = { value: 1 }
  const uniforms = {
    night: { value: 0 },
    time: clock,
    travel,
    detail,
    field: { value: noise },
    midCity: { value: cityBand(false) },
    farCity: { value: cityBand(true) },
  }
  const dome = new T.SphereGeometry(285, 36, 20)
  const vertex = 'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}'
  // Cache only the expensive twelve-step volume. Reproject the last bank
  // with world-space direction, keeping sun, city and shafts full-res.
  const bank = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const projection = new T.Matrix4()
  const volume = new T.Mesh(dome, new T.ShaderMaterial({
    uniforms, side: T.BackSide, depthTest: false, depthWrite: false,
    vertexShader: vertex,
    fragmentShader: panorama + `
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        gl_FragColor=cloudBank(d,clamp(dot(d,sunDir),-1.,1.),length(d-sunDir));
      }`,
  }))
  volume.frustumCulled = false
  const cached = { value: false }
  let reuse = false
  scene.userData.clouds = (renderer, view, level, width, height) => {
    const w = Math.max(1, Math.round(width / 2)), h = Math.max(1, Math.round(height / 2))
    if (level !== 2 || (reuse && bank.width === w && bank.height === h)) {
      reuse = false
      return
    }
    bank.setSize(w, h)
    view.updateMatrixWorld()
    projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse)
    renderer.setRenderTarget(bank)
    renderer.render(volume, view)
    cached.value = reuse = true
  }
  const sky = new T.Mesh(
    dome,
    new T.ShaderMaterial({
      uniforms: { ...uniforms, cached, bank: { value: bank.texture }, bankProjection: { value: projection } },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: vertex,
      fragmentShader:
        panorama +
        `
    uniform bool cached;
    uniform sampler2D bank;
    uniform mat4 bankProjection;
    varying vec3 ray;
    void main(){
      vec3 d=normalize(ray);
      float r=length(d-sunDir);
      vec3 c=dusk(d);
      float skyHeight=max(.012,d.y);
      vec4 clouds;
      if(detail>1.5 && cached){
        vec4 q=bankProjection*vec4(d,0.);
        clouds=texture2D(bank,.5+.5*q.xy/max(.001,q.w));
      }else clouds=cloudBank(d,clamp(dot(d,sunDir),-1.,1.),r);
      c=c*(1.-clouds.a)+clouds.rgb;
      float a=atan(d.y-sunDir.y,d.x-sunDir.x);
      float shafts=(noise(vec2(a*9.,time*.008))+.36*noise(vec2(a*27.,time*.009)))*exp(-4.2*r);
      c+=vec3(1.,.72,.38)*shafts*.29*smoothstep(.02,.13,d.y)*(1.-clouds.a);
      float veil=.26*noise(vec2(d.x*8.,d.y*210.+time*.011));
      c=mix(c,vec3(1.,.674,.344),veil*exp(-13.*skyHeight));
      c+=vec3(1.,.62,.21)*exp(-22.*r)*.22;
      c=mix(c,vec3(1.,.997,.838)-veil*.105,1.-smoothstep(.022,.024,r));
      c=mix(c,vec3(.065,.074,.205)+c*vec3(.13,.125,.26),night);
      if(night>.25){
        vec2 cell=d.xy*157.;
        float star=smoothstep(.994,1.,noise(floor(cell)))*(1.-smoothstep(.03,.25,length(fract(cell)-.5)));
        c+=star*night*smoothstep(.02,.22,d.y);
      }
      c=city(d,c,0.);
      vec3 radiance=pow(max(c,vec3(0.)),vec3(2.2));
      radiance*=.87+.83*smoothstep(.62,1.1,c.r);
      radiance+=vec3(7.,4.,1.2)*(1.-smoothstep(.021,.024,r))*(1.-night);
      gl_FragColor=vec4(radiance,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    }),
  )
  sky.renderOrder = 3
  scene.add(sky)
  const river = new T.Mesh(
    new T.PlaneGeometry(400, 300),
    new T.ShaderMaterial({
      uniforms: { ...uniforms, normalTex: { value: normal } },
      vertexShader: `varying vec3 world;void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
      fragmentShader:
        panorama +
        `
    varying vec3 world;uniform sampler2D normalTex;
    void main(){
      vec2 p=world.xz-vec2(0.,travel);
      vec2 st=p*vec2(.62,1.57);
      float broad=noise(st*.52+vec2(.19,-.22)*time);
      vec2 swell=vec2(noise(st+vec2(.4,.23)*time),noise(st.yx*.67+vec2(time*.42,0.)))-.5;
      vec2 flow=p*vec2(1.83,5.12)+3.4*swell+1.5*broad;
      float small=noise(flow+vec2(.8,-.46)*time)-.5;
      float broken=noise(flow*.38-vec2(.8,.2)*time)-.5;
      vec2 n=texture2D(normalTex,p*vec2(.048,.154)+time*vec2(.016,.018)).rg-.5;
      n+=.63*(texture2D(normalTex,p.yx*vec2(.094,.114)-time*vec2(.028,.011)).gr-.5);
      if(detail>1.5)n+=.32*(texture2D(normalTex,p*vec2(.24,.55)+time*.034).rg-.5);
      n+=swell*.22+vec2(broken,small)*.116;
      vec3 N=normalize(vec3(n.x*.49,1.,n.y*.55));
      vec3 V=normalize(cameraPosition-world),R=reflect(-V,N);
      float fresnel=.0204+.9796*pow(1.-clamp(dot(V,N),0.,1.),5.);
      vec3 sky=dusk(R);
      if(detail>.5){
        float haze=cloudField(R.xz*12.+vec2(time*.02,0.));
        sky=mix(sky,vec3(.36,.246,.32),smoothstep(.43,.77,haze)*.48);
      }
      sky=mix(sky,vec3(.065,.074,.205)+sky*vec3(.13,.125,.26),night);
      vec3 reflected=city(R,sky,1.);
      vec3 c=mix(vec3(.008,.047,.057),pow(reflected,vec3(2.2)),fresnel);
      float glint=pow(max(0.,dot(R,sunDir)),795.);
      float path=exp(-abs(R.x+.035)*23.)*smoothstep(.02,.26,broken+.27*small)*smoothstep(.2,.83,V.z);
      float x=min(abs(abs(p.x)-21.),abs(p.x-42.));
      float band=min(abs(p.x),x);
      float lamp=exp(-abs(band+8.*n.x)*.4)*(.24+abs(n.y))*(.4+small);
      float shade=1.-smoothstep(2.,5.,band+1.9*n.x);
      c*=1.-shade*.55;
      float windows=pow(max(0.,sin(R.x*139.+R.z*53.)),18.)*abs(n.x)*exp(-3.8*abs(R.y));
      c+=vec3(1.,.439,.097)*((glint*(2.45+small*2.)+path*.87)*(1.-night)+lamp+windows*(1.7+night));
      vec2 pier=vec2(band,mod(p.y,12.)-6.);
      float wake=length(pier);
      float foam=exp(-abs(wake-1.63-.12*sin(3.*time)+n.x)*4.);
      foam+=.41*exp(-abs(wake-2.08-.15*sin(2.*time)+n.y)*4.);
      c*=.62+.38*smoothstep(1.,2.3,wake);
      c+=vec3(.21,.27,.286)*foam*smoothstep(-.21,.41,small+broken);
      c=mix(c,mix(vec3(.78,.372,.192),vec3(.038,.045,.145),night),.48*smoothstep(48.,153.,distance(world,cameraPosition)));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
    }),
  )
  river.position.set(0, -7, -45)
  river.rotation.x = -Math.PI / 2
  scene.add(river)
  return (d, time, quality, night = 0) => {
    uniforms.night.value = night
    clock.value = time
    travel.value = d
    detail.value = quality
  }
}
