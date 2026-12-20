import { useEffect, useRef, useState } from 'react'
import { getMyVolunteer } from '../api'
import { updateMyVolunteer } from '../lib/volunteers'
import { errorMessage } from '../lib/useApi'

const MIN_INTERVAL_MS = 10_000

/**
 * Sends the volunteer's device location while the volunteer page is open,
 * so the donor and NGO can follow the delivery on their map.
 * The browser asks for location permission if it has not been decided yet.
 */
export function LocationSharing() {
  const [message, setMessage] = useState(
    typeof navigator !== 'undefined' && 'geolocation' in navigator
      ? 'Getting your location so the donor and NGO can follow this delivery on their map…'
      : 'This browser cannot provide a location.',
  )
  const lastSent = useRef(0)
  const version = useRef<number | null>(null)
  const sending = useRef(false)

  useEffect(() => {
    if (!('geolocation' in navigator)) return

    let active = true
    let watchId: number | null = null

    const begin = async () => {
      try {
        version.current = (await getMyVolunteer()).version
      } catch (problem) {
        if (active) setMessage(errorMessage(problem))
        return
      }
      if (!active) return

      watchId = navigator.geolocation.watchPosition(
        (position) => {
          const now = Date.now()
          if (!active || sending.current || now - lastSent.current < MIN_INTERVAL_MS) return
          sending.current = true
          lastSent.current = now
          void updateMyVolunteer(
            { lat: position.coords.latitude, lng: position.coords.longitude },
            version.current ?? 1,
          )
            .then((volunteer) => {
              version.current = volunteer.version
              if (active) {
                setMessage(
                  `Your location was updated at ${new Date().toLocaleTimeString()}. The donor and NGO maps follow it while this page is open.`,
                )
              }
            })
            .catch((problem: unknown) => {
              if (active) setMessage(errorMessage(problem))
            })
            .finally(() => {
              sending.current = false
            })
        },
        (error) => {
          if (!active) return
          setMessage(
            error.code === error.PERMISSION_DENIED
              ? 'Location access is blocked for this site, so the donor and NGO maps show your last saved location.'
              : 'Your device location could not be read, so the donor and NGO maps show your last saved location.',
          )
        },
        { enableHighAccuracy: false, maximumAge: 10000, timeout: 30000 },
      )
    }

    void begin()

    return () => {
      active = false
      if (watchId !== null) navigator.geolocation.clearWatch(watchId)
    }
  }, [])

  return (
    <p className="mt-4 text-sm text-muted" aria-live="polite">
      {message}
    </p>
  )
}
