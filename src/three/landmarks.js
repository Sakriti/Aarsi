// Face landmarks in the head model's front view (object units). Contours follow the reference style:
// brows, eyes, nose, lips, jaw, plus a few cheek and forehead anchors.
const ell = (cx, cy, rx, ry, n, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * Math.PI * 2; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] })
const arc = (pts) => pts

export const LANDMARKS = [
  // brows
  ...arc([[-1.05, 1.92], [-0.88, 2.0], [-0.68, 2.03], [-0.48, 2.0], [-0.3, 1.94]]),
  ...arc([[0.14, 1.94], [0.32, 2.0], [0.52, 2.03], [0.72, 2.0], [0.9, 1.92]]),
  // eyes
  ...ell(-0.69, 1.64, 0.3, 0.1, 10),
  ...ell(0.54, 1.64, 0.3, 0.1, 10),
  // nose: bridge, tip, wings
  [-0.1, 1.72], [-0.1, 1.5], [-0.11, 1.3], [-0.12, 1.1], [-0.36, 0.98], [-0.24, 0.92], [-0.11, 0.94], [0.02, 0.92], [0.14, 0.98], [-0.42, 1.12], [0.2, 1.12],
  // lips
  ...ell(-0.07, 0.38, 0.44, 0.15, 12),
  [-0.07, 0.42], [-0.3, 0.42], [0.16, 0.42],
  // jaw and chin
  [-1.38, 1.15], [-1.33, 0.7], [-1.2, 0.3], [-1.0, -0.08], [-0.72, -0.38], [-0.4, -0.54], [-0.08, -0.58], [0.25, -0.54], [0.57, -0.38], [0.86, -0.08], [1.06, 0.3], [1.18, 0.7], [1.24, 1.15],
  // cheeks
  [-0.98, 1.2], [-0.95, 0.82], [-0.7, 0.62], [0.82, 1.2], [0.8, 0.82], [0.56, 0.62],
  // cheek and under-eye fill
  [-0.95, 1.45], [0.78, 1.45], [-0.55, 1.36], [0.4, 1.36], [-0.62, 0.95], [0.46, 0.95], [-0.45, 0.06], [0.3, 0.06], [-0.08, 0.0], [-0.08, -0.26],
  // forehead
  [-0.95, 2.35], [-0.5, 2.5], [-0.08, 2.56], [0.36, 2.5], [0.8, 2.35], [-0.08, 2.2],
]

export const ZONES = {
  forehead: [-0.08, 2.48], tzone: [-0.11, 1.22], cheekL: [-0.98, 0.95], cheekR: [0.84, 0.95], undereye: [0.54, 1.38], chin: [-0.08, -0.36], lips: [-0.07, 0.2],
}

// Bowyer–Watson triangulation, returns unique edges [i, j]; long edges are dropped.
export function meshEdges(P, maxLen = 0.62) {
  const pts = P.map(([x, y]) => ({ x, y }))
  const big = 100, st = [{ x: -big, y: -big }, { x: big, y: -big }, { x: 0, y: big }]
  const all = [...pts, ...st], n = pts.length
  let tris = [[n, n + 1, n + 2]]
  const circ = (t) => {
    const [a, b, c] = t.map((i) => all[i]); const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y))
    const ux = ((a.x ** 2 + a.y ** 2) * (b.y - c.y) + (b.x ** 2 + b.y ** 2) * (c.y - a.y) + (c.x ** 2 + c.y ** 2) * (a.y - b.y)) / d
    const uy = ((a.x ** 2 + a.y ** 2) * (c.x - b.x) + (b.x ** 2 + b.y ** 2) * (a.x - c.x) + (c.x ** 2 + c.y ** 2) * (b.x - a.x)) / d
    return { x: ux, y: uy, r: (a.x - ux) ** 2 + (a.y - uy) ** 2 }
  }
  for (let i = 0; i < n; i++) {
    const p = all[i], bad = [], keep = []
    for (const t of tris) { const c = circ(t); ((p.x - c.x) ** 2 + (p.y - c.y) ** 2 < c.r ? bad : keep).push(t) }
    const edges = new Map()
    for (const t of bad) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const k = a < b ? a + ',' + b : b + ',' + a; edges.set(k, (edges.get(k) || 0) + 1) }
    tris = keep
    for (const [k, c] of edges) if (c === 1) { const [a, b] = k.split(',').map(Number); tris.push([a, b, i]) }
  }
  const out = new Set()
  for (const t of tris) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
    if (a >= n || b >= n) continue
    const d = Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y); if (d > maxLen) continue
    out.add(a < b ? a + ',' + b : b + ',' + a)
  }
  return [...out].map((k) => k.split(',').map(Number))
}
