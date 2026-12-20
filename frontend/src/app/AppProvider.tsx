import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { getConfig, getDemoPersonas, setActivePersona, type AppConfig, type Persona } from '../api'
import { ProfileSkeleton } from '../components/Skeleton'
import { Button } from '../components/ui/button'
import { loadPersonaId, savePersonaId } from '../lib/storage'
import { AppContext } from './AppContext'

type Boot =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; config: AppConfig; personas: Persona[]; persona: Persona }

async function boot(): Promise<Boot> {
  try {
    const [config, { items: personas }] = await Promise.all([getConfig(), getDemoPersonas()])
    const savedId = loadPersonaId()
    const persona =
      personas.find((item) => item.userId === savedId) ??
      personas.find((item) => item.role === 'donor') ??
      personas[0]
    if (!persona) return { status: 'error', message: 'The API returned no demo personas.' }
    return { status: 'ready', config, personas, persona }
  } catch (error) {
    return { status: 'error', message: error instanceof Error ? error.message : 'Something went wrong.' }
  }
}

/** Loads /config and the demo personas before anything else renders. */
export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Boot>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    boot().then((result) => {
      if (!current) return
      if (result.status === 'ready') setActivePersona(result.persona)
      setState(result)
    })
    return () => {
      current = false
    }
  }, [attempt])

  const setPersona = useCallback((persona: Persona) => {
    setActivePersona(persona)
    savePersonaId(persona.userId)
    setState((previous) => (previous.status === 'ready' ? { ...previous, persona } : previous))
  }, [])

  const value = useMemo(() => (state.status === 'ready' ? { ...state, setPersona } : null), [state, setPersona])

  if (value) return <AppContext value={value}>{children}</AppContext>

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-3xl font-bold text-maroon">FeastForward</h1>
      {state.status === 'error' ? (
        <div role="alert" className="w-full">
          <p className="mb-4 break-words">{state.message}</p>
          <Button
            onClick={() => {
              setState({ status: 'loading' })
              setAttempt((count) => count + 1)
            }}
          >
            Try again
          </Button>
        </div>
      ) : (
        <div className="w-full text-left">
          <ProfileSkeleton />
        </div>
      )}
    </main>
  )
}
