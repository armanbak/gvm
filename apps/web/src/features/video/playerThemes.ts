import { PLAYER_THEMES, type PlayerTheme } from '@wortschatz/shared'

/** Human labels for the player palettes; the values stay shared with the worker. */
const PLAYER_THEME_LABELS: Record<PlayerTheme, string> = {
  app: 'Match app',
  midnight: 'Midnight',
  graphite: 'Graphite',
  paper: 'Paper',
  sand: 'Sand',
  ocean: 'Ocean',
  plum: 'Plum',
}

export const PLAYER_THEME_OPTIONS = PLAYER_THEMES.map((value) => ({
  value,
  label: PLAYER_THEME_LABELS[value],
}))
