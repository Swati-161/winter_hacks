import type { Donation } from '../api'

export const steps = ['Posted', 'Matched', 'Accepted', 'On the way', 'Delivered']

const reachedByStatus: Record<string, number> = {
  matched: 1,
  partially_matched: 1,
  accepted: 2,
  in_transit: 3,
  partially_delivered: 3,
  delivered: 4,
}

/** Index of the last step reached. */
export function reachedStep(donation: Donation): number {
  if (donation.status !== 'expired') return reachedByStatus[donation.status] ?? 0
  if (donation.pickedUpAt) return 3
  if (donation.acceptedAt) return 2
  return donation.allocations.length > 0 ? 1 : 0
}

/** No more changes are expected, so a countdown would mean nothing. */
export const isClosed = (status: string) => status === 'delivered' || status === 'expired'

export function statusMessage(donation: Donation): string {
  switch (donation.status) {
    case 'needs_review':
      return 'A person needs to review the handling details. This donation is not offered to NGOs until then.'
    case 'pending':
    case 'matching':
      return 'Looking for NGOs that can collect in time.'
    case 'unmatched':
      return 'No NGO can take this right now.'
    case 'partially_matched':
      return `${donation.allocatedPlates} of ${donation.plates} plates are offered. ${donation.remainingPlates} have no NGO yet.`
    case 'matched':
      return 'Offered to NGOs. Waiting for them to accept.'
    case 'accepted':
      return 'Accepted. Waiting for pickup.'
    case 'in_transit':
      return 'Picked up and on the way.'
    case 'partially_delivered':
      return `${donation.deliveredPlates} of ${donation.plates} plates delivered so far.`
    case 'delivered':
      return `${donation.deliveredPlates} plates delivered. ${donation.peopleFed} people fed.`
    case 'expired':
      return 'The operational deadline passed before this donation was delivered.'
    default:
      return ''
  }
}
