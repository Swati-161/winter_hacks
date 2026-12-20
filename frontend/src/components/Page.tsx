import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Card } from './ui/card'
import { Eyebrow } from './ui/eyebrow'

export function Page({
  eyebrow,
  title,
  intro,
  centered,
  children,
}: {
  eyebrow: string
  title: string
  intro: string
  /** For landing-type pages. Work pages stay left-aligned. */
  centered?: boolean
  children: ReactNode
}) {
  return (
    <>
      <div className={cn('mb-8', centered && 'text-center')}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className={cn('text-4xl leading-tight font-extrabold md:text-5xl', centered && 'mx-auto max-w-2xl text-balance')}>
          {title}
        </h1>
        <p className="mt-3 text-muted md:text-lg">{intro}</p>
      </div>
      {children}
    </>
  )
}

/** A list of cards, or a message when there is nothing to list. */
export function CardList<T>({
  items,
  itemKey,
  empty,
  cardClassName,
  children,
}: {
  items: T[]
  itemKey: (item: T) => string
  empty: string
  cardClassName?: string
  children: (item: T) => ReactNode
}) {
  if (items.length === 0) return <Card className="border-dashed text-center text-muted">{empty}</Card>
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {items.map((item) => (
        <li key={itemKey(item)} className="has-[[data-tracking]]:md:col-span-2">
          <Card className={cn('h-full', cardClassName)}>{children(item)}</Card>
        </li>
      ))}
    </ul>
  )
}
