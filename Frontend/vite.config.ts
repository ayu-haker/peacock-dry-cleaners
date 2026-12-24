import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
// White-label name/description from build-time env (see Frontend/src/config/brand.ts),
// defaulting to "Laundrify" so an un-configured build still works.
const BRAND_NAME = process.env.VITE_BRAND_NAME || 'Laundrify'
const BRAND_SHORT = process.env.VITE_BRAND_SHORT_NAME || BRAND_NAME

export default defineConfig({
  server: { port: 5173, strictPort: true },
  // The API serves the built CRM from the same origin (Backend/src/middlewares/staticSite.ts),
  // so the build lands directly in Backend/public — one Render service hosts both.
  build: {
    outDir: '../Backend/public',
    emptyOutDir: true,
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: BRAND_NAME,
        short_name: BRAND_SHORT,
        description: `${BRAND_NAME} CRM`,
        theme_color: '#00c0e8',
        background_color: '#F8FAFC',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
    }),
  ],
})
