import { useCallback, useEffect, useState } from 'react'
import { ApiRequestError } from '../api'

export type ApiState<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  /** 404: the endpoint isn't on this backend yet. */
  | { status: 'unavailable' }
  | { status: 'error'; message: string }

/** Loads once on mount. Pass a stable `load` function (module-level or from useCallback). */
export function useApi<T>(load: () => Promise<T>): { state: ApiState<T>; retry: () => void } {
  const [state, setState] = useState<ApiState<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    load().then(
      (data) => {
        if (current) setState({ status: 'success', data })
      },
      (error: unknown) => {
        if (!current) return
        if (error instanceof ApiRequestError && error.status === 404) setState({ status: 'unavailable' })
        else setState({ status: 'error', message: error instanceof Error ? error.message : 'Something went wrong.' })
      },
    )
    return () => {
      current = false
    }
  }, [load, attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }, [])

  return { state, retry }
}
