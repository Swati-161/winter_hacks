import type { ReactNode } from 'react'
import { useApi } from '../lib/useApi'
import { Button } from './ui/button'
import { Card } from './ui/card'

/** Loads data and shows the loading, error and "not available yet" states around it. */
export function ApiView<T>({ load, children }: { load: () => Promise<T>; children: (data: T) => ReactNode }) {
  const { state, retry } = useApi(load)

  if (state.status === 'loading') {
    return (
      <p role="status" className="py-8 text-center text-muted">
        Loading…
      </p>
    )
  }
  if (state.status === 'unavailable') {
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
  return children(state.data)
}
