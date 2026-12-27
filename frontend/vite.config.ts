import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// changeOrigin stays off so Django sees localhost:5173, which its CSRF check trusts.
const django = { target: process.env.API_URL ?? 'http://127.0.0.1:8000', changeOrigin: false }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // One CSS file. When the separate one for Boards failed to load (offline), Vite never asked
  // for it again, and the page came back without its styles.
  build: { cssCodeSplit: false },
  server: { proxy: { '/api': django, '/media': django } },
})
