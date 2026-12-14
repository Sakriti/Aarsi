import * as THREE from 'three'
import { LoopSubdivision } from 'three-subdivide'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import faceB64, { VERTS, INDICES, EYE_INDICES } from './femaleData.js'

const ss = THREE.MathUtils.smoothstep
const bell = (v, c, w) => Math.exp(-Math.pow((v - c) / w, 2))

function decode() {
  const bin = Uint8Array.from(atob(faceB64), (c) => c.charCodeAt(0)).buffer
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(new Float32Array(bin, 0, VERTS * 3)), 3))
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(new Uint16Array(bin, VERTS * 12, INDICES)), 1))
  return g
}

// Keep the face and ears; drop the back of the skull with a plane that rises to the hairline.
// Keep only the largest connected piece, so stray islands (bits of earlobe left by the cut) disappear.
function largestPiece(g) {
  const I = g.index.array, par = new Int32Array(g.attributes.position.count).map((_, i) => i)
  const f = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a }
  for (let t = 0; t < I.length; t += 3) { par[f(I[t + 1])] = f(I[t]); par[f(I[t + 2])] = f(I[t]) }
  const size = new Map(); for (let t = 0; t < I.length; t += 3) { const r = f(I[t]); size.set(r, (size.get(r) || 0) + 1) }
  let best = -1, bn = 0; size.forEach((n, r) => { if (n > bn) { bn = n; best = r } })
  const out = []; for (let t = 0; t < I.length; t += 3) if (f(I[t]) === best) out.push(I[t], I[t + 1], I[t + 2])
  g.setIndex(out); return g
}

function cutMask(g) {
  g.computeBoundingBox()
  const { min, max } = g.boundingBox, H = max.y - min.y, D = max.z - min.z, P = g.attributes.position
  const W2 = Math.max(-min.x, max.x)
  // front of the face only: no back of the head, and nothing out at the sides where the ears sit
  const keep = (i) => {
    const yn = (P.getY(i) - min.y) / H, zn = (P.getZ(i) - min.z) / D, xn = Math.abs(P.getX(i)) / W2
    const ear = ss(yn, 0.22, 0.32) * (1 - ss(yn, 0.68, 0.78))
    return zn > 0.2 + 0.1 * (1 - bell(yn, 0.48, 0.16)) + 0.42 * ss(yn, 0.66, 0.92)
  }
  const src = g.index.array, out = []
  for (let i = 0; i < src.length; i += 3) if (keep(src[i]) && keep(src[i + 1]) && keep(src[i + 2])) out.push(src[i], src[i + 1], src[i + 2])
  g.setIndex(out)
  return g
}

// Push the scan toward a slender, feminine head: narrow skull, small chin, fine nose, fuller lips.
function sculpt(g) {
  g.computeBoundingBox()
  const { min, max } = g.boundingBox, H = max.y - min.y, D = max.z - min.z, W = max.x - min.x
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const yn = (y - min.y) / H, zn = (z - min.z) / D, xn = Math.abs(x) / (W / 2)
    let sx = 0.97
    sx *= 1 - 0.14 * (1 - ss(yn, 0.04, 0.4)) * ss(zn, 0.35, 0.85)                        // softly tapered jaw, small chin
    sx *= 1 + 0.05 * bell(yn, 0.45, 0.08) * ss(zn, 0.55, 0.85) * ss(xn, 0.3, 0.7)          // full, high cheekbones
    x *= sx
    const nose = bell(yn, 0.45, 0.09) * ss(zn, 0.86, 0.97) * Math.exp(-Math.pow(x / 0.3, 2))
    x *= 1 - 0.28 * nose
    z -= 0.05 * nose * ss(yn, 0.4, 0.5)                                                   // a smaller, straighter tip
    // fuller lips that stay on the lips: the philtrum above keeps its groove
    const lipLine = 0.27
    const lips = bell(yn, lipLine, 0.032) * ss(zn, 0.84, 0.96) * Math.exp(-Math.pow(x / 0.5, 2))
    z += 0.09 * lips
    y += 0.035 * lips * Math.tanh((yn - lipLine) / 0.015)
    const philtrum = bell(yn, lipLine + 0.065, 0.025) * ss(zn, 0.88, 0.97) * Math.exp(-Math.pow(x / 0.09, 2))
    z -= 0.025 * philtrum
    z -= 0.08 * bell(yn, 0.6, 0.06) * ss(zn, 0.72, 0.95)                                  // lighter, smoother brow
    p.setXYZ(i, x, y, z)
  }
  return g
}

// Neck and sloping shoulders: a lathe flattened front to back below the collarbone.
function bust(neckZ) {
  const pts = [
    [0.001, -4.2], [2.35, -4.2], [2.55, -3.5], [2.65, -2.7], [2.6, -2.2], [2.3, -1.75], [1.65, -1.35],
    [1.05, -0.95], [0.8, -0.55], [0.72, 0.0], [0.74, 0.7], [0.95, 1.4], [1.05, 1.9], [0.6, 2.35], [0.001, 2.45],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  const curve = new THREE.SplineCurve(pts)
  const g = new THREE.LatheGeometry(curve.getPoints(90), 120)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), k = 1 - ss(y, -1.9, -0.6)
    p.setZ(i, p.getZ(i) * (1 - 0.48 * k))
  }
  g.translate(0, 0, neckZ)
  g.computeVertexNormals()
  return g
}

// A coiled glass bun at the crown.
function bun(center, axis) {
  axis = axis.clone().normalize()
  const u = new THREE.Vector3(1, 0, 0).cross(axis).normalize(), v = axis.clone().cross(u).normalize()
  const pts = []
  for (let i = 0; i <= 160; i++) {
    const t = i / 160, a = t * Math.PI * 2 * 2.7, r = 0.62 * (1 - 0.62 * t), h = 0.12 + 0.42 * Math.sin(t * Math.PI * 0.9)
    pts.push(center.clone().addScaledVector(axis, h).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r))
  }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.21, 24, false)
  const core = new THREE.SphereGeometry(0.5, 40, 28)
  core.scale(1, 1, 0.8)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis)
  core.applyQuaternion(q); core.translate(...center.clone().addScaledVector(axis, 0.2).toArray())
  return [g, core]
}

// Taubin smoothing on the skull only: removes the scan's faceting without shrinking the face.
function smoothSkull(g, iters = 6) {
  const P = g.attributes.position, idx = g.index.array, n = P.count
  const nb = Array.from({ length: n }, () => new Set())
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b) }
  g.computeBoundingBox(); const { min, max } = g.boundingBox, H = max.y - min.y, D = max.z - min.z
  const w = new Float32Array(n)
  for (let i = 0; i < n; i++) { const yn = (P.getY(i) - min.y) / H, zn = (P.getZ(i) - min.z) / D; w[i] = 0.55 }
  const tmp = new Float32Array(n * 3)
  for (let it = 0; it < iters * 2; it++) {
    const lam = it % 2 ? -0.53 : 0.5
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, z = 0, k = 0
      for (const j of nb[i]) { x += P.getX(j); y += P.getY(j); z += P.getZ(j); k++ }
      const f = lam * w[i]
      tmp[i * 3] = P.getX(i) + (k ? (x / k - P.getX(i)) * f : 0)
      tmp[i * 3 + 1] = P.getY(i) + (k ? (y / k - P.getY(i)) * f : 0)
      tmp[i * 3 + 2] = P.getZ(i) + (k ? (z / k - P.getZ(i)) * f : 0)
    }
    P.array.set(tmp)
  }
  P.needsUpdate = true
  return g
}

// Relax the cut edge so it reads as one smooth line instead of a saw-tooth.
function smoothRim(g, iters = 40) {
  const idx = g.index.array, P = g.attributes.position, count = new Map()
  const key = (a, b) => (a < b ? a + '_' + b : b + '_' + a)
  for (let i = 0; i < idx.length; i += 3) for (const [a, b] of [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]], [idx[i + 2], idx[i]]]) count.set(key(a, b), (count.get(key(a, b)) || 0) + 1)
  const nb = new Map()
  for (const [k, c] of count) if (c === 1) { const [a, b] = k.split('_').map(Number); (nb.get(a) || nb.set(a, []).get(a)).push(b); (nb.get(b) || nb.set(b, []).get(b)).push(a) }
  // find the longest boundary loop: the outer edge of the mask (eye and mouth openings are left alone)
  const seen = new Set(); let outer = []
  for (const v of nb.keys()) {
    if (seen.has(v)) continue
    const loop = [], stack = [v]
    while (stack.length) { const u = stack.pop(); if (seen.has(u)) continue; seen.add(u); loop.push(u); for (const w of nb.get(u)) if (!seen.has(w)) stack.push(w) }
    if (loop.length > outer.length) outer = loop
  }
  const on = new Set(outer)
  for (let it = 0; it < iters; it++) {
    const next = new Map()
    for (const v of on) {
      const ns = nb.get(v); if (ns.length !== 2) continue
      const [a, b] = ns
      next.set(v, [0, 1, 2].map((c) => 0.5 * P.getComponent(v, c) + 0.25 * (P.getComponent(a, c) + P.getComponent(b, c))))
    }
    for (const [v, q] of next) P.setXYZ(v, q[0], q[1], q[2])
  }
  P.needsUpdate = true
  return g
}

// Give the mask real thickness: an inner skin and a wall around every opening, so it reads as one solid piece of glass.
function solidify(g, t) {
  const m = g
  m.computeVertexNormals()
  const P = m.attributes.position, N = m.attributes.normal, n = P.count, idx = m.index.array
  // local thickness: where the surface is thin (the ear flap), the inner skin stays inside it
  const probe = new THREE.Mesh(m, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3()
  const out = new Float32Array(n * 6)
  for (let i = 0; i < n; i++) {
    o.set(P.getX(i), P.getY(i), P.getZ(i)); d.set(-N.getX(i), -N.getY(i), -N.getZ(i)).normalize()
    rc.set(o.clone().addScaledVector(d, 1e-3), d); rc.far = t * 3
    const h = rc.intersectObject(probe, false)[0]
    const ti = h ? Math.min(t, h.distance * 0.42) : t
    out[i * 3] = o.x; out[i * 3 + 1] = o.y; out[i * 3 + 2] = o.z
    out[(n + i) * 3] = o.x + d.x * ti; out[(n + i) * 3 + 1] = o.y + d.y * ti; out[(n + i) * 3 + 2] = o.z + d.z * ti
  }
  const I = [], edges = new Map()
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2]
    I.push(a, b, c, c + n, b + n, a + n)
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = u < v ? u + '_' + v : v + '_' + u; const e = edges.get(k); if (e) e.c++; else edges.set(k, { u, v, c: 1 }) }
  }
  for (const { u, v, c } of edges.values()) if (c === 1) I.push(v, u, u + n, v, u + n, v + n)
  const s = new THREE.BufferGeometry()
  s.setAttribute('position', new THREE.BufferAttribute(out, 3)); s.setIndex(I)
  return s
}

let cached
const part = (g, from, to) => {
  const p = new THREE.BufferGeometry()
  p.setAttribute('position', g.attributes.position); p.setIndex(Array.from(g.index.array.slice(from, to)))
  return mergeVertices(p.toNonIndexed(), 1e-4)
}
export function buildFemale(subdiv = 2) {
  if (cached) return cached
  let g = sculpt(decode())
  g.computeBoundingBox()
  const bb = g.boundingBox, H = bb.max.y - bb.min.y, s = 4.5 / H
  const c = bb.getCenter(new THREE.Vector3())
  g.translate(-c.x, -bb.max.y, -c.z); g.scale(s, s, s); g.translate(0, 3.95, 0)
  const n = g.index.count
  let eyes = part(g, 0, EYE_INDICES)
  let head = cutMask(part(g, EYE_INDICES, n))
  head = smoothRim(smoothSkull(mergeVertices(head.toNonIndexed(), 1e-4), 3))
  head = solidify(head, 0.16)                                   // solid glass first, then smooth it all together
  // subdivision hands back loose triangles; weld them so normals are shared and the glass shades smooth instead of faceted
  head = LoopSubdivision.modify(head, subdiv, { split: false, preserveEdges: false }); for (const k of Object.keys(head.attributes)) if (k !== "position") head.deleteAttribute(k); head = mergeVertices(head, 1e-4)
  head.computeVertexNormals()
  eyes = LoopSubdivision.modify(eyes, 1, { split: false, preserveEdges: false }); for (const k of Object.keys(eyes.attributes)) if (k !== "position") eyes.deleteAttribute(k); eyes = mergeVertices(eyes, 1e-4); eyes.computeVertexNormals()
  cached = { head, eyes }
  return cached
}
