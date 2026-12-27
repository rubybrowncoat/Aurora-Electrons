import { hex, parseColor } from '../appearance-contrast'
import { CATEGORICAL_SLOTS, ROLES } from '../appearance-file'
import { SECTIONS } from '../navigation'

const headings = {
  surfaces: 'Surfaces',
  inks: 'Text and icons',
  focus: 'Focus and links',
  rows: 'Table rows',
  severity: 'Warnings and messages',
  contacts: 'Alien contacts',
  survey: 'Surveys',
  habitability: 'Habitability',
  accessibility: 'Mineral accessibility',
  status: 'Status',
  plan: 'Colonization Planner',
  charts: 'Charts',
  sections: 'Navigation sections',
  space: 'System view',
  washes: 'Highlight opacity',
}

const labels = {
  surfaces: { background: 'Page background', chrome: 'Rail and footer', card: 'Cards and tables', border: 'Borders', track: 'Meter track', trackSoft: 'Chip background', rule: 'Table header rule' },
  inks: { body: 'Body text', muted: 'Secondary text', text: 'Control text', textMuted: 'Secondary control text', onTooltip: 'Chart tooltip text', onFill: 'Text on filled chips', onColor: 'Text on coloured bars', onSnackbar: 'Notification text' },
  focus: { primary: 'Focus and links', hover: 'Hover', secondary: 'Secondary colour', accent: 'Accent', linkLine: 'Underline links' },
  rows: { selected: 'Selected row', differs: 'Changed row', differsMark: 'Change marker', differsDot: 'Change dot', stripe: 'Focus stripe', stripeSoft: 'Faint focus stripe' },
  severity: { action: 'Action required', attention: 'Attention', info: 'Information', success: 'Success' },
  contacts: { hostile: 'Hostile', unknown: 'Unknown', neutral: 'Neutral', friendly: 'Friendly', allied: 'Allied', civilian: 'Civilian' },
  survey: { done: 'Surveyed', left: 'Remaining', ground: 'Ground survey', unexplored: 'Unexplored jump point', geological: 'Geological', gravitational: 'Gravitational', both: 'Both survey types' },
  habitability: { band: 'Colony cost bands' },
  accessibility: { good: 'Good', fair: 'Fair', poor: 'Poor' },
  status: { shortfall: 'Shortfall', inactive: 'Inactive' },
  plan: { mining: 'Mining', terraformFree: 'Terraform to free', terraformPartial: 'Terraform, part free', terraformCheaper: 'Terraform to cheaper', cheap: 'Cheap', moderate: 'Moderate', costly: 'Costly', severe: 'Severe', insufficient: 'Insufficient', rich: 'Rich deposits', cmc: 'Civilian mining complex', unsurveyed: 'Unsurveyed', selected: 'Selected site' },
  charts: { axis: 'Axes and grid', tooltip: 'Tooltip background', categorical: Array.from({ length: CATEGORICAL_SLOTS }, (_, index) => `Series ${index + 1}`) },
  sections: { neutral: 'Neutral', accents: Object.fromEntries(SECTIONS.map(({ title, accent }) => [accent, title])) },
  space: { background: 'Sky background', label: 'Names', labelShadow: 'Name shadow', bodyOrbit: 'Body orbits', jumpUnexplored: 'Unexplored jump points', jumpExplored: 'Explored jump points' },
  washes: { sectionSoft: 'Active section', sectionTint: 'Section hover', statusSoft: 'Available research' },
}

export const inkGroups = Object.entries(ROLES).map(([group, keys]) => ({
  title: headings[group],
  fields: Object.entries(keys).flatMap(([key, kind]) => {
    const field = (label, index) => {
      const path = `${group}.${key}${index === undefined ? '' : `.${index}`}`
      return { group, key, kind, index, label, path, search: `${headings[group]} ${label} ${path}`.toLowerCase() }
    }
    const label = labels[group][key]
    return kind === 'list' ? Array.from({ length: CATEGORICAL_SLOTS }, (_, index) => field(label[index], index)) : field(label)
  }),
}))

export const inkValue = ({ roles }, { group, key, index, kind }) => {
  const value = roles[group][key]
  if (kind === 'alpha') return { alpha: value }
  if (kind === 'line') return { checked: value === 'underline' }
  if (kind === 'list') return { rgb: value[index] }
  if (kind === 'hex') return { rgb: value }
  const channels = parseColor(value)
  return { rgb: hex(channels), alpha: channels.a }
}

// Keep a byte alpha byte-for-byte, and a fractional alpha as a decimal, not rounded to the nearest byte.
const translucent = (rgb, alpha) => {
  if (alpha === 1) return rgb
  const { r, g, b } = parseColor(rgb)
  const decimal = String(alpha).replace(/^(\d)\.?(\d*)e-(\d+)$/, (_, first, rest, places) => `0.${'0'.repeat(places - 1)}${first}${rest}`)
  const value = `rgba(${r},${g},${b},${decimal})`
  if (value.length > 40) throw new Error('Use fewer decimal places for opacity.')
  return value
}

export const editInk = (document, field, channel, input) => {
  const { group, key, index, kind } = field
  const roles = document.roles
  const previous = roles[group][key]
  const current = inkValue(document, field)
  let value
  if (kind === 'line') {
    if (input === current.checked) return document
    value = input ? 'underline' : undefined
  } else if (channel === 'alpha') {
    const alpha = Number(input)
    if (!input.trim() || !Number.isFinite(alpha) || alpha < 0 || alpha > 1) throw new Error('Enter an opacity from 0 to 1.')
    if (alpha === current.alpha) return document
    value = kind === 'alpha' ? alpha : translucent(current.rgb, alpha)
  } else {
    const digits = input.trim().replace(/^#/, '')
    if (!/^[\da-f]{6}$/i.test(digits)) throw new Error('Enter six hexadecimal digits for red, green and blue.')
    const rgb = `#${digits.toLowerCase()}`
    if (rgb === current.rgb.toLowerCase()) return document
    if (kind === 'list') {
      const duplicate = previous.findIndex((color) => color.toLowerCase() === rgb)
      if (duplicate !== -1) throw new Error(`${labels[group][key][duplicate]} already uses ${rgb}. Choose a different colour.`)
      value = previous.slice()
      value[index] = rgb
    } else {
      value = previous.startsWith('#') ? rgb + previous.slice(7) : translucent(rgb, current.alpha)
    }
  }
  const changed = { ...roles[group] }
  if (value === undefined) delete changed[key]
  else changed[key] = value
  return { ...document, roles: { ...roles, [group]: changed } }
}
