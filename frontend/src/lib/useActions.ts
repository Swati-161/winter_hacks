import { useState } from 'react'
import { useToast } from '../app/ToastContext'
import { errorMessage } from './useApi'

/** Runs one API action. Resolves to false when it failed; a toast shows the message. */
export type RunAction = (action: () => Promise<unknown>) => Promise<boolean>

/** Runs card actions and shows failures as toasts. Every action is followed by a refresh, even a failed one. */
export function useActionRunner() {
  const { showError, clearToasts } = useToast()
  return (refresh: () => void): RunAction =>
    async (action) => {
      clearToasts()
      try {
        await action()
        return true
      } catch (problem) {
        showError(errorMessage(problem))
        return false
      } finally {
        refresh()
      }
    }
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
