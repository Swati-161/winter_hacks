import { useCallback, useEffect, useState } from 'react'
import { ApiRequestError } from '../api'

export type ApiState<T> =
  | { status: 'loading' }
  /** `refreshError` is set when the last poll failed; `data` is then the previous response. */
  | { status: 'success'; data: T; refreshError: string | null }
  /** 404: the record or the endpoint doesn't exist on this backend. */
  | { status: 'unavailable' }
  | { status: 'error'; message: string }

/**
 * Loads on mount and, with `pollSeconds`, keeps refreshing while the tab is visible.
 * Pass a stable `load` function (module-level or from useCallback).
 */
export function useApi<T>(
  load: () => Promise<T>,
  pollSeconds?: number,
): {
  state: ApiState<T>
  /** Start over from the loading state. */
  retry: () => void
  /** Load again now and keep showing the current data. Drops any response already on its way. */
  refresh: () => void
} {
  const [state, setState] = useState<ApiState<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    let inFlight = false
    let missing = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const run = async () => {
      if (inFlight || missing) return
      inFlight = true
      clearTimeout(timer)
      try {
        const data = await load()
        if (!current) return
        setState({ status: 'success', data, refreshError: null })
      } catch (error) {
        if (!current) return
        if (error instanceof ApiRequestError && error.status === 404) {
          missing = true
          setState({ status: 'unavailable' })
        } else {
          const message = errorMessage(error)
          setState((previous) =>
            previous.status === 'success' ? { ...previous, refreshError: message } : { status: 'error', message },
          )
        }
      }
      inFlight = false
      if (pollSeconds && !document.hidden) timer = setTimeout(run, pollSeconds * 1000)
    }

    const onVisibilityChange = () => {
      if (document.hidden) clearTimeout(timer)
      else void run()
    }

    void run()
    if (pollSeconds) document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      current = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [load, pollSeconds, attempt])

  const refresh = useCallback(() => setAttempt((value) => value + 1), [])
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    refresh()
  }, [refresh])

  return { state, retry, refresh }
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.')
