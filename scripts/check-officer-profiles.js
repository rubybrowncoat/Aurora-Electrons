// Hand calculations for the naval and ground proposals and planning presets, and independent read-only SQL rankings of the saved officers.
const fs = require('fs')
const { Database } = require('bun:sqlite')
const { OFFICER_PROFILES, officerRanking } = require('../src/renderer/utilities/officer-profiles')
const { parseBonuses } = require('../src/renderer/utilities/commanders')
const assert = require('./lib/bounded-assert')

let passed = 0
let total = 0

const check = (name, run) => {
  total++
  try {
    run()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

const scope = { GameID: 8, RaceID: 14 }
const person = (CommanderID, Bonuses = null, changes = {}) => ({ ...scope, CommanderID, CommanderType: 0, Deceased: 0, RetireStatus: 0, Prisoner: 0, Bonuses, bonuses: parseBonuses(Bonuses), ...changes })
const naval = OFFICER_PROFILES.find(({ id }) => id === 'naval')
const navalTypes = [
  { BonusID: 1, Description: 'Crew Training', Naval: 1, Ground: 0, Percentage: 1 },
  { BonusID: 13, Description: 'Reaction', Naval: 1, Ground: 0, Percentage: 1 },
  { BonusID: 21, Description: 'Tactical', Naval: 1, Ground: 1, Percentage: 1 },
]
const groundTypes = [
  { BonusID: 30, Description: 'Ground Combat Offence', Naval: 0, Ground: 1, Percentage: 1 },
  { BonusID: 10, Description: 'Ground Combat Defence', Naval: 0, Ground: 1, Percentage: 1 },
  { BonusID: 32, Description: 'Ground Combat Manoeuvre', Naval: 0, Ground: 1, Percentage: 1 },
  { BonusID: 12, Description: 'Ground Combat Training', Naval: 0, Ground: 1, Percentage: 1 },
  { BonusID: 31, Description: 'Ground Combat Artillery', Naval: 0, Ground: 1, Percentage: 1 },
]
const types = [
  ...navalTypes,
  ...groundTypes,
  { BonusID: 25, Description: 'Colony Administration', Naval: 0, Ground: 0, Percentage: 0 },
]
const rank = (people, weights = naval.weights, lookup = types) => officerRanking(people, lookup, naval, weights, scope)
const order = (rows) => rows.map(({ person, score, total, before, position }) => [person.CommanderID, score, total, before, position])

check('naval: raw multipliers, missing versus stored neutral', () => {
  const { rows, issues } = rank([person(1), person(2, '13:1.15,21:1.05,1:1.3'), person(3, '21:1')])

  assert.deepEqual(issues, [])
  assert.deepEqual(order(rows), [[2, 6.85, 3.5, 1, 1], [3, 6, 1, 2, 2], [1, 6, 0, 3, 3]])
  assert.deepEqual(rows[0].contributions, [
    { value: 1.15, missing: false, points: 3.45 },
    { value: 1.05, missing: false, points: 2.1 },
    { value: 1.3, missing: false, points: 1.3 },
  ])
  assert.deepEqual(rows[1].contributions, [
    { value: 1, missing: true, points: 3 },
    { value: 1, missing: false, points: 2 },
    { value: 1, missing: true, points: 1 },
  ])
})

check('naval: serving officers only, irrespective of posting or promotion restrictions', () => {
  const excluded = [{ GameID: 9 }, { RaceID: 13 }, { CommanderType: 1 }, { Deceased: 1 }, { RetireStatus: 2 }, { Prisoner: 1 }]
  const people = excluded.map((changes, index) => person(index, '13:1.5', changes))

  people.push(person(9, null, { CommandType: 1, DoNotPromote: 1, DoNotRelieve: 1 }))
  assert.deepEqual(order(rank(people).rows), [[9, 6, 0, 1, 1]])
})

check('naval: maximum per term, sum of all rows including duplicate and unrelated ratings, then ascending ID', () => {
  const people = [person(7, '13:1.1,13:1.05'), person(2, '21:1.15'), person(5, '13:1.05,13:1.1'), person(9, '21:1.15,25:3')]

  assert.deepEqual(order(rank(people).rows), [[9, 6.3, 4.15, 1, 1], [5, 6.3, 2.15, 2, 2], [7, 6.3, 2.15, 3, 3], [2, 6.3, 1.15, 4, 4]])
})

check('naval: edited order and preset positions retain thousandths', () => {
  const { rows } = rank([person(1, '13:1.25'), person(2, '21:1.251'), person(3, '21:1.25')], [0, 100, 0])

  assert.deepEqual(order(rows), [[2, 125.1, 1.251, 2, 1], [3, 125, 1.25, 3, 2], [1, 100, 1.25, 1, 3]])
  assert.deepEqual(rows[0].contributions.map(({ points }) => points), [0, 125.1, 0])
})

const withheld = ({ rows, issues }) => {
  assert.deepEqual(rows, [])
  assert.ok(issues.length > 0)
}

check('naval: invalid weight sets cannot produce scores', () => {
  for (const weights of [null, [], [1, 2], [1, 2, 3, 4], [0, 0, 0], [1, -1, 1], [1, 101, 1], [1, 1.5, 1], [1, '2', 1], [NaN, 1, 1]]) {
    withheld(rank([person(1)], weights))
  }
})

const groundOfficer = (id, bonuses, changes) => person(id, bonuses, { CommanderType: 1, ...changes })
const groundRank = (id, people, weights, lookup = types) => {
  const profile = OFFICER_PROFILES.find((item) => item.id === id)

  return officerRanking(people, lookup, profile, weights ?? profile.weights, scope)
}

check('ground: the proposal and each planning preset weight all five multipliers in the stated order', () => {
  const people = [groundOfficer(1, '12:1.4,10:1.2,31:1.5,32:1.3,30:1.1')]
  const expected = [
    ['ground', 18.5, [5.5, 4.8, 3.9, 2.8, 1.5]],
    ['attack', 19.2, [5.5, 2.4, 3.9, 1.4, 6]],
    ['defence', 19.7, [2.2, 6, 1.3, 4.2, 6]],
    ['artillery', 20.4, [2.2, 1.2, 3.9, 5.6, 7.5]],
    ['training', 20.1, [2.2, 3.6, 1.3, 7, 6]],
  ]

  for (const [id, score, points] of expected) {
    const { rows, issues } = groundRank(id, people)

    assert.deepEqual(issues, [])
    assert.equal(rows[0].score, score, id)
    assert.deepEqual(rows[0].contributions.map((term) => term.points), points, id)
  }
})

check('ground: artillery and defence reverse two officers, with edited positions measured from the selected role', () => {
  const people = [groundOfficer(1, '10:1.05,31:1.45'), groundOfficer(2, '10:1.45,31:1.05')]

  assert.deepEqual(order(groundRank('defence', people).rows), [[2, 11.45, 2.5, 1, 1], [1, 11.05, 2.5, 2, 2]])
  assert.deepEqual(order(groundRank('artillery', people).rows), [[1, 8.3, 2.5, 1, 1], [2, 6.7, 2.5, 2, 2]])
  const { rows } = groundRank('artillery', people, [0, 4, 0, 0, 2])

  assert.deepEqual(order(rows), [[2, 7.9, 2.5, 2, 1], [1, 7.1, 2.5, 1, 2]])
  assert.deepEqual(rows[0].contributions.map((term) => term.points), [0, 5.8, 0, 0, 2.1])
})

check('ground: missing contributes zero, stored neutral counts, unrelated bonuses and duplicate values break ties', () => {
  const people = [groundOfficer(6, '31:1.2'), groundOfficer(5, '31:1.2'), groundOfficer(7, '31:1.2,31:1.1'), groundOfficer(8, '31:1.2,21:1.25'), groundOfficer(9, '30:1'), groundOfficer(10)]

  for (const id of ['ground', 'attack', 'defence', 'artillery', 'training']) {
    const { rows } = groundRank(id, people)

    assert.equal(rows[5].score, 0, id)
    assert.ok(rows[5].contributions.every(({ value, missing, points }) => missing && value === 0 && points === 0))
  }

  const { rows } = groundRank('ground', people)

  assert.deepEqual(order(rows), [[9, 5, 1, 1, 1], [8, 1.2, 2.45, 2, 2], [7, 1.2, 2.3, 3, 3], [5, 1.2, 1.2, 4, 4], [6, 1.2, 1.2, 5, 5], [10, 0, 0, 6, 6]])
  assert.deepEqual(rows[0].contributions[0], { value: 1, missing: false, points: 5 })
})

check('ground: only serving ground officers of this game and race, including those already posted', () => {
  const excluded = [{ GameID: 7 }, { RaceID: 13 }, { CommanderType: 0 }, { Deceased: 1 }, { RetireStatus: 5 }, { Prisoner: 1 }]
  const people = excluded.map((changes, index) => groundOfficer(index, '12:1.5', changes))

  people.push(groundOfficer(8, '12:1.2', { CommandType: 5 }))
  assert.deepEqual(order(groundRank('training', people).rows), [[8, 6, 1.2, 1, 1]])
})

const descriptorChecks = (branch, terms, run) => {
  for (const term of terms) {
    check(`${branch}: missing, wrong or ambiguous descriptor for ${term.BonusID} blocks the profile`, () => {
      const rest = types.filter((row) => row !== term)
      const reject = (lookup) => withheld(run(lookup))

      reject(rest)
      for (const changes of [{ [branch]: 0 }, { Percentage: 0 }, { Description: 'Other' }, { BonusID: 99 }]) {
        reject([...rest, { ...term, ...changes }])
      }
      reject([...types, { ...term, Description: 'Other' }])
      reject([...types, { ...term, BonusID: 99, Description: term.Description.toLowerCase() }])
    })
  }
}

descriptorChecks('Naval', navalTypes, (lookup) => rank([person(1)], [1, 0, 0], lookup))
descriptorChecks('Ground', groundTypes, (lookup) => groundRank('ground', [groundOfficer(1)], [1, 0, 0, 0, 0], lookup))

const file = 'saves/AuroraDB-331-watem-harvestbalance.db'

if (fs.existsSync(file)) {
  const db = new Database(file, { readonly: true })

  try {
    const lookup = db.query('select BonusID, Description, Naval, Ground, Percentage from DIM_CommanderBonusType').all()
    const people = db.query(`select c.CommanderID, c.CommanderType, c.GameID, c.RaceID, c.Deceased, c.Prisoner, c.RetireStatus, group_concat(b.BonusID || ':' || b.BonusValue) as Bonuses
      from FCT_Commander c left join FCT_CommanderBonuses b on b.GameID = c.GameID and b.CommanderID = c.CommanderID group by c.GameID, c.CommanderID`).all()

    for (const officer of people) {
      officer.bonuses = parseBonuses(officer.Bonuses)
    }

    const savedRanking = (id, type, expression) => {
      check(`saved ${id} officers: every score, tie-break and position against SQL`, () => {
        const expected = db.query(`select c.CommanderID, round(${expression}, 3) as score, round(coalesce(sum(b.BonusValue), 0), 3) as total
          from FCT_Commander c left join FCT_CommanderBonuses b on b.CommanderID = c.CommanderID and b.GameID = 163
          where c.GameID = 163 and c.RaceID = 909 and c.CommanderType = ${type} and c.Deceased = 0 and c.RetireStatus = 0 and c.Prisoner = 0
          group by c.CommanderID order by score desc, total desc, c.CommanderID`).all()
        const profile = OFFICER_PROFILES.find((item) => item.id === id)
        const { rows, issues } = officerRanking(people, lookup, profile, profile.weights, { GameID: 163, RaceID: 909 })

        assert.ok(expected.length > 0)
        assert.deepEqual(issues, [])
        assert.deepEqual(order(rows), expected.map(({ CommanderID, score, total }, index) => [CommanderID, score, total, index + 1, index + 1]))
      })
    }

    savedRanking('naval', 0, '3 * coalesce(max(case when b.BonusID = 13 then b.BonusValue end), 1) + 2 * coalesce(max(case when b.BonusID = 21 then b.BonusValue end), 1) + coalesce(max(case when b.BonusID = 1 then b.BonusValue end), 1)')
    savedRanking('ground', 1, '5 * coalesce(max(case when b.BonusID = 30 then b.BonusValue end), 0) + 4 * coalesce(max(case when b.BonusID = 10 then b.BonusValue end), 0) + 3 * coalesce(max(case when b.BonusID = 32 then b.BonusValue end), 0) + 2 * coalesce(max(case when b.BonusID = 12 then b.BonusValue end), 0) + coalesce(max(case when b.BonusID = 31 then b.BonusValue end), 0)')
  } finally {
    db.close()
  }
} else {
  console.log(`SKIP saved officer rankings: missing ${file}`)
}

console.log(`${passed} of ${total} checks passed`)
