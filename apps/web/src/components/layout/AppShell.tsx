import { Outlet, ScrollRestoration } from 'react-router-dom'
import { SelectionToolbar } from '../../features/selection/SelectionToolbar'
import { useTheme } from '../../hooks/useTheme'
import { BottomNav } from './BottomNav'
import { Sidebar } from './Sidebar'

/**
 * The persistent chrome around every signed-in page: sidebar on tablet/desktop,
 * bottom navigation on phones, and the shared content gutter.
 */
export function AppShell() {
  useTheme()
  return (
    <div className="app-root min-h-dvh bg-bg text-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:border focus:border-border focus:bg-surface focus:px-4 focus:py-2 focus:shadow-card"
      >
        Skip to content
      </a>
      <Sidebar />
      <ScrollRestoration />
      <main id="main-content" className="app-main md:ml-[72px] lg:ml-[248px]">
        <div className="mx-auto w-full max-w-[1100px] px-4 pt-4 md:px-6 lg:px-8">
          <Outlet />
        </div>
      </main>
      <SelectionToolbar />
      <BottomNav />
    </div>
  )
}
