import type { Donation } from '../api'
import { cn } from '../lib/cn'
import { reachedStep, steps } from '../lib/donationStatus'

export function StatusStepper({ donation }: { donation: Donation }) {
  const reached = reachedStep(donation)
  return (
    <ol className="flex" aria-label="Progress">
      {steps.map((step, index) => {
        const done = index <= reached
        return (
          <li
            key={step}
            aria-current={index === reached ? 'step' : undefined}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center text-xs sm:text-sm"
          >
            {index > 0 && (
              <span
                aria-hidden="true"
                className={cn('absolute top-3 right-1/2 h-1 w-full', done ? 'bg-green' : 'bg-line')}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'z-1 flex size-7 items-center justify-center rounded-full font-bold',
                done ? 'bg-green text-ink' : 'border border-line bg-card text-muted',
              )}
            >
              {done ? '✓' : index + 1}
            </span>
            <span className={index === reached ? 'font-bold' : 'text-muted'}>
              {step}
              <span className="sr-only">{done ? ' (done)' : ' (not yet)'}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
