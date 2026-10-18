import { useNavigation } from 'react-router-dom'

/** Slim indeterminate bar pinned to the top of the viewport. */
export function NavProgress({ active }: { active: boolean }) {
  if (!active) return null
  return (
    <div className="nav-progress" role="progressbar" aria-label="Loading page">
      <span className="nav-progress-bar" />
    </div>
  )
}

/**
 * Shows the bar while a route transition is pending. Route chunks load lazily,
 * so the first visit to a page can otherwise sit on the old screen with zero
 * feedback and the tap looks dead.
 */
export function RouteProgress() {
  const navigation = useNavigation()
  return <NavProgress active={navigation.state !== 'idle'} />
}
