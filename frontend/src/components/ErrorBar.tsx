import { Button } from './ui/button'

/** Kept outside the cards: a failed action often moves its card to another group. */
export function ErrorBar({ message, onDismiss }: { message: string | null; onDismiss: () => void }) {
  if (!message) return null
  return (
    <div
      role="alert"
      className="sticky top-20 z-5 mt-4 flex items-center justify-between gap-3 rounded-xl border border-maroon bg-rose-soft px-3 py-2"
    >
      <p className="min-w-0 break-words">{message}</p>
      <Button variant="outline" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  )
}
