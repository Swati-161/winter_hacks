import { cn } from '../lib/cn'
import type { DonationFormValues } from '../lib/donationForm'
import { Button } from './ui/button'
import { Choice, Input } from './ui/field'

type Items = DonationFormValues['foodItems']

export function FoodItemFields({
  items,
  check,
  onChange,
}: {
  items: Items
  /** The AI was not sure of these. */
  check: boolean
  onChange: (items: Items) => void
}) {
  const update = (key: number, change: Partial<Items[number]>) =>
    onChange(items.map((item) => (item.key === key ? { ...item, ...change } : item)))

  return (
    <fieldset className={cn('min-w-0', check && 'rounded-2xl bg-tag p-3 outline-2 outline-green-strong')}>
      <legend className={cn('font-medium', check && 'float-left mb-1 w-full')}>
        Food items
        {check && <span className="ml-2 text-sm font-semibold text-tag-ink">Please check</span>}
      </legend>
      <ul className="clear-both mt-1 grid gap-3">
        {items.map((item, index) => (
          <li key={item.key} className="grid gap-2 rounded-3xl border border-line bg-surface-alt p-3 sm:grid-cols-[1fr_14rem_auto]">
            <Input
              aria-label={`Food item ${index + 1}`}
              placeholder="e.g. dal makhani"
              required
              // Whitespace alone would pass `required` but fail in the API.
              pattern=".*\S.*"
              title="Enter a name for this food item"
              value={item.name}
              onChange={(event) => update(item.key, { name: event.target.value })}
            />
            <Choice
              label={`Food item ${index + 1} type`}
              hideLabel
              name={`food-${item.key}`}
              required
              value={item.isVeg}
              options={[
                { value: true, label: 'Veg' },
                { value: false, label: 'Non-veg' },
              ]}
              onChange={(isVeg) => update(item.key, { isVeg })}
            />
            {items.length > 1 && (
              <Button
                variant="outline"
                aria-label={`Remove food item ${index + 1}`}
                onClick={() => onChange(items.filter((other) => other.key !== item.key))}
              >
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button
        variant="outline"
        className="mt-3"
        onClick={() =>
          onChange([...items, { key: Math.max(...items.map((item) => item.key)) + 1, name: '', isVeg: null }])
        }
      >
        Add another item
      </Button>
    </fieldset>
  )
}
