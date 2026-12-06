// The saved game's hull catalog and the selected race's observation, with deliberately colliding IDs and names.
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const open = () => {
  const database = new Database(':memory:')

  database.exec(`
    create table FCT_HullDescription (HullDescriptionID integer primary key, HullAbbr, Description);
    create table FCT_ShipClass (ShipClassID, GameID, RaceID, ClassName, HullDescriptionID);
    create table FCT_AlienClass (AlienClassID, GameID, ViewRaceID, ClassName, HullID, ActualClassID);
    insert into FCT_HullDescription values (1, 'BB', 'Battleship'), (2, 'FF', 'Frigate'), (3, 'DD', 'Destroyer');
    insert into FCT_ShipClass values (10, 1, 1, 'Indefatigable', 1), (11, 1, 1, 'Indefatigable', 2), (20, 1, 2, 'Secret', 3), (30, 2, 1, 'Elsewhere', 3), (40, 1, 1, 'Mule', 99);
    insert into FCT_AlienClass values (10, 1, 1, 'Indefatigable', 2, 20), (12, 1, 1, 'Unknown hull', 99, 20), (13, 1, 2, 'Other observer', 3, 20), (14, 2, 1, 'Other game', 3, 20);
  `)

  return database
}

const run = async () => {
  const labels = 'ship-class-label'
  const mixin = '../mixins/ship-class-label'
  const watcher = '../plugins/ship-class-labels'
  const { [labels]: { classLabelOf, hullFor, loadClassHulls }, [mixin]: { default: { methods } }, [watcher]: { default: watchCatalog } } = await loadUtilities([labels, mixin, watcher])
  const database = open()
  let passed = 0

  try {
    const adapt = { query: async (sql, { replacements }) => [database.query(sql).all({ ':GameID': replacements.GameID, ':RaceID': replacements.RaceID })] }
    const catalog = await loadClassHulls(adapt, 1, 1)
    const label = (name, id, mode, alien = false) => methods[alien ? 'alienClassLabel' : 'shipClassLabel'].call({ classNameMode: mode, classHullCatalog: catalog }, name, id)

    assert.deepEqual(['name', 'short', 'full'].map((mode) => label('Indefatigable', 10, mode)), ['Indefatigable', 'BB Indefatigable', 'Battleship Indefatigable'])
    assert.equal(label('Indefatigable', 11, 'short'), 'FF Indefatigable')
    assert.equal(label('Mule', 40, 'short'), 'Mule')
    assert.equal(label('Secret', 20, 'full'), 'Secret')
    assert.equal(label('Elsewhere', 30, 'full'), 'Elsewhere')
    assert.equal(label('Old name', 10, 'short'), 'Old name')
    assert.equal(classLabelOf('Mule', 'full', { abbreviation: 'DD' }), 'Mule')
    console.log('PASS own labels by class ID, including missing hull and a reused ID')
    passed++

    assert.equal(label('Indefatigable', 10, 'full', true), 'Frigate Indefatigable')
    assert.equal(label('Unknown hull', 12, 'short', true), 'Unknown hull')
    assert.equal(label('Other observer', 13, 'short', true), 'Other observer')
    assert.equal(label('Other game', 14, 'short', true), 'Other game')
    console.log('PASS observed hulls, not actual foreign hulls or another observer’s data')
    passed++

    let switchScope
    let current
    const pending = { query: () => new Promise((resolve) => { pending.finish = resolve }) }

    watchCatalog({ store: { watch(_read, changed) { switchScope = changed }, commit(_type, value) { current = value } } })
    await switchScope([adapt, 1, 1])
    const old = switchScope([pending, 1, 1])

    assert.equal(current, null, 'the previous catalog clears before the new copy answers')
    await switchScope([adapt, 1, 2])
    pending.finish([[{ id: 10, name: 'Indefatigable', abbreviation: 'BB' }]])
    await old
    assert.equal(hullFor(current.own, 20, 'Secret')?.abbreviation, 'DD', 'the current scope keeps its own class after an older read answers')
    assert.equal(hullFor(current.own, 10, 'Indefatigable'), null, 'the retired copy cannot republish its class')
    console.log('PASS late catalog from a retired copy cannot restore the old viewing scope')
    passed++
  } finally {
    database.close()
  }

  console.log(`${passed} of 3 ship class label checks passed`)
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
