import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { USE_MOCKS } from '../api'
import { useApp } from '../app/AppContext'
import { navItems } from '../app/roles'
import { cn } from '../lib/cn'
import { ErrorBoundary } from './ErrorBoundary'
import { NotificationBell } from './NotificationBell'
import { PersonaSwitcher } from './PersonaSwitcher'
import { Badge } from './ui/badge'

export function Layout() {
  const { persona } = useApp()
  const { pathname } = useLocation()

  return (
    <>
      <header className="sticky top-0 z-10">
        <div className="bg-maroon text-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5">
            <div className="flex shrink-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
              <span className="text-lg font-bold">FeastForward</span>
              {USE_MOCKS && <Badge tone="marigold">Mock data</Badge>}
            </div>
            {/* A bottom tab bar on phones, part of the header from md up. */}
            <nav
              aria-label="Main"
              className="fixed inset-x-0 bottom-0 flex border-t border-line bg-card pb-[env(safe-area-inset-bottom)] text-muted md:static md:gap-1 md:border-0 md:bg-transparent md:pb-0 md:text-white"
            >
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-14 flex-1 items-center justify-center border-t-4 px-2 text-sm font-semibold md:min-h-11 md:flex-none md:rounded-xl md:border-0 md:px-4 md:text-base',
                      isActive
                        ? 'border-marigold text-maroon md:bg-marigold md:text-ink'
                        : 'border-transparent md:hover:bg-maroon-dark',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 md:flex-none">
              <NotificationBell key={persona.userId} />
              <PersonaSwitcher />
            </div>
          </div>
        </div>
        <div className="garland" aria-hidden="true" />
      </header>
      {/* Keyed by persona: switching remounts the page, so no one sees another persona's data. */}
      <main key={persona.userId} className="mx-auto max-w-5xl px-4 pt-4 pb-28 md:pb-12">
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
    </>
  )
}
