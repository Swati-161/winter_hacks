import type {
  AppConfig,
  CreateDonationRequest,
  EventType,
  FoodCategory,
  HandlingHistory,
  Persona,
  StorageCondition,
} from '../api'

/** Raw form values. `null` means a yes/no question is not answered yet. */
export interface DonationFormValues {
  donorName: string
  eventType: EventType
  foodItems: { key: number; name: string; isVeg: boolean | null }[]
  plates: string
  category: FoodCategory
  storageCondition: StorageCondition | ''
  cookedAt: string
  expiryDate: string
  keptCovered: boolean | null
  temperatureC: string
  reheated: boolean | null
  packageIntact: boolean | null
  notes: string
  untouchedConfirmed: boolean
  addressText: string
  lat: string
  lng: string
}

export const seedPin = (config: AppConfig) => ({
  lat: String(config.seedCity.lat),
  lng: String(config.seedCity.lng),
})

export function initialValues(config: AppConfig, persona: Persona): DonationFormValues {
  return {
    donorName: persona.displayName,
    eventType: config.eventTypes[0],
    foodItems: [{ key: 0, name: '', isVeg: null }],
    plates: '',
    category: 'cooked',
    storageCondition: '',
    cookedAt: '',
    expiryDate: '',
    keptCovered: null,
    temperatureC: '',
    reheated: null,
    packageIntact: null,
    notes: '',
    untouchedConfirmed: false,
    addressText: config.seedCity.name,
    ...seedPin(config),
  }
}

export const storageOptions = (config: AppConfig, category: FoodCategory) =>
  config.storageConditions.filter((item) => item.startsWith('packaged_') === (category === 'packaged'))

/** Answers the API will hold for a person to review instead of matching. */
export function needsReview(values: DonationFormValues): boolean {
  return values.category === 'cooked' ? values.storageCondition === 'frozen' : values.packageIntact === false
}

/** datetime-local values have no timezone. `new Date` reads them as local time. */
const toIso = (local: string) => new Date(local).toISOString()

/** Call only once the browser's form validation has passed. */
export function toRequest(values: DonationFormValues): CreateDonationRequest {
  const cooked = values.category === 'cooked'
  const handlingHistory: HandlingHistory = { notes: values.notes.trim() }
  if (cooked) {
    handlingHistory.keptCovered = values.keptCovered === true
    if (values.temperatureC !== '') handlingHistory.temperatureC = Number(values.temperatureC)
    if (values.reheated !== null) handlingHistory.reheated = values.reheated
  } else {
    handlingHistory.packageIntact = values.packageIntact === true
  }
  return {
    donorName: values.donorName.trim(),
    eventType: values.eventType,
    foodItems: values.foodItems.map((item) => ({ name: item.name.trim(), isVeg: item.isVeg === true })),
    plates: Number(values.plates),
    category: values.category,
    cookedAt: cooked ? toIso(values.cookedAt) : null,
    expiryDate: cooked ? null : toIso(values.expiryDate),
    storageCondition: values.storageCondition as StorageCondition,
    handlingHistory,
    untouchedConfirmed: true,
    imageKeys: [],
    lat: Number(values.lat),
    lng: Number(values.lng),
    addressText: values.addressText.trim(),
  }
}
