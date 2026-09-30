import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/** React component tests (Testing Library + jsdom). */
export default defineConfig({
  plugins: [react()],
  test: {
    name: 'web',
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./apps/web/src/test/setup.ts'],
    include: ['apps/web/src/**/*.test.{ts,tsx}'],
    passWithNoTests: true,
  },
  resolve: {
    alias: { '@': new URL('./apps/web/src', import.meta.url).pathname },
  },
})
