import { useApp } from '../app/AppContext'
import { cn } from '../lib/cn'
import { formatDateTime, formatDuration } from '../lib/format'
import { useServerNow } from '../lib/useServerNow'

/** Time left until the operational deadline. Turns to alert styling inside `warningMinutes`. */
export function Countdown({
  safeUntil,
  serverTime,
  label = 'Operational deadline',
}: {
  safeUntil: string
  serverTime: string
  label?: string
}) {
  const { config } = useApp()
  const remaining = Date.parse(safeUntil) - useServerNow(serverTime)
  const alert = remaining <= config.warningMinutes * 60_000

  return (
    <div className={cn('rounded-xl px-3 py-2', alert ? 'bg-maroon text-white' : 'bg-marigold-soft')}>
      <p className="text-sm">
        {label}: <time dateTime={safeUntil}>{formatDateTime(safeUntil)}</time>
      </p>
      <p role="timer" className="text-xl font-bold tabular-nums">
        {remaining > 0 ? `${formatDuration(remaining)} left` : 'Deadline passed'}
      </p>
    </div>
  )
}
