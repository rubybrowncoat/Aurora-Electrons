import { CONFIG_NAME } from '../aurora-palette'
import { configBytes, defaultTheme, equalTheme, parseConfig, serializeConfig } from './config'

const META = 'theme.json'
const PRESETS = 'Presets'
const CONFIG = 'Config'
const decoder = new TextDecoder('utf-8', { fatal: true })
const same = (left, right) => left === right || (left !== null && right !== null && left.length === right.length && left.every((value, i) => value === right[i]))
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
  }

  async open() {
    this.meta = await this.workspace.read('Meta', META)
    const first = this.meta === null
    const name = first ? null : JSON.parse(decoder.decode(this.meta)).preset
    const bytes = await this.workspace.read(CONFIG, CONFIG_NAME)
    const parsed = bytes && decoder.decode(bytes).trim() ? parseConfig(bytes) : null
    const missing = !parsed || parsed.blank
    const theme = parsed?.theme || defaultTheme()
    this.previous = bytes
    this.template = parsed
    this.selected = null
    const names = await this.list()
    let backup = null
    let warning = null
    if (first && !missing && !equalTheme(defaultTheme(), theme)) {
      backup = `Backup - ${timestamp(new Date())}.xml`
      await this.workspace.write(PRESETS, backup, bytes, { createOnly: true })
      names.push(backup)
    }
    if (first && !missing) {
      await this.select(null)
    } else if (name && names.includes(name)) {
      try {
        this.selected = await this.preset(name)
      } catch (error) {
        warning = `Cannot load ${name}. ${error.message}`
      }
    }
    return { theme, names, backup, warning, missing }
  }

  list() {
    return this.workspace.list(PRESETS)
  }

  async changed() {
    return !same(this.previous, await this.workspace.read(CONFIG, CONFIG_NAME))
  }

  async write(theme) {
    const bytes = configBytes(serializeConfig(theme, this.template))
    const parsed = parseConfig(bytes)
    if (same(bytes, this.previous)) {
      if (await this.changed()) {
        throw new Error('AuroraConfig.xml changed outside the editor. Reload the file before editing.')
      }
      return
    }
    await this.workspace.write(CONFIG, CONFIG_NAME, bytes, { previous: this.previous })
    this.previous = bytes
    this.template = parsed
  }

  async preset(name) {
    const bytes = await this.workspace.read(PRESETS, name)
    if (!bytes) {
      throw new Error('This theme no longer exists.')
    }
    return { name, bytes, ...parseConfig(bytes) }
  }

  async select(preset) {
    const meta = configBytes(JSON.stringify({ preset: preset?.name || null }))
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
