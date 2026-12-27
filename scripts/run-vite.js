// Runs a Node script that uses Vite: `node scripts/run-vite.js <script> [args]`, the script relative to the project.
//
// Vite cuts module ids at '#', so a checkout under "Aurora C#" uses a junction for module paths. Node and Vite both have to preserve those paths.
require('./check-engines')

const path = require('path')
const { spawn } = require('child_process')
const { safeRoot } = require('./lib/safe-root')

const PROJECT_ROOT = path.resolve(__dirname, '..')

const [script, ...args] = process.argv.slice(2)
const root = safeRoot(PROJECT_ROOT)
const flags = root === PROJECT_ROOT ? [] : ['--preserve-symlinks', '--preserve-symlinks-main']

// The dependency optimizer looks up esbuild's output relative to cwd. esbuild resolves a junction in cwd and Vite doesn't. Keep the physical cwd for both servers, passing the safe module root separately.
const serving = root !== PROJECT_ROOT && (script === 'scripts/web.js' || args[0] === 'dev')

// An alias inherited from another launch must not redirect this checkout's server or build.
delete process.env.AE_VITE_ROOT
if (serving) {
  process.env.AE_VITE_ROOT = root
  if (args[0] === 'dev') args.splice(1, 0, root)
}

// A caller supervising a package command can stop the entire server group on POSIX, not just the outer Bun process.
const detached = process.platform !== 'win32' && process.env.AE_VITE_PROCESS_GROUP === '1'
const child = spawn(process.execPath, [...flags, path.join(root, script), ...args], { cwd: serving ? PROJECT_ROOT : root, stdio: 'inherit', detached })

if (detached) console.log(`[vite] Process group ${child.pid}`)
child.on('exit', (code) => process.exit(code ?? 1))
