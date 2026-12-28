const { createHash } = require('crypto')
const fs = require('fs')
const { Database } = require('bun:sqlite')
const { parseBonuses } = require('../src/renderer/utilities/commanders')
const { OFFICER_PROFILES, officerRanking } = require('../src/renderer/utilities/officer-profiles')
const { loadRankPreview, rankCsv, rankPreview, rankQuotas, rankShape } = require('../src/renderer/utilities/rank-preview')
const assert = require('./lib/bounded-assert')
const { INTERIM } = require('./lib/fixtures')

let passed = 0
let total = 0
const check = (name, value, expected) => {
  total++
  try {
    assert.deepEqual(value, expected, name)
    passed++
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`)
  }
}

const scope = { GameID: 8, RaceID: 2 }
const ranks = [1, 2, 3].map((Priority) => ({ RankID: 40 - Priority, RankType: 1, RankName: `Grade ${4 - Priority}`, Priority }))
const context = { type: 1, ranks, posts: { shared: new Set(), formations: new Map([[2, { RequiredRank: 39 }], [3, { RequiredRank: 38 }]]) } }
const person = (CommanderID, RankID, extra) => ({ ...scope, CommanderID, RankID, CommanderType: 1, Name: `Officer ${CommanderID}`, CommandType: 0, RetireStatus: 0, Prisoner: 0, Deceased: 0, bonuses: {}, ...extra })
const people = [person(8, 39, { CommandType: 5, CommandID: 2 }), person(7, 38, { CommandType: 5, CommandID: 3 }), person(2, 150), person(3, 37, { CommandType: 42 }), person(5, 37), person(6, 39, { Prisoner: 1 })]
const types = [30, 10, 32, 12, 31].map((BonusID, i) => ({ BonusID, Description: `Ground Combat ${['Offence', 'Defence', 'Manoeuvre', 'Training', 'Artillery'][i]}`, Ground: 1, Percentage: 1 }))
const profile = OFFICER_PROFILES.find((p) => p.id === 'ground')
const ordered = (persons) => officerRanking(persons, types, profile, [5, 4, 3, 2, 1], scope)
const shape = [1, 2, 4]

for (const [population, expected] of [[0, [0, 0, 0]], [1, [0, 0, 1]], [2, [0, 1, 1]], [5, [1, 1, 3]], [6, [1, 2, 3]], [9, [1, 3, 5]]]) {
  check(`${population} officers and unequal weights`, rankQuotas(population, shape), expected)
}
check('equal remainder prefers junior ranks', rankQuotas(2, [1, 1, 1]), [0, 1, 1])
check('zero shares stay empty', rankQuotas(3, [0, 1, 0]), [0, 3, 0])
check('seven-rank naval proportions without upward bias', rankQuotas(230, [2, 4, 8, 16, 32, 64, 129]), [2, 4, 7, 14, 29, 58, 116])
check('seven-rank ground proportions', rankQuotas(225, [10, 20, 40, 80, 160, 320, 640]), [2, 4, 7, 14, 28, 57, 113])
for (const bad of [[0, 0, 0], [1, -1, 2], [1, 1.5, 2], [1, '', 2], [1, 1000001, 2], [1, 2]]) {
  check(`invalid shares ${bad} do not assign officers`, !!rankPreview(context, ordered(people), bad).problem, true)
}
for (const invalid of [[], [ranks[0], ranks[0]], [ranks[0], ranks[2]], [{ ...ranks[0], RankType: 0 }]]) {
  check(`unresolved rank ladder ${invalid.map((r) => r.RankID)} cannot assign`, !!rankPreview({ ...context, ranks: invalid }, ordered(people), invalid.map(() => 1)).problem, true)
}
for (const RankID of [0, null]) {
  const orphan = ordered([person(1, RankID)])

  check(`missing rank ID ${RankID} cannot match a missing officer rank`, !!rankPreview({ ...context, ranks: [{ ...ranks[0], RankID }] }, orphan, [1]).problem, true)
}
const result = rankPreview(context, ordered(people), shape)
const assigned = (preview) => preview.assignments.map(({ person, target }) => [person.CommanderID, target.RankID])

check('one place per serving officer in score then ID order', assigned(result), [[2, 39], [3, 38], [5, 37], [7, 37], [8, 37]])
check('same placement on reversed input', assigned(rankPreview(context, ordered([...people].reverse()), shape)), assigned(result))
check('unknown current rank, unsupported post, two new mismatches and review count', [result.unknown, result.unresolved, result.failed, result.review, result.changed, result.assignments[0].change], [1, 1, 2, 3, 3, null])
check('occupied rank minima conflict only when too few senior slots remain', [result.shortages.length, rankPreview(context, ordered(people), [0, 0, 1]).shortages.length > 0], [0, true])
check('empty eligible roster has no assignments or posts', rankPreview(context, ordered([]), shape).assignments, [])
const exact = { type: 0, ranks: ranks.map((r) => ({ ...r, RankType: 0 })), posts: { commands: [], ships: new Map([[7, { ShipClassID: 4, ShippingLineID: 0, NoOfficers: 0, RankRequired: 3 }]]), components: new Set(['4:65739']), offsets: new Map([[10, 1]]), shared: new Set() } }
const tooSenior = rankPreview(exact, { issues: [], rows: [{ person: person(7, 38, { CommanderType: 0, CommandType: 10, CommandID: 7 }) }] }, [1, 0, 0])

check('a promotion breaks exact eligibility even with ample senior places', [tooSenior.failed, tooSenior.shortages.length], [1, 1])

const save = async () => {
  if (!fs.existsSync(INTERIM.file)) {
    console.log(`SKIP missing ${INTERIM.file}`)
    return
  }
  const digest = () => createHash('sha256').update(fs.readFileSync(INTERIM.file)).digest('hex')
  const before = digest()
  const db = new Database(INTERIM.file, { readonly: true })
  const database = { query: async (sql) => [db.query(sql).all()] }
  const { gameId: GameID, raceId: RaceID } = INTERIM

  try {
    const bonusTypes = db.query('select * from DIM_CommanderBonusType').all()
    const data = await loadRankPreview(database, { GameID, RaceID }, 0)
    const roster = db.query('select c.*, group_concat(b.BonusID || \':\' || b.BonusValue) as Bonuses from FCT_Commander c left join FCT_CommanderBonuses b on b.GameID=c.GameID and b.CommanderID=c.CommanderID where c.GameID=? and c.RaceID=? and c.CommanderType=0 group by c.CommanderID').all(GameID, RaceID).map((row) => ({ ...row, bonuses: parseBonuses(row.Bonuses) }))
    const eligible = db.query('select CommanderID from FCT_Commander where GameID=? and RaceID=? and CommanderType=0 and RetireStatus=0 and Deceased=0 and Prisoner=0 order by CommanderID').all(GameID, RaceID).map((row) => row.CommanderID)
    const naval = OFFICER_PROFILES.find((p) => p.id === 'naval')
    const weights = [3, 2, 1]
    const shares = rankShape(data.ranks, 'doubling')
    const ranking = officerRanking(roster, bonusTypes, naval, weights, { GameID, RaceID })
    const plan = rankPreview(data, ranking, shares)
    const csv = rankCsv(plan, naval, weights, shares, data.excluded)
    const ids = csv.split('\r\n').slice(-eligible.length).map((line) => Number(line.split(',')[1])).sort((a, b) => a - b)

    check('saved roster exported exactly once each', ids, eligible)
    check('migrated naval ladder and exclusions', [data.excluded, plan.buckets.map((b) => b.target)], [roster.length - eligible.length, [1, 1, 2, 5, 10, 20, 39, 78, 157, 314, 627, 1254, 2508]])
    check('equal shares change the first bucket and still fill all places', rankPreview(data, ranking, rankShape(data.ranks, 'equal')).buckets.map((b) => b.target), [385, 385, 386, 386, 386, 386, 386, 386, 386, 386, 386, 386, 386])
  } finally {
    db.close()
  }
  check('save stays byte-identical after preview and CSV export', digest(), before)
}

save().then(() => {
  console.log(`${passed} of ${total} rank preview checks passed`)
  if (passed !== total) process.exitCode = 1
}, (error) => {
  console.error(error)
  process.exitCode = 1
})
