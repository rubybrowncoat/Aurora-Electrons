/*
  Checks the xenoarchaeology research ledger of the Survey Progress page (src/renderer/utilities/xenoarchaeology.js over the colonies' xenoarchaeology teams of src/renderer/utilities/specialist-deployments.js `colonyXenoTeams`, and the commander multipliers of src/renderer/utilities/survey.js), in process.

  node scripts/check-xenoarchaeology.js [--no-mutations] [--fault=<text>]

  Expected values come from figures worked out by hand and from SQL and arithmetic written here (the colonies' ratings from scripts/lib/xeno-oracle.js), never from the modules. The played save of scripts/lib/fixtures.js `PLAYED_D2_2` (game 161) holds the real rows on races other than 909: race 915 colony 52500 and race 919 colony 52535 study an active construct with xenoarchaeology formations, race 917 colony 52524 holds artifacts and formations and no construct, race 910 colony 52448 stands on an exhausted ruin that keeps a reserve. Race 909 holds none of them, so copies of the save plant them (owner decision Q7).
  - study-worked: hand-worked colonies give the construct's research points a year, the whole-number threshold (worked in the game's decimal type), the share left for the artifacts, the artifacts studied a year (capped at those held) and the technology cost cap, for every case of construct (none, active, not active, state not stored), priority and artifacts held;
  - study-unknown: a rating, research rate, speed, radiation, bonus, priority or ruin level the save does not give leaves the figures resting on it unknown, never 0;
  - ledger-played: on the played save, each listed colony of races 915, 919 and 917 has the rating, the construct research a year, the threshold and the artifact study a year that SQL and the game's rules give, and the colony of race 910 on an exhausted ruin is listed for the artifacts it holds with no mark or figure of the hidden reserve and no tech cost cap;
  - ledger-planted: on copies with race 909 rows planted, a commanded formation's Xenoarchaeology bonus counts, an active construct leaves part of the formations' time to the artifacts above the threshold, priority off studies only the artifacts, an inactive construct leaves none, the ledger is the same whether an exhausted ruin keeps a hidden reserve or none, and the tech cost cap shows only at a ruin the race has surveyed;
  - ledger-missing: a save without the construct priority column has no ledger and names the column, and a formation whose equipment is not in the catalogue leaves its colony's figures unknown.

  Each planted fault (a copy of a module, loaded in place of it) must fail the checks it names by an assertion. Prints `N of N checks passed`; a failed check sets exit code 1, a defect of the harness 2.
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
const FILES = { xenoarchaeology: 'src/renderer/utilities/xenoarchaeology.js', 'specialist-deployments': 'src/renderer/utilities/specialist-deployments.js', survey: 'src/renderer/utilities/survey.js' }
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

// A copy of the save with `statements` run on it (each a statement or a function of the open copy), one copy for each list, which the checks only read.
const planted = (statements) => {
  const key = JSON.stringify(statements.map(String))

  if (!kept.has(key)) {
    kept.set(key, (async () => {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-xenoarchaeology-'))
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

  return loadUtilities(['xenoarchaeology', 'specialist-deployments', 'survey', 'ground-formations'], { stubs: STUBS, sources })
}

const near = (a, b) => a !== null && b !== null && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b))
const valueOf = (result) => (result === null ? null : result.status === 'unavailable' ? 'unknown' : result.value)

// ---------- the oracles ----------

// The research factor and the threshold as the rules state them, worked here: research / 200 × max(0, 1 - radiation / 10,000) × speed / 100, and the whole part of (bonus - 1) × research × 20 × that radiation factor × speed / 100 with the decimals rounded off at 9 places first (the game works the threshold in an exact decimal type, so 0.9 × 4,000 × 0.2 is 720 and not 719.99…).
const factorOracle = (research, radiation, speed) => research / 200 * Math.max(0, 1 - radiation / 10000) * (speed / 100)
const thresholdOracle = (bonus, research, radiation, speed) => Math.floor(Number(((bonus - 1) * research * 20 * Math.max(0, 1 - radiation / 10000) * speed / 100).toFixed(9)))

// The colonies' research as the rules give it from SQL: { [pop]: { rating, annual, threshold, share, artifactRate } } for the colonies named.
const researchOracle = async (raw, race, pops) => {
  const ratings = await xenoRatings(raw, G, race)
  const rows = await all(raw, `select p.PopulationID as pop, p.AlienArtifacts as artifacts, p.ConstructPriority as priority, b.RadiationLevel as radiation, r.Research as research, g.ResearchSpeed as speed, c.Active as active, c.ResearchBonus as bonus from FCT_Population p join FCT_SystemBody b on b.SystemBodyID = p.SystemBodyID join FCT_Race r on r.RaceID = p.RaceID and r.GameID = p.GameID join FCT_Game g on g.GameID = p.GameID left join FCT_AncientConstruct c on c.SystemBodyID = p.SystemBodyID and c.GameID = p.GameID where p.GameID = ${G} and p.PopulationID in (${pops.join(', ')})`)

  return Object.fromEntries(rows.map((row) => {
    const rating = ratings.get(row.pop) || 0
    const factor = factorOracle(row.research, row.radiation, row.speed)
    const construct = row.active !== null
    const part = construct && (row.priority === 1 || row.artifacts === 0 || row.active === 0)
    const annual = construct && row.active === 1 ? (part ? rating * factor : 0) : null
    const threshold = construct ? thresholdOracle(row.bonus, row.research, row.radiation, row.speed) : null
    const share = !construct ? 1 : row.active === 0 ? 0 : !part ? 1 : annual <= threshold ? 0 : 1 - threshold / annual

    return [row.pop, { rating, annual, threshold, share, artifactRate: row.artifacts > 0 ? Math.min(row.artifacts, rating * share * 2 * factor) : null }]
  }))
}

// The module's rows for a race on an open save: the formations, the Xenoarchaeology commanders and the colonies read through the modules.
const ledgerOf = async (modules, raw, race) => {
  const ids = { GameID: G, RaceID: race }
  const model = await modules['ground-formations'].loadGroundFormations(adapter(raw), ids)
  const command = await modules.survey.loadGroundCommand(adapter(raw), ids, modules.xenoarchaeology.XENOARCHAEOLOGY_BONUS)
  const colonies = await modules.xenoarchaeology.loadXenoColonies(adapter(raw), ids)
  const teams = modules['specialist-deployments'].colonyXenoTeams(model, modules.survey.groundCommandMultipliers(command.rows))

  return { colonies, rows: colonies.supported ? modules.xenoarchaeology.xenoLedgerRows(colonies.rows, teams) : null }
}

const compared = (rows, truth) => Object.entries(truth).flatMap(([pop, expected]) => {
  const row = rows.find((entry) => entry.id === Number(pop))
  const got = row && { rating: row.rating, annual: valueOf(row.constructRate), threshold: valueOf(row.threshold), share: valueOf(row.share), artifactRate: valueOf(row.artifactRate) }
  const same = got && Object.keys(expected).every((key) => (expected[key] === null ? got[key] === null : near(got[key], expected[key])))

  return same ? [] : [[pop, got, expected]]
})

// ---------- the plants on race 909 ----------

// A row of `table` copied with `overrides`: the columns are read from the table, so the copy holds every column the save has.
const cloneRow = (table, where, overrides) => async (raw) => {
  const [row] = await all(raw, `select * from ${table} where ${where} limit 1`)

  if (!row) {
    throw new Error(`no row of ${table} where ${where} to copy`)
  }

  const merged = { ...row, ...overrides }
  const columns = Object.keys(merged)

  await new Promise((resolve, reject) => raw.run(`insert into ${table} (${columns.join(', ')}) values (${columns.map(() => '?').join(', ')})`, columns.map((column) => merged[column]), (error) => (error ? reject(error) : resolve())))
}

const PLANT_FORMATION = 990001
const PLANT_COMMANDER = 9900001
// The capital of race 909 in the played save and its body, and the classes the plant uses: the xenoarchaeology class of colony 52500 and the headquarters class of capacity 50,000 there.
const XENO_CLASS = 27376
const HQ_FORMATION = 21823

const plantBase = (raw) => all(raw, `select p.PopulationID as pop, p.SystemBodyID as body from FCT_Population p where p.GameID = ${G} and p.RaceID = ${PLAYER} order by p.Population desc limit 1`).then(([row]) => row)

// A commanded formation of race 909 at its capital with `units` xenoarchaeology units (218 t each) and one headquarters element of capacity 50,000 t that commands them, an active construct on the capital's body whose bonus of 1.05 sets a threshold of 40 RP a year that the formation's 48 exceeds, and `artifacts` held with the priority `priority`.
// The first statement names the options, so that each plant has a copy of its own (the copies are kept by the text of their statements).
const PLANT = ({ units = 200, artifacts = 50000, priority = 1, active = 1, bonus = 1.2, component = null } = {}) => [
  `select 1 -- plant ${JSON.stringify({ units, artifacts, priority, active, bonus, component })}`,
  async (raw) => {
    const { pop, body } = await plantBase(raw)
    const [hq] = await all(raw, `select e.ClassID as id from FCT_GroundUnitFormationElement e join FCT_GroundUnitClass c on c.GroundUnitClassID = e.ClassID where e.FormationID = ${HQ_FORMATION} order by c.HQCapacity desc limit 1`)

    await cloneRow('FCT_GroundUnitFormation', 'FormationID = 21855', { FormationID: PLANT_FORMATION, RaceID: PLAYER, PopulationID: pop, ParentFormationID: 0, ShipID: 0, Name: 'Planted Xenoarchaeology' })(raw)
    await cloneRow('FCT_GroundUnitFormationElement', `FormationID = 21855 and ClassID = ${XENO_CLASS}`, { ElementID: PLANT_FORMATION, FormationID: PLANT_FORMATION, Units: units })(raw)
    await cloneRow('FCT_GroundUnitFormationElement', `FormationID = ${HQ_FORMATION} and ClassID = ${hq.id}`, { ElementID: PLANT_FORMATION + 1, FormationID: PLANT_FORMATION, Units: 1 })(raw)
    await cloneRow('FCT_Commander', 'CommandID = 21855 and CommandType = 5', { CommanderID: PLANT_COMMANDER, CommandID: PLANT_FORMATION, RaceID: PLAYER })(raw)
    await run(raw, `insert into FCT_CommanderBonuses (CommanderID, BonusID, BonusValue) values (${PLANT_COMMANDER}, 16, ${bonus})`)

    if (component !== null) {
      await cloneRow('FCT_GroundUnitClass', `GroundUnitClassID = ${XENO_CLASS}`, { GroundUnitClassID: 990009, ComponentA: component })(raw)
      await run(raw, `update FCT_GroundUnitFormationElement set ClassID = 990009 where ElementID = ${PLANT_FORMATION}`)
    }

    await run(raw, `insert into FCT_AncientConstruct (AncientConstructID, GameID, SystemBodyID, AncientConstructTypeID, ResearchField, ResearchBonus, Active) values (9901, ${G}, ${body}, 0, 1, 1.05, ${active})`)
    await run(raw, `update FCT_Population set AlienArtifacts = ${artifacts}, ConstructPriority = ${priority} where PopulationID = ${pop}`)
  },
]

// The second colony of race 909 (it holds no artifacts, accrues nothing and stands on no construct) on a body whose ruin is exhausted and keeps a hidden reserve of `reserve` artifacts.
const RESERVE = 1234
const PLANT_RESERVE = (reserve) => [
  `select 1 -- reserve ${reserve}`,
  async (raw) => {
    const [row] = await all(raw, `select PopulationID as pop, SystemBodyID as body from FCT_Population where GameID = ${G} and RaceID = ${PLAYER} order by Population desc limit 1 offset 1`)

    await run(raw, `update FCT_SystemBody set RuinID = 0, ArtifactReserve = ${reserve} where SystemBodyID = ${row.body}`)
  },
]
const reserveColony = (raw) => all(raw, `select PopulationID as pop from FCT_Population where GameID = ${G} and RaceID = ${PLAYER} order by Population desc limit 1 offset 1`).then(([row]) => row.pop)

// A ruin of level 2 on race 909's capital body, the body surveyed by race 909 or, with `surveyed` false, its survey removed.
const PLANT_RUIN = (surveyed) => [
  `select 1 -- ruin ${surveyed}`,
  async (raw) => {
    const { body } = await plantBase(raw)

    await run(raw, `update FCT_SystemBody set RuinID = 1, RuinLevel = 2 where SystemBodyID = ${body}`)
    await run(raw, `delete from FCT_SystemBodySurveys where SystemBodyID = ${body} and RaceID = ${PLAYER}`)

    if (surveyed) {
      await run(raw, `insert into FCT_SystemBodySurveys (GameID, RaceID, SystemBodyID) values (${G}, ${PLAYER}, ${body})`)
    }
  },
]

// ---------- the checks ----------

const CHECKS = []
const check = (id, name, body) => CHECKS.push({ id, name, run: body })

// [name, colony, expected figures]: research 200, speed 20 and no radiation unless given.
const WORKED = [
  ['the played construct of 52500: rating 140 on bonus 1.9 accrues 28 RP a year, below its threshold of 720, and leaves nothing for the artifacts', { rating: 140, artifacts: 0, priority: 0, construct: { active: true, bonus: 1.9 } }, { constructRate: 28, threshold: 720, share: 0, artifactRate: null }],
  ['a rating of 4,000 on bonus 1.25 at speed 100 accrues 4,000 a year over a threshold of 1,000, leaving three quarters for 10,000 artifacts studied at 6,000 a year for 1.67 years', { rating: 4000, artifacts: 10000, priority: 1, construct: { active: true, bonus: 1.25 }, speed: 100 }, { constructRate: 4000, threshold: 1000, share: 0.75, artifactRate: 6000, studyTime: 10000 / 6000 }],
  ['a threshold with a fraction is cut to its whole part: bonus 1.7 at research 125 and speed 33 gives 577', { rating: 10, artifacts: 0, priority: 0, construct: { active: true, bonus: 1.7 }, research: 125, speed: 33 }, { threshold: 577 }],
  ['radiation 2,500 takes a quarter off: the threshold of bonus 1.9 falls to 540 and rating 100 accrues 15 a year', { rating: 100, artifacts: 0, priority: 0, construct: { active: true, bonus: 1.9 }, radiation: 2500 }, { constructRate: 15, threshold: 540, share: 0 }],
  ['radiation above 10,000 stops the research, never below 0', { rating: 100, artifacts: 50, priority: 1, construct: { active: true, bonus: 1.9 }, radiation: 12000 }, { constructRate: 0, threshold: 0, share: 0, artifactRate: 0 }],
  ['priority off with artifacts held on an active construct studies only the artifacts: 100 × 2 × 0.2 = 40 a year', { rating: 100, artifacts: 500, priority: 0, construct: { active: true, bonus: 1.9 } }, { constructRate: 0, share: 1, artifactRate: 40, studyTime: 12.5 }],
  ['priority on with artifacts held on an active construct takes part: 28 a year below 720 leaves nothing for the artifacts', { rating: 140, artifacts: 500, priority: 1, construct: { active: true, bonus: 1.9 } }, { constructRate: 28, share: 0, artifactRate: 0 }],
  ['an inactive construct takes all the formations\' time for its activation and yields no research', { rating: 100, artifacts: 500, priority: 0, construct: { active: false, bonus: 1.9 } }, { constructRate: null, share: 0, artifactRate: 0 }],
  ['no construct leaves all the time for the artifacts', { rating: 120, artifacts: 10000, priority: 0, construct: null }, { constructRate: null, threshold: null, share: 1, artifactRate: 48 }],
  ['a year never studies more artifacts than are held', { rating: 1000, artifacts: 30, priority: 0, construct: null }, { artifactRate: 30 }],
  ['no artifacts held shows no artifact study', { rating: 120, artifacts: 0, priority: 0, construct: null }, { artifactRate: null, studyTime: null }],
  ['ruin level 2 caps a technology at 8,000 RP and level 0 at 2,000', { rating: 1, artifacts: 1, priority: 0, construct: null, ruinLevel: 2 }, { techCap: 8000 }],
  ['level 0 caps it at 2,000', { rating: 1, artifacts: 1, priority: 0, construct: null, ruinLevel: 0 }, { techCap: 2000 }],
]

const studyOf = (modules, colony) => modules.xenoarchaeology.colonyStudy({ research: 200, radiation: 0, speed: 20, ruinLevel: 1, ...colony })

check('study-worked', 'hand-worked colonies give the construct research, threshold, share, artifact study and tech cap of the rules', async (modules) => {
  const wrong = []

  for (const [name, colony, expected] of WORKED) {
    const study = studyOf(modules, colony)
    const got = Object.fromEntries(Object.keys(expected).map((key) => [key, valueOf(study[key])]))

    if (!Object.keys(expected).every((key) => (expected[key] === null ? got[key] === null : near(got[key], expected[key])))) {
      wrong.push([name, got, expected])
    }
  }

  assert.deepEqual(wrong.slice(0, 2), [], 'every worked colony has its figures')
})

check('study-unknown', 'an input the save does not give leaves the figures resting on it unknown', async (modules) => {
  const base = { rating: 100, artifacts: 500, priority: 1, construct: { active: true, bonus: 1.9 } }
  const figures = (colony) => {
    const study = studyOf(modules, colony)

    return [valueOf(study.constructRate), valueOf(study.threshold), valueOf(study.share), valueOf(study.artifactRate)]
  }

  assert.deepEqual(figures({ ...base, rating: null }), ['unknown', 720, 'unknown', 'unknown'], 'an unknown rating leaves the research and the share unknown and keeps the threshold')
  assert.deepEqual(figures({ ...base, speed: null }), ['unknown', 'unknown', 'unknown', 'unknown'], 'an unknown research speed leaves all four unknown')
  assert.deepEqual(figures({ ...base, research: null }), ['unknown', 'unknown', 'unknown', 'unknown'], 'and so does an unknown research rate')
  assert.deepEqual(figures({ ...base, radiation: null }), ['unknown', 'unknown', 'unknown', 'unknown'], 'and an unknown radiation')
  assert.deepEqual(figures({ ...base, construct: { active: true, bonus: null } }), [20, 'unknown', 'unknown', 'unknown'], 'an unknown bonus leaves the threshold and the share unknown and keeps the research')
  assert.deepEqual(figures({ ...base, priority: null, artifacts: 500 }), ['unknown', 720, 'unknown', 'unknown'], 'an unknown priority with artifacts held on an active construct leaves the participation unknown')
  assert.deepEqual(figures({ ...base, priority: null, artifacts: 0 }).slice(0, 3), [20, 720, 0], 'with no artifacts held the colony takes part whatever its priority')
  assert.deepEqual(figures({ ...base, construct: { active: null, bonus: 1.9 } }).slice(0, 3), ['unknown', 720, 'unknown'], 'a construct with no stored state leaves the research and the share unknown')
  assert.equal(valueOf(studyOf(modules, { ...base, ruinLevel: null }).techCap), 'unknown', 'an unknown ruin level leaves the tech cap unknown')
  assert.equal(valueOf(studyOf(modules, { ...base, artifacts: null }).artifactRate), 'unknown', 'unknown artifacts leave the study unknown')
})

check('ledger-played', 'the played save\'s colonies have the figures SQL and the rules give, and an exhausted ruin\'s reserve is no figure', async (modules) => {
  const raw = await open(SAVE)

  try {
    for (const [race, pops] of [[915, [52500]], [919, [52535]], [917, [52524]]]) {
      const { rows } = await ledgerOf(modules, raw, race)
      const truth = await researchOracle(raw, race, pops)

      assert.deepEqual(compared(rows, truth), [], `race ${race}: each colony has the rating and research SQL gives`)
    }

    const truth = await researchOracle(raw, 915, [52500])

    assert.ok(near(truth[52500].rating, 140) && near(truth[52500].annual, 28) && truth[52500].threshold === 720, 'the oracle reproduces the specimen of 52500: rating 140, 28 RP a year against 720')

    const { rows } = await ledgerOf(modules, raw, 910)
    const exhausted = rows.find((row) => row.id === 52448)
    const [reserve] = await all(raw, 'select ArtifactReserve as reserve, RuinID as ruin from FCT_SystemBody where SystemBodyID = (select SystemBodyID from FCT_Population where PopulationID = 52448)')

    assert.ok(reserve.reserve > 0 && reserve.ruin === 0, 'the save keeps a hidden reserve on the exhausted ruin of 52448')
    assert.ok(exhausted && !('exhausted' in exhausted) && !JSON.stringify(exhausted).includes(String(reserve.reserve)), 'the colony is listed for the artifacts it holds, with no mark or figure of the reserve')
    assert.equal(exhausted.techCap, null, 'and, with no ruin left on its body, no tech cost cap')
  } finally {
    raw.close()
  }
})

check('ledger-planted', 'planted race 909 rows: the commander\'s bonus counts, the threshold splits the time, priority and activity decide', async (modules) => {
  const cases = [
    ['priority on, active, over the threshold', PLANT()],
    ['priority off with artifacts', PLANT({ priority: 0 })],
    ['inactive construct', PLANT({ active: 0 })],
    ['few artifacts', PLANT({ artifacts: 5 })],
  ]

  for (const [name, statements] of cases) {
    const raw = await planted(statements)
    const { pop } = await plantBase(raw)
    const { rows } = await ledgerOf(modules, raw, PLAYER)
    const truth = await researchOracle(raw, PLAYER, [pop])

    assert.deepEqual(compared(rows, truth), [], `${name}: the colony has the figures SQL and the rules give`)
  }

  const raw = await planted(PLANT())
  const { pop } = await plantBase(raw)
  const truth = await researchOracle(raw, PLAYER, [pop])

  assert.ok(near(truth[pop].rating, 240) && truth[pop].share > 0 && truth[pop].share < 1, 'the plant is commanded within capacity (rating 200 × 1.2) and splits the time')

  const hidden = []

  for (const reserve of [RESERVE, 0]) {
    const raw = await planted([...PLANT(), ...PLANT_RESERVE(reserve)])

    hidden.push({ rows: JSON.stringify((await ledgerOf(modules, raw, PLAYER)).rows), pop: await reserveColony(raw) })
  }

  assert.equal(hidden[0].rows, hidden[1].rows, 'the ledger is the same whether the exhausted ruin keeps a hidden reserve or none')
  assert.ok(!JSON.parse(hidden[0].rows).some((row) => row.id === hidden[0].pop), 'and the colony on it, holding nothing, is not listed')

  const caps = []

  for (const statements of [PLANT(), [...PLANT(), ...PLANT_RUIN(true)], [...PLANT(), ...PLANT_RUIN(false)]]) {
    const raw = await planted(statements)
    const { pop } = await plantBase(raw)
    const row = (await ledgerOf(modules, raw, PLAYER)).rows.find((entry) => entry.id === pop)

    caps.push(row.techCap === null ? null : valueOf(row.techCap))
  }

  assert.deepEqual(caps, [null, 8000, null], 'the tech cost cap shows only where the race knows a ruin on the body: none without a ruin, 8,000 RP at a surveyed ruin of level 2, none at a ruin the race has not surveyed')
})

check('ledger-missing', 'a missing column or an unknown rating leaves the ledger or its figures unknown', async (modules) => {
  const dropped = await planted(['alter table FCT_Population drop column ConstructPriority'])
  const { colonies } = await ledgerOf(modules, dropped, 915)

  assert.equal(colonies.supported, false, 'a save without the construct priority column has no ledger')
  assert.ok(colonies.missing.some((field) => /ConstructPriority|construct priority/i.test(field)), 'and names the column')

  const unknown = await planted(PLANT({ component: 99999 }))
  const { pop } = await plantBase(unknown)
  const { rows } = await ledgerOf(modules, unknown, PLAYER)
  const row = rows.find((entry) => entry.id === pop)

  assert.deepEqual([row.rating, valueOf(row.constructRate), valueOf(row.share), valueOf(row.artifactRate)], [null, 'unknown', 'unknown', 'unknown'], 'a formation whose equipment is not in the catalogue leaves the colony\'s figures unknown, never 0')
})

// ---------- the faults ----------

// A fault replaces `from` by `to`, or each string of a `from` array by the string of `to` at its place.
const swap = (name, from, to) => (text) => [].concat(from).reduce((source, find, index) => plantedPatch(FILES[name], source, find, [].concat(to)[index]), text)

// [name, module, from, to, the checks that must fail]
/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  ['the threshold is worked in floating point', 'xenoarchaeology', 'return Math.max(0, toNumber(floor(product)))', 'return Math.trunc((bonus - 1) * (research * 20) * radiationFactor(radiation) * (speed / 100))', ['study-worked', 'ledger-played']],
  ['the threshold keeps its fraction', 'xenoarchaeology', 'return Math.max(0, toNumber(floor(product)))', 'return Math.max(0, toNumber(product))', ['study-worked']],
  ['the share is the threshold over the output', 'xenoarchaeology', 'value: annual <= cap ? 0 : 1 - cap / annual', 'value: annual <= cap ? 0 : cap / annual', ['study-worked', 'ledger-planted']],
  ['a colony with no artifacts needs its priority to take part', 'xenoarchaeology', 'if (priority === 1 || artifacts === 0 || active === false) {', 'if (priority === 1 || active === false) {', ['study-worked', 'ledger-played']],
  ['priority off still studies the construct', 'xenoarchaeology', 'constructRate = ofRule({ rule: \'xeno.constructRate\', value: 0, inputs', 'constructRate = ofRule({ rule: \'xeno.constructRate\', value: rating * factor, inputs', ['study-worked', 'ledger-planted']],
  ['an inactive construct leaves all the time for the artifacts', 'xenoarchaeology', 'share = ofRule({ rule: \'xeno.artifactShare\', value: 0, inputs: { present: [\'the construct is not active\'] }', 'share = ofRule({ rule: \'xeno.artifactShare\', value: 1, inputs: { present: [\'the construct is not active\'] }', ['study-worked', 'ledger-planted']],
  ['artifact study is one point a rating', 'xenoarchaeology', 'export const ARTIFACT_RATE = 2', 'export const ARTIFACT_RATE = 1', ['study-worked', 'ledger-played']],
  ['artifact study is not capped at the artifacts held', 'xenoarchaeology', 'value: Math.min(rate, artifacts)', 'value: rate', ['study-worked', 'ledger-planted']],
  ['radiation is not clamped at 0', 'xenoarchaeology', '? Math.max(0, 1 - level / RADIATION_LIMIT)', '? 1 - level / RADIATION_LIMIT', ['study-worked']],
  ['the research rate counts over 100', 'xenoarchaeology', 'research / 200 * factor * (speed / 100)', 'research / 100 * factor * (speed / 100)', ['study-worked', 'ledger-played']],
  ['the tech cap is one level low', 'xenoarchaeology', 'Math.trunc(2 ** (level + 1)) * 1000', 'Math.trunc(2 ** level) * 1000', ['study-worked']],
  ['an unknown rating counts as 0', 'xenoarchaeology', 'const ratingMissing = rating === null ? [\'the xenoarchaeology rating of a formation or the multiplier of its commander\'] : []', 'const ratingMissing = []', ['study-unknown', 'ledger-missing']],
  ['an unknown formation rating is skipped', 'specialist-deployments', 'team.unknown.push(node.id)\n      team.rating = null', 'team.unknown.push(node.id)', ['ledger-missing']],
  ['the commander\'s Xenoarchaeology multiplier is ignored', 'specialist-deployments', 'const rating = Number.isFinite(multiplier) ? node.xeno.value * multiplier : null', 'const rating = Number.isFinite(multiplier) ? node.xeno.value : null', ['ledger-planted']],
  ['the commanders are read with their Survey bonus', 'survey', 'FCT_CommanderBonuses.BonusID = ${bonus}', 'FCT_CommanderBonuses.BonusID = ${SURVEY_BONUS}', ['ledger-planted']],
  ['a colony is listed for a hidden reserve', 'xenoarchaeology', [
    'end as Surveyed, ',
    'or FCT_AncientConstruct.SystemBodyID is not null or FCT_Population.PopulationID in',
    'accruedConstruct > 0 || construct)) {',
  ], [
    'end as Surveyed, FCT_SystemBody.ArtifactReserve as Reserve, ',
    'or FCT_AncientConstruct.SystemBodyID is not null or FCT_SystemBody.ArtifactReserve > 0 or FCT_Population.PopulationID in',
    'accruedConstruct > 0 || construct || row.Reserve > 0)) {',
  ], ['ledger-planted']],
  ['the tech cap shows without a known ruin', 'xenoarchaeology', 'techCap: ruinKnown ? study.techCap : null', 'techCap: study.techCap', ['ledger-played', 'ledger-planted']],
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
