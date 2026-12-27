import { BASELINE_POLICIES, PRESETS, resolveAppearance } from '../appearance'
import { LIMITS, parseAppearanceFile } from '../appearance-file'
import { appliedFont, familyByName, familyOf } from '../appearance-font'
import { convertAuroraConfig, MAPPED_COLOURS } from '../aurora-palette'
import { configBytes, defaultTheme, equalTheme, parseConfig, serializeConfig } from './config'
import { checkCredits, portableFields, portableText, themeExtras } from './portable'

export const LIBRARY_KEY = 'appearanceLibrary'

const parserOptions = {
  builtIn: (id) => Object.hasOwn(PRESETS, id) ? resolveAppearance(id) : null,
  baselines: Object.fromEntries(Object.entries(BASELINE_POLICIES).map(([id, mode]) => [mode, id])),
}

const complete = (document) => {
  const parsed = parseAppearanceFile(JSON.stringify(document), parserOptions)
  if (!parsed.ok) {
    const { field, message } = parsed.errors[0]
    throw new Error(`Invalid appearance: ${field} ${message}.`)
  }
  return { ...parsed.document, roles: parsed.roles }
}

// Seed a new native palette once, using the primary Electrons role where one game colour supplies several roles.
const colours = Object.entries(MAPPED_COLOURS).filter(([, entry]) => entry.roles.length).map(([field, entry]) => [field, ...entry.roles[0].split('.')])

export const themeFromAppearance = (appearance) => {
  const document = appearance.format ? complete(appearance) : null
  const roles = document ? document.roles : appearance
  const font = document ? document.font?.family : appearance.file?.font.explicit ? appearance.file.font.family : familyOf(appliedFont().family).name
  const theme = defaultTheme()
  for (const [field, group, key] of colours) {
    theme.colors[field] = roles[group][key].toLowerCase()
  }
  theme.font = familyByName(font)?.name || theme.font
  return theme
}

const converted = (theme) => {
  const result = convertAuroraConfig(serializeConfig(theme))
  if (!result.ok) {
    throw new Error(result.errors[0].message)
  }
  return result.document
}

export const appearanceFromTheme = (theme) => complete(converted(theme))

// Use the converter's sparse roles, not its resolved appearance: the latter would replace unrelated app colours with baseline values.
export const copyAuroraColours = (theme, document) => {
  const next = complete(document)
  for (const [group, roles] of Object.entries(converted(theme).roles)) {
    Object.assign(next.roles[group], roles)
  }
  return next
}

const freeze = (object) => {
  for (const value of Object.values(object)) {
    if (value && typeof value === 'object') freeze(value)
  }
  return Object.freeze(object)
}

const nameKey = (name) => name.normalize('NFKC').toLowerCase()
const reserved = new Set(['Aurora defaults', ...Object.values(PRESETS).map(({ name }) => name)].map(nameKey))
const cleanName = (name) => {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > LIMITS.name || /[\p{Cc}\p{Cs}]/u.test(name)) {
    throw new Error(`Enter a theme name of 1 to ${LIMITS.name} characters without control characters.`)
  }
  if (reserved.has(nameKey(name.trim()))) {
    throw new Error('A built-in theme already has that name.')
  }
  return name.trim()
}

// Persist the XML rather than a second copy of its fields. A revision distinguishes even an edit followed by a revert, without putting bookkeeping in the editor's record.
const revisions = new WeakMap()
const idPattern = /^saved:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const parseXml = (xml) => {
  if (typeof xml !== 'string') throw new Error('Missing theme XML.')
  return parseConfig(configBytes(xml))
}
export const availableThemeName = (name, library) => {
  const clean = cleanName(name)
  checkCredits({ name: clean })
  if (library.some((item) => nameKey(item.name) === nameKey(clean))) throw new Error('Choose a different name. A saved theme already has that name.')
  return clean
}

const review = (bundle) => {
  const fields = portableFields(bundle)
  fields.document = complete(fields.document)
  checkCredits(fields.document)
  return freeze(fields)
}

export const readPortableTheme = (text) => review(JSON.parse(portableText(text)))

export const exportPortableTheme = ({ document, xml, theme, extras }) => {
  const format = 'aurora-theme'
  const version = 1
  const fields = review({ format, version, document, xml, extras })
  if (!equalTheme(fields.theme, theme)) throw new Error('The XML does not match the current Aurora theme.')
  const text = portableText(JSON.stringify({ format, version, document: fields.document, xml, extras: fields.extras }, null, 2))
  return { fields, text }
}

const recordOf = (entry) => {
  if (!entry || !entry.document || Object.keys(entry).length !== (Object.hasOwn(entry, 'extras') ? 5 : 4)) throw new Error('Invalid saved theme.')
  const { id, revision, document, xml } = entry
  const name = cleanName(document.name)
  if (typeof id !== 'string' || !idPattern.test(id) || !Number.isSafeInteger(revision) || revision < 1 || name !== document.name) {
    throw new Error('Invalid saved theme.')
  }
  const record = freeze({ id, name, document: complete(document), theme: parseXml(xml).theme, xml, extras: themeExtras(entry.extras) })
  revisions.set(record, revision)
  return record
}

const records = (entries = []) => {
  if (!Array.isArray(entries)) throw new Error('Invalid theme library.')
  const ids = new Set()
  const names = new Set()
  return Object.freeze(entries.map((entry) => {
    const record = recordOf(entry)
    const key = nameKey(record.name)
    if (ids.has(record.id) || names.has(key)) throw new Error('Duplicate saved theme.')
    ids.add(record.id)
    names.add(key)
    return record
  }))
}

export const readLibrary = (config) => records(config.get(LIBRARY_KEY))

const change = (config, previous, replacement) => {
  config.update((store) => {
    const entries = store[LIBRARY_KEY] === undefined ? [] : store[LIBRARY_KEY]
    const current = records(entries)
    const index = previous === null ? entries.length : current.findIndex(({ id }) => id === previous.id)
    if (previous !== null && (index < 0 || revisions.get(current[index]) !== revisions.get(previous) || previous.xml !== current[index].xml || JSON.stringify(previous.document) !== JSON.stringify(current[index].document) || JSON.stringify(previous.extras) !== JSON.stringify(current[index].extras))) {
      throw new Error('The saved theme changed. Reload the library before editing or removing it.')
    }
    if (replacement && current.some(({ id, name }, i) => i !== index && (id === replacement.id || nameKey(name) === nameKey(replacement.document.name)))) {
      throw new Error('Choose a different name. A saved theme already has that name.')
    }
    const next = entries.slice()
    if (replacement) next[index] = replacement
    else next.splice(index, 1)
    return { ...store, [LIBRARY_KEY]: next }
  })
}

export const saveTheme = (config, { name, document, theme, xml, extras }, previous = null) => {
  const entry = {
    id: previous === null ? `saved:${globalThis.crypto.randomUUID()}` : previous.id,
    revision: previous === null ? 1 : revisions.get(previous) + 1,
    document: { ...document, name: cleanName(name) },
    extras: extras === undefined ? previous?.extras : extras,
    xml: serializeConfig(theme, xml === null && previous === null ? null : parseXml(xml === null ? previous.xml : xml)),
  }
  const saved = recordOf(entry)
  if (!equalTheme(saved.theme, theme)) throw new Error('The theme cannot be saved without changing its values.')
  entry.document = saved.document
  entry.extras = saved.extras
  change(config, previous, entry)
  return saved
}

export const removeTheme = (config, previous) => {
  if (!revisions.has(previous)) throw new Error('Choose a saved theme to remove.')
  change(config, previous, null)
}
