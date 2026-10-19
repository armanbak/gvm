import { useEffect } from 'react'
import { useAppSelector } from '../app/hooks'

/**
 * Reflects the chosen reader-highlight color on <html> so the CSS Custom
 * Highlight pseudo-element can pick the matching light/dark shade.
 */
export function useHighlightColor(): void {
  const color = useAppSelector((state) => state.settings.highlightColor)

  useEffect(() => {
    document.documentElement.dataset.highlightColor = color
  }, [color])
}
