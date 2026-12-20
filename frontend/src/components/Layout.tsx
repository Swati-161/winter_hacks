import type { ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { USE_MOCKS } from '../api'
import { useApp } from '../app/AppContext'
import { navItems } from '../app/roles'
import { cn } from '../lib/cn'
import { ErrorBoundary } from './ErrorBoundary'
import { NotificationBell } from './NotificationBell'
import { PersonaSwitcher } from './PersonaSwitcher'
import { Wordmark } from './Wordmark'
import { Badge } from './ui/badge'

export function Layout({ children, accountOnly = false }: { children?: ReactNode; accountOnly?: boolean }) {
  const { persona, session, needsRole, signOut, entryMode, exitToEntry } = useApp()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  const inDemo = !session && entryMode === 'demo'
  const inAdminView = !session && entryMode === 'admin'
  const hideAppNav = accountOnly || needsRole || (!session && !entryMode)

  // In demo mode, donor, NGO and volunteer views are available. The admin view and signed-in
  // accounts only see their own role.
  const items = navItems.filter((item) => {
    if (hideAppNav) return false
    if (inDemo) return !('role' in item) || item.role !== 'admin'
    if (inAdminView) return !('role' in item) || item.role === 'admin'
    if (session) return !('role' in item) || item.role === persona.role
    return false
  })
  const leave = () => {
    if (session) signOut()
    else exitToEntry()
    void navigate('/')
  }

  return (
    <>
      <header className="sticky top-0 z-10">
        <div className="border-b border-line bg-cream">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
            <div className="flex shrink-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
              <Link to="/" aria-label="FeastForward" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
                <Wordmark />
              </Link>
              {USE_MOCKS && <Badge>Mock data</Badge>}
              {inDemo && <Badge>Demo mode</Badge>}
              {inAdminView && <Badge>Admin view</Badge>}
            </div>
            {/* A bottom tab bar on phones, part of the header from md up. */}
            {items.length > 0 && (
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
                        'flex min-h-14 flex-1 items-center justify-center border-t-4 px-1 text-center text-xs font-semibold tracking-[0.08em] uppercase md:min-h-11 md:flex-none md:rounded-full md:border-0 md:px-2.5 md:text-[13px] lg:px-4',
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
            )}
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 md:flex-initial">
              {!hideAppNav && <NotificationBell key={persona.userId} />}
              {inDemo && <PersonaSwitcher />}
              {session ? (
                <div className="flex min-w-0 items-center gap-2">
                  <span className="hidden max-w-40 truncate text-sm sm:inline" title={session.email}>
                    {needsRole ? session.email : persona.displayName}
                  </span>
                  <button
                    type="button"
                    onClick={leave}
                    className="min-h-11 cursor-pointer rounded-full border border-line bg-card px-4 text-[13px] font-semibold tracking-[0.08em] uppercase hover:bg-surface-alt"
                  >
                    Sign out
                  </button>
                </div>
              ) : inDemo || inAdminView ? (
                <button
                  type="button"
                  onClick={leave}
                  className="min-h-11 cursor-pointer rounded-full border border-line bg-card px-4 text-[13px] font-semibold tracking-[0.08em] uppercase hover:bg-surface-alt"
                >
                  Exit
                </button>
              ) : accountOnly ? (
                <Link to="/" className="inline-flex min-h-11 items-center px-2 text-[13px] font-semibold tracking-[0.08em] uppercase underline">
                  Back to start
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </header>
      {/* Keyed by persona: switching remounts the page, so no one sees another persona's data. */}
      <main key={persona.userId} className="mx-auto max-w-5xl px-4 pt-8 pb-28 md:pt-12 md:pb-16">
        <ErrorBoundary key={pathname}>{children ?? <Outlet />}</ErrorBoundary>
      </main>
    </>
  )
}
