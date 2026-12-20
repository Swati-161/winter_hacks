import { request } from './client'
import type {
  AgentEvent,
  Allocation,
  AllocationStatus,
  AppConfig,
  AppNotification,
  CreateDonationRequest,
  CreateDonationResponse,
  CreateVolunteerRequest,
  DeliverAllocationRequest,
  Donation,
  DonationStatus,
  EstimateRequest,
  EstimateResponse,
  Health,
  ListResponse,
  Me,
  Ngo,
  NgoSelf,
  NotificationsResponse,
  ParseDonationRequest,
  ParseDonationResponse,
  PatchNgoRequest,
  PatchVolunteerRequest,
  Persona,
  RejectAllocationResponse,
  Stats,
  TimedListResponse,
  Volunteer,
  VolunteerTask,
} from './types'

interface PageQuery {
  limit?: number
  cursor?: string
}

const id = encodeURIComponent
const newKey = (): string => crypto.randomUUID()

// Public
export const getHealth = () => request<Health>({ method: 'GET', path: '/health' })
export const getConfig = () => request<AppConfig>({ method: 'GET', path: '/config' })
export const getDemoPersonas = () => request<{ items: Persona[] }>({ method: 'GET', path: '/demo/personas' })

// Identity
export const getMe = () => request<Me>({ method: 'GET', path: '/me' })

// Donor
export const estimateSurplus = (body: EstimateRequest) =>
  request<EstimateResponse>({ method: 'POST', path: '/estimate', body })

export const createDonation = (body: CreateDonationRequest, idempotencyKey = newKey()) =>
  request<CreateDonationResponse>({ method: 'POST', path: '/donations', body, idempotencyKey })

/** Only when `/config` says `aiParseEnabled`. A failed read is still a 200, with `source: "fallback"`. */
export const parseDonation = (body: ParseDonationRequest) =>
  request<ParseDonationResponse>({ method: 'POST', path: '/ai/parse-donation', body })

export const listDonations = (query: PageQuery & { status?: DonationStatus } = {}) =>
  request<TimedListResponse<Donation>>({ method: 'GET', path: '/donations', query: { ...query } })

export const getDonation = (donationId: string) =>
  request<Donation>({ method: 'GET', path: `/donations/${id(donationId)}` })

export const listAgentEvents = (donationId: string, query: PageQuery = {}) =>
  request<ListResponse<AgentEvent>>({
    method: 'GET',
    path: `/donations/${id(donationId)}/agent-events`,
    query: { ...query },
  })

// NGOs
export const listNgos = (query: { active?: boolean } = {}) =>
  request<ListResponse<Ngo>>({ method: 'GET', path: '/ngos', query: { ...query } })

/** The owning NGO and admin get `NgoSelf`; other roles get the public `Ngo`. */
export const getNgo = (ngoId: string) => request<Ngo | NgoSelf>({ method: 'GET', path: `/ngos/${id(ngoId)}` })

export const patchNgo = (ngoId: string, body: PatchNgoRequest) =>
  request<NgoSelf>({ method: 'PATCH', path: `/ngos/${id(ngoId)}`, body })

// Allocations
export const listAllocations = (query: PageQuery & { donationId?: string; status?: AllocationStatus } = {}) =>
  request<TimedListResponse<Allocation>>({ method: 'GET', path: '/allocations', query: { ...query } })

export const getAllocation = (allocationId: string) =>
  request<Allocation>({ method: 'GET', path: `/allocations/${id(allocationId)}` })

const allocationAction = <T>(allocationId: string, action: string, body: unknown, idempotencyKey: string) =>
  request<T>({ method: 'POST', path: `/allocations/${id(allocationId)}/${action}`, body, idempotencyKey })

export const acceptAllocation = (allocationId: string, idempotencyKey = newKey()) =>
  allocationAction<Allocation>(allocationId, 'accept', {}, idempotencyKey)

export const rejectAllocation = (allocationId: string, reason: string, idempotencyKey = newKey()) =>
  allocationAction<RejectAllocationResponse>(allocationId, 'reject', { reason }, idempotencyKey)

export const pickupAllocation = (allocationId: string, idempotencyKey = newKey()) =>
  allocationAction<Allocation>(allocationId, 'pickup', {}, idempotencyKey)

export const deliverAllocation = (
  allocationId: string,
  body: DeliverAllocationRequest,
  idempotencyKey = newKey(),
) => allocationAction<Allocation>(allocationId, 'deliver', body, idempotencyKey)

// Volunteers (may be 404 on a backend without Phase 2)
export const createVolunteer = (body: CreateVolunteerRequest) =>
  request<Volunteer>({ method: 'POST', path: '/volunteers', body })

export const getMyVolunteer = () => request<Volunteer>({ method: 'GET', path: '/volunteers/me' })

export const patchMyVolunteer = (body: PatchVolunteerRequest) =>
  request<Volunteer>({ method: 'PATCH', path: '/volunteers/me', body })

export const listMyTasks = () => request<{ items: VolunteerTask[] }>({ method: 'GET', path: '/volunteers/me/tasks' })

export const volunteerAcceptTask = (allocationId: string, idempotencyKey = newKey()) =>
  allocationAction<VolunteerTask>(allocationId, 'volunteer-accept', {}, idempotencyKey)

// Notifications (may be 404 on a backend without Phase 2)
export const listNotifications = (query: PageQuery = {}) =>
  request<NotificationsResponse>({ method: 'GET', path: '/notifications', query: { ...query } })

export const markNotificationRead = (notificationId: string) =>
  request<AppNotification>({ method: 'PATCH', path: `/notifications/${id(notificationId)}`, body: { read: true } })

// Impact
export const getStats = () => request<Stats>({ method: 'GET', path: '/stats' })
