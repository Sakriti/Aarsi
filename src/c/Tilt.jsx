import { useRef } from 'react'
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion'
export default function Tilt({ children, className = '', max = 8, ...rest }) {
  const ref = useRef(null)
  const mx = useMotionValue(0.5), my = useMotionValue(0.5)
  const rx = useSpring(useTransform(my, [0, 1], [max, -max]), { stiffness: 180, damping: 20 })
  const ry = useSpring(useTransform(mx, [0, 1], [-max, max]), { stiffness: 180, damping: 20 })
  const gx = useTransform(mx, (v) => v * 100 + '%'), gy = useTransform(my, (v) => v * 100 + '%')
  const move = (e) => { const r = ref.current.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width); my.set((e.clientY - r.top) / r.height) }
  const leave = () => { mx.set(0.5); my.set(0.5) }
  return (
    <motion.div ref={ref} className={'tilt ' + className} onPointerMove={move} onPointerLeave={leave}
      style={{ rotateX: rx, rotateY: ry, '--gx': gx, '--gy': gy }} {...rest}>
      {children}<span className="sheen" aria-hidden="true" />
    </motion.div>
  )
}
