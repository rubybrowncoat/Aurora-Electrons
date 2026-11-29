/*
  Checks the marks the Designed page gives a component (src/renderer/pages/designed-tech.vue, src/renderer/utilities/designed-tech.js, src/renderer/components/designed-tech/DesignMarks.vue and ClassComponents.vue): the race's obsolete flag (AE-307-05), the prototype kind (AE-307-15) and the Crew Quarters warning of a class whose crew design factor is above the racial one (AE-307-18), in the designs table, in the classes of an expanded design and in the class panel.

  Run: bun scripts/check-designed-tech-marks.js [--no-mutations] [--fault <part of a fault's name>]

  Saves, copied into memory (no file is written):
  - saves/AuroraDB-320-marchioness-borked.db, game 163, race 909, as played: obsolete components on classes, research prototypes on classes and unused prototypes, class components the race holds no tech row for, and classes on both sides of the race's crew design factor 0.7;
  - the fixture save with planted rows (owner decision Q7): on the class Jacques (factor 1.0 against the race's 0.1) Crew Quarters made prototype, obsolete, unresearched, ordinary and of unstored prototype kind, and components of prototype kinds 2 and 3 and of an unstored obsolete flag; the ordinary Crew Quarters again on a class at the racial factor; a Crew Quarter Design tech whose id is the highest and whose cost is the lowest; a race that holds no such tech.
  Expected values come from SQL written here: the mark flags of each class component and design, the racial factor as the AdditionalInfo of the race's tech of type 285 with the highest DevelopCost.

  Checks (each named after the bullet it holds):
  - obsolete-table: each design row of the race carries the obsolete mark exactly when its FCT_RaceTech.Obsolete is set, and the page binds the marks to the row's name cell;
  - obsolete-class: each component of each class carries the obsolete mark exactly when the race's flag is set, a flag not stored is a mark of its own, and the panel binds the class's tree;
  - prototype-table: each design row carries the prototype mark of its stored kind (1, 2, 3) and an ordinary one (0) none;
  - prototype-class: each class component carries the mark of its kind and its line reads `{count}x {name}` with the kind's suffix;
  - crew-class: a Crew Quarters component is marked exactly where the race holds it, it is no prototype, not obsolete and the class's factor is above the racial factor; unknown where a flag or the racial tech is not stored;
  - crew-usage: the classes listed under an expanded Crew Quarters design carry the same warning;
  - rendered-marks: each mark renders under its key with an icon and a name, so none rests on colour alone, and the class tree renders each component under its id with its marks bound.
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
// The fixture class Jacques (crew design factor 1.0 against the race's 0.1), whose Crew Quarters the plants vary.
const ABOVE_CLASS = 63059
const CREW_QUARTERS = 2
const CREW_TECH = 285

const renderer = (...parts) => path.join(root, 'src', 'renderer', ...parts)
const FILES = {
  page: renderer('pages', 'designed-tech.vue'),
  designed: renderer('utilities', 'designed-tech.js'),
  marks: renderer('components', 'designed-tech', 'DesignMarks.vue'),
  tree: renderer('components', 'designed-tech', 'ClassComponents.vue'),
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
const INPUTS = ['categories', 'components', 'missiles', 'species', 'classUsage', 'formulaVersion', 'shipClasses', 'crewDesignTechs', 'classLines']
const LOADED = Object.fromEntries(INPUTS.map((key) => [key, null]))

const memo = (make) => {
  let made = null

  return () => made || (made = make())
}

// ---- The page, its components and the utility, as shipped or with edits planted ----------------------------------------
const textWith = (edits = []) => edits.reduce((text, edit) => ({ ...text, [edit.target]: patched(FILES[edit.target], text[edit.target], edit.from, edit.to) }), { ...ORIGINALS })

const worldOf = (texts = { ...ORIGINALS }) => ({
  texts,
  page: memo(() => loadPage('pages/designed-tech', { stubs: STUBS, modules: PAGE_MODULES, sources: { 'pages/designed-tech': texts.page, 'utilities/designed-tech': texts.designed } })),
  marks: memo(() => loadPage('components/designed-tech/DesignMarks', { stubs: STUBS, sources: { 'components/designed-tech/DesignMarks': texts.marks, 'utilities/designed-tech': texts.designed } })),
})

// ---- The saves, as in-memory copies --------------------------------------------------------------------------------------
const literal = (value) => (value === null ? 'null' : typeof value === 'string' ? `'${value.replace(/'/g, '\'\'')}'` : String(value))

// A copy of the row of `table` where `where` holds, every column kept but those of `over`.
const cloneRow = (database, table, where, over) => {
  const names = database.query(`select name from pragma_table_info('${table}')`).all().map((row) => row.name)
  const select = names.map((name) => (Object.prototype.hasOwnProperty.call(over, name) ? literal(over[name]) : `"${name}"`)).join(', ')

  database.run(`insert into ${table} (${names.map((name) => `"${name}"`).join(', ')}) select ${select} from ${table} where ${where} limit 1`)
}

const ID = { proto: 9100001, obsolete: 9100002, unresearched: 9100003, ordinary: 9100004, unstored: 9100005, future: 9100006, research: 9100007, flagless: 9100008, tech: 9100100 }

// A design copied from `from` under `id`, with its tech system and the race's tech row (unless `researched` is false), mounted once on `classId`.
const plantDesign = (database, { id, from, classId, over = {}, obsolete = 0, researched = true }) => {
  cloneRow(database, 'FCT_ShipDesignComponents', `SDComponentID = ${from}`, { SDComponentID: id, Name: `Planted ${id}`, ...over })
  cloneRow(database, 'FCT_TechSystem', `TechSystemID = ${from}`, { TechSystemID: id, Name: `Planted ${id}` })

  if (researched) {
    database.run(`insert into FCT_RaceTech (GameID, TechID, RaceID, Obsolete) values (${FIXED.game}, ${id}, ${FIXED.race}, ${literal(obsolete)})`)
  }

  cloneRow(database, 'FCT_ClassComponent', `ClassID = ${classId}`, { ClassID: classId, ComponentID: id, NumComponent: 2 })
}

const crewDesignOf = (database, classId) => database.query(`select FCT_ClassComponent.ComponentID from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = ${classId} and FCT_ShipDesignComponents.ComponentTypeID = ${CREW_QUARTERS} order by FCT_ClassComponent.ComponentID limit 1`).get().ComponentID

const otherDesignOf = (database, classId) => database.query(`select FCT_ClassComponent.ComponentID from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = ${classId} and FCT_ShipDesignComponents.ComponentTypeID <> ${CREW_QUARTERS} order by FCT_ClassComponent.ComponentID limit 1`).get().ComponentID

// A class of the race at the racial factor (0.1 in the fixture) that mounts Crew Quarters.
const atFactorClass = (database) => database.query(`select FCT_ShipClass.ShipClassID from FCT_ShipClass where GameID = ${FIXED.game} and RaceID = ${FIXED.race} and CrewDesignEfficiency = 0.1 and exists (select 1 from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = FCT_ShipClass.ShipClassID and FCT_ShipDesignComponents.ComponentTypeID = ${CREW_QUARTERS}) order by ShipClassID limit 1`).get().ShipClassID

const PLANTS = {
  played: null,
  // The Crew Quarters of one class above the racial factor, in every state the test reads, and the other marks beside them.
  variants: (database) => {
    const crew = crewDesignOf(database, ABOVE_CLASS)
    const other = otherDesignOf(database, ABOVE_CLASS)

    plantDesign(database, { id: ID.proto, from: crew, classId: ABOVE_CLASS, over: { Prototype: 1 } })
    plantDesign(database, { id: ID.obsolete, from: crew, classId: ABOVE_CLASS, over: { Prototype: 0 }, obsolete: 1 })
    plantDesign(database, { id: ID.unresearched, from: crew, classId: ABOVE_CLASS, over: { Prototype: 0 }, researched: false })
    plantDesign(database, { id: ID.ordinary, from: crew, classId: ABOVE_CLASS, over: { Prototype: 0 } })
    plantDesign(database, { id: ID.unstored, from: crew, classId: ABOVE_CLASS, over: { Prototype: null } })
    plantDesign(database, { id: ID.future, from: other, classId: ABOVE_CLASS, over: { Prototype: 2 } })
    plantDesign(database, { id: ID.research, from: other, classId: ABOVE_CLASS, over: { Prototype: 3 } })
    plantDesign(database, { id: ID.flagless, from: other, classId: ABOVE_CLASS, over: { Prototype: 0 }, obsolete: null })
    cloneRow(database, 'FCT_ClassComponent', `ClassID = ${ABOVE_CLASS} and ComponentID = ${ID.ordinary}`, { ClassID: atFactorClass(database) })
  },
  // A Crew Quarter Design tech the race holds with the highest id and the lowest cost: the cost ranks it last.
  techOrder: (database) => {
    cloneRow(database, 'FCT_TechSystem', 'TechSystemID = 110', { TechSystemID: ID.tech, DevelopCost: 1, AdditionalInfo: 0.05 })
    database.run(`insert into FCT_RaceTech (GameID, TechID, RaceID, Obsolete) values (${FIXED.game}, ${ID.tech}, ${FIXED.race}, 0)`)
  },
  // The race holds no Crew Quarter Design tech.
  noTech: (database) => {
    database.run(`delete from FCT_RaceTech where GameID = ${FIXED.game} and RaceID = ${FIXED.race} and TechID in (select TechSystemID from FCT_TechSystem where TechTypeID = ${CREW_TECH})`)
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
const racialFactorSql = (save) => `(select FCT_TechSystem.AdditionalInfo from FCT_RaceTech inner join FCT_TechSystem on FCT_TechSystem.TechSystemID = FCT_RaceTech.TechID where FCT_RaceTech.GameID = ${save.game} and FCT_RaceTech.RaceID = ${save.race} and FCT_TechSystem.TechTypeID = ${CREW_TECH} order by FCT_TechSystem.DevelopCost desc, FCT_TechSystem.TechSystemID asc limit 1)`

// Per class component of the race: whether the race holds the design (researched), its prototype kind, the race's obsolete flag (null where not stored or not held), the Crew Quarters warning (1, 0, or null where an input is not stored), the summary group and the line's name.
const classTruth = (database, save) => database.query(`select FCT_ShipClass.ShipClassID as ClassID, FCT_ClassComponent.ComponentID as ComponentID, round(FCT_ClassComponent.NumComponent, 1) as Num, FCT_ShipDesignComponents.Name as Name, FCT_ShipDesignComponents.ComponentTypeID as TypeID, DIM_ClassSummaryType.Description as GroupName,
  (FCT_RaceTech.TechID is not null) as Researched, FCT_ShipDesignComponents.Prototype as Prototype, case when FCT_RaceTech.TechID is null then null else FCT_RaceTech.Obsolete end as Obsolete,
  case when coalesce(FCT_ShipDesignComponents.ComponentTypeID, -1) <> ${CREW_QUARTERS} or FCT_RaceTech.TechID is null then 0
    when FCT_ShipDesignComponents.Prototype is null then null
    when FCT_ShipDesignComponents.Prototype <> 0 then 0
    when FCT_RaceTech.Obsolete is null then null
    when FCT_RaceTech.Obsolete <> 0 then 0
    when FCT_ShipClass.CrewDesignEfficiency is null or ${racialFactorSql(save)} is null then null
    when FCT_ShipClass.CrewDesignEfficiency > ${racialFactorSql(save)} then 1 else 0 end as Crew
  from FCT_ClassComponent inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_ClassComponent.ClassID
  left join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID
  left join DIM_ComponentType on DIM_ComponentType.ComponentTypeID = FCT_ShipDesignComponents.ComponentTypeID
  left join DIM_ClassSummaryType on DIM_ClassSummaryType.ClassSummaryTypeID = DIM_ComponentType.ClassSummaryTypeID
  left join FCT_RaceTech on FCT_RaceTech.TechID = FCT_ClassComponent.ComponentID and FCT_RaceTech.GameID = FCT_ShipClass.GameID and FCT_RaceTech.RaceID = FCT_ShipClass.RaceID
  where FCT_ShipClass.GameID = ${save.game} and FCT_ShipClass.RaceID = ${save.race}`).all()

// Per design row of the race: its stored prototype kind and obsolete flag.
const designTruth = (database, save) => new Map(database.query(`select FCT_RaceTech.TechID as id, FCT_RaceTech.Obsolete as Obsolete, FCT_ShipDesignComponents.Prototype as Prototype from FCT_RaceTech inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_RaceTech.TechID where FCT_RaceTech.GameID = ${save.game} and FCT_RaceTech.RaceID = ${save.race}`).all().map((row) => [row.id, row]))

// The marks a row should carry, from the flags above, in the order the page gives them.
const expectedKeys = ({ Researched = 1, Prototype, Obsolete, Crew = 0 }) => [
  ...(Researched ? [] : ['unresearched']),
  ...(Prototype === null ? ['prototype?'] : Prototype ? [`prototype${Prototype}`] : []),
  ...(Researched && Obsolete === null ? ['obsolete?'] : Obsolete ? ['obsolete'] : []),
  ...(Crew === null ? ['crewQuarters?'] : Crew ? ['crewQuarters'] : []),
]

const keysOf = (marks) => marks.map((mark) => `${mark.key}${mark.unknown ? '?' : mark.kind || ''}`)

const SUFFIX = { 1: ' (P)', 2: ' (FP)', 3: ' (RP)' }

// ---- The page on a copy ---------------------------------------------------------------------------------------------------
const mount = async (w, name, data = {}) => {
  const { database, save } = copyOf(name)

  return instantiate(await w.page(), { $store: STORE, database: adapterOf(database), GameID: save.game, RaceID: save.race, data: { loadErrors: { ...LOADED }, ...data } })
}

// The class panel's lines of every class of the race, as the page reads and groups them: `{ classId: { componentId: line } }` and the groups per class.
const panelOf = async (vm, classIds) => {
  await vm.runAsync('shipClasses')
  await vm.runAsync('crewDesignTechs')

  const lines = {}
  const groups = {}

  for (const id of classIds) {
    vm.selectedClassId = id
    await vm.runAsync('classLines')
    groups[id] = vm.classTree
    lines[id] = Object.fromEntries(groups[id].flatMap((group) => group.lines.map((line) => [line.id, { ...line, group: group.name }])))
  }

  return { lines, groups }
}

const classesOf = (truth) => [...new Set(truth.map((row) => row.ClassID))]

// Every class line of a copy against the truth, for the keys `pick` keeps.
const compareLines = async (w, name, pick) => {
  const { database, save } = copyOf(name)
  const truth = classTruth(database, save)
  const vm = await mount(w, name)
  const { lines } = await panelOf(vm, classesOf(truth))

  for (const row of truth) {
    const line = lines[row.ClassID] && lines[row.ClassID][row.ComponentID]

    assert.ok(line, `${name}: class ${row.ClassID} lists component ${row.ComponentID}`)
    assert.deepEqual(pick(keysOf(line.marks)), pick(expectedKeys(row)), `${name}: the marks of component ${row.ComponentID} on class ${row.ClassID}`)
  }

  return { truth, lines, vm }
}

const only = (prefix) => (keys) => keys.filter((key) => key.startsWith(prefix))

// The design rows of the race as the page reads them, with the marks of each.
const tableOf = async (w, name) => {
  const vm = await mount(w, name)

  await vm.runAsync('components')

  return { vm, rows: vm.components.map((row) => ({ row, keys: keysOf(vm.designMarksOf(row)) })) }
}

// The page's render with its reads in. The get-and-set computed values the loader cannot evaluate are given as the page holds them: the category and class pickers' values and no compare picks.
const pageRender = (w, vm) => renderTree(w.texts.page, vm, { ready: true, categoryModel: vm.activeCategoryId, classModel: vm.selectedClassId, selected: [] })

const slotNodes = (tree, slot, scope) => {
  const table = treeOf(tree).find((node) => node.tag === 'v-data-table' && node.data.staticClass && node.data.staticClass.includes('components-table'))

  assert.ok(table, 'the page draws the designs table')

  return treeOf(table.data.scopedSlots[slot](scope))
}

// ---- The checks -----------------------------------------------------------------------------------------------------------
const CHECKS = []
const check = (name, description, run) => CHECKS.push({ name, description, run })

check('obsolete-table', 'each design row of the race carries the obsolete mark exactly when its FCT_RaceTech.Obsolete is set, and the page binds the marks to the row\'s name cell', async (w) => {
  const { database, save } = copyOf('played')
  const truth = designTruth(database, save)
  const { vm, rows } = await tableOf(w, 'played')
  const obsolete = rows.filter(({ keys }) => keys.includes('obsolete'))

  assert.ok(rows.length > 100 && obsolete.length >= 13, `the played save holds the race's designs and obsolete ones (${rows.length}, ${obsolete.length})`)

  for (const { row, keys } of rows) {
    assert.equal(keys.includes('obsolete'), truth.get(row.SDComponentID).Obsolete === 1, `design ${row.SDComponentID}: the obsolete mark`)
  }

  const tree = pageRender(w, vm).tree

  for (const { row } of [obsolete[0], rows.find(({ keys }) => !keys.length)]) {
    const marks = slotNodes(tree, 'item.Name', { item: row }).find((node) => node.tag === 'design-marks')

    assert.deepEqual(marks ? keysOf(attrsOf(marks).marks) : [], expectedKeys(truth.get(row.SDComponentID)), `design ${row.SDComponentID}: the name cell binds its marks`)
  }
})

check('obsolete-class', 'each component of each class carries the obsolete mark exactly when the race\'s flag is set, a flag not stored is a mark of its own, and the panel binds the class\'s tree', async (w) => {
  const { truth } = await compareLines(w, 'played', only('obsolete'))

  assert.ok(truth.filter((row) => row.Obsolete === 1).length >= 13, 'the played save mounts obsolete components')
  await compareLines(w, 'variants', only('obsolete'))

  const vm = await mount(w, 'variants', { selectedClassId: ABOVE_CLASS })

  await panelOf(vm, [ABOVE_CLASS])

  const node = treeOf(pageRender(w, vm).tree).find((entry) => entry.tag === 'class-components')

  assert.ok(node, 'the class panel draws the class\'s components')
  assert.deepEqual(attrsOf(node).groups, vm.classTree, 'the panel binds the class tree')
  assert.ok(attrsOf(node).groups.some((group) => group.lines.some((line) => line.id === ID.flagless && keysOf(line.marks).includes('obsolete?'))), 'a flag not stored is marked as such in the bound tree')
})

check('prototype-table', 'each design row carries the prototype mark of its stored kind and an ordinary one none', async (w) => {
  for (const name of ['played', 'variants']) {
    const { database, save } = copyOf(name)
    const truth = designTruth(database, save)
    const { rows } = await tableOf(w, name)

    assert.ok(rows.some(({ keys }) => keys.some((key) => key.startsWith('prototype'))), `${name}: prototypes are listed`)

    for (const { row, keys } of rows) {
      assert.deepEqual(only('prototype')(keys), only('prototype')(expectedKeys(truth.get(row.SDComponentID))), `${name}: design ${row.SDComponentID}: the prototype mark`)
    }
  }
})

check('prototype-class', 'each class component carries the mark of its prototype kind and its line reads its count and name with the kind\'s suffix', async (w) => {
  for (const name of ['played', 'variants']) {
    const { truth, lines } = await compareLines(w, name, only('prototype'))

    for (const row of truth) {
      const line = lines[row.ClassID][row.ComponentID]

      assert.equal(line.text, `${row.Num}x ${row.Name}${SUFFIX[row.Prototype] || ''}`, `${name}: the line of component ${row.ComponentID} on class ${row.ClassID}`)
      assert.equal(line.group, row.GroupName, `${name}: the group of component ${row.ComponentID}`)
    }
  }

  const kinds = classTruth(copyOf('variants').database, FIXED).filter((row) => row.ClassID === ABOVE_CLASS).map((row) => row.Prototype)

  assert.ok([null, 0, 1, 2, 3].every((kind) => kinds.includes(kind)), 'the planted class holds every kind')
})

check('crew-class', 'a Crew Quarters component is marked exactly where the race holds it, it is no prototype, not obsolete and the class\'s factor is above the racial factor, and unknown where a flag or the racial tech is not stored', async (w) => {
  for (const name of ['played', 'variants', 'techOrder', 'noTech']) {
    const { truth } = await compareLines(w, name, only('crew'))

    if (name === 'played') {
      const crew = truth.filter((row) => row.Crew !== 0 || row.Researched)

      assert.ok(crew.some((row) => row.Crew === 1) && truth.some((row) => row.Crew === 0 && row.Name && row.Name.startsWith('Crew Quarters')), 'the played save has crew quarters on both sides')
    } else if (name === 'variants') {
      const planted = Object.fromEntries(truth.filter((row) => row.ClassID === ABOVE_CLASS).map((row) => [row.ComponentID, row.Crew]))

      assert.deepEqual([planted[ID.proto], planted[ID.obsolete], planted[ID.unresearched], planted[ID.ordinary], planted[ID.unstored]], [0, 0, 0, 1, null], 'the planted Crew Quarters cover every state')
    } else if (name === 'noTech') {
      assert.ok(truth.some((row) => row.Crew === null), 'without the tech the test is unknown')
    }
  }
})

check('crew-usage', 'the classes listed under an expanded Crew Quarters design carry the warning exactly as their class tree does', async (w) => {
  for (const name of ['played', 'variants']) {
    const { database, save } = copyOf(name)
    const all = classTruth(database, save).filter((row) => row.Researched && row.TypeID === CREW_QUARTERS)
    const vm = await mount(w, name)

    await vm.runAsync('components')
    await vm.runAsync('classUsage')
    await vm.runAsync('crewDesignTechs')

    const designs = new Map(vm.components.map((row) => [row.SDComponentID, row]))
    // An expanded design is a row of the table: a class component whose design the table does not list has no expansion.
    const truth = all.filter((row) => designs.has(row.ComponentID))

    assert.ok(truth.length > all.length / 2, `${name}: the table lists the Crew Quarters the classes mount`)
    const usage = vm.usageById.byComponent
    let marked = 0

    for (const row of truth) {
      const item = designs.get(row.ComponentID)
      const shipClass = usage.get(row.ComponentID) && usage.get(row.ComponentID).get(row.ClassID)

      assert.ok(item && shipClass, `${name}: design ${row.ComponentID} lists class ${row.ClassID}`)

      const keys = keysOf(vm.crewMarksOf(item, shipClass))

      marked += keys.includes('crewQuarters') ? 1 : 0
      assert.deepEqual(keys, only('crew')(expectedKeys(row)), `${name}: the warning of design ${row.ComponentID} on class ${row.ClassID}`)
    }

    assert.ok(marked > 0, `${name}: a listed class carries the warning`)

    const row = truth.find((entry) => entry.Crew === 1)
    const expanded = slotNodes(pageRender(w, vm).tree, 'expanded-item', { headers: [], item: { ...vm.categoryRows[0], ...designs.get(row.ComponentID), classes: [usage.get(row.ComponentID).get(row.ClassID)], classCount: 1, usageGaps: [] } })
    const node = expanded.find((entry) => entry.tag === 'design-marks' && attrsOf(entry)['data-class-id'] === row.ClassID)

    assert.deepEqual(node ? keysOf(attrsOf(node).marks) : [], ['crewQuarters'], `${name}: the expanded design binds the warning to class ${row.ClassID}`)
  }
})

check('rendered-marks', 'each mark renders under its key with an icon and a name, and the class tree renders each component under its id with its marks bound', async (w) => {
  const marks = [{ key: 'unresearched' }, { key: 'prototype', kind: 1 }, { key: 'prototype', kind: 2 }, { key: 'prototype', kind: 3 }, { key: 'obsolete' }, { key: 'crewQuarters', classFactor: 1, raceFactor: 0.7 }, { key: 'prototype', unknown: true }, { key: 'obsolete', unknown: true }, { key: 'crewQuarters', unknown: true, classFactor: null, raceFactor: null }]
  const vm = instantiate(await w.marks(), { $store: STORE, data: { marks } })
  const spans = treeOf(renderTree(w.texts.marks, vm).tree).filter((node) => attrsOf(node)['data-design-mark'] !== undefined)

  assert.deepEqual(spans.map((node) => `${attrsOf(node)['data-design-mark']}:${attrsOf(node)['data-design-mark-state']}`), ['unresearched:set', 'prototype:1', 'prototype:2', 'prototype:3', 'obsolete:set', 'crewQuarters:set', 'prototype:unknown', 'obsolete:unknown', 'crewQuarters:unknown'], 'each mark renders under its key and state')

  const labels = new Set()

  spans.forEach((span, index) => {
    const tooltip = treeOf(span).find((node) => node.tag === 'help-tooltip')
    const body = treeOf(tooltip.data.scopedSlots.activator({ on: {}, attrs: {} }))
    const icon = body.find((node) => node.tag === 'v-icon')
    const words = body.flatMap((node) => node.children).filter((child) => typeof child === 'string' && child.trim()).join('')

    assert.ok(icon && icon.children.join('').startsWith('mdi-'), `mark ${index} draws an icon`)
    assert.ok(words.length > 0, `mark ${index} draws a name beside its colour`)
    labels.add(words)
  })

  assert.equal(labels.size, marks.length, 'every mark and state has a name of its own')

  const groups = [{ name: 'Essential Systems', marked: true, lines: [{ id: 5, text: '2x A', type: 'Crew Quarters', marks: [{ key: 'crewQuarters', classFactor: 1, raceFactor: 0.1 }] }, { id: 6, text: '1x B', type: 'Engine', marks: [] }] }]
  const tree = treeOf(renderTree(w.texts.tree, { groups }).tree)

  assert.deepEqual(tree.filter((node) => attrsOf(node)['data-class-component'] !== undefined).map((node) => attrsOf(node)['data-class-component']), [5, 6], 'each component renders under its id')
  assert.deepEqual(tree.filter((node) => node.tag === 'design-marks').map((node) => attrsOf(node).marks), [groups[0].lines[0].marks], 'the marks of a marked line are bound, an unmarked line draws none')
  assert.equal(tree.find((node) => attrsOf(node)['data-class-group-marked'] !== undefined && attrsOf(node)['data-class-group'] === 'Essential Systems') && attrsOf(tree.find((node) => attrsOf(node)['data-class-group'] === 'Essential Systems'))['data-class-group-marked'], 'true', 'a group with a marked line is marked')
})

// ---- The planted faults --------------------------------------------------------------------------------------------------
/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  { name: 'an obsolete design is not marked', target: 'designed', from: '  } else if (obsolete) {\n    marks.push({ key: \'obsolete\' })', to: '  } else if (false) {\n    marks.push({ key: \'obsolete\' })', fails: ['obsolete-table', 'obsolete-class'] },
  { name: 'a flag not stored reads as clear', target: 'designed', from: '  if (researched && obsolete === null) {', to: '  if (false) {', fails: ['obsolete-class'] },
  { name: 'the name cell drops its marks', target: 'page', from: ':marks="designMarksOf(item)" class="ml-2" data-row-marks', to: ':marks="[]" class="ml-2" data-row-marks', fails: ['obsolete-table'] },
  { name: 'the class read takes the obsolete flag of any race', target: 'page', from: 'and FCT_RaceTech.GameID = FCT_ShipClass.GameID and FCT_RaceTech.RaceID = FCT_ShipClass.RaceID where FCT_ShipClass.ShipClassID', to: 'and FCT_RaceTech.GameID = FCT_ShipClass.GameID and FCT_RaceTech.RaceID > 0 where FCT_ShipClass.ShipClassID', fails: ['obsolete-class'] },
  { name: 'only the plain prototype is marked', target: 'designed', from: '  } else if (PROTOTYPE_KINDS[prototype]) {', to: '  } else if (prototype === 1) {', fails: ['prototype-table', 'prototype-class'] },
  { name: 'a future prototype takes the plain suffix', target: 'designed', from: "const PROTOTYPE_SUFFIXES = { 1: ' (P)', 2: ' (FP)', 3: ' (RP)' }", to: "const PROTOTYPE_SUFFIXES = { 1: ' (P)', 2: ' (P)', 3: ' (RP)' }", fails: ['prototype-class'] },
  { name: 'the table reads the prototype kind as unknown', target: 'page', from: 'item.Prototype == null ? null : Number(item.Prototype)', to: 'item.Prototype == null ? null : null', fails: ['prototype-table'] },
  { name: 'crew quarters at the racial factor are marked', target: 'designed', from: ': classFactor > raceFactor\n}', to: ': classFactor >= raceFactor\n}', fails: ['crew-class', 'crew-usage'] },
  { name: 'a prototype crew quarters is marked', target: 'designed', from: '  if (prototype !== null && prototype !== 0) {\n    return false', to: '  if (false) {\n    return false', fails: ['crew-class'] },
  { name: 'an obsolete crew quarters is marked', target: 'designed', from: '  } else if (obsolete) {\n    return false\n  }', to: '  }', fails: ['crew-class'] },
  { name: 'unresearched crew quarters are tested', target: 'designed', from: 'line.ComponentTypeID === CREW_QUARTERS_TYPE && researched ? crewQuartersTest', to: 'line.ComponentTypeID === CREW_QUARTERS_TYPE ? crewQuartersTest', fails: ['crew-class'] },
  { name: 'the racial factor is the tech of highest id', target: 'designed', from: 'Number(tech.DevelopCost) > Number(best.DevelopCost) ? tech : best', to: 'tech.TechSystemID > best.TechSystemID ? tech : best', fails: ['crew-class'] },
  { name: 'the racial factor is the lowest held', target: 'designed', from: 'Number(tech.DevelopCost) > Number(best.DevelopCost) ? tech : best', to: 'Number(tech.AdditionalInfo) < Number(best.AdditionalInfo) ? tech : best', fails: ['crew-class'] },
  { name: 'the racial tech is read from another tech type', target: 'page', from: 'and FCT_TechSystem.TechTypeID = ${CREW_DESIGN_TECH_TYPE}', to: 'and FCT_TechSystem.TechTypeID = 5', fails: ['crew-class', 'crew-usage'] },
  { name: 'the usage read drops the class factor', target: 'page', from: 'FCT_ShipClass.Obsolete, FCT_ShipClass.CrewDesignEfficiency, FCT_ShipClass.OrdnanceModules', to: 'FCT_ShipClass.Obsolete, FCT_ShipClass.OrdnanceModules', fails: ['crew-usage'] },
  { name: 'a mark renders without its icon', target: 'marks', from: '<v-icon x-small class="design-mark__icon" :class="toneOf(mark)">{{ iconOf(mark) }}</v-icon>', to: '', fails: ['rendered-marks'] },
  { name: 'the class tree drops the marks of its lines', target: 'tree', from: '<design-marks v-if="line.marks.length" :marks="line.marks"', to: '<design-marks v-if="false" :marks="line.marks"', fails: ['rendered-marks'] },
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
    FAULTS.forEach(({ name, fails }) => fails.forEach((id) => assert.ok(CHECKS.some((one) => one.name === id), `${name}: no check named ${id}`)))

    for (const fault of FAULTS.filter((one) => focus === null || one.name.includes(focus))) {
      const texts = textWith()

      texts[fault.target] = plantedPatch(FILES[fault.target], texts[fault.target], fault.from, fault.to)

      const world = worldOf(texts)
      const missed = []

      for (const id of fault.fails) {
        const [failed] = await run(CHECKS.filter((one) => one.name === id), world)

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
