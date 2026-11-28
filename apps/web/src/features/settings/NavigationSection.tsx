import { ArrowCounterClockwise, ArrowDown, ArrowUp, Eye, EyeSlash } from '@phosphor-icons/react'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { NAV_ITEM_BY_ID } from '../../components/layout/navItems'
import { moveNavItem, resetNavItems, setNavItemHidden } from './settingsSlice'

/**
 * Order and visibility of the destinations shared by the sidebar and bottom
 * bar. Every item stays in the list while hidden, so showing it again returns
 * it to the position the reader chose.
 */
export function NavigationSection() {
  const dispatch = useAppDispatch()
  const navOrder = useAppSelector((state) => state.settings.navOrder)
  const hiddenNavItems = useAppSelector((state) => state.settings.hiddenNavItems)
  const hidden = new Set(hiddenNavItems)
  // Only ids this client renders; other clients' destinations stay in the
  // saved order but have no row here.
  const knownOrder = navOrder.filter((id) => NAV_ITEM_BY_ID.has(id))

  return (
    <section className="card" aria-labelledby="settings-navigation">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="settings-navigation" className="muted-label">
            Navigation
          </h2>
          <p className="mt-1 text-sm text-muted">
            Choose the order of the sidebar and bottom bar, and hide destinations you do not use.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost min-h-9 shrink-0 gap-1 px-2 text-sm"
          aria-label="Reset navigation"
          onClick={() => dispatch(resetNavItems())}
        >
          <ArrowCounterClockwise size={16} weight="bold" />
          Reset
        </button>
      </div>

      <ul className="space-y-2">
        {knownOrder.map((id, index) => {
          const item = NAV_ITEM_BY_ID.get(id)
          if (!item) return null
          const isHidden = hidden.has(id)
          return (
            <li
              key={id}
              className="flex min-w-0 items-center gap-2 rounded-control border border-border bg-surface px-2.5 py-1.5"
            >
              <item.icon size={18} weight="bold" className="shrink-0 text-muted" />
              <span
                className={[
                  'min-w-0 flex-1 truncate text-md font-medium',
                  isHidden ? 'text-muted' : '',
                ].join(' ')}
              >
                {item.label}
              </span>
              <button
                type="button"
                className="icon-btn size-8 shrink-0"
                aria-label={`Move ${item.label} up`}
                title="Move up"
                disabled={index === 0}
                onClick={() => dispatch(moveNavItem({ id, direction: 'up' }))}
              >
                <ArrowUp size={16} weight="bold" />
              </button>
              <button
                type="button"
                className="icon-btn size-8 shrink-0"
                aria-label={`Move ${item.label} down`}
                title="Move down"
                disabled={index === knownOrder.length - 1}
                onClick={() => dispatch(moveNavItem({ id, direction: 'down' }))}
              >
                <ArrowDown size={16} weight="bold" />
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={!isHidden}
                aria-label={`Show ${item.label}`}
                title={isHidden ? `Show ${item.label}` : `Hide ${item.label}`}
                className={[
                  'icon-btn size-8 shrink-0',
                  isHidden ? 'text-muted' : 'text-accent-strong',
                ].join(' ')}
                onClick={() => dispatch(setNavItemHidden({ id, hidden: !isHidden }))}
              >
                {isHidden ? <EyeSlash size={18} weight="bold" /> : <Eye size={18} weight="bold" />}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-muted">
        Hidden destinations can be restored here at any time. Settings stay available from the quick
        menu.
      </p>
    </section>
  )
}
