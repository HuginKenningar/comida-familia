import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Comida en familia',
        short_name: 'Comida',
        description: 'Planning semanal, recetas, compra y despensa de casa.',
        lang: 'es',
        start_url: '/',
        display: 'standalone',
        background_color: '#f6f4f8',
        theme_color: '#5b2a6e',
        categories: ['food', 'lifestyle'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Lista de la compra', url: '/#/compra' },
          { name: 'Qué puedo cocinar', url: '/#/despensa' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json}', '**/*latin-wght-normal*.woff2'],
        globIgnores: ['**/*latin-ext*'],
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [{
          urlPattern: /^https:\/\/prod-mercadona\.imgix\.net\//,
          handler: 'CacheFirst',
          options: { cacheName: 'fotos', expiration: { maxEntries: 400, maxAgeSeconds: 90 * 86400 }, cacheableResponse: { statuses: [0, 200] } },
        }],
      },
    }),
  ],
});
