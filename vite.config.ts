import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import svgr from '@svgr/rollup'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    svgr(),
    VitePWA({
      // Auto-update the service worker in the background and reload on activate.
      registerType: 'autoUpdate',
      // Registered manually (src/registerServiceWorker.ts) instead of the
      // plugin's auto-injected script, so the registration URL can carry a
      // build-version query string and a real update can force one reload
      // instead of leaving the user to notice and reload repeatedly.
      injectRegister: false,
      // Keep the existing public/manifest.json instead of generating one.
      manifest: false,
      workbox: {
        // Precache the app shell plus images, audio and fonts so the game is fully
        // playable offline. Assets live in public/assets and are copied verbatim
        // into the build output, where these globs pick them up.
        globPatterns: ['**/*.{js,css,html,webp,png,jpg,jpeg,svg,ttf,ico,webmanifest,mp3,wav}'],
        // Eruda (godmode devtools, utils/eruda.ts) is dynamically imported
        // on click so most players never fetch its ~500KB chunk -- don't
        // undo that by precaching it for everyone anyway.
        globIgnores: ['**/eruda-*.js'],
        // Allow room for the music loops and seasonal artwork.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // SPA fallback so deep navigations work offline. Excludes plain files
        // like version.txt, which should be served as-is, not the app shell.
        // Take over an already-open tab as soon as installed, so even a first
        // visit's tab reads images from the precache once it goes offline.
        clientsClaim: true,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/version\.txt$/],
        // Safety net for offline play: any image fetched outside the precache
        // (e.g. requested before this build's precache finished) is kept too.
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'images',
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 24 * 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 3000,
    open: true,
    // Keeps the multiplayer API same-origin in dev, exactly as the site's
    // nginx does in production -- so no CORS config is needed on either side.
    // The container publishes on loopback 8091 (see server/docker-compose.yml).
    proxy: {
      '/api': { target: 'http://127.0.0.1:8091', changeOrigin: true },
    },
  },
})
