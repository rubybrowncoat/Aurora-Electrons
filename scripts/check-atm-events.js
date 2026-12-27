// The catalogue oracle is the game's table export. CSV examples use hand-worked ARGB values and an ATM DesignSample row.
const fs = require('fs')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadModules, instantiate } = require('./lib/page-loader')

const run = async () => {
  const modules = await loadModules(['utilities/atm/events', 'components/atm/EventColours'])
  const { eventGroups, importEvents, exportEvents, eventDefaults } = modules['utilities/atm/events']
  const editor = modules['components/atm/EventColours'].default
  const theme = { colors: { Background: '#000040', StandardTextColour: '#D2D2D280' } }
  const base = { background: '#000040', foreground: '#d2d2d2' }
  const mount = (workspace = null, database = null) => instantiate(editor, { $store: { getters: {}, state: { database } }, data: { theme, workspace }, nested: true })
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
      const result = importEvents('\uFEFF88,-16424078,-3613456\r\n117,255,0\r\n', [88, 1])
      assert.deepEqual(result.colours, { 88: { background: '#056372', foreground: '#c8dcf0' }, 117: { background: '#0000ff', foreground: '#000000' } })
      assert.deepEqual([result.known, result.filled, result.skipped, result.unlisted], [1, 1, 0, [117]])
    },
    'signed-background-before-text' () {
      assert.equal(exportEvents({ 10: { foreground: '#ff0000', background: '#0000ff' }, 2: { foreground: '#ffffff', background: '#000000' } }), '2,-16777216,-1\r\n10,-16776961,-65536\r\n')
    },
    'decimal-bounds-and-last-row-wins' () {
      const csv = '0,1,1\n0, -2147483648, +2147483647,unused\n0,1.1,2\n0,3,-2147483649\n0,2147483648,1\n0,,1\n0,1\n\n'
      const result = importEvents(csv, [0])
      assert.deepEqual(result.colours[0], { background: '#000000', foreground: '#ffffff' })
      assert.equal(result.skipped, 5)
      assert.deepEqual(result.invalid, [3, 4, 5, 6, 7])
      assert.deepEqual(result.duplicates, [{ id: 0, line: 2 }])
      assert.throws(() => importEvents('12,1,1', [0]))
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
    async 'player-scope-pairs-copy-export' () {
      const db = new Database(':memory:')
      try {
        db.run(`CREATE TABLE FCT_Game (GameID, GameName);
          CREATE TABLE FCT_Race (GameID, RaceID, RaceName, NPR, SpecialNPRID);
          CREATE TABLE DIM_EventType (EventTypeID, Description);
          CREATE TABLE FCT_EventColour (GameID, RaceID, EventTypeID, AlertColour, TextColour);
          INSERT INTO FCT_Game VALUES (1,'A'), (2,'B');
          INSERT INTO FCT_Race VALUES (1,7,'Same',0,0), (2,7,'Same',0,0), (1,8,'Empty',0,0), (1,9,'Hidden',1,0), (2,9,'Special',0,1);
          INSERT INTO DIM_EventType VALUES (1,'First'), (2,'Second'), (3,'Third');
          INSERT INTO FCT_EventColour VALUES (1,7,1,-16777152,-1), (2,7,2,255,-2960686), (1,9,1,0,0), (2,9,2,0,0), (1,7,3,64,-2960686), (1,7,4,0,0);
          PRAGMA query_only = ON;`)
        const vm = mount(null, { query: (sql) => [db.query(sql).all()] })
        await vm.loadCatalogue()
        await vm.openComparison()
        assert.deepEqual(vm.players.map((p) => p.value).sort(), ['1:7', '1:8', '2:7'])
        vm.sourceKey = '1:7'
        assert.deepEqual(vm.differences.map((r) => r.id), [1])
        assert.equal(vm.rows.find((r) => r.id === 3).sourceDefault, false)
        vm.targetKey = '2:7'
        const rows = vm.differences.sort((a, b) => a.id - b.id)
        assert.deepEqual(rows.map((r) => [r.id, r.foreground, r.background, r.sourceDefault, r.targetDefault]), [[1, true, false, false, true], [2, false, true, true, false]])
        assert.deepEqual(rows[1].target, { foreground: '#d2d2d2', background: '#0000ff' })
        vm.selectDifferences()
        vm.toggleDifference(2)
        assert.equal(exportEvents(vm.chosenPairs()), '1,-16777152,-1\r\n')
        vm.previewCopy()
        assert.deepEqual(vm.palette[1], base)
        vm.cancelReview()
        assert.equal(vm.dirty, false)
        vm.previewCopy()
        vm.acceptReview()
        assert.equal(vm.palette[1].foreground, '#ffffff')
        assert.deepEqual(vm.changed, [1])
        vm.undoReview()
        assert.deepEqual(vm.palette[1], base)
        await vm.openComparison()
        vm.sourceKey = '1:8'
        assert.equal(vm.differences.length, 0)
        assert.ok(vm.rows.every((r) => r.sourceDefault))
        vm.sourceKey = '2:7'
        vm.selectDifferences()
        vm.previewCopy()
        vm.$store.state.database = null
        await vm.loadCatalogue()
        assert.deepEqual([vm.comparing, vm.players, vm.sourceKey, vm.chosen.size, vm.review], [false, [], null, 0, null])
      } finally {
        db.close()
      }
    },
    async 'unavailable-and-stale-snapshot' () {
      let release
      const vm = mount(null, { query: () => new Promise((resolve) => { release = resolve }) })
      const pending = vm.openComparison()
      vm.$store.state.database = { query: () => { throw new Error('unreadable') } }
      await vm.loadCatalogue()
      await vm.openComparison()
      release([[{ GameID: 1, RaceID: 1, EventTypeID: null }]])
      await pending
      assert.ok(vm.comparisonError)
      assert.deepEqual(vm.players, [])
      assert.equal(vm.reading, false)
      assert.equal(vm.dirty, false)
    },
    async 'first-portable-export-waits-for-working-file' () {
      let release
      const file = new Promise((resolve) => { release = resolve })
      const workspace = { onChange: () => {}, read: () => file }
      const vm = mount(workspace)
      const loading = editor.created.call(vm)
      const exporting = vm.portableEvents()
      release(new TextEncoder().encode('1,255,-1'))
      await loading
      const csv = await exporting
      assert.equal(csv.split('\r\n').find((row) => row.startsWith('1,')), '1,-16776961,-1')
      vm.busy = true
      await assert.rejects(vm.portableEvents())
      vm.busy = false
      workspace.read = () => new TextEncoder().encode('1,0,0')
      await assert.rejects(vm.portableEvents())
    },
    async 'failed-or-superseded-portable-source' () {
      const bad = mount({ onChange: () => {}, read: () => { throw new Error('unreadable') } })
      await editor.created.call(bad)
      await assert.rejects(bad.portableEvents())
      const vm = mount({ onChange: () => {}, read: () => null })
      const loading = editor.created.call(vm)
      const exporting = vm.portableEvents()
      vm.$store.state.database = {}
      await loading
      await assert.rejects(exporting)
      const next = mount({ read: () => null })
      await next.reload()
      next.workspace.read = () => {
        next.workspace = null
        return null
      }
      await assert.rejects(next.portableEvents())
    },
    async 'merge-replace-and-scopes' () {
      const vm = mount({ read: () => new TextEncoder().encode('1,0,-1\n2,0,-1\n900,0,1') })
      await vm.reload()
      const before = await vm.portableEvents()
      assert.throws(() => vm.stageImport('900,1,1\n1,bad,bad', 'invalid'))
      assert.equal(await vm.portableEvents(), before)
      const csv = '1,0,-1\n3,0,-1\n3,1,-1\n3,broken,1\n901,1,1'
      await vm.importPortableEvents(csv)
      assert.equal(await vm.portableEvents(), before)
      assert.deepEqual([vm.review.known, vm.review.filled, vm.review.skipped, vm.review.unlisted, vm.differences.length], [2, 246, 1, [901], 1])
      vm.cancelReview()
      assert.equal(await vm.portableEvents(), before)
      vm.stageImport(csv, 'sample')
      vm.acceptReview()
      assert.equal(vm.palette[2].foreground, '#ffffff')
      assert.equal(vm.exportIds.length, 250)
      assert.ok((await vm.portableEvents()).endsWith('900,-16777216,-16777215\r\n901,-16777215,-16777215\r\n'))
      vm.scope = 'Changed'
      assert.deepEqual(vm.exportIds, [3, 901])
      vm.stageImport(csv, 'sample')
      vm.mode = 'Replace'
      assert.deepEqual(vm.removed, ['900'])
      assert.equal(vm.palette[2].foreground, '#ffffff')
      vm.acceptReview()
      assert.deepEqual(vm.palette[2], base)
      assert.deepEqual(vm.exportIds, [3, 901])
      vm.select([1, 3])
      vm.scope = 'Selected'
      assert.equal(exportEvents(vm.palette, vm.exportIds), '1,-16777216,-1\r\n3,-16777215,-1\r\n')
      vm.paint([3], base)
      assert.deepEqual(vm.changed, [901])
    },
    async 'read-only-draft-explicit-save-and-baseline' () {
      let file = null
      const workspace = { writable: false, read: () => file, write: (_area, _name, bytes) => { file = bytes } }
      const vm = mount(workspace)
      await vm.reload()
      await vm.importPortableEvents('1,1,-1')
      vm.acceptReview()
      await vm.save()
      assert.equal(file, null)
      workspace.writable = true
      assert.equal(vm.canSave, true)
      vm.paint([2], { background: '#000001' })
      assert.equal(file, null)
      await vm.save()
      assert.ok(file)
      assert.equal(vm.dirty, false)
      vm.theme = { colors: { ...theme.colors, Background: '#550000' } }
      assert.equal(await vm.portableEvents(), new TextDecoder().decode(file))
      await vm.reload(true)
      assert.deepEqual(vm.changed, [1, 2])
      vm.paint([1], base)
      assert.deepEqual(vm.changed, [2])
      file = new TextEncoder().encode('1,1,-1\nbad')
      const invalid = mount(workspace)
      await invalid.reload()
      invalid.paint([2], base)
      await invalid.save()
      assert.equal(new TextDecoder().decode(file), '1,1,-1\nbad')
    },
    async 'working-copy-restart-and-conflict' () {
      let file = null
      const workspace = {
        writable: true,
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
      await first.save()
      const next = mount(workspace)
      await next.reload()
      assert.deepEqual(next.palette[0], { foreground: '#d2d2d2', background: '#ff0000' })
      await first.paint([0], { background: '#ffffff' })
      await first.save()
      await next.paint([0], { foreground: '#aaaaaa' })
      await next.save()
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
