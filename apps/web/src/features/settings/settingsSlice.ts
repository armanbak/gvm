import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { DEFAULT_SETTINGS, type Settings, type ThemeChoice } from '@wortschatz/shared/settings'

const STORAGE_KEY = 'wortschatz.settings.v1'

/** UI preferences. Persisted locally now, synced with the signed-in user later. */
type SettingsState = Settings

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

const initialState: SettingsState = load()

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    setTheme(state, action: PayloadAction<ThemeChoice>) {
      state.theme = action.payload
    },
    setShowPersian(state, action: PayloadAction<boolean>) {
      state.showPersian = action.payload
    },
    setDefaultModel(state, action: PayloadAction<string>) {
      state.defaultModel = action.payload
    },
    setAskForProofread(state, action: PayloadAction<boolean>) {
      state.askForProofread = action.payload
    },
    setVerbsToInfinitive(state, action: PayloadAction<boolean>) {
      state.verbsToInfinitive = action.payload
    },
    replaceSettings(_state, action: PayloadAction<Settings>) {
      return action.payload
    },
  },
})

export const { setTheme, setShowPersian, setDefaultModel, setAskForProofread, setVerbsToInfinitive, replaceSettings } =
  settingsSlice.actions
export const settingsReducer = settingsSlice.reducer

/** Local mirror of the settings so a refresh keeps the chosen appearance. */
export function persistSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    /* private mode: settings simply do not survive a refresh */
  }
}
