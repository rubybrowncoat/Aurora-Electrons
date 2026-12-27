// Chromium supplies the same XML parser and serializer as the editor. Serve just the modules, without opening the app, a save or a settings file.
const { chromium } = require('playwright')
const { listAppearances, exportAppearanceFile } = require('../src/renderer/utilities/appearance')
const assert = require('./lib/bounded-assert')

const run = async () => {
  const root = 'src/renderer/utilities/atm'
  const bundle = await Bun.build({ entrypoints: [`${root}/library.js`, `${root}/config.js`, `${root}/portable.js`], target: 'browser', define: { 'process.env.NODE_ENV': '"production"' } })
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
    const checks = await page.evaluate(async ({ appearances, light, presets }) => {
      const { externalArtwork, workingSections } = await import(`${location.origin}/portable.js`)
      const { appearanceFromTheme, availableThemeName, copyAuroraColours, exportPortableTheme, readPortableTheme, themeFromAppearance, LIBRARY_KEY, readLibrary, saveTheme, removeTheme } = await import(`${location.origin}/library.js`)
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
      const events = '1,-16777216,-1\r\n99999,-1,-16777216\r\n'
      const medals = 'Star,First sortie,ST,7,Y,star.png,4\r\nCross,Second sortie,CR,9,N,other.bmp,9\r\n'
      const ribbons = [{ file: 'Star.png', seed: '5H04J08NA25ZG.120.01' }]
      const salvage = 'Golden Grapple,Salvage 250000 tons (Commercial / 10),GGR,2022,N,20.png,52\r\n'
      check('Division in a bundled salvage condition is not a filesystem path', readPortableTheme(exportPortableTheme({ ...input, extras: { medals: salvage } }).text).extras.medals, salvage)
      const sources = { events: 'working', medals: 'working', ribbons: 'saved' }
      let finish
      const loading = new Promise((resolve) => { finish = resolve })
      const tool = (id) => id === 'events' ? { portableEvents: () => loading } : { portableMedals: () => ({ medals, ribbons }) }
      const reading = workingSections(sources, tool, () => true)
      sources.ribbons = 'working'
      finish(events)
      check('Working export awaits the initial CSV and keeps the original section selection', await reading, { events, medals })
      let current = true
      const opened = []
      const interrupted = await workingSections(sources, (id) => {
        opened.push(id)
        return { portableEvents: async () => { current = false; return events } }
      }, () => current)
      check('Closing during an event read prevents a partial export and any subsequent tool mount', [interrupted, opened], [undefined, ['events']])
      const failure = new Error('Working file unavailable')
      const blocked = await workingSections(sources, () => ({ portableEvents: () => Promise.reject(failure) }), () => true).catch((error) => error)
      check('An unavailable working palette aborts the export instead of using defaults', blocked === failure, true)
      const credits = { version: '2.1', attribution: 'Studio A', references: ['https://example.org/theme'] }
      const document = { ...custom, name: 'Other', description: 'Studio palette', author: 'A. Artist', provenance: { ...custom.provenance, reference: { title: 'Archive', source: { repository: 'https://example.org/archive', license: 'MIT' } } } }
      const longXML = xml.replace('<Extension', `<!--${'retained text '.repeat(5100)}--><Extension`)
      const bundle = { format: 'aurora-theme', version: 1, document, xml: longXML, extras: { ...credits, events, medals, ribbons } }
      const before = writes
      const reviewed = readPortableTheme(JSON.stringify(bundle))
      check('A PNG seed covers the medal picture regardless of case, not the external bitmap', externalArtwork(reviewed.extras), ['other.bmp'])
      for (const preset of presets) {
        const exported = exportPortableTheme({ document: preset, theme, xml })
        check(`Preset credits survive exchange: ${preset.id || preset.name}`, readPortableTheme(exported.text).document.provenance, preset.provenance)
      }
      check('Review reads the extension and large XML independently of the appearance limit without adding to the library', [reviewed.theme.days, reviewed.theme.colors.NewColour, reviewed.theme.colors.TacMapOrbitColour, reviewed.xml.length > 65536, writes], [6, '#040506', '#ff000080', true, before])
      refused('Review reports a normalized name collision before saving', () => availableThemeName('Ｏther', readLibrary(config)))
      refused('A portable file cannot replace its namesake', () => saveTheme(config, { ...reviewed, name: document.name }))
      const imported = saveTheme(config, { ...reviewed, name: 'Visitor' })
      const restarted = readLibrary(config).find((record) => record.id === imported.id)
      check('A renamed import appends one independent entry without touching the active appearance', [writes, store.appearance, store.unrelated, restarted.name, restarted.document.roles.focus.primary, restarted.theme.font, restarted.extras, restarted.xml.includes('<Extension id="7"'), Object.isFrozen(restarted.extras.ribbons[0])], [before + 1, 'light', 5, 'Visitor', '#995577', 'Verdana', bundle.extras, true, true])
      const savedAgain = saveTheme(config, { ...input, name: 'Visitor', document: restarted.document, xml: restarted.xml }, restarted)
      const reexport = JSON.parse(exportPortableTheme(savedAgain).text)
      check('A later edit retains the credits, sections and two independent documents without serializing local IDs', [Object.keys(reexport).sort(), reexport.format, reexport.version, reexport.document, reexport.extras, reexport.xml.includes('retained text'), reexport.xml.includes('A="128"')], [['document', 'extras', 'format', 'version', 'xml'], 'aurora-theme', 1, { ...document, name: 'Visitor' }, bundle.extras, true, true])
      removeTheme(config, savedAgain)
      for (const extras of [{}, { events }, { medals }, { ribbons }, { events, medals }, { events, ribbons }, { medals, ribbons }]) {
        const { text } = exportPortableTheme({ ...input, document, extras })
        check(`Only selected sections travel: ${Object.keys(extras).join(', ') || 'none'}`, readPortableTheme(text).extras, extras)
      }
      const rejectFile = (name, changes) => refused(name, () => saveTheme(config, { ...readPortableTheme(JSON.stringify({ ...bundle, xml, ...changes })), name: 'Unsafe' }))
      rejectFile('Wrong envelope version', { version: 2 })
      rejectFile('Foreign format', { format: 'aurora-electrons-appearance' })
      rejectFile('No game or race identity in the envelope', { game: 7 })
      rejectFile('Strict appearance version', { document: { ...document, version: 2 } })
      rejectFile('No unrecognized appearance fields', { document: { ...document, pictures: [] } })
      rejectFile('Malformed native colour', { xml: xml.replace('A="128"', 'A="256"') })
      rejectFile('No identity in extension fields', { xml: xml.replace('<Extension', '<RaceID') })
      rejectFile('No local paths in decoded XML', { xml: xml.replace('id="7"', 'id="C:&#92;folder"') })
      rejectFile('No embedded pictures in extensions', { xml: xml.replace('<Extension', '<Extension content="data:image/png;base64,abc"') })
      rejectFile('No absolute path in author', { document: { ...document, author: '/home/person' } })
      rejectFile('No file URI in nested references', { document: { ...document, provenance: { reference: { source: { repository: 'file:///local' } } } } })
      rejectFile('Bound XML by its encoded byte count', { xml: `<AuroraConfig><!--${'界'.repeat(90000)}--></AuroraConfig>` })
      refused('Bound the envelope before parsing', () => readPortableTheme(' '.repeat(2097152) + JSON.stringify(bundle)))
      for (const [label, extras] of Object.entries({
        binary: { pictures: [137, 80, 78, 71] },
        version: { version: 1 },
        script: { references: ['javascript:alert(1)'] },
        login: { references: ['https://user:pass@example.org'] },
        traversal: { medals: medals.replace('star.png', '../star.png') },
        root: { medals: salvage.replace(' / 10', ' /home/private') },
        relative: { medals: salvage.replace(' / 10', ' ../private') },
        drive: { medals: salvage.replace(' / 10', ' D:/private') },
        encoded: { medals: salvage.replace(' / 10', ' D:%5Cprivate') },
        doubleEncoded: { medals: salvage.replace(' / 10', ' %252Fhome') },
        device: { medals: medals.replace('star.png', 'con.png') },
        condition: { medals: medals.replace(',4\r', ',9999999\r') },
        malformed: { medals: medals + 'bad,row' },
        duplicates: { medals: medals + medals },
        event: { events: events + '2,0,2147483648' },
        surplus: { events: '1,0,0,1' },
        repeated: { events: events + events },
        checksum: { ribbons: [{ file: '1.png', seed: '5H04J08NA25ZH.120.01' }] },
        width: { ribbons: [{ file: '1.png', seed: '5H04J08NA25ZG.121.01' }] },
        artwork: { ribbons: [{ ...ribbons[0], base: 'data:image/png;base64,abc' }] },
        path: { ribbons: [{ ...ribbons[0], file: '..\\star.png' }] },
        encodedRibbon: { ribbons: [{ ...ribbons[0], file: 'dir%2Fstar.png' }] },
        collision: { ribbons: [...ribbons, { ...ribbons[0], file: 'STAR.PNG' }] },
      })) rejectFile(`No partial entry for invalid extras: ${label}`, { extras })
      delete store[LIBRARY_KEY][0].extras
      check('Records from before portable files remain editable', readLibrary(config)[0].extras, {})
      const [entry] = store[LIBRARY_KEY]
      for (const entries of [[{ ...entry, id: 'light' }], [entry, entry], [{ ...entry, xml: '<broken>' }], null]) {
        store[LIBRARY_KEY] = entries
        refused('Do not silently load damaged records', () => readLibrary(config))
        refused('Do not replace a damaged library', () => saveTheme(config, input))
        refused('Do not delete from a damaged library', () => removeTheme(config, duplicate))
      }
      return checks
    }, { appearances: listAppearances(), light: exportAppearanceFile('light', 0), presets: listAppearances().map(({ id }) => exportAppearanceFile(id, 0)) })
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
