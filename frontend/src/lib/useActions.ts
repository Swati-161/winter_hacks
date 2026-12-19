import { useState } from 'react'
import { errorMessage } from './useApi'

/** Runs one API action. Resolves to false when it failed; the page shows the message. */
export type RunAction = (action: () => Promise<unknown>) => Promise<boolean>

/** Page-level error for card actions. Every action is followed by a refresh, even a failed one. */
export function useActionRunner() {
  const [error, setError] = useState<string | null>(null)
  const runWith =
    (refresh: () => void): RunAction =>
    async (action) => {
      setError(null)
      try {
        await action()
        return true
      } catch (problem) {
        setError(errorMessage(problem))
        return false
      } finally {
        refresh()
      }
    }
  return { error, clearError: () => setError(null), runWith }
}

/** `busy` stays on after success: the card is replaced as soon as the list refreshes. */
export function useAction(run: RunAction) {
  const [busy, setBusy] = useState(false)
  const start = async (action: () => Promise<unknown>) => {
    setBusy(true)
    if (!(await run(action))) setBusy(false)
  }
  return { busy, start }
}
