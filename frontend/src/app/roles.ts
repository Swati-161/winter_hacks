import type { Role } from '../api'

/** Where each persona lands. */
export const homeByRole: Record<Role, string> = {
  donor: '/donor',
  ngo: '/ngo',
  volunteer: '/volunteer',
  admin: '/admin',
}

export const roleLabels: Record<Role, string> = {
  donor: 'Donor',
  ngo: 'NGO',
  volunteer: 'Volunteer',
  admin: 'Admin',
}

export const navItems = [
  { to: '/donor', label: 'Donor', role: 'donor' },
  { to: '/ngo', label: 'NGO', role: 'ngo' },
  { to: '/volunteer', label: 'Volunteer', role: 'volunteer' },
  { to: '/admin', label: 'Command centre', role: 'admin' },
  { to: '/admin/registrations', label: 'Registrations', role: 'admin' },
  { to: '/impact', label: 'Impact' },
] satisfies { to: string; label: string; role?: Role }[]
