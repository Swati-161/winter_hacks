import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'

const tones = {
  neutral: 'bg-line text-ink',
  marigold: 'bg-marigold-soft text-ink',
  leaf: 'bg-leaf-soft text-leaf',
  rose: 'bg-rose-soft text-maroon',
}

export type BadgeTone = keyof typeof tones

export function Badge({ tone = 'neutral', className, ...props }: ComponentProps<'span'> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-sm font-medium', tones[tone], className)}
      {...props}
    />
  )
}
