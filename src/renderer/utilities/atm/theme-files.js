import { CONFIG_NAME } from '../aurora-palette'
import { configBytes, defaultTheme, equalTheme, parseConfig, serializeConfig } from './config'

const META = 'theme.json'
const PRESETS = 'Presets'
const CONFIG = 'Config'
const decoder = new TextDecoder('utf-8', { fatal: true })
const same = (left, right) => left === right || (left !== null && right !== null && left.length === right.length && left.every((value, i) => value === right[i]))
const parseInstalled = (bytes) => bytes && decoder.decode(bytes).trim() ? parseConfig(bytes) : null
// Selecting an equal-value preset records its identity, but the first substantive replacement still owes the original backup.
const selectedBytes = (preset, pending) => configBytes(JSON.stringify({ preset: preset?.name || null, pending: pending || undefined }))
const selection = (bytes) => {
  if (bytes === null) return { pending: true, warning: null }
  try {
    const { preset, pending } = JSON.parse(decoder.decode(bytes))
    return { preset, pending: pending === true, warning: null }
  } catch (error) {
    return { pending: false, warning: `Cannot load the last selected preset. ${error.message}` }
  }
}

const timestamp = (now) => {
  const two = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}_${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}`
}

export const presetName = (input) => {
  const name = input.trim().replace(/\.xml$/i, '')
  if (!name || name.length > 120 || /[\p{Cc}<>:"/\\|?*]|[. ]$/u.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) {
    throw new Error('Enter a valid file name of up to 120 characters.')
  }
  return `${name}.xml`
}

// A failed write never advances the expected bytes. The workspace backs up the first version it replaces.
export class ThemeFiles {
  constructor(workspace) {
    this.workspace = workspace
    this.template = null
    this.selected = null
    this.valid = false
  }

  async open() {
    this.valid = false
    this.selected = null
    this.meta = await this.workspace.read('Meta', META)
    this.previous = await this.workspace.read(CONFIG, CONFIG_NAME)
    const parsed = parseInstalled(this.previous)
    const names = await this.list()
    const metadata = selection(this.meta)
    this.pending = metadata.pending
    let warning = metadata.warning
    if (metadata.preset && names.includes(metadata.preset)) {
      try {
        this.selected = await this.preset(metadata.preset)
      } catch (error) {
        warning = `Cannot load ${metadata.preset}. ${error.message}`
      }
    }
    this.template = parsed
    this.valid = true
    return { theme: parsed?.theme || defaultTheme(), names, warning, missing: !parsed || parsed.blank }
  }

  async review() {
    const previous = this.previous
    const bytes = await this.workspace.read(CONFIG, CONFIG_NAME)
    const template = parseInstalled(bytes)
    const meta = await this.workspace.read('Meta', META)
    return { files: this, previous, bytes, template, meta, missing: !template || template.blank }
  }

  // Check again before adopting a review. Publication will compare these same bytes in native storage.
  async recheck(review) {
    const bytes = await this.workspace.read(CONFIG, CONFIG_NAME)
    if (review.files !== this || review.previous !== this.previous || !same(review.bytes, bytes)) {
      throw new Error('AuroraConfig.xml changed during review. Compare the files again.')
    }
  }

  accept(review) {
    this.previous = review.bytes
    this.template = review.template
    this.meta = review.meta
    this.pending = selection(this.meta).pending
    this.selected = null
    this.valid = true
  }

  list() {
    return this.workspace.list(PRESETS)
  }

  async changed() {
    return !this.valid || !same(this.previous, await this.workspace.read(CONFIG, CONFIG_NAME))
  }

  async write(theme) {
    if (!this.workspace.writable) throw new Error('The Aurora folder is read-only.')
    if (await this.changed()) throw new Error('AuroraConfig.xml changed outside the editor. Compare the files before applying.')
    const existing = this.template && !this.template.blank
    const unchanged = { changed: false, backup: null }
    if (existing && equalTheme(this.template.theme, theme)) return unchanged
    const bytes = configBytes(serializeConfig(theme, this.template))
    const parsed = parseConfig(bytes)
    if (existing && equalTheme(this.template.theme, parsed.theme)) return unchanged
    const options = { previous: this.previous }
    if (this.template?.blank) options.blank = true
    if (existing && this.pending) {
      options.origin = { backup: equalTheme(defaultTheme(), this.template.theme) ? null : `Backup - ${timestamp(new Date())}.xml` }
    }
    await this.workspace.write(CONFIG, CONFIG_NAME, bytes, options)
    if (options.origin) {
      this.meta = selectedBytes(null)
      this.pending = false
    }
    this.previous = bytes
    this.template = parsed
    return { changed: true, backup: options.origin?.backup || null }
  }

  async preset(name) {
    const bytes = await this.workspace.read(PRESETS, name)
    if (!bytes) {
      throw new Error('This theme no longer exists.')
    }
    return { name, bytes, ...parseConfig(bytes) }
  }

  async select(preset) {
    if (!preset && this.meta === null) return
    const meta = selectedBytes(preset, this.pending)
    if (!same(meta, this.meta)) {
      await this.workspace.write('Meta', META, meta, { previous: this.meta })
      this.meta = meta
    }
    this.selected = preset
  }

  // Saving a library entry is independent of applying it to either application.
  async save(theme, newName, previous = null, template = null) {
    const name = previous ? previous.name : presetName(newName)
    const bytes = configBytes(serializeConfig(theme, previous || template || this.template))
    const parsed = parseConfig(bytes)
    await this.workspace.write(PRESETS, name, bytes, previous ? { previous: previous.bytes } : { createOnly: true })
    return { name, bytes, ...parsed }
  }

  async remove(preset) {
    const { name, bytes } = preset
    await this.workspace.remove(PRESETS, name, { previous: bytes })
    if (this.selected?.name === name) await this.select(null)
  }
}
