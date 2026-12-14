import * as THREE from 'three'
import { makeRenderer, envFor, auraPlane, loop, fit, reduced } from './core'
import { makeProduct } from './products'

// Units: 1 ≈ 6.5 cm. Products stand about 12 cm tall.
// The tray is a stadium (rounded at both ends); the mirror's corners use the same radius family,
// so the two parts read as one object.
const TRAYS = {
  std: { L: 4.6, D: 2.15, slots: 5 },
  long: { L: 6.0, D: 2.5, slots: 7 },
}
export const TRAY_MODELS = {
  base: { tray: 'std', mirror: null, look: { y: 0.45, d: 7.6, h: 4.4, w: 4.6 } },
  lite: { tray: 'std', mirror: { w: 2.5, h: 4.4, r: 0.62 }, look: { y: 2.15, d: 12, h: 5.0, w: 4.6 } },
  long: { tray: 'long', mirror: { w: 2.9, h: 7.0, r: 0.72, cam: true }, look: { y: 3.4, d: 18, h: 6.4, w: 6.0 } },
}
const MAT = {
  silver: { color: '#cdd1d8', metalness: 1, roughness: 0.42 },
  black: { color: '#2e2b33', metalness: 0.15, roughness: 0.62 },
  gold: { color: '#e2bd90', metalness: 1, roughness: 0.3 },
  pink: { color: '#eab3c5', metalness: 0, roughness: 0.5, sheen: 1, sheenColor: '#ffffff', sheenRoughness: 0.5 },
}
// product shapes: 0 serum, 1 pump, 2 jar, 3 mist, 4 oil. The jar always takes the big middle well; the mist bottle is the one running low.
const ORDER = { std: [0, 1, 2, 3, 4], long: [0, 1, 3, 2, 4, 1, 0] }

const stadium = (L, D, s = new THREE.Shape()) => {
  const r = D / 2, a = L / 2 - r
  s.moveTo(-a, -r); s.lineTo(a, -r); s.absarc(a, 0, r, -Math.PI / 2, Math.PI / 2, false)
  s.lineTo(-a, r); s.absarc(-a, 0, r, Math.PI / 2, Math.PI * 1.5, false)
  return s
}
const roundRect = (w, h, r, p = new THREE.Shape()) => {
  const x = -w / 2, y = -h / 2
  p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r)
  p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r)
  p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y)
  return p
}

function slotsFor(t) {
  const n = TRAYS[t].slots, step = t === 'long' ? 0.8 : 0.86, mid = (n - 1) / 2
  return Array.from({ length: n }, (_, i) => {
    const k = i - mid
    return { x: k * step, z: (t === 'long' ? 0.46 : 0.38) - (t === 'long' ? 0.05 : 0.075) * k * k, r: k === 0 ? 0.46 : Math.abs(k) % 2 ? 0.31 : 0.37, shape: ORDER[t][i] }
  })
}

function readoutTex(long) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256
  const x = c.getContext('2d')
  x.fillStyle = 'rgba(36,29,44,.5)'; x.beginPath(); x.roundRect(4, 20, 1016, 216, 108); x.fill()
  x.fillStyle = 'rgba(255,255,255,.95)'; x.font = '400 64px Fraunces Variable, Georgia, serif'; x.fillText('Retinol serum', 90, 118)
  x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '400 38px Geist Variable, system-ui, sans-serif'; x.fillText(long ? 'Wait 20 min after the toner' : 'Target 0.50 g tonight', 90, 182)
  x.fillStyle = '#fff'; x.font = '500 96px Geist Mono, ui-monospace, monospace'; x.textAlign = 'right'; x.fillText('0.48 g', 940, 160)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

// A soft pastel room for the mirror to reflect, so it reads as a mirror rather than a dark screen
function pastelEnv(renderer) {
  const sc = new THREE.Scene()
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vP; void main(){ vec3 d=normalize(vP); float y=d.y; vec3 c=mix(vec3(0.93,0.84,0.89), vec3(0.78,0.84,0.95), smoothstep(-0.1,0.7,y)); c=mix(c, vec3(0.86,0.8,0.88), smoothstep(0.0,-0.6,y)); c+=vec3(0.12,0.07,0.1)*exp(-pow((d.x-0.5)*3.0,2.0)-pow(y*4.0,2.0)); gl_FragColor=vec4(c,1.); }' })))
  const panel = (w, h, k, pos) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); sc.add(m) }
  panel(6, 9, 1.6, [-8, 3, 12]); panel(3, 12, 1.2, [10, 2, 9])
  const pm = new THREE.PMREMGenerator(renderer); const t = pm.fromScene(sc, 0.01).texture; pm.dispose(); return t
}

export function createTray(canvas, { model = 'lite', finish = 'silver', compact = false } = {}) {
  const host = canvas.parentElement
  const renderer = makeRenderer(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200)
  envFor(renderer, scene, 1.05)
  const aura = auraPlane(90, 50); aura.position.set(0, 6, -22); scene.add(aura)
  const key = new THREE.DirectionalLight('#fff', 1.6); key.position.set(-5, 9, 7); scene.add(key)
  const fillL = new THREE.DirectionalLight('#f3c9d6', 0.8); fillL.position.set(6, 3, 4); scene.add(fillL)

  const finishMat = new THREE.MeshPhysicalMaterial({ clearcoat: 0.25, clearcoatRoughness: 0.4 })
  const padMat = new THREE.MeshPhysicalMaterial({ color: '#f4eef2', roughness: 0.55, metalness: 0, transmission: 0, sheen: 0.6, sheenColor: new THREE.Color('#ffffff') })
  const mirrorMat = new THREE.MeshPhysicalMaterial({ color: '#f4f5f8', metalness: 1, roughness: 0.02, envMap: pastelEnv(renderer), envMapIntensity: 1 })
  const ringMat = () => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, toneMapped: false })
  const setFinish = (f) => {
    const m = MAT[f] || MAT.silver
    finishMat.color.set(m.color); finishMat.metalness = m.metalness; finishMat.roughness = m.roughness
    finishMat.sheen = m.sheen || 0; if (m.sheenColor) finishMat.sheenColor.set(m.sheenColor); finishMat.sheenRoughness = m.sheenRoughness || 0.5
    finishMat.needsUpdate = true
  }
  setFinish(finish)
  const shared = new Set([finishMat, padMat, mirrorMat])
  const dispose = (o) => o.traverse((x) => { x.geometry?.dispose(); [].concat(x.material || []).forEach((m) => { if (!shared.has(m)) { m.map?.dispose(); m.dispose() } }) })

  // soft contact shadow
  const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); const g = x.createRadialGradient(128, 128, 10, 128, 128, 128); g.addColorStop(0, 'rgba(40,30,50,.55)'); g.addColorStop(1, 'rgba(40,30,50,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c) })()
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.01; scene.add(shadow)

  const stage = new THREE.Group(); scene.add(stage)
  let built = null // { group, mirror, products, rings, t0 }
  let leaving = null

  function build(id) {
    const M = TRAY_MODELS[id] || TRAY_MODELS.lite, T = TRAYS[M.tray], g = new THREE.Group()
    const S = slotsFor(M.tray), backZ = -T.D / 2 + 0.36
    const body = 0.2, bev = 0.06
    const top = stadium(T.L - 2 * bev, T.D - 2 * bev)
    for (const s of S) { const h = new THREE.Path(); h.absarc(s.x, -s.z, s.r + bev, 0, Math.PI * 2, true); top.holes.push(h) }
    if (M.mirror) top.holes.push(new THREE.Path(roundRect(M.mirror.w + 0.2, 0.3, 0.14).getPoints(12).map((p) => new THREE.Vector2(p.x, p.y - backZ))))
    const tg = new THREE.ExtrudeGeometry(top, { depth: body, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 6, curveSegments: 64 })
    tg.rotateX(-Math.PI / 2); const tm = new THREE.Mesh(tg, finishMat); tm.position.y = bev; g.add(tm)
    const fl = new THREE.Mesh(new THREE.ShapeGeometry(stadium(T.L - 0.3, T.D - 0.3), 32), finishMat); fl.rotation.x = -Math.PI / 2; fl.position.y = 0.03; g.add(fl)
    const floorY = 0.035, topY = body + 2 * bev
    // weighing pads and their light rings
    const rings = []
    for (const s of S) {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(s.r + 0.02, 48), padMat); pad.rotation.x = -Math.PI / 2; pad.position.set(s.x, floorY, s.z); g.add(pad)
      // the marked ring sits on the top face, around the rim of each well
      const ring = new THREE.Mesh(new THREE.RingGeometry(s.r + 0.075, s.r + 0.1, 72), ringMat()); ring.rotation.x = -Math.PI / 2; ring.position.set(s.x, topY + 0.003, s.z); g.add(ring); rings.push(ring)
    }
    // products, each fitted to its well
    const products = S.map((s, i) => {
      const p = makeProduct(s.shape); const holder = new THREE.Group(); holder.add(p)
      const bb = new THREE.Box3().setFromObject(p), sz = bb.getSize(new THREE.Vector3())
      const k = Math.min((s.r * 1.72) / Math.max(sz.x, sz.z), 1.35 / sz.y)
      p.scale.multiplyScalar(k); p.position.y = -bb.min.y * k; p.rotation.y = i * 0.9
      holder.position.set(s.x, floorY, s.z); holder.userData.y0 = floorY; g.add(holder); return holder
    })
    // mirror: one rounded pane that drops into the dock
    let mirror = null
    if (M.mirror) {
      const { w, h, r } = M.mirror
      mirror = new THREE.Group()
      const frame = new THREE.ExtrudeGeometry(roundRect(w, h, r), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 24 })
      frame.translate(0, h / 2, -0.05); mirror.add(new THREE.Mesh(frame, finishMat))
      // the camera model gets a deeper top bezel to hold the lens, so the glass itself stays clear
      const capH = M.mirror.cam ? 0.3 : 0.07
      const face = new THREE.Mesh(new THREE.ShapeGeometry(roundRect(w - 0.14, h - 0.07 - capH, r - 0.07), 24), mirrorMat); face.position.set(0, (h - capH + 0.07) / 2, 0.082); mirror.add(face)
      // daylight ring light: a glowing band just inside the glass edge, with a soft halo, so every weekly scan is lit the same
      {
        const fw = w - 0.14, fh = h - 0.07 - capH, fr = r - 0.07, cy = (h - capH + 0.07) / 2
        const band = (inset, width) => {
          const sh = roundRect(fw - inset * 2, fh - inset * 2, Math.max(fr - inset, 0.05))
          sh.holes.push(roundRect(fw - (inset + width) * 2, fh - (inset + width) * 2, Math.max(fr - inset - width, 0.04), new THREE.Path()))
          return new THREE.ShapeGeometry(sh, 24)
        }
        const glow = new THREE.Mesh(band(0.03, 0.16), new THREE.MeshBasicMaterial({ color: '#fff6ea', transparent: true, opacity: 0.28, toneMapped: false, depthWrite: false }))
        const led = new THREE.Mesh(band(0.07, 0.045), new THREE.MeshBasicMaterial({ color: '#fffaf2', toneMapped: false }))
        glow.position.set(0, cy, 0.084); led.position.set(0, cy, 0.085)
        mirror.add(glow, led)
        // face guide: a faint oval where your face should sit for the scan
        const gy = h * (M.mirror.cam ? 0.66 : 0.64), gw = w * 0.2, gh = w * 0.27
        const pts = new THREE.EllipseCurve(0, 0, gw, gh, 0, Math.PI * 2).getPoints(90).map((p2) => new THREE.Vector3(p2.x, p2.y, 0))
        const guide = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 0.06, gapSize: 0.05, transparent: true, opacity: 0.75 }))
        guide.computeLineDistances(); guide.position.set(0, gy, 0.086); mirror.add(guide)
      }
      const ro = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, w * 0.8 / 4), new THREE.MeshBasicMaterial({ map: readoutTex(!!M.mirror.cam), transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }))
      ro.position.set(0, h * (M.mirror.cam ? 0.2 : 0.24), 0.086); mirror.add(ro)
      if (M.mirror.cam) {
        const cam = new THREE.Mesh(new THREE.CircleGeometry(0.06, 32), new THREE.MeshPhysicalMaterial({ color: '#0d0b10', roughness: 0.15, clearcoat: 1 })); cam.position.set(0, h - 0.17, 0.087); mirror.add(cam)
        const lip = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.085, 32), finishMat); lip.position.copy(cam.position); lip.position.z += 0.001; mirror.add(lip)
      }
      mirror.position.set(0, floorY, backZ); mirror.userData.y0 = mirror.position.y
      g.add(mirror)
    }
    shadow.scale.set(T.L * 1.5, T.D * 1.9, 1)
    return { id, group: g, mirror, products, rings, low: S.findIndex((x) => x.shape === 3), t0: -1, look: M.look }
  }

  let look = { ...TRAY_MODELS[model].look }; look.d = 30
  const show = (id) => {
    if (built && built.id === id) return
    if (built) { leaving = built; leaving.tOut = 0 }
    built = build(id); stage.add(built.group); built.t0 = -1
  }
  show(model)

  // drag to turn
  let down = null, yaw = 0, yawV = 0
  const pd = (e) => { down = { x: e.clientX }; canvas.setPointerCapture?.(e.pointerId) }
  const pm = (e) => { if (!down) return; const dx = e.clientX - down.x; down.x = e.clientX; yawV = dx * 0.006; yaw += yawV }
  const pu = () => { down = null }
  if (!compact) { canvas.addEventListener('pointerdown', pd); canvas.addEventListener('pointermove', pm); window.addEventListener('pointerup', pu); canvas.style.touchAction = 'pan-y'; canvas.style.cursor = 'grab' }

  let aspect = 1
  const resize = () => { const { w, h } = fit(renderer, camera, host); aspect = w / h }
  resize(); const ro = new ResizeObserver(resize); ro.observe(host)
  const still = reduced()
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3)
  const back = (x) => { x = Math.min(1, Math.max(0, x)); const c = 1.4; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2) }

  const stop = loop(host, (t, dt) => {
    aura.material.uniforms.uT.value = still ? 1 : t
    const b = built
    if (b.t0 < 0) b.t0 = t
    const a = still ? 9 : t - b.t0
    // tray settles in, products drop into their wells one by one, then the mirror docks
    b.group.scale.setScalar(0.94 + 0.06 * ease(a * 2.2))
    b.products.forEach((p, i) => { const k = back((a - 0.25 - i * 0.09) * 2.6); p.position.y = p.userData.y0 + (1 - k) * 2.2; p.visible = a > 0.25 + i * 0.09 })
    if (b.mirror) { const k = ease((a - 0.75) * 1.5); b.mirror.position.y = b.mirror.userData.y0 + (1 - k) * 4.5; b.mirror.visible = a > 0.75 }
    b.rings.forEach((r, i) => {
      if (b.low === i) { r.material.color.set('#ff8fb5'); r.material.opacity = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin((still ? 0 : t) * 3.2)) }
      else r.material.opacity = 0.35 * ease(a - 0.6 - i * 0.05) + 0.1
    })
    if (leaving) {
      leaving.tOut += dt * 2.6; const k = Math.min(1, leaving.tOut)
      leaving.group.position.y = -k * 0.6; leaving.group.scale.setScalar(1 - 0.1 * k)
      leaving.group.traverse((o) => { if (o.material && o.material.transparent && o.material.opacity !== undefined) o.material.opacity *= 1 - k })
      if (leaving.mirror) leaving.mirror.position.y += dt * 9
      leaving.group.visible = k < 0.98
      if (k >= 1) { stage.remove(leaving.group); dispose(leaving.group); leaving = null }
    }
    // camera eases to frame the chosen model
    const L = b.look, half = Math.atan(Math.tan(THREE.MathUtils.degToRad(13)) * aspect)
    const want = Math.max(L.d, (L.w / 2 + 0.6) / Math.tan(half))   // never let the tray's ends leave the frame on narrow screens
    look.y += (L.y - look.y) * Math.min(1, dt * 3); look.d += (want - look.d) * Math.min(1, dt * 3); look.h += (L.h - look.h) * Math.min(1, dt * 3)
    if (!down) { yawV *= 0.94; yaw += yawV; yaw *= 0.985 }
    const sway = still ? 0 : Math.sin(t * 0.35) * 0.32
    const ang = yaw + sway + (compact ? -0.35 : 0)
    camera.position.set(Math.sin(ang) * look.d, look.h + look.y * 0.4, Math.cos(ang) * look.d)
    camera.lookAt(0, look.y, 0)
    aura.position.set(-Math.sin(ang) * 22, 6, -Math.cos(ang) * 22); aura.lookAt(camera.position)
    renderer.render(scene, camera)
  })

  return {
    setModel: show, setFinish,
    dispose() { stop(); ro.disconnect(); window.removeEventListener('pointerup', pu); if (built) dispose(built.group); shared.forEach((m) => m.dispose()); renderer.dispose() },
  }
}
