import type { Donation } from '../api'
import { Badge } from './ui/badge'

export function MatchSourceBadge({ source }: { source: Donation['matchSource'] | undefined }) {
  if (source === 'agent') return <Badge tone="leaf">AI matched</Badge>
  if (source === 'greedy_fallback') return <Badge>Rule-based match</Badge>
  return null
}
