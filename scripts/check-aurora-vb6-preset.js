const assert = require('./lib/bounded-assert')
const { checkPreset } = require('./lib/native-preset')

// The Game Details PNG, excluding the title bar: 138,972 grey, 18,486 white and 8,463 black pixels. The Windows selection blue needs a darker ink on white.
checkPreset({
  id: 'aurora-vb6',
  date: '2010-12-20',
  revision: '3be93b41513e0de2315693f1da57ce9da4e4a881929c64682a927803b6834427',
  experimental: true,
  mode: 'light',
  checks: {
    'form and field colours survive export'(_preset, appearance) {
      const { surfaces, inks, focus } = appearance.exportAppearanceFile('aurora-vb6', 1000).roles

      assert.deepEqual([surfaces.background, surfaces.chrome, surfaces.card, inks.body, inks.text], ['#f0f0f0', '#f0f0f0', '#ffffff', '#000000', '#000000'])
      assert.notEqual(focus.primary, '#3399ff')
    },
  },
}).then((code) => { process.exitCode = code })
