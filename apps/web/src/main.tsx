import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { store } from './app/store'
import { AppRouter } from './routes'
import { SessionGate } from './features/account/SessionGate'
import './styles/index.css'
import { persistSettings } from './features/settings/settingsSlice'

store.subscribe(() => persistSettings(store.getState().settings))

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

createRoot(container).render(
  <StrictMode>
    <Provider store={store}>
      <SessionGate>
        <AppRouter />
      </SessionGate>
    </Provider>
  </StrictMode>,
)
