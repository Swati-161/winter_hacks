import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { createDonation, type EventType, type StorageCondition } from '../api'
import { useApp } from '../app/AppContext'
import { Estimator } from '../components/Estimator'
import { FoodItemFields } from '../components/FoodItemFields'
import { LocationFields } from '../components/LocationFields'
import { Page } from '../components/Page'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Choice, Field, Input, Select, Textarea } from '../components/ui/field'
import { initialValues, needsReview, storageOptions, toRequest, type DonationFormValues } from '../lib/donationForm'
import { humanize, toLocalInput } from '../lib/format'
import { errorMessage } from '../lib/useApi'

const yesNo = [
  { value: true, label: 'Yes' },
  { value: false, label: 'No' },
]

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="grid gap-4">
      <h2 className="text-lg font-bold text-maroon">{title}</h2>
      {children}
    </Card>
  )
}

export function NewDonationPage() {
  const { config, persona } = useApp()
  const navigate = useNavigate()
  const [values, setValues] = useState(() => initialValues(config, persona))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Retrying the same donation reuses its key, so a lost response can't create it twice.
  const lastAttempt = useRef({ body: '', key: '' })

  const set = (change: Partial<DonationFormValues>) => setValues((previous) => ({ ...previous, ...change }))
  const cooked = values.category === 'cooked'
  // Refreshed when a date field is opened, so the limit isn't stuck at page load.
  const [nowLocal, setNowLocal] = useState(() => toLocalInput(new Date()))
  const refreshNow = () => setNowLocal(toLocalInput(new Date()))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const request = toRequest(values)
      const body = JSON.stringify(request)
      if (lastAttempt.current.body !== body) lastAttempt.current = { body, key: crypto.randomUUID() }
      const response = await createDonation(request, lastAttempt.current.key)
      await navigate(`/donor/donations/${encodeURIComponent(response.donationId)}`, {
        replace: true,
        state: { reviewReasons: response.reviewReasons },
      })
    } catch (problem) {
      setError(errorMessage(problem))
      setSubmitting(false)
    }
  }

  return (
    <Page title="Donate surplus food" intro="Tell us what is left and we will offer it to nearby NGOs.">
      <div className="mx-auto grid max-w-2xl gap-4">
        <Estimator
          eventType={values.eventType}
          onEventTypeChange={(eventType) => set({ eventType })}
          onUse={(plates) => set({ plates: String(plates) })}
        />
        <form onSubmit={submit} className="grid gap-4">
          <Section title="The food">
            <Field label="Donor name">
              <Input required value={values.donorName} onChange={(event) => set({ donorName: event.target.value })} />
            </Field>
            <Field label="Type of event">
              <Select
                value={values.eventType}
                onChange={(event) => set({ eventType: event.target.value as EventType })}
              >
                {config.eventTypes.map((item) => (
                  <option key={item} value={item}>
                    {humanize(item)}
                  </option>
                ))}
              </Select>
            </Field>
            <FoodItemFields items={values.foodItems} onChange={(foodItems) => set({ foodItems })} />
            <Field label="Plates">
              <Input
                type="number"
                inputMode="numeric"
                required
                min={1}
                step={1}
                value={values.plates}
                onChange={(event) => set({ plates: event.target.value })}
              />
            </Field>
          </Section>

          <Section title="Handling">
            <div>
              <Choice
                label="Category"
                name="category"
                required
                value={values.category}
                options={[
                  { value: 'cooked', label: 'Cooked' },
                  { value: 'packaged', label: 'Packaged' },
                ]}
                onChange={(category) => set({ category, storageCondition: '' })}
              />
              <p className="mt-1 text-sm text-muted">Have both? Post them as two donations.</p>
            </div>
            <Field label="How is it stored?">
              <Select
                required
                value={values.storageCondition}
                onChange={(event) => set({ storageCondition: event.target.value as StorageCondition | '' })}
              >
                <option value="">Choose one</option>
                {storageOptions(config, values.category).map((item) => (
                  <option key={item} value={item}>
                    {humanize(item)}
                  </option>
                ))}
              </Select>
            </Field>
            {cooked ? (
              <>
                <Field label="Cooked at">
                  <Input
                    type="datetime-local"
                    required
                    max={nowLocal}
                    onFocus={refreshNow}
                    value={values.cookedAt}
                    onChange={(event) => set({ cookedAt: event.target.value })}
                  />
                </Field>
                <Choice
                  label="Has it been kept covered?"
                  name="keptCovered"
                  required
                  value={values.keptCovered}
                  options={yesNo}
                  onChange={(keptCovered) => set({ keptCovered })}
                />
                <Choice
                  label="Has it been reheated? (optional)"
                  name="reheated"
                  value={values.reheated}
                  options={yesNo}
                  onChange={(reheated) => set({ reheated })}
                />
                <Field label="Temperature in °C (optional)">
                  <Input
                    type="number"
                    step="any"
                    value={values.temperatureC}
                    onChange={(event) => set({ temperatureC: event.target.value })}
                  />
                </Field>
              </>
            ) : (
              <>
                <Field label="Expiry date and time">
                  <Input
                    type="datetime-local"
                    required
                    min={nowLocal}
                    onFocus={refreshNow}
                    value={values.expiryDate}
                    onChange={(event) => set({ expiryDate: event.target.value })}
                  />
                </Field>
                <Choice
                  label="Is all packaging intact?"
                  name="packageIntact"
                  required
                  value={values.packageIntact}
                  options={yesNo}
                  onChange={(packageIntact) => set({ packageIntact })}
                />
              </>
            )}
            <Field label="Notes (optional)">
              <Textarea rows={2} value={values.notes} onChange={(event) => set({ notes: event.target.value })} />
            </Field>
            {needsReview(values) && (
              <p className="rounded-xl bg-marigold-soft px-3 py-2">
                With these answers, a person has to review the donation before NGOs see it.
              </p>
            )}
          </Section>

          <Section title="Pickup">
            <LocationFields value={values} onChange={set} />
          </Section>

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-card p-4">
            <input
              type="checkbox"
              required
              checked={values.untouchedConfirmed}
              onChange={(event) => set({ untouchedConfirmed: event.target.checked })}
              className="mt-0.5 size-6 shrink-0 accent-leaf"
            />
            I confirm this is untouched surplus, not food left on plates.
          </label>

          {error && (
            <p role="alert" className="rounded-xl bg-rose-soft px-3 py-2 break-words">
              {error}
            </p>
          )}
          <Button type="submit" disabled={submitting} className="min-h-13 text-lg">
            {submitting ? 'Finding NGOs…' : 'Post donation'}
          </Button>
        </form>
      </div>
    </Page>
  )
}
