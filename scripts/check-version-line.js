/*
  Checks the app's version against the Aurora line it supports and checks About's displayed package version, supported major, opening and chip layout.

  bun scripts/check-version-line.js [--no-mutations] [--resume] [--only=<text>[|<text>...]] [--variants=<key>[,<key>...]] [--detail]

  A release is numbered <Aurora major>.<Aurora minor>.<count of releases for that line> (3.3.0 is the first of the 3.3 line), so the first two numbers of the version in package.json and the first two of the stated formula version (STATED_FORMULA_VERSION of utilities/capabilities.js, `3.3.x` on `3.3`) are one statement made in two places. The head reads both as the app does (package.json as JSON, the constant from the module) and proves:
  - version-form: the package version is a three-part version (numbers without a leading zero) with an optional label of lowercase letters and digits (`3.3.1-compliant`), and the stated one a line `major.minor.x`;
  - version-line: the major.minor of the package version is the stated line's.
  Planted faults are states of the two files, never a change of this script's own logic, each naming both values so that a move of the real line changes none of them: a package version one minor or one major ahead of the line, the stated line moved to 3.0.x or 3.3.x with the package left at 3.2.0, a package version of two parts or with a leading zero, a label with an uppercase letter or a space, a stated line that names a patch. Each must fail the check named for it by a wrong value. The rewrites that must pass: the next count of the line (3.2.1), a labelled version (3.2.1-compliant) and the 3.3 line once both move (3.3.0 against 3.3.x).

  The About page (src/renderer/pages/about.vue) is served by scripts/lib/page-server.js over a copy of the fixture save (scripts/lib/fixtures.js) and read in Chromium (scripts/lib/browser-observe.js). The usual-size views serve the real values, a different supported major from capabilities, and a separate package.json substitution in which all three version components differ:
  - about-line: at least one visible numeric token changes from the real supported major to the substituted one, and no other numeric token changes; unrelated numbers may appear anywhere in the chip;
  - about-version: the version chip shows the whole served package version, label included, as an ordered major.minor.patch figure with both the real and substituted package.json; other copy and numbers may appear anywhere in the chip;
  - about-beside: the line chip is on screen, on the row of the version chip and right of it;
  - about-quiet: the page raises no error in any view;
  - about-narrow: in a window of 960 x 720 with Verdana at text scale 1.25, each chip is inside the panel and its content fits.
  Faults replace the line binding with the real support value or the package version, both with and without an unrelated 4X before the binding, change the version chip's patch number, give it a wrong version beside a literal copy of the real version, reverse its version components, hide the line chip, push it below the version chip, stop the group wrapping, or log a console error. The rewrites add unrelated numbers without changing either binding, move the hook to an inner element, supply the line from a computed property, or guard the chip with a condition that holds.

  Prints `N of N checks passed`; a failed check sets exit code 1, a defect of the harness 2. It needs Playwright's Chromium. The head and every fault and rewrite run through scripts/lib/suite-runner.js, with the control `control:warm-reset`.
*/
const fs = require('fs')
const path = require('path')
const { runSuite } = require('./lib/suite-runner')
const { observe, validate, describe, HarnessError, installScreen } = require('./lib/browser-observe')
const { assert, runChecks, judged, caughtBy, unobserved } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { patched } = require('./lib/mutant-source')
const { refusePlanting } = require('./lib/no-mutations')
const pageLoading = require('./page-loading')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const PACKAGE_FILE = 'package.json'
const CAPABILITIES_FILE = 'src/renderer/utilities/capabilities.js'
const ABOUT_FILE = 'src/renderer/pages/about.vue'
const SAVE = FIXTURE.file
const TIMEOUT = 90000
const MOVED = ['4.0.x', '5.1.x']
const NUMBER = '(0|[1-9]\\d*)'
const PACKAGE_FORM = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-[a-z0-9]+)?$`)
const STATED_FORM = new RegExp(`^${NUMBER}\\.${NUMBER}\\.x$`)
const DETAIL = process.argv.includes('--detail')

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

const partsOf = (version, form) => {
  const match = typeof version === 'string' ? form.exec(version) : null

  return match ? match.slice(1, 4).map(Number) : null
}

// ---------- the two statements of the line ----------

const constantLine = (text) => `export const STATED_FORMULA_VERSION = '${text}'`

// The package version and the stated line of the two files with `version` and `constant` put in their places (null keeps the file as it is): the package version as the JSON says it, the line as the loaded module holds it.
const stateOf = async ({ version = null, constant = null }) => {
  const packageText = read(PACKAGE_FILE)
  const current = JSON.parse(packageText).version
  const swapped = version === null ? packageText : patched(PACKAGE_FILE, packageText, `"version": ${JSON.stringify(current)}`, `"version": ${JSON.stringify(version)}`)
  const capabilities = read(CAPABILITIES_FILE)
  const { capabilities: real } = await loadUtilities(['capabilities'])
  const source = constant === null ? capabilities : patched(CAPABILITIES_FILE, capabilities, constantLine(real.STATED_FORMULA_VERSION), constantLine(constant))
  const { capabilities: module } = constant === null ? { capabilities: real } : await loadUtilities(['capabilities'], { sources: { capabilities: source } })

  return { packageVersion: JSON.parse(swapped).version, stated: module.STATED_FORMULA_VERSION }
}

const check = (id, name, run) => ({ id, name, run })

const VERSION_CHECKS = [
  check('version-form', 'the package version is a plain three-part version and the stated one a line major.minor.x', ({ packageVersion, stated }) => {
    assert.ok(partsOf(packageVersion, PACKAGE_FORM) !== null, `the package version ${JSON.stringify(packageVersion)} is not major.minor.patch with an optional lowercase label`)
    assert.ok(partsOf(stated, STATED_FORM) !== null, `the stated version ${JSON.stringify(stated)} is not a line major.minor.x`)
  }),
  check('version-line', 'the major.minor of the package version is the stated line\'s', ({ packageVersion, stated }) => {
    const own = partsOf(packageVersion, PACKAGE_FORM)
    const line = partsOf(stated, STATED_FORM)

    if (own === null || line === null) {
      return
    }

    assert.deepEqual(own.slice(0, 2), line.slice(0, 2), `the package version ${packageVersion} is not of the stated line ${stated}`)
  }),
]

// States of the two files that break the rule, each with the checks that name it, and states that keep it. Each names both values, so that a move of the real line (the 3.0 trunk) changes none of them.
const VERSION_FAULTS = [
  { name: 'the package version is a minor ahead of the stated line (3.3.0 against 3.2.x)', state: { version: '3.3.0', constant: '3.2.x' }, fails: ['version-line'] },
  { name: 'the package version is a major ahead of the stated line (4.7.10 against 3.2.x)', state: { version: '4.7.10', constant: '3.2.x' }, fails: ['version-line'] },
  { name: 'the stated line moves to 3.0.x and the package version stays 3.2.0', state: { version: '3.2.0', constant: '3.0.x' }, fails: ['version-line'] },
  { name: 'the stated line moves to 3.3.x and the package version stays 3.2.0', state: { version: '3.2.0', constant: '3.3.x' }, fails: ['version-line'] },
  { name: 'the package version has two parts (3.2)', state: { version: '3.2', constant: '3.2.x' }, fails: ['version-form'] },
  { name: 'the package version has a leading zero (3.02.0)', state: { version: '3.02.0', constant: '3.2.x' }, fails: ['version-form'] },
  { name: 'the package version has a label with an uppercase letter (3.2.0-Compliant)', state: { version: '3.2.0-Compliant', constant: '3.2.x' }, fails: ['version-form'] },
  { name: 'the package version has a label with a space (3.2.0 compliant)', state: { version: '3.2.0 compliant', constant: '3.2.x' }, fails: ['version-form'] },
  { name: 'the stated version names a patch (3.2.1)', state: { version: '3.2.0', constant: '3.2.1' }, fails: ['version-form'] },
]

const VERSION_BENIGN = [
  { name: 'the next count of the line (3.2.1 against 3.2.x)', state: { version: '3.2.1', constant: '3.2.x' } },
  { name: 'the first count of the line (3.2.0 against 3.2.x)', state: { version: '3.2.0', constant: '3.2.x' } },
  { name: 'both move to the 3.3 line (3.3.0 against 3.3.x)', state: { version: '3.3.0', constant: '3.3.x' } },
  { name: 'the next count of the line with a label (3.2.1-compliant against 3.2.x)', state: { version: '3.2.1-compliant', constant: '3.2.x' } },
]

// ---------- the About page ----------

// The browser reads chip geometry and the text actually drawn by the version chip and at the supported-line hook.
const readAbout = () => {
  const { visible, visibleText } = window.__screen
  const box = (element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect()

    return { left, right, top, bottom }
  }
  const entry = (element) => {
    const content = element.querySelector('.v-chip__content') || element

    return { on: visible(element), ...box(element), needs: content.scrollWidth, has: content.clientWidth }
  }
  const head = document.querySelector('.about-page .panel-head')
  const chips = head ? [...head.querySelectorAll('.v-chip')] : []
  const panel = document.querySelector('.about-page .panel')

  return { chips: chips.map(entry), version: chips[0] ? visibleText(chips[0]) : '', line: [...document.querySelectorAll('[data-aurora-line]')].map((element) => ({ ...entry(element), text: visibleText(element) })), panel: panel ? box(panel) : null, scale: getComputedStyle(document.querySelector('.about-page')).getPropertyValue('--ae-font-scale').trim() }
}

// The narrow card of the second view: a window of 960 x 720 with Verdana at the text scale 1.25, which the app reads from its stored settings before it starts.
const NARROW = { viewport: { width: 960, height: 720 }, stored: { appearanceFont: { family: 'verdana', scale: 1.25 } } }

// The About page open, read and left; one record of `observe`. `narrow` opens it as NARROW says.
const observeAbout = (browser, url, narrow = false, waitUntil = 'commit') => observe(browser, async ({ page, step }) => {
  step('opening the app')

  if (narrow) {
    await page.context().addInitScript((stored) => {
      const key = 'aurora-electrons:config'

      if (!sessionStorage.getItem('aurora-check-seeded')) {
        localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || '{}'), ...stored }))
        sessionStorage.setItem('aurora-check-seeded', '1')
      }
    }, NARROW.stored)
  }

  await installScreen(page)
  await page.goto(url, { timeout: TIMEOUT, waitUntil })
  await page.waitForFunction(() => Boolean(window.$app && window.$app.$store), null, { timeout: TIMEOUT })
  step('opening About')
  await page.evaluate(() => window.$app.$router.push('/about', () => {}, () => {}))
  await page.waitForFunction(pageLoading.arrived, '/about', { timeout: TIMEOUT })
  await page.waitForSelector('.about-page .panel-head', { state: 'attached', timeout: TIMEOUT })
  await page.evaluate(async () => { await window.$app.$nextTick(); await document.fonts.ready })

  return page.evaluate(readAbout)
}, narrow ? { viewport: NARROW.viewport } : {})

// An unrelated load remains pending until About arrives. Once the app is ready, the fixture allows ten seconds for navigation (over five times the measured 1.7 s opening); at that bound it releases the resource normally and records the blocked route. Thus a restored load barrier finishes with a wrong observed ordering, rather than receiving credit for a timeout or crash.
const OPENING_NAVIGATION_MS = 10000
const loadGateBrowser = (browser, gate) => ({
  async newContext (options) {
    const context = await browser.newContext(options)
    const create = context.newPage.bind(context)

    context.newPage = async () => {
      const page = await create()

      await page.route('**/__check-version-line-load-gate', async (route) => {
        gate.requested = true
        gate.asset = route.request().url()
        gate.resource = route.request().resourceType()

        try {
          if (gate.asset !== gate.expectedAsset || gate.resource !== 'image') {
            throw new Error(`the fixture intercepted another request: ${gate.resource} ${gate.asset}`)
          }
          await page.waitForFunction(() => Boolean(window.$app && window.$app.$store), null, { timeout: TIMEOUT })
          gate.appReady = await page.evaluate(() => Boolean(window.$app && window.$app.$store))

          try {
            await page.waitForFunction(() => window.$app.$route.path === '/about', null, { timeout: OPENING_NAVIGATION_MS })
          } catch (error) {
            if (error.name !== 'TimeoutError') {
              throw error
            }

            gate.blocked = true
            gate.route = await page.evaluate(() => window.$app.$route.path)
          }

          await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
          gate.released = true
        } catch (error) {
          gate.error = String(error.message).split('\n')[0]
        }
      })
      await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
        const image = document.createElement('img')

        image.src = '/__check-version-line-load-gate'
        image.hidden = true
        document.body.appendChild(image)
      }, { once: true }))

      return page
    }

    return context
  },
})

const observedRuns = ({ observation }) => {
  assert.ok(observation.value !== null && !unobserved(observation), `the page did not get through: ${observation.error}`)

  return observation.value.runs
}

// Keep the package version fixed when judging the effect of the capabilities substitution.
const aboutRuns = (ctx) => observedRuns(ctx).filter((run) => !run.narrow && !run.movedVersion)
const narrowRun = (ctx) => observedRuns(ctx).find((run) => run.narrow)

const showsVersion = (text, version) => (text.match(/\d+(?:\.\d+){2,}(?:-[a-z0-9]+)?/gi) ?? []).some((token) => token.replace(/(^|\.)0+(?=\d)/g, '$1') === version)

const ABOUT_CHECKS = [
  check('about-line', 'the visible supported major follows the served capabilities constant', (ctx) => {
    const [real, ...moved] = aboutRuns(ctx)
    const numbersOf = ({ seen }) => (seen.line.find((entry) => entry.on)?.text.match(/\d+/g) ?? []).map((token) => token.replace(/^0+(?=\d)/, ''))
    const realMajor = real.stated.split('.')[0]
    const realNumbers = numbersOf(real)

    for (const run of moved) {
      const movedMajor = run.stated.split('.')[0]
      const movedNumbers = numbersOf(run)
      const detail = `the chip drew [${realNumbers.join(', ')}] with ${real.stated} and [${movedNumbers.join(', ')}] with ${run.stated}; only ${realMajor} should change to ${movedMajor}`

      assert.equal(movedNumbers.length, realNumbers.length, detail)

      let shifted = false

      for (const [index, number] of realNumbers.entries()) {
        const next = movedNumbers[index]

        if (number !== next) {
          assert.ok(number === realMajor && next === movedMajor, detail)
          shifted = true
        }
      }

      assert.ok(shifted, detail)
    }
  }),
  check('about-beside', 'the line is on screen, on the row of the version chip and right of it', (ctx) => {
    for (const run of aboutRuns(ctx)) {
      const lines = run.seen.line.filter((entry) => entry.on)
      const [chip] = run.seen.chips

      assert.ok(chip !== undefined && chip.on && lines.length === 1, 'the page has no version chip beside a line chip')
      assert.ok(lines[0].left >= chip.right && lines[0].top < chip.bottom && lines[0].bottom > chip.top, `the line (${Math.round(lines[0].left)},${Math.round(lines[0].top)}) is not beside the version chip (${Math.round(chip.right)},${Math.round(chip.top)})`)
    }
  }),
  check('about-version', 'the visible package version follows the served package.json', (ctx) => {
    const [real] = aboutRuns(ctx)
    const moved = observedRuns(ctx).find((run) => run.movedVersion)

    for (const { seen, packageVersion } of [real, moved]) {
      assert.ok(PACKAGE_FORM.test(packageVersion), `the package version ${JSON.stringify(packageVersion)} is not major.minor.patch with an optional lowercase label`)
      assert.ok(showsVersion(seen.version, packageVersion), `the version chip drew ${JSON.stringify(seen.version)} with package version ${packageVersion}`)
    }
  }),
  check('about-quiet', 'the page raises no error', (ctx) => {
    for (const run of observedRuns(ctx)) {
      assert.deepEqual(run.unexpected, [], 'the page raised errors')
    }
  }),
  check('about-narrow', 'in a narrow card (960 x 720, Verdana, text scale 1.25) each chip of the head is inside the panel and its text has the width it needs', (ctx) => {
    const { seen } = narrowRun(ctx)

    assert.equal(seen.scale, String(NARROW.stored.appearanceFont.scale), 'the text scale of the stored setting is not in force')
    assert.ok(seen.panel !== null && seen.chips.length === 2, `the narrow page has ${seen.chips.length} chips in its head`)

    for (const chip of seen.chips) {
      assert.ok(chip.left >= seen.panel.left && chip.right <= seen.panel.right, `the chip (${Math.round(chip.left)} to ${Math.round(chip.right)}) is not inside the panel (${Math.round(seen.panel.left)} to ${Math.round(seen.panel.right)})`)
      assert.ok(chip.needs <= chip.has, `the chip content needs ${chip.needs} px and has ${chip.has}`)
    }
  }),
]

/* eslint-disable no-template-curly-in-string */
const swap = (from, to) => (text) => patched(ABOUT_FILE, text, from, to)
const compose = (...changes) => (text) => changes.reduce((given, change) => change(given), text)
const LINE_BINDING = '{{ auroraLine }}'
const VERSION_BINDING = '{{ version }}'
const writtenLine = (text) => swap(LINE_BINDING, ENV.readSaves)(text)
const packageLine = swap(LINE_BINDING, '{{ version }}')
const numberBeforeLine = swap(LINE_BINDING, `4X: ${LINE_BINDING}`)

const ABOUT_FAULTS = [
  { name: 'the line is written out as the line this version reads instead of read from the constant', change: writtenLine, fails: ['about-line'] },
  { name: 'the package version stands in place of the line', change: packageLine, fails: ['about-line'] },
  { name: 'the line is not displayed, its hook left as it is', change: swap('class="ml-2" data-aurora-line', 'class="ml-2 d-none" data-aurora-line'), fails: ['about-line', 'about-beside'] },
  { name: 'the line is pushed below the row of the version chip', change: swap('class="ml-2" data-aurora-line', 'class="ml-2 mt-16" data-aurora-line'), fails: ['about-beside'] },
  { name: 'the title and chips do not wrap in a narrow card', change: swap('<span class="d-flex align-center flex-wrap">', '<span class="d-flex align-center">'), fails: ['about-narrow'] },
  { name: 'the page logs a console error when it opens', change: swap("  name: 'AboutPage',", "  name: 'AboutPage',\n  mounted() {\n    console.error('planted console error')\n  },"), fails: ['about-quiet'] },
  { name: 'the line is written out after an unrelated number', change: compose(numberBeforeLine, writtenLine), fails: ['about-line'] },
  { name: 'the package version stands in place of the line after an unrelated number', change: compose(numberBeforeLine, packageLine), fails: ['about-line'] },
  { name: 'the version chip displays a different patch number', change: (text) => swap(VERSION_BINDING, ENV.packageVersion.replace(/\d+(?=(?:-[a-z0-9]+)?$)/, (patch) => patch === '0' ? '1' : '0'))(text), fails: ['about-version'] },
  { name: 'the version chip displays the package version without its label', change: swap(VERSION_BINDING, '{{ version.split("-")[0] }}'), fails: ['about-version'] },
  {
    name: 'the version chip draws a wrong version beside a literal copy of the package version',
    change: (text) => {
      const wrong = ENV.packageVersion.split('.').map((part) => part === '9' ? '8' : '9').join('.')

      return swap(VERSION_BINDING, `${wrong} (${ENV.packageVersion})`)(text)
    },
    fails: ['about-version'],
  },
  { name: 'the version chip displays the package version components in reverse order', change: swap(VERSION_BINDING, '{{ version.split(".").reverse().join(".") }}'), fails: ['about-version'] },
]

const ABOUT_BENIGN = [
  { name: 'the hook on an inner element of the chip', change: compose(swap(' data-aurora-line>', '>'), swap('{{ auroraLine }}', '<span data-aurora-line>{{ auroraLine }}</span>')) },
  { name: 'the line bound through a computed property instead of data', change: compose(swap('      auroraLine: READ_SAVES,\n', ''), swap('    settingsPath() {', '    auroraLine() {\n      return READ_SAVES\n    },\n\n    settingsPath() {')) },
  { name: 'the chip under a parenthesised condition that always holds', change: swap('class="ml-2" data-aurora-line', 'class="ml-2" v-if="(auroraLine)" data-aurora-line') },
  { name: 'an unrelated number comes before the line', change: numberBeforeLine },
  { name: 'an unrelated number comes before the version in its chip', change: swap(VERSION_BINDING, ` 4X (${VERSION_BINDING})`) },
]
/* eslint-enable no-template-curly-in-string */

// ---------- the run ----------

let checks = 0
let failures = 0
let ENV = null
const cleanups = []

const report = (name, result, detail = '') => {
  const ok = result === true

  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? (detail ? `  [${detail}]` : '') : `\n         ${typeof result === 'string' ? result : 'false'}`}`)
}

const reportResults = (results) => results.forEach(({ id, name, ok, detail }) => report(`${id}: ${name}`, ok ? true : detail))

// A fault is caught when a check named for it fails by a value; what each check named for it said is told under --detail.
const reportFault = (fault, failed) => {
  const credited = failed.filter((result) => fault.fails.includes(result.id) && result.kind === 'assertion')

  report(`fault caught: ${fault.name}`, caughtBy(failed, fault.fails, { name: fault.name }) ? true : `no check named for it failed by a value (${fault.fails.join(', ')}); failed: ${failed.map((result) => result.id).join(', ') || 'none'}`, `fails ${credited.map((result) => result.id).join(', ')}`)

  if (DETAIL) {
    failed.forEach((result) => console.log(`         ${result.id}: ${result.detail}`))
  }
}

const setUp = async (queue) => {
  const env = { about: read(ABOUT_FILE), server: null, chrome: null }

  // The synthesized control (the head run after a fault) needs the browser its two variants need.
  if (queue.some((variant) => variant.browser || (variant.control && (variant.control.fault.browser || variant.control.head.browser)))) {
    const { startPageServer } = require('./lib/page-server')
    const { capabilities } = await loadUtilities(['capabilities'])
    const packageText = read(PACKAGE_FILE)

    env.packageVersion = JSON.parse(packageText).version
    const realParts = env.packageVersion.split('-')[0].split('.')

    env.movedPackageVersion = ['1', '2', '3', '4', '5', '6'].filter((part) => !realParts.includes(part)).slice(0, 3).join('.')
    env.movedPackage = patched(PACKAGE_FILE, packageText, `"version": ${JSON.stringify(env.packageVersion)}`, `"version": ${JSON.stringify(env.movedPackageVersion)}`)

    env.stated = capabilities.STATED_FORMULA_VERSION
    env.readSaves = capabilities.READ_SAVES
    env.moved = MOVED.find((line) => line.split('.')[0] !== env.stated.split('.')[0])
    env.movedCapabilities = patched(CAPABILITIES_FILE, read(CAPABILITIES_FILE), constantLine(env.stated), constantLine(env.moved))

    env.server = await startPageServer({ save: SAVE })
    cleanups.push(() => env.server.stop())
    env.chrome = await require('playwright').chromium.launch()
    cleanups.push(() => env.chrome.close())

    const warmed = await env.server.warm(env.chrome, { routes: ['/about'] })

    console.log(`INFO  the page server warmed in ${warmed.seconds.toFixed(1)} s, ${warmed.attempts} attempt${warmed.attempts === 1 ? '' : 's'}`)
  }

  return env
}

// A page that did not get through is told whole where it is met; an error the page raised is behaviour, judged by `about-quiet`.
const told = (label, seen) => {
  if (unobserved(seen)) {
    console.error(describe(label, seen))
  }

  return seen
}

// Change one served input at a time so each chip is judged against its own binding.
const view = async (change, label) => {
  const about = change ? change(ENV.about) : null
  const runs = []
  const views = [
    {},
    { stated: ENV.moved, override: [CAPABILITIES_FILE, ENV.movedCapabilities] },
    { packageVersion: ENV.movedPackageVersion, override: [PACKAGE_FILE, ENV.movedPackage] },
    { narrow: true },
  ]
  let first = null

  for (const { stated = ENV.stated, packageVersion = ENV.packageVersion, narrow = false, override } of views) {
    const size = `${label} with the stated line ${stated} and package version ${packageVersion}${narrow ? ' in the narrow window' : ''}`

    try {
      ENV.server.replace(ABOUT_FILE, about)

      if (override) {
        ENV.server.replace(...override)
      }

      const seen = told(size, await observeAbout(ENV.chrome, ENV.server.url, narrow))

      validate(seen, size)

      if (unobserved(seen)) {
        return seen
      }

      first = first || seen
      runs.push({ stated, packageVersion, movedVersion: packageVersion !== ENV.packageVersion, narrow, seen: seen.value, unexpected: seen.unexpected })
    } finally {
      try {
        if (override) {
          ENV.server.replace(override[0], null)
        }
      } finally {
        ENV.server.replace(ABOUT_FILE, null)
      }
    }
  }

  return { ...first, value: { runs } }
}

const judgeAbout = async (change, what) => {
  const observation = await view(change, what)

  // A page that did not get through is judged by nothing when a fault or a rewrite is read; the head says it through its checks.
  if (change && unobserved(observation)) {
    throw new HarnessError(`${what} did not get through: ${observation.error}`)
  }

  return runChecks(ABOUT_CHECKS, { observation })
}

const checkVersionHead = async () => {
  reportResults(await runChecks(VERSION_CHECKS, await stateOf({})))
}

const checkVersionFault = async (fault) => {
  reportFault(fault, judged(await runChecks(VERSION_CHECKS, await stateOf(fault.state)), `the fault "${fault.name}"`))
}

const checkVersionBenign = async (variant) => {
  const failed = judged(await runChecks(VERSION_CHECKS, await stateOf(variant.state)), `the rewrite "${variant.name}"`)

  report(`variant passes: ${variant.name}`, failed.length === 0 ? true : `fails ${failed.map((result) => `${result.id}: ${result.detail}`).join('; ')}`)
}

const checkAboutHead = async () => {
  reportResults(await judgeAbout(null, 'the page'))
}

const OPENING_FAULT = { name: 'opening waits for the window load event while an unrelated resource is held', waitUntil: 'load', fails: ['about-opening'] }

const judgeOpening = async (waitUntil = 'commit') => {
  const gate = { expectedAsset: new URL('/__check-version-line-load-gate', ENV.server.url).href, asset: null, resource: null, requested: false, appReady: false, released: false, blocked: false, route: null, error: null }
  const observation = told('About with an unrelated resource held until navigation', await observeAbout(loadGateBrowser(ENV.chrome, gate), ENV.server.url, false, waitUntil))

  validate(observation, 'About with an unrelated resource held until navigation')

  if (gate.error || unobserved(observation) || observation.failed.length || observation.unexpected.length) {
    throw new HarnessError(`the opening fixture did not get through: ${gate.error || observation.error || observation.failed.join('; ')}`)
  }

  return runChecks([check('about-opening', 'About opens while an unrelated resource still holds the window load event', () => {
    assert.equal(gate.requested, true, 'the unrelated resource was never requested')
    assert.equal(gate.asset, gate.expectedAsset, 'the held resource was not the fixture image')
    assert.equal(gate.resource, 'image')
    assert.equal(gate.appReady, true, 'the app/store were not witnessed ready before the blocked observation')
    assert.equal(gate.released, true, 'the unrelated resource was not released')
    assert.equal(gate.blocked, false, `About was blocked at route ${gate.route} while the ready app waited for the unrelated resource`)
    assert.deepEqual(observation.unexpected, [], 'the page raised errors')
    assert.equal(observation.value.line.filter((entry) => entry.on).length, 1, 'About does not show exactly one line chip')
  })], {})
}

const checkOpeningHead = async () => {
  reportResults(await judgeOpening())
}

const checkOpeningFault = async () => {
  refusePlanting(OPENING_FAULT.name)
  reportFault(OPENING_FAULT, judged(await judgeOpening(OPENING_FAULT.waitUntil), OPENING_FAULT.name))
}

const checkAboutFault = async (fault) => {
  reportFault(fault, judged(await judgeAbout(fault.change, `the page with the fault "${fault.name}"`), `the fault "${fault.name}"`))
}

const checkAboutBenign = async (variant) => {
  const failed = judged(await judgeAbout(variant.change, `the page rewritten as "${variant.name}"`), `the rewrite "${variant.name}"`)

  report(`variant passes: ${variant.name}`, failed.length === 0 ? true : `fails ${failed.map((result) => `${result.id}: ${result.detail}`).join('; ')}`)
}

// A version variant loads one module; an About variant reads four views on a warm server. The setup starts and warms the page server, the one cold start of the run.
const DEADLINES = { version: 120, about: 180, setup: 900 + 120 }
const CONTROL_FAULT = 'the line is not displayed, its hook left as it is'

const variantsOf = (mutating) => [
  { key: 'head', name: 'the head: the package version and the stated line', head: true, heading: 'The version of the app and the Aurora line it states (package.json, utilities/capabilities.js)', pool: 'suite', deadline: DEADLINES.version, run: checkVersionHead },
  ...(mutating ? VERSION_FAULTS.map((fault, index) => ({ key: `fault:${index}`, name: `fault caught: ${fault.name}`, heading: '\nplanted faults of the version and the line', pool: 'suite', deadline: DEADLINES.version, run: () => checkVersionFault(fault) })) : []),
  ...(mutating ? VERSION_BENIGN.map((variant, index) => ({ key: `benign:${index}`, name: `variant passes: ${variant.name}`, heading: '\nversions that keep the rule', pool: 'suite', deadline: DEADLINES.version, run: () => checkVersionBenign(variant) })) : []),
  { key: 'opening', name: 'the head: About before the window load event', head: true, browser: true, heading: '\nOpening About while an unrelated resource is pending', pool: 'suite', deadline: DEADLINES.about, run: checkOpeningHead },
  ...(mutating ? [{ key: 'opening-fault', name: `fault caught: ${OPENING_FAULT.name}`, browser: true, heading: '\nThe opening check rejects a restored window load barrier', pool: 'suite', deadline: DEADLINES.about, run: checkOpeningFault }] : []),
  { key: 'about', name: 'the head: the About page as it is', head: true, browser: true, heading: '\nThe About page in a browser (scripts/lib/page-server.js over a copy of a save)', pool: 'suite', deadline: DEADLINES.about, run: checkAboutHead },
  ...(mutating ? ABOUT_FAULTS.map((fault, index) => ({ key: `about-fault:${index}`, name: `fault caught: ${fault.name}`, browser: true, heading: '\nplanted faults of the page', pool: 'suite', deadline: DEADLINES.about, run: () => checkAboutFault(fault) })) : []),
  ...(mutating ? ABOUT_BENIGN.map((variant, index) => ({ key: `about-benign:${index}`, name: `variant passes: ${variant.name}`, browser: true, heading: '\nrewrites of the page that say the same thing', pool: 'suite', deadline: DEADLINES.about, run: () => checkAboutBenign(variant) })) : []),
]

const main = async () => {
  const mutating = !process.argv.includes('--no-mutations')
  const totals = await runSuite({
    script: __filename,
    inputs: [SAVE],
    variants: variantsOf(mutating),
    counts: () => ({ checks, failures }),
    prepare: async (queue) => {
      ENV = await setUp(queue)
    },
    afterEach: async () => {
      if (ENV && ENV.server) {
        await ENV.server.reset()
      }
    },
    close: async () => {
      const problems = []

      for (const cleanup of cleanups.splice(0).reverse()) {
        await cleanup().catch((error) => problems.push(String(error && error.message ? error.message : error).split('\n')[0]))
      }

      if (problems.length) {
        throw new Error(`cleanups failed: ${problems.join(' | ')}`)
      }
    },
    control: mutating ? { fault: `about-fault:${ABOUT_FAULTS.findIndex((fault) => fault.name === CONTROL_FAULT)}`, head: 'about', heading: '\nthe control of the warm page server' } : null,
    setup: DEADLINES.setup,
  })

  console.log(`\n${totals.checks - totals.failures} of ${totals.checks} checks passed`)
  process.exit(totals.harness.length ? 2 : totals.failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
