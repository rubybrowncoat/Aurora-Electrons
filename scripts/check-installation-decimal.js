/*
  Installation categories outside mining are summed as the game sums them: each saved amount and installation value is converted to decimal, the category is added in decimal, and only then is the sum cut to a whole count or tested against its threshold. Each family uses its own loader on an in-memory copy of the fixture, with a binary sum just below the whole number the decimal sum reaches and a control 0.01 under it. A third case checks an unavailable installation definition or terraforming modifier:
  - terraforming installations (utilities/terraform-capacity.js): the whole count of the breakdown and the installations' output;
  - the naval headquarters level of an admin command's population and the reach of its radius (utilities/naval-admins.js);
  - the construction, ordnance and light naval factory categories of the production capacity (mixins/production-modifiers.js), each cut to a whole count before the yearly capacity;
  - the refuelling, ordnance transfer and cargo shuttle marks of the Empire Logistics summary (utilities/empire-logistics.js).
  The expected counts are worked by hand from the planted amounts and the installation values. The planted faults restore binary summation, drop an installation whose definition is missing, or read an unknown result as known.

  bun scripts/check-installation-decimal.js [--no-mutations]
  Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { instantiate } = require('./lib/page-loader')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const GAME = FIXTURE.gameId
const RACE = FIXTURE.raceId

const renderer = (...parts) => path.join(root, 'src', 'renderer', ...parts)
const FILES = {
  terraform: renderer('utilities', 'terraform-capacity.js'),
  naval: renderer('utilities', 'naval-admins.js'),
  mixin: renderer('mixins', 'production-modifiers.js'),
  empire: renderer('utilities', 'empire-logistics.js'),
}
const NAMES = { terraform: '../utilities/terraform-capacity', naval: '../utilities/naval-admins', mixin: '../mixins/production-modifiers', empire: '../utilities/empire-logistics' }
const textOf = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([key, file]) => [key, textOf(file)]))

const STUBS = {
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}
const STORE = { $store: { getters: { config: { get: (_key, fallback) => fallback } }, state: {}, dispatch: async () => {} } }

// The fixture's colonies the installations are planted at, the naval admin command on the first of them and the installation types of each family: the game's own (Terraforming Installation 6, Automated Terraformer 64, Naval Headquarters 44, Construction Factory 5, Ordnance Factory 34, Light Naval Factory 35, Conventional Industry 38, Spaceport 33, Refuelling Station 43, Ordnance Transfer Station 45, Cargo Shuttle Station 46, Starport 65) and, where the game has only two types of a category, a third planted as a copy of the first.
const COLONY = { naval: 48979, terraform: 48980, construction: 48981, ordnance: 48982, fighter: 48983, refuel: 48984, transfer: 48985, shuttle: 48986 }
const COMMAND = 1351
const PLANTED_TYPE = { terraform: 9900001, naval: 9900002, navalSecond: 9900003, missing: 9900004 }

// Three amounts of value 1 whose decimal sum is 1 and whose binary sum is 0.9999999999999999 in either order of addition; the control's last amount is 0.01 less, a decimal sum of 0.99.
// For each factory, 0.08 plus Conventional Industry at 9.2 × 0.1, 18.4 × 0.05 or 36.8 × 0.025 is 1 in decimal and 0.9999999999999999 in binary. The control installs 0.07 of the factory.
// In the unknown case the middle installation or factory has no definition. Terraforming retains its installations but loses its joined political-status modifier.

const plantedInstallations = (kind) => {
  const control = kind === 'under'
  const [first, second, third] = [0.08, 0.57, control ? 0.34 : 0.35]
  const factory = control ? 0.07 : 0.08
  const typeOf = (id) => kind === 'unknown' ? PLANTED_TYPE.missing : id

  return {
    [COLONY.terraform]: [[6, first], [64, second], [PLANTED_TYPE.terraform, third]],
    [COLONY.naval]: [[44, first], [typeOf(PLANTED_TYPE.naval), second], [PLANTED_TYPE.navalSecond, third]],
    [COLONY.construction]: [[typeOf(5), factory], [38, 9.2]],
    [COLONY.ordnance]: [[typeOf(34), factory], [38, 18.4]],
    [COLONY.fighter]: [[typeOf(35), factory], [38, 36.8]],
    [COLONY.refuel]: [[33, first], [typeOf(43), second], [65, third]],
    [COLONY.transfer]: [[33, first], [typeOf(45), second], [65, third]],
    [COLONY.shuttle]: [[33, first], [typeOf(46), second], [65, third]],
  }
}

let BYTES = null

// An in-memory copy of the fixture whose planted colonies hold only the installations of the case. A dangling installation with amount zero cannot affect the known cases.
const copyOf = (kind) => {
  BYTES = BYTES || fs.readFileSync(path.join(root, FIXTURE.file))

  const database = Database.deserialize(BYTES)
  const names = database.query('select name from pragma_table_info(\'DIM_PlanetaryInstallation\')').all().map((row) => `"${row.name}"`)
  const copyType = (id, from) => database.run(`insert into DIM_PlanetaryInstallation (${names.join(', ')}) select ${names.map((name) => (name === '"PlanetaryInstallationID"' ? id : name)).join(', ')} from DIM_PlanetaryInstallation where PlanetaryInstallationID = ${from}`)

  copyType(PLANTED_TYPE.terraform, 6)
  copyType(PLANTED_TYPE.naval, 44)
  copyType(PLANTED_TYPE.navalSecond, 44)

  if (kind === 'unknown') {
    database.run(`update FCT_Population set PoliticalStatus = (select max(StatusID) + 1 from DIM_PopPoliticalStatus) where PopulationID = ${COLONY.terraform}`)
  }

  Object.entries(plantedInstallations(kind)).forEach(([colony, rows]) => {
    database.run(`delete from FCT_PopulationInstallations where PopID = ${colony}`)
    if (kind !== 'unknown') rows.push([PLANTED_TYPE.missing, 0])
    rows.forEach(([type, amount]) => database.run(`insert into FCT_PopulationInstallations (GameID, PopID, PlanetaryInstallationID, Amount) values (${GAME}, ${colony}, ${type}, ${amount})`))
  })

  return database
}

const adapterOf = (database) => ({ query: async (sql) => [database.query(sql).all()] })

const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b))

const worldOf = (texts = ORIGINALS) => loadUtilities([...Object.values(NAMES), '../utilities/minerals', '../utilities/provenance'], { stubs: STUBS, sources: Object.fromEntries(Object.entries(NAMES).map(([key, name]) => [name, texts[key]])) })

// A known whole count is 1 where the decimal sum reaches 1 and 0 for the control. A missing definition leaves the count unknown.
const CASES = [{ label: 'near-integer', kind: 'near', whole: 1 }, { label: 'control', kind: 'under', whole: 0 }, { label: 'missing lookup', kind: 'unknown', whole: null }]

const CHECKS = [
  {
    name: 'terraforming: the installations are counted whole from their decimal sum',
    run: async (m, database, { whole }) => {
      const terraform = m[NAMES.terraform]
      const sources = await terraform.loadTerraformSources(adapterOf(database), { GameID: GAME, RaceID: RACE })
      const source = sources.colonies[COLONY.terraform]
      const breakdown = terraform.terraformBreakdown({ raceRate: sources.raceRate, speed: sources.speed, source })
      const line = breakdown.lines.find((item) => item.key === 'installations')

      assert.equal(line.value, whole ?? 1, 'the whole count of the terraforming installations')
      assert.equal(breakdown.installations.status === 'unavailable', whole === null, 'the output needs a resolved political-status modifier')

      if (whole === null) {
        return
      }

      const modifier = breakdown.lines.filter((item) => ['governor', 'sector', 'efficiency', 'radiation', 'stability', 'status'].includes(item.key)).reduce((product, item) => product * item.value, 1)

      assert.ok(near(breakdown.installations.value, sources.raceRate * whole * modifier), `the installations' output ${breakdown.installations.value} is the rate times ${whole} whole installations times the modifier`)
    },
  },
  {
    name: 'naval headquarters: the level is the whole decimal sum and sets the radius',
    run: async (m, database, { whole }) => {
      const admins = await m[NAMES.naval].loadNavalAdmins(adapterOf(database), { GameID: GAME, RaceID: RACE, bonusId: 6, share: 'Industrial' })
      const admin = admins[COMMAND]
      const own = database.query(`select SystemID from FCT_Population where PopulationID = ${COLONY.naval}`).get().SystemID

      assert.equal(admin.HeadquartersLevel, whole, 'the headquarters level')
      assert.ok(admin.Systems.has(own), 'the command reaches its own system')

      if (whole === null) {
        assert.equal(m['../utilities/minerals'].navalAdminChain(admins, own, COMMAND).bonus, null, 'the chain of a command whose level is unknown is unknown, never a multiplier')

        return
      }

      assert.equal(admin.Systems.size > 1, whole >= 1, `a level of ${whole} reaches ${whole >= 1 ? 'beyond' : 'no system but'} its own system (${admin.Systems.size} reached)`)
    },
  },
  {
    name: 'production capacity: each factory category is a whole count before the yearly capacity',
    run: async (m, database, { whole }) => {
      const mixin = m[NAMES.mixin]
      const vm = instantiate(mixin.default, { ...STORE, data: { database: adapterOf(database), GameID: GAME, RaceID: RACE, loadErrors: {} } })

      await vm.runAsync('populationProductionModifiers')

      // When the definitions resolve, the other categories of each colony come from Conventional Industry alone: construction 1.84 and 3.68 (whole 1 and 3), ordnance 0.46 and 1.84 (0 and 1), light naval 0.23 and 0.46 (0).
      const expected = { [COLONY.construction]: { ConstructionPower: whole, OrdnanceProductionPower: 0, FighterProductionPower: 0 }, [COLONY.ordnance]: { ConstructionPower: 1, OrdnanceProductionPower: whole, FighterProductionPower: 0 }, [COLONY.fighter]: { ConstructionPower: 3, OrdnanceProductionPower: 1, FighterProductionPower: whole } }
      const kinds = { construction: ['ConstructionPower', COLONY.construction, 'ConstructionProduction'], ordnance: ['OrdnanceProductionPower', COLONY.ordnance, 'OrdnanceProduction'], fighter: ['FighterProductionPower', COLONY.fighter, 'FighterProduction'] }

      Object.entries(expected).forEach(([colony, counts]) => Object.entries(counts).forEach(([column, count]) => assert.equal(vm.populationProductionModifiers[colony][column], whole === null ? null : count, `colony ${colony}: ${column}`)))

      Object.entries(kinds).forEach(([kind, [column, colony, rate]]) => {
        const row = vm.populationProductionModifiers[colony]
        const result = vm.populationCapacityResult(colony, kind)
        const engineers = kind === 'construction' ? row.ConstructionProduction * row.GroundConstructionPower : 0
        const orbital = kind === 'ordnance' && row.OrbitalOrdnance ? row.OrbitalOrdnance.value : 0

        if (whole === null) {
          assert.equal(result.status, 'unavailable', `${kind} capacity with a missing installation definition`)

          return
        }

        assert.ok(near(result.value, row[rate] * row.OverallProductionModifier * expected[colony][column] + engineers + orbital), `${kind} capacity ${result.value} takes ${expected[colony][column]} whole installations`)
      })
    },
  },
  {
    name: 'empire logistics: the service marks test the whole decimal sum',
    run: async (m, database, { whole }) => {
      const empire = m[NAMES.empire]
      const sources = await empire.loadSummarySources(adapterOf(database), { GameID: GAME, RaceID: RACE })
      const colonies = [COLONY.refuel, COLONY.transfer, COLONY.shuttle].map((id) => ({ PopulationID: id, PopName: `C${id}`, SystemID: 1, Xcor: 0, Ycor: 0, MaintenanceFacilities: 0, Refineries: 0, MaintenanceCapacity: 1000, Efficiency: 1, CapacityModifier: 1, EconomicProdModifier: 1, MSPProduction: 100, FuelProduction: 1000000, MaintenanceStockpile: 0, MaintProdStatus: 1, FuelStockpile: 0, FuelProdStatus: 1 }))
      const rows = empire.summaryRows({ colonies, sources: { ...sources, tonnage: [], modules: [] }, modifierOf: () => 1 })
      const marks = (id) => {
        const row = rows.find((item) => item.PopulationID === id)

        return row ? [row.refuel, row.ordnance, row.resupply] : [false, false, false]
      }
      if (whole === null) {
        for (const id of [COLONY.refuel, COLONY.transfer, COLONY.shuttle]) {
          assert.deepEqual(marks(id), [null, null, null], 'a missing definition can affect any service')
        }

        return
      }

      const on = whole >= 1

      assert.deepEqual(marks(COLONY.refuel), [on, false, false], 'refuelling station: refuelling, ordnance transfer and resupply marks')
      assert.deepEqual(marks(COLONY.transfer), [false, on, false], 'ordnance transfer station: refuelling, ordnance transfer and resupply marks')
      assert.deepEqual(marks(COLONY.shuttle), [false, false, on], 'cargo shuttle station: refuelling, ordnance transfer and resupply marks')
    },
  },
]

// The binary sum of a category's terms, as the app took it before the decimal producer: the planted faults put it back in one family each.
const BINARY = (terms) => `Math.floor(JSON.parse(${terms}).reduce((total, term) => total + (term ? Number(term[0]) * Number(term[1]) : 0), 0))`
const INSTALLATION_JOIN = 'from FCT_PopulationInstallations left join DIM_PlanetaryInstallation'
const MATCHED_INSTALLATIONS = 'from FCT_PopulationInstallations inner join DIM_PlanetaryInstallation'

// `case`: the case whose check of the family must fail (near-integer when not given).
const FAULTS = [
  { name: 'the terraforming count taken from the binary sum', target: 'terraform', from: 'const whole = isNumber(source.installations) ? wholeCapacity(source.installations, source.installationTerms) : null', to: `const whole = isNumber(source.installations) ? ${BINARY('source.installationTerms')} : null`, fails: ['terraforming'] },
  { name: 'the terraforming output taken from the binary sum', target: 'terraform', from: 'raceRate * wholeCapacity(source.installations, source.installationTerms) * modifier.value', to: `raceRate * ${BINARY('source.installationTerms')} * modifier.value`, fails: ['terraforming'] },
  { name: 'the headquarters level taken from the binary sum', target: 'naval', from: 'const level = wholeCapacity(null, terms)', to: `const level = ${BINARY('terms')}`, fails: ['naval headquarters'] },
  { name: 'the factory categories taken from the binary sum', target: 'mixin', from: 'const count = wholeCapacity(null, terms)', to: `const count = ${BINARY('terms')}`, fails: ['production capacity'] },
  { name: 'the refuelling mark taken from the binary sum', target: 'empire', from: 'figure(\'refuel\', serviceMark(service.RefuelPoints, service.RefuelTerms),', to: 'figure(\'refuel\', Math.trunc(service.RefuelPoints) > 0,', fails: ['empire logistics'] },
  { name: 'the ordnance transfer mark taken from the binary sum', target: 'empire', from: 'figure(\'ordnance\', serviceMark(service.OrdnancePoints, service.OrdnanceTerms),', to: 'figure(\'ordnance\', Math.trunc(service.OrdnancePoints) > 0,', fails: ['empire logistics'] },
  { name: 'the cargo shuttle mark taken from the binary sum', target: 'empire', from: 'figure(\'resupply\', serviceMark(service.ShuttlePoints, service.ShuttleTerms),', to: 'figure(\'resupply\', Math.trunc(service.ShuttlePoints) > 0,', fails: ['empire logistics'] },
  { name: 'a headquarters installation with no definition dropped', target: 'naval', from: INSTALLATION_JOIN, to: MATCHED_INSTALLATIONS, fails: ['naval headquarters'], case: 'missing lookup' },
  { name: 'an unknown headquarters level read as no headquarters', target: 'naval', from: 'return Number.isFinite(level) ? level : null', to: 'return Number.isFinite(level) ? level : 0', fails: ['naval headquarters'], case: 'missing lookup' },
  { name: 'a command whose level is unknown applies its bonus', target: 'naval', from: '!unevaluable && (levelUnknown || radiusUnknown)', to: '!unevaluable && radiusUnknown', fails: ['naval headquarters'], case: 'missing lookup' },
  { name: 'a factory with no definition dropped', target: 'mixin', from: INSTALLATION_JOIN, to: MATCHED_INSTALLATIONS, fails: ['production capacity'], case: 'missing lookup' },
  { name: 'an unknown factory category read as none', target: 'mixin', from: 'return isNumber(count) ? count : null', to: 'return isNumber(count) ? count : 0', fails: ['production capacity'], case: 'missing lookup' },
  { name: 'a service installation with no definition dropped', target: 'empire', from: INSTALLATION_JOIN, to: MATCHED_INSTALLATIONS, fails: ['empire logistics'], case: 'missing lookup' },
  { name: 'an unknown service mark read as no mark', target: 'empire', from: 'return Number.isNaN(count) ? null : count > 0', to: 'return count > 0', fails: ['empire logistics'], case: 'missing lookup' },
]

const copies = new Map()
const copyFor = (kind) => copies.get(kind) || copies.set(kind, copyOf(kind)).get(kind)

const failedOf = async (m) => {
  const failed = []

  for (const { name, run } of CHECKS) {
    for (const item of CASES) {
      const label = `${name} (${item.label})`

      try {
        await run(m, copyFor(item.kind), item)
      } catch (error) {
        failed.push({ name: label, message: error.message, valueFailure: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
      }
    }
  }

  return failed
}

const main = async () => {
  let passed = 0
  let total = 0

  try {
    const failed = await failedOf(await worldOf())

    total += CHECKS.length * CASES.length
    passed += CHECKS.length * CASES.length - failed.length
    failed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))

    for (const fault of mutating() ? FAULTS : []) {
      total++

      try {
        const texts = { ...ORIGINALS, [fault.target]: plantedPatch(FILES[fault.target], ORIGINALS[fault.target], fault.from, fault.to) }
        const result = await failedOf(await worldOf(texts))
        const invalid = result.find(({ valueFailure }) => !valueFailure)

        if (invalid) {
          throw new Error(`a check failed without a value: ${invalid.name}: ${invalid.message}`)
        }

        const missing = fault.fails.filter((start) => !result.some((failure) => failure.name.startsWith(start) && failure.name.endsWith(`(${fault.case || 'near-integer'})`)))

        if (missing.length) {
          throw new Error(`the check does not fail: ${missing.join(', ')}`)
        }

        const stray = result.filter((failure) => !fault.fails.some((start) => failure.name.startsWith(start)))

        if (stray.length) {
          throw new Error(`a check of another family fails: ${stray.map((failure) => failure.name).join(', ')}`)
        }

        passed++
      } catch (error) {
        console.log(`FAIL fault: ${fault.name}\n     ${error.message}`)
      }
    }
  } finally {
    copies.forEach((database) => database.close())
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

main()
