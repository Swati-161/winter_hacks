import { createContext, useContext } from 'react'
import type { AppConfig, CognitoSession, Persona } from '../api'
import type { EntryMode } from '../lib/storage'

export interface AppContextValue {
  config: AppConfig
  personas: Persona[]
  persona: Persona
  setPersona: (persona: Persona) => void
  /** The signed-in Cognito account, or null when a demo persona is in use. */
  session: CognitoSession | null
  /** Signed in, but the account has no role yet. */
  needsRole: boolean
  /** Load the account again, for example after a role was assigned. */
  reload: () => void
  signOut: () => void
  /** Chosen on the entry page. Null until the visitor picks demo mode or the admin view. */
  entryMode: EntryMode | null
  enterDemo: () => void
  enterAdmin: () => void
  /** Return to the entry page and leave demo mode or the admin view. */
  exitToEntry: () => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}
