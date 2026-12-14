import * as THREE from 'three'
import { reduced } from './core'
import clearUrl from '../fx/splash-clear.webp'

// The page background, behind everything on the home page:
//  - 3D cotton clouds floating down the whole page, each built from soft puffs and lit from above
//  - clear bubbles rising through it
//  - faint caustic light, like sun through moving water
// The canvas is transparent, so the CSS sky gradient shows through behind it.

let seed = 23
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const rnd = (a, b) => a + rand() * (b - a)

// one soft puff: a round body with smaller lumps inside it, so overlapping puffs read as cauliflower cloud
function puffTex() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S
  const x = c.getContext('2d')
  const blob = (cx, cy, r, a) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.7, `rgba(255,255,255,${a * 0.95})`); g.addColorStop(0.88, `rgba(255,255,255,${a * 0.4})`); g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill()
  }
  blob(S / 2, S / 2, S * 0.46, 0.8)
  for (let i = 0; i < 14; i++) {
    const a = rnd(0, Math.PI * 2), d = rnd(0, S * 0.22)
    blob(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d * 0.85, rnd(S * 0.14, S * 0.26), rnd(0.35, 0.6))
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

const puffVert = `
  attribute vec3 aCol; attribute float aSize; attribute float aRot;
  varying vec3 vCol; varying float vRot;
  uniform float uScale;
  void main(){
    vCol = aCol; vRot = aRot;
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`
const puffFrag = `
  uniform sampler2D uMap; uniform float uOpacity;
  varying vec3 vCol; varying float vRot;
  void main(){
    vec2 q = gl_PointCoord - .5;
    float c = cos(vRot), s = sin(vRot);
    vec4 t = texture2D(uMap, mat2(c, -s, s, c) * q + .5);
    if (t.a < 0.01) discard;
    // light each puff as a little sphere, lit from above: bright crowns, soft shade underneath, so the lumps read
    vec2 d = q * 2.;
    float r2 = min(dot(d, d), 1.);
    vec3 n = normalize(vec3(d.x, -d.y, sqrt(1. - r2) + 0.15));
    float lit = dot(n, normalize(vec3(-0.3, 0.85, 0.45))) * 0.5 + 0.5;
    vec3 col = vCol * mix(0.78, 1.1, lit);
    col += vec3(1., .97, .95) * pow(lit, 6.) * 0.12;
    gl_FragColor = vec4(min(col, vec3(1.)), t.a * uOpacity);
    #include <colorspace_fragment>
  }`

// a cumulus: a wide flat base with a few towers on top. Each puff is coloured by height and depth:
// warm white on top where the light hits, lilac and rose in the shade underneath.
function makeCloud(tex, scaleUniform) {
  const n = Math.floor(rnd(220, 300))
  const W = rnd(4.5, 7.5)
  const pos = [], col = [], size = [], rot = []
  const top = new THREE.Color('#fffaf6'), mid = new THREE.Color('#f8dce7'), low = new THREE.Color('#bfa6d4'), rose = new THREE.Color('#eab3c8')
  const tint = rand()
  const towers = Array.from({ length: Math.floor(rnd(3, 6)) }, () => ({ x: rnd(-W * 0.65, W * 0.65), h: rnd(1.4, 3.2), r: rnd(1.1, 2.0) }))
  for (let i = 0; i < n; i++) {
    let x, y, z, r
    if (i < n * 0.5) { x = rnd(-W, W); y = rnd(-0.5, 0.9) * (1 - Math.abs(x) / W * 0.6); z = rnd(-1.6, 1.6); r = rnd(1.1, 1.9) }
    else { const t = towers[i % towers.length]; x = t.x + rnd(-t.r, t.r); y = rnd(0.3, t.h); z = rnd(-1.1, 1.1); r = rnd(0.9, 1.5) * (1 - y / (t.h + 2)) + 0.5 }
    pos.push(x, y, z)
    const h = THREE.MathUtils.clamp((y + 0.6) / 3.4 + z * 0.06, 0, 1)
    const c = low.clone().lerp(tint > 0.5 ? rose : mid, THREE.MathUtils.smoothstep(h, 0, 0.45)).lerp(top, THREE.MathUtils.smoothstep(h, 0.35, 1))
    col.push(c.r, c.g, c.b)
    size.push(r * 1.9); rot.push(rnd(0, 6.28))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1))
  g.setAttribute('aRot', new THREE.Float32BufferAttribute(rot, 1))
  const m = new THREE.ShaderMaterial({ vertexShader: puffVert, fragmentShader: puffFrag, transparent: true, depthWrite: false,
    uniforms: { uMap: { value: tex }, uScale: scaleUniform, uOpacity: { value: 1 } } })
  const pts = new THREE.Points(g, m)
  // draw the shaded underside first and the lit tops last, so the tops sit over the shadow
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => pos[a * 3 + 1] - pos[b * 3 + 1])
  g.setIndex(idx)
  return pts
}

// faint caustic net, drawn over the clouds with normal blending (adding light to a pale page only washes it out)
const causticFrag = `
  varying vec2 vUv; uniform float uT, uAspect, uScroll;
  float net(vec2 p, float t){
    vec2 q = p;
    float c = 0.;
    for (int i = 0; i < 3; i++){
      q += vec2(sin(q.y*1.3 + t*0.5 + float(i)), cos(q.x*1.1 - t*0.4 + float(i)*1.7))*0.55;
      c += abs(sin(q.x + q.y*0.6));
    }
    return pow(clamp(1. - c/3., 0., 1.), 7.);
  }
  // rings spreading from a point, fading with distance, like a drop landing
  float rings(vec2 p, vec2 c, float t, float sp){
    float d = length(p - c);
    float w = sin(d*26. - t*sp);
    return w * exp(-d*1.6);
  }
  void main(){
    vec2 p = vUv * vec2(uAspect, 1.) + vec2(0., uScroll * 2.2);
    vec2 pp = p * 5.5;
    // warp the caustics with long swells so the light bends like the photos
    pp += vec2(sin(p.y*3. + uT*0.3), cos(p.x*2.4 - uT*0.25)) * 0.9;
    float c = net(pp, uT) * 0.8 + net(pp * 1.7 + 3., uT * 1.2) * 0.45;
    float r = rings(p, vec2(uAspect*0.18, 0.75 + uScroll*2.2*0.0), uT, 2.2) + rings(p, vec2(uAspect*0.85, 1.6), uT + 2., 2.) + rings(p, vec2(uAspect*0.3, 2.6), uT + 5., 2.4);
    float crest = max(r, 0.) * 0.5 + c * 0.32;
    float trough = max(-r, 0.) * 0.22;
    vec3 col = mix(vec3(0.55, 0.66, 0.82), vec3(1.), crest / max(crest + trough, 1e-3));
    gl_FragColor = vec4(col, clamp(crest + trough, 0., 0.55) * 0.55);
  }`

const bubVert = `varying vec3 vN; varying vec3 vV;
  void main(){ vec4 mv = modelViewMatrix*instanceMatrix*vec4(position,1.); vN = normalize(normalMatrix*mat3(instanceMatrix)*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`
// a clear bubble: bright rim, faint inner ring, one hard highlight and a soft one opposite. No rainbow.
const bubFrag = `varying vec3 vN; varying vec3 vV;
  void main(){
    vec3 n = normalize(vN), v = normalize(vV);
    float f = 1. - abs(dot(n, v));
    float rim = smoothstep(0.5, 1.0, f);
    float ring = smoothstep(0.6, 0.8, f) * (1. - smoothstep(0.8, 0.95, f));
    float spec = pow(max(dot(reflect(-normalize(vec3(-0.45, 0.75, 0.5)), n), v), 0.), 70.);
    float back = pow(max(dot(reflect(-normalize(vec3(0.5,-0.7,0.4)), n), v), 0.), 14.) * 0.4;
    vec3 col = mix(vec3(0.55, 0.6, 0.75), vec3(1.), rim * 0.8);
    float a = rim * 0.7 + ring * 0.15 + 0.025 + spec + back;
    gl_FragColor = vec4(mix(col, vec3(1.), clamp(spec + back, 0., 1.)), clamp(a, 0., 0.95));
  }`

export function createWater(canvas) {
  seed = 23
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.setClearColor(0x000000, 0)
  renderer.autoClear = false

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200); camera.position.z = 20
  const scaleU = { value: 1 }
  const tex = puffTex()

  // clouds, scattered down the page like the crystals: each tied to a spot on the page, drifting at its depth
  const mobile = innerWidth < 700
  const nC = mobile ? 8 : 13
  const clouds = Array.from({ length: nC }, (_, i) => {
    const pts = makeCloud(tex, scaleU)
    const z = rnd(-16, -3)
    const s = rnd(1.5, 2.3) * (mobile ? 0.65 : 1)
    pts.scale.setScalar(s)
    scene.add(pts)
    const side = i % 3 === 2 ? 0 : i % 2 ? 1 : -1   // most at the sides, some far back in the middle
    if (side === 0) pts.material.uniforms.uOpacity.value = 0.45   // the middle ones sit behind text: keep them faint
    return { pts, z: side === 0 ? z - 10 : z, page: (i + rnd(0.1, 0.9)) / nC, x: side === 0 ? rnd(-0.3, 0.3) : side * rnd(0.75, 1.15), drift: rnd(0.55, 0.85), sway: rnd(0.02, 0.05), ph: rnd(0, 6.28) }
  })

  // water splashes: photographic splashes on flat planes, floating at the sides, gently turning and breathing
  const loader = new THREE.TextureLoader()
  const splashTex = [clearUrl].map((u) => { const t = loader.load(u); t.colorSpace = THREE.SRGBColorSpace; return t })
  const SPL = [
    { tex: 0, page: 0.2, x: 0.86, z: -4, w: 22, flip: true, rot: 0.9 },
    { tex: 0, page: 0.36, x: -0.8, z: -6, w: 25, flip: false, rot: 0.12 },
    { tex: 0, page: 0.58, x: -0.86, z: -3, w: 22, flip: false, rot: -0.85 },
    { tex: 0, page: 0.74, x: 0.82, z: -7, w: 26, flip: true, rot: -0.1 },
    { tex: 0, page: 0.92, x: 0.86, z: -5, w: 22, flip: false, rot: 0.35 },
  ].slice(0, mobile ? 3 : 5).map((d) => {
    const asp = 669 / 1265
    const m = new THREE.Mesh(new THREE.PlaneGeometry(d.w * (mobile ? 0.5 : 1), d.w * asp * (mobile ? 0.5 : 1)),
      new THREE.MeshBasicMaterial({ map: splashTex[d.tex], transparent: true, depthWrite: false, toneMapped: false,
        opacity: 0.95 }))
    if (d.flip) m.scale.x = -1
    m.renderOrder = 1; scene.add(m)
    return { ...d, m, ph: rnd(0, 6.28), drift: rnd(0.7, 0.9) }
  })

  // bubbles
  const N = mobile ? 30 : 60
  const bgeo = new THREE.SphereGeometry(1, 32, 16)
  const bmat = new THREE.ShaderMaterial({ vertexShader: bubVert, fragmentShader: bubFrag, transparent: true, depthWrite: false })
  const bubbles = new THREE.InstancedMesh(bgeo, bmat, N); bubbles.renderOrder = 2; bubbles.frustumCulled = false; scene.add(bubbles)
  const B = Array.from({ length: N }, () => {
    const small = rand() < 0.78
    return { x: rnd(-1, 1), y: rnd(-1.15, 1.15), z: rnd(-8, 4), r: small ? rnd(0.07, 0.22) : rnd(0.3, 0.75), v: rnd(0.04, 0.12), ph: rnd(0, 6.28), wob: rnd(0.008, 0.025) }
  })
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3()

  // caustics: a full-screen quad drawn last
  const cScene = new THREE.Scene(), cCam = new THREE.Camera()
  const cMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: causticFrag,
    uniforms: { uT: { value: 0 }, uAspect: { value: 1 }, uScroll: { value: 0 } } })
  cScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cMat))

  let W = 1, H = 1
  const resize = () => {
    W = innerWidth; H = innerHeight
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix()
    // point size in pixels for a puff of size 1 at distance 1
    scaleU.value = (H * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360))
    cMat.uniforms.uAspect.value = W / H
  }
  resize(); addEventListener('resize', resize)

  const halfAt = (z) => { const hh = Math.tan((camera.fov * Math.PI) / 360) * (camera.position.z - z); return [hh * camera.aspect, hh] }
  const still = reduced()
  let raf = 0, last = performance.now(), t = 0, lastY = scrollY
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    if (!still) t += dt
    const docH = Math.max(document.documentElement.scrollHeight, H), sy = scrollY
    const dy = sy - lastY; lastY = sy
    for (const c of clouds) {
      const [hw, hh] = halfAt(c.z)
      const py = c.page * docH - sy * c.drift
      c.pts.position.set(c.x * hw + Math.sin(t * 0.05 + c.ph) * c.sway * hw, hh - (py / H) * 2 * hh, c.z)
    }
    for (const sp of SPL) {
      const [hw, hh] = halfAt(sp.z)
      const py = sp.page * docH - sy * sp.drift
      sp.m.position.set(sp.x * hw, hh - (py / H) * 2 * hh + Math.sin(t * 0.4 + sp.ph) * 0.25, sp.z)
      sp.m.rotation.z = sp.rot + Math.sin(t * 0.25 + sp.ph) * 0.05
      sp.m.rotation.y = Math.sin(t * 0.2 + sp.ph) * 0.18
      const k = 1 + Math.sin(t * 0.5 + sp.ph) * 0.02
      sp.m.scale.set((sp.flip ? -1 : 1) * k, k, 1)
    }
    for (let i = 0; i < N; i++) {
      const b = B[i]
      // they rise, and scrolling down sweeps them up past you, as if you were sinking through water
      if (!still) b.y += b.v * dt + (dy / H) * 0.5
      if (b.y > 1.2) { b.y = -1.2; b.x = rnd(-1, 1) }
      if (b.y < -1.2) { b.y = 1.2; b.x = rnd(-1, 1) }
      const [hw, hh] = halfAt(b.z)
      ps.set(b.x * hw + Math.sin(t * 1.2 + b.ph) * b.wob * hw, b.y * hh, b.z)
      sc.setScalar(b.r)
      bubbles.setMatrixAt(i, m4.compose(ps, q, sc))
    }
    bubbles.instanceMatrix.needsUpdate = true
    cMat.uniforms.uT.value = t; cMat.uniforms.uScroll.value = sy / docH
    renderer.clear()
    renderer.render(scene, camera)
    renderer.render(cScene, cCam)
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick) } }
  document.addEventListener('visibilitychange', vis)

  return {
    dispose() {
      cancelAnimationFrame(raf); removeEventListener('resize', resize); document.removeEventListener('visibilitychange', vis)
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.() }); cMat.dispose(); tex.dispose(); splashTex.forEach((x) => x.dispose()); renderer.dispose()
    },
  }
}
