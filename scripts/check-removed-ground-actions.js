/*
  Checks that no surface of the app offers the ground-support fighter actions the game removed (provide ground support, provide ground CAP, planetary search and destroy, planetary flak suppression, and the fighter pod), and that the Game Log still draws the old ground-support events a save from before the removal holds (src/renderer/utilities/event-icons.js, src/renderer/utilities/missile-designer.js).

  bun scripts/check-removed-ground-actions.js [--no-mutations]

  - saves: in every save of the 3.x line in saves/ (the ones with FCT_Game.LostColonies) the action table holds none of the four actions, no order row names one, and no log row has an event type that only the old ground-support events used (310, 311, 330); in a save from before the line the table holds all four, which is what a historical row is read against;
  - source: no source file of the renderer names a removed action by the name the old table gives it, and none uses an id from 211 to 214 as the id of a move action; the event ids 211 and 212 stay the two events of the current line, so the source's use of them is only the event icon table;
  - designer: the missile designer lists the ground attack pod among the options it does not build, and its inputs hold none for it, so the pod is never an available choice;
  - history: the Game Log icon of a row of event 330 in an old save is the one the type has, and the rows of the events 211 and 212 of a 3.x save are drawn as the civilian mining colony and the new shipping line, never as a ground-support event.
  Every planted fault (the icon of event 330 dropped, event 212 drawn as a ground-support event, a removed action named in a page, a removed action id used as a move action, the pod listed as a build input) is credited only when the check named for it fails by a value.
  Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')

const root = path.resolve(__dirname, '..')
const rendererDirectory = path.join(root, 'src', 'renderer')
const SAVES = path.join(root, 'saves')
const OLD_SAVE = 'AuroraDB_26Complex.db'
const REMOVED = Object.freeze([211, 212, 213, 214])
// The events only the old ground-support round wrote, and the ones that share an id with a removed action.
const SUPPORT_EVENTS = Object.freeze([310, 311, 330])
const STUBS = {
  'electron-store': 'export default class Config { get store () { return {} } set store (value) {} get path () { return \'\' } get (key, fallback) { return fallback } }',
}

const readonly = (file) => new Database(path.join(SAVES, file), { readonly: true })
const hasColumn = (database, table, column) => database.query(`select count(*) as found from pragma_table_xinfo('${table}') where name = '${column}'`).get().found > 0
const savesOf = () => fs.readdirSync(SAVES).filter((name) => /\.db$/i.test(name))
const lineSaves = () => savesOf().filter((name) => {
  const database = readonly(name)

  try {
    return hasColumn(database, 'FCT_Game', 'LostColonies')
  } finally {
    database.close()
  }
})

// The names the old action table gives the four removed actions, read from the old save.
const removedNames = () => {
  const database = readonly(OLD_SAVE)

  try {
    return database.query(`select MoveActionID as id, Description as name from DIM_MoveAction where MoveActionID in (${REMOVED.join(', ')}) order by MoveActionID`).all()
  } finally {
    database.close()
  }
}

const sourceFiles = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(directory, entry.name)

  if (entry.isDirectory()) {
    return sourceFiles(file)
  }

  return /\.(js|vue)$/.test(entry.name) && entry.name !== 'capability-reads.js' ? [file] : []
})

const SOURCES = () => Object.fromEntries(sourceFiles(rendererDirectory).map((file) => [path.relative(root, file).replace(/\\/g, '/'), fs.readFileSync(file, 'utf8')]))

// What the sources hold that offers a removed action: its old name, or one of its ids as the id of a move action (a comparison or a list written beside a MoveActionID or an action constant).
const offeringsOf = (sources, names) => {
  const found = []
  const idPattern = new RegExp(`(MoveActionID|MoveAction|ActionID|ACTION)[^\\n]{0,80}\\b(${REMOVED.join('|')})\\b`)

  for (const [file, text] of Object.entries(sources)) {
    for (const name of names) {
      if (text.toLowerCase().includes(name.toLowerCase())) {
        found.push(`${file}: ${name}`)
      }
    }

    text.split('\n').forEach((line) => {
      if (idPattern.test(line)) {
        found.push(`${file}: ${line.trim().slice(0, 80)}`)
      }
    })
  }

  return found
}

const FILES = { icons: path.join(rendererDirectory, 'utilities', 'event-icons.js'), designer: path.join(rendererDirectory, 'utilities', 'missile-designer.js') }

const worldOf = async (iconsText = fs.readFileSync(FILES.icons, 'utf8'), designerText = fs.readFileSync(FILES.designer, 'utf8'), sources = SOURCES()) => {
  const modules = await loadUtilities(['event-icons', 'missile-designer'], { stubs: STUBS, sources: { 'event-icons': iconsText, 'missile-designer': designerText } })

  return { icons: modules['event-icons'].EVENT_ICONS, designer: modules['missile-designer'], sources }
}

// The icons the types are drawn with, pinned here from the table the log has always drawn them by.
const EXPECTED = Object.freeze({ 211: 'mdi-mine', 212: 'mdi-ferry', 310: 'mdi-swap-horizontal', 311: 'mdi-swap-horizontal', 330: 'mdi-shield-sun-outline' })

const logRows = (file, game, types) => {
  const database = readonly(file)

  try {
    return database.query(`select EventType as type, count(*) as rows from FCT_GameLog where ${game === null ? '' : `GameID = ${game} and `}EventType in (${types.join(', ')}) group by EventType order by EventType`).all()
  } finally {
    database.close()
  }
}

const CHECKS = [
  {
    name: 'saves: the 3.x line holds none of the four actions, no order for one and no old support event',
    run: () => {
      const names = lineSaves()

      assert.ok(names.length >= 10, `the 3.x saves found: ${names.length}`)

      for (const name of names) {
        const database = readonly(name)

        try {
          assert.deepEqual(database.query(`select MoveActionID as id from DIM_MoveAction where MoveActionID in (${REMOVED.join(', ')})`).all(), [], `${name}: removed actions in the action table`)
          assert.deepEqual(database.query(`select distinct MoveActionID as id from FCT_MoveOrders where MoveActionID in (${REMOVED.join(', ')})`).all(), [], `${name}: orders for a removed action`)
          assert.deepEqual(database.query(`select distinct EventType as type from FCT_GameLog where EventType in (${SUPPORT_EVENTS.join(', ')})`).all(), [], `${name}: old support events in the log`)
        } finally {
          database.close()
        }
      }
    },
  },
  {
    name: 'saves: a save from before the line holds all four, which a historical row is read against',
    run: () => {
      assert.deepEqual(removedNames().map((row) => row.id), [...REMOVED], 'the old save holds the four actions')
    },
  },
  {
    name: 'source: no removed action is named or has its id used as a move action',
    run: ({ sources }) => {
      const names = removedNames().map((row) => row.name)

      assert.equal(names.length, 4, 'four names are read from the old save')
      assert.deepEqual(offeringsOf(sources, names), [], 'the sources that offer a removed action')
    },
  },
  {
    name: 'designer: the ground attack pod is never a build input or an available option',
    run: ({ designer }) => {
      const pod = designer.GATED_OPTIONS.find((option) => option.id === 'groundPod')

      assert.ok(pod, 'the pod is listed among the options the designer does not build')
      assert.deepEqual([...designer.INPUT_ROWS, ...designer.FIGURE_ROWS].filter((row) => /pod|ground/i.test(`${row.id} ${row.label || ''}`)).map((row) => row.id), [], 'a build input or figure for the pod')
      assert.deepEqual(Object.keys(designer.emptyManual()).filter((field) => /pod|ground/i.test(field)), [], 'a manual field for the pod')
    },
  },
  {
    name: 'history: the rows of event 330 in an old save are drawn as the type is, and 211 and 212 of a 3.x save as the current events',
    run: ({ icons }) => {
      const old = logRows(OLD_SAVE, null, SUPPORT_EVENTS)

      assert.deepEqual(old, [{ type: 330, rows: 12 }], 'the old save holds twelve rows of event 330')

      for (const { type } of old) {
        assert.equal(icons[type], EXPECTED[type], `the icon of event ${type}`)
      }

      const current = logRows('AuroraDB-330-thexruler-terraforming.db', 161, [211, 212])

      assert.deepEqual(current.map((row) => [row.type, row.rows]), [[211, 3], [212, 7]], 'the rows of events 211 and 212 of the played save')

      for (const { type } of current) {
        assert.equal(icons[type], EXPECTED[type], `the icon of event ${type}`)
      }

      for (const type of SUPPORT_EVENTS) {
        assert.equal(icons[type], EXPECTED[type], `the icon of the historical event ${type}`)
      }
    },
  },
]

const MUTANTS = [
  { name: 'the icon of event 330 dropped', file: 'icons', from: '  330: \'mdi-shield-sun-outline\', // Orbital Support Summary\n', to: '', fails: ['history'] },
  { name: 'event 212 drawn as a ground-support event', file: 'icons', from: '  212: \'mdi-ferry\', // New Shipping Line', to: '  212: \'mdi-swap-horizontal\', // New Shipping Line', fails: ['history'] },
  { name: 'the pod offered as a build input', file: 'designer', from: 'export const INPUT_ROWS = Object.freeze([', to: 'export const INPUT_ROWS = Object.freeze([\n  Object.freeze({ id: \'groundPod\', label: \'Ground attack pod\' }),', fails: ['designer'] },
  { name: 'a removed action named in a page', source: true, from: null, to: null, fails: ['source'] },
  { name: 'a removed action id used as a move action', source: 'id', from: null, to: null, fails: ['source'] },
]

const failedOf = async (world) => {
  const failed = []

  for (const { name, run } of CHECKS) {
    try {
      await run(world)
    } catch (error) {
      failed.push({ name, message: error.message, valueFailure: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
    }
  }

  return failed
}

const mutantWorld = async (mutant) => {
  if (mutant.file) {
    const text = fs.readFileSync(FILES[mutant.file], 'utf8')
    const mutated = plantedPatch(FILES[mutant.file], text, mutant.from, mutant.to)

    return worldOf(mutant.file === 'icons' ? mutated : undefined, mutant.file === 'designer' ? mutated : undefined)
  }

  const sources = SOURCES()
  const [first] = removedNames()

  sources['src/renderer/pages/planted.vue'] = mutant.source === 'id' ? 'const orders = rows.filter((row) => row.MoveActionID === 213)\n' : `const label = '${first.name}'\n`

  return worldOf(undefined, undefined, sources)
}

const main = async () => {
  let passed = 0
  let total = 0
  const failed = await failedOf(await worldOf())

  total += CHECKS.length
  passed += CHECKS.length - failed.length
  failed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))

  for (const mutant of mutating() ? MUTANTS : []) {
    total++

    try {
      const result = await failedOf(await mutantWorld(mutant))
      const invalid = result.find(({ valueFailure }) => !valueFailure)

      if (invalid) {
        throw new Error(`a check failed without a value: ${invalid.name}: ${invalid.message}`)
      }

      const missing = mutant.fails.filter((start) => !result.some((failure) => failure.name.startsWith(start)))

      if (missing.length) {
        throw new Error(`the check does not fail: ${missing.join(', ')}`)
      }

      passed++
    } catch (error) {
      console.log(`FAIL mutant: ${mutant.name}\n     ${error.message}`)
    }
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

main()
