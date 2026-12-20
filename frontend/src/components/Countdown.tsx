import { useApp } from '../app/AppContext'
import { cn } from '../lib/cn'
import { formatDateTime, formatDuration } from '../lib/format'
import { useServerNow } from '../lib/useServerNow'

/** Time left until the redistribution deadline. Turns to alert styling inside `warningMinutes`. */
export function Countdown({
  safeUntil,
  serverTime,
  label = 'Redistribution deadline',
}: {
  safeUntil: string
  serverTime: string
  label?: string
}) {
  const { config } = useApp()
  const remaining = Date.parse(safeUntil) - useServerNow(serverTime)
  const alert = remaining <= config.warningMinutes * 60_000

  return (
    <div className={cn('rounded-2xl px-4 py-3', alert ? 'bg-marigold' : 'bg-surface-alt')}>
      <p className="text-sm">
        {label}: <time dateTime={safeUntil}>{formatDateTime(safeUntil)}</time>
      </p>
      <p role="timer" className="font-heading text-2xl font-bold tabular-nums">
        {remaining > 0 ? `${formatDuration(remaining)} left` : 'Deadline passed'}
      </p>
    </div>
  )
}
