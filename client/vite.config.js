import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // PGlite (PostgreSQL for the API Lab) loads its WebAssembly files relative
  // to its own module, which Vite's dependency pre-bundling would break.
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      // Visual Studio keeps files in .vs/ locked while it's open. Watching
      // them makes Vite crash with EBUSY on Windows.
      ignored: ['**/.vs/**'],
    },
  },
})
