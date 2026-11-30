/*
  Checks the Sorium harvester rule against a save: for every harvester ship of one race it recomputes the annual potential and the fuel one harvesting step can add from the save's own rows, compares the stored inputs it can (the racial rate, the class module and tank totals, the deposit accessibility, the tank level) and compares the Fuel & Maintenance page's own figures (utilities/logistics.js harvesterReport, harvesterBasis, harvesterObtainable and harvesterAdminBonus, fed by the page's own query) with the rule.

  node scripts/check-harvesters.js [<save> --race <RaceID>] [--years <n>] [--since <earlier save>] [--list]
  bun scripts/check-harvesters.js --planted [--no-mutations]

  A save may be named by its path or by the letter of the played saves of the registry (scripts/lib/fixtures.js: A, B, C1 or C2), whose race the letter gives too, so the gate reads the campaigns the same way it reads the orbit pair (--since takes a letter as well).

  Two kinds of result stay apart. Rule verification: the rule below is the game's per-step harvesting rule, the one the earlier line worked out (docs/plans/backlog/evidence/AE-079-01.md § 2); the worked cases at the end run it on in-memory rows and the stored-input checks compare it with what the game wrote. Observed reconciliation: --since reads an earlier save of the same campaign and replays the construction cycles between the two from the increment ledger, to see whether a ship's fuel gain is what the rule predicts; a ship that moved, or whose tank is full, or that cannot be told from a transfer, gives no clean observation, and when none is clean the check says so.

  A stored value the rule does not reproduce, a page figure that differs from the rule, and a worked case that fails are mismatches and set exit code 1. The page follows the rule on the undamaged module and tank counts, the body found by coordinates, any room in the tanks, the root command for a fleet without one, and an unknown output where the body is unsurveyed, so no page difference is explained away: the explained classes that remain are only the stored-input ones (a deposit raised outside the game, fuel above the capacity of damaged tanks).

  --years sets the horizon of the obtainable-output column (default 1). --list prints one line per ship. Read-only: the save is opened read-only and nothing is written.

  --planted checks the drain of a harvester into its fleet and the two harvester lines of the fuel balance, on in-memory copies of the fixture (scripts/lib/fixtures.js) in which a harvester fleet is planted by SQL at a surveyed gas giant that no fleet of the race holds: a harvester of one module whose class is a tanker with a Transfer - Fuel system and 250,000 L of tanks, and a store of 30,000,000 L whose class is not a tanker; every other ship of the race has the refuel status None. The page (pages/logistics.vue, its reads and its computed figures, utilities/logistics.js and utilities/fuel-donors.js as loaded by scripts/lib/page-loader.js) is compared with an oracle written here: the rule's step of each other harvester (`harvestStep`), the planted harvester's figure worked from the rows by hand (its rate held to the deposit, to its own room plus the smaller of the store's free room and its class rate over the year, and to its tanks emptied to the class minimum once per construction cycle), each body's total held to its deposit. Cases: the player's case (drained, its full rate and not its 250,000 L), the refuel status None, a queued order, a standing order and a conditional order (the drain not known, the Made total a minimum), a save without the standing orders table (not known, counted on the Fuel per year tile), a full store, the Fleet Tankers-only fleet, a subfleet status against another and the same subfleet, a rate under 20,000 LPH against a store over 20 HS, a transfer rate and a per-cycle tank cap that bind, a deposit that binds, a deposit the save does not give (no figure, drained or not), the full-rate line, and a save without FCT_Ship.RefuelStatus (every drain unknown, the figure held to the ship's own tanks, the drain marked). One case reads a played save, saves/AuroraDB-331-watem-harvestbalance.db, where it is (UNSUPPORTED where it is not, the faults only it catches counted on the last line as not run): the save's harvester of the Fleet Tankers status at exactly 20,000 LPH, found by SQL, drained into the other tankers of its fleet, one over 20 HS, its year and the balance against the same oracle. Each planted fault must fail a check it names by a wrong value; --no-mutations runs the checks alone.
*/
const fs = require('fs')
const path = require('path')
const sqlite3 = require('sqlite3')
const { loadUtilities } = require('./lib/utilities')
const { fuelServiceTruth } = require('./lib/fuel-service-oracle')
const { FIXTURE, PLAYED, PLAYED_NEXT, PLAYED_C1, PLAYED_C2, fixturePath } = require('./lib/fixtures')

// Game constants of the rule: component type ids (harvester, fuel storage), the Sorium material id, the commander's Mining bonus id, the ship command type, body types that can be harvested, the race type of the Ancients, litres per tonne of Sorium and seconds per year, and the racial rate a race has before it researches a better one.
const HARVESTER_TYPE = 32
const FUEL_STORAGE_TYPE = 3
const SORIUM = 8
const MINING_BONUS = 6
const SHIP_COMMAND = 1
const GAS_BODY_TYPES = [4, 5]
const ANCIENTS = 6
const FUEL_RACIAL_RATE_TECH_TYPE = 32
const BASE_RACIAL_RATE = 40000
const LITRES_PER_TON = 2000
const SECONDS_PER_YEAR = 31536000
const RELATIVE_TOLERANCE = 1e-9
const ABSOLUTE_TOLERANCE = 1e-6
const APP_RULES = ['logistics.harvesterOutput', 'logistics.harvesterObtainable']

// The played saves of the registry, lettered as docs/WORKFLOW.md and scripts/check-orbit-two-saves.js name them: the gate reads A, B and the pair B to C1. A letter gives the file and the race, since a named save needs its race named as well.
const NAMED_SAVES = { A: PLAYED, B: PLAYED_NEXT, C1: PLAYED_C1, C2: PLAYED_C2 }
const namedPath = (name) => path.resolve(__dirname, '..', NAMED_SAVES[name].file)

const fail = (message) => {
  console.error(message)
  process.exit(2)
}

const parseArguments = (argv) => {
  const options = { save: null, race: null, years: 1, since: null, list: false, planted: false }

  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index]

    if (argument === '--race') {
      options.race = Number(argv[++index])
    } else if (argument === '--years') {
      options.years = Number(argv[++index])
    } else if (argument === '--since') {
      options.since = argv[++index]
    } else if (argument === '--list') {
      options.list = true
    } else if (argument === '--planted') {
      options.planted = true
    } else if (argument === '--no-mutations' || argument.startsWith('--only=')) {
      // A quick run of the gate passes --no-mutations to every invocation; only --planted plants faults, and --only narrows its checks.
    } else if (argument.startsWith('--')) {
      fail(`Unknown option ${argument}`)
    } else {
      options.save = argument
    }
  }

  // A letter of the registry names the played save and its race; any other value is the path of a save.
  if (options.save && NAMED_SAVES[options.save]) {
    options.race = Number.isInteger(options.race) ? options.race : NAMED_SAVES[options.save].raceId
    options.save = namedPath(options.save)
  }

  if (options.since && NAMED_SAVES[options.since]) {
    options.since = namedPath(options.since)
  }

  // No save named: the fixture of scripts/lib/fixtures.js and its player race (a named save needs its race named as well).
  if (!options.save) {
    options.save = fixturePath()
    options.race = Number.isInteger(options.race) ? options.race : FIXTURE.raceId
  }

  if (!options.save || !Number.isInteger(options.race) || !(options.years > 0)) {
    fail('Usage: node scripts/check-harvesters.js [<save> --race <RaceID>] [--years <n>] [--since <earlier save>] [--list]')
  }

  return options
}

const open = (file) => new Promise((resolve, reject) => {
  if (!fs.existsSync(file)) {
    reject(new Error(`No such save: ${file}`))
    return
  }

  const database = new sqlite3.Database(file, sqlite3.OPEN_READONLY, (error) => (error ? reject(error) : resolve(database)))
})

const all = (database, sql, parameters = []) => new Promise((resolve, reject) => {
  database.all(sql, parameters, (error, rows) => (error ? reject(error) : resolve(rows)))
})

const loadApp = async () => {
  const { logistics, minerals, crew, 'naval-admins': navalAdmins, provenance: registry, 'design-rules': designRules, 'fuel-donors': fuelDonors, capabilities } = await loadUtilities(['logistics', 'minerals', 'crew', 'naval-admins', 'provenance', 'design-rules', 'fuel-donors', 'capabilities'])

  return { ...logistics, crewFraction: crew.crewFraction, navalAdminChainBonus: minerals.navalAdminChainBonus, loadNavalAdmins: navalAdmins.loadNavalAdmins, registry, roundHalfEven: designRules.roundHalfEven, fuelDonors, loadFormulaVersion: capabilities.loadFormulaVersion, LINE_SIGNATURE: capabilities.LINE_SIGNATURE, STATED_FORMULA_VERSION: capabilities.STATED_FORMULA_VERSION }
}

// The page's own harvesters query, read from its source so the check compares what the page runs, not a copy of it.
const pageQuery = (game, race) => {
  const source = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'renderer', 'pages', 'logistics.vue'), 'utf8')
  const match = source.match(/database\.query\(`(select FCT_Fleet\.FleetID, FCT_Fleet\.FleetName, FCT_Fleet\.ParentCommandID as NavalAdminCommandID[^`]*)`\)/)

  if (!match) {
    throw new Error('pages/logistics.vue no longer holds the harvesters query this check reads; update the pageQuery pattern')
  }

  const sql = match[1].replace(/\$\{this\.GameID\}/g, String(game)).replace(/\$\{this\.RaceID\}/g, String(race))

  if (sql.includes('${')) {
    throw new Error('The harvesters query of pages/logistics.vue has a placeholder this check does not fill')
  }

  return sql
}

const close = (a, b) => Math.abs(a - b) <= Math.max(ABSOLUTE_TOLERANCE, RELATIVE_TOLERANCE * Math.max(Math.abs(a), Math.abs(b)))

const format = (value) => (typeof value === 'number' && !Number.isInteger(value) ? Number(value.toPrecision(10)) : value)

// The rule. `modules` are the undamaged harvester modules, `rate` the racial litres per module and year, `commander` the ship commander's Mining bonus (1 without one), `admin` the naval admin chain's multiplier, `accessibility` the deposit's (null when unknown).

// A module-count share: the game scales by crew only while the crew is below the class's, and never above 1.
const crewFraction = (crew, classCrew) => (crew < classCrew ? crew / classCrew : 1)

// Litres a year with the tanks unconstrained: null while the accessibility is unknown, never 0.
const annualPotential = ({ modules, rate, commander, admin, crew, classCrew, accessibility }) => (accessibility === null ? null : modules * rate * commander * crewFraction(crew, classCrew) * accessibility * admin)

// One harvesting step of `years`, in the order the game applies it: a ship with no undamaged module or no room does nothing (room is capacity minus fuel, strictly positive), the step is capped by the Sorium left in tonnes times 2,000 and then by the room. `perYear` and `depositTons` may be null: the step is then unknown, not 0.
const harvestStep = ({ modules, fuel, capacity, perYear, depositTons }, years) => {
  if (!(modules > 0)) {
    return { litres: 0, limit: 'no undamaged module' }
  }

  if (!(fuel < capacity)) {
    return { litres: 0, limit: 'tanks full' }
  }

  if (perYear === null || depositTons === null) {
    return { litres: null, limit: 'unknown' }
  }

  const room = capacity - fuel
  const wanted = perYear * years

  if (!(depositTons > 0)) {
    return { litres: 0, limit: 'no Sorium' }
  }

  const litres = Math.min(wanted, depositTons * LITRES_PER_TON, room)

  return { litres, limit: litres === room ? 'tank room' : litres === depositTons * LITRES_PER_TON ? 'deposit' : 'rate' }
}

// The accessibility the game writes after a deposit falls below half its original amount (rounded half to even to 2 decimals).
const declinedAccessibility = (roundHalfEven, { amount, half, original }) => roundHalfEven((original - 0.1) * (amount / half) + 0.1, 2)

class Report {
  constructor (title, ruleIds = [], scope = '') {
    this.title = title
    this.ruleIds = ruleIds
    this.scope = scope
    this.checked = 0
    this.same = 0
    this.mismatches = []
    this.explained = []
    this.notes = []
  }

  // `kind`: 'decimal' (tolerance) or 'exact'. A difference is explained when `explain()` gives a reason, otherwise it is a mismatch.
  compare (row, field, stored, computed, kind, explain) {
    this.checked++

    if (kind === 'decimal' ? close(Number(stored), Number(computed)) : stored === computed) {
      this.same++
      return
    }

    const entry = { id: row.id, name: row.name, field, stored: format(stored), computed: format(computed) }
    const reason = explain ? explain() : null

    if (reason) {
      this.explained.push({ ...entry, reason })
    } else {
      this.mismatches.push(entry)
    }
  }

  print (registry) {
    const rules = this.ruleIds.length ? this.ruleIds.map((id) => {
      const rule = registry.getRule(id)

      return rule ? `${id}: ${rule.verification}, game ${rule.versions.join(', ')}` : `${id}: not registered`
    }).join('; ') : this.scope

    console.log(`${this.title} [${rules}]: ${this.checked} checked, ${this.same} equal, ${this.explained.length} explained, ${this.mismatches.length} mismatches`)

    for (const note of this.notes) {
      console.log(`  note: ${note}`)
    }

    for (const entry of this.mismatches) {
      console.log(`  MISMATCH ${entry.id} "${entry.name}" ${entry.field}: stored ${entry.stored}, computed ${entry.computed}`)
    }

    const reasons = new Map()

    for (const entry of this.explained) {
      const key = `${entry.field} | ${entry.reason}`

      reasons.set(key, (reasons.get(key) || []).concat(entry))
    }

    for (const [key, entries] of reasons) {
      const sample = entries[0]

      console.log(`  explained x${entries.length} ${key} (first: ${sample.id} "${sample.name}", ${sample.stored} against ${sample.computed})`)
    }
  }
}

const query = (database, sql, parameters) => all(database, sql, parameters)

// Everything the rule needs of one race's harvesters, from one save.
const loadWorld = async (database, raceId, app) => {
  const [race] = await query(database, 'select RaceID, GameID, RaceName, NPR, SpecialNPRID, FuelProduction from FCT_Race where RaceID = :race', { ':race': raceId })

  if (!race) {
    throw new Error(`The save has no race ${raceId}`)
  }

  const parameters = { ':game': race.GameID, ':race': race.RaceID }
  const [game] = await query(database, 'select GameID, GameName, GameTime, LastGrowthTime, MinConstructionPeriod from FCT_Game where GameID = :game', { ':game': race.GameID })
  const formulaVersion = await app.loadFormulaVersion({ query: (sql) => all(database, sql).then((rows) => [rows]) })
  const [tech] = await query(database, 'select max(FCT_TechSystem.AdditionalInfo) as Rate, count(*) as Techs from FCT_RaceTech inner join FCT_TechSystem on FCT_TechSystem.TechSystemID = FCT_RaceTech.TechID where FCT_RaceTech.GameID = :game and FCT_RaceTech.RaceID = :race and FCT_TechSystem.TechTypeID = ' + FUEL_RACIAL_RATE_TECH_TYPE, parameters)
  const components = await query(database, 'select FCT_ClassComponent.ClassID, FCT_ClassComponent.ComponentID, FCT_ClassComponent.NumComponent, FCT_ShipDesignComponents.ComponentTypeID, FCT_ShipDesignComponents.ComponentValue from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.GameID = :game and FCT_ClassComponent.ClassID in (select ShipClassID from FCT_ShipClass where GameID = :game and RaceID = :race) and FCT_ShipDesignComponents.ComponentTypeID in (' + HARVESTER_TYPE + ', ' + FUEL_STORAGE_TYPE + ')', parameters)
  const classes = new Map((await query(database, 'select ShipClassID, ClassName, Crew, Harvesters, FuelCapacity from FCT_ShipClass where GameID = :game and RaceID = :race', parameters)).map((row) => [row.ShipClassID, { ...row, harvesterRows: [], tankRows: [] }]))

  for (const component of components) {
    classes.get(component.ClassID)[component.ComponentTypeID === HARVESTER_TYPE ? 'harvesterRows' : 'tankRows'].push(component)
  }

  const ships = await query(database, 'select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.Fuel, FCT_Ship.CurrentCrew, FCT_Ship.ShipClassID, FCT_Ship.DistanceTravelled, FCT_Fleet.FleetID, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Fleet.OrbitBodyID, FCT_Fleet.ParentCommandID from FCT_Ship inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.GameID = :game and FCT_Ship.RaceID = :race and FCT_Ship.ShippingLineID = 0 order by FCT_Ship.ShipID', parameters)
  const harvesterShips = ships.filter((ship) => {
    const shipClass = classes.get(ship.ShipClassID)

    return shipClass && (shipClass.Harvesters > 0 || shipClass.harvesterRows.length > 0)
  })
  const damaged = new Map()

  for (const row of await query(database, 'select ShipID, ComponentID, Number from FCT_DamagedComponent where GameID = :game order by rowid', { ':game': race.GameID })) {
    damaged.set(row.ShipID, (damaged.get(row.ShipID) || []).concat(row))
  }

  const commanders = new Map((await query(database, 'select FCT_Commander.CommandID as ShipID, FCT_CommanderBonuses.BonusValue from FCT_Commander inner join FCT_CommanderBonuses on FCT_CommanderBonuses.CommanderID = FCT_Commander.CommanderID and FCT_CommanderBonuses.BonusID = ' + MINING_BONUS + ' where FCT_Commander.RaceID = :race and FCT_Commander.CommandType = ' + SHIP_COMMAND, { ':race': race.RaceID })).map((row) => [row.ShipID, row.BonusValue]))
  const bodies = await query(database, 'select SystemBodyID, SystemID, BodyTypeID, Xcor, Ycor, Name from FCT_SystemBody where GameID = :game and BodyTypeID in (' + GAS_BODY_TYPES.join(', ') + ') order by SystemBodyID', { ':game': race.GameID })
  const bodyTypes = new Map((await query(database, 'select SystemBodyID, BodyTypeID from FCT_SystemBody where GameID = :game and SystemBodyID in (select OrbitBodyID from FCT_Fleet where RaceID = :race)', parameters)).map((row) => [row.SystemBodyID, row.BodyTypeID]))
  const deposits = new Map((await query(database, 'select SystemBodyID, Amount, Accessibility, HalfOriginalAmount, OriginalAcc from FCT_MineralDeposit where GameID = :game and MaterialID = ' + SORIUM, { ':game': race.GameID })).map((row) => [row.SystemBodyID, row]))
  const surveyed = new Set((await query(database, 'select SystemBodyID from FCT_SystemBodySurveys where GameID = :game and RaceID = :race', parameters)).map((row) => row.SystemBodyID))
  const admins = await app.loadNavalAdmins({ query: (sql) => all(database, sql).then((rows) => [rows]) }, { GameID: race.GameID, RaceID: race.RaceID, bonusId: MINING_BONUS, share: 'Industrial' })
  const rootAdmin = Object.values(admins).find((admin) => !admin.ParentCommandID) || null

  return { race, game, formulaVersion, tech, classes, ships: harvesterShips, damaged, commanders, bodies, bodyTypes, deposits, surveyed, admins, rootAdmin, pageRows: new Map() }
}

// The page's rows for the race: the query of logistics.vue run on the save.
const loadPageRows = async (database, world) => new Map((await all(database, pageQuery(world.race.GameID, world.race.RaceID))).map((row) => [row.ShipID, row]))

// The undamaged count of one class component of a ship: the game takes the first damaged row of the component, and a ship without damage rows has every module.
const undamagedCount = (world, ship, row) => {
  const hit = (world.damaged.get(ship.ShipID) || []).find((damage) => damage.ComponentID === row.ComponentID)

  return row.NumComponent - (hit ? hit.Number : 0)
}

const bodyAt = (world, fleet) => world.bodies.filter((body) => Math.abs(body.Xcor - fleet.Xcor) < 1 && Math.abs(body.Ycor - fleet.Ycor) < 1)

// The rule's reading of one ship: its inputs from the save, the runtime state (what the game would do, whatever the race has surveyed) and the known state (what the race can know: output unknown on a body it has not surveyed).
const readShip = (world, ship, app) => {
  const shipClass = world.classes.get(ship.ShipClassID)
  const modules = shipClass.harvesterRows.reduce((sum, row) => sum + undamagedCount(world, ship, row), 0)
  const classModules = shipClass.harvesterRows.reduce((sum, row) => sum + row.NumComponent, 0)
  const capacity = shipClass.tankRows.reduce((sum, row) => sum + undamagedCount(world, ship, row) * row.ComponentValue, 0)
  const candidates = bodyAt(world, ship)
  const body = candidates[0] || null
  const deposit = body ? world.deposits.get(body.SystemBodyID) || null : null
  const known = body !== null && world.surveyed.has(body.SystemBodyID)
  const commander = world.commanders.has(ship.ShipID) ? world.commanders.get(ship.ShipID) : 1
  const command = ship.ParentCommandID || (world.rootAdmin ? world.rootAdmin.NavalAdminCommandID : 0)
  const admin = app.navalAdminChainBonus(world.admins, ship.SystemID, command)
  const input = { modules, rate: world.race.FuelProduction, commander, admin, crew: ship.CurrentCrew, classCrew: shipClass.Crew, accessibility: deposit ? deposit.Accessibility : null }
  const perYear = annualPotential(input)
  let status = 'works'

  if (world.race.SpecialNPRID === ANCIENTS) {
    status = 'ancients'
  } else if (!(modules > 0)) {
    status = 'no undamaged module'
  } else if (!(ship.Fuel < capacity)) {
    status = 'tanks full'
  } else if (!body) {
    status = 'no gas giant here'
  } else if (!deposit || !(deposit.Amount > 0)) {
    status = 'no Sorium'
  }

  return { id: ship.ShipID, name: ship.ShipName, ship, shipClass, modules, classModules, capacity, candidates, body, deposit, known, commander, admin, command, input, perYear, status, step: { modules, fuel: ship.Fuel, capacity, perYear, depositTons: deposit ? deposit.Amount : null } }
}

// The page's report as logistics.vue builds it: harvesterReport over every row of the page's query, for `years`. Its rows by ShipID.
const pageReport = (world, app, years) => new Map(app.harvesterReport([...world.pageRows.values()], { admins: world.admins, horizon: years, version: world.formulaVersion }).rows.map((row) => [row.ShipID, row]))

// The status a result of a rule carries for a version, written from the registry: the rule's own verification where the version is one it is registered for, an estimate otherwise (the helpers' `statusFor`, read independently of them).
const statusFor = (app, ruleId, version) => {
  const rule = app.registry.getRule(ruleId)

  return version !== null && rule.versions.includes(version) ? rule.verification : 'estimated'
}

// What the page shows of one ship, in the rule's three states: it works, it does not, or the output is unknown (an unsurveyed body, or a missing module or tank count).
const pageState = (page) => (page.unknown ? 'unknown' : page.limit === null ? 'idle' : 'works')

// The same three states for the rule: a body the race has not surveyed hides the deposit, so a ship that would otherwise be working or lack Sorium is unknown there.
const ruleState = (state) => (state.body && !state.known && (state.status === 'works' || state.status === 'no Sorium') ? 'unknown' : state.status === 'works' ? 'works' : 'idle')

// The litres of one step the page can show: 0 where the ship cannot work for a reason the race can see, null (unknown) over a body it has not surveyed, otherwise the rule's step.
const ruleLitres = (state, years) => (['ancients', 'no undamaged module', 'tanks full', 'no gas giant here'].includes(state.status) ? 0 : !state.known ? null : harvestStep(state.step, years).litres)

const reconcileShips = (world, read, app, reports, years) => {
  const report = pageReport(world, app, years)

  for (const state of read) {
    const row = report.get(state.id)

    reports.page.checked++

    if (!row) {
      reports.page.mismatches.push({ id: state.id, name: state.name, field: 'row', stored: '-', computed: 'a harvester ship the page query leaves out' })
      continue
    }

    reports.page.same++

    const rowId = { id: state.id, name: state.name }
    const pageRoom = row.capacity === null ? null : Math.max(0, row.capacity - row.Fuel)
    const ruleRoom = Math.max(0, state.capacity - state.ship.Fuel)

    reports.rate.compare(rowId, 'racial rate', row.FuelProduction, state.input.rate, 'decimal')
    reports.modules.compare(rowId, 'modules', row.Harvesters, state.modules, 'exact')
    reports.commander.compare(rowId, 'Mining bonus', row.MiningBonus, state.commander, 'decimal')
    reports.admin.compare(rowId, 'admin bonus', app.harvesterAdminBonus(world.admins, row), state.admin, 'decimal')
    reports.crew.compare(rowId, 'crew fraction', app.crewFraction(row), crewFraction(state.input.crew, state.input.classCrew), 'decimal')
    reports.accessibility.compare(rowId, 'accessibility', row.SoriumAccessibility, state.known && state.deposit ? state.deposit.Accessibility : state.known ? 0 : null, 'exact')
    reports.capacity.compare(rowId, 'tank capacity', row.capacity, state.capacity, 'exact')
    reports.room.compare(rowId, 'tank room', pageRoom, ruleRoom, 'exact')
    reports.body.compare(rowId, 'body', row.SystemBodyID || 0, state.body ? state.body.SystemBodyID : 0, 'exact')
    reports.status.compare(rowId, 'harvesting state', pageState(row), ruleState(state), 'exact')

    // The version the helpers were given is the one the capability loader states for the save: a result the page makes carries the status the registry gives that version (an unavailable result states no version).
    if (row.rate.status !== 'unavailable') {
      reports.version.compare(rowId, 'status of the rate', row.rate.status, statusFor(app, 'logistics.harvesterOutput', world.formulaVersion), 'exact')
    }

    if (row.obtainable.status !== 'unavailable') {
      reports.version.compare(rowId, 'status of the obtainable fuel', row.obtainable.status, statusFor(app, 'logistics.harvesterObtainable', world.formulaVersion), 'exact')
    }

    // The rate is compared wherever the race can see the deposit, tanks full or not; the unconstrained figure is the rate the harvester works at.
    if (state.known && state.deposit && state.perYear !== null) {
      reports.output.compare(rowId, 'annual rate', row.perYear, state.perYear, 'decimal')
    }

    reports.obtainable.compare(rowId, `obtainable over ${years} yr`, row.obtainableLitres, ruleLitres(state, years), 'decimal')
  }
}

const printShips = (read, years) => {
  for (const state of read) {
    const step = harvestStep(state.step, years)

    console.log(`  ${state.id} "${state.name}" ${state.status}: modules ${state.modules}/${state.classModules}, fuel ${format(state.ship.Fuel)}/${format(state.capacity)}, potential ${state.perYear === null ? 'unknown' : format(state.perYear)} L/yr, ${years} yr ${step.litres === null ? 'unknown' : format(step.litres)} L (${step.limit})`)
  }
}

// Stored inputs against the rule.
const checkStoredInputs = (world, app) => {
  const rate = new Report('racial rate', [], 'FCT_Race.FuelProduction against the best researched Fuel Production tech, or the base rate with none')
  const classes = new Report('class totals', [], 'FCT_ShipClass.Harvesters and FuelCapacity against the class components')
  const deposits = new Report('deposit accessibility', [], 'FCT_MineralDeposit.Accessibility against the original accessibility, and below half the original amount against the game\'s decline')
  const tanks = new Report('tank level', [], 'FCT_Ship.Fuel against the undamaged tank capacity')
  const researched = world.tech.Techs > 0 ? world.tech.Rate : BASE_RACIAL_RATE

  rate.compare({ id: world.race.RaceID, name: world.race.RaceName }, 'FuelProduction', world.race.FuelProduction, researched, 'decimal')
  rate.notes.push(`${world.tech.Techs} Fuel Production techs researched; ${world.tech.Techs > 0 ? `best ${world.tech.Rate}` : `none, the base ${BASE_RACIAL_RATE}`}; the harvester component's own ComponentValue is not used by the game`)

  const used = new Set(world.ships.map((ship) => ship.ShipClassID))

  for (const shipClass of world.classes.values()) {
    if (!used.has(shipClass.ShipClassID)) {
      continue
    }

    const row = { id: shipClass.ShipClassID, name: shipClass.ClassName }

    classes.compare(row, 'Harvesters', shipClass.Harvesters, shipClass.harvesterRows.reduce((sum, component) => sum + component.NumComponent, 0), 'exact')
    classes.compare(row, 'FuelCapacity', shipClass.FuelCapacity, shipClass.tankRows.reduce((sum, component) => sum + component.NumComponent * component.ComponentValue, 0), 'exact')
  }

  for (const [body, deposit] of world.deposits) {
    const row = { id: body, name: 'Sorium deposit' }
    const below = deposit.Amount < deposit.HalfOriginalAmount

    deposits.compare(row, 'Accessibility', deposit.Accessibility, below ? declinedAccessibility(app.roundHalfEven, { amount: deposit.Amount, half: deposit.HalfOriginalAmount, original: deposit.OriginalAcc }) : deposit.OriginalAcc, 'decimal', () => (!below && deposit.Accessibility > deposit.OriginalAcc ? 'above its original accessibility on a deposit not yet mined below half: the game only lowers accessibility, so it was raised outside the game (the modded sample\'s)' : null))
  }

  deposits.notes.push(`${[...world.deposits.values()].filter((deposit) => deposit.Amount < deposit.HalfOriginalAmount).length} of ${world.deposits.size} Sorium deposits are below half their original amount`)

  for (const state of world.ships.map((ship) => readShip(world, ship, app))) {
    tanks.compare({ id: state.id, name: state.name }, 'Fuel', state.ship.Fuel <= state.capacity + ABSOLUTE_TOLERANCE ? 'within' : 'above', 'within', 'exact', () => (state.capacity < state.shipClass.FuelCapacity ? 'above the capacity of the undamaged tanks, as damaged tanks leave it' : null))
  }

  return [rate, classes, deposits, tanks]
}

// The formula version the save's schema stands for, written from the schema here and not through the loader: the stated version when every column of the line signature is in its table, none otherwise.
const versionByColumns = async (database, app) => {
  const present = await Promise.all(app.LINE_SIGNATURE.map(async (field) => {
    const [table, column] = field.split('.')

    return (await query(database, `select count(*) as n from pragma_table_info('${table}') where name = '${column}'`))[0].n === 1
  }))

  return present.every(Boolean) ? app.STATED_FORMULA_VERSION : null
}

// The formula version the page's own loader (`loadFormulaVersion`, utilities/capabilities.js) states for a schema made in memory that holds exactly `fields` ('Table.Column'): the read the Logistics page makes, over a save that is only its columns.
const loadedVersion = async (app, fields) => {
  const database = new sqlite3.Database(':memory:')
  const tables = new Map()

  for (const field of fields) {
    const [table, column] = field.split('.')

    tables.set(table, [...(tables.get(table) || []), column])
  }

  await new Promise((resolve, reject) => database.exec([...tables].map(([table, columns]) => `create table ${table} (${columns.join(', ')});`).join(' '), (error) => (error ? reject(error) : resolve())))

  try {
    return await app.loadFormulaVersion({ query: (sql) => all(database, sql).then((rows) => [rows]) })
  } finally {
    await new Promise((resolve) => database.close(resolve))
  }
}

// Worked cases on synthetic in-memory rows, labelled as such: each has its expected value written out by hand and must hold, or the check fails. Where the page's helper gives a different answer for the same case, `page` records it (a known gap, not a failure).
const workedCases = async (app) => {
  const cases = []
  // The version the page's rules are registered for: the in-memory cases below are worked under it, as under a save the rules hold for.
  const ruleVersion = app.registry.getRule('logistics.harvesterOutput').versions[0]
  const add = (name, actual, expected, kind = 'exact') => cases.push({ name, actual, expected, kind })
  const base = { modules: 10, fuel: 0, capacity: 1000000, perYear: 400000, depositTons: 1000 }
  const step = (overrides, years = 1) => harvestStep({ ...base, ...overrides }, years)
  const potential = (overrides) => annualPotential({ modules: 10, rate: 40000, commander: 1, admin: 1, crew: 100, classCrew: 100, accessibility: 1, ...overrides })
  const row = (overrides) => ({ ClassCrew: 100, CurrentCrew: 100, Harvesters: 10, ClassHarvesters: 10, FuelProduction: 40000, MiningBonus: 1, SoriumAccessibility: 1, SoriumAmount: 1000, Surveyed: 1, SystemBodyID: 1, Fuel: 0, FuelCapacity: 1000000, ...overrides })
  // The page's helpers on the same case: its basis and the step over `years` (with the version the rules are registered for unless given).
  const page = (overrides, years = 1, version = ruleVersion) => {
    const basis = app.harvesterBasis(row(overrides), { version })

    return { basis, taken: app.harvesterObtainable(basis, years, version) }
  }
  const root = { 1: { NavalAdminCommandID: 1, SystemID: 5, ParentCommandID: 0, BonusValue: 1.2, Share: 0.05, Eligible: true, Systems: new Set([5]) } }

  add('full tanks: the step is exactly 0', step({ fuel: 1000000 }).litres, 0)
  add('full tanks: the limit named is the tanks', step({ fuel: 1000000 }).limit, 'tanks full')
  add('fuel above the capacity (damaged tanks): the step is 0', step({ fuel: 1200000 }).litres, 0)
  add('1 L of room, a huge rate: the step is exactly 1 L', step({ fuel: 999999, perYear: 4e9 }).litres, 1)
  add('99.95% full, a huge rate: the step is the 500 L of room, not 0', step({ fuel: 999500, perYear: 4e9 }).litres, 500)
  add('600,000 L of room under a 400,000 L step: the rate limits', step({ fuel: 400000 }).limit, 'rate')
  add('300,000 L of room under a 400,000 L step: the tank room limits', step({ fuel: 700000 }).litres, 300000)
  add('deposit exhaustion: 0.5 t left caps the step at 1,000 L', step({ depositTons: 0.5 }).litres, 1000)
  add('deposit exhaustion: the limit named is the deposit', step({ depositTons: 0.5 }).limit, 'deposit')
  add('an exhausted deposit (0 t): the step is 0', step({ depositTons: 0 }).litres, 0)
  add('a quarter year at 400,000 L a year: 100,000 L', step({}, 0.25).litres, 100000)
  add('one module: 40,000 L a year at accessibility 1', potential({ modules: 1 }), 40000)
  add('one module at accessibility 0.5 and a 1.5 commander: 30,000 L a year', potential({ modules: 1, accessibility: 0.5, commander: 1.5 }), 30000)
  add('damaged modules: 7 of 10 undamaged give 280,000 L a year', potential({ modules: 7 }), 280000)
  add('every module damaged: the step is 0 and the limit says so', step({ modules: 0 }).limit, 'no undamaged module')
  add('uncharted body: the potential is unknown (null), not 0', potential({ accessibility: null }), null)
  add('uncharted body: the step is unknown (null), not 0', step({ perYear: null, depositTons: null }).litres, null)
  add('crew at 50%: half the output', potential({ crew: 50 }), 200000)
  add('crew above the class crew: capped at the full output', potential({ crew: 150 }), 400000)
  add('class crew 0: the full output, no division by 0', potential({ classCrew: 0, crew: 0 }), 400000)
  add('naval admin 1.2 at a 5% share in range: 1.01', app.navalAdminChainBonus(root, 5, 1), 1.01, 'decimal')
  add('naval admin out of range: 1', app.navalAdminChainBonus(root, 6, 1), 1)
  add('Mining bonus and admin multiply: 10 modules, 1.5 and 1.01: 606,000 L a year', potential({ commander: 1.5, admin: 1.01 }), 606000, 'decimal')
  add('the accessibility decline: 0.7 original, a quarter of the half amount left: 0.25', declinedAccessibility(app.roundHalfEven, { amount: 25, half: 100, original: 0.7 }), 0.25, 'decimal')

  // The page's helpers on the cases that used to differ, each held to the rule's answer.
  add('page: full tanks: 0 litres, "Tanks full"', `${page({ Fuel: 1000000 }).taken.litres} ${page({ Fuel: 1000000 }).basis.idle}`, '0 Tanks full')
  add('page: 1 L of room, a huge rate: exactly 1 L', page({ Fuel: 999999, FuelProduction: 4e8 }).taken.litres, 1)
  add('page: 99.95% full, a huge rate: the 500 L of room, not "Tanks full"', page({ Fuel: 999500, FuelProduction: 4e8 }).taken.litres, 500)
  add('page: 600,000 L of room under a 400,000 L step: the rate limits', page({ Fuel: 400000 }).taken.limit, 'rate')
  add('page: 300,000 L of room under a 400,000 L step: the tanks limit, 300,000 L', `${page({ Fuel: 700000 }).taken.litres} ${page({ Fuel: 700000 }).taken.limit}`, '300000 tanks')
  add('page: 0.5 t left: 1,000 L, the deposit limits', `${page({ SoriumAmount: 0.5 }).taken.litres} ${page({ SoriumAmount: 0.5 }).taken.limit}`, '1000 deposit')
  add('page: an exhausted deposit (0 t): 0 litres, "No Sorium"', `${page({ SoriumAmount: 0 }).taken.litres} ${page({ SoriumAmount: 0 }).basis.idle}`, '0 No Sorium')
  add('page: a quarter year at 400,000 L a year: 100,000 L', page({}, 0.25).taken.litres, 100000)
  add('page: one module: 40,000 L a year', page({ Harvesters: 1 }).basis.perYear, 40000)
  add('page: damaged modules, 7 of 10 undamaged: 280,000 L a year', page({ Harvesters: 7 }).basis.perYear, 280000)
  add('page: every module damaged: 0 litres, "No working module"', `${page({ Harvesters: 0 }).taken.litres} ${page({ Harvesters: 0 }).basis.idle}`, '0 No working module')
  add('page: crew at 50%: 200,000 L a year', page({ CurrentCrew: 50 }).basis.perYear, 200000)
  add('page: crew above the class crew: 400,000 L a year', page({ CurrentCrew: 150 }).basis.perYear, 400000)
  add('page: class crew 0: 400,000 L a year', page({ ClassCrew: 0, CurrentCrew: 0 }).basis.perYear, 400000)
  add('page: uncharted body: the rate and the step are unknown (null), not 0', `${page({ Surveyed: 0, SoriumAmount: null, SoriumAccessibility: null }).basis.perYear} ${page({ Surveyed: 0, SoriumAmount: null, SoriumAccessibility: null }).taken.litres} ${page({ Surveyed: 0, SoriumAmount: null, SoriumAccessibility: null }).taken.result.status}`, 'null null unavailable')
  add('page: uncharted body with full tanks: exactly 0, which needs no deposit', page({ Surveyed: 0, SoriumAmount: null, SoriumAccessibility: null, Fuel: 1000000 }).taken.litres, 0)
  add('page: not at a gas giant: 0 litres, the rate unknown', `${page({ SystemBodyID: null, Surveyed: 0, SoriumAmount: null, SoriumAccessibility: null }).taken.litres} ${page({ SystemBodyID: null, Surveyed: 0, SoriumAmount: null, SoriumAccessibility: null }).basis.perYear}`, '0 null')
  add('page: unknown tank capacity (damaged-capacity data missing): the step is unknown, the rate and the fuel in the tanks stay', `${page({ FuelCapacity: null }).taken.litres} ${page({ FuelCapacity: null }).basis.perYear} ${page({ FuelCapacity: null }).basis.room}`, 'null 400000 null')
  add('page: unknown module count: the rate and the step are unknown', `${page({ Harvesters: null }).basis.perYear} ${page({ Harvesters: null }).taken.litres}`, 'null null')
  add('page: a result is confirmed for a version the rule is registered for and estimated for none', `${page({}).basis.rate.status} ${page({}, 1, null).basis.rate.status} ${page({}).taken.result.status} ${page({}, 1, null).taken.result.status}`, 'confirmed estimated confirmed estimated')
  add('page: the version the capability loader states for a save of the line gives the status the registry gives it', `${page({}, 1, app.STATED_FORMULA_VERSION).basis.rate.status} ${page({}, 1, app.STATED_FORMULA_VERSION).taken.result.status}`, `${statusFor(app, 'logistics.harvesterOutput', app.STATED_FORMULA_VERSION)} ${statusFor(app, 'logistics.harvesterObtainable', app.STATED_FORMULA_VERSION)}`)
  add('rules: both harvester rules are registered for the version the capability loader states for a save of the line', ['logistics.harvesterOutput', 'logistics.harvesterObtainable'].map((id) => app.registry.getRule(id).versions.join()).join(' '), `${app.STATED_FORMULA_VERSION} ${app.STATED_FORMULA_VERSION}`)
  add('page: a fleet with no command takes the root command: 1.01', app.harvesterAdminBonus(root, { SystemID: 5, NavalAdminCommandID: 0 }), 1.01, 'decimal')
  add('page: a fleet out of the root command\'s range: 1', app.harvesterAdminBonus(root, { SystemID: 6, NavalAdminCommandID: 0 }), 1)

  // A deposit of 0.75 t (1,500 L) shared by two ships that would each fill 400,000 L: the body's total is the deposit, not twice it.
  const shared = app.harvesterReport([row({ ShipID: 1, SoriumAmount: 0.75 }), row({ ShipID: 2, SoriumAmount: 0.75 })], { admins: {}, horizon: 1, version: ruleVersion })

  add('page: two ships over a 1,500 L deposit: the body gives 1,500 L, not 3,000 L', shared.litres, 1500)
  add('page: two ships over a deposit that cannot cover them: each is flagged', shared.rows.every((entry) => entry.overDeposit), true)

  // The version the page is given comes from the seven columns of the line signature and from nothing else: the pair of game columns (AllowCMC, AncientRelics) a save of the earlier line also carries is no alternative oracle.
  const pair = ['FCT_Game.AllowCMC', 'FCT_Game.AncientRelics']
  const signature = [...app.LINE_SIGNATURE]

  add('version: a save with the seven columns of the line signature states the stated version', await loadedVersion(app, [...pair, ...signature]), app.STATED_FORMULA_VERSION)
  add('version: a save with the old pair of columns and none of the seven (a save from before 3.0) states none', await loadedVersion(app, pair), null)
  add('version: a save lacking any one of the seven, the old pair present, states none, whichever column it lacks', (await Promise.all(signature.map((missing) => loadedVersion(app, [...pair, ...signature.filter((field) => field !== missing)])))).every((version) => version === null), true)
  add('version: the seven columns without the old pair still state the stated version', await loadedVersion(app, signature), app.STATED_FORMULA_VERSION)

  return cases
}

const printWorkedCases = (cases) => {
  let failed = 0

  console.log('worked cases (synthetic in-memory rows, not save rows):')

  for (const entry of cases) {
    const ok = entry.kind === 'decimal' ? close(entry.actual, entry.expected) : entry.actual === entry.expected

    failed += ok ? 0 : 1
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${entry.name}: ${format(entry.actual)}${ok ? '' : ` (expected ${entry.expected})`}`)
  }

  console.log(`  ${cases.length} cases, ${failed} failed`)

  return failed
}

// The construction cycles between two saves of one campaign: a cycle runs at the first increment more than MinConstructionPeriod after the last one, and sets LastGrowthTime. Replaying the newer save's ledger from the earlier save's LastGrowthTime must end at the newer save's. The save writes the ledger before its last increment, so the save's own GameTime is added as the final increment when it is past the ledger's tail (a pair whose last cycle ran at the save's GameTime needs it).
const replayCycles = async (older, newer, gameId) => {
  const [olderGame] = await query(older, 'select GameTime, LastGrowthTime, MinConstructionPeriod from FCT_Game where GameID = :game', { ':game': gameId })
  const [newerGame] = await query(newer, 'select GameTime, LastGrowthTime, MinConstructionPeriod from FCT_Game where GameID = :game', { ':game': gameId })
  const ledger = await query(newer, 'select GameTime from FCT_Increments where GameID = :game order by IncrementID', { ':game': gameId })

  if (!ledger.length || newerGame.GameTime > ledger[ledger.length - 1].GameTime) {
    ledger.push({ GameTime: newerGame.GameTime })
  }

  const [olderLedger] = await query(older, 'select count(*) as n, max(GameTime) as t from FCT_Increments where GameID = :game', { ':game': gameId })
  const prefix = ledger.length >= olderLedger.n && ledger[olderLedger.n - 1] && ledger[olderLedger.n - 1].GameTime === olderLedger.t
  let last = olderGame.LastGrowthTime
  const cycles = []

  for (const increment of ledger) {
    if (increment.GameTime > olderGame.LastGrowthTime && increment.GameTime - last > newerGame.MinConstructionPeriod) {
      cycles.push(increment.GameTime - last)
      last = increment.GameTime
    }
  }

  return { cycles, prefix, reproduced: last === newerGame.LastGrowthTime, olderGame, newerGame, lastReplayed: last }
}

// The observed reconciliation: each ship of the race in both saves, compared stationary-to-stationary, with the Sorium the deposits lost as a second, independent channel. A ship that travelled (burn), was refitted, changed its module count or sits over a deposit below half its original amount (the accessibility moves) is left out. The rule is run over the replayed cycles from the older tank level: a ship whose result is the capacity only shows the cap (the cycles' unconstrained output is a bound, not a value), one whose result differs from the stored fuel shows fuel moved by something the save does not record (a transfer: the rule cannot be wrong in the same direction for a ship that ends full), and only a ship below its capacity at both ends whose stored fuel equals the prediction is a clean observation.
const observe = async (database, olderDatabase, world, app, options) => {
  const gameId = world.race.GameID
  const older = await loadWorld(olderDatabase, options.race, app).catch((error) => ({ error }))

  if (older.error) {
    return { available: false, reason: `the earlier save has no readable race ${options.race}: ${older.error.message}`, lines: [] }
  }

  if (older.race.GameID !== gameId) {
    return { available: false, reason: `the earlier save's game ${older.race.GameID} is not the save's ${gameId}`, lines: [] }
  }

  const replay = await replayCycles(olderDatabase, database, gameId)
  const years = replay.cycles.reduce((sum, dt) => sum + dt, 0) / SECONDS_PER_YEAR
  const lines = [`earlier save: game time ${replay.olderGame.GameTime}, newer ${replay.newerGame.GameTime}; the earlier ledger is ${replay.prefix ? '' : 'NOT '}a prefix of the newer; ${replay.cycles.length} construction cycles replayed (${format(years)} yr), the replay ${replay.reproduced ? 'reproduces' : 'does NOT reproduce'} the newer LastGrowthTime ${replay.newerGame.LastGrowthTime} (replayed ${replay.lastReplayed})`]

  if (!replay.prefix || !replay.reproduced) {
    return { available: false, reason: 'the two saves are not one ledger or the cycles do not replay, so no cycle length is known', lines }
  }

  const before = new Map(older.ships.map((ship) => [ship.ShipID, readShip(older, ship, app)]))
  const counts = { shared: 0, moved: 0, refit: 0, different: 0, declining: 0, capped: 0, startedBelow: 0, boundHolds: 0, clean: 0, lost: 0, gained: 0 }
  const verdicts = []
  const bodies = new Map()

  for (const ship of world.ships) {
    const state = readShip(world, ship, app)
    const earlier = before.get(ship.ShipID)

    if (!earlier) {
      continue
    }

    counts.shared++

    if (earlier.ship.ShipClassID !== ship.ShipClassID) {
      counts.refit++
      continue
    }

    if (earlier.ship.DistanceTravelled !== ship.DistanceTravelled || earlier.ship.OrbitBodyID !== ship.OrbitBodyID) {
      counts.moved++
      continue
    }

    if (state.input.modules !== earlier.input.modules) {
      counts.different++
      continue
    }

    if (!state.deposit || !earlier.deposit || state.deposit.Amount < state.deposit.HalfOriginalAmount || earlier.deposit.Amount < earlier.deposit.HalfOriginalAmount || state.deposit.Accessibility !== earlier.deposit.Accessibility) {
      counts.declining++
      continue
    }

    let fuel = earlier.ship.Fuel

    for (const dt of replay.cycles) {
      fuel += harvestStep({ ...state.step, fuel, depositTons: Number.MAX_VALUE }, dt / SECONDS_PER_YEAR).litres
    }

    const observed = ship.Fuel
    const full = (value) => value >= state.capacity - ABSOLUTE_TOLERANCE
    const ceiling = state.perYear * years
    const body = bodies.get(state.body.SystemBodyID) || { id: state.body.SystemBodyID, taken: (earlier.deposit.Amount - state.deposit.Amount) * LITRES_PER_TON, net: 0, ceiling: 0, ships: 0 }

    body.net += observed - earlier.ship.Fuel
    body.ceiling += ceiling
    body.ships++
    bodies.set(body.id, body)

    if (full(fuel) && full(observed)) {
      counts.capped++
      counts.startedBelow += full(earlier.ship.Fuel) ? 0 : 1
      counts.boundHolds += observed - earlier.ship.Fuel <= ceiling + ABSOLUTE_TOLERANCE ? 1 : 0
      verdicts.push({ ship, kind: `refilled to the capacity ${format(state.capacity)} L from ${format(earlier.ship.Fuel)} L; the gain ${format(observed - earlier.ship.Fuel)} L is within the unconstrained ${format(ceiling)} L (the cap observed, the rate only bounded)` })
    } else if (close(fuel, observed)) {
      counts.clean++
      verdicts.push({ ship, kind: `reproduced: predicted ${format(fuel)} L, stored ${format(observed)} L from ${format(earlier.ship.Fuel)} L over ${replay.cycles.length} cycles` })
    } else if (observed < fuel) {
      counts.lost++
      verdicts.push({ ship, kind: `${format(fuel - observed)} L below the prediction ${format(fuel)} L (stored ${format(observed)} L, from ${format(earlier.ship.Fuel)} L): fuel left the ship by a transfer the save does not record` })
    } else {
      counts.gained++
      verdicts.push({ ship, kind: `${format(observed - fuel)} L above the prediction ${format(fuel)} L (stored ${format(observed)} L, from ${format(earlier.ship.Fuel)} L): the rule cannot give this; a transfer in, or a rate above the rule's` })
    }
  }

  lines.push(`ships in both saves ${counts.shared}: refitted ${counts.refit}, travelled (burn) ${counts.moved}, module count changed ${counts.different}, over a deposit below half its amount or whose accessibility changed ${counts.declining}; compared ${counts.capped + counts.clean + counts.lost + counts.gained}: ended at the capacity as predicted ${counts.capped} (${counts.startedBelow} started below it; the gain within the unconstrained bound on ${counts.boundHolds}), reproduced exactly below the capacity ${counts.clean}, below the prediction (fuel transferred away) ${counts.lost}, above it ${counts.gained}`)

  const others = new Map((await query(database, 'select FCT_Fleet.OrbitBodyID as SystemBodyID, count(*) as Ships from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and FCT_ShipClass.Harvesters > 0 inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.GameID = :game and FCT_Ship.RaceID <> :race group by FCT_Fleet.OrbitBodyID', { ':game': gameId, ':race': options.race })).map((row) => [row.SystemBodyID, row.Ships]))

  for (const body of bodies.values()) {
    const away = body.taken - body.net

    lines.push(`body ${body.id}: ${format(body.taken)} L of Sorium taken from the deposit, the ${body.ships} compared ships' tanks gained ${format(body.net)} L, so ${format(away)} L left the tanks by transfer or was taken by the ${others.get(body.id) || 0} other-race harvesters there; the unconstrained ceiling of those ships is ${format(body.ceiling)} L`)
  }

  for (const verdict of verdicts.filter((entry) => !entry.kind.startsWith('refilled')).concat(verdicts.filter((entry) => entry.kind.startsWith('refilled')).slice(0, 3))) {
    lines.push(`${verdict.ship.ShipID} "${verdict.ship.ShipName}": ${verdict.kind}`)
  }

  const reason = counts.clean > 0 ? null : counts.capped + counts.lost + counts.gained > 0 ? 'no compared ship ends below its capacity with a stored level the cycles reproduce: the tanks fill within the gap (the cap is observed, the rate only bounded) and the ships that do not end full lost fuel by transfers' : 'no stationary ship over a known deposit above half its amount is in both saves'

  return { available: counts.clean > 0, reason, lines, counts }
}

// The fuel service of the race's ships as the Logistics page reads it (utilities/fuel-donors.js loadFuelDonors, fed by the page's own database call shape), against SQL written here: the fuel aboard and the class minimum of every ship, the Transfer - Fuel systems each class mounts and each ship has left after damage, the tanker total against the sum the Fuel stock figure takes, every harvester ship among the rows, and the permission each ship gets against the gates read straight from the rows.
const checkFuelService = async (database, world, app) => {
  const report = new Report('fuel service on the page', ['fuelService.stored', 'fuelService.gameMinimum', 'fuelService.eligibleSurplus', 'fuelService.donor'])
  const { GameID, RaceID } = world.race
  const adapter = { query: async (sql) => [await all(database, sql)] }
  const rows = await app.fuelDonors.loadFuelDonors(adapter, { GameID, RaceID })
  const byShip = await fuelServiceTruth((sql) => all(database, sql), { GameID, RaceID })
  // A figure that may be unknown is compared exactly when either side is null: a tolerance would read nothing as 0.
  const kindOf = (stored, computed) => (stored === null || computed === null ? 'exact' : 'decimal')
  const tankers = [...byShip.values()].filter((row) => row.tanker === 1 && row.capacity > 0)
  const known = tankers.filter((row) => row.fuel !== null)
  // The sum of the fuel the save states: 0 with no counted tanker, unknown when counted tankers exist and none states any.
  const tankerSum = tankers.length === 0 ? 0 : known.length ? known.reduce((sum, row) => sum + row.fuel, 0) : null
  const donorReport = app.fuelDonors.tankerReport(rows, { version: world.formulaVersion })

  report.compare({ id: 'all', name: 'every tanker' }, 'the tanker total against the sum of the fuel aboard', donorReport.totals.stored.value, tankerSum, kindOf(donorReport.totals.stored.value, tankerSum))
  report.compare({ id: 'all', name: 'every tanker' }, 'the number of counted tankers', donorReport.totals.ships, tankers.length, 'exact')

  for (const ship of world.ships) {
    report.compare({ id: ship.ShipID, name: ship.ShipName }, 'the harvester has a row of the fuel service', rows.some((row) => row.ShipID === ship.ShipID && row.Harvester === 1), true, 'exact')
  }

  for (const row of rows) {
    const expected = byShip.get(row.ShipID)
    const id = { id: row.ShipID, name: row.ShipName }
    const donor = app.fuelDonors.fuelDonor(row)

    report.compare(id, 'the fuel aboard', row.Fuel, expected.fuel, kindOf(row.Fuel, expected.fuel))
    report.compare(id, 'the class minimum', row.MinimumFuel, expected.minimum, kindOf(row.MinimumFuel, expected.minimum))
    report.compare(id, 'the Transfer - Fuel systems of the class', row.TransferSystems, expected.systems, 'exact')
    report.compare(id, 'the Transfer - Fuel systems left', row.UndamagedTransfer, expected.left, 'exact')
    report.compare(id, 'the stored fuel of the result', donor.stored, expected.fuel, kindOf(donor.stored, expected.fuel))
    report.compare(id, 'the permission', donor.permission, expected.permission, 'exact')
    report.compare(id, 'the eligible surplus', donor.eligibleSurplus, expected.surplus, kindOf(donor.eligibleSurplus, expected.surplus))
  }

  return report
}

// ---------- the drain of a harvester into its fleet, on planted copies of the fixture (--planted) ----------

const PLANT = { game: FIXTURE.gameId, race: FIXTURE.raceId, harvesterClass: 990001, storeClass: 990002, fleet: 990001, harvester: 990011, store: 990012, order: 990021 }
// The type IDs the planting needs: Transfer - Fuel. The harvester and fuel storage types are the rule's own above.
const TRANSFER_TYPE = 61
const HOURS_PER_YEAR = 8760
const RENDERER = path.resolve(__dirname, '..', 'src', 'renderer')
const PLANT_FILES = { util: path.join(RENDERER, 'utilities', 'logistics.js'), donors: path.join(RENDERER, 'utilities', 'fuel-donors.js'), page: path.join(RENDERER, 'pages', 'logistics.vue') }
const PLANT_KEYS = { util: 'utilities/logistics', donors: 'utilities/fuel-donors', page: 'pages/logistics' }
const PLANT_STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}
const PLANT_THEME = 'export const chartTheme = () => ({ categorical: [], ink: "", inkMuted: "", primary: "" }); export const withAlpha = (color) => color; export const patternImage = () => null; export const seriesIdentity = () => null'
const PLANT_STORE = { getters: { 'capabilities/blockedBonuses': new Set(), 'capabilities/report': () => null, 'capabilities/result': {}, config: { get: () => 'Tick' } }, state: { RaceNPR: false }, dispatch: async () => {} }
// The page's reads the harvester figures and the fuel balance rest on, and the inputs that are in.
const PLANT_READS = ['formulaVersion', 'colonies', 'populationProductionModifiers', 'navalAdmins', 'harvesters', 'harvesterFleets']
const PLANT_LOADED = ['colonies', 'maintenanceShips', 'harvesters', 'burn', 'shipFuel', 'navalAdmins', 'populationProductionModifiers', 'formulaVersion', 'harvesterFleets']

let fixtureBytes = null

// A fresh in-memory copy of the fixture, writable, never the file.
const fixtureCopy = () => {
  const { Database } = require('bun:sqlite')

  fixtureBytes = fixtureBytes || fs.readFileSync(fixturePath())

  return Database.deserialize(fixtureBytes)
}

// The copy as the sqlite3 handle the rule's readers above take (`all(database, sql, parameters, callback)`).
const sqlite3Like = (database) => ({ all: (sql, parameters, callback) => { try { callback(null, database.query(sql).all(...(Array.isArray(parameters) ? parameters : [parameters]))) } catch (error) { callback(error) } } })

// The planted fleet, with `changes` to the default (the player's case): the harvester's refuel status, harvester modules, tank component value and count, fuel aboard, class rate and minimum, subfleet; the store's tank value and count, fuel, designation, refuel status and subfleet; a queued order; a Sorium amount of the body in tonnes; a column of FCT_Ship dropped.
const plantDrain = (database, changes = {}) => {
  const plan = { status: 1, modules: 1, tankValue: 250000, tankCount: 1, fuel: 100000, rate: 30000, minimum: 0, subfleet: 0, storeTankValue: 10000000, storeTankCount: 3, storeFuel: 5000000, storeTanker: 0, storeStatus: 0, storeSubfleet: 0, order: false, standing: false, conditional: false, sorium: null, drop: null, dropTable: null, ...changes }
  const one = (sql) => {
    const row = database.query(sql).get()

    if (!row) {
      throw new Error(`the fixture has no row for the planting: ${sql}`)
    }

    return row
  }
  const run = (sql) => database.run(sql)
  const { game, race } = PLANT
  const source = one(`select FCT_Ship.ShipID, FCT_Ship.ShipClassID, FCT_Ship.FleetID from FCT_Ship where FCT_Ship.GameID = ${game} and FCT_Ship.RaceID = ${race} and FCT_Ship.ShippingLineID = 0 and FCT_Ship.ShipClassID in (select FCT_ClassComponent.ClassID from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ShipDesignComponents.ComponentTypeID = ${HARVESTER_TYPE}) order by FCT_Ship.ShipID limit 1`)
  const body = one(`select FCT_SystemBody.SystemBodyID, FCT_SystemBody.SystemID, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor from FCT_SystemBody inner join FCT_MineralDeposit on FCT_MineralDeposit.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_MineralDeposit.MaterialID = ${SORIUM} inner join FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodySurveys.RaceID = ${race} where FCT_SystemBody.GameID = ${game} and FCT_SystemBody.BodyTypeID in (${GAS_BODY_TYPES.join(', ')}) and FCT_MineralDeposit.Amount > 0 and FCT_MineralDeposit.Accessibility > 0 and not exists (select 1 from FCT_Fleet where FCT_Fleet.RaceID = ${race} and abs(FCT_Fleet.Xcor - FCT_SystemBody.Xcor) < 1 and abs(FCT_Fleet.Ycor - FCT_SystemBody.Ycor) < 1) and not exists (select 1 from FCT_SystemBody as VIR_Other where VIR_Other.SystemBodyID <> FCT_SystemBody.SystemBodyID and VIR_Other.BodyTypeID in (${GAS_BODY_TYPES.join(', ')}) and abs(VIR_Other.Xcor - FCT_SystemBody.Xcor) < 1 and abs(VIR_Other.Ycor - FCT_SystemBody.Ycor) < 1) order by FCT_MineralDeposit.Amount desc, FCT_SystemBody.SystemBodyID limit 1`)
  const component = (type, value) => one(`select SDComponentID from FCT_ShipDesignComponents where ComponentTypeID = ${type}${value === undefined ? '' : ` and ComponentValue = ${value}`} order by SDComponentID limit 1`).SDComponentID
  const parts = (classId, rows) => rows.forEach(([componentId, count]) => run(`insert into FCT_ClassComponent (GameID, ClassID, ComponentID, NumComponent, ChanceToHit, ElectronicCTH) values (${game}, ${classId}, ${componentId}, ${count}, 0, 0)`))
  const crew = one(`select Crew from FCT_ShipClass where ShipClassID = ${source.ShipClassID}`).Crew

  run(`update FCT_Ship set RefuelStatus = 0 where GameID = ${game} and RaceID = ${race}`)
  run(`create temp table VIR_Class as select * from FCT_ShipClass where ShipClassID = ${source.ShipClassID}`)
  run(`update VIR_Class set ShipClassID = ${PLANT.harvesterClass}, ClassName = 'Planted harvester', FuelTanker = 1, RefuellingRate = ${plan.rate}, MinimumFuel = ${plan.minimum}, FuelCapacity = ${plan.tankValue * plan.tankCount}, Harvesters = ${plan.modules}`)
  run('insert into FCT_ShipClass select * from VIR_Class')
  run(`update VIR_Class set ShipClassID = ${PLANT.storeClass}, ClassName = 'Planted store', FuelTanker = ${plan.storeTanker}, RefuellingRate = 0, MinimumFuel = 0, FuelCapacity = ${plan.storeTankValue * plan.storeTankCount}, Harvesters = 0`)
  run('insert into FCT_ShipClass select * from VIR_Class')
  run('drop table VIR_Class')
  parts(PLANT.harvesterClass, [[component(HARVESTER_TYPE), plan.modules], [component(FUEL_STORAGE_TYPE, plan.tankValue), plan.tankCount], [component(TRANSFER_TYPE), 1]])
  parts(PLANT.storeClass, [[component(FUEL_STORAGE_TYPE, plan.storeTankValue), plan.storeTankCount]])
  run(`create temp table VIR_Fleet as select * from FCT_Fleet where FleetID = ${source.FleetID}`)
  run(`update VIR_Fleet set FleetID = ${PLANT.fleet}, FleetName = 'Planted fleet', SystemID = ${body.SystemID}, Xcor = ${body.Xcor}, Ycor = ${body.Ycor}, LastXcor = ${body.Xcor}, LastYcor = ${body.Ycor}, OrbitBodyID = ${body.SystemBodyID}`)
  run('insert into FCT_Fleet select * from VIR_Fleet')
  run('drop table VIR_Fleet')
  run(`create temp table VIR_Ship as select * from FCT_Ship where ShipID = ${source.ShipID}`)
  run(`update VIR_Ship set ShipID = ${PLANT.harvester}, ShipName = 'Planted harvester', ShipClassID = ${PLANT.harvesterClass}, FleetID = ${PLANT.fleet}, Fuel = ${plan.fuel}, RefuelStatus = ${plan.status}, SubFleetID = ${plan.subfleet}, CurrentCrew = ${crew}`)
  run('insert into FCT_Ship select * from VIR_Ship')
  run(`update VIR_Ship set ShipID = ${PLANT.store}, ShipName = 'Planted store', ShipClassID = ${PLANT.storeClass}, Fuel = ${plan.storeFuel}, RefuelStatus = ${plan.storeStatus}, SubFleetID = ${plan.storeSubfleet}`)
  run('insert into FCT_Ship select * from VIR_Ship')
  run('drop table VIR_Ship')

  if (plan.order) {
    run('create temp table VIR_Order as select * from FCT_MoveOrders limit 1')
    run(`update VIR_Order set MoveOrderID = ${PLANT.order}, GameID = ${game}, RaceID = ${race}, FleetID = ${PLANT.fleet}, MoveOrder = 1`)
    run('insert into FCT_MoveOrders select * from VIR_Order')
    run('drop table VIR_Order')
  }

  if (plan.standing) {
    run(`insert into FCT_FleetStandingOrder (FleetID, StandingOrderID, Priority, GameID) values (${PLANT.fleet}, 1, 1, ${game})`)
  }

  if (plan.conditional) {
    run('create temp table VIR_Conditional as select * from FCT_FleetConditionalOrder limit 1')
    run(`update VIR_Conditional set FleetID = ${PLANT.fleet}, GameID = ${game}`)
    run('insert into FCT_FleetConditionalOrder select * from VIR_Conditional')
    run('drop table VIR_Conditional')
  }

  if (plan.dropTable) {
    run(`drop table ${plan.dropTable}`)
  }

  if (plan.sorium !== null) {
    run(`update FCT_MineralDeposit set Amount = ${plan.sorium} where SystemBodyID = ${body.SystemBodyID} and MaterialID = ${SORIUM}`)
  }

  if (plan.drop) {
    run(`alter table FCT_Ship drop column ${plan.drop}`)
  }

  return { plan, body, cycle: one(`select MinConstructionPeriod from FCT_Game where GameID = ${game}`).MinConstructionPeriod, storeSize: one(`select Size from FCT_ShipClass where ShipClassID = ${PLANT.storeClass}`).Size }
}

// The texts of the page and its two modules, with `edits` ({ target, from, to }) made: a planted fault, or none.
const plantTexts = (edits = []) => {
  const { patched, plantedPatch } = require('./lib/mutant-source')
  const texts = Object.fromEntries(Object.entries(PLANT_FILES).map(([key, file]) => [key, fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')]))

  edits.forEach((edit) => {
    texts[edit.target] = (edit.planted ? plantedPatch : patched)(PLANT_FILES[edit.target], texts[edit.target], edit.from, edit.to)
  })

  return texts
}

// The page's options loaded once for each set of texts.
const loadedPages = new WeakMap()

// The Logistics page mounted on a planted copy (or on a played save, `ids` naming its game and race), with the reads the harvester figures and the fuel balance rest on run.
const plantedPage = async (texts, database, ids = PLANT) => {
  const { loadPage, instantiate } = require('./lib/page-loader')

  if (!loadedPages.has(texts)) {
    loadedPages.set(texts, loadPage('pages/logistics', { stubs: PLANT_STUBS, modules: { 'components/charts/theme': PLANT_THEME, 'mixins/load-state': null }, sources: Object.fromEntries(Object.entries(PLANT_KEYS).map(([key, name]) => [name, texts[key]])) }))
  }

  const options = await loadedPages.get(texts)
  const loader = { query: async (sql) => [database.query(sql).all()] }
  const vm = instantiate(options, { $store: PLANT_STORE, database: loader, GameID: ids.game, RaceID: ids.race, data: { loadErrors: Object.fromEntries(PLANT_LOADED.map((key) => [key, null])) } })

  for (const key of PLANT_READS) {
    await vm.runAsync(key)
  }

  return vm
}

// The oracle of a planted copy: the rule's reading of every harvester of the race (`readShip`), the planted harvester's inputs read by SQL, and the store's free room.
const plantedOracle = async (database, planted, app) => {
  const handle = sqlite3Like(database)
  const world = await loadWorld(handle, PLANT.race, app)
  const read = world.ships.map((ship) => readShip(world, ship, app))
  const harvester = read.find((state) => state.id === PLANT.harvester)
  const store = database.query(`select Fuel from FCT_Ship where ShipID = ${PLANT.store}`).get()

  return { world, read, harvester, storeRoom: planted.plan.storeTankValue * planted.plan.storeTankCount - store.Fuel }
}

// The planted harvester's year drained into its fleet, worked from the rows: its rate held to the deposit, to its own room plus the smaller of the store's free room and its class rate over the year, and to its tanks, the first lump into the room it has and each later one into tanks emptied to the class minimum. [litres, the bound that holds].
const drainedYear = (oracle, planted) => {
  const { harvester } = oracle
  const room = harvester.capacity - harvester.ship.Fuel
  const throughput = planted.plan.rate * HOURS_PER_YEAR
  const cycles = SECONDS_PER_YEAR / planted.cycle
  const bounds = [['tanks', room + (cycles - 1) * (harvester.capacity - planted.plan.minimum)], [oracle.storeRoom <= throughput ? 'fleet tanks' : 'transfer rate', room + Math.min(oracle.storeRoom, throughput)], ['deposit', harvester.deposit.Amount * LITRES_PER_TON], ['rate', harvester.perYear]]
  const litres = Math.min(...bounds.map(([, value]) => value))

  return [litres, bounds.find(([, value]) => value === litres)[0]]
}

// The fuel balance's two harvester figures by the oracle: each body's harvesters, held together to its deposit, the harvester `harvesterId` (the planted one unless named) at `plantedLitres` (the rest by the rule's step), and the full rate (every harvester that works or has full tanks at its rate). Null while a figure is not known.
const balanceOracle = (oracle, plantedLitres, harvesterId = PLANT.harvester) => {
  const bodies = new Map()

  oracle.read.filter((state) => state.body).forEach((state) => {
    const body = bodies.get(state.body.SystemBodyID) || { made: 0, full: 0, deposit: state.known && state.deposit ? state.deposit.Amount * LITRES_PER_TON : null, unknown: 0 }
    const litres = state.id === harvesterId ? plantedLitres : ruleLitres(state, 1)

    if (litres === null) {
      body.unknown++
    } else {
      body.made += litres
    }

    if ((state.status === 'works' || state.status === 'tanks full') && state.known) {
      body.full += state.perYear
    }

    bodies.set(state.body.SystemBodyID, body)
  })

  const held = (key) => [...bodies.values()].reduce((sum, body) => sum + (body.deposit === null ? body[key] : Math.min(body[key], body.deposit)), 0)

  return { made: held('made'), full: held('full'), unknown: [...bodies.values()].reduce((sum, body) => sum + body.unknown, 0) }
}

// A played save with a harvester whose class is a tanker with a 20,000 LPH Transfer - Fuel system and whose refuel status is Fleet Tankers, in a fleet with other tankers of no refuel status. Not in the registry of scripts/lib/fixtures.js; the check that reads it runs where the file is.
const PLAYED_SAVE = path.resolve(__dirname, '..', 'saves', 'AuroraDB-331-watem-harvestbalance.db')
const FLEET_TANKERS = 3

// The played case found in the save by SQL: every harvester ship whose class is a tanker at 20,000 LPH and whose refuel status is Fleet Tankers (the case wants one), and the other tankers of its fleet with no refuel status, the ships that status serves, each with its free room (its class tanks less its fuel), size in HS and damage rows.
const playedCase = (database) => {
  const harvesters = database.query(`select FCT_Ship.ShipID, FCT_Ship.FleetID, FCT_Ship.RaceID, FCT_Ship.GameID from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_ShipClass.Harvesters > 0 and FCT_ShipClass.FuelTanker = 1 and FCT_ShipClass.RefuellingRate = 20000 and FCT_Ship.RefuelStatus = ${FLEET_TANKERS}`).all()
  const harvester = harvesters[0] || null
  const recipients = harvester ? database.query(`select FCT_Ship.ShipID, FCT_ShipClass.FuelCapacity - FCT_Ship.Fuel as Room, FCT_ShipClass.Size, (select count(*) from FCT_DamagedComponent where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID) as Damaged from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_Ship.FleetID = ${harvester.FleetID} and FCT_Ship.ShipID <> ${harvester.ShipID} and FCT_ShipClass.FuelTanker = 1 and FCT_Ship.RefuelStatus = 0 order by FCT_Ship.ShipID`).all() : []

  return { harvesters, harvester, recipients, ids: harvester && { game: harvester.GameID, race: harvester.RaceID } }
}

// The played harvester's inputs by SQL, beside the rule's reading of the race's harvesters: the recipients' free room, and the harvester class's rate and minimum and the game's construction cycle in the shape `drainedYear` takes.
const playedOracle = async (database, played, app) => {
  const world = await loadWorld(sqlite3Like(database), played.harvester.RaceID, app)
  const read = world.ships.map((ship) => readShip(world, ship, app))
  const harvester = read.find((state) => state.id === played.harvester.ShipID)
  const limits = database.query(`select FCT_ShipClass.RefuellingRate, FCT_ShipClass.MinimumFuel, FCT_Game.MinConstructionPeriod from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Game on FCT_Game.GameID = FCT_Ship.GameID where FCT_Ship.ShipID = ${played.harvester.ShipID}`).get()

  return { world, read, harvester, storeRoom: played.recipients.reduce((sum, recipient) => sum + recipient.Room, 0), planted: { plan: { rate: limits.RefuellingRate, minimum: limits.MinimumFuel }, cycle: limits.MinConstructionPeriod } }
}

// One planted case: the copy with `changes`, the page on it and the oracle. `texts` is the page and its modules (a fault planted, or none).
const plantedCase = async (texts, app, changes = {}) => {
  const database = fixtureCopy()

  try {
    const planted = plantDrain(database, changes)
    const oracle = await plantedOracle(database, planted, app)
    const vm = await plantedPage(texts, database)
    const rows = vm.harvesterRows

    return { planted, oracle, vm, rows, row: rows.find((row) => row.ShipID === PLANT.harvester), totals: vm.fuelTotals, balance: vm.fuelBalance }
  } finally {
    database.close()
  }
}

// The rule's step of the planted harvester held to its own tanks: what it shows when it is not drained.
const ownTanksYear = (oracle) => harvestStep(oracle.harvester.step, 1).litres

const balanceLine = (seen, key) => {
  const line = seen.balance.flatMap((group) => group.lines).find((entry) => entry.key === key)

  return line ? line.value : undefined
}

// The Made total and the harvester line of the fuel balance against the oracle, with the planted harvester at `litres`.
const assertBalance = (assert, seen, litres, what) => {
  const expected = balanceOracle(seen.oracle, litres)

  assert.equal(expected.unknown, 0, `${what}: every harvester of the fixture has a figure`)
  assert.ok(close(seen.totals.harvestersKnown, expected.made), `${what}: the harvesters' fuel that fits is ${seen.totals.harvestersKnown}, expected ${expected.made}`)
  assert.ok(close(balanceLine(seen, 'harvesters'), expected.made), `${what}: the balance's harvester line is ${balanceLine(seen, 'harvesters')}, expected ${expected.made}`)
}

// The drain cell of a row as the page's template draws it: its hook and the provenance marks inside it.
const drainCell = (texts, seen) => {
  const { renderTree, treeOf, attrsOf } = require('./lib/vue-render')
  const { tree } = renderTree(texts.page, seen.vm, { view: 'fuel' })
  const table = treeOf(tree).find((node) => node.tag === 'v-data-table' && node.data.scopedSlots && node.data.scopedSlots['item.drainOrder'])
  const nodes = table ? treeOf(table.data.scopedSlots['item.drainOrder']({ item: seen.row })) : []
  const cell = nodes.find((node) => attrsOf(node)['data-harvester-drain'] !== undefined) || null

  return { state: cell ? attrsOf(cell)['data-harvester-drain'] : null, marks: cell ? treeOf(cell.children).filter((node) => node.tag === 'provenance-mark').map((node) => attrsOf(node).result) : [], into: cell ? treeOf(cell.children).some((node) => attrsOf(node)['data-harvester-drain-into'] !== undefined) : false }
}

const SUBFLEET = { status: 2, subfleet: 7 }
const HEAVY = { modules: 100, rate: 20000, storeTankCount: 30, storeFuel: 0 }

// The checks of the planted cases, each named for what it holds. `ctx`: { texts, app, assert }.
const PLANTED_CHECKS = [
  ['drained', 'the player\'s case: a tanker harvester of 250,000 L with refuel status Fleet beside a 30,000,000 L store that is not a tanker is drained, and the balance takes its full rate held to the deposit, the room it empties into and its rate, not its 250,000 L', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app)
    const [litres, limit] = drainedYear(seen.oracle, seen.planted)

    assert.equal(seen.row.drain && seen.row.drain.state, 'drained', 'the harvester is drained')
    assert.deepEqual(seen.row.drain.recipients.map((recipient) => recipient.ShipID), [PLANT.store], 'it empties into the store')
    assert.ok(close(seen.row.obtainableLitres, litres), `the year's fuel is ${seen.row.obtainableLitres}, expected ${litres}`)
    assert.equal(seen.row.limit, limit, 'the bound that holds')
    assert.ok(litres > seen.planted.plan.tankValue, 'the oracle\'s year is more than the harvester\'s tanks')
    assertBalance(assert, seen, litres, 'drained')
    assert.equal(seen.totals.harvestersDrainUnknown, 0, 'no drain unknown')
    assert.equal(seen.balance[0].atLeast, false, 'the Made total is not a minimum while every drain is known')

    const cell = drainCell(texts, seen)

    assert.equal(cell.state, 'drained', 'the drain cell draws the drained state')
    assert.ok(cell.into, 'the drain cell names the ships it empties into')
  }],
  ['no-status', 'a refuel status of None leaves the harvester held to its own tanks', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { status: 0 })

    assert.equal(seen.row.drain && seen.row.drain.state, 'not', 'not drained')
    assert.equal(seen.row.drain.reason, 'no-status', 'stopped at the refuel status')
    assert.ok(close(seen.row.obtainableLitres, ownTanksYear(seen.oracle)), `the year's fuel is ${seen.row.obtainableLitres}, expected ${ownTanksYear(seen.oracle)}`)
    assert.equal(seen.row.limit, 'tanks', 'the tanks hold it')
    assertBalance(assert, seen, ownTanksYear(seen.oracle), 'no-status')
  }],
  ['orders', 'a queued order of the fleet leaves the harvester held to its own tanks', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { order: true })

    assert.equal(seen.row.drain && seen.row.drain.state, 'not', 'not drained')
    assert.equal(seen.row.drain.reason, 'orders', 'stopped at the orders')
    assert.ok(close(seen.row.obtainableLitres, ownTanksYear(seen.oracle)), `the year's fuel is ${seen.row.obtainableLitres}, expected ${ownTanksYear(seen.oracle)}`)
    assertBalance(assert, seen, ownTanksYear(seen.oracle), 'orders')
  }],
  ['full-recipient', 'a full store leaves a drained harvester held to its own room', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { storeFuel: 30000000 })
    const room = seen.oracle.harvester.capacity - seen.oracle.harvester.ship.Fuel

    assert.equal(seen.row.drain && seen.row.drain.state, 'drained', 'still drained')
    assert.ok(close(seen.row.obtainableLitres, room), `the year's fuel is ${seen.row.obtainableLitres}, expected its room ${room}`)
    assert.equal(seen.row.limit, 'fleet tanks', 'the tanks it feeds hold it')
    assertBalance(assert, seen, room, 'full-recipient')
  }],
  ['only-tankers', 'a fleet whose every ship is a tanker with a refuel status passes no fuel', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { storeTanker: 1, storeStatus: 1 })

    assert.equal(seen.row.drain && seen.row.drain.state, 'not', 'not drained')
    assert.equal(seen.row.drain.reason, 'only-tankers', 'stopped at the fleet')
    assert.ok(close(seen.row.obtainableLitres, ownTanksYear(seen.oracle)), 'held to its own tanks')
  }],
  ['subfleet', 'the Subfleet status serves the store of its own subfleet and not one of another', async ({ texts, app, assert }) => {
    const other = await plantedCase(texts, app, { ...SUBFLEET, storeSubfleet: SUBFLEET.subfleet + 1 })
    const same = await plantedCase(texts, app, { ...SUBFLEET, storeSubfleet: SUBFLEET.subfleet })

    assert.equal(other.row.drain && other.row.drain.state, 'not', 'another subfleet: not drained')
    assert.equal(other.row.drain.reason, 'no-recipient', 'another subfleet: no recipient')
    assert.ok(close(other.row.obtainableLitres, ownTanksYear(other.oracle)), 'another subfleet: held to its own tanks')
    assert.equal(same.row.drain && same.row.drain.state, 'drained', 'its own subfleet: drained')
    assert.ok(close(same.row.obtainableLitres, drainedYear(same.oracle, same.planted)[0]), 'its own subfleet: the drained year')
  }],
  ['low-rate', 'a class rate under 20,000 LPH does not serve a store over 20 HS', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { rate: 15000 })

    assert.ok(seen.planted.storeSize > 20, 'the store is over 20 HS')
    assert.equal(seen.row.drain && seen.row.drain.state, 'not', 'not drained')
    assert.equal(seen.row.drain.reason, 'no-recipient', 'no recipient it may serve')
    assert.ok(close(seen.row.obtainableLitres, ownTanksYear(seen.oracle)), 'held to its own tanks')
  }],
  ['transfer-rate', 'a drained harvester faster than its class rate is held to its own room plus the rate over the year', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { ...HEAVY, tankValue: 5000000, fuel: 4900000 })
    const [litres, limit] = drainedYear(seen.oracle, seen.planted)

    assert.equal(limit, 'transfer rate', 'the oracle: the rate holds')
    assert.equal(seen.row.drain && seen.row.drain.state, 'drained', 'drained')
    assert.ok(close(seen.row.obtainableLitres, litres), `the year's fuel is ${seen.row.obtainableLitres}, expected ${litres}`)
    assert.equal(seen.row.limit, 'transfer rate', 'the rate holds it')
  }],
  ['cycle-tanks', 'a drained harvester whose lump overflows its tanks each cycle is held to its tanks once per construction cycle', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { ...HEAVY, minimum: 50000 })
    const [litres, limit] = drainedYear(seen.oracle, seen.planted)

    assert.equal(limit, 'tanks', 'the oracle: the tanks hold')
    assert.ok(close(seen.row.obtainableLitres, litres), `the year's fuel is ${seen.row.obtainableLitres}, expected ${litres}`)
    assert.equal(seen.row.limit, 'tanks', 'the tanks hold it')
    assertBalance(assert, seen, litres, 'cycle-tanks')
  }],
  ['deposit', 'a drained harvester over a small deposit is held to the deposit, on its line and on the full-rate line', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { sorium: 0.5 })
    const expected = balanceOracle(seen.oracle, 1000)

    assert.ok(close(seen.row.obtainableLitres, 1000), `the year's fuel is ${seen.row.obtainableLitres}, expected the 1,000 L of the deposit`)
    assert.equal(seen.row.limit, 'deposit', 'the deposit holds it')
    assert.ok(close(seen.totals.harvestersFullKnown, expected.full), `the full rate is ${seen.totals.harvestersFullKnown}, expected ${expected.full}`)
  }],
  ['full-rate', 'the full-rate line is every harvester\'s rate held to its deposit alone, and the Made total leaves it out', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { status: 0 })
    const expected = balanceOracle(seen.oracle, ownTanksYear(seen.oracle))

    assert.equal(expected.unknown, 0, 'every harvester of the fixture has a figure')
    assert.ok(close(seen.totals.harvestersFullKnown, expected.full), `the full rate is ${seen.totals.harvestersFullKnown}, expected ${expected.full}`)
    assert.ok(close(balanceLine(seen, 'harvesters-full'), expected.full), `the full-rate line is ${balanceLine(seen, 'harvesters-full')}, expected ${expected.full}`)
    assert.equal(seen.totals.harvestersFullUnknown, 0, 'no rate unknown')
    assert.ok(expected.full > expected.made, 'the oracle: the full rate is more than the fuel that fits')
    assert.ok(seen.totals.production !== null && close(seen.totals.production, seen.totals.refineries + expected.made), `the Made total is ${seen.totals.production}, expected the refineries ${seen.totals.refineries} and the fuel that fits ${expected.made}`)
  }],
  ['missing-column', 'a save without FCT_Ship.RefuelStatus leaves every drain unknown, the harvester held to its own tanks and its drain marked', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { drop: 'RefuelStatus' })
    const known = seen.rows.filter((row) => row.obtainableLitres !== null)

    assert.ok(seen.rows.every((row) => row.drain && row.drain.state === 'unknown'), 'every drain is unknown')
    assert.ok(close(seen.row.obtainableLitres, ownTanksYear(seen.oracle)), `the year's fuel is ${seen.row.obtainableLitres}, expected ${ownTanksYear(seen.oracle)}`)
    assert.equal(seen.totals.harvestersDrainUnknown, known.length, 'the balance counts every harvester with a figure as of unknown drain')
    assertBalance(assert, seen, ownTanksYear(seen.oracle), 'missing-column')

    const cell = drainCell(texts, seen)

    assert.equal(cell.state, 'unknown', 'the drain cell draws the unknown state')
    assert.ok(cell.marks.some((result) => result && result.status === 'unavailable' && result.rule && result.rule.id === 'fuelService.harvesterDrain'), 'the drain cell carries the mark of an unknown drain')
  }],
  ['standing-orders', 'a standing order of the fleet leaves the drain unknown with its reason, the harvester held to its own tanks and the Made total a minimum', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { standing: true })

    assert.equal(seen.row.drain && seen.row.drain.state, 'unknown', 'the drain is unknown')
    assert.equal(seen.row.drain.reason, 'standing-orders', 'for the standing orders')
    assert.ok(seen.vm.drainText(seen.row.drain).reason !== null, 'the cell gives the reason')
    assert.ok(close(seen.row.obtainableLitres, ownTanksYear(seen.oracle)), `the year's fuel is ${seen.row.obtainableLitres}, expected ${ownTanksYear(seen.oracle)}`)
    assertBalance(assert, seen, ownTanksYear(seen.oracle), 'standing-orders')
    assert.equal(seen.totals.harvestersDrainUnknown, 1, 'one drain unknown')
    assert.equal(seen.totals.productionAtLeast, true, 'the fuel made is a minimum')
    assert.equal(seen.balance[0].atLeast, true, 'the Made total is marked a minimum')
  }],
  ['conditional-orders', 'a conditional order of the fleet leaves the drain unknown', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { conditional: true })

    assert.equal(seen.row.drain && seen.row.drain.state, 'unknown', 'the drain is unknown')
    assert.equal(seen.row.drain.reason, 'standing-orders', 'for the conditional orders')
    assert.ok(close(seen.row.obtainableLitres, ownTanksYear(seen.oracle)), 'held to its own tanks')
  }],
  ['missing-order-table', 'a save without the standing orders table leaves the drain of a harvester no other gate stops unknown, and the Fuel per year tile counts it', async ({ texts, app, assert }) => {
    const seen = await plantedCase(texts, app, { dropTable: 'FCT_FleetStandingOrder' })
    const tile = seen.vm.tiles.find((entry) => entry.hook === 'fuelPerYear')
    const numbers = (String(tile && tile.note).match(/\d+(?:['’,]\d{3})*(?:\.\d+)?/g) || []).map((token) => Number(token.replace(/['’,]/g, '')))

    assert.equal(seen.row.drain && seen.row.drain.state, 'unknown', 'the planted harvester\'s drain is unknown')
    assert.equal(seen.row.drain.reason, 'standing-unknown', 'for the missing table')
    assert.ok(seen.rows.filter((row) => row.ShipID !== PLANT.harvester).every((row) => row.drain && row.drain.state === 'not' && row.drain.reason === 'no-status'), 'a failing gate still stops the others')
    assert.ok(close(seen.row.obtainableLitres, ownTanksYear(seen.oracle)), 'held to its own tanks')
    assert.equal(seen.totals.harvestersDrainUnknown, 1, 'one drain unknown')
    assert.ok(numbers.includes(1), `the tile's Made text gives the one harvester of unknown drain: ${numbers.join(' ')}`)
  }],
  ['null-deposit', 'a harvester whose deposit the save does not give has no figure, drained or not, never 0', async ({ texts, assert }) => {
    const { logistics } = await loadUtilities(['logistics'], { sources: { logistics: texts.util } })
    const row = { ClassCrew: 100, CurrentCrew: 100, Harvesters: 10, ClassHarvesters: 10, FuelProduction: 40000, MiningBonus: 1, SoriumAccessibility: 1, SoriumAmount: 1000, Surveyed: 1, SystemBodyID: 1, Fuel: 0, FuelCapacity: 1000000 }
    // A drained harvester with full tanks over a body the race has not surveyed: the game harvests there, the deposit is not visible.
    const hidden = logistics.harvesterBasis({ ...row, Fuel: 1000000, Surveyed: 0, SoriumAmount: null, SoriumAccessibility: null })
    // A working harvester whose deposit is not given, the rest known: the helper's own contract.
    const working = { ...logistics.harvesterBasis(row), depositLitres: null }
    const drain = { state: 'drained', pool: 1000000, rate: 30000, minimum: 0, cycleSeconds: 86400, recipients: [] }
    const drained = logistics.harvesterObtainable(hidden, 1, null, drain)
    const undrained = logistics.harvesterObtainable(working, 1)

    assert.equal(hidden.idle, 'Tanks full', 'the case: full tanks, which a drain empties')
    assert.equal(hidden.depositLitres, null, 'the case: the deposit is not given')
    assert.equal(drained.litres, null, 'drained: no figure')
    assert.equal(drained.result.status, 'unavailable', 'drained: unavailable')
    assert.equal(undrained.litres, null, 'not drained: no figure')
    assert.equal(undrained.result.status, 'unavailable', 'not drained: unavailable')
  }],
  ['played-drain', 'a played save: a harvester of the Fleet Tankers status at exactly 20,000 LPH (not a low rate) is drained into the other tankers of its fleet, one over 20 HS, and its year and the balance equal the rule\'s', async ({ texts, app, assert }) => {
    const { Database } = require('bun:sqlite')
    const database = new Database(PLAYED_SAVE, { readonly: true })

    try {
      const played = playedCase(database)

      assert.equal(played.harvesters.length, 1, 'the save: one harvester of the case')
      assert.ok(played.recipients.length > 0, 'the save: its fleet has other tankers with no refuel status')
      assert.ok(played.recipients.every((recipient) => recipient.Damaged === 0), 'the save: the recipients have no damage row')
      assert.ok(played.recipients.some((recipient) => recipient.Size > 20), 'the save: a recipient over 20 HS, which a low rate does not serve')

      const oracle = await playedOracle(database, played, app)
      const vm = await plantedPage(texts, database, played.ids)
      const row = vm.harvesterRows.find((entry) => entry.ShipID === played.harvester.ShipID)
      const [litres, limit] = drainedYear(oracle, oracle.planted)
      const expected = balanceOracle(oracle, litres, played.harvester.ShipID)

      assert.equal(row && row.drain && row.drain.state, 'drained', 'the harvester is drained')
      assert.deepEqual(row.drain.recipients.map((recipient) => recipient.ShipID).sort((a, b) => a - b), played.recipients.map((recipient) => recipient.ShipID), 'into the other tankers of its fleet')
      assert.ok(close(row.obtainableLitres, litres), `the year's fuel is ${row.obtainableLitres}, expected ${litres}`)
      assert.equal(row.limit, limit, 'the bound that holds')
      assert.ok(litres > oracle.harvester.capacity, 'the oracle: more than its tanks')
      assert.equal(expected.unknown, 0, 'every harvester of the race has a figure')
      assert.ok(close(vm.fuelTotals.harvestersKnown, expected.made), `the harvesters' fuel that fits is ${vm.fuelTotals.harvestersKnown}, expected ${expected.made}`)
      assert.ok(close(vm.fuelTotals.harvestersFullKnown, expected.full), `the full rate is ${vm.fuelTotals.harvestersFullKnown}, expected ${expected.full}`)
    } finally {
      database.close()
    }
  }, PLAYED_SAVE],
]

/* eslint-disable no-template-curly-in-string */
// The planted faults, each a change to one file that one of the checks it names must catch by a wrong value.
const PLANTED_FAULTS = [
  { name: 'the refuel status is not read: every tanker harvester gives', target: 'donors', from: "status === REFUEL_STATUS.none ? fail('status', 'no-status')", to: "status === REFUEL_STATUS.none ? pass('status')", fails: ['no-status'] },
  { name: 'a queued order does not stop the transfer', target: 'donors', from: "ship.Orders > 0 ? fail('orders', 'orders')", to: "ship.Orders > 1 ? fail('orders', 'orders')", fails: ['orders'] },
  { name: 'a fleet of tankers with a status transfers too', target: 'donors', from: "holders.includes(null) ? unknown('fleet', 'fleet-unknown') : fail('fleet', 'only-tankers')", to: "holders.includes(null) ? unknown('fleet', 'fleet-unknown') : pass('fleet')", fails: ['only-tankers'] },
  { name: 'the Subfleet status serves every ship of the fleet', target: 'donors', from: 'allOf([!tanker, sameSubfleet])', to: 'allOf([!tanker])', fails: ['subfleet'] },
  { name: 'a low rate serves recipients of any size', target: 'donors', from: 'isNumber(ship.Size) ? ship.Size <= LOW_RATE_RECIPIENT_HS : null', to: 'true', fails: ['low-rate'] },
  { name: 'a missing column is read as 0', target: 'donors', from: "(columns.has(name) ? `${table}.${name}` : 'null')", to: "(columns.has(name) ? `${table}.${name}` : '0')", fails: ['missing-column'] },
  { name: 'a drain that cannot be decided counts as drained', target: 'donors', from: "const state = failed ? 'not' : undecidedGate ? 'unknown' : 'drained'", to: "const state = failed ? 'not' : 'drained'", fails: ['missing-column'] },
  { name: 'a recipient\'s room is its whole tank', target: 'donors', from: 'Math.max(0, ship.FuelCapacity - ship.Fuel) : null', to: 'ship.FuelCapacity : null', fails: ['full-recipient'] },
  { name: 'the store\'s room is not counted', target: 'donors', from: '.reduce((sum, recipient) => sum + recipient.room, 0) : null', to: '.reduce((sum) => sum, 0) : null', fails: ['drained'] },
  { name: 'a drained harvester is held to its own room', target: 'util', from: "'transfer rate', basis.room + transfer]", to: "'transfer rate', basis.room]", fails: ['drained'] },
  { name: 'the transfer rate is not applied', target: 'util', from: 'const transfer = Math.min(drain.pool, drain.rate * horizon * HOURS_PER_YEAR)', to: 'const transfer = drain.pool', fails: ['transfer-rate'] },
  { name: 'the tanks are not applied once per cycle', target: 'util', from: "['tanks', basis.room + Math.max(0, cycles - 1) * Math.max(0, basis.capacity - drain.minimum)],", to: '', fails: ['cycle-tanks'] },
  { name: 'the class minimum is not kept back each cycle', target: 'util', from: 'Math.max(0, basis.capacity - drain.minimum)', to: 'basis.capacity', fails: ['cycle-tanks'] },
  { name: 'the full rate is held to the tanks', target: 'util', from: 'body.full += basis.perYear * horizon', to: 'body.full += taken.litres', fails: ['full-rate'] },
  { name: 'the full rate is not held to the deposit', target: 'util', from: 'body.fullLitres = body.depositLitres === null ? body.full : Math.min(body.full, body.depositLitres)', to: 'body.fullLitres = body.full', fails: ['deposit'] },
  { name: 'the Made total adds the full rate', target: 'page', from: 'production: refineries === null || harvesters === null ? null : refineries + harvesters,', to: 'production: refineries === null || harvesters === null ? null : refineries + harvesters + this.harvesterYear.fullRate.knownLitres,', fails: ['full-rate'] },
  { name: 'the balance reads the harvesters as never drained', target: 'page', from: 'horizon: 1, version: this.formulaVersion, drains: this.harvesterDrainMap })', to: 'horizon: 1, version: this.formulaVersion, drains: null })', fails: ['drained'] },
  { name: 'the drain of a harvester whose drain is unknown is not counted', target: 'util', from: "drainUnknown: entries.filter(({ drain, taken }) => taken.litres !== null && (!drain || drain.state === 'unknown')).length,", to: 'drainUnknown: 0,', fails: ['missing-column'] },
  { name: 'the drain cell draws no mark', target: 'page', from: '{{ drainText(item.drain).state }}<provenance-mark :result="item.drain.result" />', to: '{{ drainText(item.drain).state }}', fails: ['missing-column'] },
  { name: 'standing and conditional orders do not settle the drain', target: 'donors', from: "? unknown('standing', 'standing-orders') : pass('standing')", to: "? pass('standing') : pass('standing')", fails: ['standing-orders', 'conditional-orders'] },
  { name: 'conditional orders are not read', target: 'donors', from: 'ship.StandingOrders + ship.ConditionalOrders > 0', to: 'ship.StandingOrders > 0', fails: ['conditional-orders'] },
  { name: 'standing orders stop the drain instead of leaving it unknown', target: 'donors', from: "? unknown('standing', 'standing-orders') : pass('standing')", to: "? fail('standing', 'standing-orders') : pass('standing')", fails: ['standing-orders'] },
  { name: 'a missing standing orders table is read as none', target: 'donors', from: "standingColumns.has('FleetID') ? '(select count(*) from FCT_FleetStandingOrder where FCT_FleetStandingOrder.FleetID = FCT_Ship.FleetID)' : 'null'", to: "standingColumns.has('FleetID') ? '(select count(*) from FCT_FleetStandingOrder where FCT_FleetStandingOrder.FleetID = FCT_Ship.FleetID)' : '0'", fails: ['missing-order-table'] },
  { name: 'the fuel made is never a minimum', target: 'page', from: 'productionAtLeast: this.harvesterYear.drainUnknown > 0,', to: 'productionAtLeast: false,', fails: ['standing-orders'] },
  { name: 'the Made total is not marked a minimum', target: 'page', from: 'atLeast: totals.productionAtLeast && totals.production !== null,', to: 'atLeast: false,', fails: ['standing-orders'] },
  { name: 'the tile does not count the harvesters of unknown drain', target: 'page', from: "${fuel.harvestersDrainUnknown ? ` (the drain of ${fuel.harvestersDrainUnknown} ${fuel.harvestersDrainUnknown === 1 ? 'harvester is not known, so it is held to its' : 'harvesters is not known, so they are held to their'} own tanks)` : ''}", to: '', fails: ['missing-order-table'] },
  { name: 'a working harvester with no deposit is held to 0', target: 'util', from: '  if (basis.depositLitres === null) {\n    return noDeposit()\n  }\n\n  const litres', to: '  const litres', fails: ['null-deposit'] },
  { name: 'a drained harvester with no deposit is held to 0', target: 'util', from: '    if (basis.depositLitres === null || basis.perYear === null) {\n      return noDeposit()\n    }\n\n    const transfer', to: '    const transfer', fails: ['null-deposit'] },
  { name: 'a rate of exactly 20,000 LPH is a low rate', target: 'donors', from: 'isNumber(rate) && rate > 0 && rate < LOW_RATE_LPH', to: 'isNumber(rate) && rate > 0 && rate <= LOW_RATE_LPH', fails: ['played-drain'] },
  { name: 'Fleet Tankers serves the ships that are not tankers', target: 'donors', from: 'const kind = status === REFUEL_STATUS.tankers ? tanker :', to: 'const kind = status === REFUEL_STATUS.tankers ? (tanker === null ? null : !tanker) :', fails: ['played-drain'] },
]
/* eslint-enable no-template-curly-in-string */

// Runs the planted checks, then, unless --no-mutations, each planted fault against the checks it names: a fault is caught only when one of them fails by an assertion, never by a throw. `--only=<check>[,<check>]` runs those checks and the faults that name one of them.
const runPlanted = async () => {
  const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
  const { mutating } = require('./lib/no-mutations')
  const app = await loadApp()
  const only = (process.argv.find((argument) => argument.startsWith('--only=')) || '').slice('--only='.length).split(',').filter(Boolean)
  const absent = PLANTED_CHECKS.filter(([id, , , file]) => (!only.length || only.includes(id)) && file && !fs.existsSync(file))
  const chosen = PLANTED_CHECKS.filter(([id, , , file]) => (!only.length || only.includes(id)) && !(file && !fs.existsSync(file)))
  const runChecks = async (texts, names = null) => {
    const failures = []

    for (const [name, , body] of chosen.filter(([id]) => !names || names.includes(id))) {
      try {
        await body({ texts, app, assert })
      } catch (error) {
        failures.push({ name, error })
      }
    }

    return failures
  }
  const failures = await runChecks(plantTexts())
  let passed = chosen.length - failures.length
  let total = chosen.length

  console.log('the drain of a harvester into its fleet, on planted copies of the fixture and the played save where it is:')
  absent.forEach(([name, , , file]) => console.log(`  UNSUPPORTED ${name}: the save ${path.basename(file)} is not there`))
  chosen.forEach(([name, words]) => {
    const failure = failures.find((entry) => entry.name === name)

    console.log(`  ${failure ? 'FAIL' : 'ok  '} ${name}: ${words}${failure ? `\n    ${String(failure.error && failure.error.message ? failure.error.message : failure.error).split('\n').slice(0, 4).join('\n    ')}` : ''}`)
  })

  // The faults only an absent save's checks catch are not run: the count is given on the last line, the coverage a run without that save loses.
  const wanted = PLANTED_FAULTS.filter((entry) => !only.length || entry.fails.some((id) => only.includes(id)))
  const runnable = wanted.filter((entry) => entry.fails.some((id) => chosen.some(([name]) => name === id)))
  const dropped = mutating() ? wanted.length - runnable.length : 0

  if (mutating()) {
    console.log('planted faults:')

    for (const fault of runnable) {
      fault.fails.forEach((id) => assert.ok(PLANTED_CHECKS.some(([name]) => name === id), `${fault.name}: no check named ${id}`))

      const caught = await runChecks(plantTexts([{ ...fault, planted: true }]), fault.fails)
      const credited = caught.some(({ error }) => kindOf(error) === 'assertion' && !isSubjectThrow(error))

      total++
      passed += credited ? 1 : 0
      console.log(`  ${credited ? 'ok  ' : 'FAIL'} fault caught: ${fault.name}${credited ? '' : ` (still passes ${fault.fails.join(', ')}${caught.length ? `; ${caught.map(({ error }) => String(error && error.message ? error.message : error).split('\n')[0]).join('; ')}` : ''})`}`)
    }
  }

  console.log(`${passed} of ${total} checks passed${dropped ? `; ${dropped} planted ${dropped === 1 ? 'fault' : 'faults'} not run, their save not there` : ''}`)

  return passed === total
}

const main = async () => {
  const options = parseArguments(process.argv.slice(2))

  if (options.planted) {
    process.exit((await runPlanted()) ? 0 : 1)
  }

  const database = await open(path.resolve(options.save)).catch((error) => fail(`Cannot open the save: ${error.message}`))
  const app = await loadApp()
  const world = await loadWorld(database, options.race, app).catch((error) => fail(error.message))
  world.pageRows = await loadPageRows(database, world).catch((error) => fail(`The page's harvesters query fails on this save: ${error.message}`))
  const read = world.ships.map((ship) => readShip(world, ship, app))

  console.log(`${path.basename(options.save)}: race ${world.race.RaceID} "${world.race.RaceName}"${world.race.NPR ? ' (NPR)' : ''}, game ${world.game.GameID} "${world.game.GameName}", ${world.formulaVersion === null ? 'no formula version is stated for it (a column of the line signature is missing): the rules are unverified for it, treat every figure as an estimate' : `formula version ${world.formulaVersion}, as the Logistics page reads it (every column of the line signature is present)`}`)
  console.log(`${read.length} harvester ships, ${read.reduce((sum, state) => sum + state.modules, 0)} undamaged modules (class totals ${read.reduce((sum, state) => sum + state.classModules, 0)}); by state: ${Object.entries(read.reduce((counts, state) => ({ ...counts, [state.status]: (counts[state.status] || 0) + 1 }), {})).map(([status, count]) => `${count} ${status}`).join(', ') || 'none'}`)
  console.log(`factors away from neutral, over the ${read.length} ships: Mining bonus above 1 on ${read.filter((state) => state.commander !== 1).length}, admin bonus above 1 on ${read.filter((state) => state.admin !== 1).length}, crew below the class crew on ${read.filter((state) => state.input.crew < state.input.classCrew).length}, accessibility below 1 on ${read.filter((state) => state.input.accessibility !== null && state.input.accessibility < 1).length}, damaged harvester modules on ${read.filter((state) => state.modules !== state.classModules).length}, damaged tanks on ${read.filter((state) => state.capacity !== state.shipClass.FuelCapacity).length}, racial rate above the base ${BASE_RACIAL_RATE} on ${read.filter((state) => state.input.rate !== BASE_RACIAL_RATE).length}`)

  const stored = checkStoredInputs(world, app)
  const reports = {
    page: new Report('page rows', [], 'the page\'s harvesters query has a row for every harvester ship'),
    rate: new Report('rate on the page', APP_RULES),
    modules: new Report('modules on the page', APP_RULES),
    commander: new Report('Mining bonus on the page', APP_RULES),
    admin: new Report('admin bonus on the page', APP_RULES),
    crew: new Report('crew fraction on the page', APP_RULES),
    accessibility: new Report('accessibility on the page', APP_RULES),
    capacity: new Report('tank capacity on the page', APP_RULES),
    room: new Report('tank room on the page', APP_RULES),
    body: new Report('body on the page', APP_RULES),
    status: new Report('harvesting state on the page', APP_RULES),
    output: new Report('annual rate on the page', APP_RULES),
    obtainable: new Report(`fuel that fits over ${options.years} yr on the page`, APP_RULES),
    version: new Report('formula version on the page', [], 'the version the page\'s loader states, against the columns of the line signature read from the schema here, and the status each result carries for it'),
  }

  reports.version.compare({ id: world.game.GameID, name: path.basename(options.save) }, 'formula version', world.formulaVersion, await versionByColumns(database, app), 'exact')
  reconcileShips(world, read, app, reports, options.years)
  reports.fuelService = await checkFuelService(database, world, app).catch((error) => fail(`The fuel service read fails on this save: ${error.message}`))

  console.log('\nstored inputs against the rule (rule verification against what the game wrote):')
  stored.forEach((report) => report.print(app.registry))
  console.log('\nthe page\'s figures against the rule (logistics.vue harvesters query, harvesterReport, harvesterBasis, harvesterObtainable, harvesterAdminBonus):')
  Object.values(reports).forEach((report) => report.print(app.registry))

  const potential = read.reduce((sum, state) => sum + (state.status === 'works' && state.perYear !== null ? state.perYear : 0), 0)
  const obtainable = read.reduce((sum, state) => sum + (state.status === 'works' ? harvestStep(state.step, options.years).litres || 0 : 0), 0)
  const unknown = read.filter((state) => !state.known && state.body).length

  console.log(`\nannual potential of the ships that harvest: ${format(potential)} L/yr; obtainable over ${options.years} yr from the current tanks and deposits: ${format(obtainable)} L (${read.filter((state) => state.status === 'works').length} ships; ${unknown} sit over a body the race has not surveyed, whose deposit it cannot see)`)

  if (options.list) {
    printShips(read, options.years)
  }

  console.log()

  const cases = await workedCases(app)
  const failedCases = printWorkedCases(cases)
  let observed = null

  if (options.since) {
    const older = await open(path.resolve(options.since)).catch((error) => fail(`Cannot open the earlier save: ${error.message}`))

    observed = await observe(database, older, world, app, options)
    older.close()
    console.log(`\nobserved reconciliation against ${path.basename(options.since)} (kept apart from the rule verification above):`)
    observed.lines.forEach((line) => console.log(`  ${line}`))
    console.log(`  clean increment observation: ${observed.available ? 'available' : `unavailable - ${observed.reason}`}`)
  } else {
    console.log('\nobserved reconciliation: not run (no --since <earlier save of the same campaign>)')
  }

  const registered = app.registry.listRules().filter((rule) => !APP_RULES.includes(rule.id) && rule.id.startsWith('logistics.harvester'))

  if (registered.length) {
    console.log(`registered harvester rules no check here covers: ${registered.map((rule) => `${rule.id} (${rule.verification})`).join(', ')}`)
  }

  const all = [...stored, ...Object.values(reports)]
  const mismatches = all.reduce((sum, report) => sum + report.mismatches.length, 0) + failedCases
  const explained = all.reduce((sum, report) => sum + report.explained.length, 0)

  database.close()
  console.log(`${mismatches} mismatches, ${explained} explained`)
  process.exit(mismatches ? 1 : 0)
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error)
    process.exit(2)
  })
}

module.exports = { checkFuelService }
