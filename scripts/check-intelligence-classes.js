/*
  Checks the alien class branches and the communication progress of the Intelligence page (utilities/intelligence.js `classType`, `classBranch`, `CLASS_BRANCHES`, `prisonersSql`, `prisonerRating`, `diplomacyShipsSql`, `contactRatings`, `attemptOutcome`, `attemptRows`, `attemptWording`, pages/intelligence.vue): which branch of the game's class tree an observed class sits under (Military, Commercial, Light Naval, Unknown) and, for a race the player has no communication with, the prisoners processed and the rating they add, the sources of the contact rating and what an attempt does in each band of the roll.

  Run: bun scripts/check-intelligence-classes.js [--no-mutations]

  The rules are the game's, and none is compared with a played 3.1 save (the owner's decision AE-31 Q7: no played save is supplied, so the figures are worked from the rules and the planted copies of the interim fixture carry the cases):
  - the branch: the game works the type of every class out each time the intelligence window is drawn, Light Naval for a class whose observed size is above 0 and at most 20, else Military for engine type 1, Commercial for 2 and Unknown for any other, and saves it in `AlienClassType`;
  - the prisoners: an attempt adds `processed / 200` (integer division) to a contact rating below 1, over the prisoner groups the viewing race holds of the alien race, and holds the rating at 1; the game stops a group of a race it has no communication with at 200 processed; the groups are saved in FCT_Prisoners;
  - the contact rating: 0 without a system where each race currently detects the other, else 0.5 or the best captain's Communications bonus on a ship with an undamaged Diplomacy Module (a bonus the commander has no row for is 1 for a multiplier);
  - the outcome of an attempt: the game's cascade of the roll and the rating into the attempt's progress.

  - `type`: the branch of a class from its observed size and engine, as an if-chain written here from the rule reads it, over a grid of sizes (0, a fraction, 19.99, 20, 20.0001, a large one) and engines; the saved type is read beside it and a class saved under another type is marked with it;
  - `fixture`: on the interim 3.1 fixture (saves/AuroraDB-310-spookyerol-migrated.db, game 141, race 784) the 18 classes of the race sit one each under a branch (8 Military, 2 Commercial, 1 Light Naval, 7 Unknown), the branch of every one equal to the type the game saved for it, and the page's read names the saved type;
  - `page`: the page's own script groups the classes of each alien race by the branch and not by the saved type (a copy with every saved type 0, one with two swapped), at the limits of 20 and just above, and the table sorts the branches in the game's order, inside one by class name or the column picked;
  - `prisoners`: the groups the race holds of each alien race (the groups on colonies of another race, of another game, or of another race's prisoners never counted), the processed count over all the groups together, the rating one for each full 200, held at 1, a race with none held a real 0;
  - `rating`: the ships with a working Diplomacy Module read from planted ships (a damaged module, a ship of another race, no captain, a captain who died, a captain with no Communications row at 1), the rating rows from them and what the prisoners add to a rating below 1;
  - `outcome`: what an attempt does at a roll and a rating, as the game's cascade reads it, over a grid of rolls and ratings with every edge;
  - `communication`: the page's own script shows the prisoners processed and the rating they add beside a race's communication while it is not established, the panel of the selected race with the prisoners, the rating rows and the bands, and no panel once communication is established;
  - `text`: the class table groups by branch, shows the class count and keys the reads; rule metadata identifies the supported save line.
  - `played`: where the file is present, the played 3.2.0 save (saves/AuroraDB-320-fetterkrolle-1.db, game 161, race 909, an owner-supplied campaign that has met no alien race and holds no prisoner) is a real witness of the empty case: the class, prisoner and diplomacy-ship reads run on a save the 3.x game wrote and give nothing, the page shows no race, class or communication panel and the captains hold it as a multiplier; skipped, and said so, where the file is not present;

  Every planted fault must fail the checks it names by a wrong value, never because a call threw. The rewrites that say the same thing must leave every check green.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { loadPage, instantiate } = require('./lib/page-loader')
const { patched, plantedPatch } = require('./lib/mutant-source')
const { mutating, refusePlanting } = require('./lib/no-mutations')
const { jobs, inParallel, runChild, lastJson } = require('./lib/check-pool')
const { chunksOf, spread } = require('./lib/mutant-chunks')
const { attrsOf, renderTree, treeOf } = require('./lib/vue-render')

const root = path.resolve(__dirname, '..')
const SAVE = 'saves/AuroraDB-310-spookyerol-migrated.db'
const GAME = 141
const RACE = 784
const PLAYED = 'saves/AuroraDB-320-fetterkrolle-1.db'
const PLAYED_GAME = 161
const PLAYED_RACE = 909
const PLAYED_PRESENT = fs.existsSync(path.join(root, PLAYED))
// The races the player has met: the Starfarers (communication attempted), the Karachi Federation (established) and the Precursors (attempted, a fixed relationship).
const STARFARERS = 787
const KARACHI = 789
const PRECURSORS = 786
const OTHER_EMPIRE = 785
const NOTED = new Set()

const FILES = {
  intelligence: path.join(root, 'src', 'renderer', 'utilities', 'intelligence.js'),
  intelligencePage: path.join(root, 'src', 'renderer', 'pages', 'intelligence.vue'),
}
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')]))

const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  dayjs: `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.join(root, 'package.json'))})('dayjs')`,
  'dayjs/plugin/utc.js': `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.join(root, 'package.json'))})('dayjs/plugin/utc.js')`,
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}
const APPEARANCE = 'export const activeAppearance = () => ({}); export const toneColor = () => undefined'

const memo = (make) => {
  let made = null

  return () => made || (made = make())
}

// ---- The modules and the page as shipped, or with edits planted ---------------------------------------------------
const textWith = (edits = []) => edits.reduce((text, edit) => ({ ...text, [edit.target]: patched(FILES[edit.target], text[edit.target], edit.from, edit.to) }), { ...ORIGINALS })

const worldOf = (texts = { ...ORIGINALS }) => ({
  texts,
  modules: memo(() => loadUtilities(['intelligence'], { stubs: STUBS, sources: { intelligence: texts.intelligence } })),
  page: memo(() => loadPage('pages/intelligence', { stubs: STUBS, modules: { 'utilities/appearance': APPEARANCE }, sources: { 'pages/intelligence': texts.intelligencePage, 'utilities/intelligence': texts.intelligence, 'utilities/guide/intelligence': texts.intelligenceGuide } })),
})

// ---- The fixture, as in-memory copies ------------------------------------------------------------------------------
let BYTES = null
const COPIES = new Map()
let HOLDERS = null

// What the plants refer to, read from the saved rows: the colonies of the player's race and of another empire, the first species and the ships and commanders the diplomacy plants use.
const holdersOf = (database) => {
  const colonies = database.query(`select PopulationID from FCT_Population where GameID = ${GAME} and RaceID = ${RACE} order by PopulationID limit 2`).all().map((row) => row.PopulationID)
  const other = database.query(`select PopulationID from FCT_Population where GameID = ${GAME} and RaceID = ${OTHER_EMPIRE} order by PopulationID limit 1`).get().PopulationID
  const species = database.query('select min(SpeciesID) as SpeciesID from FCT_Species').get().SpeciesID
  const griffins = database.query(`select ShipID from FCT_Ship where GameID = ${GAME} and RaceID = ${RACE} and ShipClassID = 63034 order by ShipID limit 8`).all().map((row) => row.ShipID)
  const captainOf = (ship) => database.query(`select CommanderID from FCT_Commander where CommandType = 1 and CommandID = ${ship} and Deceased = 0 limit 1`).get().CommanderID

  return { colonies, other, species, griffins, captains: griffins.map(captainOf), alien: database.query(`select ShipID from FCT_Ship where GameID = ${GAME} and RaceID = ${OTHER_EMPIRE} limit 1`).get().ShipID }
}

const prisoners = (holders, population, race, held, processed, game = GAME) => `insert into FCT_Prisoners (GameID, PopulationID, PrisonerRaceID, PrisonerSpeciesID, NumPrisoners, NumProcessed) values (${game}, ${population}, ${race}, ${holders.species}, ${held}, ${processed})`

const classOf = (name, set) => `update FCT_AlienClass set ${set} where GameID = ${GAME} and ViewRaceID = ${RACE} and ClassName = '${name}'`

const DIPLOMACY_CLASS = 63064
const DIPLOMACY_MODULE = 65902

const PLANTS = {
  intact: () => [],
  contacts: () => [
    `update FCT_Contacts set ContactRaceID = ${OTHER_EMPIRE} where DetectRaceID = ${RACE} and ContactID = 196121`,
    `update FCT_Contacts set ContactRaceID = 999999 where DetectRaceID = ${RACE} and ContactID = 196122`,
  ],
  observations: () => [
    `create temp table specimen as select * from FCT_AlienPopulation where GameID = ${GAME} and ViewingRaceID = ${RACE} and AlienRaceID = ${KARACHI}`,
    ...[0, 100, 200, 300, 500, 501].flatMap((peak, index) => [
      `update specimen set PopulationID = ${97000 + index}, PopulationName = 'Sample ${index}', MaxIntelligence = ${peak}, AlienPopulationIntelligencePoints = ${peak}, Installations = ${[52, 4, 0, 27, 16, 8][index]}`,
      'insert into FCT_AlienPopulation select * from specimen',
    ]),
    `update specimen set AlienRaceID = ${PRECURSORS}, MaxIntelligence = 0, AlienPopulationIntelligencePoints = 0, PopulationID = 98000`,
    'insert into FCT_AlienPopulation select * from specimen',
    `update FCT_AlienGroundUnitClass set Hits = 20, Penetrated = 19, Destroyed = 0, WeaponsKnown = 0 where AlienGroundUnitClassID = 22 and ViewRaceID = ${RACE}`,
    `update FCT_AlienRaceSensor set IntelligencePoints = 100, Range = 900000000 where Name = 'AS #7' and ViewingRaceID = ${RACE}`,
    `update FCT_AlienRaceSensor set IntelligencePoints = 101, Range = 0 where Name = 'AS #8' and ViewingRaceID = ${RACE}`,
  ],
  // The saved type of every class the player's race has observed is the default, as for a class the window was never drawn for.
  stale: () => [`update FCT_AlienClass set AlienClassType = 0 where GameID = ${GAME} and ViewRaceID = ${RACE}`],
  // Two classes saved under each other's type.
  swapped: () => [classOf('Micah', 'AlienClassType = 2'), classOf('Allman', 'AlienClassType = 3')],
  // The limits of 20 hull spaces, and a size of nothing: Allman (engine 1) at 20, Comigan (1) just above, Elric (1) at 0, Hillman (1) a fraction, Manticore (2) at 20, Nuernberg (2) just above, Berlin (0) at 20, Unna (0) just above, Micah (0) just above.
  limits: () => [classOf('Allman', 'TCS = 20'), classOf('Comigan', 'TCS = 20.0001'), classOf('Elric', 'TCS = 0'), classOf('Hillman', 'TCS = 0.5'), classOf('Manticore', 'TCS = 20'), classOf('Nuernberg', 'TCS = 20.0001'), classOf('Berlin', 'TCS = 20'), classOf('Unna', 'TCS = 20.0001'), classOf('Micah', 'TCS = 20.0001')],
  // Prisoners: the Starfarers' two groups on the player's colonies (199 processed in all), a group on another empire's colony and one of another game that never count; the Precursors' one group at 399 processed; the Karachi Federation's one group of 250, a race the player is in communication with.
  held: (h) => [prisoners(h, h.colonies[0], STARFARERS, 500, 199), prisoners(h, h.colonies[1], STARFARERS, 300, 0), prisoners(h, h.other, STARFARERS, 900, 400), prisoners(h, h.colonies[0], STARFARERS, 50, 50, 999), prisoners(h, h.colonies[0], PRECURSORS, 600, 399), prisoners(h, h.colonies[0], KARACHI, 250, 250)],
  // The edges of the rating: three groups of 150 (450 together, so 1 although each is under 200), one of exactly 200, and one smaller Karachi Federation group.
  edges: (h) => [prisoners(h, h.colonies[0], STARFARERS, 150, 150), prisoners(h, h.colonies[1], STARFARERS, 150, 150), prisoners(h, h.colonies[0], STARFARERS, 150, 150), prisoners(h, h.colonies[0], PRECURSORS, 300, 200), prisoners(h, h.colonies[0], KARACHI, 100, 50)],
  // The Precursors with no communication at all, and the Starfarers with 400 processed.
  silent: (h) => [`update FCT_AlienRace set CommStatus = 0 where GameID = ${GAME} and ViewRaceID = ${RACE} and AlienRaceID = ${PRECURSORS}`, prisoners(h, h.colonies[0], PRECURSORS, 250, 80), prisoners(h, h.colonies[0], STARFARERS, 600, 400)],
  // The statuses of communication the game runs no attempt for, with prisoners held: the Precursors communication impossible (399 processed), the Starfarers a status the game does not name (400 processed); the Karachi Federation stay in communication.
  states: (h) => [`update FCT_AlienRace set CommStatus = 3 where GameID = ${GAME} and ViewRaceID = ${RACE} and AlienRaceID = ${PRECURSORS}`, `update FCT_AlienRace set CommStatus = 9 where GameID = ${GAME} and ViewRaceID = ${RACE} and AlienRaceID = ${STARFARERS}`, prisoners(h, h.colonies[0], PRECURSORS, 600, 399), prisoners(h, h.colonies[0], STARFARERS, 600, 400), prisoners(h, h.colonies[0], KARACHI, 250, 250)],
  // Griffins made diplomacy ships: the first with a captain whose Communications is 1.4, the second a captain with no such row, the third with no captain, the fourth with its module wholly damaged, the fifth also wholly damaged, the sixth with a dead captain; a ship of another empire of the same class.
  ships: (h) => [
    `update FCT_Ship set ShipClassID = ${DIPLOMACY_CLASS} where ShipID in (${h.griffins.slice(0, 6).join(', ')}, ${h.alien})`,
    `insert into FCT_CommanderBonuses (CommanderID, BonusID, BonusValue, GameID) values (${h.captains[0]}, 22, 1.4, ${GAME})`,
    `delete from FCT_CommanderBonuses where CommanderID = ${h.captains[1]} and BonusID = 22`,
    `update FCT_Commander set CommandType = 0, CommandID = 0 where CommanderID = ${h.captains[2]}`,
    `insert into FCT_DamagedComponent (ShipID, ComponentID, GameID, Number) values (${h.griffins[3]}, ${DIPLOMACY_MODULE}, ${GAME}, 1)`,
    `insert into FCT_DamagedComponent (ShipID, ComponentID, GameID, Number) values (${h.griffins[4]}, ${DIPLOMACY_MODULE}, ${GAME}, 1)`,
    `update FCT_Commander set Deceased = 1 where CommanderID = ${h.captains[5]}`,
  ],
}

// The statements of a plant, each on a fresh copy of the saved bytes (a plant that needs another's rows is a list of both).
const INDEXES = [
  'create index if not exists idx_ae_cb on FCT_CommanderBonuses (CommanderID, BonusID)',
  'create index if not exists idx_ae_cmd on FCT_Commander (GameID, RaceID, CommandType, CommandID)',
  'create index if not exists idx_ae_ship on FCT_Ship (GameID, RaceID, ShipClassID)',
  'create index if not exists idx_ae_dmg on FCT_DamagedComponent (ShipID, ComponentID)',
]

const indexedBytes = (raw) => {
  const database = Database.deserialize(raw)

  INDEXES.forEach((statement) => database.run(statement))

  const next = database.serialize()

  database.close()

  return next
}

const copyOf = (...names) => {
  const key = names.join('+')

  names.forEach((name) => {
    if (!PLANTS[name]) {
      throw new Error(`no planted copy named ${name}`)
    }
  })

  if (!COPIES.has(key)) {
    BYTES = BYTES || indexedBytes(fs.readFileSync(path.join(root, SAVE)))

    const database = Database.deserialize(BYTES)

    HOLDERS = HOLDERS || holdersOf(database)
    names.forEach((name) => PLANTS[name](HOLDERS).forEach((statement) => database.run(statement)))
    COPIES.set(key, database)
  }

  return COPIES.get(key)
}

const playedCopy = () => {
  if (!COPIES.has('played')) {
    const database = Database.deserialize(fs.readFileSync(path.join(root, PLAYED)))

    INDEXES.forEach((statement) => database.run(statement))
    COPIES.set('played', database)
  }

  return COPIES.get('played')
}

const closeCopies = () => {
  COPIES.forEach((database) => database.close())
  COPIES.clear()
}

const loaderOf = (database) => ({ query: async (sql) => [database.query(sql).all()] })

// ---- The rules, written here from the game's rules ---------------------------------------------------------------------------
// The type of a class from its observed size and engine.
const oracleType = (size, engine) => {
  if (size > 0 && size <= 20) {
    return 3
  } else if (engine === 1) {
    return 2
  } else if (engine === 2) {
    return 1
  }

  return 0
}

const BRANCH_OF = { 0: 'Unknown', 1: 'Commercial', 2: 'Military', 3: 'Light Naval' }

// The change to the progress a roll sets at a rating, and the progress description of the change.
const oracleChange = (roll, rating) => {
  if (roll > 90) {
    return 10 * rating
  } else if (roll > 80) {
    return 5 * rating
  } else if (roll > 70) {
    return 3 * rating
  } else if (roll > 50) {
    return 2 * rating
  } else if (roll > 25) {
    return rating
  } else if (roll > 0) {
    return -1 * rating
  } else if (roll > -25) {
    return -2 * rating
  }

  return roll > -50 ? -3 * rating : -500
}

const near = (a, b) => Math.abs(a - b) < 1e-9

const value = (result) => (result && result.status !== 'unavailable' ? result.value : null)

// ---- What the save holds, in SQL written here -----------------------------------------------------------------------
const oracleClasses = (database) => database.query(`select AlienClassID, AlienRaceID, ClassName, TCS, EngineType, AlienClassType from FCT_AlienClass where GameID = ${GAME} and ViewRaceID = ${RACE} order by AlienRaceID, ClassName`).all()

// The prisoners of one alien race on the player's colonies: the groups, the prisoners and the processed.
const oraclePrisoners = (database, race) => {
  const rows = database.query(`select NumPrisoners, NumProcessed from FCT_Prisoners where GameID = ${GAME} and PrisonerRaceID = ${race} and PopulationID in (select PopulationID from FCT_Population where GameID = ${GAME} and RaceID = ${RACE})`).all()

  return { groups: rows.length, held: rows.reduce((total, row) => total + row.NumPrisoners, 0), processed: rows.reduce((total, row) => total + (row.NumProcessed || 0), 0), atLimit: rows.filter((row) => row.NumProcessed >= 200).length }
}

// The ships of the player's race whose class mounts a Diplomacy Module, with the modules left working and the captain's Communications.
const oracleDiplomacy = (database) => {
  const ships = database.query(`select s.ShipID, s.ShipClassID from FCT_Ship s where s.GameID = ${GAME} and s.RaceID = ${RACE} and exists (select 1 from FCT_ClassComponent c inner join FCT_ShipDesignComponents d on d.SDComponentID = c.ComponentID where c.ClassID = s.ShipClassID and d.ComponentTypeID = 67) order by s.ShipID`).all()

  return ships.map((ship) => {
    const modules = database.query(`select c.ComponentID, c.NumComponent, d.ComponentValue from FCT_ClassComponent c inner join FCT_ShipDesignComponents d on d.SDComponentID = c.ComponentID where c.ClassID = ${ship.ShipClassID} and d.ComponentTypeID = 67`).all()
    const damage = (module) => database.query(`select Number from FCT_DamagedComponent where ShipID = ${ship.ShipID} and ComponentID = ${module.ComponentID}`).all()
    const working = modules.reduce((total, module) => total + Math.max(module.NumComponent - (damage(module)[0] ? damage(module)[0].Number : 0), 0) * module.ComponentValue, 0)
    const captain = database.query(`select CommanderID, Name from FCT_Commander where GameID = ${GAME} and RaceID = ${RACE} and CommandType = 1 and CommandID = ${ship.ShipID} and Deceased = 0`).get()
    const bonus = captain ? database.query(`select BonusValue from FCT_CommanderBonuses where CommanderID = ${captain.CommanderID} and BonusID = 22`).get() : null

    return { ShipID: ship.ShipID, Working: working, CaptainID: captain ? captain.CommanderID : null, CaptainName: captain ? captain.Name : null, Communications: bonus ? bonus.BonusValue : null }
  })
}

const isAvailableResult = (result) => Boolean(result) && result.status !== 'unavailable'

const oracleBonus = (ship) => ship.Communications ?? 1

// The keys of the rows the contact rating gives for the ships with a working module and a captain, the best Communications first (a captain with no stored row counts 1), then by ship.
const captainedKeys = (ships) => ships.filter((ship) => ship.Working > 0 && ship.CaptainID !== null).sort((a, b) => {
  const left = oracleBonus(a)
  const right = oracleBonus(b)

  if (left === right) {
    return a.ShipID - b.ShipID
  }

  return right - left
}).map((ship) => `ship:${ship.ShipID}`)

// ---- The page's own glue, from its source ---------------------------------------------------------------------------
const INPUTS = ['races', 'ships', 'classes', 'systems', 'raceOptions', 'prisoners', 'diplomacyShips']

const pageOf = async (w, database, selectedId = null, { game = GAME, race = RACE } = {}) => {
  const options = await w.page()
  const page = instantiate(options, { $store: { getters: { StartYear: 2000, historyRecorded: true, config: { get: (_key, fallback) => fallback } }, state: { history: { revision: 0 } }, dispatch: () => Promise.resolve() }, database: loaderOf(database), GameID: game, RaceID: race, data: { selectedId } })

  for (const name of INPUTS) {
    await page.runAsync(name)
  }

  return page
}

// The text of the template from `opener` to the end of the template it opens.
const templateBlock = (text, opener) => {
  const from = text.indexOf(opener)

  if (from < 0) {
    throw new Error(`the Intelligence page's template has no ${opener} where the check looks for it`)
  }

  let depth = 0

  for (const match of text.slice(from).matchAll(/<template\b|<\/template>/g)) {
    depth += match[0] === '</template>' ? -1 : 1

    if (depth === 0) {
      return text.slice(from, from + match.index + '</template>'.length)
    }
  }

  throw new Error(`the template at ${opener} is not closed`)
}

const flat = (node) => (Array.isArray(node) ? node.map(flat).join('') : typeof node === 'string' ? node : node && typeof node === 'object' ? flat(node.children) : '')

// The tree of the Communication attempt card of the page's own template, drawn for a page instance.
const cardTree = (text, page) => {
  const opener = '<v-card is="page-section" v-if="attempt"'
  const from = text.indexOf(opener)

  assert.ok(from >= 0, `the Intelligence page's template has the card ${opener}`)

  const block = text.slice(from, text.indexOf('</v-card>', from) + '</v-card>'.length)
  const { tree, errors } = renderTree(`<template><div>${block}</div></template>`, { attempt: page.attempt, COMMUNICATION_RULES: [], unknown: (result) => result, rating: (number) => page.rating(number) })

  assert.deepEqual(errors, [], 'the extracted card compiles')

  return tree
}

const figuresIn = (text) => (String(text ?? '').match(/[+\u2212-]?\d+(?:\.\d+)?/g) || []).map((number) => Number(number.replace('\u2212', '-')))
const cardTables = (text, page) => treeOf(cardTree(text, page)).filter((node) => node.tag === 'v-simple-table')

// The results the card's marks carry, in the order they are drawn.
const rendered = (source, vm) => {
  const { tree, errors } = renderTree(`<template><div>${source}</div></template>`, vm)

  assert.deepEqual(errors, [], 'the extracted template compiles')

  return tree
}

// Render the selected table including its footer. Vue nests the dynamic slots of a v-for in an array.
const observations = async (w, database, alien, view, input) => {
  const page = await pageOf(w, database, alien)

  await page.runAsync(input)
  const block = templateBlock(w.texts.intelligencePage, `<template v-else-if="detailView === '${view}'"`)
  const { tree, errors } = renderTree(`<template><div><div v-if="false" />${block}</div></template>`, page, {
    detailView: view,
    populationsTable: {},
    sensorsTable: {},
    groundTable: {},
    _u: (slots) => Object.fromEntries(slots.flat().map((slot) => [slot.key, slot.fn])),
  })

  assert.deepEqual(errors, [], `the ${view} table compiles`)
  const nodes = treeOf(tree)
  const table = nodes.find((node) => node.tag === 'v-data-table')
  const rows = attrsOf(table).items
  const hidden = (field) => rows.filter((item) => {
    const cell = table.data.scopedSlots[`item.${field}`]({ item })
    const marked = treeOf(cell).find((node) => attrsOf(node)['data-unlearnt'] !== undefined)

    if (!marked) return false
    const result = attrsOf(treeOf(marked).find((node) => node.tag === 'provenance-mark')).result

    assert.equal(result?.status, 'unlearnt', `${field}: the hidden cell is not missing`)
    assert.equal(result.value, null, `${field}: no hidden value`)
    assert.ok(result.inputs.hidden.length && !result.inputs.missing.length, `${field}: identification or intelligence, not missing data`)
    assert.deepEqual(figuresIn(flat(cell)), [], `${field}: no number drawn for a hidden observation`)

    return true
  })
  const checkSort = (field, id) => {
    const hiddenIds = hidden(field).map((row) => row[id])

    for (const desc of [false, true]) {
      const sorted = attrsOf(table)['custom-sort'](rows, [field], [desc])

      assert.deepEqual(sorted.slice(rows.length - hiddenIds.length).map((row) => row[id]), hiddenIds, `${field}: hidden last in original order, descending=${desc}`)
    }
  }

  return { page, rows, hidden, checkSort, total: nodes.find((node) => 'data-installations-total' in attrsOf(node)) }
}

// ---- The checks ----------------------------------------------------------------------------------------------------
const CHECKS = []
const check = (name, description, run) => CHECKS.push({ name, description, run })

check('type', 'the branch of a class is the game\'s: Light Naval for an observed size above 0 and up to 20 hull spaces (the limit included) whatever the engine, else Military for engine 1, Commercial for 2 and Unknown for any other, the saved type read beside it and a class saved under another type marked with it, and the branches in the order the game draws them', async (w) => {
  const { intelligence: i } = await w.modules()
  const sizes = [0, 0.5, 1, 19.99, 20, 20.0001, 21, 1109, 15360]
  const engines = [0, 1, 2, 3, 4, 5]

  assert.deepEqual([...i.CLASS_BRANCHES], ['Military', 'Commercial', 'Light Naval', 'Unknown'], 'the branches in the order the game draws them')
  assert.deepEqual(i.CLASS_TYPES, BRANCH_OF, 'the types the game names')
  assert.equal(i.LIGHT_NAVAL_SIZE, 20, 'the limit is 20 hull spaces')

  for (const size of sizes) {
    for (const engine of engines) {
      const result = i.classType({ TCS: size, EngineType: engine, AlienClassType: 0 })
      const label = `size ${size}, engine ${engine}`

      assert.notEqual(result.status, 'unavailable', `${label} has a branch`)
      assert.deepEqual([value(result).type, value(result).label, i.classBranch(result)], [oracleType(size, engine), BRANCH_OF[oracleType(size, engine)], BRANCH_OF[oracleType(size, engine)]], `${label} is read as the game's rule reads it`)
      assert.equal(result.status, 'confirmed', `${label} is a confirmed figure`)
    }
  }

  const saved = (stored, size = 554, engine = 1) => i.classType({ TCS: size, EngineType: engine, AlienClassType: stored })

  assert.deepEqual([value(saved(2)).differs, value(saved(2)).storedLabel], [false, 'Military'], 'a class saved under the type the rule gives is not marked')
  assert.deepEqual([value(saved(0)).differs, value(saved(0)).storedLabel], [true, 'Unknown'], 'a class saved under another type is marked with it')
  assert.deepEqual(figuresIn(value(saved(9)).storedLabel), [9], 'a saved type the game does not name is read by its number')
  assert.equal(value(saved(9)).differs, true, 'and differs')
  assert.equal(value(saved(3, 20, 0)).differs, false, 'a class of 20 hull spaces saved as Light Naval is the rule\'s')
})

check('fixture', 'on the fixture the 18 classes of the race sit one each under a branch (8 Military, 2 Commercial, 1 Light Naval, 7 Unknown) and the branch of every one is the type the game saved for it, as the rule gives it from the observed size and engine, the page\'s read names the saved type, and what the fixture cannot show is named as worked from the rules', async (w) => {
  const { intelligence: i } = await w.modules()
  const database = copyOf('intact')
  const classes = oracleClasses(database)

  assert.equal(classes.length, 18, 'the race has observed 18 classes')

  const counts = {}

  for (const row of classes) {
    const result = i.classType(row)

    assert.notEqual(result.status, 'unavailable', `${row.ClassName} has a branch`)
    assert.equal(value(result).type, row.AlienClassType, `${row.ClassName}: the branch is the type the game saved, ${row.AlienClassType}`)
    assert.equal(value(result).type, oracleType(row.TCS, row.EngineType), `${row.ClassName}: and the game's rule`)
    assert.equal(value(result).differs, false, `${row.ClassName} is not marked`)
    counts[i.classBranch(result)] = (counts[i.classBranch(result)] || 0) + 1
  }

  assert.deepEqual(counts, { Military: 8, Commercial: 2, 'Light Naval': 1, Unknown: 7 }, 'every class is under one of the four branches and all four have a class')

  const page = await pageOf(w, database)
  const storedTypes = new Map(classes.map((row) => [row.AlienClassID, row.AlienClassType]))

  assert.deepEqual(new Map(page.classes.map((row) => [row.AlienClassID, row.AlienClassType])), storedTypes, 'the page reads the saved type of each class')

  const other = database.query(`select count(*) as N from FCT_AlienClass where GameID = ${GAME} and ViewRaceID <> ${RACE}`).get().N
  const stored = database.query(`select count(*) as N from FCT_AlienClass where GameID = ${GAME} and ViewRaceID <> ${RACE} and AlienClassType <> 0`).get().N

  // The classes of the other viewers were never drawn in a window, so their saved types are the default: not a case the page shows.
  if (!NOTED.has('fixture')) {
    NOTED.add('fixture')
    console.log(`NOTE  fixture: the type of every class the race has observed matches the saved one; ${stored} of the ${other} classes of other viewing races hold a saved type other than the default (the window was never drawn for them); the rules of observation are worked from the game's rules, not compared with a played 3.1 save`)
  }
})

check('page', 'the page\'s own script groups the classes of each alien race by the branch the rule gives and not by the saved type (every saved type 0, two swapped), at the limits of 20 hull spaces and just above and for a size of nothing, marks a class saved under another type, and sorts the branches in the game\'s order, inside one by class name or the column picked', async (w) => {
  const rowsOf = async (database, race) => (await pageOf(w, database, race)).selectedClasses
  const everyClass = async (database) => (await Promise.all([PRECURSORS, STARFARERS, KARACHI].map((race) => rowsOf(database, race)))).flat()
  const branchOf = (rows) => Object.fromEntries(rows.map((row) => [row.ClassName, row.branch]))
  const intact = await everyClass(copyOf('intact'))

  assert.equal(intact.length, 18, 'the three races hold the 18 classes')
  assert.deepEqual(Object.fromEntries(intact.map((row) => [row.ClassName, row.branch])), Object.fromEntries(oracleClasses(copyOf('intact')).map((row) => [row.ClassName, BRANCH_OF[row.AlienClassType]])), 'each under the branch of its saved type as saved')
  assert.ok(intact.every((row) => row.typeResult.value?.differs !== true), 'no stored classification differs')

  const stale = await everyClass(copyOf('stale'))

  assert.deepEqual(branchOf(stale), branchOf(intact), 'with every saved type 0 the branches are as before: the rule decides, not the saved type')
  assert.equal(stale.filter((row) => row.typeResult.value?.differs === true).length, 11, 'the eleven changed classes have a different stored classification')

  const swapped = await everyClass(copyOf('swapped'))

  assert.deepEqual(branchOf(swapped), branchOf(intact), 'two classes saved under each other\'s type stay where the rule puts them')
  assert.deepEqual(swapped.filter((row) => row.typeResult.value?.differs).map((row) => [row.ClassName, row.typeResult.value.storedLabel, row.branch]).sort(), [['Allman', 'Light Naval', 'Military'], ['Micah', 'Military', 'Light Naval']], 'the two changed classes have distinct stored and computed classifications')

  const limits = branchOf(await everyClass(copyOf('limits')))
  const mixed = await pageOf(w, copyOf('limits'), PRECURSORS)
  const unsized = mixed.selectedClasses.find((row) => row.ClassName === 'Elric')
  const race = mixed.races.find((row) => row.AlienRaceID === PRECURSORS)

  assert.equal(unsized.tons, null, 'an unsized class has no tonnage')
  assert.ok(race.SizedShips > 0 && race.SizedShips < race.KnownShips, 'only ships with a measured size count towards fleet coverage')
  assert.equal(mixed.selected.KnownTons, null, 'a mixed fleet does not display its sized ships as the full tonnage')
  assert.equal(mixed.selectedClasses.find((row) => row.ClassName === 'Hillman').tons, 25, 'a measured fraction still contributes tonnage')

  assert.deepEqual([limits.Allman, limits.Comigan, limits.Elric, limits.Hillman, limits.Manticore, limits.Nuernberg, limits.Berlin, limits.Unna, limits.Micah], ['Light Naval', 'Military', 'Military', 'Light Naval', 'Light Naval', 'Commercial', 'Light Naval', 'Unknown', 'Unknown'], 'at 20 hull spaces a class is Light Naval whatever its engine, just above it its engine decides, and a size of nothing leaves it to the engine')
  const page = await pageOf(w, copyOf('intact'), PRECURSORS)
  const order = (rows) => rows.map((row) => `${row.branch}:${row.ClassName}`)
  const sorted = page.sortClasses(page.selectedClasses.slice().reverse(), ['branch'], [false])

  assert.deepEqual(sorted.map((row) => row.branch).filter((branch, index, all) => all.indexOf(branch) === index), ['Military', 'Commercial', 'Light Naval', 'Unknown'], 'the branches come in the game\'s order')
  assert.deepEqual(order(sorted.filter((row) => row.branch === 'Military')), order(sorted.filter((row) => row.branch === 'Military')).slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), 'and the classes of one branch by name')

  const bySize = page.sortClasses(page.selectedClasses.slice(), ['branch', 'TCS'], [false, true]).filter((row) => row.branch === 'Military')

  assert.deepEqual(bySize.map((row) => row.TCS), bySize.map((row) => row.TCS).slice().sort((a, b) => b - a), 'a column picked sorts inside each branch, here the size from the largest')
  assert.deepEqual(page.sortClasses(page.selectedClasses.slice(), ['branch', 'TCS'], [false, true]).map((row) => row.branch).filter((branch, index, all) => all.indexOf(branch) === index), ['Military', 'Commercial', 'Light Naval', 'Unknown'], 'and the branches keep their order')

  // The class cell of the page's own template: a class saved under another type shows the saved type beside its name, one saved under the type the rule gives shows nothing.
  const staleRows = await everyClass(copyOf('stale'))
  const cell = rendered(`<v-data-table :items="rows">${templateBlock(w.texts.intelligencePage, '<template #[`item.ClassName`]')}</v-data-table>`, { rows: [], alienClassLabel: page.alienClassLabel, engineType: (code) => `engine ${code}`, classRole: (code) => `role ${code}`, flagged: (result) => result })
  const classCell = treeOf(cell).find((node) => node.tag === 'v-data-table').data.scopedSlots['item.ClassName']
  const staleItem = staleRows.find((row) => row.branch === 'Military' && row.typeResult.value?.differs)

  assert.ok(staleItem, 'a class the rule places under Military is saved under another type in the stale copy')

  const intactItem = intact.find((row) => row.ClassName === staleItem.ClassName)
  const staleText = flat(classCell({ item: staleItem })).replace(/\s+/g, ' ')

  assert.ok(staleText.includes(staleItem.ClassName), `the cell shows the class name: ${staleText}`)
  assert.ok(!treeOf(classCell({ item: intactItem })).some((node) => node.tag === 'provenance-mark'), 'a class saved under the type the rule gives needs no provenance mark here')
  assert.deepEqual(treeOf(classCell({ item: staleItem })).filter((node) => node.tag === 'provenance-mark').map((node) => value(attrsOf(node).result).differs), [true], 'and the mark of the note carries the result that differs')
})

check('prisoners', 'the prisoners are read for the player\'s colonies only (a colony of another empire, a group of another game and of another race\'s prisoners never counted), the processed count is the sum over all the groups of the race and the rating one for each full 200 of it, held at 1, a race with none held a real 0', async (w) => {
  const { intelligence: i } = await w.modules()

  for (const [plant, races] of [['held', [STARFARERS, PRECURSORS, KARACHI]], ['edges', [STARFARERS, PRECURSORS, KARACHI]], ['silent', [STARFARERS, PRECURSORS]]]) {
    const database = copyOf(plant)
    const rows = database.query(i.prisonersSql(GAME, RACE)).all()

    assert.deepEqual(rows.map((row) => row.AlienRaceID).sort(), [...races].sort(), `${plant}: one row for each race the player holds prisoners of`)

    for (const race of races) {
      const row = rows.find((entry) => entry.AlienRaceID === race)
      const wanted = oraclePrisoners(database, race)
      const result = i.prisonerRating(row)

      assert.deepEqual([row.Groups, row.Held, row.Processed, row.AtLimit], [wanted.groups, wanted.held, wanted.processed, wanted.atLimit], `${plant}, race ${race}: the groups, prisoners, processed and groups at the limit as the rows say`)
      assert.deepEqual([value(result).groups, value(result).held, value(result).processed, value(result).added], [wanted.groups, wanted.held, wanted.processed, Math.min(1, Math.floor(wanted.processed / 200))], `${plant}, race ${race}: the rating is one for each full 200 processed over all the groups, held at 1`)
      assert.equal(value(result).toNext, value(result).added ? 0 : 200 - wanted.processed, `${plant}, race ${race}: the prisoners still to process for it`)
    }
  }

  const held = copyOf('held').query(i.prisonersSql(GAME, RACE)).all()
  const starfarers = value(i.prisonerRating(held.find((row) => row.AlienRaceID === STARFARERS)))

  assert.deepEqual([starfarers.groups, starfarers.held, starfarers.processed, starfarers.added, starfarers.toNext, starfarers.atLimit], [2, 800, 199, 0, 1, 0], '199 processed adds nothing, and one more would; the colony of another empire and the group of another game are not counted')
  assert.equal(value(i.prisonerRating(held.find((row) => row.AlienRaceID === PRECURSORS))).added, 1, '399 processed adds 1, not 1.995: the division is whole')

  const edges = copyOf('edges').query(i.prisonersSql(GAME, RACE)).all()

  assert.equal(value(i.prisonerRating(edges.find((row) => row.AlienRaceID === STARFARERS))).added, 1, 'three groups of 150 add 1 together although none reaches 200')
  assert.deepEqual([value(i.prisonerRating(edges.find((row) => row.AlienRaceID === PRECURSORS))).added, value(i.prisonerRating(edges.find((row) => row.AlienRaceID === PRECURSORS))).atLimit], [1, 1], 'a group at exactly 200 adds 1 and is at the limit')

  const none = i.prisonerRating(undefined)

  assert.deepEqual(value(none), { groups: 0, held: 0, processed: 0, atLimit: 0, added: 0, toNext: 200 }, 'a race with no prisoner held is a real 0, not unavailable')
  assert.equal(copyOf('intact').query(i.prisonersSql(GAME, RACE)).all().length, 0, 'the fixture holds no prisoner, so the cases are planted')
  assert.equal(i.prisonerRating({ Groups: 2, Held: 10, Processed: 5, AtLimit: 0 }).status, 'estimated', 'the rating is an estimate of the rule, not compared with a saved attempt')

  if (!NOTED.has('prisoners')) {
    NOTED.add('prisoners')
    console.log('NOTE  prisoners: the fixture holds no prisoner group (FCT_Prisoners is empty), so every case is planted from the game\'s rule; worked from the rule, not fixture-verified')
  }
})

check('rating', 'the ships with a working Diplomacy Module are read from planted ships as the rows say (a module wholly damaged not working, a ship of another empire left out, a ship with no captain or a dead captain uncaptained, a captain with no Communications row at 1), the contact rating rows follow from them with the prisoners adding to a rating below 1 only', async (w) => {
  const { intelligence: i } = await w.modules()
  const database = copyOf('ships')
  const read = database.query(i.diplomacyShipsSql(GAME, RACE)).all()
  const wanted = oracleDiplomacy(database)

  assert.deepEqual(read.map((row) => ({ ShipID: row.ShipID, Working: row.Working, CaptainID: row.CaptainID, CaptainName: row.CaptainName, Communications: row.Communications })), wanted, 'the read gives each ship of the race with a Diplomacy Module, its modules left, captain and Communications as the rows say')
  assert.equal(read.length, 7, 'the original Astrid and the six planted ships, not the ship of the other empire')
  assert.deepEqual(read.filter((row) => row.Working === 0).map((row) => row.ShipID), [HOLDERS.griffins[3], HOLDERS.griffins[4]], 'a module wholly damaged is not working')
  assert.deepEqual(read.filter((row) => row.CaptainID === null).map((row) => row.ShipID).sort(), [HOLDERS.griffins[2], HOLDERS.griffins[5]].sort(), 'a ship whose captain left the post, or died, has none')
  assert.equal(read.find((row) => row.ShipID === HOLDERS.griffins[0]).Communications, 1.4, 'the captain\'s Communications is read')
  assert.equal(read.find((row) => row.ShipID === HOLDERS.griffins[1]).Communications, null, 'a captain with no Communications row has none stored')
  assert.equal(copyOf('intact').query(i.diplomacyShipsSql(GAME, RACE)).all().length, 1, 'the fixture has one ship with a Diplomacy Module')

  const none = i.prisonerRating(undefined)
  const rated = (prisoner) => i.contactRatings(read, prisoner)
  const rowsOf = (result) => Object.fromEntries(value(result).rows.map((row) => [row.key, row.rating]))
  const original = wanted.find((row) => row.ShipID === 196330)
  const plain = rated(none)

  assert.deepEqual([value(plain).working, value(plain).crewed], [5, 3], 'five ships have a module working and three of them a captain')
  assert.deepEqual(Object.keys(rowsOf(plain)), ['none', 'bare', 'uncrewed', ...captainedKeys(wanted)], 'the rows are the two without a ship, one for the ships without a captain and one for each captain, the best bonus first')
  assert.equal(rowsOf(plain).none, 0, 'with no contact the rating is 0')
  assert.equal(rowsOf(plain).bare, 0.5, 'with contact and no diplomacy ship there 0.5')
  assert.equal(rowsOf(plain).uncrewed, 0.5, 'with a module and no captain 0.5')
  assert.equal(rowsOf(plain)[`ship:${HOLDERS.griffins[0]}`], 1.4, 'with a captain it is the captain\'s Communications')
  assert.equal(rowsOf(plain)[`ship:${HOLDERS.griffins[1]}`], 1, 'a captain with no Communications row counts 1')
  assert.equal(rowsOf(plain)['ship:196330'], original.Communications === null ? 1 : original.Communications, 'the original ship as stored')

  const added = { ...rowsOf(rated(i.prisonerRating({ Groups: 1, Held: 500, Processed: 250, AtLimit: 1 }))) }

  assert.deepEqual([added.none, added.bare, added.uncrewed, added[`ship:${HOLDERS.griffins[0]}`], added[`ship:${HOLDERS.griffins[1]}`]], [1, 1, 1, 1.4, 1], 'with 200 processed the prisoners lift a rating below 1 to 1 and leave one above it as it is')

  const short = rowsOf(rated(i.prisonerRating({ Groups: 1, Held: 500, Processed: 199, AtLimit: 0 })))

  assert.deepEqual([short.none, short.bare], [0, 0.5], 'with 199 they add nothing')
  const edgeShips = [0.8, 1, 1.2].map((bonus, index) => ({ ShipID: 900 + index, ShipName: `Edge ${bonus}`, Working: 1, CaptainID: 800 + index, CaptainName: `Captain ${index}`, Communications: bonus }))
  assert.deepEqual(value(i.contactRatings(edgeShips, none)).rows.filter((row) => row.key.startsWith('ship:')).map((row) => [row.base, row.rating]), [[1.2, 1.2], [1, 1], [0.8, 0.8]], 'with the prisoners known and none held every rating is its base and none lacks anything')

  assert.equal(Object.keys(rowsOf(i.contactRatings([], none))).join(), 'none,bare', 'with no ship there are the two rows')
})

check('outcome', 'the roll and rating give the game\'s change, establishment and impossibility outcomes, including each band edge', async (w) => {
  const { intelligence: i } = await w.modules()
  const rolls = [-100, -75, -50.5, -50, -49.5, -30, -25.5, -25, -24.5, -1, 0, 0.5, 10, 25, 25.5, 40, 50, 50.5, 60, 70, 70.5, 75, 80, 80.5, 85, 90, 90.5, 95, 99.5, 99.99, 100, 100.5, 150]
  const ratings = [0.5, 1, 1.05, 1.25, 1.4, 1.5]

  for (const rating of ratings) {
    for (const roll of rolls) {
      const result = i.attemptOutcome(roll, rating)
      const label = `roll ${roll}, rating ${rating}`

      if (roll >= 100) {
        assert.deepEqual([value(result).established, value(result).change, value(result).impossible], [true, null, false], `${label} establishes communication`)

        continue
      }

      const change = oracleChange(roll, rating)

      assert.ok(near(value(result).change, change), `${label}: the change is ${change}, not ${value(result).change}`)
      assert.deepEqual([value(result).established, value(result).impossible], [false, change < -3], `${label}: the attempt remains open only at a change of -3 or above`)
    }
  }

  assert.deepEqual(['>= 100 is 100.0', 99.999].map((roll) => typeof roll === 'number' && value(i.attemptOutcome(roll, 1)).established), [false, false], 'a roll under 100 does not establish it')
  assert.equal(value(i.attemptOutcome(-50, 1)).impossible, true, 'a roll of -50 or less ends the attempts')
  assert.equal(value(i.attemptOutcome(-49.5, 1.4)).impossible, true, 'a change of -3 times a rating of 1.4 is -4.2, below -3, and ends them')
  assert.equal(value(i.attemptOutcome(-49.5, 1)).impossible, false, 'at a rating of 1 the same roll is -3 and does not')
  assert.equal(i.attemptOutcome(null, 1).status, 'unavailable', 'no roll, no outcome')
  assert.equal(i.attemptOutcome(50, null).status, 'unavailable', 'no rating, no outcome')
  for (const rating of [0.5, 1, 1.4]) {
    const rows = i.attemptRows(rating)

    assert.deepEqual(rows.map((row) => figuresIn(row.label)), [[100], [90, 100], [80, 90], [70, 80], [50, 70], [25, 50], [0, 25], [-25, 0], [-50, -25], [-50]], 'the endpoints of the displayed roll bands, best first')
    const changes = rows.map((row) => (value(row.outcome).established || value(row.outcome).impossible ? null : value(row.outcome).change))
    const wantedChanges = [null, 10, 5, 3, 2, 1, -1, -2, -3, null].map((factor) => (factor === null || factor * rating < -3 ? null : factor * rating))

    assert.deepEqual(changes.map((change) => change === null), wantedChanges.map((change) => change === null), `the bands that give a change at ${rating}`)
    assert.ok(changes.every((change, index) => change === null || near(change, wantedChanges[index])), `the change of each band at ${rating}: ${changes.join(', ')}`)
    assert.equal(value(rows[0].outcome).established, true, 'the first band establishes communication')
    assert.equal(value(rows[rows.length - 1].outcome).impossible, true, 'the last ends the attempts')
  }
})

check('communication', 'the page\'s own script shows beside the communication of a race that is not established the prisoners processed and the rating they add (and nothing for a race with none held or one that is established), the panel of the selected race with the prisoners held and processed, the rows of the contact rating from the ships and the bands of the roll at the lowest and the highest rating, and no panel for a race in communication', async (w) => {
  const rowOf = (page, id) => page.rows.find((row) => row.AlienRaceID === id)
  const held = await pageOf(w, copyOf('held'), STARFARERS)

  assert.deepEqual(figuresIn(rowOf(held, STARFARERS).prisonerText), [199], '199 processed add nothing')
  assert.deepEqual(figuresIn(rowOf(held, PRECURSORS).prisonerText), [399, 1], '399 processed add one')
  assert.ok(!/\d/.test(rowOf(held, KARACHI).prisonerText), 'an established contact shows no prisoner figure')

  const intact = await pageOf(w, copyOf('intact'), STARFARERS)

  assert.ok(intact.rows.every((row) => !/\d/.test(row.prisonerText)), 'with no prisoner held no race shows a prisoner figure')
  assert.ok(isAvailableResult(rowOf(intact, STARFARERS).prisonerResult) && rowOf(intact, STARFARERS).prisonerResult.value.groups === 0, 'a race with none held is a real 0')

  const silent = await pageOf(w, copyOf('silent'), PRECURSORS)

  assert.deepEqual(figuresIn(rowOf(silent, PRECURSORS).prisonerText), [80], 'the idle race shows its processed count')
  assert.deepEqual(figuresIn(rowOf(silent, STARFARERS).prisonerText), [400, 1], '400 processed add one')

  const panel = held.attempt
  assert.deepEqual(panel.facts.map((fact) => figuresIn(fact.value)), [[0], [800, 2], [199], [1, 1], [1, 1]], 'the rendered fact inputs carry the translation progress, prisoners and ship figures')
  assert.deepEqual(panel.ratings.map((row) => row.key), ['none', 'bare', 'ship:196330'], 'the rows: no contact, contact, the one ship')

  const precursors = (await pageOf(w, copyOf('held'), PRECURSORS)).attempt

  assert.deepEqual(precursors.facts.slice(2, 4).map((fact) => figuresIn(fact.value)), [[399, 1, 200], [1]], '399 processed, one group at the 200 limit, and one added rating')
  assert.ok(precursors.ratings.every((row) => (row.base < 1 ? row.rating === 1 : row.rating === row.base)), 'a rating below 1 is lifted to 1 and one above is as it is')
  assert.deepEqual(precursors.columns.map((column) => column.rating), [...new Set(precursors.ratings.map((row) => row.rating).filter((rating) => rating > 0))].sort((a, b) => a - b).filter((_rating, index, all) => index === 0 || index === all.length - 1), 'the bands are shown at the lowest and the highest rating')
  assert.equal(precursors.bands.length, 10, 'ten bands of the roll')
  assert.ok(precursors.bands.every((band) => band.cells.length === precursors.columns.length), 'each with a cell for each rating')
  assert.deepEqual(precursors.bands.slice(0, 2).map((band) => figuresIn(band.cells[0])), [[], [10 * precursors.columns[0].rating]], 'the first band shows no change figure and the next is ten times the rating')

  const ships = await pageOf(w, copyOf('ships'), STARFARERS)
  const crews = ships.attempt.ratings

  assert.deepEqual(crews.map((row) => row.key), ['none', 'bare', 'uncrewed', ...captainedKeys(oracleDiplomacy(copyOf('ships')))], 'the planted ships give their rows')
  assert.equal(crews.find((row) => row.key === `ship:${HOLDERS.griffins[1]}`).rating, 1, 'a captain with no Communications row rates 1')
  assert.equal(crews.find((row) => row.key === `ship:${HOLDERS.griffins[0]}`).rating, 1.4, 'a captain with a bonus of 1.4 rates 1.4')
  assert.deepEqual(ships.attempt.columns.map((column) => column.rating), [0.5, 1.4], 'the bands are shown at 0.5 and 1.4')
  assert.deepEqual(ships.attempt.bands.map((band) => figuresIn(band.cells[0])), [[], [5], [2.5], [1.5], [1], [0.5], [-0.5], [-1], [-1.5], []], 'the displayed changes at rating 0.5')
  assert.deepEqual(ships.attempt.bands.map((band) => figuresIn(band.cells[1])), [[], [14], [7], [4.2], [2.8], [1.4], [-1.4], [-2.8], [], []], 'the displayed changes at rating 1.4')
  assert.equal(ships.attempt.columns.length, 2, 'the lowest and the highest rating are two columns')
  assert.equal(ships.attempt.columns[1].rating, Math.max(1.4, ...crews.map((row) => row.rating)), 'the highest is the best captain\'s')
  assert.deepEqual(figuresIn(ships.attempt.facts[4].value), [5, 3], 'five ships have a working module, three have a captain')

  const established = await pageOf(w, copyOf('held'), KARACHI)

  assert.equal(established.attempt, null, 'a race in communication has no panel')

  const tables = cardTables(w.texts.intelligencePage, held)
  const before = cardTables(w.texts.intelligencePage, await pageOf(w, copyOf('held'), PRECURSORS))
  const ratingFigures = (table) => treeOf(table).filter((node) => node.tag === 'td').filter((_node, index) => index % 2 === 1).map((node) => figuresIn(flat(node)))

  assert.equal(tables.length, 2, 'active communication draws ratings and roll bands')
  assert.deepEqual(ratingFigures(tables[0])[0], [0], 'with 199 processed the initial rating is zero')
  assert.deepEqual(ratingFigures(before[0])[0].slice(0, 3), [1, 0, 1], 'with 399 processed the displayed rating includes the base and the prisoner increase')
  assert.equal(treeOf(tables[1]).filter((node) => node.tag === 'tr').length, 11, 'the roll table draws each of the ten bands')

  const none = await pageOf(w, copyOf('edges'), STARFARERS)

  assert.deepEqual(figuresIn(rowOf(none, STARFARERS).prisonerText), [450, 1], 'three groups of 150 show 450 and one added rating')

  // The statuses the game runs no attempt for: the prisoners stay and no rating or roll is given.
  const inactive = async (copy, race) => (await pageOf(w, copy, race)).attempt
  const stated = copyOf('states')
  const noComm = await inactive(copyOf('silent'), PRECURSORS)
  const impossible = await inactive(stated, PRECURSORS)
  const unnamed = await inactive(stated, STARFARERS)
  const attempting = (await pageOf(w, copyOf('held'), STARFARERS)).attempt

  assert.equal(attempting.active, true, 'the status Attempting communication runs attempts')

  for (const [name, panel] of [['no communication', noComm], ['impossible', impossible], ['a status the game does not name', unnamed]]) {
    assert.equal(panel.active, false, `${name}: no attempt runs`)
    assert.deepEqual([panel.ratings, panel.columns, panel.bands], [[], [], []], `${name}: no rating, column or roll is given for an attempt that does not run`)
    assert.equal(panel.facts.length, 3, `${name}: the three prisoner figures stay`)
  }

  assert.deepEqual(noComm.facts.map((fact) => figuresIn(fact.value)), [[250, 1], [80], [120, 1]], 'no communication: the prisoners as held')
  assert.deepEqual(impossible.facts.map((fact) => figuresIn(fact.value)), [[600, 1], [399, 1, 200], [1]], 'impossible: the prisoners as held')
  assert.deepEqual(unnamed.facts.map((fact) => figuresIn(fact.value)), [[600, 1], [400, 1, 200], [1]], 'unknown status: the prisoners as held')

  const statesPage = await pageOf(w, stated, PRECURSORS)

  assert.deepEqual(figuresIn(rowOf(statesPage, PRECURSORS).prisonerText), [399, 1], 'the impossible race keeps its prisoner figures')
  assert.deepEqual(figuresIn(rowOf(statesPage, STARFARERS).prisonerText), [400, 1], 'the unknown status keeps its prisoner figures')
  assert.ok(!/\d/.test(rowOf(statesPage, KARACHI).prisonerText), 'the established contact still shows no prisoner figure')

  assert.equal(cardTables(w.texts.intelligencePage, statesPage).length, 0, 'an inactive attempt draws neither table')
})

check('text', 'the classes table groups by branch and renders the branch and count, the input registry keys the reads, and the rules carry their save line', async (w) => {
  const text = w.texts.intelligencePage
  const { intelligence: i } = await w.modules()
  const table = text.slice(text.indexOf('<v-data-table v-if="selectedClasses.length"'), text.indexOf('>', text.indexOf('<v-data-table v-if="selectedClasses.length"')))

  assert.ok(/group-by="branch"/.test(table) && /:custom-sort="sortClasses"/.test(table), `the class table is grouped by the branch and sorted by the game's order: ${table.slice(0, 160)}`)

  const header = rendered(`<v-data-table :items="rows" group-by="branch">${templateBlock(text, '<template #[`group.header`]')}</v-data-table>`, { rows: [] })
  const slot = treeOf(header).find((node) => node.tag === 'v-data-table').data.scopedSlots['group.header']
  const shown = (group, items) => flat(slot({ group, items, headers: [1, 2, 3], isOpen: true, toggle: () => {} })).replace(/mdi-[\w-]+/g, ' ').replace(/\s+/g, ' ').trim()

  assert.ok(shown('Military', [1, 2]).includes('Military'), 'the group header carries the game classification')
  assert.deepEqual(figuresIn(shown('Military', [1, 2])), [2], 'the header shows the group count')
  assert.deepEqual(figuresIn(shown('Light Naval', [1])), [1], 'the count follows the group')

  const labels = text.slice(text.indexOf('const INPUT_LABELS = {'), text.indexOf('\n}', text.indexOf('const INPUT_LABELS = {')))

  assert.ok(/^\s*prisoners:/m.test(labels) && /^\s*diplomacyShips:/m.test(labels), 'both read keys are registered')
  assert.ok(i.classType({ TCS: 5, EngineType: 1, AlienClassType: 3 }).rule.versions.join() === '3.3.x' && i.attemptOutcome(50, 1).rule.versions.join() === '3.3.x', 'each rule is registered for the line it was read from')
})

check('contact-identity', 'the map separates a held contact of an unidentified race from a dangling race and a known neutral race', async () => {
  const { 'map-features': features } = await loadUtilities(['map-features'], { stubs: { ...STUBS, 'lodash/groupBy': `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.join(root, 'package.json'))})('lodash/groupBy')` } })
  const systems = await features.loadMapFeatures(loaderOf(copyOf('contacts')), { GameID: GAME, RaceID: RACE })
  const contacts = systems[21836].contacts

  assert.deepEqual(contacts.map((contact) => [contact.identity?.status || contact.status, contact.count]), [['unlearnt', 1], ['unavailable', 1], ['neutral', 2]], 'only the unidentified race can be learnt; the two tracks of the colony count once')
})

check('colony-knowledge', 'each colony cell and the installations subtotal agree with the known observations in SQL, including zero and all-hidden cases', async (w) => {
  const db = copyOf('observations')

  for (const race of [KARACHI, PRECURSORS]) {
    const scope = `from FCT_AlienPopulation where GameID = ${GAME} and ViewingRaceID = ${RACE} and AlienRaceID = ${race}`
    const sql = db.query(`select count(*) as colonies, count(case when MaxIntelligence <= 100 then 1 end) as hidden, sum(case when MaxIntelligence > 100 then Installations end) as total ${scope}`).get()
    const { page, rows, hidden, checkSort, total } = await observations(w, db, race, 'colonies', 'populations')

    assert.equal(rows.length, sql.colonies, 'all observed colonies of this alien race')
    for (const [threshold, keys] of [[100, ['PopulationAmount', 'Installations']], [200, ['Factories', 'Mines', 'Spaceport']], [300, ['Refineries', 'MaintenanceFacilities']], [500, ['ResearchFacilities', 'GFTF', 'NavalHeadquarters']]]) {
      const ids = db.query(`select PopulationID ${scope} and MaxIntelligence <= ${threshold} order by PopulationID`).all().map((row) => row.PopulationID)

      for (const key of keys) {
        assert.deepEqual(hidden(key).map((row) => row.PopulationID).sort((a, b) => a - b), ids, `${key}: hidden at and below ${threshold}`)
        checkSort(key, 'PopulationID')
      }
    }

    assert.equal(rows.filter((item) => item.levelResult.status === 'unlearnt').length, sql.hidden, 'signatures only below the first level')
    assert.deepEqual(figuresIn(flat(total)), [...(sql.total === null ? [] : [sql.total]), sql.hidden, sql.colonies], 'rendered installations and coverage')
    assert.equal(page.installationTotal.status, sql.total === null ? 'unlearnt' : 'confirmed', 'partial or no sum')
    assert.equal(page.installationTotal.value, sql.total, 'no invented zero for all hidden')
    assert.equal(page.installationTotal.inputs.hidden.length, sql.hidden, 'one hidden term per colony')
    assert.equal(page.selected.KnownPopulation, null, 'a partial sum is not an exact history observation')
    if (race === KARACHI) {
      assert.equal(rows.find((row) => row.PopulationID === 97002).Installations, 0, 'zero after discovery is sortable')
      assert.equal(rows.find((row) => row.PopulationID === 49011).fields.Installations.current, false, 'the last observation survives a fall in intelligence')
    }
  }
})

check('sensor-ground', 'range and resolution need over 100 points, ground counters need 20 observations each and weapon identification is independent', async (w) => {
  const db = copyOf('observations')
  const sensors = await observations(w, db, PRECURSORS, 'sensors', 'sensors')
  const sensorRows = db.query(`select AlienSensorID, case when IntelligencePoints <= 100 and Resolution = 0 then null else Strength * Resolution end as GPS, case when IntelligencePoints > 100 then Range end as VisibleRange from FCT_AlienRaceSensor where GameID = ${GAME} and ViewingRaceID = ${RACE} and AlienRaceID = ${PRECURSORS}`).all()

  assert.deepEqual(sensors.hidden('gps').map((row) => row.AlienSensorID).sort((a, b) => a - b), sensorRows.filter((row) => row.GPS === null).map((row) => row.AlienSensorID).sort((a, b) => a - b), 'no GPS from an unmeasured resolution')
  assert.equal(sensors.hidden('Range').length, sensorRows.filter((row) => row.VisibleRange === null).length, 'hidden sensor count against SQL')
  for (const row of sensorRows) {
    const item = sensors.rows.find((sensor) => sensor.AlienSensorID === row.AlienSensorID)

    assert.equal(item.gpsResult.value, row.GPS, 'a missing observation does not imply a silent sensor')
    assert.equal(item.rangeResult.value, row.VisibleRange, 'a known zero range is not hidden')
    if (row.VisibleRange === null) assert.equal(item.Resolution, null, 'no resolution on a hidden row')
  }
  sensors.checkSort('gps', 'AlienSensorID')
  sensors.checkSort('Range', 'AlienSensorID')

  const ground = await observations(w, db, PRECURSORS, 'ground', 'groundUnits')

  for (const key of ['Hits', 'Penetrated', 'Destroyed', 'WeaponsKnown']) {
    const ids = db.query(`select AlienGroundUnitClassID as id from FCT_AlienGroundUnitClass where GameID = ${GAME} and ViewRaceID = ${RACE} and AlienRaceID = ${PRECURSORS} and ${key} < ${key === 'WeaponsKnown' ? 1 : 20} order by id`).all().map((row) => row.id)

    assert.deepEqual(ground.hidden(key).map((row) => row.AlienGroundUnitClassID).sort((a, b) => a - b), ids, `${key}: hidden rows against SQL`)
    ground.checkSort(key, 'AlienGroundUnitClassID')
  }
})

check('played', 'on the played 3.2.0 save, which has met no alien race, the class, prisoner and diplomacy-ship reads run and give nothing, the page shows no race, class or communication panel and the captains hold it as a multiplier', async (w) => {
  if (!PLAYED_PRESENT) {
    console.log(`SKIP  played: ${PLAYED} is not present`)
    return
  }

  const { intelligence: i } = await w.modules()
  const database = playedCopy()
  const count = (table, where) => database.query(`select count(*) as n from ${table} where ${where}`).get().n

  assert.equal(count('FCT_AlienClass', `GameID = ${PLAYED_GAME}`), 0, 'the save holds no observed class')
  assert.equal(count('FCT_AlienRace', `GameID = ${PLAYED_GAME}`), 0, 'no alien race')
  assert.equal(count('FCT_Prisoners', `GameID = ${PLAYED_GAME}`), 0, 'and no prisoner')
  assert.deepEqual(database.query(i.prisonersSql(PLAYED_GAME, PLAYED_RACE)).all(), [], 'the prisoner read runs and gives nothing')
  assert.deepEqual(database.query(i.diplomacyShipsSql(PLAYED_GAME, PLAYED_RACE)).all(), [], 'so does the read of the ships with a Diplomacy Module')

  const page = await pageOf(w, database, null, { game: PLAYED_GAME, race: PLAYED_RACE })

  assert.equal(page.rows.length, 0, 'the page lists no race')
  assert.equal(page.selectedClasses.length, 0, 'no class')
  assert.equal(page.attempt, null, 'and no communication panel')

  const held = database.query(`select count(*) as n, min(FCT_CommanderBonuses.BonusValue) as lowest from FCT_CommanderBonuses inner join FCT_Commander on FCT_Commander.CommanderID = FCT_CommanderBonuses.CommanderID where FCT_Commander.GameID = ${PLAYED_GAME} and FCT_Commander.RaceID = ${PLAYED_RACE} and FCT_CommanderBonuses.BonusID = 22`).get()

  assert.ok(held.n > 0, 'captains of the race hold it')
  assert.ok(held.lowest > 1, `as a multiplier above 1, the lowest ${held.lowest}`)
})

// ---- The faults and the rewrites ------------------------------------------------------------------------------------
/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  { name: 'a class of exactly 20 hull spaces is not Light Naval', target: 'intelligence', from: 'const type = row.TCS > 0 && row.TCS <= LIGHT_NAVAL_SIZE ? 3', to: 'const type = row.TCS > 0 && row.TCS < LIGHT_NAVAL_SIZE ? 3', fails: ['type', 'page'] },
  { name: 'a size of nothing is Light Naval', target: 'intelligence', from: 'const type = row.TCS > 0 && row.TCS <= LIGHT_NAVAL_SIZE ? 3', to: 'const type = row.TCS <= LIGHT_NAVAL_SIZE ? 3', fails: ['type', 'page'] },
  { name: 'a class of up to 21 hull spaces is Light Naval', target: 'intelligence', from: 'export const LIGHT_NAVAL_SIZE = 20', to: 'export const LIGHT_NAVAL_SIZE = 21', fails: ['type', 'page'] },
  { name: 'a military engine is Commercial and a commercial one Military', target: 'intelligence', from: 'row.EngineType === MILITARY_ENGINE ? 2 : row.EngineType === COMMERCIAL_ENGINE ? 1 : 0', to: 'row.EngineType === MILITARY_ENGINE ? 1 : row.EngineType === COMMERCIAL_ENGINE ? 2 : 0', fails: ['type', 'fixture', 'page'] },
  { name: 'any other engine is Commercial', target: 'intelligence', from: 'row.EngineType === MILITARY_ENGINE ? 2 : row.EngineType === COMMERCIAL_ENGINE ? 1 : 0', to: 'row.EngineType === MILITARY_ENGINE ? 2 : 1', fails: ['type', 'fixture', 'page'] },
  { name: 'a class saved under another type is not marked', target: 'intelligence', from: 'differs: stored !== type }', to: 'differs: false }', fails: ['type', 'page'] },
  { name: 'a branch the game draws first is drawn last', target: 'intelligence', from: 'export const CLASS_BRANCHES = [\'Military\', \'Commercial\', \'Light Naval\', \'Unknown\']', to: 'export const CLASS_BRANCHES = [\'Unknown\', \'Military\', \'Commercial\', \'Light Naval\']', fails: ['type', 'page'] },
  { name: 'the branch is the saved type\'s', target: 'intelligencePage', from: 'branch: classBranch(type),', to: 'branch: { 0: \'Unknown\', 1: \'Commercial\', 2: \'Military\', 3: \'Light Naval\' }[shipClass.AlienClassType] || \'Unknown\',', fails: ['page'] },
  { name: 'the classes read leaves the saved type out', target: 'intelligence', from: '`FCT_AlienClass.AlienClassType, ${WEAPON_LABELS}`', to: 'WEAPON_LABELS', fails: ['fixture', 'page'] },
  { name: 'the branches sort alphabetically', target: 'intelligencePage', from: 'CLASS_BRANCHES.indexOf(a.branch) - CLASS_BRANCHES.indexOf(b.branch)', to: 'a.branch.localeCompare(b.branch)', fails: ['page'] },
  { name: 'the classes of a branch ignore the column picked', target: 'intelligencePage', from: 'const sorted = keys.length ? this.sortNullLast(items, keys, sortDesc.slice(1)) :', to: 'const sorted = keys.length ? items.slice() :', fails: ['page'] },
  { name: 'the class table is not grouped', target: 'intelligencePage', from: 'item-key="AlienClassID" group-by="branch" :custom-sort="sortClasses"', to: 'item-key="AlienClassID" :custom-sort="sortNullLast"', fails: ['text'] },
  { name: 'the rating is the processed over 200, not whole', target: 'intelligence', from: 'const added = Math.min(1, Math.floor(row.Processed / PRISONER_STEP))', to: 'const added = Math.min(1, row.Processed / PRISONER_STEP)', fails: ['prisoners', 'communication'] },
  { name: 'the prisoners add more than 1', target: 'intelligence', from: 'const added = Math.min(1, Math.floor(row.Processed / PRISONER_STEP))', to: 'const added = Math.floor(row.Processed / PRISONER_STEP)', fails: ['prisoners'] },
  { name: 'a group counts at 100 processed', target: 'intelligence', from: 'export const PRISONER_STEP = 200', to: 'export const PRISONER_STEP = 100', fails: ['prisoners', 'communication'] },
  { name: 'the processed count is the largest group\'s', target: 'intelligence', from: 'sum(FCT_Prisoners.NumProcessed) as Processed', to: 'max(FCT_Prisoners.NumProcessed) as Processed', fails: ['prisoners', 'communication'] },
  { name: 'the prisoners of every empire\'s colonies count', target: 'intelligence', from: ' and FCT_Population.RaceID = ${RaceID} group by', to: ' group by', fails: ['prisoners', 'communication'] },
  { name: 'the prisoners of another game count', target: 'intelligence', from: 'where FCT_Prisoners.GameID = ${GameID} and FCT_Population.GameID = ${GameID} and', to: 'where', fails: ['prisoners', 'communication'] },
  { name: 'the prisoners are not told apart by race', target: 'intelligence', from: 'group by FCT_Prisoners.PrisonerRaceID`', to: 'group by FCT_Prisoners.GameID`', fails: ['prisoners', 'communication'] },
  { name: 'a race with no prisoner has no rating', target: 'intelligence', from: 'if (!row) {\n    return ofRule({ rule, value: { groups: 0, held: 0, processed: 0, atLimit: 0, added: 0, toNext: PRISONER_STEP }', to: 'if (!row) {\n    return unavailable({ rule, missing: [\'the prisoner groups\'] })\n  } else if (false) {\n    return ofRule({ rule, value: { groups: 0, held: 0, processed: 0, atLimit: 0, added: 0, toNext: PRISONER_STEP }', fails: ['prisoners', 'communication'] },
  { name: 'the prisoners lower a rating that is above 1', target: 'intelligence', from: 'const withPrisoners = (base, added) => (base < 1 ? Math.min(1, roundRating(base + added)) : base)', to: 'const withPrisoners = (base, added) => Math.min(1, roundRating(base + added))', fails: ['rating', 'communication'] },
  { name: 'the prisoners add to every rating', target: 'intelligence', from: 'const withPrisoners = (base, added) => (base < 1 ? Math.min(1, roundRating(base + added)) : base)', to: 'const withPrisoners = (base, added) => base + added', fails: ['rating', 'communication'] },
  { name: 'a captain with no Communications row counts 0', target: 'intelligence', from: 'const bonusOf = (ship) => ship.Communications ?? 1', to: 'const bonusOf = (ship) => ship.Communications ?? 0', fails: ['rating', 'communication'] },
  { name: 'a wholly damaged module still works', target: 'intelligence', from: 'ship.Working > 0)', to: 'ship.Working >= 0)', fails: ['rating', 'communication'] },
  { name: 'the damage of a module is not taken off', target: 'intelligence', from: 'max(FCT_ClassComponent.NumComponent - coalesce((select FCT_DamagedComponent.Number ${DIPLOMACY_DAMAGE}), 0), 0)', to: 'max(FCT_ClassComponent.NumComponent - 0, 0)', fails: ['rating', 'communication'] },
  { name: 'the ships of every empire count', target: 'intelligence', from: ' and FCT_Ship.RaceID = ${RaceID} and exists', to: ' and exists', fails: ['rating', 'communication'] },
  { name: 'a dead captain still commands', target: 'intelligence', from: ' and FCT_Commander.Deceased = 0 limit 1', to: ' limit 1', fails: ['rating', 'communication'] },
  { name: 'the Communications bonus is read from another row', target: 'intelligence', from: 'const COMMUNICATIONS = 22', to: 'const COMMUNICATIONS = 21', fails: ['rating', 'communication'] },
  { name: 'a roll of exactly 100 does not establish communication', target: 'intelligence', from: '} else if (roll >= ESTABLISHED_ROLL) {', to: '} else if (roll > ESTABLISHED_ROLL) {', fails: ['outcome'] },
  { name: 'a roll of exactly 90 is in the top band', target: 'intelligence', from: 'const band = ATTEMPT_BANDS.find((entry) => roll > entry.roll)', to: 'const band = ATTEMPT_BANDS.find((entry) => roll >= entry.roll)', fails: ['outcome'] },
  { name: 'the top band is five times the rating', target: 'intelligence', from: '{ roll: 90, factor: 10 }', to: '{ roll: 90, factor: 5 }', fails: ['outcome'] },
  { name: 'the band above 70 starts at 75', target: 'intelligence', from: '{ roll: 70, factor: 3 }', to: '{ roll: 75, factor: 3 }', fails: ['outcome'] },
  { name: 'a roll at -25 or below is -3 times the rating', target: 'intelligence', from: '{ roll: -25, factor: -2 }', to: '{ roll: -25, factor: -3 }', fails: ['outcome'] },
  { name: 'a roll of -50 or less is -5', target: 'intelligence', from: 'const FAILING_CHANGE = -500', to: 'const FAILING_CHANGE = -5', fails: ['outcome'] },
  { name: 'a change of -3 ends the attempts', target: 'intelligence', from: '[-3, ', to: '[-2.5, ', fails: ['outcome'] },
  { name: 'the change is not scaled by the rating', target: 'intelligence', from: 'const change = band ? roundRating(band.factor * rating) : FAILING_CHANGE', to: 'const change = band ? roundRating(band.factor) : FAILING_CHANGE', fails: ['outcome', 'communication'] },
  { name: 'the races table shows prisoners of a race in communication', target: 'intelligencePage', from: 'if (race.CommStatus === COMMUNICATION_ESTABLISHED) {\n        return \'\'\n      }', to: 'if (false) {\n        return \'\'\n      }', fails: ['communication'] },
  { name: 'the card leaves the bands of the roll out', target: 'intelligencePage', from: 'v-if="attempt.active && attempt.columns.length"', to: 'v-if="false"', fails: ['communication'] },
  { name: 'the rating rows do not say what the prisoners add', target: 'intelligencePage', from: 'v-if="row.rating !== row.base"', to: 'v-if="false"', fails: ['communication'] },
  { name: 'the prisoners are looked up by the wrong key', target: 'intelligencePage', from: '[row.AlienRaceID, row]))', to: '[row.Groups, row]))', fails: ['communication'] },
  { name: 'the panel shows for a race in communication', target: 'intelligencePage', from: 'if (!race || race.CommStatus === COMMUNICATION_ESTABLISHED) {\n        return null', to: 'if (!race) {\n        return null', fails: ['communication'] },
  { name: 'the panel does not read the ships', target: 'intelligencePage', from: 'const ratings = contactRatings(this.diplomacyShips, prisoners)', to: 'const ratings = contactRatings([], prisoners)', fails: ['communication'] },
  { name: 'the bands are shown at one rating only', target: 'intelligencePage', from: '[Math.min(...rated), Math.max(...rated)]', to: '[Math.min(...rated)]', fails: ['communication'] },
  { name: 'the page does not label the new reads', target: 'intelligencePage', from: '\n  diplomacyShips:', to: '\n  diplomacyShip:', fails: ['text'] },
  { name: 'a race with no communication shows an attempt', target: 'intelligencePage', from: 'const active = race.CommStatus === ATTEMPTING_COMMUNICATION', to: 'const active = true', fails: ['communication'] },
  { name: 'a race whose communication is impossible shows an attempt', target: 'intelligencePage', from: 'const active = race.CommStatus === ATTEMPTING_COMMUNICATION', to: 'const active = race.CommStatus === ATTEMPTING_COMMUNICATION || race.CommStatus === COMMUNICATION_IMPOSSIBLE', fails: ['communication'] },
  { name: 'a status the game does not name shows an attempt', target: 'intelligencePage', from: 'const active = race.CommStatus === ATTEMPTING_COMMUNICATION', to: 'const active = race.CommStatus !== NO_COMMUNICATION && race.CommStatus !== COMMUNICATION_IMPOSSIBLE', fails: ['communication'] },
  { name: 'the rating table is drawn for an attempt that does not run', target: 'intelligencePage', from: 'v-if="attempt.active"', to: 'v-if="true"', fails: ['communication'] },
  { name: 'a panel with no attempt loses the prisoners', target: 'intelligencePage', from: 'notice: this.inactiveText(race), facts: prisonerFacts,', to: 'notice: this.inactiveText(race), facts: [],', fails: ['communication'] },
  { name: 'the class cell leaves out the saved type', target: 'intelligencePage', from: '<div v-if="item.typeNote" class="caption warning--text">', to: '<div v-if="false" class="caption warning--text">', fails: ['page'] },
]

// Rewrites that say the same thing: the limit tested the other way round, the rating's whole part taken after the cap, a flag test with its operands swapped, a band test written with a negation.
const BENIGN = [
  { name: 'the limit of 20 written with its operands swapped', target: 'intelligence', from: 'const type = row.TCS > 0 && row.TCS <= LIGHT_NAVAL_SIZE ? 3', to: 'const type = LIGHT_NAVAL_SIZE >= row.TCS && 0 < row.TCS ? 3' },
  { name: 'the whole part taken after the cap', target: 'intelligence', from: 'const added = Math.min(1, Math.floor(row.Processed / PRISONER_STEP))', to: 'const added = Math.floor(Math.min(PRISONER_STEP, row.Processed) / PRISONER_STEP)' },
  { name: 'the rating below 1 written the other way', target: 'intelligence', from: 'const withPrisoners = (base, added) => (base < 1 ?', to: 'const withPrisoners = (base, added) => (1 > base ?' },
  { name: 'the establishing roll written as a negation', target: 'intelligence', from: '} else if (roll >= ESTABLISHED_ROLL) {', to: '} else if (!(roll < ESTABLISHED_ROLL)) {' },
  { name: 'the attempting status test with its operands swapped', target: 'intelligencePage', from: 'const active = race.CommStatus === ATTEMPTING_COMMUNICATION', to: 'const active = ATTEMPTING_COMMUNICATION === race.CommStatus' },
  { name: 'rows with no prisoner figure explain why', target: 'intelligencePage', from: 'prisonerText: this.prisonerText(race, prisonerResult),', to: 'prisonerText: ((text) => (/\\d/.test(text) ? text : [text, \'No prisoner figure.\'].filter(Boolean).join(\' \')))(this.prisonerText(race, prisonerResult)),' },
]
/* eslint-enable no-template-curly-in-string */

// ---- Run ------------------------------------------------------------------------------------------------------------
const run = async (checks, world) => {
  const failures = []

  for (const { name, run: body } of checks) {
    try {
      await body(world)
    } catch (error) {
      failures.push({ name, error })
    }
  }

  return failures
}

const describeFailure = ({ name, error }) => `${name}: ${(error && error.message ? error.message : String(error)).split('\n').slice(0, 6).join('\n  ')}`

const ATTEMPTS = FAULTS.flatMap((fault) => [[fault, []], [fault, BENIGN]])
const CHILD_FLAG = '--mutants='
const CHILD = process.argv.find((argument) => argument.startsWith(CHILD_FLAG))
const RESULT = 'INTELLIGENCE_MUTANTS '
const resultOf = (outcome) => (outcome instanceof Error ? { error: outcome.message } : outcome)

const attempt = async ([fault, benign]) => {
  const texts = textWith()

  texts[fault.target] = plantedPatch(FILES[fault.target], texts[fault.target], fault.from, fault.to)

  // The rewrites go onto the faulty source where their text is still there exactly once: a fault may replace the very text a rewrite says again.
  benign.filter((edit) => texts[edit.target].split(edit.from).length === 2).forEach((edit) => {
    texts[edit.target] = patched(FILES[edit.target], texts[edit.target], edit.from, edit.to)
  })

  const world = worldOf(texts)
  const missed = []

  for (const id of fault.fails) {
    const [failed] = await run(CHECKS.filter((one) => one.name === id), world)

    if (!failed || kindOf(failed.error) !== 'assertion' || isSubjectThrow(failed.error)) {
      missed.push(id)
    }
  }

  return { label: `${fault.name}${benign.length ? ', on the source with every rewrite' : ''}`, missed }
}

const childMain = async () => {
  refusePlanting('intelligence classes mutant shard')

  const input = CHILD.slice(CHILD_FLAG.length)
  const indexes = input.split(',').map(Number)

  if (!/^(0|[1-9]\d*)(,(0|[1-9]\d*))*$/.test(input) || indexes.some((index, at) => index >= ATTEMPTS.length || (at > 0 && index <= indexes[at - 1]))) {
    throw new Error('invalid intelligence classes mutant shard indexes')
  }

  const results = await inParallel(indexes, (index) => attempt(ATTEMPTS[index]), 1)

  await new Promise((resolve) => process.stdout.write(`${RESULT}${JSON.stringify(results.map((outcome, at) => ({ index: indexes[at], result: resultOf(outcome) })))}\n`, resolve))

  return true
}

const shard = async (indexes) => {
  const child = await runChild(__filename, [`${CHILD_FLAG}${indexes.join(',')}`])

  if (child.stderr) process.stderr.write(child.stderr)
  if (child.code !== 0) throw new Error(`intelligence classes mutant shard ended with status ${child.code}`)

  const results = lastJson(child, RESULT)

  if (!Array.isArray(results) || results.length !== indexes.length || results.some((entry, at) => entry?.index !== indexes[at] || !entry.result)) throw new Error(`incomplete intelligence classes mutant shard: ${indexes.join(',')}`)

  return results.map(({ result }) => (result.error === undefined ? result : new Error(result.error)))
}

const main = async () => {
  if (!fs.existsSync(path.join(root, SAVE))) {
    console.log(`UNSUPPORTED  every check: the fixture ${SAVE} is not there`)
    console.log('0 of 0 checks passed')

    return true
  }

  const failures = await run(CHECKS, worldOf())
  let passed = CHECKS.length - failures.length
  let total = CHECKS.length

  failures.forEach((failure) => console.log(`FAIL ${describeFailure(failure)}`))

  if (mutating()) {
    FAULTS.forEach(({ name, fails }) => fails.forEach((id) => assert.ok(CHECKS.some((one) => one.name === id), `${name}: no check named ${id}`)))

    const benignOnly = await run(CHECKS, worldOf(textWith(BENIGN)))

    total += 1

    if (benignOnly.length) {
      console.log(`FAIL every rewrite applied: ${benignOnly.map(describeFailure).join('; ')}`)
    } else {
      passed += 1
    }

    const width = jobs()
    const chunks = chunksOf(FAULTS.length, width).map((indexes) => indexes.flatMap((index) => [2 * index, 2 * index + 1]))
    const outcomes = width === 1 ? await inParallel(ATTEMPTS, attempt, 1) : spread(chunks, await inParallel(chunks, shard, width))

    outcomes.forEach((outcome) => {
      total += 1

      if (outcome instanceof Error) {
        console.log(`FAIL planted fault: ${outcome.message}`)
      } else if (outcome.missed.length) {
        console.log(`FAIL planted fault ${outcome.label}: still passes ${outcome.missed.join(', ')}`)
      } else {
        passed += 1
      }
    })
  }

  console.log(`${passed} of ${total} checks passed`)

  return passed === total
}

;(CHILD ? childMain() : main())
  .then((green) => {
    closeCopies()
    process.exit(green ? 0 : 1)
  })
  .catch((error) => {
    console.error(error)
    closeCopies()
    process.exit(2)
  })
