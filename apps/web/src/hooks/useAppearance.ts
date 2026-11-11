import { useEffect } from 'react'
import type { ThemeChoice } from '@wortschatz/shared/settings'
import { useAppSelector } from '../app/hooks'

/** Resolves `system` against the OS preference. */
function resolveTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** WCAG-ish relative luminance, used to pick readable text on a custom accent. */
function contrastOn(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16)
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => {
    const normalized = channel / 255
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
  return luminance > 0.55 ? '#14161c' : '#ffffff'
}

interface CustomColors {
  background: string
  surface: string
  text: string
  border: string
}

/**
 * Writes the optional custom palette as inline variables. Empty values remove
 * the override so the theme pack takes over again. Derived shades are mixed in
 * CSS, which keeps a single custom colour coherent across hover and raised
 * surfaces without a second calculation in JavaScript.
 */
function applyCustomColors(root: HTMLElement, colors: CustomColors): void {
  const bg = colors.background || 'var(--bg)'
  const set = (property: string, value: string) => {
    if (value) root.style.setProperty(property, value)
    else root.style.removeProperty(property)
  }
  set('--bg', colors.background)
  set(
    '--bg-deep',
    colors.background ? `color-mix(in oklab, ${colors.background} 88%, #000 12%)` : '',
  )
  set('--surface', colors.surface)
  set('--surface-2', colors.surface ? `color-mix(in oklab, ${colors.surface} 94%, ${bg} 6%)` : '')
  set('--surface-raised', colors.surface)
  set('--text', colors.text)
  set('--text-muted', colors.text ? `color-mix(in oklab, ${colors.text} 62%, ${bg} 38%)` : '')
  set('--border', colors.border)
  set(
    '--border-strong',
    colors.border ? `color-mix(in oklab, ${colors.border} 80%, ${bg} 20%)` : '',
  )
}

/**
 * Reflects the appearance settings on <html>. One effect owns every dataset
 * attribute the CSS reads, so a preset change is a single atomic repaint and
 * the OS theme listener is only attached when the choice actually says
 * `system`. Returns the resolved light/dark theme for previews.
 */
export function useAppearance(): 'light' | 'dark' {
  const {
    theme,
    classicDesign,
    themePack,
    accent,
    customAccent,
    density,
    corners,
    fontScale,
    fontFamily,
    contentFontFamily,
    fontWeight,
    contentFontWeight,
    textSize,
    background,
    backgroundIntensity,
    backgroundAnimated,
    customBackground,
    customSurface,
    customText,
    customBorder,
    cardStyle,
    motion,
  } = useAppSelector((state) => state.settings)

  useEffect(() => {
    const root = document.documentElement
    const applyTheme = () => {
      root.dataset.theme = resolveTheme(theme)
    }
    applyTheme()

    if (classicDesign) {
      // The theme studio is off: drop every attribute it owns so the classic
      // stylesheet is the only source of truth. Theme and highlight stay live.
      root.dataset.design = 'classic'
      for (const key of [
        'themePack',
        'accent',
        'density',
        'corners',
        'fontScale',
        'font',
        'contentFont',
        'fontWeight',
        'contentWeight',
        'textSize',
        'bgStyle',
        'cardStyle',
        'motion',
      ]) {
        delete root.dataset[key]
      }
      root.style.removeProperty('--accent-custom')
      root.style.removeProperty('--on-accent')
      for (const property of [
        '--bg-strength',
        '--bg',
        '--bg-deep',
        '--surface',
        '--surface-2',
        '--surface-raised',
        '--text',
        '--text-muted',
        '--border',
        '--border-strong',
      ]) {
        root.style.removeProperty(property)
      }
      delete root.dataset.bgAnimated
    } else {
      delete root.dataset.design
      root.dataset.themePack = themePack
      root.dataset.accent = accent
      root.dataset.density = density
      root.dataset.corners = corners
      root.dataset.fontScale = fontScale
      root.dataset.font = fontFamily
      root.dataset.contentFont = contentFontFamily
      root.dataset.fontWeight = fontWeight
      root.dataset.contentWeight = contentFontWeight
      root.dataset.textSize = textSize
      root.dataset.bgStyle = background
      root.dataset.bgAnimated = backgroundAnimated ? 'on' : 'off'
      root.dataset.cardStyle = cardStyle
      root.dataset.motion = motion
      root.style.setProperty('--bg-strength', String(backgroundIntensity))
      applyCustomColors(root, {
        background: customBackground,
        surface: customSurface,
        text: customText,
        border: customBorder,
      })
      root.style.setProperty('--accent-custom', customAccent)
      if (accent === 'custom') {
        root.style.setProperty('--on-accent', contrastOn(customAccent))
      } else {
        root.style.removeProperty('--on-accent')
      }
    }

    if (theme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [
    theme,
    classicDesign,
    themePack,
    accent,
    customAccent,
    density,
    corners,
    fontScale,
    fontFamily,
    contentFontFamily,
    fontWeight,
    contentFontWeight,
    textSize,
    background,
    backgroundIntensity,
    backgroundAnimated,
    customBackground,
    customSurface,
    customText,
    customBorder,
    cardStyle,
    motion,
  ])

  return resolveTheme(theme)
}
