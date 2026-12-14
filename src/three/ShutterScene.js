import * as THREE from 'three'
import { makeRenderer, envFor, loop, fit, reduced } from './core'

// The camera module of Aarsi Long: a pearl-pink bezel, an eight-blade iris and a dark lens behind it.
// open: 0 = shut, 1 = fully open. Without a user value it breathes open and shut on its own.
const N = 8, RI = 1.0, RO = 1.55, OPEN = 0.8

function bladeGeo() {
  // inner edge on y = 0; the blade lies above it. One end is swept so the overlaps read as a pinwheel.
  const s = new THREE.Shape()
  s.moveTo(-0.22, 0); s.lineTo(1.42, 0)
  s.quadraticCurveTo(1.5, 0.4, 1.2, 0.76)
  s.lineTo(0.05, 0.76)
  s.quadraticCurveTo(-0.3, 0.4, -0.22, 0)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 16 })
  return g
}

export function createShutter(canvas) {
  const host = canvas.parentElement
  const renderer = makeRenderer(canvas, { alpha: true })
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100); camera.position.set(0, 0, 8)
  envFor(renderer, scene, 1.05)
  const key = new THREE.DirectionalLight('#fff', 1.6); key.position.set(-3, 5, 6); scene.add(key)

  const rig = new THREE.Group(); scene.add(rig)

  // bezel: a thick pearl disc with a hole, bevelled on both lips
  const ring = new THREE.Shape(); ring.absarc(0, 0, RO, 0, Math.PI * 2)
  const hole = new THREE.Path(); hole.absarc(0, 0, RI, 0, Math.PI * 2, true); ring.holes.push(hole)
  const bezel = new THREE.Mesh(
    new THREE.ExtrudeGeometry(ring, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 8, curveSegments: 96 }),
    new THREE.MeshPhysicalMaterial({ color: '#f7d6e1', metalness: 0.5, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.12, sheen: 1, sheenColor: '#ffffff', sheenRoughness: 0.45, iridescence: 0.25, iridescenceIOR: 1.3 }))
  bezel.position.z = 0.02; rig.add(bezel)
  // a thin champagne lip where the blades meet the bezel
  const lip = new THREE.Mesh(new THREE.TorusGeometry(RI + 0.02, 0.05, 16, 96), new THREE.MeshPhysicalMaterial({ color: '#f3dcc0', metalness: 1, roughness: 0.18 }))
  lip.position.z = 0.4; rig.add(lip)

  // iris blades: dark satin metal, each a step further forward and slightly tipped, so they overlap like shingles
  const bladeMat = new THREE.MeshPhysicalMaterial({ color: '#9a90a6', metalness: 1, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25 })
  const bg = bladeGeo()
  const blades = Array.from({ length: N }, (_, i) => {
    const arm = new THREE.Group(); arm.rotation.z = (i / N) * Math.PI * 2
    const b = new THREE.Mesh(bg, bladeMat); b.position.z = 0; b.rotation.y = -0.09
    arm.add(b); rig.add(arm)
    return b
  })

  // depth-only ring just in front of the blades: hides any blade tip that reaches past the bezel
  const maskShape = new THREE.Shape(); maskShape.absarc(0, 0, 4, 0, Math.PI * 2)
  const mh = new THREE.Path(); mh.absarc(0, 0, RO - 0.05, 0, Math.PI * 2, true); maskShape.holes.push(mh)
  const mask = new THREE.Mesh(new THREE.ShapeGeometry(maskShape, 96), new THREE.MeshBasicMaterial({ colorWrite: false }))
  mask.position.z = 0.15; mask.renderOrder = -1; rig.add(mask)

  // lens: a black glass dome with coloured coating rings, seen through the iris
  const lens = new THREE.Group(); lens.position.z = -0.55; rig.add(lens)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(RI + 0.05, RI + 0.05, 0.5, 64, 1, true), new THREE.MeshStandardMaterial({ color: '#0d0b10', roughness: 0.6, side: THREE.BackSide }))
  barrel.rotation.x = Math.PI / 2; barrel.position.z = 0.25; lens.add(barrel)
  const back = new THREE.Mesh(new THREE.CircleGeometry(RI + 0.05, 64), new THREE.MeshStandardMaterial({ color: '#0a090c', roughness: 0.7 }))
  lens.add(back)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.78, 64, 32, 0, Math.PI * 2, 0, 0.75),
    new THREE.MeshPhysicalMaterial({ color: '#06050a', metalness: 0, roughness: 0.04, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [250, 700], envMapIntensity: 1.6 }))
  dome.rotation.x = Math.PI / 2; dome.position.z = -0.42; dome.scale.z = 0.6; lens.add(dome)
  ;[0.32, 0.52].forEach((r, k) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 96), new THREE.MeshBasicMaterial({ color: k ? '#7f6fae' : '#d98fb0', transparent: true, opacity: 0.55 }))
    m.position.z = 0.12 + k * 0.02; lens.add(m)
  })

  let user = null, open = 0.5
  const setR = (o) => { const r = -0.06 + o * (OPEN + 0.06); blades.forEach((b) => (b.position.y = r)) }

  let px = 0, py = 0
  const onMove = (e) => { const b = host.getBoundingClientRect(); px = ((e.clientX - b.left) / b.width - 0.5) * 2; py = ((e.clientY - b.top) / b.height - 0.5) * 2 }
  host.addEventListener('pointermove', onMove)

  const still = reduced()
  const render = (t) => {
    if (user === null) {
      // open, hold, shut, hold
      const c = (t % 6) / 6
      const target = still ? 0.55 : c < 0.38 ? 1 : c < 0.5 ? 1 - (c - 0.38) / 0.12 : c < 0.88 ? 0 : (c - 0.88) / 0.12
      open += (target - open) * 0.09
    } else open += (user - open) * 0.25
    setR(open)
    rig.rotation.y += ((still ? 0 : 0.28 * Math.sin(t * 0.4)) + px * 0.25 - rig.rotation.y) * 0.05
    rig.rotation.x += ((still ? 0 : 0.12 * Math.cos(t * 0.33)) + py * 0.2 - rig.rotation.x) * 0.05
    renderer.render(scene, camera)
  }
  const resize = () => fit(renderer, camera, host)
  resize()
  const ro = new ResizeObserver(resize); ro.observe(host)
  setR(open); renderer.render(scene, camera)
  const stop = loop(host, render)

  return {
    setOpen(v) { user = v },
    release() { user = null },
    dispose() {
      stop(); ro.disconnect(); host.removeEventListener('pointermove', onMove)
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.() })
      renderer.dispose()
    },
  }
}
