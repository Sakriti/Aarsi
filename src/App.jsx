import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { FINISHES, MODELS, SPECS, RECS, inr } from './data'
import FolderMenu, { FolderTabs } from './c/FolderMenu'
import Canvas3D from './c/Canvas3D'
import ScanDemo from './c/ScanDemo'
import { createHero } from './three/HeroScene'
import { createPhone } from './three/PhoneScene'
import { createTray } from './three/TrayScene'
import { createShutter } from './three/ShutterScene'
import { createCrystals } from './three/CrystalField'
import { createWater } from './three/WaterScene'

const SHAPE = { base: 'Just the tray: five weighing slots, and your phone shows the readings.', lite: 'The mirror drops into a dock at the back of the tray, and lifts out to hang on a wall. A daylight ring light lights your face the same way every week.', long: 'A taller mirror on a longer, heavier tray with seven slots, a daylight ring light and a camera at the top.' }

// Flat drawing of the chosen Aarsi for the order summary (keeps the page to one 3D view of the product)
function Silhouette({ model, finish }) {
  const f = FINISHES[finish], long = model === 'long', mir = model !== 'base'
  const tw = long ? 250 : 200, mh = long ? 170 : 110, mw = long ? 70 : 64
  return (
    <svg className="sphoto sil" viewBox="0 0 320 220" role="img" aria-label={`${MODELS.find((x) => x.id === model).name} in ${f.name.toLowerCase()}`}>
      {mir && <rect x={160 - mw / 2} y={196 - mh} width={mw} height={mh} rx={long ? 14 : 13} fill={f.base} />}
      {mir && <rect x={160 - mw / 2 + 4} y={196 - mh + (long ? 10 : 4)} width={mw - 8} height={mh - (long ? 14 : 8)} rx={long ? 10 : 10} fill="#eef0f6" />}
      {long && <circle cx="160" cy={196 - mh + 5} r="2" fill="#0d0b10" />}
      <rect x={160 - tw / 2} y="188" width={tw} height="18" rx="9" fill={f.base} />
      <rect x={160 - tw / 2} y="188" width={tw} height="5" rx="2.5" fill={f.light} opacity=".7" />
    </svg>)
}

// One 3D Aarsi that follows the chosen model and finish
function Tray({ model, finish, className, label }) {
  const api = useRef(null)
  useEffect(() => { api.current?.setModel(model) }, [model])
  useEffect(() => { api.current?.setFinish(finish) }, [finish])
  return <Canvas3D className={className} label={label} create={(c) => (api.current = createTray(c, { model, finish }))} />
}

const up = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.7, ease: [0.2, 0.7, 0.2, 1] } }

function Finish({ finish, setFinish, id }) {
  return (
    <div className="fin" role="radiogroup" aria-label="Finish">
      {Object.entries(FINISHES).map(([k, f]) => (
        <button key={k} role="radio" aria-checked={finish === k} className="fin-b" style={{ '--fc': f.base, '--fl': f.light }} onClick={() => setFinish(k)}>
          {finish === k && <motion.span layoutId={'fin-' + id} className="fin-aura" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
          <span className="fin-n">{f.name}</span>
        </button>
      ))}
    </div>
  )
}

function Water() {
  const ref = useRef(null)
  useEffect(() => {
    let api
    try { api = createWater(ref.current) } catch (e) { console.warn('background failed', e) }
    return () => api?.dispose()
  }, [])
  return <canvas ref={ref} className="crystals" aria-hidden="true" />
}

function Crystals() {
  const ref = useRef(null)
  useEffect(() => {
    let api
    try { api = createCrystals(ref.current) } catch (e) { console.warn('crystals failed', e) }
    return () => api?.dispose()
  }, [])
  return <canvas ref={ref} className="crystals" aria-hidden="true" />
}

function Shutter() {
  const api = useRef(null)
  const [v, setV] = useState(null)
  const move = (e) => { const n = +e.target.value; setV(n); api.current?.setOpen(n / 100) }
  return (
    <section className="sec shut" id="shutter">
      <motion.div {...up} className="shut-in">
        <Canvas3D className="shut-3d" label="The camera shutter on Aarsi Long, opening and closing" create={(c) => (api.current = createShutter(c))} />
        <h2 className="h3 gt center">A shutter you can close.</h2>
        <label className="shut-sl">
          <span>Shut</span>
          <input type="range" min="0" max="100" value={v ?? 50} onChange={move} aria-label="Open or close the shutter" />
          <span>Open</span>
        </label>
      </motion.div>
    </section>
  )
}

function Hero({ onRevealed }) {
  const [shown, setShown] = useState(false)
  const [pct, setPct] = useState(0)
  const api = useRef(null)
  const reveal = useCallback(() => { setShown(true); onRevealed?.() }, [onRevealed])
  return (
    <section className="hero" id="top">
      <Canvas3D className="hero-3d" label="A glass face turning slowly while a pink laser scans it"
        create={(c) => (api.current = createHero(c, { onReveal: reveal, onProgress: setPct }))}
        fallback={<div className="hero-fallback" />} />
      <AnimatePresence>
        {!shown && (
          <motion.div className="intro-hud" exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
            <span className="mono">{pct > 0 ? `Reading the glass  ${pct}%` : 'Something is looking back'}</span>
            <button className="skip" onClick={() => api.current?.skip()}>Skip</button>
          </motion.div>
        )}
      </AnimatePresence>
      <div className={'hero-copy' + (shown ? '' : ' wait')}>
        <motion.h1 className="hero-h" initial={{ opacity: 0, y: 30, filter: 'blur(12px)' }} animate={shown ? { opacity: 1, y: 0, filter: 'blur(0px)' } : {}} transition={{ duration: 1.1, ease: [0.2, 0.7, 0.2, 1] }}>
          <span>Uncover</span><span>what’s</span><span>underneath.</span>
        </motion.h1>
        <motion.a href="#scan" className="reveal" initial={{ opacity: 0 }} animate={shown ? { opacity: 1 } : {}} transition={{ delay: 0.7, duration: 0.8 }}
          onClick={(e) => { const el = e.currentTarget; el.classList.remove('lit'); void el.offsetWidth; el.classList.add('lit') }}>
          Reveal
        </motion.a>
      </div>
    </section>
  )
}

function Recs() {
  const [i, setI] = useState(0)
  const api = useRef(null)
  const r = RECS[i]
  return (
    <section className="sec recs" id="recs">
      <Canvas3D className="recs-3d" label="A phone with a hologram of a skincare bottle floating above it. Swipe to change the product."
        create={(c) => (api.current = createPhone(c, RECS, { onIndex: setI }))} />
      <motion.div {...up} className="recs-card smoke">
        <p className="kicker">Tonight’s shelf</p>
        <h2 className="h2 gt">Swipe through what your face asked for.</h2>
        <AnimatePresence mode="wait">
          <motion.div key={i} className="rec" initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: 0.3 }}>
            <p className="h4">{r.name}</p>
            <p className="mutedd">{r.zone}</p>
            <p className="rec-dose"><b className="mono">{r.dose}</b><span>{r.when}</span></p>
          </motion.div>
        </AnimatePresence>
        <div className="rec-nav">
          <button className="round" aria-label="Previous product" onClick={() => api.current?.prev()}><Arrow l /></button>
          <span className="mono">{i + 1} / {RECS.length}</span>
          <button className="round" aria-label="Next product" onClick={() => api.current?.next()}><Arrow /></button>
        </div>
        <p className="fine on-dark">Aarsi suggests product types and doses. It sells no skincare, so use what you already own.</p>
      </motion.div>
    </section>
  )
}
const Arrow = ({ l }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={l ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>

const FAQ = [
  ['Do I have to buy your skincare?', 'No. Aarsi sells no skincare. It works with anything that has a barcode.'],
  ['How accurate is the weighing?', 'To a tenth of a gram, enough to tell one pump of serum from two.'],
  ['Does the scan judge my skin?', 'No scores, no grades, no age guesses.'],
  ['Where do my scans go?', 'They stay on the device. The camera on Aarsi Long has a shutter you close by hand.'],
  ['How is it charged?', 'Tray and Lite charge over USB-C. Long plugs into the wall.'],
  ['Can two people share one?', 'Yes. Aarsi Long keeps two profiles.'],
  ['What is free?', 'Everything the tray and mirror do: weighing, alerts, your full history and week-by-week scan comparisons.'],
  ['What is Aarsi+?', 'An optional ₹299 a month plan with deeper skin insights, a chat with a dermatologist, and savings on reorders.'],
  ['Does Aarsi earn from reorders?', 'Only when you reorder something you already own, and the app says so. It never suggests a product to earn a commission.'],
  ['Why the same light every week?', 'So a dim evening never reads as worse skin. The mirrors light your face at daylight colour and show a guide to line it up.'],
  ['What if a bottle leaves the tray?', 'Take it to the shower or share it with someone. Aarsi waits for it to come back and never nags.'],
]

const routeOf = () => (location.hash === '#/reserve' ? 'reserve' : location.hash === '#/faq' ? 'faq' : 'home')

export default function App() {
  const [menu, setMenu] = useState(false)
  const [route, setRoute] = useState(routeOf)
  useEffect(() => {
    const f = () => { const r = routeOf(); setRoute((old) => { if (old !== r) scrollTo(0, 0); return r }) }
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f)
  }, [])
  const [revealed, setRevealed] = useState(false)
  const [finish, setFinish] = useState('silver')
  const [model, setModel] = useState('lite')
  const [qty, setQty] = useState(1)
  const [form, setForm] = useState({ name: '', email: '', city: '', pin: '' })
  const [err, setErr] = useState('')
  const [done, setDone] = useState(null)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => { const f = () => setScrolled(scrollY > innerHeight * 0.6); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])

  const m = MODELS.find((x) => x.id === model)
  const reserve = (e) => {
    e.preventDefault(); const miss = []
    if (!form.name.trim()) miss.push('your name')
    if (!/^\S+@\S+\.\S+$/.test(form.email)) miss.push('a valid email')
    if (!form.city.trim()) miss.push('your city')
    if (!/^[1-9]\d{5}$/.test(form.pin)) miss.push('a 6-digit PIN code')
    if (miss.length) return setErr('Add ' + miss.join(', ') + ' to reserve.')
    setErr(''); setDone('AARSI-' + Math.random().toString(36).slice(2, 7).toUpperCase())
  }
  const field = (k, label, extra = {}) => (<label className="fld"><span>{label}</span><input value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...extra} /></label>)

  return (
    <>
      <div className="sky" aria-hidden="true"><span className="o1" /><span className="o2" /><span className="o3" /><span className="o4" /></div>
      {route === 'home' && <><Water /><Crystals /></>}
      <header className={'nav' + (revealed || route !== 'home' ? ' in' : '') + (scrolled || route !== 'home' ? ' solid' : '')}>
        <a href="#/" className="logo" aria-label="Aarsi home" onClick={() => route === 'home' && scrollTo({ top: 0, behavior: 'smooth' })}>AARSI</a>
        <div className="nav-r">
          <a href="#/reserve" className="btn sm glow">Reserve</a>
          <button className="menu-btn" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}><span /><span /></button>
        </div>
      </header>
      <FolderTabs onOpen={() => setMenu(true)} hidden={menu} />
      <FolderMenu open={menu} onClose={() => setMenu(false)} route={route} />

      {route === 'home' && <main>
        <Hero onRevealed={() => setRevealed(true)} />


        <section className="sec how" id="how">
          <motion.h2 {...up} className="h2 gt center">How it works</motion.h2>
          <ol className="auras">
            {[['Scan', 'Each product, once.', 'a1'], ['Place', 'Bottles on the tray.', 'a2'], ['Read', 'The mirror tells you.', 'a3']].map(([t, d, tone], i) => (
              <motion.li key={t} className="aura-step"
                initial={{ opacity: 0, y: 30, scale: 0.8 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true, margin: '-80px' }}
                transition={{ duration: 0.9, delay: i * 0.45, ease: [0.2, 0.7, 0.2, 1] }}>
                <span className={'aura ' + tone} aria-hidden="true"><span className="aura-n">{i + 1}</span></span>
                <h3 className="aura-t">{t}</h3>
                <p className="aura-d">{d}</p>
              </motion.li>))}
            <motion.span className="aura-line" aria-hidden="true" initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 1.6, delay: 0.3, ease: 'easeInOut' }} />
          </ol>
        </section>

        <section className="sec" id="scan">
          <motion.h2 {...up} className="h2 gt center">See what the mirror sees.</motion.h2>
          <ScanDemo />
        </section>

        <Shutter />

        <Recs />

        <section className="sec" id="finishes">
          <motion.h2 {...up} className="h2 gt center">Three ways to stand it. Four finishes.</motion.h2>
          <motion.div {...up} className="fin-stage smoke">
            <Tray model={model} finish={finish} className="fin-3d"
              label={`3D model of ${MODELS.find((x) => x.id === model).name} in ${FINISHES[finish].name.toLowerCase()}. Drag to turn it.`} />
            <div className="fin-bar">
              <div className="mseg" role="radiogroup" aria-label="Model">
                {MODELS.map((x) => (<button key={x.id} role="radio" aria-checked={model === x.id} className={'mseg-b' + (model === x.id ? ' on' : '')} onClick={() => setModel(x.id)}>{x.name.replace('Aarsi ', '')}</button>))}
              </div>
              <Finish finish={finish} setFinish={setFinish} id="show" />
            </div>
            <p className="fin-note on-dark">{SHAPE[model]} {FINISHES[finish].note}</p>
          </motion.div>
        </section>

        <section className="sec" id="models">
          <motion.h2 {...up} className="h2 gt center">Choose your Aarsi.</motion.h2>
          <div className="mgrid">
            {MODELS.map((x, i) => (
              <motion.div key={x.id} {...up} transition={{ ...up.transition, delay: i * 0.07 }} className={'smoke mcard' + (model === x.id ? ' on' : '')}>
                {x.tag && <span className="ribbon">{x.tag}</span>}
                <h3 className="h4">{x.name}</h3>
                <p className="num mp">{inr(x.price)}</p>
                <p className="mb">{x.blurb}</p>
                <a href="#/reserve" className={'btn ' + (model === x.id ? 'glow' : 'ghost')} onClick={() => setModel(x.id)}>Choose {x.name.replace('Aarsi ', '')}</a>
              </motion.div>))}
          </div>
          <motion.div {...up} className="smoke tablewrap">
            <table>
              <thead><tr><th>Compare</th>{MODELS.map((x) => <th key={x.id}>{x.name.replace('Aarsi ', '')}</th>)}</tr></thead>
              <tbody>{SPECS.map((r) => <tr key={r[0]}>{r.map((c, j) => j ? <td key={j}>{c}</td> : <th key={j} scope="row">{c}</th>)}</tr>)}</tbody>
            </table>
            <p className="fine tnote">Battery, charging, weight and splash rating are design targets for the concept.</p>
          </motion.div>
        </section>

        <section className="sec endcta">
          <motion.div {...up} className="endcta-in">
            <a href="#/reserve" className="btn glow big">Reserve yours</a>
            <a href="#/faq" className="txtlink">Questions</a>
          </motion.div>
        </section>
      </main>}
      {route === 'reserve' && <main className="page">
        <section className="sec page-top" id="order">
          <div className="ogrid">
            <motion.div {...up} className="smoke opanel">
              <h2 className="h2 gt">Reserve yours.</h2>
              <AnimatePresence mode="wait">
                {!done ? (
                  <motion.form key="f" onSubmit={reserve} noValidate className="oform" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <fieldset><legend>Model</legend>
                      <div className="seg">{MODELS.map((x) => (<button type="button" key={x.id} className={'segb' + (model === x.id ? ' on' : '')} aria-pressed={model === x.id} onClick={() => setModel(x.id)}><b>{x.name.replace('Aarsi ', '')}</b><span className="num">{inr(x.price)}</span></button>))}</div>
                    </fieldset>
                    <fieldset><legend>Finish</legend><Finish finish={finish} setFinish={setFinish} id="order" /></fieldset>
                    <div className="fields">{field('name', 'Full name', { autoComplete: 'name' })}{field('email', 'Email', { type: 'email', autoComplete: 'email' })}{field('city', 'City', { autoComplete: 'address-level2' })}{field('pin', 'PIN code', { inputMode: 'numeric', maxLength: 6, autoComplete: 'postal-code' })}</div>
                    {err && <p className="err" role="alert">{err}</p>}
                    <button className="btn glow big" type="submit">Reserve for ₹0 today</button>
                  </motion.form>
                ) : (
                  <motion.div key="d" className="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
                    <p className="mono ref">{done}</p><p className="h3 gt">You’re on the list, {form.name.split(' ')[0]}.</p>
                    <p>{m.name} in {FINISHES[finish].name.toLowerCase()}, quantity {qty}, for delivery to {form.city}. Nothing has been charged.</p>
                    <button className="btn ghost" onClick={() => setDone(null)}>Change reservation</button>
                  </motion.div>)}
              </AnimatePresence>
            </motion.div>
            <motion.aside {...up} className="smoke summary" aria-live="polite">
              <Silhouette model={model} finish={finish} />
              <div className="row"><span>{m.name}</span><span className="num">{inr(m.price)}</span></div>
              <div className="row"><span>Finish</span><span>{FINISHES[finish].name}</span></div>
              <div className="row"><span>Quantity</span><span className="qty"><button aria-label="One fewer" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>{qty}<button aria-label="One more" onClick={() => setQty(Math.min(3, qty + 1))}>+</button></span></div>
              <div className="row"><span>Delivery</span><span>Free</span></div>
              <div className="tot"><span>Total</span><span className="num">{inr(m.price * qty)}</span></div>
              <p className="fine on-dark">₹0 due today. 30-day home trial.</p>
            </motion.aside>
          </div>
        </section>

      </main>}
      {route === 'faq' && <main className="page">
        <section className="sec page-top" id="faq">
          <h1 className="h2 gt">Questions</h1>
          <dl className="qa">
            {FAQ.map(([q, a]) => (<div key={q}><dt>{q}</dt><dd>{a}</dd></div>))}
          </dl>
          <a href="#/reserve" className="btn glow">Reserve yours</a>
        </section>
      </main>}
      <footer className="foot">
        <span className="logo">AARSI</span>
        <nav className="foot-l"><a href="#/reserve">Reserve</a><a href="#/faq">Questions</a></nav>
        <span>A concept brand for a BIMTECH Product and Brand Management project. No payment is taken and nothing is sent. Head scan by Lee Perry-Smith (CC BY 3.0).</span>
      </footer>
    </>
  )
}
