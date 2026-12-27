const assert = require('./lib/bounded-assert')
const { checkPreset } = require('./lib/native-preset')

// AE-010-01, §§ 3.1–3.2: the second day's solid green plateau, not the thin antialiased edge from the first image.
checkPreset({
  id: 'aurora-3-preview',
  date: '2026-05-10',
  revision: '20db5cc30c35ad4410e940abd12b82ab5ea1f93ebb218752b31f2b71a5fed7fc',
  experimental: true,
  mode: 'dark',
  checks: {
    'sampled page, fill, icon and planet roles'(preset) {
      assert.deepEqual([preset.surfaces.background, preset.surfaces.card, preset.surfaces.chrome, preset.inks.muted, preset.space.bodyOrbit], ['#0c0c0c', '#171a27', '#171a27', '#d2d2d2', '#808080'])
    },
    'form, fleet and body inks do not overwrite Solaris'(preset, appearance) {
      const base = appearance.resolveAppearance('solaris')

      assert.deepEqual([preset.inks.body, preset.inks.text, preset.inks.onTooltip, preset.space.label], ['#dcdcdc', '#dcdcdc', '#c8c896', '#509650'])
      assert.deepEqual([base.inks.body, base.inks.onTooltip, base.space.label], ['#d2d2d2', '#d2d2d2', '#d2d2d2'])
      assert.deepEqual([preset.severity, preset.focus], [base.severity, base.focus])
    },
  },
}).then((code) => { process.exitCode = code })
