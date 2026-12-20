// Contract examples from docs/API_CONTRACTS.md §7, §9 and §10. Times are relative to page load so
// deadlines are still ahead. The second allocation is added so the 80 plates in §7.3 add up.
import type {
  AgentEvent,
  AppConfig,
  AppNotification,
  Donation,
  EstimateResponse,
  NgoSelf,
  ParseDonationResponse,
  Persona,
  Stats,
  Volunteer,
  VolunteerTask,
} from '../types'

const loadedAt = Date.now()
export const minutesFromLoad = (minutes: number) => new Date(loadedAt + minutes * 60_000).toISOString()

export const config: AppConfig = {
  warningMinutes: 30,
  safetyBufferMinutes: 30,
  maxRadiusKm: 15,
  pollSeconds: 10,
  responseTimeoutMinutes: 2,
  platesPerGuest: 1.2,
  leftoverRate: { wedding: 0.15, corporate: 0.1, festival: 0.12, restaurant: 0.08, other: 0.1 },
  noShowWasteRate: 0.8,
  kgPerPlate: 0.4,
  co2ePerKgFood: 2.5,
  seedCity: { name: 'Delhi', lat: 28.6139, lng: 77.209 },
  eventTypes: ['wedding', 'corporate', 'festival', 'restaurant', 'other'],
  storageConditions: [
    'hot_held',
    'room_temp',
    'refrigerated',
    'frozen',
    'packaged_ambient',
    'packaged_refrigerated',
  ],
  demoMode: true,
  mapsEnabled: false,
  aiParseEnabled: true,
  uploadsEnabled: false,
}

export const personas: Persona[] = [
  { userId: 'demo-donor-1', role: 'donor', displayName: 'Sharma Wedding Desk', ngoId: null, volunteerId: null },
  { userId: 'demo-ngo-1', role: 'ngo', displayName: 'Asha Community Kitchen', ngoId: 'ngo_01', volunteerId: null },
  { userId: 'demo-volunteer-1', role: 'volunteer', displayName: 'Volunteer Riya', ngoId: null, volunteerId: 'vol_01' },
  { userId: 'demo-admin-1', role: 'admin', displayName: 'Rescue Command', ngoId: null, volunteerId: null },
]

/** A fixed example: it does not react to the request body. */
export const estimate: EstimateResponse = {
  estimatedPlates: 119,
  capped: false,
  usedGuestsInvitedProxy: false,
  attendanceMode: 'actual',
  formula:
    'round(guestsAttended * PLATES_PER_GUEST * LEFTOVER_RATE[eventType] + max(0, guestsCateredFor - guestsAttended) * PLATES_PER_GUEST * NO_SHOW_WASTE_RATE)',
  explanation: 'Heuristic only. Confirm untouched surplus before donating. Plate waste is not donatable.',
  inputsUsed: {
    guestsAttended: 340,
    guestsCateredFor: 400,
    eventType: 'wedding',
    platesPerGuest: 1.2,
    leftoverRate: 0.15,
    noShowWasteRate: 0.8,
    totalPlatesPrepared: 480,
  },
}

/** A fixed example: it does not react to the pasted text. */
export const parsedDonation: ParseDonationResponse = {
  source: 'bedrock',
  extracted: {
    donorName: 'Sharma wedding',
    eventType: 'wedding',
    foodItems: [
      { name: 'dal makhani', isVeg: true },
      { name: 'jeera rice', isVeg: true },
    ],
    plates: 80,
    category: 'cooked',
    cookedAt: minutesFromLoad(-35),
    expiryDate: null,
    storageCondition: null,
    handlingHistory: null,
    addressText: 'Sector 18 Noida',
    lat: null,
    lng: null,
  },
  fieldConfidence: { plates: 'high', cookedAt: 'low', storageCondition: 'missing', lat: 'missing' },
  unconfirmedFields: ['cookedAt', 'storageCondition', 'lat', 'lng'],
  warnings: ['Images and text cannot certify food safety.'],
  fallbackMessage: null,
}

export const donation: Donation = {
  donationId: 'dnr_01',
  donorId: 'demo-donor-1',
  donorName: 'Sharma Wedding',
  eventType: 'wedding',
  foodItems: [
    { name: 'dal makhani', isVeg: true },
    { name: 'chicken curry', isVeg: false },
  ],
  plates: 80,
  allocatedPlates: 80,
  deliveredPlates: 0,
  remainingPlates: 0,
  category: 'cooked',
  cookedAt: minutesFromLoad(-35),
  expiryDate: null,
  storageCondition: 'hot_held',
  handlingHistory: { keptCovered: true, temperatureC: 64, reheated: false, notes: '' },
  untouchedConfirmed: true,
  imageKeys: [],
  safetyReviewStatus: 'approved',
  safeUntil: minutesFromLoad(205),
  createdAt: minutesFromLoad(-3),
  matchedAt: minutesFromLoad(-3),
  acceptedAt: null,
  pickedUpAt: null,
  deliveredAt: null,
  lat: 28.5708,
  lng: 77.326,
  addressText: 'Sector 18, Noida',
  status: 'matched',
  matchReason: 'Split across 2 NGOs by capacity and travel time.',
  matchSource: 'greedy_fallback',
  triedNgoIds: [],
  rejections: [],
  peopleFed: 0,
  containsNonVeg: true,
  warning: false,
  allocations: [
    {
      allocationId: 'alc_01',
      ngoId: 'ngo_01',
      ngoName: 'Asha Community Kitchen',
      volunteerId: null,
      allocatedPlates: 50,
      status: 'matched',
      responseDeadline: minutesFromLoad(12),
      routeEtaMinutes: 22,
    },
    {
      allocationId: 'alc_02',
      ngoId: 'ngo_02',
      ngoName: 'Yamuna Relief',
      volunteerId: null,
      allocatedPlates: 30,
      status: 'matched',
      responseDeadline: minutesFromLoad(12),
      routeEtaMinutes: 18,
    },
  ],
  agentLog: [
    {
      at: minutesFromLoad(-3),
      action: 'assign',
      ngoId: 'ngo_01',
      reason: 'Highest score among NGOs that accept non-veg and can finish before the deadline.',
    },
  ],
  serverTime: minutesFromLoad(0),
}

export const ngo: NgoSelf = {
  ngoId: 'ngo_01',
  name: 'Asha Community Kitchen',
  lat: 28.6139,
  lng: 77.209,
  addressText: 'Connaught Place, New Delhi',
  capacityPlates: 120,
  demandPlates: 90,
  reservedPlates: 50,
  availableCapacityPlates: 70,
  unmetDemandPlates: 40,
  needLevel: 3,
  acceptsNonVeg: true,
  storageCapabilities: ['hot_held', 'refrigerated'],
  dietaryRestrictions: [],
  active: true,
  phone: '9999900001',
  updatedAt: minutesFromLoad(-240),
  version: 4,
}

export const stats: Omit<Stats, 'serverTime'> = {
  donationsCompleted: 6,
  platesRescued: 210,
  peopleFed: 198,
  foodMassKg: 84,
  co2eKg: 210,
  avgMatchMinutes: 3.4,
  estimatesAreApproximate: true,
  massFormula: 'plates * KG_PER_PLATE',
  co2eFormula: 'kg * CO2E_PER_KG_FOOD',
  syntheticData: true,
  recentDeliveries: [
    {
      allocationId: 'alc_09',
      donationId: 'dnr_07',
      donorName: 'Lakeview Banquet',
      ngoName: 'Asha Community Kitchen',
      deliveredPlates: 40,
      peopleFed: 38,
      deliveredAt: minutesFromLoad(-114),
      addressText: 'Sector 18, Noida',
    },
  ],
}

export const volunteer: Volunteer = {
  volunteerId: 'vol_01',
  name: 'Riya',
  lat: 28.62,
  lng: 77.21,
  available: true,
  vehicleCapacityPlates: 80,
  availabilityStart: minutesFromLoad(-60),
  availabilityEnd: minutesFromLoad(360),
  version: 1,
}

export const tasks: VolunteerTask[] = [
  {
    taskId: 'tsk_01',
    allocationId: 'alc_01',
    status: 'assigned',
    pickup: { label: 'Sharma Wedding', addressText: 'Sector 18, Noida', lat: 28.5708, lng: 77.326 },
    dropoff: {
      label: 'Asha Community Kitchen',
      addressText: 'Connaught Place, New Delhi',
      lat: 28.6139,
      lng: 77.209,
    },
    allocatedPlates: 50,
    etaMinutes: 22,
    safeUntil: minutesFromLoad(205),
    handlingNotes: 'Keep covered. Deliver before the redistribution deadline.',
  },
]

export const notifications: AppNotification[] = [
  {
    notificationId: 'ntf_01',
    type: 'allocation_offered',
    allocationId: 'alc_01',
    donationId: 'dnr_01',
    message: '50 plates offered from Sharma Wedding.',
    createdAt: minutesFromLoad(-3),
    readAt: null,
  },
]

export const agentEvents: AgentEvent[] = [
  {
    eventId: 'evt_01',
    donationId: 'dnr_01',
    action: 'assign',
    timestamp: minutesFromLoad(-3),
    toolName: 'assign_ngo',
    allocationId: 'alc_01',
    ngoId: 'ngo_01',
    reason: 'Greedy fallback: top score among feasible NGOs.',
    outcome: 'committed',
    correlationId: 'corr_01',
  },
]
