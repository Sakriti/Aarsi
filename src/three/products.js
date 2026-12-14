import * as THREE from 'three'
import { glassMaterial } from './core'

const V = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y))
const lathe = (pts, seg = 64) => { const g = new THREE.LatheGeometry(V(pts), seg); g.computeVertexNormals(); return g }
// rounded profile helper: adds an arc between points for soft shoulders
function arc(cx, cy, r, a0, a1, n = 8) { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]) } return o }

const metal = (hex, rough = 0.22) => new THREE.MeshPhysicalMaterial({ color: hex, metalness: 1, roughness: rough, clearcoat: 0.6, clearcoatRoughness: 0.15 })
const satin = (hex) => new THREE.MeshPhysicalMaterial({ color: hex, metalness: 0, roughness: 0.38, sheen: 1, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.5, clearcoat: 0.4 })
const liquid = (hex, op = 0.85) => new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.15, transmission: 0.55, thickness: 0.8, ior: 1.35, transparent: true, opacity: op })

export const PRODUCTS = [
  { id: 'serum', make: dropper, tint: '#eec6c7', liq: '#f3b9c9', cap: '#d9b48a' },
  { id: 'pump', make: pump, tint: '#dbe6ee', liq: '#f7f4f1', cap: '#c8ccd4' },
  { id: 'jar', make: jar, tint: '#e8dff0', liq: '#fbf3f5', cap: '#cc8eb1' },
  { id: 'mist', make: mist, tint: '#cfe0ea', liq: '#bcd6e6', cap: '#738fbd' },
  { id: 'oil', make: dropper, tint: '#f1dcc0', liq: '#e9b86c', cap: '#2b2833' },
]

export function makeProduct(i) {
  const p = PRODUCTS[i % PRODUCTS.length]
  const g = p.make(p)
  g.userData.id = p.id
  return g
}

function dropper(p) {
  const g = new THREE.Group()
  const body = [[0, -1], [0.46, -1], ...arc(0.36, -0.9, 0.1, -Math.PI / 2, 0).slice(1), [0.46, 0.25], ...arc(0.18, 0.25, 0.28, 0, Math.PI / 2), [0.16, 0.53], [0.16, 0.66], [0, 0.66]]
  g.add(new THREE.Mesh(lathe(body), glassMaterial({ attenuationColor: new THREE.Color(p.tint), attenuationDistance: 1.2, thickness: 0.6, iridescence: 0.2 })))
  const liq = [[0, -0.94], [0.4, -0.94], [0.4, 0.05], [0, 0.05]]
  g.add(new THREE.Mesh(lathe(liq), liquid(p.liq)))
  const collar = [[0, 0.6], [0.2, 0.6], [0.21, 0.62], [0.21, 0.92], [0.2, 0.94], [0, 0.94]]
  g.add(new THREE.Mesh(lathe(collar), metal(p.cap)))
  const bulb = [[0, 0.93], [0.15, 0.93], [0.15, 1.15], ...arc(0, 1.15, 0.15, 0, Math.PI / 2)]
  g.add(new THREE.Mesh(lathe(bulb), satin('#f4eef2')))
  const pipette = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.02, 1.4, 16), glassMaterial({ thickness: 0.1 }))
  pipette.position.y = -0.15; g.add(pipette)
  return g
}

function pump(p) {
  const g = new THREE.Group()
  const body = [[0, -1.1], [0.42, -1.1], ...arc(0.34, -1.02, 0.08, -Math.PI / 2, 0).slice(1), [0.42, 0.55], ...arc(0.22, 0.55, 0.2, 0, Math.PI / 2), [0.12, 0.78], [0, 0.78]]
  g.add(new THREE.Mesh(lathe(body), glassMaterial({ attenuationColor: new THREE.Color(p.tint), attenuationDistance: 1.5, thickness: 0.5 })))
  g.add(new THREE.Mesh(lathe([[0, -1.04], [0.37, -1.04], [0.37, 0.35], [0, 0.35]]), liquid(p.liq, 0.92)))
  g.add(new THREE.Mesh(lathe([[0, 0.74], [0.17, 0.74], [0.17, 0.98], [0, 0.98]]), metal(p.cap)))
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 16), metal(p.cap)); stem.position.y = 1.08; g.add(stem)
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.16, 2, 2, 2), satin('#f6f3f5')); head.position.set(0.08, 1.22, 0); g.add(head)
  return g
}

function jar(p) {
  const g = new THREE.Group()
  const body = [[0, -0.45], [0.72, -0.45], ...arc(0.62, -0.35, 0.1, -Math.PI / 2, 0).slice(1), [0.72, 0.18], [0.6, 0.22], [0, 0.22]]
  g.add(new THREE.Mesh(lathe(body), glassMaterial({ attenuationColor: new THREE.Color(p.tint), attenuationDistance: 0.9, thickness: 1.2 })))
  g.add(new THREE.Mesh(lathe([[0, -0.36], [0.6, -0.36], [0.6, 0.12], [0, 0.18]]), satin(p.liq)))
  const lid = [[0, 0.2], [0.66, 0.2], ...arc(0.6, 0.48, 0.06, 0, Math.PI / 2), [0, 0.54]]
  g.add(new THREE.Mesh(lathe(lid), metal(p.cap, 0.3)))
  g.scale.setScalar(1.15)
  return g
}

function mist(p) {
  const g = new THREE.Group()
  const body = [[0, -1.15], [0.36, -1.15], ...arc(0.3, -1.09, 0.06, -Math.PI / 2, 0).slice(1), [0.36, 0.7], [0.3, 0.76], [0, 0.76]]
  g.add(new THREE.Mesh(lathe(body), glassMaterial({ attenuationColor: new THREE.Color(p.tint), attenuationDistance: 1.4, thickness: 0.4 })))
  g.add(new THREE.Mesh(lathe([[0, -1.09], [0.31, -1.09], [0.31, 0.1], [0, 0.1]]), liquid(p.liq, 0.7)))
  g.add(new THREE.Mesh(lathe([[0, 0.74], [0.38, 0.74], [0.38, 1.25], ...arc(0, 1.25, 0.38, 0, Math.PI / 2, 10)]), metal(p.cap, 0.35)))
  return g
}

export function dispose(obj) {
  obj.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()) })
}
