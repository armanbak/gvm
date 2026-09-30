import { useEffect } from 'react'
import { useAppSelector } from '../app/hooks'
import type { ThemeChoice } from '@wortschatz/shared/settings'

/** Resolves `system` against the OS preference and reflects it on <html>. */
function resolveTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/**
 * Applies the chosen theme to the document and keeps it in sync with the OS when
 * the choice is `system`. Returns the resolved theme so the UI can show it.
 */
export function useTheme(): 'light' | 'dark' {
  const choice = useAppSelector((s) => s.settings.theme)

  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(choice)
    }
    apply()
    if (choice !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [choice])

  return resolveTheme(choice)
}
