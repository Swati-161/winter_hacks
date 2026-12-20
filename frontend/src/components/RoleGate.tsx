import type { ReactNode } from 'react'
import type { Role } from '../api'
import { useApp } from '../app/AppContext'
import { roleLabels } from '../app/roles'
import { Button } from './ui/button'
import { Card } from './ui/card'

/** The API scopes data by role, so offer to switch persona instead of showing a 403. */
export function RoleGate({ role, alsoAllow = [], children }: { role: Role; alsoAllow?: Role[]; children: ReactNode }) {
  const { persona, personas, setPersona, session, entryMode } = useApp()
  if (persona.role === role || alsoAllow.includes(persona.role)) return children
  if (!session && entryMode === 'demo' && role === 'admin') {
    return (
      <Card>
        <h1 className="text-2xl font-bold">Admin view</h1>
        <p className="mt-1">The admin view is opened from the start page.</p>
      </Card>
    )
  }
  if (session) {
    return (
      <Card>
        <h1 className="text-2xl font-bold">{roleLabels[role]} view</h1>
        <p className="mt-1">This page belongs to the {roleLabels[role]} role. Your account is signed in as {roleLabels[persona.role]}.</p>
      </Card>
    )
  }

  const suggestion = personas.find((item) => item.role === role && !(entryMode === 'demo' && item.role === 'admin'))
  return (
    <Card>
      <h1 className="text-2xl font-bold">{roleLabels[role]} view</h1>
      <p className="mt-1">
        You are viewing as {persona.displayName}. Switch to a {roleLabels[role]} persona to see this page.
      </p>
      {suggestion && (
        <Button className="mt-4" onClick={() => setPersona(suggestion)}>
          Switch to {suggestion.displayName}
        </Button>
      )}
    </Card>
  )
}
