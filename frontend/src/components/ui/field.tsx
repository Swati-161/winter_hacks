import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../../lib/cn'

const control =
  'block min-h-11 w-full min-w-0 rounded-xl border border-muted/50 bg-white px-3 py-2 text-base font-normal text-ink'

const checkStyle = 'rounded-xl bg-marigold-soft p-2 outline-2 outline-marigold'

const CheckNote = () => <span className="ml-2 text-sm font-semibold text-maroon">Please check</span>

/** A label wrapped around one control. `check` highlights a value the AI was not sure of. */
export function Field({
  label,
  hint,
  check,
  className,
  children,
}: {
  label: string
  hint?: ReactNode
  check?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <label className={cn('block font-medium', check && checkStyle, className)}>
      <span className="mb-1 block">
        {label}
        {check && <CheckNote />}
      </span>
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
  check,
}: {
  label: string
  hideLabel?: boolean
  name: string
  value: T | null
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  required?: boolean
  check?: boolean
}) {
  return (
    <fieldset className={cn('min-w-0', check && checkStyle)}>
      <legend className={hideLabel ? 'sr-only' : cn('font-medium', check && 'float-left mb-1 w-full')}>
        {label}
        {check && <CheckNote />}
      </legend>
      <div className={cn('clear-both flex gap-2', !hideLabel && 'mt-1')}>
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
