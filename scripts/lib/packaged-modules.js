/*
  Which modules the package has to hold. electron-builder packs the whole tree under the `dependencies` of package.json, and sqlite3 declares there what only installs or compiles it: at run time it loads `bindings`, which finds the binary. builder.config.js leaves those tools out with `unusedModules`, and scripts/lib/native-check.js reads every package back with `inspectPackage`.
 */
const fs = require('fs')
const path = require('path')
const asar = require('@electron/asar')

// What a module declares as a dependency and never loads: the downloader of its binary, the compiler, the headers and the unpacker of its sources.
const INSTALL_TOOLS = { sqlite3: ['node-addon-api', 'node-gyp', 'prebuild-install', 'tar'] }

// Whether `owner` can load its dependency `name`. An @types package holds declarations only.
const loads = (owner, name) => !name.startsWith('@types/') && !(INSTALL_TOOLS[owner] || []).includes(name)

const NODE_MODULES = 'node_modules/'

// The name of the module in `folder`, a path from the root of the app with forward slashes ('' is the app).
const nameOf = (folder) => folder.slice(folder.lastIndexOf(NODE_MODULES) + NODE_MODULES.length)

// The folder `name` loads from for the module in `folder`: its own node_modules first, then that of each module around it, up to the app's. `manifest` gives the package.json of a folder, or null.
const locate = (manifest, folder, name) => {
  for (let around = folder; ; around = around.slice(0, Math.max(around.lastIndexOf(NODE_MODULES) - 1, 0))) {
    const candidate = `${around}${around && '/'}${NODE_MODULES}${name}`

    if (manifest(candidate)) {
      return candidate
    }

    if (!around) {
      return null
    }
  }
}

// The modules the app reaches through the dependencies `follow` accepts, and the ones declared but absent. An optional dependency can be absent.
const reach = (manifest, follow) => {
  const folders = new Set([''])
  const missing = []

  // A Set visits what is added to it during the loop.
  for (const folder of folders) {
    const { dependencies = {}, optionalDependencies = {} } = manifest(folder)
    const owner = folder && nameOf(folder)

    Object.keys({ ...dependencies, ...optionalDependencies }).filter((name) => follow(owner, name)).forEach((name) => {
      const found = locate(manifest, folder, name)

      if (found) {
        folders.add(found)
      } else if (!(name in optionalDependencies)) {
        missing.push(`${name} (needed by ${owner || 'the app'})`)
      }
    })
  }

  folders.delete('')

  return { names: new Set([...folders].map(nameOf)), missing }
}

const folderManifest = (root) => (folder) => {
  const file = path.join(root, folder, 'package.json')

  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
}

// The installed modules under the app's dependencies that it cannot load. A name that it also loads in another version is not among them, because electron-builder chooses where each version goes.
const unusedModules = (projectRoot) => {
  const manifest = folderManifest(projectRoot)
  const { names } = reach(manifest, loads)

  return [...reach(manifest, () => true).names].filter((name) => !names.has(name)).sort()
}

const slashed = (file) => file.split(path.sep).join('/')

// The files of a packaged app and a reader of its package.json files, from app.asar or, without an asar, the app folder.
const openPackage = (resources) => {
  const archive = path.join(resources, 'app.asar')

  if (!fs.existsSync(archive)) {
    const folder = path.join(resources, 'app')

    return { files: fs.readdirSync(folder, { recursive: true }).map(slashed), manifest: folderManifest(folder) }
  }

  const files = asar.listPackage(archive, { isPack: false }).map((file) => slashed(file).replace(/^\//, ''))
  const present = new Set(files)

  return {
    files,
    manifest: (folder) => {
      const file = `${folder}${folder && '/'}package.json`

      return present.has(file) ? JSON.parse(asar.extractFile(archive, path.normalize(file)).toString()) : null
    },
  }
}

// What is wrong with the modules of the package whose app lives in `resources`: the install tools packed, and the modules that the app loads and that are absent.
const inspectPackage = (resources) => {
  const { files, manifest } = openPackage(resources)
  const tools = Object.values(INSTALL_TOOLS).flat().filter((name) => files.some((file) => `/${file}`.includes(`/${NODE_MODULES}${name}/`)))

  return { tools, missing: reach(manifest, loads).missing }
}

module.exports = { unusedModules, inspectPackage }
