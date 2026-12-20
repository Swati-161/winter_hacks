import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { createDonation, type EventType, type ParseDonationResponse, type StorageCondition } from '../api'
import { useApp } from '../app/AppContext'
import { useToast } from '../app/ToastContext'
import { Estimator } from '../components/Estimator'
import { FoodItemFields } from '../components/FoodItemFields'
import { ImageUpload } from '../components/ImageUpload'
import { LocationFields } from '../components/LocationFields'
import { Page } from '../components/Page'
import { QuickPost } from '../components/QuickPost'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Choice, Field, Input, Select, Textarea } from '../components/ui/field'
import { applyExtracted, initialValues, needsReview, storageOptions, toRequest, type DonationFormValues } from '../lib/donationForm'
import { humanize, toLocalInput } from '../lib/format'
import { errorMessage } from '../lib/useApi'
import { useIdempotencyKey } from '../lib/useIdempotencyKey'

const yesNo = [
  { value: true, label: 'Yes' },
  { value: false, label: 'No' },
]

/** Questions that depend on the category. Switching puts other ones on screen, so old highlights go. */
const categoryFields = ['storageCondition', 'cookedAt', 'keptCovered', 'expiryDate', 'packageIntact']

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="grid gap-4">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </Card>
  )
}

export function NewDonationPage() {
  const { config, persona } = useApp()
  const navigate = useNavigate()
  // `check` has the fields the AI was not sure of. Editing one clears it; the rest need the donor's
  // confirmation. One state, so a reply from the AI is applied to the form as it is by then.
  const [{ values, check }, setForm] = useState(() => ({
    values: initialValues(config, persona),
    check: new Set<string>() as ReadonlySet<string>,
  }))
  const [checked, setChecked] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [imageKeys, setImageKeys] = useState<string[]>([])
  const { showError, clearToasts } = useToast()
  const idempotencyKey = useIdempotencyKey()

  const set = (change: Partial<DonationFormValues>) =>
    setForm((previous) => {
      const cleared = [...Object.keys(change), ...('category' in change ? categoryFields : [])]
      return {
        values: { ...previous.values, ...change },
        check: new Set([...previous.check].filter((field) => !cleared.includes(field))),
      }
    })

  const fillIn = (response: ParseDonationResponse) => {
    setForm((previous) => applyExtracted(config, previous.values, response))
    setChecked(false)
  }
  const cooked = values.category === 'cooked'
  // Refreshed when a date field is opened, so the limit isn't stuck at page load.
  const [nowLocal, setNowLocal] = useState(() => toLocalInput(new Date()))
  const refreshNow = () => setNowLocal(toLocalInput(new Date()))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    clearToasts()
    try {
      const request = toRequest(values, imageKeys)
      const response = await createDonation(request, idempotencyKey('create', request))
      await navigate(`/donor/donations/${encodeURIComponent(response.donationId)}`, {
        replace: true,
        state: { reviewReasons: response.reviewReasons },
      })
    } catch (problem) {
      showError(errorMessage(problem))
      setSubmitting(false)
    }
  }

  return (
    <Page eyebrow="Donor" title="Donate surplus food" intro="Tell us what is left and we will offer it to nearby NGOs.">
      <div className="grid max-w-2xl gap-4">
        {config.aiParseEnabled && <QuickPost onExtracted={fillIn} />}
        <Estimator
          eventType={values.eventType}
          onEventTypeChange={(eventType) => set({ eventType })}
          onUse={(plates) => set({ plates: String(plates) })}
        />
        <form onSubmit={submit} className="grid gap-4">
          <Section title="The food">
            <Field label="Donor name" check={check.has('donorName')}>
              <Input required value={values.donorName} onChange={(event) => set({ donorName: event.target.value })} />
            </Field>
            <Field label="Type of event" check={check.has('eventType')}>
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
            <FoodItemFields
              items={values.foodItems}
              check={check.has('foodItems')}
              onChange={(foodItems) => set({ foodItems })}
            />
            <Field label="Plates" check={check.has('plates')}>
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
                check={check.has('category')}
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
            <Field label="How is it stored?" check={check.has('storageCondition')}>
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
                <Field label="Cooked at" check={check.has('cookedAt')}>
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
                  check={check.has('keptCovered')}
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
                <Field label="Expiry date and time" check={check.has('expiryDate')}>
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
                  check={check.has('packageIntact')}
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
              <p className="rounded-2xl bg-surface-alt px-4 py-3">
                With these answers, a person has to review the donation before NGOs see it.
              </p>
            )}
          </Section>

          <Section title="Pickup">
            <LocationFields value={values} check={check} onChange={set} />
          </Section>

          <ImageUpload imageKeys={imageKeys} onChange={setImageKeys} />

          {check.size > 0 && (
            <label className="flex cursor-pointer items-start gap-3 rounded-3xl border border-green-strong bg-tag p-5">
              <input
                type="checkbox"
                required
                checked={checked}
                onChange={(event) => setChecked(event.target.checked)}
                className="mt-0.5 size-6 shrink-0 accent-green-strong"
              />
              I have checked the highlighted fields.
            </label>
          )}

          <label className="flex cursor-pointer items-start gap-3 rounded-3xl border border-line bg-card p-5">
            <input
              type="checkbox"
              required
              checked={values.untouchedConfirmed}
              onChange={(event) => set({ untouchedConfirmed: event.target.checked })}
              className="mt-0.5 size-6 shrink-0 accent-green-strong"
            />
            I confirm this is untouched surplus, not food left on plates.
          </label>

          <Button type="submit" disabled={submitting} className="min-h-13">
            {submitting ? 'Finding NGOs…' : 'Post donation'}
          </Button>
        </form>
      </div>
    </Page>
  )
}
