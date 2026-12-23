import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { defineConfig, type Plugin } from 'vite'

/**
 * Preloads the font files the app's text needs (latin, and latin-ext for the rupee sign), by their
 * hashed build names. `crossorigin` is required even same-origin, or the file downloads twice.
 */
function preloadFonts(): Plugin {
  return {
    name: 'preload-fonts',
    transformIndexHtml: {
      order: 'post',
      handler: (_html, { bundle }) =>
        Object.keys(bundle ?? {})
          .filter((file) => /bricolage-grotesque-latin(-ext)?-opsz-normal-.*\.woff2$/.test(file))
          .map((file) => ({
            tag: 'link',
            attrs: {
              rel: 'preload',
              as: 'font',
              type: 'font/woff2',
              href: `/${file}`,
              crossorigin: '',
            },
            injectTo: 'head',
          })),
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), preloadFonts()],
  server: {
    // The browser only talks to the dev server; /api is forwarded to the API, so no CORS is involved.
    // The Host header stays the dev server's (no changeOrigin): the API then sees the browser's Origin
    // as same-origin, as it does behind nginx, instead of checking it against its CORS list.
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8080',
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
