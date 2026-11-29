/*
  Checks the ships in service of the Designed page's class panel (src/renderer/pages/designed-tech.vue, src/renderer/utilities/designed-tech.js, src/renderer/components/designed-tech/ClassShips.vue): each ship's name as the game displays it with the stored hull number (AE-307-07), each ship's assigned mothership in its own column (AE-307-06) and the Galaxy Map link of each ship's fleet (AE-307-16, the link; the map's centre is observed by scripts/check-designed-tech-map.js).

  Run: bun scripts/check-designed-tech-ships.js [--no-mutations] [--fault <part of a fault's name>]

  Saves, copied into memory (no file is written):
  - saves/AuroraDB-320-marchioness-borked.db, game 163, race 909, as played: numbered ships, shipping-line ships and docked fighters;
  - the fixture save with planted rows (owner decision Q7): in the class J74 Griffin a hull number not stored, one of 7 and one of 0, three undocked fighters assigned to motherships (two to one Calypso, one to another) beside the docked ones, and one assigned to a ship of another race; the class B64-A Raider set to number no hulls; a Firestorm given to the save's shipping line; copies with the race's hull number setting off and not stored; and a copy without the assigned mothership column.
  Expected values come from SQL written here: the display name worked in SQL from the hull abbreviation, the stored number, the race's and the class's settings and the shipping line; the assigned mothership of the race, its display name and its fleet's name.

  Checks:
  - hull-names: every ship in service of every class of the race reads the name the SQL works out, the hull number column holds the stored number, and a number not stored is unavailable, never 0;
  - hull-rendered: the ship list renders each ship's name and its hull number written with two digits, a dash with its mark for one not stored;
  - mothership-read: every ship in service reads the assigned mothership the SQL finds among the race's ships, by its display name and its fleet, none where it has none, and unknown (never none) on a save without the column; the column sorts by the mothership's name;
  - mothership-rendered: the list has no selection ticks and no selection line, has a sortable Assigned mothership column, and draws the mothership's name with its fleet below, a dash for none, and a marked unknown on a save without the column;
  - map-link: each ship's map link opens the Galaxy Map on the system of its fleet, and the list binds it to the ship's row.
  Planted faults (`FAULTS`) must each fail the checks they name by a value.

  Prints `N of N checks passed`; a failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadPage, instantiate } = require('./lib/page-loader')
const { renderTree, treeOf, attrsOf } = require('./lib/vue-render')
const { patched, plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const PLAYED = { file: 'saves/AuroraDB-320-marchioness-borked.db', game: 163, race: 909 }
const FIXED = { file: FIXTURE.file, game: FIXTURE.gameId, race: FIXTURE.raceId }
// Fixture classes: J74 Griffin (fighters, 386 ships, 176 docked), B64-A Raider, Firestorm, Calypso (the largest).
const GRIFFIN = 63034
const RAIDER = 63035
const FIRESTORM = 63092
const CALYPSO = 62935

const renderer = (...parts) => path.join(root, 'src', 'renderer', ...parts)
const FILES = {
  page: renderer('pages', 'designed-tech.vue'),
  designed: renderer('utilities', 'designed-tech.js'),
  ships: renderer('components', 'designed-tech', 'ClassShips.vue'),
}
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')]))

const STUBS = {
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}
const PAGE_MODULES = {
  'components/navigation/section-style': 'export const sectionStyle = () => ({})',
  'components/research/status-style': 'export const statusStyle = () => ({})',
  'mixins/load-state': 'export default () => ({})',
}
const STORE = { getters: { 'capabilities/blockedBonuses': new Set(), 'capabilities/result': { gates: { bonuses: {}, components: {} }, reports: {} }, 'capabilities/report': () => null, config: { get: (_key, fallback) => fallback } }, state: {}, dispatch: async () => {} }

const memo = (make) => {
  let made = null

  return () => made || (made = make())
}

// ---- The page, the list and the utility, as shipped or with edits planted ------------------------------------------------
const textWith = (edits = []) => edits.reduce((text, edit) => ({ ...text, [edit.target]: patched(FILES[edit.target], text[edit.target], edit.from, edit.to) }), { ...ORIGINALS })

const worldOf = (texts = { ...ORIGINALS }) => ({
  texts,
  page: memo(() => loadPage('pages/designed-tech', { stubs: STUBS, modules: PAGE_MODULES, sources: { 'pages/designed-tech': texts.page, 'utilities/designed-tech': texts.designed } })),
  ships: memo(() => loadPage('components/designed-tech/ClassShips', { stubs: STUBS, sources: { 'components/designed-tech/ClassShips': texts.ships, 'utilities/designed-tech': texts.designed } })),
})

// ---- The saves, as in-memory copies --------------------------------------------------------------------------------------
const one = (database, sql) => database.query(sql).get()

// The ships of the plants, picked by SQL so that the picks hold on the fixture as it is.
const undockedGriffins = (database) => database.query(`select ShipID from FCT_Ship where GameID = ${FIXED.game} and RaceID = ${FIXED.race} and ShipClassID = ${GRIFFIN} and Destroyed = 0 and MothershipID = 0 order by ShipID limit 7`).all().map((row) => row.ShipID)
const alienShip = (database) => one(database, `select min(ShipID) as ShipID from FCT_Ship where GameID = ${FIXED.game} and RaceID <> ${FIXED.race} and Destroyed = 0`).ShipID
const calypsos = (database) => database.query(`select ShipID from FCT_Ship where GameID = ${FIXED.game} and RaceID = ${FIXED.race} and ShipClassID = ${CALYPSO} and Destroyed = 0 order by ShipID limit 2`).all().map((row) => row.ShipID)

const plantShips = (database) => {
  const [noNumber, seven, zero, first, second, other, alien] = undockedGriffins(database)
  const [mothership, otherMothership] = calypsos(database)
  const line = one(database, `select ShippingLineID from FCT_ShippingLines where GameID = ${FIXED.game} order by ShippingLineID limit 1`).ShippingLineID

  database.run(`update FCT_Ship set HullNumber = null where ShipID = ${noNumber}`)
  database.run(`update FCT_Ship set HullNumber = 7 where ShipID = ${seven}`)
  database.run(`update FCT_Ship set HullNumber = 0 where ShipID = ${zero}`)
  database.run(`update FCT_Ship set AssignedMSID = ${mothership} where ShipID in (${first}, ${second})`)
  database.run(`update FCT_Ship set AssignedMSID = ${otherMothership} where ShipID = ${other}`)
  database.run(`update FCT_Ship set AssignedMSID = ${alienShip(database)} where ShipID = ${alien}`)
  database.run(`update FCT_ShipClass set ClassHullNumbers = 0 where ShipClassID = ${RAIDER}`)
  database.run(`update FCT_Ship set ShippingLineID = ${line} where ShipID = (select min(ShipID) from FCT_Ship where ShipClassID = ${FIRESTORM} and Destroyed = 0)`)
}

const PLANTS = {
  played: null,
  ships: plantShips,
  raceOff: (database) => {
    plantShips(database)
    database.run(`update FCT_Race set chkUseHullNumbers = 0 where GameID = ${FIXED.game} and RaceID = ${FIXED.race}`)
  },
  raceUnknown: (database) => {
    plantShips(database)
    database.run(`update FCT_Race set chkUseHullNumbers = null where GameID = ${FIXED.game} and RaceID = ${FIXED.race}`)
  },
  noColumn: (database) => {
    plantShips(database)
    database.run('alter table FCT_Ship drop column AssignedMSID')
  },
}

const BYTES = new Map()
const COPIES = new Map()

const copyOf = (name) => {
  if (!COPIES.has(name)) {
    const save = name === 'played' ? PLAYED : FIXED

    if (!BYTES.has(save.file)) {
      BYTES.set(save.file, fs.readFileSync(path.join(root, save.file)))
    }

    const database = Database.deserialize(BYTES.get(save.file))

    if (PLANTS[name]) {
      PLANTS[name](database)
    }

    COPIES.set(name, { database, save })
  }

  return COPIES.get(name)
}

const closeCopies = () => {
  COPIES.forEach(({ database }) => database.close())
  COPIES.clear()
}

const adapterOf = (database) => ({ query: async (sql) => [database.query(sql).all()] })

// ---- What the save holds, in SQL written here ----------------------------------------------------------------------------
// The display name of the ship `s` (its class `c`, hull `h`, race `r`, shipping line `l`): plain for a shipping line's ship, a race setting other than 1 or a class numbering no hulls; numbered with two digits at least otherwise; null where it hangs on a setting or a number the save does not hold.
const nameSql = (s, c, h, r, l) => `case
  when ${l}.ShippingLineID is not null then ${h}.HullAbbr || ' ' || ${s}.ShipName
  when ${r}.chkUseHullNumbers is not null and ${r}.chkUseHullNumbers <> 1 then ${h}.HullAbbr || ' ' || ${s}.ShipName
  when ${c}.ClassHullNumbers is not null and ${c}.ClassHullNumbers = 0 then ${h}.HullAbbr || ' ' || ${s}.ShipName
  when ${r}.chkUseHullNumbers is null or ${c}.ClassHullNumbers is null or ${s}.HullNumber is null then null
  when ${s}.HullNumber >= 10 then ${h}.HullAbbr || '-' || ${s}.HullNumber || ' ' || ${s}.ShipName
  else ${h}.HullAbbr || '-0' || ${s}.HullNumber || ' ' || ${s}.ShipName end`

const joinsSql = (s, c, h, r, l) => `inner join FCT_ShipClass ${c} on ${c}.ShipClassID = ${s}.ShipClassID left join FCT_HullDescription ${h} on ${h}.HullDescriptionID = ${c}.HullDescriptionID left join FCT_Race ${r} on ${r}.RaceID = ${s}.RaceID and ${r}.GameID = ${s}.GameID left join FCT_ShippingLines ${l} on ${l}.ShippingLineID = ${s}.ShippingLineID and ${l}.GameID = ${s}.GameID`

// Every ship in service of the race: its class, stored hull number, display name, class size, whether docked, its assigned mothership among the race's ships with that ship's display name and fleet, and its fleet's system.
const shipTruth = (database, save) => database.query(`select s.ShipID, s.ShipClassID, s.HullNumber, ${nameSql('s', 'c', 'h', 'r', 'l')} as Name, c.Size, c.ClassName, h.HullAbbr, f.SystemID,
  exists (select 1 from FCT_Ship m where m.ShipID = s.MothershipID and m.GameID = s.GameID) as Docked,
  a.ShipID as AssignedID, ${nameSql('a', 'ac', 'ah', 'ar', 'al')} as AssignedName, af.FleetName as AssignedFleet
  from FCT_Ship s ${joinsSql('s', 'c', 'h', 'r', 'l')}
  left join FCT_Fleet f on f.FleetID = s.FleetID and f.GameID = s.GameID
  left join FCT_Ship a on a.ShipID = s.AssignedMSID and a.GameID = s.GameID and a.RaceID = s.RaceID
  left join FCT_ShipClass ac on ac.ShipClassID = a.ShipClassID left join FCT_HullDescription ah on ah.HullDescriptionID = ac.HullDescriptionID left join FCT_Race ar on ar.RaceID = a.RaceID and ar.GameID = a.GameID left join FCT_ShippingLines al on al.ShippingLineID = a.ShippingLineID and al.GameID = a.GameID
  left join FCT_Fleet af on af.FleetID = a.FleetID and af.GameID = a.GameID
  where s.GameID = ${save.game} and s.RaceID = ${save.race} and s.Destroyed = 0`).all()

// ---- The page and the list on a copy --------------------------------------------------------------------------------------
const mount = async (w, name, data = {}) => {
  const { database, save } = copyOf(name)

  return instantiate(await w.page(), { $store: STORE, database: adapterOf(database), GameID: save.game, RaceID: save.race, data: { loadErrors: {}, ...data } })
}

// The page's ship rows of each class in `classIds`, by ship id.
const rowsOf = async (vm, classIds) => {
  const rows = new Map()

  for (const id of classIds) {
    vm.selectedClassId = id
    await vm.runAsync('classShips')
    vm.classShipRows.forEach((row) => rows.set(row.ShipID, row))
  }

  return rows
}

const listOf = async (w, ships) => instantiate(await w.ships(), { $store: STORE, data: { ships } })

const slotOf = (w, list, slot, item) => {
  const table = treeOf(renderTree(w.texts.ships, list).tree).find((node) => node.tag === 'v-data-table')

  assert.ok(table, 'the list draws its table')

  return treeOf(table.data.scopedSlots[slot]({ item }))
}

const textOf = (nodes) => nodes.flatMap((node) => node.children).filter((child) => typeof child === 'string').join('')

const NAMED = ['played', 'ships', 'raceOff', 'raceUnknown']

// ---- The checks -----------------------------------------------------------------------------------------------------------
const CHECKS = []
const check = (name, description, run) => CHECKS.push({ name, description, run })

check('hull-names', 'every ship in service of every class of the race reads the name the SQL works out, the hull number column holds the stored number, and a number not stored is unavailable, never 0', async (w) => {
  for (const name of NAMED) {
    const { database, save } = copyOf(name)
    const truth = shipTruth(database, save)
    const vm = await mount(w, name)
    const rows = await rowsOf(vm, [...new Set(truth.map((ship) => ship.ShipClassID))])

    assert.equal(rows.size, truth.length, `${name}: the list holds every ship in service`)

    for (const ship of truth) {
      const row = rows.get(ship.ShipID)

      assert.ok(row, `${name}: ship ${ship.ShipID} is listed`)
      assert.equal(row.display.result.status === 'unavailable' ? null : row.display.text, ship.Name, `${name}: the name of ship ${ship.ShipID}`)
      assert.equal(row.hull.status === 'unavailable' ? null : row.hull.value, ship.HullNumber, `${name}: the hull number of ship ${ship.ShipID}`)
    }

    if (name === 'played') {
      assert.ok(truth.some((ship) => ship.Name && /-\d{2,} /.test(ship.Name)) && truth.some((ship) => ship.Name && !/-\d{2,} /.test(ship.Name)), 'the played save has numbered and plain names')
    } else if (name === 'ships') {
      assert.ok(truth.some((ship) => ship.HullNumber === null) && truth.some((ship) => ship.HullNumber === 0) && truth.some((ship) => ship.HullNumber === 7), 'the plants hold a missing number, 0 and 7')
    }
  }
})

check('hull-rendered', 'the ship list renders each ship\'s name and its hull number written with two digits, a dash with its mark for one not stored', async (w) => {
  const { database, save } = copyOf('ships')
  const truth = shipTruth(database, save).filter((ship) => ship.ShipClassID === GRIFFIN)
  const vm = await mount(w, 'ships')
  const rows = await rowsOf(vm, [GRIFFIN])
  const list = await listOf(w, [...rows.values()])
  const picks = [truth.find((ship) => ship.HullNumber === null), truth.find((ship) => ship.HullNumber === 7), truth.find((ship) => ship.HullNumber === 0), truth.find((ship) => ship.HullNumber >= 10)]

  for (const ship of picks) {
    const row = rows.get(ship.ShipID)
    const nameNodes = slotOf(w, list, 'item.name', row)
    const hullNodes = slotOf(w, list, 'item.hullNumber', row)
    const hullText = textOf(hullNodes.filter((node) => attrsOf(node)['data-hull-number'] !== undefined))
    const marked = hullNodes.some((node) => node.tag === 'provenance-mark')

    assert.equal(textOf(nameNodes.filter((node) => attrsOf(node)['data-ship-name'] !== undefined)), row.display.text, `ship ${ship.ShipID}: the name drawn`)
    assert.equal(/-\d/.test(row.display.text), ship.HullNumber !== null, `ship ${ship.ShipID}: a number shows in the name only where one is stored`)
    assert.equal(hullText, ship.HullNumber === null ? '—' : ship.HullNumber >= 10 ? String(ship.HullNumber) : `0${ship.HullNumber}`, `ship ${ship.ShipID}: the hull number drawn`)
    assert.equal(marked, ship.HullNumber === null, `ship ${ship.ShipID}: only a number not stored carries the unavailable mark`)
  }
})

// The mothership a ship must read, from SQL: { id, name, fleetName }, or false for none.
const expectedMothership = (ship) => (ship.AssignedID === null ? false : { id: ship.AssignedID, name: ship.AssignedName, fleetName: ship.AssignedFleet })

check('mothership-read', 'every ship in service reads the assigned mothership the SQL finds among the race\'s ships, by its display name and its fleet, none where it has none, and unknown, never none, on a save without the column; the column sorts by the mothership\'s name', async (w) => {
  for (const name of ['played', 'ships']) {
    const { database, save } = copyOf(name)
    const truth = shipTruth(database, save)
    const vm = await mount(w, name)
    const rows = await rowsOf(vm, [...new Set(truth.map((ship) => ship.ShipClassID))])

    for (const ship of truth) {
      const row = rows.get(ship.ShipID)

      assert.equal(row.Assigned.status === 'unavailable' ? 'unavailable' : 'read', 'read', `${name}: the mothership of ship ${ship.ShipID} is read`)
      assert.deepEqual(row.Assigned.value, expectedMothership(ship), `${name}: the mothership of ship ${ship.ShipID}`)
      assert.equal(row.mothership, ship.AssignedID === null ? '' : ship.AssignedName, `${name}: the sort key of ship ${ship.ShipID}`)
    }

    assert.ok(truth.some((ship) => ship.AssignedID !== null) && truth.some((ship) => ship.AssignedID === null), `${name}: the save has ships with and without a mothership`)

    if (name === 'ships') {
      const alien = database.query(`select count(*) as n from FCT_Ship s join FCT_Ship a on a.ShipID = s.AssignedMSID and a.GameID = s.GameID where s.GameID = ${save.game} and s.RaceID = ${save.race} and s.Destroyed = 0 and a.RaceID <> s.RaceID`).get().n
      const apart = truth.filter((ship) => ship.AssignedID !== null && ship.AssignedFleet !== database.query(`select f.FleetName from FCT_Ship s join FCT_Fleet f on f.FleetID = s.FleetID and f.GameID = s.GameID where s.ShipID = ${ship.ShipID}`).get().FleetName).length

      assert.ok(alien > 0 && apart > 0, 'the plants hold a ship assigned to another race\'s ship and one whose mothership is in another fleet')
    }
  }

  const { database, save } = copyOf('noColumn')
  const truth = shipTruth(copyOf('ships').database, save)
  const rows = await rowsOf(await mount(w, 'noColumn'), [GRIFFIN])
  const griffins = truth.filter((ship) => ship.ShipClassID === GRIFFIN)

  assert.ok(!database.query('select name from pragma_table_info(\'FCT_Ship\')').all().some((column) => column.name === 'AssignedMSID'), 'the copy lacks the column')
  assert.equal(rows.size, griffins.length, 'without the column the list holds every ship')
  assert.deepEqual([...rows.values()].map((row) => [row.ShipID, row.Assigned.status]), [...rows.values()].map((row) => [row.ShipID, 'unavailable']), 'without the column each mothership is unknown, never none')
})

check('mothership-rendered', 'the list has no selection ticks and no selection line, has a sortable Assigned mothership column, and draws the mothership\'s name with its fleet below, a dash for none, and a marked unknown on a save without the column', async (w) => {
  const { database, save } = copyOf('ships')
  const truth = shipTruth(database, save).filter((ship) => ship.ShipClassID === GRIFFIN)
  const rows = await rowsOf(await mount(w, 'ships'), [GRIFFIN])
  const list = await listOf(w, [...rows.values()])
  const tree = treeOf(renderTree(w.texts.ships, list).tree)
  const table = tree.find((node) => node.tag === 'v-data-table')
  const header = list.headers.find((entry) => entry.value === 'mothership')

  assert.ok(table && attrsOf(table)['show-select'] === undefined && attrsOf(table).value === undefined, 'the table has no selection ticks')
  assert.ok(!tree.some((node) => Object.keys(attrsOf(node)).some((key) => key.startsWith('data-ship-selection') || key.startsWith('data-selection-'))), 'the list draws no selection line')
  assert.ok(header && header.sortable !== false && list.headers.indexOf(header) === list.headers.length - 1, 'the mothership column is the last and sortable')

  const cell = (row) => {
    const nodes = slotOf(w, list, 'item.mothership', row)
    const shown = nodes.find((node) => attrsOf(node)['data-mothership'] !== undefined)

    return { name: textOf(shown ? [shown] : []), id: shown ? attrsOf(shown)['data-mothership-id'] : undefined, fleet: textOf(nodes.filter((node) => attrsOf(node)['data-mothership-fleet'] !== undefined)), marked: nodes.some((node) => node.tag === 'provenance-mark') }
  }
  const assigned = truth.filter((ship) => ship.AssignedID !== null)
  const none = truth.find((ship) => ship.AssignedID === null)

  for (const ship of assigned) {
    assert.deepEqual(cell(rows.get(ship.ShipID)), { name: ship.AssignedName, id: ship.AssignedID, fleet: ship.AssignedFleet, marked: false }, `ship ${ship.ShipID}: the mothership and its fleet drawn`)
  }

  const dash = cell(rows.get(none.ShipID))

  assert.deepEqual(dash, { name: '—', id: undefined, fleet: '', marked: false }, `ship ${none.ShipID}: a dash for none`)

  const unknownRows = await rowsOf(await mount(w, 'noColumn'), [GRIFFIN])
  const unknownList = await listOf(w, [...unknownRows.values()])
  const nodes = slotOf(w, unknownList, 'item.mothership', unknownRows.get(none.ShipID))
  const unknownText = textOf(nodes.filter((node) => attrsOf(node)['data-mothership'] !== undefined))

  assert.ok(nodes.some((node) => node.tag === 'provenance-mark') && unknownText !== '' && unknownText !== dash.name && !nodes.some((node) => attrsOf(node)['data-mothership-fleet'] !== undefined), 'without the column the cell is marked unknown, not a dash')

  const vm = await mount(w, 'ships')

  await rowsOf(vm, [GRIFFIN])

  const page = treeOf(renderTree(w.texts.page, vm, { ready: true, categoryModel: vm.activeCategoryId, classModel: vm.selectedClassId, selected: [], activeClass: { ShipClassID: GRIFFIN, label: 'Griffin', Ships: 0 }, classReady: true }).tree).find((node) => node.tag === 'class-ships')

  assert.ok(page && attrsOf(page).ships.length === truth.length && attrsOf(page).ships.every((row, index) => row.ShipID === vm.classShipRows[index].ShipID), 'the panel binds the class\'s ship rows to the list')
})

check('map-link', 'each ship\'s map link opens the Galaxy Map on the system of its fleet, and the list binds it to the ship\'s row', async (w) => {
  for (const name of ['played', 'ships']) {
    const { database, save } = copyOf(name)
    const truth = shipTruth(database, save)
    const vm = await mount(w, name)
    const rows = await rowsOf(vm, [...new Set(truth.map((ship) => ship.ShipClassID))])

    for (const ship of truth) {
      const link = rows.get(ship.ShipID).mapLink

      assert.deepEqual(link ? { path: link.path, system: link.query.system } : null, ship.SystemID > 0 ? { path: '/map', system: String(ship.SystemID) } : null, `${name}: the map link of ship ${ship.ShipID}`)
    }

    const listed = [...rows.values()]
    // A row whose system is not the first row's, so a list that bound another row's link shows.
    const row = listed.find((entry) => entry.mapLink && listed[0].mapLink && entry.mapLink.query.system !== listed[0].mapLink.query.system)
    const nodes = slotOf(w, await listOf(w, [...rows.values()]), 'item.SystemName', row)
    const link = nodes.find((node) => attrsOf(node)['data-centre-map'] !== undefined)

    assert.ok(link && attrsOf(link).to === row.mapLink && attrsOf(link)['data-ship-id'] === row.ShipID, `${name}: the row binds its own map link`)
  }
})

// ---- The planted faults --------------------------------------------------------------------------------------------------
/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  { name: 'a hull number is written with one digit', target: 'designed', from: 'return number >= 10 ? String(number) : `0${number}`', to: 'return String(number)', fails: ['hull-names', 'hull-rendered'] },
  { name: 'a missing hull number is read as 0', target: 'designed', from: 'export const hullNumberText = (value) => {\n  if (!isKnownNumber(value)) {\n    return null', to: 'export const hullNumberText = (value) => {\n  if (!isKnownNumber(value)) {\n    return \'00\'', fails: ['hull-rendered'] },
  { name: 'a shipping line\'s ship is numbered', target: 'designed', from: '  if (ShippingLine) {\n    return false', to: '  if (false) {\n    return false', fails: ['hull-names'] },
  { name: 'the class setting is ignored', target: 'designed', from: '} else if (isKnownNumber(ClassHullNumbers) && Number(ClassHullNumbers) === 0) {', to: '} else if (false) {', fails: ['hull-names'] },
  { name: 'the race setting is ignored', target: 'designed', from: '} else if (isKnownNumber(UseHullNumbers) && Number(UseHullNumbers) !== 1) {', to: '} else if (false) {', fails: ['hull-names'] },
  { name: 'an unknown race setting is read as on', target: 'designed', from: 'return isKnownNumber(UseHullNumbers) && isKnownNumber(ClassHullNumbers) ? true : null', to: 'return true', fails: ['hull-names'] },
  { name: 'the hull column drops its mark', target: 'ships', from: '<provenance-mark v-if="item.hull.status === \'unavailable\'" :result="item.hull" />', to: '', fails: ['hull-rendered'] },
  { name: 'the mothership is read from the docking link', target: 'page', from: 'left join FCT_Ship as Assigned on Assigned.ShipID = ${assigned}', to: 'left join FCT_Ship as Assigned on Assigned.ShipID = FCT_Ship.MothershipID', fails: ['mothership-read'] },
  { name: 'another race\'s ship is taken for a mothership', target: 'page', from: ' and Assigned.RaceID = FCT_Ship.RaceID', to: '', fails: ['mothership-read'] },
  { name: 'a save without the column reads as no mothership', target: 'designed', from: '  if (!row.AssignedStored) {', to: '  if (false) {', fails: ['mothership-read', 'mothership-rendered'] },
  { name: 'the mothership is named without its hull', target: 'designed', from: 'value: row.AssignedID == null ? false : { id: row.AssignedID, name: shipDisplayName({ HullAbbr: row.AssignedHullAbbr, ShipName: row.AssignedName, HullNumber: row.AssignedHullNumber, UseHullNumbers: row.AssignedUseHullNumbers, ClassHullNumbers: row.AssignedClassHullNumbers, ShippingLine: row.AssignedShippingLine }).text', to: 'value: row.AssignedID == null ? false : { id: row.AssignedID, name: row.AssignedName', fails: ['mothership-read', 'mothership-rendered'] },
  { name: 'the fleet named is the ship\'s own', target: 'designed', from: 'fleetName: row.AssignedFleetName == null ? UNKNOWN_TEXT : row.AssignedFleetName }', to: 'fleetName: row.FleetName }', fails: ['mothership-read', 'mothership-rendered'] },
  { name: 'the column sorts by nothing', target: 'page', from: 'mothership: ship.Assigned.value ? ship.Assigned.value.name : \'\'', to: 'mothership: \'\'', fails: ['mothership-read'] },
  { name: 'the column never draws the fleet', target: 'ships', from: '{{ item.Assigned.value.fleetName }}', to: '', fails: ['mothership-rendered'] },
  { name: 'an unknown mothership drops its mark', target: 'ships', from: 'unknown</span><provenance-mark :result="item.Assigned" />', to: 'unknown</span>', fails: ['mothership-rendered'] },
  { name: 'the selection ticks are back', target: 'ships', from: 'item-key="ShipID" dense', to: 'item-key="ShipID" show-select dense', fails: ['mothership-rendered'] },
  { name: 'the map opens on the fleet id', target: 'page', from: 'mapLink: ship.SystemID > 0 ? linkTo.map(ship.SystemID) : null', to: 'mapLink: ship.SystemID > 0 ? linkTo.map(ship.FleetID) : null', fails: ['map-link'] },
  { name: 'the row binds the first ship\'s link', target: 'ships', from: '<page-link v-if="item.mapLink" :to="item.mapLink"', to: '<page-link v-if="item.mapLink" :to="ships[0].mapLink"', fails: ['map-link'] },
]
/* eslint-enable no-template-curly-in-string */

// ---- Run ------------------------------------------------------------------------------------------------------------------
const run = async (checks, world) => {
  const failures = []

  for (const { name, run: body } of checks) {
    try {
      await body(world)
    } catch (error) {
      failures.push({ name, error })
    }
  }

  return failures
}

const describeFailure = ({ name, error }) => `${name}: ${(error && error.message ? error.message : String(error)).split('\n').slice(0, 6).join('\n  ')}`

const main = async () => {
  for (const save of [PLAYED, FIXED]) {
    if (!fs.existsSync(path.join(root, save.file))) {
      console.log(`UNSUPPORTED  the save ${save.file} is not there`)

      return true
    }
  }

  const focus = process.argv.includes('--fault') ? process.argv[process.argv.indexOf('--fault') + 1] : null
  let passed = 0
  let total = 0

  if (focus === null) {
    const failures = await run(CHECKS, worldOf())

    total += CHECKS.length
    passed += CHECKS.length - failures.length
    CHECKS.filter((one) => !failures.some((failure) => failure.name === one.name)).forEach((one) => console.log(`PASS  ${one.name}`))
    failures.forEach((failure) => console.log(`FAIL  ${describeFailure(failure)}`))
  }

  if (mutating()) {
    FAULTS.forEach(({ name, fails }) => fails.forEach((id) => assert.ok(CHECKS.some((entry) => entry.name === id), `${name}: no check named ${id}`)))

    for (const fault of FAULTS.filter((entry) => focus === null || entry.name.includes(focus))) {
      const texts = textWith()

      texts[fault.target] = plantedPatch(FILES[fault.target], texts[fault.target], fault.from, fault.to)

      const world = worldOf(texts)
      const missed = []

      for (const id of fault.fails) {
        const [failed] = await run(CHECKS.filter((entry) => entry.name === id), world)

        if (!failed || kindOf(failed.error) !== 'assertion' || isSubjectThrow(failed.error)) {
          missed.push(id)
        }
      }

      total += 1
      passed += missed.length ? 0 : 1
      console.log(`${missed.length ? 'FAIL' : 'PASS'}  fault caught: ${fault.name}${missed.length ? ` (still passes ${missed.join(', ')})` : ''}`)
    }
  }

  console.log(`${passed} of ${total} checks passed`)

  return passed === total
}

main()
  .then((green) => {
    closeCopies()
    process.exit(green ? 0 : 1)
  })
  .catch((error) => {
    console.error(error)
    closeCopies()
    process.exit(2)
  })
