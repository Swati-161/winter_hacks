import { ApiRequestError } from './errors'

export const COGNITO_CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID || '16gufame1b3mltqkhujaa7o1i9'
export const COGNITO_REGION = import.meta.env.VITE_COGNITO_REGION || 'ap-south-1'

export interface CognitoSession {
  idToken: string
  accessToken: string
  refreshToken: string
  email: string
}

const SESSION_KEY = 'ff.cognitoSession'

const messages: Record<string, string> = {
  UsernameExistsException: 'An account with this email already exists. Sign in instead.',
  UserNotConfirmedException: 'Confirm your email address with the code we sent before signing in.',
  CodeMismatchException: 'That confirmation code is incorrect.',
  ExpiredCodeException: 'That confirmation code has expired. Ask for a new code.',
  InvalidPasswordException: 'The password needs at least 8 characters, with uppercase, lowercase, a number and a symbol.',
  NotAuthorizedException: 'The email or password is incorrect.',
  UserNotFoundException: 'The email or password is incorrect.',
  LimitExceededException: 'Too many attempts. Wait a little and try again.',
  InvalidParameterException: 'Check the details you entered and try again.',
}

async function cognito<T>(action: string, body: Record<string, unknown>): Promise<T> {
  let response: Response
  try {
    response = await fetch(`https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': `AWSCognitoIdentityProviderService.${action}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    throw new ApiRequestError(0, { code: 'NETWORK', message: "Can't reach the sign-in service. Check your connection and try again." })
  }
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    const type = String(payload.__type ?? 'CognitoError').split('#').pop() ?? 'CognitoError'
    throw new ApiRequestError(response.status, {
      code: type,
      message: messages[type] ?? String(payload.message ?? 'Sign-in failed. Try again.'),
    })
  }
  return payload as T
}

interface AuthResult {
  AuthenticationResult?: { IdToken: string; AccessToken: string; RefreshToken?: string }
  ChallengeName?: string
}

export async function signUp(email: string, password: string, name: string): Promise<void> {
  await cognito('SignUp', {
    ClientId: COGNITO_CLIENT_ID,
    Username: email,
    Password: password,
    UserAttributes: [
      { Name: 'email', Value: email },
      ...(name ? [{ Name: 'name', Value: name }] : []),
    ],
  })
}

export async function confirmSignUp(email: string, code: string): Promise<void> {
  await cognito('ConfirmSignUp', { ClientId: COGNITO_CLIENT_ID, Username: email, ConfirmationCode: code.trim() })
}

export async function resendCode(email: string): Promise<void> {
  await cognito('ResendConfirmationCode', { ClientId: COGNITO_CLIENT_ID, Username: email })
}

export async function signIn(email: string, password: string): Promise<CognitoSession> {
  const result = await cognito<AuthResult>('InitiateAuth', {
    ClientId: COGNITO_CLIENT_ID,
    AuthFlow: 'USER_PASSWORD_AUTH',
    AuthParameters: { USERNAME: email, PASSWORD: password },
  })
  const auth = result.AuthenticationResult
  if (!auth?.IdToken || !auth.RefreshToken) {
    throw new ApiRequestError(400, { code: 'CHALLENGE', message: 'This account needs another sign-in step that the app does not support.' })
  }
  return { idToken: auth.IdToken, accessToken: auth.AccessToken, refreshToken: auth.RefreshToken, email }
}

/** Gets a new ID token, which includes any role group assigned since the last sign-in. */
export async function refreshSession(session: CognitoSession): Promise<CognitoSession> {
  const result = await cognito<AuthResult>('InitiateAuth', {
    ClientId: COGNITO_CLIENT_ID,
    AuthFlow: 'REFRESH_TOKEN_AUTH',
    AuthParameters: { REFRESH_TOKEN: session.refreshToken },
  })
  const auth = result.AuthenticationResult
  if (!auth?.IdToken) {
    throw new ApiRequestError(401, { code: 'UNAUTHORIZED', message: 'Your session has ended. Sign in again.' })
  }
  return {
    ...session,
    idToken: auth.IdToken,
    accessToken: auth.AccessToken,
    refreshToken: auth.RefreshToken ?? session.refreshToken,
  }
}

export function tokenExpiresAt(idToken: string): number {
  try {
    const payload = JSON.parse(atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number }
    return (payload.exp ?? 0) * 1000
  } catch {
    return 0
  }
}

export function loadSession(): CognitoSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const session = JSON.parse(raw) as CognitoSession
    return session.idToken && session.refreshToken ? session : null
  } catch {
    return null
  }
}

export function saveSession(session: CognitoSession | null) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    // Storage blocked: the session lasts until the page is reloaded.
  }
}
