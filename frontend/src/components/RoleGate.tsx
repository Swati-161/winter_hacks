import type { ReactNode } from 'react'
import type { Role } from '../api'
import { useApp } from '../app/AppContext'
import { roleLabels } from '../app/roles'
import { Button } from './ui/button'
import { Card } from './ui/card'

/** The API scopes data by role, so offer to switch persona instead of showing a 403. */
export function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  const { persona, personas, setPersona } = useApp()
  if (persona.role === role) return children

  const suggestion = personas.find((item) => item.role === role)
  return (
    <Card>
      <h1 className="text-xl font-bold text-maroon">{roleLabels[role]} view</h1>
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
