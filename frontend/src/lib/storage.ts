const PERSONA_KEY = 'ff.demoPersona'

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
