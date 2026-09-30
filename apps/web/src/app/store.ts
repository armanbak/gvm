import { configureStore } from '@reduxjs/toolkit'
import { setupListeners } from '@reduxjs/toolkit/query'
import { apiSlice } from '../features/api/apiSlice'
import { settingsReducer } from '../features/settings/settingsSlice'

/** Single Redux store: RTK Query for the API plus small feature slices. */
export const store = configureStore({
  reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
  middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
})

setupListeners(store.dispatch)

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
