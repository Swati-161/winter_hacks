import { useEffect, useState } from 'react'
import { cn } from '../lib/cn'

// Each crop is tuned for the part of the circle that stays on screen.
const photos = [
  { src: '/images/food-1.jpg', position: 'object-[80%_50%]' },
  { src: '/images/food-2.jpg', position: 'object-[50%_80%]' },
]

/**
 * Decorative photo bleeding off the bottom-right corner. Every click on a button or link swaps it.
 *
 * 18% of it is off screen, so the other 82% has to fit the empty margin: half the page minus half the
 * content column (max-w-5xl, so 32rem). The column's own 16px padding keeps the two apart. `%` rather
 * than `vw`, because it leaves out the scrollbar. Below 1400px the margin is too narrow.
 * Behind the content (-z-10), so even the glow can never cover anything. Motion is in index.css.
 */
export function FoodAccent() {
  const [clicks, setClicks] = useState(0)

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('button, a')) setClicks((value) => value + 1)
    }
    // Capture, so it still works if a handler stops the event.
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  // Both photos are loaded while the circle is shown. Lazy, so phones never download them.
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed right-0 bottom-0 -z-10 hidden aspect-square w-[min(clamp(200px,20vw,380px),calc((50%_-_32rem)/0.82))] translate-x-[18%] translate-y-[18%] opacity-95 select-none min-[1400px]:block"
    >
      <div className="absolute -inset-[12%] bg-[radial-gradient(closest-side,var(--color-green)_60%,transparent)] opacity-10 blur-lg" />
      <div className="absolute inset-0 overflow-hidden rounded-full [-webkit-mask-image:radial-gradient(circle,black_62%,transparent_72%)] [mask-image:radial-gradient(circle,black_62%,transparent_72%)]">
        <div className="food-drift absolute inset-0">
          {photos.map((photo, index) => {
            const shown = clicks % photos.length === index
            return (
              <img
                key={photo.src}
                src={photo.src}
                alt=""
                loading="lazy"
                className={cn(
                  'absolute inset-0 size-full scale-[1.12] object-cover brightness-[1.02] saturate-[0.92]',
                  photo.position,
                  shown && 'z-1',
                  clicks > 0 && (shown ? 'food-in' : 'food-out'),
                )}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}
