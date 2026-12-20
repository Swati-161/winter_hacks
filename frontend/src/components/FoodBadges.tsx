import type { FoodItem } from '../api'
import { Badge } from './ui/badge'

export function FoodBadges({ items }: { items: FoodItem[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item, index) => (
        <li key={index}>
          <Badge tone={item.isVeg ? 'green' : 'danger'}>
            {item.name} ({item.isVeg ? 'veg' : 'non-veg'})
          </Badge>
        </li>
      ))}
    </ul>
  )
}
