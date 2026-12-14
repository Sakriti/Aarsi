import * as THREE from 'three'
import { makeRenderer, envFor, loadHead, loop, fit, reduced } from './core'
import { LANDMARKS, ZONES, meshEdges } from './landmarks'

// The demo face for the scanner: a matte sculpture with a landmark mesh that tracks it in 3D.
export function createScanHead(canvas, { place } = {}) {
  const host = canvas.parentElement
  const renderer = makeRenderer(canvas, { alpha: true })
  renderer.setClearAlpha(0)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100); camera.position.set(0, 1.05, 15)
  envFor(renderer, scene, 0.55, 'room')
  const key = new THREE.DirectionalLight('#fff', 1.9); key.position.set(3, 4, 6); scene.add(key)
  const fill = new THREE.DirectionalLight('#dbe3f5', 0.9); fill.position.set(-5, 0, 3); scene.add(fill)
  const rim = new THREE.DirectionalLight('#f2c6d4', 1.4); rim.position.set(0, 3, -6); scene.add(rim)

  const head = new THREE.Group(); scene.add(head)
  const uni = { uScan: { value: -10 }, uOn: { value: 0 } }
  let anchors = {}, ready = false

  loadHead().then((geo) => {
    const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: '#f4f1f4', roughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color('#ffffff'), clearcoat: 0.15 }))
    head.add(mesh); head.updateMatrixWorld(true)
    const rc = new THREE.Raycaster(), hit = (x, y) => { rc.set(new THREE.Vector3(x, y, 10), new THREE.Vector3(0, 0, -1)); const h = rc.intersectObject(mesh)[0]; return h ? h.point.clone().add(new THREE.Vector3(0, 0, 0.03)) : new THREE.Vector3(x, y, 2) }
    const P = LANDMARKS.map(([x, y]) => hit(x, y))
    const E = meshEdges(LANDMARKS)
    const pos = new Float32Array(P.length * 3); P.forEach((p, i) => p.toArray(pos, i * 3))
    const dotGeo = new THREE.BufferGeometry(); dotGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const lp = new Float32Array(E.length * 6); E.forEach(([a, b], i) => { P[a].toArray(lp, i * 6); P[b].toArray(lp, i * 6 + 3) })
    const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3))
    const vs = `uniform float uScan; varying float vK; void main(){ vec4 wp = modelMatrix*vec4(position,1.); vK = smoothstep(uScan-0.1, uScan+0.25, position.y); vec4 mv = viewMatrix*wp; gl_Position = projectionMatrix*mv; gl_PointSize = ${(7 * renderer.getPixelRatio()).toFixed(1)}*(1.0+2.0*exp(-pow((position.y-uScan)*6.0,2.0))); }`
    const dots = new THREE.Points(dotGeo, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, depthTest: false, vertexShader: vs,
      fragmentShader: `uniform float uOn; varying float vK; void main(){ float r=length(gl_PointCoord-0.5); float a=(1.0-smoothstep(0.3,0.5,r)); vec3 c=mix(vec3(0.86,0.45,0.6), vec3(1.0), (1.0-smoothstep(0.0,0.22,r))); gl_FragColor=vec4(c, a*vK*uOn); }` }))
    const lines = new THREE.LineSegments(lineGeo, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, depthTest: false, vertexShader: vs,
      fragmentShader: `uniform float uOn; varying float vK; void main(){ gl_FragColor=vec4(0.45,0.56,0.74, 0.7*vK*uOn); }` }))
    head.add(lines, dots)
    for (const [k, [x, y]] of Object.entries(ZONES)) anchors[k] = hit(x, y)
    ready = true
  })

  // scanning band on the skin
  const bandMat = new THREE.MeshBasicMaterial({ color: '#f0b7c9', transparent: true, opacity: 0, depthWrite: false })
  const band = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.025), bandMat); band.position.z = 3; scene.add(band)

  const resize = () => { fit(renderer, camera, host); const a = camera.aspect; camera.position.z = a < 0.75 ? 17.5 / Math.max(0.55, a / 0.75) * 0.75 + 4 : 14.5 }
  resize(); const ro = new ResizeObserver(resize); ro.observe(host)
  const still = reduced()
  let mode = 'idle', t0 = 0, clock = 0
  const v = new THREE.Vector3()

  const stop = loop(host, (t, dt) => {
    clock = t
    head.rotation.y = still ? -0.12 : Math.sin(t * 0.45) * 0.22 - 0.05
    head.rotation.x = still ? 0 : Math.sin(t * 0.3) * 0.04
    if (mode === 'scan') {
      const k = Math.min(1, (t - t0) / 3.6)
      uni.uScan.value = 2.9 - k * 3.8; uni.uOn.value = 1
      band.position.y = uni.uScan.value; bandMat.opacity = Math.sin(Math.PI * k) * 0.9
      if (k >= 1) mode = 'mapped'
    } else if (mode === 'mapped') { uni.uScan.value = -10; uni.uOn.value = Math.min(1, uni.uOn.value + dt); bandMat.opacity = 0 }
    else { uni.uOn.value = Math.max(0, uni.uOn.value - dt * 2); bandMat.opacity = 0 }
    if (ready && place) {
      const r = canvas.getBoundingClientRect()
      for (const [k, p] of Object.entries(anchors)) {
        v.copy(p).applyMatrix4(head.matrixWorld).project(camera)
        place(k, (v.x * 0.5 + 0.5) * r.width, (-v.y * 0.5 + 0.5) * r.height)
      }
    }
    renderer.render(scene, camera)
  })
  return {
    scan() { mode = 'scan'; t0 = clock },
    clear() { mode = 'idle' },
    dispose() { stop(); ro.disconnect(); renderer.dispose() },
  }
}
