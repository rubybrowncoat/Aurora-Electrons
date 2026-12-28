/*
  Checks the ruin and ancient construct forecast of the Survey Progress page (src/renderer/utilities/ruin-forecast.js over the ruins of src/renderer/utilities/specialist-deployments.js, the colonies' ratings of `colonyXenoTeams` and the research ledger of src/renderer/utilities/xenoarchaeology.js), in process.

  node scripts/check-ruin-forecast.js [--no-mutations] [--fault=<text>]

  Expected values come from figures worked out by hand and from SQL and arithmetic written here (the colonies' ratings from scripts/lib/xeno-oracle.js), never from the modules. The played save `PLAYED_D2_2` (game 161) holds the real sites on races other than 909: race 914's colony 52598 stands on a ruin whose builders it has not identified (25 installations left) and an inactive construct, race 917's colony 52524 digs an identified ruin (745 left). Copies of the save plant what no save holds (owner decision Q7).
  - roll-boundaries: the chance of a roll of 1 to 10,000 strictly below T: none at T of 1 or less, 1 in 10,000 just above 1, 9,999 in 10,000 at 10,000, certain above it, and a fractional T counted, never rounded first;
  - worked-examples: rating 10 over 0.1 year gives T = 100 and 0.99 % a cycle; one unit of construction rating 1 with a Production bonus of 1.1, morale 100, a Xenoarchaeology bonus of 1.2 and 0.01 year gives T = 660 and 6.59 %;
  - compounding: two colonies on one construct compound as 1 - Π(1 - p), a year of cycles as 1 - (1 - p)^cycles, the mean wait as the cycle over p;
  - forecast-played: the played sites have the identification, activation and dig figures SQL and the rules give, an unidentified ruin's dig draws no figure and an identified ruin's expected time is the installations left over the installations a year;
  - forecast-planted: formations of two colonies on one ruin sum for identification and stay separate for the dig, two colonies on one construct compound, a formation with Do not recover on or a colony with No ruin recovery adds nothing to the dig, an identified ruin with none left shows nothing left, an unidentified ruin reads the same whatever its hidden count of installations (none, a few, not stored), and a ruin of the race 909 with a planted xenoarchaeology formation has its odds;
  - forecast-unknown: an unstored morale or construction period leaves that figure unknown, never 0;
  - hidden-elsewhere: the Galaxy Map's ruins (utilities/map-features.js `loadMapFeatures` and `ruinState`) and the survey targets (utilities/specialist-deployments.js `ruinTargets`) read race 914's unidentified ruin the same whatever its hidden count of installations (none, a few, not stored): found, with no count, and the identified dig ruin of race 917 with none left reads used.

  Each planted fault must fail the checks it names by an assertion. Prints `N of N checks passed`; a failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const { assert, subjectModule, runChecks, judged, caughtBy } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { PLAYED_D2_2 } = require('./lib/fixtures')
const { mutating } = require('./lib/no-mutations')
const { plantedPatch } = require('./lib/mutant-source')
const { xenoRatings } = require('./lib/xeno-oracle')

const root = path.resolve(__dirname, '..')
const SAVE = path.join(root, PLAYED_D2_2.file)
const G = PLAYED_D2_2.gameId
const PLAYER = PLAYED_D2_2.raceId
const YEAR = 31536000
const FILES = { 'ruin-forecast': 'src/renderer/utilities/ruin-forecast.js', xenoarchaeology: 'src/renderer/utilities/xenoarchaeology.js', 'specialist-deployments': 'src/renderer/utilities/specialist-deployments.js', 'map-features': 'src/renderer/utilities/map-features.js' }
const ONLY = (process.argv.find((arg) => arg.startsWith('--fault=')) || '').slice('--fault='.length)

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

const open = (file, mode = sqlite3.OPEN_READONLY) => new Promise((resolve, reject) => {
  const raw = new sqlite3.Database(file, mode, (error) => (error ? reject(error) : resolve(raw)))
})
const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))
const run = (raw, sql) => new Promise((resolve, reject) => raw.run(sql, (error) => (error ? reject(error) : resolve())))
const adapter = (raw) => ({ query: async (sql) => [await all(raw, sql)] })
const folders = []
const kept = new Map()

// A copy of the save with `statements` run on it (statements or functions of the open copy), one copy for each list of statement texts.
const planted = (statements) => {
  const key = JSON.stringify(statements.map(String))

  if (!kept.has(key)) {
    kept.set(key, (async () => {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-ruin-forecast-'))
      const file = path.join(folder, 'save.db')

      folders.push(folder)
      fs.copyFileSync(SAVE, file)

      const raw = await open(file, sqlite3.OPEN_READWRITE)

      for (const statement of statements) {
        await (typeof statement === 'function' ? statement(raw) : run(raw, statement))
      }

      return raw
    })())
  }

  return kept.get(key)
}

const load = (changes = {}) => {
  const sources = {}

  for (const [name, change] of Object.entries(changes)) {
    sources[name] = change(fs.readFileSync(path.join(root, FILES[name]), 'utf8'))
  }

  return loadUtilities(['ruin-forecast', 'xenoarchaeology', 'specialist-deployments', 'survey', 'ground-formations', 'map-features'], { stubs: STUBS, sources })
}

const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b))
const valueOf = (result) => (result === null || result === undefined ? null : result.status === 'unavailable' ? 'unknown' : result.value)

// ---------- the oracles ----------

// The count of the whole numbers 1 to 10,000 strictly below T, over 10,000, with T's floating-point noise trimmed at 6 decimals (the game works the recovery threshold in an exact decimal type).
const chanceOracle = (raw) => {
  const threshold = Number(raw.toFixed(6))

  return threshold <= 1 ? 0 : threshold > 10000 ? 1 : (Math.ceil(threshold) - 1) / 10000
}

const cycleYearsOf = async (raw) => (await all(raw, `select MinConstructionPeriod as period from FCT_Game where GameID = ${G}`))[0].period / YEAR

// The forecast of one body for race `race`, from SQL: the identification chance a cycle (the colonies' ratings summed), each colony's activation chance and the chance any activates, and the dig's installations a cycle over the elements that count.
const siteOracle = async (raw, race, body) => {
  const years = await cycleYearsOf(raw)
  const ratings = await xenoRatings(raw, G, race)
  const colonies = await all(raw, `select PopulationID as pop, NoRuinRecovery as off from FCT_Population where GameID = ${G} and RaceID = ${race} and SystemBodyID = ${body}`)
  const rating = colonies.reduce((sum, colony) => sum + (ratings.get(colony.pop) || 0), 0)
  const elements = await all(raw, `select f.PopulationID as pop, e.Units as units, e.Morale as morale, c.ConstructionRating as rating, m.CommanderID as commander, (select BonusValue from FCT_CommanderBonuses b where b.CommanderID = m.CommanderID and b.BonusID = 16) as xeno, (select BonusValue from FCT_CommanderBonuses b where b.CommanderID = m.CommanderID and b.BonusID = 5) as production from FCT_GroundUnitFormation f join FCT_GroundUnitFormationElement e on e.FormationID = f.FormationID join FCT_GroundUnitClass c on c.GroundUnitClassID = e.ClassID left join FCT_Commander m on m.CommandID = f.FormationID and m.CommandType = 5 and m.RaceID = f.RaceID where f.GameID = ${G} and f.RaceID = ${race} and f.DoNotRecover = 0 and c.ConstructionRating > 0 and f.PopulationID in (select PopulationID from FCT_Population where GameID = ${G} and RaceID = ${race} and SystemBodyID = ${body} and NoRuinRecovery = 0)`)
  const digCycle = elements.reduce((sum, row) => sum + chanceOracle(row.morale * (row.xeno ?? 1) * 500 * years * row.units * row.rating * (row.commander ? row.production ?? 1 : 1)), 0)
  const activations = colonies.filter((colony) => (ratings.get(colony.pop) || 0) > 0).map((colony) => chanceOracle(ratings.get(colony.pop) * years * 100))

  return { years, identify: chanceOracle(rating * years * 100), activate: 1 - activations.reduce((fail, p) => fail * (1 - p), 1), activations, digCycle, digYear: digCycle / years }
}

// The forecast rows of the modules for a race on an open save.
const forecastOf = async (modules, raw, race) => {
  const ids = { GameID: G, RaceID: race }
  const model = await modules['ground-formations'].loadGroundFormations(adapter(raw), ids)
  const command = await modules.survey.loadGroundCommand(adapter(raw), ids, modules.xenoarchaeology.XENOARCHAEOLOGY_BONUS)
  const teams = modules['specialist-deployments'].colonyXenoTeams(model, modules.survey.groundCommandMultipliers(command))
  const colonies = await modules.xenoarchaeology.loadXenoColonies(adapter(raw), ids)
  const ruins = await modules['specialist-deployments'].loadRuinSites(adapter(raw), ids)
  const recovery = await modules['ruin-forecast'].loadRecoveryElements(adapter(raw), ids)

  return modules['ruin-forecast'].forecastRows({ ruins, ledger: modules.xenoarchaeology.xenoLedgerRows(colonies, teams), teams, recovery })
}

const site = (rows, kind, body) => rows.find((row) => row.kind === kind && row.bodyId === body)

// ---------- the plants ----------

const cloneRow = (table, where, overrides) => async (raw) => {
  const [row] = await all(raw, `select * from ${table} where ${where} limit 1`)

  if (!row) {
    throw new Error(`no row of ${table} where ${where} to copy`)
  }

  const merged = { ...row, ...overrides }
  const columns = Object.keys(merged)

  await new Promise((resolve, reject) => raw.run(`insert into ${table} (${columns.join(', ')}) values (${columns.map(() => '?').join(', ')})`, columns.map((column) => merged[column]), (error) => (error ? reject(error) : resolve())))
}

// Race 914's ruin and construct body, its colony there and the xenoarchaeology formation of that colony; race 917's dig colony and body.
const RUIN_BODY = 2510083
const RUIN_COLONY = 52598
const XENO_FORMATION = 21735
const DIG_BODY = 2498760
const DIG_COLONY = 52524

// A second colony of race 914 on the ruin and construct body, holding a copy of the colony's xenoarchaeology formation (with its elements, no commander) and one construction element.
const SECOND_COLONY = [
  'select 1 -- second colony',
  cloneRow('FCT_Population', `PopulationID = ${RUIN_COLONY}`, { PopulationID: 990100, PopName: 'Planted second colony' }),
  cloneRow('FCT_GroundUnitFormation', `FormationID = ${XENO_FORMATION}`, { FormationID: 990101, PopulationID: 990100, ParentFormationID: 0 }),
  async (raw) => {
    const elements = await all(raw, `select rowid as id from FCT_GroundUnitFormationElement where FormationID = ${XENO_FORMATION}`)

    for (const element of elements) {
      await cloneRow('FCT_GroundUnitFormationElement', `rowid = ${element.id}`, { FormationID: 990101 })(raw)
    }

    await cloneRow('FCT_GroundUnitFormationElement', 'FormationID = 21622 and ClassID = 27338', { FormationID: 990101, Units: 40 })(raw)
  },
]

// Race 917's dig: Do not recover on its first construction formation, No ruin recovery on the colony, and no installations left.
const DO_NOT_RECOVER = [`update FCT_GroundUnitFormation set DoNotRecover = 1 where FormationID = (select f.FormationID from FCT_GroundUnitFormation f join FCT_GroundUnitFormationElement e on e.FormationID = f.FormationID join FCT_GroundUnitClass c on c.GroundUnitClassID = e.ClassID where f.PopulationID = ${DIG_COLONY} and c.ConstructionRating > 0 order by f.FormationID limit 1)`]
const NO_RUIN_RECOVERY = [`update FCT_Population set NoRuinRecovery = 1 where PopulationID = ${DIG_COLONY}`]
const NOTHING_LEFT = [`update FCT_SystemBody set AbandonedFactories = 0 where SystemBodyID = ${DIG_BODY}`]
// The installations left on race 914's unidentified ruin, which the game keeps hidden until its builders are identified: planted as none, a few and not stored.
const HIDDEN_COUNT = (count) => [`update FCT_SystemBody set AbandonedFactories = ${count} where SystemBodyID = ${RUIN_BODY}`]

// Race 909's capital body given race 914's ruin (builders unknown to 909, 20 installations left) and a copy of race 914's xenoarchaeology formation at the capital.
const PLAYER_RUIN = [
  'select 1 -- player ruin',
  async (raw) => {
    const [capital] = await all(raw, `select PopulationID as pop, SystemBodyID as body from FCT_Population where GameID = ${G} and RaceID = ${PLAYER} order by Population desc limit 1`)

    await run(raw, `update FCT_SystemBody set RuinID = 3, RuinRaceID = 1279, AbandonedFactories = 20 where SystemBodyID = ${capital.body}`)
    await cloneRow('FCT_GroundUnitFormation', `FormationID = ${XENO_FORMATION}`, { FormationID: 990201, RaceID: PLAYER, PopulationID: capital.pop, ParentFormationID: 0 })(raw)

    const elements = await all(raw, `select rowid as id from FCT_GroundUnitFormationElement where FormationID = ${XENO_FORMATION}`)

    for (const element of elements) {
      await cloneRow('FCT_GroundUnitFormationElement', `rowid = ${element.id}`, { FormationID: 990201 })(raw)
    }
  },
]

// ---------- the checks ----------

const CHECKS = []
const check = (id, name, body) => CHECKS.push({ id, name, run: body })

check('roll-boundaries', 'the chance counts the whole numbers 1 to 10,000 strictly below T, never rounding T first', async ({ 'ruin-forecast': forecast }) => {
  const cases = [[0, 0], [0.5, 0], [1, 0], [1.0001, 1 / 10000], [1.5, 1 / 10000], [2, 1 / 10000], [99.3, 99 / 10000], [99.9, 99 / 10000], [100, 99 / 10000], [100.5, 100 / 10000], [9999.5, 9999 / 10000], [10000, 9999 / 10000], [10000.0001, 1], [10001, 1], [20000, 1]]
  const wrong = cases.filter(([threshold, expected]) => !near(forecast.rollChance(threshold), expected)).map(([threshold, expected]) => [threshold, forecast.rollChance(threshold), expected])

  assert.deepEqual(wrong, [], 'each threshold has its strict chance')
  assert.equal(forecast.rollChance(null), null, 'an unknown threshold has no chance')
})

check('worked-examples', 'the worked examples of the rules: 0.99 % and 6.59 %', async ({ 'ruin-forecast': forecast }) => {
  const identify = forecast.surveyThreshold(10, 0.1)

  assert.equal(identify, 100, 'rating 10 over 0.1 year gives T = 100')
  assert.ok(near(forecast.rollChance(identify), 0.0099), 'and 0.99 % a cycle')

  const dig = forecast.digThreshold({ morale: 100, xeno: 1.2, years: 0.01, units: 1, rating: 1, production: 1.1 })

  assert.ok(near(forecast.rollChance(dig), 0.0659), 'one unit of rating 1, Production 1.1, morale 100, Xenoarchaeology 1.2 over 0.01 year gives T = 660 and 6.59 %')
  // Saved values of fifteen significant digits whose exact product lies 3e-15 above 2: the exact threshold leaves the roll of 2 below it, while a floating-point product rounds back to 2 at fifteen digits and drops that roll.
  assert.ok(near(forecast.rollChance(forecast.digThreshold({ morale: 100, xeno: 1, years: 0.0000399999999999997, units: 1, rating: 0.999999999999999, production: 1.00000000000001 })), 2 / 10000), 'a threshold just above 2 in exact decimal counts the rolls 1 and 2')
  assert.equal(forecast.digThreshold({ morale: null, xeno: 1, years: 0.01, units: 1, rating: 1, production: 1 }), null, 'an unknown morale leaves the threshold unknown')
})

check('compounding', 'two rolls compound, a year of cycles compounds, the wait is the cycle over the chance', async ({ 'ruin-forecast': forecast }) => {
  assert.ok(near(forecast.anyChance([0.1, 0.2]), 0.28), 'two colonies at 10 % and 20 % activate with 28 %')
  assert.equal(forecast.anyChance([0.1, null]), null, 'an unknown colony leaves the chance unknown')

  const odds = forecast.oddsOf(0.01, 0.25)

  assert.ok(near(valueOf(odds.year), 1 - 0.99 ** 4), 'four cycles a year at 1 % give 1 - 0.99^4')
  assert.ok(near(valueOf(odds.wait), 25), 'and a mean wait of 25 years')
  assert.equal(forecast.oddsOf(0, 0.25).wait, null, 'a chance of 0 has no wait')
  assert.deepEqual([valueOf(forecast.oddsOf(null, 0.25).cycle), valueOf(forecast.oddsOf(0.5, null).year)], ['unknown', 'unknown'], 'an unknown chance or cycle leaves the odds unknown')
})

check('recovery-bonuses', 'each ground commander contributes one roll per element with the maximum of each stored bonus', async ({ 'ruin-forecast': forecast }) => {
  const raw = await open(':memory:', sqlite3.OPEN_READWRITE)

  try {
    await run(raw, 'create table FCT_Game (GameID, MinConstructionPeriod)')
    await run(raw, 'create table FCT_Population (GameID, RaceID, PopulationID, NoRuinRecovery)')
    await run(raw, 'create table FCT_GroundUnitFormation (GameID, RaceID, FormationID, Name, PopulationID, DoNotRecover)')
    await run(raw, 'create table FCT_GroundUnitFormationElement (FormationID, ClassID, Units, Morale)')
    await run(raw, 'create table FCT_GroundUnitClass (GroundUnitClassID, ConstructionRating)')
    await run(raw, 'create table FCT_Commander (GameID, RaceID, CommandType, CommandID, CommanderID)')
    await run(raw, 'create table FCT_CommanderBonuses (CommanderID, BonusID, BonusValue)')
    await run(raw, "insert into FCT_GroundUnitFormation values (1, 2, 20, 'B', 1, 0), (1, 2, 10, 'A', 1, 0)")
    await run(raw, 'insert into FCT_GroundUnitFormationElement values (20, 1, 1, 100), (10, 1, 1, 100), (10, 2, 1, 100), (10, 3, 1, 100)')
    await run(raw, 'insert into FCT_GroundUnitClass values (1, 1), (2, 0)')
    await run(raw, 'insert into FCT_Commander values (1, 2, 5, 10, 7), (1, 2, 5, 10, 8), (2, 2, 5, 20, 9), (1, 3, 5, 20, 10), (1, 2, 4, 20, 11)')
    await run(raw, 'insert into FCT_CommanderBonuses values (7, 16, 1.2), (7, 16, 1.5), (7, 16, null), (7, 5, null), (8, 5, 0), (8, 5, -1), (8, 6, 9), (null, 16, 9)')

    const { elements } = await forecast.loadRecoveryElements(adapter(raw), { GameID: 1, RaceID: 2 })

    assert.deepEqual(elements.map((row) => row.RowID), [2, 2, 4, 4, 1], 'formation and element order, including both commanders and the missing class')
    for (const id of [2, 4]) {
      const bonuses = elements.filter((row) => row.RowID === id).map((row) => [row.XenoBonus, row.ProductionBonus]).sort((a, b) => a[0] - b[0])

      assert.deepEqual(bonuses, [[1, 0], [1.5, null]], 'missing, zero, duplicate and unknown bonuses stay distinct')
    }
    assert.deepEqual([elements[4].XenoBonus, elements[4].ProductionBonus], [1, 1], 'no ground commander for this game and race')
  } finally {
    await new Promise((resolve) => raw.close(resolve))
  }
})

check('forecast-played', 'the played sites have the figures SQL and the rules give', async (modules) => {
  const raw = await open(SAVE)

  try {
    const truth = await siteOracle(raw, 914, RUIN_BODY)
    const rows = await forecastOf(modules, raw, 914)
    const ruin = site(rows, 'ruin', RUIN_BODY)
    const construct = site(rows, 'construct', RUIN_BODY)

    assert.equal(ruin && ruin.state, 'found', 'the ruin of race 914 waits for identification')
    assert.ok(near(valueOf(ruin.identify.cycle), truth.identify), 'with the identification chance a cycle SQL gives')
    assert.ok(near(valueOf(ruin.identify.year), 1 - (1 - truth.identify) ** (1 / truth.years)), 'and a year')
    for (const result of [ruin.dig.left, ruin.dig.perCycle, ruin.dig.perYear, ruin.dig.time]) {
      assert.deepEqual([result.status, result.value, result.inputs.hidden.length], ['unlearnt', null, 1], 'both the installations and the dig wait for identification')
    }
    assert.equal(construct && construct.state, 'inactive', 'the construct on the same body is inactive')
    assert.ok(near(valueOf(construct.activate.cycle), truth.activate), 'with the activation chance SQL gives')

    const dig = await siteOracle(raw, 917, DIG_BODY)
    const identified = site(await forecastOf(modules, raw, 917), 'ruin', DIG_BODY)
    const [left] = await all(raw, `select AbandonedFactories as left from FCT_SystemBody where SystemBodyID = ${DIG_BODY}`)

    assert.equal(identified.state, 'identified', 'the ruin of race 917 is identified')
    assert.ok(dig.digCycle > 0 && near(valueOf(identified.dig.perCycle), dig.digCycle), 'with the installations a cycle SQL gives')
    assert.ok(near(valueOf(identified.dig.perYear), dig.digYear), 'and a year')
    assert.ok(near(valueOf(identified.dig.time), left.left / dig.digYear), 'and the time to recover those left is the installations left over the installations a year')
    assert.equal(identified.identify, null, 'an identified ruin has no identification odds')
  } finally {
    raw.close()
  }
})

check('forecast-planted', 'planted colonies, flags and ruins', async (modules) => {
  const second = await planted(SECOND_COLONY)
  const truth = await siteOracle(second, 914, RUIN_BODY)
  const rows = await forecastOf(modules, second, 914)
  const ruin = site(rows, 'ruin', RUIN_BODY)
  const construct = site(rows, 'construct', RUIN_BODY)

  assert.equal(construct.activate.colonies.length, 2, 'both colonies roll for the construct')
  assert.ok(truth.activations.length === 2 && near(valueOf(construct.activate.cycle), truth.activate), 'and compound as 1 - Π(1 - p)')
  assert.ok(near(valueOf(ruin.identify.cycle), truth.identify) && truth.identify > truth.activations[0], 'the two colonies\' ratings sum for identification')

  const dig = await siteOracle(await open(SAVE), 917, DIG_BODY)

  for (const [name, statements, expected] of [['Do not recover on a construction formation', DO_NOT_RECOVER, 'less'], ['No ruin recovery on the colony', NO_RUIN_RECOVERY, 'none']]) {
    const raw = await planted(statements)
    const oracle = await siteOracle(raw, 917, DIG_BODY)
    const row = site(await forecastOf(modules, raw, 917), 'ruin', DIG_BODY)

    assert.ok(near(valueOf(row.dig.perCycle), oracle.digCycle), `${name}: the dig has the installations a cycle SQL gives`)
    assert.ok(expected === 'none' ? oracle.digCycle === 0 && row.dig.time === null : oracle.digCycle < dig.digCycle, `${name}: adds nothing to the dig`)
  }

  const nothing = site(await forecastOf(modules, await planted(NOTHING_LEFT), 917), 'ruin', DIG_BODY)

  assert.deepEqual([nothing.state, nothing.dig.left.status, nothing.dig.left.value, nothing.dig.perCycle], ['used', 'confirmed', 0, undefined], 'a spent ruin shows a real zero and no dig')

  const unidentified = []

  for (const count of [0, 7, 'null']) {
    unidentified.push(JSON.stringify(site(await forecastOf(modules, await planted(HIDDEN_COUNT(count)), 914), 'ruin', RUIN_BODY)))
  }

  assert.ok(JSON.parse(unidentified[0]).state === 'found' && unidentified.every((text) => text === unidentified[0]), 'an unidentified ruin reads the same whatever its hidden count of installations, none and not stored included')

  const own = await planted(PLAYER_RUIN)
  const [capital] = await all(own, `select SystemBodyID as body from FCT_Population where GameID = ${G} and RaceID = ${PLAYER} order by Population desc limit 1`)
  const mine = site(await forecastOf(modules, own, PLAYER), 'ruin', capital.body)
  const oracle = await siteOracle(own, PLAYER, capital.body)

  assert.ok(mine && mine.state === 'found' && oracle.identify > 0 && near(valueOf(mine.identify.cycle), oracle.identify), 'race 909\'s planted ruin has its identification odds')
})

check('forecast-unknown', 'a figure whose input the save lacks is unknown, never 0', async (modules) => {
  const morale = await planted([`update FCT_GroundUnitFormationElement set Morale = null where rowid = (select e.rowid from FCT_GroundUnitFormationElement e join FCT_GroundUnitFormation f on f.FormationID = e.FormationID join FCT_GroundUnitClass c on c.GroundUnitClassID = e.ClassID where f.PopulationID = ${DIG_COLONY} and c.ConstructionRating > 0 limit 1)`])
  const row = site(await forecastOf(modules, morale, 917), 'ruin', DIG_BODY)

  assert.deepEqual([valueOf(row.dig.perCycle), valueOf(row.dig.perYear), valueOf(row.dig.time)], ['unknown', 'unknown', 'unknown'], 'an element with no morale leaves the dig unknown')

  const period = await planted([`update FCT_Game set MinConstructionPeriod = null where GameID = ${G}`])
  const rows = await forecastOf(modules, period, 914)

  assert.deepEqual([valueOf(site(rows, 'ruin', RUIN_BODY).identify.cycle), valueOf(site(rows, 'construct', RUIN_BODY).activate.cycle)], ['unknown', 'unknown'], 'no construction period leaves the odds unknown')
  const dig = site(rows, 'ruin', RUIN_BODY).dig

  assert.deepEqual([dig.left.status, dig.time.status, dig.time.value, dig.time.inputs.hidden.length, dig.time.inputs.missing.length], ['unlearnt', 'unavailable', null, 1, 1], 'a missing cycle dominates hidden installations only for the dig')
})

// The ruins of one body as the map and the survey targets read them for `race`: the map's ruin entries of its system with their states, and the race's ruin targets and counts.
const elsewhereOf = async (modules, raw, race, body) => {
  const ids = { GameID: G, RaceID: race }
  const [{ system }] = await all(raw, `select SystemID as system from FCT_SystemBody where SystemBodyID = ${body}`)
  const features = await modules['map-features'].loadMapFeatures(adapter(raw), ids)
  const ruins = (features[String(system)] || { ruins: [] }).ruins.map((ruin) => ({ ...ruin, state: valueOf(modules['map-features'].ruinState(ruin)), left: modules['map-features'].ruinInstallations(ruin) }))
  const sites = await modules['specialist-deployments'].loadRuinSites(adapter(raw), ids)
  const { targets, states } = modules['specialist-deployments'].ruinTargets(sites)

  return { ruins, targets: targets.filter((target) => target.bodyId === body), states }
}

check('hidden-elsewhere', 'the map and the survey targets keep an unidentified ruin\'s count hidden', async (modules) => {
  const views = []

  for (const count of [0, 7]) {
    views.push(JSON.stringify(await elsewhereOf(modules, await planted(HIDDEN_COUNT(count)), 914, RUIN_BODY)))
  }

  const [first] = views.map((text) => JSON.parse(text))
  const unidentified = first.ruins.filter((ruin) => !ruin.known)

  assert.ok(unidentified.length > 0 && unidentified.every((ruin) => ruin.state === 'found' && ruin.factories === null) && first.targets.length > 0, 'race 914\'s unidentified ruin is found on the map and a target, with no count')
  assert.ok([...unidentified, ...first.targets].every(({ left }) => left?.status === 'unlearnt' && left.value === null && left.inputs.hidden.length === 1), 'the map and targets distinguish the hidden figure from missing data')
  assert.ok(views.every((text) => text === views[0]), 'and the map and the targets are the same at 0 and 7')

  const spent = await elsewhereOf(modules, await planted(NOTHING_LEFT), 917, DIG_BODY)

  assert.ok(spent.ruins.some((ruin) => ruin.known && ruin.state === 'used' && ruin.factories === 0 && ruin.left.status === 'confirmed' && ruin.left.value === 0), 'race 917\'s identified ruin with none left reads used on the map')
})

check('identified-missing', 'identification with no count does not establish exhaustion on the map or in the targets', (modules) => {
  const ruin = { known: true, factories: null }
  const map = modules['map-features']
  const result = map.ruinInstallations(ruin)
  const { states, targets } = modules['specialist-deployments'].ruinTargets([{ SystemBodyID: 1, Known: 1, Surveyed: 1, SystemKnown: 1, AbandonedFactories: null }])

  assert.deepEqual([result.status, result.value, map.ruinState(ruin).value, states.used, states.identified, targets.length], ['unavailable', null, 'identified', 0, 1, 0])
})

check('survey-game', 'a body survey for another game reveals no ruins in the selected game', async (modules) => {
  const raw = await planted([`update FCT_SystemBodySurveys set GameID = -1 where GameID = ${G} and RaceID = 914 and SystemBodyID = ${RUIN_BODY}`])
  const [moved] = await all(raw, `select count(*) as surveys from FCT_SystemBodySurveys where GameID = -1 and RaceID = 914 and SystemBodyID = ${RUIN_BODY}`)
  const [known] = await all(raw, `select count(*) as ruins from FCT_SystemBody b where b.GameID = ${G} and b.SystemID = (select SystemID from FCT_SystemBody where SystemBodyID = ${RUIN_BODY}) and b.RuinID > 0 and exists (select 1 from FCT_SystemBodySurveys s where s.GameID = b.GameID and s.RaceID = 914 and s.SystemBodyID = b.SystemBodyID)`)
  const { ruins, targets } = await elsewhereOf(modules, raw, 914, RUIN_BODY)

  assert.deepEqual([moved.surveys, ruins.length, targets.length], [1, known.ruins, 0])
})

// ---------- the faults ----------

const swap = (name, from, to) => (text) => plantedPatch(FILES[name], text, from, to)

// [name, module, from, to, the checks that must fail]
const FAULTS = [
  ['a roll at T counts', 'ruin-forecast', 'const above = equal(whole, exact) ? toNumber(whole) : toNumber(whole) + 1', 'const above = toNumber(whole) + 1', ['roll-boundaries', 'worked-examples']],
  ['an unidentified ruin shows a count', 'ruin-forecast', 'ruinInstallations({ known, factories: row.AbandonedFactories })', 'ruinInstallations({ known: true, factories: row.AbandonedFactories || 0 })', ['forecast-planted']],
  ['an unidentified ruin with a masked count is used on the map', 'map-features', "const value = !ruin.known ? 'found'", "const value = !ruin.known ? 'used'", ['hidden-elsewhere']],
  ['the map carries the hidden count of an unidentified ruin', 'map-features', 'factories: row.Known ? row.AbandonedFactories : null', 'factories: row.AbandonedFactories', ['hidden-elsewhere']],
  ['a survey target shows the hidden count of an unidentified ruin', 'specialist-deployments', 'left: ruinInstallations({ known: false })', 'left: row.AbandonedFactories', ['hidden-elsewhere']],
  ['T of 1 or less is not cut', 'ruin-forecast', '  if (!less(ONE, exact)) {\n    return 0\n  }\n\n', '', ['roll-boundaries']],
  ['T of 1 succeeds', 'ruin-forecast', '  if (!less(ONE, exact)) {\n    return 0\n  }\n\n  if (less(LIMIT, exact)) {\n    return 1\n  }\n\n  const whole = floor(exact)\n  const above = equal(whole, exact) ? toNumber(whole) : toNumber(whole) + 1', '  if (less(exact, ONE)) {\n    return 0\n  }\n\n  if (less(LIMIT, exact)) {\n    return 1\n  }\n\n  const whole = floor(exact)\n  const above = toNumber(whole) + 1', ['roll-boundaries']],
  ['the dig threshold is worked in floating point', 'ruin-forecast', 'const construction = multiply(multiply(fromDouble(units), fromDouble(rating)), fromDouble(production))\n\n  return multiply(multiply(multiply(multiply(fromDouble(morale), fromDouble(xeno)), FIVE_HUNDRED), fromDouble(years)), construction)', 'return morale * xeno * 500 * years * units * rating * production', ['worked-examples']],
  ['T is rounded first', 'ruin-forecast', 'const whole = floor(exact)', 'const whole = floor(fromDouble(Math.round(toNumber(exact))))', ['roll-boundaries']],
  ['T = 10,000 is certain', 'ruin-forecast', 'if (less(LIMIT, exact)) {', 'if (!less(exact, LIMIT)) {', ['roll-boundaries']],
  ['the dig ignores the Production bonus', 'ruin-forecast', 'const construction = multiply(multiply(fromDouble(units), fromDouble(rating)), fromDouble(production))', 'const construction = multiply(fromDouble(units), fromDouble(rating))', ['worked-examples', 'forecast-played']],
  ['identification counts the cycle in days', 'ruin-forecast', 'rating * years * 100 : null', 'rating * years * 365 * 100 : null', ['worked-examples', 'forecast-played']],
  ['two colonies add their chances', 'ruin-forecast', '1 - chances.reduce((fail, chance) => fail * (1 - chance), 1))', 'chances.reduce((total, chance) => total + chance, 0))', ['compounding', 'forecast-planted']],
  ['a year is the chance a cycle times the cycles', 'ruin-forecast', 'value: 1 - (1 - chance) ** (1 / cycleYears)', 'value: chance / cycleYears', ['compounding', 'forecast-played']],
  ['Do not recover is ignored', 'ruin-forecast', 'if (Number(row.DoNotRecover) !== 0) {\n      return\n    }', 'if (false) {\n      return\n    }', ['forecast-planted']],
  ['No ruin recovery is ignored', 'ruin-forecast', 'const counted = colonies.filter((colony) => colony.recovers !== false)', 'const counted = colonies', ['forecast-planted']],
  ['the dig time uses installations a cycle', 'ruin-forecast', 'left.value / perYear', 'left.value / (perYear * cycleYears)', ['forecast-played']],
  ['an unidentified ruin draws a dig', 'ruin-forecast', 'const parts = { left }', 'const parts = isUnlearnt(left) ? { left: unavailable({ rule: rate }) } : { left }', ['forecast-played']],
  ['a ruin with none left shows a dig', 'ruin-forecast', "if (state === 'used') {", "if (state === 'never') {", ['forecast-planted']],
  ['an unknown morale counts as 0', 'ruin-forecast', 'unknown = unknown || chance === null', 'unknown = unknown || false', ['forecast-unknown']],
  ['identification sums one colony only', 'ruin-forecast', 'const rating = sum(colonies.map((colony) => colony.xeno))', 'const rating = colonies.length ? colonies[0].xeno : 0', ['forecast-planted']],
]

const main = async () => {
  const names = new Set(CHECKS.map(({ id }) => id))
  let checks = 0
  let failures = 0
  const report = (name, ok, detail = '') => {
    checks += 1
    failures += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${String(detail).split('\n').slice(0, 4).join(' | ')}` : ''}`)
  }
  const play = async (modules) => runChecks(CHECKS, Object.fromEntries(Object.entries(modules).map(([name, mod]) => [name, subjectModule(mod)])))

  try {
    if (!ONLY) {
      const head = await play(await load())

      head.forEach((result) => report(`${result.id}: ${result.name}`, result.ok, result.detail))
    }

    if (mutating()) {
      FAULTS.forEach(([label, , , , fails]) => fails.forEach((name) => {
        if (!names.has(name)) {
          throw new Error(`${label}: no check named ${name}`)
        }
      }))

      for (const [label, module, from, to, fails] of FAULTS.filter(([label]) => !ONLY || label.includes(ONLY))) {
        const failed = judged(await play(await load({ [module]: swap(module, from, to) })), label)

        report(`fault caught: ${label}`, caughtBy(failed, fails, { name: label }), `failed: ${failed.map((result) => result.id).join(', ') || 'none'}`)
      }
    }
  } finally {
    for (const pending of kept.values()) {
      await pending.then((raw) => new Promise((resolve) => raw.close(resolve)), () => null)
    }

    folders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }))
  }

  console.log(`${checks - failures} of ${checks} checks passed`)
  process.exitCode = failures ? 1 : 0
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
