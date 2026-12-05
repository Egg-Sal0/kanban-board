import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { csp, seo } from './build/plugins'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  return {
    plugins: [react(), csp(env.VITE_SUPABASE_URL ?? ''), seo(env.VITE_SITE_URL ?? '', env.VITE_SUPABASE_URL ?? '')],
    build: {
      rollupOptions: {
        output: {
          // Separate, long-cacheable vendor files so app changes don't re-download React or supabase-js.
          manualChunks(id) {
            if (id.includes('node_modules/@supabase')) return 'supabase'
            if (id.includes('node_modules/react')) return 'react'
          },
        },
      },
    },
  }
})
