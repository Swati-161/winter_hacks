import { cn } from '../../lib/cn'

const base =
  'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-4 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50'

export const variants = {
  primary: 'bg-maroon text-white hover:bg-maroon-dark',
  outline: 'border border-maroon bg-card text-maroon hover:bg-marigold-soft',
}

export const buttonClass = (variant: keyof typeof variants = 'primary', className?: string) =>
  cn(base, variants[variant], className)
