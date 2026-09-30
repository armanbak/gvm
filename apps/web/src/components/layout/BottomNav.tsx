import { motion } from 'framer-motion'
import { NavLink } from 'react-router-dom'
import { NAV_ITEMS } from './navItems'

/**
 * Fixed bottom bar for phones. The accent pill slides between items with a
 * shared `layoutId`, and the bar respects the device home-indicator inset.
 */
export function BottomNav() {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Main"
    >
      <ul className="mx-auto flex max-w-[560px] items-stretch justify-between px-1">
        {NAV_ITEMS.map((item) => (
          <li key={item.to} className="flex-1">
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                [
                  'relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-control px-1',
                  isActive ? 'text-accent-strong' : 'text-muted',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="bottom-nav-pill"
                      className="absolute inset-x-2 inset-y-1 -z-10 rounded-control bg-accent-soft"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                  <item.icon size={22} weight={isActive ? 'fill' : 'regular'} />
                  <span className="text-[11px] font-semibold leading-none">{item.label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
