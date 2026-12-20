import type { FoodItem } from '../api'
import { cn } from '../lib/cn'

/** Food items as chips: a green dot for veg, a red dot for non-veg. */
export function FoodBadges({ items }: { items: FoodItem[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item, index) => (
        <li
          key={index}
          title={item.isVeg ? 'Vegetarian' : 'Non-vegetarian'}
          className="inline-flex min-w-0 items-center gap-2 rounded-full border border-line bg-surface-alt px-3 py-1 text-sm"
        >
          <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', item.isVeg ? 'bg-green-strong' : 'bg-danger')} />
          <span className="min-w-0 break-words">{item.name}</span>
          <span className="sr-only">({item.isVeg ? 'veg' : 'non-veg'})</span>
        </li>
      ))}
    </ul>
  )
}
