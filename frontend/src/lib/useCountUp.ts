import { useEffect, useState } from 'react'

const DURATION_MS = 1200

/** Goes from 0 to 1 once after mounting, slowing down at the end. Starts at 1 with reduced motion. */
export function useCountUp(): number {
  const [progress, setProgress] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0,
  )
  const [animate] = useState(progress === 0)

  useEffect(() => {
    if (!animate) return
    let start: number | undefined
    let frame = requestAnimationFrame(function tick(now) {
      start ??= now
      const elapsed = Math.min(1, (now - start) / DURATION_MS)
      setProgress(1 - (1 - elapsed) ** 3)
      if (elapsed < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [animate])

  return progress
}
