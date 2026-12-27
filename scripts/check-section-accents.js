#!/usr/bin/env node
/*
  The section accents (src/renderer/utilities/appearance.js: `sections.accents`, `accentMode`, `applyAccents`; appearance-contrast.js: `sectionAccents`, `sectionColor`; navigation.js: the `accent` of each section), checked without a browser.

  It proves: the nine sections stay told apart by title, icon and position, and by an accent index of their own; the accent of a section comes from `sections.accents`, never from the chart palette, so a change of the chart colours leaves the sections as they are; the three modes (on, restrained, off) give the colours they say and the off mode leaves a neutral one; the mode is kept, adopted, imported, exported and kept by a reset like the other appearance settings; an appearance file carries the accents, refuses a list that repeats a colour, and takes the base's when it has none; the contrast gate measures every accent of every mode as a graphic (3:1) and the text colour of each as text (4.5:1) on every surface text sits on, so that a mix of two accents that each read cannot slip below the text minimum. Selection and focus are kept apart from the section colour: the wash of the active section is stronger than the hover wash and no section colour is the focus colour.

  What a browser shows (the rail, the tabs, the breadcrumb and the Settings control drawn in each mode, under each preset and size) is probed separately with Playwright; the wiring of `components/navigation/section-style.js` is covered there only, as it imports components.

  Run: node scripts/check-section-accents.js [--no-mutations]

  --no-mutations runs the checks of the real sources alone: no fault is planted and no child process is started.
*/
const fs = require('fs')
const path = require('path')

const { loadUtilities } = require('./lib/utilities')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { inParallel, runChild, lastJson } = require('./lib/check-pool')

const root = path.resolve(__dirname, '..')
const utilitiesDirectory = path.join(root, 'src', 'renderer', 'utilities')

let instance = 0

const NAMES = ['appearance-font', 'appearance', 'appearance-file', 'appearance-contrast', 'preferences', 'remembered-views', 'navigation']

// A fresh copy of the modules, so the state of one check never reaches another; `sources` is the text of the module a planted fault changes, by name. The files of the folder do not change during a run, so each is read once.
const texts = new Map()

const load = async (sources = {}) => {
  const loaded = await loadUtilities(NAMES, { sources, texts, stubs: { vue: `export default { observable: (value) => value, set: (target, key, value) => { target[key] = value } }\n// instance ${instance++}` } })

  return { font: loaded['appearance-font'], appearance: loaded.appearance, file: loaded['appearance-file'], contrast: loaded['appearance-contrast'], preferences: loaded.preferences, views: loaded['remembered-views'], navigation: loaded.navigation, reload: () => load(sources) }
}

const fakeConfig = (initial = {}) => ({
  data: JSON.parse(JSON.stringify(initial)),
  writes: [],
  failNext: false,
  fail() {
    if (this.failNext) {
      this.failNext = false
      throw new Error('the disk is full')
    }
  },
  get store() {
    return this.data
  },
  update(change) {
    this.store = change(JSON.parse(JSON.stringify(this.data)))
  },
  set store(value) {
    this.writes.push({ via: 'store', keys: Object.keys(value).sort() })
    this.fail()
    this.data = JSON.parse(JSON.stringify(value))
  },
  get(key) {
    return this.data[key]
  },
  set(key, value) {
    this.writes.push({ via: 'set', keys: [key] })
    this.fail()
    this.data = { ...this.data, [key]: JSON.parse(JSON.stringify(value)) }
  },
  delete(key) {
    this.writes.push({ via: 'delete', keys: [key] })
    this.fail()

    const rest = { ...this.data }

    delete rest[key]
    this.data = rest
  },
})

const short = (value) => {
  const text = JSON.stringify(value)

  return text === undefined ? 'undefined' : text.length > 200 ? `${text.slice(0, 200)}…` : text
}

const canonical = (value) => JSON.stringify(value, (_key, inner) => (inner && typeof inner === 'object' && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner))

const expectEqual = (actual, wanted, label, problems) => {
  if (canonical(actual) !== canonical(wanted)) {
    problems.push(`${label}: ${short(actual)}, wanted ${short(wanted)}`)
  }
}

const verdict = (problems) => (problems.length ? problems.join('; ') : true)

const channels = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))

// Halfway between two #rrggbb colours, worked out here and not by the code under check; a rounding either way is allowed.
const halfway = (color, neutral) => channels(color).map((value, index) => (value + channels(neutral)[index]) / 2)

const near = (color, wanted) => channels(color).every((value, index) => Math.abs(value - wanted[index]) <= 1)

const bundleOf = (values) => JSON.stringify({ format: 'aurora-electrons-preferences', version: 1, categories: { appearance: { app: values } } })

const SOURCE = { raceId: null }
const TARGET = { gameId: null, raceId: null }

const presets = (ctx) => ctx.appearance.listAppearances()

// What Vuetify's own files say never changes during a run, so each reading of them is made once.
const remembered = new Map()

const once = (key, read) => {
  if (!remembered.has(key)) {
    remembered.set(key, read())
  }

  return remembered.get(key)
}

// The overlay of a tab over its surface as Vuetify draws it, read from its own theme files: a hovered active tab takes `activated` and a focused one `pressed`.
const vuetifyStates = (mode) => once(`states ${mode}`, () => {
  const text = fs.readFileSync(path.join(root, 'node_modules', 'vuetify', 'src', 'styles', 'settings', `_${mode}.scss`), 'utf8')
  const block = /'states': \(([^)]*)\)/.exec(text)[1]
  const value = (name) => Number(new RegExp(`'${name}': ([0-9.]+)`).exec(block)[1])

  return { activated: value('activated'), pressed: value('pressed') }
})

// The opacity Vuetify's own stylesheet draws over a list entry in the colour of its text, by theme and the selector's tail (`:hover`, `:focus`, `--active`, `--active:focus`, `.v-list-item--highlighted`), read from dist/vuetify.css and not from the code under check.
const vuetifyListOpacity = (mode, tail) => once(`opacity ${mode} ${tail}`, () => Number(new RegExp(`\\.theme--${mode}\\.v-list-item${tail.replace(/[.*+?^$()|[\]\\]/g, '\\$&')}::before\\s*\\{[^}]*opacity:\\s*([0-9.]+)`).exec(once('vuetify.css', () => fs.readFileSync(path.join(root, 'node_modules', 'vuetify', 'dist', 'vuetify.css'), 'utf8')))[1]))

// The backgrounds a section's text can sit on, worked out here from the surfaces and Vuetify's own files, and not by the code under check: each of the page, the card and the chrome, plain, under the hover wash, under the overlay of a hovered and of a focused active tab in the text colour itself; the card under each wash of a table row.
const fixed = new WeakMap()

const backgroundsOf = (ctx, appearance, color) => {
  const { parseColor, over } = ctx.contrast

  if (!fixed.has(appearance)) {
    const card = parseColor(appearance.surfaces.card)
    const surfaces = ['background', 'card', 'chrome'].map((name) => parseColor(appearance.surfaces[name]))

    fixed.set(appearance, { states: vuetifyStates(appearance.mode), surfaces, plain: surfaces.flatMap((surface) => [surface, over(parseColor(appearance.focus.hover), surface)]), rows: ['focus.hover', 'rows.selected', 'rows.differs', 'rows.stripe', 'rows.stripeSoft'].map((path) => over(parseColor(path.split('.').reduce((value, key) => value[key], appearance)), card)) })
  }

  const { states, surfaces, plain, rows } = fixed.get(appearance)
  const text = parseColor(color)

  return [...plain, ...rows, ...surfaces.flatMap((surface) => [over({ ...text, a: states.activated }, surface), over({ ...text, a: states.pressed }, surface)])]
}

const readsAsText = (ctx, appearance, color) => {
  const text = ctx.contrast.parseColor(color)

  return backgroundsOf(ctx, appearance, color).every((background) => ctx.contrast.ratio(text, background) >= 4.5)
}

// The first mix of a colour with the body ink, in 1/256 steps, that reads as text; the colour itself when it does.
const firstReading = (ctx, appearance, color) => {
  const { parseColor, over, hex } = ctx.contrast

  if (readsAsText(ctx, appearance, color)) {
    return color
  }

  const ink = over(parseColor(appearance.inks.body), parseColor(appearance.surfaces.card))

  for (let step = 1; step <= 256; step++) {
    const candidate = hex(over({ ...ink, a: step / 256 }, parseColor(color)))

    if (readsAsText(ctx, appearance, candidate)) {
      return candidate
    }
  }

  return hex(ink)
}

// The schema the Settings page builds, with or without the accents.
const schemaOf = (ctx, accents = { key: ctx.appearance.ACCENTS_KEY, values: ctx.appearance.ACCENT_MODES }) => ctx.preferences.buildSchema({ declarations: [], appearance: { key: 'appearance', ids: [...presets(ctx).map(({ id }) => id), ctx.appearance.NO_OVERRIDE], none: ctx.appearance.NO_OVERRIDE, baselines: ctx.appearance.BASELINE_POLICIES }, policy: { key: ctx.appearance.POLICY_KEY, values: ctx.appearance.POLICIES }, accents, font: { key: ctx.font.FONT_KEY, read: ctx.font.readFont }, separators: [','] })

const parseFile = (ctx, value) => ctx.file.parseAppearanceFile(typeof value === 'string' ? value : JSON.stringify(value), { builtIn: (id) => (Object.prototype.hasOwnProperty.call(ctx.appearance.PRESETS, id) ? ctx.appearance.resolveAppearance(id) : null), baselines: { light: 'light', dark: 'dark' } })

const measurementKey = ({ foreground, color, surface, ratio, minimum }) => JSON.stringify([foreground ?? color, surface, ratio, minimum])
const checkReport = (ctx, appearance, problems) => {
  const measured = Object.values(ctx.contrast.measureAppearance(appearance, { allUses: true })).flat()
  const report = ctx.file.contrastReport(appearance)

  expectEqual(report.checked, measured.length, `${appearance.id}: the number of measured contrasts in the report`, problems)
  expectEqual(report.findings.map(measurementKey).sort(), measured.filter((row) => !row.pass).map(measurementKey).sort(), `${appearance.id}: the measured contrasts under their minimum in the report`, problems)
}

const CHECKS = [
  ['the nine sections have distinct ids, icons and accent indices, and every page in a section names a known one', async (ctx) => {
    const problems = []
    const { SECTIONS, PAGES } = ctx.navigation

    expectEqual(SECTIONS.length, 9, 'the sections', problems)

    ;['id', 'icon'].forEach((field) => {
      expectEqual(new Set(SECTIONS.map((section) => section[field])).size, SECTIONS.length, `distinct ${field}s`, problems)
    })
    expectEqual(SECTIONS.map(({ accent }) => accent).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8], 'the accent indexes', problems)

    PAGES.forEach((page) => {
      if (page.section !== null && !SECTIONS.some((section) => section.id === page.section)) {
        problems.push(`the page ${page.route} names the section ${page.section}, which is none`)
      }
    })
    SECTIONS.forEach((section) => {
      if (!PAGES.some((page) => page.section === section.id && !page.hidden)) {
        problems.push(`the section ${section.id} has no page in the navigation`)
      }
    })

    presets(ctx).forEach((appearance) => {
      const { accents, neutral } = appearance.sections

      expectEqual([accents.length, new Set(accents.map((color) => color.toLowerCase())).size], [9, 9], `${appearance.id}: the accents and their distinct colours`, problems)

      if (!/^#[0-9a-f]{6}$/i.test(neutral)) {
        problems.push(`${appearance.id}: the neutral accent ${neutral} is no hex colour`)
      }
    })

    return verdict(problems)
  }],

  ['the on mode draws each section in its own accent, the restrained mode halfway to the neutral accent, the off mode in the neutral accent alone, and a place without a section in the neutral accent', async (ctx) => {
    const problems = []
    const { sectionAccents, sectionColor, ACCENT_MODES, DEFAULT_ACCENT_MODE } = ctx.contrast
    const { SECTIONS } = ctx.navigation

    expectEqual(ACCENT_MODES, ['on', 'restrained', 'off'], 'the modes', problems)
    expectEqual(DEFAULT_ACCENT_MODE, 'on', 'the default mode', problems)

    presets(ctx).forEach((appearance) => {
      const { accents, neutral } = appearance.sections

      expectEqual(sectionAccents(appearance, 'on'), accents, `${appearance.id}: on`, problems)
      expectEqual(sectionAccents(appearance), accents, `${appearance.id}: the default mode`, problems)
      expectEqual(sectionAccents(appearance, 'off'), accents.map(() => neutral), `${appearance.id}: off`, problems)

      const softened = sectionAccents(appearance, 'restrained')

      accents.forEach((color, index) => {
        if (!near(softened[index], halfway(color, neutral))) {
          problems.push(`${appearance.id}: restrained accent ${index} is ${softened[index]}, wanted halfway from ${color} to ${neutral}`)
        }
      })

      if (canonical(softened) === canonical(accents) || canonical(softened) === canonical(sectionAccents(appearance, 'off'))) {
        problems.push(`${appearance.id}: restrained is the same as on or off`)
      }

      if (new Set(softened.map((color) => color.toLowerCase())).size !== 9) {
        problems.push(`${appearance.id}: restrained leaves fewer than nine distinct colours`)
      }

      SECTIONS.forEach((section) => {
        ACCENT_MODES.forEach((mode) => {
          expectEqual(sectionColor(appearance, section, mode), sectionAccents(appearance, mode)[section.accent], `${appearance.id}: ${section.id} in ${mode}`, problems)
        })
      })

      expectEqual(sectionColor(appearance, null, 'on'), neutral, `${appearance.id}: no section in on`, problems)
      expectEqual(sectionColor(appearance, null, 'off'), neutral, `${appearance.id}: no section in off`, problems)
    })

    return verdict(problems)
  }],

  ['with the accents off the nine sections are still told apart by title, icon and position, which no mode touches', async (ctx) => {
    const problems = []
    const { SECTIONS } = ctx.navigation
    const before = SECTIONS.map(({ id, title, icon }) => [id, title, icon])

    presets(ctx).forEach((appearance) => {
      ctx.contrast.ACCENT_MODES.forEach((mode) => {
        const colors = SECTIONS.map((section) => ctx.contrast.sectionColor(appearance, section, mode))

        if (mode === 'off' && new Set(colors).size !== 1) {
          problems.push(`${appearance.id}: off gives ${new Set(colors).size} colours, wanted one`)
        }
      })
    })

    expectEqual(SECTIONS.map(({ id, title, icon }) => [id, title, icon]), before, 'the registry after the modes were drawn', problems)
    expectEqual(SECTIONS.map(({ id }) => id), ['command', 'economy', 'colonies', 'logistics', 'galaxy', 'exploration', 'empire', 'research', 'design'], 'the order of the sections', problems)
    expectEqual(new Set(SECTIONS.map((section) => `${section.title}|${section.icon}`)).size, 9, 'the pairs of title and icon', problems)

    return verdict(problems)
  }],

  ['the chart palette does not colour a section: other categorical colours leave every section colour as it was, other accents change them, and the two are never the one list', async (ctx) => {
    const problems = []
    const { SECTIONS } = ctx.navigation
    const { PRESETS, resolveAppearance } = ctx.appearance
    const ownAccents = [...PRESETS.solaris.sections.accents]

    // The built-in preset is changed before it is first resolved: its section accents are its own, not a copy of the chart colours it holds.
    PRESETS.solaris.charts.categorical.reverse()
    expectEqual(resolveAppearance('solaris').sections.accents, ownAccents, 'solaris after its chart colours were reversed', problems)

    presets(ctx).forEach((appearance) => {
      const other = { ...appearance, charts: { ...appearance.charts, categorical: [...appearance.charts.categorical].reverse().map((_color, index) => `#0${index}0${index}0${index}`) } }
      const moved = { ...appearance, sections: { ...appearance.sections, accents: [...appearance.sections.accents].reverse() } }

      ctx.contrast.ACCENT_MODES.forEach((mode) => {
        const wanted = SECTIONS.map((section) => ctx.contrast.sectionColor(appearance, section, mode))

        expectEqual(SECTIONS.map((section) => ctx.contrast.sectionColor(other, section, mode)), wanted, `${appearance.id}: ${mode} after other chart colours`, problems)

        if (mode !== 'off' && canonical(SECTIONS.map((section) => ctx.contrast.sectionColor(moved, section, mode))) === canonical(wanted)) {
          problems.push(`${appearance.id}: ${mode} did not follow other accents`)
        }
      })

      if (appearance.sections.accents === appearance.charts.categorical) {
        problems.push(`${appearance.id}: the accents are the list of the chart colours`)
      }
    })

    return verdict(problems)
  }],

  ['a file that changes only the chart colours keeps the accents of its base, and one that changes the accents keeps the chart colours', async (ctx) => {
    const problems = []
    const base = ctx.appearance.resolveAppearance('solaris')
    const exported = ctx.appearance.exportAppearanceFile('solaris', 1000)

    exported.roles.charts.categorical = [...exported.roles.charts.categorical].reverse()
    delete exported.roles.sections

    const charted = parseFile(ctx, exported)

    expectEqual(charted.ok, true, 'a file without accents is read', problems)

    if (charted.ok) {
      expectEqual(charted.roles.sections.accents, base.sections.accents, 'the accents of a file without any', problems)
      expectEqual(charted.roles.sections.neutral, base.sections.neutral, 'the neutral accent of a file without any', problems)
      expectEqual(charted.roles.charts.categorical, [...base.charts.categorical].reverse(), 'the chart colours of the file', problems)
      expectEqual(charted.defaults.filter(({ path }) => path.startsWith('sections.')).map(({ path }) => path).sort(), ['sections.accents', 'sections.neutral'], 'the roles taken from the base', problems)
    }

    const accented = ctx.appearance.exportAppearanceFile('solaris', 1000)

    accented.roles.sections.accents = [...accented.roles.sections.accents].reverse()

    const moved = parseFile(ctx, accented)

    expectEqual(moved.ok, true, 'a file with other accents is read', problems)

    if (moved.ok) {
      expectEqual(moved.roles.sections.accents, [...base.sections.accents].reverse(), 'the accents of the file', problems)
      expectEqual(moved.roles.charts.categorical, base.charts.categorical, 'the chart colours of a file that changes the accents', problems)
    }

    return verdict(problems)
  }],

  ['selection and focus stay apart from the section colour: the active wash is stronger than the hover wash, and no section colour in any mode is the focus colour', async (ctx) => {
    const problems = []

    presets(ctx).forEach((appearance) => {
      const { sectionSoft, sectionTint } = appearance.washes

      if (!(sectionSoft > sectionTint && sectionTint > 0)) {
        problems.push(`${appearance.id}: the active wash ${sectionSoft} is not stronger than the hover wash ${sectionTint}`)
      }

      ctx.contrast.ACCENT_MODES.forEach((mode) => {
        const colors = [...ctx.contrast.sectionAccents(appearance, mode), appearance.sections.neutral].map((color) => color.toLowerCase())

        if (colors.includes(appearance.focus.primary.toLowerCase())) {
          problems.push(`${appearance.id}: a section colour in ${mode} is the focus colour ${appearance.focus.primary}`)
        }
      })
    })

    return verdict(problems)
  }],

  ['the mode is kept with one write and drawn at once; a failed write or an unknown mode changes nothing', async (ctx) => {
    const problems = []
    const { applyAccents, accentMode } = ctx.appearance
    const config = fakeConfig({})

    expectEqual(accentMode(), 'on', 'the mode before any choice', problems)
    expectEqual(applyAccents(config, 'restrained'), true, 'the result of restrained', problems)
    expectEqual([accentMode(), config.data.appearanceAccents, config.writes], ['restrained', 'restrained', [{ via: 'set', keys: ['appearanceAccents'] }]], 'the mode, the setting and the writes after restrained', problems)

    config.failNext = true

    try {
      applyAccents(config, 'off')
      problems.push('a failed write did not throw')
    } catch (error) {
      expectEqual([accentMode(), config.data.appearanceAccents], ['restrained', 'restrained'], 'the mode and the setting after a failed write', problems)
    }

    const writes = config.writes.length

    expectEqual(applyAccents(config, 'loud'), false, 'the result of an unknown mode', problems)
    expectEqual(applyAccents(config, undefined), false, 'the result of no mode', problems)
    expectEqual([accentMode(), config.data.appearanceAccents, config.writes.length], ['restrained', 'restrained', writes], 'the mode, the setting and the writes after an unknown mode', problems)

    applyAccents(config, 'on')
    expectEqual([accentMode(), config.data.appearanceAccents], ['on', 'on'], 'the mode and the setting after on', problems)

    return verdict(problems)
  }],

  ['the kept mode is read at start, an invalid or absent one is on without a write, and the other appearance choices keep it', async (ctx) => {
    const problems = []

    for (const mode of ['restrained', 'off', 'on']) {
      const fresh = await ctx.reload()
      const config = fakeConfig({ appearanceAccents: mode })

      fresh.appearance.loadAppearance(config)
      expectEqual([fresh.appearance.accentMode(), config.writes], [mode, []], `the start with ${mode} kept`, problems)
    }

    for (const stored of [undefined, 'loud', 3, null, ['off'], 'OFF']) {
      const fresh = await ctx.reload()
      const config = fakeConfig(stored === undefined ? {} : { appearanceAccents: stored })

      fresh.appearance.loadAppearance(config)
      expectEqual([fresh.appearance.accentMode(), config.writes], ['on', []], `the start with ${short(stored)} kept`, problems)
    }

    const config = fakeConfig({})

    ctx.appearance.loadAppearance(config)
    ctx.appearance.applyAccents(config, 'off')
    ctx.appearance.applyPolicy(config, 'dark')
    ctx.appearance.applyPreset(config, 'solaris')
    ctx.appearance.removeCustom(config)
    ctx.appearance.applyPreset(config, 't2d')
    expectEqual([ctx.appearance.accentMode(), config.data.appearanceAccents], ['off', 'off'], 'the mode after the theme, a preset and a removal', problems)

    const again = await ctx.reload()

    again.appearance.loadAppearance(fakeConfig(config.data))
    expectEqual(again.appearance.accentMode(), 'off', 'the mode after a restart', problems)

    return verdict(problems)
  }],

  ['a change of the settings under the app (an import, an undo) is followed by the next adoption', async (ctx) => {
    const problems = []
    const { adoptAppearance, accentMode } = ctx.appearance

    adoptAppearance(fakeConfig({ appearanceAccents: 'off' }))
    expectEqual(accentMode(), 'off', 'the mode adopted', problems)
    adoptAppearance(fakeConfig({ appearanceAccents: 'restrained' }))
    expectEqual(accentMode(), 'restrained', 'the mode adopted again', problems)
    adoptAppearance(fakeConfig({}))
    expectEqual(accentMode(), 'on', 'the mode after the setting is gone', problems)

    return verdict(problems)
  }],

  ['the mode is a setting a reset of the views keeps, and a view is cleared beside it', async (ctx) => {
    const problems = []
    const { APPEARANCE_SETTINGS, ACCENTS_KEY } = ctx.appearance
    const store = { appearanceAccents: 'off', appearancePolicy: 'dark', someView: { sort: 'name' } }
    const cleared = ctx.views.withoutViews(store, [...APPEARANCE_SETTINGS, 'darkMode'])

    expectEqual(APPEARANCE_SETTINGS.includes(ACCENTS_KEY), true, 'the key among the appearance settings', problems)
    expectEqual(cleared, { appearanceAccents: 'off', appearancePolicy: 'dark' }, 'the settings after the reset', problems)

    return verdict(problems)
  }],

  ['the preferences carry the mode: exported, imported, undone, an explicit on clears a stored mode, and an invalid mode is refused', async (ctx) => {
    const problems = []
    const { buildExport, parseBundle, planImport, commitImport, undoImport } = ctx.preferences
    const schema = schemaOf(ctx)
    const exported = buildExport(schema, { appearanceAccents: 'off' }, SOURCE, ['appearance'])

    expectEqual(((exported.bundle.categories.appearance || {}).app || {}), { appearanceAccents: 'off' }, 'the export', problems)
    expectEqual(exported.skipped, [], 'the skipped values', problems)

    const parsed = parseBundle(JSON.stringify(exported.bundle), schema)

    expectEqual(parsed.errors || [], [], 'the import errors', problems)

    const store = { appearanceAccents: 'restrained' }
    const committed = commitImport(store, planImport({ store, entries: parsed.entries, source: SOURCE, target: TARGET, categories: ['appearance'] }), { target: TARGET, source: SOURCE })

    expectEqual(committed.store.appearanceAccents, 'off', 'the setting after the import', problems)
    expectEqual(undoImport(committed.store, committed.backup).store, store, 'the settings after the undo', problems)

    const on = parseBundle(bundleOf({ appearanceAccents: 'on' }), schema)

    expectEqual(on.errors || [], [], 'the errors of an explicit on', problems)
    expectEqual(commitImport(store, planImport({ store, entries: on.entries, source: SOURCE, target: TARGET, categories: ['appearance'] }), { target: TARGET, source: SOURCE }).store.appearanceAccents, 'on', 'the setting after an explicit on', problems)

    for (const value of ['loud', 3, null, true, ['off']]) {
      if (!(parseBundle(bundleOf({ appearanceAccents: value }), schema).errors || []).length) {
        problems.push(`${short(value)} was accepted`)
      }
    }

    const without = schemaOf(ctx, null)

    expectEqual([...without.keys()].filter((key) => key.endsWith(':appearanceAccents')), [], 'the fields of a schema without the accents', problems)
    expectEqual([...schema.keys()].filter((key) => key.endsWith(':appearanceAccents')), ['appearance:app:appearanceAccents'], 'the fields of a schema with them', problems)

    const declared = ctx.preferences.buildSchema({ declarations: [{ scope: 'app', key: 'appearanceAccents', default: null }], appearance: { key: 'appearance', ids: ['light'], none: 'theme', baselines: {} }, policy: { key: 'appearancePolicy', values: ctx.appearance.POLICIES }, accents: { key: 'appearanceAccents', values: ctx.appearance.ACCENT_MODES }, font: { key: ctx.font.FONT_KEY, read: ctx.font.readFont }, separators: [','] })

    expectEqual([...declared.keys()].filter((key) => key.endsWith(':appearanceAccents')), ['appearance:app:appearanceAccents'], 'the fields when a page declares the same key', problems)

    return verdict(problems)
  }],

  ['an appearance file carries the accents, and a list that repeats a colour or has the wrong length is refused', async (ctx) => {
    const problems = []

    for (const { id } of presets(ctx)) {
      const base = ctx.appearance.resolveAppearance(id)
      const exported = ctx.appearance.exportAppearanceFile(id, 1000)

      expectEqual(exported.roles.sections, base.sections, `${id}: the roles exported`, problems)

      const read = parseFile(ctx, exported)

      expectEqual(read.ok, true, `${id}: the file is read`, problems)

      if (read.ok) {
        expectEqual(read.roles.sections, base.sections, `${id}: the roles read`, problems)
      }
    }

    const make = (accents) => ({ ...ctx.appearance.exportAppearanceFile('light', 1000), roles: { sections: { accents } } })
    const accents = ctx.appearance.resolveAppearance('light').sections.accents
    const repeated = parseFile(ctx, make([...accents.slice(0, 8), accents[0]]))

    expectEqual([repeated.ok, repeated.errors.length, /section/.test(((repeated.errors || [])[0] || {}).message || '')], [false, 1, true], 'a repeated accent', problems)
    expectEqual(parseFile(ctx, make(accents.slice(0, 8))).ok, false, 'eight accents', problems)
    expectEqual(parseFile(ctx, make([...accents, '#123456'])).ok, false, 'ten accents', problems)
    expectEqual(parseFile(ctx, make([...accents.slice(0, 8), 'red'])).ok, false, 'a colour that is no hex', problems)
    expectEqual(parseFile(ctx, { ...ctx.appearance.exportAppearanceFile('light', 1000), roles: { sections: { accents, hue: '#123456' } } }).ok, false, 'a role the group has not', problems)

    return verdict(problems)
  }],

  ['the contrast of an accent is measured in every mode against each surface, and failing measurements are reported', async (ctx) => {
    const problems = []
    const { measureAppearance } = ctx.contrast

    presets(ctx).forEach((appearance) => {
      const rows = measureAppearance(appearance).sections
      const surfaces = new Set(rows.map((row) => row.surface))
      const per = (mode) => rows.filter((row) => row.mode === mode)

      expectEqual([per('on').length, per('restrained').length, per('off').length], [9 * surfaces.size, 9 * surfaces.size, surfaces.size], `${appearance.id}: the rows of each mode for ${surfaces.size} surfaces`, problems)
      expectEqual(rows.every((row) => row.minimum === 3 && Number.isFinite(row.ratio)), true, `${appearance.id}: a ratio and the 3:1 minimum on each row`, problems)
      expectEqual(rows.filter((row) => !row.pass).length, 0, `${appearance.id}: the rows under their minimum`, problems)
      expectEqual(per('off').every((row) => row.section === null), true, `${appearance.id}: the off rows name no section`, problems)
    })

    const light = ctx.appearance.resolveAppearance('light')
    const faint = { ...light, sections: { ...light.sections, accents: light.sections.accents.map((color, index) => (index === 4 ? light.surfaces.card : color)) } }
    const neutral = { ...light, sections: { ...light.sections, neutral: light.surfaces.card } }

    expectEqual(measureAppearance(faint).sections.some((row) => row.mode === 'on' && row.section === 4 && !row.pass), true, 'the faint accent fails', problems)
    expectEqual(measureAppearance(neutral).sections.some((row) => row.mode === 'off' && !row.pass), true, 'the faint neutral accent fails', problems)
    ;[faint, neutral, light].forEach((appearance) => checkReport(ctx, appearance, problems))

    presets(ctx).forEach((appearance) => {
      const rows = measureAppearance(appearance).sectionText
      const per = (mode) => rows.filter((row) => row.mode === mode)

      expectEqual([per('on').length >= 9, per('restrained').length >= 9, per('off').length >= 1], [true, true, true], `${appearance.id}: the text rows of each mode`, problems)
      expectEqual(rows.every((row) => row.minimum === 4.5 && Number.isFinite(row.ratio)), true, `${appearance.id}: a ratio and the 4.5:1 minimum on each text row`, problems)
      expectEqual(rows.filter((row) => !row.pass).length, 0, `${appearance.id}: the text rows under their minimum`, problems)
      expectEqual(per('off').every((row) => row.section === null), true, `${appearance.id}: the off text rows name no section`, problems)
    })

    const unreadable = { ...light, inks: { ...light.inks, body: light.surfaces.card } }
    const unreadableText = measureAppearance(unreadable).sectionText

    expectEqual(['on', 'restrained'].every((mode) => unreadableText.some((row) => row.mode === mode && row.section === 4 && !row.pass)), true, 'the unreadable accent fails as text in both modes', problems)
    checkReport(ctx, unreadable, problems)

    return verdict(problems)
  }],

  ['an accent is measured on the washes it is drawn over: its active and its hover wash over the page, the card and the chrome, the icon plate over the active entry and over a hovered row, a hovered table row and a list entry under the overlay Vuetify draws over it, in every mode of every preset, at 3:1, and one that reads on each wash alone and not on the two layered is a finding of the plate alone; the text of the page is measured on the same washes, one over another, at 4.5:1', async (ctx) => {
    const problems = []
    const { measureAppearance } = ctx.contrast

    // Worked out here from the hex digits: the colour at the alpha over the surface, and the ratio of the colour to it.
    const luminanceOf = (color) => channels(color).reduce((sum, channel, index) => sum + [0.2126, 0.7152, 0.0722][index] * (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4), 0)
    const washed = (color, alpha, surface) => `#${channels(color).map((channel, index) => Math.round(alpha * channel + (1 - alpha) * channels(surface)[index]).toString(16).padStart(2, '0')).join('')}`
    const ratioOf = (a, b) => (Math.max(luminanceOf(a), luminanceOf(b)) + 0.05) / (Math.min(luminanceOf(a), luminanceOf(b)) + 0.05)

    const colourLayer = (value) => {
      const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(value)

      return rgba ? [`#${rgba.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`, Number(rgba[4])] : [value, 1]
    }
    const tokenOf = (appearance, path) => path.split('.').reduce((value, key) => value[key], appearance)
    const soft = ['washes.sectionSoft']
    const tint = ['washes.sectionTint']
    const activePlate = ['washes.sectionSoft', 'washes.sectionTint']
    const hoveredPlate = ['focus.hover', 'washes.sectionTint']
    const tableRow = ['focus.hover']
    const listOverlay = ['veil.list']
    const card = ['surfaces.card']
    const chrome = ['surfaces.chrome']
    const surfaces = ['surfaces.background', ...card, ...chrome]
    const inks = ['inks.body', 'inks.muted', 'inks.text', 'inks.textMuted']
    const abbreviation = ['inks.body', 'inks.text']
    const liveInk = 'inks.body@0.8'
    const countInk = 'status.availableText'
    const graphicCases = [[soft, surfaces], [tint, surfaces], [activePlate, chrome], [hoveredPlate, [...chrome, ...card]], [tableRow, card], [listOverlay, card]]
    const textCases = [
      [soft, surfaces, inks],
      [tint, surfaces, inks],
      [['washes.sectionSoft', 'washes.sectionSoft'], card, abbreviation],
      [['washes.sectionTint', 'washes.sectionSoft'], card, abbreviation],
      [soft, chrome, [liveInk]],
      [soft, card, [countInk]],
      [tint, card, [countInk]],
    ]

    // Each accent contributes one batch. The expected slots come from these recipes, not from the descriptions in the measurements.
    const layoutOf = (appearance, cases) => cases.flatMap(([layers, paths, foregrounds = [null]]) => {
      const used = new Set()

      return paths.flatMap((surfacePath) => {
        const surface = tokenOf(appearance, surfacePath)

        if (used.has(surface)) {
          return []
        }
        used.add(surface)

        return foregrounds.map((ink) => ({ layers, surfacePath, surface, ink }))
      })
    })
    const inSlots = (rows, layout) => rows.map((row, index) => ({ row, ...layout[index % layout.length] }))
    const checkWashes = (appearance, rows, layout, minimum, countedColour, what) => {
      const wanted = ['on', 'restrained', 'off'].flatMap((mode) => {
        const accents = ctx.contrast.sectionAccents(appearance, mode)

        return (mode === 'off' ? accents.slice(0, 1) : accents).flatMap((color, index) => layout.map(({ surfacePath }) => [mode, mode === 'off' ? null : index, color, surfacePath]))
      })

      expectEqual(rows.length, wanted.length, `${appearance.id}: the number of ${what} measurements`, problems)
      expectEqual(rows.map(({ mode, section, color, surfacePath }) => [mode, section, color, surfacePath]), wanted, `${appearance.id}: the ${what} surfaces of every accent in every mode`, problems)

      const veil = vuetifyListOpacity(appearance.mode, ':hover')

      inSlots(rows, layout).forEach(({ row, layers, surface, ink }) => {
        const under = layers.reduce((below, layer) => {
          if (layer.startsWith('washes.')) {
            return washed(row.color, tokenOf(appearance, layer), below)
          }
          if (layer === 'veil.list') {
            const [color, alpha] = colourLayer(appearance.inks.text)

            return washed(color, alpha * veil, below)
          }
          const [color, alpha] = colourLayer(tokenOf(appearance, layer))

          return washed(color, alpha, below)
        }, surface)
        let drawn = row.color

        if (ink) {
          const [path, opacity = 1] = ink.split('@')
          const [color, alpha] = colourLayer(path === countInk ? countedColour : tokenOf(appearance, path))

          const [actualColor, actualAlpha] = colourLayer(row.foreground)

          if (actualColor !== color || actualAlpha !== alpha * opacity) {
            problems.push(`${appearance.id}: ${row.mode} ${row.section} ${layers.join('+')} ${row.surfacePath} ink ${ink}: ${row.foreground}, wanted ${color} at opacity ${alpha * opacity}`)
          }
          drawn = washed(color, alpha * opacity, under)
        }

        const expectedRatio = ratioOf(drawn, under)

        if (row.minimum !== minimum || !row.pass || !Number.isFinite(row.ratio) || !channels(row.surface || '').every((value, index) => Math.abs(value - channels(under)[index]) <= 2) || Math.abs(row.ratio - expectedRatio) > 0.02 * row.ratio) {
          problems.push(`${appearance.id}: ${row.mode} ${row.section} ${layers.join('+')} ${row.surfacePath} ${ink || row.color}: ${row.surface} at ${row.ratio}:1 (minimum ${row.minimum}), wanted ${under} at ${expectedRatio.toFixed(3)}:1 (minimum ${minimum})`)
        }
      })
    }

    presets(ctx).forEach((appearance) => {
      const measured = measureAppearance(appearance)
      const rawCount = appearance.charts.categorical[2]
      const countedColour = ctx.contrast.readableWashText(appearance, rawCount)
      const accentsOf = [...new Set(ctx.contrast.ACCENT_MODES.flatMap((mode) => ctx.contrast.sectionAccents(appearance, mode)))]
      const countBackdrops = [appearance.surfaces.card, ...accentsOf.flatMap((accent) => [appearance.washes.sectionSoft, appearance.washes.sectionTint].map((alpha) => washed(accent, alpha, appearance.surfaces.card)))]

      checkWashes(appearance, measured.sectionWashes, layoutOf(appearance, graphicCases), 3, null, 'graphic wash')
      checkWashes(appearance, measured.washText, layoutOf(appearance, textCases), 4.5, countedColour, 'wash ink')
      expectEqual(countBackdrops.every((backdrop) => ratioOf(countedColour, backdrop) >= 4.5 - 0.02), true, `${appearance.id}: the count ${countedColour} reads at 4.5:1 on the card and under every accent's two washes`, problems)
      expectEqual(countedColour === rawCount ? countBackdrops.every((backdrop) => ratioOf(rawCount, backdrop) >= 4.5 - 0.02) : countBackdrops.some((backdrop) => ratioOf(rawCount, backdrop) < 4.5 + 0.02), true, `${appearance.id}: the status colour ${rawCount} is kept when it reads and changed only when it does not`, problems)

      // The text of the flyout's rows and of the Empires list under the pointer: each ink on the hover colour over the chrome.
      const hoverOver = colourLayer(appearance.focus.hover)
      const hovered = washed(hoverOver[0], hoverOver[1], appearance.surfaces.chrome)
      const hoveredInks = ['inks.body', 'inks.muted', 'inks.text', 'inks.textMuted', 'focus.primary']
      const hoveredRows = measured.rows.slice(-hoveredInks.length)

      expectEqual(hoveredRows.length, hoveredInks.length, `${appearance.id}: the inks measured on a hovered entry over the chrome`, problems)
      hoveredRows.forEach((row, index) => {
        const [inkColour, inkAlpha] = colourLayer(hoveredInks[index].split('.').reduce((value, key) => value[key], appearance))
        const drawn = washed(inkColour, inkAlpha, hovered)

        if (row.minimum !== 4.5 || channels(row.surface).some((value, index) => Math.abs(value - channels(hovered)[index]) > 2) || Math.abs(row.ratio - ratioOf(drawn, hovered)) > 0.02 * row.ratio) {
          problems.push(`${appearance.id}: ${row.label}: ${row.surface} at ${row.ratio.toFixed(3)}:1 (minimum ${row.minimum}), worked out ${hovered} and ${drawn} at ${ratioOf(drawn, hovered).toFixed(3)}:1`)
        }
      })

      // The text of a list entry under the overlay Vuetify draws in the colour of the entry's own text: a plain entry in the text ink (the pointer at Vuetify's hover overlay, focused or highlighted at the opacity the stylesheet holds), an active entry (the chosen one of a dropdown) in the focus colour under an overlay in that colour; at the hovered overlay in every state the app holds, and at Vuetify's strongest for a list the stylesheet leaves alone.
      const listCases = [
        ['inks.text', false, 'inks.text'],
        ['inks.text', false, 'inks.textMuted'],
        ['inks.text', true, 'inks.text'],
        ['inks.text', true, 'inks.textMuted'],
        ['focus.primary', true, 'focus.primary'],
        ['focus.primary', true, 'inks.textMuted'],
      ]
      const listTokenOf = (path) => tokenOf(appearance, path)
      const checkListText = (rows, heldOpacity, what) => {
        expectEqual(rows.length, listCases.length, `${appearance.id}: the list overlay and ink coverage (${what})`, problems)
        listCases.forEach(([overlayPath, held, inkPath], index) => {
          const row = rows[index]

          if (!row) {
            return
          }
          const opacity = held ? heldOpacity : vuetifyListOpacity(appearance.mode, ':hover')
          const [overlayColour, overlayAlpha] = colourLayer(listTokenOf(overlayPath))
          const under = washed(overlayColour, overlayAlpha * opacity, appearance.surfaces.card)
          const [inkColour, inkAlpha] = colourLayer(listTokenOf(inkPath))
          const drawn = washed(inkColour, inkAlpha, under)

          if (row.overlay !== listTokenOf(overlayPath) || row.foreground !== listTokenOf(inkPath) || row.surfacePath !== 'surfaces.card' || row.opacity !== opacity || row.minimum !== 4.5 || !Number.isFinite(row.ratio) || !channels(row.surface || '').every((value, at) => Math.abs(value - channels(under)[at]) <= 2) || Math.abs(row.ratio - ratioOf(drawn, under)) > 0.02 * row.ratio) {
            problems.push(`${appearance.id}: ${overlayPath} over the card, under ${inkPath} (${what}): the overlay ${row.overlay} at ${row.opacity} (wanted ${listTokenOf(overlayPath)} at ${opacity}), ink ${row.foreground} (wanted ${listTokenOf(inkPath)}), and ${row.surface} at ${row.ratio}:1 (minimum ${row.minimum}), worked out ${under} and ${drawn} at ${ratioOf(drawn, under).toFixed(3)}:1`)
          }
        })
      }
      const hoverOpacity = vuetifyListOpacity(appearance.mode, ':hover')

      checkListText(measured.listText, hoverOpacity, 'the app\'s lists')
      expectEqual(measured.listText.filter((row) => !row.pass).map(measurementKey), [], `${appearance.id}: the list entry text under its minimum`, problems)
      checkListText(measureAppearance(appearance, { listVeil: ctx.contrast.VUETIFY_LIST_STATES[appearance.mode].pressed }).listText, ctx.contrast.VUETIFY_LIST_STATES[appearance.mode].pressed, 'Vuetify\'s strongest overlay')

      // The bar of a chosen entry: the focus colour at 3:1 against the entry, both under the overlay of the entry (the text ink for a plain or hand-written entry, the focus colour for a dropdown's chosen option) at the held opacity, which lies over the bar and over the card behind it.
      const checkBar = (rows, heldOpacity, what) => {
        expectEqual(rows.length, 2, `${appearance.id}: the bars measured (${what})`, problems)
        rows.forEach((row, index) => {
          const [overlayColour, overlayAlpha] = colourLayer(listTokenOf(['inks.text', 'focus.primary'][index]))
          const under = washed(overlayColour, overlayAlpha * heldOpacity, appearance.surfaces.card)
          const bar = washed(overlayColour, overlayAlpha * heldOpacity, appearance.focus.primary)

          if (row.minimum !== 3 || channels(row.surface).some((value, at) => Math.abs(value - channels(under)[at]) > 2) || channels(row.foreground).some((value, at) => Math.abs(value - channels(bar)[at]) > 2) || Math.abs(row.ratio - ratioOf(bar, under)) > 0.02 * row.ratio) {
            problems.push(`${appearance.id}: ${row.label} (${what}): ${row.foreground} on ${row.surface} at ${row.ratio.toFixed(3)}:1 (minimum ${row.minimum}), worked out ${bar} on ${under} at ${ratioOf(bar, under).toFixed(3)}:1`)
          }
        })
      }
      const barRows = (options) => measureAppearance(appearance, options).graphics.slice(-2)

      checkBar(barRows(), hoverOpacity, 'the app\'s lists')
      expectEqual(barRows().filter((row) => !row.pass).map((row) => `${row.label} ${row.ratio.toFixed(2)}`), [], `${appearance.id}: the bars under their minimum`, problems)
      checkBar(barRows({ listVeil: ctx.contrast.VUETIFY_LIST_STATES[appearance.mode].pressed }), ctx.contrast.VUETIFY_LIST_STATES[appearance.mode].pressed, 'Vuetify\'s strongest overlay')
    })

    const dark = ctx.appearance.resolveAppearance('dark')
    const withResearch = (color) => ({ ...dark, sections: { ...dark.sections, accents: dark.sections.accents.map((accent, index) => (index === 5 ? color : accent)) } })
    const washesOf = (appearance, options) => inSlots(measureAppearance(appearance, options).sectionWashes, layoutOf(appearance, graphicCases))
    const singleWash = ({ layers }) => layers === soft || layers === tint
    const failuresOf = (entries) => entries.filter(({ row }) => !row.pass).map(({ row, layers }) => [row.mode, row.section, layers, row.surfacePath])

    // A green that reads on the bare surfaces and fails its own active wash over the card, and the plates drawn over it.
    const faint = withResearch('#008300')

    expectEqual(measureAppearance(faint).sections.filter((row) => row.color === '#008300').every((row) => row.pass), true, 'the accent reads at 3:1 on every bare surface', problems)
    expectEqual(failuresOf(washesOf(faint).filter(singleWash)), [['on', 5, soft, 'surfaces.card']], 'the wash that takes it under 3:1', problems)
    checkReport(ctx, faint, problems)

    // A green that reads on the bare surfaces and on each wash alone, and fails the plate drawn over the active entry, which is the hover wash over the active one: the finding is the plate's.
    const layered = withResearch('#008d00')
    const own = measureAppearance(layered)

    expectEqual(own.sections.filter((row) => row.color === '#008d00').every((row) => row.pass), true, 'the layered accent reads at 3:1 on every bare surface', problems)
    const layeredWashes = inSlots(own.sectionWashes, layoutOf(layered, graphicCases))

    expectEqual(layeredWashes.filter(singleWash).every(({ row }) => row.pass), true, 'the layered accent reads on each wash alone', problems)
    expectEqual(failuresOf(layeredWashes), [['on', 5, activePlate, 'surfaces.chrome'], ['on', 5, hoveredPlate, 'surfaces.chrome']], 'the plates that take it under 3:1', problems)
    checkReport(ctx, layered, problems)

    const faintNeutral = { ...dark, sections: { ...dark.sections, neutral: '#008300' } }

    expectEqual(washesOf(faintNeutral).some(({ row, layers }) => row.mode === 'off' && layers === soft && !row.pass), true, 'the neutral accent fails on its active wash', problems)
    checkReport(ctx, faintNeutral, problems)

    const strong = washesOf({ ...dark, washes: { ...dark.washes, sectionSoft: 0.6 } })
    const hoverRatios = (entries) => entries.filter(({ layers }) => layers === tint).map(({ row }) => row.ratio)

    expectEqual(strong.some(({ row, layers }) => !row.pass && layers === soft), true, 'a stronger active wash is measured', problems)
    expectEqual(hoverRatios(strong), hoverRatios(washesOf(dark)), 'the hover wash is measured at its own alpha', problems)

    const light = ctx.appearance.resolveAppearance('light')
    const listRows = (appearance, options) => washesOf(appearance, options).filter(({ layers }) => layers === listOverlay).map(({ row }) => row)

    expectEqual(listRows(dark).every((row) => row.pass), true, 'every accent reads under the overlay a list entry keeps in the app', problems)
    expectEqual(listRows(dark, { listVeil: 0.32 }).some((row) => !row.pass && row.mode === 'on' && row.section === 1), true, 'Vuetify\'s strongest overlay over the dark card takes the orange accent under 3:1', problems)

    const muddy = { ...light, inks: { ...light.inks, muted: '#6a6a6a' } }

    expectEqual(inSlots(measureAppearance(muddy).washText, layoutOf(muddy, textCases)).some(({ row, layers, ink }) => row.mode === 'on' && row.section === 6 && layers === soft && ink === 'inks.muted' && row.foreground === '#6a6a6a' && !row.pass), true, 'the secondary ink is unreadable on the active wash', problems)
    checkReport(ctx, muddy, problems)
    expectEqual(measureAppearance(light).washText.filter((row) => !row.pass).map(measurementKey), [], 'the Light secondary ink reads on every wash', problems)

    ;['light', 'dark'].forEach((mode) => {
      const states = ctx.contrast.VUETIFY_LIST_STATES[mode]

      expectEqual(states, { hover: vuetifyListOpacity(mode, ':hover'), focus: vuetifyListOpacity(mode, ':focus'), activated: vuetifyListOpacity(mode, '--active'), pressed: vuetifyListOpacity(mode, '--active:focus') }, `the overlay of a list entry on the ${mode} theme, as Vuetify's stylesheet draws it`, problems)
      expectEqual(vuetifyListOpacity(mode, '.v-list-item--highlighted'), states.pressed, `the ${mode} theme's highlighted entry takes the pressed overlay`, problems)
      expectEqual(ctx.contrast.LIST_VEIL[mode], states.hover, `the ${mode} theme's lists hold every state to the hovered overlay`, problems)
    })

    // At Vuetify's strongest overlay the text of the chosen entry of a dropdown falls under 4.5:1 on the dark theme (the focus colour under an overlay in itself), and at the app's own it does not.
    const darkStrongest = measureAppearance(dark, { listVeil: ctx.contrast.VUETIFY_LIST_STATES.dark.pressed }).listText

    expectEqual(darkStrongest.some((row) => !row.pass && row.overlay === dark.focus.primary && row.foreground === dark.focus.primary), true, 'dark: the chosen entry\'s text under Vuetify\'s strongest overlay is under 4.5:1', problems)
    expectEqual(measureAppearance(dark).listText.every((row) => row.pass), true, 'dark: the chosen entry\'s text reads under the app\'s overlay', problems)

    // The text of a list entry is in the report of a file: a chosen entry in a link colour that cannot be read on its overlay is a finding of the list.
    const dimmed = { ...dark, focus: { ...dark.focus, primary: '#3a4a7a' } }

    const failures = measureAppearance(dimmed)

    expectEqual(failures.listText.filter((row) => !row.pass).map(({ overlay, foreground }) => [overlay, foreground]), [[dimmed.focus.primary, dimmed.focus.primary]], 'the chosen entry has unreadable text', problems)
    expectEqual(failures.graphics.slice(-2).map((row) => row.pass), [false, false], 'neither bar has enough contrast', problems)
    checkReport(ctx, dimmed, problems)

    return verdict(problems)
  }],

  ['the colour of a section as text reads at 4.5:1 on every background text sits on, in every mode of every preset; a colour that already reads is kept, and one that does not keeps its hue', async (ctx) => {
    const problems = []
    const { sectionAccents, sectionTexts, sectionText } = ctx.contrast
    const { SECTIONS } = ctx.navigation

    presets(ctx).forEach((appearance) => {
      ctx.contrast.ACCENT_MODES.forEach((mode) => {
        const colors = sectionAccents(appearance, mode)
        const texts = sectionTexts(appearance, mode)

        expectEqual(texts.length, 9, `${appearance.id}: ${mode}: the text colours`, problems)

        texts.forEach((text, index) => {
          if (!readsAsText(ctx, appearance, text)) {
            problems.push(`${appearance.id}: ${mode}: section ${index} text ${text} (from ${colors[index]}) does not read at 4.5:1`)
          }

          if (readsAsText(ctx, appearance, colors[index]) && text !== colors[index]) {
            problems.push(`${appearance.id}: ${mode}: section ${index} reads as ${colors[index]} and was changed to ${text}`)
          }

          // The first mix that reads is the one drawn, so no nearer step of the 256 reads and none is skipped.
          expectEqual(text, firstReading(ctx, appearance, colors[index]), `${appearance.id}: ${mode}: section ${index} text from ${colors[index]}`, problems)
        })

        SECTIONS.forEach((section) => {
          expectEqual(sectionText(appearance, section, mode), texts[section.accent], `${appearance.id}: ${section.id} in ${mode}`, problems)
        })
      })

      expectEqual(new Set(sectionTexts(appearance, 'off')).size, 1, `${appearance.id}: the off text colours`, problems)
      expectEqual(sectionText(appearance, null, 'on'), sectionTexts(appearance, 'off')[0], `${appearance.id}: no section`, problems)
    })

    // The monochrome preset's text stays grey: the mix with a grey ink adds no hue.
    expectEqual(sectionTexts(ctx.appearance.resolveAppearance('t2d'), 'on').every((text) => text.slice(1, 3) === text.slice(3, 5) && text.slice(3, 5) === text.slice(5, 7)), true, 't2d: the text colours are greys', problems)

    return verdict(problems)
  }],

  ['the overlays of a tab that the text colour is measured under are the ones of Vuetify itself, and the built-in Dark and Light text reads over a hovered and a focused active tab in every mode', async (ctx) => {
    const problems = []
    const { parseColor, over, ratio, sectionTexts, VUETIFY_TAB_STATES } = ctx.contrast

    ;['light', 'dark'].forEach((mode) => {
      expectEqual(VUETIFY_TAB_STATES[mode], vuetifyStates(mode), `the tab overlays of the ${mode} theme`, problems)
    })

    ;['light', 'dark'].forEach((id) => {
      const appearance = ctx.appearance.resolveAppearance(id)
      const states = vuetifyStates(appearance.mode)

      ctx.contrast.ACCENT_MODES.forEach((mode) => {
        sectionTexts(appearance, mode).forEach((text, index) => {
          ;['background', 'card', 'chrome'].forEach((name) => {
            const surface = parseColor(appearance.surfaces[name])

            ;['activated', 'pressed'].forEach((state) => {
              const value = ratio(parseColor(text), over({ ...parseColor(text), a: states[state] }, surface))

              if (value < 4.5) {
                problems.push(`${id}: ${mode}: section ${index} text ${text} on the ${name} under the ${state} overlay is ${value.toFixed(2)}:1`)
              }
            })
          })
        })
      })
    })

    return verdict(problems)
  }],

  ['a file whose accent and neutral accent each read as text but whose restrained mix does not still gets text that reads, and the mix is the colour that is made readable', async (ctx) => {
    const problems = []
    const dark = ctx.appearance.resolveAppearance('dark')
    const accents = [...dark.sections.accents]

    accents[2] = '#ff00ff'

    const custom = { ...dark, sections: { neutral: '#878787', accents } }
    const { sectionAccents, sectionTexts, parseColor, ratio } = ctx.contrast
    const card = parseColor(custom.surfaces.card)
    const on = sectionAccents(custom, 'on')[2]
    const soft = sectionAccents(custom, 'restrained')[2]
    const off = sectionAccents(custom, 'off')[2]

    expectEqual([ratio(parseColor(on), card) >= 4.5, ratio(parseColor(off), card) >= 4.5, ratio(parseColor(soft), card) < 4.5], [true, true, true], 'the raw colours: both ends read on the card and the mix does not', problems)

    ctx.contrast.ACCENT_MODES.forEach((mode) => {
      const text = sectionTexts(custom, mode)[2]

      expectEqual(readsAsText(ctx, custom, text), true, `${mode}: the text colour ${text}`, problems)
    })

    expectEqual(sectionTexts(custom, 'restrained')[2] !== soft, true, 'the restrained text colour is not the raw mix', problems)

    // A file with no section washes and a transparent hover wash is still drawn with Vuetify's overlay on an active tab: the text colour does not lean on a wash the file left out.
    const bare = { ...custom, washes: { ...custom.washes, sectionSoft: 0, sectionTint: 0 }, focus: { ...custom.focus, hover: 'rgba(0, 0, 0, 0)' } }

    ctx.contrast.ACCENT_MODES.forEach((mode) => {
      const text = sectionTexts(bare, mode)[2]

      expectEqual([readsAsText(ctx, bare, text), text === firstReading(ctx, bare, sectionAccents(bare, mode)[2])], [true, true], `${mode} without washes: the text colour ${text}`, problems)
    })

    // A table row can carry a strong wash of its own in a file; the text of a figure in it must read on it too.
    const washy = { ...bare, rows: { ...bare.rows, selected: 'rgba(230, 120, 230, 0.5)' } }

    ctx.contrast.ACCENT_MODES.forEach((mode) => {
      const text = sectionTexts(washy, mode)[2]

      expectEqual([readsAsText(ctx, washy, text), text === firstReading(ctx, washy, sectionAccents(washy, mode)[2])], [true, true], `${mode} over a strong row wash: the text colour ${text}`, problems)
    })

    const states = vuetifyStates('dark')
    const tab = (color, share) => ratio(parseColor(color), ctx.contrast.over({ ...parseColor(color), a: share }, card))

    expectEqual([tab(soft, states.activated) < 4.5, tab(sectionTexts(bare, 'restrained')[2], states.activated) >= 4.5, tab(sectionTexts(bare, 'restrained')[2], states.pressed) >= 4.5], [true, true, true], 'the raw mix fails over a hovered tab, the text colour reads over a hovered and a focused one', problems)
    expectEqual(ctx.contrast.measureAppearance(custom).sectionText.filter((row) => !row.pass).map(measurementKey), [], 'the measured accent text passes', problems)
    checkReport(ctx, custom, problems)

    const exported = ctx.appearance.exportAppearanceFile('dark', 1000)

    exported.roles.sections = { neutral: '#878787', accents }

    const read = parseFile(ctx, exported)

    expectEqual(read.ok, true, 'the file is read', problems)

    if (read.ok) {
      expectEqual(read.roles.sections, { neutral: '#878787', accents }, 'the accents of the file', problems)
    }

    return verdict(problems)
  }],
]

const APPEARANCE = 'appearance.js'
const CONTRAST = 'appearance-contrast.js'
const FILE = 'appearance-file.js'

const MUTATIONS = [
  ['a section colour read from the chart palette', { file: CONTRAST, from: '(section ? sectionAccents(appearance, mode)[section.accent] :', to: '(section ? appearance.charts.categorical[section.accent] :' }],
  ['the accents of every mode read from the chart palette', { file: CONTRAST, from: 'const { accents, neutral } = appearance.sections', to: 'const { neutral } = appearance.sections\n  const accents = appearance.charts.categorical' }],
  ['accents that are a copy of the chart colours of the preset', { file: APPEARANCE, from: 'sections: { ...preset.sections, accents: [...preset.sections.accents] }', to: 'sections: { ...preset.sections, accents: [...preset.charts.categorical] }' }],
  ['the restrained mode that is the on mode', { file: CONTRAST, from: 'const RESTRAINT = 0.5', to: 'const RESTRAINT = 0' }],
  ['the restrained mode that is the neutral accent', { file: CONTRAST, from: 'const RESTRAINT = 0.5', to: 'const RESTRAINT = 1' }],
  ['the restrained mode that is the off mode', { file: CONTRAST, from: "  if (mode === 'restrained') {\n    if (!restrained.has(appearance)) {", to: "  if (mode === 'restrained') {\n    return accents.map(() => neutral)\n    if (!restrained.has(appearance)) {" }],
  ['the off mode that keeps the accents', { file: CONTRAST, from: "  if (mode === 'off') {\n    return accents.map(() => neutral)", to: "  if (mode === 'off') {\n    return accents" }],
  ['a place without a section that takes the first accent', { file: CONTRAST, from: ': appearance.sections.neutral)', to: ': sectionAccents(appearance, mode)[0])' }],
  ['a default mode that is restrained', { file: CONTRAST, from: "export const DEFAULT_ACCENT_MODE = 'on'", to: "export const DEFAULT_ACCENT_MODE = 'restrained'" }],
  ['the mode drawn before it is written', { file: APPEARANCE, from: '  config.set(ACCENTS_KEY, mode)\n  state.accents = mode', to: '  state.accents = mode\n  config.set(ACCENTS_KEY, mode)' }],
  ['the mode drawn but not written', { file: APPEARANCE, from: '  config.set(ACCENTS_KEY, mode)\n  state.accents = mode', to: '  state.accents = mode' }],
  ['the mode written but not drawn', { file: APPEARANCE, from: '  config.set(ACCENTS_KEY, mode)\n  state.accents = mode', to: '  config.set(ACCENTS_KEY, mode)' }],
  ['an unknown mode accepted', { file: APPEARANCE, from: '  if (!ACCENT_MODES.includes(mode)) {\n    return false\n  }\n\n  config.set(ACCENTS_KEY, mode)', to: '  config.set(ACCENTS_KEY, mode)' }],
  ['a stored mode not adopted', { file: APPEARANCE, from: 'state.accents = ACCENT_MODES.includes(accents) ? accents : DEFAULT_ACCENT_MODE', to: 'state.accents = DEFAULT_ACCENT_MODE' }],
  ['an invalid stored mode adopted', { file: APPEARANCE, from: 'state.accents = ACCENT_MODES.includes(accents) ? accents : DEFAULT_ACCENT_MODE', to: 'state.accents = accents || DEFAULT_ACCENT_MODE' }],
  ['the mode not among the settings a reset keeps', { file: APPEARANCE, from: 'FONT_KEY, POLICY_KEY, ACCENTS_KEY]', to: 'FONT_KEY, POLICY_KEY]' }],
  ['a mode that is dropped by a named appearance', { file: APPEARANCE, from: 'export const applyPreset = (config, id) => {', to: 'export const applyPreset = (config, id) => {\n  state.accents = DEFAULT_ACCENT_MODE' }],
  ['the preferences without the mode', { file: 'preferences.js', from: "  if (accents) {\n    add('appearance', 'app', accents.key,", to: "  if (false) {\n    add('appearance', 'app', accents.key," }],
  ['any mode imported', { file: 'preferences.js', from: "typeof value === 'string' && accents.values.includes(value) ? { ok: true, value }", to: "typeof value === 'string' ? { ok: true, value }" }],
  ['the mode treated as a view by the preferences', { file: 'preferences.js', from: ' && !(accents && key === accents.key)', to: '' }],
  ['the accents role missing from the file', { file: FILE, from: "sections: { neutral: 'hex', accents: 'list' }", to: "sections: { neutral: 'hex' }" }],
  ['the accents of a file read as chart colours', { file: FILE, from: "sections: { neutral: 'hex', accents: 'list' }", to: "sections: { neutral: 'hex', accents: 'hex' }" }],
  ['a repeated accent accepted', { file: FILE, from: '} else if (seen.has(color.toLowerCase())) {', to: '} else if (false) {' }],
  ['the accents left out of the contrast measurement', { file: CONTRAST, from: 'guard(measured.sections,', to: 'guard([],' }],
  ['the accents left out of the contrast report', { file: FILE, from: '    ...measured.sections.map((row) =>', to: '    ...[].map((row) =>' }],
  ['the washes of the accents left out of the contrast measurement', { file: CONTRAST, from: 'guard(measured.sectionWashes,', to: 'guard([],' }],
  ['the washes of the accents left out of the contrast report', { file: FILE, from: '    ...measured.sectionWashes.map((row) =>', to: '    ...[].map((row) =>' }],
  ['the hover wash of an accent measured at the active alpha', { file: CONTRAST, from: "['washes.sectionTint'], SURFACES]", to: "['washes.sectionSoft'], SURFACES]" }],
  ['the washes of the accents measured as no wash', { file: CONTRAST, from: 'a: at(appearance, path) }', to: 'a: 0 }' }],
  ['the washes of the accents measured over the page only', { file: CONTRAST, from: 'over(layerOf(path, color), below), resolve(surface))', to: 'over(layerOf(path, color), below), resolve(\'surfaces.background\'))' }],
  ['the icon plates left out of the measurement of the washes', { file: CONTRAST, from: /^ {2}\['[^'\n]+', \['washes\.sectionSoft', 'washes\.sectionTint'\], \['surfaces\.chrome'\]\],\n {2}\['[^'\n]+', \['focus\.hover', 'washes\.sectionTint'\], \['surfaces\.chrome', 'surfaces\.card'\]\],\n/m, to: '' }],
  ['the icon plate over the active entry measured without the active wash it is drawn over', { file: CONTRAST, from: "['washes.sectionSoft', 'washes.sectionTint'], ['surfaces.chrome']]", to: "['washes.sectionTint'], ['surfaces.chrome']]" }],
  ['the icon plate over a hovered row measured without the hover colour', { file: CONTRAST, from: "['focus.hover', 'washes.sectionTint']", to: "['washes.sectionTint']" }],
  ['the hovered table row left out of the measurement of the washes', { file: CONTRAST, from: /^ {2}\['[^'\n]+', \['focus\.hover'\], \['surfaces\.card'\]\],\n/m, to: '' }],
  ['the hovered table row measured without the hover colour', { file: CONTRAST, from: "['focus.hover'], ['surfaces.card']]", to: "[], ['surfaces.card']]" }],
  ['the list entry left out of the measurement of the washes', { file: CONTRAST, from: /^ {2}\['[^'\n]+', \[LIST_VEIL_LAYER\], \['surfaces\.card'\]\],\n/m, to: '' }],
  ['the list entry measured on the page and not on the card', { file: CONTRAST, from: "[LIST_VEIL_LAYER], ['surfaces.card']]", to: "[LIST_VEIL_LAYER], ['surfaces.background']]" }],
  ['the list overlay measured at Vuetify\'s strongest', { file: CONTRAST, from: 'listVeil === null ? LIST_VEIL[appearance.mode] : listVeil', to: 'VUETIFY_LIST_STATES[appearance.mode].pressed' }],
  ['the list overlay measured as no overlay', { file: CONTRAST, from: 'return { ...ink, a: ink.a * veil }', to: 'return { ...ink, a: 0 }' }],
  ['the list overlay of the light theme stated wrongly', { file: CONTRAST, from: 'light: { hover: 0.04, focus: 0.12, activated: 0.12, pressed: 0.16 }', to: 'light: { hover: 0.05, focus: 0.12, activated: 0.12, pressed: 0.16 }' }],
  ['the text on the washes left out of the contrast measurement', { file: CONTRAST, from: 'guard(measured.washText,', to: 'guard([],' }],
  ['the text on the washes left out of the contrast report', { file: FILE, from: '    ...measured.washText.map((row) =>', to: '    ...[].map((row) =>' }],
  ['the secondary ink left out of the text measured on the active wash', { file: CONTRAST, from: "['washes.sectionSoft'], SURFACES, ['inks.body', 'inks.muted', 'inks.text', 'inks.textMuted']]", to: "['washes.sectionSoft'], SURFACES, ['inks.body', 'inks.text', 'inks.textMuted']]" }],
  ['the wash over a wash measured as a single wash', { file: CONTRAST, from: "['washes.sectionSoft', 'washes.sectionSoft']", to: "['washes.sectionSoft']" }],
  ['the icon plate over a hovered row measured over the page', { file: CONTRAST, from: "['surfaces.chrome', 'surfaces.card']]", to: "['surfaces.background']]" }],
  ['the colour that fails left out of a finding', { file: FILE, from: 'foreground: foreground ?? color', to: 'foreground' }],
  ['a preset accent that reads on the bare surfaces and not on its own active wash', { file: APPEARANCE, from: "sections: { neutral: '#90a4ae', accents: ['#3987e5', '#d95f26', '#199e70', '#c98500', '#d75994', '#009c00',", to: "sections: { neutral: '#90a4ae', accents: ['#3987e5', '#d95f26', '#199e70', '#c98500', '#d75994', '#008300'," }],
  ['a preset accent that reads on each wash alone and not on the two layered', { file: APPEARANCE, from: "sections: { neutral: '#90a4ae', accents: ['#3987e5', '#d95f26', '#199e70', '#c98500', '#d75994', '#009c00',", to: "sections: { neutral: '#90a4ae', accents: ['#3987e5', '#d95f26', '#199e70', '#c98500', '#d75994', '#008d00'," }],
  ['two sections sharing an accent', { file: 'navigation.js', from: "icon: 'mdi-pencil-ruler', accent: 8 }", to: "icon: 'mdi-pencil-ruler', accent: 0 }" }],
  ['two sections sharing an icon', { file: 'navigation.js', from: "icon: 'mdi-pencil-ruler', accent: 8 }", to: "icon: 'mdi-flask-outline', accent: 8 }" }],
  ['the text colour of a section left as the colour in force', { file: CONTRAST, from: 'read.set(color, readableSectionText(appearance, color))', to: 'read.set(color, color)' }],
  ['the text colour of every mode worked out from the on accents', { file: CONTRAST, from: 'kept[mode] = sectionAccents(appearance, mode).map((color) => {', to: "kept[mode] = sectionAccents(appearance, 'on').map((color) => {" }],
  ['the text colour worked out against plain surfaces only', { file: CONTRAST, from: /\(\{ surfacePath, surface, hovered, activated, pressed \}\) => take\('[^'\n]+', surfacePath, surface\)[^\n]*?a: pressed \}, surface\)\)/, to: "({ surfacePath, surface }) => take('plain', surfacePath, surface)" }],
  ['the text colour worked out against a plain card only', { file: CONTRAST, from: 'const surfaces = SURFACES.map((surfacePath) => {', to: "const surfaces = ['surfaces.card'].map((surfacePath) => {" }],
  ['the text colour nudged toward the card instead of the body ink', { file: CONTRAST, from: "const ink = over(parseColor(appearance.inks.body), solid(appearance, 'surfaces.card'))", to: "const ink = solid(appearance, 'surfaces.card')" }],
  ['the text colour of a section that is the body ink and no nearer mix', { file: CONTRAST, from: 'return hex(candidate)\n    }\n  }\n\n  return hex(ink)', to: 'return hex(ink)\n    }\n  }\n\n  return hex(ink)' }],
  ['the text colour of a section that skips the first mixes', { file: CONTRAST, from: 'for (let step = 1; step <= MIX_STEPS; step++) {', to: 'for (let step = 8; step <= MIX_STEPS; step += 8) {' }],
  ['the overlay measured lower than the drawn one', { file: CONTRAST, from: 'dark: { activated: 0.24, pressed: 0.32 } }', to: 'dark: { activated: 0.12, pressed: 0.32 } }' }],
  ['the overlay of a hovered tab measured at the light theme in the dark one', { file: CONTRAST, from: 'const states = VUETIFY_TAB_STATES[appearance.mode]', to: 'const states = VUETIFY_TAB_STATES.light' }],
  ['the focused state of a tab left out', { file: CONTRAST, from: / && take\('[^'\n]+', surfacePath, over\(\{ \.\.\.text, a: pressed \}, surface\)\)/, to: '' }],
  ['the overlay of a focused tab taken from the wash of a section', { file: CONTRAST, from: 'pressed: states.pressed', to: 'pressed: appearance.washes.sectionSoft' }],
  ['the rows of a table left out of the backdrops', { file: CONTRAST, from: ' && rows.every(({ state, surfacePath, background }) => take(state, surfacePath, background))', to: '' }],
  ['the text measured at the graphic minimum', { file: CONTRAST, from: 'surface: hex(background), surfacePath, minimum: TEXT }, () => ratio(parseColor(color), background))', to: 'surface: hex(background), surfacePath, minimum: GRAPHIC }, () => ratio(parseColor(color), background))' }],
  ['the text of the sections left out of the contrast measurement', { file: CONTRAST, from: 'guard(measured.sectionText,', to: 'guard([],' }],
  ['the text of the sections left out of the contrast report', { file: FILE, from: '    ...measured.sectionText.map((row) =>', to: '    ...[].map((row) =>' }],
  ['a hover wash as strong as the active one', { file: APPEARANCE, from: 'washes: { ...preset.washes }', to: 'washes: { ...preset.washes, sectionTint: preset.washes.sectionSoft }' }],
  ['the count of the research fields drawn in the status colour itself', { file: CONTRAST, from: 'kept.set(color, readableMix(appearance, color, (candidate) => backdrops.every((background) => ratio(candidate, background) >= TEXT)))', to: 'kept.set(color, color)' }],
  ['the count of the research fields made readable on the card alone', { file: CONTRAST, from: 'const backdrops = washBackdrops(appearance)', to: "const backdrops = [solid(appearance, 'surfaces.card')]" }],
  ['the count of the research fields left out of the text measured on the washes', { file: CONTRAST, from: /^ {2}\['[^'\n]+', \['washes\.sectionSoft'\], \['surfaces\.card'\], \[STATUS_TEXT\]\],\n {2}\['[^'\n]+', \['washes\.sectionTint'\], \['surfaces\.card'\], \[STATUS_TEXT\]\],\n/m, to: '' }],
  ['the live line of the flyout left out of the text measured on the washes', { file: CONTRAST, from: /^ {2}\['[^'\n]+', \['washes\.sectionSoft'\], \['surfaces\.chrome'\], \['inks\.body@0\.8'\]\],\n/m, to: '' }],
  ['the text of a hovered entry over the chrome left out of the measurement', { file: CONTRAST, from: 'HOVERED_ENTRY_TEXT.forEach((path) => {', to: ';[].forEach((path) => {' }],
  ['the text of a list entry left out of the contrast measurement', { file: CONTRAST, from: 'guard(measured.listText,', to: 'guard([],' }],
  ['the text of a list entry left out of the contrast report', { file: FILE, from: '    ...measured.listText.map((row) =>', to: '    ...[].map((row) =>' }],
  ['the held overlay of a list entry measured as the hovered one', { file: CONTRAST, from: "const opacity = overlay === 'hover' ? LIST_VEIL[appearance.mode] : veil", to: 'const opacity = LIST_VEIL[appearance.mode]' }],
  ['the bar of a chosen list entry left out of the contrast measurement', { file: CONTRAST, from: 'LIST_BAR_OVERLAYS.forEach(([name, overlayPath]) => {', to: ';[].forEach(([name, overlayPath]) => {' }],
  ['the bar of a chosen list entry measured under Vuetify\'s strongest overlay', { file: CONTRAST, from: 'const layer = { ...color, a: color.a * veil }', to: 'const layer = { ...color, a: color.a * VUETIFY_LIST_STATES[appearance.mode].pressed }' }],
  ['the bar of a chosen list entry measured against the page and not the card', { file: CONTRAST, from: "under = over(layer, resolve('surfaces.card'))", to: "under = over(layer, resolve('surfaces.background'))" }],
  ['the graphics left out of the contrast report', { file: FILE, from: '    ...measured.graphics,\n', to: '' }],
]

// The utilities as the checks load them with the fault planted: the text of the one module that changes, by name, and the others read from the folder.
const plantedSources = ({ file, from, to }) => ({ [file.replace(/\.js$/, '')]: plantedPatch(file, fs.readFileSync(path.join(utilitiesDirectory, file), 'utf8'), from, to) })

const runChecks = async (sources, first) => {
  const results = []
  let modules = first

  for (const [name, check] of CHECKS) {
    try {
      results.push([name, await check(modules ?? await load(sources))])
    } catch (error) {
      results.push([name, `threw: ${error.message}`])
    }

    modules = undefined
  }

  return results
}

// A planted fault is judged only when it applies exactly once, the source it leaves parses and the modules it leaves still load: a fault that breaks the syntax of a module (one the checks load or not) or whose anchor matches nothing makes the checks throw, and a thrown check counts as failed, so such a fault would be reported as caught without any check having looked at what it was meant to plant. It is reported as invalid instead, and fails the run.
const judge = async (fault) => {
  try {
    let sources
    let modules

    try {
      sources = plantedSources(fault)
      modules = await load(sources)
    } catch (error) {
      return { invalid: error.message }
    }

    return { failed: (await runChecks(sources, modules)).map(([, result], index) => [index + 1, result]).filter(([, result]) => result !== true).map(([index]) => index) }
  } catch (error) {
    return { error: error.message }
  }
}

// Faults the runner must report as invalid, and not as caught (the self-test of `judge`): a module that does not parse, a module outside the ones the checks load that does not parse, and an anchor that matches nothing.
const INVALID = [
  ['a module that does not parse', { file: APPEARANCE, from: 'export const PRESETS = {', to: 'export const PRESETS = ] {' }],
  ['a module that the checks do not load and that does not parse', { file: 'map-borders.js', from: 'context.font = type.font(NAME_SIZE)', to: 'context.font = ] type.font(NAME_SIZE)' }],
  ['an anchor that matches nothing', { file: APPEARANCE, from: 'export const PRESETS = {{{', to: 'export const PRESETS = {' }],
]

// Every fault is judged in a process of its own, because each fresh copy of the modules stays in memory and the many copies of a whole run exhaust the heap of one process; up to four processes run side by side.
const FAULTS = [...MUTATIONS, ...INVALID].map(([, fault]) => fault)

const judgeApart = async (index) => {
  try {
    return lastJson(await runChild(__filename, ['--fault', String(index)]))
  } catch (error) {
    return { error: error.message }
  }
}

const run = async () => {
  let failures = 0
  let checks = 0
  const tally = (ok) => {
    checks++

    if (!ok) {
      failures++
    }
  }

  console.log('Section accents')

  const verdicts = mutating() ? inParallel([...FAULTS.keys()], judgeApart, 4) : null

  for (const [name, result] of await runChecks()) {
    tally(result === true)
    console.log(`${result === true ? 'PASS' : 'FAIL'}  ${name}${result === true ? '' : `  [${typeof result === 'string' ? result : 'false'}]`}`)
  }

  if (verdicts) {
    console.log('\nMutations: each must fail at least one check, and the checks it fails are listed by number')

    const judged = await verdicts

    for (const [index, [label]] of MUTATIONS.entries()) {
      const { failed, invalid, error } = judged[index]

      if (invalid !== undefined) {
        tally(false)
        console.log(`FAIL  invalid mutant: ${label}  [${invalid}]`)
      } else if (error !== undefined) {
        tally(false)
        console.log(`FAIL  mutation caught: ${label}  [${error}]`)
      } else {
        tally(failed.length > 0)
        console.log(`${failed.length ? 'PASS' : 'FAIL'}  mutation caught: ${label}  [${failed.length ? `fails check ${failed.join(', ')}` : 'every check still passes'}]`)
      }
    }

    for (const [index, [label]] of INVALID.entries()) {
      const unparsable = judged[MUTATIONS.length + index]

      tally(unparsable.invalid !== undefined)
      console.log(`${unparsable.invalid !== undefined ? 'PASS' : 'FAIL'}  runner: ${label} is reported as an invalid mutant and not as caught${unparsable.invalid !== undefined ? '' : `  [${JSON.stringify(unparsable)}]`}`)
    }
  }

  console.log(`\n${checks - failures} of ${checks} checks passed`)
  process.exit(failures ? 1 : 0)
}

if (process.argv[2] === '--fault') {
  judge(FAULTS[Number(process.argv[3])]).then((verdict) => console.log(JSON.stringify(verdict)))
} else {
  run().catch((error) => {
    console.error(error)
    process.exit(2)
  })
}
