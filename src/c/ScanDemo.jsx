import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Canvas3D from './Canvas3D'
import { createScanHead } from '../three/ScanHead'
import { LANDMARKS, ZONES, meshEdges } from '../three/landmarks'
import { localScan } from './localScan'

const ZONE_NAMES = { forehead: 'Forehead', tzone: 'T-zone', cheekL: 'Left cheek', cheekR: 'Right cheek', undereye: 'Under the eyes', chin: 'Chin', lips: 'Around the lips' }

// What the demo face "shows". Observations only: no scores, no grades.
const DEMO = {
  zones: [
    { zone: 'forehead', seen: 'Fine dehydration lines catch the light', use: 'Hyaluronic serum', dose_g: 0.3, when: 'on damp skin' },
    { zone: 'tzone', seen: 'Shine builds by midday', use: 'Niacinamide 10% serum', dose_g: 0.35, when: 'mornings' },
    { zone: 'cheekL', seen: 'Tight, with a few flaky patches', use: 'Ceramide lotion', dose_g: 0.8, when: 'nights' },
    { zone: 'undereye', seen: 'Faint shadow where the skin is thinnest', use: 'Caffeine eye gel', dose_g: 0.1, when: 'tap it in' },
    { zone: 'chin', seen: 'A cluster of small clogged pores', use: 'Salicylic toner', dose_g: 0.5, when: 'alternate nights' },
  ],
  locked: ['cheekR', 'lips'],
  routine: [
    { step: 'Cleanse', product: 'Gel cleanser', dose_g: 1.0 },
    { step: 'Treat', product: 'Niacinamide serum', dose_g: 0.35 },
    { step: 'Moisturise', product: 'Ceramide lotion', dose_g: 0.8 },
    { step: 'Protect', product: 'Sunscreen SPF 50', dose_g: 1.2 },
  ],
}
// which side each callout sits on, and a nudge so neighbours don't collide
const LAYOUT = { forehead: [1, -8], tzone: [0, -34], cheekL: [0, 22], undereye: [1, -30], cheekR: [1, 26], chin: [1, 4], lips: [0, 14] }
const PHASES = ['Finding landmarks', 'Mapping 68 points', 'Reading the T-zone', 'Reading the cheeks', 'Matching to your shelf']

const PROMPT = `You are the skin-scan demo inside Aarsi, a concept smart vanity mirror for a student marketing project. Look at the attached photo.
If no clear, front-facing human face is visible, reply with exactly {"face":false}.
Otherwise reply with ONLY this JSON:
{"face":true,
 "points":{"leftEye":[x,y],"rightEye":[x,y],"mouth":[x,y]},
 "zones":[{"zone":"forehead|tzone|cheekL|cheekR|undereye|chin|lips","seen":"short phrase","use":"generic product type","dose_g":0.3,"when":"mornings|nights|alternate nights|on damp skin"}],
 "routine":[{"step":"Cleanse|Treat|Moisturise|Protect","product":"generic product type","dose_g":0.5}]}
points: centres of the eye on the image's left, the eye on the image's right, and the mouth, as fractions of image width and height (0 to 1, origin top-left).
zones: exactly 5 different zones. "seen" is what is visible on the skin (shine, dryness, flaking, redness, uneven tone, visible pores, texture, shadows), under 9 words, neutral and kind. "use" is a product type with no brand.
Never comment on attractiveness, age, weight, gender, ethnicity or identity. No medical diagnoses. No scores, ratings or percentages.
routine: 3 or 4 steps for tonight, dose_g between 0.1 and 2.0.`

const s = (v, n) => String(v ?? '').slice(0, n)
const num = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d }
function clean(r) {
  if (!r || r.face !== true || !Array.isArray(r.zones)) return null
  const seen = new Set()
  const zones = r.zones.filter((z) => ZONES[z.zone] && !seen.has(z.zone) && seen.add(z.zone)).slice(0, 5)
    .map((z) => ({ zone: z.zone, seen: s(z.seen, 70), use: s(z.use, 40), dose_g: Math.round(num(z.dose_g, 0.1, 2, 0.3) * 100) / 100, when: s(z.when, 24) }))
  if (zones.length < 3) return null
  const pt = (p, d) => (Array.isArray(p) && p.length === 2 ? [num(p[0], 0, 1, d[0]), num(p[1], 0, 1, d[1])] : d)
  const P = r.points || {}
  const points = { leftEye: pt(P.leftEye, [0.38, 0.42]), rightEye: pt(P.rightEye, [0.62, 0.42]), mouth: pt(P.mouth, [0.5, 0.68]) }
  const routine = (Array.isArray(r.routine) ? r.routine : DEMO.routine).slice(0, 4).map((x) => ({ step: s(x.step, 14), product: s(x.product, 40), dose_g: Math.round(num(x.dose_g, 0.1, 2, 0.5) * 20) / 20 }))
  return { zones, routine, points, locked: Object.keys(ZONES).filter((k) => !seen.has(k)).slice(0, 2) }
}

// Fit the template mesh onto a photo from three points (two eyes and the mouth).
function mapper(pts, rect) {
  const toPx = ([x, y]) => [rect.x + x * rect.w, rect.y + y * rect.h]
  const L = toPx(pts.leftEye), R = toPx(pts.rightEye), M = toPx(pts.mouth)
  const tL = [-0.69, 1.64], tR = [0.54, 1.64], tM = [-0.07, 0.38]
  const tMid = [(tL[0] + tR[0]) / 2, (tL[1] + tR[1]) / 2], iMid = [(L[0] + R[0]) / 2, (L[1] + R[1]) / 2]
  const tv = [tR[0] - tL[0], -(tR[1] - tL[1])], iv = [R[0] - L[0], R[1] - L[1]]
  const sc = Math.hypot(...iv) / Math.hypot(...tv), th = Math.atan2(iv[1], iv[0]) - Math.atan2(tv[1], tv[0])
  const tDown = Math.hypot(tM[0] - tMid[0], tM[1] - tMid[1]) * sc, iDown = Math.hypot(M[0] - iMid[0], M[1] - iMid[1])
  const k = Math.min(1.5, Math.max(0.7, iDown / tDown))
  const c = Math.cos(th), sn = Math.sin(th)
  return ([x, y]) => { const dx = (x - tMid[0]) * sc, dy = -(y - tMid[1]) * sc * k; return [iMid[0] + dx * c - dy * sn, iMid[1] + dx * sn + dy * c] }
}
function coverRect(img, box) {
  const ir = img.naturalWidth / img.naturalHeight, br = box.width / box.height
  const w = ir > br ? box.height * ir : box.width, h = ir > br ? box.height : box.width / ir
  return { x: (box.width - w) / 2, y: (box.height - h) / 2, w, h }
}

export default function ScanDemo({ onRoutine }) {
  const [src, setSrc] = useState({ kind: 'demo' })
  const [stage, setStage] = useState('ready') // ready | scanning | done | noface
  const [phase, setPhase] = useState(0)
  const [pct, setPct] = useState(0)
  const [res, setRes] = useState(null)
  const [live, setLive] = useState(false)
  const [note, setNote] = useState('')
  const [sample, setSample] = useState(null)
  const sceneRef = useRef(null), bubbles = useRef({}), overlay = useRef(null), imgRef = useRef(null), frameRef = useRef(null)
  const blobRef = useRef(null), videoRef = useRef(null), streamRef = useRef(null), fileRef = useRef(null), mapRef = useRef(null)

  useEffect(() => {
    let alive = true
    window.claude?.use?.('sample').then(async (sm) => {
      if (!alive || !sm) return
      try { const l = await sm.limits(); if (l?.images) setSample(() => sm) } catch { /* no image reads here */ }
    }).catch(() => {})
    return () => { alive = false; stopCam() }
  }, [])

  const place = (k, x, y) => { const el = bubbles.current[k]; if (el) el.style.transform = `translate(${x}px, ${y}px)` }
  const stopCam = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null }
  const reset = () => { setStage('ready'); setRes(null); setPct(0); setPhase(0); setNote(''); mapRef.current = null; clearOverlay() }
  const clearOverlay = () => { const c = overlay.current; if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height) }

  const startCamera = async () => {
    reset(); sceneRef.current?.clear()
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 960 } })
      streamRef.current = st; setSrc({ kind: 'video' })
      setTimeout(() => { if (videoRef.current) { videoRef.current.srcObject = st; videoRef.current.play().catch(() => {}) } }, 50)
    } catch {
      setNote('This page can’t open your camera inside Claude. Upload a selfie, or use the demo face. The live camera works once the site has its own web address.')
    }
  }
  const pickFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return
    stopCam(); reset(); blobRef.current = f; setSrc({ kind: 'img', url: URL.createObjectURL(f) })
  }
  const useDemo = () => { stopCam(); reset(); blobRef.current = null; setSrc({ kind: 'demo' }) }

  // 2D mesh over a photo, swept top to bottom
  const drawPhotoMesh = (points, k) => {
    const c = overlay.current, img = imgRef.current, box = frameRef.current?.getBoundingClientRect()
    if (!c || !img || !box) return
    const dpr = Math.min(2, devicePixelRatio || 1); c.width = box.width * dpr; c.height = box.height * dpr
    const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, box.width, box.height)
    const m = mapper(points, coverRect(img, box)); mapRef.current = m
    const P = LANDMARKS.map(m), ys = P.map((p) => p[1]), y0 = Math.min(...ys) - 20, y1 = Math.max(...ys) + 20, cut = y0 + (y1 - y0) * k
    x.lineWidth = 1; x.strokeStyle = 'rgba(168,195,212,.75)'
    for (const [a, b] of meshEdges(LANDMARKS)) { if (P[a][1] > cut || P[b][1] > cut) continue; x.beginPath(); x.moveTo(...P[a]); x.lineTo(...P[b]); x.stroke() }
    for (const p of P) { if (p[1] > cut) continue; x.fillStyle = 'rgba(219,136,164,.95)'; x.beginPath(); x.arc(p[0], p[1], 2.4, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(p[0], p[1], 1, 0, 7); x.fill() }
    if (k < 1) { const g = x.createLinearGradient(0, cut - 40, 0, cut); g.addColorStop(0, 'rgba(238,198,199,0)'); g.addColorStop(1, 'rgba(238,198,199,.5)'); x.fillStyle = g; x.fillRect(0, cut - 40, box.width, 40); x.fillStyle = 'rgba(255,230,238,.95)'; x.fillRect(0, cut - 1, box.width, 2) }
    for (const [kz, z] of Object.entries(ZONES)) { const [px, py] = m(z); place(kz, px, py) }
  }

  const run = async () => {
    let blob = blobRef.current
    if (src.kind === 'video' && videoRef.current) {
      const v = videoRef.current, c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight
      const x = c.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(v, 0, 0)
      blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85)); blobRef.current = blob
      setSrc({ kind: 'img', url: URL.createObjectURL(blob) }); stopCam()
    }
    setStage('scanning'); setRes(null); setLive(false); setNote('')
    const D = 3800, t0 = performance.now()
    if (src.kind === 'demo') sceneRef.current?.scan()
    const tick = () => { const k = Math.min(1, (performance.now() - t0) / D); setPct(Math.round(k * 100)); setPhase(Math.min(PHASES.length - 1, Math.floor(k * PHASES.length))); if (k < 1) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)

    let out = null, fromClaude = false, fromDevice = false, noFace = false
    const wait = new Promise((r) => setTimeout(r, D))
    if (blob && sample) {
      try {
        const r = await sample.json(PROMPT, { images: [blob], modelTier: 'default' })
        if (r && r.face === false) noFace = true; else { out = clean(r); fromClaude = !!out }
      } catch (e) { if (e?.code !== 'not_granted') setNote('The live read didn’t come through, so this is a sample read.') }
    }
    if (blob && !out && !noFace) {
      try {
        const r = await localScan(blob)
        if (r && r.face === false) noFace = true; else { out = clean(r); fromDevice = !!out }
      } catch { setNote('The on-device scan couldn’t load here, so this is a sample read.') }
    }
    if (blob) { // sweep the mesh while we wait
      const pts = out?.points || { leftEye: [0.39, 0.43], rightEye: [0.61, 0.43], mouth: [0.5, 0.68] }
      const t1 = performance.now(), sweep = () => { const k = Math.min(1, (performance.now() - t1) / 1800); drawPhotoMesh(pts, k); if (k < 1) requestAnimationFrame(sweep) }
      requestAnimationFrame(sweep)
    }
    await wait
    if (noFace) { setStage('noface'); clearOverlay(); return }
    const final = out || { ...DEMO }
    setRes(final); setLive(fromClaude ? 'claude' : fromDevice ? 'device' : false); setStage('done'); onRoutine?.(final.routine)
  }

  const shown = res ? new Map(res.zones.map((z) => [z.zone, z])) : new Map()
  return (
    <div className="scan">
      <div className="scan-stage smoke">
        <div className="scan-frame" ref={frameRef}>
          {src.kind === 'demo' && <Canvas3D create={(c) => (sceneRef.current = createScanHead(c, { place }))} className="scan-3d" label="A matte sculpted face, slowly turning" />}
          {src.kind === 'video' && <video ref={videoRef} className="scan-media mirror" playsInline muted />}
          {src.kind === 'img' && <img ref={imgRef} className="scan-media" src={src.url} alt="Your photo" />}
          <canvas ref={overlay} className="scan-overlay" aria-hidden="true" />
          {Object.keys(ZONES).map((k) => {
            const z = shown.get(k), locked = res?.locked?.includes(k)
            const [right, dy] = LAYOUT[k]
            return (
              <div key={k} ref={(el) => (bubbles.current[k] = el)} style={{ '--dy': dy + 'px' }} className={'zb' + (right ? ' r' : ' l') + (stage === 'done' && (z || locked) ? ' on' : '')} aria-hidden={!(stage === 'done' && (z || locked))}>
                <span className="zb-dot" />
                <span className="zb-line" />
                <span className={'zb-tag' + (locked ? ' lock' : '')}>
                  {locked ? <><LockIco /> Unlocks on day 7</> : z ? <><b>{ZONE_NAMES[k]}</b>{z.seen}</> : null}
                </span>
              </div>
            )
          })}
          {stage === 'scanning' && <div className="scan-hud" role="status"><b className="mono">{pct}%</b><span>{PHASES[phase]}</span></div>}
        </div>
        <div className="scan-ctl">
          <button className={'chip' + (src.kind === 'demo' ? ' on' : '')} onClick={useDemo}>Demo face</button>
          <button className={'chip' + (src.kind === 'img' ? ' on' : '')} onClick={() => fileRef.current?.click()}>Upload a selfie</button>
          <button className={'chip' + (src.kind === 'video' ? ' on' : '')} onClick={startCamera}>Live camera</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickFile} />
          <button className="btn glow scan-go" disabled={stage === 'scanning'} onClick={run}>{stage === 'done' ? 'Scan again' : stage === 'scanning' ? 'Scanning…' : 'Start scan'}</button>
        </div>
        {note && <p className="scan-note" role="alert">{note}</p>}
        <p className="fine on-dark">{sample ? 'Uploads go to Claude for a one-off cosmetic read once you agree. Nothing is stored on this page.' : 'Uploads are read on this device by a small face model. Your photo never leaves the browser.'} Not medical advice.</p>
      </div>

      <div className="scan-out">
        <AnimatePresence mode="wait">
          {stage === 'done' && res ? (
            <motion.div key="r" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
              <p className="kicker">{live === 'claude' ? 'Read by Claude from your photo' : live === 'device' ? 'Read on this device from your photo' : src.kind === 'demo' ? 'Demo face' : 'Sample read'}</p>
              <h3 className="h3 gt">Five zones. Five matches from your shelf.</h3>
              <ul className="zones">
                {res.zones.map((z, i) => (
                  <motion.li key={z.zone} className="smoke zl" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 * i }}>
                    <div><b>{ZONE_NAMES[z.zone]}</b><span>{z.seen}</span></div>
                    <div className="zl-use"><span>{z.use}</span><b className="mono">{z.dose_g.toFixed(2)} g</b><small>{z.when}</small></div>
                  </motion.li>
                ))}
              </ul>
              <div className="vault">
                <div className="vault-cards" aria-hidden="true">
                  {['Barrier map, 14 days', 'What clashes on your shelf', 'When each bottle runs out'].map((t) => (
                    <div key={t} className="smoke vc"><b>{t}</b><i /><i /><i /></div>))}
                </div>
                <div className="vault-copy">
                  <LockIco big />
                  <p className="h4">The glass noticed more than this.</p>
                  <p>Two more zones and three reports stay sealed until your tray has weighed a week of your routine.</p>
                </div>
              </div>
            </motion.div>
          ) : stage === 'noface' ? (
            <motion.div key="n" className="smoke pad" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <p className="h4">No face found</p><p>Try a front-facing photo in soft, even light.</p>
            </motion.div>
          ) : (
            <motion.div key="i" className="scan-intro" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <p className="kicker">Live demo</p>
              <h3 className="h3 gt">Let it read the face. Then it reads the shelf.</h3>
              <p>The scan maps 68 points, picks out five zones and matches each one to a product type with an exact dose. It names what it sees. It never grades it.</p>
              <p>Use the demo face, upload a selfie, or try the camera.</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {stage === 'done' && res && <DoseGame routine={res.routine} />}
    </div>
  )
}

function LockIco({ big }) {
  return <svg width={big ? 26 : 13} height={big ? 26 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
}

function DoseGame({ routine }) {
  const [i, setI] = useState(0)
  const [g, setG] = useState(0)
  const [pouring, setPouring] = useState(false)
  const [verdict, setVerdict] = useState(null)
  const [xp, setXp] = useState(0)
  const [streak, setStreak] = useState(0)
  const [done, setDone] = useState([])
  const raf = useRef(0), start = useRef(0), base = useRef(0), gRef = useRef(0)
  const step = routine[i], target = step?.dose_g ?? 0.5, max = Math.max(1, target * 2)
  const begin = (e) => {
    e.preventDefault(); if (pouring || done.includes(i)) return
    setVerdict(null); setPouring(true); start.current = performance.now(); base.current = g
    const rate = target / 1.6
    const tick = () => { const t = (performance.now() - start.current) / 1000; const v = Math.min(max, base.current + rate * t * (0.6 + 0.4 * Math.min(1, t))); gRef.current = v; setG(v); raf.current = requestAnimationFrame(tick) }
    raf.current = requestAnimationFrame(tick)
  }
  const end = () => {
    if (!pouring) return
    cancelAnimationFrame(raf.current); setPouring(false)
    const v = gRef.current, d = v - target, a = Math.abs(d)
    let vd
    if (a <= target * 0.08) vd = { k: 'perfect', t: 'Perfect dose', s: `${v.toFixed(2)} g of ${target.toFixed(2)} g`, xp: 100 }
    else if (a <= target * 0.2) vd = { k: 'close', t: 'Close', s: `${d > 0 ? 'A touch over' : 'A touch under'}: ${v.toFixed(2)} g`, xp: 40 }
    else vd = { k: 'miss', t: d > 0 ? 'Too much' : 'Not enough', s: `${v.toFixed(2)} g, target ${target.toFixed(2)} g`, xp: 0 }
    setVerdict(vd); setXp((x) => x + vd.xp); setStreak((st) => (vd.k === 'perfect' ? st + 1 : 0))
    if (vd.k !== 'miss') setDone((dn) => [...dn, i])
  }
  const next = () => { setI((n) => Math.min(routine.length - 1, n + 1)); gRef.current = 0; setG(0); setVerdict(null) }
  const retry = () => { gRef.current = 0; setG(0); setVerdict(null) }
  const allDone = done.length === routine.length
  const fill = Math.min(100, (g / max) * 100), mark = (target / max) * 100
  return (
    <motion.div className="dose smoke" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
      <div className="dose-head">
        <div><p className="kicker">Dose challenge</p><p className="h4">{allDone ? 'Routine complete' : `${step.step}: ${step.product}`}</p></div>
        <div className="xp"><b className="mono">{xp}</b><span>XP</span><b className="mono">{streak}</b><span>streak</span></div>
      </div>
      <div className="steps-row">{routine.map((r, k) => <span key={k} className={'st' + (done.includes(k) ? ' ok' : '') + (k === i ? ' cur' : '')}>{r.step}</span>)}</div>
      <div className="dose-body">
        <div className="tube" aria-hidden="true">
          <span className="liquid" style={{ height: fill + '%' }} />
          <span className="target" style={{ bottom: mark + '%' }}><em>{target.toFixed(2)} g</em></span>
        </div>
        <div className="dose-ctl">
          <p className="grams mono" aria-live="off">{g.toFixed(2)}<small> g</small></p>
          <AnimatePresence mode="wait">
            {verdict && <motion.p key={verdict.t + xp} className={'verdict ' + verdict.k} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>{verdict.t}<span>{verdict.s}{verdict.xp ? `, +${verdict.xp} XP` : ''}</span></motion.p>}
          </AnimatePresence>
          {!allDone && !verdict && (
            <button className={'pour' + (pouring ? ' on' : '')} onPointerDown={begin} onPointerUp={end} onPointerLeave={end}
              onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && begin(e)} onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && end()}>
              {pouring ? 'Pouring…' : 'Hold to pour'}
            </button>
          )}
          {verdict && !allDone && (verdict.k === 'miss' ? <button className="btn ghost" onClick={retry}>Try again</button> : <button className="btn glow" onClick={next}>Next product</button>)}
          {allDone && <p className="tip">That’s tonight done. On Aarsi, the tray does this for every bottle, every day.</p>}
        </div>
      </div>
    </motion.div>
  )
}
