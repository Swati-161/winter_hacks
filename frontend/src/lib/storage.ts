const PERSONA_KEY = 'ff.demoPersona'
const ENTRY_KEY = 'ff.entryMode'

export type EntryMode = 'demo' | 'admin'

// localStorage throws when storage is blocked (private mode, strict cookie settings). The app then
// still works; the choice just isn't remembered.

export function loadPersonaId(): string | null {
  try {
    return localStorage.getItem(PERSONA_KEY)
  } catch {
    return null
  }
}

export function savePersonaId(userId: string) {
  try {
    localStorage.setItem(PERSONA_KEY, userId)
  } catch {
    // Not remembered.
  }
}

/** Demo mode or the admin view, kept for this browser tab so a reload stays on the same screen. */
export function loadEntryMode(): EntryMode | null {
  try {
    const value = sessionStorage.getItem(ENTRY_KEY)
    return value === 'demo' || value === 'admin' ? value : null
  } catch {
    return null
  }
}

export function saveEntryMode(mode: EntryMode | null) {
  try {
    if (mode) sessionStorage.setItem(ENTRY_KEY, mode)
    else sessionStorage.removeItem(ENTRY_KEY)
  } catch {
    // Not remembered.
  }
}
