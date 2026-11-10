import { motion, useReducedMotion } from 'framer-motion'
import { NavLink } from 'react-router-dom'
import { Logo } from '../brand/Logo'
import { useAppSelector } from '../../app/hooks'
import { libraryPathForScope } from '../../features/scope/scopeSlice'
import { prefetchPage } from '../../pagePreload'
import { NAV_ITEMS } from './navItems'

/**
 * Left navigation: a 248px glass panel on desktop and a 72px icon rail on
 * tablet. The rail uses tooltips so icon-only navigation stays accessible.
 */
export function Sidebar() {
  const scope = useAppSelector((state) => state.scope)
  const reduceMotion = useReducedMotion() ?? false
  return (
    <aside className="app-sidebar fixed inset-y-0 left-0 z-30 hidden w-[72px] flex-col md:flex lg:w-[248px]">
      <div className="relative flex h-16 items-center justify-center lg:justify-start lg:gap-3 lg:px-4">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-2 hidden size-14 rounded-2xl bg-accent/10 blur-2xl lg:block"
        />
        <Logo size={36} />
        <span className="hidden text-lg font-bold tracking-tight lg:inline">Wortschatz</span>
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-2 py-2 lg:px-3" aria-label="Main">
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
                ['nav-item', isActive ? 'nav-item-active' : ''].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      className="nav-item-pill"
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 420, damping: 34, mass: 0.7 }
                      }
                    />
                  )}
                  <span className="nav-item-icon">
                    <item.icon size={20} weight={isActive ? 'fill' : 'regular'} />
                  </span>
                  <span className="nav-item-label hidden lg:inline">{item.label}</span>
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      <div
        className="border-t border-border/60 p-3 text-center text-[11px] font-medium text-muted lg:text-left"
        id="sidebar-user-chip"
      >
        <span className="hidden lg:inline">Made for learning German</span>
      </div>
    </aside>
  )
}
