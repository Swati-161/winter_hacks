import { cn } from '../../lib/cn'

/** Decorative ↗, for things that link somewhere. */
export const Arrow = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    className={cn('size-4 shrink-0', className)}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
)
