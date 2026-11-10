import { motion } from 'framer-motion'
import { NavLink } from 'react-router-dom'
import { useAppSelector } from '../../app/hooks'
import { libraryPathForScope } from '../../features/scope/scopeSlice'
import { prefetchPage } from '../../pagePreload'
import { NAV_ITEMS } from './navItems'

/**
 * Fixed bottom bar for phones: icons only. The accent pill slides between
 * items with a shared `layoutId`, and the bar respects the device
 * home-indicator inset. Touch-start prefetching warms the page chunk before
 * the tap's click fires, so first visits feel instant on slow connections.
 */
export function BottomNav() {
  const scope = useAppSelector((state) => state.scope)
  return (
    <nav className="bottom-nav md:hidden" aria-label="Main">
      <ul className="mx-auto flex h-full max-w-[560px] items-stretch justify-between px-1">
        {NAV_ITEMS.map((item) => {
          const to = item.to === '/library' ? libraryPathForScope(scope) : item.to
          // One stable handler per item: touchstart on phones, hover/focus on desktop.
          const warm = () => prefetchPage(to)
          return (
            <li key={item.to} className="flex-1">
              <NavLink
                to={to}
                end={item.end}
                aria-label={item.label}
                title={item.label}
                onMouseEnter={warm}
                onFocus={warm}
                onTouchStart={warm}
                className={({ isActive }) =>
                  [
                    'group relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-control px-1 transition-colors',
                    isActive ? 'text-accent-strong' : 'text-muted hover:text-text',
                  ].join(' ')
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="bottom-nav-pill"
                        className="absolute inset-x-1.5 inset-y-1 -z-10 overflow-hidden rounded-control border border-accent/15 bg-accent-soft/80"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      >
                        <span className="absolute inset-x-3 -top-4 h-6 rounded-full bg-accent/25 blur-lg" />
                      </motion.span>
                    )}
                    <item.icon
                      size={24}
                      weight={isActive ? 'fill' : 'regular'}
                      className="transition-transform duration-150 group-active:scale-90"
                    />
                  </>
                )}
              </NavLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
