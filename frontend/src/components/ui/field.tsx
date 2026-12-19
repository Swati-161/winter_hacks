import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../../lib/cn'

const control =
  'block min-h-11 w-full min-w-0 rounded-xl border border-muted/50 bg-white px-3 py-2 text-base font-normal text-ink'

/** A label wrapped around one control. */
export function Field({ label, hint, className, children }: { label: string; hint?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <label className={cn('block font-medium', className)}>
      <span className="mb-1 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm font-normal text-muted">{hint}</span>}
    </label>
  )
}

export const Input = ({ className, ...props }: ComponentProps<'input'>) => (
  <input className={cn(control, className)} {...props} />
)

export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => (
  <textarea className={cn(control, className)} {...props} />
)

export const Select = ({ className, ...props }: ComponentProps<'select'>) => (
  <select className={cn(control, 'cursor-pointer', className)} {...props} />
)

/** Two or more side-by-side options backed by native radio buttons. */
export function Choice<T extends string | boolean>({
  label,
  hideLabel,
  name,
  value,
  options,
  onChange,
  required,
}: {
  label: string
  hideLabel?: boolean
  name: string
  value: T | null
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  required?: boolean
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={hideLabel ? 'sr-only' : 'font-medium'}>{label}</legend>
      <div className={cn('flex gap-2', !hideLabel && 'mt-1')}>
        {options.map((option) => (
          <label
            key={String(option.value)}
            className="relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border border-muted/50 bg-white px-3 text-center has-checked:border-leaf has-checked:bg-leaf-soft has-checked:font-semibold has-checked:text-leaf has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-marigold"
          >
            {/* Transparent rather than hidden, so the browser can point its "required" message here. */}
            <input
              type="radio"
              name={name}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              required={required}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
