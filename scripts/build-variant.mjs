// The build variants of the renderer, as Vite `define`s (scripts/renderer-config.mjs, so the Electron build, `bun run dev` and web mode all get them). AE_POSITIONS_WRITE=1 (`bun run build:db-write`, scripts/build.js --db-write) builds the app whose Galaxy Map writes Save positions straight to the save; with any other value or none, Save positions saves an SQL file to apply by hand (src/renderer/utilities/features.js).
export const variantDefines = (env = process.env) => ({
  __AE_POSITIONS_WRITE__: JSON.stringify(env.AE_POSITIONS_WRITE === '1'),
})
