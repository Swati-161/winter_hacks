import type { AppConfig, EventType } from '../api'

export interface EstimateInput {
  eventType: EventType
  guestsAttended: number
  guestsCateredFor?: number
  /** Used only when guestsCateredFor is missing. */
  guestsInvited?: number
  totalPlatesPrepared?: number
}

/** Rounds halves to even, like the API, so both give the same number. */
function roundHalfEven(value: number): number {
  const floor = Math.floor(value)
  const fraction = value - floor
  if (fraction !== 0.5) return Math.round(value)
  return floor % 2 === 0 ? floor : floor + 1
}

/** Same formula as POST /estimate (contract §9.5), with rates from /config. */
export function estimatePlates(config: AppConfig, input: EstimateInput): { plates: number; capped: boolean } {
  const attended = input.guestsAttended
  const cateredFor = input.guestsCateredFor ?? input.guestsInvited ?? attended
  const raw =
    attended * config.platesPerGuest * config.leftoverRate[input.eventType] +
    Math.max(0, cateredFor - attended) * config.platesPerGuest * config.noShowWasteRate
  const plates = roundHalfEven(raw)
  const prepared = input.totalPlatesPrepared
  return prepared !== undefined && plates > prepared ? { plates: prepared, capped: true } : { plates, capped: false }
}
