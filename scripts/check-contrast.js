/*
  The contrast and colour-vision gate for the shipped presets (src/renderer/utilities/appearance.js).

  node scripts/check-contrast.js [--no-mutations] [--preset <id>] [--verbose]

  --no-mutations measures the presets alone: the self-test that plants mutations is skipped.

  Where a measurement needs no stylesheet and no browser (the WCAG ratios of the tokens against their surfaces), it lives in src/renderer/utilities/appearance-contrast.js, which the import of an appearance file measures a draft with as well; this script adds what needs the compiled stylesheet, the map page and the colour-vision simulation.

  For every preset it measures WCAG 2.x contrast ratios of the resolved tokens against the surfaces they are drawn on:
  - text (4.5:1): the inks on the page, card and chrome surfaces, the tooltip ink on the tooltip, axis ticks, links and the sky's labels;
  - essential graphics and state cues (3:1): the focus colour, the severities, the contact relationships, the status colours, the selection mark, each categorical slot and each section accent (as a graphic at 3:1 and as text at 4.5:1: the nine of `sections.accents` as they are, mixed halfway toward the neutral accent for the restrained mode, and the neutral accent alone for the off mode), against the card and page surfaces; the system view's orbit and jump point lines against its sky;
  - the mark after a figure (3:1, and never above the secondary text beside it): the colour and the opacity the compiled style of components/page/ProvenanceMark.vue finally declares for its icon (Vuetify's own icon ink when it declares none), the colour resolved through the theme, on the page, the card and the chrome and on the card under every wash of a table row, the hovered one included; in a chip (3:1) the ink is the chip's own, on Vuetify's grey fill and on every colour that fills a chip;
  - text on a table row's washes (4.5:1): the inks and severity tones on the card under the hover wash, the selected row's wash and the wash of a compared row that differs, and under the two layered whenever styles/appearance.scss leaves a washed row's hover unsettled, so a row state never takes the text or a severity figure below its own contrast;
  - the pressed-button bar of a toggle group (3:1) on the button as drawn: the selected-row wash over Vuetify's pressed fill, which the wash keeps the same focused, hovered or not;
  - selection against warnings (CIEDE2000 of 20 or more): for a preset that adapts a reference (`reference` in appearance.js), the focus colour against each of the three warning severities, so a selected row, a link or a focus ring is never taken for a warning.
  - Vuetify's text inks (4.5:1): `inks.text` and `inks.textMuted`, which styles/appearance.scss draws every Vuetify component's text in, on the surfaces and under the row washes; the script compiles that stylesheet, reads the colour each rule declares and fails when a selector is missing or declares another colour (a disabled state, which Vuetify draws fainter, is left out by the selector itself), when the baselines' text inks differ from Vuetify's own (Light and Dark must not change) or when a theme's `--ae-text-*` variable is not the colour the rule is meant to draw;
  - text on a filled primary button and avatar (4.5:1), from the colour the stylesheet declares for them (Vuetify's white when it declares none);
  - for a preset that adapts a reference, text and icons on the surfaces Vuetify's named colours fill (the System view's toolbar, the snackbar), against each of the primary and the four severity colours: the toolbar's title (4.5:1), its icon, text button and icon button (icons 3:1), the snackbar's message and its text button (4.5:1), each from the colour the compiled stylesheet finally declares for it (the ordinary text ink where a rule is missing); the baselines keep Vuetify's own white and are not measured here;
  - hue independence: in every preset one colour per categorical slot (a series is told which slot it is by its colour, so two slots of one colour would share a marker, dash and pattern); in a preset that adapts a reference and whose card or rail has the page's colour, the outline of that surface against the page (3:1), its only edge (Light's card is white on white with a decorative hairline and is not measured); in a preset whose focus colour is under 20 CIEDE2000 from its text ink, a link cue that is not a colour: `--ae-link-line` is `underline` and the stylesheet's link rule draws it;
  - the icons of the Galaxy Map's right-click menu (3:1) on its wedge and on the wedge under the pointer, in every preset: the gate cuts `createMenu` out of pages/map.vue, runs it with a stub for `graph.cxtmenu` and a stand-in `this` carrying the preset, and measures the options it hands the library (`itemColor`, `fillColor`, `activeFillColor`; the library's white where `itemColor` is absent) over the page background, so a commented-out or stale option cannot pass; `MAP_MENU` in appearance.js sets the alphas and the slot;
  A categorical slot under 3:1 passes only when the slot's encoding (marker, dash and bar pattern, `SERIES_ENCODINGS` in appearance.js) tells it from every other slot without colour. Exceptions (decorative hairlines, track fills, gridlines, washes as colours, disabled controls) are listed with their reason, so the evidence names what the gate does not measure.

  A failed measurement, or a preset whose encodings do not tell its nine slots apart, sets exit code 1.
*/
const fs = require('fs')
const { join } = require('path')
const vm = require('vm')
const sass = require('sass')
const { loadUtilities } = require('./lib/utilities')
const { assertParses } = require('./lib/mutant-source')
const { mutating, refusePlanting } = require('./lib/no-mutations')

const CVD_NEIGHBOUR_DELTA = 8
const SELECTION_DELTA = 20
const WARNING_LEVELS = ['action', 'attention', 'info']
const CVD_ANY_DELTA = 5

// Machado, Oliveira and Fernandes (2009), severity 1.0, applied to linear RGB.
const MACHADO = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
}

// The shared measurement (utilities/appearance-contrast.js), loaded by main(): the colour maths and the tables of what is measured against which surfaces.
const contrast = {}

const toLinear = (color) => [contrast.linear(color.r), contrast.linear(color.g), contrast.linear(color.b)]

const fromLinear = (channels) => {
  const encode = (value) => 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * Math.max(0, value) ** (1 / 2.4) - 0.055)
  const [r, g, b] = channels.map((value) => encode(Math.max(0, Math.min(1, value))))

  return { r, g, b, a: 1 }
}

const simulate = (color, matrix) => {
  const channels = toLinear(color)

  return fromLinear(matrix.map((row) => row[0] * channels[0] + row[1] * channels[1] + row[2] * channels[2]))
}

const lab = (color) => {
  const [r, g, b] = toLinear(color)
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)

  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

// CIEDE2000.
const deltaE = (first, second) => {
  const [L1, a1, b1] = lab(first)
  const [L2, a2, b2] = lab(second)
  const rad = (degrees) => degrees * Math.PI / 180
  const deg = (radians) => radians * 180 / Math.PI
  const C1 = Math.hypot(a1, b1)
  const C2 = Math.hypot(a2, b2)
  const meanC = (C1 + C2) / 2
  const G = 0.5 * (1 - Math.sqrt(meanC ** 7 / (meanC ** 7 + 25 ** 7)))
  const a1p = (1 + G) * a1
  const a2p = (1 + G) * a2
  const C1p = Math.hypot(a1p, b1)
  const C2p = Math.hypot(a2p, b2)
  const h = (b, a) => (b === 0 && a === 0 ? 0 : (deg(Math.atan2(b, a)) + 360) % 360)
  const h1p = h(b1, a1p)
  const h2p = h(b2, a2p)
  const dLp = L2 - L1
  const dCp = C2p - C1p
  let dhp = 0

  if (C1p * C2p !== 0) {
    dhp = h2p - h1p
    dhp = dhp > 180 ? dhp - 360 : dhp < -180 ? dhp + 360 : dhp
  }

  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2))
  const meanL = (L1 + L2) / 2
  const meanCp = (C1p + C2p) / 2
  let meanhp = h1p + h2p

  if (C1p * C2p === 0) {
    meanhp = h1p + h2p
  } else if (Math.abs(h1p - h2p) <= 180) {
    meanhp = (h1p + h2p) / 2
  } else {
    meanhp = (h1p + h2p + (h1p + h2p < 360 ? 360 : -360)) / 2
  }

  const T = 1 - 0.17 * Math.cos(rad(meanhp - 30)) + 0.24 * Math.cos(rad(2 * meanhp)) + 0.32 * Math.cos(rad(3 * meanhp + 6)) - 0.2 * Math.cos(rad(4 * meanhp - 63))
  const dTheta = 30 * Math.exp(-(((meanhp - 275) / 25) ** 2))
  const Rc = 2 * Math.sqrt(meanCp ** 7 / (meanCp ** 7 + 25 ** 7))
  const Sl = 1 + (0.015 * (meanL - 50) ** 2) / Math.sqrt(20 + (meanL - 50) ** 2)
  const Sc = 1 + 0.045 * meanCp
  const Sh = 1 + 0.015 * meanCp * T
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc

  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))
}

// The rows that carry a wash of their own (the classes their pages or Vuetify give them) and the wash. appearance.scss settles each one's hover with a `.<class>:hover` rule; for a class it does not settle, the hover wash layers over the row's own, and that composition is measured too.
const WASHED_ROWS = [
  ['picked row', ['v-data-table__selected', 'is-selected-row', 'selected-row'], 'rows.selected'],
  ['compared row that differs', ['compare-differs'], 'rows.differs'],
  ['focused row, dark band of the hatching', ['is-focus-row'], 'rows.stripe'],
  ['focused row, light band of the hatching', ['is-focus-row'], 'rows.stripeSoft'],
]
const STYLESHEET = join(__dirname, '..', 'src', 'renderer', 'styles', 'appearance.scss')
const readSource = () => fs.readFileSync(STYLESHEET, 'utf8')

// The mark after a figure: its icon, the elements whose opacity dims it, and Vuetify's own icon ink of each theme, which is drawn where the style declares no colour.
const MARK_FILE = join(__dirname, '..', 'src', 'renderer', 'components', 'page', 'ProvenanceMark.vue')
const MARK_ICON = '.provenance-mark .provenance-mark__icon'
const MARK_DIMMERS = ['.provenance-mark', MARK_ICON]
const VUETIFY_ICON_INK = { light: 'rgba(0, 0, 0, 0.54)', dark: '#ffffff' }
// The rules that hand the mark in a chip the chip's ink (both have to, since the icon inherits from the button it sits in), and Vuetify's fill of a chip without a colour (`chips` of its two themes).
const MARK_CHIP_RULES = ['.v-chip .provenance-mark .provenance-mark__icon', '.v-chip .provenance-mark ::v-deep .ae-help-popover__trigger']
const VUETIFY_CHIP_FILL = { light: '#e0e0e0', dark: '#555555' }
const readMarkStyle = () => sass.compileString(/<style lang="scss" scoped>([\s\S]*?)<\/style>/.exec(fs.readFileSync(MARK_FILE, 'utf8'))[1]).css

// The Galaxy Map page, whose `createMenu` the gate runs for the options it hands the menu library (icon ink, wedge colours): the method's source is cut out of the page and executed with a stub for `graph.cxtmenu` and a stand-in `this` that carries the preset, so a comment, a string or an explicit white cannot pass for the live option. The library draws icons white where `itemColor` is not given.
const MAP_PAGE = join(__dirname, '..', 'src', 'renderer', 'pages', 'map.vue')
const readMapSource = () => fs.readFileSync(MAP_PAGE, 'utf8')
const MENU_LIBRARY_INK = '#ffffff'
const MENU_INK_NAMES = { white: '#ffffff', black: '#000000' }
const MENU_APPEARANCE_IMPORT = /^import \{[^}]*\bMAP_MENU\b[^}]*\} from '\.\.\/utilities\/appearance'$/m

// How the count of a research field gets its colour: the status style carries the available status colour made readable on the washes (`--st-available-text`, `STATUS_TEXT` in utilities/appearance-contrast.js, the colour the gate measures) and the count is drawn in it and not in the status colour itself, which reads under 4.5:1 on the washes of several presets.
const COMPONENT_FILES = { status: join(__dirname, '..', 'src', 'renderer', 'components', 'research', 'status-style.js'), fields: join(__dirname, '..', 'src', 'renderer', 'components', 'research', 'FieldsView.vue') }
const readComponents = () => Object.fromEntries(Object.entries(COMPONENT_FILES).map(([name, file]) => [name, fs.readFileSync(file, 'utf8')]))
const COMPONENT_WIRING = [
  ['the status style takes the available colour from AVAILABLE_STATUS_SLOT', 'status', /theme\.categorical\[AVAILABLE_STATUS_SLOT\]/],
  ['the status style carries --st-available-text as readableWashText of the available colour', 'status', /'--st-available-text': readableWashText\(appearance, colors\[AVAILABLE\]\)/],
  ['the count of a research field (.rail-now) is drawn in --st-available-text', 'fields', /\.rail-now \{[^}]*color: var\(--st-available-text\);/],
]

const menuOptions = (mapSource, appearance, MAP_MENU) => {
  if (!MENU_APPEARANCE_IMPORT.test(mapSource)) {
    throw new Error('pages/map.vue does not import MAP_MENU from utilities/appearance')
  }

  const lines = mapSource.split('\n')
  const start = lines.findIndex((line) => /^ {4}createMenu\(\) \{$/.test(line))
  const end = lines.findIndex((line, index) => index > start && line === '    },')
  const rgba = lines.find((line) => /^const rgba = /.test(line))

  if (start < 0 || end < 0 || !rgba) {
    throw new Error('pages/map.vue has no createMenu method or no rgba helper the gate can read')
  }

  let options = null
  const page = {
    menu: null,
    graph: { cxtmenu: (given) => { options = given; return { destroy: () => {} } } },
    theme: { primary: appearance.focus.primary, categorical: appearance.charts.categorical },
    appearance,
  }

  const { createMenu } = vm.compileFunction(`${rgba}\nreturn ({\n${lines.slice(start, end + 1).join('\n')}\n})`, ['MAP_MENU'])(MAP_MENU)

  createMenu.call(page)

  if (!options) {
    throw new Error('createMenu in pages/map.vue did not hand options to graph.cxtmenu')
  }

  return options
}

const compileStylesheet = (source) => sass.compileString(source).css

// The rules of a compiled stylesheet that set `color`: the selectors of each (whitespace normalised), the last colour it declares and whether that one is `!important`.
const parseRules = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors, body]) => {
  const color = body.split(';').map((declaration) => declaration.split(/:(.*)/s)).filter(([property]) => property.trim() === 'color').pop()

  return color ? [{ selectors: selectors.split(',').map((selector) => selector.replace(/\s+/g, ' ').trim()), value: color[1].replace(/!important\s*$/, '').trim(), important: /!important\s*$/.test(color[1]) }] : []
})

// The last rule that lists the selector exactly as written, or null: the colour the stylesheet finally draws for it.
const declaredColor = (rules, selector) => rules.filter((rule) => rule.selectors.includes(selector)).pop() || null

// The value the compiled stylesheet finally declares for a property of a selector (the selector as the stylesheet lists it, whitespace normalised), or null.
const declaredProperty = (css, selector, property) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selectors, body]) => selectors.split(',').some((candidate) => candidate.replace(/\s+/g, ' ').trim() === selector) && new RegExp(`(?:^|[;\\s])${property}\\s*:`).test(body)).map(([, , body]) => new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`).exec(body)[1].trim()).pop() || null

// The mark drawn on every surface the secondary text is measured on (`measured`, of `measureAppearance`): one row for its contrast and one for its standing behind that text.
const measureMark = (css, appearance, style, measured) => {
  const { GRAPHIC, parseColor, over, ratio, hex } = contrast
  const declared = declaredProperty(css, MARK_ICON, 'color')
  const ink = parseColor(declared === null ? VUETIFY_ICON_INK[appearance.mode] : resolveVariable(declared, style))
  const opacity = MARK_DIMMERS.reduce((product, selector) => product * Number(declaredProperty(css, selector, 'opacity') ?? 1), 1)
  const card = parseColor(appearance.surfaces.card)
  const inherits = MARK_CHIP_RULES.every((selector) => declaredProperty(css, selector, 'color') === 'inherit')
  const chips = [['a grey', appearance.inks.text, VUETIFY_CHIP_FILL[appearance.mode]], ...measured.fills.filter(({ surfacePath }) => surfacePath).map(({ label, foreground, surface }) => [`a ${label}`, foreground, surface])].map(([fill, text, color]) => {
    const surface = over(parseColor(color), card)
    const chipInk = inherits ? parseColor(text) : ink
    const drawn = over({ ...chipInk, a: chipInk.a * opacity }, surface)
    const value = ratio(drawn, surface)

    return { label: `Mark in ${fill} chip`, foreground: hex(drawn), surface: hex(surface), ratio: value, minimum: GRAPHIC, pass: value >= GRAPHIC }
  })

  return [...chips, ...[...measured.text, ...measured.rows].filter(({ path }) => path === 'inks.textMuted').flatMap((text) => {
    const surface = over(parseColor(text.surface), card)
    const drawn = over({ ...ink, a: ink.a * opacity }, surface)
    const value = ratio(drawn, surface)
    const where = text.layers ? text.label.replace(/^.*? on a /, '') : text.surfacePath.split('.')[1]
    const row = { foreground: hex(drawn), surface: hex(surface), ratio: value }

    return [{ ...row, label: `Mark after a figure (${where})`, minimum: GRAPHIC, pass: value >= GRAPHIC }, { ...row, label: `Mark after a figure behind the secondary text (${where})`, maximum: text.ratio, pass: value <= text.ratio }]
  })]
}

// The selector of the stylesheet's link rule as the compiled stylesheet writes it, and the `text-decoration-line` the stylesheet finally declares for a selector, or null.
const LINK_SELECTOR = '.v-application[style*="--ae-link-line"] a:not([class^=v-]):not([class*=" v-"])'
const declaredLine = (css, selector) => declaredProperty(css, selector, 'text-decoration-line')

// A `var(--name)` colour as the root element sets it for the appearance (`appearanceStyle`); any other value as it stands.
const resolveVariable = (value, style) => {
  const variable = /^var\((--[\w-]+)\)$/.exec(value)

  return variable ? style[variable[1]] : value
}

// A mutation applies where its pattern matches: a global one everywhere it does, any other exactly once, so that the first of several matches cannot be the wrong one. A pattern that does not apply makes the mutation invalid.
const replaceOnce = (source, pattern, replacement) => {
  const matches = (source.match(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)) || []).length

  if (matches === 0 || (!pattern.global && matches > 1)) {
    throw new Error(`The self-test mutation does not apply: ${pattern} ${matches === 0 ? 'is not in' : `matches ${matches} times in`} the source it mutates`)
  }

  return source.replace(pattern, replacement)
}

// The selectors of appearance.scss that draw a filled primary button's and avatar's text, and Vuetify's own ink of them where the stylesheet declares none; `inks.onFill` has to be 4.5:1 on `focus.primary`.
const FILL_RULES = [
  ['filled primary button', '.v-application .v-btn:not(.v-btn--outlined):not(.v-btn--text):not(.v-btn--disabled).primary'],
  ['primary avatar', '.v-application .v-avatar.primary'],
]
const VUETIFY_FILL_INK = '#ffffff'

// Vuetify's own text colours of each theme (a baseline preset keeps them; the other theme of an adaptation does too).
const VUETIFY_TEXT = { light: { text: 'rgba(0, 0, 0, 0.87)', textMuted: 'rgba(0, 0, 0, 0.6)' }, dark: { text: '#ffffff', textMuted: 'rgba(255, 255, 255, 0.7)' } }

const ON_COLOR_VARIABLES = { onColor: '--ae-on-color', onSnackbar: '--ae-on-snackbar' }

// The selectors of appearance.scss that draw the ink on such a surface (`{name}` is the colour), and the ordinary text ink rules that apply to the same elements where those are missing.
const COLOUR_SHEET = '.v-application .v-sheet.theme--dark.{name}:not(.v-snack__wrapper)'
const COLOUR_SNACKBAR = '.v-application .v-snack__wrapper.v-sheet.theme--dark.{name}'
const COLOUR_BUTTON = ' .v-btn:not(.v-btn--disabled):not(.v-btn--has-bg)'
const ORDINARY_SHEET = '.v-sheet:not(.v-snack__wrapper).theme--dark'
const ORDINARY_BUTTON = '.v-btn:not(.v-btn--has-bg):not(.v-btn--icon).theme--dark'

// The selectors of appearance.scss that draw Vuetify's text in `inks.text` (`text`) or `inks.textMuted` (`muted`) for a theme, as the stylesheet lists them, and whether the rule is `!important`. Each states the disabled state it leaves to Vuetify; dropping one of those, or a selector, is a failure.
const INK_RULES = [
  ['.v-application.theme--{theme}', 'text'],
  ['.v-sheet:not(.v-snack__wrapper).theme--{theme}', 'text'],
  ['.v-card.theme--{theme}', 'text'],
  ['.v-list.theme--{theme}', 'text'],
  ['.v-list-item:not(.v-list-item--active):not(.v-list-item--disabled).theme--{theme}', 'text'],
  ['.v-input:not(.v-input--is-disabled).theme--{theme}', 'text'],
  ['.v-input:not(.v-input--is-disabled).theme--{theme} input', 'text'],
  ['.v-input:not(.v-input--is-disabled).theme--{theme} textarea', 'text'],
  ['.v-select:not(.v-input--is-disabled).theme--{theme} .v-select__selections', 'text'],
  ['.v-chip.theme--{theme}', 'text'],
  ['.v-data-table.theme--{theme}', 'text'],
  ['.v-data-table.theme--{theme} .v-data-table-header th.sortable:hover', 'text'],
  ['.v-data-table.theme--{theme} .v-data-table-header th.sortable.active', 'text'],
  ['.v-expansion-panels.theme--{theme} .v-expansion-panel:not(.v-expansion-panel--disabled)', 'text'],
  ['.v-footer.theme--{theme}', 'text'],
  ['.v-pagination.theme--{theme} .v-pagination__item:not(.v-pagination__item--active)', 'text'],
  ['.v-btn:not(.v-btn--has-bg):not(.v-btn--icon).theme--{theme}', 'text'],
  ['.v-application.theme--{theme} .text--primary', 'text', true],
  ['.v-subheader.theme--{theme}', 'muted'],
  ['.v-list-item:not(.v-list-item--disabled).theme--{theme} .v-list-item__subtitle', 'muted'],
  ['.v-list-item:not(.v-list-item--disabled).theme--{theme} .v-list-item__action-text', 'muted'],
  ['.v-label:not(.v-label--is-disabled).theme--{theme}', 'muted'],
  ['.v-messages.theme--{theme}', 'muted'],
  ['.v-counter.theme--{theme}', 'muted'],
  ['.v-card.theme--{theme} > .v-card__text', 'muted'],
  ['.v-card.theme--{theme} > .v-card__subtitle', 'muted'],
  ['.v-data-table.theme--{theme} > .v-data-table__wrapper > table > thead > tr > th', 'muted'],
  ['.v-file-input.theme--{theme} .v-file-input__text--placeholder', 'muted'],
  ['.v-application.theme--{theme} .text--secondary', 'muted', true],
]

const THEMES = ['light', 'dark']

// The selectors of appearance.scss that draw the surface of a Vuetify sheet in the card (`{theme}`), where the section colours and the text of the lists and panels are measured; one the stylesheet leaves out keeps Vuetify's #1e1e1e or #ffffff.
const SURFACE_RULES = ['.v-card.theme--{theme}', '.v-data-table.theme--{theme}', '.v-list.theme--{theme}', '.v-expansion-panels.theme--{theme} .v-expansion-panel']

// The selectors of appearance.scss that hold every state of the overlay of a list entry but the hovered one to `LIST_VEIL`, the rule that gives the entry the keyboard highlights the ring a focused one has, and the two rules that give the chosen entry its bar (the wider one for a chosen entry that is also highlighted, whose ring is drawn over the first 2px).
const LIST_ENTRY = '.v-application .v-list .v-list-item'
const VEIL_RULES = [':focus::before', '.v-list-item--active::before', '.v-list-item--active:hover::before', '.v-list-item--active:focus::before', '.v-list-item--highlighted::before'].map((tail) => `${LIST_ENTRY}.theme--{theme}${tail}`)
const RING_RULE = { selector: '.v-application .v-list .v-list-item--highlighted', property: 'outline', expected: '2px solid var(--ae-primary)' }
const BAR_RULES = [{ selector: '.v-application .v-list .v-list-item--active', property: 'box-shadow', expected: 'inset 3px 0 0 var(--ae-primary)' }, { selector: '.v-application .v-list .v-list-item--active.v-list-item--highlighted', property: 'box-shadow', expected: 'inset 5px 0 0 var(--ae-primary)' }]

// Measured nowhere, and why.
const EXCEPTIONS = [
  ['surfaces.border', 'Hairlines between regions repeat a boundary the layout already gives; decorative.'],
  ['surfaces.rule', 'The hairline under a table head; decorative.'],
  ['surfaces.track and surfaces.trackSoft', 'The empty part of a meter and a chip fill: the filled part and the figure beside it carry the value; decorative.'],
  ['charts.axis (axis line, gridlines at 60%)', 'Tick labels (measured at 4.5:1) and the tooltip carry every value; gridlines and the axis line are decorative guides.'],
  ['rows.selected, rows.differs, rows.stripe, rows.stripeSoft, focus.hover as colours', 'Washes under content, so their own contrast is not the point; what is measured is the text on them ("Text on table row washes"). The compared row also carries a mark (3:1, measured) and a dot, the selected row a bar on its left edge, a rule along its cells and a bar on its last cell in the focus colour (3:1, measured).'],
  ['washes.*', 'Alphas of a section colour behind an active item; the item also carries the section icon, label and weight.'],
  ['Disabled controls (Vuetify disabled opacity)', 'Exempt under WCAG 1.4.3 and 1.4.11: inactive components. Disabled text is held at 2.5:1 or more as a legibility floor ("Disabled text"); a disabled button, which Vuetify draws fainter, is only exempt.'],
  ['Stars, planet terrain, orbit lines in the stars\' colour', 'Physical colours that depict the world, not a meaning; named in the legend by their label.'],
  ['Dark and Light, text and icons on the surfaces Vuetify\'s named colours fill (toolbar, snackbar)', 'The baselines keep Vuetify\'s own white, as before presets: on the primary and severity colours of Dark it is 2.4:1 to 3.2:1 (Light 5.0:1 to 6.6:1). Not measured and not changed, so that Light and Dark render as they did; only a preset with a `reference` is measured.'],
  ['A snackbar with no colour (Vuetify draws it at 87% white on a dark grey; the app always sets one), icons, tabs, placeholders, the text of a filled button in another colour than the primary (Vuetify colours)', 'appearance.scss leaves them on Vuetify\'s own colours: an icon is white on the dark theme and 54% black on the light one, an inactive tab 60% of the base ink, a placeholder 38 to 50%; the preset\'s text inks are not drawn in them, so the text rows above do not measure them.'],
  ['Hue independence of series, warning levels and selection', 'Measured: each categorical slot has its own colour, marker, dash and pattern, a preset with an edgeless card has an outline of 3:1, and a preset whose links are not told from its text by colour underlines them. Not measured, because the gate renders no page: that the renderers draw the markers, dashes and patterns (components/charts), that a warning level carries an icon and a label (utilities/warnings), a selected row a 3px bar and a rule, a pressed button a 3px bar, and that the system view\'s jump points differ in lightness and a gate gets a square outline.'],
]

const analyse = ({ resolveAppearance, listAppearances, SERIES_ENCODINGS, appearanceStyle, MAP_MENU }, options = {}) => {
  const results = []
  const appearances = options.preset ? [resolveAppearance(options.preset)] : listAppearances()
  const stylesheet = options.stylesheet === undefined ? compileStylesheet(readSource()) : options.stylesheet
  const rules = parseRules(stylesheet)
  const mapSource = options.mapSource === undefined ? readMapSource() : options.mapSource
  const components = options.components === undefined ? readComponents() : options.components
  const markStyle = readMarkStyle()

  appearances.forEach((appearance) => {
    const { TEXT, GRAPHIC, VUETIFY_ON_COLOR, parseColor, over, ratio, hex, at, measureAppearance, measureNamedFills } = contrast
    const card = parseColor(appearance.surfaces.card)
    const resolve = (path) => {
      const color = parseColor(at(appearance, path))

      return color.a < 1 ? over(color, card) : color
    }

    const layered = WASHED_ROWS.flatMap(([state, classes, wash]) => {
      const unsettled = classes.filter((name) => !stylesheet.includes(`.${name}:hover`))

      return unsettled.length ? [[`hovered ${state}, washes layered (${unsettled.join(', ')})`, ['focus.hover', wash]]] : []
    })

    const surfaceRules = SURFACE_RULES.flatMap((template) => THEMES.map((theme) => {
      const selector = template.replace('{theme}', theme)
      const declared = declaredProperty(stylesheet, selector, 'background-color')

      return { selector, expected: 'var(--ae-card)', declared, pass: declared === 'var(--ae-card)' }
    }))
    const veilRules = THEMES.flatMap((theme) => [...VEIL_RULES.map((template) => ({ selector: template.replace('{theme}', theme), property: 'opacity', expected: String(contrast.LIST_VEIL[theme]) })), RING_RULE, ...BAR_RULES]).map((row) => {
      const declared = declaredProperty(stylesheet, row.selector, row.property)

      return { ...row, declared, pass: declared !== null && (row.property === 'opacity' ? Number(declared) === Number(row.expected) : declared === row.expected) }
    })
    const mine = veilRules.filter((row) => row.property === 'opacity' && row.selector.includes(`.theme--${appearance.mode}`))
    const listVeil = mine.every((row) => row.declared !== null && Number.isFinite(Number(row.declared))) ? Math.max(...mine.map((row) => Number(row.declared))) : contrast.VUETIFY_LIST_STATES[appearance.mode].pressed
    const measured = measureAppearance(appearance, { extraRowStates: layered, listVeil })
    const report = { id: appearance.id, name: appearance.name, key: appearance.key, slotCount: appearance.charts.categorical.length, text: measured.text, graphics: measured.graphics, rows: measured.rows, categorical: measured.categorical, sections: measured.sections, sectionWashes: measured.sectionWashes, washText: measured.washText, listText: measured.listText, sectionText: measured.sectionText, cvd: [], selection: [], disabled: measured.disabled, inkRules: [], surfaceRules, veilRules, inkTokens: [], colourSurfaces: [], menu: [], encodings: null }

    if (appearance.reference) {
      WARNING_LEVELS.forEach((level) => {
        const value = deltaE(parseColor(appearance.focus.primary), parseColor(appearance.severity[level]))

        report.selection.push({ label: `Selection colour against the ${level} severity`, foreground: appearance.focus.primary, surface: appearance.severity[level], ratio: value, minimum: SELECTION_DELTA, pass: value >= SELECTION_DELTA })
      })
    }

    const menuLabel = 'Map right-click menu icon'
    const menuFailure = (error) => report.menu.push({ label: 'Map right-click menu options', message: error.message, syntax: error instanceof SyntaxError, ratio: 0, minimum: GRAPHIC, pass: false })
    let menu = null

    try {
      menu = menuOptions(mapSource, appearance, MAP_MENU)
    } catch (error) {
      menuFailure(error)
    }

    if (menu) {
      const ink = menu.itemColor === undefined ? MENU_LIBRARY_INK : menu.itemColor

      try {
        const wedge = over(parseColor(menu.fillColor), parseColor(appearance.surfaces.background))
        const activeWedge = over(parseColor(menu.activeFillColor), wedge)

        ;[[`${menuLabel} on its wedge (the primary colour over the page)`, wedge], [`${menuLabel} on the wedge under the pointer (a categorical slot over the wedge)`, activeWedge]].forEach(([label, surface]) => {
          const value = ratio(over(parseColor(MENU_INK_NAMES[ink] || ink), surface), surface)

          report.menu.push({ label, foreground: String(ink), surface: hex(surface), ratio: value, minimum: GRAPHIC, pass: value >= GRAPHIC })
        })
      } catch (error) {
        menuFailure(error)
      }
    }

    const edgeless = appearance.reference ? ['surfaces.card', 'surfaces.chrome'].filter((path) => hex(resolve(path)) === hex(resolve('surfaces.background'))) : []

    if (edgeless.length) {
      const outline = ratio(resolve('surfaces.border'), resolve('surfaces.background'))

      report.graphics.push({ label: `Outline of a card or rail with the page's colour, its only edge (${edgeless.map((path) => path.split('.')[1]).join(', ')})`, foreground: appearance.surfaces.border, surface: appearance.surfaces.background, surfacePath: 'surfaces.background', ratio: outline, minimum: GRAPHIC, pass: outline >= GRAPHIC })
    }

    const encodings = SERIES_ENCODINGS
    const unique = (key) => new Set(encodings.map((encoding) => JSON.stringify(encoding[key]))).size === encodings.length
    report.fills = measured.fills

    FILL_RULES.forEach(([label, selector]) => {
      const rule = declaredColor(rules, selector)
      const ink = rule ? resolveVariable(rule.value, appearanceStyle(appearance)) : VUETIFY_FILL_INK
      const background = resolve('focus.primary')
      let value = 0

      try {
        value = ratio(over(parseColor(ink), background), background)
      } catch (error) {
        value = 0
      }

      report.fills.push({ label: `${label} (appearance.scss draws ${rule ? rule.value : 'nothing, so Vuetify draws white'})`, foreground: String(ink), surface: appearance.focus.primary, ratio: value, minimum: TEXT, pass: value >= TEXT })
    })

    const style = appearanceStyle(appearance)

    report.mark = measureMark(markStyle, appearance, style, measured)

    const linkDelta = Math.min(deltaE(resolve('focus.primary'), resolve('inks.body')), deltaE(resolve('focus.primary'), resolve('inks.text')))
    const linkLine = declaredLine(stylesheet, LINK_SELECTOR)

    report.links = { delta: linkDelta, variable: style['--ae-link-line'] || null, rule: linkLine, pass: linkDelta >= SELECTION_DELTA || (style['--ae-link-line'] === 'underline' && linkLine === 'var(--ae-link-line)') }

    report.inkRules = INK_RULES.flatMap(([template, kind, important]) => THEMES.map((theme) => {
      const selector = template.replace('{theme}', theme)
      const expected = `var(--ae-text-${kind === 'muted' ? 'muted-' : ''}${theme})`
      const rule = declaredColor(rules, selector)

      return { selector, expected, declared: rule && rule.value, pass: Boolean(rule) && rule.value === expected && rule.important === Boolean(important) }
    }))

    THEMES.forEach((theme) => [['text', 'text'], ['muted', 'textMuted']].forEach(([kind, token]) => {
      const variable = `--ae-text-${kind === 'muted' ? 'muted-' : ''}${theme}`
      const expected = theme === appearance.mode ? appearance.inks[token] : VUETIFY_TEXT[theme][token]

      report.inkTokens.push({ message: `${variable} is ${style[variable]}, not ${expected} (${theme === appearance.mode ? `the preset's inks.${token}` : `Vuetify's own on the ${theme} theme`})`, pass: style[variable] === expected })

      if (!appearance.reference && theme === appearance.mode) {
        report.inkTokens.push({ message: `inks.${token} ${appearance.inks[token]} is not Vuetify's ${VUETIFY_TEXT[theme][token]}, which the ${appearance.mode} baseline keeps`, pass: appearance.inks[token] === VUETIFY_TEXT[theme][token] })
      }
    }))

    Object.entries(ON_COLOR_VARIABLES).forEach(([token, variable]) => {
      report.inkTokens.push({ message: `${variable} is ${style[variable]}, not inks.${token} ${appearance.inks[token]}`, pass: style[variable] === appearance.inks[token] })

      if (!appearance.reference) {
        report.inkTokens.push({ message: `inks.${token} ${appearance.inks[token]} is not Vuetify's ${VUETIFY_ON_COLOR[token]}, which the ${appearance.mode} baseline keeps`, pass: appearance.inks[token] === VUETIFY_ON_COLOR[token] })
      }
    })

    COMPONENT_WIRING.forEach(([what, file, pattern]) => {
      report.inkTokens.push({ message: `${what} (components/research/${COMPONENT_FILES[file].split(/[\\/]/).pop()}) does not hold`, pass: pattern.test(components[file]) })
    })

    if (appearance.reference) {
      const declared = (selector, name) => {
        const rule = declaredColor(rules, selector.split('{name}').join(name))

        return rule && rule.value
      }
      const ordinary = (selector) => declared(selector, '') || VUETIFY_ON_COLOR.onColor

      report.colourSurfaces = measureNamedFills(appearance, (name) => {
        const own = (selector, fallback, parent) => {
          const found = declared(selector, name)
          const drawn = found === null ? fallback : found

          return drawn === 'inherit' ? parent : drawn
        }
        const title = own(COLOUR_SHEET, ordinary(ORDINARY_SHEET), null)
        const textButton = own(COLOUR_SHEET + COLOUR_BUTTON, VUETIFY_ON_COLOR.onColor, title)
        const icon = own(COLOUR_SHEET + ' .v-icon', VUETIFY_ON_COLOR.onColor, title)
        const buttonIcon = own(COLOUR_SHEET + ' .v-icon', VUETIFY_ON_COLOR.onColor, textButton)
        const message = own(COLOUR_SNACKBAR, VUETIFY_ON_COLOR.onSnackbar, null)
        const snackbarButton = own(COLOUR_SNACKBAR + COLOUR_BUTTON, ordinary(ORDINARY_BUTTON), message)

        return { title, textButton, icon, buttonIcon, message, snackbarButton }
      }, (drawn) => resolveVariable(drawn, style))
    }

    report.encodings = { slots: encodings.length, markers: unique('marker'), dashes: unique('dash'), patterns: unique('pattern'), colours: new Set(appearance.charts.categorical.map((color) => color.toLowerCase())).size === appearance.charts.categorical.length }
    Object.entries(MACHADO).concat([['normal vision', null]]).forEach(([vision, matrix]) => {
      const seen = appearance.charts.categorical.map((color) => (matrix ? simulate(parseColor(color), matrix) : parseColor(color)))
      let any = { delta: Infinity, pair: null }
      let neighbour = { delta: Infinity, pair: null }

      for (let first = 0; first < seen.length; first++) {
        for (let second = first + 1; second < seen.length; second++) {
          const delta = deltaE(seen[first], seen[second])

          if (delta < any.delta) {
            any = { delta, pair: [first, second] }
          }

          if (second === first + 1 && delta < neighbour.delta) {
            neighbour = { delta, pair: [first, second] }
          }
        }
      }

      report.cvd.push({ vision, any, neighbour, simulated: seen.map(hex) })
    })

    results.push(report)
  })

  return results
}

const ROW_SETS = ['text', 'graphics', 'rows', 'mark', 'categorical', 'sections', 'sectionWashes', 'washText', 'listText', 'sectionText', 'selection', 'disabled', 'fills', 'inkRules', 'colourSurfaces', 'menu', 'inkTokens', 'surfaceRules', 'veilRules']

const failures = (reports) => reports.flatMap((report) => [
  ...report.text.filter((row) => !row.pass).map((row) => `${report.id}: ${row.label} ${row.foreground} on ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1`),
  ...report.graphics.filter((row) => !row.pass).map((row) => `${report.id}: ${row.label} ${row.foreground} on ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1`),
  ...report.rows.filter((row) => !row.pass).map((row) => `${report.id}: ${row.label} ${row.foreground} on ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1`),
  ...report.mark.filter((row) => !row.pass).map((row) => `${report.id}: ${row.label} ${row.foreground} on ${row.surface} is ${row.ratio.toFixed(2)}:1, ${row.minimum ? `under ${row.minimum}:1` : `above ${row.maximum.toFixed(2)}:1`}`),
  ...report.categorical.filter((row) => !row.pass).map((row) => `${report.id}: slot ${row.slot} ${row.color} on ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1 (a marker or pattern does not stand in for the colour)`),
  ...report.sections.filter((row) => !row.pass).map((row) => `${report.id}: ${row.section === null ? 'the neutral section accent (accents off)' : `section ${row.section} accent (${row.mode})`} ${row.color} on ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1 (a label and an icon tell the section, but its colour must still be seen)`),
  ...report.sectionWashes.filter((row) => !row.pass).map((row) => `${report.id}: ${row.section === null ? 'the neutral section accent (accents off)' : `section ${row.section} accent (${row.mode})`} ${row.color} on its ${row.state} over the ${row.surfacePath.split('.')[1]}, ${row.surface}, is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1 (the icon of a rail pill, the dot of the current step and the icon plate of a flyout or palette row are drawn on it)`),
  ...report.washText.filter((row) => !row.pass).map((row) => `${report.id}: ${row.ink} ${row.foreground} on ${row.section === null ? 'the neutral section accent' : `section ${row.section}`}'s ${row.state} (${row.mode}) over the ${row.surfacePath.split('.')[1]}, ${row.surface}, is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1 (the text of the flyout's active entry, the Empires list, a research row, a panel count or a legend row sits on it)`),
  ...report.listText.filter((row) => !row.pass).map((row) => `${report.id}: ${row.ink} ${row.foreground} on the ${row.state} of a list over the card, ${row.surface} (the overlay ${row.overlay} at ${row.opacity}), is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1 (the text of a dropdown's or a menu's entry sits on it)`),
  ...report.sectionText.filter((row) => !row.pass).map((row) => `${report.id}: ${row.section === null ? 'the neutral section accent as text (accents off)' : `section ${row.section} accent as text (${row.mode})`} ${row.color} on the ${row.surfacePath.split('.')[1]} (${row.state}) ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1 (the colour of a title, a label or an active tab is the accent made readable, not the accent)`),
  ...report.selection.filter((row) => !row.pass).map((row) => `${report.id}: ${row.label} ${row.foreground} against ${row.surface} differs by only ${row.ratio.toFixed(1)}, under ${row.minimum}`),
  ...report.disabled.filter((row) => !row.pass).map((row) => `${report.id}: ${row.label} ${row.foreground} on ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1`),
  ...report.fills.filter((row) => !row.pass).map((row) => `${report.id}: text ${row.foreground} on the ${row.label} fill ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1`),
  ...report.inkRules.filter((row) => !row.pass).map((row) => `${report.id}: ${row.selector} draws ${row.declared || 'Vuetify\'s own colour'}, not ${row.expected}`),
  ...report.colourSurfaces.filter((row) => !row.pass).map((row) => `${report.id}: ${row.label} ${row.foreground} on ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1`),
  ...report.menu.filter((row) => !row.pass).map((row) => `${report.id}: ${row.message || `${row.label} ${row.foreground} on ${row.surface} is ${row.ratio.toFixed(2)}:1, under ${row.minimum}:1`}`),
  ...report.inkTokens.filter((row) => !row.pass).map((row) => `${report.id}: ${row.message}`),
  ...report.surfaceRules.filter((row) => !row.pass).map((row) => `${report.id}: ${row.selector} draws ${row.declared || 'Vuetify\'s own surface'}, not ${row.expected}`),
  ...report.veilRules.filter((row) => !row.pass).map((row) => `${report.id}: ${row.selector} declares ${row.property} ${row.declared || 'nothing'}, not ${row.expected} (a list entry keeps the hovered entry's overlay in every state, the keyboard's ring and the chosen entry's bar)`),
  ...(report.encodings.markers && report.encodings.dashes && report.encodings.patterns && report.encodings.slots === report.slotCount ? [] : [`${report.id}: the series encodings do not give each of the ${report.slotCount} slots its own marker, dash and pattern`]),
  ...report.encodings.colours ? [] : [`${report.id}: two categorical slots are the same colour, so a series cannot be told which slot it is, and they would share a marker, a dash and a pattern`],
  ...report.links.pass ? [] : [`${report.id}: links are ${report.links.delta.toFixed(1)} CIEDE2000 from the text ink, under ${SELECTION_DELTA}, and have no other cue: --ae-link-line is ${report.links.variable || 'not set'} and the stylesheet's link rule draws ${report.links.rule || 'nothing'}`],
  ...report.cvd.filter((row) => row.vision !== 'normal vision' && row.neighbour.delta < CVD_NEIGHBOUR_DELTA).map((row) => `${report.id}: ${row.vision}: neighbouring slots ${row.neighbour.pair.join(' and ')} differ by only ${row.neighbour.delta.toFixed(1)}`),
])

const format = (reports, verbose) => {
  const lines = []
  const mark = (pass) => (pass ? 'ok  ' : 'FAIL')

  reports.forEach((report) => {
    lines.push(`\n== ${report.name} (${report.key}) ==`)
    lines.push('Text, minimum 4.5:1')
    report.text.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.label}: ${row.foreground} on ${row.surfacePath.split('.')[1]} ${row.surface}`))
    lines.push('Essential graphics and state cues, minimum 3:1 (map names 4.5:1, jump links 1.5:1, grid dots 1.1:1)')
    report.graphics.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.label}: ${row.foreground} on ${row.surfacePath.split('.')[1]} ${row.surface}`))
    lines.push('Text on table row washes (the card under the wash), minimum 4.5:1')
    report.rows.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.label}: ${row.foreground} on ${row.surface}`))
    lines.push('The mark after a figure, minimum 3:1 and at most the secondary text beside it')
    report.mark.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.label}: ${row.foreground} on ${row.surface}${row.maximum ? `, text ${row.maximum.toFixed(2)}` : ''}`))
    lines.push('Categorical slots against the card and the page, minimum 3:1 (the encodings come on top of the colour, they do not replace it)')
    report.categorical.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  slot ${row.slot}: ${row.color} on ${row.surfacePath.split('.')[1]} ${row.surface}`))
    lines.push('Section accents (on, restrained, and the neutral accent of the off mode) against the card and the page, minimum 3:1')
    report.sections.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.section === null ? 'neutral' : `section ${row.section}`} (${row.mode}): ${row.color} on ${row.surfacePath.split('.')[1]} ${row.surface}`))
    lines.push('Section accents on their own washes (the active and the hover wash of the accent over the page, the card and the chrome, and the icon plate of a flyout or palette row over the active wash or the hover colour of its row: the rail pill, the current step of the trail, the flyout, the palette), minimum 3:1')
    report.sectionWashes.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.section === null ? 'neutral' : `section ${row.section}`} (${row.mode}): ${row.color} on its ${row.state} over the ${row.surfacePath.split('.')[1]} ${row.surface}`))
    lines.push('Section accents as text (the accent made readable: titles, labels, the active tab) on the page, the card and the chrome, plain, under the hover wash and under a wash of the colour itself, minimum 4.5:1')
    report.sectionText.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.section === null ? 'neutral' : `section ${row.section}`} (${row.mode}): ${row.color} on ${row.surfacePath.split('.')[1]} ${row.state} ${row.surface}`))
    lines.push('Text of the page on the section washes (the active and the hover wash, one over another, on the page, the card and the chrome), minimum 4.5:1')
    report.washText.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.section === null ? 'neutral' : `section ${row.section}`} (${row.mode}): ${row.ink} ${row.foreground} on its ${row.state} over the ${row.surfacePath.split('.')[1]} ${row.surface}`))
    lines.push('Text of a list entry (a dropdown, a menu) under the overlay Vuetify draws over it, on the card, minimum 4.5:1')
    report.listText.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.ink} ${row.foreground} on the ${row.state}: ${row.overlay} at ${row.opacity} over the card, ${row.surface}`))
    lines.push(`Text on filled chips and controls, ink ${report.fills[0].foreground}, minimum 4.5:1`)
    report.fills.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.label}: ${row.foreground} on ${row.surface}`))
    if (report.colourSurfaces.length) {
      lines.push('Text and icons on the surfaces Vuetify\'s named colours fill (toolbar, snackbar), title, message and buttons 4.5:1, icons 3:1')
      report.colourSurfaces.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.label}: ${row.foreground} on ${row.surface}`))
    }

    lines.push('Icons of the Galaxy Map\'s right-click menu on its wedges, minimum 3:1')
    report.menu.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.label}: ${row.message || `${row.foreground} on ${row.surface}`}`))

    lines.push(`Vuetify's text inks in appearance.scss (compiled): ${report.inkRules.filter((row) => row.pass).length} of ${report.inkRules.length} selectors draw the preset's text inks, ${report.inkTokens.filter((row) => row.pass).length} of ${report.inkTokens.length} variables and baselines hold`)
    lines.push(`Surfaces and list overlays in appearance.scss (compiled): ${report.surfaceRules.filter((row) => row.pass).length} of ${report.surfaceRules.length} sheets draw the card, ${report.veilRules.filter((row) => row.pass).length} of ${report.veilRules.length} list rules hold the entry overlay, the keyboard's ring and the chosen entry's bar`)

    if (report.selection.length) {
      lines.push(`Selection colour against the warning severities, CIEDE2000 minimum ${SELECTION_DELTA}`)
      report.selection.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(1).padStart(5)}  ${row.label}: ${row.foreground} against ${row.surface}`))
    }

    lines.push(`Links: the focus colour is ${report.links.delta.toFixed(1)} CIEDE2000 from the text ink (minimum ${SELECTION_DELTA} to tell a link by colour); --ae-link-line ${report.links.variable || 'not set'}, the stylesheet's link rule draws ${report.links.rule || 'nothing'}: ${report.links.pass ? 'ok' : 'FAIL'}`)

    lines.push(`Disabled text (Vuetify's own ink), legibility floor ${contrast.DISABLED_TEXT}:1`)
    report.disabled.forEach((row) => lines.push(`  ${mark(row.pass)} ${row.ratio.toFixed(2).padStart(5)}  ${row.label}: ${row.foreground} on ${row.surfacePath.split('.')[1]} ${row.surface}`))

    lines.push(`Encodings: ${report.encodings.slots} slots, markers unique ${report.encodings.markers}, dashes unique ${report.encodings.dashes}, patterns unique ${report.encodings.patterns}`)
    lines.push('Colour-vision simulation, smallest CIEDE2000 between two slots (any pair, neighbours)')

    report.cvd.forEach((row) => {
      lines.push(`  ${row.vision.padEnd(13)} any ${row.any.delta.toFixed(1).padStart(5)} (${row.any.pair.join('/')})  neighbours ${row.neighbour.delta.toFixed(1).padStart(5)} (${row.neighbour.pair.join('/')})${row.any.delta < CVD_ANY_DELTA && row.vision !== 'normal vision' ? '  close pair: the encodings carry it' : ''}`)

      if (verbose) {
        lines.push(`      ${row.simulated.join(' ')}`)
      }
    })
  })

  lines.push('\nExceptions, not measured:')
  EXCEPTIONS.forEach(([token, reason]) => lines.push(`  ${token}: ${reason}`))

  return lines.join('\n')
}

// Mutations the gate must catch, so that it can't pass by measuring nothing: a slot the colour of the card (its markers and patterns don't make it visible), a chip whose text is the colour of its fill, a row wash as dark as Vuetify's own dark-theme hover, a compared row whose hover the stylesheet leaves unsettled (so the two washes layer), a pressed-button wash that takes the bar under 3:1, a selection colour that is a warning's, an orbit line the colour of the sky, surfaces that take Vuetify's disabled text under its floor, an edgeless card with a faint outline, two slots of one colour, a pastel too dark for black text, a link that is the colour of its text with no underline and, on the stylesheet, a fill rule or a text rule that keeps its selector and draws another colour, one that loses its selector or its disabled exclusion, a link rule that loses its selector or draws no line, and baselines whose text inks differ from Vuetify's. The fifth item, when there is one, mutates the source of appearance.scss (it is compiled afterwards; a pattern that does not apply is an error).
const MUTATIONS = [
  ['a categorical slot the colour of the card', 'light', (appearance) => ({ ...appearance, charts: { ...appearance.charts, categorical: appearance.charts.categorical.map((color, slot) => (slot === 5 ? appearance.surfaces.card : color)) } }), /slot 5 .* under 3:1/],
  ['a section accent the colour of the card', 'light', (appearance) => ({ ...appearance, sections: { ...appearance.sections, accents: appearance.sections.accents.map((color, index) => (index === 4 ? appearance.surfaces.card : color)) } }), /section 4 accent \(on\) .* under 3:1/],
  ['a section accent that reads on the surfaces but not on its own active wash', 'dark', (appearance) => ({ ...appearance, sections: { ...appearance.sections, accents: appearance.sections.accents.map((color, index) => (index === 5 ? '#008300' : color)) } }), /section 5 accent \(on\) .* on its active wash over the card, #183218, is 2\.81:1, under 3:1/],
  ['a section accent that reads on each wash alone but not on the two layered', 'dark', (appearance) => ({ ...appearance, sections: { ...appearance.sections, accents: appearance.sections.accents.map((color, index) => (index === 5 ? '#008d00' : color)) } }), /section 5 accent \(on\) #008d00 on its plate over the active entry over the chrome, #153f15, is 2\.75:1, under 3:1/],
  ['a neutral accent the colour of the card', 'solaris', (appearance) => ({ ...appearance, sections: { ...appearance.sections, neutral: appearance.surfaces.card } }), /neutral section accent \(accents off\) .* under 3:1/],
  ['a body ink the colour of the card, which leaves no readable section text', 'light', (appearance) => ({ ...appearance, inks: { ...appearance.inks, body: appearance.surfaces.card } }), /section 4 accent as text \(on\) .* under 4.5:1/],
  ['a neutral accent and a body ink the colour of the card, which leave no readable neutral text', 'solaris', (appearance) => ({ ...appearance, sections: { ...appearance.sections, neutral: appearance.surfaces.card }, inks: { ...appearance.inks, body: appearance.surfaces.card } }), /neutral section accent as text \(accents off\) .* under 4.5:1/],
  ['a chip whose text is its fill', 'dark', (appearance) => ({ ...appearance, plan: { ...appearance.plan, rich: appearance.inks.onFill } }), /plan\.rich fill .* under 4\.5:1/],
  ['a chip with white text on a light fill', 'light', (appearance) => ({ ...appearance, plan: { ...appearance.plan, costly: '#ffb74d' } }), /plan\.costly fill .* under 4\.5:1/],
  ['a hover wash as dark as Vuetify\'s own on the dark theme', 'dark', (appearance) => ({ ...appearance, focus: { ...appearance.focus, hover: '#616161' } }), /needs-action figure .* hovered row .* under 4\.5:1/],
  ['a compared row whose hover the stylesheet leaves unsettled', 'dark', (appearance) => appearance, /needs-action figure on a hovered compared row that differs, washes layered .* under 4\.5:1/, (source) => replaceOnce(source, /\.compare-differs:hover/g, '.compare-differs-off:hover')],
  ['a pressed-button wash as bright as the bar', 'dark', (appearance) => ({ ...appearance, rows: { ...appearance.rows, selected: 'rgba(255, 255, 255, .5)' } }), /Pressed toggle button bar.* under 3:1/],
  ['a selection colour that is the info severity', 'solaris', (appearance) => ({ ...appearance, focus: { ...appearance.focus, primary: appearance.severity.info } }), /Selection colour against the info severity .* differs by only/],
  ['an orbit line the colour of the sky', 'classic', (appearance) => ({ ...appearance, space: { ...appearance.space, bodyOrbit: appearance.space.background } }), /Orbit line in the system view .* under 3:1/],
  ['surfaces mid-grey under Vuetify\'s disabled text', 'classic', (appearance) => ({ ...appearance, surfaces: { ...appearance.surfaces, background: '#8a8a8a', card: '#8a8a8a', chrome: '#8a8a8a' } }), /Disabled text .* under 2\.5:1/],
  ['a stylesheet without the primary button text selector', 'solaris', (appearance) => appearance, /filled primary button \(appearance\.scss draws nothing.* under 4\.5:1/, (source) => replaceOnce(source, /\.v-btn:not\(\.v-btn--outlined\):not\(\.v-btn--text\):not\(\.v-btn--disabled\)\.primary,/, '.v-btn-off,')],
  ['a stylesheet without the primary avatar text selector', 'solaris', (appearance) => appearance, /primary avatar \(appearance\.scss draws nothing.* under 4\.5:1/, (source) => replaceOnce(source, /\.v-avatar\.primary \{/, '.v-avatar.primary-off {')],
  ['a primary fill rule that keeps its selectors and draws white', 'solaris', (appearance) => appearance, /filled primary button \(appearance\.scss draws #ffffff\) .* under 4\.5:1/, (source) => replaceOnce(source, /(\.v-avatar\.primary \{\s*color:) var\(--ae-on-fill\)/, '$1 #ffffff')],
  ['a text rule that keeps its selector and draws white', 'classic', (appearance) => appearance, /\.v-application\.theme--dark \.text--secondary draws #ffffff, not var\(--ae-text-muted-dark\)/, (source) => replaceOnce(source, /(\.text--secondary \{\s*color:) var\(--ae-text-muted-#\{\$theme\}\)/, '$1 #ffffff')],
  ['a text rule that loses its disabled exclusion', 'solaris', (appearance) => appearance, /\.v-label:not\(\.v-label--is-disabled\)\.theme--light draws Vuetify's own colour/, (source) => replaceOnce(source, /\.v-label:not\(\.v-label--is-disabled\)\.theme--#\{\$theme\},/, '.v-label.theme--#{$theme},')],
  ['a dark baseline whose text ink is not Vuetify\'s', 'dark', (appearance) => ({ ...appearance, inks: { ...appearance.inks, text: '#f5f5f5' } }), /inks\.text #f5f5f5 is not Vuetify's #ffffff/],
  ['a toolbar whose text rule is reverted to the ordinary ink', 'classic', (appearance) => appearance, /toolbar title on the primary fill .* under 4\.5:1/, (source) => replaceOnce(source, /(\.v-sheet\.theme--dark\.#\{\$name\}:not\(\.v-snack__wrapper\) \{\s*color:) var\(--ae-on-color\)/, '$1 var(--ae-text-dark)')],
  ['a snackbar text button reverted to the ordinary ink', 'solaris', (appearance) => appearance, /snackbar text button on the success fill .* under 4\.5:1/, (source) => replaceOnce(source, /(\.v-btn:not\(\.v-btn--disabled\):not\(\.v-btn--has-bg\) \{\s*color:) var\(--ae-on-color\)/, '$1 var(--ae-text-dark)')],
  ['a snackbar message rule that loses its selector', 'solaris', (appearance) => appearance, /snackbar message on the error fill .* under 4\.5:1/, (source) => replaceOnce(source, /\.v-snack__wrapper\.v-sheet\.theme--dark\.#\{\$name\} \{/, '.v-snack__wrapper-off.v-sheet.theme--dark.#{$name} {')],
  ['a toolbar icon that keeps Vuetify\'s white', 'classic', (appearance) => appearance, /toolbar icon on the primary fill #ffffff .* under 3:1/, (source) => replaceOnce(source, /(\.v-sheet\.theme--dark\.#\{\$name\}:not\(\.v-snack__wrapper\) \{\s*color: var\(--ae-on-color\);\s*)\.v-icon,\s*/, '$1')],
  ['an on-colour ink that is white on a dark preset', 'solaris', (appearance) => ({ ...appearance, inks: { ...appearance.inks, onColor: '#ffffff' } }), /toolbar title on the primary fill #ffffff .* under 4\.5:1/],
  ['a dark baseline whose snackbar message is not Vuetify\'s', 'dark', (appearance) => ({ ...appearance, inks: { ...appearance.inks, onSnackbar: '#ffffff' } }), /inks\.onSnackbar #ffffff is not Vuetify's rgba\(255, 255, 255, 0\.87\)/],
  ['a text ink the colour of the card', 'classic', (appearance) => ({ ...appearance, inks: { ...appearance.inks, text: appearance.surfaces.card } }), /Vuetify text \(.*\) .* under 4\.5:1/],
  ['a card with the page\'s colour and a faint outline', 't2d', (appearance) => ({ ...appearance, surfaces: { ...appearance.surfaces, border: '#1a1a1a' } }), /Outline of a card or rail with the page's colour, .* under 3:1/],
  ['two categorical slots of one grey', 't2d', (appearance) => ({ ...appearance, charts: { ...appearance.charts, categorical: appearance.charts.categorical.map((color, slot) => (slot === 3 ? appearance.charts.categorical[1] : color)) } }), /two categorical slots are the same colour/],
  ['a severity pastel too dark for black text', 't2d', (appearance) => ({ ...appearance, severity: { ...appearance.severity, action: '#c62828' } }), /severity\.action fill .* under 4\.5:1/],
  ['a white focus colour with no link underline', 't2d', (appearance) => ({ ...appearance, focus: { ...appearance.focus, linkLine: undefined } }), /links are .* CIEDE2000 from the text ink, under 20, and have no other cue: --ae-link-line is not set/],
  ['a link colour that is the text ink with no underline', 'solaris', (appearance) => ({ ...appearance, focus: { ...appearance.focus, primary: appearance.inks.body } }), /links are 0\.0 CIEDE2000 from the text ink/],
  ['a link rule that loses its selector', 't2d', (appearance) => appearance, /the stylesheet's link rule draws nothing/, (source) => replaceOnce(source, /\.v-application\[style\*='--ae-link-line'\] a:not/, ".v-application[style*='--ae-link-line-off'] a:not")],
  ['a link rule that draws no line', 't2d', (appearance) => appearance, /the stylesheet's link rule draws none/, (source) => replaceOnce(source, /text-decoration-line: var\(--ae-link-line\)/, 'text-decoration-line: none')],
  ['a menu icon ink that is white on a light primary', 'solaris', (appearance) => ({ ...appearance, inks: { ...appearance.inks, onColor: '#ffffff' } }), /Map right-click menu icon on its wedge .* #ffffff on .* under 3:1/],
  ['a menu whose icons keep the library\'s white', 't2d', (appearance) => appearance, /Map right-click menu icon on its wedge .* #ffffff on .* under 3:1/, null, (source) => replaceOnce(source, /\s*itemColor: this\.appearance\.inks\.onColor,/, '')],
  ['a menu whose pointer wedge is the icon colour', 't2d', (appearance) => ({ ...appearance, charts: { ...appearance.charts, categorical: appearance.charts.categorical.map((color, slot) => (slot === 2 ? appearance.inks.onColor : color)) } }), /Map right-click menu icon on the wedge under the pointer .* under 3:1/],
  ['a menu icon ink that is only a line comment', 't2d', (appearance) => appearance, /Map right-click menu icon on its wedge .* #ffffff on .* under 3:1/, null, (source) => replaceOnce(source, /^( +)(itemColor: this\.appearance\.inks\.onColor,)$/m, '$1// $2')],
  ['a menu icon ink that is only a block comment', 't2d', (appearance) => appearance, /Map right-click menu icon on its wedge .* #ffffff on .* under 3:1/, null, (source) => replaceOnce(source, /^( +)(itemColor: this\.appearance\.inks\.onColor,)$/m, '$1/* $2 */')],
  ['a menu icon ink that is an explicit white beside a stale comment', 't2d', (appearance) => appearance, /Map right-click menu icon on its wedge .* #ffffff on .* under 3:1/, null, (source) => replaceOnce(source, /^( +)(itemColor: this\.appearance\.inks\.onColor,)$/m, "$1itemColor: '#ffffff', // $2")],
  ['a map page that stops importing the menu constants', 't2d', (appearance) => appearance, /pages\/map\.vue does not import MAP_MENU/, null, (source) => replaceOnce(source, /import \{ activeAppearance, MAP_MENU \} from/, 'import { activeAppearance } from')],
  ['a list that keeps Vuetify\'s own surface', 'solaris', (appearance) => appearance, /\.v-list\.theme--dark draws Vuetify's own surface, not var\(--ae-card\)/, (source) => replaceOnce(source, /\.v-list\.theme--#\{\$theme\},\s*(\.v-expansion-panels\.theme--#\{\$theme\} \.v-expansion-panel \{)/, '$1')],
  ['an expansion panel that keeps Vuetify\'s own surface', 'dark', (appearance) => appearance, /\.v-expansion-panels\.theme--dark \.v-expansion-panel draws Vuetify's own surface, not var\(--ae-card\)/, (source) => replaceOnce(source, /(\.v-list\.theme--#\{\$theme\}),\s*\.v-expansion-panels\.theme--#\{\$theme\} \.v-expansion-panel \{/, '$1 {')],
  ['a list overlay left at Vuetify\'s strongest in every state', 'dark', (appearance) => appearance, /section 1 accent \(on\) #d95f26 on its list entry under its overlay over the card, .* under 3:1/, (source) => replaceOnce(source, /opacity: \$opacity;/, 'opacity: 0.32;')],
  ['a list overlay left at Vuetify\'s strongest, which takes the text of the chosen entry of a dropdown under 4.5:1', 'dark', (appearance) => appearance, /link #2196f3 on the active entry of a list over the card, .* under 4\.5:1/, (source) => replaceOnce(source, /opacity: \$opacity;/, 'opacity: 0.32;')],
  ['list rules that keep the overlay for the history menu alone', 'dark', (appearance) => appearance, /\.v-application \.v-list \.v-list-item\.theme--dark:focus::before declares opacity nothing, not 0\.08/, (source) => replaceOnce(source, /\.v-application \.v-list \.v-list-item\.theme--#\{\$theme\} \{/, '.v-application .v-list.history-menu .v-list-item.theme--#{$theme} {')],
  ['a list whose highlighted entry has no ring', 'solaris', (appearance) => appearance, /\.v-list-item--highlighted declares outline none, not 2px solid var\(--ae-primary\)/, (source) => replaceOnce(source, /(\.v-list-item--highlighted \{\s*)outline: 2px solid var\(--ae-primary\)/, '$1outline: none')],
  ['a hover colour that takes an accent under 3:1 in a hovered table row', 'dark', (appearance) => ({ ...appearance, focus: { ...appearance.focus, hover: 'rgba(255, 255, 255, .35)' } }), /section 1 accent \(on\) #d95f26 on its hovered table row over the card, .* under 3:1/],
  ['secondary text under 4.5:1 on a section\'s active wash', 'light', (appearance) => ({ ...appearance, inks: { ...appearance.inks, muted: '#6a6a6a' } }), /secondary text #6a6a6a on section 6's active wash \(on\) over the chrome, .* under 4\.5:1/],
  ['body text under 4.5:1 on a wash over a wash', 'light', (appearance) => ({ ...appearance, washes: { ...appearance.washes, sectionSoft: 0.6 } }), /body text #212121 on section \d+'s active wash over the active wash \(on\) over the card, .* under 4\.5:1/],
  ['a hover colour that takes the text of a row of the flyout under 4.5:1', 'dark', (appearance) => ({ ...appearance, focus: { ...appearance.focus, hover: 'rgba(255, 255, 255, .5)' } }), /(body|secondary) text on a hovered entry over the chrome .* under 4\.5:1/],
  ['a body ink that reads at full strength and not at the 80 % of the flyout\'s live line', 'dark', (appearance) => ({ ...appearance, inks: { ...appearance.inks, body: '#8d8d8d' } }), /body text at 80 % rgba\(141, 141, 141, 0\.8\) on section \d+'s active wash \(on\) over the chrome, .* under 4\.5:1/],
  ['a body ink that leaves no readable count of the available technologies', 'solaris', (appearance) => ({ ...appearance, inks: { ...appearance.inks, body: appearance.surfaces.card } }), /count of available technologies #[0-9a-f]{6} on section \d+'s (active|hover) wash \(on\) over the card, .* under 4\.5:1/],
  ['a count of the research fields drawn in the status colour itself', 'dark', (appearance) => appearance, /the count of a research field \(\.rail-now\) is drawn in --st-available-text \(components\/research\/FieldsView\.vue\) does not hold/, null, null, (components) => ({ ...components, fields: replaceOnce(components.fields, /color: var\(--st-available-text\);/, 'color: var(--st-available);') })],
  ['a status style that carries the available colour unmade readable', 'dark', (appearance) => appearance, /the status style carries --st-available-text as readableWashText of the available colour \(components\/research\/status-style\.js\) does not hold/, null, null, (components) => ({ ...components, status: replaceOnce(components.status, /readableWashText\(appearance, colors\[AVAILABLE\]\)/, 'colors[AVAILABLE]') })],
  ['a list whose chosen entry has no bar', 'dark', (appearance) => appearance, /\.v-application \.v-list \.v-list-item--active declares box-shadow none, not inset 3px 0 0 var\(--ae-primary\)/, (source) => replaceOnce(source, /box-shadow: inset 3px 0 0 var\(--ae-primary\)/, 'box-shadow: none')],
  ['a chosen entry that is also highlighted whose bar stays under the ring', 'solaris', (appearance) => appearance, /\.v-list-item--active\.v-list-item--highlighted declares box-shadow inset 2px 0 0 var\(--ae-primary\), not inset 5px 0 0 var\(--ae-primary\)/, (source) => replaceOnce(source, /inset 5px 0 0 var\(--ae-primary\)/, 'inset 2px 0 0 var(--ae-primary)')],
  ['a focus colour too close to the card for the bar of a chosen entry', 'light', (appearance) => ({ ...appearance, focus: { ...appearance.focus, primary: '#c8c8c8' } }), /Chosen list entry bar under the overlay in the text ink #[0-9a-f]{6} on #[0-9a-f]{6} is .* under 3:1/],
]

// Mutations the runner must report as invalid and not as caught: an unparsable stylesheet, an unparsable map page, an unparsable module and an unparsable component the gate reads as text, and a pattern that matches nothing in the stylesheet, the map page or a component.
const INVALID_MUTATIONS = [
  ['an unparsable stylesheet', 'dark', (appearance) => appearance, /^/, (source) => `${source}\n}`],
  ['an unparsable map page', 't2d', (appearance) => appearance, /^/, null, (source) => replaceOnce(source, /itemColor: this\.appearance\.inks\.onColor,/, 'itemColor: ,')],
  ['an unparsable status style', 'dark', (appearance) => appearance, /^/, null, null, (components) => ({ ...components, status: replaceOnce(components.status, /readableWashText\(appearance, colors\[AVAILABLE\]\)/, 'colors[AVAILABLE] ]') })],
  ['a component whose script does not parse', 'dark', (appearance) => appearance, /^/, null, null, (components) => ({ ...components, fields: replaceOnce(components.fields, /export default \{/, 'export default ] {') })],
  ['a pattern that matches nothing in the stylesheet', 'dark', (appearance) => appearance, /^/, (source) => replaceOnce(source, /not in the stylesheet/, '')],
  ['a pattern that matches nothing in the map page', 't2d', (appearance) => appearance, /^/, null, (source) => replaceOnce(source, /not in the map page/, '')],
  ['a pattern that matches nothing in a component', 'dark', (appearance) => appearance, /^/, null, null, (components) => ({ ...components, fields: replaceOnce(components.fields, /not in the component/, '') })],
]

// A fault is judged only when it applies and the sources it leaves parse and compile: one that breaks the syntax of the stylesheet, of the map page or of a component, or whose pattern matches nothing, makes the gate report a failure that has nothing to do with what the fault was meant to plant, which would count as caught, so it is returned as invalid.
const trial = (utilities, [label, id, mutate, expected, mutateSource, mutateMap, mutateComponents]) => {
  refusePlanting(label)

  const mutated = mutate(utilities.resolveAppearance(id))
  let stylesheet
  let mapSource
  let components

  try {
    stylesheet = compileStylesheet(mutateSource ? mutateSource(readSource()) : readSource())
    mapSource = mutateMap ? mutateMap(readMapSource()) : readMapSource()
    components = mutateComponents ? mutateComponents(readComponents()) : readComponents()
    assertParses(MAP_PAGE, mapSource)
    Object.entries(components).forEach(([name, text]) => assertParses(COMPONENT_FILES[name], text))
  } catch (error) {
    return { label, invalid: error.message }
  }

  const reports = analyse({ ...utilities, resolveAppearance: () => mutated, listAppearances: () => [mutated] }, { stylesheet, mapSource, components })
  const syntax = reports.flatMap((report) => report.menu).find((row) => row.syntax)

  if (syntax) {
    return { label, invalid: syntax.message }
  }

  return { label, caught: failures(reports).some((problem) => expected.test(problem)) }
}

const selfTest = (utilities) => MUTATIONS.map((mutation) => trial(utilities, mutation))

// The overlay opacities Vuetify draws over a tab, read from its own theme files, as { activated, pressed } of a mode.
const vuetifyTabStates = (mode) => {
  const text = fs.readFileSync(join(__dirname, '..', 'node_modules', 'vuetify', 'src', 'styles', 'settings', `_${mode}.scss`), 'utf8')
  const states = /'states': \(([^)]*)\)/.exec(text)
  const value = (name) => Number(new RegExp(`'${name}': ([0-9.]+)`).exec(states ? states[1] : '')?.[1])

  return { activated: value('activated'), pressed: value('pressed') }
}

// The overlay opacities Vuetify draws over a list entry, read from its own stylesheet, as { hover, focus, activated, pressed, highlighted } of a mode: under the pointer, focused, active, active and focused, and highlighted by a menu's keyboard.
const vuetifyListStates = (mode) => {
  const css = fs.readFileSync(join(__dirname, '..', 'node_modules', 'vuetify', 'dist', 'vuetify.css'), 'utf8')
  const of = (tail) => Number(declaredProperty(css, `.theme--${mode}.v-list-item${tail}::before`, 'opacity'))

  return { hover: of(':hover'), focus: of(':focus'), activated: of('--active'), pressed: of('--active:focus'), highlighted: of('.v-list-item--highlighted') }
}

// Galaxy Map: every owner colour can sit below every mark. For a photo, all allowed presets have lighter marks than the whole image range. White at the cap bounds each sRGB channel, hence luminance, even for saturated pixels. Allow two channel steps of rounding per blend.
const measureMap = (appearance, borders, hierarchy, exporter) => {
  const { parseColor, over, hex, ratio, at, GRAPHIC_CHECKS } = contrast
  const { background, card, border } = appearance.surfaces
  const surface = parseColor(background)
  const theme = { surface: card, ink: appearance.inks.body, inkMuted: appearance.inks.muted }
  const marks = new Set([...appearance.charts.categorical, ...Object.values(appearance.contacts), appearance.focus.primary, theme.ink, theme.inkMuted])
  const limits = []
  const raised = (color) => parseColor(hex({ r: color.r + 2, g: color.g + 2, b: color.b + 2 }))
  const black = parseColor('#000000')
  const measure = (label, foreground, below, minimum, lighter = false) => {
    const ink = parseColor(foreground)
    const value = ratio(ink, below)
    const above = !lighter || ratio(ink, black) > ratio(below, black)

    limits.push({ label, foreground, surface: hex(below), surfacePath: 'map.stage', ratio: value, minimum, pass: above && value >= minimum })
  }

  for (const level of ['restrained', 'emphasised']) {
    const link = hierarchy.linkStyle(level, theme).color
    const dot = parseColor(hierarchy.gridDotColor(level, { background, border }))
    const name = hierarchy.labelInk(level, theme, false)

    for (const owner of appearance.charts.categorical) {
      const wash = { ...parseColor(owner), a: borders.borderTint(appearance, null) }
      const below = parseColor(hex(over(wash, surface)))
      const label = `Map ${level} in ${owner}`

      marks.forEach((ink) => measure(`${label} mark`, ink, below, 3))
      measure(`${label} link`, link, below, 1.5)
      measure(`${label} grid`, hex(over(wash, dot)), below, 1.1)
      measure(`${label} name`, name, over({ ...parseColor(card), a: 0.8 }, below), 4.5)
    }

    const opacity = exporter.imageLimit(appearance, level)

    if (!opacity) continue
    const below = raised(over({ r: 255, g: 255, b: 255, a: opacity }, surface))
    const label = `Map ${level} photo at ${opacity}`
    const graphics = new Set([...marks, ...GRAPHIC_CHECKS.filter(([, path]) => !path.startsWith('space.')).map(([, path]) => at(appearance, path))])

    graphics.forEach((ink) => measure(`${label} mark`, ink, below, 3, true))
    measure(`${label} link`, link, below, 1.5, true)
    const plate = raised(over({ ...parseColor(card), a: 0.8 }, below))

    for (const ink of [name, theme.ink]) measure(`${label} name`, ink, plate, 4.5, true)
  }

  return limits
}

const main = async () => {
  const argv = process.argv.slice(2)
  const options = { preset: null, verbose: false }

  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === '--preset') {
      options.preset = argv[++index]
    } else if (argv[index] === '--no-mutations') {
      continue
    } else if (argv[index] === '--verbose') {
      options.verbose = true
    } else {
      console.error(`Unknown argument ${argv[index]}`)
      process.exit(2)
    }
  }

  const { appearance, 'appearance-contrast': shared, 'map-borders': borders, 'map-hierarchy': hierarchy, 'map-export': exporter } = await loadUtilities(['appearance', 'appearance-contrast', 'map-borders', 'map-hierarchy', 'map-export'], { stubs: { vue: 'export default { observable: (value) => value }' } })

  Object.assign(contrast, shared)

  const reports = analyse(appearance, options)
  reports.forEach((report) => report.graphics.push(...measureMap(appearance.resolveAppearance(report.id), borders, hierarchy, exporter)))
  const problems = failures(reports)

  ;['light', 'dark'].forEach((mode) => {
    const wanted = vuetifyTabStates(mode)
    const have = shared.VUETIFY_TAB_STATES[mode]

    if (have.activated !== wanted.activated || have.pressed !== wanted.pressed) {
      problems.push(`VUETIFY_TAB_STATES.${mode} is ${JSON.stringify(have)}, and Vuetify's own ${mode} theme draws ${JSON.stringify(wanted)} over a hovered and a focused active tab`)
    }
  })

  ;['light', 'dark'].forEach((mode) => {
    const wanted = vuetifyListStates(mode)
    const have = shared.VUETIFY_LIST_STATES[mode]

    if (have.hover !== wanted.hover || have.focus !== wanted.focus || have.activated !== wanted.activated || have.pressed !== wanted.pressed || wanted.highlighted !== wanted.pressed) {
      problems.push(`VUETIFY_LIST_STATES.${mode} is ${JSON.stringify(have)}, and Vuetify's own ${mode} theme draws ${JSON.stringify(wanted)} over a list entry hovered, focused, active, active and focused, and highlighted (which takes the pressed opacity)`)
    }
  })

  console.log(format(reports, options.verbose))

  let selfChecks = 0

  if (mutating()) {
    const trials = selfTest(appearance)
    const invalid = trials.filter((mutation) => mutation.invalid !== undefined)
    const missed = trials.filter((mutation) => mutation.invalid === undefined && !mutation.caught)

    selfChecks = MUTATIONS.length + INVALID_MUTATIONS.length

    console.log(`\nSelf-test: ${trials.length - invalid.length - missed.length} of ${MUTATIONS.length} mutations are caught`)
    missed.forEach((mutation) => problems.push(`self-test: the gate does not catch ${mutation.label}`))
    invalid.forEach((mutation) => problems.push(`self-test: invalid mutation, the sources it leaves do not compile (${mutation.label}): ${mutation.invalid}`))

    const unparsable = INVALID_MUTATIONS.map((mutation) => trial(appearance, mutation))

    console.log(`Self-test of the runner: ${unparsable.filter((mutation) => mutation.invalid !== undefined).length} of ${INVALID_MUTATIONS.length} unparsable mutations are reported as invalid`)
    unparsable.filter((mutation) => mutation.invalid === undefined).forEach((mutation) => problems.push(`self-test: the runner does not report ${mutation.label} as invalid`))
  }

  // The measurements are the rows of every report, the encodings, the links, the colour-vision pairs, the two Vuetify state tables of each mode, and the self-test trials; each problem is one that did not pass.
  const measured = reports.reduce((sum, report) => sum + ROW_SETS.reduce((rows, key) => rows + report[key].length, 0) + 2 + report.cvd.filter((row) => row.vision !== 'normal vision').length, 0) + 4 + selfChecks

  if (problems.length) {
    console.log(`\n${problems.length} problem${problems.length === 1 ? '' : 's'}:`)
    problems.forEach((problem) => console.log(`  ${problem}`))
    console.log(`${Math.max(0, measured - problems.length)} of ${measured} measurement checks passed`)
    process.exit(1)
  }

  console.log('\nEvery measurement passes.')
  console.log(`${measured} of ${measured} measurement checks passed`)
}

if (require.main === module) {
  main()
}

module.exports = { analyse, deltaE, simulate }
