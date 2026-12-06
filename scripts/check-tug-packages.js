// Saved designs on a fixed route: combined mass, fuel of the powered hull, parallel cargo handling and whether the fleet can issue the orders and cross the points it needs.
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const design = (ShipClassID, ClassName, fields) => ({ ShipClassID, ClassName, Size: 20, Cost: 100, ClassCrew: 10, ArmourThickness: 2, MaxSpeed: 3000, EnginePower: 60, UndamagedEnginePower: 60, FuelEfficiency: 0.5, FuelCapacity: 100, CargoCapacity: 0, ColonistCapacity: 0, RaceNPR: 0, ShuttleTechnology: 2, CargoShuttleStrength: 1, ShuttleStrength: 1, MilitaryEngines: 0, Drive: 0, AnyDrive: 0, DriveUpper: 0, AnyDriveUpper: 0, TractorCapacity: 0, ...fields })
const tug = design(1, 'Tug', { TractorCapacity: 1, AnyDrive: 50, AnyDriveUpper: 50 })
const light = design(2, 'Light barge', { Size: 40, Cost: 55, CargoCapacity: 1000, EnginePower: 0, UndamagedEnginePower: 0, MaxSpeed: 1, ShuttleStrength: 0, CargoShuttleStrength: 0 })
const heavy = { ...light, ShipClassID: 3, ClassName: 'Heavy barge', Size: 70, CargoCapacity: 1500, EnginePower: 15, UndamagedEnginePower: 15, FuelCapacity: 0 }
const freighter = design(4, 'Freighter', { Size: 30, CargoCapacity: 900, CargoHoldPoints: 900, MaxSpeed: 2000, ShuttleStrength: 2, CargoShuttleStrength: 2, FuelEfficiency: 0.25 })
const endpoints = { origin: { place: 'A', colony: true, service: false }, destination: { place: 'B', colony: true, service: true } }
const point = (SystemID) => ({ SystemID, JumpGateStrength: 1 })
const flight = (at, km, previous = null) => ({ kind: 'fly', at, legKm: km, previous, origin: point(1) })
const jump = (at, previous) => ({ kind: 'jump', at, previous })
const route = { km: 1998000, jumps: 0, end: flight(point(1), 1998000) }
const gated = { km: 1998000, jumps: 2, end: flight(point(3), 999000, jump(point(3), flight(point(2), 0, jump(point(2), flight(point(1), 999000))))) }
const near = (actual, expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-8, `${actual} should equal ${expected}`)

const main = async () => {
  const { 'tug-packages': { loadTugClasses, tugPackageRows }, 'hold-packages': { cargoManifest, planManifestTrips }, 'manifest-run': { manifestRuns, outpostRuns } } = await loadUtilities(['tug-packages', 'hold-packages', 'manifest-run'])
  const args = { classes: [tug, light, heavy, freighter], tugId: 1, bargeIds: [2, 3], freighterId: 4, version: '3.3.x', endpoints, systemDust: {}, reachOf: () => ({ route, pending: false, blockers: [] }) }
  const first = (overrides = {}) => tugPackageRows({ ...args, ...overrides })[0]
  const checks = {
    'Saved hull timing charges the free capacity at each typed load and the actual payload at unload'() {
      const mine = { kind: 'installation', id: 7, quantity: 4 }
      const ore = { kind: 'mineral', id: 'Duranium', quantity: 600 }
      const installations = [{ id: 7, name: 'Mine', points: 600 }]
      const plansFor = (entries) => {
        const manifest = cargoManifest(entries, installations)

        return { whole: planManifestTrips(manifest, 900, 'whole'), fractional: planManifestTrips(manifest, 900, 'fractional') }
      }
      const mixed = plansFor([mine, ore])
      const runs = manifestRuns({ ...freighter, CargoCapacity: 899 }, mixed, args)

      // Whole: four trips, each starts orders at 900 and 300 points. The game plan loads only one order on three of those trips.
      assert.deepEqual([runs.whole.status, runs.whole.handlingSeconds, runs.whole.timeLow, runs.whole.time], ['ok', 36000, 43992, 43992])
      assert.deepEqual([runs.fractional.status, runs.fractional.handlingSeconds, runs.fractional.time], ['ok', 31500, 39492])
      near(runs.fractional.fuel, 33.3)
      near(runs.whole.pointsPerYearPerBP, 3600 * 31536000 / (43992 * 100))

      // Only 100 points are aboard on the second trip, but the loading timer still starts from an empty 900-point hold.
      const partialTrip = manifestRuns(freighter, plansFor([{ ...ore, quantity: 500 }]), args).whole

      assert.deepEqual([partialTrip.handlingSeconds, partialTrip.time], [12333, 16329])
      near(partialTrip.fuel, 16.65)

      const remainder = manifestRuns(freighter, plansFor([{ ...mine, quantity: 1.5 }]), args)

      assert.deepEqual([remainder.whole.status, remainder.whole.time, remainder.whole.pointsPerYearPerBP, remainder.fractional.status], ['partial', null, null, 'ok'])
      const blocked = manifestRuns({ ...freighter, CargoShuttleStrength: 0, ShuttleStrength: 0 }, mixed, args).whole
      const ranged = manifestRuns({ ...freighter, FuelCapacity: 1 }, mixed, args).fractional

      assert.deepEqual([blocked.status, blocked.time, blocked.pointsPerYearPerBP], ['blocked', null, null])
      assert.deepEqual([ranged.status, ranged.time, ranged.pointsPerYearPerBP], ['range', null, null])
    },
    'Outpost service is checked before, not after, the station arrives; removing origin service can stop the next trip'() {
      const request = cargoManifest([{ kind: 'installation', id: 46, quantity: 1 }], [{ id: 46, points: 250000 }])
      const plans = { whole: planManifestTrips(request, 25000, 'whole'), fractional: planManifestTrips(request, 25000, 'fractional') }
      const carrier = { ...freighter, CargoHoldPoints: 25000 }
      const bayless = { ...carrier, ShuttleStrength: 0, CargoShuttleStrength: 0 }
      const stock = { origin: [{ id: 46, shuttle: 1, amount: 2 }], destination: [{ id: 46, shuttle: 1, amount: 0.75 }], shuttle: 1 }
      const run = outpostRuns(carrier, plans, args, stock).fractional

      // Three of the ten 0.1-station trips unload before service reaches one. Loading has both bay and colony support throughout.
      assert.deepEqual([run.status, run.handlingSeconds, run.time], ['ok', 17 * 83333 + 3 * 125000, 17 * 83333 + 3 * 125000 + 19980])
      const bare = outpostRuns(carrier, plans, { ...args, endpoints: { ...endpoints, destination: { place: 'Asteroid', colony: false, service: false } } }, stock).fractional
      const noFirst = outpostRuns(bayless, plans, args, stock).fractional
      const originDrained = outpostRuns(bayless, plans, args, { ...stock, origin: [{ id: 46, shuttle: 1, amount: 1 }], destination: [{ id: 46, shuttle: 1, amount: 1 }] }).fractional
      const unavailable = outpostRuns(carrier, plans, args, { ...stock, origin: [] }).fractional

      assert.deepEqual([bare, noFirst, originDrained, unavailable].map(({ status, time, fuel }) => [status, time, fuel]), Array.from({ length: 4 }, () => ['blocked', null, null]))
    },
    'Unknown station value never drops the repeated trips from a capacity plan'() {
      const request = cargoManifest([{ kind: 'installation', id: 46, quantity: 1 }], [{ id: 46, points: 250000 }])
      const carrier = { ...freighter, CargoHoldPoints: 25000 }
      const plans = { whole: planManifestTrips(request, 25000, 'whole'), fractional: planManifestTrips(request, 25000, 'fractional') }
      const stock = { origin: [{ id: 46, shuttle: 1, amount: 2 }], destination: [], shuttle: null }
      const result = outpostRuns(carrier, plans, args, stock).fractional

      // Handling is known for the first 0.1-station trip, not for the remaining nine. A false complete estimate must not time just the first trip.
      assert.deepEqual([result.status, result.time, result.fuel], ['unknown', null, null])
    },
    'Both typed load orders count toward jump-shock recovery before the next cycle'() {
      const request = cargoManifest([{ kind: 'installation', id: 7, quantity: 1 }, { kind: 'mineral', id: 'Duranium', quantity: 0.5 }], [{ id: 7, name: 'Mine', points: 3 }])
      const plan = planManifestTrips(request, 16, 'whole')
      const short = { km: 40000, jumps: 2, end: flight(point(3), 20000, jump(point(3), flight(point(2), 0, jump(point(2), flight(point(1), 20000))))) }
      const run = manifestRuns({ ...freighter, CargoHoldPoints: 16 }, { whole: plan, fractional: plan }, { ...args, reachOf: () => ({ route: short, pending: false }) }).whole

      // Loading takes 80 + 65 s; unloading takes 10 + 3 s. The origin interval spans 165 s and clears the low 121 s shock. The other three take 121 s each at minimum; all four take 43,380 s at maximum.
      assert.deepEqual([run.status, run.handlingSeconds, run.timeLow, run.time], ['ok', 158, 528, 173520])
      near(run.fuel, 15 * 40 / 3600)
    },
    'Combined hull mass changes truncated speed, fuel and cycle; a powered barge burns nothing under tow'() {
      const rows = tugPackageRows(args)
      const a = rows.find((row) => row.key === 'tow:1:2')
      const b = rows.find((row) => row.key === 'tow:1:3')

      // 60 EP over 20+40 and 20+70 HS. The ships sail out and back, the tug alone burning 30 L/h. The slow bayless barge loads its own cargo at strength 2 and unloads at strength 4.
      assert.deepEqual([a.status, a.speed, a.fuelPerHour, a.cost, a.cargo, a.handlingSeconds, a.tripSecondsLow, a.tripSeconds, a.baylessBarge], ['ok', 1000, 30, 155, 1000, 15000, 18996, 18996, true])
      assert.deepEqual([b.status, b.speed, b.fuelPerHour, b.cargo, b.handlingSeconds, b.tripSeconds], ['ok', 666, 30, 1500, 22500, 28500])
      near(a.fuelPerTrip, 33.3)
      near(b.fuelPerTrip, 50)
      near(a.tonsYear, 1000 * 31536000 / 18996)
      near(b.tonsYear, 1500 * 31536000 / 28500)
    },
    'A stationary hull has capacity but no cycle; the freighter moves without a tug'() {
      const rows = tugPackageRows({ ...args, tugId: null })
      const [alone, own] = rows

      assert.equal(rows.length, 2)
      assert.deepEqual([alone.kind, alone.status, alone.cargo, alone.speed, alone.tripSeconds, alone.tonsYear], ['stationary', 'stationary', 1000, null, null, null])
      assert.deepEqual([own.kind, own.status, own.speed, own.handlingSeconds, own.tripSeconds], ['freighter', 'ok', 2000, 7500, 9498])
      near(own.fuelPerTrip, 8.325)
      near(own.tonsYear, 900 * 31536000 / 9498)
    },
    'An offered order needs service or one qualifying member; the loading barge still uses its own bays'() {
      const noBay = { ...tug, CargoShuttleStrength: 0, ShuttleStrength: 0 }
      const plan = (changes, ends = endpoints) => first({ classes: [{ ...noBay, ...changes }, light], endpoints: ends })

      assert.equal(plan({}).status, 'blocked')
      assert.equal(plan({}).tonsYear, null)
      assert.equal(plan({ CargoShuttleStrength: null }).status, 'unknown')
      assert.equal(plan({ Size: 10 }).handlingSeconds, 15000)
      assert.equal(plan({ Size: 10.01 }).status, 'blocked')
      assert.equal(plan({}, { ...endpoints, origin: { ...endpoints.origin, service: true } }).handlingSeconds, 10000)
      assert.equal(plan({ Size: 10 }, { ...endpoints, destination: { colony: false, place: 'System' } }).status, 'blocked')
    },
    'Only unloading uses the light fleet exception'() {
      const baylessTug = { ...tug, Size: 15, ShuttleStrength: 0, CargoShuttleStrength: 0 }
      const served = endpoints.destination
      const unserved = endpoints.origin
      const plan = (size, origin, destination) => first({ classes: [baylessTug, { ...light, Size: size }], endpoints: { origin, destination } })

      assert.equal(plan(20, served, unserved).status, 'ok')
      assert.equal(plan(20.01, served, unserved).status, 'blocked')
      assert.deepEqual([plan(20, unserved, served).status, plan(20, unserved, served).tonsYear], ['blocked', null])
    },
    'Transit checks each hull and engine group; an uncertain drive can take a longer stabilised route'() {
      const plan = (t, b, alternative) => first({ classes: [t, b], reachOf: ({ canTransit }) => ({ route: canTransit ? route : alternative, blockers: [] }) })

      assert.equal(plan(tug, light, null).canTransit, true)
      const tooLarge = plan(tug, { ...light, Size: 51 }, null)
      assert.deepEqual([tooLarge.canTransit, tooLarge.status, tooLarge.tonsYear], [false, 'blocked', null])
      const military = plan(tug, { ...light, MilitaryEngines: 1 }, null)
      assert.deepEqual([military.canTransit, military.status], [false, 'blocked'])
      const unknown = { ...light, MilitaryEngines: null }
      assert.equal(plan(tug, unknown, null).status, 'unknown')
      assert.equal(plan(tug, unknown, null).tonsYear, null)
      const detour = plan(tug, unknown, gated)
      // Only the two back-to-back transits wait at the low draw. At the high bound every gap (including either stop) is shorter than 180 + 43,200 s, so each of the four jumps starts one such interval after the last.
      assert.deepEqual([detour.canTransit, detour.status, detour.tripSecondsLow, detour.tripSeconds], [null, 'ok', 18996 + 242, 4 * 43380])
    },
    'Out-of-range, missing tanks, unknown rules, incomplete routes and a missing tractor give no yearly figure'() {
      for (const [changes, status] of [[{ classes: [{ ...tug, FuelCapacity: 1 }, light] }, 'range'], [{ classes: [{ ...tug, FuelCapacity: null }, light] }, 'unknown'], [{ version: null }, 'unknown'], [{ reachOf: () => ({ route: { km: 234, jumps: 0 } }) }, 'unknown'], [{ classes: [{ ...tug, TractorCapacity: null }, light] }, 'unknown'], [{ classes: [light] }, 'unknown']]) {
        const row = first(changes)

        assert.deepEqual([row.status, row.tonsYear], [status, null])
      }
    },
    async 'Uncommissioned class reads are scoped, preserve fractional engine power, distinguish offered and working bays, and bound the first drive'() {
      const db = new Database(':memory:')

      try {
        db.run('create table FCT_ShipClass (GameID, RaceID, ShipClassID, ClassName, Size, Cost, Crew, ArmourThickness, EnginePower, MaxSpeed, FuelEfficiency, FuelCapacity, CargoCapacity, ColonistCapacity, CargoShuttleStrength, MilitaryEngines)')
        db.run('create table FCT_Race (GameID, RaceID, NPR, CargoShuttleLoadModifier)')
        db.run('create table FCT_ClassComponent (GameID, ClassID, ComponentID, NumComponent)')
        db.run('create table FCT_ShipDesignComponents (GameID, SDComponentID, ComponentTypeID, ComponentValue, SpecialFunction)')
        db.run("insert into FCT_ShipClass values (1,9,1,'Tug',20,100,10,2,60,3000,0.5,100,10,0,9,1),(1,8,2,'Foreign',1,1,1,1,1,1,1,1,1,0,1,0),(2,9,3,'Other game',1,1,1,1,1,1,1,1,1,0,1,0)")
        db.run('insert into FCT_Race values (1,9,1,3),(2,9,0,99)')
        db.run('insert into FCT_ShipDesignComponents values (0,10,1,20.25,0),(1,11,37,1,0),(1,12,14,2,0),(1,13,16,30,0),(1,14,16,50,0),(1,15,16,10,1),(0,16,4,5.75,0)')
        db.run('insert into FCT_ClassComponent values (1,1,10,3),(1,1,11,1),(1,1,12,2),(1,1,13,1),(1,1,14,1),(1,1,15,1),(1,1,16,2),(2,1,10,77)')
        const database = { query: async (sql, { replacements }) => [db.query(sql.replace(/:(\w+)/g, (_, key) => replacements[key])).all()] }
        const read = () => loadTugClasses(database, { GameID: 1, RaceID: 9 })
        const [cls, ...others] = await read()

        assert.deepEqual(others, [])
        assert.deepEqual([cls.ShipClassID, cls.CurrentCrew, cls.RaceNPR, cls.UndamagedEnginePower, cls.TractorCapacity, cls.ShuttleTechnology, cls.CargoShuttleStrength, cls.ShuttleStrength], [1, 10, 1, 60.75, 1, 3, 9, 4])
        assert.deepEqual([cls.Drive, cls.DriveUpper, cls.AnyDrive, cls.AnyDriveUpper], [30, 50, 10, 50])
        assert.deepEqual([cls.CargoCapacity, cls.CargoHoldPoints], [10, 11.5])
        const uncertain = first({ classes: [cls, { ...light, MilitaryEngines: 1 }], reachOf: ({ canTransit }) => ({ route: canTransit ? route : null }) })
        assert.deepEqual([uncertain.canTransit, uncertain.status, uncertain.tonsYear], [null, 'unknown', null])
        db.run('update FCT_ShipDesignComponents set ComponentValue = null where SDComponentID = 10')
        db.run('update FCT_ShipDesignComponents set SpecialFunction = null where SDComponentID = 15')
        const [partial] = await read()

        assert.deepEqual([partial.UndamagedEnginePower, partial.Drive, partial.DriveUpper], [null, 10, 50])
      } finally {
        db.close()
      }
    },
  }
  let passed = 0

  for (const [name, run] of Object.entries(checks)) {
    try {
      await run()
      passed++
    } catch (error) {
      console.error(`${name}: ${error.message}`)
      process.exitCode = 1
    }
  }
  console.log(`${passed} of ${Object.keys(checks).length} checks passed`)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
