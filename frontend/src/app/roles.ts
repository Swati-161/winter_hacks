import type { Role } from '../api'

/** Where each persona lands. The command centre (P3) has no screen, so admin starts on Impact. */
export const homeByRole: Record<Role, string> = {
  donor: '/donor',
  ngo: '/ngo',
  volunteer: '/volunteer',
  admin: '/impact',
}

export const roleLabels: Record<Role, string> = {
  donor: 'Donor',
  ngo: 'NGO',
  volunteer: 'Volunteer',
  admin: 'Admin',
}

export const navItems = [
  { to: '/donor', label: 'Donor' },
  { to: '/ngo', label: 'NGO' },
  { to: '/volunteer', label: 'Volunteer' },
  { to: '/impact', label: 'Impact' },
]
