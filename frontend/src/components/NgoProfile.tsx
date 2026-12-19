import { useCallback, useState, type FormEvent } from 'react'
import { ApiRequestError, getNgo, patchNgo, type NgoSelf } from '../api'
import { useApp } from '../app/AppContext'
import { errorMessage } from '../lib/useApi'
import { ApiView } from './ApiView'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Field, Input } from './ui/field'

// The owning NGO always gets the self view (contract §9.10).
const loadSelf = (ngoId: string) => getNgo(ngoId) as Promise<NgoSelf>

function EditForm({ ngo, onSaved, onCancel }: { ngo: NgoSelf; onSaved: () => void; onCancel: () => void }) {
  // Fixed when editing starts, so a change made elsewhere is caught by the version check.
  const [base, setBase] = useState(ngo)
  const [capacity, setCapacity] = useState(String(ngo.capacityPlates))
  const [demand, setDemand] = useState(String(ngo.demandPlates))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      await patchNgo(base.ngoId, {
        capacityPlates: Number(capacity),
        demandPlates: Number(demand),
        version: base.version,
      })
      onSaved()
      return
    } catch (problem) {
      let message = errorMessage(problem)
      if (problem instanceof ApiRequestError && problem.status === 409) {
        try {
          const latest = await loadSelf(base.ngoId)
          setBase(latest)
          setCapacity(String(latest.capacityPlates))
          setDemand(String(latest.demandPlates))
          message = 'Your profile changed while you were editing. The latest numbers are loaded; make your change again.'
        } catch {
          // Keep the original conflict message.
        }
      }
      setError(message)
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="mt-3 grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Capacity (plates)" hint={`At least ${base.reservedPlates}, already reserved.`}>
          <Input
            type="number"
            inputMode="numeric"
            required
            min={base.reservedPlates}
            step={1}
            value={capacity}
            onChange={(event) => setCapacity(event.target.value)}
          />
        </Field>
        <Field label="Demand (plates)" hint="How many plates you need.">
          <Input
            type="number"
            inputMode="numeric"
            required
            min={0}
            step={1}
            value={demand}
            onChange={(event) => setDemand(event.target.value)}
          />
        </Field>
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-rose-soft px-3 py-2 break-words">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        <Button variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

export function NgoProfile({ ngoId }: { ngoId: string }) {
  const { config } = useApp()
  const [editing, setEditing] = useState(false)
  const load = useCallback(() => loadSelf(ngoId), [ngoId])

  return (
    <ApiView load={load} pollSeconds={config.pollSeconds}>
      {(ngo, refresh) => (
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-maroon">{ngo.name}</h2>
              <p className="text-sm text-muted">{ngo.addressText}</p>
            </div>
            {!editing && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
          </div>
          {editing ? (
            <EditForm
              ngo={ngo}
              onCancel={() => setEditing(false)}
              onSaved={() => {
                setEditing(false)
                refresh()
              }}
            />
          ) : (
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[
                { label: 'Capacity', value: ngo.capacityPlates },
                { label: 'Demand', value: ngo.demandPlates },
                { label: 'Reserved', value: ngo.reservedPlates },
              ].map((item) => (
                <div key={item.label} className="flex flex-col-reverse rounded-xl bg-cream px-2 py-2">
                  <dt className="text-sm text-muted">{item.label}</dt>
                  <dd className="text-xl font-bold">{item.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      )}
    </ApiView>
  )
}
