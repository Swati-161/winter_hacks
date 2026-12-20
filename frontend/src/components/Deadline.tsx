import { formatDateTime } from '../lib/format'

/** `safeUntil` is an operational redistribution deadline. It says nothing about whether food is safe. */
export function Deadline({ at }: { at: string | null }) {
  return (
    <p className="text-sm text-muted">
      Redistribution deadline: {at ? <time dateTime={at}>{formatDateTime(at)}</time> : 'not set'}
    </p>
  )
}
