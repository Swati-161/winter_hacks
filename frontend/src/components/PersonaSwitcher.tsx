import { useNavigate } from 'react-router-dom'
import type { Role } from '../api'
import { useApp } from '../app/AppContext'
import { useToast } from '../app/ToastContext'
import { homeByRole, roleLabels } from '../app/roles'

const roles: Role[] = ['donor', 'ngo', 'volunteer']

export function PersonaSwitcher() {
  const { personas, persona, setPersona } = useApp()
  const { clearToasts } = useToast()
  const navigate = useNavigate()

  return (
    <select
      aria-label="Demo persona"
      value={persona.userId}
      onChange={(event) => {
        const next = personas.find((item) => item.userId === event.target.value)
        if (!next) return
        clearToasts()
        setPersona(next)
        void navigate(homeByRole[next.role])
      }}
      className="min-h-11 w-full min-w-0 max-w-60 cursor-pointer truncate rounded-full border border-control bg-transparent pr-10 pl-4 text-base font-medium text-ink"
    >
      {roles.map((role) => {
        const options = personas.filter((item) => item.role === role && item.role !== 'admin')
        return options.length === 0 ? null : (
          <optgroup key={role} label={roleLabels[role]}>
            {options.map((item) => (
              <option key={item.userId} value={item.userId}>
                {item.displayName}
              </option>
            ))}
          </optgroup>
        )
      })}
    </select>
  )
}
