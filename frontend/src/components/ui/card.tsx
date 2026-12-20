import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('rounded-[28px] border border-line bg-card p-6 shadow-soft md:p-8', className)} {...props} />
}
