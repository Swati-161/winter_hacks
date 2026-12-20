import { useEffect, useRef, useState } from 'react'
import { getMyVolunteer } from '../api'
import { updateMyVolunteer } from '../lib/volunteers'
import { errorMessage } from '../lib/useApi'
import { buttonClass } from './ui/buttonClass'
import { Card } from './ui/card'

const MIN_INTERVAL_MS = 10_000

/** Lets a volunteer send their device location so the donor and NGO can follow the delivery. */
export function LocationSharing() {
  const [sharing, setSharing] = useState(false)
  const [message, setMessage] = useState('Share your location so the donor and NGO can follow this delivery on their map.')
  const watchId = useRef<number | null>(null)
  const lastSent = useRef(0)
  const version = useRef<number | null>(null)
  const sending = useRef(false)

  useEffect(
    () => () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
    },
    [],
  )

  const stop = () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
    watchId.current = null
    setSharing(false)
    setMessage('Location sharing is off. The map keeps the last location you shared.')
  }

  const start = async () => {
    if (!('geolocation' in navigator)) {
      setMessage('This browser cannot share a location.')
      return
    }
    try {
      version.current = (await getMyVolunteer()).version
    } catch (problem) {
      setMessage(errorMessage(problem))
      return
    }
    setSharing(true)
    setMessage('Waiting for your device location…')
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        const now = Date.now()
        if (sending.current || now - lastSent.current < MIN_INTERVAL_MS) return
        sending.current = true
        lastSent.current = now
        void updateMyVolunteer(
          { lat: position.coords.latitude, lng: position.coords.longitude },
          version.current ?? 1,
        )
          .then((volunteer) => {
            version.current = volunteer.version
            setMessage(`Location shared at ${new Date().toLocaleTimeString()}. The donor and NGO maps update from this.`)
          })
          .catch((problem: unknown) => setMessage(errorMessage(problem)))
          .finally(() => {
            sending.current = false
          })
      },
      (error) => {
        stop()
        setMessage(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was not granted, so your location is not being shared.'
            : 'Your device location could not be read, so your location is not being shared. Try again where location is available.',
        )
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    )
  }

  return (
    <Card className="mt-4 grid gap-3">
      <div>
        <h2 className="text-xl font-bold">Live location</h2>
        <p className="text-sm text-muted" aria-live="polite">
          {message}
        </p>
      </div>
      <button
        type="button"
        className={buttonClass(sharing ? 'outline' : 'primary', 'justify-self-start')}
        onClick={() => (sharing ? stop() : void start())}
      >
        {sharing ? 'Stop sharing location' : 'Share my live location'}
      </button>
    </Card>
  )
}
