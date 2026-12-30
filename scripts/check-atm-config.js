// Exercise ThemeEditor with real XML, the workspace's file policy and disposable folders. Values below are hand-worked from the Aurora Default preset and the native XML format.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright')
const { openThemeStorage } = require('../src/main/theme-storage')
const assert = require('./lib/bounded-assert')
const { startPageServer } = require('./lib/page-server')
const { FIXTURE } = require('./lib/fixtures')
const { LIMIT } = require('./lib/app-page')

const host = `<template>
  <v-container fluid>
    <div class="panel-body">
      <config-conflict v-if="outside" :files="files" :theme="theme" :common="common" @resolved="resolve" />
      <theme-editor ref="editor" active :theme="theme" :workspace="workspace" :document="document" :disabled="disabled" @theme="theme = $event">
        <template #electrons><output>{{ theme.colors.Background }}</output></template>
      </theme-editor>
    </div>
  </v-container>
</template>
<script>
import ThemeEditor from '../components/atm/ThemeEditor.vue'
import ConfigConflict from '../components/atm/ConfigConflict.vue'
import { defaultTheme, parseConfig, configBytes, serializeConfig } from '../utilities/atm/config'
import { ThemeFiles } from '../utilities/atm/theme-files'
import { appearanceFromTheme } from '../utilities/atm/library'
import { portableFields } from '../utilities/atm/portable'
const workspace = {
  writable: false,
  list: window.listThemes, read: window.readTheme, write: window.writeTheme, remove: window.deleteTheme,
  onChange (callback) {
    const notify = event => callback(event.detail)
    window.addEventListener('file-change', notify)
    return () => window.removeEventListener('file-change', notify)
  },
}
export default {
  components: { ThemeEditor, ConfigConflict },
  data () {
    const theme = defaultTheme()
    return { theme, document: appearanceFromTheme(theme), disabled: false, workspace, outside: false, common: true, files: new ThemeFiles(workspace) }
  },
  methods: {
    resolve ({ files, theme, missing }) {
      if (files !== this.files) throw new Error('Review for another installation')
      this.theme = theme
      this.missing = missing
      this.outside = false
    },
  },
  mounted () {
    const files = this.files
    window.host = this
    window.files = files
    window.reconnect = () => { this.files = new ThemeFiles(workspace) }
    window.readFile = async () => {
      const result = await files.open()
      this.theme = result.theme
      return { names: result.names, missing: result.missing, background: result.theme.colors.Background }
    }
    window.createConfig = () => files.write(defaultTheme())
    window.parseTheme = xml => parseConfig(configBytes(xml))
    window.parsePortable = xml => portableFields({ format: 'aurora-theme', version: 1, document: this.document, xml })
    window.exportTheme = serializeConfig
  },
}
</script>`

const config = 'AuroraConfig.xml'
const planted = '<?xml version="1.0"?><AuroraConfig><!--keep--><Colours><Background R="1" G="2" B="3" A="10"/><IconColour R="2" G="4" B="5" A="255"/><NewColour R="10" G="15" B="255"/></Colours><ButtonStyle><FlatStyle>Popup</FlatStyle><BorderSize>4</BorderSize></ButtonStyle><ToolbarButtonStyle><FlatStyle>System</FlatStyle></ToolbarButtonStyle><MapDisplay><FontFamily>A &amp; B</FontFamily></MapDisplay><EventLog><MinimumSaveDays>0</MinimumSaveDays></EventLog><Unknown value="17"/></AuroraConfig>'
const run = async () => {
  const server = await startPageServer({ save: FIXTURE.file })
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-atm-config-'))
  const file = (name = config) => fs.readFileSync(path.join(root, name), 'utf8')
  let browser
  let passed = 0
  const check = (name, value, expected) => {
    assert.deepEqual(value, expected, name)
    passed++
    console.log(`PASS ${name}`)
  }
  try {
    fs.writeFileSync(path.join(root, `${config}.bak`), planted)
    let writable = false
    let writes = 0
    const storage = await openThemeStorage({ root, assertCurrent: () => assert.ok(fs.statSync(root).isDirectory()), assertWritable: () => assert.ok(writable), backupDatabases: () => [] })
    server.replace('src/renderer/pages/about.vue', host)
    browser = await chromium.launch()
    const page = await browser.newPage()
    const errors = []
    page.setDefaultTimeout(10000)
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (entry) => { if (['error', 'warning'].includes(entry.type())) console.log(entry.text().slice(0, 400)) })
    page.on('requestfailed', (request) => console.log(request.url(), request.failure()))
    await page.exposeFunction('listThemes', storage.list)
    await page.exposeFunction('readTheme', async (...args) => {
      const bytes = await storage.read(...args)
      return bytes && new Uint8Array(bytes)
    })
    await page.exposeFunction('writeTheme', (...args) => {
      writes++
      return storage.write(...args)
    })
    await page.exposeFunction('deleteTheme', storage.remove)
    const input = async (target, value) => {
      await target.fill(value)
      await target.press('Tab')
    }
    const edit = (name, value) => input(page.locator(`[data-field="${name}"] .theme-hex`), value)
    const open = () => page.evaluate(() => window.readFile())
    const apply = () => page.evaluate(() => window.files.write(window.host.theme))
    const rejected = async (operation) => {
      try {
        await operation()
        return false
      } catch {
        return true
      }
    }

    // The first load compiles the app from cold, which takes longer than any later step when other scripts run beside it.
    await page.goto(`${server.url}/#/about`, { timeout: LIMIT })
    await page.waitForFunction(() => window.readFile !== undefined, null, { timeout: LIMIT })
    const replace = (xml) => fs.writeFileSync(path.join(root, config), xml)
    const preview = page.locator('[data-config-preview]')
    const accept = page.locator('[data-config-accept]')
    const compare = page.locator('[data-config-compare]')
    const alert = page.locator('[data-config-conflict] [role=alert]')
    const result = page.locator('[data-config-result]')
    const show = (common) => page.evaluate((common) => {
      window.host.common = common
      window.host.outside = true
    }, common)
    const keep = async () => {
      await preview.click()
      await accept.click()
      await page.locator('[data-config-conflict]').waitFor({ state: 'detached' })
    }
    const base = '<AuroraConfig><Colours><Background R="1" G="2" B="3"/><TacMapOrbitColour R="10" G="20" B="30" A="128"/><TacMapFleetColour R="20" G="30" B="40"/></Colours><EventLog><MinimumSaveDays>90</MinimumSaveDays></EventLog></AuroraConfig>'
    const disk = base.replace('A="128"', 'A="85"').replace('R="20"', 'R="200"').replace('</AuroraConfig>', '<!--new--><Extension id="19"/><ButtonStyle><BorderSize>3</BorderSize></ButtonStyle><ToolbarButtonStyle><FlatStyle>Popup</FlatStyle></ToolbarButtonStyle><MapDisplay><FontFamily>Consolas</FontFamily></MapDisplay></AuroraConfig>').replace('90</', '<!--retain-->30</')
    replace(base)
    await open()
    await edit('Background', '#112233')
    await page.evaluate(() => {
      const draft = window.host.theme
      window.host.theme = { ...draft, colors: { ...draft.colors, TacMapOrbitColour: '#0a141e00' }, days: 45, font: 'Consolas', buttons: { ButtonStyle: { style: 'System', border: 0 }, ToolbarButtonStyle: { style: 'Flat', border: 7 } } }
    })
    replace(disk)
    await show(true)
    const orbit = page.locator('[data-config-field="colors.TacMapOrbitColour"] input[value=draft]')
    await orbit.waitFor()
    check('Identical map fonts merge without a choice; divergent edits hold the draft', [await page.locator('[data-config-field="font"]').count(), await preview.isDisabled(), await page.locator('[data-config-field] input:checked').count()], [0, true, 6])
    await orbit.press('Space')
    await page.locator('[data-config-field="days"] input[value=draft]').press('Space')
    await preview.press('Enter')
    const proposed = await result.textContent()
    check('Full preview combines disjoint edits, chosen transparency and retention, keeping disk extensions', ['<Background R="17" G="34" B="51"', '<TacMapFleetColour R="200"', '<TacMapOrbitColour R="10" G="20" B="30" A="0"', '<MinimumSaveDays><!--retain-->45</MinimumSaveDays>', '<!--new-->', '<Extension id="19"', '<FontFamily>Consolas'].map((fragment) => proposed.includes(fragment)), [true, true, true, true, true, true, true])
    await page.locator('[data-config-field="days"] input[value=disk]').press('Space')
    check('Changing a decision requires a fresh preview', await accept.isDisabled(), true)
    await preview.click()
    const newer = `${disk}\n`
    replace(newer)
    await accept.click()
    await alert.waitFor()
    check('A byte change during review preserves both versions', [file(), await page.evaluate(() => window.host.theme.days), writes], [newer, 45, 0])
    await compare.click()
    await orbit.press('Space')
    await page.locator('[data-config-field="days"] input[value=draft]').press('Space')
    await keep()
    check('Acceptance in read-only mode changes only the draft; style and border merge independently', [await page.evaluate(() => {
      const { colors, font, days, buttons } = window.host.theme
      return [colors.Background, colors.TacMapFleetColour, colors.TacMapOrbitColour, font, days, buttons]
    }), await rejected(apply), file(), writes], [['#112233', '#c81e28', '#0a141e00', 'Consolas', 45, { ButtonStyle: { style: 'System', border: 3 }, ToolbarButtonStyle: { style: 'Popup', border: 7 } }], true, newer, 0])
    replace(base)
    await page.evaluate(() => { window.host.workspace.writable = true })
    check('An external change after acceptance blocks publication before a watcher notice', [await rejected(apply), writes, file()], [true, 0, base])
    await page.evaluate(() => { window.host.workspace.writable = false })
    await show(false)
    await orbit.waitFor()
    check('A library theme is not a base, even after loading a native file', [await page.locator('[data-config-field] input:checked').count(), await preview.isDisabled()], [0, true])
    await page.locator('[data-config-all-draft]').click()
    await preview.click()
    await page.evaluate(() => window.reconnect())
    await orbit.waitFor()
    check('Changing the connected session invalidates the previous choices and preview', [await result.count(), await preview.isDisabled(), await accept.isDisabled()], [0, true, true])
    await page.evaluate(() => { window.host.files = window.files })
    await orbit.waitFor()
    await page.locator('[data-config-all-draft]').click()
    await keep()
    replace('<AuroraConfig>')
    await show(true)
    await alert.waitFor()
    check('Malformed disk XML has no path to acceptance', [await accept.count(), file(), writes], [0, '<AuroraConfig>', 0])
    fs.unlinkSync(path.join(root, config))
    fs.mkdirSync(path.join(root, config))
    try {
      await compare.click()
      await alert.waitFor()
      check('An unreadable path cannot be treated as an absent file', [await accept.count(), writes], [0, 0])
    } finally {
      fs.rmdirSync(path.join(root, config))
    }
    await compare.click()
    await keep()
    check('A deleted file stays absent after keeping the draft', [await page.evaluate(() => [window.host.missing, window.host.theme.days]), await storage.read('Config', config), writes], [[true, 45], null, 0])
    const absent = await open()
    check('Opening a missing configuration offers defaults without creating files or consuming the original backup', [absent.missing, absent.background, await storage.read('Config', config), await storage.read('Meta', 'theme.json'), await storage.list('Presets')], [true, '#0c0c0c', null, null, []])
    writable = true
    await page.evaluate(() => {
      window.host.workspace.writable = true
      return window.createConfig()
    })
    const defaults = file()
    check('Explicit creation writes the published palette and button, map and event settings', await page.evaluate((xml) => {
      const root = new DOMParser().parseFromString(xml, 'application/xml')
      return [root.querySelector('Colours').childElementCount, ...['Background', 'TacMapOrbitColour', 'GalMapJumpPointConnectionsColour', 'NavalSubFleetBoxColour'].map((name) => ['R', 'G', 'B', 'A'].map((channel) => root.querySelector(name).getAttribute(channel))), ...Array.from(root.querySelectorAll('FlatStyle, BorderSize, FontFamily, MinimumSaveDays'), (node) => node.textContent)]
    }, defaults), [104, ['12', '12', '12', null], ['128', '128', '128', '128'], ['0', '180', '0', '96'], ['80', '160', '200', null], 'Standard', '0', 'Flat', '2', 'Microsoft Sans Serif', '90'])
    check('Reject unsafe or unreadable themes before editing', await page.evaluate(() => ['<!DOCTYPE AuroraConfig><AuroraConfig/>', '<Other/>', '<AuroraConfig><Colours><Background R="256" G="0" B="1"/></Colours></AuroraConfig>', '<AuroraConfig><Colours/><Colours/></AuroraConfig>', '<AuroraConfig><EventLog><MinimumSaveDays>-2</MinimumSaveDays></EventLog></AuroraConfig>', '<AuroraConfig><MapDisplay><FontFamily>Standard Symbols PS</FontFamily></MapDisplay></AuroraConfig>'].map((xml) => {
      try {
        window.parseTheme(xml)
        return false
      } catch {
        return true
      }
    })), [true, true, true, true, true, true])
    check('Native and portable imports accept each version source alone but reject duplicates and conflicting versions', await page.evaluate(() => {
      const cases = ['<AuroraConfig version="3"/>', '<AuroraConfig Version="3"/>', '<AuroraConfig><Version>3</Version></AuroraConfig>', '<AuroraConfig version="3" Version="4"/>', '<AuroraConfig version="3"><Version>3</Version></AuroraConfig>', '<AuroraConfig Version="3"><Version>4</Version></AuroraConfig>', '<AuroraConfig version="3"><Version>3</Version><Version>4</Version></AuroraConfig>']
      return [window.parseTheme, window.parsePortable].map((parse) => cases.map((xml) => {
        try {
          parse(xml)
          return true
        } catch {
          return false
        }
      }))
    }), [[true, true, true, false, false, false, false], [true, true, true, false, false, false, false]])
    for (const blank of ['<AuroraConfig><Colours/></AuroraConfig>', '  \r\n']) {
      fs.writeFileSync(path.join(root, config), blank)
      const offered = await open()
      check('Opening a blank file does not initialize it or mark the first nonblank configuration as seen', [offered.missing, offered.background, file(), await storage.read('Meta', 'theme.json')], [true, '#0c0c0c', blank, null])
      await page.evaluate(() => window.createConfig())
      check('Initializing empty XML or whitespace leaves the session backup and first-edit marker untouched', [file(`${config}.bak`), await storage.read('Meta', 'theme.json'), await storage.list('Presets')], [planted, null, []])
    }
    const initialized = await open()
    check('Explicit initialization clears missing without replacing a previous backup', [initialized.missing, file() === defaults, file(`${config}.bak`)], [false, true, planted])
    await edit('Background', '#118811')
    check('Editing a draft has no side effect on the active configuration', [file(), file(`${config}.bak`)], [defaults, planted])
    await apply()
    check('First edit backs up the newly initialized defaults over an old backup', file(`${config}.bak`), defaults)
    fs.writeFileSync(path.join(root, 'ATM/Electrons/theme.json'), '{')
    replace('<AuroraConfig>')
    check('Invalid XML cannot become a replacement base, even after an earlier valid open', [await rejected(open), await rejected(apply), file()], [true, true, '<AuroraConfig>'])
    replace(defaults)
    check('A repaired file can be reviewed without changing damaged preset metadata', [await page.evaluate(async () => !!(await window.files.open()).warning), file('ATM/Electrons/theme.json'), file()], [true, '{', defaults])
    fs.unlinkSync(path.join(root, 'ATM/Electrons/theme.json'))
    fs.writeFileSync(path.join(root, config), planted)
    await open()
    const before = writes
    await apply()
    check('Opening and applying unchanged sparse XML do not normalize it or consume a backup', [writes, file(), await storage.list('Presets'), await storage.read('Meta', 'theme.json')], [before, planted, [], null])
    const identities = await page.evaluate(async () => {
      const names = []
      const presets = []
      for (const title of ['A', 'B']) {
        const preset = await window.files.save(window.host.theme, title)
        presets.push(preset)
        const { changed } = await window.files.write(preset.theme)
        await window.files.select(preset)
        await window.readFile()
        names.push([changed, window.files.selected.name])
      }
      for (const preset of presets) await window.files.remove(preset)
      return names
    })
    check('Applying equal-value presets persists the latest name without rewriting XML or consuming the original backup', [identities, file(), file(`${config}.bak`), await storage.list('Presets')], [[[false, 'A.xml'], [false, 'B.xml']], planted, defaults, []])
    check('Sparse files use the native fallback, not the bundled theme', await page.evaluate(() => {
      const { colors, font, buttons, days } = window.host.theme
      return [colors.Background, colors.NewColour, colors.TacMapOrbitColour, font, buttons.ButtonStyle, buttons.ToolbarButtonStyle, days]
    }), ['#010203', '#0a0fff', '#32cd32', 'A & B', { style: 'Popup', border: 4 }, { style: 'System', border: 2 }, 0])
    await page.evaluate(() => { window.host.disabled = true })
    check('Disabled editor cannot change the active draft', await page.locator('.theme-row input:enabled').count(), 0)
    await page.evaluate(() => { window.host.disabled = false })
    await page.evaluate(() => { window.initial = window.host.theme })
    await edit('Background', '#102034')
    await page.locator('.theme-fields .v-input--checkbox label').click()
    await input(page.locator('[data-field="IconColour"] .theme-alpha'), '0')
    await edit('NewColour', '#123456')
    await page.locator('[data-scene=tactical]').click()
    await page.locator('[data-ink=TacMapFleetColour] text').first().click()
    check('Clicking the preview focuses the matching editable map colour', await page.evaluate(() => document.activeElement.closest('[data-field]')?.dataset.field), 'TacMapFleetColour')
    await page.locator('[data-theme-mode="2"]').click()
    const numbers = page.locator('.theme-settings input[type=number]')
    await input(numbers.nth(1), '6')
    await input(numbers.nth(2), '120')
    check('Edits preserve the input object and pending file until explicit apply', [file(), await page.evaluate(() => [window.initial.colors.Background, window.initial.colors.IconColour, window.initial.buttons.ToolbarButtonStyle.border, window.initial.days])], [planted, ['#010203', '#020405', 2, 0]])
    await page.locator('[data-theme-mode="3"]').click()
    await page.locator('[data-ink=TacMapFleetColour] text').first().click()
    check('A preview click from another editor returns to the matching native field', await page.evaluate(() => [document.activeElement.closest('[data-field]')?.dataset.field, window.host.theme.days]), ['TacMapFleetColour', 120])
    await apply()
    const backups = await storage.list('Presets')
    check('First substantive replacement preserves non-default XML byte for byte without creating an image archive', [backups.length, /^Backup - \d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.xml$/.test(backups[0]), file(`ATM/Presets/${backups[0]}`), fs.existsSync(path.join(root, 'ATM/Backups/Originals.zip'))], [1, true, planted, false])
    check('Toolbar and retention edits go to separate native settings', [file().includes('<ToolbarButtonStyle><FlatStyle>System</FlatStyle>'), file().includes('<BorderSize>6</BorderSize>'), file().includes('<MinimumSaveDays>120</MinimumSaveDays>')], [true, true, true])
    await page.locator('[data-theme-mode="0"]').click()
    check('Apply updates channels, omits background alpha, keeps comments, unknown fields and escaped text', [file().includes('<Background R="16" G="32" B="52"/>'), file().includes('<IconColour R="2" G="4" B="5" A="0"/>'), file().includes('<NewColour R="18" G="52" B="86"/>'), file().includes('<!--keep-->'), file().includes('<Unknown value="17"/>'), file().includes('A &amp; B')], [true, true, true, true, true, true])
    check('Session backup does not rotate on subsequent file reloads or edits', file(`${config}.bak`), defaults)
    const active = file()
    const preset = 'ATM/Presets/Battle.xml'
    const save = () => page.evaluate(async () => {
      window.saved = await window.files.save(window.host.theme, 'Battle')
      return [window.saved.name, window.files.selected]
    })
    check('Create returns a native preset and does not change selection', await save(), ['Battle.xml', null])
    check('Save stores native XML and will not overwrite an existing preset on create', [file(preset), await rejected(save)], [active, true])
    await page.evaluate(() => window.files.select(window.saved))
    await edit('IconColour', '#111213')
    await page.evaluate(async () => {
      window.updated = await window.files.save(window.host.theme, 'Battle', window.saved)
    })
    check('Updating a preset preserves alpha, active bytes, active snapshot and original backup', [file(preset).includes('<IconColour R="17" G="18" B="19" A="0"/>'), file(), await page.evaluate(() => window.files.selected.theme.colors.IconColour), file(`ATM/Presets/${backups[0]}`)], [true, active, '#02040500', planted])
    check('A stale snapshot cannot update or delete a changed preset', [await rejected(() => page.evaluate(() => window.files.save(window.host.theme, 'Battle', window.saved))), await rejected(() => page.evaluate(() => window.files.remove(window.saved)))], [true, true])
    await edit('IconColour', '#808080')
    await page.evaluate(async () => { window.host.theme = (await window.files.preset('Battle.xml')).theme })
    check('Loading a preset restores its channels without applying them', [await page.locator('[data-field="IconColour"] .theme-hex').inputValue(), file()], ['#111213', active])
    fs.writeFileSync(path.join(root, config), planted)
    check('Outside edit is detected and cannot be overwritten before the watcher runs', [await page.evaluate(() => window.files.changed()), await rejected(apply), file(), file(`${config}.bak`)], [true, true, planted, defaults])
    await open()
    check('Reopening preserves the independent active file, last applied selection and one initial preset backup', [await page.evaluate(() => [window.host.theme.colors.Background, window.files.selected.name]), (await storage.list('Presets')).length], [['#010203', 'Battle.xml'], 2])
    const imported = defaults.replace('<Colours>', '<!--imported--><Colours>').replace('<MinimumSaveDays>90', '<MinimumSaveDays>15')
    const exported = await page.evaluate(async (xml) => {
      const parsed = window.parseTheme(xml)
      const imported = await window.files.save(parsed.theme, 'Imported', null, parsed)
      const loaded = await window.files.preset(imported.name)
      const exported = window.exportTheme(loaded.theme, loaded)
      await window.files.remove(imported)
      return [exported, window.files.selected.name]
    }, imported)
    check('Import and export retain native alpha, retention and extension data; unrelated removal preserves selection', [exported[0].includes('<!--imported-->'), exported[0].includes('<TacMapOrbitColour R="128" G="128" B="128" A="128"/>'), exported[0].includes('<MinimumSaveDays>15</MinimumSaveDays>'), exported[1]], [true, true, true, 'Battle.xml'])
    await page.evaluate(() => window.files.remove(window.updated))
    check('Delete clears only the removed selection and does not reset active configuration', [await storage.list('Presets'), await page.evaluate(() => window.files.selected), file()], [backups, null, planted])
    check('No unhandled browser exceptions', errors, [])
    console.log(`${passed} of ${passed} checks passed`)
  } finally {
    await browser?.close()
    await server.stop()
    for (const name of [config, `${config}.bak`, 'ATM/Electrons/theme.json', 'ATM/Electrons/History/log.json', 'ATM/Backups/Originals.zip']) {
      if (fs.existsSync(path.join(root, name))) fs.unlinkSync(path.join(root, name))
    }
    const presets = path.join(root, 'ATM/Presets')
    if (fs.existsSync(presets)) {
      for (const name of fs.readdirSync(presets)) fs.unlinkSync(path.join(presets, name))
    }
    for (const dir of ['ATM/Presets', 'ATM/Electrons/History', 'ATM/Electrons', 'ATM/Backups', 'ATM', '.']) {
      if (fs.existsSync(path.join(root, dir))) fs.rmdirSync(path.join(root, dir))
    }
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
