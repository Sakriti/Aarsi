import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { makeRenderer, envFor, auraPlane, bubbleMaterial, loop, fit, reduced, glassMaterial } from './core'
import { makeProduct, PRODUCTS, dispose } from './products'

function screenTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
  const draw = (rec, i, n) => {
    const x = c.getContext('2d')
    const g = x.createLinearGradient(0, 0, 0, 1024); g.addColorStop(0, '#2a2530'); g.addColorStop(1, '#141118')
    x.fillStyle = g; x.fillRect(0, 0, 512, 1024)
    const r = x.createRadialGradient(256, 330, 10, 256, 330, 300); r.addColorStop(0, 'rgba(219,136,164,.55)'); r.addColorStop(1, 'rgba(219,136,164,0)')
    x.fillStyle = r; x.fillRect(0, 0, 512, 1024)
    x.strokeStyle = 'rgba(238,198,199,.5)'; x.lineWidth = 2
    for (let k = 0; k < 4; k++) { x.beginPath(); x.arc(256, 330, 70 + k * 46, 0, Math.PI * 2); x.stroke() }
    x.fillStyle = 'rgba(255,255,255,.55)'; x.font = '500 22px Geist Variable, system-ui, sans-serif'; x.fillText('AARSI  ·  tonight', 40, 70)
    x.fillStyle = '#fff'; x.font = '400 50px Fraunces Variable, Georgia, serif'; x.fillText(rec.name, 40, 690)
    x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '400 26px Geist Variable, system-ui, sans-serif'; x.fillText(rec.zone, 40, 738)
    x.fillStyle = 'rgba(255,255,255,.1)'; x.beginPath(); x.roundRect(40, 790, 432, 110, 26); x.fill()
    x.fillStyle = '#fff'; x.font = '500 56px Geist Mono, ui-monospace, monospace'; x.fillText(rec.dose, 70, 868)
    x.fillStyle = 'rgba(255,255,255,.6)'; x.font = '400 24px Geist Variable, system-ui, sans-serif'; x.fillText(rec.when, 300, 860)
    for (let k = 0; k < n; k++) { x.fillStyle = k === i ? '#eec6c7' : 'rgba(255,255,255,.25)'; x.beginPath(); x.roundRect(196 + k * 26, 950, k === i ? 34 : 14, 8, 4); x.fill() }
    tex.needsUpdate = true
  }
  return { tex, draw }
}

export function createPhone(canvas, recs, { onIndex } = {}) {
  const host = canvas.parentElement
  const renderer = makeRenderer(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100); camera.position.set(0, 3.2, 15); camera.lookAt(0, 0.7, 0)
  envFor(renderer, scene, 1.1)
  const aura = auraPlane(44, 26, { dark: 0.55 }); aura.position.set(0, 2, -10); scene.add(aura)
  const key = new THREE.DirectionalLight('#fff', 2); key.position.set(4, 8, 6); scene.add(key)

  const stage = new THREE.Group(); scene.add(stage)
  // the phone, lying back like a little stage
  const phone = new THREE.Group(); phone.rotation.x = -1.22; phone.position.set(0, -1.7, 0.4); phone.scale.setScalar(0.86); stage.add(phone)
  const body = new THREE.Mesh(new RoundedBoxGeometry(3.3, 6.6, 0.34, 6, 0.42), new THREE.MeshPhysicalMaterial({ color: '#cfd3dc', metalness: 1, roughness: 0.2, clearcoat: 1 }))
  phone.add(body)
  const glass = new THREE.Mesh(new RoundedBoxGeometry(3.12, 6.42, 0.04, 6, 0.36), new THREE.MeshPhysicalMaterial({ color: '#0d0b10', roughness: 0.05, metalness: 0, clearcoat: 1 }))
  glass.position.z = 0.17; phone.add(glass)
  const scr = screenTex()
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.92, 5.84), new THREE.MeshBasicMaterial({ map: scr.tex, toneMapped: false }))
  screen.position.z = 0.195; phone.add(screen)

  // hologram: rings and a soft beam rising from the screen
  const holo = new THREE.Group(); holo.position.set(0, 1.04, 0.21); phone.add(holo)
  const ringMat = (o) => new THREE.MeshBasicMaterial({ color: '#f3c9d6', transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  const rings = [0.5, 0.85, 1.2].map((r, i) => { const m = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.03, 96), ringMat(0.6 - i * 0.15)); holo.add(m); return m })
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vUv; uniform float uT; void main(){ float a=pow(1.0-vUv.y,1.6)*0.38; a*=0.75+0.25*sin(vUv.y*40.0-uT*3.0); gl_FragColor=vec4(vec3(0.95,0.7,0.82)*a,a); }',
  })
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.15, 4.2, 64, 1, true), beamMat); beam.rotation.x = Math.PI / 2; beam.position.z = 2.1; beam.material.uniforms.uT.value = 0; holo.add(beam)

  // floating motes
  const motes = []
  const moteMat = bubbleMaterial()
  for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.08 + (i % 3) * 0.06, 24, 16), moteMat); m.userData = { a: (i / 7) * Math.PI * 2, r: 1.6 + (i % 3) * 0.5, y: 0.6 + (i % 4) * 0.7 }; stage.add(m); motes.push(m) }

  // products
  let cur = null, curI = 0, out = null, tIn = 0, tOut = 0, dir = 1
  const slot = new THREE.Group(); stage.add(slot)
  stage.updateMatrixWorld(true); const base = holo.getWorldPosition(new THREE.Vector3()); slot.position.set(0, base.y + 2.5, base.z)
  const show = (i, d = 1) => {
    if (cur) { out = cur; tOut = 0 }
    curI = (i + recs.length) % recs.length; dir = d
    cur = makeProduct(PRODUCTS.findIndex((p) => p.id === recs[curI].shape)); cur.scale.setScalar(0.001); slot.add(cur); tIn = 0
    scr.draw(recs[curI], curI, recs.length); onIndex?.(curI)
  }
  show(0)

  // swipe
  let down = null, spinV = 0, spinA = 0
  const pd = (e) => { down = { x: e.clientX, t: performance.now() } }
  const pu = (e) => {
    if (!down) return; const dx = e.clientX - down.x; down = null
    if (Math.abs(dx) > 40) show(curI + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1)
    else spinV += 0.25
  }
  const pm = (e) => { if (down) spinA += (e.movementX || 0) * 0.004 }
  canvas.addEventListener('pointerdown', pd); window.addEventListener('pointerup', pu); canvas.addEventListener('pointermove', pm)

  const resize = () => {
    const { w, h } = fit(renderer, camera, host)
    const narrow = w / h < 0.9
    stage.scale.setScalar(narrow ? 0.78 : 1)
    stage.position.set(narrow ? 0 : 1.6, narrow ? 0.4 : 0.9, 0)
  }
  resize(); const ro = new ResizeObserver(resize); ro.observe(host)
  const still = reduced()

  const stop = loop(host, (t, dt) => {
    const T = still ? 1 : t
    aura.material.uniforms.uT.value = T
    beamMat.uniforms.uT.value = T
    moteMat.uniforms.uT.value = T
    rings.forEach((r, i) => { r.scale.setScalar(1 + 0.04 * Math.sin(T * 1.5 + i)); r.material.opacity = (0.55 - i * 0.14) * (0.8 + 0.2 * Math.sin(T * 2 + i)) })
    motes.forEach((m) => { const u = m.userData; m.position.set(Math.cos(u.a + T * 0.25) * u.r, u.y + Math.sin(T + u.a) * 0.15, Math.sin(u.a + T * 0.25) * u.r * 0.6) })
    tIn = Math.min(1, tIn + dt * 1.8)
    const e = 1 - Math.pow(1 - tIn, 3)
    if (cur) {
      spinV *= 0.96; spinA += spinV * dt * 10
      cur.scale.setScalar(0.001 + e * 1.5); cur.position.x = (1 - e) * 2.2 * dir
      cur.rotation.y = (still ? 0.4 : T * 0.45) + spinA; cur.rotation.z = Math.sin(T * 0.7) * 0.06
      cur.position.y = Math.sin(T * 1.1) * 0.12
    }
    if (out) {
      tOut += dt * 2.4; const k = Math.min(1, tOut)
      out.scale.setScalar(Math.max(0.001, 1.5 * (1 - k))); out.position.x = -k * 2.4 * dir; out.rotation.y += dt * 4
      if (k >= 1) { slot.remove(out); dispose(out); out = null }
    }
    renderer.render(scene, camera)
  })

  return {
    go(i) { show(i, i > curI ? 1 : -1) }, next() { show(curI + 1, 1) }, prev() { show(curI - 1, -1) },
    dispose() { stop(); ro.disconnect(); window.removeEventListener('pointerup', pu); renderer.dispose() },
  }
}
