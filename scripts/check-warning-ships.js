// Ship warnings through their real SQL against an in-memory save.
// Run: bun scripts/check-warning-ships.js [--no-mutations] [--only=<case>]
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')

const file = path.resolve(__dirname, '../src/renderer/utilities/warnings/ships.js')
const original = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} }',
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (items, test) => items.reduce((groups, item) => { groups[test(item) ? 0 : 1].push(item); return groups }, [[], []])',
}

// The columns the damaged-ships query reads: a ship of the selected race, its fleet's name, each damaged component of it with the stored count, and the component's name and cost.
const opened = () => {
  const raw = new Database(':memory:')

  raw.exec(`
    create table FCT_Ship (ShipID, FleetID, ShipName, ShippingLineID, GameID, RaceID, ShipClassID);
    create table FCT_Fleet (FleetID, FleetName);
    create table FCT_DamagedComponent (ShipID, ComponentID, Number, GameID);
    create table FCT_ShipDesignComponents (SDComponentID, Name, Cost);
    insert into FCT_Ship values (1, 1, 'Ship', 0, 1, 1, 10);
    insert into FCT_Fleet values (1, 'Fleet');
    insert into FCT_ShipDesignComponents values (10, 'Gun', 10);
    insert into FCT_ShipDesignComponents values (11, 'Engine', 4);
  `)

  return raw
}

const read = async (modules, plant = () => {}, key = 'damaged-ships', RaceNPR = false) => {
  const raw = opened()

  try {
    plant(raw)

    const ctx = { GameID: 1, RaceID: 1, RaceNPR, separator: ',', count: (value) => value === null ? '[[unknown]]' : `[[cost:${value}]]`, database: { query: async (sql) => [raw.query(sql).all()] } }

    return await modules['warnings/index'].checkByKey[key].read(ctx)
  } finally {
    raw.close()
  }
}

const damaged = (rows) => (raw) => raw.exec(`insert into FCT_DamagedComponent values ${rows.map(([ComponentID, Number]) => `(1, ${ComponentID}, ${Number}, 1)`).join(', ')}`)

const repairFigures = (cell) => [...(typeof cell === 'string' ? cell : cell.text).matchAll(/\[\[cost:(-?\d+(?:\.\d+)?)\]\]/g)].map(([, figure]) => Number(figure))
const costNotStored = (raw) => raw.exec('delete from FCT_ShipDesignComponents where SDComponentID = 10')

const overhauls = (modules, extra = '', npr = false) => read(modules, (raw) => raw.exec(`
  create table FCT_Game (GameID, NoOverhauls);
  create table FCT_Race (RaceID, GameID, SpecialNPRID);
  create table FCT_ShipClass (ShipClassID, GameID, RaceID, OtherRaceClassID, Commercial, SupplyShip);
  create table FCT_ShipyardTask (GameID, ShipID, Paused);
  alter table FCT_Ship add column MaintenanceState default 0;
  alter table FCT_Ship add column MothershipID default 0;
  alter table FCT_Ship add column TractorParentShipID default 0;
  insert into FCT_Game values (1, 0);
  insert into FCT_Race values (1, 1, 0), (2, 1, 2);
  insert into FCT_ShipClass values (10, 1, 1, 0, 0, 0), (11, 1, 1, 12, 0, 0), (12, 1, 2, 0, 0, 0);
  update FCT_Ship set MaintenanceState = 2;
  insert into FCT_Ship values (2, 1, 'Vigilant', 0, 1, 1, 11, 0, 0, 0), (3, 1, 'Dauntless', 0, 1, 1, 11, 2, 0, 0), (4, 1, 'Foreign', 0, 1, 2, 11, 2, 0, 0);
  ${extra}
`), 'exempt-overhauls', npr)

const CASES = [
  {
    name: 'exempt-overhauls',
    run: async (modules) => {
      const check = modules['warnings/index'].checkByKey['exempt-overhauls']
      const rows = modules['warnings/common'].normalizeRows(await overhauls(modules), check)

      assert.deepEqual(rows.map(({ id, cells, caption, link }) => [id, cells.ship, caption, link]), [['ship:3', 'Dauntless', 'Fleet', { path: '/routes', query: { from: 'fleet:1' } }]], 'only the exempt ship under overhaul links to its fleet')
      assert.ok(!rows[0].unevaluated && !rows[0].ambiguous)
      assert.deepEqual([check.group, check.severity, check.material], ['ships', 'needs-action', undefined])
      assert.deepEqual(await overhauls(modules, 'update FCT_Ship set MaintenanceState = 0 where ShipID = 3'), [], 'ordinary overhaul and exempt operational ship')
    },
  },
  {
    name: 'exempt-overhauls-clock-precedence',
    run: async (modules) => {
      assert.deepEqual(await overhauls(modules, 'update FCT_Game set NoOverhauls = 1'), [], 'overhauls switched off')
      assert.deepEqual(await overhauls(modules, '', true), [], 'non-player race')
      assert.deepEqual(await overhauls(modules, 'insert into FCT_ShipyardTask values (1, 3, 1), (1, 3, 0)'), [], 'active shipyard task takes precedence')
      const paused = await overhauls(modules, 'insert into FCT_ShipyardTask values (1, 3, 1), (2, 3, 0)')

      assert.deepEqual(paused.map(({ id }) => id), ['ship:3'], 'paused task does not hold the clock')
    },
  },
  {
    name: 'quarter-warning-hull-label',
    run: async (modules) => {
      const rows = await read(modules, (raw) => raw.exec(`
        create table FCT_HullDescription (HullDescriptionID, HullAbbr);
        create table FCT_Race (RaceID, GameID, CrewDesignEfficiency);
        create table FCT_ShipClass (ShipClassID, GameID, RaceID, ClassName, HullDescriptionID, Obsolete, ClassShippingLineID, OtherRaceClassID, Crew, CrewDesignEfficiency, Locked);
        insert into FCT_HullDescription values (1, 'BB');
        insert into FCT_Race values (1, 1, 0.1), (2, 1, 0.1);
        insert into FCT_ShipClass values
          (10, 1, 1, 'Indefatigable', 1, 0, 0, 0, 100, 0.3, 0),
          (11, 1, 1, 'Mule', 99, 0, 0, 0, 10, 0.2, 0),
          (12, 1, 1, 'Current', 1, 0, 0, 0, 100, 0.1, 0),
          (13, 1, 2, 'Foreign', 1, 0, 0, 0, 100, 0.3, 0);
      `), 'outdated-crew-quarters')

      assert.deepEqual(rows.map(({ id, cells }) => [id, cells.class, cells.ships]), [['class:10', 'BB Indefatigable', '[[cost:1]]'], ['class:11', 'Mule', '[[cost:0]]']])

      const { normalizeRows, withWarningClassLabel } = modules['warnings/common']
      const check = modules['warnings/index'].checkByKey['outdated-crew-quarters']
      const [row] = normalizeRows(rows, check)
      const shown = withWarningClassLabel(row, (name) => `Battleship ${name}`)

      assert.deepEqual([shown.id, shown.cells.ships, shown.cells.class, row.cells.class], ['class:10', '[[cost:1]]', 'Battleship Indefatigable', 'BB Indefatigable'])
      assert.ok(shown.text.includes('battleship indefatigable') && !shown.text.includes('bb indefatigable'), 'search uses the displayed designation')
    },
  },
  {
    name: 'repair-cost',
    run: async (modules) => {
      // Three guns at a cost of 10 and one engine at a cost of 4: 3 x 2 x 10 + 1 x 2 x 4 = 68 MSP, not 2 x 10 + 2 x 4 = 28.
      const [ship] = await read(modules, damaged([[10, 3], [11, 1]]))

      for (const [id, count, name, cost] of [[10, 3, 'Gun', 60], [11, 1, 'Engine', 8]]) {
        const [isolated] = await read(modules, damaged([[id, count]]))

        assert.ok(isolated.cells.components.includes(name) && ship.cells.components.includes(name), `the saved component ${name} is shown`)
        assert.ok(repairFigures(isolated.cells.components).includes(cost) && repairFigures(ship.cells.components).includes(cost), `the ${name} repair costs ${cost}`)
      }
      assert.ok(repairFigures(ship.cells.cost).includes(68), 'the ship total counts every damaged instance')
      assert.equal(ship.signature, '10,11', 'the signature is still the sorted component ids')
    },
  },
  {
    name: 'unknown-cost',
    run: async (modules) => {
      const [ship] = await read(modules, (raw) => {
        damaged([[10, 3]])(raw)
        costNotStored(raw)
      })

      assert.deepEqual(repairFigures(ship.cells.components), [], 'a missing cost supplies no component figure')
      assert.deepEqual(repairFigures(ship.cells.cost), [])
      assert.equal(ship.cells.cost.result.status, 'unavailable')
      assert.equal(ship.cells.cost.result.inputs.missing.length, 1)
    },
  },
  {
    name: 'zero-cost',
    run: async (modules) => {
      const [ship] = await read(modules, (raw) => {
        damaged([[10, 3]])(raw)
        raw.exec('update FCT_ShipDesignComponents set Cost = 0 where SDComponentID = 10')
      })

      assert.deepEqual(repairFigures(ship.cells.components), [0], 'a stored cost of zero stays zero')
      assert.deepEqual(repairFigures(ship.cells.cost), [0])
    },
  },
  {
    name: 'labels',
    run: (modules) => {
      const rule = modules.provenance.getRule('warnings.damagedShips')

      assert.deepEqual(rule.versions, ['3.3.x'], 'the repaired rule supports the expected formula line')
      assert.equal(rule.verification, 'confirmed')
    },
  },
]

const FAULTS = [
  { name: 'a component\'s repair cost leaves out the damaged count', from: 'known ? item.ComponentCost * 2 * item.ComponentNumber : null', to: 'known ? item.ComponentCost * 2 : null', fails: 'repair-cost' },
  { name: 'the ship\'s repair total leaves out the damaged count', from: 'ship.TotalCost += item.ComponentCost * item.ComponentNumber', to: 'ship.TotalCost += item.ComponentCost', fails: 'repair-cost' },
]

const main = async () => {
  const only = (process.argv.find((arg) => arg.startsWith('--only=')) || '').slice(7)
  const cases = CASES.filter((one) => !only || one.name === only)

  assert.ok(cases.length > 0, 'the selected case exists')

  const load = (source) => loadUtilities(['warnings/index', 'warnings/common', 'provenance'], { stubs: STUBS, sources: { 'warnings/ships': source } })
  const modules = await load(original)

  for (const one of cases) {
    await one.run(modules)
    console.log(`PASS ${one.name}`)
  }

  if (mutating() && !only) {
    for (const fault of FAULTS) {
      const mutant = await load(plantedPatch(file, original, fault.from, fault.to))
      let caught = false

      try {
        await CASES.find((one) => one.name === fault.fails).run(mutant)
      } catch (error) {
        if (error.code !== 'ERR_ASSERTION') {
          throw error
        }

        caught = true
      }

      assert.ok(caught, `the planted fault is caught by a wrong figure: ${fault.name}`)
      console.log(`PASS mutant: ${fault.name}`)
    }
  }

  console.log(`${cases.length} of ${cases.length} ship warning checks passed`)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
