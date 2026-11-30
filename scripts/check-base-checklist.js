/*
  Checks the frontier support checklist of a prospective base on the Logistics page (src/renderer/utilities/base-checklist.js, src/renderer/components/logistics/BaseChecklist.vue, AE-099-01).

  bun scripts/check-base-checklist.js [--no-mutations]

  Hand-worked fixtures (a body, a maintenance location as the page builds it, colonies, ship classes and yards), each expected value worked out here, never by the module:
  - roster-capacity: the capacity of the location is weighed against the tonnage of the ships already there and the whole roster together, at the economic modifier; a commercial class adds no tonnage; a pool whose anchor lies exactly one unit away is not the base's, one 0.99 unit away is;
  - repair-fit: a yard at the base must take the largest ship of the roster alone, by size, whatever the total of the roster; a yard at another colony does not count; a yard with every slipway working fits but is busy; a commercial yard does not take a military class;
  - prospective: a service planned by the player or queued in a colony's construction is prospective, never present, and leaves its shortfall in place, while one the installations give is present;
  - protection: a danger rating the save does not hold, or a protection value of the race's ships it cannot settle, is unknown, never safe; no danger known is told apart from a protection that outweighs one; the roster's own protection is shown as prospective and never lifts the shortfall;
  - separate: the four shortfalls (maintenance, shore leave, protection, supply) are each their own; an unsurveyed deposit stays unknown and so does the dependency it settles;
  - supplies: the runway of the stock above the player's reserves under the location's production, with the roster's upkeep added at the coverage, from stocked minerals or from the firm supplied output under incoming minerals; reserves not read leave it unknown;
  - no-overhauls: with the option on, maintenance capacity and supplies are not needed for upkeep;
  - record: a checklist kept in an in-memory scenario repository reads back with its roster held; a class renamed under its ID is not held, its line is unknown and the roster's tonnage with it; a second checklist for the same body is refused.
  On the default fixture save (scripts/lib/fixtures.js `FIXTURE`), read only, with SQL written here as the oracle:
  - site: the services each colony's installations give, the deposits of a surveyed body and the withheld ones of an unsurveyed body, the recreational modules by fleet and the classes' figures.

  Each planted fault (a copy of the module, loaded in place of it) must fail the checks it names by an assertion; a fault credited only by a throw of the module is a defect of the harness. Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const { assert, runChecks, caughtBy, judged, subjectModule } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const MODULE = path.join(root, 'src', 'renderer', 'utilities', 'base-checklist.js')
const SAVE = path.join(root, FIXTURE.file)
const G = FIXTURE.gameId
const R = FIXTURE.raceId
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  electron: 'export const ipcRenderer = { invoke: () => Promise.resolve(null) }',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}

const source = fs.readFileSync(MODULE, 'utf8')

const load = async (text = source) => {
  const modules = await loadUtilities(['base-checklist', 'scenario-records'], { stubs: STUBS, sources: { 'base-checklist': text } })

  return { checklist: subjectModule(modules['base-checklist']), records: modules['scenario-records'] }
}

// A database over a bun:sqlite file that takes the named replacements the module passes.
const adapter = (db) => ({ query: async (sql, options = {}) => [db.query(Object.entries((options && options.replacements) || {}).reduce((text, [key, value]) => text.split(`:${key}`).join(String(value)), sql)).all()] })

// ---- Fixtures --------------------------------------------------------------------------------------------------------

const BODY = Object.freeze({ type: 'body', id: 500, name: 'Frontier I', systemId: 9, systemName: 'Frontier', x: 1000, y: 2000, planetNumber: 1, orbitNumber: 0, bodyClass: 1, bodyTypeId: 2, discovered: 50 })

// A class row as `loadChecklistClasses` gives one: size in hull spaces (50 t each).
const cls = (id, sizeHS, extra = {}) => ({ type: 'class', id, name: `Class ${id}`, hullId: 1, sizeHS, cost: 800, commercial: false, protection: 10, deployment: 12, ...extra })

const line = (row, count) => ({ classId: row.id, name: row.name, count, cls: row })

const colony = (id, extra = {}) => ({ PopulationID: id, PopName: `Colony ${id}`, SystemID: 9, Xcor: 1000, Ycor: 2000, Population: 1, FuelStockpile: 50000, MaintenanceStockpile: 0, Refineries: 0, Duranium: 10, Uridium: 20, Gallicite: 30, ...extra })

// A maintenance location as the page builds it (logistics.js `maintenanceLocations`), anchored at `x`, `y` of system 9.
const pool = (extra = {}, at = { x: 1000, y: 2000 }) => ({ key: 'pool-1', pool: { SystemID: 9, Xcor: at.x, Ycor: at.y }, colonies: [colony(1)], capacity: 1000, tons: 600, required: 400, production: 300, stock: 1000, stockUnknown: 0, supply: 200, ...extra })

const SITE = Object.freeze({ services: new Map(), queued: new Map(), deposits: { surveyed: true, minerals: [{ name: 'Duranium', amount: 1000, accessibility: 0.5 }, { name: 'Uridium', amount: 0, accessibility: 0 }, { name: 'Gallicite', amount: 500, accessibility: 1 }] }, recreation: [] })

const UNSURVEYED = Object.freeze({ ...SITE, deposits: { surveyed: false, minerals: [{ name: 'Duranium', amount: null, accessibility: null }, { name: 'Uridium', amount: null, accessibility: null }, { name: 'Gallicite', amount: null, accessibility: null }] } })

const SYSTEM = Object.freeze({ SystemID: 9, Name: 'Frontier', DangerRating: 0, Protection: null, ProtectionShips: 0, ProtectionKnown: 0 })

const READER = Object.freeze({ colony: (id) => (id === 1 ? 10000 : null), supplies: (id) => (id === 1 ? 200 : null) })

const yard = (id, extra = {}) => ({ id, populationId: 1, name: `Yard ${id}`, type: 1, slipways: 2, tasks: 0, capacity: 5000, tooledId: null, ...extra })

const input = (extra = {}) => ({ body: BODY, roster: [], thresholds: { coverage: 1, runwayYears: 1, fuel: null }, planned: [], colonies: [colony(1)], locations: [pool()], ships: [], noOverhauls: false, economicModifier: 1, supplied: null, years: 1, reserves: READER, site: SITE, yards: [], system: SYSTEM, version: null, ...extra })

const near = (actual, expected, message) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) < 1e-6, `${message}: ${actual} against ${expected}`)

// ---- The checks ------------------------------------------------------------------------------------------------------

const CHECKS = []
const check = (id, name, run) => CHECKS.push({ id, name, run })

check('roster-capacity', 'capacity against the ships there and the whole roster together', async ({ checklist: m }) => {
  const four = cls(1, 4)
  const fit = m.baseChecklist(input({ roster: [line(four, 2)] }))

  assert.equal(fit.maintenance.roster, 400, 'two ships of 4 HS are 400 t of roster')
  assert.equal(fit.maintenance.total, 1000, 'with the 600 t there, 1,000 t are maintained')
  assert.deepEqual([fit.maintenance.coverage, fit.maintenance.state, fit.shortfalls.maintenance], [1, 'met', false], '1,000 t of capacity covers them all')

  const over = m.baseChecklist(input({ roster: [line(four, 3)] }))

  near(over.maintenance.coverage, 1000 / 1200, 'three ships make 1,200 t and the coverage 1,000 over 1,200')
  assert.deepEqual([over.maintenance.state, over.maintenance.short, over.shortfalls.maintenance], ['short', 200, true], 'and 200 t of capacity short')
  assert.equal(m.baseChecklist(input({ roster: [line(four, 3)], thresholds: { coverage: 0.8, runwayYears: 1, fuel: null } })).maintenance.state, 'met', 'a coverage of 80% asked is met by 83%')
  assert.equal(m.baseChecklist(input({ roster: [line(four, 3)], economicModifier: 1.25 })).maintenance.coverage, 1, 'the economic modifier multiplies the coverage')
  assert.equal(m.baseChecklist(input({ roster: [line(four, 2), line(cls(2, 40, { commercial: true }), 1)] })).maintenance.total, 1000, 'a commercial class adds no tonnage')

  const edge = m.baseChecklist(input({ roster: [line(four, 2)], locations: [pool({}, { x: 1001, y: 2000 })] }))

  assert.deepEqual([edge.pool, edge.maintenance.capacity, edge.maintenance.state], [null, 0, 'short'], 'a pool anchored exactly one unit away is not the base\'s')
  assert.equal(m.baseChecklist(input({ roster: [line(four, 2)], locations: [pool({}, { x: 1000.99, y: 1999.01 })] })).pool, 'pool-1', 'one 0.99 unit away on both axes is')
  assert.equal(m.baseChecklist(input({ roster: [line(four, 2), { classId: 7, name: 'Gone', count: 1, cls: null }] })).maintenance.total, null, 'a line whose class is not known leaves the tonnage unknown')
})

check('repair-fit', 'a repair yard against the largest ship of the roster alone', async ({ checklist: m }) => {
  const small = cls(1, 40)
  const large = cls(2, 120)
  const at = (roster, yards) => m.baseChecklist(input({ roster, yards })).repair

  assert.deepEqual([at([line(small, 1), line(large, 1)], [yard(1)]).state, at([line(small, 1), line(large, 1)], [yard(1)]).largest.id], ['no-fit', 2], 'a 6,000 t ship does not fit a 5,000 t yard, and it is the one tested')
  assert.equal(at([line(cls(3, 80), 2)], [yard(1)]).state, 'fits', 'two ships of 4,000 t fit a 5,000 t yard each, whatever their 8,000 t together')
  assert.equal(at([line(small, 1), line(large, 1)], [yard(1), yard(2, { populationId: 99, capacity: 10000 })]).state, 'no-fit', 'a yard at another colony does not count')
  assert.equal(at([line(small, 1)], [yard(1, { tasks: 2 })]).state, 'busy', 'a yard with every slipway working fits, busy')
  assert.equal(at([line(small, 1)], [yard(1, { type: 2 })]).state, 'no-fit', 'a commercial yard does not take a military class')
  assert.equal(at([line(small, 1)], []).state, 'none', 'no yard at the base is none')
  assert.equal(at([], [yard(1)]).state, 'no-roster', 'no roster asks no repair')
})

check('prospective', 'a planned or queued service is prospective and never present', async ({ checklist: m }) => {
  const stateOf = (result, key) => result.services.find((service) => service.key === key).state
  const planned = m.baseChecklist(input({ planned: ['refuel', 'recreation'], colonies: [colony(1, { Population: 0.01 })], roster: [line(cls(1, 4), 1)] }))

  assert.equal(stateOf(planned, 'refuel'), 'prospective', 'a planned refuelling service is prospective')
  assert.deepEqual([planned.recreation.state, planned.shortfalls.recreation], ['prospective', true], 'a planned shore leave is prospective and the shortfall stays')

  const queued = m.baseChecklist(input({ locations: [], roster: [line(cls(1, 4), 1)], site: { ...SITE, queued: new Map([[1, { maintenance: true, resupply: true, refuel: false, ordnance: false }]]) } }))

  assert.equal(stateOf(queued, 'maintenance'), 'prospective', 'maintenance facilities queued are prospective')
  assert.deepEqual([queued.maintenance.capacity, queued.shortfalls.maintenance], [0, true], 'and give no capacity: the shortfall stays')

  const present = m.baseChecklist(input({ planned: ['refuel'], site: { ...SITE, services: new Map([[1, { maintenance: true, resupply: true, refuel: true, ordnance: false }]]) } }))

  assert.deepEqual([stateOf(present, 'refuel'), stateOf(present, 'ordnance')], ['present', 'missing'], 'an installation that refuels is present, ordnance transfer missing')
  assert.equal(m.baseChecklist(input({ colonies: [colony(1, { Population: 0.05 })], roster: [line(cls(1, 4), 1)] })).recreation.state, 'present', 'a colony of 0.05 million is a shore leave location')
  assert.equal(m.baseChecklist(input({ colonies: [colony(1, { Population: 0.049 })], roster: [line(cls(1, 4), 1)], site: { ...SITE, recreation: [{ FleetID: 3, SystemID: 9, Xcor: 1000.5, Ycor: 2000.5, modules: 1 }] } })).recreation.state, 'present', 'and so is a fleet with a recreational module within one unit')
  assert.equal(m.baseChecklist(input({ colonies: [colony(1, { Population: 0.049 })], roster: [line(cls(1, 4), 1)], site: { ...SITE, recreation: [{ FleetID: 3, SystemID: 9, Xcor: 1001, Ycor: 2000, modules: 1 }] } })).recreation.state, 'missing', 'but not one a unit away')

  const unknownNeed = m.baseChecklist(input({ colonies: [colony(1, { Population: 0.049 })], roster: [line(cls(1, 4, { deployment: null }), 1)] }))

  assert.deepEqual([unknownNeed.recreation.state, unknownNeed.shortfalls.recreation], ['unknown', null], 'with the need for shore leave not known, a location that is not there is unknown, not missing')
})

check('protection', 'unknown protection stays unknown and the roster\'s is prospective', async ({ checklist: m }) => {
  const at = (system, roster = []) => m.baseChecklist(input({ system, roster }))

  assert.deepEqual([at({ ...SYSTEM, DangerRating: null }).protection.state, at({ ...SYSTEM, DangerRating: null }).shortfalls.protection], ['unknown', null], 'a danger rating the save does not hold is unknown')
  assert.equal(at({ ...SYSTEM, DangerRating: 10, Protection: 30, ProtectionShips: 2, ProtectionKnown: 1 }).protection.state, 'unknown', 'a ship whose class has no protection value leaves it unknown')
  assert.deepEqual([at(null).protection.state, at(null).shortfalls.protection], ['unknown', null], 'a system not read is unknown')
  assert.equal(at({ ...SYSTEM, DangerRating: 10, Protection: 20, ProtectionShips: 2, ProtectionKnown: 2 }).protection.state, 'outweighs', 'a protection of 20 outweighs a danger of 10')
  assert.equal(at(SYSTEM).protection.state, 'no-danger', 'a danger of 0 is no danger known, not protection')

  const short = at({ ...SYSTEM, DangerRating: 10, Protection: 5, ProtectionShips: 1, ProtectionKnown: 1 }, [line(cls(1, 4, { protection: 10 }), 1)])

  assert.deepEqual([short.protection.state, short.protection.withRoster, short.shortfalls.protection], ['short', 'outweighs', true], 'the roster\'s 10 would outweigh it, prospective: the shortfall stays')
  assert.equal(at({ ...SYSTEM, DangerRating: 10, Protection: 5, ProtectionShips: 1, ProtectionKnown: 1 }, [line(cls(1, 4, { protection: null }), 1)]).protection.withRoster, 'unknown', 'a roster class with no protection value leaves the roster\'s case unknown')
})

check('separate', 'the shortfalls are each their own and an unsurveyed deposit stays unknown', async ({ checklist: m }) => {
  const result = m.baseChecklist(input({ roster: [line(cls(1, 4), 3)], colonies: [colony(1, { Population: 1 })] }))

  assert.deepEqual(result.shortfalls, { maintenance: true, recreation: false, protection: false, supply: false }, 'capacity short alone is a maintenance shortfall alone')

  const fuel = m.baseChecklist(input({ thresholds: { coverage: 1, runwayYears: 1, fuel: 100000 } }))

  assert.deepEqual([fuel.fuel.usable, fuel.fuel.state, fuel.shortfalls], [40000, 'short', { maintenance: false, recreation: false, protection: false, supply: true }], '40,000 L above the reserve against 100,000 asked is a supply shortfall alone')

  const blind = m.baseChecklist(input({ site: UNSURVEYED }))

  assert.deepEqual(blind.minerals.map((mineral) => [mineral.amount, mineral.surveyed]), [[null, false], [null, false], [null, false]], 'an unsurveyed body has no deposit figure')
  assert.equal(blind.dependencies.find((dependency) => dependency.key === 'msp-minerals').state, 'unknown', 'and whether its supplies depend on deliveries is unknown')
  assert.equal(m.baseChecklist(input()).dependencies.find((dependency) => dependency.key === 'msp-minerals').state, 'delivered', 'a surveyed body with no Uridium depends on deliveries')
})

check('supplies', 'the runway above the reserves with the roster\'s upkeep', async ({ checklist: m }) => {
  const roster = [line(cls(1, 4), 2)]
  const stock = m.baseChecklist(input({ roster })).supplies

  assert.deepEqual([stock.basis, stock.usable, stock.upkeep, stock.net], ['stock', 1000, 800, -500], '1,200 MSP less the 200 kept, 400 + 400 used against 300 made')
  near(stock.runway, 2, 'the stock lasts two years')
  assert.equal(stock.state, 'met', 'a year asked is met')
  assert.equal(m.baseChecklist(input({ roster, thresholds: { coverage: 1, runwayYears: 3, fuel: null } })).supplies.state, 'short', 'three years asked is not')

  const incoming = m.baseChecklist(input({ roster, supplied: [{ populationId: 1, low: { result: { status: 'estimated', value: 1000 } } }], years: 2 })).supplies

  assert.deepEqual([incoming.basis, incoming.production], ['incoming', 500], 'with incoming minerals the firm output over two years makes 500 a year')
  near(incoming.runway, 1000 / 300, 'and the stock lasts 1,000 over 300 years')
  assert.deepEqual(m.baseChecklist(input({ roster, reserves: null })).supplies.runway, null, 'reserves not read leave the runway unknown')
  assert.equal(m.baseChecklist(input({ roster: [line(cls(1, 4), 3)] })).supplies.upkeep, 1000 * (1000 / 1200) * 1, 'over capacity the upkeep is drawn at the coverage')

  const nowhere = m.baseChecklist(input({ roster, locations: [] })).supplies

  assert.deepEqual([nowhere.stock, nowhere.kept, nowhere.usable, nowhere.runway, nowhere.state], [null, null, null, null, 'unknown'], 'with no maintenance location at the base the stock, the reserve and the runway are unknown, never 0 or endless')
})

check('thresholds', 'a blank threshold is no threshold, never one of 0', async ({ checklist: m }) => {
  const blank = m.baseChecklist(input({ roster: [line(cls(1, 4), 3)], thresholds: { coverage: null, runwayYears: null, fuel: null } }))

  assert.deepEqual([blank.maintenance.state, blank.supplies.state, blank.fuel.state], ['not-set', 'not-set', 'not-set'], 'no coverage, runway or fuel asked sets none')
  near(blank.maintenance.coverage, 1000 / 1200, 'and the coverage is still drawn')
  assert.deepEqual(m.problemsOf({ base: { type: 'body', id: 1, name: 'A', systemId: 1, systemName: 'S', origin: { campaignId: 'c1', branchId: 'b1' }, confirmed: { fingerprint: 'f', name: 'A', classes: null, gameTime: 0 } }, roster: [], thresholds: { coverage: null, runwayYears: null, fuel: null }, planned: [], note: '' }), [], 'a record may keep no threshold')
})

check('no-overhauls', 'overhauls off: capacity and supplies are not needed for upkeep', async ({ checklist: m }) => {
  const off = m.baseChecklist(input({ roster: [line(cls(1, 4), 3)], noOverhauls: true }))

  assert.deepEqual([off.maintenance.state, off.maintenance.noOverhauls, off.shortfalls.maintenance], ['not-needed', true, false], 'maintenance capacity is not needed')
  assert.deepEqual([off.supplies.state, off.supplies.upkeep], ['not-needed', 0], 'and no upkeep is drawn')
})

// An in-memory store of the scenario repository, as check-scenario-records keeps one.
const memory = () => {
  const files = new Map()
  const store = (name) => ({
    get store () {
      return JSON.parse(JSON.stringify(files.get(name) || {}))
    },
    set store (value) {
      files.set(name, JSON.parse(JSON.stringify(value)))
    },
    update (change) {
      this.store = change(this.store)

      return this.store
    },
  })

  return { open: (campaignId) => store(campaignId), registry: () => ({}) }
}

check('record', 'a kept checklist reads back, and a class it cannot hold is unknown', async ({ checklist: m, records }) => {
  const registry = records.createAdapterRegistry()

  m.registerBaseChecklists(registry.register)

  const repository = records.createRepository({ storage: memory(), adapters: registry })
  const scope = { campaignId: 'c1', RaceID: 7, branchId: 'b1', gameTime: 1000 }
  const classes = new Map([[1, cls(1, 4)], [2, cls(2, 40)]])
  const context = (objects) => ({ objects, GameID: 1, RaceID: 7, campaignId: 'c1', branchId: 'b1', branches: null })
  const open = context({ body: new Map([[BODY.id, BODY]]), class: classes })
  const saved = await m.saveChecklist(repository, scope, { body: BODY, roster: [{ classId: 1, count: 2 }, { classId: 2, count: 1 }], thresholds: { coverage: 0.9, runwayYears: 2, fuel: 5000 }, planned: ['refuel'], note: 'Forward base', context: open })

  assert.equal(saved.ok, true, `the checklist is kept: ${saved.message || ''}`)

  const [entry] = m.readChecklists(repository, scope, open).entries

  assert.deepEqual([entry.base.id, entry.applied, entry.roster.map((item) => [item.class.id, item.count, item.class.verdict.state]), entry.thresholds, entry.planned], [BODY.id, true, [[1, 2, 'held'], [2, 1, 'held']], { coverage: 0.9, runwayYears: 2, fuel: 5000 }, ['refuel']], 'it reads back with its body, roster, thresholds and plans held')
  assert.equal(m.rosterFigures(m.rosterOf(entry)).tons, 2 * 200 + 2000, 'and its roster weighs 2,400 t')

  const renamed = context({ body: new Map([[BODY.id, BODY]]), class: new Map([[1, cls(1, 4)], [2, { ...cls(2, 40), name: 'Another class' }]]) })
  const [again] = m.readChecklists(repository, scope, renamed).entries

  assert.notEqual(again.roster[1].class.verdict.state, 'held', 'a class renamed under its ID is not held')
  assert.deepEqual([m.rosterOf(again)[1].cls, m.rosterFigures(m.rosterOf(again)).tons, m.rosterFigures(m.rosterOf(again)).unknown], [null, null, 1], 'its line is unknown and so is the roster\'s tonnage')

  const gone = context({ body: new Map([[BODY.id, BODY]]), class: new Map([[1, cls(1, 4)]]) })

  assert.equal(m.rosterFigures(m.rosterOf(m.readChecklists(repository, scope, gone).entries[0])).tons, null, 'a class no longer in the save leaves it unknown too')

  const twice = await m.saveChecklist(repository, scope, { body: BODY, roster: [], thresholds: {}, context: open })

  assert.equal(twice.code, 'exists', 'a second checklist for the same body is refused')
})

// ---- On the fixture save -----------------------------------------------------------------------------------------------

check('site', 'the services, deposits, recreational modules and classes of the save', async ({ checklist: m }) => {
  const db = new Database(SAVE, { readonly: true })

  try {
    const all = (sql) => db.query(sql).all()
    const colonies = all(`select PopulationID, SystemBodyID from FCT_Population where GameID = ${G} and RaceID = ${R} order by PopulationID`)
    const truth = new Map(all(`select i.PopID as id, max(d.MassRefuelling > 0) as refuel, max(d.MassOrdnanceTransfer > 0) as ordnance, max(d.MaintenanceValue > 0) as maintenance from FCT_PopulationInstallations i join DIM_PlanetaryInstallation d on d.PlanetaryInstallationID = i.PlanetaryInstallationID join FCT_Population p on p.PopulationID = i.PopID where i.GameID = ${G} and p.RaceID = ${R} and i.Amount > 0 group by i.PopID`).map((row) => [row.id, row]))
    const site = await m.loadBaseSite(adapter(db), { GameID: G, RaceID: R, bodyId: colonies[0].SystemBodyID, colonyIds: colonies.map((row) => row.PopulationID) })
    const wrong = colonies.filter((row) => {
      const want = truth.get(row.PopulationID) || { refuel: 0, ordnance: 0, maintenance: 0 }
      const got = site.services.get(row.PopulationID) || { refuel: false, ordnance: false, maintenance: false }

      return got.refuel !== (want.refuel === 1) || got.ordnance !== (want.ordnance === 1) || got.maintenance !== (want.maintenance === 1)
    })

    assert.deepEqual(wrong.slice(0, 3).map((row) => row.PopulationID), [], 'each colony\'s refuelling, ordnance transfer and maintenance are those of its installations')
    assert.ok([...site.services.values()].some((services) => services.refuel) && [...site.services.values()].some((services) => !services.refuel), 'the save holds colonies with and without refuelling')

    const [surveyed] = all(`select s.SystemBodyID as id from FCT_SystemBodySurveys s where s.GameID = ${G} and s.RaceID = ${R} and exists (select 1 from FCT_MineralDeposit d where d.GameID = ${G} and d.SystemBodyID = s.SystemBodyID and d.MaterialID = 1) order by s.SystemBodyID limit 1`)
    const [unsurveyed] = all(`select b.SystemBodyID as id from FCT_SystemBody b where b.GameID = ${G} and b.SystemID in (select SystemID from FCT_RaceSysSurvey where GameID = ${G} and RaceID = ${R}) and not exists (select 1 from FCT_SystemBodySurveys s where s.GameID = ${G} and s.RaceID = ${R} and s.SystemBodyID = b.SystemBodyID) order by b.SystemBodyID limit 1`)
    const deposit = all(`select Amount from FCT_MineralDeposit where GameID = ${G} and SystemBodyID = ${surveyed.id} and MaterialID = 1`)[0].Amount
    const known = await m.loadBaseSite(adapter(db), { GameID: G, RaceID: R, bodyId: surveyed.id })
    const blind = await m.loadBaseSite(adapter(db), { GameID: G, RaceID: R, bodyId: unsurveyed.id })

    assert.deepEqual([known.deposits.surveyed, known.deposits.minerals[0].amount], [true, deposit], 'a surveyed body gives its Duranium deposit')
    assert.deepEqual([blind.deposits.surveyed, blind.deposits.minerals.map((mineral) => mineral.amount)], [false, [null, null, null]], 'an unsurveyed body gives none, never 0')

    const fleets = all(`select f.FleetID as id from FCT_Ship s join FCT_Fleet f on f.FleetID = s.FleetID where s.GameID = ${G} and s.RaceID = ${R} and s.ShipClassID in (select cc.ClassID from FCT_ClassComponent cc join FCT_ShipDesignComponents d on d.SDComponentID = cc.ComponentID where d.ComponentTypeID = 57) group by f.FleetID order by f.FleetID`).map((row) => row.id)

    assert.deepEqual(site.recreation.map((fleet) => fleet.FleetID).sort((a, b) => a - b), fleets, 'the fleets with a ship of a class with a recreational module')

    const classes = await m.loadChecklistClasses(adapter(db), { GameID: G, RaceID: R })
    const rows = all(`select ShipClassID as id, Size, ProtectionValue, PlannedDeployment, Commercial from FCT_ShipClass where GameID = ${G} and RaceID = ${R}`)
    const off = rows.filter((row) => {
      const got = classes.get(row.id)

      return !got || got.sizeHS !== row.Size || got.protection !== row.ProtectionValue || got.deployment !== row.PlannedDeployment || got.commercial !== (row.Commercial === 1)
    })

    assert.deepEqual([classes.size, off.slice(0, 3).map((row) => row.id)], [rows.length, []], 'every class of the race with its size, protection, deployment and commercial flag')
  } finally {
    db.close()
  }
})

// ---- The faults ------------------------------------------------------------------------------------------------------

// [name, from, to, the checks that must fail]
const FAULTS = [
  ['capacity weighed against the roster alone', 'const total = existing === null || roster.tons === null ? null : existing + roster.tons', 'const total = existing === null || roster.tons === null ? null : roster.tons', ['roster-capacity']],
  ['a commercial class is maintained', 'Commercial: cls.commercial === null ? null : cls.commercial ? 1 : 0,', 'Commercial: 0,', ['roster-capacity']],
  ['a pool joins at any distance in the system', 'location.pool.SystemID === body.systemId && withinUnits(location.pool, placeOf(body))', 'location.pool.SystemID === body.systemId', ['roster-capacity']],
  ['repair tests the smallest ship', 'known.slice().sort((a, b) => b.cls.sizeHS - a.cls.sizeHS)[0].cls', 'known.slice().sort((a, b) => a.cls.sizeHS - b.cls.sizeHS)[0].cls', ['repair-fit']],
  ['a yard at any colony repairs at the base', 'const baseYards = yards.filter((yard) => ids.has(yard.populationId))', 'const baseYards = yards', ['repair-fit']],
  ['a planned service counts as present', 'const serviceState = ({ present, queued, planned }) => (present === true ?', 'const serviceState = ({ present, queued, planned }) => (present === true || planned ?', ['prospective']],
  ['a protection that cannot be settled reads as no danger', "return found ? (found.assumed ? 'unknown' : 'short')", "return found ? (found.assumed ? 'no-danger' : 'short')", ['protection']],
  ['the roster\'s protection is counted as present', "return { key: 'protection', state: verdict(system),", "return { key: 'protection', state: verdict(withRoster),", ['protection']],
  ['an unsurveyed deposit counts as none', 'const local = minerals.map((mineral) => (mineral.amount === null ? null : mineral.amount > 0))', 'const local = minerals.map((mineral) => mineral.amount > 0)', ['separate']],
  ['a capacity shortfall is also a supply shortfall', "supply: shortOf([supplies.state === 'not-needed'", "supply: shortOf([maintenance.state, supplies.state === 'not-needed'", ['separate']],
  ['the reserves are not held back from the supplies', 'const usable = stock === null || kept === null ? null : Math.max(0, stock - kept)\n  const net', 'const usable = stock === null || kept === null ? null : stock\n  const net', ['supplies']],
  ['overhauls off still asks capacity', "const state = noOverhauls === true ? 'not-needed' : threshold === null ? 'not-set' : coverage === null", "const state = false ? 'not-needed' : threshold === null ? 'not-set' : coverage === null", ['no-overhauls']],
  ['a blank coverage reads as met', "threshold === null ? 'not-set' : coverage === null ? 'unknown'", "coverage === null ? 'unknown'", ['thresholds']],
  ['a base with no maintenance location keeps a reserve of 0', 'const kept = !pool ? null :', 'const kept = !pool ? 0 :', ['supplies']],
  ['a base with no maintenance location has a stock of 0', 'const stock = !pool ? null :', 'const stock = !pool ? 0 :', ['supplies']],
  ['shore leave of a roster whose need is not known reads as missing', "state: needs === null && state === 'missing' ? 'unknown' : state,", 'state,', ['prospective']],
  ['a line whose class is not known weighs nothing', '    if (!line.cls) {\n      unknown += 1\n', '    if (!line.cls) {\n', ['roster-capacity', 'record']],
  ['an unsurveyed body gives a deposit of 0', 'amount: surveyed ? (row ? row.Amount : 0) : null', 'amount: surveyed ? (row ? row.Amount : 0) : 0', ['site']],
]

const main = async () => {
  let checks = 0
  let failures = 0
  const report = (name, ok, detail = '') => {
    checks += 1
    failures += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${String(detail).split('\n').slice(0, 4).join(' | ')}` : ''}`)
  }
  const head = await runChecks(CHECKS, await load())

  head.forEach((result) => report(`${result.id}: ${result.name}`, result.ok, result.detail))

  if (mutating()) {
    for (const [name, from, to, fails] of FAULTS) {
      fails.forEach((id) => assert.ok(CHECKS.some((item) => item.id === id), `${name}: no check ${id}`))

      const failed = judged(await runChecks(CHECKS, await load(plantedPatch(MODULE, source, from, to))), name)
      const caught = caughtBy(failed, fails, { name })

      report(`fault caught: ${name}`, caught, caught ? '' : `not failed by an assertion: ${fails.filter((id) => !failed.some((result) => result.id === id)).join(', ')}`)
    }
  }

  console.log(`${checks - failures} of ${checks} checks passed`)
  process.exitCode = failures ? 1 : 0
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
