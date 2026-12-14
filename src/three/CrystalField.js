import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeRenderer, envFor, reduced } from './core'

// Clear double-terminated quartz points, scattered down the whole page and drifting with the scroll.
// They sit behind the content: each one is tied to a spot on the page and moves past at its own depth.

// seeded, so the crystals land in the same places on every visit
let seed = 7
const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const rnd = (a, b) => a + rand() * (b - a)

function crystalGeo() {
  const r = 1, h = rnd(0.6, 2.4), tip = rnd(0.9, 1.5)
  const body = new THREE.CylinderGeometry(r, r, h, 6, 1)
  const top = new THREE.ConeGeometry(r, tip, 6, 1); top.translate(0, h / 2 + tip / 2, 0)
  const bot = new THREE.ConeGeometry(r, tip * rnd(0.8, 1.1), 6, 1); bot.rotateX(Math.PI); bot.translate(0, -h / 2 - tip / 2, 0)
  let g = mergeGeometries([body.toNonIndexed(), top.toNonIndexed(), bot.toNonIndexed()].map((x) => { x.deleteAttribute('uv'); x.deleteAttribute('normal'); return x }))
  // uneven facets: squash across, and nudge the two apexes off centre, like real points
  const P = g.attributes.position, sx = rnd(0.75, 1), sz = rnd(0.6, 0.9), ax = rnd(-0.25, 0.25), az = rnd(-0.2, 0.2)
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i) * sx, y = P.getY(i), z = P.getZ(i) * sz
    const k = Math.max(0, Math.abs(y) - h / 2) / tip
    x += ax * k * Math.sign(y); z += az * k
    P.setXYZ(i, x, y, z)
  }
  g.computeVertexNormals()
  g.center()
  return g
}

const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }

export function createCrystals(canvas, { count } = {}) {
  const renderer = makeRenderer(canvas, { alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200); camera.position.set(0, 0, 30)
  envFor(renderer, scene, 1.25)
  const key = new THREE.DirectionalLight('#ffffff', 2.2); key.position.set(-6, 10, 12); scene.add(key)
  const rim = new THREE.DirectionalLight('#f3c9d6', 1.4); rim.position.set(8, -4, -6); scene.add(rim)

  // two passes per crystal: inner facets first (back faces), then the outer skin, both see-through
  const inner = new THREE.MeshBasicMaterial({ color: '#f6f0fb', transparent: true, opacity: 0.16, side: THREE.BackSide, depthWrite: false })
  // reflections only, added on top: black base, mirror-bright facets with a thin-film rainbow, so the points sparkle
  const outer = new THREE.MeshPhysicalMaterial({ color: '#000000', metalness: 1, roughness: 0.04, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [250, 800],
    envMapIntensity: 0.72, ...ADD })
  // (ADD adds light only: colour adds, alpha stays, so dark reflections vanish instead of painting the crystal grey)

  const body = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, depthWrite: false })

  const edgeMat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false })
  seed = 7
  const n = count ?? (innerWidth < 700 ? 9 : 16)
  const items = []
  for (let i = 0; i < n; i++) {
    const g = crystalGeo()
    const grp = new THREE.Group()
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), edgeMat)
    grp.add(new THREE.Mesh(g, inner), new THREE.Mesh(g, body), new THREE.Mesh(g, outer), edges)
    const z = rnd(-14, 4)
    const s = rnd(0.65, 1.25) * (1 + (z + 14) / 40)
    grp.scale.setScalar(s)
    grp.rotation.set(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28))
    scene.add(grp)
    // keep them to the sides so the middle column of text stays clear
    const side = i % 2 ? 1 : -1
    items.push({ grp, z, page: (i + rnd(0.1, 0.9)) / n, x: side * rnd(0.62, 0.9), spin: new THREE.Vector3(rnd(-0.25, 0.25), rnd(-0.35, 0.35), rnd(-0.15, 0.15)), bob: rnd(0, 6.28), drift: rnd(0.75, 1.15) })
  }

  let W = 1, H = 1
  const resize = () => {
    W = innerWidth; H = innerHeight
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix()
  }
  resize(); addEventListener('resize', resize)

  const still = reduced()
  let raf = 0, last = performance.now(), t = 0
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt
    const docH = Math.max(document.documentElement.scrollHeight, H), sy = scrollY
    for (const it of items) {
      const dist = camera.position.z - it.z
      const halfH = Math.tan((camera.fov * Math.PI) / 360) * dist, halfW = halfH * camera.aspect
      // its spot on the page, in px from the top of the viewport, moving a little slower or faster than the page by depth
      const py = it.page * docH - sy * it.drift
      it.grp.position.set(it.x * halfW, halfH - (py / H) * 2 * halfH + (still ? 0 : Math.sin(t * 0.5 + it.bob) * 0.35), it.z)
      if (!still) { it.grp.rotation.x += it.spin.x * dt; it.grp.rotation.y += it.spin.y * dt; it.grp.rotation.z += it.spin.z * dt }
    }
    renderer.render(scene, camera)
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick) } }
  document.addEventListener('visibilitychange', vis)

  return {
    dispose() {
      cancelAnimationFrame(raf); removeEventListener('resize', resize); document.removeEventListener('visibilitychange', vis)
      scene.traverse((o) => { o.geometry?.dispose() }); inner.dispose(); outer.dispose(); body.dispose(); edgeMat.dispose(); renderer.dispose()
    },
  }
}
