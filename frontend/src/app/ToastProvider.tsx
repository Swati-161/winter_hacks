import { useMemo, useState, type ReactNode } from 'react'
import { Button } from '../components/ui/button'
import { ToastContext } from './ToastContext'

const MAX_TOASTS = 3

export function ToastProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<string[]>([])
  const api = useMemo(
    () => ({
      showError: (message: string) =>
        setMessages((previous) => [...previous.filter((item) => item !== message), message].slice(-MAX_TOASTS)),
      clearToasts: () => setMessages([]),
    }),
    [],
  )

  return (
    <ToastContext value={api}>
      {children}
      {/* Above the tab bar on phones. */}
      <div className="pointer-events-none fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 grid gap-2 md:inset-x-auto md:right-6 md:bottom-6 md:w-96">
        {messages.map((message) => (
          <div
            key={message}
            role="alert"
            className="pointer-events-auto flex items-center justify-between gap-3 rounded-3xl border border-danger bg-danger-soft px-4 py-3 shadow-lg"
          >
            <p className="min-w-0 break-words">{message}</p>
            <Button
              variant="outline"
              className="shrink-0"
              onClick={() => setMessages((previous) => previous.filter((item) => item !== message))}
            >
              Dismiss
            </Button>
          </div>
        ))}
      </div>
    </ToastContext>
  )
}
