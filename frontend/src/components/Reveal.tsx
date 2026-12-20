import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '../lib/cn'

/** Fades and slides its content in the first time it scrolls into view. Always visible with reduced motion. */
export function Reveal({ className, children }: { className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    if (!root.current) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        setShown(true)
        observer.disconnect()
      },
      { rootMargin: '0px 0px -40px' },
    )
    observer.observe(root.current)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={root}
      className={cn(
        'motion-safe:transition-[opacity,translate] motion-safe:duration-700 motion-safe:ease-out',
        !shown && 'motion-safe:translate-y-4 motion-safe:opacity-0',
        className,
      )}
    >
      {children}
    </div>
  )
}
