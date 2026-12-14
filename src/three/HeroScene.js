import * as THREE from 'three'
import skyUrl from '../hero/sky.webp'
import dunesUrl from '../hero/dunes.webp'
import girlUrl from '../hero/girl.webp'
import { makeRenderer, envFor, bubbleMaterial, glassMaterial, loop, fit, reduced } from './core'
import { buildFemale } from './female'

const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x))
const INTRO = { spinEnd: 3.0, laser0: 3.3, laser1: 5.1, reveal: 4.9 }
// landmarks measured on girl.webp (fractions of width / height from top)
// (girl.webp is the 2720x1536 render with 80px added on top to finish the crown of her head)
const GIRL = { eyeU: 0.4975, eyeV: (0.3945 * 1536 + 80) / 1616, chinV: (0.7205 * 1536 + 80) / 1616, aspect: 2720 / 1616 }
// the same landmarks on the mask, in object units (eye centroids and the front of the chin)
const MASK = { eye: [0.026, 1.75, 1.34], chin: [0, -0.55, 1.6], xs: 1.1 }

export function createHero(canvas, { onReveal, onProgress } = {}) {
  const host = canvas.parentElement
  const renderer = makeRenderer(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
  camera.position.set(0, 0, 22)
  envFor(renderer, scene, 1)

  // the scene, layer by layer: sky far back, dunes in the middle, the girl just behind the mask
  // the layers are drawn into their own picture first, which becomes the scene's background,
  // so the glass mask refracts them with clean soft edges
  const bgScene = new THREE.Scene()
  const bgRT = new THREE.WebGLRenderTarget(4, 4, { colorSpace: THREE.SRGBColorSpace, samples: 4 })
  scene.background = bgRT.texture
  const tl = new THREE.TextureLoader()
  const layer = (url, z, opts = {}) => {
    const tex = tl.load(url); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: !!opts.soft, depthWrite: false }))
    m.position.z = z; bgScene.add(m); return m
  }
  const sky = layer(skyUrl, -18)
  const dunes = layer(dunesUrl, -8, { soft: true })
  const girl = layer(girlUrl, 0, { soft: true })   // same depth as the mask, so they stay locked together when the view drifts
  const ASPECT = 2720 / 1536

  const key = new THREE.DirectionalLight('#ffffff', 2.2); key.position.set(4, 6, 8); scene.add(key)
  const rim = new THREE.DirectionalLight('#eec6c7', 2.5); rim.position.set(-6, 2, -4); scene.add(rim)

  const rig = new THREE.Group(); scene.add(rig)
  const head = new THREE.Group(); rig.add(head)

  const uni = { uLaserY: { value: 99 }, uLaser: { value: 0 } }
  const mat = glassMaterial({ attenuationColor: new THREE.Color('#f3dbe6'), attenuationDistance: 8, thickness: 0.35, ior: 1.18 })
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed,1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uLaserY, uLaser;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float ld = vWP.y - uLaserY;
        float core = exp(-pow(ld/0.045, 2.0));
        float glow = exp(-pow(ld/0.55, 2.0)) * 0.22;
        float trail = (ld > 0.0 ? exp(-ld/1.6) : 0.0) * 0.12;
        totalEmissiveRadiance += vec3(1.0, 0.56, 0.74) * (core*2.4 + glow + trail) * uLaser;`)
      .replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', `
        // carve the features: light passing through at grazing angles goes a deep mauve, like cut crystal
        float facing = clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
        float rim = smoothstep(0.25, 0.9, 1.0 - facing);
        vec3 inner = totalDiffuse * mix(vec3(1.0), vec3(0.32, 0.24, 0.36), rim * 0.75);
        vec3 outgoingLight = inner + totalSpecular + totalEmissiveRadiance;`)
  }

  // scan points: sampled from the front of the face
  const ptsU = { uLaserY: uni.uLaserY, uPts: { value: 0 }, uSize: { value: 5.5 * renderer.getPixelRatio() } }
  const ptsMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: ptsU,
    vertexShader: `uniform float uLaserY, uSize; attribute float aR; varying float vA;
      void main(){ vec4 wp = modelMatrix*vec4(position,1.); float d = wp.y - uLaserY;
        vA = (d > 0.0 ? 1.0 : 0.0) * (0.35 + 0.65*exp(-d*1.4)) * (0.5+0.5*aR);
        vec4 mv = viewMatrix*wp; gl_PointSize = uSize*(1.0+exp(-abs(d)*8.)*1.6)*(24.0/-mv.z); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float uPts; varying float vA;
      void main(){ float r = length(gl_PointCoord-0.5); float a = (1.0-smoothstep(0.2,0.5,r)); gl_FragColor = vec4(mix(vec3(0.86,0.45,0.6), vec3(1.0), (1.0-smoothstep(0.0,0.25,r))), a*vA*uPts); }`,
  })

  let headMesh, pts
  {
    const F = buildFemale(matchMedia('(max-width: 700px)').matches ? 1 : 2)
    headMesh = new THREE.Mesh(F.head, mat)
    // eyes in the same clear glass as the face
    head.add(headMesh, new THREE.Mesh(F.eyes, mat))
    const geo = F.head, pos = geo.attributes.position, nor = geo.attributes.normal, P = [], R = []
    const step = Math.max(1, Math.floor(pos.count / 2600))
    for (let i = 0; i < pos.count; i += step) {
      if (nor.getZ(i) > 0.25) { P.push(pos.getX(i), pos.getY(i), pos.getZ(i) + 0.03); R.push(Math.random()) }
    }
    const pg = new THREE.BufferGeometry()
    pg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    pg.setAttribute('aR', new THREE.Float32BufferAttribute(R, 1))
  }

  // laser sheet in world space
  const sheetMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uA: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform float uA;
      void main(){ float x = 1.0 - pow(abs(vUv.x-0.5)*2.0, 2.2); float line = exp(-pow((vUv.y-0.14)/0.012,2.0)); float haze = (1.0-smoothstep(0.14,1.0,vUv.y))*0.16*step(0.14,vUv.y);
        float a = (line*0.95 + haze*0.9) * x * uA; vec3 c = mix(vec3(0.86,0.53,0.64), vec3(1.0,0.93,0.96), line*0.55); gl_FragColor = vec4(c, a); }`,
  })
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 1.6), sheetMat); sheet.position.z = 3.4; scene.add(sheet)

  // floating glass drops
  const drops = []
  const dropMat = bubbleMaterial()
  ;[[-4.6, -3.6, -1, 0.55], [5.4, -3.4, 1.2, 0.38], [-4.2, -3.9, 2, 0.26], [4.8, 3.9, -2, 0.8]].forEach(([x, y, z, r], i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), dropMat); m.position.set(x, y, z); m.userData = { y, ph: i * 1.7 }; rig.add(m); drops.push(m)
  })

  let px = 0, py = 0, sx = 0, sy = 0
  const onMove = (e) => { const r = host.getBoundingClientRect(); px = ((e.clientX - r.left) / r.width) * 2 - 1; py = ((e.clientY - r.top) / r.height) * 2 - 1 }
  window.addEventListener('pointermove', onMove, { passive: true })

  let layout = { wide: true }
  const resize = () => {
    const { w, h } = fit(renderer, camera, host)
    { const v = renderer.getDrawingBufferSize(new THREE.Vector2()); bgRT.setSize(v.x, v.y) }
    const visH = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360), visW = visH * (w / h)
    layout.wide = w / h > 1.3   // keep in step with the max-aspect-ratio query in index.css
    // the head fills the frame; the shoulders run off the bottom edge
    // the face alone, centred on the right
    const s = layout.wide ? (visH * 0.6) / 4.5 : Math.min((visH * 0.34) / 4.5, (visW * 0.62) / 3)
    rig.position.x = layout.wide ? visW * 0.17 : 0
    rig.position.y = layout.wide ? -1.7 * s + visH * 0.02 : visH * 0.2 - 1.7 * s
    rig.scale.setScalar(s)
    // each layer covers the view at its own depth, with room to drift
    const at = (z) => { const d = camera.position.z - z; const vh = 2 * d * Math.tan((camera.fov * Math.PI) / 360); return { vh, vw: vh * (w / h) } }
    { const { vh, vw } = at(sky.position.z); const H = Math.max(vh * 1.12, (vw * 1.12) / ASPECT); sky.scale.set(H * ASPECT, H, 1) }
    { const { vh, vw } = at(dunes.position.z); const W = Math.max(vw * 1.1, vh * 1.1 * ASPECT); dunes.scale.set(W, W / ASPECT, 1); dunes.position.y = -vh / 2 + (W / ASPECT) / 2 - vh * 0.03 }
    // the girl: her face lines up with the mask's resting pose
    // project the mask's eyes and chin (resting pose) onto the girl's plane from the camera, then pin her eyes and chin there
    const cz = camera.position.z, gz = girl.position.z
    // turn the mask to face the camera so it reads frontal like her photo, off-centre or not
    layout.yaw = -Math.atan2(rig.position.x, cz)
    const cy = Math.cos(layout.yaw), sy = Math.sin(layout.yaw)
    const proj = ([x, y, z]) => { x *= MASK.xs; const rx = x * cy + z * sy, rz = -x * sy + z * cy; const wx = rig.position.x + rx * s, wy = rig.position.y + y * s, wz = rz * s; const t = (cz - gz) / (cz - wz); return [wx * t, wy * t] }
    const [ex, ey] = proj(MASK.eye), [, chy] = proj(MASK.chin)
    const GH = 0.935 * (ey - chy) / (GIRL.chinV - GIRL.eyeV)   // a touch smaller so her lips sit under the mask's lips
    girl.scale.set(GH * GIRL.aspect, GH, 1)
    girl.position.x = ex - (GIRL.eyeU - 0.5) * GH * GIRL.aspect
    girl.position.y = ey - (0.5 - GIRL.eyeV) * GH
  }
  resize()
  const ro = new ResizeObserver(resize); ro.observe(host)

  const still = reduced()
  let clock = still ? INTRO.laser1 + 1 : 0, revealed = false, lastPct = -1, nextPass = 16
  const reveal = () => { if (!revealed) { revealed = true; onReveal?.() } }
  if (still) reveal()

  const stop = loop(host, (t, dt) => {
    if (!still) clock += dt
    const c = clock
    const dim = still ? 1 : 0.45 + 0.55 * ease((c - INTRO.reveal + 0.2) / 1.4)
    sky.material.color.setScalar(dim); dunes.material.color.setScalar(dim)
    girl.material.color.setScalar(still ? 1 : 0.6 + 0.4 * ease(c / 2.5))
    // gentle parallax: the camera drifts with the pointer, so the layers slide past each other
    camera.position.x = sx * 0.9; camera.position.y = -sy * 0.45; camera.lookAt(rig.position.x * 0.25, 0, 0)
    dropMat.uniforms.uT.value = t
    sx += (px - sx) * 0.04; sy += (py - sy) * 0.04

    // yaw: full turn during intro, then a calm three-quarter view that follows the pointer
    // the mask rises from below and settles over her face
    const rise = still ? 1 : ease(c / INTRO.spinEnd)
    head.position.y = -7 * (1 - rise)
    head.position.z = 0.6 * (1 - rise)
    head.rotation.y = -0.7 * (1 - rise) + (layout.yaw || 0)
    head.rotation.x = 0.25 * (1 - rise)
    head.rotation.z = 0.12 * (1 - rise)
    head.scale.x = MASK.xs

    // laser: one pass in the intro, a faint one every so often after
    let ly = 99, la = 0
    if (c >= INTRO.laser0 && c <= INTRO.laser1 + 0.3) {
      const k = ease((c - INTRO.laser0) / (INTRO.laser1 - INTRO.laser0))
      ly = 4.3 - k * 5.4; la = Math.min(1, (c - INTRO.laser0) / 0.25) * (1 - ease((c - INTRO.laser1) / 0.3))
      const pct = Math.round(k * 100); if (pct !== lastPct) { lastPct = pct; onProgress?.(pct) }
    } else if (revealed && !still && t > nextPass) {
      const k = (t - nextPass) / 2.6
      if (k > 1) nextPass = t + 14
      else { ly = 4.3 - ease(k) * 5.4; la = 0.45 * Math.sin(Math.PI * k) }
    }
    if (c >= INTRO.reveal) reveal()
    const s = rig.scale.y
    uni.uLaserY.value = ly * s + rig.position.y + head.position.y * s
    uni.uLaser.value = la
    sheet.scale.setScalar(s)
    sheet.position.set(rig.position.x, uni.uLaserY.value + 0.36 * 1.6 * s, 3.4 * s)
    sheetMat.uniforms.uA.value = la
    const scanned = c > INTRO.laser0 ? 1 : 0
    ptsU.uPts.value = still ? 0 : scanned * (c < INTRO.laser1 + 0.4 ? 1 : Math.max(0, 1 - (c - INTRO.laser1 - 0.4) / 1.8)) + la * 0.6 * (revealed ? 1 : 0)

    drops.forEach((d) => { d.position.y = d.userData.y + Math.sin(t * 0.5 + d.userData.ph) * 0.35; d.position.x += Math.sin(t * 0.3 + d.userData.ph) * 0.002 })
    renderer.setRenderTarget(bgRT); renderer.render(bgScene, camera); renderer.setRenderTarget(null)
    renderer.render(scene, camera)
  })

  return {
    seek(c) { clock = c },
    skip() { if (clock < INTRO.laser1) clock = INTRO.laser1 + 0.3; reveal() },
    dispose() { stop(); ro.disconnect(); window.removeEventListener('pointermove', onMove); renderer.dispose() },
  }
}
