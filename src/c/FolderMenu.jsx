import { useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

export const FOLDERS = [
  { id: 'how', tab: 'the mirror', title: 'Product', tone: '#EEC6C7', ink: '#4A2C3A' },
  { id: 'scan', tab: 'try the scan', title: 'Scan', tone: '#DBD6DF', ink: '#2F2A3D' },
  { id: 'finishes', tab: 'four finishes', title: 'Finishes', tone: '#A8C3D4', ink: '#1F3445' },
  { id: 'models', tab: 'choose yours', title: 'Models', tone: '#CC8EB1', ink: '#3E1E33' },
  { id: 'faq', tab: 'questions', title: 'FAQ', tone: '#F1D9CF', ink: '#4A2C2A', page: true },
  { id: 'order', tab: 'reserve now', title: 'Reserve', tone: '#738FBD', ink: '#FFFFFF', page: true },
]

// The folders, folded shut along the right edge until someone opens them.
export function FolderTabs({ onOpen, hidden }) {
  return (
    <nav className={'ft' + (hidden ? ' hide' : '')} aria-label="Sections">
      {FOLDERS.map((f, i) => (
        <button key={f.id} className="ft-tab" style={{ '--tone': f.tone, '--fink': f.ink, '--i': i }} onClick={onOpen} aria-label={'Open menu: ' + f.title}>
          <span>{f.title}</span>
        </button>
      ))}
    </nav>
  )
}

export default function FolderMenu({ open, onClose, route }) {
  const first = useRef(null)
  useEffect(() => {
    if (!open) return
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    setTimeout(() => first.current?.focus(), 350)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  const go = (id) => {
    onClose()
    if (id === 'order' || id === 'faq') { location.hash = id === 'order' ? '#/reserve' : '#/faq'; return }
    const away = route !== 'home'
    if (away) location.hash = '#/'
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: away ? 'auto' : 'smooth' }), away ? 700 : 260)
  }
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fm" role="dialog" aria-modal="true" aria-label="Site menu"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          <button className="fm-scrim" aria-label="Close menu" onClick={onClose} />
          <button className="fm-x" onClick={onClose} aria-label="Close menu"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          <div className="fm-stack">
            {FOLDERS.map((f, i) => (
              <motion.div key={f.id} className="fm-panel" style={{ '--i': i, '--tone': f.tone, '--fink': f.ink, zIndex: i + 1 }}
                initial={{ x: '110%' }} animate={{ x: 0 }} exit={{ x: '110%' }}
                transition={{ type: 'spring', stiffness: 260, damping: 32, delay: (open ? i : FOLDERS.length - i) * 0.055 }}
                whileHover={{ x: -14 }}>
                <span className="fm-notch" aria-hidden="true" />
                <button ref={i === 0 ? first : null} className="fm-hit" onClick={() => go(f.id)} aria-label={`Go to ${f.title}`}>
                  <span className="fm-chip">{f.tab}</span>
                  <span className="fm-title">{f.title}</span>
                </button>
                {i === FOLDERS.length - 1 && (
                  <div className="fm-front">
                    <p className="fm-brand">AARSI</p>
                    <p className="fm-line gt">Every drop, accounted for.</p>
                    <button className="btn light" onClick={() => go('order')}>Reserve now</button>
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
