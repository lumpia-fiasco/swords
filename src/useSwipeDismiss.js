// Swipe a slide-over panel away with a finger: the panel follows a sideways drag and closes
// when dragged far or flicked fast enough; otherwise it springs back. Vertical drags are left
// alone so the panel's own content still scrolls.
import { useEffect, useRef } from 'react'

const AXIS_LOCK = 10 // px of movement before deciding whether the gesture is sideways
const DISTANCE = 0.3 // fraction of the panel's width that dismisses
const FLICK = 0.5 // px/ms that dismisses even a short drag

export function useSwipeDismiss(ref, { direction, onDismiss, enabled }) {
  // Keep the latest callbacks without re-binding the listeners every render.
  const opts = useRef({ direction, onDismiss, enabled })
  opts.current = { direction, onDismiss, enabled }

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let start = null
    let axis = null
    let offset = 0

    const sign = () => (opts.current.direction === 'right' ? 1 : -1)

    const onStart = (e) => {
      if (e.touches.length !== 1 || !opts.current.enabled()) return
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() }
      axis = null
      offset = 0
    }

    const onMove = (e) => {
      if (!start) return
      const dx = e.touches[0].clientX - start.x
      const dy = e.touches[0].clientY - start.y
      if (!axis) {
        if (Math.abs(dx) < AXIS_LOCK && Math.abs(dy) < AXIS_LOCK) return
        axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      }
      if (axis !== 'x') return
      e.preventDefault() // a sideways drag shouldn't also scroll the page
      // Follow the finger in the dismiss direction only.
      offset = sign() > 0 ? Math.max(0, dx) : Math.min(0, dx)
      el.style.transition = 'none'
      el.style.translate = `${offset}px 0`
    }

    const onEnd = () => {
      if (!start) return
      const dragged = axis === 'x'
      const elapsed = performance.now() - start.t
      start = null
      if (!dragged) return
      const distance = Math.abs(offset)
      const dismiss = distance > el.offsetWidth * DISTANCE || (distance > 30 && distance / elapsed > FLICK)
      el.style.transition = '' // back to the stylesheet's slide timing
      if (dismiss) {
        // Finish the slide from where the finger left it, then hand back to the stylesheet,
        // whose closed state is the same position.
        el.style.translate = `${sign() * 100}% 0`
        opts.current.onDismiss()
        setTimeout(() => { el.style.translate = '' }, 400)
      } else {
        el.style.translate = ''
      }
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [ref])
}
