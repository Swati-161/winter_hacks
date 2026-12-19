import type { ReactNode } from 'react'
import { useApi } from '../lib/useApi'
import { Button } from './ui/button'
import { Card } from './ui/card'

/** Loads data and shows the loading, error and "not available yet" states around it. */
export function ApiView<T>({
  load,
  pollSeconds,
  notFound,
  children,
}: {
  load: () => Promise<T>
  /** Refresh this often while the tab is visible. */
  pollSeconds?: number
  /** Shown on 404 instead of the "not available yet" card. */
  notFound?: ReactNode
  children: (data: T, refresh: () => void) => ReactNode
}) {
  const { state, retry, refresh } = useApi(load, pollSeconds)

  if (state.status === 'loading') {
    return (
      <p role="status" className="py-8 text-center text-muted">
        Loading…
      </p>
    )
  }
  if (state.status === 'unavailable') {
    if (notFound) return notFound
    return (
      <Card className="bg-marigold-soft">
        <h2 className="font-semibold">Not available yet</h2>
        <p className="mt-1">The API you are connected to doesn't have this feature yet. Everything else still works.</p>
        <Button variant="outline" className="mt-3" onClick={retry}>
          Check again
        </Button>
      </Card>
    )
  }
  if (state.status === 'error') {
    return (
      <Card role="alert" className="bg-rose-soft">
        <h2 className="font-semibold">Couldn't load this</h2>
        <p className="mt-1 break-words">{state.message}</p>
        <Button className="mt-3" onClick={retry}>
          Try again
        </Button>
      </Card>
    )
  }
  return (
    <>
      {state.refreshError && (
        <p role="status" className="mb-3 rounded-xl bg-rose-soft px-3 py-2 text-sm break-words">
          Couldn't refresh. Showing the last update. {state.refreshError}
        </p>
      )}
      {children(state.data, refresh)}
    </>
  )
}
