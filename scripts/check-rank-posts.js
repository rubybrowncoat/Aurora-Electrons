// Hand-worked appointments plus occupied posts from played saves. No save is opened for writing.
const { existsSync } = require('fs')
const { Database } = require('bun:sqlite')
const { loadRankPosts, rankPosts } = require('../src/renderer/utilities/rank-posts')
const assert = require('./lib/bounded-assert')

let total = 0
let passed = 0
const check = async (name, action) => {
  total++
  try {
    await action()
    passed++
  } catch (error) {
    console.error(name, error)
    process.exitCode = 1
  }
}
const adapter = (db) => ({ query: async (sql) => [db.query(sql).all()] })
const expected = (before, after = before, exact = false, fixed = true) => ({ before, after, exact, fixed, issue: null })
const unresolved = (post) => {
  assert.equal(post.before, null)
  assert.equal(post.after, null)
  assert.equal(post.fixed, false)
  assert.ok(post.issue)
}

const fixture = async () => {
  const db = new Database(':memory:')
  const ids = { GameID: 1, RaceID: 2 }
  const ranks = Array.from({ length: 7 }, (_, index) => ({ RankID: 70 - index, Priority: index + 1 }))
  const move = (CommanderID, CommandType, CommandID, from = 7, to = from) => ({ person: { CommanderID, CommandType, CommandID }, current: ranks[from - 1] || null, target: ranks[to - 1] })

  try {
    db.exec(`create table FCT_Commander(GameID, RaceID, CommandType, CommandID, RetireStatus, Prisoner);
      insert into FCT_Commander values(1,2,17,2,0,0),(1,2,17,2,0,0),(1,2,17,1,0,0),(1,2,17,1,0,1),(1,2,17,1,1,0),(2,2,17,1,0,0);
      create table FCT_Population(GameID, RaceID, PopulationID);
      insert into FCT_Population values(1,2,1),(1,2,2),(1,2,3),(1,3,4);
      create table FCT_PopulationInstallations(GameID, PopID, PlanetaryInstallationID, Amount);
      insert into FCT_PopulationInstallations values(1,1,14,3.8),(1,2,14,2),(1,3,14,8),(1,4,14,4),(2,1,14,6);
      create table FCT_Ship(GameID, RaceID, ShipID, ShipClassID, FleetID, ShipSeniorCO, ShippingLineID);
      insert into FCT_Ship values(1,2,1,10,90,1,0),(1,2,2,11,91,0,0),(1,2,3,12,91,1,0),(1,2,4,13,91,0,0),(1,3,5,10,90,0,0);
      create table FCT_ShipClass(GameID, RaceID, ShipClassID, NoOfficers, RankRequired);
      insert into FCT_ShipClass values(1,2,10,0,4),(1,2,11,0,1),(1,2,12,0,7),(1,2,13,0,3);
      create table FCT_ClassComponent(GameID, ClassID, ComponentID);
      insert into FCT_ClassComponent values(1,10,65736),(1,10,65737),(1,10,65738),(1,10,65739),(1,10,65740),(1,11,65739),(2,13,65739);
      create table DIM_AssignmentTypeFilter(LeaderType, Ship, ShipCommandType, RankPriorityModifier);
      insert into DIM_AssignmentTypeFilter values(0,1,8,1),(0,1,8,1),(0,1,9,2),(0,1,10,1),(0,1,11,2),(0,1,15,1);
      create table FCT_Fleet(GameID, RaceID, FleetID, ParentCommandID);
      insert into FCT_Fleet values(1,2,90,22),(1,2,91,0);
      create table FCT_NavalAdminCommand(GameID, RaceID, NavalAdminCommandID, ParentAdminCommandID, MinimumRankPriority);
      insert into FCT_NavalAdminCommand values(1,2,20,0,10),(1,2,21,20,10),(1,2,22,21,10),(1,2,23,20,5);
      create table FCT_GroundUnitFormation(GameID, RaceID, FormationID, ParentFormationID, RequiredRank);
      insert into FCT_GroundUnitFormation values(1,2,1,0,0),(1,2,2,1,68),(1,2,3,2,0),(1,2,4,0,0),(1,2,5,0,0),(1,2,6,0,0),(1,2,7,0,0),(1,2,8,0,86),(1,2,9,0,0);
      create table FCT_GroundUnitFormationElement(GameID, FormationID, ClassID, Units);
      insert into FCT_GroundUnitFormationElement values(1,1,30,2),(1,1,31,1),(1,3,32,1),(1,4,33,1),(1,5,34,1),(1,6,35,1),(1,7,36,1),(1,9,37,1),(2,3,36,1);
      create table FCT_GroundUnitClass(GameID,GroundUnitClassID,Size,HQCapacity);
      insert into FCT_GroundUnitClass values(1,30,2500.4,0),(1,31,0.3,1),(1,32,5000.9,5000),(1,33,999999,125000),(1,34,1,125001),(1,35,1,500001),(1,36,1,2500001);`)
    const naval = await loadRankPosts(adapter(db), ids, 0)
    const ground = await loadRankPosts(adapter(db), ids, 1)
    const navy = (...assignments) => rankPosts(naval, 0, ranks, assignments)

    await check('Senior CO affects only the captain, not any of the five exact secondary ranks', () => {
      const posts = navy(...[1, 8, 9, 10, 11, 15].map((id) => move(id, id, 1)))

      assert.deepEqual(posts.get(1), expected(3))
      for (const id of [8, 10, 15]) { assert.deepEqual(posts.get(id), expected(5, 5, true)) }
      for (const id of [9, 11]) { assert.deepEqual(posts.get(id), expected(6, 6, true)) }
    })
    await check('Out-of-ladder, absent module, unsupported and foreign posts stay unknown; idle is not a post', () => {
      const posts = navy(move(1, 10, 2), move(2, 1, 3), move(3, 10, 4), move(4, 5, 1), move(5, 1, 5), move(6, 0, 0))

      for (const id of [1, 2, 3, 4, 5]) { unresolved(posts.get(id)) }
      assert.equal(posts.has(6), false)
    })
    await check('Vacant middle command propagates the actual rank of a promoted child holder; minimum binds a sibling', () => {
      const posts = navy(move(1, 12, 20, 4), move(2, 12, 22, 6, 3), move(3, 12, 23, 5))

      assert.deepEqual(posts.get(1), expected(4, 1, false, false))
      assert.deepEqual(posts.get(2), expected(6, 6, false, false))
      assert.deepEqual(posts.get(3), expected(5, 5, false, false))
    })
    await check('Missing current captain rank taints ancestors only before; unattached fleet contributes to root after', () => {
      const posts = navy(move(1, 1, 1, 0, 7), move(2, 12, 20, 2), move(3, 12, 23, 5), move(4, 1, 2, 7, 3))

      assert.equal(posts.get(2).before, null)
      assert.equal(posts.get(2).after, 2)
      assert.ok(posts.get(2).issue)
      assert.deepEqual(posts.get(3), expected(5, 5, false, false))
    })
    await check('A dangling fleet does not promote its captain into the root command chain', async () => {
      db.exec('insert into FCT_Ship values(1,2,6,10,999,0,0)')
      const posts = rankPosts(await loadRankPosts(adapter(db), ids, 0), 0, ranks, [move(1, 1, 6, 7, 2), move(2, 12, 20, 4)])

      unresolved(posts.get(1))
      assert.deepEqual(posts.get(2), expected(4, 4, false, false))
    })
    await check('Ground mass truncates once, HQ takes over, only direct holders raise dynamic parents, stored RankID wins', () => {
      const posts = rankPosts(ground, 1, ranks, [move(1, 5, 1), move(2, 5, 2, 7, 4), move(3, 5, 3, 1), ...[4, 5, 6, 7, 8, 9].map((id) => move(id, 5, id))])

      assert.deepEqual(posts.get(1), expected(6, 3, false, false))
      assert.deepEqual(posts.get(2), expected(3))
      assert.deepEqual(posts.get(3), expected(7, 7, false, false))
      for (const [id, priority] of [[4, 4], [5, 3], [6, 2], [7, 1]]) { assert.deepEqual(posts.get(id), expected(priority, priority, false, false)) }
      unresolved(posts.get(8))
      unresolved(posts.get(9))
    })
    await check('Academies use whole installations; shared, excess and foreign posts are not quota bounds', () => {
      const posts = navy(...[1, 2, 3, 4].map((id) => move(id, 17, id)))

      assert.deepEqual(posts.get(1), expected(5))
      for (const id of [2, 3, 4]) { unresolved(posts.get(id)) }
    })
    await check('Contradictory assignment lookup withholds just that secondary rank', async () => {
      db.exec('insert into DIM_AssignmentTypeFilter values(0,1,8,2)')
      const posts = rankPosts(await loadRankPosts(adapter(db), ids, 0), 0, ranks, [move(1, 8, 1), move(2, 10, 1)])

      unresolved(posts.get(1))
      assert.deepEqual(posts.get(2), expected(5, 5, true))
    })
  } finally {
    db.close()
  }
}

const saved = async (file, GameID, RaceID, type, name, moves, verify) => {
  const path = `saves/AuroraDB-${file}.db`

  if (!existsSync(path)) {
    console.log(`SKIP ${name}: missing ${path}`)
    return
  }
  await check(name, async () => {
    const db = new Database(path, { readonly: true })

    try {
      const scope = `GameID=${GameID} and RaceID=${RaceID}`
      const ranks = db.query(`select RankID, Priority from FCT_Ranks where ${scope} and RankType=${type} order by Priority`).all()
      const people = db.query(`select CommanderID, CommandID, CommandType, RankID from FCT_Commander where ${scope} and CommanderType=${type} and RetireStatus=0 and Prisoner=0`).all()
      const assignments = people.map((person) => {
        const current = ranks.find((rank) => rank.RankID === person.RankID)

        return { person, current, target: ranks[moves[person.CommanderID] - 1] || current }
      })
      const data = await loadRankPosts(adapter(db), { GameID, RaceID }, type)

      verify(rankPosts(data, type, ranks, assignments))
    } finally {
      db.close()
    }
  })
}

const main = async () => {
  await fixture()
  await saved('331-watem-harvestbalance', 163, 909, 0, 'Nizam promotion raises S1 and Survey for unchanged incumbents, not its science requirement', { 778256: 5, 778420: 6 }, (posts) => {
    assert.deepEqual(posts.get(778256), expected(6))
    assert.deepEqual(posts.get(778420), expected(7, 7, true))
    assert.deepEqual(posts.get(777957), expected(5, 4, false, false))
    assert.deepEqual(posts.get(776682), expected(4, 3, false, false))
  })
  await saved('331-watem-harvestbalance', 163, 909, 0, 'Three other priority-six captains keep S1 unchanged after Nizam demotion', { 778256: 7 }, (posts) => {
    assert.deepEqual(posts.get(778256), expected(6))
    assert.deepEqual(posts.get(777957), expected(5, 5, false, false))
  })
  await saved('331-watem-harvestbalance', 163, 910, 1, '5th Infantry Brigade HQ still requires priority five after demotion', { 776930: 6 }, (posts) => assert.deepEqual(posts.get(776930), expected(5)))
  await saved('320-fetterkrolle-4-branch2', 161, 909, 0, 'Saved class grade already includes the class senior CO setting', {}, (posts) => assert.deepEqual(posts.get(776739), expected(6)))
  await saved('320-spookyerol-contacts', 141, 784, 0, 'Twelve academies on a thirteen-rank naval ladder', {}, (posts) => assert.deepEqual(posts.get(620653), expected(2)))
  await saved('320-spookyerol-contacts', 141, 784, 1, 'Twelve academies on a twelve-rank ground ladder', {}, (posts) => assert.deepEqual(posts.get(620893), expected(1)))
  console.log(`${passed} of ${total} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
