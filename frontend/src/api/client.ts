import { ApiRequestError } from './errors'
import { loadSession, refreshSession, saveSession, tokenExpiresAt } from './cognito'
import type { ApiError, Persona } from './types'

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '')
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

const REQUEST_TIMEOUT_MS = 30_000

export interface ApiRequest {
  method: 'GET' | 'POST' | 'PATCH'
  path: string
  query?: Record<string, string | number | boolean | undefined>
  body?: unknown
  /** Reuse the same key when retrying the same action. */
  idempotencyKey?: string
  /** Cognito ID token for registration calls, which also work before the account has a role. */
  bearerToken?: string
}

let activePersona: Persona | null = null
let activeToken: string | null = null

/** Set the identity before rendering anything that calls the API as that persona. */
export function setActivePersona(persona: Persona | null) {
  activePersona = persona
}

/** A signed-in Cognito account. Its ID token replaces the demo persona headers. */
export function setActiveToken(token: string | null) {
  activeToken = token
}

/** Contract §3.1. */
export function demoHeaders(persona: Persona): Record<string, string> {
  const headers: Record<string, string> = {
    'X-FeastForward-Demo': 'true',
    'X-FeastForward-Role': persona.role,
    'X-FeastForward-User-Id': persona.userId,
  }
  if (persona.role === 'ngo' && persona.ngoId) headers['X-FeastForward-Ngo-Id'] = persona.ngoId
  return headers
}

function isApiError(value: unknown): value is ApiError {
  return typeof value === 'object' && value !== null && 'code' in value && 'message' in value
}

export async function request<T>(req: ApiRequest): Promise<T> {
  if (USE_MOCKS) {
    const { mockRequest } = await import('./mocks')
    return (await mockRequest(req, activePersona)) as T
  }

  const url = new URL(API_BASE_URL + req.path)
  for (const [key, value] of Object.entries(req.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value))
  }

  let token = req.bearerToken ?? activeToken
  // An open tab can outlast the one-hour ID token, so get a new one before it expires.
  if (token && !req.bearerToken && tokenExpiresAt(token) - Date.now() < 60_000) {
    const session = loadSession()
    if (session) {
      try {
        const refreshed = await refreshSession(session)
        saveSession(refreshed)
        activeToken = refreshed.idToken
        token = refreshed.idToken
      } catch {
        saveSession(null)
        activeToken = null
      }
    }
  }
  const headers: Record<string, string> = token
    ? { Authorization: `Bearer ${token}` }
    : activePersona
      ? demoHeaders(activePersona)
      : {}
  if (req.body !== undefined) headers['Content-Type'] = 'application/json'
  if (req.idempotencyKey) headers['Idempotency-Key'] = req.idempotencyKey

  let response: Response
  let payload: unknown
  try {
    response = await fetch(url, {
      method: req.method,
      headers,
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const text = await response.text()
    try {
      payload = JSON.parse(text)
    } catch {
      payload = undefined
    }
  } catch {
    throw new ApiRequestError(0, {
      code: 'NETWORK',
      message: `Can't reach the FeastForward API at ${API_BASE_URL}. Check that it is running, then try again.`,
    })
  }

  if (!response.ok || payload === undefined) {
    throw new ApiRequestError(
      response.status,
      isApiError(payload)
        ? payload
        : { code: 'INTERNAL', message: `The API sent an unexpected response (HTTP ${response.status}).` },
    )
  }
  return payload as T
}
