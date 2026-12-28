// Hand-worked balances, malformed paths, branch records and two independently read save paths.
const { existsSync } = require('fs')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { INTERIM, PLAYED } = require('./lib/fixtures')
const { instantiate, loadPage } = require('./lib/page-loader')
const { loadUtilities } = require('./lib/utilities')

let passed = 0
let total = 0

const check = (name, actual, expected) => {
  total++
  try {
    assert.deepEqual(actual, expected, name)
    passed++
  } catch (error) {
    console.error(`FAIL ${error.message}`)
  }
}

const row = (id, cost, first = 0, second = 0, extra = {}) => ({ TechSystemID: id, Name: `T${id}`, DevelopCost: cost, TechTypeID: 40, GameID: 0, RaceID: 0, FieldID: 2, Prerequisite1: first, Prerequisite2: second, ...extra })
const rows = [row(1, 200), row(2, 100, 1), row(3, 40, 2), row(4, 90, 2), row(5, 120, 3, 4), row(6, 75, 4)]
const race = {
  raceId: 7,
  researched: [1],
  projects: [{ TechID: 2, ResearchPointsRequired: 25.25, Pause: 0 }],
  paused: [{ TechSystemID: 4, PointsAccumulated: 11.25 }],
  queued: [3],
}

const run = async () => {
  const stubs = {
    dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
    'dayjs/plugin/utc.js': 'export default {}',
    romanum: 'export default { toNumeral: String }',
    'electron-store': 'export default class {}',
  }
  const modules = await loadUtilities(['research', 'research-goals', 'research-worksheet', 'scenario-records'], { stubs })
  const { buildTechGraph, evaluateResearch, pathRpResult, prerequisiteChain, researchState } = modules.research
  const pathView = await loadPage('components/research/PathView', {
    stubs: { ...stubs, cytoscape: 'export default () => ({})' },
    modules: {
      'components/charts/theme': 'export const chartTheme = () => ({}); export const withAlpha = (color) => color; export const mapFont = () => ({})',
      'components/research/status-style': 'export const STATUS_ICONS = {}; export const statusColors = () => ({})',
    },
  })
  const path = (research, targetId) => instantiate(pathView, { $store: { getters: {} }, data: { research, targetId }, nested: true })
  const balances = (view) => view.facts.filter((fact) => fact.result).map((fact) => fact.value)
  const { changeResearchGoal, readResearchGoals, registerResearchGoals } = modules['research-goals']
  const { researchWorksheet, worksheetCsv } = modules['research-worksheet']
  const { createAdapterRegistry, createRepository } = modules['scenario-records']
  const evaluate = (catalogue, inputs = race) => {
    const graph = buildTechGraph(catalogue)
    const state = researchState(inputs)

    return { graph, state, info: evaluateResearch(graph, state), totalRate: 60 }
  }
  const base = evaluate(rows)
  const sheet = researchWorksheet(base, [5, 6, 1, 5])

  // 25.25 running + 40 queued + (90 - 11.25) banked + 120 + 75 = 339. The first path costs 264 and the second 179.
  check('shared project and banked balance charged once', [sheet.complete, sheet.remaining, sheet.years], [true, 339, 5.65])
  check('per-goal balances retain common steps and omit a researched path', sheet.goals.map((goal) => [goal.id, goal.remaining]), [[5, 264], [6, 179], [1, 0]])
  check('unmet prerequisite order, queue and progress', sheet.nodes.map((node) => [node.id, node.status, node.remaining, node.saved, node.goalIds]), [
    [2, 'active', 25.25, null, [5, 6]],
    [3, 'queued', 40, null, [5]],
    [4, 'locked', 78.75, 11.25, [5, 6]],
    [5, 'locked', 120, null, [5]],
    [6, 'locked', 75, null, [6]],
  ])
  const single = researchWorksheet(base, [5])

  check('one goal agrees with the path on cost and order', [single.remaining, single.nodes.map((node) => node.id)], [base.info.get(5).pathRp, [...base.info.get(5).missing, 5]])
  const supported = path(base, 5)

  check('Path shows a valid ordered route, balance and ideal duration at 60 RP/year', [supported.order.map((node) => node.id), balances(supported)], [[2, 3, 4, 5], ['120 RP', '264 RP', '4.4 y']])
  const paused = evaluate(rows, { ...race, projects: [{ TechID: 2, ResearchPointsRequired: 25.25, Pause: 1 }] })
  const hold = researchWorksheet(paused, [2])

  check('pause in place keeps the active balance but differs from a running project', [hold.remaining, hold.goals[0].paused, hold.nodes[0].paused, sheet.nodes[0].paused], [25.25, true, true, false])
  for (const change of [{ totalRate: 0 }, { totalRate: null }, { noResearch: true }]) {
    const result = researchWorksheet({ ...base, ...change }, [5])

    check(`neither view promises a duration with ${JSON.stringify(change)}`, [result.remaining, result.years, balances(path({ ...base, ...change }, 5))], [264, null, ['120 RP', '264 RP']])
  }

  for (const [name, cost, progress] of [['negative cost', -10, {}], ['negative bank', 100, { paused: [{ TechSystemID: 7, PointsAccumulated: -5 }] }], ['negative project balance', 100, { projects: [{ TechID: 7, ResearchPointsRequired: -1 }] }]]) {
    const malformed = evaluate([row(7, cost), row(8, 50, 7)], { raceId: 7, researched: [], ...progress })
    const result = researchWorksheet(malformed, [8])

    check(`${name} invalidates the node and both views of the enclosing path`, [result.nodes[0].remaining, result.remaining, result.years, balances(path(malformed, 8))], [null, null, null, []])
  }
  const paid = evaluate([row(7, 100)], { raceId: 7, researched: [], paused: [{ TechSystemID: 7, PointsAccumulated: 105 }] })

  check('overpaid positive cost still leaves zero rather than an invalid balance', [researchWorksheet(paid, [7]).remaining, balances(path(paid, 7))], [0, ['0 RP', '0 h']])

  const loop = evaluate([row(20, 10, 21), row(21, 20, 22), row(22, 30, 20), row(23, 40, 22), row(24, 50, 22)])
  const loopSheet = researchWorksheet(loop, [23, 24])

  check('both goals entering the last member of a longer cycle retain all three cycle members', loopSheet.nodes.filter((node) => node.cycle).map((node) => [node.id, node.goalIds]).sort(), [[20, [23, 24]], [21, [23, 24]], [22, [23, 24]]])
  check('cycle export retains each unmet technology exactly once', worksheetCsv(loopSheet).split('\r\n').slice(3).map((line) => Number(line.split(',')[1])).filter(Boolean).sort(), [20, 21, 22, 23, 24])
  check('no price, duration or plausible order downstream of a cycle', [loopSheet.remaining, loopSheet.years, balances(path(loop, 23)), path(loop, 23).order, pathRpResult(loop.info.get(23)).value], [null, null, [], [], null])

  const damaged = evaluate([
    row(10, 10, 11),
    row(11, 20, 10),
    row(12, 50, 10),
    row(13, 30, 11),
    row(14, 800, 1, 99),
    row(15, 5, 0, 0, { RuinOnly: 1 }),
    row(16, 5, 0, 0, { GameID: 9, RaceID: 7 }),
    row(17, null),
    row(18, 30, 1, 15),
  ])
  const cycle = researchWorksheet(damaged, [12, 13])

  check('cycle invalidates both goal paths and preserves all involved IDs', [cycle.complete, cycle.remaining, cycle.years, cycle.goals.map((goal) => goal.cycle), cycle.nodes.map((node) => node.id).sort()], [false, null, null, [true, true], [10, 11, 12, 13]])
  check('a cyclic path can be opened without losing the target', [...new Set(prerequisiteChain(damaged.graph, damaged.info, 12).nodes.map((node) => node.id))].sort(), [10, 11, 12])
  check('an absent but researched first prerequisite does not hide a missing or blocked second prerequisite', [damaged.info.get(14).reason, damaged.info.get(18).reason], ['no-prerequisite', 'prerequisite'])
  check('no path estimates for unsupported projects or missing balances', [balances(path(damaged, 16)), balances(path(damaged, 17))], [[], []])
  for (const id of [14, 15, 16, 17, 18, 99]) {
    const result = researchWorksheet(damaged, [id])

    check(`no complete cost or duration for invalid path ${id}`, [result.complete, result.remaining, result.years, result.issues.length > 0], [false, null, null, true])
  }

  const csv = worksheetCsv(sheet).split('\r\n').map((line) => line.split(','))

  check('CSV keeps separate goal paths, unique balances and aggregate timing', csv.slice(1, 10).map((cells) => [cells[1], cells[5], cells[8]]), [['5', '264', ''], ['6', '179', ''], ['1', '0', ''], ['2', '25.25', ''], ['3', '40', ''], ['4', '78.75', ''], ['5', '120', ''], ['6', '75', ''], ['', '339', '5.65']])
  const unsafe = researchWorksheet(evaluate([row(7, 5, 0, 0, { Name: '=1,"two"' })]), [7])

  check('a spreadsheet cannot execute a technology name', worksheetCsv(unsafe).split('\r\n')[1].split(',').slice(2, 4).join(','), '"\'=1,""two"""')

  const files = new Map()
  let owner = true
  const storage = {
    writable: async () => owner,
    open: (id) => ({
      get store () { return structuredClone(files.get(id) || {}) },
      update (change) {
        const next = change(this.store)

        files.set(id, next)

        return next
      },
    }),
  }
  const open = () => {
    const adapters = createAdapterRegistry()

    registerResearchGoals(adapters.register)

    return createRepository({ storage, adapters })
  }
  const scope = { campaignId: 'campaign', RaceID: 7, branchId: 'one', gameTime: 50 }
  const read = (graph = base.graph, target = scope) => readResearchGoals(open(), target, graph)
  const change = (entry, edit, graph = base.graph, target = scope) => changeResearchGoal(open(), target, graph, entry, edit)

  await change(null, { add: 5 })
  const first = read().entry

  await change(first, { add: 6 })
  check('reopening a campaign resolves and prices both saved goals', researchWorksheet(base, read().goals).remaining, 339)
  for (const other of [{ RaceID: 8 }, { campaignId: 'other' }, { branchId: 'two' }, { gameTime: 49 }]) {
    check(`selection isolated from ${JSON.stringify(other)}`, read(base.graph, { ...scope, ...other }).goals, [])
  }
  const earlier = { ...scope, gameTime: 49 }

  await change(null, { add: 3 }, base.graph, earlier)
  check('rewind selection does not destroy future goals', [read(base.graph, earlier).goals.map((goal) => goal.id), read().goals.map((goal) => goal.id)], [[3], [5, 6]])
  const changed = evaluate([...rows.slice(0, 4), row(5, 120, 3, 4, { AdditionalInfo: 19 })])
  const recovery = read(changed.graph)

  const backup = JSON.parse(JSON.stringify(open().exportRecords(scope, { uuids: [recovery.entry.record.uuid] })))
  const restored = { ...scope, campaignId: 'restored' }
  const target = { campaignId: restored.campaignId, RaceID: scope.RaceID, branch: scope.branchId }
  const preview = open().previewImport(backup, target, { restore: true })

  open().importRecords(backup, target, { preview, restore: true })
  const original = read(base.graph, restored)
  const reused = read(changed.graph, restored)

  check('restored goal links recover only on the matching save', [original.entry.record.uuid, researchWorksheet(base, original.goals).remaining, reused.goals.map((goal) => goal.link), researchWorksheet(changed, reused.goals).remaining], [recovery.entry.record.uuid, 339, ['changed', 'missing'], null])
  await change(recovery.entry, { add: 2 }, changed.graph)
  const unresolved = researchWorksheet(changed, read(changed.graph).goals)

  check('a reused ID and a deletion stay unresolved across unrelated edits', [unresolved.goals.map((goal) => goal.unresolved), unresolved.nodes.map((node) => node.id), unresolved.remaining], [['changed', 'missing', undefined], [2], null])
  check('original identities recover on reopening the matching save', researchWorksheet(base, read().goals).remaining, 339)
  await assert.rejects(change(first, { remove: 5 }), { name: 'RevisionConflict' })
  await assert.rejects(change(null, { add: 4 }))
  owner = false
  await assert.rejects(change(read().entry, { remove: 5 }))
  check('stale edits, duplicate creation and lock refusal leave goals intact', read().goals.map((goal) => goal.id), [5, 6, 2])
  owner = true
  await change(read().entry, { remove: 5 })
  check('explicit removal also clears the original fingerprint', read().entry.links.map((link) => link.id), [6, 2])

  // INTERIM: Visible Light Laser leads to Near Ultraviolet Laser. PLAYED: Electronic Warfare is under way and needed by both jammer and counter-countermeasures.
  for (const [save, ids, expected] of [[INTERIM, [751, 750], [750, 751]], [PLAYED, [55, 12027], [510, 55, 12027]]]) {
    if (!existsSync(save.file)) {
      console.log(`SKIP missing save ${save.file}`)
      continue
    }
    const db = new Database(save.file, { readonly: true })

    try {
      const byRace = (table) => db.query(`select * from ${table} where GameID = ? and RaceID = ?`).all(save.gameId, save.raceId)
      const catalogue = db.query('select * from FCT_TechSystem where GameID = 0').all()
      const sample = evaluate(catalogue, { raceId: save.raceId, researched: byRace('FCT_RaceTech').map((item) => item.TechID), projects: byRace('FCT_ResearchProject'), paused: byRace('FCT_PausedResearch') })
      const result = researchWorksheet(sample, ids)
      const cost = db.query(`select sum(coalesce(r.ResearchPointsRequired, t.DevelopCost)) as balance from FCT_TechSystem t left join FCT_ResearchProject r on r.TechID = t.TechSystemID and r.RaceID = ? and r.GameID = ? where t.TechSystemID in (${expected.join(',')})`).get(save.raceId, save.gameId)

      check(`${save.file} unique technologies and stored balance`, [result.nodes.map((node) => node.id), result.remaining], [expected, cost.balance])
    } finally {
      db.close()
    }
  }
}

run().catch((error) => {
  total++
  console.error(error)
}).finally(() => {
  console.log(`${passed} of ${total} checks passed`)
  if (passed !== total) process.exitCode = 1
})
