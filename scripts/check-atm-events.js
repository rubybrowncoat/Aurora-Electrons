// The catalogue oracle is the game's table export. CSV examples use hand-worked ARGB values and an ATM DesignSample row.
const fs = require('fs')
const assert = require('./lib/bounded-assert')
const { loadModules, instantiate } = require('./lib/page-loader')

const run = async () => {
  const modules = await loadModules(['utilities/atm/events', 'components/atm/EventColours'])
  const { eventGroups, importEvents, exportEvents, eventDefaults } = modules['utilities/atm/events']
  const editor = modules['components/atm/EventColours'].default
  const theme = { colors: { Background: '#000040', StandardTextColour: '#D2D2D280' } }
  const base = { background: '#000040', foreground: '#d2d2d2' }
  const mount = (workspace = null) => instantiate(editor, { $store: { getters: {} }, data: { theme, workspace }, nested: true })
  const cases = {
    'game-catalogue' () {
      const rows = fs.readFileSync('.github/exports/DIM_EventType.csv', 'utf8').trim().split(/\r?\n/).slice(1)
      const ids = rows.map((row) => Number(row.split(',')[0])).filter((id) => id !== 117 && id !== 355)
      const groups = eventGroups([])
      assert.deepEqual(groups.flatMap((g) => g.events.map((e) => e.id)).sort((a, b) => a - b), ids.sort((a, b) => a - b))
      assert.deepEqual(groups.find((g) => g.events.some((e) => e.id === 219)).events.map((e) => e.id), [219, 220, 297, 227])
    },
    'save-overrides' () {
      const events = eventGroups([{ EventTypeID: 1, Description: '   ' }, { EventTypeID: 117, Description: '  Message Continued' }, { EventTypeID: 2, Description: 'Changed' }, { EventTypeID: 501, Description: 'New' }]).flatMap((g) => g.events)
      assert.ok(!events.some((e) => [1, 117].includes(e.id)))
      assert.equal(events.find((e) => e.id === 2).name, 'Changed')
      assert.equal(events.find((e) => e.id === 501).category, events.find((e) => e.id === 0).category)
    },
    'opaque-theme' () {
      assert.deepEqual(eventDefaults(theme.colors), base)
    },
    'sample-and-partial-import' () {
      const result = importEvents('\uFEFF88,-16424078,-3613456\r\n117,255,0\r\n', [88, 1], base)
      assert.deepEqual(result, { colours: { 88: { background: '#056372', foreground: '#c8dcf0' }, 117: { background: '#0000ff', foreground: '#000000' }, 1: base }, known: 1, filled: 1, skipped: 0 })
    },
    'signed-background-before-text' () {
      assert.equal(exportEvents({ 10: { foreground: '#ff0000', background: '#0000ff' }, 2: { foreground: '#ffffff', background: '#000000' } }), '2,-16777216,-1\r\n10,-16776961,-65536\r\n')
    },
    'decimal-bounds-and-last-row-wins' () {
      const csv = '0,1,1\n0, -2147483648, +2147483647,unused\n0,1.1,2\n0,3,-2147483649\n0,2147483648,1\n0,,1\n0,1\n\n'
      const result = importEvents(csv, [0], base)
      assert.deepEqual(result.colours[0], { background: '#000000', foreground: '#ffffff' })
      assert.equal(result.skipped, 5)
      assert.throws(() => importEvents('12,1,1', [0], base))
    },
    'range-toggle-and-category' () {
      const vm = mount()
      vm.choose(227, {})
      vm.choose(220, { shiftKey: true })
      assert.deepEqual([...vm.selected], [220, 297, 227])
      vm.choose(297, { ctrlKey: true })
      assert.deepEqual([...vm.selected], [220, 227])
      vm.choose(219, { ctrlKey: true, shiftKey: true })
      assert.deepEqual(vm.selected, new Set([219, 220, 297, 227]))
      vm.selectGroup(vm.groups.find((g) => g.events.some((e) => e.id === 1)), true)
      assert.deepEqual(vm.selected, new Set([219, 220, 297, 227, 1, 111, 319, 320, 328]))
    },
    async 'isolated-edit-copy-reset' () {
      const vm = mount()
      await vm.paint([1], { foreground: '#fefefe' })
      await vm.paint([1, 2], { background: '#332211' })
      assert.deepEqual(vm.palette[2], { foreground: '#d2d2d2', background: '#332211' })
      vm.copy(1)
      await vm.paint([1], vm.defaults)
      await vm.paint([2, 3], vm.copied)
      assert.deepEqual(vm.palette[1], base)
      for (const id of [2, 3]) {
        assert.deepEqual(vm.palette[id], { foreground: '#fefefe', background: '#332211' })
      }
      assert.deepEqual(vm.palette[4], base)
    },
    async 'working-copy-restart-and-conflict' () {
      let file = null
      const workspace = {
        read: () => file,
        write (area, name, bytes, { previous }) {
          if (area !== 'Working' || name !== 'EventColours.csv' || previous !== file) {
            throw new Error('conflict')
          }
          file = bytes
        },
      }
      const first = mount(workspace)
      await first.reload()
      await first.paint([0], { background: '#ff0000' })
      const next = mount(workspace)
      await next.reload()
      assert.deepEqual(next.palette[0], { foreground: '#d2d2d2', background: '#ff0000' })
      await first.paint([0], { background: '#ffffff' })
      await next.paint([0], { foreground: '#aaaaaa' })
      assert.equal(next.dirty, true)
      assert.equal(next.palette[0].foreground, '#aaaaaa')
      assert.equal(new TextDecoder().decode(file).split(',')[1], '-1')
    },
  }
  let passed = 0
  for (const [name, check] of Object.entries(cases)) {
    try {
      await check()
      passed++
    } catch (error) {
      console.error(name, error)
      process.exitCode = 1
    }
  }
  console.log(`${passed} of ${Object.keys(cases).length} checks passed`)
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
