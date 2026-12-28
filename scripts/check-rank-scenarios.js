// Real campaign records over isolated, in-memory files. The ranks and recipes are hand-worked inputs, not a save or a page preference.
const { readRankScenarios, registerRankScenarios, saveRankScenario } = require('../src/renderer/utilities/rank-scenarios')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const scope = { campaignId: 'original', RaceID: 8, branchId: 'b1', gameTime: 50 }
const naval = [
  { RankID: 4, RankName: 'Captain', RankAbbrev: 'Capt', Priority: 1, RankType: 0 },
  { RankID: 3, RankName: 'Lieutenant', RankAbbrev: 'Lt', Priority: 2, RankType: 0 },
]
const ground = [{ RankID: 2, RankName: 'Major', RankAbbrev: 'Maj', Priority: 1, RankType: 1 }]
const recipe = { name: 'Reserve', profileId: 'naval', weights: [0, 100, 1], shares: [1000000, 0] }
const groundRecipe = { name: 'Reserve', profileId: 'training', weights: [2, 1, 0, 3, 5], shares: [1] }
const blocked = (plans) => {
  assert.equal(plans.length, 1)
  assert.ok(plans[0].issues.length > 0)
  assert.equal(plans[0].weights, null)
  assert.equal(plans[0].shares, null)
}

const session = (records, writable = true) => {
  const files = new Map()
  const adapters = records.createAdapterRegistry()
  const storage = {
    writable: async () => writable,
    open: (id) => ({
      get store () { return structuredClone(files.get(id) || {}) },
      update (change) { files.set(id, structuredClone(change(this.store))) },
    }),
  }
  let serial = 0

  registerRankScenarios(adapters.register)
  const repository = records.createRepository({ storage, adapters, newId: () => `00000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`, now: () => 10 })

  return { repository, files }
}

const run = async () => {
  const { 'scenario-records': records } = await loadUtilities(['scenario-records'], { stubs: { 'electron-store': 'export default class Config { constructor () { throw new Error("Unexpected access to desktop storage") } }' } })
  let passed = 0
  let total = 0
  const check = async (name, test) => {
    total++
    try {
      await test(session(records))
      passed++
    } catch (error) {
      console.error(`FAIL ${name}`, error)
      process.exitCode = 1
    }
  }

  await check('branch, race, campaign and service are isolated and a name is unique within one service', async ({ repository }) => {
    const saved = await saveRankScenario(repository, scope, naval, { ...recipe, name: ' Reserve ', officers: [1, 2] })

    assert.equal(saved.kind, 'planner.rankPreview')
    assert.deepEqual(saved.association, { policy: 'branch', branchId: 'b1' })
    assert.deepEqual(saved.payload, { ...recipe, type: 0, rankIds: [4, 3] })
    assert.deepEqual(saved.links.map(({ type, id }) => [type, id]), [['rank', 4], ['rank', 3]])
    for (const change of [{ branchId: 'b2' }, { RaceID: 9 }, { campaignId: 'another' }]) {
      const elsewhere = { ...scope, ...change }

      assert.deepEqual(readRankScenarios(repository, elsewhere, naval), [])
      await saveRankScenario(repository, elsewhere, naval, recipe)
    }
    const training = await saveRankScenario(repository, scope, ground, groundRecipe)

    await assert.rejects(saveRankScenario(repository, scope, ground, { ...groundRecipe, profileId: 'attack' }))
    await assert.rejects(saveRankScenario(repository, scope, naval, recipe))
    assert.deepEqual(readRankScenarios(repository, scope, naval), [{ id: saved.uuid, ...recipe, issues: [] }])
    assert.deepEqual(readRankScenarios(repository, scope, ground), [{ id: training.uuid, ...groundRecipe, issues: [] }])
  })

  await check('restore to a fresh campaign keeps the recipe, blocks rewinds and rechecks original rank identity', async ({ repository }) => {
    const saved = await saveRankScenario(repository, scope, naval, recipe)
    const bundle = repository.exportRecords(scope)
    const target = { campaignId: 'restored', RaceID: 11, branch: 'b3' }
    const restored = session(records).repository
    const preview = restored.previewImport(bundle, target, { restore: true })
    const result = restored.importRecords(bundle, target, { preview, restore: true })
    const current = { ...scope, campaignId: target.campaignId, RaceID: target.RaceID, branchId: target.branch, gameTime: 80 }

    assert.equal(result.imported.length, 1)
    assert.deepEqual(readRankScenarios(restored, scope, naval), [])
    blocked(readRankScenarios(restored, { ...current, gameTime: 49 }, naval))
    blocked(readRankScenarios(restored, current, [{ ...naval[0], RankName: 'Commodore' }, naval[1]]))
    assert.deepEqual(readRankScenarios(restored, current, naval), [{ id: saved.uuid, ...recipe, issues: [] }])
  })

  await check('rank membership, order, priority and abbreviation must still match', async ({ repository }) => {
    await saveRankScenario(repository, scope, naval, recipe)
    const [first, second] = naval

    for (const changed of [[first], [...naval, { ...second, RankID: 5, Priority: 3 }], [second, first], [first, first], [first, { ...second, RankID: 9 }], [first, { ...second, Priority: 3 }], [first, { ...second, RankAbbrev: 'L' }], [first, { ...second, RankType: 1 }]]) {
      blocked(readRankScenarios(repository, scope, changed))
    }
    assert.deepEqual(readRankScenarios(repository, scope, []), [])
  })

  await check('a partial or inconsistent link set, unsupported schema or bad recipe never supplies usable inputs', async ({ repository, files }) => {
    const saved = await saveRankScenario(repository, scope, naval, recipe)
    const file = files.get(scope.campaignId)
    const [first, second] = saved.links

    for (const change of [{ links: [] }, { links: [first] }, { links: [first, first] }, { links: [first, { ...second, fingerprint: 'changed' }] }, { links: [first, { ...second, type: 'other' }] }, { schema: 2 }, { payload: { ...saved.payload, profileId: 'future' } }, { payload: { ...saved.payload, rankIds: [3, 4] } }]) {
      file.records[saved.uuid] = { ...saved, ...change }
      blocked(readRankScenarios(repository, scope, naval))
    }
    file.records[saved.uuid] = { ...saved, association: { policy: 'campaign', branchId: 'b1' } }
    assert.deepEqual(readRankScenarios(repository, scope, naval), [])
  })

  await check('invalid profiles, weights, shares and ladders write nothing', async ({ repository }) => {
    for (const change of [{ name: ' ' }, { profileId: 'other' }, { profileId: 'attack', weights: [1, 2, 3, 4, 5] }, { weights: [1] }, { weights: [0, 0, 0] }, { weights: [101, 2, 3] }, { weights: [-1, 1, 1] }, { weights: [1.1, 2, 3] }, { shares: [1] }, { shares: [0, 0] }, { shares: [1, 0.1] }, { shares: [1, -1] }, { shares: [1, 1000001] }, { shares: ['1', 1] }]) {
      await assert.rejects(saveRankScenario(repository, scope, naval, { ...recipe, ...change }))
    }
    for (const ranks of [[], [naval[1], naval[0]], [naval[0], { ...naval[1], RankID: 4 }], [naval[0], { ...naval[1], RankType: 1 }]]) {
      await assert.rejects(saveRankScenario(repository, scope, ranks, recipe))
    }
    assert.deepEqual(repository.list(scope), [])
  })

  await check('import preview rejects malformed recipe shapes before restore', async ({ repository }) => {
    await saveRankScenario(repository, scope, naval, recipe)
    const bundle = repository.exportRecords(scope)
    const [record] = bundle.records
    const target = { campaignId: 'elsewhere', RaceID: 8, branch: 'b1' }

    for (const change of [{ profileId: 'unknown' }, { weights: [1, 2] }, { rankIds: [4, 4] }, { rankIds: [3] }, { shares: [0, 0] }]) {
      const altered = { ...bundle, records: [{ ...record, payload: { ...record.payload, ...change } }] }

      assert.equal(repository.previewImport(altered, target, { restore: true }).rejected, 1)
    }
  })

  await check('write ownership is required and edits while waiting cannot change the pending recipe', async ({ repository }) => {
    const other = session(records, false).repository

    await assert.rejects(saveRankScenario(other, scope, naval, recipe))
    assert.deepEqual(other.list(scope), [])
    const proposed = structuredClone(recipe)
    const target = { ...scope }
    const pending = saveRankScenario(repository, target, naval, proposed)

    target.branchId = 'b2'
    proposed.weights[1] = 2
    proposed.shares[0] = 9
    const saved = await pending

    assert.deepEqual(readRankScenarios(repository, scope, naval), [{ id: saved.uuid, ...recipe, issues: [] }])
  })

  console.log(`${passed} of ${total} checks passed`)
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
