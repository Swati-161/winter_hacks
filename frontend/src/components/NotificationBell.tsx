import { useEffect, useRef, useState } from 'react'
import { listNotifications, markNotificationRead } from '../api'
import { useApp } from '../app/AppContext'
import { cn } from '../lib/cn'
import { formatDateTime } from '../lib/format'
import { errorMessage, useApi } from '../lib/useApi'

const load = () => listNotifications()

/** Hidden until the first response, and for good if the backend has no notifications (404). */
export function NotificationBell() {
  const { config } = useApp()
  const { state, refresh } = useApi(load, config.pollSeconds)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (state.status !== 'success') return null
  const { items, unreadCount } = state.data

  const markRead = async (notificationId: string) => {
    setError(null)
    try {
      await markNotificationRead(notificationId)
    } catch (problem) {
      setError(errorMessage(problem))
    }
    refresh()
  }

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        onClick={() => setOpen(!open)}
        className="relative flex size-11 cursor-pointer items-center justify-center rounded-xl hover:bg-maroon-dark"
      >
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute top-0 right-0 min-w-5 rounded-full bg-marigold px-1 text-center text-xs leading-5 font-bold text-ink">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section
          aria-label="Notifications"
          className="fixed inset-x-3 top-20 max-h-[70dvh] overflow-y-auto rounded-2xl border border-line bg-card text-ink shadow-lg sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-96"
        >
          {error && (
            <p role="alert" className="bg-rose-soft px-4 py-2 break-words">
              {error}
            </p>
          )}
          {items.length === 0 && <p className="p-4 text-muted">No notifications yet.</p>}
          <ul className="divide-y divide-line">
            {items.map((item) => {
              const unread = item.readAt === null
              return (
                <li key={item.notificationId}>
                  <button
                    type="button"
                    aria-disabled={!unread}
                    onClick={() => {
                      if (unread) void markRead(item.notificationId)
                    }}
                    className={cn(
                      'block min-h-11 w-full px-4 py-3 text-left',
                      unread ? 'cursor-pointer bg-marigold-soft font-semibold' : 'cursor-default',
                    )}
                  >
                    {unread && <span className="sr-only">Unread: </span>}
                    {item.message}
                    <span className="block text-sm font-normal text-muted">{formatDateTime(item.createdAt)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
