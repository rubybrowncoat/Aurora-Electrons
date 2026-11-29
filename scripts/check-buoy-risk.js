/*
  Checks the race's buoys in other races' territory (src/renderer/utilities/buoy-risk.js, AE-303-04), the coverage of jump points by buoys on a played save, and the Aether Gate monitoring coverage (src/renderer/utilities/aether-monitoring.js, AE-303-02) against SQL written here, in process.

  node scripts/check-buoy-risk.js [--no-mutations]

  The played save of scripts/lib/fixtures.js `PLAYED_D2_1` (game 161, race 909; 71 stationary salvos of the race, three systems another race controls) is read as it is and in copies with planted rows, in a folder of its own. Each oracle is a statement of SQL here, never the module.
  - coverage: every charted jump point of the race has the count of its own salvos of a speed-0 design in its system within 1,000 km on each axis, and a salvo 999 km off on both axes covers a planted point while one 1,000 km off does not;
  - risk-list: the buoys listed are those of the race in a system the race's record names as controlled by another race, that race's standing and valuation of the system permitting; a buoy in the race's own systems, in a system nobody controls or of a moving design is never listed;
  - risk-conditions: for each status of the controlling race toward the race, with its valuation of the system and a fixed relationship, relations and fire are as the planted rows say (the matrix of the evidence), unknown where the record is lacking;
  - risk-weight: the salvos' presence is the sum of size times missiles times 2.5 raised to 1,000, a least figure where a missile count is not saved;
  - aether-coverage: each known system is covered, uncovered or without a colony as the stations of the race's colonies say, and the station's cost is its installation row;
  - aether-techs: the two techs are researched, partial with the points put in, or none, from the race's saved research.

  Each planted fault (a copy of a module, loaded in place of it) must fail the checks it names by a value. Prints `N of N checks passed`; a failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')
const { PLAYED_D2_1 } = require('./lib/fixtures')
const { mutating } = require('./lib/no-mutations')
const { plantedPatch } = require('./lib/mutant-source')

const root = path.resolve(__dirname, '..')
const SAVE = path.join(root, PLAYED_D2_1.file)
const G = PLAYED_D2_1.gameId
const R = PLAYED_D2_1.raceId
const FILES = { 'buoy-risk': 'src/renderer/utilities/buoy-risk.js', 'aether-monitoring': 'src/renderer/utilities/aether-monitoring.js', 'jump-infrastructure': 'src/renderer/utilities/jump-infrastructure.js' }

const open = (file, mode = sqlite3.OPEN_READONLY) => new Promise((resolve, reject) => {
  const raw = new sqlite3.Database(file, mode, (error) => (error ? reject(error) : resolve(raw)))
})
const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))
const run = (raw, sql) => new Promise((resolve, reject) => raw.run(sql, (error) => (error ? reject(error) : resolve())))
const adapter = (raw) => ({ query: async (sql) => [await all(raw, sql)] })
const folders = []
const kept = new Map()

// A copy of the save with `statements` run on it, opened for reading; one copy for each list of statements, which a check only reads.
const planted = async (statements) => {
  const key = JSON.stringify(statements)

  if (!kept.has(key)) {
    kept.set(key, plant(statements))
  }

  return kept.get(key)
}

const plant = async (statements) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-buoy-risk-'))
  const file = path.join(folder, 'save.db')

  folders.push(folder)
  fs.copyFileSync(SAVE, file)

  const raw = await open(file, sqlite3.OPEN_READWRITE)

  for (const statement of statements) {
    await run(raw, statement)
  }

  return raw
}

const closeAll = async () => {
  for (const pending of kept.values()) {
    await pending.then((raw) => new Promise((resolve) => raw.close(resolve)))
  }

  kept.clear()
}

const load = async (changes = {}) => {
  const sources = {}

  for (const [name, change] of Object.entries(changes)) {
    sources[name] = change(fs.readFileSync(path.join(root, FILES[name]), 'utf8'))
  }

  return loadUtilities(['buoy-risk', 'aether-monitoring', 'jump-infrastructure', 'jump-graph'], { sources })
}

const valueOf = (result) => (result.status === 'unavailable' ? 'unknown' : result.value)

// ---------- the oracles, in SQL ----------

// The charted jump points of the race in systems it knows, with the number of its salvos of a speed-0 design in the box of 1,000 km.
const coverageOracle = (raw) => all(raw, `select p.WarpPointID as id, (select count(distinct m.MissileSalvoID) from FCT_MissileSalvo m inner join FCT_MissileType t on t.GameID = m.GameID and t.MissileID = m.MissileID where m.GameID = ${G} and m.RaceID = ${R} and t.Speed = 0 and m.SystemID = p.SystemID and abs(m.Xcor - p.Xcor) < 1000 and abs(m.Ycor - p.Ycor) < 1000) as buoys
from FCT_JumpPoint p inner join FCT_RaceJumpPointSurvey s on s.GameID = p.GameID and s.WarpPointID = p.WarpPointID and s.RaceID = ${R}
where p.GameID = ${G} and s.Charted = 1 and p.SystemID in (select SystemID from FCT_RaceSysSurvey where GameID = ${G} and RaceID = ${R})`)

// The buoys the race has in systems another race controls, with that race's standing toward the race, whether the relationship is fixed and its valuation of the system, and the two answers the rules give from them.
const riskOracle = async (raw) => {
  const rows = await all(raw, `select m.MissileSalvoID as id, m.SystemID as system, c.ControlRaceID as controller, theirs.ContactStatus as status, theirs.FixedRelationship as fixed, v.SystemValue as value, m.MissileNum as missiles, t.Size as size
from FCT_MissileSalvo m
inner join FCT_MissileType t on t.GameID = m.GameID and t.MissileID = m.MissileID and t.Speed = 0
inner join FCT_RaceSysSurvey c on c.GameID = m.GameID and c.RaceID = m.RaceID and c.SystemID = m.SystemID and c.ControlRaceID > 0 and c.ControlRaceID <> m.RaceID
left join FCT_AlienRace theirs on theirs.GameID = m.GameID and theirs.ViewRaceID = c.ControlRaceID and theirs.AlienRaceID = m.RaceID
left join FCT_RaceSysSurvey v on v.GameID = m.GameID and v.RaceID = c.ControlRaceID and v.SystemID = m.SystemID
where m.GameID = ${G} and m.RaceID = ${R} order by m.SystemID, m.MissileSalvoID`)

  return rows.map((row) => {
    const known = row.status !== null
    const valued = row.value !== null
    let relations = 'unknown'
    let fire = 'unknown'

    if (known && row.status >= 3) {
      relations = 'no'
      fire = 'no'
    } else if (row.fixed === 1) {
      relations = 'no'
    }

    if (known && row.status === 0) {
      fire = 'yes'
    } else if (known && row.status === 2) {
      fire = 'no'
    } else if (known && row.status === 1 && valued) {
      fire = row.value >= 3 ? 'conditional' : 'no'
    }

    if (relations === 'unknown' && known && valued) {
      relations = row.value >= 3 && !(row.status === 2 && row.value < 4) ? 'yes' : 'no'
    }

    return { ...row, relations, fire }
  }).filter((row) => row.relations !== 'no' || row.fire !== 'no')
}

const riskSummary = (rows) => rows.map((row) => [row.MissileSalvoID === undefined ? row.id : row.MissileSalvoID, row.relations, row.fire])

// ---------- the checks ----------

const CHECKS = []
const check = (name, body) => CHECKS.push({ name, body })

const moduleRows = async (modules, raw) => {
  const { 'buoy-risk': risk } = modules

  return risk.buoyRiskRows(await risk.loadBuoyRisk(adapter(raw), { GameID: G, RaceID: R }))
}

// The statements that set the standing, the fixed flag and the valuation of the controlling race (916) of the three systems.
const setting = ({ status, fixed, value, control }) => [
  `update FCT_AlienRace set ContactStatus = ${status === null ? 'NULL' : status}, FixedRelationship = ${fixed} where GameID = ${G} and ViewRaceID = 916 and AlienRaceID = ${R}`,
  `update FCT_RaceSysSurvey set SystemValue = ${value === null ? 'NULL' : value} where GameID = ${G} and RaceID = 916 and SystemID in (27762, 27954, 27757)`,
  ...(control === undefined ? [] : [`update FCT_RaceSysSurvey set ControlRaceID = ${control} where GameID = ${G} and RaceID = ${R} and SystemID in (27762, 27954, 27757)`]),
]

check('coverage', async (modules) => {
  const real = await open(SAVE)

  try {
    const points = await modules['jump-graph'].loadJumpPoints(adapter(real), { GameID: G, RaceID: R })
    const facts = await modules['jump-infrastructure'].loadOwnBuoys(adapter(real), { GameID: G, RaceID: R })
    const cover = modules['jump-infrastructure'].buoyCoverage(points, facts.salvos)
    const truth = await coverageOracle(real)
    const wrong = truth.filter((row) => !cover[row.id] || valueOf(cover[row.id]) !== row.buoys).map((row) => [row.id, cover[row.id] && valueOf(cover[row.id]), row.buoys])

    assert.deepEqual(wrong.slice(0, 3), [], 'each charted point has the count of covering salvos SQL gives')
    assert.equal(Object.keys(cover).length, truth.length, 'and no point the race has not charted has a figure')
    assert.ok(truth.some((row) => row.buoys > 0) && truth.some((row) => row.buoys === 0), 'the save holds covered and uncovered points')
    assert.equal(facts.shown, (await all(real, `select chkJumpPointBuoys as shown from FCT_Race where GameID = ${G} and RaceID = ${R}`))[0].shown === 1, 'the race\'s option for the marker is read as the save has it')
  } finally {
    real.close()
  }
})

check('coverage-edges', async (modules) => {
  const real = await open(SAVE)

  try {
    const point = (await all(real, `select p.WarpPointID as id, p.SystemID as system, p.Xcor as x, p.Ycor as y from FCT_JumpPoint p inner join FCT_RaceJumpPointSurvey s on s.GameID = p.GameID and s.WarpPointID = p.WarpPointID and s.RaceID = ${R} where p.GameID = ${G} and s.Charted = 1 and p.Xcor is not null order by p.WarpPointID limit 1`))[0]
    const salvo = (id, dx, dy, speed = 0) => ({ MissileSalvoID: id, SystemID: point.system, Xcor: point.x + dx, Ycor: point.y + dy, TypeSpeed: speed })
    const rows = [{ WarpPointID: point.id, SystemID: point.system, Xcor: point.x, Ycor: point.y }]
    const countOf = (salvos) => valueOf(modules['jump-infrastructure'].buoyCoverage(rows, salvos)[point.id])

    assert.equal(countOf([salvo(1, 999, 999)]), 1, '999 km off on both axes covers the point')
    assert.equal(countOf([salvo(1, 1000, 0)]), 0, '1,000 km off on an axis does not')
    assert.equal(countOf([salvo(1, 0, -1000)]), 0, 'nor 1,000 km off on the other axis, below')
    assert.equal(countOf([salvo(1, 0, 0, 12)]), 0, 'a salvo of a moving design does not')
    assert.equal(countOf([{ ...salvo(1, 0, 0), SystemID: point.system + 1 }]), 0, 'a salvo of another system does not')
    assert.equal(countOf([salvo(1, 5, 5), salvo(1, 5, 5), salvo(2, -5, 5)]), 2, 'each salvo counts once however many rows it has')
    assert.equal(countOf([{ ...salvo(1, 0, 0), Xcor: null }]), 'unknown', 'a salvo with no position leaves the point unknown')
    assert.equal(countOf([{ ...salvo(1, 0, 0), TypeSpeed: null }]), 'unknown', 'a salvo of a design the save lacks leaves it unknown')
    assert.equal(valueOf(modules['jump-infrastructure'].buoyCoverage(rows, null, ['the save lacks a column'])[point.id]), 'unknown', 'a read the save cannot give leaves every point unknown')
  } finally {
    real.close()
  }

  // A salvo of another race at a point the race has no buoy at does not cover it.
  const truth = await coverageOracle(await open(SAVE))
  const bare = truth.find((row) => row.buoys === 0)
  const [at] = await all(await open(SAVE), `select p.SystemID as system, p.Xcor as x, p.Ycor as y, (select MissileID from FCT_MissileType where GameID = ${G} and Speed = 0 limit 1) as type from FCT_JumpPoint p where p.WarpPointID = ${bare.id}`)
  const foreign = await planted([`insert into FCT_MissileSalvo (GameID, RaceID, SystemID, MissileID, MissileNum, MissileSpeed, Xcor, Ycor) values (${G}, 910, ${at.system}, ${at.type}, 1, 0, ${at.x}, ${at.y})`])
  const points = await modules['jump-graph'].loadJumpPoints(adapter(foreign), { GameID: G, RaceID: R })
  const loaded = await modules['jump-infrastructure'].loadOwnBuoys(adapter(foreign), { GameID: G, RaceID: R })

  assert.equal(valueOf(modules['jump-infrastructure'].buoyCoverage(points, loaded.salvos)[bare.id]), 0, 'a salvo of another race at a point does not cover it')
})

check('risk-list', async (modules) => {
  const real = await open(SAVE)

  try {
    const truth = await riskOracle(real)
    const rows = await moduleRows(modules, real)

    assert.ok(truth.length >= 3, 'the save holds three buoys of the race in systems another race controls')
    assert.deepEqual(rows.map((row) => [row.MissileSalvoID, row.SystemID, row.controlRaceID]), truth.map((row) => [row.id, row.system, row.controller]), 'the listed buoys are the SQL ones, with their system and controlling race')
    assert.deepEqual(riskSummary(rows), riskSummary(truth), 'each with the answers the rules give')
    assert.ok(rows.every((row) => row.controlName && row.systemName), 'each names its system and the controlling race')
  } finally {
    real.close()
  }

  const own = await planted(setting({ status: 1, fixed: 0, value: 4, control: R }))
  const free = await planted(setting({ status: 1, fixed: 0, value: 4, control: 0 }))
  const moving = await planted([...setting({ status: 1, fixed: 0, value: 4 }), 'update FCT_MissileType set Speed = 5 where Speed = 0'])

  assert.deepEqual((await moduleRows(modules, own)).map((row) => row.MissileSalvoID), [], 'a buoy in the race\'s own system is not listed')
  assert.deepEqual((await moduleRows(modules, free)).map((row) => row.MissileSalvoID), [], 'nor one in a system nobody controls')
  assert.deepEqual((await moduleRows(modules, moving)).map((row) => row.MissileSalvoID), [], 'nor a salvo of a moving design')
})

// [name, planted standing, fixed flag and valuation, relations, fire] for the three buoys of the three systems: the matrix of the evidence.
const MATRIX = [
  ['Hostile, valued Medium', { status: 0, fixed: 0, value: 3 }, 'yes', 'yes'],
  ['Hostile, valued Low', { status: 0, fixed: 0, value: 2 }, 'no', 'yes'],
  ['Hostile, fixed', { status: 0, fixed: 1, value: 4 }, 'no', 'yes'],
  ['Neutral, valued Medium', { status: 1, fixed: 0, value: 3 }, 'yes', 'conditional'],
  ['Neutral, valued Low', { status: 1, fixed: 0, value: 2 }, 'no', 'no'],
  ['Neutral, valued Extreme', { status: 1, fixed: 0, value: 5 }, 'yes', 'conditional'],
  ['Neutral, fixed', { status: 1, fixed: 1, value: 4 }, 'no', 'conditional'],
  ['Friendly, valued Medium', { status: 2, fixed: 0, value: 3 }, 'no', 'no'],
  ['Friendly, valued High', { status: 2, fixed: 0, value: 4 }, 'yes', 'no'],
  ['Allied, valued High', { status: 3, fixed: 0, value: 4 }, 'no', 'no'],
  ['Civilian, valued High', { status: 4, fixed: 0, value: 4 }, 'no', 'no'],
  ['None, valued High', { status: 5, fixed: 0, value: 4 }, 'no', 'no'],
  ['Combat, valued High', { status: 6, fixed: 0, value: 4 }, 'no', 'no'],
  ['Neutral, valuation not saved', { status: 1, fixed: 0, value: null }, 'unknown', 'unknown'],
  ['Hostile, valuation not saved', { status: 0, fixed: 0, value: null }, 'unknown', 'yes'],
  ['Friendly, valuation not saved', { status: 2, fixed: 0, value: null }, 'unknown', 'no'],
  ['standing not saved, valued High', { status: null, fixed: 0, value: 4 }, 'unknown', 'unknown'],
  ['standing not saved, fixed', { status: null, fixed: 1, value: 4 }, 'no', 'unknown'],
]

check('risk-conditions', async (modules) => {
  const wrong = []

  for (const [name, state, relations, fire] of MATRIX) {
    const raw = await planted(setting(state))
    const rows = await moduleRows(modules, raw)
    const truth = await riskOracle(raw)
    const listed = relations !== 'no' || fire !== 'no'
    const got = [...new Set(rows.map((row) => `${row.relations}/${row.fire}`))]

    if (JSON.stringify(riskSummary(rows)) !== JSON.stringify(riskSummary(truth)) || (listed && (rows.length !== 3 || got.length !== 1 || got[0] !== `${relations}/${fire}`)) || (!listed && rows.length !== 0)) {
      wrong.push([name, got, rows.length, `${relations}/${fire}`])
    }
  }

  const missing = await planted(['delete from FCT_AlienRace where GameID = ' + G + ' and ViewRaceID = ' + R + ' and AlienRaceID = 916'])
  const rows = await moduleRows(modules, missing)
  const theirs = await planted(['delete from FCT_AlienRace where GameID = ' + G + ' and ViewRaceID = 916 and AlienRaceID = ' + R])
  const unrecorded = await moduleRows(modules, theirs)

  assert.deepEqual(wrong.slice(0, 3), [], 'each standing, fixed flag and valuation has the answers of the matrix and is listed only while one is not no')
  assert.deepEqual([...new Set(rows.map((row) => `${row.relations}/${row.fire}`))], ['unknown/unknown'], 'a controlling race with no record of the race leaves both unknown, and the buoys listed')
  assert.equal(rows.length, 3)
  assert.deepEqual([...new Set(rows.map((row) => row.controlName))], ['An unknown race'], 'a controlling race the race has no record of is named unknown')
  assert.deepEqual([...new Set(unrecorded.map((row) => `${row.relations}/${row.fire}`))], ['unknown/unknown'], 'and so is one whose record of the race is missing')
})

check('risk-weight', async (modules) => {
  const real = await open(SAVE)
  const sized = await planted([...setting({ status: 1, fixed: 0, value: 4 }), 'update FCT_MissileType set Size = 500 where Speed = 0', 'update FCT_MissileSalvo set MissileNum = 4 where RaceID = ' + R + ' and SystemID = 27762', 'update FCT_MissileSalvo set MissileNum = 1 where RaceID = ' + R + ' and SystemID = 27954'])

  try {
    const bare = await moduleRows(modules, real)
    const full = await moduleRows(modules, sized)
    const presenceIn = async (raw, system) => (await all(raw, `select max(1000, sum(t.Size * m.MissileNum * 2.5)) as presence, count(m.MissileNum) = count(*) as counted from FCT_MissileSalvo m inner join FCT_MissileType t on t.MissileID = m.MissileID and t.GameID = m.GameID where m.GameID = ${G} and m.RaceID = ${R} and t.Speed = 0 and m.SystemID = ${system}`))[0]
    const wrong = []

    for (const system of [27762, 27954]) {
      const truth = await presenceIn(sized, system)
      const rows = full.filter((row) => row.SystemID === system)

      if (!rows.length || rows.some((row) => row.presence.value !== truth.presence || row.presence.atLeast !== !truth.counted)) {
        wrong.push([system, rows.map((row) => row.presence), truth])
      }
    }

    assert.deepEqual(wrong, [], 'the presence is the size times missiles times 2.5 summed in the system and raised to 1,000')
    assert.ok(bare.length > 0 && bare.every((row) => row.presence.value === 1000 && row.presence.atLeast === true), 'a salvo with no saved missile count leaves a least figure at the floor')
    assert.equal(full.find((row) => row.SystemID === 27762).presence.value, 10000, 'two salvos of four missiles of size 500 weigh 10,000 t, over the floor')
  } finally {
    real.close()
  }
})

// A station of the race in two colonies, one of them a second one in the same system, and none elsewhere; the installation count of a colony counts once however many rows it has.
const STATION = ['insert into FCT_PopulationInstallations (GameID, PopID, PlanetaryInstallationID, Amount) values (' + G + ', 52443, 54, 2)', 'insert into FCT_PopulationInstallations (GameID, PopID, PlanetaryInstallationID, Amount) values (' + G + ', 52577, 54, 0)']

const aetherOracle = async (raw) => {
  const systems = await all(raw, `select r.SystemID as id, r.Name as name, (select count(*) from FCT_Population p where p.GameID = ${G} and p.RaceID = ${R} and p.SystemID = r.SystemID) as colonies,
    (select coalesce(sum(i.Amount * d.AetherGateMonitoringValue), 0) from FCT_Population p inner join FCT_PopulationInstallations i on i.PopID = p.PopulationID and i.GameID = p.GameID inner join DIM_PlanetaryInstallation d on d.PlanetaryInstallationID = i.PlanetaryInstallationID where p.GameID = ${G} and p.RaceID = ${R} and p.SystemID = r.SystemID and d.AetherGateMonitoringValue > 0) as monitoring
    from FCT_RaceSysSurvey r where r.GameID = ${G} and r.RaceID = ${R}`)

  return systems.map((row) => ({ ...row, coverage: row.monitoring >= 1 ? 'covered' : row.colonies > 0 ? 'uncovered' : 'no-colony' }))
}

check('aether-coverage', async (modules) => {
  const { 'aether-monitoring': aether } = modules
  const bare = await open(SAVE)
  const stationed = await planted(STATION)

  try {
    for (const [name, raw, covered] of [['without a station', bare, 0], ['with a station', stationed, 1]]) {
      const facts = await aether.loadAetherMonitoring(adapter(raw), { GameID: G, RaceID: R })
      const rows = aether.coverageRows(facts)
      const truth = await aetherOracle(raw)
      const wrong = truth.filter((row) => !rows.some((entry) => entry.SystemID === row.id && entry.coverage === row.coverage && entry.colonies === row.colonies)).map((row) => [row.id, row.coverage])

      assert.equal(rows.length, truth.length, `${name}: every known system is in one class`)
      assert.deepEqual(wrong.slice(0, 3), [], `${name}: each system is in the class SQL gives`)
      assert.equal(aether.coverageCounts(rows).covered, covered, `${name}: the systems covered`)
      assert.ok(rows.some((row) => row.coverage === 'no-colony') && rows.some((row) => row.coverage === 'uncovered'), `${name}: the save holds systems with no colony and systems with colonies`)

      const first = rows.findIndex((row) => row.coverage !== 'uncovered')
      const uncovered = rows.slice(0, first).map((row) => row.colonies)

      assert.deepEqual(uncovered, [...uncovered].sort((a, b) => b - a), `${name}: the uncovered systems come first, the most colonies first`)
    }

    const facts = await aether.loadAetherMonitoring(adapter(stationed), { GameID: G, RaceID: R })
    const [row] = await all(stationed, 'select Name, Cost, Corbomite, Uridium from DIM_PlanetaryInstallation where PlanetaryInstallationID = 54')
    const station = aether.stationOf(facts)

    assert.deepEqual([station.name, station.cost, station.minerals], [row.Name, row.Cost, [{ mineral: 'Corbomite', amount: row.Corbomite }, { mineral: 'Uridium', amount: row.Uridium }]], 'the station\'s cost and the minerals of it are the installation row\'s')

    const covered = aether.coverageRows(facts).find((entry) => entry.SystemID === 27445)

    const gates = (await all(stationed, 'select count(*) as n from FCT_AetherGates where SystemID = 27445'))[0].n

    assert.deepEqual([covered.coverage, covered.monitoring, covered.gates], ['covered', 2, gates], 'a system with a station is covered and shows its gates')
    assert.equal(aether.coverageRows(facts).find((entry) => entry.coverage === 'uncovered').gates, null, 'the gates of an uncovered system are not seen')
  } finally {
    bare.close()
  }
})

check('aether-techs', async (modules) => {
  const { 'aether-monitoring': aether } = modules
  const techState = async (raw, race) => aether.techRows(await aether.loadAetherMonitoring(adapter(raw), { GameID: G, RaceID: race })).map((tech) => [tech.kind, tech.state, tech.points])
  const real = await open(SAVE)
  const mixed = await planted(['insert into FCT_RaceTech (GameID, TechID, RaceID, Obsolete) values (' + G + ', 19, ' + R + ', 0)', 'insert into FCT_ResearchProject (GameID, TechID, RaceID, PopulationID, Facilities, ResSpecID, ResearchPointsRequired, Pause, AssignNew) values (' + G + ', 20, ' + R + ', 52443, 1, 1, 20000, 0, 0)'])
  const untouched = await planted(['insert into FCT_ResearchProject (GameID, TechID, RaceID, PopulationID, Facilities, ResSpecID, ResearchPointsRequired, Pause, AssignNew) values (' + G + ', 20, ' + R + ', 52443, 1, 1, 25000, 0, 0)'])

  try {
    const paused = (await all(real, `select PointsAccumulated as points from FCT_PausedResearch where GameID = ${G} and RaceID = 913 and TechSystemID = 19`))[0].points

    assert.deepEqual(await techState(real, R), [['detection', 'none', null], ['prevention', 'none', null]], 'a race with no row of either tech has none')
    assert.deepEqual(await techState(real, 913), [['detection', 'partial', paused], ['prevention', 'partial', (await all(real, `select PointsAccumulated as points from FCT_PausedResearch where GameID = ${G} and RaceID = 913 and TechSystemID = 20`))[0].points]], 'a race with points in a paused project is partial with them')
    assert.deepEqual(await techState(mixed, R), [['detection', 'researched', null], ['prevention', 'partial', 5000]], 'a saved tech is researched and a project with points still required below the cost is partial with the points put in')
    assert.deepEqual(await techState(untouched, R), [['detection', 'none', null], ['prevention', 'none', null]], 'a project with none of its points put in is none')
  } finally {
    real.close()
  }
})

// ---------- the faults ----------

const swap = (name, from, to) => (text) => plantedPatch(FILES[name], text, from, to)

// [name, module, from, to, the checks that must fail]
/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  ['a buoy 1,000 km away covers a point', 'jump-infrastructure', 'Math.abs(object.Xcor - point.Xcor) < BUOY_KM && Math.abs(object.Ycor - point.Ycor) < BUOY_KM', 'Math.abs(object.Xcor - point.Xcor) <= BUOY_KM && Math.abs(object.Ycor - point.Ycor) <= BUOY_KM', ['coverage-edges']],
  ['a buoy covers a point within a kilometre only', 'jump-infrastructure', 'export const BUOY_KM = 1000', 'export const BUOY_KM = 1', ['coverage-edges']],
  ['a moving design covers a point', 'jump-infrastructure', '(salvo) => salvo.TypeSpeed === 0 || !Number.isFinite(salvo.TypeSpeed))', '() => true)', ['coverage-edges']],
  ['the salvos of every race are read for the coverage', 'jump-infrastructure', 'where FCT_MissileSalvo.GameID = ${GameID} and FCT_MissileSalvo.RaceID = ${RaceID} and (FCT_MissileSalvo.MissileSpeed = 0 or FCT_MissileType.Speed = 0)`),\n    database.query(`select FCT_Race', 'where FCT_MissileSalvo.GameID = ${GameID} and (FCT_MissileSalvo.MissileSpeed = 0 or FCT_MissileType.Speed = 0)`),\n    database.query(`select FCT_Race', ['coverage-edges']],
  ['an ally\'s territory lists the buoy', 'buoy-risk', 'if (known && status >= CONTACT.allied) {', 'if (false) {', ['risk-conditions']],
  ['a fixed relationship still counts the presence', 'buoy-risk', '} else if (fixed === 1 || fixed === true) {', '} else if (false) {', ['risk-conditions']],
  ['a friendly race counts the presence below High', 'buoy-risk', '!(status === CONTACT.friendly && value < VALUE.high)', 'true', ['risk-conditions']],
  ['a hostile race does not fire', 'buoy-risk', 'fire = CONDITION.YES', 'fire = CONDITION.NO', ['risk-list', 'risk-conditions']],
  ['a neutral race fires below Medium', 'buoy-risk', 'fire = value >= VALUE.medium ? CONDITION.CONDITIONAL : CONDITION.NO', 'fire = CONDITION.CONDITIONAL', ['risk-conditions']],
  ['an unsaved valuation is none', 'buoy-risk', 'let relations = CONDITION.UNKNOWN\n  let fire = CONDITION.UNKNOWN', 'let relations = CONDITION.NO\n  let fire = CONDITION.NO', ['risk-conditions']],
  ['the race\'s own systems are listed', 'buoy-risk', 'and FCT_RaceSysSurvey.ControlRaceID <> ${RaceID}`)', '`)', ['risk-list']],
  ['a record that is missing counts as none', 'buoy-risk', 'const record = records.get(system.ControlRaceID) || {}', 'const record = records.get(system.ControlRaceID) || { ContactStatus: 3 }', ['risk-conditions']],
  ['the presence has no floor', 'buoy-risk', 'value: Math.max(sum, PRESENCE_FLOOR)', 'value: sum', ['risk-weight']],
  ['the presence ignores the missile count', 'buoy-risk', 'salvo.TypeSize * salvo.MissileNum * PRESENCE_PER_SIZE', 'salvo.TypeSize * PRESENCE_PER_SIZE', ['risk-weight']],
  ['a station covers by its installation count only', 'aether-monitoring', 'kept.monitoring += colony.Monitoring || 0', 'kept.monitoring += 1', ['aether-coverage']],
  ['a colony with no station is covered', 'aether-monitoring', 'held.monitoring >= 1 ? COVERAGE.COVERED : held.colonies > 0 ? COVERAGE.UNCOVERED', 'held.colonies > 0 ? COVERAGE.COVERED : held.colonies > 0 ? COVERAGE.UNCOVERED', ['aether-coverage']],
  ['the gates of an uncovered system are shown', 'aether-monitoring', 'gates: coverage === COVERAGE.COVERED ? gates.get(system.SystemID) || 0 : null', 'gates: gates.get(system.SystemID) || 0', ['aether-coverage']],
  ['the uncovered systems are not ranked by colonies', 'aether-monitoring', 'a.coverage === COVERAGE.UNCOVERED ? b.colonies - a.colonies : 0', '0', ['aether-coverage']],
  ['a station\'s minerals are fixed', 'aether-monitoring', 'minerals: MINERALS.filter((mineral) => row[mineral] > 0)', 'minerals: MINERALS.filter((mineral) => row[mineral] > 1500)', ['aether-coverage']],
  ['paused points make a tech researched', 'aether-monitoring', 'researched.has(tech.TechSystemID) ? TECH_STATE.RESEARCHED : put > 0 ? TECH_STATE.PARTIAL', 'researched.has(tech.TechSystemID) || put > 0 ? TECH_STATE.RESEARCHED : put > 0 ? TECH_STATE.PARTIAL', ['aether-techs']],
  ['the points still required are counted as put in', 'aether-monitoring', 'tech.DevelopCost - row.ResearchPointsRequired)', 'row.ResearchPointsRequired)', ['aether-techs']],
  ['a tech held as research points is none', 'aether-monitoring', 'const put = [...paused, ...projects]', 'const put = [...projects]', ['aether-techs']],
]

const main = async () => {
  const names = new Set(CHECKS.map(({ name }) => name))
  const cleanup = async () => {
    await closeAll()
    folders.splice(0).forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }))
  }
  let checks = 0
  let failures = 0
  const report = (name, ok, detail = '') => {
    checks += 1
    failures += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${String(detail).split('\n').slice(0, 4).join(' | ')}` : ''}`)
  }
  const play = async (modules) => {
    const failed = new Map()

    for (const { name, body } of CHECKS) {
      try {
        await body(modules)
      } catch (error) {
        failed.set(name, error)
      }
    }

    return failed
  }

  try {
    const head = await play(await load())

    CHECKS.forEach(({ name }) => report(name, !head.has(name), head.get(name) && head.get(name).message))

    if (mutating()) {
      FAULTS.forEach(([label, , , , fails]) => fails.forEach((name) => assert.ok(names.has(name), `${label}: no check named ${name}`)))

      for (const [label, module, from, to, fails] of FAULTS) {
        const failed = await play(await load({ [module]: swap(module, from, to) }))
        const missed = fails.filter((name) => !failed.has(name))

        report(`fault caught: ${label}`, missed.length === 0, missed.length ? `not failed: ${missed.join(', ')}` : '')
      }
    }
  } finally {
    await cleanup()
  }

  console.log(`${checks - failures} of ${checks} checks passed`)
  process.exitCode = failures ? 1 : 0
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
