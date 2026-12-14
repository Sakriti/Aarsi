import { useEffect, useRef, useState } from 'react'

function hasGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
}

// Mounts a three.js scene factory on a canvas and disposes it on unmount.
export default function Canvas3D({ create, className = '', label, children, fallback = null }) {
  const ref = useRef(null)
  const [ok] = useState(hasGL)
  useEffect(() => {
    if (!ok || !ref.current) return
    let api
    try { api = create(ref.current) } catch (e) { console.warn('3D scene failed', e) }
    return () => api?.dispose?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok])
  return (
    <div className={'c3d ' + className}>
      {ok ? <canvas ref={ref} role={label ? 'img' : undefined} aria-label={label} /> : fallback}
      {children}
    </div>
  )
}
