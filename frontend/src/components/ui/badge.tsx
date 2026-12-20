import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'

const tones = {
  neutral: 'bg-line text-ink',
  green: 'bg-tag text-tag-ink',
  danger: 'bg-danger-soft text-danger-ink',
}

export type BadgeTone = keyof typeof tones

export function Badge({ tone = 'neutral', className, ...props }: ComponentProps<'span'> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn('inline-flex shrink-0 items-center rounded-full px-3 py-1 text-sm font-medium', tones[tone], className)}
      {...props}
    />
  )
}
