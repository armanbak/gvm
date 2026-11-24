import { NavLink } from 'react-router-dom'
import { useAppSelector } from '../../app/hooks'
import { libraryPathForScope } from '../../features/scope/scopeSlice'
import { prefetchPage } from '../../pagePreload'
import { navItemsFor } from './navItems'

/**
 * Fixed bottom bar for phones: icons only. The accent pill slides between
 * items with a shared `layoutId`, and the bar respects the device
 * home-indicator inset. Touch-start prefetching warms the page chunk before
 * the tap's click fires, so first visits feel instant on slow connections.
 */
export function BottomNav() {
  const scope = useAppSelector((state) => state.scope)
  const classicDesign = useAppSelector((state) => state.settings.classicDesign)
  const navOrder = useAppSelector((state) => state.settings.navOrder)
  const hiddenNavItems = useAppSelector((state) => state.settings.hiddenNavItems)
  const items = navItemsFor(navOrder, hiddenNavItems)
  // Hiding the last destination removes the bar instead of leaving an empty
  // strip that still reserves the home-indicator space.
  if (items.length === 0) return null
  return (
    <nav className="bottom-nav md:hidden" aria-label="Main">
      <ul className="mx-auto flex h-full max-w-[560px] items-stretch justify-between px-1">
        {items.map((item) => {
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
                      <span
                        className={
                          classicDesign
                            ? 'nav-pill-enter absolute inset-x-2 inset-y-1 -z-10 rounded-control bg-accent-soft'
                            : 'bottom-nav-pill nav-pill-enter'
                        }
                      />
                    )}
                    <item.icon
                      size={classicDesign ? 24 : 23}
                      weight={isActive ? 'fill' : 'regular'}
                      className="bottom-nav-icon transition-transform duration-150 group-active:scale-90"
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
