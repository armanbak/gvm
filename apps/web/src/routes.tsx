import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { PageFallback } from './components/layout/PageFallback'

const LibraryPage = lazy(() => import('./features/words/LibraryPage'))
const LearnPage = lazy(() => import('./features/learn/LearnPage'))
const QuizPage = lazy(() => import('./features/quiz/QuizPage'))
const VerbGroupsPage = lazy(() => import('./features/words/VerbGroupsPage'))
const LabPage = lazy(() => import('./features/lab/LabPage'))
const WordEditorPage = lazy(() => import('./features/words/WordEditorPage'))
const CategoriesPage = lazy(() => import('./features/categories/CategoriesPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const ImportPage = lazy(() => import('./features/import/ImportPage'))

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
        { path: 'learn', element: <LearnPage /> },
        { path: 'quiz', element: <QuizPage /> },
        { path: 'verbs', element: <VerbGroupsPage /> },
        { path: 'lab', element: <LabPage /> },
        { path: 'import', element: <ImportPage /> },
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
