import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { USE_MOCKS } from '../api'
import { useApp } from '../app/AppContext'
import { navItems } from '../app/roles'
import { cn } from '../lib/cn'
import { ErrorBoundary } from './ErrorBoundary'
import { NotificationBell } from './NotificationBell'
import { PersonaSwitcher } from './PersonaSwitcher'
import { Badge } from './ui/badge'

export function Layout() {
  const { persona, session, needsRole, signOut } = useApp()
  const { pathname } = useLocation()
  // Demo personas can open every view. A signed-in account only sees its own role.
  const items = navItems.filter((item) => {
    if (needsRole) return false
    if (!session) return 'role' in item && item.role === 'admin' ? persona.role === 'admin' : true
    return !('role' in item) || item.role === persona.role
  })

  return (
    <>
      <header className="sticky top-0 z-10">
        <div className="border-b border-line bg-cream">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
            <div className="flex shrink-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
              <span className="font-heading text-xl font-extrabold tracking-[-0.02em]">FeastForward</span>
              {USE_MOCKS && <Badge>Mock data</Badge>}
            </div>
            {/* A bottom tab bar on phones, part of the header from md up. */}
            <nav
              aria-label="Main"
              className="fixed inset-x-0 bottom-0 flex border-t border-line bg-card pb-[env(safe-area-inset-bottom)] text-muted md:static md:gap-1 md:border-0 md:bg-transparent md:pb-0 md:text-ink"
            >
              {items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/admin'}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-14 flex-1 items-center justify-center border-t-4 px-1 text-xs font-semibold tracking-[0.08em] uppercase md:min-h-11 md:flex-none md:rounded-full md:border-0 md:px-2.5 md:text-[13px] lg:px-4',
                      isActive
                        ? 'border-green-strong text-ink md:bg-tag md:text-tag-ink'
                        : 'border-transparent md:hover:bg-card',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 md:flex-initial">
              {!needsRole && <NotificationBell key={persona.userId} />}
              {session ? (
                <div className="flex min-w-0 items-center gap-2">
                  <span className="hidden max-w-40 truncate text-sm sm:inline" title={session.email}>
                    {needsRole ? session.email : persona.displayName}
                  </span>
                  <button
                    type="button"
                    onClick={signOut}
                    className="min-h-11 cursor-pointer rounded-full border border-line bg-card px-4 text-[13px] font-semibold tracking-[0.08em] uppercase hover:bg-surface-alt"
                  >
                    Sign out
                  </button>
                </div>
              ) : (
                <>
                  <Link to="/signin" className="hidden min-h-11 items-center px-2 text-[13px] font-semibold tracking-[0.08em] uppercase underline sm:inline-flex">
                    Sign in
                  </Link>
                  <Link to="/register" className="hidden min-h-11 items-center rounded-full bg-green px-4 text-[13px] font-semibold tracking-[0.08em] text-ink uppercase hover:bg-green-hover sm:inline-flex">
                    Register
                  </Link>
                  <PersonaSwitcher />
                </>
              )}
            </div>
          </div>
          {!session && (
            <div className="mx-auto flex max-w-7xl justify-end gap-4 px-4 pb-2 sm:hidden">
              <Link to="/signin" className="inline-flex min-h-11 items-center text-[13px] font-semibold tracking-[0.08em] uppercase underline">
                Sign in
              </Link>
              <Link to="/register" className="inline-flex min-h-11 items-center rounded-full bg-green px-4 text-[13px] font-semibold tracking-[0.08em] text-ink uppercase">
                Register
              </Link>
            </div>
          )}
        </div>
      </header>
      {/* Keyed by persona: switching remounts the page, so no one sees another persona's data. */}
      <main key={persona.userId} className="mx-auto max-w-5xl px-4 pt-8 pb-28 md:pt-12 md:pb-16">
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
    </>
  )
}
