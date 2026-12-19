import { useEffect, useState } from 'react'

/** The server's clock in ms: starts from a response's `serverTime` and ticks locally every second. */
export function useServerNow(serverTime: string): number {
  const [now, setNow] = useState(() => Date.parse(serverTime))

  useEffect(() => {
    const offset = Date.parse(serverTime) - Date.now()
    const timer = setInterval(() => setNow(Date.now() + offset), 1000)
    return () => clearInterval(timer)
  }, [serverTime])

  return now
}
