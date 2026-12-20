import type {
  AppConfig,
  CreateDonationRequest,
  EventType,
  ExtractedDonation,
  FoodCategory,
  HandlingHistory,
  ParseDonationResponse,
  Persona,
  StorageCondition,
} from '../api'
import { toLocalInput } from './format'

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

export const DEMO_LOCATION = { addressText: 'Sector 18, Noida', lat: '28.5708', lng: '77.3260' }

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

/** API field -> the required form fields that hold it. */
const formFields = (field: keyof ExtractedDonation): (keyof DonationFormValues)[] =>
  field === 'handlingHistory' ? ['keptCovered', 'packageIntact'] : [field]

const localInput = (iso: string): string => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : toLocalInput(date)
}

/**
 * Puts what the AI read into the form. Anything it did not find keeps its current value.
 * `check` lists the form fields the donor still has to look at.
 */
export function applyExtracted(
  config: AppConfig,
  values: DonationFormValues,
  { extracted, unconfirmedFields }: ParseDonationResponse,
): { values: DonationFormValues; check: Set<keyof DonationFormValues> } {
  // The confirmation was about the food that was in the form before.
  const next = { ...values, untouchedConfirmed: false }
  const check = new Set(unconfirmedFields.flatMap(formFields))

  if (extracted.donorName) next.donorName = extracted.donorName
  if (extracted.eventType) next.eventType = extracted.eventType
  if (extracted.foodItems?.length) next.foodItems = extracted.foodItems.map((item, key) => ({ key, ...item }))
  if (extracted.plates) next.plates = String(extracted.plates)
  if (extracted.category) next.category = extracted.category
  if (extracted.storageCondition) next.storageCondition = extracted.storageCondition
  if (extracted.cookedAt) next.cookedAt = localInput(extracted.cookedAt)
  if (extracted.expiryDate) next.expiryDate = localInput(extracted.expiryDate)
  const handling = extracted.handlingHistory
  if (handling) {
    next.keptCovered = handling.keptCovered ?? next.keptCovered
    next.packageIntact = handling.packageIntact ?? next.packageIntact
    next.reheated = handling.reheated ?? next.reheated
    if (handling.temperatureC != null) next.temperatureC = String(handling.temperatureC)
    if (handling.notes) next.notes = handling.notes
  }
  if (extracted.addressText) next.addressText = extracted.addressText
  if (extracted.lat != null) next.lat = String(extracted.lat)
  if (extracted.lng != null) next.lng = String(extracted.lng)

  // The select can't show a storage option from the other category.
  if (next.storageCondition && !storageOptions(config, next.category).includes(next.storageCondition)) {
    next.storageCondition = ''
    check.add('storageCondition')
  }
  // Only one category's questions are on screen.
  const hidden = next.category === 'cooked' ? (['expiryDate', 'packageIntact'] as const) : (['cookedAt', 'keptCovered'] as const)
  for (const field of hidden) check.delete(field)
  return { values: next, check }
}

/** Answers the API will hold for a person to review instead of matching. */
export function needsReview(values: DonationFormValues): boolean {
  return values.category === 'cooked' ? values.storageCondition === 'frozen' : values.packageIntact === false
}

/** datetime-local values have no timezone. `new Date` reads them as local time. */
const toIso = (local: string) => new Date(local).toISOString()

/** Call only once the browser's form validation has passed. */
export function toRequest(values: DonationFormValues, imageKeys: string[] = []): CreateDonationRequest {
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
    imageKeys,
    lat: Number(values.lat),
    lng: Number(values.lng),
    addressText: values.addressText.trim(),
  }
}
