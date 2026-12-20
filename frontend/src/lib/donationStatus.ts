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

/** Unallocated plates can still be matched until the operational redistribution deadline. */
export function beforeDeadline(donation: Donation): boolean {
  if (isClosed(donation.status) || donation.status === 'needs_review') return false
  if (!donation.safeUntil) return true
  return Date.parse(donation.safeUntil) > Date.parse(donation.serverTime)
}

/** Text for plates that no NGO has taken. */
export function unallocatedText(donation: Donation): string {
  const plates = `${donation.remainingPlates} ${donation.remainingPlates === 1 ? 'plate has' : 'plates have'} no NGO`
  return beforeDeadline(donation)
    ? `${plates} yet`
    : `${plates} and the redistribution deadline has passed`
}

/** Open donations first, then delivered, then the ones that went nowhere. */
const listGroup = (status: string) => {
  if (status === 'delivered') return 1
  return status === 'expired' || status === 'needs_review' ? 2 : 0
}

/** For a donor's list: by group, newest first within each. */
export const sortForList = (donations: Donation[]): Donation[] =>
  [...donations].sort(
    (a, b) => listGroup(a.status) - listGroup(b.status) || Date.parse(b.createdAt) - Date.parse(a.createdAt),
  )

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
      return `${donation.allocatedPlates} of ${donation.plates} plates are offered to NGOs.${
        donation.allocations.some((item) => item.status === 'accepted') ? ' Some of those offers are accepted.' : ''
      } ${
        beforeDeadline(donation)
          ? `${donation.remainingPlates} plates have no NGO yet and stay available for matching until the redistribution deadline.`
          : unallocatedText(donation) + '.'
      }`
    case 'matched':
      return 'Offered to NGOs. Waiting for them to accept.'
    case 'accepted':
      return 'Accepted. Waiting for pickup.'
    case 'in_transit':
      return donation.remainingPlates > 0
        ? `Picked up and on the way. ${unallocatedText(donation)}.`
        : 'Picked up and on the way.'
    case 'partially_delivered':
      return `${donation.deliveredPlates} of ${donation.plates} plates delivered so far.${
        donation.remainingPlates > 0 ? ` ${unallocatedText(donation)}.` : ''
      }`
    case 'delivered':
      return `${donation.deliveredPlates} plates delivered. ${donation.peopleFed} people fed.`
    case 'expired':
      return 'The redistribution deadline passed before this donation was delivered.'
    default:
      return ''
  }
}
