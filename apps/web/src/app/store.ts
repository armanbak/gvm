import { configureStore } from '@reduxjs/toolkit'
import { setupListeners } from '@reduxjs/toolkit/query'
import { settingsReducer } from '../features/settings/settingsSlice'

/** Single Redux store: RTK Query for the API plus small feature slices. */
export const store = configureStore({
  reducer: { settings: settingsReducer },
  middleware: (getDefault) => getDefault({ serializableCheck: false }),
})

setupListeners(store.dispatch)

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
