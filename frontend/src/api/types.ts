// Contract §17, copied verbatim from docs/API_CONTRACTS.md. Change the contract first.

export type Role = "donor" | "ngo" | "volunteer" | "admin";
export type EventType = "wedding" | "corporate" | "festival" | "restaurant" | "other";
export type FoodCategory = "cooked" | "packaged";
export type StorageCondition =
  | "hot_held"
  | "room_temp"
  | "refrigerated"
  | "frozen"
  | "packaged_ambient"
  | "packaged_refrigerated";

export interface FoodItem {
  name: string;
  isVeg: boolean;
}

export interface HandlingHistory {
  keptCovered?: boolean;
  temperatureC?: number | null;
  reheated?: boolean;
  packageIntact?: boolean;
  notes?: string;
}

export interface ApiError {
  code: string;
  message: string;
  details?: { field: string; issue: string }[];
}

export interface AllocationSummary {
  allocationId: string;
  ngoId: string;
  ngoName: string;
  volunteerId: string | null;
  allocatedPlates: number;
  status: string;
  responseDeadline: string | null;
  routeEtaMinutes: number | null;
}

export interface Donation {
  donationId: string;
  donorId: string;
  donorName: string;
  eventType: EventType;
  foodItems: FoodItem[];
  plates: number;
  allocatedPlates: number;
  deliveredPlates: number;
  remainingPlates: number;
  category: FoodCategory;
  cookedAt: string | null;
  expiryDate: string | null;
  storageCondition: StorageCondition;
  handlingHistory: HandlingHistory;
  untouchedConfirmed: boolean;
  imageKeys: string[];
  safetyReviewStatus: "approved" | "needs_review" | "rejected";
  safeUntil: string | null;
  createdAt: string;
  matchedAt: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  lat: number;
  lng: number;
  addressText: string;
  status: string;
  matchReason: string | null;
  matchSource: "optimizer" | "greedy_fallback" | "agent" | null;
  triedNgoIds: string[];
  rejections: { ngoId: string; reason: string; at: string }[];
  peopleFed: number;
  containsNonVeg: boolean;
  warning: boolean;
  allocations: AllocationSummary[];
  agentLog?: { at: string; action: string; ngoId: string | null; reason: string }[];
  serverTime: string;
}

export interface CreateDonationRequest {
  donorName: string;
  eventType: EventType;
  foodItems: FoodItem[];
  plates: number;
  category: FoodCategory;
  cookedAt?: string | null;
  expiryDate?: string | null;
  storageCondition: StorageCondition;
  handlingHistory: HandlingHistory;
  untouchedConfirmed: true;
  imageKeys?: string[];
  lat: number;
  lng: number;
  addressText: string;
}

export interface CreateDonationResponse {
  donationId: string;
  status: string;
  safetyReviewStatus: string;
  safeUntil: string | null;
  createdAt: string;
  reviewReasons?: string[];
}

export interface EstimateRequest {
  guestsInvited?: number;
  guestsCateredFor?: number;
  guestsAttended: number;
  attendanceMode?: "expected" | "actual";
  eventType: EventType;
  totalPlatesPrepared?: number;
}

export interface EstimateResponse {
  estimatedPlates: number;
  capped: boolean;
  usedGuestsInvitedProxy: boolean;
  attendanceMode: "expected" | "actual";
  formula: string;
  explanation: string;
  inputsUsed: Record<string, string | number>;
}

// ---------------------------------------------------------------------------
// Enums from contract §6 that §17 leaves as plain strings.
// ---------------------------------------------------------------------------

export type DonationStatus =
  | "needs_review"
  | "pending"
  | "matching"
  | "unmatched"
  | "matched"
  | "partially_matched"
  | "accepted"
  | "in_transit"
  | "partially_delivered"
  | "delivered"
  | "expired";

export type AllocationStatus =
  | "matched"
  | "accepted"
  | "rejected"
  | "timed_out"
  | "picked_up"
  | "delivered"
  | "expired";

export type VolunteerTaskStatus = "assigned" | "accepted" | "picked_up" | "delivered" | "cancelled";

export type NotificationType =
  | "allocation_offered"
  | "allocation_accepted"
  | "allocation_rejected"
  | "allocation_timed_out"
  | "reassigned"
  | "pickup_assigned"
  | "pickup_deadline"
  | "delivered"
  | "donation_expired";

// ---------------------------------------------------------------------------
// Shapes the contract shows as JSON examples (§4, §7, §9, §10).
// ---------------------------------------------------------------------------

export interface ListResponse<T> {
  items: T[];
  nextCursor: string | null;
}

export interface TimedListResponse<T> extends ListResponse<T> {
  serverTime: string;
}

/** §9.1 */
export interface Health {
  ok: boolean;
  service: string;
  demoMode: boolean;
  serverTime: string;
}

/** §9.2 */
export interface AppConfig {
  warningMinutes: number;
  safetyBufferMinutes: number;
  maxRadiusKm: number;
  pollSeconds: number;
  responseTimeoutMinutes: number;
  platesPerGuest: number;
  leftoverRate: Record<EventType, number>;
  noShowWasteRate: number;
  kgPerPlate: number;
  co2ePerKgFood: number;
  seedCity: { name: string; lat: number; lng: number };
  eventTypes: EventType[];
  storageConditions: StorageCondition[];
  demoMode: boolean;
  mapsEnabled: boolean;
  aiParseEnabled: boolean;
  uploadsEnabled: boolean;
}

/** §9.3 */
export interface Persona {
  userId: string;
  role: Role;
  displayName: string;
  ngoId: string | null;
  volunteerId: string | null;
}

/** §9.4 */
export interface Me extends Persona {
  email: string | null;
  active: boolean;
  demoMode: boolean;
}

/** §7.4 */
export interface Allocation {
  allocationId: string;
  donationId: string;
  ngoId: string;
  ngoName: string;
  volunteerId: string | null;
  allocatedPlates: number;
  deliveredPlates: number;
  peopleFed: number;
  status: AllocationStatus;
  matchReason: string | null;
  routeEtaMinutes: number | null;
  safeUntil: string | null;
  matchedAt: string | null;
  responseDeadline: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  rejectionReason: string | null;
  version: number;
  donation: {
    donorName: string;
    foodItems: FoodItem[];
    addressText: string;
    lat: number;
    lng: number;
    category: FoodCategory;
    containsNonVeg: boolean;
  };
  serverTime: string;
}

/** §9.15 */
export interface RejectAllocationResponse {
  allocation: Allocation;
  donationId: string;
  releasedPlates: number;
  replanQueued: boolean;
}

/** §10.2 */
export interface DeliverAllocationRequest {
  deliveredPlates: number;
  peopleFed: number;
}

/** §7.5: directory view. Never includes `phone`. */
export interface Ngo {
  ngoId: string;
  name: string;
  lat: number;
  lng: number;
  addressText: string;
  capacityPlates: number;
  demandPlates: number;
  reservedPlates: number;
  availableCapacityPlates: number;
  unmetDemandPlates: number;
  needLevel: number;
  acceptsNonVeg: boolean;
  storageCapabilities: StorageCondition[];
  dietaryRestrictions: string[];
  active: boolean;
}

/** §7.6: what the owning NGO and admin see. */
export interface NgoSelf extends Ngo {
  phone: string | null;
  updatedAt: string | null;
  version: number;
}

/** §9.11 */
export interface PatchNgoRequest {
  demandPlates?: number;
  capacityPlates?: number;
  needLevel?: number;
  acceptsNonVeg?: boolean;
  storageCapabilities?: StorageCondition[];
  dietaryRestrictions?: string[];
  active?: boolean;
  phone?: string;
  version: number;
}

/** §9.16 */
export interface Stats {
  donationsCompleted: number;
  platesRescued: number;
  peopleFed: number;
  foodMassKg: number;
  co2eKg: number;
  avgMatchMinutes: number;
  estimatesAreApproximate: boolean;
  massFormula: string;
  co2eFormula: string;
  syntheticData: boolean;
  recentDeliveries: {
    allocationId: string;
    donationId: string;
    donorName: string;
    ngoName: string;
    deliveredPlates: number;
    peopleFed: number;
    deliveredAt: string;
    addressText: string;
  }[];
  serverTime: string;
}

/** §10.3 */
export interface CreateVolunteerRequest {
  name: string;
  lat: number;
  lng: number;
  available: boolean;
  vehicleCapacityPlates: number;
  availabilityStart?: string | null;
  availabilityEnd?: string | null;
}

/** §10.3: the contract names the fields but gives no example of the response. */
export interface Volunteer {
  volunteerId: string;
  name: string;
  lat: number;
  lng: number;
  available: boolean;
  vehicleCapacityPlates: number;
  availabilityStart: string | null;
  availabilityEnd: string | null;
  version: number;
}

/** §10.4 */
export interface PatchVolunteerRequest {
  lat?: number;
  lng?: number;
  available?: boolean;
  vehicleCapacityPlates?: number;
  availabilityStart?: string | null;
  availabilityEnd?: string | null;
  version: number;
}

export interface TaskStop {
  label: string;
  addressText: string;
  lat: number;
  lng: number;
}

/** §10.5 */
export interface VolunteerTask {
  taskId: string;
  allocationId: string;
  status: VolunteerTaskStatus;
  pickup: TaskStop;
  dropoff: TaskStop;
  allocatedPlates: number;
  etaMinutes: number | null;
  safeUntil: string | null;
  handlingNotes: string;
}

/** §10.7 */
export interface AppNotification {
  notificationId: string;
  type: NotificationType;
  allocationId: string | null;
  donationId: string | null;
  message: string;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationsResponse extends ListResponse<AppNotification> {
  unreadCount: number;
}

/** §10.9 */
export interface AgentEvent {
  eventId: string;
  donationId: string;
  action: string;
  timestamp: string;
  toolName: string | null;
  allocationId: string | null;
  ngoId: string | null;
  reason: string;
  outcome: string;
  correlationId: string | null;
}

/** §11.1 */
export interface ParseDonationRequest {
  text?: string;
  imageKey?: string | null;
}

export type ExtractedDonation = Pick<
  CreateDonationRequest,
  | "donorName"
  | "eventType"
  | "foodItems"
  | "plates"
  | "category"
  | "cookedAt"
  | "expiryDate"
  | "storageCondition"
  | "handlingHistory"
  | "addressText"
  | "lat"
  | "lng"
>;

/** §11.1: on a fallback, `extracted` is empty and `fallbackMessage` is set. */
export interface ParseDonationResponse {
  source: "bedrock" | "fallback";
  extracted: { [K in keyof ExtractedDonation]?: ExtractedDonation[K] | null };
  fieldConfidence: Partial<Record<keyof ExtractedDonation, "high" | "medium" | "low" | "missing">>;
  unconfirmedFields: (keyof ExtractedDonation)[];
  warnings: string[];
  fallbackMessage: string | null;
}
