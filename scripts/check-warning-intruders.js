/*
  Checks the intruders warning of the Warnings page (the `intruders` check of src/renderer/utilities/warnings/space.js), the condition it shares for a contact the race holds now (src/renderer/utilities/contacts.js) and the Warnings line of the section flyout (src/renderer/utilities/peeks.js, '/warnings'), which counts the same systems.

  Run: bun scripts/check-warning-intruders.js [--no-mutations] [--no-browser] [--only=<text>,<text>]

  - Fixtures: an in-memory save with held and lost contacts, hostile, neutral, allied and friendly empires, and a missing game-clock row. The expected rows name each system and its empires by saved identity and give the counts, unavailable inputs, classifications and map target.
  - Saves, read only: the migrated Galactic Shogunate save (scripts/lib/fixtures.js, game 141, race 784): the rows of the warning against SQL written here from the game's rules, and the flyout line against the systems the warning lists.
  - Browser: the real Warnings page and section flyout run on the fixture save. After both reads settle, the screen readers pair visible rows with SQL by system ID, then check the heading count and group key, visible names and figures by role, the map targets and the flyout total.
  - Each planted fault must fail a named check by value, not by a throw or a page that did not load. The rewrites must pass both alone and together.
  - Controls of the harness: an assertion of a check is told from an error of the code under test.

  Synthetic frames travel through the actual formatters and browser. They bind figures to contact categories and to the saved empire names without reading the intervening prose. Prints `N of N checks passed`; any failed check sets exit code 1. A save that is not there fails its checks: none is skipped. It needs Playwright's Chromium for the browser part; with --no-browser the faults of the page are not planted, and those of the code are judged by the other checks.
*/
const fs = require('fs')
const path = require('path')
const sqlite3 = require('sqlite3')
const acorn = require('acorn')
const rawAssert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')
const { patched } = require('./lib/mutant-source')
const { startPageServer } = require('./lib/page-server')
const { observe, failedObservation, report, HarnessError, installScreen, GROUPINGS, readFigure, rolesRead, pairedBy } = require('./lib/browser-observe')
const { assert, through, runChecks, judged, caughtBy, unobserved } = require('./lib/fault-credit')
const pageLoading = require('./page-loading')
const { FIXTURE: FIXTURE_SAVE, fixtureSave } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const utilitiesDirectory = path.join(root, 'src', 'renderer', 'utilities')
const FILES = {
  space: path.join(utilitiesDirectory, 'warnings', 'space.js'),
  contacts: path.join(utilitiesDirectory, 'contacts.js'),
  peeks: path.join(utilitiesDirectory, 'peeks.js'),
  page: path.join(root, 'src', 'renderer', 'pages', 'warnings.vue'),
}

const requireOf = (specifier) => `createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`
const real = (specifier) => `import { createRequire } from 'node:module'\nexport default ${requireOf(specifier)}`

const STUBS = {
  vue: 'export default { observable: (value) => value }',
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  'lodash/groupBy': real('lodash/groupBy'),
  'lodash/partition': real('lodash/partition'),
  dayjs: real('dayjs'),
  'dayjs/plugin/utc.js': real('dayjs/plugin/utc.js'),
  romanum: real('romanum'),
}

const argument = (name) => (process.argv.find((item) => item.startsWith(`${name}=`)) || '').slice(name.length + 1)
const options = { mutations: !process.argv.includes('--no-mutations'), browser: !process.argv.includes('--no-browser') }

let checks = 0
let failures = 0

const check = (name, ok, detail = '') => {
  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`)
}

const lazy = (make) => {
  let held

  return () => {
    held = held || make()

    return held
  }
}

// The grouping of the reads in Node, the default of the "Thousands Separator" setting, and the character the module is given to write it with.
const GROUPING = 'Tick'
const SEPARATOR = GROUPINGS[GROUPING]

// ---------- reading a line back ----------

// Decode the synthetic keys supplied by fixtureWords, never the authored spelling.
const wordsOf = (table, label) => {
  const map = new Map()

  Object.entries(table).forEach(([kind, forms]) => [].concat(forms).forEach((form) => {
    assert.ok(!map.has(form) || map.get(form) === kind, `${label}: "${form}" stands for both ${map.get(form)} and ${kind}`)
    map.set(form, kind)
  }))

  return map
}

const frame = (role, value) => `⟪${role}⟫${value}⟪/${role}⟫`
const framesOf = (text, role) => [...(text || '').matchAll(new RegExp(`⟪${role}⟫([\\s\\S]*?)⟪/${role}⟫`, 'g'))].map(([, value]) => value)
const figuresIn = (text, grouping) => (text.match(/[+\u2212-]?\d+(?:[.,'’ \u00A0\u202F-]\d+)*/g) || []).map((value) => readFigure(value, grouping))

// Count frames surround an actual formatter result; the label and figure may appear in either order.
const countsOf = (grouping, text, label) => {
  const counts = {}

  framesOf(text, 'count').forEach((part) => {
    const kinds = [...new Set(framesOf(part, 'kind'))]
    const figures = [...new Set(figuresIn(part, grouping))]

    assert.equal(kinds.length, 1, `${label}: no single contact category in "${part}"`)
    assert.ok(figures.length === 1 && figures[0] !== null, `${label}: no single figure in "${part}"`)

    const [kind] = kinds
    const [count] = figures

    assert.ok(counts[kind] === undefined || counts[kind] === count, `${label}: ${kind} has conflicting counts in "${text}"`)
    counts[kind] = count
  })

  return counts
}

const sortedEntries = (record) => Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

const peekCount = (grouping, line, label) => countsOf(grouping, line, label).intruders ?? 0

// ---------- what the warning gave, as a player reads it ----------

const textOf = (cell) => (cell !== null && typeof cell === 'object' ? cell.text : cell)

// The inputs a row names as missing, read back to their kinds through the module's table of them.
const missingKinds = (ctx, result, label) => {
  if (!result) {
    return []
  }

  const words = wordsOf(ctx.space.OPEN_INPUTS, 'the inputs counted apart')

  return result.inputs.missing.map((name) => {
    assert.ok(words.has(name), `${label}: the missing input "${name}" is in no entry of the table of inputs`)

    return words.get(name)
  }).sort()
}

const racesOf = (grouping, text, label) => framesOf(text, 'race').map((part) => {
  const names = [...new Set([...framesOf(part, 'name'), ...framesOf(part, 'unnamed').map(() => null)])]

  assert.equal(names.length, 1, `${label}: no single saved empire name in "${part}"`)

  const [name] = names
  const counts = Object.fromEntries(Object.entries(countsOf(grouping, part, `${label}: the contacts of "${name}"`)).map(([kind, count]) => {
    assert.ok(kind.startsWith('neutral '), `${label}: the contacts of "${name}" are counted as ${kind}, not by type`)

    return [kind.slice('neutral '.length), count]
  }))

  return { name, counts, hostile: framesOf(part, 'hostile').length > 0 }
})

// A stored text as the browser draws it: runs of the white space it collapses (ASCII spaces, tabs and line breaks) drawn as one space, none at the ends (a save stores some empire names with a leading space); every other character, the spaces of Unicode included, as stored.
const asShown = (text) => text.replace(/[ \t\n\r]+/g, ' ').replace(/^ | $/g, '')

// The empires a line names, each by the id of the empire it stands for: a name shown stands for the empire whose stored name reads as it (through `shown`: as stored for the rows the module returns, `asShown` for the page) among those with contacts in the system (no name for the one whose name is not stored), so a name that no such empire has, or two of them named alike, fail. Returns { id: { counts, hostile } }.
const racesById = (seen, want, label, shown = (name) => name) => {
  const byName = new Map()

  Object.entries(want).forEach(([id, race]) => {
    const name = race.name === null ? null : shown(race.name)

    assert.ok(!byName.has(name), `${label}: the empires ${byName.get(name)} and ${id} are both named "${name}", so the line cannot tell them apart`)
    byName.set(name, id)
  })

  const named = {}

  seen.forEach((race) => {
    const id = byName.get(race.name === null ? null : shown(race.name))

    assert.ok(id !== undefined, `${label}: "${race.name}" is named, which is no empire with contacts there (${[...byName.keys()].join(', ')})`)
    assert.ok(!named[id], `${label}: the empire ${id} is named twice`)
    named[id] = { counts: race.counts, hostile: race.hostile }
  })

  return named
}

// The empires of a line by id, as `racesById` gives them and as the oracle holds them, as one text to compare whole.
const racesText = (races) => JSON.stringify(sortedEntries(races).map(([id, race]) => [id, sortedEntries(race.counts), race.hostile]))

// The empires a row names against those expected, by the id of each (`racesById`); then each empire's contacts by type and its hostile mark are compared with its own.
const expectRaces = (seen, want, label, shown) => {
  const named = racesById(seen, want, label, shown)

  assert.deepEqual(Object.keys(named).sort(), Object.keys(want).sort(), `${label}: the empires named`)
  Object.entries(want).forEach(([id, race]) => assert.deepEqual({ counts: sortedEntries(named[id].counts), hostile: named[id].hostile }, { counts: sortedEntries(race.counts), hostile: race.hostile }, `${label}: the contacts and the hostile mark of the empire ${id} (${race.name})`))
}

// The place a row's link must open: the Galaxy Map on the row's system, by the id the row is keyed by.
const linkFor = (id) => ({ path: '/map', system: id.slice('system:'.length) })

// The rows of the warning by id: { state, name, counts, missing, tone, races, link }. An id listed twice fails the read, so neither row can stand for the other.
const rowsSeen = (ctx, rows) => {
  const ids = rows.map((row) => row.id)

  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), [], 'the ids of the rows listed twice')

  return Object.fromEntries(rows.map((row) => {
    const label = `the row ${row.id}`

    return [row.id, { state: row.unevaluated ? 'unevaluated' : 'warning', name: textOf(row.cells.system), counts: countsOf(GROUPING, textOf(row.cells.contacts), `the contacts of ${label}`), missing: missingKinds(ctx, row.unevaluated || row.cells.contacts.result, label), tone: row.cells.contacts.tone || null, races: racesOf(GROUPING, row.caption, `the empires of ${label}`), link: row.link ? { path: row.link.path, system: row.link.query ? row.link.query.system : undefined } : null }]
  }))
}

const expectRow = (seen, id, want, label) => {
  const got = seen[id]

  assert.ok(got, `${label}: ${id} is not listed (listed: ${Object.keys(seen).join(', ') || 'none'})`)
  assert.equal(got.state, want.state, `${label}: ${id} is listed as ${got.state}, not ${want.state}`)
  assert.equal(got.name, want.name, `${label}: the name of ${id}`)
  assert.deepEqual(sortedEntries(got.counts), sortedEntries(want.counts), `${label}: the contacts counted in ${id}`)
  assert.deepEqual(got.missing, [...want.missing].sort(), `${label}: the inputs ${id} names as missing`)
  expectRaces(got.races, want.races, `${label}: the empires named under ${id}`)
  assert.deepEqual(got.link, linkFor(id), `${label}: the place the link of ${id} opens`)
}

const expectAbsent = (seen, ids, label) => ids.forEach((id) => assert.ok(!seen[id], `${label}: ${id} is listed (${JSON.stringify(seen[id])})`))

// ---------- the fixtures ----------

const DAY = 86400
const YEAR = 31536000
const NOW = 2000000000
const SUB_PULSE = 5

// [AlienRaceID, name, ContactStatus] as race 1 sees them: hostile (0), neutral (1), allied (3), friendly (2).
const ALIENS = [[2, 'Khanate', 0], [3, 'League', 1], [5, 'Union', 3], [6, 'Compact', 2]]
const SYSTEMS = [[10, 'Current'], [11, 'Faded'], [12, 'Boundary'], [13, 'Colony'], [15, 'Mixed'], [16, 'Allied'], [17, 'Departed']]
// [SystemID, ContactRaceID, ContactType, ContactID, ContactMethod, LastUpdate]: tracks of game 1 detected by race 1, in this order.
const TRACKS = [
  [10, 2, 1, 101, 1, NOW], [10, 2, 1, 101, 2, NOW - 3 * DAY], [10, 2, 1, 102, 3, NOW], [10, 2, 1, 103, 2, NOW - DAY], [10, 2, 1, 103, 1, NOW], [10, 2, 1, 104, 1, NOW], [10, 2, 1, 104, 2, NOW - DAY],
  [17, 2, 1, 101, 2, NOW - 10 * DAY],
  [11, 2, 1, 111, 2, NOW - 200 * DAY], [11, 2, 3, 112, 1, NOW - 30 * DAY], [11, 2, 4, 4501, 2, NOW - 300 * DAY], [11, 2, 4, 4501, 4, NOW - 300 * DAY],
  [12, 2, 1, 121, 1, NOW - SUB_PULSE], [12, 3, 4, 4503, 2, NOW - SUB_PULSE], [12, 2, 1, 123, 2, NOW - YEAR],
  [13, 3, 4, 4502, 2, NOW], [13, 3, 4, 4502, 4, NOW], [13, 3, 12, 4502, 1, NOW], [13, 3, 14, 4502, 1, NOW], [13, 3, 16, 4502, 1, NOW - 40 * DAY], [13, 2, 1, 4502, 1, NOW],
  [15, 2, 1, 151, 1, NOW],
  [16, 5, 1, 161, 1, NOW], [16, 6, 1, 162, 1, NOW],
]
// Game 2 stores no game time: race 7 holds a track of a hostile empire, 8, in system 30.
const CLOCKLESS = { GameID: 2, RaceID: 7, system: [30, 'Clockless'], alien: [8, 'Horde', 0], track: [30, 8, 1, 301, 1, 5000] }

// The empires a row must name, by id: { name, counts by type, hostile }.
const KHANATE = (Ship) => ({ name: 'Khanate', counts: { Ship }, hostile: true })

// Expected warning rows by system. System 13 holds a neutral colony and its ground units beside a hostile ship.
const FIXTURE = {
  'system:10': { state: 'warning', name: 'Current', counts: { 'hostile Ship': 4 }, missing: [], races: { 2: KHANATE(4) } },
  'system:13': { state: 'warning', name: 'Colony', counts: { 'hostile Ship': 1, 'neutral Population': 1, 'neutral GroundUnit': 1 }, missing: [], races: { 2: KHANATE(1), 3: { name: 'League', counts: { Population: 1, GroundUnit: 1 }, hostile: false } } },
  'system:15': { state: 'warning', name: 'Mixed', counts: { 'hostile Ship': 1 }, missing: [], races: { 2: KHANATE(1) } },
  'system:30': { state: 'unevaluated', name: 'Clockless', counts: { clock: 1 }, missing: ['clock'], races: { 8: { name: 'Horde', counts: { Ship: 1 }, hostile: true } } },
}

const sqlValue = (value) => (value === null ? 'null' : typeof value === 'string' ? `'${value.replace(/'/g, '\'\'')}'` : String(value))
const insert = (table, record) => `insert into ${table} (${Object.keys(record).join(', ')}) values (${Object.values(record).map(sqlValue).join(', ')});`

const fixtureSql = () => [
  'create table FCT_Game (GameID integer, GameTime real);',
  'create table FCT_Race (GameID integer, RaceID integer);',
  'insert into FCT_Race values (1,2),(1,3),(1,5),(1,6),(2,8),(3,2),(3,9),(4,10);',
  'create table FCT_RaceSysSurvey (GameID integer, SystemID integer, RaceID integer, Name text);',
  'create table FCT_AlienRace (GameID integer, AlienRaceID integer, ViewRaceID integer, AlienRaceName text, ContactStatus integer);',
  'create table FCT_Contacts (UniqueID integer primary key, GameID integer, SystemID integer, DetectRaceID integer, ContactRaceID integer, ContactType integer, ContactID integer, ContactMethod integer, LastUpdate real);',
  'create table FCT_Ship (GameID integer, RaceID integer, ShipID integer, ShippingLineID integer);',
  'create table FCT_DamagedComponent (ShipID integer, ComponentID integer);',
  'create table FCT_ShipDesignComponents (SDComponentID integer);',
  'create table FCT_AetherRift (GameID, SystemID, Xcor, Ycor, Diameter);',
  'create table FCT_Fleet (SystemID, RaceID, ShippingLine);',
  `create table FCT_Population (SystemID, PopulationID, RaceID, Population, ${'FuelStockpile MaintenanceStockpile Duranium Neutronium Corbomite Tritanium Boronide Mercassium Vendarite Sorium Uridium Corundium Gallicite'.split(' ').map((name) => `${name} real default 0`).join(', ')});`,
  'create table FCT_PopulationInstallations (PopID);',
  'create table FCT_GroundUnitFormation (PopulationID);',
  'insert into FCT_AetherRift values (1,10,0,0,1),(1,11,0,0,2),(1,12,0,0,3),(1,13,0,0,4),(1,999,0,0,5);',
  'insert into FCT_Population (SystemID, PopulationID, RaceID, Population, Duranium) values (10,10,1,0,0),(11,11,1,0,null),(12,12,1,0,null),(13,13,1,null,1),(999,999,1,1,1);',
  'insert into FCT_GroundUnitFormation values (12);',
  insert('FCT_Game', { GameID: 1, GameTime: NOW }),
  insert('FCT_Game', { GameID: 3, GameTime: NOW }),
  'insert into FCT_RaceSysSurvey values (3,40,1,\'Unidentified\'),(3,41,1,\'Mixed\'),(3,42,1,\'Dangling\'),(4,43,1,\'Another game\');',
  'insert into FCT_AlienRace values (3,2,1,\'Khanate\',0),(3,9,2,\'League\',2);',
  ...[[40, 9, 401, 1], [40, 9, 401, 2], [41, 9, 411, 1], [41, 2, 412, 1], [42, 10, 421, 1], [43, 2, 431, 1]].map(([SystemID, ContactRaceID, ContactID, ContactMethod]) => insert('FCT_Contacts', { GameID: 3, SystemID, DetectRaceID: 1, ContactRaceID, ContactType: 1, ContactID, ContactMethod, LastUpdate: NOW })),
  ...ALIENS.map(([AlienRaceID, AlienRaceName, ContactStatus]) => insert('FCT_AlienRace', { GameID: 1, AlienRaceID, ViewRaceID: 1, AlienRaceName, ContactStatus })),
  ...SYSTEMS.map(([SystemID, Name]) => insert('FCT_RaceSysSurvey', { GameID: 1, SystemID, RaceID: 1, Name })),
  ...TRACKS.map(([SystemID, ContactRaceID, ContactType, ContactID, ContactMethod, LastUpdate]) => insert('FCT_Contacts', { GameID: 1, SystemID, DetectRaceID: 1, ContactRaceID, ContactType, ContactID, ContactMethod, LastUpdate })),
  insert('FCT_AlienRace', { GameID: 2, AlienRaceID: CLOCKLESS.alien[0], ViewRaceID: CLOCKLESS.RaceID, AlienRaceName: CLOCKLESS.alien[1], ContactStatus: CLOCKLESS.alien[2] }),
  insert('FCT_RaceSysSurvey', { GameID: 2, SystemID: CLOCKLESS.system[0], RaceID: CLOCKLESS.RaceID, Name: CLOCKLESS.system[1] }),
  insert('FCT_Contacts', { GameID: 2, SystemID: CLOCKLESS.track[0], DetectRaceID: CLOCKLESS.RaceID, ContactRaceID: CLOCKLESS.track[1], ContactType: CLOCKLESS.track[2], ContactID: CLOCKLESS.track[3], ContactMethod: CLOCKLESS.track[4], LastUpdate: CLOCKLESS.track[5] }),
].join('\n')

const allRows = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))

// A stand-in for the app's database object: `query(sql)` resolves to [rows], as Sequelize's raw query does.
const standIn = (raw) => ({ query: async (sql) => [await allRows(raw, sql)], close: () => new Promise((resolve) => raw.close(() => resolve())) })

const openFixture = () => new Promise((resolve, reject) => {
  const raw = new sqlite3.Database(':memory:', (error) => {
    if (error) {
      reject(error)

      return
    }

    raw.exec(fixtureSql(), (failure) => (failure ? reject(failure) : resolve(standIn(raw))))
  })
})

// ---------- the saves ----------

const SAVES = [
  { id: 'save-fixture', file: fixtureSave().file, GameID: fixtureSave().game, RaceID: fixtureSave().race, lost: true },
]

const openSave = (file) => new Promise((resolve, reject) => {
  const resolved = path.resolve(root, file)

  if (!fs.existsSync(resolved)) {
    resolve(null)

    return
  }

  const raw = new sqlite3.Database(resolved, sqlite3.OPEN_READONLY, (error) => (error ? reject(error) : resolve(standIn(raw))))
})

// What the warning must list on a save, in SQL written here from the game's rules (the evidence of FU-40 cites them): one contact for each subject of a type in a system (ContactType 1 a ship, 3 a salvo, 4 a colony, 12 and 14 the ground units of a colony, 16 a shipyard), held when one of its tracks carries the game time, lost when every track carries an earlier one, and not known when the clock row is missing; empires stored as friendly (2) or allied (3) are left out. A system with a held contact of an empire of known standing is a warning; one with only contacts that are not known is not evaluated; one with only lost contacts is not listed. Each system names every empire with a contact there that is not lost, by its id: its stored name, its contacts by type and whether it is stored as hostile (0). Also the systems the warning listed before it read the time at all.
const oracleOf = async (database, GameID, RaceID) => {
  const rows = (await database.query(`select c.SystemID as systemId, s.Name as name, a.ContactStatus as status, c.ContactRaceID as raceId, a.AlienRaceName as raceName, case c.ContactType when 1 then 'Ship' when 3 then 'Salvo' when 4 then 'Population' when 12 then 'GroundUnit' when 14 then 'GroundUnit' when 16 then 'Shipyard' end as type, c.ContactID as contactId, max(c.LastUpdate = g.GameTime) as current, coalesce(sum(c.LastUpdate = g.GameTime), 0) as currentTracks, max(g.GameTime is null) as clockless, count(*) as tracks from FCT_Contacts c inner join FCT_RaceSysSurvey s on s.SystemID = c.SystemID and s.GameID = c.GameID and s.RaceID = ${RaceID} left join FCT_AlienRace a on a.GameID = c.GameID and a.AlienRaceID = c.ContactRaceID and a.ViewRaceID = ${RaceID} left join FCT_Game g on g.GameID = c.GameID where c.GameID = ${GameID} and c.DetectRaceID = ${RaceID} and c.ContactRaceID != ${RaceID} and c.ContactType in (1, 3, 4, 12, 14, 16) and (a.ContactStatus not in (2, 3) or (a.AlienRaceID is null and (c.ContactRaceID = 0 or c.ContactRaceID in (select RaceID from FCT_Race where GameID = ${GameID})))) group by c.SystemID, type, c.ContactID`))[0]
  const systems = {}
  const before = new Set()
  let tracks = 0
  let currentTracks = 0
  let contacts = 0

  rows.forEach((row) => {
    before.add(row.systemId)
    tracks += row.tracks

    const state = row.current === 1 ? 'held' : row.clockless === 1 ? 'open' : 'lost'

    if (state === 'lost') {
      return
    }

    currentTracks += row.currentTracks
    contacts += 1

    const id = `system:${row.systemId}`
    const missing = state === 'held' ? [] : ['clock']
    const kind = missing.length ? missing[0] : row.status === null ? 'unidentified' : `${row.status === 0 ? 'hostile' : 'neutral'} ${row.type}`
    const system = systems[id] = systems[id] || { name: row.name, counts: {}, missing: new Set(), known: false, races: {} }

    system.counts[kind] = (system.counts[kind] || 0) + 1
    missing.forEach((name) => system.missing.add(name))
    if (row.status === null) return
    const race = system.races[row.raceId] = system.races[row.raceId] || { name: row.raceName, counts: {}, hostile: row.status === 0 }

    race.counts[row.type] = (race.counts[row.type] || 0) + 1
    system.known = system.known || !missing.length
  })

  const expected = Object.fromEntries(Object.entries(systems).map(([id, system]) => [id, { state: system.known ? 'warning' : 'unevaluated', name: system.name, counts: system.counts, missing: [...system.missing], races: system.races }]))

  return { expected, before: before.size, tracks, currentTracks, contacts, warnings: Object.values(expected).filter((row) => row.state === 'warning').length }
}

// ---------- the page in a browser ----------

const BROWSER = { save: SAVES[0], route: '/warnings?check=intruders', path: '/warnings', check: 'intruders', read: 'readIntruders' }
const BROWSER_TIMEOUT = 120000

// What the page on screen shows of the check, and the line the open section flyout shows under the page; runs in the page, through the shared readers (`window.__screen` of scripts/lib/browser-observe.js `installScreen`). Hooks only find the elements: the lines of the check's table in the order drawn, each a line over the rows listed apart (`data-separator`) or a row (`data-row`, its id), a row's cells by their roles (`data-cell`, and `data-caption` for the line naming its empires, as the role `caption`) and the flyout's item marked as the page on screen. What each says and whether it is on screen are read from the screen: the text drawn, never a container's `textContent`, and never the value of a hook. A row's links are each link among its actions with the place it opens and whether it is on screen. The grouping is that of the app's "Thousands Separator" setting.
const readScreen = (check) => {
  const { visible, visibleText, hooked } = window.__screen
  const shown = (element) => (element && visible(element) ? visibleText(element) : undefined)
  const section = document.querySelector(`[data-check="${CSS.escape(check)}"]`)
  const lineOf = (row) => (row.hasAttribute('data-separator') ? { separator: row.getAttribute('data-separator'), on: visible(row), text: visibleText(row) } : { id: row.getAttribute('data-row'), on: visible(row), cells: [...hooked(row, 'data-cell'), ...hooked(row, 'data-caption').map((entry) => ({ ...entry, role: 'caption' }))], links: [...row.querySelectorAll('td.row-actions a[href]')].map((link) => ({ href: link.getAttribute('href'), on: visible(link) })) })
  const lines = section ? [...section.querySelectorAll('tbody > tr')].filter((row) => row.hasAttribute('data-separator') || row.hasAttribute('data-row')).map(lineOf) : []
  const item = document.querySelector('.section-flyout__item--active')

  return { grouping: window.$app.$store.getters.config.get('selectedSeparator', 'Tick'), section: Boolean(section) && visible(section), lines, flyout: item ? { peek: shown(item.querySelector('.section-flyout__peek')) } : null }
}

// Whether the page instance `uid` has its read of the check settled, on the copy of the save the app holds now, and every other read of its own too, so nothing it shows of the check waits on another.
const settledOn = ({ uid, key }) => {
  const match = window.$app.$route.matched[0]
  const vm = match && match.instances.default

  if (!vm || vm._uid !== uid || vm.loadErrors[key] === undefined || !vm.ready) {
    return false
  }

  const freshness = window.$app.$store.state.freshness
  const record = (freshness.inputs[window.$app.$route.path] || {})[key]

  return vm.loadErrors[key] !== null || Boolean(record && record.generation === freshness.generation)
}

// Whether the line of the section flyout under `route` has settled for the game, race and history revision the app shows now: its read finished (a line, or null when it failed) under the key the store gives that read, and the line, when there is one, has finished fading in on the flyout's item marked as the page on screen.
const peekSettled = (route) => {
  const store = window.$app.$store
  const { key, lines } = store.state.peeks
  const own = `${store.state.GameID}:${store.state.RaceID}:${store.state.history.revision}`

  if (!key || key.split(':').slice(1, 4).join(':') !== own || !(route in lines)) {
    return false
  }

  const span = document.querySelector('.section-flyout__item--active .section-flyout__peek > span')

  return !lines[route] || (Boolean(span) && !/(^|\s)peek-fade-/.test(span.className))
}

// The page as a player opens it: the game and race picked, the Warnings page opened on the check, and once the page's own read of the check has settled, the page's section hovered in the rail until the flyout's line under the page has settled; then the screen is read. Resolves to the record of `observe` (scripts/lib/browser-observe.js) with the value of `readScreen`.
const observePage = (browser, url) => observe(browser, async ({ page, step }) => {
  step('opening the app')
  await installScreen(page)
  await page.goto(url, { timeout: BROWSER_TIMEOUT })

  const picker = page.locator('.empire-list').first()

  step('picking the game')
  await picker.locator('.empire-list__game').first().waitFor({ timeout: BROWSER_TIMEOUT })
  const { game, race } = await picker.evaluate((element, { GameID, RaceID }) => {
    const games = element.__vue__.games
    const game = games.findIndex((row) => Number(row.GameID) === GameID)

    return { game, race: games[game]?.Races.findIndex((row) => Number(row.RaceID) === RaceID) ?? -1 }
  }, { GameID: FIXTURE_SAVE.gameId, RaceID: FIXTURE_SAVE.raceId })

  if (game < 0 || race < 0) {
    throw new HarnessError('the fixture game and race are not offered')
  }

  await picker.locator('.empire-list__game').nth(game).click({ timeout: BROWSER_TIMEOUT })

  if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) {
    step('picking the race')
    await picker.locator('.empire-list__races').nth(game).locator('.empire-list__race').nth(race).click({ timeout: BROWSER_TIMEOUT })
  }

  step('waiting for the race')
  await page.waitForFunction(() => Boolean(window.$app.$store.getters.RaceID) && Boolean(window.$app.$store.getters.racePrefix), null, { timeout: BROWSER_TIMEOUT })
  step(`opening ${BROWSER.route}`)
  await page.evaluate((to) => window.$app.$router.push(to, () => {}, () => {}), BROWSER.route)
  await page.waitForFunction(pageLoading.arrived, BROWSER.route, { timeout: BROWSER_TIMEOUT })

  const uid = await page.evaluate(() => window.$app.$route.matched[0].instances.default._uid)

  step('waiting for the page\'s read of the check')
  await page.waitForFunction(settledOn, { uid, key: BROWSER.read }, { timeout: BROWSER_TIMEOUT })
  await page.evaluate(async () => { await window.$app.$nextTick() })
  step('hovering the page\'s section in the rail')
  await page.locator('.rail__item--active').first().hover({ timeout: BROWSER_TIMEOUT })
  step('waiting for the flyout\'s line under the page')
  await page.waitForFunction(peekSettled, BROWSER.path, { timeout: BROWSER_TIMEOUT })
  step('reading the screen')

  return page.evaluate(readScreen, BROWSER.check)
})

// ---------- the checks ----------

// A check: `run(ctx)` returns to pass and throws (assert) to fail. Who failed: scripts/lib/fault-credit.js. The code under test runs only through `through`.
const results = []
const add = (id, name, run) => results.push({ id, name, run })

const fixtureRows = (ctx) => ctx.fixtureRows()

add('rift-colony-occupancy', 'a rift separates unknown colony use from unknown presence, and excludes empty and unsurveyed systems', async (ctx) => {
  const check = ctx.space.checks.find((item) => item.key === 'dangerous-rifts')
  const rows = await through('the rift read', () => check.read({ database: ctx.fixture, GameID: 1, RaceID: 1, count: String }))
  assert.deepEqual(rows.map((row) => row.id), ['rift:13:0:0', 'rift:12:0:0', 'rift:11:0:0'], 'known-empty 10 and unsurveyed 999 are not listed')
  assert.deepEqual(rows.map((row) => row.unevaluated?.status), [undefined, undefined, 'unavailable'], 'one tonne at 13 or the ground unit at 12 proves presence; at 11 only the unread stockpile could make the system occupied')
  for (const row of rows) {
    assert.equal(row.cells.colonies.result?.status, 'unavailable', `${row.id}: no settled colony-use category`)
    assert.equal(row.signature, null, `${row.id}: no settled category to snooze`)
  }
})

add('current', 'a contact with a track at the game time is listed in its system, once whatever the number of its tracks (a lost one, or one with no stored time, beside a current one), as a hostile ship, with the hostile tone', async (ctx) => {
  const seen = rowsSeen(ctx, await fixtureRows(ctx))

  expectRow(seen, 'system:10', FIXTURE['system:10'], 'the contacts held now')
  assert.equal(seen['system:10'].tone, 'error', 'the contacts of a system with a hostile contact take the hostile tone')
})

add('long-ago', 'a system whose contacts were all last detected long ago (ships, a salvo, a colony, the old track of a ship that moved on) is not listed', async (ctx) => {
  expectAbsent(rowsSeen(ctx, await fixtureRows(ctx)), ['system:11', 'system:17'], 'the contacts last detected long ago')
})

add('boundary', 'a contact last detected one sub-pulse before the game time, or exactly a year before it, is lost and its system is not listed', async (ctx) => {
  expectAbsent(rowsSeen(ctx, await fixtureRows(ctx)), ['system:12'], 'the contacts lost at the boundary')
})

add('population', 'a colony held now is one colony whatever its tracks, its ground units of both kinds are one ground unit contact, its shipyard last detected long ago is not counted, a ship with the colony\'s id is counted apart, and a colony last detected long ago is not listed', async (ctx) => {
  const seen = rowsSeen(ctx, await fixtureRows(ctx))

  expectRow(seen, 'system:13', FIXTURE['system:13'], 'the colony held now')
  expectAbsent(seen, ['system:11'], 'the colony last detected long ago')
})

add('allied', 'the held contacts of allied and friendly empires are not listed', async (ctx) => {
  expectAbsent(rowsSeen(ctx, await fixtureRows(ctx)), ['system:16'], 'the allied and friendly contacts')
})

add('races', 'each empire with contacts in a listed system is named under it by its stored name, with its own contacts by type and the hostile mark only when it is hostile; two empires in one system keep their own figures, and the row\'s link opens the Galaxy Map on the system', async (ctx) => {
  const seen = rowsSeen(ctx, await fixtureRows(ctx))

  Object.entries(FIXTURE).filter(([id]) => id !== 'system:30').forEach(([id, want]) => {
    assert.ok(seen[id], `${id} is not listed`)
    expectRaces(seen[id].races, want.races, `the empires named under ${id}`)
    assert.deepEqual(seen[id].link, linkFor(id), `the place the link of ${id} opens`)
  })
})

// The rows of the fixtures of game 1, in the order of the ids of their systems.
const FIXTURE_ORDER = ['system:10', 'system:13', 'system:15']

add('order', 'the systems are listed in the order of their ids, the ones not evaluated among them (the page sets those apart)', async (ctx) => {
  assert.deepEqual((await fixtureRows(ctx)).map((row) => row.id), FIXTURE_ORDER, 'the order of the systems listed')
})

add('contact-knowledge', 'a valid contact without a race observation stays apart; another observer, a dangling race and a second track do not give it a standing', async (ctx) => {
  const rows = await ctx.check.read({ database: ctx.fixture, GameID: 3, RaceID: 1, count: ctx.common.counter(SEPARATOR) })
  const seen = rowsSeen(ctx, rows)

  assert.deepEqual(rows.map((row) => row.id), ['system:40', 'system:41'], 'no warning for a dangling reference or for a survey from another game')
  assert.deepEqual(rows.map((row) => row.unevaluated?.status), ['unlearnt', undefined], 'only the known hostile ship decides a warning')
  assert.deepEqual(seen['system:40'].counts, { unidentified: 1 }, 'two tracks, one unidentified contact')
  assert.deepEqual(seen['system:41'].counts, { 'hostile Ship': 1, unidentified: 1 }, 'an unidentified contact is neither neutral nor hostile')
  for (const row of rows) {
    const result = row.cells.contacts.result

    assert.equal(result.status, 'unlearnt', 'a standing is hidden')
    assert.deepEqual([result.value, result.inputs.missing.length, result.inputs.hidden.length], [null, 0, 1], 'no missing clock, no private value')
    assert.equal(row.signature, null, 'the hidden standing is not a snooze category')
    assert.ok(seen[row.id].races.every((race) => race.name === null || race.name === 'Khanate'), 'no name from the other viewer')
  }
  assert.equal(peekCount(GROUPING, await ctx.peekLine(ctx.fixture, 3, 1), 'mixed systems'), 1, 'the flyout counts only the system with a known hostile')
})

add('unknown-time', 'a missing game clock leaves the contact unevaluated', async (ctx) => {
  expectRow(rowsSeen(ctx, await ctx.clocklessRows()), 'system:30', FIXTURE['system:30'], 'the contact of a game with no stored time')
})

add('peek-fixture', 'the flyout line counts the systems the warning lists as warnings: not those listed apart, not those whose contacts are lost', async (ctx) => {
  const warnings = Object.values(FIXTURE).filter((row) => row.state === 'warning').length
  const seen = rowsSeen(ctx, await fixtureRows(ctx))

  assert.equal(peekCount(GROUPING, await ctx.peekLine(ctx.fixture, 1, 1), 'the flyout line of the fixtures'), warnings, 'the flyout line of the fixtures')
  assert.equal(Object.values(seen).filter((row) => row.state === 'warning').length, warnings, 'the warnings the rule lists on the fixtures')
  assert.equal(peekCount(GROUPING, await ctx.peekLine(ctx.fixture, CLOCKLESS.GameID, CLOCKLESS.RaceID), 'the flyout line of the game with no time'), 0, 'the flyout line of the game with no stored time')
})

add('structure', 'the registered rule of the warning names the stored values it decides on: the contact\'s type, subject, empire, system and time, the game time and the standing', (ctx) => {
  const rule = ctx.provenance.getRule('warnings.intruders')
  const named = new Set(rule.structure.flatMap((entry) => {
    const [table, columns] = entry.split('.')

    return columns.split(',').map((column) => `${table}.${column.trim()}`)
  }))

  ;['FCT_Contacts.ContactType', 'FCT_Contacts.ContactID', 'FCT_Contacts.ContactRaceID', 'FCT_Contacts.SystemID', 'FCT_Contacts.LastUpdate', 'FCT_Game.GameTime', 'FCT_AlienRace.ContactStatus'].forEach((column) => assert.ok(named.has(column), `the rule's structure does not name ${column}`))
})

SAVES.forEach((save, index) => {
  add(save.id, `${save.file} (game ${save.GameID}, race ${save.RaceID}): every row of the warning, by system, its state, name, counts, missing inputs, the empires it names (by id: name, contacts by type, hostile mark) and the place its link opens, agrees with SQL written here, and the flyout line counts its warnings${save.lost ? '; the save holds systems whose contacts are all lost' : ''}`, async (ctx) => {
    const database = ctx.saves[index]

    assert.ok(database, `${save.file} is not there`)

    const oracle = ctx.oracles[index]
    const seen = rowsSeen(ctx, await ctx.saveRows(index))

    assert.deepEqual(Object.keys(seen).sort(), Object.keys(oracle.expected).sort(), 'the systems listed')
    Object.entries(oracle.expected).forEach(([id, want]) => expectRow(seen, id, want, save.file))
    assert.equal(peekCount(GROUPING, await ctx.peekLine(database, save.GameID, save.RaceID), `the flyout line on ${save.file}`), oracle.warnings, `the flyout line on ${save.file}`)

    if (save.lost) {
      assert.ok(oracle.before > Object.keys(oracle.expected).length, `${save.file} holds no system whose contacts are all lost, so it does not show the defect`)
    }
  })
})

// The screen of the variant under judgement, or a failure of the check that names why there is none.
const screenOf = (ctx) => {
  assert.ok(ctx.browser && ctx.browser.value !== null && !unobserved(ctx.browser), `the page did not get through: ${ctx.browser && ctx.browser.error}`)

  return ctx.browser.value
}

// A visible separator identifies the group by its bound key and displays its row count.
const tableOf = (screen) => {
  const groups = [{ kind: 'listed', count: null, rows: [] }]

  screen.lines.filter((line) => line.on).forEach((line) => {
    if (line.separator) {
      const [count = null] = figuresIn(line.text, screen.grouping)

      groups.push({ kind: line.separator, count, rows: [] })
    } else {
      groups[groups.length - 1].rows.push(line)
    }
  })

  return groups
}

// What a region draws, each role read its own way (scripts/lib/browser-observe.js `rolesRead`, one role at a time): `roles` is { role: [wanted, read] }, and a role on screen that `roles` does not name is a problem too.
const regionRead = (what, entries, roles) => [...Object.entries(roles).flatMap(([role, [wanted, read]]) => rolesRead(what, entries.filter((entry) => entry.role === role), { [role]: wanted }, read)), ...rolesRead(what, entries.filter((entry) => !Object.prototype.hasOwnProperty.call(roles, entry.role)), {})]

add('page-rows', 'the Warnings page shows the rows of the check as SQL says: each system paired with SQL by its id, under the line of its group whose words and number say why and how many rows are listed apart, with its name, its contacts read back through the word table, the line naming each empire there, compared by the id of the empire (its name, its contacts by type, its hostile mark), and a link that opens the Galaxy Map on the system', (ctx) => {
  const screen = screenOf(ctx)
  const expected = ctx.oracles[SAVES.indexOf(BROWSER.save)].expected
  const groups = tableOf(screen)
  const apart = Object.values(expected).filter((row) => row.state === 'unevaluated').length
  const { pairs, problems } = pairedBy('the systems shown', groups.flatMap((group) => group.rows.map((line) => ({ ...line, group: group.kind }))), Object.entries(expected).map(([id, want]) => ({ id, ...want })), (line) => line.id, (row) => row.id)

  assert.ok(screen.section, 'the section of the check is not shown')
  assert.deepEqual(screen.lines.filter((line) => !line.separator && !line.on).map((line) => line.id), [], 'rows of the check are there but cannot be seen')
  assert.deepEqual(groups.slice(1).map((group) => [group.kind, group.count]), apart ? [['unevaluated', apart]] : [], `the lines over the rows listed apart, each with the reason and the number it gives: ${JSON.stringify(groups.slice(1).map((group) => [group.kind, group.count]))}`)
  assert.deepEqual(problems, [], `the systems shown against SQL: ${JSON.stringify(problems)}`)
  pairs.forEach(([want, line]) => {
    const id = want.id
    const drawn = regionRead(`the row ${id}`, line.cells, {
      system: [asShown(want.name), (text) => text],
      contacts: [JSON.stringify(sortedEntries(want.counts)), (text) => JSON.stringify(sortedEntries(countsOf(screen.grouping, text, `the contacts shown for ${id}`)))],
      ...(Object.keys(want.races).length ? { caption: [racesText(want.races), (text) => racesText(racesById(racesOf(screen.grouping, text, `the empires shown under ${id}`), want.races, `the empires shown under ${id}`, asShown))] } : {}),
    })
    const links = line.links.filter((link) => link.on)

    assert.equal(line.group, want.state === 'warning' ? 'listed' : 'unevaluated', `the group ${id} is shown under`)
    assert.deepEqual(drawn, [], `the name, the contacts and the empires shown for ${id}: ${JSON.stringify(drawn)}`)
    assert.equal(links.length, 1, `the links shown for ${id}`)

    const target = new URL(links[0].href.replace(/^#/, ''), 'http://page/')

    assert.deepEqual({ path: target.pathname, system: target.searchParams.get('system') }, linkFor(id), `the place the link shown for ${id} opens ("${links[0].href}")`)
  })
})

add('page-peek', 'the line the section flyout shows under the Warnings page, its section hovered in the rail, counts as many systems with intruders as the page shows warnings, on a save that holds lost contacts', (ctx) => {
  const screen = screenOf(ctx)

  assert.ok(screen.flyout, 'the flyout shows no item marked as the page on screen')
  assert.equal(peekCount(screen.grouping, screen.flyout.peek, 'the flyout line'), tableOf(screen)[0].rows.length, `the flyout line "${screen.flyout.peek}" against the warnings the page shows`)
})

// ---------- the faults and the rewrites ----------

// [name, file key, from, to, the ids of the checks one of which must fail by a value (a fault), browser (served to the browser and the page read again)], one for each way the code can be wrong. Anchors are code, keys and attributes.
/* eslint-disable no-template-curly-in-string */
const MUTANTS = [
  ['every stored contact is held, a lost one included', 'contacts', '\'FCT_Contacts.LastUpdate = FCT_Game.GameTime\'', '\'FCT_Contacts.LastUpdate <= FCT_Game.GameTime\'', ['long-ago', 'boundary', 'population', 'save-fixture', 'page-rows'], true],
  ['the rule reads every stored contact', 'space', ' and (${HELD_CONTACT}) is not 0`', '`', ['long-ago', 'boundary', 'population', 'save-fixture', 'page-rows'], true],
  ['a contact with no stored time reads as held', 'space', 'contact.Held !== 1', 'contact.Held === 0', ['unknown-time']],
  ['a game time that is not stored leaves every contact out', 'space', ' and (${HELD_CONTACT}) is not 0`', ' and (${HELD_CONTACT}) = 1`', ['unknown-time']],
  ['a ship and a colony that share an id are one contact', 'space', 'const key = `${track.SystemID}:${type}:${track.ContactID}`', 'const key = `${track.SystemID}:${track.ContactID}`', ['population']],
  ['each track of a contact is a contact of its own', 'space', 'const key = `${track.SystemID}:${type}:${track.ContactID}`', 'const key = `${track.SystemID}:${type}:${track.ContactID}:${contacts.size}`', ['current', 'population']],
  ['the systems are listed the other way round', 'space', 'verdictRows(ctx, Object.values(systems), {', 'verdictRows(ctx, Object.values(systems).reverse(), {', ['order']],
  ['a friendly empire is counted', 'space', 'if ([2, 3].includes(contact.ContactStatus)) {', 'if ([3].includes(contact.ContactStatus)) {', ['allied']],
  ['a neutral contact is told as a hostile one', 'space', 'contactCount(ctx, neutrals.length, `neutral ${type}`)', 'contactCount(ctx, neutrals.length, `hostile ${type}`)', ['population']],
  ['the rule\'s structure leaves out the time of a contact and the game time', 'space', '\'FCT_Contacts.ContactType, ContactID, ContactRaceID, SystemID, LastUpdate\', \'FCT_Game.GameTime\', ', '\'FCT_Contacts.ContactType, ContactID, ContactRaceID, SystemID\', ', ['structure']],
  ['the flyout line counts every stored contact', 'peeks', ' and ${HELD_CONTACT}) as IntruderSystems', ') as IntruderSystems', ['peek-fixture', 'save-fixture', 'page-peek'], true],
  ['an empire named by a name it does not have', 'space', 'Alien.AlienRaceName || RACE_WORDS.unnamed', '\'Wrong empire\'', ['current', 'population', 'unknown-time', 'races', 'save-fixture', 'page-rows'], true],
  ['two empires of a system given each other\'s contacts', 'space', 'const intruderRaces = (ctx, races) => Object.values(races).map(({ Alien, Types }) => {', 'const intruderRaces = (ctx, races) => Object.values(races).map(({ Alien }, index, all) => { const { Types } = all[all.length - 1 - index]', ['population', 'races']],
  ['a neutral empire marked hostile', 'space', 'Alien.ContactStatus === HOSTILE ?', '[0, 1].includes(Alien.ContactStatus) ?', ['population', 'races'], true],
  ['the link of a row opens the map on the id of an empire', 'space', 'link: linkTo.map(system.SystemID),', 'link: linkTo.map(Object.keys(system.Races)[0]),', ['current', 'population', 'races', 'save-fixture', 'page-rows'], true],
  ['a row of the check is hidden', 'page', ':data-row="row.id">', ':data-row="row.id" v-show="false">', ['page-rows', 'page-peek'], true],
  ['the check is drawn with no opacity', 'page', ':data-check="section.check.key">', ':data-check="section.check.key" style="opacity: 0">', ['page-rows'], true],
  ['the contacts cell shows the name of the row', 'page', ':data-cell="column.key">{{ cellText(row, column) }}</span><provenance-mark', ':data-cell="column.key">{{ cellText(row, section.check.columns[0]) }}</span><provenance-mark', ['page-rows'], true],
  ['the contacts are drawn by a child with no opacity', 'page', ':data-cell="column.key">{{ cellText(row, column) }}</span><provenance-mark', ':data-cell="column.key"><span style="opacity: 0">{{ cellText(row, column) }}</span></span><provenance-mark', ['page-rows'], true],
  ['the line naming the empires is drawn with no opacity', 'page', 'data-caption>', 'data-caption style="opacity: 0">', ['page-rows'], true],
  ['the table is put in a slot the table does not take', 'page', '<template #default>', '<template #defaultx>', ['page-rows'], true],
]
/* eslint-enable no-template-curly-in-string */

// Rewrites that change nothing the checks observe, one of each family: each must leave every check passing.
/* eslint-disable no-template-curly-in-string */
const BENIGN = [
  ['an explicit prop and event instead of v-model on the muted switch', 'page', '<v-switch v-model="showMuted"', '<v-switch :input-value="showMuted" @change="showMuted = $event"', true],
  ['v-on longhand for the button of the other rows', 'page', '@click="toggleExpanded(section.check.key)"', 'v-on:click="toggleExpanded(section.check.key)"', true],
  ['the empires of a system named in another order', 'space', 'const intruderRaces = (ctx, races) => Object.values(races).map(({ Alien, Types }) => {', 'const intruderRaces = (ctx, races) => Object.values(races).reverse().map(({ Alien, Types }) => {', false],
  ['a parenthesised condition in the query', 'space', ' and (${HELD_CONTACT}) is not 0`', ' and ((${HELD_CONTACT}) is not 0)`', true],
  ['the column of a cell by its index', 'page', ':data-cell="column.key">{{ cellText(row, column) }}</span><provenance-mark', ':data-cell="column.key">{{ cellText(row, section.check.columns[index]) }}</span><provenance-mark', true],
  ['full opacity on the check', 'page', ':data-check="section.check.key">', ':data-check="section.check.key" style="opacity: 1">', true],
  ['the contact category precedes its figure', 'space', /^const contactCount = [^\r\n]+/m, 'const contactCount = (ctx, count, kind) => `${CONTACT_WORDS[kind][count === 1 ? 0 : 1]}: ${ctx.count(count)}`', true],
  ['the empire caption puts the saved name last and uses slashes between empires', 'space', /^ {2}return (?=[^\r\n]*Alien\.AlienRaceName)[^\r\n]+\r?\n\}\)\.join\([^\r\n]*\)/m, '  return `${types}${Alien.ContactStatus === HOSTILE ? ` (${RACE_WORDS.hostile})` : \'\'}: ${Alien.AlienRaceName || RACE_WORDS.unnamed}`\n}).join(\' / \')', true],
  ['the flyout uses bullets between counts and has no zero-count copy', 'peeks', /return named\.length \? named\.join\([^\r\n]*\) : WARNINGS_PEEK_WORDS\.none/, 'return named.join(\' • \')', true],
]
/* eslint-enable no-template-curly-in-string */

const cleanups = []

const finish = async (code) => {
  let failed = 0

  for (const cleanup of cleanups.splice(0).reverse()) {
    try {
      await cleanup()
    } catch (error) {
      failed++
      console.error(`cleanup failed: ${error && error.message ? error.message : error}`)
    }
  }

  process.exit(code || (failed ? 4 : 0))
}

const instrument = (text, prelude, wrappers) => {
  const bindings = acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'module' }).body.flatMap((node) => (node.declaration || node).declarations || [])
  const edits = wrappers.map(([name, decorator, select]) => {
    const binding = bindings.find(({ id }) => id.name === name)

    if (!binding) {
      throw new HarnessError(`the warning fixture needs the ${name} binding`)
    }

    const { start, end } = select ? select(binding.init.body) : binding.init

    return { start, end, decorator }
  })

  return prelude + edits.sort((a, b) => b.start - a.start).reduce((source, { start, end, decorator }) => `${source.slice(0, start)}${decorator}(${source.slice(start, end)})${source.slice(end)}`, text)
}

const raceMapper = (node) => {
  if (node?.type === 'CallExpression') {
    return node.callee.property?.name === 'map' ? node.arguments[0] : raceMapper(node.callee.object)
  }

  throw new HarnessError('the warning fixture needs the intruder race mapper')
}

const wordFrames = `
const frame = ${frame.toString()}
const keyedWords = (table, valueOf) => Object.freeze(Object.fromEntries(Object.keys(table).map((key) => [key, valueOf(key)])))
const countWords = (table) => keyedWords(table, (key) => key === 'none' ? table[key] : [frame('kind', key), frame('kind', key)])
`

const spaceFrames = `${wordFrames}
const inputWords = (table) => keyedWords(table, (key) => 'fixture:' + key)
const raceWords = (table) => keyedWords(table, (key) => frame(key, ''))
const framedCount = (format) => (...args) => frame('count', format(...args))
const framedRace = (format) => ({ Alien, ...race }, ...rest) => {
  const name = Alien.AlienRaceName
  const named = name ? { ...Alien, AlienRaceName: frame('name', name) } : Alien

  return frame('race', format({ ...race, Alien: named }, ...rest))
}
`

const peekFrames = `${wordFrames}
const framedCount = (format) => (...args) => {
  const text = format(...args)

  return args.slice(2).some((word) => String(word).startsWith('⟪kind⟫')) ? frame('count', text) : text
}
`

const fixtureWords = (given) => ({
  ...given,
  space: instrument(given.space, spaceFrames, [
    ['intruderRaces', 'framedRace', raceMapper],
    ['contactCount', 'framedCount'],
    ['CONTACT_WORDS', 'countWords'],
    ['OPEN_INPUTS', 'inputWords'],
    ['RACE_WORDS', 'raceWords'],
  ]),
  peeks: instrument(given.peeks, peekFrames, [['counted', 'framedCount'], ['WARNINGS_PEEK_WORDS', 'countWords']]),
})

const main = async () => {
  const only = argument('--only').split(',').filter(Boolean)
  const wanted = (kind, name = '') => only.length === 0 || (kind === 'control' ? only.includes('control') : only.some((text) => text !== 'control') && (name === '' || only.some((text) => name.includes(text))))
  const sources = Object.fromEntries(Object.entries(FILES).map(([key, file]) => [key, fs.readFileSync(file, 'utf8')]))
  const texts = new Map()
  const loadedOf = (given) => loadUtilities(['provenance', 'warnings/common', 'warnings/space', 'peeks'], { stubs: STUBS, sources: { 'warnings/space': given.space, contacts: given.contacts, peeks: given.peeks }, texts })

  const fixture = await openFixture()

  cleanups.push(() => fixture.close())

  const saves = []
  const oracles = []

  for (const save of SAVES) {
    const database = await openSave(save.file)

    saves.push(database)
    oracles.push(database ? await oracleOf(database, save.GameID, save.RaceID) : null)

    if (database) {
      cleanups.push(() => database.close())
    }
  }

  let server = null
  let chrome = null
  let startFailure = null

  if (options.browser) {
    try {
      server = await startPageServer({ save: BROWSER.save.file })
      cleanups.push(() => server.stop())
      chrome = await require('playwright').chromium.launch()
      cleanups.push(() => chrome.close())

      const warmed = await server.warm(chrome, { routes: [BROWSER.path] })

      console.log(`INFO  the page server warmed in ${warmed.seconds.toFixed(1)} s, ${warmed.attempts} attempt${warmed.attempts === 1 ? '' : 's'}`)
    } catch (error) {
      startFailure = String(error.message).split('\n')[0]
    }
  }

  const observeVariant = async (given) => {
    if (startFailure) {
      return failedObservation(startFailure)
    }

    const own = Object.keys(FILES).every((key) => given[key] === sources[key])

    const observedSources = fixtureWords(given)

    Object.entries(FILES).forEach(([key, file]) => server.replace(file, observedSources[key] === sources[key] ? null : observedSources[key]))

    try {
      const seen = await observePage(chrome, server.url)

      report(own ? 'the page' : 'a variant of the page', seen)

      return seen
    } finally {
      Object.values(FILES).forEach((file) => server.replace(file, null))
    }
  }
  // The page of a fault or a rewrite: one that did not get through is judged by nothing and stops the run, as no check may be credited with it.
  const variantSeen = async (given, what) => {
    const seen = await observeVariant(given)

    if (unobserved(seen)) {
      throw new HarnessError(`the page with ${what} did not get through: ${seen.error}`)
    }

    return seen
  }

  // The context of one variant of the sources: the modules as given, the reads they make of the fixtures and the saves, the oracles, and what the browser showed (`browser`).
  const contextOf = async (given, browser) => {
    const loaded = await loadedOf(fixtureWords(given))
    const space = loaded['warnings/space']
    const check = space.checks.find((item) => item.key === 'intruders')

    if (!check) {
      throw new HarnessError('the module has no check keyed intruders')
    }

    const read = (database, GameID, RaceID) => through('the read of the intruders check', () => check.read({ database, GameID, RaceID, RaceNPR: false, separator: SEPARATOR, count: loaded['warnings/common'].counter(SEPARATOR), options: {} }))
    const peek = loaded.peeks
    const saveReads = new Map()
    const ctx = {
      space,
      check,
      peeks: peek,
      common: loaded['warnings/common'],
      provenance: loaded.provenance,
      fixture,
      saves,
      oracles,
      browser,
      fixtureRows: lazy(() => read(fixture, 1, 1)),
      clocklessRows: lazy(() => read(fixture, CLOCKLESS.GameID, CLOCKLESS.RaceID)),
      saveRows: (index) => {
        if (!saveReads.has(index)) {
          saveReads.set(index, read(saves[index], SAVES[index].GameID, SAVES[index].RaceID))
        }

        return saveReads.get(index)
      },
      peekLine: (database, GameID, RaceID) => through('the flyout line of the Warnings page', () => peek.peeks['/warnings']({ database, GameID, RaceID, separator: SEPARATOR })),
    }
    return ctx
  }
  const list = options.browser ? results : results.filter((item) => !item.id.startsWith('page-'))
  const judge = async (ctx, given = list) => judged(await runChecks(given, ctx))
  const variantOf = (edits) => edits.reduce((given, [key, from, to]) => ({ ...given, [key]: patched(FILES[key], given[key], from, to) }), { ...sources })

  // Every fault and rewrite, and the rewrites together, apply exactly once and parse before anything runs, whatever runs: an anchor gone stale stops the run at once.
  if (options.mutations) {
    ;[...MUTANTS, ...BENIGN].forEach(([, key, from, to]) => variantOf([[key, from, to]]))
    variantOf(BENIGN.map(([, key, from, to]) => [key, from, to]))
  }

  console.log('Fixtures, saves and browser')

  const baselineSeen = options.browser ? await observeVariant(sources) : null
  const baseline = await runChecks(list, await contextOf(sources, baselineSeen))

  baseline.forEach((result) => check(`${result.id}: ${result.name}`, result.ok, result.ok ? '' : `${result.kind}: ${result.detail}`))
  SAVES.forEach((save, index) => {
    const oracle = oracles[index]

    console.log(`INFO  ${save.file}: ${oracle ? `${oracle.before} systems with a stored contact of an empire not allied or friendly (${oracle.tracks} tracks); ${Object.keys(oracle.expected).length} with a contact held now or not known to be lost (${oracle.contacts} contacts, ${oracle.currentTracks} tracks at the game time), ${oracle.warnings} of them warnings` : 'not there'}`)
  })
  check('every named save is there', saves.every(Boolean), SAVES.filter((_save, index) => !saves[index]).map((save) => save.file).join(', '))

  if (options.mutations) {
    if (wanted('planted')) {
      console.log('\nPlanted faults')

      for (const [name, key, from, to, caught, browser] of MUTANTS) {
        if (!wanted('planted', name) || (key === 'page' && !options.browser)) {
          continue
        }

        const given = variantOf([[key, from, to]])
        const failed = await judge(await contextOf(given, browser && options.browser ? await variantSeen(given, `the fault "${name}"`) : baselineSeen))
        const credited = failed.filter((result) => caught.includes(result.id) && result.kind === 'assertion')

        check(`planted: ${name}: caught by ${failed.map((result) => result.id).join(', ') || 'nothing'}; credited by ${credited.map((result) => `${result.id} (${result.threw ? 'a throw' : 'a value'})`).join(', ') || 'nothing'}`, caughtBy(failed, caught, { name }), credited.map((result) => `${result.id}: ${result.detail.slice(0, 200)}`).join('; ') || `expected an assertion of one of ${caught.join(', ')}`)
      }
    }

    if (wanted('control')) {
      console.log('\nControls of the harness')

      const probe = async (body) => (await runChecks([{ id: 'probe', name: 'probe', run: body }], {}))[0]
      const stranger = () => new rawAssert.AssertionError({ message: 'thrown by the code under test' })
      const own = await probe(() => assert.equal(1, 2))
      const ordinary = await probe(() => assert.equal(1, 1))

      check('control: a failed assertion of a check is an assertion and credits the fault it is named for, and an assertion that holds passes', own.kind === 'assertion' && caughtBy([own], ['probe']) && ordinary.ok, JSON.stringify([own, ordinary]))

      const bare = [await probe(() => { throw stranger() }), await probe(() => { throw new TypeError('crash') })]
      const stopped = await judge({}, [{ id: 'probe', name: 'probe', run: async () => { throw stranger() } }]).then(() => null, (error) => error)

      check('control: an error the code under test throws where no adapter names it is no assertion of a check, credits nothing and stops the run when a fault is judged', bare.every((result) => result.kind === 'error') && !caughtBy(bare, ['probe']) && stopped instanceof HarnessError, JSON.stringify([bare, String(stopped)]))
    }

    if (wanted('benign')) {
      console.log('\nBenign rewrites')

      for (const [name, key, from, to, browser] of BENIGN) {
        if (!wanted('benign', name) || (key === 'page' && !options.browser)) {
          continue
        }

        const given = variantOf([[key, from, to]])
        const failed = await judge(await contextOf(given, browser && options.browser ? await variantSeen(given, `the rewrite "${name}"`) : baselineSeen))

        check(`benign: ${name}: no check fails`, failed.length === 0, failed.map((result) => `${result.id}: ${result.detail}`).join('; '))
      }

      if (wanted('benign', 'every benign rewrite')) {
        const given = variantOf(BENIGN.map(([, key, from, to]) => [key, from, to]))
        const failed = await judge(await contextOf(given, options.browser ? await variantSeen(given, 'every benign rewrite together') : null))

        check('benign: every benign rewrite together: no check fails', failed.length === 0, failed.map((result) => `${result.id}: ${result.detail}`).join('; '))
      }
    }
  }

  console.log(`\n${checks - failures} of ${checks} checks passed`)
  await finish(failures ? 1 : 0)
}

main().catch(async (error) => {
  console.error(error)
  await finish(2)
})
