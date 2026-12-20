import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  getConfig,
  getDemoPersonas,
  getMe,
  loadSession,
  refreshSession,
  saveSession,
  setActivePersona,
  setActiveToken,
  tokenExpiresAt,
  USE_MOCKS,
  type AppConfig,
  type CognitoSession,
  type Persona,
} from '../api'
import { ProfileSkeleton } from '../components/Skeleton'
import { Wordmark } from '../components/Wordmark'
import { Button } from '../components/ui/button'
import { loadEntryMode, loadPersonaId, saveEntryMode, savePersonaId, type EntryMode } from '../lib/storage'
import { AppContext } from './AppContext'

type Boot =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      config: AppConfig
      personas: Persona[]
      persona: Persona
      session: CognitoSession | null
      needsRole: boolean
      entryMode: EntryMode | null
    }

function personaForMode(personas: Persona[], mode: EntryMode | null): Persona | undefined {
  if (mode === 'admin') return personas.find((item) => item.role === 'admin')
  const savedId = loadPersonaId()
  const saved = personas.find((item) => item.userId === savedId && item.role !== 'admin')
  return saved ?? personas.find((item) => item.role === 'donor') ?? personas.find((item) => item.role !== 'admin') ?? personas[0]
}

async function currentSession(): Promise<CognitoSession | null> {
  if (USE_MOCKS) return null
  const session = loadSession()
  if (!session) return null
  if (tokenExpiresAt(session.idToken) - Date.now() > 60_000) return session
  try {
    const refreshed = await refreshSession(session)
    saveSession(refreshed)
    return refreshed
  } catch {
    saveSession(null)
    return null
  }
}

async function boot(): Promise<Boot> {
  try {
    const session = await currentSession()
    setActiveToken(session?.idToken ?? null)
    if (session) {
      const config = await getConfig()
      try {
        const me = await getMe()
        const persona: Persona = {
          userId: me.userId,
          role: me.role,
          displayName: me.displayName,
          ngoId: me.ngoId,
          volunteerId: me.volunteerId,
        }
        return { status: 'ready', config, personas: [persona], persona, session, needsRole: false, entryMode: null }
      } catch {
        // Signed in, but no role yet: the registration page shows the next step.
        const persona: Persona = {
          userId: session.email,
          role: 'donor',
          displayName: session.email,
          ngoId: null,
          volunteerId: null,
        }
        return { status: 'ready', config, personas: [], persona, session, needsRole: true, entryMode: null }
      }
    }

    const [config, { items: personas }] = await Promise.all([getConfig(), getDemoPersonas()])
    const entryMode = loadEntryMode()
    const persona = personaForMode(personas, entryMode)
    if (!persona) return { status: 'error', message: 'The API returned no demo personas.' }
    return { status: 'ready', config, personas, persona, session: null, needsRole: false, entryMode }
  } catch (error) {
    return { status: 'error', message: error instanceof Error ? error.message : 'Something went wrong.' }
  }
}

/** Loads /config and the signed-in account or the demo personas before anything else renders. */
export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Boot>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    boot().then((result) => {
      if (!current) return
      if (result.status === 'ready') setActivePersona(result.session ? null : result.persona)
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

  const reload = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((count) => count + 1)
  }, [])

  const signOut = useCallback(() => {
    saveSession(null)
    setActiveToken(null)
    saveEntryMode(null)
    reload()
  }, [reload])

  const chooseMode = useCallback((mode: EntryMode | null) => {
    saveEntryMode(mode)
    setState((previous) => {
      if (previous.status !== 'ready' || previous.session) return previous
      const persona = personaForMode(previous.personas, mode) ?? previous.persona
      setActivePersona(persona)
      return { ...previous, entryMode: mode, persona }
    })
  }, [])

  const enterDemo = useCallback(() => chooseMode('demo'), [chooseMode])
  const enterAdmin = useCallback(() => chooseMode('admin'), [chooseMode])
  const exitToEntry = useCallback(() => chooseMode(null), [chooseMode])

  const value = useMemo(
    () =>
      state.status === 'ready'
        ? { ...state, setPersona, reload, signOut, enterDemo, enterAdmin, exitToEntry }
        : null,
    [state, setPersona, reload, signOut, enterDemo, enterAdmin, exitToEntry],
  )

  if (value) return <AppContext value={value}>{children}</AppContext>

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 aria-label="FeastForward" className="text-3xl font-extrabold">
        <Wordmark />
      </h1>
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
