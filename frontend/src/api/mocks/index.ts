import type { ApiRequest } from '../client'
import { ApiRequestError } from '../errors'
import type {
  Allocation,
  AllocationStatus,
  AllocationSummary,
  CreateDonationRequest,
  CreateDonationResponse,
  Donation,
  Persona,
} from '../types'
import * as fixtures from './fixtures'

// The contract fixtures are read-only. The one flow with state is creating a donation: its first
// detail read says "matching", later ones say "matched" (contract §18).

const created: { donation: Donation; matched: boolean }[] = []

const now = () => new Date().toISOString()
const page = <T>(items: T[]) => ({ items, nextCursor: null })
const notFound = () => new ApiRequestError(404, { code: 'NOT_FOUND', message: 'Not found in the mock data.' })

/** The matching state: same donation before any plates are allocated. */
function beforeMatch(donation: Donation): Donation {
  return {
    ...donation,
    status: 'matching',
    allocatedPlates: 0,
    remainingPlates: donation.plates,
    matchedAt: null,
    matchReason: null,
    matchSource: null,
    allocations: [],
    agentLog: [],
  }
}

function allDonations(): Donation[] {
  const mine = created.map((entry) => (entry.matched ? entry.donation : beforeMatch(entry.donation)))
  return [...mine.reverse(), fixtures.donation].map((donation) => ({ ...donation, serverTime: now() }))
}

function visibleDonations(persona: Persona): Donation[] {
  return allDonations().filter((donation) => {
    if (persona.role === 'admin') return true
    if (persona.role === 'donor') return donation.donorId === persona.userId
    if (persona.role === 'ngo') return donation.allocations.some((item) => item.ngoId === persona.ngoId)
    return false
  })
}

function toAllocation(donation: Donation, summary: AllocationSummary): Allocation {
  return {
    ...summary,
    status: summary.status as AllocationStatus,
    donationId: donation.donationId,
    deliveredPlates: 0,
    peopleFed: 0,
    matchReason: `${summary.allocatedPlates} plates, ETA ${summary.routeEtaMinutes} min.`,
    safeUntil: donation.safeUntil,
    matchedAt: donation.matchedAt,
    acceptedAt: null,
    pickedUpAt: null,
    deliveredAt: null,
    rejectionReason: null,
    version: 1,
    donation: {
      donorName: donation.donorName,
      foodItems: donation.foodItems,
      addressText: donation.addressText,
      lat: donation.lat,
      lng: donation.lng,
      category: donation.category,
      containsNonVeg: donation.containsNonVeg,
    },
    serverTime: now(),
  }
}

function visibleAllocations(persona: Persona): Allocation[] {
  return visibleDonations(persona)
    .flatMap((donation) => donation.allocations.map((summary) => toAllocation(donation, summary)))
    .filter((item) => persona.role !== 'ngo' || item.ngoId === persona.ngoId)
}

function createDonation(persona: Persona, body: CreateDonationRequest): CreateDonationResponse {
  const suffix = `mock_${created.length + 1}`
  const createdAt = now()
  const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
  const donation: Donation = {
    ...fixtures.donation,
    ...body,
    donationId: `dnr_${suffix}`,
    donorId: persona.userId,
    cookedAt: body.cookedAt ?? null,
    expiryDate: body.expiryDate ?? null,
    imageKeys: body.imageKeys ?? [],
    allocatedPlates: body.plates,
    safeUntil: body.expiryDate ?? inMinutes(240),
    createdAt,
    matchedAt: createdAt,
    containsNonVeg: body.foodItems.some((item) => !item.isVeg),
    matchReason: 'Matched to 1 NGO by capacity and travel time.',
    allocations: [
      {
        ...fixtures.donation.allocations[0],
        allocationId: `alc_${suffix}`,
        allocatedPlates: body.plates,
        responseDeadline: inMinutes(fixtures.config.responseTimeoutMinutes),
      },
    ],
    agentLog: [{ ...fixtures.donation.agentLog![0], at: createdAt }],
  }
  created.push({ donation, matched: false })
  return {
    donationId: donation.donationId,
    status: 'pending',
    safetyReviewStatus: donation.safetyReviewStatus,
    safeUntil: donation.safeUntil,
    createdAt,
  }
}

function getDonation(persona: Persona, donationId: string): Donation {
  const found = visibleDonations(persona).find((item) => item.donationId === donationId)
  if (!found) throw notFound()
  const entry = created.find((item) => item.donation.donationId === donationId)
  if (entry) entry.matched = true
  return found
}

function handleGet(persona: Persona, path: string, query: NonNullable<ApiRequest['query']>): unknown {
  switch (path) {
    case '/me':
      return { ...persona, email: null, active: true, demoMode: true }
    case '/donations': {
      const items = visibleDonations(persona)
        .filter((item) => !query.status || item.status === query.status)
        .map(({ agentLog: _omitted, ...item }) => item)
      return { ...page(items), serverTime: now() }
    }
    case '/allocations': {
      const items = visibleAllocations(persona).filter(
        (item) =>
          (!query.status || item.status === query.status) &&
          (!query.donationId || item.donationId === query.donationId),
      )
      return { ...page(items), serverTime: now() }
    }
    case '/ngos': {
      const { phone: _phone, updatedAt: _updatedAt, version: _version, ...publicNgo } = fixtures.ngo
      return page([publicNgo])
    }
    case '/stats':
      return { ...fixtures.stats, serverTime: now() }
    case '/volunteers/me':
      return fixtures.volunteer
    case '/volunteers/me/tasks':
      return { items: fixtures.tasks }
    case '/notifications':
      return { ...page(fixtures.notifications), unreadCount: 1 }
  }

  const [, resource, id, child] = path.split('/')
  if (resource === 'donations' && child === 'agent-events') {
    return page(fixtures.agentEvents.filter((item) => item.donationId === id))
  }
  if (resource === 'donations' && !child) return getDonation(persona, id)
  if (resource === 'allocations' && !child) {
    const found = visibleAllocations(persona).find((item) => item.allocationId === id)
    if (found) return found
  }
  if (resource === 'ngos' && id === fixtures.ngo.ngoId) return fixtures.ngo
  throw notFound()
}

export async function mockRequest(req: ApiRequest, persona: Persona | null): Promise<unknown> {
  await new Promise((resolve) => setTimeout(resolve, 200))

  if (req.method === 'GET') {
    if (req.path === '/health') return { ok: true, service: 'feastforward', demoMode: true, serverTime: now() }
    if (req.path === '/config') return fixtures.config
    if (req.path === '/demo/personas') return { items: fixtures.personas }
  }
  if (!persona) throw new ApiRequestError(401, { code: 'UNAUTHORIZED', message: 'Authentication required.' })

  if (req.method === 'GET') return handleGet(persona, req.path, req.query ?? {})
  if (req.method === 'POST' && req.path === '/estimate') return fixtures.estimate
  if (req.method === 'POST' && req.path === '/ai/parse-donation') return fixtures.parsedDonation
  if (req.method === 'POST' && req.path === '/donations') {
    return createDonation(persona, req.body as CreateDonationRequest)
  }
  throw new ApiRequestError(501, {
    code: 'MOCK_UNSUPPORTED',
    message: 'This action is not available with mock data. Run the API and set VITE_USE_MOCKS=false to try it.',
  })
}
