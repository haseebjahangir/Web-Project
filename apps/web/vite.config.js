import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import basicSsl from '@vitejs/plugin-basic-ssl'

// `npm run dev:phone`: reachable from phones on the same Wi-Fi, over HTTPS, because
// browsers only allow the camera (QR scanning) and location on secure pages.
export default defineConfig(({ mode }) => ({
  plugins: [
    ...(mode === 'phone' ? [basicSsl()] : []),
    react(),
    tailwindcss(),
    // Installable app (#10). Only the app shell is cached: API calls, the live
    // stream and uploaded photos always go to the network.
    VitePWA({
      registerType: 'autoUpdate',
      // The service worker runs in dev too, so push can be tried on localhost.
      devOptions: { enabled: true, type: 'classic' },
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'FoodLoop',
        short_name: 'FoodLoop',
        description: 'Rescue surplus food in Islamabad before it goes to waste.',
        start_url: '/',
        display: 'standalone',
        theme_color: '#1e4d3b',
        background_color: '#f3f5f2',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [],
        importScripts: ['/push-sw.js'], // phone notifications (public/push-sw.js)
      },
    }),
  ],
  // Libraries the app only imports lazily: bundle them at startup, so the dev server
  // never re-optimizes mid-session (which leaves the page with two copies of React Router).
  // Pages load on demand too, so scan every source file up front for the same reason.
  optimizeDeps: { include: ['qrcode', 'jsqr', 'canvas-confetti'], entries: ['index.html', 'src/**/*.{js,jsx}', '!src/**/*.test.js'] },
  server: {
    port: 5173,
    host: mode === 'phone' ? true : undefined,
    // When the real API runs (apps/api on port 4000), requests to /api go there.
    proxy: {
      '/api': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
    },
  },
}))
