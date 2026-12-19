import { useState, type FormEvent } from 'react'
import { getMyVolunteer, type Volunteer } from '../api'
import { useApp } from '../app/AppContext'
import { cn } from '../lib/cn'
import { errorMessage } from '../lib/useApi'
import { updateMyVolunteer } from '../lib/volunteers'
import { ApiView } from './ApiView'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Field, Input } from './ui/field'

function ProfileCard({ polled }: { polled: Volunteer }) {
  // The response to our own save, until a poll returns something at least as new.
  const [saved, setSaved] = useState<Volunteer | null>(null)
  const volunteer = saved && saved.version > polled.version ? saved : polled
  // null while untouched, so the field follows the saved value.
  const [capacity, setCapacity] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (change: { available: boolean } | { vehicleCapacityPlates: number }) => {
    setBusy(true)
    setError(null)
    try {
      setSaved(await updateMyVolunteer(change, volunteer.version))
      if ('vehicleCapacityPlates' in change) setCapacity(null)
    } catch (problem) {
      setError(errorMessage(problem))
    }
    setBusy(false)
  }

  const saveCapacity = (event: FormEvent) => {
    event.preventDefault()
    if (!busy && capacity !== null) void save({ vehicleCapacityPlates: Number(capacity) })
  }

  return (
    <Card className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <p>
          <strong>{volunteer.available ? 'Available for pickups' : 'Not available'}</strong>
          <span className="block text-sm text-muted">
            {volunteer.available ? 'New tasks can be assigned to you.' : "You won't get new tasks."}
          </span>
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={volunteer.available}
          aria-label="Available for pickups"
          disabled={busy}
          onClick={() => void save({ available: !volunteer.available })}
          className="flex min-h-11 shrink-0 cursor-pointer items-center disabled:cursor-wait disabled:opacity-50"
        >
          <span className={cn('flex h-8 w-14 rounded-full p-1', volunteer.available ? 'justify-end bg-leaf' : 'bg-muted')}>
            <span className="size-6 rounded-full bg-white" />
          </span>
        </button>
      </div>
      <form onSubmit={saveCapacity} className="flex items-end gap-2">
        <Field label="Vehicle capacity (plates)" className="min-w-0 flex-1">
          <Input
            type="number"
            inputMode="numeric"
            required
            min={1}
            step={1}
            value={capacity ?? String(volunteer.vehicleCapacityPlates)}
            onChange={(event) => setCapacity(event.target.value)}
          />
        </Field>
        <Button
          type="submit"
          variant="outline"
          disabled={busy || capacity === null || capacity === String(volunteer.vehicleCapacityPlates)}
        >
          Save
        </Button>
      </form>
      {error && (
        <p role="alert" className="rounded-xl bg-rose-soft px-3 py-2 break-words">
          {error}
        </p>
      )}
    </Card>
  )
}

export function VolunteerProfile() {
  const { config } = useApp()
  return (
    <ApiView load={getMyVolunteer} pollSeconds={config.pollSeconds}>
      {(volunteer) => <ProfileCard polled={volunteer} />}
    </ApiView>
  )
}
