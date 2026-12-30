/*
  Checks the local glossary and the page help built on it (src/renderer/utilities/glossary.js). Needs no save and no network.

  Checks the help and term registries, provenance status transitions and error classification, and the arithmetic of mineral shortages, hauling, runway, research and maintenance life on small fixtures. Each mutation must fail its named check. With --no-mutations, only the checks of the real sources run.

  Usage: node scripts/check-glossary.js [--no-mutations]
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { createOwnedTemp, removeOwnedTemp } = require('./lib/owner-temp')
const { loadUtilities } = require('./lib/utilities')
const { mutating, refusePlanting } = require('./lib/no-mutations')
const { inParallel, runChild } = require('./lib/check-pool')

const rendererDirectory = path.resolve(__dirname, '..', 'src', 'renderer')
const MODULES = ['glossary', 'navigation', 'provenance', 'math', 'production']
const RULE_MODULES = ['logistics', 'research', 'colony-minerals', 'haul-plan', 'mineral-outlook', 'design-rules', 'minerals', 'colonization', 'commanders', 'route-time', 'colonies']
const COPIED = ['utilities']

// The packages the utilities import, as the least a load of them needs: dates, numerals and the store are never used by a case here.
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} }',
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
  'lodash/groupBy': 'export default (list, by) => list.reduce((groups, item) => { (groups[by(item)] = groups[by(item)] || []).push(item); return groups }, {})',
}

const FORBIDDEN_FIELDS = ['rule', 'rules', 'verification', 'verifies', 'verifiedBy', 'provenance', 'reviewed', 'versions']

let failures = 0
let checks = 0

const check = (name, result, detail = '') => {
  const ok = result === true

  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? (detail ? `  [${detail}]` : '') : `  [${typeof result === 'string' ? result : 'false'}]`}`)
}

// The first problem of a list of [label, problem] pairs, or true.
const firstProblem = (problems) => {
  const found = problems.find(([, problem]) => problem)

  return found ? `${found[0]}: ${found[1]}` : true
}

const REGISTERS_RULE = /\bregisterRule\(/

// The utility modules a rule is registered in, as the names `loadUtilities` takes ('warnings/common'): found by the call every rule file makes, so that a new rule file is loaded without a list to keep.
const ruleModuleNames = (directory) => {
  const found = []

  const walk = (folder) => {
    for (const entry of fs.readdirSync(path.join(directory, folder), { withFileTypes: true })) {
      const file = path.join(folder, entry.name)

      if (entry.isDirectory()) {
        walk(file)
      } else if (entry.name.endsWith('.js') && REGISTERS_RULE.test(fs.readFileSync(path.join(directory, file), 'utf8'))) {
        found.push(file.replace(/\\/g, '/').replace(/\.js$/, ''))
      }
    }
  }

  walk('')

  return found
}

// Every module the checks run: the glossary and the registry of pages, the rules whose figures the definitions state, and every module that registers a rule, which the check of the notes of the registered rules needs. `ruleModules` is the discovery of the tree, made once and handed to each child, since a mutation never changes whether a file registers a rule (mutatedCopy refuses one that would).
const loadModules = (directory, ruleModules) => loadUtilities([...new Set([...MODULES, ...RULE_MODULES, ...ruleModules])], { stubs: STUBS, directory })

// The checks that need no save, over the modules `m` ({ glossary, navigation }): [[name, async () => true or a message]]. Run on the real sources and again on each mutated copy, where one at least must fail.
const synthetic = (m) => {
  const { TERMS, PAGE_HELP, helpFor, helpRoutes } = m.glossary
  const { provenance, logistics, research, 'colony-minerals': colonyMineralRules, 'haul-plan': haulPlan, 'mineral-outlook': mineralOutlook, 'design-rules': designRules, minerals, colonization, commanders, 'route-time': routeTime, colonies } = m
  const planners = helpRoutes()

  return [
    ['the registry has planner routes to cover', async () => (planners.length >= 20 ? true : `${planners.length} routes`)],

    ['no help is kept for a route the registry does not list as a planner', async () => firstProblem(Object.keys(PAGE_HELP).map((route) => [route, planners.includes(route) ? '' : 'not a planner route of the registry']))],

    ['every term a page names exists', async () => firstProblem(Object.entries(PAGE_HELP).flatMap(([route, entry]) => entry.terms.map((id) => [`${route} term`, TERMS.some((item) => item.id === id) ? '' : `${id} is not defined`])))],

    ['no page lists a term twice', async () => firstProblem(Object.entries(PAGE_HELP).map(([route, entry]) => [`${route} terms`, new Set(entry.terms).size === entry.terms.length ? '' : 'a term is repeated']))],

    ['term ids are unique and well formed', async () => firstProblem([
      ['ids', new Set(TERMS.map((item) => item.id)).size === TERMS.length ? '' : 'an id is repeated'],
      ...TERMS.map((item) => [item.id, /^[a-z]+(?:-[a-z]+)*$/.test(item.id) ? '' : 'not kebab case']),
    ])],

    ['no entry names a rule or a verification, or carries a review date or a version label', async () => firstProblem(TERMS.flatMap((item) => FORBIDDEN_FIELDS.map((field) => [`${item.id}`, Object.prototype.hasOwnProperty.call(item, field) ? `has a ${field} field` : ''])))],

    ['results of one rule shown together keep each change of status, but do not label a repeated one', async () => {
      const rule = provenance.registerRule({ id: 'glossary.statusFixture', verification: 'estimated', note: 'fixture', versions: ['3.3.x'] })
      const shown = provenance.ofRule({ rule: rule.id, value: 1, inputs: { present: ['a figure'] } })
      const lacking = provenance.unavailable({ rule: rule.id, missing: ['a figure'] })
      const label = (result) => provenance.STATUS_MARKS[result.status].label
      const marked = (runs, result) => runs.filter((run) => run.text?.includes(label(result))).length
      const mixed = provenance.describeResultsRuns([shown, lacking])
      const same = provenance.describeResultsRuns([shown, shown])
      const back = provenance.describeResultsRuns([shown, lacking, shown])
      const stays = provenance.describeResultsRuns([shown, lacking, lacking])

      return firstProblem([
        ['a differing status', marked(mixed, lacking) === 1 ? '' : `the ${label(lacking)} status of the second result is lost`],
        ['a repeated status', marked(same, shown) === 1 ? '' : 'a repeated status is labelled again'],
        ['a status changed back', marked(back, shown) === 2 ? '' : `the return to ${label(shown)} on the third result is lost`],
        ['a changed status repeated', marked(stays, lacking) === 1 ? '' : `the ${label(lacking)} status is labelled again on the third result`],
      ])
    }],

    ['a hidden figure has no value and retains the reveal in descriptions and exports', async () => {
      const rule = 'mineral.stock'
      const result = provenance.unlearnt({ rule, hidden: ['deposit'], reveal: 'survey', present: ['body'] })
      const fields = provenance.exportFields(result)
      const runs = provenance.resultDescription(result).hidden
      const carries = (text) => text.includes('deposit') && text.includes('survey')

      return firstProblem([
        ['status', result.status === 'unlearnt' && provenance.isUnlearnt(result) && !provenance.isAvailable(result) ? '' : result.status],
        ['value', result.value === null && provenance.valueOrNull(result) === null && provenance.atLeast(result, 0) === null ? '' : 'a hidden value participates in arithmetic'],
        ['inputs', result.inputs.present.includes('body') && !result.inputs.missing.length && result.inputs.hidden.length === 1 && carries(result.inputs.hidden[0]) ? '' : 'lost the hidden input or treated it as missing'],
        ['description', carries(runs.map((run) => run.text).join('')) && carries(provenance.describeResult(result)) ? '' : 'lost the reveal'],
        ['export', fields.value === '' && fields.status === 'unlearnt' && fields.missing === '' && carries(fields.hidden) ? '' : 'exported a value or lost the reveal'],
      ])
    }],

    ['a missing input outranks a hidden one and neither permits a calculation', async () => {
      const rule = 'mineral.stock'
      const hidden = provenance.unlearnt({ rule, hidden: 'deposit', reveal: 'survey' })
      const missing = provenance.unavailable({ rule, missing: ['body'] })
      const zero = provenance.ofRule({ rule, value: 0 })
      let calls = 0
      const derive = (parts) => provenance.combine({ rule, parts, compute: () => ++calls })
      const delayed = derive({ zero, hidden })
      const unknown = derive({ missing, delayed })
      const strict = provenance.sumResults({ rule, results: [zero, hidden] })
      const subtotal = provenance.sumLearnt({ rule, results: [provenance.ofRule({ rule, value: 3 }), hidden] })
      const derived = derive({ subtotal })
      const total = provenance.sumResults({ rule, results: [zero, subtotal] })

      return firstProblem([
        ['hidden', delayed.status === 'unlearnt' && delayed.value === null && !delayed.inputs.missing.length && delayed.inputs.hidden.length === 1 ? '' : 'lost the distinction from unknown'],
        ['missing', unknown.status === 'unavailable' && unknown.inputs.missing.length === 1 && unknown.inputs.missing[0] === 'body' && unknown.inputs.hidden.length === 1 ? '' : 'lost the missing or hidden cause'],
        ['strict sum', strict.status === 'unlearnt' && strict.value === null ? '' : 'silently summed a subset'],
        ['subtotal as input', [derived, total].every((part) => part.status === 'unlearnt' && part.value === null && part.inputs.hidden.length === 1) ? '' : 'treated a lower bound as exact'],
        ['compute', calls ? 'computed with an absent value' : ''],
      ])
    }],

    ['a combined figure without a value names what its unknown parts lack, and one with a value keeps the notes of all its parts', async () => {
      const rule = provenance.registerRule({ id: 'glossary.reasons', verification: 'confirmed', note: 'fixture', versions: ['3.3.x'], assumptions: ['standing'] }).id
      const noted = provenance.envelope({ rule, value: 4, status: 'estimated', inputs: { present: ['a'], missing: ['note'] }, assumptions: ['held'] })
      const plain = provenance.ofRule({ rule, value: 1 })
      const lacks = (missing, assumptions = []) => provenance.unavailable({ rule, missing, assumptions })
      const hidden = provenance.unlearnt({ rule, hidden: 'deposit', reveal: 'survey' })
      const derive = (parts, more = {}) => provenance.combine({ rule, parts, compute: (values) => Object.keys(values).length, ...more })
      const names = (result, missing, assumptions = []) => result.inputs.missing.join() === missing.join() && result.assumptions.join() === ['standing', ...assumptions].join()
      const isUnknown = (result, missing, assumptions) => result.status === 'unavailable' && result.value === null && names(result, missing, assumptions)
      const bothOrders = (parts, test) => test(derive(parts)) && test(derive(Object.fromEntries(Object.entries(parts).reverse())))
      const nested = derive({ inner: derive({ noted, gone: lacks(['x']) }), noted, plain })
      const known = derive({ noted, plain })
      const hiddenPart = derive({ noted, hidden })
      const subtotal = provenance.sumLearnt({ rule, results: [noted, hidden] })
      const overBound = derive({ subtotal, plain })

      return firstProblem([
        ['known with unknown', bothOrders({ noted, gone: lacks(['x'], ['why']) }, (result) => isUnknown(result, ['x'], ['why'])) ? '' : 'the notes of the known part are among the reasons'],
        ['present', derive({ noted, gone: lacks(['x']) }).inputs.present.join() === 'a' ? '' : 'lost what was read'],
        ['two unknown parts', isUnknown(derive({ one: lacks(['x', 'shared']), noted, two: lacks(['shared', 'y']) }), ['x', 'shared', 'y']) ? '' : 'a reason is lost or named twice'],
        ['a reason that is also a note', bothOrders({ noted, gone: lacks(['note']) }, (result) => isUnknown(result, ['note'])) ? '' : 'the note of a known part hides the same reason of an unknown one'],
        ['nested', isUnknown(nested, ['x']) ? '' : 'a note comes back through a second combination'],
        ['no reason', isUnknown(derive({ noted, gone: lacks([]), absent: null }), ['gone', 'absent']) ? '' : 'an unknown part without a reason is not named'],
        ['own gap', isUnknown(derive({ noted, gone: lacks(['x']) }, { inputs: { missing: ['own'] }, assumptions: ['mine'] }), ['x', 'own'], ['mine']) ? '' : 'lost what the calculation itself lacks or assumes'],
        ['known', known.value === 2 && known.status === 'estimated' && names(known, ['note'], ['held']) ? '' : 'a known figure lost a note'],
        ['not learnt', hiddenPart.status === 'unlearnt' && names(hiddenPart, []) && hiddenPart.inputs.hidden.length === 1 ? '' : 'a figure that is not learnt names a foreign note'],
        ['sums', isUnknown(provenance.sumResults({ rule, results: [noted, lacks(['x'])] }), ['x']) && isUnknown(provenance.sumLearnt({ rule, results: [noted, hidden, lacks([])] }), ['term 3']) ? '' : 'a sum names a foreign note'],
        ['lower bound', subtotal.value === 4 && names(subtotal, ['note'], ['held']) ? '' : 'a lower bound lost the note it rests on'],
        ['over a lower bound', overBound.status === 'unlearnt' && overBound.value === null && names(overBound, []) && overBound.inputs.hidden.join() === hidden.inputs.hidden.join() ? '' : 'a figure over a lower bound does not name its hidden term alone'],
      ])
    }],

    ['a learnt subtotal keeps the weakest figure and every hidden term without counting unknowns as zero', async () => {
      const rule = provenance.registerRule({ id: 'glossary.subtotal', verification: 'confirmed', note: 'fixture', versions: ['3.3.x'] }).id
      const hidden = provenance.unlearnt({ rule, hidden: 'deposit', reveal: 'survey' })
      const missing = provenance.unavailable({ rule, missing: ['body'] })
      const known = (value) => provenance.ofRule({ rule, value })
      const estimate = provenance.envelope({ rule, value: 7, status: 'estimated' })
      const sum = (...results) => provenance.sumLearnt({ rule, results })
      const partial = sum(hidden, known(3), estimate, hidden)
      const zero = sum(known(0), hidden)
      const none = sum(hidden, hidden)
      const broken = sum(hidden, missing, known(1))
      const nested = sum(known(2), partial)

      return firstProblem([
        ['lower bound', partial.value === 10 && partial.status === 'estimated' && partial.inputs.hidden.length === 2 && !partial.inputs.missing.length ? '' : 'expected 10 with two hidden terms'],
        ['observed zero', zero.value === 0 && zero.status === 'confirmed' && zero.inputs.hidden.length === 1 ? '' : 'lost a real zero or its hidden term'],
        ['all hidden', none.status === 'unlearnt' && none.value === null && none.inputs.hidden.length === 2 ? '' : 'no observed term gives no figure'],
        ['unknown', broken.status === 'unavailable' && broken.value === null && broken.inputs.hidden.length === 1 ? '' : 'ignored an unknown term'],
        ['nested', nested.value === 12 && nested.inputs.hidden.length === 2 && provenance.exportFields(nested).hidden.includes('survey') ? '' : 'lost the lower bound in a second sum'],
        ['empty', sum().value === 0 ? '' : 'an empty set has no hidden terms'],
      ])
    }],

    ['hidden figures follow real values and precede unknowns in both sort directions', async () => {
      const rows = [null, m.math.NOT_LEARNT, 0, NaN, 5, undefined, m.math.NOT_LEARNT].map((value, id) => ({ value, id }))
      const order = (descending) => m.production.sortNullLast(rows, ['value', 'id'], [descending, true]).map((row) => row.id).join(',')

      return firstProblem([
        ['ascending', order(false) === '2,4,6,1,5,3,0' ? '' : 'wrong ascending ranks or tie order'],
        ['descending', order(true) === '4,2,6,1,5,3,0' ? '' : 'wrong descending ranks or tie order'],
      ])
    }],

    ['a result whose input is missing is unavailable', async () => {
      const wholeColony = { Radius: 6000, HydroExt: 50, TidalLock: 0, BodyClass: 1, PopulationDensityModifier: 1, PopulationGrowthModifier: 1, PopulationGrowthBonus: 0, RadiationLevel: 0, Population: 1, BodyPopulation: 1, PopName: 'Eden' }
      const growthless = { ...wholeColony, PopulationGrowthModifier: null }
      const densityless = { ...wholeColony, PopulationDensityModifier: null }
      const capacityOf = (colony) => colonies.bodyCapacityResult(colony)
      const member = (colony) => ({ colony, inboundColonists: 0, capacity: capacityOf(colony), cap: capacityOf(colony) })
      const results = [['no site to rank', minerals.bestSiteResult(null, null, 1)], ['unreadable deposits on a body', minerals.bodyPotentialResult([], 2)], ['no mine production', minerals.perMineResult(null, [{ Amount: 1, Accessibility: 1 }])], ['no mass drivers', minerals.massDriverRateResult(null)], ['no terraforming rate', colonization.terraformCapacityResult({}, 0)], ['no starting delay', routeTime.waitResult(null, routeTime.timingGaps({ speed: 1, shock: 1, startDelay: null }))], ['no graduation age', commanders.ageResult({ Name: 'Ada', GraduationAge: null, CareerStart: 0 }, 1)], ['no growth modifier', colonies.growthRateResult(growthless, capacityOf(wholeColony))], ['no density modifier', capacityOf(densityless)], ['a growth rate over a capacity without density', colonies.growthRateResult(wholeColony, capacityOf(densityless))], ['a projection with no growth modifier', colonies.projectionResults([member(growthless)], 10)[0]], ['a projection beside a colony with no density modifier', colonies.projectionResults([member(wholeColony), member(densityless)], 10)[0]], ['no population', colonies.crowdingResult({ Population: null, BodyPopulation: 1 }, capacityOf(wholeColony))]]

      return firstProblem(results.map(([label, result]) => [label, result && result.status === 'unavailable' ? '' : 'is not unavailable']))
    }],

    ['the words of a missing field and of a failed read follow the field and error class', async () => {
      const column = 'FCT_Ship.CurrentCrew'
      const table = 'FCT_Fleet'
      const fields = [column, `${table}.*`, `${table} (table)`, table, 'FCT_GroundUnitFormation']
      // The error of a save whose schema text is damaged in the file: its message names a table and ends in a message of a listed form.
      const brokenError = () => {
        const { Database } = require('bun:sqlite')
        const file = path.join(os.tmpdir(), `ae-glossary-broken-${process.pid}-${Date.now()}.db`)
        const made = new Database(file)

        made.exec('create table FCT_Broken (a integer)')
        made.close()

        const bytes = fs.readFileSync(file)

        bytes.write('TABLX', bytes.indexOf('CREATE TABLE FCT_Broken') + 7)
        fs.writeFileSync(file, bytes)

        const database = new Database(file)

        try {
          database.query('select * from FCT_Broken').all()
        } catch (error) {
          return error.message
        } finally {
          database.close()
          fs.rmSync(file, { force: true })
        }

        return 'the read did not fail'
      }
      // The messages of SQLite for a read and a write that fail, from a database in memory.
      const realErrors = (() => {
        const database = new (require('bun:sqlite').Database)(':memory:')
        const attempt = (sql) => {
          try {
            database.exec(sql)
          } catch (error) {
            return error.message
          }

          return `the statement did not fail: ${sql}`
        }

        try {
          database.exec('create table A (RaceID integer); create table B (RaceID integer); insert into A values (1); insert into B values (1); create table S (SystemID integer primary key, Xcor integer not null check (Xcor < 100), Ycor integer, unique (Xcor, Ycor)); insert into S values (1, 5, 5); pragma foreign_keys = on; create table P (PlanetID integer, Name text); create table C (ChildID integer, PlanetID integer references P (PlanetID)); create table Z (Other integer); create table G (Id integer, Xcor integer generated always as (1) virtual); create view V as select 1 as Xcor; create table T (Xcor integer) strict;')

          return { broken: brokenError(), ambiguous: attempt('select RaceID from A join B'), notNull: attempt('update S set Xcor = null'), check: attempt('update S set Xcor = 500'), unique: attempt('insert into S values (1, 6, 6)'), trigger: attempt('create trigger T1 before update on S begin select * from A join Z using (RaceID); end; update S set Ycor = 7'), joined: attempt('create view W as select * from A join Z using (RaceID); select * from W'), composite: attempt('insert into S values (2, 5, 5)'), mismatch: attempt('insert into C values (1, 1)'), function: attempt('select Missing(1)'), exists: attempt('create table S (Id integer)'), generated: attempt('update G set Xcor = 2'), view: attempt('update V set Xcor = 2'), strict: attempt('insert into T values (1e100)') }
        } finally {
          database.close()
        }
      })()
      const KEPT = ["EACCES: permission denied, open 'P:/Saves/FCT_Fleet.db'", 'ENOENT: no such file or directory, open \'C:/Saves/DIM_Race.Backup.json\'', 'The backup of VIR_Ship.db could not be kept', 'the clock ran out']
      const unknown = ['cannot do FCT_Fleet.FleetName this way', 'cannot do "Xcor" this way', 'cannot join using column RaceID - column not present in both tables', realErrors.trigger, realErrors.broken, 'unable to open database file FCT_Broken', realErrors.joined]
      const { ConnectionError, DatabaseError } = require('sequelize')
      const withCode = (message, code) => Object.assign(new Error(message), { code })
      const fileError = (code) => withCode(KEPT[0], code)
      const wrappedFile = [new ConnectionError(fileError('EACCES')), new DatabaseError(fileError('ENOENT')), fileError('EBUSY'), fileError(13), Object.assign(new Error(KEPT[0]), { name: 'SequelizeDatabaseError', parent: fileError(13) }), Object.assign(new Error(KEPT[0]), { name: 'SequelizeDatabaseError', original: fileError(2) }), Object.assign(new Error(KEPT[0]), { name: 'SequelizeConnectionError', original: fileError('EPERM') })]
      const { fieldWords, failureWords, fieldList } = provenance
      const words = (message) => failureWords(new Error(message))
      const fallback = failureWords(withCode(unknown[0], 'SQLITE_ERROR'))
      const known = [`no such column: ${column}`, 'no such column: CurrentCrew', `no such table: ${table}`, 'near "FCT_Fleet": syntax error', 'database is locked', 'database table is locked', 'database or disk is full', 'disk I/O error', 'out of memory', 'interrupted', 'file is not a database', realErrors.ambiguous, realErrors.notNull, realErrors.check, realErrors.unique, realErrors.composite, realErrors.mismatch, realErrors.function, realErrors.exists, realErrors.generated, realErrors.view, realErrors.strict]
      const knownWords = known.map(words)
      const survey = 'FCT_RaceSysSurvey.Xcor'
      const listedFields = [column, table]
      const [columnWords, tableWords] = listedFields.map(fieldWords)
      const list = fieldList(listedFields)

      return firstProblem([
        ...fields.map((field) => [field, fieldWords(field) !== field ? '' : 'the identifier passed through unchanged']),
        ['column and table', fieldWords(column) !== fieldWords(table) && fieldWords(table) !== fieldWords(fields[4]) ? '' : 'distinct fields collapse'],
        ['table spellings', fields.slice(1, 4).every((field) => fieldWords(field) === fieldWords(table)) ? '' : 'equivalent table inputs differ'],
        ['field list fixtures', !columnWords.includes(tableWords) && !tableWords.includes(columnWords) ? '' : 'one projected field contains the other'],
        ['field list', typeof list === 'string' && list.includes(columnWords) && list.includes(tableWords) ? '' : 'a projected field is missing'],
        ...known.map((message, index) => [message, knownWords[index] !== message && knownWords[index] !== fallback ? '' : 'known error was not translated']),
        ['error classes', new Set(knownWords).size === known.length ? '' : 'distinct errors collapse'],
        ['SQLite prefix', words('SQLITE_BUSY: database is locked') === words('database is locked') && words('SQLITE_ERROR: ambiguous column name: RaceID') === words(realErrors.ambiguous) ? '' : 'the prefix changes error classification'],
        ['column in a constraint', words(`NOT NULL constraint failed: ${survey}`).includes(fieldWords(survey)) ? '' : 'the constraint did not project its field'],
        ['both fields in a constraint', ['S.Xcor', 'S.Ycor'].every((field) => words(realErrors.composite).includes(fieldWords(field))) ? '' : 'the composite constraint lost a field'],
        ['equivalent missing column', words('table FCT_Ship has no column named CurrentCrew') === words(`no such column: ${column}`) ? '' : 'the same missing column was described differently'],
        ...unknown.map((message) => [message, fallback !== message && failureWords(withCode(message, 'SQLITE_ERROR')) === fallback ? '' : 'unrecognised database form did not use the shared fallback']),
        ['prefixed unknown database error', words(`SQLITE_ERROR: ${unknown[2]}`) === fallback ? '' : 'unknown prefixed message bypasses the fallback'],
        ['wrapped unknown database error', failureWords(Object.assign(new Error(unknown[0]), { original: withCode(unknown[0], 'SQLITE_ERROR') })) === fallback ? '' : 'wrapped SQLite code bypasses the fallback'],
        ...wrappedFile.map((error) => [error.name, failureWords(error) === words(KEPT[0]) ? '' : 'wrapping changed the file error']),
        ...KEPT.map((message) => [message, words(message) === message ? '' : 'non-database message did not pass through']),
      ])
    }],

    ['a hauling shortfall counts stock and mass-driver packets as held', async () => {
      const of = (stock, inbound, needs, reserve) => haulPlan.shortfallOf({ stock, inbound, needs, reserve })
      const gives = (label, got, queue, reserve) => [label, got.queue === queue && got.reserve === reserve ? '' : `gives ${got.queue} for the queue and ${got.reserve} for the reserve, not ${queue} and ${reserve}`]

      return firstProblem([
        gives('stock and packets held', of(10, 50, 100, 0), 40, 0),
        gives('packets cover the queue', of(10, 500, 100, 0), 0, 0),
        gives('reserve beyond the need', of(10, 0, 20, 100), 10, 80),
        gives('reserve beyond the stock', of(50, 0, 20, 100), 0, 50),
        gives('reserve beyond stock and packets', of(50, 30, 20, 100), 0, 20),
      ])
    }],

    ['a mineral shortage is the stock alone short of the queue by a ton', async () => {
      const { colonyMinerals } = colonyMineralRules
      const name = colonyMinerals({})[0].name
      const stateOf = (stock, needs, inbound = 0) => colonyMinerals({ [name]: stock }, { [name]: needs }, { [name]: inbound })[0].state

      return firstProblem([
        ['short by a ton', stateOf(99, 100) === 'short' ? '' : `is ${stateOf(99, 100)}`],
        ['short by less than a ton', stateOf(99.5, 100) === 'short' ? 'is short by under a ton' : ''],
        ['packets on their way', stateOf(10, 100, 500) === 'short' ? '' : `is ${stateOf(10, 100, 500)} with packets on their way`],
      ])
    }],

    ['the runway of a maintenance location is the stock and spare MSP over upkeep less production', async () => {
      const colony = { PopulationID: 1, NPR: 0, MspPopulated: provenance.ofRule({ rule: 'logistics.mspPopulation', value: true }), SystemID: 1, Xcor: 0, Ycor: 0, SystemBodyID: 1, MaintenanceFacilities: 1, MSPProduction: 10, MaintProdStatus: 1, MaintenanceStockpile: 100, Mines: 0, Duranium: 1e6, Uridium: 1e6, Gallicite: 1e6, Efficiency: 1, CapacityModifier: 1, EconomicProdModifier: 1, MaintenanceCapacity: 50, WarningMSP: 0 }
      const ship = { ShipID: 1, ShipName: 'Ship', FleetID: 1, FleetName: 'Fleet', SystemID: 1, SystemName: 'System', OrbitBodyID: 1, Xcor: 0, Ycor: 0, AssignedPopulationID: 0, ShipClassID: 1, ClassName: 'Class', Size: 1, Commercial: 0, SupplyShip: 0, MinimumSupplies: 0, ClassSupplies: 0, MaintPriority: 0, CurrentMaintSupplies: 0, MaintenanceState: 0, LastOverhaul: 0, MothershipID: 0, CarrierCommercialHangar: null, Modules: 0, Bays: 0 }
      const placeOf = (upkeep) => logistics.maintenanceLocations({ colonies: [colony], ships: [{ ...ship, Cost: upkeep * 4 }, { ...ship, ShipID: 2, FleetID: 2, Size: 0, Cost: 0, Commercial: 1, SupplyShip: 1, CurrentMaintSupplies: 5 }], modifierOf: () => 1, maintenanceCapacity: 50, economicModifier: 1 })[0]
      const { production } = placeOf(0)

      if (!(production >= 1)) {
        return `the case colony makes ${production} MSP, so it cannot set production against upkeep`
      }

      const loss = placeOf(production + 10)

      return firstProblem([
        ['upkeep', loss.upkeep === production + 10 ? '' : `upkeep is ${loss.upkeep}`],
        ['net', loss.net === -10 ? '' : `net is ${loss.net}, not upkeep less production`],
        ['runway', loss.runway === 10.5 ? '' : `runway is ${loss.runway} years, not 105 over the loss of 10`],
        ['production meets upkeep', placeOf(production).runway === null ? '' : 'has a runway where production meets upkeep'],
        ['production beats upkeep', placeOf(production - 1).runway === null ? '' : 'has a runway where production is the larger'],
      ])
    }],

    ['the runway of a mineral is the stock over the yearly loss, endless without a loss and unknown for an unknown input', async () => {
      const { ofRule, unavailable } = provenance
      const known = (value) => ofRule({ rule: 'mineral.stock', value, inputs: { present: ['a figure'] } })
      const unknown = unavailable({ rule: 'mineral.stock', missing: ['a figure'] })
      const runway = (stock, net) => mineralOutlook.runwayResult(stock, net)

      return firstProblem([
        ['a loss', runway(known(100), known(-20)).value === 5 ? '' : `is ${runway(known(100), known(-20)).value}, not the stock over the loss`],
        ['a gain', runway(known(100), known(5)).value === Infinity ? '' : 'ends where the stock grows'],
        ['no change', runway(known(100), known(0)).value === Infinity ? '' : 'ends where the stock holds'],
        ['an unknown net', runway(known(100), unknown).status === 'unavailable' ? '' : 'has a figure for an unknown net'],
        ['an unknown stock', runway(unknown, known(-20)).status === 'unavailable' ? '' : 'has a figure for an unknown stock'],
      ])
    }],

    ['the RP left is the stored remainder or the cost less banked points, and the time left is that over the rate', async () => {
      const tech = { TechSystemID: 1, Name: 'Tech', DevelopCost: 100, FieldID: 1, TechTypeID: 1, TypeName: 'Type', RaceID: 0, Prerequisite1: 0, Prerequisite2: 0 }
      const project = { ProjectID: 1, Name: 'Lasers', CommanderID: 9, ResearchBonus: 1, ScientistField: 1, FieldID: 1, ResearchBase: 10, ResearchRateModifier: 1, EconomicProdModifier: 1, Efficiency: 1, RadiationLevel: 0, UnrestPoints: 0, ProductionMod: 1, ResearchSpeed: 100, Facilities: 3, Pause: 0, ResearchPointsRequired: 300, LocalConstructField: null, LocalConstructBonus: null }
      const remaining = (state) => research.evaluateResearch(research.buildTechGraph([tech]), research.researchState({ raceId: 1, researched: [], ...state })).get(1).remaining
      const years = (left) => research.scheduleProjects([{ ...project, ResearchPointsRequired: left }], [], new Map())[0].yearsResult.value

      return firstProblem([
        ['a running project', remaining({ projects: [{ TechID: 1, ResearchPointsRequired: 40 }] }) === 40 ? '' : 'is not the stored remainder'],
        ['paused research', remaining({ paused: [{ TechSystemID: 1, PointsAccumulated: 30 }] }) === 70 ? '' : 'is not the cost less the banked points'],
        ['a tech not begun', remaining({}) === 100 ? '' : 'is not the whole cost'],
        ['time left', years(60) === 2 && years(300) === 10 ? '' : `is ${years(60)} and ${years(300)} years for 60 and 300 RP at 30 a year`],
      ])
    }],

    ['the failure rate and the draw of maintenance life climb every year', async () => {
      const series = designRules.maintenanceLifeSeries({ commercial: false, baseFailureChance: 10, averageRepairCost: 5, maintSupplies: 100 })

      if (series.status === 'unavailable') {
        return `has no figure: ${series.inputs.missing.join(', ')}`
      }

      const { years } = series.value
      const climbs = (key) => years.every((year, index) => index === 0 || year[key] > years[index - 1][key])

      return firstProblem([
        ['years', years.length >= 3 ? '' : `${years.length} years`],
        ['failure rate', climbs('failureRate') ? '' : 'does not climb every year'],
        ['draw', climbs('supplyUse') ? '' : 'does not grow every year'],
      ])
    }],

    ['helpFor returns nothing for an unlisted route', async () => helpFor('/no-such-page') === null && helpFor('/settings') === null],
  ]
}

// A copy of the folders the checks read, in the temp folder, in which `file` ('utilities/glossary.js') has `from` replaced by `to`.
const mutatedCopy = (file, from, to) => {
  refusePlanting(`${file}: ${from}`)

  const directory = createOwnedTemp('ae-glossary-mutant-')

  COPIED.forEach((folder) => fs.cpSync(path.join(rendererDirectory, folder), path.join(directory, folder), { recursive: true }))

  const target = path.join(directory, file)
  const source = fs.readFileSync(target, 'utf8')

  const matches = typeof from === 'string' ? source.split(from).length - 1 : [...source.matchAll(new RegExp(from, 'g'))].length

  if (matches !== 1) {
    removeOwnedTemp(directory)
    throw new Error(`The mutation of ${file} does not apply exactly once: ${from}`)
  }

  const changed = typeof from === 'string' ? source.replace(from, () => to) : source.replace(from, to)

  if (REGISTERS_RULE.test(source) !== REGISTERS_RULE.test(changed)) {
    removeOwnedTemp(directory)
    throw new Error(`The mutation of ${file} changes whether it registers a rule, which the rule modules found once for the real tree would miss: ${from}`)
  }

  fs.writeFileSync(target, changed)

  return directory
}

const GLOSSARY = path.join('utilities', 'glossary.js')

// The source text the mutations replace: [label, file, from, to, the checks it must break, each named by a part of the check's name]. A mutation counts as caught only when those checks fail, so a failure that has nothing to do with it cannot stand in for it.
const MUTATIONS = [
  ['a hidden value reads as zero', 'utilities/provenance.js', 'value: available ? value : null', 'value: available ? value : status === STATUS.UNLEARNT ? 0 : null', ['a hidden figure has no value']],
  ['a hidden input outranks a missing one', 'utilities/provenance.js', 'unlearnt: 3, unavailable: 4', 'unlearnt: 4, unavailable: 3', ['a missing input outranks a hidden one']],
  ['a subtotal drops its hidden terms', 'utilities/provenance.js', 'hidden.push(...inputs.hidden)', 'hidden.push(...(learntOnly ? [] : inputs.hidden))', ['a learnt subtotal keeps the weakest figure']],
  ['a planner page loses its entry', GLOSSARY, '\'/lagrange\': {', '\'/lagrange-gone\': {', ['no help is kept for a route']],
  ['a page names a term that is not defined', GLOSSARY, '[\'game-log\', \'production-cycle\', \'cease-fire\', \'fleet-cease-fire\', \'ship-open-fire\', \'game-events-window\']', '[\'game-log-missing\', \'production-cycle\', \'cease-fire\', \'fleet-cease-fire\', \'ship-open-fire\', \'game-events-window\']', ['every term a page names exists']],
  ['a term carries a review date', GLOSSARY, 'Object.freeze({ id, term: name, units, definition })', 'Object.freeze({ id, term: name, units, definition, reviewed: \'2026-10-13\' })', ['carries a review date or a version label']],
  ['a term carries a game version label', GLOSSARY, 'Object.freeze({ id, term: name, units, definition })', 'Object.freeze({ id, term: name, units, definition, versions: \'3.3.x\' })', ['carries a review date or a version label']],
  ['a term names a rule', GLOSSARY, 'Object.freeze({ id, term: name, units, definition })', 'Object.freeze({ rule: \'finances.treasury\', id, term: name, units, definition })', ['no entry names a rule or a verification']],
  ['the words of a missing field keep the column name', path.join('utilities', 'provenance.js'), "  return inputWords(table, column === '*' ? '' : column)\n}", '  return field\n}', ['the words of a missing field and of a failed read']],
  ['the words of a failed read keep the column an ambiguous read names', path.join('utilities', 'provenance.js'), '/^ambiguous column name:', '/^(?!)ambiguous column name:', ['the words of a missing field and of a failed read']],
  ['the words of a failed read keep the code of the database error', path.join('utilities', 'provenance.js'), '.replace(/^SQLITE_[A-Z_]+: /, \'\')', '', ['the words of a missing field and of a failed read']],
  // eslint-disable-next-line no-template-curly-in-string
  ['the words of a failed read keep the table named in a constraint', path.join('utilities', 'provenance.js'), /(\[\/\^NOT NULL[^\n]*?\$\{)namedList\(names\)(?=\})/, '$1names', ['the words of a missing field and of a failed read']],
  ['the words of a file error that a database error wraps are worded as one of the database', path.join('utilities', 'provenance.js'), 'if (codesOf(error).some((code) => !/^SQLITE/.test(code))) {', 'if (false) {', ['the words of a missing field and of a failed read']],
  ['the words of a file error with a code of its own are worded as one of the database', path.join('utilities', 'provenance.js'), 'if (codesOf(error).some((code) => !/^SQLITE/.test(code))) {', 'if (codesOf(error).some((code) => !/^SQLITE/.test(code)) && !/^Sequelize/.test((error && error.name) || \'\')) {', ['the words of a missing field and of a failed read']],
  ['the words of a database error of an unknown form keep its message', path.join('utilities', 'provenance.js'), 'return UNKNOWN_DATABASE_ERROR', 'return text', ['the words of a missing field and of a failed read']],
  ['the words of a database error of an unknown form are no sentence when the code is on the error that is wrapped', path.join('utilities', 'provenance.js'), 'codesOf(error).some((code) => /^SQLITE/.test(code)) || ', '', ['the words of a missing field and of a failed read']],
  ['the words of a table that is locked name nothing', path.join('utilities', 'provenance.js'), '/^database table is locked$/', '/^(?!)database table is locked$/', ['the words of a missing field and of a failed read']],
  ['the words of a save that is full name nothing', path.join('utilities', 'provenance.js'), '/^database or disk is full$/', '/^(?!)database or disk is full$/', ['the words of a missing field and of a failed read']],
  ['the words of a failed read keep the second column of a constraint', path.join('utilities', 'provenance.js'), '[/^UNIQUE constraint failed: ([^\\s,]+(?:, [^\\s,]+)*)$/', '[/^UNIQUE constraint failed: ([^\\s,]+)$/', ['the words of a missing field and of a failed read']],
  ['the words of a failed read keep the tables of a link that does not match', path.join('utilities', 'provenance.js'), '/^foreign key mismatch -', '/^(?!)foreign key mismatch -', ['the words of a missing field and of a failed read']],
  ['the words of a failed read keep the rule of a check', path.join('utilities', 'provenance.js'), '/^CHECK constraint failed:', '/^(?!)CHECK constraint failed:', ['the words of a missing field and of a failed read']],
  ['the shortage rule starts counting packets on their way', path.join('utilities', 'colony-minerals.js'), 'state: stockState(values, exporting)', 'state: stockState({ ...values, stock: values.stock + values.inbound }, exporting)', ['a mineral shortage is']],
  ['the shortage rule wants two tons', path.join('utilities', 'colony-minerals.js'), 'if (needs - stock >= 1) {', 'if (needs - stock >= 2) {', ['a mineral shortage is']],
  ['the haul plan stops counting packets as held', path.join('utilities', 'haul-plan.js'), 'const held = mineral.stock + mineral.inbound', 'const held = mineral.stock', ['a hauling shortfall counts']],
  ['the haul plan measures the reserve against the stock alone', path.join('utilities', 'haul-plan.js'), 'mineral.reserve - Math.max(held, mineral.needs)', 'mineral.reserve - held', ['a hauling shortfall counts']],
  ['the MSP runway divides by upkeep', path.join('utilities', 'logistics.js'), '(values.stock + values.supply) / -values.net', '(values.stock + values.supply) / upkeep', ['the runway of a maintenance location']],
  ['a location that breaks even gets a runway', path.join('utilities', 'logistics.js'), 'net === null || net >= 0 ? null', 'net === null || net > 0 ? null', ['the runway of a maintenance location']],
  ['the net MSP is taken the wrong way round', path.join('utilities', 'logistics.js'), 'compute: (values) => values.production - values.upkeep', 'compute: (values) => values.upkeep - values.production', ['the runway of a maintenance location']],
  ['the mineral runway divides by the net itself', path.join('utilities', 'mineral-outlook.js'), '/ -values[\'yearly net\']', '/ values[\'yearly net\']', ['the runway of a mineral']],
  ['a mineral with no loss gets a number', path.join('utilities', 'mineral-outlook.js'), ' : Infinity) })', ' : 0) })', ['the runway of a mineral']],
  ['the RP left becomes the whole cost', path.join('utilities', 'research.js'), 'return isKnownNumber(left) ? left : null', 'return isKnownNumber(left) ? tech.cost : null', ['the RP left is']],
  ['banked points stop counting', path.join('utilities', 'research.js'), 'Math.max(0, tech.cost - banked)', 'tech.cost', ['the RP left is']],
  ['the time to pay multiplies instead of dividing', path.join('utilities', 'research.js'), 'values.left / values.rate', 'values.left * values.rate', ['the RP left is']],
  ['the failure rate stops growing with the years', path.join('utilities', 'design-rules.js'), 'const failureRate = Number(baseFailureChance) * year / 100', 'const failureRate = Number(baseFailureChance) / 100', ['the failure rate and the draw of maintenance life']],
]

const runChecks = async (modules) => {
  const results = []

  for (const [name, run] of synthetic(modules)) {
    let result

    try {
      result = await run()
    } catch (error) {
      result = `threw ${error.message}`
    }

    results.push([name, result])
  }

  return results
}

const RESULT_PREFIX = 'GLOSSARY-RESULT '

// The checks of one tree of the renderer's sources in a Node process of their own, as [[name, result]]: the rule registry is a module-level map, so rules a mutant overwrites would otherwise stay for every tree run after it.
const checksInChild = async (tree, ruleModules) => {
  const { code, stdout, stderr } = await runChild(__filename, [], { env: { GLOSSARY_TREE: tree, GLOSSARY_RULE_MODULES: JSON.stringify(ruleModules) } })
  const line = stdout.split('\n').find((row) => row.startsWith(RESULT_PREFIX))

  if (code !== 0 || !line) {
    throw new Error(`The checks of ${tree} ended with ${code}: ${stderr.trim().slice(0, 300)}`)
  }

  return JSON.parse(line.slice(RESULT_PREFIX.length))
}

const failedNames = (results) => results.filter(([, result]) => result !== true).map(([name]) => name)

// One mutation in a fresh process: [label, true or what is wrong, detail]. The checks it must break (each named by a part of the name) must be among those that fail.
const tryMutation = async ([label, file, from, to, expected], ruleModules) => {
  let directory

  try {
    directory = mutatedCopy(file, from, to)

    const results = await checksInChild(directory, ruleModules)
    const thrown = results.find(([, result]) => typeof result === 'string' && result.startsWith('threw '))
    if (thrown) return [label, `${thrown[0]} ${thrown[1]}`, '']
    const failed = failedNames(results)
    const missed = expected.filter((part) => !failed.some((name) => name.includes(part)))

    return [label, missed.length ? `does not break "${missed.join('", "')}"; the checks that fail: ${failed.join('; ') || 'none'}` : true, `${failed.length} checks fail`]
  } catch (error) {
    return [label, error.message, '']
  } finally {
    if (directory) {
      removeOwnedTemp(directory)
    }
  }
}

const run = async () => {
  if (process.env.GLOSSARY_TREE) {
    const tree = process.env.GLOSSARY_TREE
    const modules = await loadModules(path.join(tree, 'utilities'), JSON.parse(process.env.GLOSSARY_RULE_MODULES))

    console.log(RESULT_PREFIX + JSON.stringify(await runChecks(modules)))
    process.exit(0)
  }

  await require('./check-help-coverage').runCoverage(check)
  const ruleModules = ruleModuleNames(path.join(rendererDirectory, 'utilities'))

  // The mutations and the control run in children, side by side, while this process runs the checks of the real sources; the results print in order. A quick run has neither: the control repeats the checks of the real sources.
  const children = mutating() ? inParallel([...MUTATIONS, null], (mutation) => (mutation ? tryMutation(mutation, ruleModules) : checksInChild(rendererDirectory, ruleModules))) : null
  const modules = await loadModules(path.join(rendererDirectory, 'utilities'), ruleModules)

  for (const [name, result] of await runChecks(modules)) {
    check(name, result)
  }

  if (children) {
    const results = await children
    const control = results.pop()

    for (const [label, result, detail] of results) {
      check(`mutation caught: ${label}`, result, detail)
    }

    if (control instanceof Error) {
      throw control
    }

    const uncaught = failedNames(control)

    check('a fresh process on the unchanged sources passes every check', uncaught.length === 0 ? true : `fails ${uncaught.join('; ')}`)
  }

  console.log(`\n${checks - failures} of ${checks} checks passed`)
  process.exit(failures ? 1 : 0)
}

run().catch((error) => {
  console.error(error)
  process.exit(2)
})
