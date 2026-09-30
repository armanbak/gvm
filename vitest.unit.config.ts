import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/**
 * Browser-independent tests: shared schema/ops/quiz logic plus the web app's
 * pure modules. Component and worker tests live in their own configs.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    name: 'unit',
    env: { VITE_API_BASE: 'http://localhost/api' },
    environment: 'node',
    include: ['shared/**/*.test.ts', 'apps/web/src/**/*.test.ts', 'apps/worker/src/**/*.test.ts'],
    passWithNoTests: true,
  },
})
