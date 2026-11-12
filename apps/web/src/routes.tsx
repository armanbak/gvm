import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { PageFallback } from './components/layout/PageFallback'
import {
  categoriesPageLoader,
  importPageLoader,
  labPageLoader,
  learnPageLoader,
  libraryPageLoader,
  readPageLoader,
  reviewPageLoader,
  settingsPageLoader,
  watchPageLoader,
  wordEditorPageLoader,
} from './pagePreload'

const LibraryPage = lazy(libraryPageLoader)
const LearnTabs = lazy(learnPageLoader)
const LabPage = lazy(labPageLoader)
const ReviewPage = lazy(reviewPageLoader)
const WordEditorPage = lazy(wordEditorPageLoader)
const CategoriesPage = lazy(categoriesPageLoader)
const SettingsPage = lazy(settingsPageLoader)
const ImportPage = lazy(importPageLoader)
const WatchPage = lazy(watchPageLoader)
const ReadPage = lazy(readPageLoader)

/** Route-level code splitting: every destination is its own chunk. */
export const router = createBrowserRouter(
  [
    {
      element: <AppShell />,
      children: [
        { index: true, element: <Navigate to="/library" replace /> },
        // One persistent route for every Library scope. Separate route
        // branches remounted the page (and its FAB) on each scope change.
        { path: 'library/*', element: <LibraryPage /> },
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
        { path: 'read', element: <ReadPage /> },
        // Books are no longer read here; old shelf/chapter links land on practice.
        { path: 'read/*', element: <Navigate to="/read" replace /> },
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
