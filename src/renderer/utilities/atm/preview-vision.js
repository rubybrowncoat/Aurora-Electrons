import { baselinePresetId, resolveAppearance } from '../appearance'
import { at, GRAPHIC, hex, linear, over, parseColor, ratio, TEXT } from '../appearance-contrast'
import { contrastReport } from '../appearance-file'
import { colorLabel } from './config'
import { editInk, inkGroups } from './inks'

// Machado, Oliveira and Fernandes (2009), severity 1.0. The sample filter and the pair measurements use the same linear-light transform.
const grey = [0.2126, 0.7152, 0.0722]
const matrices = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
  greyscale: [grey, grey, grey],
}
export const lenses = ['normal', ...Object.keys(matrices)]
export const filters = Object.fromEntries(Object.entries(matrices).map(([name, rows]) => [name, [...rows.flatMap((row) => [...row, 0, 0]), 0, 0, 0, 1, 0].join(' ')]))
export const scenes = { windows: 'Game windows', tactical: 'Tactical map', galactic: 'Galactic map', interface: 'Interface', planning: 'Charts and planning', sky: 'Maps' }
export const isElectrons = (scene) => ['interface', 'planning', 'sky'].includes(scene)
const fields = Object.fromEntries(inkGroups.flatMap(({ fields }) => fields.map((field) => [field.path, field])))
export const inkLabel = (key) => fields[key]?.label || colorLabel(key)
export const previewColors = ({ roles }) => Object.fromEntries(Object.keys(fields).map((key) => [key, at(roles, key)]))

const transform = ({ r, g, b }, lens) => {
  const rgb = [linear(r), linear(g), linear(b)]
  if (lens === 'normal') return rgb
  return matrices[lens].map(([x, y, z]) => Math.max(0, Math.min(1, x * rgb[0] + y * rgb[1] + z * rgb[2])))
}

export const simulatedHex = (color, lens) => {
  const [r, g, b] = transform(color, lens).map((value) => 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055))
  return hex({ r, g, b })
}

// Ottosson's Oklab transform (D65). The distance is a design aid, independent of the product contrast thresholds.
const lab = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const distance = (a, b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const weakBelow = 5
const group = (scene, title, keys, background = isElectrons(scene) ? 'surfaces.card' : 'Background') => ({ scene, title, keys, background })
const paths = (name) => Object.keys(fields).filter((key) => key.startsWith(`${name}.`))
export const contactRows = [
  { key: 'contacts.hostile', ship: 'Raider', wash: 'rows.selected', state: 'Selected' },
  { key: 'contacts.unknown', ship: 'Contact 9', wash: 'focus.hover', state: 'Hover' },
  { key: 'contacts.neutral', ship: 'Tanker', wash: 'rows.differs', state: 'Changed' },
  { key: 'contacts.friendly', ship: 'Escort' },
  { key: 'contacts.allied', ship: 'Cruiser' },
  { key: 'contacts.civilian', ship: 'Freighter' },
]
const rowWashes = Object.fromEntries(contactRows.map(({ key, wash }) => [key, wash]))
export const sampleKeys = {
  contacts: contactRows.map(({ key }) => key),
  severity: paths('severity'),
  survey: paths('survey'),
  series: paths('charts.categorical'),
  cost: ['plan.cheap', 'plan.moderate', 'plan.costly', 'plan.severe'],
  terraform: ['plan.terraformFree', 'plan.terraformPartial', 'plan.terraformCheaper'],
}
export const sampleLegends = {
  interface: ['surfaces.background', 'surfaces.chrome', 'surfaces.card', 'surfaces.rule', 'inks.body', 'inks.muted', 'inks.text', 'inks.textMuted', 'focus.primary', 'rows.selected', 'focus.hover', 'rows.differs', ...sampleKeys.contacts, ...sampleKeys.severity, 'inks.onFill'],
  planning: ['surfaces.background', 'surfaces.card', 'inks.body', 'charts.axis', ...sampleKeys.series, 'charts.tooltip', 'inks.onTooltip', ...sampleKeys.survey, ...sampleKeys.cost, ...sampleKeys.terraform, 'plan.mining'],
}
const groups = [
  group('windows', 'Alerts', ['CriticalColour', 'WarningColour', 'PositiveColour']),
  group('tactical', 'Contacts', ['HostileColour', 'NeutralColour', 'FriendlyColour', 'AlliedColour', 'TacMapCivilianColour']),
  group('tactical', 'Range rings', ['WeaponRange', 'FireControl', 'ActiveSensor', 'ThermalSensor', 'EMSensor', 'ELINTSensor', 'AlienSensor'].map((role) => `TacMap${role}Colour`)),
  group('tactical', 'Body markers', ['TacMapSurveyedColour', 'TacMapMineralsColour', 'TacMapColonyColour']),
  group('galactic', 'System rings', ['SurveyIncomplete', 'GroundSurvey', 'DormantJP', 'MineralSearch', 'Restricted', 'MaintenanceLocation', 'NavalHQ'].map((role) => `GalMap${role}Colour`)),
  group('interface', 'Alerts', sampleKeys.severity),
  group('interface', 'Contacts', sampleKeys.contacts),
  group('planning', 'Chart slots', sampleKeys.series),
  group('planning', 'Colony cost', sampleKeys.cost),
  group('planning', 'Terraforming', sampleKeys.terraform),
  group('planning', 'Survey', sampleKeys.survey),
  group('sky', 'Contacts', sampleKeys.contacts, 'space.background'),
  group('sky', 'Jump points', ['space.jumpExplored', 'space.jumpUnexplored'], 'space.background'),
  group('sky', 'Survey', ['survey.done', 'survey.left', 'survey.ground'], 'space.background'),
]

function backdrop (colors, entry, key) {
  const base = parseColor(colors[entry.background])
  const wash = entry.scene === 'interface' && rowWashes[key]
  return wash ? over(parseColor(colors[wash]), base) : base
}

export function pairs (colors, scene, lens) {
  const rows = []
  for (const entry of groups) {
    if (entry.scene !== scene) continue
    const samples = entry.keys.map((key) => {
      const background = backdrop(colors, entry, key)
      const color = over(parseColor(colors[key]), background)
      return { key, color, lab: lab(transform(color, lens)), ratio: ratio(color, background) }
    })
    for (let i = 0; i < samples.length; i++) {
      for (let j = i + 1; j < samples.length; j++) {
        const a = samples[i]
        const b = samples[j]
        rows.push({ entry, lens, a, b, delta: distance(a.lab, b.lab) })
      }
    }
  }
  return rows.sort((a, b) => a.delta - b.delta)
}

// Evaluate every use in every lens, including roles shared by the card and the sky. Never trade another distinguishable pair for the selected one.
function neighbours (colors, key) {
  const uses = []
  for (const entry of groups) {
    if (!entry.keys.includes(key)) continue
    const background = backdrop(colors, entry, key)
    const current = over(parseColor(colors[key]), background)
    const others = entry.keys.filter((other) => other !== key).map((other) => ({ other, color: over(parseColor(colors[other]), backdrop(colors, entry, other)) }))
    const minimum = key.startsWith('charts.categorical.') || key.startsWith('space.jump') ? GRAPHIC : TEXT
    const floor = Math.min(minimum, ratio(current, background))
    for (const lens of lenses) {
      const original = lab(transform(current, lens))
      const peers = others.map(({ other, color }) => {
        const value = lab(transform(color, lens))
        return { other, value, before: distance(original, value) }
      })
      uses.push({ entry, lens, background, floor, peers })
    }
  }
  return uses
}

const report = (source, electrons) => {
  if (electrons) return contrastReport({ mode: source.mode, ...source.roles }, { baseline: resolveAppearance(baselinePresetId(source.mode)) })
  // Every native pair role doubles as a text sample over Background. Aurora has no application gate.
  const colors = source.colors
  const background = parseColor(colors.Background)
  const findings = []
  let checked = 0
  for (const [key, value] of Object.entries(colors)) {
    if (key === 'Background') continue
    checked++
    const score = ratio(over(parseColor(value), background), background)
    if (score < TEXT) findings.push({ label: colorLabel(key), ratio: score, minimum: TEXT, surface: colors.Background })
  }
  return { findings, checked, blocking: [] }
}

const worse = (next, previous) => next.some((row) => !previous.some((old) => old.label === row.label && old.surface === row.surface && old.minimum === row.minimum && old.ratio <= row.ratio))

// Try small moves first. Bound full product measurements, which include all derived and shared surfaces.
export function suggestPair (source, pair, key) {
  const electrons = isElectrons(pair.entry.scene)
  const colors = electrons ? previewColors(source) : source.colors
  const uses = neighbours(colors, key)
  const original = parseColor(colors[key])
  const other = pair.a.key === key ? pair.b.key : pair.a.key
  const before = report(source, electrons)
  const candidates = []
  const tried = new Set([colors[key].slice(0, 7).toLowerCase()])
  if (key.startsWith('charts.categorical.')) source.roles.charts.categorical.forEach((value) => tried.add(value.toLowerCase()))
  for (const target of ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#00ffff', '#ff00ff', '#ffff00', '#0066ff', '#ff9900', '#00cc88', '#cc3399', '#ffef66', '#6622aa']) {
    const end = parseColor(target)
    for (let step = 1; step <= 16; step++) {
      const mix = (channel) => original[channel] + (end[channel] - original[channel]) * step / 16
      const rgb = hex({ r: mix('r'), g: mix('g'), b: mix('b') })
      if (tried.has(rgb)) continue
      tried.add(rgb)
      const candidate = { ...parseColor(rgb), a: original.a }
      let delta = 0
      let conflicts = 0
      let tradeoffs = 0
      const outstanding = []
      for (const { entry, lens, background, floor, peers } of uses) {
        const drawn = over(candidate, background)
        if (lens === 'normal' && ratio(drawn, background) < floor) {
          conflicts++
          break
        }
        const value = lab(transform(drawn, lens))
        for (const peer of peers) {
          const after = distance(value, peer.value)
          if (entry === pair.entry && lens === pair.lens && other === peer.other) delta = after
          if (after >= weakBelow) continue
          outstanding.push({ scene: entry.scene, lens, key: peer.other, before: peer.before, delta: after })
          if (peer.before >= weakBelow) conflicts++
          else if (after < peer.before) tradeoffs++
        }
      }
      if (delta < weakBelow || conflicts) continue
      candidates.push({ rgb, delta, outstanding, tradeoffs, change: distance(lab(transform(candidate, 'normal')), lab(transform(original, 'normal'))) })
    }
  }
  candidates.sort((a, b) => a.tradeoffs - b.tradeoffs || a.change - b.change)
  for (const candidate of candidates.slice(0, 8)) {
    const next = electrons ? editInk(source, fields[key], 'rgb', candidate.rgb) : { ...source, colors: { ...colors, [key]: candidate.rgb + colors[key].slice(7) } }
    const after = report(next, electrons)
    if (worse(after.findings, before.findings) || worse(after.blocking, before.blocking)) continue
    return Object.freeze({ ...candidate, source, next, key, pair, before, after, electrons, old: colors[key], value: electrons ? candidate.rgb : next.colors[key] })
  }
  return null
}
