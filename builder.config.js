const { version } = require('./package.json')
const { unusedModules } = require('./scripts/lib/packaged-modules')

const ICONS_DIR = 'build/icons/'

// The executable's name carries the version with its label cut to the first letter (3.3.1-compliant gives aurora-electrons-3.3.1-c.exe); the version itself, the tag and the release name keep the whole label.
const ARTIFACT_VERSION = version.replace(/-([a-z])[a-z0-9]*$/, '-$1')

// The from-source build that writes Save positions to the save (`bun run build:db-write`, which scripts/build.js runs with AE_POSITIONS_WRITE=1) is named for it, after the version: aurora-electrons-3.3.1-c-db-write.exe. The default build has no suffix.
const VARIANT = process.env.AE_POSITIONS_WRITE === '1' ? '-db-write' : ''

const windowsOS = {
  win: {
    icon: ICONS_DIR + 'win-icon.ico',
    signtoolOptions: {
      publisherName: 'nerdship',
    },
    target: 'portable',
  },

  nsis: {
    differentialPackage: true,
  },

  portable: {
    splashImage: 'splash.bmp',
  },
}

const linuxOS = {
  linux: {
    icon: ICONS_DIR,
    target: 'deb',
    syncDesktopName: true,
  },
  deb: {
    // Setting depends replaces electron-builder's defaults. Keep them alongside ALSA, called libasound2 on Ubuntu 22.04.
    depends: [
      'libgtk-3-0',
      'libnotify4',
      'libnss3',
      'libxss1',
      'libxtst6',
      'xdg-utils',
      'libatspi2.0-0',
      'libuuid1',
      'libsecret-1-0',
      'libasound2t64 | libasound2',
    ],
  },
}

const macOS = {
  mac: {
    target: 'dmg',
    icon: ICONS_DIR + 'icon.icns',
  },
  dmg: {
    contents: [
      {
        x: 410,
        y: 150,
        type: 'link',
        path: '/Applications',
      },
      {
        x: 130,
        y: 150,
        type: 'file',
      },
    ],
  },
}

module.exports = {
  // One archive instead of thousands of loose files: the portable exe extracts itself to a temp folder on every
  // launch, and that extraction was most of its startup time. Native binaries (sqlite3's) are unpacked beside it
  // into app.asar.unpacked, where Electron loads them from.
  asar: true,
  // sqlite3 ships an N-API prebuilt binary that Electron loads as is. A rebuild at packaging time replaces
  // node_modules/sqlite3's binary in place, and when another process has it loaded that leaves it missing.
  npmRebuild: false,
  productName: 'Aurora Electrons',
  appId: 'net.nerdship.aurora.electrons',
  // eslint-disable-next-line no-template-curly-in-string
  artifactName: `aurora-electrons-${ARTIFACT_VERSION}${VARIANT}.` + '${ext}',
  directories: {
    output: 'build',
  },
  // default files: https://www.electron.build/configuration/contents. The dependencies in package.json (the
  // modules electron-vite leaves external) are added on their own, with everything under them, so the modules that
  // the app cannot load (what installs or compiles sqlite3) are taken out. out/smoke is the smoke test's build.
  files: [
    'package.json',
    'out/main/**',
    'out/preload/**',
    'out/renderer/**',
    ...unusedModules(__dirname).map((name) => `!**/node_modules/${name}/**`),
  ],
  ...windowsOS,
  ...linuxOS,
  ...macOS,
}
