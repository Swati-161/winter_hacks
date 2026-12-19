import { createContext, useContext } from 'react'
import type { AppConfig, Persona } from '../api'

export interface AppContextValue {
  config: AppConfig
  personas: Persona[]
  persona: Persona
  setPersona: (persona: Persona) => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}
