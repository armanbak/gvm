import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { PageFallback } from './components/layout/PageFallback'

const LibraryPage = lazy(() => import('./features/words/LibraryPage'))
const LearnTabs = lazy(() => import('./features/learn/LearnTabs'))
const LabPage = lazy(() => import('./features/lab/LabPage'))
const ReviewPage = lazy(() => import('./features/review/ReviewPage'))
const WordEditorPage = lazy(() => import('./features/words/WordEditorPage'))
const CategoriesPage = lazy(() => import('./features/categories/CategoriesPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const ImportPage = lazy(() => import('./features/import/ImportPage'))
const WatchPage = lazy(() => import('./features/video/WatchPage'))

/** Route-level code splitting: every destination is its own chunk. */
export const router = createBrowserRouter(
  [
    {
      element: <AppShell />,
      children: [
        { index: true, element: <Navigate to="/library" replace /> },
        { path: 'library', element: <LibraryPage /> },
        { path: 'library/:scopeType/:scopeId', element: <LibraryPage /> },
        { path: 'words/new', element: <WordEditorPage /> },
        { path: 'words/:wordId', element: <WordEditorPage /> },
        { path: 'categories', element: <CategoriesPage /> },
        { path: 'learn', element: <LearnTabs /> },
        // Old destinations live on as redirects into the matching Learn tab.
        { path: 'quiz', element: <Navigate to="/learn?tab=quiz" replace /> },
        { path: 'verbs', element: <Navigate to="/learn?tab=verbs" replace /> },
        { path: 'lab', element: <LabPage /> },
        { path: 'review', element: <ReviewPage /> },
        { path: 'import', element: <ImportPage /> },
        { path: 'watch', element: <WatchPage /> },
        { path: 'settings', element: <SettingsPage /> },
      ],
    },
    { path: '*', element: <Navigate to="/" replace /> },
  ],
  { future: { v7_relativeSplatPath: true } },
)

export function AppRouter() {
  return (
    <Suspense fallback={<PageFallback />}>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
    </Suspense>
  )
}
