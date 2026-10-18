import { NavLink } from 'react-router-dom'
import { Logo } from '../brand/Logo'
import { useAppSelector } from '../../app/hooks'
import { libraryPathForScope } from '../../features/scope/scopeSlice'
import { prefetchPage } from '../../pagePreload'
import { NAV_ITEMS } from './navItems'

/**
 * Left navigation: a 248px panel on desktop and a 72px icon rail on tablet.
 * The rail uses tooltips so icon-only navigation stays accessible.
 */
export function Sidebar() {
  const scope = useAppSelector((state) => state.scope)
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[72px] flex-col border-r border-border bg-surface md:flex lg:w-[248px]">
      <div className="flex h-16 items-center justify-center lg:justify-start lg:gap-3 lg:px-5">
        <Logo size={36} />
        <span className="hidden text-lg font-bold tracking-tight lg:inline">Wortschatz</span>
      </div>

      <nav className="flex flex-1 flex-col gap-1 px-2 py-2 lg:px-3" aria-label="Main">
        {NAV_ITEMS.map((item) => {
          const to = item.to === '/library' ? libraryPathForScope(scope) : item.to
          const warm = () => prefetchPage(to)
          return (
            <NavLink
              key={item.to}
              to={to}
              end={item.end}
              title={item.label}
              onMouseEnter={warm}
              onFocus={warm}
              onTouchStart={warm}
              className={({ isActive }) =>
                [
                  'flex min-h-11 items-center gap-3 rounded-control px-3 text-md font-medium transition-colors',
                  isActive
                    ? 'bg-accent-soft text-accent-strong'
                    : 'text-muted hover:bg-surface-2 hover:text-text',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon size={22} weight={isActive ? 'fill' : 'regular'} />
                  <span className="hidden lg:inline">{item.label}</span>
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      <div className="border-t border-border p-3" id="sidebar-user-chip" />
    </aside>
  )
}
