// Builds the main process (src/main), the preload script (src/preload) and the renderer (src/renderer) into out/. `bun run dev` serves the renderer from Vite's dev server instead, on PORT (default 9080). Both run through scripts/run-vite.js, which picks the directory Vite works from.
import path from 'path'

import { defineConfig } from 'electron-vite'

import { PROJECT_ROOT, RENDERER_DIR, rendererConfig } from './scripts/renderer-config.mjs'
import { variantDefines } from './scripts/build-variant.mjs'

const bridge = (name) => path.join(RENDERER_DIR, 'bridge', `${name}.js`)

// Keeps module ids on the junction's path (scripts/run-vite.js) instead of resolving them back to one with '#'.
const resolve = { preserveSymlinks: true }

export default defineConfig({
  main: {
    resolve,
    // The build variant, for the release Sentry reports (src/main/sentry.js).
    define: variantDefines(),
    build: {
      // Only `bun run dev` loads it (src/main/boot.js), from node_modules; packages leave it out.
      externalizeDeps: { include: ['electron-devtools-installer'] },
    },
  },
  preload: {
    resolve,
  },
  renderer: rendererConfig({
    // A linked node_modules can serve several checkouts. Each needs its own optimizer output.
    cacheDir: path.join(PROJECT_ROOT, 'out', '.vite-dev'),
    modules: {
      bare: {
        electron: bridge('electron'),
        'electron-store': bridge('electron-store'),
        chokidar: bridge('chokidar'),
        sequelize: bridge('sequelize'),
      },
    },
    server: {
      port: Number(process.env.PORT) || 9080,
      strictPort: true,
    },
  }),
})
