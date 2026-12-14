import * as THREE from 'three'
import { makeRenderer, envFor, auraPlane, glassMaterial, loop, fit, reduced } from './core'

// Inflatable foil-balloon letters in clear pink glass.
// Each letter is drawn as one or more fat strokes. A stroke is a tube with a slightly flattened
// cross-section (like two foil sheets welded together), a shallow weld groove running down both sides,
// rounded ends, and a crimped, scalloped seal on every end that is not buried inside another stroke.

const R = 0.31          // tube radius (letters are 2 units tall)
const DEPTH = 0.74      // front-to-back flattening of the cross-section
const FILLET = 0.34     // radius a sharp corner is rounded to, so the fat letter never pinches inside

const LETTERS = {
  A: [[[-0.94, -1], [0, 1], [0.94, -1]], [[-0.5, -0.42], [0.5, -0.42]]],
  R: [[[-0.6, -1], [-0.6, 1], [0.08, 1], 'arc', [0.08, 0.02], [-0.6, 0.02]], [[-0.02, 0.02], [0.68, -1]]],
  S: [{ smooth: [[0.66, 0.66], [0.34, 0.98], [-0.26, 1], [-0.64, 0.68], [-0.5, 0.2], [0, 0], [0.5, -0.2], [0.66, -0.68], [0.28, -1], [-0.34, -0.98], [-0.66, -0.66]] }],
  I: [[[0, 1], [0, -1]]],
  T: [[[-0.75, 1], [0.75, 1]], [[0, 1], [0, -1]]],
  E: [[[0.62, 1], [-0.58, 1], [-0.58, -1], [0.62, -1]], [[-0.58, 0], [0.45, 0]]],
}

function strokeCurve(s) {
  const v = (p) => new THREE.Vector3(p[0], p[1], 0)
  if (s.smooth) return new THREE.CatmullRomCurve3(s.smooth.map(v), false, 'centripetal')
  const path = new THREE.CurvePath(), P = s.map((p) => (p === 'arc' ? { arc: true } : v(p)))
  let cur = P[0].clone()
  for (let i = 1; i < P.length; i++) {
    const p = P[i]
    if (p.arc) { // a half-circle bowl, bulging to +x, from P[i-1] down to P[i+1]
      const a = P[i - 1], b = P[i + 1], c = a.clone().add(b).multiplyScalar(0.5), rad = a.distanceTo(b) / 2, pts = []
      for (let k = 0; k <= 24; k++) { const t = Math.PI / 2 - (Math.PI * k) / 24; pts.push(new THREE.Vector3(c.x + rad * Math.cos(t), c.y + rad * Math.sin(t), 0)) }
      path.add(new THREE.CatmullRomCurve3(pts)); cur = b.clone(); i++; continue
    }
    const next = P[i + 1] && !P[i + 1].arc ? P[i + 1] : null
    if (next) {
      const d1 = cur.clone().sub(p).normalize(), d2 = next.clone().sub(p).normalize()
      const ang = d1.angleTo(d2), tl = Math.min(FILLET / Math.tan(ang / 2), cur.distanceTo(p) * 0.5, next.distanceTo(p) * 0.5)
      const q1 = p.clone().addScaledVector(d1, tl), q2 = p.clone().addScaledVector(d2, tl)
      // circular arc from q1 to q2, centred on the corner's bisector
      const bis = d1.clone().add(d2).normalize(), rf = tl * Math.tan(ang / 2), c = p.clone().addScaledVector(bis, Math.hypot(tl, rf))
      const a0 = Math.atan2(q1.y - c.y, q1.x - c.x); let a1 = Math.atan2(q2.y - c.y, q2.x - c.x)
      let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI
      const arc = []; for (let k = 0; k <= 16; k++) { const t = a0 + (da * k) / 16; arc.push(new THREE.Vector3(c.x + rf * Math.cos(t), c.y + rf * Math.sin(t), 0)) }
      path.add(new THREE.LineCurve3(cur, q1)); path.add(new THREE.CatmullRomCurve3(arc)); cur = q2
    } else { path.add(new THREE.LineCurve3(cur, p.clone())); cur = p.clone() }
  }
  return path
}

// ---- fused letter surface -------------------------------------------------------------------
// Every stroke of a letter is a distance field (a fat line, flattened front to back). The strokes are
// blended with a smooth minimum, so joints swell into each other like one balloon, and the surface is
// pulled out of the field with naive surface nets. A shallow weld groove is pressed in along the sides.
const H = 0.029   // grid step
const SQUARE = 2.6 // >2 flattens the front into a foil-balloon face with soft shoulders
const BLEND = 0.09

function segDist2(px, py, pts) {
  let best = 1e9
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x - ax, by = pts[i + 1].y - ay
    const t = Math.max(0, Math.min(1, ((px - ax) * bx + (py - ay) * by) / (bx * bx + by * by || 1)))
    const dx = px - ax - bx * t, dy = py - ay - by * t, d = dx * dx + dy * dy
    if (d < best) best = d
  }
  return Math.sqrt(best)
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }

function letterGeometry(curves) {
  const polys = curves.map((c) => c.getSpacedPoints(Math.max(40, Math.round(c.getLength() * 40))))
  const box = new THREE.Box3(); polys.flat().forEach((p) => box.expandByPoint(p))
  const pad = R + 0.08
  const x0 = box.min.x - pad, y0 = box.min.y - pad, z0 = -(R * DEPTH + 0.08)
  const nx = Math.ceil((box.max.x - box.min.x + 2 * pad) / H) + 1, ny = Math.ceil((box.max.y - box.min.y + 2 * pad) / H) + 1, nz = Math.ceil((-2 * z0) / H) + 1
  // 2D distance to each stroke, once per column
  const d2 = polys.map((pts) => { const a = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) a[j * nx + i] = segDist2(x0 + i * H, y0 + j * H, pts); return a })
  const F = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i
  for (let k = 0; k < nz; k++) {
    const z = z0 + k * H, zz = z / DEPTH, groove = 0.03 * Math.exp(-((z / 0.045) ** 2))
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let f = 1e9
      for (const a of d2) { const d = (a[j * nx + i] ** SQUARE + Math.abs(zz) ** SQUARE) ** (1 / SQUARE) - R; f = f > 1e8 ? d : smin(f, d, BLEND) }
      F[at(i, j, k)] = f + groove
    }
  }
  // naive surface nets
  const vid = new Int32Array(nx * ny * nz).fill(-1), V = []
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = corners.map(([a, b, c]) => F[at(i + a, j + b, k + c)])
    let mask = 0; v.forEach((x, n) => { if (x < 0) mask |= 1 << n })
    if (mask === 0 || mask === 255) continue
    let sx = 0, sy = 0, sz = 0, n = 0
    for (const [e0, e1] of edges) {
      if ((v[e0] < 0) === (v[e1] < 0)) continue
      const t = v[e0] / (v[e0] - v[e1]), A = corners[e0], B = corners[e1]
      sx += A[0] + (B[0] - A[0]) * t; sy += A[1] + (B[1] - A[1]) * t; sz += A[2] + (B[2] - A[2]) * t; n++
    }
    vid[at(i, j, k)] = V.length / 3
    V.push(x0 + (i + sx / n) * H, y0 + (j + sy / n) * H, z0 + (k + sz / n) * H)
  }
  const I = []
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c) }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s0 = F[at(i, j, k)] < 0
    if (s0 !== (F[at(i + 1, j, k)] < 0)) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], s0)
    if (s0 !== (F[at(i, j + 1, k)] < 0)) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], s0)
    if (s0 !== (F[at(i, j, k + 1)] < 0)) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], s0)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I)
  // normals straight from the field, so the glass shades perfectly smooth
  const samp = (x, y, z) => {
    const fi = (x - x0) / H, fj = (y - y0) / H, fk = (z - z0) / H
    const i = Math.min(nx - 2, Math.max(0, Math.floor(fi))), j = Math.min(ny - 2, Math.max(0, Math.floor(fj))), k = Math.min(nz - 2, Math.max(0, Math.floor(fk)))
    const u = fi - i, w = fj - j, q = fk - k, L = (a, b, t) => a + (b - a) * t
    return L(L(L(F[at(i, j, k)], F[at(i + 1, j, k)], u), L(F[at(i, j + 1, k)], F[at(i + 1, j + 1, k)], u), w),
      L(L(F[at(i, j, k + 1)], F[at(i + 1, j, k + 1)], u), L(F[at(i, j + 1, k + 1)], F[at(i + 1, j + 1, k + 1)], u), w), q)
  }
  const N = new Float32Array(V.length), e = H * 0.6
  for (let n = 0; n < V.length; n += 3) {
    const x = V[n], y = V[n + 1], z = V[n + 2]
    const gx = samp(x + e, y, z) - samp(x - e, y, z), gy = samp(x, y + e, z) - samp(x, y - e, z), gz = samp(x, y, z + e) - samp(x, y, z - e)
    const l = Math.hypot(gx, gy, gz) || 1; N[n] = gx / l; N[n + 1] = gy / l; N[n + 2] = gz / l
  }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  return g
}

// The crimped heat seal at an open end: a thin scalloped fan lying in the weld plane, wrapping the cap.
function crimp(P, dir) {
  const sh = new THREE.Shape(), N = 64, bumps = 9
  for (let i = 0; i <= N; i++) {
    const al = -Math.PI / 2 + (Math.PI * i) / N
    const r = R * (1.0 + 0.085 * (0.5 + 0.5 * Math.cos(bumps * 2 * (al + Math.PI / 2) + Math.PI)))
    const x = Math.cos(al) * r, y = Math.sin(al) * r
    i ? sh.lineTo(x, y) : sh.moveTo(x, y)
  }
  for (let i = N; i >= 0; i--) { const al = -Math.PI / 2 + (Math.PI * i) / N; sh.lineTo(Math.cos(al) * R * 0.72, Math.sin(al) * R * 0.72) }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 4 })
  g.translate(0, 0, -0.0225)
  const side = new THREE.Vector3(-dir.y, dir.x, 0)
  g.applyMatrix4(new THREE.Matrix4().makeBasis(dir, side, new THREE.Vector3(0, 0, 1)).setPosition(P))
  return g
}

// Lays the word out at once (cheap), and returns the heavy per-letter surface builds as jobs to run one at a time.
export function buildWord(text, mat, crimpMat = mat) {
  const g = new THREE.Group(), jobs = []
  const letters = [...text].map((ch) => {
    const curves = LETTERS[ch].map(strokeCurve)
    const box = new THREE.Box3(); curves.forEach((c) => c.getSpacedPoints(60).forEach((p) => box.expandByPoint(p)))
    return { curves, box }
  })
  const gap = 2 * R + 0.14
  const total = letters.reduce((s, l) => s + (l.box.max.x - l.box.min.x), 0) + gap * (letters.length - 1)
  let x = -total / 2
  for (const l of letters) {
    const lg = new THREE.Group(); lg.position.x = x - l.box.min.x; lg.visible = false
    jobs.push(() => {
      lg.add(new THREE.Mesh(letterGeometry(l.curves), mat))
      // a crimped seal on every open end; an end buried in the letter (in another stroke, or further along its own) gets none
      const samples = l.curves.map((c) => c.getSpacedPoints(200).map((p, n, arr) => ({ p, s: (n / (arr.length - 1)) * c.getLength() })))
      l.curves.forEach((c, ci) => {
        ;[[0, -1], [1, 1]].forEach(([u, sgn]) => {
          const P = c.getPointAt(u), sEnd = u * c.getLength()
          const buried = samples.some((pts, k) => pts.some((q) => (k !== ci || Math.abs(q.s - sEnd) > 3 * R) && q.p.distanceTo(P) < R * 1.05))
          if (!buried) lg.add(new THREE.Mesh(crimp(P, c.getTangentAt(u).setZ(0).normalize().multiplyScalar(sgn)), crimpMat))
        })
      })
      lg.visible = true; lg.userData.born = performance.now()
    })
    g.add(lg); x += l.box.max.x - l.box.min.x + gap
  }
  g.userData.width = total + 2 * R
  g.userData.jobs = jobs
  return g
}

export function createWord(canvas) {
  const host = canvas.parentElement
  const renderer = makeRenderer(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100); camera.position.set(0, 0.2, 15); camera.lookAt(0, 0, 0)
  envFor(renderer, scene, 1.15)
  const aura = auraPlane(40, 20, { light: 0.55 }); aura.position.z = -8; scene.add(aura)
  const l1 = new THREE.DirectionalLight('#fff', 1.4); l1.position.set(3, 6, 7); scene.add(l1)

  // clear pink glass: nearly colourless where thin, deepening to rose where the light travels further
  const mat = glassMaterial({
    color: new THREE.Color('#ffffff'), roughness: 0.0, ior: 1.5, thickness: 1.2, dispersion: 0.15,
    attenuationColor: new THREE.Color('#e86f98'), attenuationDistance: 1.5, iridescence: 0, clearcoat: 1, clearcoatRoughness: 0.0,
    specularIntensity: 1, envMapIntensity: 2.1,
  })
  // Real glass looks clear where you look straight through it and deepens to rose at the rims, where light
  // skims through far more material. three.js uses one thickness for the whole object, so vary it with the view angle.
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <transmission_fragment>', THREE.ShaderChunk.transmission_fragment.replace(
      'material.thickness = thickness;',
      'float ndvT = saturate( dot( normal, geometryViewDir ) ); material.thickness = thickness * mix( 2.5, 0.45, pow( ndvT, 0.8 ) );'))
  }
  const crimpMat = glassMaterial({ color: new THREE.Color('#ffe6ee'), roughness: 0.02, ior: 1.5, thickness: 0.9, attenuationColor: new THREE.Color('#e86f98'), attenuationDistance: 0.7, iridescence: 0, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 2 })
  const word = buildWord('AARSI', mat, crimpMat)
  // build the letters one after another so the page never stalls, each one popping in as it is ready
  const queue = [...word.userData.jobs]
  const next = () => { const job = queue.shift(); if (!job) return; job(); setTimeout(next, 30) }
  const kick = setTimeout(next, 60)
  const rig = new THREE.Group(); rig.add(word); scene.add(rig)

  let px = 0, py = 0, sx = 0, sy = 0
  const onMove = (e) => { const r = host.getBoundingClientRect(); px = ((e.clientX - r.left) / r.width) * 2 - 1; py = ((e.clientY - r.top) / r.height) * 2 - 1 }
  host.addEventListener('pointermove', onMove, { passive: true })

  const resize = () => {
    const { w, h } = fit(renderer, camera, host)
    const visH = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360), visW = visH * (w / h)
    const k = Math.min(visH * 0.55 / 2.7, (visW * 0.78) / word.userData.width)
    rig.scale.setScalar(k)
    // transmission thickness shrinks with the object, so a small (phone) logo would go pale; keep the tint constant
    mat.thickness = 1.15 / k; crimpMat.thickness = 0.85 / k
    aura.scale.set(Math.max(1, visW / 36), Math.max(1, visH / 18), 1)
  }
  resize(); const ro = new ResizeObserver(resize); ro.observe(host)
  const still = reduced()

  const stop = loop(host, (t) => {
    const T = still ? 2 : t
    aura.material.uniforms.uT.value = T
    sx += (px - sx) * 0.05; sy += (py - sy) * 0.05
    rig.rotation.y = Math.sin(T * 0.35) * 0.18 + sx * 0.3
    rig.rotation.x = 0.08 + sy * 0.1
    const now = performance.now()
    word.children.forEach((lg, i) => {
      const k = lg.userData.born ? Math.min(1, (now - lg.userData.born) / 700) : 0, e = 1 - Math.pow(1 - k, 3)
      lg.scale.setScalar(0.6 + 0.4 * e + 0.06 * Math.sin(e * Math.PI))
      lg.position.y = Math.sin(T * 0.9 + i * 0.8) * 0.05 - (1 - e) * 0.4; lg.rotation.z = Math.sin(T * 0.7 + i) * 0.015
    })
    renderer.render(scene, camera)
  })
  return { dispose() { clearTimeout(kick); queue.length = 0; stop(); ro.disconnect(); host.removeEventListener('pointermove', onMove); renderer.dispose() } }
}
