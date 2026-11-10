import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/**
 * React component tests (Testing Library + jsdom). Store and network tests are
 * plain `.test.ts` files and run under vitest.unit.config instead, so they only
 * have to satisfy node's Request, not jsdom's DOM on top of it. `VITE_API_BASE`
 * is absolute for the same reason: node's Request cannot resolve a relative url.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    name: 'web',
    env: { VITE_API_BASE: 'http://localhost/api' },
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./apps/web/src/test/setup.ts'],
    include: ['apps/web/src/**/*.test.tsx'],
    passWithNoTests: true,
    // jsdom renders of the whole Learn/Library pages can take several seconds
    // when the three test projects run back to back; 5s only measured load.
    testTimeout: 15000,
  },
  resolve: {
    alias: { '@': new URL('./apps/web/src', import.meta.url).pathname },
  },
})
