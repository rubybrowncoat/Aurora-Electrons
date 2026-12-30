// `bun run build`: electron-vite builds out/, then electron-builder packages it into build/. Arguments go to electron-builder (`bun run build --linux`); builder.config.js is its config unless one is given.
//
// `--db-write` (`bun run build:db-write`) builds the variant whose Galaxy Map writes Save positions straight to the save (AE_POSITIONS_WRITE=1, scripts/build-variant.mjs). Without it the build sets AE_POSITIONS_WRITE=0 itself, so a variable left in the shell never makes a normal build write to the save.
// `bun run build --signed-mac` is a separate, non-publishing arm64 release path. Set APPLE_KEYCHAIN_PROFILE and unlock the dedicated signing keychain in the build session.
require('./check-engines')

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const { checkInstalled, checkPackaged } = require('./lib/native-check')

const PROJECT_ROOT = path.resolve(__dirname, '..')
const BUILD_DIR = path.join(PROJECT_ROOT, 'build')

const SIGNED_MAC = process.argv.includes('--signed-mac')
const DB_WRITE = process.argv.includes('--db-write')
const env = { ...process.env, AE_POSITIONS_WRITE: DB_WRITE ? '1' : '0' }
const receipt = path.join(BUILD_DIR, 'macos-signing.json')

if (SIGNED_MAC) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('The signed Mac release requires an Apple Silicon Mac.')
  if (process.argv.length !== 3) throw new Error('Run --signed-mac alone. The target, signing and publication settings are fixed.')
  if (!env.APPLE_KEYCHAIN_PROFILE) throw new Error('Set APPLE_KEYCHAIN_PROFILE to a saved notarytool profile.')
  if (env.CSC_LINK) throw new Error('Use an installed Developer ID Application certificate, not CSC_LINK.')
  env.CSC_KEYCHAIN = env.CSC_KEYCHAIN || path.join(os.homedir(), 'Library/Keychains/build-signing.keychain-db')
  fs.rmSync(receipt, { force: true })
}

const run = (args) => {
  const { status } = spawnSync(process.execPath, args, { cwd: PROJECT_ROOT, stdio: 'inherit', env })

  if (status !== 0) {
    process.exit(status ?? 1)
  }
}

const builderArguments = () => {
  if (SIGNED_MAC) return ['--mac', 'dmg', '--arm64', '--publish', 'never', '--config', 'scripts/macos-release.config.js']
  const args = process.argv.slice(2).filter((arg) => arg !== '--db-write')

  return args.includes('--config') || args.includes('-c') ? args : [...args, '--config', 'builder.config.js']
}

checkInstalled(PROJECT_ROOT)

console.log(DB_WRITE ? 'Building the variant that writes Save positions to the save (--db-write)' : 'Building the default: Save positions saves an SQL file')
run([path.join(__dirname, 'run-vite.js'), 'node_modules/electron-vite/bin/electron-vite.js', 'build'])
run([require.resolve('electron-builder/cli.js'), ...builderArguments()])

checkPackaged(BUILD_DIR).forEach((folder) => console.log(`sqlite3 binary present in ${folder}, with the modules the app loads and without the install tools`))
if (SIGNED_MAC && !fs.existsSync(receipt)) throw new Error('Mac release did not produce a verified signing receipt.')
