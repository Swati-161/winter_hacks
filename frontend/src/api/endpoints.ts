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
  Role,
  StorageCondition,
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

// Uploads
export const presignUpload = (body: { fileName: string; contentType: string; byteSize: number }) =>
  request<{ uploadUrl: string; imageKey: string; expiresInSeconds: number; headers: Record<string, string> }>({
    method: 'POST',
    path: '/uploads/presign',
    body,
  })

// Routes
export interface RouteStop {
  seq: number
  kind: 'pickup' | 'dropoff'
  allocationId: string
  lat: number
  lng: number
}

export interface Route {
  routeId: string
  volunteerId: string | null
  volunteerName?: string | null
  volunteerLocation?: { lat: number; lng: number; updatedAt: string | null } | null
  allocationStatus?: string
  etaMinutes: number
  stops: RouteStop[]
  geometry: { type: 'LineString'; coordinates: [number, number][] }
  source: 'location_service' | 'haversine_fallback'
}

export const getRoute = (routeId: string) => request<Route>({ method: 'GET', path: `/routes/${id(routeId)}` })

// Command centre
export interface CommandCentre {
  serverTime: string
  donations: { donationId: string; lat: number; lng: number; status: string; plates: number; safeUntil: string | null }[]
  ngos: { ngoId: string; ngoName?: string; lat: number; lng: number; needLevel: number; availableCapacityPlates: number }[]
  volunteers: { volunteerId: string; volunteerName?: string; lat: number; lng: number; available: boolean }[]
  allocations: {
    allocationId: string
    donationId: string
    ngoId: string
    volunteerId: string | null
    allocatedPlates: number
    status: string
  }[]
  alerts: { kind: string; donationId: string; message: string }[]
}

export const getCommandCentre = () => request<CommandCentre>({ method: 'GET', path: '/command-centre' })

// Registration (contract §20)
export type RequestedRole = 'ngo' | 'volunteer'

export interface RegistrationRequest {
  requestId: string
  userId: string
  email: string | null
  requestedRole: RequestedRole
  status: 'pending' | 'approved' | 'rejected'
  details: Record<string, string | number | boolean | string[]>
  createdAt: string
  updatedAt: string
  reviewedBy: string | null
  reviewedAt: string | null
  rejectionReason: string | null
  ngoId: string | null
  volunteerId: string | null
}

export interface NgoRegistration {
  requestedRole: 'ngo'
  organisationName: string
  contactPerson: string
  phone: string
  addressText: string
  lat: number
  lng: number
  acceptsNonVeg: boolean
  storageCapabilities: StorageCondition[]
}

export interface VolunteerRegistration {
  requestedRole: 'volunteer'
  name: string
  phone: string
  addressText: string
  lat: number
  lng: number
}

export interface RegistrationStatus {
  userId: string
  email: string | null
  role: Role | null
  request: RegistrationRequest | null
}

export const registerDonor = (bearerToken: string, name: string) =>
  request<{ userId: string; role: 'donor'; status: 'approved'; displayName: string; refreshTokenRequired: boolean }>({
    method: 'POST',
    path: '/registrations/donor',
    body: name ? { name } : {},
    bearerToken,
  })

export const submitRegistrationRequest = (bearerToken: string, body: NgoRegistration | VolunteerRegistration) =>
  request<RegistrationRequest>({ method: 'POST', path: '/registrations/requests', body, bearerToken })

export const getRegistrationStatus = (bearerToken: string) =>
  request<RegistrationStatus>({ method: 'GET', path: '/registrations/me', bearerToken })

export const listRegistrationRequests = (query: { status?: string; requestedRole?: RequestedRole } = {}) =>
  request<ListResponse<RegistrationRequest>>({ method: 'GET', path: '/registrations/requests', query })

export const approveRegistrationRequest = (requestId: string) =>
  request<RegistrationRequest>({ method: 'POST', path: `/registrations/requests/${id(requestId)}/approve`, body: {} })

export const rejectRegistrationRequest = (requestId: string, reason: string) =>
  request<RegistrationRequest>({
    method: 'POST',
    path: `/registrations/requests/${id(requestId)}/reject`,
    body: reason ? { reason } : {},
  })
