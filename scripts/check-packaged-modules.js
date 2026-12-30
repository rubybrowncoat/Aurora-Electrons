/*
  Checks what the build packs from node_modules (scripts/lib/packaged-modules.js through builder.config.js) and the test the build makes of every package it produced (`checkPackaged` of scripts/lib/native-check.js).

  bun scripts/check-packaged-modules.js [--no-mutations]

  - build check: small packages made here, in the folders electron-builder writes on Windows, Linux and macOS. A sound one passes; one that holds an install tool of sqlite3, lacks a module that the app loads, or lacks the native binary is refused by name.
  - rule: builder.config.js leaves out the install tools and keeps every module that is in memory once sequelize has opened a database through sqlite3.
  It plants no faults, so `--no-mutations` is accepted and ignored.

  Exit code 1 when a check fails.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const asar = require('@electron/asar')
const { QueryTypes, Sequelize } = require('sequelize')
const config = require('../builder.config')
const assert = require('./lib/bounded-assert')
const { checkPackaged } = require('./lib/native-check')

const LAYOUTS = {
  Windows: 'win-unpacked/resources',
  Linux: 'linux-unpacked/resources',
  macOS: 'mac-arm64/Aurora Electrons.app/Contents/Resources',
}
const BINARY = 'node_modules/sqlite3/build/Release/node_sqlite3.node'
const TOOLS = ['tar', 'node-gyp', 'prebuild-install']

const manifest = (dependencies = {}, optionalDependencies = {}) => JSON.stringify({ dependencies, optionalDependencies })

// A package as it should be: what sqlite3 declares only to install itself is absent, and so is an optional module.
const SOUND = {
  'package.json': manifest({ sequelize: '1', sqlite3: '1' }),
  'node_modules/sequelize/package.json': manifest({ semver: '2', '@types/debug': '1' }, { 'left-out': '1' }),
  'node_modules/sequelize/node_modules/semver/package.json': manifest(),
  'node_modules/sqlite3/package.json': manifest({ bindings: '1', 'node-addon-api': '1', 'prebuild-install': '1', tar: '1' }, { 'node-gyp': '1' }),
  [BINARY]: 'binary',
  'node_modules/bindings/package.json': manifest({ 'file-uri-to-path': '1' }),
  'node_modules/file-uri-to-path/package.json': manifest(),
}

const without = (...names) => Object.fromEntries(Object.entries(SOUND).filter(([file]) => !names.includes(file)))

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-packaged-modules-'))
let made = 0

// A build folder with one package of `files` at `layout`, in app.asar with the binary beside it, or loose in the app folder.
const pack = async (layout, files, loose = false) => {
  const build = path.join(work, String(++made))
  const resources = path.join(build, layout)
  const source = loose ? path.join(resources, 'app') : path.join(work, `${made}-source`)

  Object.entries(files).forEach(([file, text]) => {
    fs.mkdirSync(path.dirname(path.join(source, file)), { recursive: true })
    fs.writeFileSync(path.join(source, file), text)
  })

  if (!loose) {
    fs.mkdirSync(resources, { recursive: true })
    await asar.createPackageWithOptions(source, path.join(resources, 'app.asar'), { unpackDir: 'node_modules/sqlite3' })
  }

  return build
}

let checked = 0
let failed = 0

const check = async (name, run) => {
  checked++

  try {
    await run()
    console.log(`ok   ${name}`)
  } catch (error) {
    failed++
    console.log(`FAIL ${name}: ${error.message}`)
  }
}

const main = async () => {
  for (const [platform, layout] of Object.entries(LAYOUTS)) {
    await check(`${platform}: a package with the modules the app loads passes`, async () => {
      assert.equal(checkPackaged(await pack(layout, SOUND)).length, 1)
    })

    for (const tool of TOOLS) {
      await check(`${platform}: a package that holds ${tool} is refused`, async () => {
        const build = await pack(layout, { ...SOUND, [`node_modules/${tool}/package.json`]: manifest() })

        assert.throws(() => checkPackaged(build), (error) => error.message.includes(`: ${tool}.`))
      })
    }

    await check(`${platform}: a package without bindings is refused`, async () => {
      const build = await pack(layout, without('node_modules/bindings/package.json'))

      assert.throws(() => checkPackaged(build), /bindings \(needed by sqlite3\)/)
    })

    await check(`${platform}: a package without the native binary is refused`, async () => {
      const build = await pack(layout, { ...without(BINARY), 'node_modules/sqlite3/lib/sqlite3.js': '' })

      assert.throws(() => checkPackaged(build), /node_sqlite3\.node is missing/)
    })
  }

  await check('an install tool inside another module is refused', async () => {
    const build = await pack(LAYOUTS.Windows, { ...SOUND, 'node_modules/bindings/node_modules/tar/package.json': manifest() })

    assert.throws(() => checkPackaged(build), (error) => error.message.includes(': tar.'))
  })

  await check('a copy that only another module can reach does not stand in for a missing one', async () => {
    const build = await pack(LAYOUTS.Windows, { ...without('node_modules/sequelize/node_modules/semver/package.json'), 'node_modules/bindings/node_modules/semver/package.json': manifest() })

    assert.throws(() => checkPackaged(build), /semver \(needed by sequelize\)/)
  })

  await check('a package without an asar is read from its app folder', async () => {
    assert.equal(checkPackaged(await pack(LAYOUTS.Windows, SOUND, true)).length, 1)

    const build = await pack(LAYOUTS.Windows, { ...SOUND, 'node_modules/tar/package.json': manifest() }, true)

    assert.throws(() => checkPackaged(build), (error) => error.message.includes(': tar.'))
  })

  const left = config.files.map((pattern) => /^!\*\*\/node_modules\/(.+)\/\*\*$/.exec(pattern)?.[1]).filter(Boolean)

  await check('builder.config.js leaves out the install tools of sqlite3', () => {
    assert.deepEqual(TOOLS.filter((tool) => !left.includes(tool)), [])
  })

  await check('builder.config.js keeps every module in memory after a database was opened', async () => {
    const database = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false })

    assert.equal((await database.query('SELECT 42 AS answer', { type: QueryTypes.SELECT }))[0].answer, 42)
    await database.close()

    // Only what sequelize and sqlite3 brought in: this script loads the asar library as well.
    const loaded = new Set()
    const visit = (module) => {
      if (module && !loaded.has(module)) {
        loaded.add(module)
        module.children.forEach(visit)
      }
    }

    visit(require.cache[require.resolve('sequelize')])
    visit(require.cache[require.resolve('sqlite3')])

    const names = new Set([...loaded].map(({ filename }) => /.*[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(filename)[1].replace('\\', '/')))

    assert.ok(names.has('bindings') && names.has('moment-timezone'), `only ${[...names].join(', ')} seen in memory`)
    assert.deepEqual([...names].filter((name) => left.includes(name)), [])
  })

  console.log(`${checked - failed} of ${checked} checks passed`)
  process.exitCode = failed ? 1 : 0
}

main().finally(() => fs.rmSync(work, { recursive: true, force: true }))
