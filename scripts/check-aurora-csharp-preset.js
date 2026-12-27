const assert = require('./lib/bounded-assert')
const { checkPreset } = require('./lib/native-preset')

// The developer's galactic map before the graphics overhaul: navy, pale yellow, green discs, red rings and orange lines.
checkPreset({
  id: 'aurora-csharp',
  date: '2026-04-10',
  revision: 'dc146d36f9ef10b859f20b17b2af23f2806cc6da',
  experimental: true,
  mode: 'dark',
  checks: {
    'map samples leave the existing Classic survey marks intact'(preset, appearance) {
      const { survey, space } = preset
      const legacy = appearance.resolveAppearance('classic')

      assert.deepEqual([space.background, space.label, survey.done, survey.left, space.jumpExplored], ['#000040', '#ffffc0', '#008000', '#ff0000', '#ffa500'])
      assert.deepEqual([legacy.key, legacy.survey.done, legacy.survey.left], ['classic@2', '#199e70', '#d95926'])
    },
  },
}).then((code) => { process.exitCode = code })
