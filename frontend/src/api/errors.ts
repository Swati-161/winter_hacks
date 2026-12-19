import type { ApiError } from './types'

/** Thrown for every failed call. Show `message` to the user, branch on `code` (contract §5). */
export class ApiRequestError extends Error {
  /** HTTP status, or 0 when no response arrived. */
  readonly status: number
  readonly code: string
  readonly details: NonNullable<ApiError['details']>

  constructor(status: number, error: ApiError) {
    super(error.message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = error.code
    this.details = error.details ?? []
  }
}
