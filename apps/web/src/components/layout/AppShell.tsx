import { useEffect } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Outlet, ScrollRestoration, useLocation } from 'react-router-dom'
import { useAppSelector } from '../../app/hooks'
import { SelectionToolbar } from '../../features/selection/SelectionToolbar'
import { useAppearance } from '../../hooks/useAppearance'
import { useHighlightColor } from '../../hooks/useHighlightColor'
import { prefetchIdlePages } from '../../pagePreload'
import { QuickAccessMenu } from '../ui/QuickAccessMenu'
import { BottomNav } from './BottomNav'
import { RouteProgress } from './NavProgress'
import { Sidebar } from './Sidebar'

/**
 * The persistent chrome around every signed-in page: sidebar on tablet/desktop,
 * bottom navigation on phones, the quick settings in the top-right corner, and
 * the shared content gutter. Route content fades in with a short rise, skipped
 * when the user asked for reduced motion.
 */
export function AppShell() {
  useAppearance()
  useHighlightColor()
  const location = useLocation()
  const reduceMotion = useReducedMotion() ?? false
  const classicDesign = useAppSelector((state) => state.settings.classicDesign)
  // Only a new top-level destination animates in. Moving between Library
  // scopes (or between chapters) keeps the page mounted and must not replay
  // the entrance, which used to read as a full reload.
  const routeRoot = location.pathname.split('/')[1] || 'home'
  // Warm the remaining page chunks once the browser is idle so first taps land
  // on already-loaded destinations.
  useEffect(prefetchIdlePages, [])
  const content = (
    <div
      className={[
        'mx-auto w-full px-4 pt-4 md:px-6 lg:px-8',
        classicDesign ? 'max-w-[1100px]' : 'max-w-[1120px]',
      ].join(' ')}
    >
      <Outlet />
    </div>
  )
  return (
    <div className={['app-root min-h-dvh text-text', classicDesign ? 'bg-bg' : ''].join(' ')}>
      <RouteProgress />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:border focus:border-border focus:bg-surface focus:px-4 focus:py-2 focus:shadow-card"
      >
        Skip to content
      </a>
      <Sidebar />
      <ScrollRestoration />
      <main id="main-content" className="app-main md:ml-[72px] lg:ml-[248px]">
        {classicDesign ? (
          content
        ) : (
          <motion.div
            key={routeRoot}
            initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.996 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          >
            {content}
          </motion.div>
        )}
      </main>
      <div className="fixed right-4 top-[calc(1rem+env(safe-area-inset-top))] z-40">
        <QuickAccessMenu />
      </div>
      <SelectionToolbar />
      <BottomNav />
    </div>
  )
}
