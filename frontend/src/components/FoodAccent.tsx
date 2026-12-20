import { useEffect, useState } from 'react'
import { cn } from '../lib/cn'

const photo = 'absolute inset-0 size-full object-cover'

/**
 * Decorative photo in the empty margin right of the content. Every click on a button or link swaps it.
 *
 * The width never exceeds that margin: half the page, minus half the content column (max-w-5xl, so
 * 32rem) and the 24px edge gap. The column's own 16px padding then holds the 6px ring and 10px of air.
 * `%` rather than `vw`, because it leaves out the scrollbar. Below 1400px the margin is too narrow.
 */
export function FoodAccent() {
  const [second, setSecond] = useState(false)

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('button, a')) setSecond((value) => !value)
    }
    // Capture, so it still works if a handler stops the event.
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  // Both photos are loaded while the circle is shown. Lazy, so phones never download them.
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed right-6 bottom-6 hidden aspect-square w-[min(clamp(200px,20vw,380px),calc(50%_-_32rem_-_24px))] overflow-hidden rounded-full shadow-lg ring-6 ring-cream select-none min-[1400px]:block"
    >
      <img src="/images/food-1.jpg" alt="" loading="lazy" className={cn(photo, 'object-[62%_50%]')} />
      <img
        src="/images/food-2.jpg"
        alt=""
        loading="lazy"
        className={cn(photo, 'motion-safe:transition-opacity motion-safe:duration-300', second ? 'opacity-100' : 'opacity-0')}
      />
    </div>
  )
}
