// An isolated registry per script, with the same package and notice substitutions as the community preset checks. Dates, image digests and colour samples are supplied by each check independently of the preset.
const assert = require('./bounded-assert')
const { loadUtilities } = require('./utilities')

const stubs = {
  vue: 'export default { observable: (value) => value }',
  '@mdi/font/LICENSE?raw': 'export default "mdi"',
  '@mdi/font/package.json': 'export const version = "0.0.0"',
  'roboto-fontface/LICENSE?raw': 'export default "roboto"',
  'roboto-fontface/package.json': 'export const version = "0.0.0"',
  './notices/solaris-theme-license.txt?raw': 'export default "solaris"',
  './notices/t2d-theme-license.txt?raw': 'export default "t2d"',
}

const checkPreset = async ({ id, date, revision, experimental, mode, checks }) => {
  const { appearance, credits } = await loadUtilities(['appearance', 'credits'], { stubs })
  const preset = appearance.resolveAppearance(id)
  const cases = {
    'dated source and credit'() {
      assert.deepEqual([preset.key, preset.mode, preset.reference.experimental], [`${id}@1`, mode, experimental])
      const credit = credits.CREDITS.find((entry) => entry.id === `${id}-theme`)
      const { source } = preset.reference

      assert.deepEqual([source.revisionDate, source.revision], [date, revision])
      assert.deepEqual([credit.source.href, credit.author, credit.notices], [source.repository, source.author, []])
      const exported = appearance.exportAppearanceFile(id, 1000).provenance

      assert.deepEqual([exported.origin.id, exported.reference.source.revisionDate, exported.reference.source.revision], [id, date, revision])
    },
    'another preset can disappear and return without changing saved selections'() {
      const other = experimental ? 'aurora-331' : 'aurora-3-preview'
      const saved = appearance.PRESETS[other]
      const ids = ['classic', 'solaris', 't2d', 'cristo', 'deepblue', 'browncoats-bunk', id]

      delete appearance.PRESETS[other]
      for (const selected of ids) {
        const record = { appearance: selected, appearancePolicy: 'system' }

        appearance.loadAppearance({ get: (key) => record[key] })
        assert.equal(appearance.activeAppearance().id, selected)
      }
      appearance.PRESETS[other] = saved
      assert.equal(appearance.activeAppearance().id, id)
      appearance.previewPreset(other)
      assert.equal(appearance.activeAppearance().id, other)
      appearance.cancelPreview()
      assert.equal(appearance.activeAppearance().id, id)
    },
    ...checks,
  }
  let passed = 0

  for (const [name, run] of Object.entries(cases)) {
    try {
      run(preset, appearance)
      console.log(`ok   ${name}`)
      passed++
    } catch (error) {
      console.error(`FAIL ${name}: ${error.message}`)
    }
  }

  console.log(`${passed} of ${Object.keys(cases).length} checks passed`)

  return passed === Object.keys(cases).length ? 0 : 1
}

module.exports = { checkPreset }
