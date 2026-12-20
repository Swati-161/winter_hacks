import type { ReactNode } from 'react'
import { Card } from './ui/card'

export function Page({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <>
      <h1 className="text-2xl font-bold text-maroon md:text-3xl">{title}</h1>
      <p className="mt-1 mb-5 text-muted">{intro}</p>
      {children}
    </>
  )
}

/** A list of cards, or a message when there is nothing to list. */
export function CardList<T>({
  items,
  itemKey,
  empty,
  children,
}: {
  items: T[]
  itemKey: (item: T) => string
  empty: string
  children: (item: T) => ReactNode
}) {
  if (items.length === 0) return <Card className="border-dashed py-8 text-center text-muted">{empty}</Card>
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {items.map((item) => (
        <li key={itemKey(item)}>
          <Card className="h-full">{children(item)}</Card>
        </li>
      ))}
    </ul>
  )
}
