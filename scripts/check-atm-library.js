// Chromium supplies the same XML parser and serializer as the editor. Serve just the modules, without opening the app, a save or a settings file.
const { chromium } = require('playwright')
const { listAppearances, exportAppearanceFile } = require('../src/renderer/utilities/appearance')
const assert = require('./lib/bounded-assert')

const run = async () => {
  const root = 'src/renderer/utilities/atm'
  const bundle = await Bun.build({ entrypoints: [`${root}/library.js`, `${root}/config.js`], target: 'browser', define: { 'process.env.NODE_ENV': '"production"' } })
  const modules = new Map()
  for (const output of bundle.outputs) modules.set(output.path.split(/[\\/]/).pop(), await output.text())
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.route('https://theme.test/**', (route) => {
      const file = new URL(route.request().url()).pathname.slice(1)
      return file ? route.fulfill({ contentType: 'text/javascript', body: modules.get(file) }) : route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
    })
    await page.goto('https://theme.test/')
    const checks = await page.evaluate(async ({ appearances, light }) => {
      const { appearanceFromTheme, copyAuroraColours, themeFromAppearance, LIBRARY_KEY, readLibrary, saveTheme, removeTheme } = await import(`${location.origin}/library.js`)
      const { configBytes, parseConfig } = await import(`${location.origin}/config.js`)
      const checks = []
      const check = (name, value, expected) => checks.push([name, value, expected])
      for (const appearance of appearances) {
        const { colors } = themeFromAppearance(appearance)
        check(`Preset ${appearance.id} seeds page, primary text, hostile contacts and orbit markers`, [colors.Background, colors.StandardTextColour, colors.HostileColour, colors.TacMapOrbitColour], [appearance.surfaces.background, appearance.inks.body, appearance.contacts.hostile, appearance.space.bodyOrbit].map((c) => c.toLowerCase()))
      }
      const xml = '<AuroraConfig><!--keep--><Colours><Background R="0" G="0" B="0"/><StandardTextColour R="221" G="238" B="255"/><TacMapOrbitColour R="255" G="0" B="0" A="128"/><NewColour R="4" G="5" B="6"/><TextHighlightColour R="1" G="2" B="3"/></Colours><MapDisplay><FontFamily>Verdana</FontFamily></MapDisplay><EventLog><MinimumSaveDays>6</MinimumSaveDays></EventLog><Extension id="7"/></AuroraConfig>'
      const { theme } = parseConfig(configBytes(xml))
      const initial = appearanceFromTheme(theme)
      check('Loaded XML supplies dark mode, comparable font, both inks and 128/255 red over black', [initial.mode, initial.font.family, initial.roles.inks.body, initial.roles.inks.text, initial.roles.space.bodyOrbit], ['dark', 'Verdana', '#ddeeff', '#ddeeff', '#800000'])
      const custom = structuredClone(light)
      custom.font.family = 'Verdana'
      custom.roles.inks.body = '#112233'
      custom.roles.inks.text = 'rgba(20, 32, 45, 0.75)'
      custom.roles.focus.primary = '#995577'
      custom.roles.washes.sectionSoft = 0.21
      const seed = themeFromAppearance(custom)
      check('An appearance file supplies its primary ink and supported family but not the native-only highlight', [seed.colors.StandardTextColour, seed.font, seed.colors.TextHighlightColour], ['#112233', 'Verdana', '#00e6e6'])
      const blue = { ...theme, colors: { ...theme.colors, Background: '#0000ff' } }
      const copy = copyAuroraColours({ ...blue, font: 'Roboto' }, custom)
      check('Explicit copy replaces both ink aliases and both backgrounds and composites the orbit', [copy.roles.inks.body, copy.roles.inks.text, copy.roles.surfaces.background, copy.roles.space.background, copy.roles.space.bodyOrbit], ['#ddeeff', '#ddeeff', '#0000ff', '#0000ff', '#80007f'])
      check('Copy ignores unmapped XML and keeps app colours, lists, metadata and typeface', [copy.roles.focus.primary, copy.roles.washes.sectionSoft, copy.roles.charts, copy.mode, copy.base, copy.font.family, copy.provenance, custom.roles.inks.body], ['#995577', 0.21, light.roles.charts, 'light', light.base, 'Verdana', light.provenance, '#112233'])
      const white = { ...theme, font: 'Roboto', colors: { ...theme.colors, Background: '#ffffff', StandardTextColour: '#000000' } }
      check('A new native projection infers the light mode', appearanceFromTheme(white).mode, 'light')
      check('Native import reads the map typeface', appearanceFromTheme(white).font.family, 'Roboto')

      let store = { appearance: 'light', unrelated: 5 }
      let writes = 0
      const config = {
        get: (key) => store[key],
        update(change) {
          store = structuredClone(change(store))
          writes++
        },
      }
      const refused = (name, action) => {
        const before = JSON.stringify(store)
        const count = writes
        let failed = false
        try {
          action()
        } catch (error) {
          failed = error instanceof Error
        }
        check(name, [failed, writes === count, before === JSON.stringify(store)], [true, true, true])
      }
      check('No write on first load', [readLibrary(config), writes], [[], 0])
      const input = { name: 'Night', document: custom, theme, xml }
      const first = saveTheme(config, input)
      const [loaded] = readLibrary(config)
      check('Reload keeps independent app and native edits under one identity', [loaded.id.startsWith('saved:'), loaded.id === first.id, loaded.name, loaded.document.name, loaded.document.roles.inks.body, loaded.theme.colors.StandardTextColour, loaded.theme.days, writes], [true, true, 'Night', 'Night', '#112233', '#ddeeff', 6, 1])
      check('Snapshots protect nested role lists and native colours', [Object.isFrozen(loaded.document.roles.charts.categorical), Object.isFrozen(first.theme.colors)], [true, true])
      for (const name of [' night ', 'Aurora defaults', light.name, '  ', 'a'.repeat(61)]) refused(`Refuse duplicate, reserved or invalid name ${JSON.stringify(name)}`, () => saveTheme(config, { ...input, name }))
      refused('Refuse deletion of a built-in', () => removeTheme(config, light))
      refused('Refuse overwriting a built-in', () => saveTheme(config, input, light))
      refused('Refuse malformed XML', () => saveTheme(config, { ...input, name: 'Extra', xml: '<NotAurora/>' }))
      refused('Refuse malformed roles', () => saveTheme(config, { ...input, name: 'Extra', document: { ...custom, roles: { unknown: {} } } }))
      const duplicate = saveTheme(config, { ...loaded, name: 'Other' })
      const revised = saveTheme(config, { ...loaded, name: 'Midnight', theme: blue }, loaded)
      check('Renaming preserves id, XML extensions and comments; duplicate remains independent', [revised.id === first.id, revised.id !== duplicate.id, revised.xml.includes('<!--keep-->'), revised.xml.includes('<Extension id="7"'), ...readLibrary(config).map((item) => item.theme.colors.Background)], [true, true, true, true, '#0000ff', '#000000'])
      const [edited, original] = readLibrary(config)
      check('Saving a native edit does not resynchronise app roles or alter the duplicate', [edited.document.roles, original.document.roles, edited.theme.colors.NewColour, original.theme.colors.TacMapOrbitColour], [custom.roles, custom.roles, '#040506', '#ff000080'])
      const recoloured = saveTheme(config, { ...edited, document: copy }, edited)
      check('Saving the explicit copy leaves the native settings, extension and orbit alpha intact', [recoloured.theme, recoloured.document.roles.inks.body, recoloured.document.roles.space.bodyOrbit], [blue, '#ddeeff', '#80007f'])
      refused('Refuse stale overwrite', () => saveTheme(config, input, first))
      refused('Refuse stale deletion', () => removeTheme(config, loaded))
      refused('Refuse conflicting rename', () => saveTheme(config, { ...input, name: 'other' }, recoloured))
      removeTheme(config, recoloured)
      refused('Deleted record cannot be recreated from a stale edit', () => saveTheme(config, input, recoloured))
      check('Only the duplicate remains; selection and unrelated settings survive', [readLibrary(config).map((record) => record.name), store.appearance, store.unrelated], [['Other'], 'light', 5])
      const [entry] = store[LIBRARY_KEY]
      for (const entries of [[{ ...entry, id: 'light' }], [entry, entry], [{ ...entry, xml: '<broken>' }], null]) {
        store[LIBRARY_KEY] = entries
        refused('Do not silently load damaged records', () => readLibrary(config))
        refused('Do not replace a damaged library', () => saveTheme(config, input))
        refused('Do not delete from a damaged library', () => removeTheme(config, duplicate))
      }
      return checks
    }, { appearances: listAppearances(), light: exportAppearanceFile('light', 0) })
    let passed = 0
    for (const [name, value, expected] of checks) {
      assert.deepEqual(value, expected, name)
      passed++
    }
    console.log(`${passed} of ${checks.length} checks passed`)
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
