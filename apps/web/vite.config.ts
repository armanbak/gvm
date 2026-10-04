import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/** Vite config for the SPA. The worker proxies `/api` in development. */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true } },
  },
  build: {
    target: 'es2022',
    cssTarget: 'chrome111',
    reportCompressedSize: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('react-router')) return 'router'
          if (id.includes('@reduxjs') || id.includes('react-redux')) return 'redux'
          if (
            id.includes('framer-motion') ||
            id.includes('motion-dom') ||
            id.includes('motion-utils')
          )
            return 'motion'
          if (id.includes('@radix-ui')) return 'radix'
          if (id.includes('@phosphor-icons')) return 'icons'
          if (id.includes('@tanstack')) return 'virtual'
          if (id.includes('/zod/')) return 'zod'
          // React, ReactDOM, the scheduler and use-sync-external-store must
          // share one chunk: react-dom needs the scheduler while the store
          // shim needs React, so splitting them creates a circular chunk
          // import that crashes with "Cannot set properties of undefined"
          // depending on evaluation order (Vite dev never chunks, so it
          // only ever blows up in production).
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/scheduler/') ||
            id.includes('node_modules/use-sync-external-store/')
          )
            return 'react'
          return 'vendor'
        },
      },
    },
  },
})
