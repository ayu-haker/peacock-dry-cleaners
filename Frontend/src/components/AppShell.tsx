import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Avatar } from './Avatar';
import { NotificationBell } from '../features/notifications/components/NotificationBell';
import { useAuth } from '../hooks/useAuth';
import { invalidateCache } from '../lib/cache';
import { navItemsFor, type NavItem } from '../lib/navItems';
import { brand } from '../config/brand';

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-6 w-6">
      {open ? (
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
      ) : (
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
      )}
    </svg>
  );
}

function navLinkClass(isActive: boolean): string {
  return (
    'whitespace-nowrap rounded px-2 py-1.5 text-sm font-medium transition-colors ' +
    (isActive ? 'bg-cream/20 text-cream' : 'text-cream/80 hover:bg-cream/10 hover:text-cream')
  );
}

/** Desktop dropdown for a nav group (e.g. Reports). Click to open; closes on outside click or navigation. */
function NavDropdown({ item }: { item: NavItem }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const children = item.children ?? [];
  const groupActive = children.some((c) =>
    c.to === '/reports' ? location.pathname.startsWith('/reports') : location.pathname === c.to,
  );

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={navLinkClass(groupActive) + ' inline-flex items-center gap-1'}>
        {item.label}
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
          <path fillRule="evenodd" d="M5.2 7.5 10 12l4.8-4.5" clipRule="evenodd" />
        </svg>
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 min-w-[15rem] rounded-md bg-cream py-1 shadow-lg ring-1 ring-ink/10">
          {children.map((c) => (
            <NavLink
              key={c.to}
              to={c.to}
              end={c.to === '/reports'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                'block px-4 py-2 text-sm ' + (isActive ? 'bg-pine/10 font-medium text-pine' : 'text-ink/80 hover:bg-ink/5')
              }
            >
              {c.label}
            </NavLink>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const navigate = useNavigate();

  // Refresh = drop cached data + remount the current page subtree, so it
  // re-pulls fresh data without a full website / PWA reload.
  function refreshPage() {
    invalidateCache();
    setRefreshKey((k) => k + 1);
  }

  const navItems = navItemsFor(user);

  return (
    <div className="min-h-screen bg-cream">
      <nav className="sticky top-0 z-30 bg-[#00c0e8] text-cream shadow-sm print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <Link to="/" className="shrink-0" aria-label={`${brand.name} — home`}>
            <img src={brand.logo} alt={brand.name} className="h-11 w-auto sm:h-14 object-contain" />
          </Link>

          {/* Tablet+ nav: horizontal, wraps to a 2nd line if it must. */}
          <div className="hidden flex-wrap items-center gap-1 sm:flex">
            {navItems.map((item) =>
              item.children ? (
                <NavDropdown key={item.label} item={item} />
              ) : (
                <NavLink key={item.to} to={item.to!} end={item.to === '/'} className={({ isActive }) => navLinkClass(isActive)}>
                  {item.label}
                </NavLink>
              ),
            )}
          </div>

          {/* Right cluster: back/refresh + bell + avatar (always visible), hamburger on mobile only. */}
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => navigate(-1)} aria-label="Go back" title="Back" className="rounded p-1.5 text-cream hover:bg-cream/10">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button type="button" onClick={refreshPage} aria-label="Refresh data" title="Refresh" className="rounded p-1.5 text-cream hover:bg-cream/10">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v6h6M20 20v-6h-6M20 9a8 8 0 00-14.9-2M4 15a8 8 0 0014.9 2" />
              </svg>
            </button>
            {user ? (
              <>
                <NotificationBell />
                <Link
                  to="/profile"
                  aria-label="Profile"
                  className="rounded-full p-0.5 transition-opacity hover:opacity-90"
                >
                  <Avatar name={user.name} src={user.avatarUrl} size={34} />
                </Link>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              className="rounded p-1.5 text-cream hover:bg-cream/10 sm:hidden"
            >
              <MenuIcon open={menuOpen} />
            </button>
          </div>
        </div>

        {menuOpen ? (
          <div className="border-t border-cream/15 px-4 pb-3 sm:hidden">
            <div className="flex flex-col gap-0.5 pt-2">
              {navItems.map((item) =>
                item.children ? (
                  <div key={item.label} className="pt-1">
                    <p className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-cream/60">{item.label}</p>
                    {item.children.map((c) => (
                      <NavLink
                        key={c.to}
                        to={c.to}
                        end={c.to === '/reports'}
                        onClick={() => setMenuOpen(false)}
                        className={({ isActive }) =>
                          'ml-2 block rounded px-3 py-2 text-sm font-medium ' +
                          (isActive ? 'bg-cream/20 text-cream' : 'text-cream/80 hover:bg-cream/10 hover:text-cream')
                        }
                      >
                        {c.label}
                      </NavLink>
                    ))}
                  </div>
                ) : (
                  <NavLink
                    key={item.to}
                    to={item.to!}
                    end={item.to === '/'}
                    onClick={() => setMenuOpen(false)}
                    className={({ isActive }) =>
                      'rounded px-3 py-2 text-sm font-medium ' +
                      (isActive ? 'bg-cream/20 text-cream' : 'text-cream/80 hover:bg-cream/10 hover:text-cream')
                    }
                  >
                    {item.label}
                  </NavLink>
                ),
              )}
            </div>
            {user ? (
              <div className="mt-2 flex items-center justify-between border-t border-cream/15 pt-3 text-sm">
                <Link
                  to="/profile"
                  onClick={() => setMenuOpen(false)}
                  className="font-medium text-cream/90 hover:underline"
                >
                  Profile
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void logout();
                  }}
                  className="rounded px-3 py-1.5 font-medium text-cream/90 hover:bg-cream/10"
                >
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </nav>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 print:max-w-none print:p-0">
        {/* key remounts the page subtree on Refresh so it re-fetches fresh data. */}
        <div key={refreshKey}>{children}</div>
      </main>
    </div>
  );
}
