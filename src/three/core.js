import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import headB64 from './headData.js'

export const PAL = { blue: '#738fbd', sky: '#a8c3d4', mist: '#dbd6df', blush: '#eec6c7', rose: '#db88a4', orchid: '#cc8eb1' }
export const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function makeRenderer(canvas, { alpha = false } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' })
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
  r.toneMapping = THREE.ACESFilmicToneMapping
  r.toneMappingExposure = 1.05
  r.outputColorSpace = THREE.SRGBColorSpace
  return r
}

// A darker studio with hard softboxes: gives glass crisp black and white edges, like a crystal product shot.
function studio() {
  const s = new THREE.Scene()
  const room = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vP; void main(){ float y=normalize(vP).y; vec3 c=mix(vec3(0.05,0.045,0.06), vec3(0.32,0.29,0.34), smoothstep(-0.6,0.9,y)); gl_FragColor=vec4(c,1.); }',
  }))
  s.add(room)
  const box = (w, h, color, k, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }))
    m.position.set(...pos); m.lookAt(...look); s.add(m)
  }
  box(14, 2.2, '#ffffff', 9, [0, 12, 4], [0, 0, 0])
  box(2.4, 16, '#ffffff', 7, [-13, 2, 3], [0, 0, 0])
  box(2.0, 12, '#ffffff', 5, [12, 1, -6], [0, 0, 0])
  box(8, 8, '#db88a4', 3.2, [11, -2, 8], [0, 0, 0])
  box(9, 7, '#738fbd', 3, [-9, -4, -10], [0, 0, 0])
  box(5, 5, '#eec6c7', 4, [2, -10, 9], [0, 0, 0])
  return s
}

export function envFor(renderer, scene, intensity = 1, kind = 'studio') {
  const pm = new THREE.PMREMGenerator(renderer)
  const env = pm.fromScene(kind === 'room' ? new RoomEnvironment() : studio(), 0.02).texture
  scene.environment = env
  scene.environmentIntensity = intensity
  pm.dispose()
  return env
}

// Soft aura backdrop: palette blobs drifting. Rendered as an opaque plane so glass can refract it.
export function auraPlane(w = 40, h = 24, opts = {}) {
  const c = (h) => new THREE.Color(h)
  const mat = new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: {
      uT: { value: 0 }, uDark: { value: opts.dark ?? 0 }, uLight: { value: opts.light ?? 0 },
      c0: { value: c(PAL.sky) }, c1: { value: c(PAL.mist) }, c2: { value: c(PAL.blush) },
      c3: { value: c(PAL.rose) }, c4: { value: c(PAL.blue) }, c5: { value: c(PAL.orchid) },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uT, uDark, uLight; uniform vec3 c0,c1,c2,c3,c4,c5;
      float blob(vec2 p, vec2 c, float r){ return exp(-dot(p-c,p-c)/(r*r)); }
      void main(){
        vec2 p = vUv; float t = uT*0.05;
        vec3 col = mix(c0, c1, (1.0-smoothstep(0.35,0.95,p.y)));
        col = mix(col, c2, (1.0-smoothstep(0.0,0.55,p.y))*0.85);
        col = mix(col, c3, blob(p, vec2(0.72+0.06*sin(t*1.3), 0.42+0.05*cos(t)), 0.20)*0.75);
        col = mix(col, c4, blob(p, vec2(0.18+0.05*cos(t*0.9), 0.78+0.04*sin(t*1.1)), 0.26)*0.55);
        col = mix(col, c5, blob(p, vec2(0.48+0.07*sin(t*0.7), 0.18), 0.22)*0.6);
        col = mix(col, vec3(1.0), blob(p, vec2(0.62, 0.66+0.04*sin(t)), 0.14)*0.45);
        col = mix(col, col*0.32, uDark);
        col = mix(col, vec3(0.97,0.96,0.98), uLight);
        // fine grain
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453);
        col += (n-0.5)*0.018;
        gl_FragColor = vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
  mat.toneMapped = false
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
}

let headPromise
export function loadHead() {
  const bin = Uint8Array.from(atob(headB64), (c) => c.charCodeAt(0)).buffer
  headPromise ??= new Promise((res, rej) => new GLTFLoader().parse(bin, '', (g) => {
    let geo; g.scene.traverse((o) => { if (o.isMesh && !geo) geo = o.geometry })
    geo.computeBoundingBox(); geo.center(); geo.computeVertexNormals()
    res(geo)
  }, rej))
  return headPromise.then((g) => g.clone())
}

export function glassMaterial(extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.02, transmission: 1, thickness: 2.4, ior: 1.5, dispersion: 0.35,
    clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0.4, iridescenceIOR: 1.25, iridescenceThicknessRange: [180, 520],
    specularIntensity: 1, envMapIntensity: 1.4, ...extra,
  })
}

// Runs a render loop only while the element is on screen.
export function loop(el, fn) {
  let raf = 0, on = false, last = performance.now(), t = 0
  const tick = (now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; fn(t, dt); raf = requestAnimationFrame(tick) }
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !on) { on = true; last = performance.now(); raf = requestAnimationFrame(tick) }
    else if (!e.isIntersecting && on) { on = false; cancelAnimationFrame(raf) }
  }, { rootMargin: '120px' })
  io.observe(el)
  return () => { io.disconnect(); cancelAnimationFrame(raf) }
}

export function fit(renderer, camera, el) {
  const w = el.clientWidth, h = el.clientHeight
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
  return { w, h }
}

// A photo backdrop drawn in screen space with "cover" fit, so it lines up with the page's fixed background.
// The glass refracts it, which is what makes the sculpture read as glass.
export function imagePlane(url, { dark = 0, drift = 1 } = {}) {
  const tex = new THREE.TextureLoader().load(url, (t) => { mat.uniforms.uImgAspect.value = t.image.width / t.image.height })
  tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false
  const mat = new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: { uMap: { value: tex }, uRes: { value: new THREE.Vector2(1, 1) }, uImgAspect: { value: 0.5 }, uDark: { value: dark }, uT: { value: 0 }, uDrift: { value: drift } },
    vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `
      uniform sampler2D uMap; uniform vec2 uRes; uniform float uImgAspect, uDark, uT, uDrift;
      void main(){
        vec2 uv = gl_FragCoord.xy / uRes;
        float sa = uRes.x / uRes.y;
        vec2 sc = sa > uImgAspect ? vec2(1.0, uImgAspect / sa) : vec2(sa / uImgAspect, 1.0);
        uv = (uv - 0.5) * sc * (1.0 - 0.03 * uDrift) + 0.5;
        uv += vec2(sin(uT * 0.05), cos(uT * 0.04)) * 0.008 * uDrift;
        vec3 col = texture2D(uMap, uv).rgb;
        col = mix(col, col * vec3(0.55, 0.5, 0.6), uDark);
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
  mat.toneMapped = false
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
  m.frustumCulled = false
  m.onBeforeRender = (r) => { const t = r.getRenderTarget(); if (t) mat.uniforms.uRes.value.set(t.width, t.height); else r.getDrawingBufferSize(mat.uniforms.uRes.value) }
  return m
}

// Soap-bubble shell: thin-film colour at the rim, nearly clear in the middle, two soft highlights.
export function bubbleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 } },
    vertexShader: `varying vec3 vN, vV, vP; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = -mv.xyz; vP = position; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `
      varying vec3 vN, vV, vP; uniform float uT;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        if (!gl_FrontFacing) N = -N;
        float f = 1.0 - abs(dot(N, V));
        float fres = pow(f, 2.4);
        float film = fres * 1.3 + n3(vP * 2.2 + vec3(0.0, uT * 0.15, 0.0)) * 0.9;
        vec3 irid = 0.5 + 0.5 * cos(6.2832 * (film + vec3(0.0, 0.33, 0.67)));
        vec3 col = mix(vec3(1.0), irid, 0.55);
        vec3 L1 = normalize(vec3(-0.5, 0.8, 0.6)), L2 = normalize(vec3(0.6, -0.5, 0.4));
        float s1 = pow(max(dot(reflect(-L1, N), V), 0.0), 90.0);
        float s2 = pow(max(dot(reflect(-L2, N), V), 0.0), 30.0) * 0.35;
        float a = fres * 0.75 + 0.025 + (s1 + s2);
        if (!gl_FrontFacing) a *= 0.35;
        gl_FragColor = vec4(mix(col, vec3(1.0), clamp(s1 + s2, 0.0, 1.0)), clamp(a, 0.0, 0.95));
      }`,
  })
}
