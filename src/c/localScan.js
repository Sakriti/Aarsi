// On-device skin read: finds the face with a small landmark model, then measures each zone's pixels.
// Nothing leaves the browser. Observations only, no scores.
let ready = null
function load() {
  if (!ready) {
    ready = (async () => {
      const api = await import('@vladmandic/face-api')
      const base = import.meta.env.BASE_URL + 'models'
      await api.nets.ssdMobilenetv1.loadFromUri(base)
      await api.nets.tinyFaceDetector.loadFromUri(base)
      await api.nets.faceLandmark68Net.loadFromUri(base)
      return api
    })()
    ready.catch(() => { ready = null })
  }
  return ready
}

function toCanvas(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob), img = new Image()
    img.onload = () => {
      const k = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight))
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
      c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c)
    }
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image')) }
    img.src = url
  })
}

const mean = (pts) => pts.reduce((a, p) => [a[0] + p.x / pts.length, a[1] + p.y / pts.length], [0, 0])

// stats for a box: luminance, redness, shine fraction, fine texture
function stats(ctx, cx, cy, w, h, W, H) {
  const x0 = Math.max(0, Math.round(cx - w / 2)), y0 = Math.max(0, Math.round(cy - h / 2))
  const x1 = Math.min(W, Math.round(cx + w / 2)), y1 = Math.min(H, Math.round(cy + h / 2))
  const bw = x1 - x0, bh = y1 - y0
  if (bw < 4 || bh < 4) return null
  const d = ctx.getImageData(x0, y0, bw, bh).data
  const L = new Float32Array(bw * bh)
  let sL = 0, sL2 = 0, sR = 0, n = 0
  for (let i = 0; i < bw * bh; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]
    const l = 0.299 * r + 0.587 * g + 0.114 * b
    L[i] = l; sL += l; sL2 += l * l; sR += (r - g) / (r + g + 1); n++
  }
  const mL = sL / n, sd = Math.sqrt(Math.max(0, sL2 / n - mL * mL))
  let tex = 0, tn = 0
  for (let y = 1; y < bh - 1; y++) for (let x = 1; x < bw - 1; x++) {
    const i = y * bw + x
    const avg = (L[i - 1] + L[i + 1] + L[i - bw] + L[i + bw]) / 4
    tex += Math.abs(L[i] - avg); tn++
  }
  return { L: L, mL, sd, red: sR / n, tex: tex / Math.max(1, tn) }
}
const shineFrac = (s, thr) => { let c = 0; for (const l of s.L) if (l > thr) c++; return c / s.L.length }

const OBS = {
  shine: { use: 'Niacinamide 10% serum', dose_g: 0.35, when: 'mornings', say: ['A little shine here', 'Shine gathers here', 'Strong shine builds here'] },
  red: { use: 'Centella soothing gel', dose_g: 0.4, when: 'nights', say: ['A hint of warmth in tone', 'Some redness shows here', 'Clear redness across this area'] },
  dark: { use: 'Caffeine eye gel', dose_g: 0.1, when: 'tap it in', say: ['A faint shadow under the eyes', 'Shadow where the skin is thinnest', 'Deep shadowing under the eyes'] },
  texture: { use: 'Salicylic toner', dose_g: 0.5, when: 'alternate nights', say: ['Slight texture catches the light', 'Visible pores and texture', 'Pronounced pores and texture'] },
  uneven: { use: 'Vitamin C serum', dose_g: 0.3, when: 'mornings', say: ['Tone shifts a little here', 'Uneven tone in patches', 'Marked unevenness in tone'] },
  dull: { use: 'Hyaluronic serum', dose_g: 0.3, when: 'on damp skin', say: ['Looks a touch flat and dry', 'Dull, could use hydration', 'Dry and dull, needs water'] },
  calm: { use: 'Light gel moisturiser', dose_g: 0.6, when: 'nights', say: ['Even and calm, keep it simple'] },
}
const ALLOWED = {
  forehead: ['shine', 'texture', 'uneven', 'dull'], tzone: ['shine', 'texture', 'red'], cheekL: ['red', 'texture', 'uneven', 'dull'],
  cheekR: ['red', 'texture', 'uneven', 'dull'], undereye: ['dark', 'dull'], chin: ['texture', 'red', 'shine'],
}

export async function localScan(blob) {
  const api = await load()
  const c = await toCanvas(blob), W = c.width, H = c.height, ctx = c.getContext('2d', { willReadFrequently: true })
  let det = await api.detectSingleFace(c, new api.SsdMobilenetv1Options({ minConfidence: 0.35 })).withFaceLandmarks()
  if (det) det.strong = true
  if (!det) for (const [inputSize, scoreThreshold] of [[416, 0.4], [608, 0.25], [320, 0.2], [224, 0.15]]) {
    det = await api.detectSingleFace(c, new api.TinyFaceDetectorOptions({ inputSize, scoreThreshold })).withFaceLandmarks()
    if (det) break
  }
  if (!det) return { face: false }
  if (!det) return { face: false }
  const fb = det.detection.box
  // small, low-confidence boxes are usually not faces
  if (fb.width < W * 0.12 || (!det.strong && fb.width < W * 0.2 && det.detection.score < 0.6)) return { face: false }
  const p = det.landmarks.positions
  const eL = mean(p.slice(36, 42)), eR = mean(p.slice(42, 48)), mo = mean(p.slice(48, 68))
  const ed = Math.hypot(eR[0] - eL[0], eR[1] - eL[1])
  if (!(mo[1] > eL[1] && mo[1] > eR[1]) || ed < fb.width * 0.22 || ed > fb.width * 0.75) return { face: false }
  const browY = Math.min(...p.slice(17, 27).map((q) => q.y))
  const lerp = (a, b, t) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]
  const box = {
    forehead: [(eL[0] + eR[0]) / 2, browY - ed * 0.2, ed * 0.8, ed * 0.24],
    tzone: [(p[27].x + p[30].x) / 2, (p[27].y + p[30].y) / 2, ed * 0.22, Math.abs(p[30].y - p[27].y) * 0.9],
    cheekL: [...lerp(p[2], p[31], 0.45), ed * 0.36, ed * 0.36],
    cheekR: [...lerp(p[14], p[35], 0.45), ed * 0.36, ed * 0.36],
    undereyeL: [eL[0], eL[1] + ed * 0.26, ed * 0.34, ed * 0.13],
    undereyeR: [eR[0], eR[1] + ed * 0.26, ed * 0.34, ed * 0.13],
    chin: [...lerp(p[57], p[8], 0.5), ed * 0.4, Math.abs(p[8].y - p[57].y) * 0.55],
  }
  const S = {}
  for (const [k, b] of Object.entries(box)) S[k] = stats(ctx, b[0], b[1], b[2], b[3], W, H)
  const skin = ['forehead', 'cheekL', 'cheekR', 'chin'].map((k) => S[k]).filter(Boolean)
  if (skin.length < 2) return { face: false }
  const fL = skin.reduce((a, s) => a + s.mL, 0) / skin.length
  const fSd = skin.reduce((a, s) => a + s.sd, 0) / skin.length
  const fRed = skin.reduce((a, s) => a + s.red, 0) / skin.length
  const fTex = skin.reduce((a, s) => a + s.tex, 0) / skin.length
  // skin check: real skin is warmer than grey (R above G), and eyes sit above the mouth
  if (fRed < 0.04) return { face: false }
  const thr = Math.min(250, fL + 1.8 * fSd + 12)
  const ue = [S.undereyeL, S.undereyeR].filter(Boolean)
  if (ue.length) S.undereye = { mL: ue.reduce((a, s) => a + s.mL, 0) / ue.length, sd: ue[0].sd, red: ue[0].red, tex: ue[0].tex, L: ue[0].L }

  // each metric divided by the level where it becomes "noticeable"
  const metric = (k, s) => ({
    shine: shineFrac(s, thr) / 0.05,
    red: (s.red - fRed + 0.008) / 0.028 + Math.max(0, fRed - 0.13) / 0.06,
    dark: Math.max(0, (fL - s.mL) / fL) / 0.1,
    texture: (s.tex / Math.max(0.5, fTex)) / 1.12 * (s.tex > 2.2 ? 1 : 0.7),
    uneven: (s.sd / Math.max(1, s.mL)) / 0.15,
    dull: Math.max(0, 1 - shineFrac(s, thr) / 0.01) * Math.max(0, (fL - s.mL + 18) / 40) * (s.tex < fTex ? 1.1 : 0.8),
  })
  const zones = []
  for (const [z, allow] of Object.entries(ALLOWED)) {
    const s = S[z]; if (!s) continue
    const m = metric(z, s)
    let best = 'calm', bv = 0
    for (const k of allow) if (m[k] > bv) { bv = m[k]; best = k }
    if (bv < 0.75) best = 'calm'
    const o = OBS[best], lvl = best === 'calm' ? 0 : bv < 1.4 ? 0 : bv < 2.2 ? 1 : 2
    zones.push({ zone: z, seen: o.say[Math.min(lvl, o.say.length - 1)], use: o.use, dose_g: o.dose_g, when: o.when, k: best, v: best === 'calm' ? 0 : bv })
  }
  zones.sort((a, b) => b.v - a.v)
  const top = zones.slice(0, 5)
  const lead = top.find((z) => z.k !== 'calm')
  const oily = top.filter((z) => z.k === 'shine').length >= 2
  const routine = [
    { step: 'Cleanse', product: oily ? 'Gel cleanser' : 'Cream cleanser', dose_g: 1.0 },
    ...(lead ? [{ step: 'Treat', product: lead.use, dose_g: lead.dose_g }] : []),
    { step: 'Moisturise', product: oily ? 'Light gel moisturiser' : 'Ceramide lotion', dose_g: oily ? 0.6 : 0.8 },
    { step: 'Protect', product: 'Sunscreen SPF 50', dose_g: 1.2 },
  ]
  return {
    face: true,
    points: { leftEye: [eL[0] / W, eL[1] / H], rightEye: [eR[0] / W, eR[1] / H], mouth: [mo[0] / W, mo[1] / H] },
    zones: top.map(({ k, v, ...z }) => z),
    routine,
  }
}
