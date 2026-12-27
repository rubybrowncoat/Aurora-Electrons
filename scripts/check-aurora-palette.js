/*
  Checks the import of the game's own palette file, AuroraConfig.xml (src/renderer/utilities/aurora-palette.js), through the import, preview, cancel and apply of an appearance (src/renderer/utilities/appearance.js), and that the palette chosen is the one the maps and indicators draw with: the Galaxy Map's contact and survey colours (src/renderer/pages/map.vue `colors`), the system view's sky (src/renderer/components/SystemView.vue `spaceColors`, and the body names of utilities/map-hierarchy.js `skyStyle`), the page's custom properties and Vuetify's severities (`appearanceStyle`, `vuetifyColors`) and the planner's tones (`toneColor`).

  Run: bun scripts/check-aurora-palette.js [--no-mutations] [--fault <part of a fault's name>]

  Fixtures: planted AuroraConfig.xml files written by this script into a temp folder of its own (never a real file of the game), one per variant: a valid file with every mapped colour, an alpha and the settings that are not colours; a file with no colour (the game's defaults); malformed files (unclosed, a document type declaration, another root, a second root, a reference that is not predefined, a file over the size limit); a file that declares an unsupported version and one that declares a supported one; a file of unknown, unsupported, unreadable and repeated fields. The folder and its files are removed at the end, one by one.
  Expected values are written here by hand: the game's defaults and the field-to-role map of the game's rules (evidence AE-307-03, section 2), the colours of the fixtures as literals, and the alpha worked by hand. None is read from the module under test.

  Checks (each named after the acceptance bullet it holds):
  - supported-roles: the valid file converts to the expected roles and fits, and its preview puts exactly those colours in force;
  - game-defaults: a file with no colour takes the game's default for every mapped role, and lists each as a default;
  - surfaces: once applied, the Galaxy Map, the system view, the page's custom properties, Vuetify's severities and the planner's tones draw the palette's values;
  - unsupported-reported: unsupported, unknown, unreadable and repeated fields are listed with their kind, and an unreadable mapped colour takes the game's default;
  - malformed-keeps: each malformed file is refused as a field failure, and the settings, the appearance in force and the draft open before it stay as they were;
  - version-keeps: a file of an unsupported version is refused with a version failure alone and changes nothing; a declared supported version is read;
  - file-unchanged: every fixture is byte-for-byte the same (by hash, size and time) after its preview, cancel and apply;
  - persists: the applied palette is read back by a new start of the app from the settings alone;
  - cancel-restores: a cancelled preview leaves the appearance and the settings as they were;
  - bounded: the reading refuses text over its size, depth and element limits.
  Planted faults (`FAULTS`) must each fail the checks they name by a value.

  Prints `N of N checks passed`; a failed check sets exit code 1, a defect of the harness 2.
*/
const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { assert, kindOf, isSubjectThrow, through } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { loadPage, loadModule, instantiate } = require('./lib/page-loader')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')

const root = path.resolve(__dirname, '..')
const renderer = path.join(root, 'src', 'renderer')
const FILES = {
  palette: path.join(renderer, 'utilities', 'aurora-palette.js'),
  xml: path.join(renderer, 'utilities', 'aurora-xml.js'),
  appearance: path.join(renderer, 'utilities', 'appearance.js'),
  map: path.join(renderer, 'pages', 'map.vue'),
  view: path.join(renderer, 'components', 'SystemView.vue'),
}
const read = (file) => fs.readFileSync(file, 'utf8')

// ---- The oracle, written by hand from the game's rules -------------------------------------------------------------------

// The game's defaults of the colours an app role takes (its static palette, before the file is read).
const GAME_DEFAULTS = {
  Background: [0, 0, 64],
  StandardTextColour: [210, 210, 210],
  HostileColour: [255, 0, 0],
  NeutralColour: [144, 238, 144],
  FriendlyColour: [152, 251, 152],
  AlliedColour: [34, 139, 34],
  GalMapGroundSurveyColour: [176, 196, 222],
  IconColour: [210, 210, 210],
  ToolbarButtonColour: [23, 26, 39],
  WarningColour: [255, 165, 0],
  CriticalColour: [255, 0, 0],
  PositiveColour: [128, 255, 128],
  JumpPointColour: [255, 165, 0],
  TacMapOrbitColour: [50, 205, 50],
  TacMapBodyNameColour: [50, 205, 50],
  TacMapSurveyedColour: [255, 255, 255],
  GalMapSurveyIncompleteColour: [255, 0, 0],
  TacMapCivilianColour: [0, 206, 209],
  ColonyCostLessThanTwoColour: [30, 144, 255],
  ColonyCostLessThanThreeColour: [0, 255, 255],
  ColonyCostLessThanFiveColour: [210, 105, 30],
  MiningColonyColour: [60, 179, 113],
  CMCPurchaseColonyColour: [0, 255, 255],
}

// The roles each field fills, and how well it fits (evidence section 2).
const ROLE_MAP = {
  Background: ['lossy', 'surfaces.background', 'space.background', 'inks.onFill', 'inks.onColor', 'inks.onSnackbar'],
  StandardTextColour: ['imported', 'inks.body', 'inks.text'],
  HostileColour: ['imported', 'contacts.hostile'],
  NeutralColour: ['imported', 'contacts.neutral'],
  FriendlyColour: ['imported', 'contacts.friendly'],
  AlliedColour: ['imported', 'contacts.allied'],
  GalMapGroundSurveyColour: ['imported', 'survey.ground'],
  IconColour: ['lossy', 'inks.muted', 'inks.textMuted'],
  ToolbarButtonColour: ['lossy', 'surfaces.chrome'],
  WarningColour: ['lossy', 'severity.attention'],
  CriticalColour: ['lossy', 'severity.action'],
  PositiveColour: ['lossy', 'severity.success'],
  JumpPointColour: ['lossy', 'space.jumpExplored', 'survey.unexplored'],
  TacMapOrbitColour: ['lossy', 'space.bodyOrbit'],
  TacMapBodyNameColour: ['lossy', 'space.label'],
  TacMapSurveyedColour: ['lossy', 'survey.done'],
  GalMapSurveyIncompleteColour: ['lossy', 'survey.left'],
  TacMapCivilianColour: ['lossy', 'contacts.civilian'],
  ColonyCostLessThanTwoColour: ['lossy', 'plan.cheap'],
  ColonyCostLessThanThreeColour: ['lossy', 'plan.moderate'],
  ColonyCostLessThanFiveColour: ['lossy', 'plan.costly'],
  MiningColonyColour: ['lossy', 'plan.mining'],
  CMCPurchaseColonyColour: ['lossy', 'plan.cmc'],
}

const hexOf = ([r, g, b]) => `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`

// The valid fixture: a colour of its own for every mapped field, and the two the app does not take.
const VALID = {
  Background: [10, 20, 30],
  StandardTextColour: [230, 225, 200],
  NeutralColour: [200, 200, 40],
  FriendlyColour: [40, 200, 120],
  AlliedColour: [60, 140, 250],
  GalMapGroundSurveyColour: [170, 150, 220],
  IconColour: [180, 175, 160],
  ToolbarButtonColour: [30, 34, 50],
  WarningColour: [250, 180, 20],
  CriticalColour: [250, 90, 90],
  PositiveColour: [110, 240, 110],
  JumpPointColour: [255, 140, 40],
  TacMapOrbitColour: [90, 110, 130],
  TacMapBodyNameColour: [140, 220, 140],
  TacMapSurveyedColour: [240, 240, 255],
  GalMapSurveyIncompleteColour: [255, 70, 0],
  TacMapCivilianColour: [20, 190, 200],
  ColonyCostLessThanTwoColour: [60, 150, 250],
  ColonyCostLessThanThreeColour: [20, 230, 230],
  ColonyCostLessThanFiveColour: [200, 110, 40],
  MiningColonyColour: [70, 190, 110],
  CMCPurchaseColonyColour: [30, 220, 210],
}
// HostileColour is 250, 60, 60 at A 128, over the background 10, 20, 30: 250 × 128/255 + 10 × 127/255 = 130.47, 60 × 128/255 + 20 × 127/255 = 40.08, 60 × 128/255 + 30 × 127/255 = 45.06, rounded to #82282d.
const HOSTILE_OVER_BACKGROUND = '#82282d'

const colourLine = (name, [r, g, b], extra = '') => `    <${name} R="${r}" G="${g}" B="${b}"${extra}/>`

const FIXTURES = {
  valid: ['<?xml version="1.0" encoding="utf-8"?>', '<!-- planted by scripts/check-aurora-palette.js -->', '<AuroraConfig>', '  <Colours>', ...Object.entries(VALID).map(([name, rgb]) => colourLine(name, rgb)), colourLine('HostileColour', [250, 60, 60], ' A="128"'), colourLine('TextHighlightColour', [1, 2, 3]), colourLine('TacMapSystemBodyColour', [4, 5, 6]), colourLine('TacMapFleetColour', [7, 8, 9]), '  </Colours>', '  <ButtonStyle>', '    <FlatStyle>Flat</FlatStyle>', '    <BorderSize>1</BorderSize>', '  </ButtonStyle>', '  <MapDisplay>', '    <FontFamily>Verdana</FontFamily>', '  </MapDisplay>', '</AuroraConfig>', ''].join('\r\n'),
  defaults: '<AuroraConfig>\n  <Colours />\n</AuroraConfig>\n',
  unknown: ['<AuroraConfig Flavour="x">', '  <Colours>', colourLine('Background', [5, 5, 5], ' Tint="1"'), colourLine('Background', [99, 99, 99]), colourLine('BogusColour', [1, 1, 1]), colourLine('WreckColour', [9, 8, 7]), '    <WarningColour R="300" G="1" B="1"/>', '    <PositiveColour R="1" G="2"/>', '  </Colours>', '  <Sounds><Volume>3</Volume></Sounds>', '  <MapDisplay><FontFamily>Bad;Font</FontFamily></MapDisplay>', '  <EventLog><MinimumSaveDays>30</MinimumSaveDays></EventLog>', '</AuroraConfig>', ''].join('\n'),
  'version-unsupported': `<AuroraConfig version="4.0.0">\n  <Colours>\n${colourLine('Background', [1, 2, 3])}\n  </Colours>\n</AuroraConfig>\n`,
  'version-element-unsupported': `<AuroraConfig>\n  <Version>2.7.1</Version>\n  <Colours>\n${colourLine('Background', [1, 2, 3])}\n  </Colours>\n</AuroraConfig>\n`,
  'version-supported': `<AuroraConfig version="3.3.1">\n  <Colours>\n${colourLine('Background', [1, 2, 3])}\n  </Colours>\n</AuroraConfig>\n`,
  'malformed-unclosed': `<AuroraConfig>\n  <Colours>\n${colourLine('Background', [1, 2, 3])}\n</AuroraConfig>\n`,
  'malformed-doctype': `<?xml version="1.0"?>\n<!DOCTYPE AuroraConfig [ <!ENTITY lol "lol"> ]>\n<AuroraConfig>\n  <Colours>\n${colourLine('Background', [1, 2, 3])}\n  </Colours>\n</AuroraConfig>\n`,
  'malformed-root': `<AuroraTheme>\n  <Colours>\n${colourLine('Background', [1, 2, 3])}\n  </Colours>\n</AuroraTheme>\n`,
  'malformed-second-root': '<AuroraConfig />\n<AuroraConfig />\n',
  'malformed-reference': '<AuroraConfig>\n  <MapDisplay><FontFamily>&custom;</FontFamily></MapDisplay>\n</AuroraConfig>\n',
  'malformed-oversized': `<AuroraConfig>\n<!--${'x'.repeat(256 * 1024)}-->\n</AuroraConfig>\n`,
}
const MALFORMED = Object.keys(FIXTURES).filter((name) => name.startsWith('malformed-'))

// What the valid file says of each field.
const VALID_FITS = { ...Object.fromEntries(Object.keys(ROLE_MAP).map((name) => [`Colours/${name}`, ROLE_MAP[name][0]])), 'Colours/HostileColour': 'lossy', 'Colours/TextHighlightColour': 'ignored', 'Colours/TacMapSystemBodyColour': 'ignored', 'Colours/TacMapFleetColour': 'unsupported', 'ButtonStyle/FlatStyle': 'unsupported', 'ButtonStyle/BorderSize': 'unsupported', 'MapDisplay/FontFamily': 'lossy' }

// What the file of unknown fields says of each field.
const UNKNOWN_FITS = { 'AuroraConfig/@Flavour': 'unknown', 'Colours/Background/@Tint': 'unknown', 'Colours/Background': 'lossy', 'Colours/Background#2': 'duplicate', 'Colours/BogusColour': 'unknown', 'Colours/WreckColour': 'unsupported', 'Colours/WarningColour': 'invalid', 'Colours/PositiveColour': 'invalid', Sounds: 'unknown', 'MapDisplay/FontFamily': 'invalid', 'EventLog/MinimumSaveDays': 'unsupported' }

const expectedRoles = (values, overrides = {}) => {
  const roles = {}

  Object.entries(ROLE_MAP).forEach(([name, [, ...paths]]) => paths.forEach((rolePath) => {
    const [group, key] = rolePath.split('.')

    roles[group] = roles[group] || {}
    roles[group][key] = overrides[name] || hexOf(values[name] || GAME_DEFAULTS[name])
  }))

  return roles
}

const VALID_ROLES = expectedRoles(VALID, { HostileColour: HOSTILE_OVER_BACKGROUND })
const DEFAULT_ROLES = expectedRoles({})

const at = (object, dotted) => dotted.split('.').reduce((value, key) => (value === undefined ? undefined : value[key]), object)
const rolesIn = (appearance, roles) => Object.fromEntries(Object.entries(roles).map(([group, keys]) => [group, Object.fromEntries(Object.keys(keys).map((key) => [key, appearance[group][key]]))]))

// ---- The fixtures on disk ------------------------------------------------------------------------------------------------

let folder = null

const writeFixtures = () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-aurora-palette-'))

  return Object.fromEntries(Object.entries(FIXTURES).map(([name, text]) => {
    const file = path.join(folder, `${name}-AuroraConfig.xml`)

    fs.writeFileSync(file, text, 'utf8')

    return [name, file]
  }))
}

const removeFixtures = (files) => {
  if (!folder) {
    return
  }

  Object.values(files || {}).forEach((file) => fs.existsSync(file) && fs.unlinkSync(file))
  fs.rmdirSync(folder)
  folder = null
}

const fingerprint = (file) => {
  const stat = fs.statSync(file)

  return { sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), size: stat.size, mtimeMs: stat.mtimeMs }
}

// ---- The subject ---------------------------------------------------------------------------------------------------------

let instance = 0

// A settings store that records its writes, as the electron-store the app keeps its settings in.
const fakeConfig = (initial = {}) => ({
  data: JSON.parse(JSON.stringify(initial)),
  writes: 0,
  get store() {
    return this.data
  },
  set store(value) {
    this.writes++
    this.data = JSON.parse(JSON.stringify(value))
  },
  update(change) {
    this.store = change(JSON.parse(JSON.stringify(this.data)))
  },
  get(key) {
    return this.data[key]
  },
  set(key, value) {
    this.writes++
    this.data = { ...this.data, [key]: JSON.parse(JSON.stringify(value)) }
  },
})

const requireOf = (specifier) => `createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`
const real = (specifier) => `import { createRequire } from 'node:module'\nexport default ${requireOf(specifier)}`

const MAP_STUBS = {
  vue: 'export default { observable: (value) => value }',
  cytoscape: 'const cytoscape = () => ({}); cytoscape.use = () => {}; export default cytoscape',
  'cytoscape-cxtmenu': 'export default {}',
  'cytoscape-fcose': 'export default {}',
  'cytoscape-cola': 'export default {}',
  'lodash/groupBy': real('lodash/groupBy'),
  dayjs: real('dayjs'),
  'dayjs/plugin/utc.js': real('dayjs/plugin/utc.js'),
  romanum: real('romanum'),
  electron: 'export const ipcRenderer = { invoke: () => Promise.resolve(null) }',
}
// The map and the system view read the appearance in force from the instance of utilities/appearance.js the check drives.
const APPEARANCE_STUB = 'export const activeAppearance = () => globalThis.__auroraPaletteAppearance()\nexport const MAP_MENU = { fillAlpha: 0.88, activeSlot: 2, activeAlpha: 0.9 }'
const FONT_STUB = "export const fontRoles = () => ({ map: 'Test', size: (px) => px })\nexport const whenFontsReady = () => Promise.resolve()"
const THEME_STUB = `
  export const chartTheme = (a) => ({ surface: a.surfaces.card, ink: a.inks.body, inkMuted: a.inks.muted, border: a.charts.axis, primary: a.focus.primary, categorical: a.charts.categorical })
  export const mapFont = (roles) => ({ family: roles.map, size: roles.size, font: (px) => px + 'px ' + roles.map })
  export const markerPoints = () => null
  export const seriesIdentity = () => null
`
const VIEW_STUBS = {
  'pixi.js': 'export const settings = { ROUND_PIXELS: false }',
  'pixi-viewport': 'export class Viewport {}',
  '@timohausmann/quadtree-js': 'export default class Quadtree {}',
  lodash: 'export const clamp = (value, lower, upper) => Math.min(upper, Math.max(lower, value))',
}

// The system view's script with `spaceColors` exported and its `~` imports made relative, which the page loader resolves.
const viewSource = (text) => {
  const parsed = require('vue/compiler-sfc').parse({ source: text })
  const script = (parsed.descriptor || parsed).script.content
  const aliased = `${script}\n\nexport { spaceColors }\n`.replace(/from '~\/([\w\-/.]+)'/g, (_match, specifier) => `from '${specifier.startsWith('components/') ? `./${specifier.slice('components/'.length)}` : `../${specifier}`}'`)

  return text.replace(script, aliased)
}

// The modules with the texts given (a planted fault changes one), and `fresh` for a new start of the app.
const worldOf = async (texts) => {
  const load = () => loadUtilities(['aurora-palette', 'appearance', 'map-hierarchy'], { sources: { 'aurora-palette': texts.palette, 'aurora-xml': texts.xml, appearance: texts.appearance }, stubs: { vue: `export default { observable: (value) => value }\n// instance ${instance++}` } })
  const modules = await load()
  const map = await loadPage('pages/map', { sources: { 'pages/map': texts.map }, stubs: MAP_STUBS, modules: { 'utilities/appearance': APPEARANCE_STUB, 'utilities/appearance-font': FONT_STUB, 'components/charts/theme': THEME_STUB } })
  const view = await loadModule('components/SystemView', { sources: { 'components/SystemView': viewSource(texts.view) }, stubs: VIEW_STUBS, modules: { 'utilities/appearance': APPEARANCE_STUB, 'utilities/appearance-font': FONT_STUB, 'components/charts/theme': THEME_STUB } })

  return { palette: modules['aurora-palette'], appearance: modules.appearance, hierarchy: modules['map-hierarchy'], map, view, fresh: async () => (await load()).appearance }
}

const textWith = () => ({ palette: read(FILES.palette), appearance: read(FILES.appearance), map: read(FILES.map), view: read(FILES.view) })

// Reads a fixture as the Settings page does (the text of the chosen file), converts it and imports the document, as `readAppearance` does.
const importFile = (w, file) => {
  const text = fs.readFileSync(file, 'utf8')
  const converted = through('convertAuroraConfig', () => w.palette.convertAuroraConfig(text, { fileName: path.basename(file) }))

  if (!converted.ok) {
    return { converted, result: converted }
  }

  return { converted, result: through('importAppearanceFile', () => w.appearance.importAppearanceFile(JSON.stringify(converted.document))) }
}

const fieldFits = (report) => {
  const counts = {}

  return Object.fromEntries(report.fields.map((entry) => {
    counts[entry.field] = (counts[entry.field] || 0) + 1

    return [counts[entry.field] === 1 ? entry.field : `${entry.field}#${counts[entry.field]}`, entry.fit]
  }))
}

const mapColors = (w, appearance) => {
  globalThis.__auroraPaletteAppearance = () => appearance

  const vm = instantiate(w.map, { $store: { getters: { StartYear: 2050, GameTime: 0, racePrefix: null, config: { get: (_key, fallback) => fallback } }, state: { history: { revision: 0 } } }, GameID: 1, RaceID: 7, data: { hierarchy: 'emphasised', layer: 'geological' } })

  return through('map colors', () => vm.colors)
}

// ---- The checks ----------------------------------------------------------------------------------------------------------

const CHECKS = []
const check = (name, run) => CHECKS.push({ name, run })

check('supported-roles', async (w) => {
  const config = fakeConfig()

  w.appearance.loadAppearance(config)

  const { converted, result } = importFile(w, w.files.valid)

  assert.equal(converted.ok, true, 'the valid file converts')
  assert.deepEqual(converted.document.roles, VALID_ROLES, 'the roles of the document are the file\'s colours, the alpha drawn over the background')
  assert.deepEqual(fieldFits(converted.report), VALID_FITS, 'each field of the file is listed with its fit')
  assert.deepEqual(converted.report.fields.filter((entry) => ROLE_MAP[entry.field.split('/')[1]]).map((entry) => [entry.field, entry.roles]), Object.keys(VALID).concat('HostileColour').map((name) => [`Colours/${name}`, ROLE_MAP[name].slice(1)]), 'each mapped field names the roles it fills')
  assert.deepEqual(converted.report.defaults, [], 'no default is used')
  assert.equal(converted.document.mode, 'dark', 'a dark background under a light text is a dark palette')
  assert.deepEqual(converted.document.font, { family: 'Verdana' }, 'the map font is offered as the file\'s font')
  assert.equal(result.ok, true, 'the document passes the appearance file\'s validator')

  const active = w.appearance.activeAppearance()

  assert.equal(active.id, 'custom-draft', 'the preview puts the draft in force')
  assert.deepEqual(rolesIn(active, VALID_ROLES), VALID_ROLES, 'the draft in force holds the file\'s colours')
  assert.equal(config.writes, 0, 'a preview writes nothing')
  w.appearance.cancelPreview()
})

check('game-defaults', async (w) => {
  w.appearance.loadAppearance(fakeConfig())

  const { converted } = importFile(w, w.files.defaults)

  assert.equal(converted.ok, true, 'a file with no colour converts')
  assert.deepEqual(converted.document.roles, DEFAULT_ROLES, 'every mapped role takes the game\'s default')
  assert.deepEqual(converted.report.defaults.map((entry) => [entry.field, entry.value, entry.roles]), Object.entries(ROLE_MAP).map(([name, [, ...paths]]) => [`Colours/${name}`, hexOf(GAME_DEFAULTS[name]), paths]), 'each mapped colour is listed as the default it takes')
  assert.deepEqual(rolesIn(w.appearance.activeAppearance(), DEFAULT_ROLES), DEFAULT_ROLES, 'the draft in force holds the defaults')
  w.appearance.cancelPreview()
})

check('surfaces', async (w) => {
  const config = fakeConfig()

  w.appearance.loadAppearance(config)
  importFile(w, w.files.valid)
  assert.equal(through('applyPreset', () => w.appearance.applyPreset(config, 'custom-draft')), true, 'Apply keeps the draft')

  const active = w.appearance.activeAppearance()

  assert.equal(active.id, 'custom', 'the kept palette is in force')

  const colors = mapColors(w, active)

  assert.deepEqual(colors.contacts, { ...colors.contacts, hostile: HOSTILE_OVER_BACKGROUND, neutral: hexOf(VALID.NeutralColour), friendly: hexOf(VALID.FriendlyColour), allied: hexOf(VALID.AlliedColour), civilian: hexOf(VALID.TacMapCivilianColour) }, 'the Galaxy Map draws the contacts in the file\'s colours')
  assert.deepEqual([colors.done, colors.left, colors.ground, colors.unexplored], [VALID.TacMapSurveyedColour, VALID.GalMapSurveyIncompleteColour, VALID.GalMapGroundSurveyColour, VALID.JumpPointColour].map(hexOf), 'the Galaxy Map draws the survey states in the file\'s colours')

  const sky = through('spaceColors', () => w.view.spaceColors(active.space))
  const number = (rgb) => parseInt(hexOf(rgb).slice(1), 16)

  assert.deepEqual(sky, { background: number(VALID.Background), label: number(VALID.TacMapBodyNameColour), bodyOrbit: number(VALID.TacMapOrbitColour), jumpUnexplored: sky.jumpUnexplored, jumpExplored: number(VALID.JumpPointColour) }, 'the system view draws its sky, names, orbits and jump points in the file\'s colours')
  assert.equal(through('skyStyle', () => w.hierarchy.skyStyle('emphasised', active.space)).bodyLabel, hexOf(VALID.TacMapBodyNameColour), 'the names of the bodies are the file\'s at full strength')

  const style = through('appearanceStyle', () => w.appearance.appearanceStyle(active))

  assert.deepEqual([style['--ae-bg'], style['--ae-chrome'], style['--ae-ink'], style['--ae-muted'], style['--ae-space-ink'], style['--ae-on-fill'], style['--ae-on-color']], [VALID.Background, VALID.ToolbarButtonColour, VALID.StandardTextColour, VALID.IconColour, VALID.TacMapBodyNameColour, VALID.Background, VALID.Background].map(hexOf), 'the page, rail, inks, sky labels and the ink on fills take the file\'s colours')

  const vuetify = through('vuetifyColors', () => w.appearance.vuetifyColors(active))

  assert.deepEqual([vuetify.error, vuetify.warning, vuetify.success], [VALID.CriticalColour, VALID.WarningColour, VALID.PositiveColour].map(hexOf), 'the severities take the file\'s colours')
  assert.deepEqual(['cheap', 'moderate', 'costly', 'mining', 'cmc'].map((tone) => through('toneColor', () => w.appearance.toneColor(active, tone))), [VALID.ColonyCostLessThanTwoColour, VALID.ColonyCostLessThanThreeColour, VALID.ColonyCostLessThanFiveColour, VALID.MiningColonyColour, VALID.CMCPurchaseColonyColour].map(hexOf), 'the planner\'s tones take the file\'s colours')
})

check('unsupported-reported', async (w) => {
  w.appearance.loadAppearance(fakeConfig())

  const { converted } = importFile(w, w.files.unknown)

  assert.equal(converted.ok, true, 'a file with unknown fields still converts')
  assert.deepEqual(fieldFits(converted.report), UNKNOWN_FITS, 'each field is listed with its kind')
  assert.equal(at(converted.document.roles, 'surfaces.background'), hexOf([5, 5, 5]), 'the first of a repeated colour is the one taken')
  assert.equal(at(converted.document.roles, 'severity.attention'), hexOf(GAME_DEFAULTS.WarningColour), 'an unreadable mapped colour takes the game\'s default')
  assert.equal(at(converted.document.roles, 'severity.success'), hexOf(GAME_DEFAULTS.PositiveColour), 'a colour without B takes the game\'s default')
  assert.deepEqual(converted.report.defaults.filter((entry) => ['Colours/WarningColour', 'Colours/PositiveColour'].includes(entry.field)).map((entry) => entry.field), ['Colours/WarningColour', 'Colours/PositiveColour'], 'the unreadable mapped colours are listed as defaults')
  assert.equal(converted.document.font, undefined, 'a font family that is no family name is not offered')
  w.appearance.cancelPreview()
})

const unchangedBy = (w, file, kind) => {
  const config = fakeConfig({ appearance: 'classic', appearancePolicy: 'dark' })

  w.appearance.loadAppearance(config)
  importFile(w, w.files.valid)

  const before = { key: w.appearance.activeAppearance().key, draft: w.appearance.importedAppearances().draft, store: JSON.stringify(config.store), writes: config.writes }
  const { result } = importFile(w, file)

  assert.equal(result.ok, false, `${path.basename(file)} is refused`)
  assert.deepEqual(result.errors.map((error) => error.kind), [kind], `${path.basename(file)} is refused with one ${kind} failure`)
  assert.deepEqual({ key: w.appearance.activeAppearance().key, draft: w.appearance.importedAppearances().draft, store: JSON.stringify(config.store), writes: config.writes }, before, `${path.basename(file)} leaves the appearance in force, the open draft and the settings as they were`)
  w.appearance.cancelPreview()
}

check('malformed-keeps', async (w) => {
  MALFORMED.forEach((name) => unchangedBy(w, w.files[name], 'field'))
})

check('version-keeps', async (w) => {
  unchangedBy(w, w.files['version-unsupported'], 'version')
  unchangedBy(w, w.files['version-element-unsupported'], 'version')
  w.appearance.loadAppearance(fakeConfig())

  const { converted } = importFile(w, w.files['version-supported'])

  assert.equal(converted.ok, true, 'a declared supported version is read')
  assert.equal(converted.report.version, '3.3.1', 'the declared version is reported')
  assert.equal(converted.document.provenance.reference.source.revision, '3.3.1', 'the declared version is kept as the provenance')
  w.appearance.cancelPreview()
})

check('file-unchanged', async (w) => {
  const config = fakeConfig()

  w.appearance.loadAppearance(config)

  Object.entries(w.files).forEach(([name, file]) => {
    const before = fingerprint(file)
    const preview = importFile(w, file)

    assert.deepEqual(fingerprint(file), before, `${name}: unchanged after the preview`)
    w.appearance.cancelPreview()
    assert.deepEqual(fingerprint(file), before, `${name}: unchanged after the cancel`)

    if (preview.result.ok) {
      importFile(w, file)
      w.appearance.applyPreset(config, 'custom-draft')
    }

    assert.deepEqual(fingerprint(file), before, `${name}: unchanged after the apply`)
  })
})

check('persists', async (w) => {
  const config = fakeConfig()

  w.appearance.loadAppearance(config)
  importFile(w, w.files.valid)
  w.appearance.applyPreset(config, 'custom-draft')

  const restarted = await w.fresh()

  through('loadAppearance', () => restarted.loadAppearance(fakeConfig(config.store)))

  const active = restarted.activeAppearance()

  assert.equal(active.id, 'custom', 'a new start draws the kept palette')
  assert.deepEqual(rolesIn(active, VALID_ROLES), VALID_ROLES, 'a new start reads the palette\'s colours back from the settings')
})

check('cancel-restores', async (w) => {
  const config = fakeConfig({ appearance: 'solaris', appearancePolicy: 'dark' })

  w.appearance.loadAppearance(config)

  const before = { key: w.appearance.activeAppearance().key, store: JSON.stringify(config.store) }

  importFile(w, w.files.valid)
  assert.equal(w.appearance.activeAppearance().id, 'custom-draft', 'the preview is in force')
  through('cancelPreview', () => w.appearance.cancelPreview())
  assert.deepEqual({ key: w.appearance.activeAppearance().key, store: JSON.stringify(config.store) }, before, 'a cancel leaves the appearance and the settings as they were')
})

check('bounded', async (w) => {
  const convert = (text) => through('convertAuroraConfig', () => w.palette.convertAuroraConfig(text))
  const deep = `<AuroraConfig>${'<a>'.repeat(20)}${'</a>'.repeat(20)}</AuroraConfig>`
  const many = `<AuroraConfig>${'<a/>'.repeat(5000)}</AuroraConfig>`
  const attributes = `<AuroraConfig>${'<a ' + Array.from({ length: 20 }, (_unused, index) => `x${index}="1"`).join(' ') + '/>'}</AuroraConfig>`

  ;[deep, many, attributes, FIXTURES['malformed-oversized']].forEach((text, index) => assert.deepEqual(convert(text).errors && convert(text).errors.map((error) => error.kind), ['field'], `limit ${index} refuses the text`))
  assert.equal(convert(`<AuroraConfig>${'<a>'.repeat(10)}${'</a>'.repeat(10)}</AuroraConfig>`).ok, true, 'a depth within the limit is read')
})

// ---- The planted faults --------------------------------------------------------------------------------------------------

/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  { name: 'the hostile colour fills the neutral role', target: 'palette', from: "HostileColour: { color: '#ff0000', fit: 'imported', roles: ['contacts.hostile'] }", to: "HostileColour: { color: '#ff0000', fit: 'imported', roles: ['contacts.neutral'] }", fails: ['supported-roles', 'surfaces'] },
  { name: 'the alpha of a colour is dropped', target: 'palette', from: 'const color = rgba.a === 255 ? hex(rgba)', to: 'const color = true ? hex(rgba)', fails: ['supported-roles', 'surfaces'] },
  { name: 'the game\'s default background is black', target: 'palette', from: "Background: { color: '#000040'", to: "Background: { color: '#000000'", fails: ['game-defaults'] },
  { name: 'a repeated colour replaces the first', target: 'palette', from: '    if (seen.has(field)) {\n      note(field, \'duplicate\')', to: '    if (false) {\n      note(field, \'duplicate\')', fails: ['unsupported-reported'] },
  { name: 'a channel over 255 is read', target: 'palette', from: 'Number(value) <= 255 ? Number(value) : null', to: 'Number(value) <= 999 ? Math.min(255, Number(value)) : null', fails: ['unsupported-reported'] },
  { name: 'an unknown field is not reported', target: 'palette', from: "        note(field, 'unknown')\n", to: '\n', fails: ['unsupported-reported'] },
  { name: 'a document type declaration is skipped, not refused', target: 'xml', from: '      throw new Malformed(`line ${line}: a document type declaration is not read`)', to: "      advance(text.indexOf(']>', index) + 2)", fails: ['malformed-keeps'] },
  { name: 'any other root is read', target: 'palette', from: '  if (root.name !== ROOT) {', to: '  if (false) {', fails: ['malformed-keeps'] },
  { name: 'a declared version is not checked', target: 'palette', from: 'if (version !== null && !SUPPORTED_VERSION.test(version)) {', to: 'if (false) {', fails: ['version-keeps'] },
  { name: 'the depth of the elements is not bounded', target: 'xml', from: '      if (stack.length >= MAX_DEPTH) {', to: '      if (false) {', fails: ['bounded'] },
  { name: 'the Galaxy Map draws the hostile contacts in a chart colour', target: 'map', from: '        // Alien contacts by how the race regards their race.\n        contacts,', to: '        // Alien contacts by how the race regards their race.\n        contacts: { ...contacts, hostile: red },', fails: ['surfaces'] },
  { name: 'the Galaxy Map draws unexplored jump points in the ground survey colour', target: 'map', from: '        unexplored: survey.unexplored,', to: '        unexplored: survey.ground,', fails: ['surfaces'] },
  { name: 'the system view names its bodies in the orbit colour', target: 'view', from: '  label: hexInt(space.label),', to: '  label: hexInt(space.bodyOrbit),', fails: ['surfaces'] },
  { name: 'the kept palette is not read back at the start', target: 'appearance', from: '  imported.custom = parsed && parsed.ok ? register(CUSTOM_ID, parsed) : null', to: '  imported.custom = null', fails: ['persists'] },
]
/* eslint-enable no-template-curly-in-string */

// ---- Run ------------------------------------------------------------------------------------------------------------------

const run = async (checks, world) => {
  const failures = []

  for (const { name, run: body } of checks) {
    try {
      await body(world)
    } catch (error) {
      failures.push({ name, error })
    }
  }

  return failures
}

const describeFailure = ({ name, error }) => `${name}: ${(error && error.message ? error.message : String(error)).split('\n').slice(0, 6).join('\n  ')}`

const main = async (files) => {
  const focus = process.argv.includes('--fault') ? process.argv[process.argv.indexOf('--fault') + 1] : null
  let passed = 0
  let total = 0

  if (focus === null) {
    const world = { ...(await worldOf(textWith())), files }
    const failures = await run(CHECKS, world)

    total += CHECKS.length
    passed += CHECKS.length - failures.length
    CHECKS.filter((one) => !failures.some((failure) => failure.name === one.name)).forEach((one) => console.log(`PASS  ${one.name}`))
    failures.forEach((failure) => console.log(`FAIL  ${describeFailure(failure)}`))
  }

  if (mutating()) {
    FAULTS.forEach(({ name, fails }) => fails.forEach((id) => assert.ok(CHECKS.some((one) => one.name === id), `${name}: no check named ${id}`)))

    for (const fault of FAULTS.filter((one) => focus === null || one.name.includes(focus))) {
      const texts = textWith()
      const source = fault.target === 'view' ? FILES.view : FILES[fault.target]

      texts[fault.target] = plantedPatch(source, texts[fault.target], fault.from, fault.to)

      const world = { ...(await worldOf(texts)), files }
      const missed = []

      for (const id of fault.fails) {
        const [failed] = await run(CHECKS.filter((one) => one.name === id), world)

        if (!failed || kindOf(failed.error) !== 'assertion' || isSubjectThrow(failed.error)) {
          missed.push(id)
        }
      }

      total += 1
      passed += missed.length ? 0 : 1
      console.log(`${missed.length ? 'FAIL' : 'PASS'}  fault caught: ${fault.name}${missed.length ? ` (still passes ${missed.join(', ')})` : ''}`)
    }
  }

  console.log(`${passed} of ${total} checks passed`)

  return passed === total
}

let written = null

try {
  written = writeFixtures()
} catch (error) {
  console.error(error)
  process.exit(2)
}

main(written)
  .then((green) => {
    removeFixtures(written)
    process.exit(green ? 0 : 1)
  })
  .catch((error) => {
    console.error(error)
    removeFixtures(written)
    process.exit(2)
  })
