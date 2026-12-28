// bun scripts/check-bay-fit.js [--catalogue] [save.db ...]
// One report per snapshot, all games and races. --catalogue also lists each race's ordinary researched hangars, including races without one.
const fs = require('fs')
const { Database } = require('bun:sqlite')
const { bayFit } = require('../src/renderer/utilities/bay-fit')
const assert = require('./lib/bounded-assert')
const { FIXTURE } = require('./lib/fixtures')

let checks = 0
let failures = 0

const check = (name, action) => {
  checks++

  try {
    action()
  } catch (error) {
    failures++
    console.error(`FAIL ${name}: ${error.message}`)
  }
}

const deck = (capacityHS, count = 1, damaged = 0, typeId = 43) => ({ typeId, capacityHS, count, damaged })
const craft = (sizeHS, count = 1) => ({ sizeHS, count })

check('one craft spans two decks, exact fit', () => {
  assert.deepEqual(bayFit([deck(20, 2)], [craft(40)]), { status: 'fits', capacityHS: 40, usedHS: 40, freeHS: 0 })
})
check('a single oversized craft cannot fit', () => {
  assert.equal(bayFit([deck(20, 2)], [craft(40.01)]).status, 'oversized')
})
check('different military decks pool and exact decimal occupancy fits', () => {
  assert.equal(bayFit([deck(1), deck(5)], [craft(0.1, 3), craft(5.7)]).freeHS, 0)
  assert.equal(bayFit([deck(0.6)], [craft(0.1, 3), craft(0.3)]).status, 'fits')
})
check('damage reduces the pool, not each craft limit separately', () => {
  assert.deepEqual(bayFit([deck(20, 3, 1, 58)], [craft(14, 3)]), { status: 'over-capacity', capacityHS: 40, usedHS: 42, freeHS: -2 })
})
check('empty commercial deck keeps its saved capacity', () => {
  assert.equal(bayFit([deck(17.25, 1, 0, 58)], []).freeHS, 17.25)
})
check('mixed military and commercial designs are not valid packages', () => {
  assert.equal(bayFit([deck(5), deck(20, 1, 0, 58)], [craft(24)]).status, 'unsupported')
})
check('unknown damage or missing class size cannot certify fit', () => {
  assert.equal(bayFit([deck(20, 2, null)], [craft(12)]).status, 'unknown')
  assert.equal(bayFit([deck(20)], [craft(null)]).status, 'unknown')
})

// Ownership is a research link, not an installed part. Exclude optional obsolete, prototype, shipping-line and salvage selections from this catalogue.
const catalogue = (db, file) => {
  const rows = db.query('select r.GameID, r.RaceID, b.SDComponentID, b.Name, b.ComponentTypeID, b.MilitarySystem, b.Size, b.ComponentValue, b.Cost from FCT_Race r left join (select t.GameID, t.RaceID, d.SDComponentID, d.Name, d.ComponentTypeID, d.MilitarySystem, d.Size, d.ComponentValue, d.Cost from FCT_RaceTech t join FCT_ShipDesignComponents d on d.SDComponentID = t.TechID and d.GameID in (0, t.GameID) join DIM_ComponentType k on k.ComponentTypeID = d.ComponentTypeID where d.ComponentTypeID in (43, 58) and t.Obsolete = 0 and d.Prototype = 0 and d.ShippingLineSystem = 0 and k.ShowInClassDisplay <> 0) b on b.GameID = r.GameID and b.RaceID = r.RaceID order by r.GameID, r.RaceID, b.SDComponentID').all()

  for (const row of rows) {
    console.log(`CATALOGUE ${file} ${JSON.stringify(row)}`)
  }
}

// Left joins retain orphaned dock links. A class can have many component rows, so read them separately rather than multiplying the craft rows.
const CRAFT = 'select s.GameID, s.ShipID, s.MothershipID, s.AssignedMSID, s.RaceID, s.FleetID, c.Size, c.Commercial, h.ShipClassID, h.RaceID as HostRace, h.FleetID as HostFleet, h.MothershipID as Parent, m.CommercialHangar, m.ParasiteCapacity from FCT_Ship s left join FCT_ShipClass c on c.GameID = s.GameID and c.ShipClassID = s.ShipClassID left join FCT_Ship h on h.GameID = s.GameID and h.ShipID = s.MothershipID left join FCT_ShipClass m on m.GameID = h.GameID and m.ShipClassID = h.ShipClassID where s.MothershipID > 0 order by s.GameID, s.MothershipID, s.ShipID'
const HANGARS = 'select cc.GameID, cc.ClassID, cc.ComponentID, cc.NumComponent, d.ComponentTypeID, d.ComponentValue from FCT_ClassComponent cc join FCT_ShipDesignComponents d on d.SDComponentID = cc.ComponentID and d.GameID in (0, cc.GameID) where d.ComponentTypeID in (43, 58)'
const DAMAGE = 'select GameID, ShipID, ComponentID, Number from FCT_DamagedComponent'

const survey = (db, file) => {
  const rows = db.query(CRAFT).all()
  const groups = Map.groupBy(rows, (row) => `${row.GameID}:${row.MothershipID}`)
  const parts = Map.groupBy(db.query(HANGARS).all(), (row) => `${row.GameID}:${row.ClassID}`)
  const damage = new Map(db.query(DAMAGE).all().map((row) => [`${row.GameID}:${row.ShipID}:${row.ComponentID}`, row.Number]))
  const counts = { groups: groups.size, craft: rows.length, exact: 0, damaged: 0, aboveDeck: 0, above20: 0, militaryInCommercial: 0, commercialCraft: 0, otherAssignment: 0, nested: 0 }

  for (const [key, group] of groups) {
    const host = group[0]
    const components = parts.get(`${host.GameID}:${host.ShipClassID}`) || []
    const bays = components.map((part) => {
      const id = `${key}:${part.ComponentID}`

      return deck(part.ComponentValue, part.NumComponent, damage.has(id) ? damage.get(id) : 0, part.ComponentTypeID)
    })
    const biggest = Math.max(...bays.map((bay) => bay.capacityHS))
    const fit = bayFit(bays, group.map((row) => craft(row.Size)))
    const damaged = bays.some((bay) => bay.damaged > 0)

    counts.exact += Number(fit.freeHS === 0)
    counts.damaged += Number(damaged)
    counts.nested += Number(host.Parent > 0)

    for (const row of group) {
      counts.aboveDeck += Number(row.Size > biggest)
      counts.above20 += Number(row.Size > 20)
      counts.militaryInCommercial += Number(row.Commercial === 0 && row.CommercialHangar === 1)
      counts.commercialCraft += Number(row.Commercial === 1)
      counts.otherAssignment += Number(row.AssignedMSID !== row.MothershipID)
    }

    check(`${file} game:carrier ${key} (${group.length} craft, ${fit.usedHS}/${fit.capacityHS} HS)`, () => {
      assert.equal(fit.status, 'fits')
      assert.equal(host.CommercialHangar, Number(bays.some((bay) => bay.typeId === 58)))
      assert.equal(host.ParasiteCapacity, components.reduce((sum, part) => sum + part.NumComponent * part.ComponentValue, 0))
      assert.ok(group.every((row) => row.RaceID === row.HostRace && row.FleetID === row.HostFleet))
    })
  }

  check(`${file} every dock link accounted for`, () => {
    assert.equal(rows.length, db.query('select count(*) as n from FCT_Ship where MothershipID > 0').get().n)
  })
  console.log(`SURVEY ${file} ${JSON.stringify(counts)}`)
}

const files = process.argv.slice(2).filter((arg) => !['--catalogue', '--no-mutations'].includes(arg))

for (const file of files.length ? files : [FIXTURE.file]) {
  if (!fs.existsSync(file)) {
    console.log(`SKIP ${file} missing`)
    continue
  }

  const db = new Database(file, { readonly: true })

  try {
    if (process.argv.includes('--catalogue')) {
      catalogue(db, file)
    }

    survey(db, file)
  } finally {
    db.close()
  }
}

console.log(`${checks - failures} of ${checks} checks passed`)
process.exitCode = failures ? 1 : 0
