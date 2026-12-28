// Ordered engine research, one custom design rather than a set of them, and a proposed allocation across fields.
const { existsSync } = require('fs')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

let passed = 0
let total = 0
const check = (name, value, expected) => {
  total++
  try {
    assert.deepEqual(value, expected, name)
    passed++
  } catch (error) {
    console.log(`FAIL ${name}: ${error.message}`)
  }
}

const run = async () => {
  const stubs = {
    dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
    'dayjs/plugin/utc.js': 'export default {}',
    romanum: 'export default { toNumeral: String }',
    'electron-store': 'export default class {}',
  }
  const modules = await loadUtilities(['engine-research', 'tech-scenarios', 'race-tech'], { stubs })
  const { engineProjectRP, engineWorksheet, engineSchedule } = modules['engine-research']
  const { withCandidates } = modules['tech-scenarios']
  const tech = (id, cost, parent, field, type) => ({ TechSystemID: id, DevelopCost: cost, Prerequisite1: parent, FieldID: field, GameID: 0, RaceID: 0, TechTypeID: type, Name: `Level ${id}` })
  const catalogue = [tech(10, 30, 0, 1, 40), tech(11, 150, 10, 1, 40), tech(12, 100, 11, 1, 40), tech(13, 70, 11, 2, 65), tech(14, 80, 77, 1, 40), tech(15, 20, 0, 2, 14), tech(16, 200, 15, 1, 40)]
  const { research } = withCandidates(modules['race-tech'].buildRaceTech([]), { catalogue, raceId: 7, researched: [10], projects: [{ TechID: 11, ResearchPointsRequired: 25, Pause: 1 }], paused: [{ TechSystemID: 13, PointsAccumulated: 20 }], includeResearch: true })
  const colony = { PopulationID: 1, PopName: 'Port', Populated: true, NPR: 0, IdleLabs: 1, Labs: 5, ResearchBase: 100, ResearchRateModifier: 1, EconomicProdModifier: 1, Efficiency: 1, RadiationLevel: 0, UnrestPoints: 0, ProductionMod: 1, ResearchSpeed: 100 }
  const options = { colonies: [colony], scientists: [{ CommanderID: 7, ResSpecID: 1, ResearchBonus: 1.25, MaxLabs: 4 }], fields: new Map([[1, 'Drive'], [2, 'Other']]), noResearch: { value: false }, speed: 100, fieldId: 1, bonuses: {}, noShield: false }
  const team = { populationId: 1, scientistId: 7, labs: 1, reassign: false }
  const sheet = engineWorksheet(research, [{ id: 12 }, { id: 13 }])
  const plan = (changes = {}, engine = { cost: 50 }, path = sheet, setup = options) => engineSchedule(path, engine, setup, { ...team, ...changes })
  const first = plan()

  // 50 BP at 100%: 500 RP. Lead gives 200 RP/year in field 1, 125 in field 2. Stages cost 25 + 100 + 50 + 500.
  check('shared paused prerequisite once, banked points, then one engine', first.stages.map((s) => [s.id, s.remaining, s.rate]), [[11, 25, 200], [12, 100, 200], [13, 50, 125], ['engine', 500, 200]])
  check('sequential work on a replacement schedule, not queue dates', [first.stages[0].paused, first.remaining, first.years], [true, 675, 3.525])
  check('the game speed scales RP before truncation, floored at unit BP', [engineProjectRP(50, 20), engineProjectRP(300, 20), engineProjectRP(39.0625, 70), engineProjectRP(5, 100)], [100, 300, 309, 158])
  check('no price outside the custom project domain', [engineProjectRP(null, 50), engineProjectRP(5, null), engineProjectRP(4, 100), engineProjectRP(1e20, 20)], [null, null, null, null])
  // The game multiplies in double precision before truncation: 350 × (70 / 100) falls just below 245.
  check('whole-RP edge after speed conversion', engineProjectRP(24.5, 70), 244)
  check('reassignment cannot infer an unknown lab balance', plan({ reassign: true }, { cost: 50 }, sheet, { ...options, colonies: [{ ...colony, IdleLabs: null }] }).years, null)
  check('extra labs must be released first', [plan({ labs: 2 }).years, plan({ labs: 2, reassign: true }).years], [null, 1.7625])
  check('reassignment cannot exceed the scientist cap', plan({ labs: 5, reassign: true }).years, null)
  check('a larger scientist cap cannot create more labs at the colony', plan({ labs: 6, reassign: true }, { cost: 50 }, sheet, { ...options, scientists: [{ ...options.scientists[0], MaxLabs: 10 }] }).years, null)
  check('no active design and no verified cost both leave the whole time unknown', [plan({}, null).years, plan({}, { cost: null }).years, plan({}, { id: 99, cost: 50 }).years], [null, null, null])
  check('a different goal removes the unneeded branch without losing the live prerequisite', plan({}, { cost: 50 }, engineWorksheet(research, [{ id: 12 }])).remaining, 625)
  for (const goal of [{ id: 14 }, { id: 12, issue: 'Reused id' }, { id: 71 }]) {
    const result = plan({}, { cost: 50 }, engineWorksheet(research, [goal]))

    check(`missing or unresolved goal ${goal.id} prevents a price and a time`, [result.remaining, result.years, result.issues.length > 0], [null, null, true])
  }
  check('a disabled prerequisite cannot be counted as reachable', plan({}, { cost: 50 }, engineWorksheet(research, [{ id: 16 }]), { ...options, noShield: true }).years, null)
  check('absent field and disabled research each withhold timing', [plan({}, { cost: 50 }, sheet, { ...options, fieldId: null }).years, plan({}, { cost: 50 }, sheet, { ...options, noResearch: { value: true } }).years], [null, null])

  const file = 'saves/AuroraDB-330-thexruler-terraforming.db'
  if (!existsSync(file)) {
    console.log(`SKIP ${file} is missing`)
    return
  }
  const database = new Database(file, { readonly: true })

  try {
    const rows = database.query('select c.Cost, t.DevelopCost, g.ResearchSpeed from FCT_ShipDesignComponents c join FCT_TechSystem t on t.TechSystemID = c.SDComponentID and c.GameID = t.GameID join FCT_Game g on g.GameID = c.GameID where c.ComponentTypeID = 1 and c.GameID = 161 and t.RaceID = 909 and c.Prototype = 0').all()

    check('played ship engine project RP versus stored development costs', [rows.length > 0, rows.map((row) => engineProjectRP(row.Cost, row.ResearchSpeed))], [true, rows.map((row) => row.DevelopCost)])
  } finally {
    database.close()
  }
}

run().then(() => {
  console.log(`${passed} of ${total} engine research checks passed`)
  process.exitCode = passed === total ? 0 : 1
}, (error) => {
  console.error(error)
  process.exitCode = 2
})
