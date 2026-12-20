import { humanize } from '../lib/format'
import { Badge, type BadgeTone } from './ui/badge'

const toneByStatus: Record<string, BadgeTone> = {
  matched: 'neutral',
  partially_matched: 'neutral',
  assigned: 'neutral',
  accepted: 'green',
  in_transit: 'green',
  picked_up: 'green',
  partially_delivered: 'green',
  delivered: 'green',
  needs_review: 'danger',
  unmatched: 'danger',
  rejected: 'danger',
  timed_out: 'danger',
  expired: 'danger',
  cancelled: 'danger',
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={toneByStatus[status]}>{humanize(status)}</Badge>
}
