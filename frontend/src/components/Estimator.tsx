import { useState } from 'react'
import type { EventType } from '../api'
import { useApp } from '../app/AppContext'
import { estimatePlates } from '../lib/estimate'
import { humanize } from '../lib/format'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Field, Input, Select } from './ui/field'

/** A whole number of guests or plates, or undefined when blank or invalid. */
function count(text: string): number | undefined {
  const value = Number(text)
  return text.trim() !== '' && Number.isInteger(value) && value >= 0 ? value : undefined
}

export function Estimator({
  eventType,
  onEventTypeChange,
  onUse,
}: {
  eventType: EventType
  onEventTypeChange: (eventType: EventType) => void
  onUse: (plates: number) => void
}) {
  const { config } = useApp()
  const [attended, setAttended] = useState('')
  const [cateredFor, setCateredFor] = useState('')
  const [invited, setInvited] = useState('')
  const [prepared, setPrepared] = useState('')

  const guestsAttended = count(attended)
  const estimate =
    guestsAttended === undefined
      ? null
      : estimatePlates(config, {
          eventType,
          guestsAttended,
          guestsCateredFor: count(cateredFor),
          guestsInvited: count(invited),
          totalPlatesPrepared: count(prepared),
        })

  const numberInput = (value: string, onChange: (value: string) => void) => (
    <Input
      type="number"
      inputMode="numeric"
      min={0}
      step={1}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )

  return (
    <Card>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
          Not sure how many plates? Estimate it
        </summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Type of event" className="sm:col-span-2">
            <Select value={eventType} onChange={(event) => onEventTypeChange(event.target.value as EventType)}>
              {config.eventTypes.map((item) => (
                <option key={item} value={item}>
                  {humanize(item)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Guests who came">{numberInput(attended, setAttended)}</Field>
          <Field label="Guests catered for (optional)">{numberInput(cateredFor, setCateredFor)}</Field>
          <Field label="Guests invited (optional)" hint="Used only if guests catered for is blank.">
            {numberInput(invited, setInvited)}
          </Field>
          <Field label="Plates prepared (optional)">{numberInput(prepared, setPrepared)}</Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite">
            {estimate ? (
              <>
                About <strong className="font-heading text-3xl text-green-strong">{estimate.plates}</strong> plates
                {estimate.capped && ' (limited to plates prepared)'}
              </>
            ) : (
              'Enter how many guests came.'
            )}
          </p>
          <Button variant="outline" disabled={!estimate?.plates} onClick={() => estimate && onUse(estimate.plates)}>
            Use this number
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted">
          A rough estimate. Count only untouched surplus; food left on plates can't be donated.
        </p>
      </details>
    </Card>
  )
}
