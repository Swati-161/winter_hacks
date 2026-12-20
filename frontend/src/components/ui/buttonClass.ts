import { cn } from '../../lib/cn'

const base =
  'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-6 py-2 text-center text-[13px] font-semibold tracking-[0.08em] uppercase transition-colors disabled:cursor-not-allowed disabled:opacity-50'

export const variants = {
  primary: 'bg-green text-ink hover:bg-green-hover',
  outline: 'border border-line bg-card text-ink hover:bg-surface-alt',
}

export const buttonClass = (variant: keyof typeof variants = 'primary', className?: string) =>
  cn(base, variants[variant], className)
