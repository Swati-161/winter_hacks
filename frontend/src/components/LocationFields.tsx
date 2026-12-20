import { useState } from 'react'
import { useApp } from '../app/AppContext'
import { useToast } from '../app/ToastContext'
import { DEMO_LOCATION, seedPin, type DonationFormValues } from '../lib/donationForm'
import { Button } from './ui/button'
import { Field, Input } from './ui/field'

type Location = Pick<DonationFormValues, 'addressText' | 'lat' | 'lng'>

export function LocationFields({
  value,
  check,
  onChange,
  addressLabel = 'Pickup address',
  hint,
}: {
  value: Location
  /** Fields to highlight. */
  check: ReadonlySet<string>
  onChange: (change: Partial<Location>) => void
  addressLabel?: string
  hint?: string
}) {
  const { config } = useApp()
  const [locating, setLocating] = useState(false)
  const { showError, clearToasts } = useToast()

  const locate = () => {
    if (!('geolocation' in navigator)) {
      showError("This browser can't share your location. Enter the coordinates instead.")
      return
    }
    setLocating(true)
    clearToasts()
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false)
        onChange({ lat: coords.latitude.toFixed(5), lng: coords.longitude.toFixed(5) })
      },
      (problem) => {
        setLocating(false)
        showError(
          problem.code === problem.PERMISSION_DENIED
            ? 'Location access is blocked. Allow it in the browser, or enter the coordinates.'
            : "Couldn't get your location. Try again, or enter the coordinates.",
        )
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }

  return (
    <div className="grid gap-3">
      <Field label={addressLabel} check={check.has('addressText')}>
        <Input
          required
          autoComplete="street-address"
          value={value.addressText}
          onChange={(event) => onChange({ addressText: event.target.value })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Latitude" check={check.has('lat')}>
          <Input
            type="number"
            required
            step="any"
            min={-90}
            max={90}
            value={value.lat}
            onChange={(event) => onChange({ lat: event.target.value })}
          />
        </Field>
        <Field label="Longitude" check={check.has('lng')}>
          <Input
            type="number"
            required
            step="any"
            min={-180}
            max={180}
            value={value.lng}
            onChange={(event) => onChange({ lng: event.target.value })}
          />
        </Field>
      </div>
      <p className="text-sm text-muted">
        {hint ?? `NGOs are matched by these coordinates, not the address text. They start at the centre of ${config.seedCity.name}.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => onChange(DEMO_LOCATION)}>
          Demo location: {DEMO_LOCATION.addressText}
        </Button>
        <Button variant="outline" disabled={locating} onClick={locate}>
          {locating ? 'Finding you…' : 'Use my location'}
        </Button>
        <Button variant="outline" onClick={() => onChange(seedPin(config))}>
          Use {config.seedCity.name} centre
        </Button>
      </div>
    </div>
  )
}
