const assert = require('./lib/bounded-assert')
const { checkPreset } = require('./lib/native-preset')

// The unversioned installation sample (AE-010-03), independent of the importer's missing-field defaults. Four low-contrast fields are deliberately adapted.
checkPreset({
  id: 'aurora-331',
  date: '2026-11-03',
  revision: 'ab16268c4e2bfdc57fe949ec8889fbe4dedb78621bf3992919b7d8cfdbc79f66',
  experimental: false,
  mode: 'dark',
  checks: {
    'the complete installation inventory has one disposition per field'({ reference }) {
      const { fields, unsupported } = reference

      assert.equal(new Set([...fields.map(({ field }) => field), ...unsupported]).size, 110)
      assert.equal(unsupported.length, 85)
      assert.deepEqual(fields.filter(({ roles }) => !roles.length).map(({ field }) => field).sort(), ['TacMapSystemBodyColour', 'TextHighlightColour'])
      assert.deepEqual(Object.fromEntries(fields.filter(({ color, value }) => color !== value).map(({ field, value }) => [field, value])), { CriticalColour: '#dc0000', TacMapOrbitColour: '#80808080', ColonyCostLessThanTwoColour: '#3c5aff', ColonyCostLessThanFiveColour: '#aa5519' })
    },
    'native contacts, survey, sky, warnings and planner roles survive export'(_preset, appearance) {
      const { surfaces, inks, contacts, survey, space, severity, plan } = appearance.exportAppearanceFile('aurora-331', 1000).roles

      assert.deepEqual([surfaces.background, surfaces.chrome, inks.body, inks.text, inks.muted, inks.textMuted, inks.onFill, inks.onColor, inks.onSnackbar], ['#0c0c0c', '#171a27', '#dcdcdc', '#dcdcdc', '#dcdcdc', '#dcdcdc', '#0c0c0c', '#0c0c0c', '#0c0c0c'])
      assert.deepEqual([contacts.hostile, contacts.neutral, contacts.friendly, contacts.allied, contacts.civilian], ['#dc0000', '#90ee90', '#98fb98', '#228b22', '#64b4b4'])
      assert.deepEqual([survey.ground, survey.done, survey.left, survey.unexplored], ['#b0c4de', '#b4b4b4', '#c80000', '#eb8c00'])
      assert.deepEqual([space.background, space.label, space.jumpExplored, space.bodyOrbit], ['#0c0c0c', '#509650', '#eb8c00', '#808080'])
      assert.deepEqual([severity.action, severity.attention, severity.success], ['#ff6b6b', '#eb8c00', '#5ac85a'])
      assert.deepEqual([plan.cheap, plan.moderate, plan.costly, plan.mining, plan.cmc], ['#809aff', '#00c8ff', '#e48b49', '#3cb371', '#00dcdc'])
    },
    'a saved preview can be restored after applying the release'(_preset, appearance) {
      const saved = { appearance: 'aurora-3-preview', appearancePolicy: 'system' }
      const store = { get: (key) => saved[key], set: (key, value) => { saved[key] = value } }

      appearance.loadAppearance(store)
      for (const id of ['aurora-331', 'aurora-3-preview']) {
        appearance.applyPreset(store, id)
        appearance.loadAppearance(store)
        assert.deepEqual([saved.appearance, saved.appearancePolicy, appearance.activeAppearance().id, appearance.activeAppearance().reference.experimental], [id, 'system', id, id === 'aurora-3-preview'])
      }
    },
  },
}).then((code) => { process.exitCode = code })
