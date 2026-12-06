/*
  Checks the naval command review (src/renderer/utilities/naval-review.js) and the rank each naval admin command requires (src/renderer/utilities/minerals.js `navalAdminRequiredRanks`, the one implementation of the game's rule).

  Run: bun scripts/check-naval-review.js [--no-mutations] [--save <file> <GameID> <RaceID>]

  The rule the oracle is written from (the game's preparation of its naval commands): a command takes one rank above the most senior captain of its directly attached fleets, or one rank above the race's lowest naval rank when they have no captain; a set minimum more senior than that replaces it when the race has a naval rank of that priority; then, until nothing changes, a parent whose requirement is not more senior than the most senior of its children's required ranks and their holders' ranks takes one rank above that, or that rank itself at the top of the ladder. A fleet with no command is attached to the root (the first command with no parent) before the commands are prepared. A holder junior to the requirement is ineffective (the strict preparation); a vacant, ineffective or out-of-range command gives a factor of 1 without asking its parent; a population headquarters reaches int((1 + floor(log2(int(capacity)))) x type radius) jumps (0 at capacity 0), a flag bridge only its own system; the parent is asked at the child's headquarters system.

  The fixture is a race planted in an in-memory database whose tables take the columns of the fixture save (scripts/lib/fixtures.js), with the command types and installations of that save: a tree three deep whose captains and holders have known ranks, an overqualified child holder that raises its parent above its holder, a holder one rank junior to what a captain sets, a minimum rank, a flag bridge command, population headquarters of capacity 0, 1, 2 and 4 under command types of radius 1 and 2, a child headquarters out of its parent's reach under which a fleet sits in the parent's reach, a survey fleet under a Patrol command and one under a Survey command, a vacancy with auto-assign off and one with it on, a command with no headquarters, a loop of parents and a fleet with no command. Every expected value is worked by hand here, never taken from the modules.
  - required-ranks: each command of the fixture requires the rank worked by hand, and the same as the oracle;
  - captain-raises: a captain one rank more senior in a direct fleet raises the requirement of that command and of every command above it by one, as the game does;
  - junior: a holder one rank junior is reported with the rank required, what sets it (the captain, the minimum, or the holder of a child), the fleets whose chain stops there and the unassigned officers of the rank or above as candidates; raising the holder clears the finding;
  - vacant: a vacant command is reported with whether auto-assign is on and the fleets whose chain stops there;
  - reach: the reach of each headquarters follows the table (capacity 0, 1, 2 and 4; radius 1 and 2), a flag bridge reaches only its own system, and the capacity that would cover a system is the least the table gives for it;
  - fleet-range: a fleet outside its command's reach is reported with the jumps and the covering capacity, a fleet under a flag bridge in the next system is reported as out of a flag bridge's reach, and a fleet in reach is not;
  - link-range: a child headquarters outside its parent's reach is reported at that link, not at the fleet under it, and that fleet's chain stops at the parent even though the fleet is in the parent's reach;
  - chain: each fleet's chain passes the commands worked by hand, stops where and why worked by hand, and carries the factor of the commands it passes;
  - type-fit: a survey fleet under a Patrol command is reported, marked estimated, and one under a Survey command is not;
  - other-findings: an empty command, a command with no headquarters and a loop of parents are reported, and nothing else is;
  - unknown: a holder or a captain whose rank is not stored makes the command and every one above it not evaluated, listed apart with the missing input, never a junior holder;
  - export: the CSV and the Markdown hold one row for each finding and each row not evaluated, in order, with its command and fleet;
  - save-oracle: on each save read (the fixture save and a played 3.3 save, or the one given), every command's required rank equals the oracle written here from the save through SQL, and the vacant commands and the commands with nothing under them are those SQL gives.
  Planted faults, each made in the module and required to fail the checks it names by a value: two ranks for one, the minimum ignored, the child holder's rank ignored, the parent asked at the fleet's system, a flag bridge given its type's reach, a junior holder read as effective, a holder of unknown rank read as junior, auto-assign read the other way, the lost fleets only those directly under the command, a candidate one rank too junior, the covering capacity doubled and the share left out of the factor.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const path = require('path')
const sqlite3 = require('sqlite3')
const { loadUtilities } = require('./lib/utilities')
const { patched } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { assert, runChecks, judged, caughtBy, subjectModule } = require('./lib/fault-credit')
const { HarnessError } = require('./lib/browser-observe')
const { strictRecords } = require('./lib/csv-records')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const UTILITIES = ['naval-hierarchy', 'naval-review', 'minerals', 'naval-admins', 'warnings/administration']

const requireOf = (specifier) => `createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`

// The packages the utilities import.
const STUBS = {
  dayjs: `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs')}`,
  'dayjs/plugin/utc.js': `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs/plugin/utc.js')}`,
  romanum: 'export default { toNumeral: String }',
}

// The saves the oracle reads: the fixture save and a played 3.3 save whose requirements are raised by children and that holds a junior holder, or the one `--save` names.
const SAVES = (() => {
  const at = process.argv.indexOf('--save')

  if (at !== -1) {
    return [{ file: process.argv[at + 1], game: Number(process.argv[at + 2]), race: Number(process.argv[at + 3]) }]
  }

  return [{ file: FIXTURE.file, game: FIXTURE.gameId, race: FIXTURE.raceId }, { file: 'saves/AuroraDB-331-watem-harvestbalance.db', game: 163, race: 909 }]
})()

const run = (raw, sql) => new Promise((resolve, reject) => raw.run(sql, (error) => (error ? reject(error) : resolve())))
const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))
const adapter = (raw) => ({ all: (sql) => all(raw, sql), query: async (sql) => [await all(raw, sql)], close: () => new Promise((resolve) => raw.close(resolve)) })

// ---------- the planted race ----------

const G = 1
const R = 1
// The naval ladder: priorities 1 (top) to 6 (lowest), RankID 100 + priority; a ground rank of priority 7 that the naval ladder must leave out.
const RANK = (priority) => 100 + priority

// Systems 1 to 8 joined in a line, each link explored: 1-2-3-4-5-6-7-8.
const SYSTEMS = [1, 2, 3, 4, 5, 6, 7, 8]

// The populations and their naval headquarters capacity (installation 44 of the fixture save, the Naval Headquarters of value 1, amount = capacity).
const POPULATIONS = [
  { id: 1, system: 1, capacity: 4 },
  { id: 2, system: 3, capacity: 2 },
  { id: 3, system: 5, capacity: 1 },
  { id: 4, system: 8, capacity: 0 },
  { id: 6, system: 7, capacity: 1 },
]

// The command types by name, ids of the fixture save.
const TYPE = { general: 0, naval: 1, survey: 2, patrol: 3 }

// The commands: [id, name, parent, population, ship, type, minimum, autoAssign].
const COMMANDS = [
  [1, 'Top', 0, 1, 0, TYPE.general, 6, 1],
  [2, 'Mid', 1, 2, 0, TYPE.naval, 6, 1],
  [3, 'Low', 2, 3, 0, TYPE.naval, 6, 1],
  [4, 'Junior', 1, 1, 0, TYPE.naval, 6, 1],
  [5, 'Flag', 1, 0, 50, TYPE.patrol, 6, 1],
  [6, 'Far', 2, 6, 0, TYPE.patrol, 6, 1],
  [7, 'Patrol misfit', 1, 2, 0, TYPE.patrol, 6, 1],
  [8, 'Vacant off', 1, 4, 0, TYPE.naval, 6, 0],
  [9, 'Survey fit', 1, 2, 0, TYPE.survey, 3, 1],
  [10, 'Vacant on', 1, 1, 0, TYPE.naval, 6, 1],
  [12, 'Loop A', 13, 1, 0, TYPE.naval, 6, 1],
  [13, 'Loop B', 12, 1, 0, TYPE.naval, 6, 1],
  [14, 'Nowhere', 1, 0, 0, TYPE.naval, 6, 1],
]

// The fleets: [id, command, system, captain's rank (null: no captain), survey ship].
const FLEETS = [
  [1, 3, 5, 5, false],
  [2, 4, 1, 4, false],
  [5, 5, 2, 6, false],
  [6, 5, 3, 6, false],
  [7, 6, 5, 6, false],
  [9, 7, 3, 6, true],
  [10, 9, 3, 6, true],
  [11, 8, 8, 6, false],
  [12, 0, 1, 6, false],
  [13, 14, 1, 6, false],
]

// The officers: [id, rank priority, command type, command]. 12 is the admin post, 1 a ship's captain (the ship of fleet N is 10 x N, the flagship of command 5 is ship 50 in fleet 5), 0 none.
const OFFICERS = [
  [1, 1, 12, 1],
  [2, 3, 12, 2],
  [3, 3, 12, 3],
  [4, 4, 12, 4],
  [5, 5, 12, 5],
  [6, 5, 12, 6],
  [7, 5, 12, 7],
  [8, 5, 12, 9],
  [14, 5, 12, 14],
  [21, 2, 0, 0],
  [22, 4, 0, 0],
  [23, 5, 0, 0],
]

// The commanders' bonuses: Crew Training (1) of the holder of Low is 1.2, Survey (2) of the holder of Survey fit 1.4, Crew Training of the holder of Top 1.1 (so the shared loader of one bonus reads the commands).
const BONUSES = [[3, 1, 1.2], [8, 2, 1.4], [1, 1, 1.1]]

const TABLES = ['FCT_NavalAdminCommand', 'DIM_NavalAdminCommandType', 'FCT_Population', 'FCT_PopulationInstallations', 'DIM_PlanetaryInstallation', 'FCT_Fleet', 'FCT_Ship', 'FCT_ShipClass', 'FCT_Commander', 'FCT_CommanderBonuses', 'FCT_Ranks', 'FCT_RaceSysSurvey', 'FCT_JumpPoint', 'FCT_RaceJumpPointSurvey']

const quote = (value) => (value === null ? 'null' : typeof value === 'number' ? String(value) : `'${String(value).replace(/'/g, "''")}'`)
const insert = (table, row) => `insert into ${table} (${Object.keys(row).join(', ')}) values (${Object.values(row).map(quote).join(', ')})`

// The statements that plant the race, with `change` ({ officers, fleets, commands } of the lists above, and `ladder: false` for a race whose ranks are none of them naval) applied first.
const plantedRows = ({ officers = OFFICERS, fleets = FLEETS, commands = COMMANDS, ladder = true } = {}) => {
  const rows = []
  const hq = (pop) => (pop.capacity ? [insert('FCT_PopulationInstallations', { GameID: G, PopID: pop.id, PlanetaryInstallationID: 44, Amount: pop.capacity })] : [])

  for (let priority = 1; priority <= 6; priority++) {
    rows.push(insert('FCT_Ranks', { RankID: RANK(priority), RaceID: R, GameID: G, RankName: `R${priority}`, Priority: priority, RankType: ladder ? 0 : 1 }))
  }

  rows.push(insert('FCT_Ranks', { RankID: 107, RaceID: R, GameID: G, RankName: 'Ground', Priority: 7, RankType: 1 }))
  SYSTEMS.forEach((id) => rows.push(insert('FCT_RaceSysSurvey', { GameID: G, RaceID: R, SystemID: id, Name: `S${id}` })))
  SYSTEMS.slice(0, -1).forEach((id) => {
    rows.push(insert('FCT_JumpPoint', { GameID: G, SystemID: id, WarpPointID: 100 + id, WPLink: 200 + id }), insert('FCT_JumpPoint', { GameID: G, SystemID: id + 1, WarpPointID: 200 + id, WPLink: 100 + id }))
    rows.push(insert('FCT_RaceJumpPointSurvey', { WarpPointID: 100 + id, RaceID: R, Charted: 1, Explored: 1 }), insert('FCT_RaceJumpPointSurvey', { WarpPointID: 200 + id, RaceID: R, Charted: 1, Explored: 1 }))
  })
  POPULATIONS.forEach((pop) => rows.push(insert('FCT_Population', { PopulationID: pop.id, GameID: G, RaceID: R, PopName: `P${pop.id}`, SystemID: pop.system }), ...hq(pop)))
  rows.push(insert('FCT_ShipClass', { ShipClassID: 1, GameID: G, RaceID: R, GeoSurvey: 0, GravSurvey: 0, FuelTanker: 0, CargoCapacity: 0, Collier: 0, SupplyShip: 0, ColonistCapacity: 0, Harvesters: 0, MiningModules: 0, Terraformers: 0 }))
  rows.push(insert('FCT_ShipClass', { ShipClassID: 2, GameID: G, RaceID: R, GeoSurvey: 1, GravSurvey: 0, FuelTanker: 0, CargoCapacity: 0, Collier: 0, SupplyShip: 0, ColonistCapacity: 0, Harvesters: 0, MiningModules: 0, Terraformers: 0 }))
  commands.forEach(([id, name, parent, population, ship, type, minimum, auto]) => rows.push(insert('FCT_NavalAdminCommand', { NavalAdminCommandID: id, GameID: G, RaceID: R, AdminCommandName: name, ParentAdminCommandID: parent, PopulationID: population, ShipID: ship, AdminCommandTypeID: type, MinimumRankPriority: minimum, AutoAssign: auto })))
  fleets.forEach(([id, command, system, captain, survey]) => {
    rows.push(insert('FCT_Fleet', { FleetID: id, GameID: G, RaceID: R, FleetName: `F${id}`, ParentCommandID: command, SystemID: system, ShippingLine: 0 }))
    rows.push(insert('FCT_Ship', { ShipID: id === 5 ? 50 : 10 * id, GameID: G, RaceID: R, FleetID: id, ShipName: `Ship${id}`, ShipClassID: survey ? 2 : 1, ShippingLineID: 0 }))

    if (captain !== null) {
      rows.push(insert('FCT_Commander', { CommanderID: 1000 + id, GameID: G, RaceID: R, Name: `Captain${id}`, CommanderType: 0, CommandType: 1, CommandID: id === 5 ? 50 : 10 * id, RankID: captain === 'unranked' ? null : RANK(captain), RetireStatus: 0, Prisoner: 0 }))
    }
  })
  officers.forEach(([id, rank, type, command]) => rows.push(insert('FCT_Commander', { CommanderID: id, GameID: G, RaceID: R, Name: `Officer${id}`, CommanderType: 0, CommandType: type, CommandID: command, RankID: rank === null ? null : RANK(rank), RetireStatus: 0, Prisoner: 0 })))
  BONUSES.forEach(([commander, bonus, value]) => rows.push(insert('FCT_CommanderBonuses', { CommanderID: commander, BonusID: bonus, BonusValue: value })))

  return rows
}

// An in-memory database with the tables of the fixture save (its columns, none of its rows but the command types and the installations) and the race planted.
const plantedDatabase = async (change) => {
  const raw = new sqlite3.Database(':memory:')

  await run(raw, `attach database '${path.join(root, FIXTURE.file).replace(/'/g, "''")}' as source`)

  for (const table of TABLES) {
    const keep = table.startsWith('DIM_') ? '' : ' where 0'

    await run(raw, `create table main.${table} as select * from source.${table}${keep}`)
  }

  await run(raw, 'detach database source')

  for (const statement of plantedRows(change)) {
    await run(raw, statement)
  }

  return adapter(raw)
}

const replaceOfficer = (id, rank) => OFFICERS.map((row) => (row[0] === id ? [row[0], rank, row[2], row[3]] : row))
const replaceCaptain = (fleet, rank) => FLEETS.map((row) => (row[0] === fleet ? [row[0], row[1], row[2], rank, row[4]] : row))

// ---------- the oracle of the save ----------

// The required rank of every command of a race, by the rule in the header, from the save through SQL: { required: { [id]: priority or null }, unknown: Set }. A command whose captain or child holder has no stored rank, and every one above it, is unknown; a member of a loop of parents is left out.
const oracleOf = async (database, game, race) => {
  const own = `GameID = ${game} and RaceID = ${race}`
  const commands = await database.all(`select NavalAdminCommandID as id, ParentAdminCommandID as parent, MinimumRankPriority as minimum from FCT_NavalAdminCommand where ${own} order by NavalAdminCommandID`)
  const ladder = (await database.all(`select Priority from FCT_Ranks where RaceID = ${race} and RankType = 0 and Priority is not null`)).map((row) => row.Priority)
  const captains = await database.all(`select f.ParentCommandID as command, f.FleetID as fleet, r.Priority as priority from FCT_Fleet f join FCT_Ship s on s.FleetID = f.FleetID join FCT_Commander c on c.CommandID = s.ShipID and c.CommandType = 1 and c.RaceID = s.RaceID left join FCT_Ranks r on r.RankID = c.RankID where f.GameID = ${game} and f.RaceID = ${race}`)
  const holders = await database.all(`select c.CommandID as command, r.Priority as priority from FCT_Commander c left join FCT_Ranks r on r.RankID = c.RankID where c.GameID = ${game} and c.RaceID = ${race} and c.CommandType = 12 and c.RetireStatus = 0 and c.Prisoner = 0`)
  const ids = new Set(commands.map((row) => row.id))
  const parentOf = new Map(commands.map((row) => [row.id, ids.has(row.parent) && row.parent !== row.id ? row.parent : null]))
  const rootId = commands.find((row) => parentOf.get(row.id) === null)?.id ?? null
  // A member of a loop: walking up from it comes back to it.
  const inLoop = (id) => {
    for (let at = parentOf.get(id), steps = 0; at !== null && steps <= commands.length; at = parentOf.get(at), steps++) {
      if (at === id) {
        return true
      }
    }

    return false
  }
  const has = new Set(ladder)
  const lowest = Math.max(...ladder)
  const up = (priority) => (has.has(priority - 1) ? priority - 1 : null)
  const required = {}
  const unknown = new Set()
  const climb = (id) => {
    for (let at = id, steps = 0; at !== null && steps <= commands.length; at = parentOf.get(at), steps++) {
      unknown.add(at)
    }
  }

  commands.forEach((command) => {
    const mine = captains.filter((row) => (ids.has(row.command) ? row.command : rootId) === command.id)
    const ranked = mine.filter((row) => row.priority !== null)

    if (ranked.length !== mine.length) {
      climb(command.id)
    }

    const best = ranked.length ? Math.min(...ranked.map((row) => row.priority)) : lowest
    let value = up(best) ?? best

    if (value > command.minimum && has.has(command.minimum)) {
      value = command.minimum
    }

    required[command.id] = value
  })
  holders.filter((row) => row.priority === null).forEach((row) => parentOf.has(row.command) && parentOf.get(row.command) !== null && climb(parentOf.get(row.command)))

  for (let changed = true; changed;) {
    changed = false

    commands.forEach((command) => {
      const kids = commands.filter((row) => parentOf.get(row.id) === command.id)

      if (!kids.length) {
        return
      }

      const ranks = [...kids.map((kid) => required[kid.id]), ...holders.filter((row) => row.priority !== null && kids.some((kid) => kid.id === row.command)).map((row) => row.priority)]
      const senior = Math.min(...ranks)

      if (senior > required[command.id]) {
        return
      }

      const next = up(senior) ?? senior

      if (next !== required[command.id]) {
        required[command.id] = next
        changed = true
      }
    })
  }

  // A command with nothing under it: no command and no fleet names it, and for the root no fleet of the navy names none of the race's commands.
  const fleets = await database.all(`select ParentCommandID as parent, ShippingLine as line from FCT_Fleet where ${own}`)
  const vacant = (await database.all(`select n.NavalAdminCommandID as id from FCT_NavalAdminCommand n where n.GameID = ${game} and n.RaceID = ${race} and not exists (select 1 from FCT_Commander c where c.CommandType = 12 and c.CommandID = n.NavalAdminCommandID and c.GameID = n.GameID and c.RaceID = n.RaceID and c.RetireStatus = 0 and c.Prisoner = 0)`)).map((row) => row.id)
  const empty = commands.filter((row) => !commands.some((other) => parentOf.get(other.id) === row.id) && !fleets.some((fleet) => fleet.parent === row.id) && !(row.id === rootId && fleets.some((fleet) => !ids.has(fleet.parent) && !(fleet.line > 0)))).map((row) => row.id)

  return { required: Object.fromEntries(commands.filter((row) => !inLoop(row.id)).map((row) => [row.id, unknown.has(row.id) ? null : required[row.id]])), vacant: vacant.filter((id) => !inLoop(id)).sort((a, b) => a - b), empty: empty.filter((id) => !inLoop(id)).sort((a, b) => a - b) }
}

// ---------- the checks ----------

const findingsOf = (review, kind) => review.findings.filter((finding) => finding.kind === kind)
const sameSet = (a, b) => JSON.stringify([...a].sort((x, y) => x - y)) === JSON.stringify([...b].sort((x, y) => x - y))

// The review of the planted race with `change` made, through the subject `mods`.
const reviewOf = async (mods, change) => {
  const database = await plantedDatabase(change)

  try {
    const model = await mods['naval-hierarchy'].loadNavalHierarchy(database, { GameID: G, RaceID: R })

    return await mods['naval-review'].loadNavalReview(database, { GameID: G, RaceID: R }, model)
  } finally {
    await database.close()
  }
}

const checksOf = (mods, saves) => {
  const review = (change) => reviewOf(mods, change)
  const required = (result) => Object.fromEntries([...result.commands.values()].filter((command) => command.required.priority !== null && !['Loop A', 'Loop B'].includes(command.name)).map((command) => [command.id, command.required.priority]))

  return [
    {
      id: 'required-ranks',
      name: 'each command of the fixture requires the rank worked by hand and by the oracle',
      run: async () => {
        const result = await review()
        // Low: captain R5 -> R4. Mid: its child Low requires R4 and is held by R3 -> R2. Junior: captain R4 -> R3. Flag: captains R6 -> R5. Far: R6 -> R5. Patrol misfit: R5. Vacant off: R5. Survey fit: captain R6 -> R5, minimum R3 -> R3. Vacant on: no captain -> one above the lowest, R5. Nowhere: R5. Top: its children Mid (R2) and Survey fit (R3, held R5) -> R1.
        const byHand = { 1: 1, 2: 2, 3: 4, 4: 3, 5: 5, 6: 5, 7: 5, 8: 5, 9: 3, 10: 5, 14: 5 }
        const database = await plantedDatabase()
        const oracle = await oracleOf(database, G, R).finally(() => database.close())

        assert.deepEqual(required(result), byHand, 'the required ranks')
        assert.deepEqual(oracle.required, byHand, 'the oracle of the fixture (a defect of the check when it fails alone)')
      },
    },
    {
      id: 'captain-raises',
      name: 'a captain one rank more senior in a direct fleet raises the requirement of that command and every command above it by one',
      run: async () => {
        // With the holder of Low at R4 (exactly what Low requires), the holder of Mid at R4 and the holder of Survey fit at R3, a captain of R4 instead of R5 in Low's fleet moves Low from R4 to R3, Mid from R3 to R2 and Top from R2 to R1.
        const base = replaceOfficer(3, 4).map((row) => (row[0] === 2 ? [2, 4, 12, 2] : row[0] === 8 ? [8, 3, 12, 9] : row))
        const before = required(await review({ officers: base }))
        const after = required(await review({ officers: base, fleets: replaceCaptain(1, 4) }))

        assert.deepEqual([before[3], before[2], before[1]], [4, 3, 2], 'the requirements before')
        assert.deepEqual([after[3], after[2], after[1]], [3, 2, 1], 'the requirements after')
      },
    },
    {
      id: 'junior',
      name: 'a holder junior to the requirement is reported with what sets it, the fleets that lose the chain and the candidates, and raising the holder clears it',
      run: async () => {
        const result = await review()
        const junior = Object.fromEntries(findingsOf(result, 'junior').map((finding) => [finding.commandId, finding.data]))

        assert.deepEqual(Object.keys(junior).map(Number).sort((a, b) => a - b), [2, 4, 9], 'the junior holders: Mid (raised by its child holder), Junior (one rank below its captain) and Survey fit (below its minimum)')
        assert.deepEqual([junior[4].required, junior[4].holder, junior[4].reason, junior[4].reasonFleetId], [3, 4, 'captain', 2], 'Junior: required, holder, what sets it')
        assert.deepEqual(junior[4].lostFleets, [2], 'Junior: the fleets that lose the chain')
        assert.deepEqual(junior[4].candidates, [21], 'Junior: the unassigned officers of R3 or above')
        assert.deepEqual([junior[2].required, junior[2].holder, junior[2].reason, junior[2].reasonCommandId], [2, 3, 'child-holder', 3], 'Mid: required, holder, what sets it')
        assert.deepEqual(junior[2].lostFleets, [1], 'Mid: the fleets below it whose chain stops there')
        assert.deepEqual([junior[9].required, junior[9].reason], [3, 'minimum'], 'Survey fit: required and what sets it')

        const raised = await review({ officers: replaceOfficer(4, 3) })

        assert.deepEqual(findingsOf(raised, 'junior').map((finding) => finding.commandId).sort((a, b) => a - b), [2, 9], 'raising the holder of Junior to R3 clears its finding')
      },
    },
    {
      id: 'vacant',
      name: 'a vacant command is reported with whether auto-assign is on and the fleets whose chain stops there',
      run: async () => {
        const vacant = Object.fromEntries(findingsOf(await review(), 'vacant').map((finding) => [finding.commandId, finding.data]))

        assert.deepEqual(Object.keys(vacant).map(Number).sort((a, b) => a - b), [8, 10], 'the vacant commands')
        assert.deepEqual([vacant[8].autoAssign, vacant[10].autoAssign], [false, true], 'auto-assign')
        assert.deepEqual([vacant[8].lostFleets, vacant[10].lostFleets], [[11], []], 'the fleets that lose the chain')
      },
    },
    {
      id: 'reach',
      name: 'each headquarters reaches what the table gives for its capacity and type, a flag bridge its own system only, and the covering capacity is the least that reaches',
      run: async () => {
        const result = await review()
        const reach = (id) => result.commands.get(id).range.reach
        const systems = (id) => [...result.commands.get(id).range.systems].sort((a, b) => a - b)

        // Capacity 4, radius 1: 3 jumps. Capacity 2, radius 1: 2. Capacity 1, radius 1: 1. Capacity 1, radius 2: 2. Capacity 2, radius 2: 4. Capacity 0: own system. Flag bridge of a radius-2 type: own system.
        assert.deepEqual([reach(1), reach(2), reach(3), reach(6), reach(7), reach(8), reach(5)], [3, 2, 1, 2, 4, 0, 0], 'the reach of Top, Mid, Low, Far, Patrol misfit, Vacant off and Flag')
        assert.deepEqual([systems(1), systems(8), systems(5)], [[1, 2, 3, 4], [8], [2]], 'the systems of Top, Vacant off and Flag')
        assert.deepEqual([1, 2, 3, 4, 5, 8].map((jumps) => mods['naval-review'].coveringCapacity(jumps, 1)), [1, 2, 4, 8, 16, 128], 'the capacity that covers 1, 2, 3, 4, 5 and 8 jumps at radius 1')
        assert.deepEqual([1, 2, 3, 4, 6].map((jumps) => mods['naval-review'].coveringCapacity(jumps, 2)), [1, 1, 2, 2, 4], 'the capacity that covers 1, 2, 3, 4 and 6 jumps at radius 2')
      },
    },
    {
      id: 'missing-headquarters',
      name: 'a headquarters assigned to a missing colony leaves range and fleet bonuses unevaluated, not absent',
      run: async () => {
        const result = await review({ commands: COMMANDS.map(([id, name, parent, population, ...rest]) => [id, name, parent, [3, 4, 8].includes(id) ? 99 : population, ...rest]) })
        const { range } = result.commands.get(3)
        const { chain } = result.fleets.find((fleet) => fleet.id === 1)

        assert.deepEqual([range.level, range.reach, range.systems, chain.stop, chain.multipliers.crewTraining], [null, null, null, null, null])
        assert.ok(result.notEvaluated.some((item) => item.subject === 'command' && item.id === 3 && item.check === 'range'))
        assert.deepEqual(findingsOf(result, 'no-location').map((item) => item.commandId), [14], 'only the command with neither a colony nor a ship lacks a headquarters')
        for (const [fleetId, reason] of [[2, 'junior'], [11, 'vacant']]) {
          const stopped = result.fleets.find((fleet) => fleet.id === fleetId).chain

          assert.deepEqual([stopped.stop?.reason, stopped.multipliers.survey], [reason, 1], 'a known ineffective holder or a vacancy cannot pass a bonus')
        }
      },
    },
    {
      id: 'fleet-range',
      name: 'a fleet outside its command\'s reach is reported with the jumps and the covering capacity, a flag bridge reaches its own system only, and a fleet in reach is not reported',
      run: async () => {
        const found = Object.fromEntries(findingsOf(await review(), 'fleet-range').map((finding) => [finding.fleetId, finding.data]))

        assert.deepEqual(Object.keys(found).map(Number), [6], 'the fleets out of reach: F6, one jump from its flag bridge')
        assert.deepEqual([found[6].flagBridge, found[6].jumps, found[6].reach], [true, 1, 0], 'F6')
      },
    },
    {
      id: 'link-range',
      name: 'a child headquarters outside its parent\'s reach is reported at that link, and the fleet under it stops at the parent though it is in the parent\'s reach',
      run: async () => {
        const result = await review()
        const links = Object.fromEntries(findingsOf(result, 'link-range').map((finding) => [finding.commandId, finding.data]))
        const f7 = result.fleets.find((fleet) => fleet.id === 7).chain

        assert.deepEqual(Object.keys(links).map(Number).sort((a, b) => a - b), [6, 8], 'the links out of reach: Far (in system 7, Mid reaching 1-5) and Vacant off (in system 8, Top reaching 1-4)')
        assert.deepEqual([links[6].parentId, links[6].jumps, links[6].reach, links[6].capacity], [2, 4, 2, 8], 'Far: the parent, the jumps from it, its reach and the capacity that covers the link')
        assert.deepEqual([f7.links, f7.stop && f7.stop.commandId, f7.stop && f7.stop.reason, f7.stop && f7.stop.systemId], [[6], 2, 'out-of-range', 7], 'F7 passes Far and stops at Mid, asked at Far\'s system')
      },
    },
    {
      id: 'chain',
      name: 'each fleet\'s chain passes the commands worked by hand, stops where and why worked by hand, and carries the factor of the commands it passes',
      run: async () => {
        const result = await review()
        const chain = (id) => {
          const { links, stop } = result.fleets.find((fleet) => fleet.id === id).chain

          return [links, stop ? [stop.commandId, stop.reason] : null]
        }

        assert.deepEqual(chain(1), [[3], [2, 'junior']], 'F1: Low, then Mid is junior')
        assert.deepEqual(chain(2), [[], [4, 'junior']], 'F2: Junior is junior')
        assert.deepEqual(chain(11), [[], [8, 'vacant']], 'F11: Vacant off is vacant')
        assert.deepEqual(chain(12), [[1], null], 'F12, with no command, answers to Top and reaches the top')
        assert.deepEqual(chain(13), [[], [14, 'no-location']], 'F13: Nowhere has no headquarters')
        assert.equal(Math.abs(result.fleets.find((fleet) => fleet.id === 1).chain.multipliers.crewTraining - 1.05) < 1e-12, true, 'F1: the Crew Training factor of Low (1.2 at a Naval share of 0.25 is 1.05)')
        assert.equal(result.fleets.find((fleet) => fleet.id === 1).chain.multipliers.survey, 1, 'F1: no Survey factor')
      },
    },
    {
      id: 'type-fit',
      name: 'a survey fleet under a Patrol command is reported, marked estimated, and one under a Survey command is not',
      run: async () => {
        const found = findingsOf(await review(), 'type-fit')

        assert.deepEqual(found.map((finding) => [finding.fleetId, finding.estimated, finding.data.share]), [[9, true, 'Survey']], 'the type-fit findings')
      },
    },
    {
      id: 'other-findings',
      name: 'the empty command, the command with no headquarters and the loop are reported, and no other finding',
      run: async () => {
        const result = await review()
        const kinds = (kind) => findingsOf(result, kind).map((finding) => finding.commandId).sort((a, b) => a - b)

        assert.deepEqual(kinds('empty'), [10], 'the empty commands')
        assert.deepEqual(kinds('no-location'), [14], 'the commands with no headquarters')
        assert.deepEqual(kinds('loop'), [12, 13], 'the commands in a loop')
        assert.deepEqual(result.findings.length, 2 + 3 + 2 + 1 + 1 + 1 + 1 + 2, 'every finding: 2 vacant, 3 junior, 2 links, 1 fleet, 1 type, 1 empty, 1 with no headquarters, 2 in a loop')
        assert.deepEqual(result.notEvaluated.map((item) => [item.subject, item.id]), [['command', 12], ['command', 13]], 'only the loop is not evaluated')
      },
    },
    {
      id: 'unknown',
      name: 'a holder or a captain whose rank is not stored makes the command and every one above it not evaluated, listed apart, never a junior holder',
      run: async () => {
        const holder = await review({ officers: replaceOfficer(4, null) })
        const notEvaluated = (result) => result.notEvaluated.filter((item) => item.subject === 'command' && item.id !== 12 && item.id !== 13).map((item) => [item.id, item.check])

        assert.deepEqual(findingsOf(holder, 'junior').map((finding) => finding.commandId).sort((a, b) => a - b), [2, 9], 'Junior, of unknown rank, is no junior finding')
        assert.deepEqual(notEvaluated(holder), [[1, 'required rank'], [4, 'holder']], 'Top (its child holder\'s rank) and Junior (its holder) are not evaluated')
        assert.equal(holder.fleets.find((fleet) => fleet.id === 2).chain.missing !== null, true, 'F2\'s chain is not evaluated')

        const captain = await review({ fleets: replaceCaptain(2, 'unranked') })

        assert.deepEqual(notEvaluated(captain), [[1, 'required rank'], [4, 'required rank']], 'a captain of no stored rank leaves Junior and Top not evaluated')
        assert.deepEqual(findingsOf(captain, 'junior').map((finding) => finding.commandId).sort((a, b) => a - b), [2, 9], 'and Junior is no junior finding')
      },
    },
    {
      id: 'root-fleets',
      name: 'a fleet with no command counts at the root, as the game attaches it: its captain raises the root\'s requirement in the review and in the shared loader of the chain alike',
      run: async () => {
        // Top over Mid; a fleet with no command whose captain is R2 and Mid's fleet with a captain of R6. Top requires R1 (above the R2 captain attached to it), not R4 (above Mid's R5), so its R2 holder is junior.
        const change = { commands: [[1, 'Top', 0, 1, 0, TYPE.general, 6, 1], [2, 'Mid', 1, 2, 0, TYPE.naval, 6, 1]], fleets: [[12, 0, 1, 2, false], [2, 2, 3, 6, false]], officers: [[1, 2, 12, 1], [2, 5, 12, 2]] }
        const result = await review(change)
        const database = await plantedDatabase(change)
        const admins = await mods['naval-admins'].loadNavalAdmins(database, { GameID: G, RaceID: R, bonusId: 1, share: 'CrewTraining' }).finally(() => database.close())

        assert.deepEqual([result.commands.get(1).required.priority, result.commands.get(2).required.priority], [1, 5], 'the review: Top and Mid')
        assert.deepEqual(findingsOf(result, 'junior').map((finding) => finding.commandId), [1], 'the review: Top\'s R2 holder is junior')
        assert.deepEqual([admins[1].Eligible, admins[2].Eligible], [false, true], 'the shared loader: Top\'s holder is not eligible, Mid\'s is')
      },
    },
    {
      id: 'self-parent',
      name: 'a command that is its own parent stands at the top in the review and in the shared loader alike: the fleet with no command counts at it',
      run: async () => {
        // The race of root-fleets with Top stored as its own parent.
        const change = { commands: [[1, 'Top', 1, 1, 0, TYPE.general, 6, 1], [2, 'Mid', 1, 2, 0, TYPE.naval, 6, 1]], fleets: [[12, 0, 1, 2, false], [2, 2, 3, 6, false]], officers: [[1, 2, 12, 1], [2, 5, 12, 2]] }
        const result = await review(change)
        const database = await plantedDatabase(change)
        const admins = await mods['naval-admins'].loadNavalAdmins(database, { GameID: G, RaceID: R, bonusId: 1, share: 'CrewTraining' }).finally(() => database.close())

        assert.equal(result.summary.root.id, 1, 'the review: Top is the root')
        assert.deepEqual(findingsOf(result, 'junior').map((finding) => finding.commandId), [1], 'the review: Top\'s R2 holder is junior')
        assert.deepEqual([admins[1].ParentCommandID, admins[1].Eligible, admins[2].Eligible], [0, false, true], 'the shared loader: Top has no parent and its holder is not eligible')
      },
    },
    {
      id: 'ladder-unknown',
      name: 'a race with no naval ranks leaves every command\'s eligibility in the shared loader unknown, with the reason, never false',
      run: async () => {
        const change = { commands: [[1, 'Top', 0, 1, 0, TYPE.general, 6, 1], [2, 'Mid', 1, 2, 0, TYPE.naval, 6, 1]], fleets: [[2, 2, 3, 6, false]], officers: [[1, 2, 12, 1], [2, 5, 12, 2]], ladder: false }
        const database = await plantedDatabase(change)
        const admins = await mods['naval-admins'].loadNavalAdmins(database, { GameID: G, RaceID: R, bonusId: 1, share: 'CrewTraining' }).finally(() => database.close())

        assert.deepEqual([admins[1].Eligible, admins[2].Eligible], [null, null], 'neither holder is known to be eligible or not')
        assert.ok(admins[1].Unknown && admins[2].Unknown, 'each says why')
      },
    },
    {
      id: 'warning',
      name: 'the Warnings page lists a naval administration whose commander is junior to the required rank, with the rank, and the fleets that lose the chain there',
      run: async () => {
        // The race of root-fleets: Top's R2 holder is junior to R1; the fleet with no command (12) and Mid's fleet (2), whose chain passes the effective Mid, both stop at Top.
        const change = { commands: [[1, 'Top', 0, 1, 0, TYPE.general, 6, 1], [2, 'Mid', 1, 2, 0, TYPE.naval, 6, 1]], fleets: [[12, 0, 1, 2, false], [2, 2, 3, 6, false]], officers: [[1, 2, 12, 1], [2, 5, 12, 2]] }
        const result = await review(change)
        const database = await plantedDatabase(change)
        const warning = mods['warnings/administration'].checks.find((item) => item.key === 'junior-naval-administrations')
        const rows = await warning.read({ GameID: G, RaceID: R, database, count: String, unknown: (names) => ({ names }) }).finally(() => database.close())
        const names = new Map(result.fleets.map((fleet) => [fleet.id, fleet.name]))

        assert.deepEqual(rows.map((row) => row.id), ['admin:1'], 'only Top is listed')
        assert.equal(rows[0].cells.required, result.rankName(1), 'the required rank is the top rank')
        assert.ok(rows[0].cells.fleets.startsWith('2: ') && [12, 2].every((id) => rows[0].cells.fleets.includes(names.get(id))), `both fleets lose the chain at Top: ${rows[0].cells.fleets}`)
        assert.equal(rows[0].unevaluated, undefined, 'the row is a warning, not a row not evaluated')
      },
    },
    {
      id: 'export',
      name: 'the CSV and the Markdown hold one row for each finding and each row not evaluated, in order, with its command and fleet',
      run: async () => {
        const result = await review()
        const expected = [...result.findings.map((finding) => [finding.label, String(finding.commandId ?? ''), String(finding.fleetId ?? '')]), ...result.notEvaluated.map((item) => ['Not evaluated', item.subject === 'command' ? String(item.id) : '', item.subject === 'fleet' ? String(item.id) : ''])]
        const records = strictRecords(mods['naval-review'].reviewCsv(result)).filter((record) => record.length > 1)
        const header = records[0]
        const at = (name) => header.indexOf(name)
        const csv = records.slice(1).map((record) => [record[at('Finding')], record[at('Command ID')], record[at('Fleet ID')]])
        const markdown = mods['naval-review'].reviewMarkdown(result, 'Empire').split('\n').filter((line) => /^\| (?!Finding |---|Rank |R\d)/.test(line))

        assert.deepEqual(csv, expected, 'the CSV rows')
        assert.equal(markdown.length, expected.length, 'the Markdown rows')
      },
    },
    {
      id: 'save-oracle',
      name: 'on each save every command requires the rank the oracle gives, and the vacant commands and those with nothing under them are those SQL gives',
      run: async () => {
        for (const save of saves) {
          const raw = new sqlite3.Database(path.join(root, save.file), sqlite3.OPEN_READONLY)
          const database = adapter(raw)

          try {
            const ids = { GameID: save.game, RaceID: save.race }
            const model = await mods['naval-hierarchy'].loadNavalHierarchy(database, ids)
            const result = await mods['naval-review'].loadNavalReview(database, ids, model)
            const oracle = await oracleOf(database, save.game, save.race)
            const got = Object.fromEntries(Object.keys(oracle.required).map((id) => [id, result.commands.get(Number(id)).required.priority]))

            assert.deepEqual(got, oracle.required, `${save.file}: the required ranks`)
            assert.deepEqual(findingsOf(result, 'vacant').map((finding) => finding.commandId).sort((a, b) => a - b), oracle.vacant, `${save.file}: the vacant commands`)
            assert.deepEqual(findingsOf(result, 'empty').map((finding) => finding.commandId).sort((a, b) => a - b), oracle.empty, `${save.file}: the commands with nothing under them`)

            const junior = findingsOf(result, 'junior').map((finding) => finding.commandId)
            const holders = await database.all(`select c.CommandID as id, r.Priority as priority from FCT_Commander c join FCT_Ranks r on r.RankID = c.RankID where c.GameID = ${save.game} and c.RaceID = ${save.race} and c.CommandType = 12 and c.RetireStatus = 0 and c.Prisoner = 0`)

            assert.equal(sameSet(junior, holders.filter((row) => oracle.required[row.id] !== undefined && oracle.required[row.id] !== null && row.priority > oracle.required[row.id]).map((row) => row.id)), true, `${save.file}: the junior holders`)
          } finally {
            await database.close()
          }
        }
      },
    },
  ]
}

// The faults, each made in one module: [name, module, from, to, the checks that must fail].
const FAULTS = [
  ['two ranks for one', 'minerals', 'const higher = (priority) => (priorities.has(priority - 1) ? priority - 1 : priority)', 'const higher = (priority) => (priorities.has(priority - 2) ? priority - 2 : priority)', ['required-ranks', 'save-oracle']],
  ['the minimum is ignored', 'minerals', 'required[admin.NavalAdminCommandID] = own > admin.MinimumRankPriority && priorities.has(admin.MinimumRankPriority) ? admin.MinimumRankPriority : own', 'required[admin.NavalAdminCommandID] = own', ['required-ranks', 'junior']],
  ['the child holder\'s rank is ignored', 'minerals', ', ...below.map((child) => child.RankPriority).filter(Number.isFinite))', ')', ['required-ranks', 'junior']],
  ['the parent is asked at the fleet\'s system', 'naval-review', '      location = command.range.locationId\n', '      location = location ?? command.range.locationId\n', ['link-range']],
  ['a flag bridge is given its type\'s reach', 'naval-review', '      range.reach = 0\n', '      range.reach = navalAdminRadius({ ShipID: 0, HeadquartersLevel: 1, Radius: radius })\n', ['reach', 'fleet-range']],
  ['a junior holder is read as effective', 'naval-review', "command.standing = command.holder.priority <= command.required.priority ? 'effective' : 'junior'", "command.standing = 'effective'", ['junior', 'chain']],
  ['a holder of unknown rank is read as junior', 'naval-review', 'const priority = officer && known(officer.Priority) ? officer.Priority : null', 'const priority = officer && known(officer.Priority) ? officer.Priority : Infinity', ['unknown']],
  ['auto-assign is read the other way', 'naval-review', 'autoAssign: command.row.AutoAssign === 1 ? true : command.row.AutoAssign === 0 ? false : null', 'autoAssign: command.row.AutoAssign === 0 ? true : command.row.AutoAssign === 1 ? false : null', ['vacant']],
  ['the lost fleets are only those directly under the command', 'naval-review', "const brokenHere = (id) => navy.filter((fleet) => fleet.chain.stop && fleet.chain.stop.commandId === id && (fleet.chain.stop.reason === 'vacant' || fleet.chain.stop.reason === 'junior'))", "const brokenHere = (id) => navy.filter((fleet) => fleet.directId === id && fleet.chain.stop && fleet.chain.stop.commandId === id && (fleet.chain.stop.reason === 'vacant' || fleet.chain.stop.reason === 'junior'))", ['junior']],
  ['a candidate one rank too junior', 'naval-review', 'known(officer.Priority) && officer.Priority <= priority)', 'known(officer.Priority) && officer.Priority <= priority + 1)', ['junior']],
  ['the covering capacity is doubled', 'naval-review', '  return 2 ** (base - 1)\n', '  return 2 ** base\n', ['reach', 'link-range']],
  ['the share is left out of the factor', 'naval-review', ': product * (1 + (value - 1) * share)', ': product * value', ['chain']],
  ['a fleet with no command is left out of the root in the shared loader', 'naval-admins', 'const id = byId[row.NavalAdminCommandID] ? row.NavalAdminCommandID : rootId', 'const id = byId[row.NavalAdminCommandID] ? row.NavalAdminCommandID : undefined', ['root-fleets']],
  ['the warning lists the vacant commands instead of the junior ones', 'warnings/administration', ".filter((finding) => finding.kind === 'junior')", ".filter((finding) => finding.kind === 'vacant')", ['warning']],
  ['the warning names no fleet that loses the chain', 'warnings/administration', 'fleets: fleetsCell(finding.data.lostFleets)', 'fleets: fleetsCell([])', ['warning']],
  ['a race with no naval ladder reads its holders as not eligible', 'naval-admins', 'Eligible: ladder.length ?', 'Eligible: true ?', ['ladder-unknown']],
  ['a command that is its own parent is not the root in the shared loader', 'naval-admins', 'if (admin.ParentCommandID === admin.NavalAdminCommandID) {', 'if (false) {', ['self-parent']],
]

let checks = 0
let failures = 0

const check = (name, ok, detail = '') => {
  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`)
}

// The modules as the checks call them: the review's functions behind `through`, so a throw of the code under test is its failure, never the harness's.
const subjectOf = (mods) => ({ ...mods, 'naval-review': subjectModule(mods['naval-review']) })

const main = async () => {
  const mods = await loadUtilities(UTILITIES, { stubs: STUBS })
  const baseline = await runChecks(checksOf(subjectOf(mods), SAVES), {})

  judged(baseline, 'the baseline')
  baseline.forEach((result) => check(`${result.id}: ${result.name}`, result.ok, result.ok ? '' : result.detail.slice(0, 600)))

  if (mutating()) {
    console.log('\nPlanted faults: each must fail the checks it names')

    const only = (process.argv.find((argument) => argument.startsWith('--only=')) || '').slice('--only='.length)

    for (const [name, file, from, to, fails] of FAULTS.filter(([name]) => !only || name.includes(only))) {
      const text = fs.readFileSync(path.join(root, 'src', 'renderer', 'utilities', `${file}.js`), 'utf8')
      const planted = await loadUtilities(UTILITIES, { stubs: STUBS, sources: { [file]: patched(`${file}.js`, text, from, to) } })
      const results = await runChecks(checksOf(subjectOf(planted), SAVES), {})

      check(`fault caught: ${name}`, caughtBy(judged(results, name), fails, { name }), `fails ${fails.join(', ')}`)
    }
  }

  console.log(`\n${checks - failures} of ${checks} checks passed`)
  process.exit(failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(error instanceof HarnessError ? 2 : 2)
})
