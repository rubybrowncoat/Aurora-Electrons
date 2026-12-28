// Only loaded by the signed release command. Let electron-builder sign nested helpers, frameworks and native libraries before asking Apple to review the app.
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')
const { createHash } = require('crypto')
const base = require('../builder.config')
const { version } = require('../package.json')
const { checkPackaged } = require('./lib/native-check')

const keychain = process.env.CSC_KEYCHAIN
const profile = process.env.APPLE_KEYCHAIN_PROFILE
if (!keychain || !profile) throw new Error('The signing keychain and notarytool profile are both required.')
const auth = ['--keychain-profile', profile, '--keychain', keychain]
const bundle = `${base.productName}.app`

function run (tool, args) {
  const result = spawnSync(tool, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${tool} ${args[0]} failed: ${result.stderr.trim() || result.stdout.trim() || result.signal}`)
  return result.stdout.trim()
}

const identities = run('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning', keychain]).split('\n').map((line) => line.match(/\b([A-F0-9]{40}) "(Developer ID Application: .+ \(([A-Z0-9]{10})\))"/i)).filter((match) => match && (!process.env.CSC_NAME || match[1] === process.env.CSC_NAME || match[2] === process.env.CSC_NAME))
if (identities.length !== 1) throw new Error('Select exactly one valid Developer ID Application certificate with CSC_NAME.')
const [, identity, authority, team] = identities[0]
run('/usr/bin/xcrun', ['notarytool', 'history', ...auth, '--output-format', 'json'])

function verifySignature (file, app) {
  run('/usr/bin/codesign', ['--verify', '--strict', ...(app ? ['--deep'] : []), file])
  // codesign writes display information to stderr even on success. A valid ad-hoc signature is not a distribution signature.
  const { status, stderr } = spawnSync('/usr/bin/codesign', ['--display', '--verbose=4', file], { encoding: 'utf8' })
  const hash = /^CDHash=([a-f0-9]+)$/mi.exec(stderr)?.[1]
  if (status !== 0 || !hash || !stderr.split('\n').includes(`Authority=${authority}`) || !stderr.includes(`TeamIdentifier=${team}\n`) || !/^Timestamp=./m.test(stderr) || (app && !/^CodeDirectory .*\bruntime\b/m.test(stderr))) throw new Error(`Missing timestamp, hardened runtime or expected Developer ID signature on ${path.basename(file)}`)
  return hash
}

function verifyTicket (file, app) {
  run('/usr/bin/xcrun', ['stapler', 'validate', file])
  run('/usr/sbin/spctl', ['--assess', '--verbose=4', '--type', ...(app ? ['execute'] : ['open', '--context', 'context:primary-signature']), file])
}

function notarize (file, submission, app) {
  const hash = verifySignature(file, app)
  console.log(`Submitting ${path.basename(file)} for notarization`)
  const { id, status } = JSON.parse(run('/usr/bin/xcrun', ['notarytool', 'submit', submission, ...auth, '--wait', '--timeout', '40m', '--output-format', 'json']))
  if (!id || status !== 'Accepted') throw new Error(`Apple did not accept ${path.basename(file)}: ${status}, submission ${id}. Inspect the notarytool log before rebuilding.`)
  console.log(`Apple accepted ${path.basename(file)}: ${id}`)
  run('/usr/bin/xcrun', ['stapler', 'staple', file])
  verifyTicket(file, app)
  return { id, status, cdHash: hash, stapled: true, gatekeeper: true }
}

let appReceipt
module.exports = {
  ...base,
  forceCodeSigning: true,
  mac: { ...base.mac, identity, hardenedRuntime: true, notarize: false },
  // Signing and stapling change the DMG bytes. Do not generate update data for the pre-signing image.
  dmg: { ...base.dmg, sign: false, writeUpdateInfo: false },
  afterSign ({ appOutDir, outDir }) {
    const app = path.join(appOutDir, bundle)
    checkPackaged(outDir)
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-notary-'))
    const zip = path.join(work, 'application.zip')
    try {
      run('/usr/bin/ditto', ['-c', '-k', '--keepParent', app, zip])
      appReceipt = notarize(app, zip, true)
    } finally {
      fs.rmSync(zip, { force: true })
      fs.rmdirSync(work)
    }
  },
  async afterAllArtifactBuild ({ artifactPaths }) {
    const images = artifactPaths.filter((file) => file.endsWith('.dmg'))
    if (!appReceipt || images.length !== 1) throw new Error('Expected one notarized application and one disk image.')
    const [image] = images
    run('/usr/bin/codesign', ['--force', '--timestamp', '--keychain', keychain, '--sign', identity, image])
    const dmg = notarize(image, image, false)
    const mount = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-verify-'))
    try {
      run('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, image])
      try {
        const installed = path.join(mount, bundle)
        if (verifySignature(installed, true) !== appReceipt.cdHash) throw new Error('The disk image does not contain the signed application.')
        verifyTicket(installed, true)
      } finally {
        run('/usr/bin/hdiutil', ['detach', mount])
      }
    } finally {
      fs.rmdirSync(mount)
    }
    const hash = createHash('sha256')
    for await (const chunk of fs.createReadStream(image)) hash.update(chunk)
    const receipt = { version, arch: process.arch, team, app: appReceipt, dmg, file: path.basename(image), bytes: fs.statSync(image).size, sha256: hash.digest('hex') }
    fs.writeFileSync(path.join(path.dirname(image), 'macos-signing.json'), `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx' })
    console.log(`Verified ${receipt.file}: ${receipt.sha256}`)
    return []
  },
}
