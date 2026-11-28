// ============================================
// GymMaster — Vite configuration
// Build tool + PWA + Tailwind
// ============================================

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const versionData = JSON.parse(readFileSync(resolve(__dirname, '..', 'version.json'), 'utf-8'));

/**
 * Publishes /version.json with every build: the app downloads it every 2
 * minutes and, if the version differs from the one it was built with, it
 * updates itself (hooks/useAutoAggiornamento.js). The version is enough: the
 * changelog is read by the server.
 */
const pubblicaVersione = {
  name: 'gymmaster-version-json',
  apply: 'build',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      source: JSON.stringify({ versione: versionData.versione, build: versionData.build }) + '\n'
    });
  }
};

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(versionData.versione)
  },
  plugins: [
    pubblicaVersione,
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico'],
      manifest: {
        name: 'GymMaster — Track your workouts',
        short_name: 'GymMaster',
        description: 'Gym workout tracker with rest timer, progress stats and an AI coach',
        theme_color: '#0A0A0F',
        background_color: '#0A0A0F',
        // A stable identity for the installed app, whatever start_url becomes
        id: '/',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        // Opening the app (icon, notification, link) brings back the window
        // already open instead of loading a new page over the workout
        launch_handler: { client_mode: 'focus-existing' },
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          // The same image for both purposes, as separate entries: "any maskable"
          // in one entry is discouraged, the maskable one is cropped to a circle
          // or a squircle (Android adaptive icons, the Android app's icon)
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,ico,png,svg,woff2}'],
        // Do not precache index.html — Nginx serves it with no-cache
        // This keeps the SW from serving the old version
        navigateFallback: null,
        // Push notifications (public/sw-push.js): the generated service worker imports them
        importScripts: ['/sw-push.js'],
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: /^https?:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          },
          {
            urlPattern: /^https?:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          }
        ]
      }
    })
  ],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      },
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        // No chunk of its own for recharts: it would pull in shared helpers the
        // start of the app needs too, and load all the charts with it. Left
        // to Vite, the charts go with the pages that draw them
        manualChunks(id) {
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/') || id.includes('node_modules/react-router')) {
            return 'vendor';
          }
          if (id.includes('node_modules/framer-motion')) {
            return 'animation';
          }
        }
      }
    }
  }
});
