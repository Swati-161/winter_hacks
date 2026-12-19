import { humanize } from '../lib/format'
import { Badge, type BadgeTone } from './ui/badge'

const toneByStatus: Record<string, BadgeTone> = {
  matched: 'marigold',
  partially_matched: 'marigold',
  assigned: 'marigold',
  accepted: 'leaf',
  in_transit: 'leaf',
  picked_up: 'leaf',
  partially_delivered: 'leaf',
  delivered: 'leaf',
  needs_review: 'rose',
  unmatched: 'rose',
  rejected: 'rose',
  timed_out: 'rose',
  expired: 'rose',
  cancelled: 'rose',
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={toneByStatus[status]}>{humanize(status)}</Badge>
}
