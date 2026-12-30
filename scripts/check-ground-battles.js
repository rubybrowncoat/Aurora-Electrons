/*
  Checks the ground battles of the Game Log: the classing of a race's ground combat messages, their grouping into battle windows, the totals with the ways a list can be read, and how far the log covers each window (src/renderer/utilities/ground-battles.js, the panel src/renderer/components/log/GroundBattles.vue, on the record of utilities/log-record.js, the window state of utilities/event-archive.js and the reading of mixins/log-reading.js).

  bun scripts/check-ground-battles.js

  Most cases are logs written here, in the texts the game writes, whose totals are worked out by hand beside them. They go through the real capture and merge of the event archive, so a gap, a late start, a cap and a second capture are the archive's own.
  - increments: the same increment captured twice, or held by the archive and the save, counts once; identical messages inside it count each; a game-master-only message never does;
  - battles: two battles at one colony, the pause of exactly one combat period, a logged outcome, a population that refuses to surrender, a pause bridged by another body's battle, two bodies of one system, increments that name no body;
  - coverage: a gap beside or inside a battle, a log that starts late, a cap that cut the archive, a failed read, the newest increment (complete, unlike the round not yet played), summaries that disagree, and a log with no ground message at all;
  - losses in no total: those of a battle's system during it or within one combat period of it stand beside it, one as near to two battles is tied to neither;
  - classes: boarding, a loss tied to nothing, a message alone in its increment, names that can be read twice or belong to both classes, an open increment;
  - quantities: the possible totals of a list, counters behind a misleading name, three figures kept apart, orbital support placed by the ship reports, rounds;
  - names: an opponent only where one race the race knows has every known class reported;
  - panel: rows, archive, race or save changed while the messages are read, or after, never leave the earlier battles on screen; a folded or hidden section reads nothing; a log window that cannot be read is named;
  - saves: over two played saves of an earlier line (artifacts/falryx-sequential-and-rollback, skipped where missing) and the 3.3 save with boarding actions, every message is in one place, and the totals equal counts made here from the rows with SQL and one pattern per number.
  Prints `N of N checks passed`; any failed check sets exit code 1. It plants no fault.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { instantiate, loadPage } = require('./lib/page-loader')
const { loadUtilities } = require('./lib/utilities')

const root = path.resolve(__dirname, '..')
const requireOf = (specifier) => `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`
const STUBS = {
  'electron-store': 'export default class Config { get store () { return {} } set store (value) {} get path () { return \'\' } get (key, fallback) { return fallback } }',
  dayjs: requireOf('dayjs'),
  'dayjs/plugin/utc.js': requireOf('dayjs/plugin/utc.js'),
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}

// ---------- the texts the game writes ----------

const PERIOD = 28800
const SOL = 11
const tail = (destroyed, shots = 100) => `   Shots ${shots}   Hits 50   Armour Penetrated 40   Destroyed ${destroyed}`
const list = (entries) => entries.map(([count, name]) => `  ${count}x ${name}`).join('')
const text = {
  attack: (body, entries) => [300, `Ground Attack Summary for ${body}:${list(entries)}`],
  boardingAttack: (ship, entries) => [300, `Boarding Combat Summary for ${ship}:${list(entries)}`],
  element: (name, target, destroyed, formation = '1st Tanks', type = 'Tank') => [304, `${formation} ${type} (${name}): Attack Report vs ${target}${tail(destroyed)}`],
  target: (target, destroyed) => [302, `Attack Report vs ${target}${tail(destroyed)}`],
  pair: (attacker, target, destroyed) => [306, `Attack Report for ${attacker} vs ${target}${tail(destroyed)}`],
  loss: (name, lost, formation = '1st Tanks', type = 'Tank') => [301, `${formation} ${type} (${name}):    Hits Taken ${lost}   Armour Penetrated ${lost}   Units Lost ${lost}   Remaining Units 7   Morale changed from 99.4 to 98`],
  losses: (body, entries) => [303, `Losses Suffered on ${body}: ${list(entries)}`],
  formationAttack: (formation, entries) => [307, `Attack Summary for ${formation}:  ${entries.map(([count, name]) => `${count}x ${name}  `).join('')}`],
  formationLosses: (formation, entries) => [308, `Losses Summary for ${formation}:  ${entries.map(([count, name]) => `${count}x ${name}  `).join('')}`],
  estimate: () => [314, 'Estimated Hostile Force (Error Range: 50%) Estimated Hostile Force:   Infantry 40   '],
  ship: (destroyed, target = 'Infantry') => [305, `CA-01 Bold (Bold): Attack Report vs ${target}${tail(destroyed, 0)}`],
  support: (destroyed, target = 'Infantry') => [309, `Orbital Support Report vs ${target}${tail(destroyed, 0)}`],
  supportSummary: (entries) => [330, `Orbital Support Summary:${list(entries)}`],
  boarding: (ship, destroyed, formation = 'Marines') => [220, `${formation} Squad (${ship}): Attack Report vs Crew${tail(destroyed)}`],
  outcome: (body) => [75, `Enemy forces on ${body} have been defeated and the enemy colony has been occupied.`],
  refusal: (body) => [75, `Enemy forces on ${body} have been defeated but the population refuses to surrender. Current occupation strength is 1,200. Required strength to force surrender is 3,400`],
}

// One combat round at a body as its messages: `destroyed` enemy units credited and `lost` own units, every summary agreeing.
const round = (body, destroyed, lost) => [
  text.estimate(),
  text.element(body, 'Infantry', destroyed),
  text.pair('Tank', 'Infantry', destroyed),
  text.target('Infantry', destroyed),
  ...(destroyed ? [text.formationAttack('1st Tanks', [[destroyed, 'Infantry']]), text.attack(body, [[destroyed, 'Infantry']])] : [text.formationAttack('1st Tanks', [])]),
  ...(lost ? [text.loss(body, lost), text.formationLosses('1st Tanks', [[lost, 'Tank']]), text.losses(body, [[lost, 'Tank']])] : []),
]

// A log: `entries` { [increment]: messages or { at, messages, place } } on increments of eight hours numbered from 1 (or at the times given), as the rows and the ledger a save holds. Every log runs from increment `first` to `last`, so what is observed is stated and not a side effect of the messages.
const UNPLACED = new Set([309, 330])
const logOf = (entries, { first = 1, last = 60, times = {}, length = PERIOD } = {}) => {
  const ledger = new Map()

  for (let id = first; id <= last; id++) {
    const [start, own] = times[id] || [(id - 1) * PERIOD, length]
    ledger.set(id, [id, start, own])
  }

  const rows = Object.entries(entries).flatMap(([id, messages]) => messages.map(([EventType, MessageText, over = {}]) => ({ IncrementID: Number(id), Time: ledger.get(Number(id))[1] + ledger.get(Number(id))[2], EventType, MessageText, SystemID: UNPLACED.has(EventType) ? 0 : SOL, PopulationID: 0, Xcor: UNPLACED.has(EventType) ? 0 : 5, Ycor: UNPLACED.has(EventType) ? 0 : 6, IDType: 0, SMOnly: 0, ...over })))

  return { rows, window: { first, ledger }, GameTime: ledger.get(last)[1] + ledger.get(last)[2] }
}

// ---------- the checks ----------

const checks = []
const check = (name, run) => checks.push({ name, run })
const skipped = []

const figuresOf = (battle) => [battle.figures.lost, battle.figures.ground, battle.figures.orbital]
const placesOf = (battle) => [battle.name, battle.increments[0].id, battle.increments[battle.increments.length - 1].id]
const causesOf = (result) => Object.fromEntries(result.apart.map((group) => [group.cause, group.messages]))

const readers = ({ g, a, l }) => {
  const recordOf = (source) => l.raceRecord(g.GROUND_TYPES, source)
  const read = (log, options = {}) => g.readGroundBattles(recordOf({ ...log, ...options }), { period: PERIOD })
  // The archive a race keeps after captures of the logs given, each cut to `cap` events.
  const archiveOf = (logs, cap = 100000) => logs.reduce((file, log) => a.mergeEvents(file, { races: [{ RaceID: 7, capture: a.captureOf(log.rows, log.window, log.GameTime) }] }, { cap, now: () => 0 }).file, {}).races[7]

  return { read, archiveOf, recordOf }
}

const register = (modules) => {
  const { g, a } = modules
  const { read, archiveOf, recordOf } = readers(modules)

  // ---- increments ----

  check('increments: an increment captured twice counts once', async () => {
    const early = logOf({ 10: round('Luna', 5, 2), 11: round('Luna', 4, 1) }, { last: 20 })
    const late = logOf({ 10: round('Luna', 5, 2), 11: round('Luna', 4, 1) }, { last: 40 })
    const once = await read(late)
    const twice = await read(late, { archive: archiveOf([early, late]) })

    assert.deepEqual([once, twice].map((result) => [result.messages, result.battles.length, ...figuresOf(result.battles[0])]), [[18, 1, 3, 9, null], [18, 1, 3, 9, null]])
  })

  check('increments: identical messages of one increment each count', async () => {
    const { battles: [battle] } = await read(logOf({ 10: [...round('Luna', 5, 2), ...round('Luna', 5, 2)] }))

    assert.deepEqual([...figuresOf(battle), battle.rounds, battle.checks.map((entry) => entry.relation)], [4, 10, null, 2, ['equal', 'equal', 'equal', 'equal', 'equal', 'equal']])
  })

  check('increments: the archive holds what the save dropped, and both make one battle', async () => {
    const early = logOf({ 10: round('Luna', 5, 2), 11: round('Luna', 4, 1) }, { last: 14 })
    const late = logOf({ 12: round('Luna', 3, 0) }, { first: 12, last: 40 })
    const [alone, joined] = [await read(late), await read(late, { archive: archiveOf([early]) })]

    assert.deepEqual([alone, joined].map(({ battles }) => battles.map((battle) => [...placesOf(battle), ...figuresOf(battle), battle.coverage.state])), [[['Luna', 12, 12, null, 3, null, 'partial']], [['Luna', 10, 12, 3, 12, null, 'observed']]])
  })

  check('increments: a game-master-only message is neither counted nor listed', async () => {
    const hidden = round('Luna', 50, 20).map(([type, message]) => [type, message, { SMOnly: 1 }])
    const log = logOf({ 10: [...round('Luna', 5, 2), ...hidden], 20: hidden })
    const [own, archived] = [await read(log), await read({ GameTime: log.GameTime }, { archive: archiveOf([log]) })]

    assert.deepEqual([own, archived].map((result) => [result.messages, result.apart.length, result.battles.map(figuresOf)]), [[9, 0, [[2, 5, null]]], [9, 0, [[2, 5, null]]]])
  })

  // ---- battles ----

  check('battles: two battles at one colony stay apart, each with its own totals', async () => {
    const { battles } = await read(logOf({ 10: round('Luna', 5, 2), 11: round('Luna', 4, 1), 30: round('Luna', 7, 3) }))

    assert.deepEqual(battles.map((battle) => [...placesOf(battle), battle.identity, ...figuresOf(battle)]), [['Luna', 30, 30, 'single', 3, 7, null], ['Luna', 10, 11, 'name', 3, 9, null]])
  })

  check('battles: a pause of exactly one period goes on, a second more ends the battle', async () => {
    const at = (pause) => logOf({ 10: round('Luna', 1, 0), 11: round('Luna', 2, 0) }, { last: 12, times: { 10: [9 * PERIOD, 100], 11: [9 * PERIOD + 100 + pause, 100], 12: [40 * PERIOD, 100] } })

    assert.deepEqual([(await read(at(PERIOD))).battles.length, (await read(at(PERIOD + 1))).battles.length], [1, 2])
  })

  check('battles: a logged outcome ends the battle of its own name only', async () => {
    const { battles } = await read(logOf({ 10: round('Luna', 5, 0), 11: [...round('Luna', 1, 0), text.outcome('Luna')], 12: round('Luna', 2, 0) }))

    assert.deepEqual(battles.map((battle) => [...placesOf(battle), battle.ended, battle.outcomes.length, battle.figures.ground]), [['Luna', 12, 12, false, 0, 2], ['Luna', 10, 11, true, 1, 6]])
  })

  check('battles: a population that refuses to surrender does not end the battle', async () => {
    const { battles } = await read(logOf({ 10: [...round('Luna', 5, 0), text.refusal('Luna')], 11: round('Luna', 2, 0) }))

    assert.deepEqual(battles.map((battle) => [...placesOf(battle), battle.ended, battle.outcomes.map((outcome) => outcome.closes)]), [['Luna', 10, 11, false, [false]]])
  })

  check('battles: another body\'s battle does not bridge a pause', async () => {
    const { battles } = await read(logOf({ 10: round('Luna', 1, 0), 12: round('Mars', 2, 0), 14: round('Luna', 4, 0) }, { times: { 10: [288000, 100], 11: [288100, 100], 12: [316900, 100], 13: [317000, 100], 14: [345800, 100], 15: [345900, 100] } }))

    assert.deepEqual(battles.map((battle) => [...placesOf(battle), battle.figures.ground]), [['Luna', 14, 14, 4], ['Mars', 12, 12, 2], ['Luna', 10, 10, 1]])
  })

  check('battles: an increment that names no body joins only the battle around it', async () => {
    const quiet = round('Luna', 0, 0)
    const bracketed = await read(logOf({ 10: round('Luna', 1, 0), 11: quiet, 12: round('Luna', 1, 0) }))
    const between = await read(logOf({ 10: round('Luna', 1, 0), 11: quiet, 12: round('Mars', 1, 0) }))
    const ended = await read(logOf({ 10: [...round('Luna', 1, 0), text.outcome('Luna')], 11: quiet, 12: round('Luna', 1, 0) }))

    assert.deepEqual([bracketed, between, ended].map(({ battles }) => battles.map((battle) => [...placesOf(battle), battle.inferred]).sort((one, two) => one[1] - two[1])), [[['Luna', 10, 12, 1]], [['Luna', 10, 10, 0], [null, 11, 11, 0], ['Mars', 12, 12, 0]], [['Luna', 10, 10, 0], [null, 11, 11, 0], ['Luna', 12, 12, 0]]])
  })

  check('battles: two bodies in one increment and system are not told apart by their place', async () => {
    const there = round('Mars', 4, 0).map(([type, message]) => [type, message, { Xcor: 90 }])
    const { battles } = await read(logOf({ 10: [...round('Luna', 5, 0), ...there] }))

    assert.deepEqual(battles.map((battle) => [battle.name, battle.identity, battle.figures.ground, battle.rounds, battle.increments[0].rounds.reason]), [[null, 'unknown', 9, null, 'places']])
  })

  check('battles: a name at two places in one increment stands for no body', async () => {
    const there = round('Luna', 4, 0).map(([type, message]) => [type, message, { Xcor: 90 }])
    const { battles } = await read(logOf({ 10: [...round('Luna', 5, 0), ...there], 30: round('Luna', 1, 0), 31: round('Mars', 1, 0) }))

    assert.deepEqual(battles.map((battle) => [battle.name, battle.identity, battle.increments[0].id]), [['Mars', 'single', 31], [null, 'collision', 30], [null, 'unknown', 10]])
  })

  check('battles: orbital support belongs to the battle within one period and stands alone beyond it', async () => {
    const support = [text.ship(4), text.support(4), text.supportSummary([[4, 'Infantry']])]
    const { battles } = await read(logOf({ 9: support, 10: round('Luna', 5, 0), 30: support }))

    assert.deepEqual(battles.map((battle) => [battle.kind, ...placesOf(battle), ...figuresOf(battle)]), [['orbital', null, 30, 30, null, null, 4], ['battle', 'Luna', 9, 10, null, 5, 4]])
  })

  // ---- coverage ----

  const stateOf = (battle) => [battle.coverage.state, ...battle.coverage.reasons]

  check('coverage: a battle with observed time on both sides is observed, and nothing more is claimed', async () => {
    assert.deepEqual(stateOf((await read(logOf({ 10: round('Luna', 5, 2) }))).battles[0]), ['observed'])
  })

  check('coverage: a gap beside a battle leaves it partial on that side', async () => {
    const before = logOf({ 10: round('Luna', 5, 2), 11: round('Luna', 5, 2) }, { last: 12 })
    const after = logOf({ 31: round('Luna', 4, 1), 40: round('Luna', 1, 0) }, { first: 30, last: 60 })
    const { battles, horizon } = await read(after, { archive: archiveOf([before]) })

    assert.deepEqual(battles.map((battle) => [battle.increments[0].id, ...stateOf(battle)]), [[40, 'observed'], [31, 'partial', 'start'], [10, 'partial', 'end']])
    assert.deepEqual(horizon.gaps, [{ from: 12 * PERIOD, to: 29 * PERIOD }])
  })

  check('coverage: a gap inside a battle is named, and its figures stay those of what was observed', async () => {
    const times = { 10: [9 * PERIOD, 1000], 11: [9 * PERIOD + 1000, 1000], 12: [9 * PERIOD + 12000, 1000], 13: [9 * PERIOD + 13000, 1000] }
    const before = logOf({ 10: round('Luna', 5, 2) }, { last: 11, times })
    const after = logOf({ 13: round('Luna', 4, 1) }, { first: 12, last: 40, times })
    const { battles } = await read(after, { archive: archiveOf([before]) })

    assert.deepEqual(battles.map((battle) => [...placesOf(battle), ...figuresOf(battle), battle.coverage.state, battle.coverage.reasons.includes('gap')]), [['Luna', 10, 13, 3, 9, null, 'partial', true]])
  })

  check('coverage: a log that starts at or just before a battle leaves its start open', async () => {
    const at = async (first) => stateOf((await read(logOf({ 10: round('Luna', 5, 2) }, { first }))).battles[0])

    // Increment 8 ends exactly one period before the battle, so a round in it would still be part of it, and as the oldest one it may have lost its messages.
    assert.deepEqual([await at(10), await at(9), await at(8), await at(7)], [['partial', 'start', 'head', 'identity'], ['partial', 'start'], ['partial', 'start'], ['observed']])
  })

  check('coverage: a battle without an outcome is open until the log reaches past the next possible round', async () => {
    const until = async (last) => stateOf((await read(logOf({ 10: round('Luna', 5, 2) }, { last }))).battles[0])

    // The next round needs more than one period: a log that ends exactly one period on cannot hold it yet.
    assert.deepEqual([await until(10), await until(11), await until(12)], [['partial', 'end'], ['partial', 'end'], ['observed']])
  })

  check('coverage: a cap that cut the archive into a battle says so', async () => {
    const log = logOf({ 10: round('Luna', 5, 2), 11: round('Luna', 4, 1), 12: round('Luna', 3, 0) }, { last: 40 })
    const archive = archiveOf([log], 16)
    const late = logOf({}, { first: 38, last: 60 })
    const { battles, horizon } = await read(late, { archive })

    assert.deepEqual([horizon.cut, ...battles.map((battle) => [...placesOf(battle), battle.figures.ground, battle.coverage.state, battle.coverage.reasons.includes('cut')])], [10 * PERIOD, ['Luna', 11, 12, 7, 'partial', true]])
    // The open save still reaches past the cut, so nothing is missing.
    assert.deepEqual((await read(log, { archive })).battles.map((battle) => [...placesOf(battle), battle.figures.ground, ...stateOf(battle)]), [['Luna', 10, 12, 12, 'observed']])
  })

  check('coverage: the round not yet played, a failed read and disagreeing summaries make a battle partial, the newest increment does not', async () => {
    const newest = await read(logOf({ 60: round('Luna', 5, 2) }))
    const ended = await read(logOf({ 60: [...round('Luna', 5, 2), text.outcome('Luna')] }))
    const log = logOf({ 10: round('Luna', 5, 2) })
    const failed = await read({ rows: [], window: null, GameTime: 9 * PERIOD + 10 }, { archive: archiveOf([log]), failed: new Error('locked') })
    const short = await read(logOf({ 10: round('Luna', 5, 2).filter(([type]) => type !== 303) }))

    assert.deepEqual([newest, ended, failed, short].map(({ battles: [battle] }) => stateOf(battle)), [['partial', 'end'], ['observed'], ['partial', 'failure'], ['partial', 'identity']])
  })

  check('coverage: no ground message is no figure, with the observed stretch, and no read is no stretch', async () => {
    const quiet = await read(logOf({}, { first: 5 }))
    const nothing = await read({ rows: [], window: null, GameTime: 0 })

    assert.deepEqual([quiet.battles.length, quiet.horizon.from, quiet.horizon.to, nothing.battles.length, nothing.horizon], [0, 4 * PERIOD, 60 * PERIOD, 0, null])
  })

  check('coverage: a figure with no report is null, a report of nothing is 0', async () => {
    const { battles: [battle] } = await read(logOf({ 10: [...round('Luna', 0, 0), text.loss('Luna', 0)] }))

    assert.deepEqual([battle.name, ...figuresOf(battle), battle.aside], [null, 0, 0, null, null])
  })

  // ---- classes ----

  check('classes: boarding messages are in no battle and no ground total', async () => {
    const boarded = [text.boarding('Bold', 90), text.boardingAttack('Bold', [[90, 'Crew']]), [302, `Bold Attack Report vs Crew${tail(90)}`], [306, `Bold Attack Report for Squad vs Crew${tail(90)}`], text.formationAttack('Marines', [[90, 'Crew']]), text.loss('Bold', 30, 'Marines', 'Squad'), text.losses('Bold', [[30, 'Squad']]), text.formationLosses('Marines', [[30, 'Squad']])]
    const result = await read(logOf({ 10: [...round('Luna', 5, 2), ...boarded], 30: boarded }))

    assert.deepEqual([result.boarding, result.apart.length, result.battles.map(figuresOf)], [16, 0, [[2, 5, null]]])
  })

  check('classes: a loss no attack report names is in no total, whatever its place', async () => {
    const result = await read(logOf({ 10: [...round('Luna', 5, 2), text.loss('Mars', 40, '9th Guards'), text.losses('Mars', [[40, 'Tank']]), text.formationLosses('9th Guards', [[40, 'Tank']])], 30: [text.loss('Luna', 8), text.losses('Luna', [[8, 'Tank']])] }))

    assert.deepEqual([causesOf(result), result.apart[0].lost, result.battles.map((battle) => [...figuresOf(battle), battle.aside.messages, battle.aside.lost])], [{ unnamed: 5 }, 48, [[2, 5, null, 3, 40]]])
  })

  check('classes: a name that can be read twice, or that a ship and a body share, settles nothing', async () => {
    const twice = await read(logOf({ 10: [text.element('Luna', 'Infantry', 5), text.attack('Luna', [[5, 'Infantry']]), text.loss('Luna', 3, '2nd Foot', 'Gunner (LMG)')] }))
    const shared = await read(logOf({ 10: [text.element('Luna', 'Infantry', 5), text.boarding('Luna', 1), text.loss('Luna', 3)] }))
    const nameless = await read(logOf({ 10: [text.boardingAttack('', [[1, 'Crew']]), text.losses('', [[3, 'Squad']])] }))

    assert.deepEqual([twice, shared, nameless].map(causesOf), [{ readings: 1 }, { mixed: 1 }, { unnamed: 1 }])
  })

  check('classes: a report that is both a ground and a boarding text is not counted', async () => {
    const result = await read(logOf({ 10: [...round('Luna', 5, 0), [302, `Attack Report vs Bold Attack Report vs Crew${tail(70)}`]] }))

    assert.deepEqual([causesOf(result), result.battles[0].figures.ground], [{ readings: 1 }, 5])
  })

  check('classes: a capture notice that reads as an element report settles no formation', async () => {
    const notice = [220, `Marines Squad (Bold): Attack Report vs Crew has been boarded and captured by X (Bold): Attack Report vs Crew${tail(1)}`]
    const result = await read(logOf({ 10: [notice, text.formationAttack('Marines', [[1, 'Crew']])] }))

    assert.deepEqual([result.boarding, causesOf(result)], [1, { mixed: 1 }])
  })

  check('classes: a formation name shared by the start of a longer one is settled only where both agree', async () => {
    const same = await read(logOf({ 10: [text.element('Luna', 'Infantry', 5, '1st'), text.element('Luna', 'Infantry', 5, '1st Guards'), text.formationAttack('1st', [[5, 'Infantry']])] }))
    const differ = await read(logOf({ 10: [text.element('Luna', 'Infantry', 5, '1st'), text.boarding('Bold', 5, '1st Guards'), text.formationAttack('1st', [[5, 'Infantry']])] }))

    assert.deepEqual([causesOf(same), causesOf(differ)], [{}, { mixed: 1 }])
  })

  check('classes: in the oldest increment a name settles nothing and a marked report stands, in the newest both do', async () => {
    const result = await read(logOf({ 10: round('Luna', 5, 2) }, { first: 10 }))
    const newest = await read(logOf({ 60: round('Luna', 5, 2) }))

    assert.deepEqual([causesOf(result), figuresOf(result.battles[0]), result.battles[0].increments[0].rounds], [{ open: 4 }, [null, 5, null], { count: null, reason: 'open' }])
    assert.deepEqual([causesOf(newest), figuresOf(newest.battles[0]), newest.battles[0].increments[0].rounds], [{}, [2, 5, null], { count: 1, reason: null }])
  })

  check('classes: a message alone in its increment is listed with its reason', async () => {
    const result = await read(logOf({ 10: [[299, '1st Tanks has achieved a breakthough in ground combat and is pressing the attack']] }))

    assert.deepEqual([result.messages, result.battles.length, causesOf(result)], [1, 0, { lone: 1 }])
  })

  // ---- losses in no total ----

  const losses = (lost, over = {}) => [text.loss('Luna', lost), text.losses('Luna', [[lost, 'Tank']])].map(([type, message]) => [type, message, over])

  check('losses: those between two rounds and within one period of the battle stand beside it, in no total', async () => {
    // The battle spans increments 10 to 12. Increment 8 ends one period before it, increment 7 two.
    const result = await read(logOf({ 7: losses(100), 8: losses(20), 10: round('Luna', 5, 2), 11: [...losses(3), ...losses(500, { SystemID: 12 })], 12: round('Luna', 4, 1), 13: [text.loss('Luna', 0)] }))
    const { battles: [battle] } = result

    assert.deepEqual([result.battles.length, ...placesOf(battle), ...figuresOf(battle)], [1, 'Luna', 10, 12, 3, 9, null])
    assert.deepEqual([battle.aside.messages, battle.aside.losses, battle.aside.lost, battle.aside.reasons, battle.shared], [5, 5, 23, ['unnamed'], null])
    assert.deepEqual([...new Set(battle.aside.rows.map((row) => row.increment[0]))], [13, 11, 8])
    assert.equal(result.apart[0].lost, 623)
  })

  check('losses: one as near to two battles is tied to neither and noted at both', async () => {
    // Two periods part the battles, so they are two, and increment 11 lies within one period of each.
    const { battles } = await read(logOf({ 10: round('Luna', 5, 2), 11: losses(4), 13: round('Luna', 4, 1), 14: losses(6) }))

    assert.deepEqual(battles.map((battle) => [battle.increments[0].id, battle.figures.lost, battle.aside && battle.aside.lost, battle.shared.lost]), [[13, 1, 6, 4], [10, 2, null, 4]])
  })

  check('losses: one inside two battles is noted at both, whichever battle its increment is part of', async () => {
    const earth = [text.loss('Earth', 4, '9th Guards'), text.losses('Earth', [[4, 'Tank']])]
    const { battles, apart } = await read(logOf({ 10: round('Earth', 5, 2), 11: [...round('Luna', 3, 1), ...earth], 12: round('Earth', 4, 1) }))

    assert.deepEqual(battles.map((battle) => [...placesOf(battle), battle.figures.lost, battle.aside, battle.shared.messages, battle.shared.lost]).sort(), [['Earth', 10, 12, 3, null, 2, 4], ['Luna', 11, 11, 1, null, 2, 4]])
    assert.equal(apart[0].lost, 4)
  })

  check('losses: another kind of message in no total does not reach beyond its own increment', async () => {
    const { battles: [battle] } = await read(logOf({ 10: round('Luna', 5, 2), 11: [text.formationAttack('9th Guards', [[5, 'Infantry']])] }))

    assert.equal(battle.aside, null)
  })

  // ---- quantities ----

  check('quantities: a list stands for every total its text allows, and never for one that is not there', () => {
    const totals = (type, message) => g.listTotals(type, message)

    assert.deepEqual([
      totals(...text.attack('Luna', [[9, 'Infantry'], [1, 'Decoy']])),
      totals(...text.attack('Luna', [[9, 'Infantry'], [10, 'Decoy']])),
      totals(...text.losses('Luna', [[5, 'Tank'], [5, 'Truck'], [2, 'Gun']])),
      totals(...text.formationLosses('1st', [[3, 'Tank']])),
      totals(...text.formationAttack('1st', [])),
      totals(...text.supportSummary([])),
      totals(300, 'Casualties Inflicted:  15x Crew'),
    ], [[9, 10], [9], [5, 7, 10, 12], [3], [0], [0], null])
  })

  check('quantities: a counter is the one that ends the text', async () => {
    const { battles: [battle] } = await read(logOf({ 10: [text.element('Luna', 'Tank Destroyed 99', 9), text.target('Tank Destroyed 99', 9), text.pair('Tank', 'Tank Destroyed 99', 9), text.attack('Luna', [[9, 'Tank Destroyed 99']]), text.loss('Luna', 4, 'Units Lost 50', 'Tank')] }))

    assert.deepEqual([battle.figures.lost, battle.figures.ground, battle.checks.filter((entry) => [302, 304, 306, 300].includes(entry.type)).map((entry) => entry.relation)], [4, 9, ['equal', 'equal', 'equal', 'equal']])
  })

  check('quantities: a list that can agree is not called equal, and one that cannot is called out', async () => {
    const withList = async (entries) => {
      const { battles: [battle] } = await read(logOf({ 10: [text.element('Luna', 'Infantry', 10), text.target('Infantry', 10), text.pair('Tank', 'Infantry', 10), text.attack('Luna', entries)] }))
      const found = battle.checks.find((entry) => entry.type === 300)

      return [found.low, found.high, found.relation]
    }

    assert.deepEqual([await withList([[9, 'Infantry'], [1, 'Decoy']]), await withList([[10, 'Infantry']]), await withList([[7, 'Infantry']]), await withList([[8, 'Infantry'], [1, 'Decoy']])], [[9, 10, 'possible'], [10, 10, 'equal'], [7, 7, 'unequal'], [8, 9, 'impossible']])
  })

  check('quantities: orbital totals go where the ship reports of the increment are, or nowhere', async () => {
    const one = [text.ship(4), text.support(4), text.supportSummary([[4, 'Infantry']])]
    const placed = await read(logOf({ 10: one }))
    const split = await read(logOf({ 10: [...one, [...text.ship(2), { SystemID: 12 }]] }))

    assert.deepEqual([placed.battles.map((battle) => battle.checks.map((entry) => entry.relation)), causesOf(placed)], [[['equal', 'equal', 'equal']], {}])
    assert.deepEqual([split.battles.map((battle) => [battle.system, battle.figures.orbital]).sort(), causesOf(split)], [[[11, 4], [12, 2]], { orbital: 2 }])
  })

  check('quantities: rounds are the hostile force estimates, and an increment without one shows none', async () => {
    const { battles: [battle] } = await read(logOf({ 10: [...round('Luna', 5, 0), ...round('Luna', 2, 0), ...round('Luna', 0, 0)], 11: round('Luna', 1, 0).filter(([type]) => type !== 314) }))

    assert.deepEqual([battle.rounds, battle.unseenRounds, battle.increments.map((entry) => entry.rounds)], [3, 1, [{ count: 3, reason: null }, { count: null, reason: 'none' }]])
  })

  // ---- names ----

  check('names: an opponent is named only where one known race has every known class reported', async () => {
    const { battles: [battle] } = await read(logOf({ 10: [...round('Luna', 5, 2), text.target('Dart', 1), text.target('Stranger', 1)] }))
    const opponent = (known) => g.opponentOf(battle, new Map(Object.entries(known).map(([name, races]) => [name, new Map(races)])))
    const [K, R, K2] = [[8, 'Karachi'], [9, 'Rakhas'], [10, 'Karachi']]

    assert.deepEqual(opponent({ Infantry: [K] }), { name: 'Karachi', matched: 1, classes: 3 })
    assert.deepEqual(opponent({ Infantry: [K, R], Dart: [K] }), { name: 'Karachi', matched: 2, classes: 3 })
    assert.deepEqual([opponent({ Infantry: [K, R] }), opponent({ Infantry: [K], Dart: [R] }), opponent({ Infantry: [K, K2] }), opponent({ 'Heavy Infantry': [K] }), opponent({})], [null, null, null, null, null])
  })

  check('names: what the race knows is read for the race alone', async () => {
    const { Database: Memory } = require('bun:sqlite')
    const db = new Memory(':memory:')

    db.exec('create table FCT_Game (GameID, MinGroundCombatPeriod); create table FCT_RaceSysSurvey (GameID, RaceID, SystemID, Name); create table FCT_AlienGroundUnitClass (GameID, AlienRaceID, ViewRaceID, Name); create table FCT_AlienRace (GameID, AlienRaceID, ViewRaceID, AlienRaceName)')
    db.exec('insert into FCT_Game values (1, 14400), (2, 5); insert into FCT_RaceSysSurvey values (1, 7, 11, \'Sol\'), (1, 8, 12, \'Hidden\'), (2, 7, 13, \'Elsewhere\')')
    db.exec('insert into FCT_AlienRace values (1, 8, 7, \'Karachi as known\'), (1, 7, 8, \'The race as seen\'), (1, 9, 7, \'Karachi as known\'), (2, 8, 7, \'Other game\'); insert into FCT_AlienGroundUnitClass values (1, 8, 7, \'Infantry\'), (1, 9, 7, \'Infantry\'), (1, 7, 8, \'Secret\')')

    const names = await g.readGroundNames({ query: async (sql) => [db.query(sql).all()] }, 1, 7)

    assert.deepEqual([names.period, [...names.systems], [...names.aliens].map(([name, races]) => [name, [...races]])], [14400, [[11, 'Sol']], [['Infantry', [[8, 'Karachi as known'], [9, 'Karachi as known']]]]])
    db.close()
  })

  check('names: another race\'s own log is matched by increment and system, never by name', async () => {
    const { battles: [battle] } = await read(logOf({ 10: round('Luna', 5, 2) }))
    const theirs = logOf({ 10: round('Moon of theirs', 2, 4), 30: round('Moon of theirs', 0, 9) })
    const record = recordOf(theirs)
    const side = g.otherSide(battle, { record, result: await g.readGroundBattles(record, { period: PERIOD }), period: PERIOD })
    const absent = logOf({ 30: round('Moon of theirs', 0, 9) })
    const absentRecord = recordOf(absent)

    assert.deepEqual([side.lost, side.messages, side.coverage.state], [4, 9, 'observed'])
    assert.equal(g.otherSide(battle, { record: absentRecord, result: await g.readGroundBattles(absentRecord, { period: PERIOD }), period: PERIOD }), null)
  })

  check('quantities: the classes fired on add up to the total under them', async () => {
    const { battles: [battle] } = await read(logOf({ 10: [...round('Luna', 5, 0), text.target('Dart', 3), text.ship(4), text.support(4)] }))
    const { targets, total } = g.battleParts(battle)

    assert.deepEqual([targets.map((target) => [target.name, target.ground && target.ground.destroyed, target.orbital && target.orbital.destroyed]), total.ground.destroyed, total.orbital.destroyed], [[['Infantry', 5, 4], ['Dart', 3, null]], 8, 4])
  })

  check('names: reading changes neither the archive nor the rows', async () => {
    const log = logOf({ 10: round('Luna', 5, 2) })
    const archive = archiveOf([log])
    const before = JSON.stringify([archive, log.rows])

    await read(log, { archive })
    assert.equal(JSON.stringify([archive, log.rows]) === before, true)
    assert.equal(a.recordEvents(archive), 9)
  })
}

// ---------- the panel ----------

const panelChecks = (component, { archiveOf }) => {
  // The panel with a database whose answers wait until they are let through: { vm, release, load }.
  const panelOf = (state) => {
    const waiting = []
    const database = (name) => ({ name, query: (sql) => new Promise((resolve) => waiting.push(() => resolve([/FCT_Game\./.test(sql) ? [{ MinGroundCombatPeriod: PERIOD }] : []]))) })
    const getters = { config: { get: (_key, fallback) => fallback }, GameTime: 60 * PERIOD, ...state, database: database('first') }

    state.rows.scope.database = getters.database

    const vm = instantiate(component, { $store: { getters, state: {} }, data: { rows: state.rows, archive: null, startYear: 2000, $emit: () => {} } })

    return { vm, getters, database, release: () => { waiting.splice(0).forEach((answer) => answer()) }, waiting }
  }
  const rowsOf = (entries, RaceID, windowFailed = null) => {
    const { rows, window } = logOf(entries)

    return Object.defineProperties(rows, { logWindow: { value: windowFailed ? null : window }, windowFailed: { value: windowFailed }, scope: { value: { database: null, GameID: 1, RaceID } } })
  }
  const until = async (ready) => {
    const end = Date.now() + 10000

    while (!ready()) {
      if (Date.now() > end) throw new Error('The panel did not get there in 10 s.')
      await new Promise((resolve) => setTimeout(resolve, 1))
    }
  }
  const shown = (vm) => (vm.pending ? 'pending' : vm.failed ? 'failed' : vm.model.battles.map((battle) => battle.name))

  check('panel: a race switched while the messages are read, or after, leaves none of the earlier battles', async () => {
    const mine = rowsOf({ 10: round('Luna', 5, 2) }, 7)
    const theirs = rowsOf({ 20: round('Mars', 5, 2) }, 8)
    const { vm, getters, release, waiting } = panelOf({ GameID: 1, RaceID: 7, rows: mine })
    const seen = []
    const first = vm.load()

    seen.push(shown(vm))
    await until(() => waiting.length)
    getters.RaceID = 8
    const early = vm.load()

    release()
    await Promise.all([first, early])
    seen.push(shown(vm))
    theirs.scope.database = getters.database
    vm.rows = theirs
    const second = vm.load()

    await until(() => waiting.length)
    release()
    await second
    seen.push(shown(vm))
    getters.RaceID = 7
    seen.push(shown(vm))
    assert.deepEqual(seen, ['pending', 'pending', ['Mars'], 'pending'])
  })

  check('panel: a save or an archive read again drops what was worked out from the one before', async () => {
    const { vm, getters, database, release, waiting } = panelOf({ GameID: 1, RaceID: 7, rows: rowsOf({ 10: round('Luna', 5, 2) }, 7) })
    const work = vm.load()

    await until(() => waiting.length)
    release()
    await work

    const seen = [shown(vm)]

    const first = getters.database

    getters.database = database('second')
    seen.push(shown(vm))
    // Rows of the save before are not worked out for the save open now, of the same game and race.
    vm.load()
    await new Promise((resolve) => setTimeout(resolve, 50))
    assert.deepEqual([waiting.length, shown(vm)], [0, 'pending'])
    getters.database = first

    const again = vm.load()

    await until(() => waiting.length)
    release()
    await again
    seen.push(shown(vm))
    vm.archive = { increments: [], spans: [], captures: [], conflicts: [], revision: 0 }
    seen.push(shown(vm))
    assert.deepEqual(seen, [['Luna'], 'pending', ['Luna'], 'pending'])
  })

  check('panel: a folded or hidden section reads nothing until it is opened', async () => {
    const rows = rowsOf({ 10: round('Luna', 5, 2) }, 7)

    for (const closed of ['sections/isFolded', 'sections/isHidden']) {
      const { vm, getters, release, waiting } = panelOf({ GameID: 1, RaceID: 7, rows, [closed]: () => true })

      vm.load()
      await new Promise((resolve) => setTimeout(resolve, 50))
      assert.deepEqual([waiting.length, shown(vm)], [0, 'pending'])
      getters[closed] = () => false

      const work = vm.load()

      await until(() => waiting.length)
      release()
      await work
      assert.deepEqual(shown(vm), ['Luna'])
    }
  })

  check('panel: a log window that cannot be read is named, and only the archive is shown', async () => {
    const log = logOf({ 20: round('Mars', 5, 2) })
    const { vm, release, waiting } = panelOf({ GameID: 1, RaceID: 7, rows: rowsOf({ 10: round('Luna', 5, 2) }, 7, new Error('disk I/O error')) })

    vm.archive = archiveOf([log])

    const work = vm.load()

    await until(() => waiting.length)
    release()
    await work
    assert.deepEqual([shown(vm), Boolean(vm.windowFailure), vm.model.horizon.failures.length], [['Mars'], true, 1])
  })

  check('panel: a failed read shows as failed, never as no battles', async () => {
    const { vm, getters } = panelOf({ GameID: 1, RaceID: 7, rows: rowsOf({ 10: round('Luna', 5, 2) }, 7) })

    getters.database = { query: () => Promise.reject(new Error('database is locked')) }
    vm.rows.scope.database = getters.database
    await vm.load()
    assert.deepEqual([shown(vm), vm.model], ['failed', null])
  })
}

// ---------- the saves ----------

const FALRYX = path.join(root, 'artifacts', 'falryx-sequential-and-rollback')
const TYPES = [75, 220, 299, 300, 301, 302, 303, 304, 305, 306, 307, 308, 309, 314, 330]
// The battles of two races of the played campaign as [increments from, to, system, outcomes], read off the saves' own rows by hand: where the attack reports of a system pause for longer than eight hours or name another body, and where the outcome is logged.
const PLAYED = [
  { file: 'AuroraDB-2794985390.db', race: 791, battles: [[358233, 358233, 21803], [358638, 358654, 21625], [358689, 358747, 21625], [358781, 359192, 21625]], twoAt: 21625 },
  { file: 'AuroraDB-2713949950.db', race: 785, battles: [[357139, 357166, 21692], [357284, 357286, 21692], [357518, 357521, 21692], [358005, 358074, 21692]], twoAt: 21692 },
]

const saveChecks = ({ g, a, l }) => {
  const readSave = async (file, game, race) => {
    const db = new Database(file, { readonly: true })
    const database = { query: async (sql) => [db.query(sql).all()] }
    const window = await a.readLogWindow(database, game)
    const rows = db.query(`select IncrementID, Time, EventType, MessageText, SystemID, PopulationID, Xcor, Ycor, IDType, SMOnly from FCT_GameLog where GameID = ${game} and RaceID = ${race} and EventType in (${TYPES.join(', ')})`).all()
    const { MinGroundCombatPeriod } = db.query(`select MinGroundCombatPeriod from FCT_Game where GameID = ${game}`).get()
    const result = await g.readGroundBattles(l.raceRecord(g.GROUND_TYPES, { rows, window, GameTime: 0 }), { period: MinGroundCombatPeriod })

    return { db, rows, result }
  }
  // The independent count: SQL picks the rows, one pattern reads the number.
  const total = (db, where, pattern) => db.query(`select MessageText as text from FCT_GameLog where ${where}`).all().reduce((sum, row) => {
    const match = pattern.exec(row.text)

    return { rows: sum.rows + 1, units: sum.units + (match ? Number(match[1]) : 0) }
  }, { rows: 0, units: 0 })
  const LOST = /Units Lost (\d+)/
  const DESTROYED = /Destroyed (\d+)$/

  PLAYED.forEach(({ file, race, battles, twoAt }) => {
    const saved = path.join(FALRYX, file)
    const label = `saves: ${file} race ${race}`

    if (!fs.existsSync(saved)) {
      skipped.push(`${label}: ${file} is not in artifacts/`)
      return
    }

    let read = null
    const once = () => (read = read || readSave(saved, 141, race))
    const own = `GameID = 141 and RaceID = ${race}`

    check(`${label}: every message is in one battle, apart, or boarding`, async () => {
      const { db, rows, result } = await once()
      const { count } = db.query(`select count(*) as count from FCT_GameLog where ${own} and EventType in (${TYPES.join(', ')})`).get()
      const listed = result.battles.reduce((sum, battle) => sum + battle.messages, 0) + result.apart.reduce((sum, group) => sum + group.messages, 0) + result.boarding

      assert.ok(count > 4000, `the save holds the messages (${count})`)
      assert.deepEqual([rows.length, result.messages, listed], [count, count, count])
    })

    check(`${label}: the totals of all battles and of what is apart are the totals of the rows`, async () => {
      const { db, result } = await once()
      const sum = (values) => values.reduce((all, value) => all + (value || 0), 0)
      const rowsOf = (type) => sum(result.battles.map((battle) => battle.rows.filter((row) => row.type === type).reduce((all, row) => all + row.copies, 0))) + sum(result.apart.map((group) => (group.types.find((entry) => entry.type === type) || { count: 0 }).count))
      const lost = total(db, `${own} and EventType = 301`, LOST)
      const target = total(db, `${own} and EventType = 302`, DESTROYED)
      const ship = total(db, `${own} and EventType = 305`, DESTROYED)

      assert.deepEqual([sum(result.battles.map((battle) => battle.figures.lost)) + sum(result.apart.map((group) => group.lost)), sum(result.battles.map((battle) => battle.figures.ground)), sum(result.battles.map((battle) => battle.figures.orbital))], [lost.units, target.units, ship.units])
      assert.deepEqual([301, 302, 305].map(rowsOf), [lost.rows, target.rows, ship.rows])
    })

    check(`${label}: each battle holds the increments and the totals the rows of its stretch give`, async () => {
      const { db, result } = await once()

      battles.forEach(([from, to, system]) => {
        const battle = result.battles.find((entry) => entry.increments[0].id === from)
        const where = `${own} and SystemID = ${system} and IncrementID between ${from} and ${to}`
        const { rounds } = db.query(`select count(*) as rounds from FCT_GameLog where ${where} and EventType = 314`).get()

        assert.ok(battle, `a battle starts at increment ${from}`)
        assert.deepEqual([battle.increments[battle.increments.length - 1].id, battle.system, battle.figures.lost, battle.figures.ground, battle.figures.orbital || 0, battle.rounds], [to, system, total(db, `${where} and EventType = 301`, LOST).units, total(db, `${where} and EventType = 302`, DESTROYED).units, total(db, `${where} and EventType = 305`, DESTROYED).units, rounds])
      })
      assert.ok(result.battles.filter((battle) => battle.system === twoAt).length >= 3, 'several battles in one system')
    })
  })

  const line = path.join(root, 'saves', 'AuroraDB-330-thexruler-terraforming.db')

  if (!fs.existsSync(line)) {
    skipped.push('saves: the 3.3 save with boarding actions is not in saves/')
    return
  }

  check('saves: the boarding actions of the 3.3 save are no ground battle', async () => {
    const { db, result } = await readSave(line, 161, 909)
    const { count } = db.query(`select count(*) as count from FCT_GameLog where GameID = 161 and RaceID = 909 and EventType in (${TYPES.join(', ')})`).get()

    assert.ok(count > 0, 'the save holds boarding messages')
    assert.deepEqual([result.battles.length, result.apart.length, result.boarding], [0, 0, count])
  })
}

const main = async () => {
  const loaded = await loadUtilities(['ground-battles', 'event-archive', 'log-record'], { stubs: STUBS })
  const modules = { g: loaded['ground-battles'], a: loaded['event-archive'], l: loaded['log-record'] }
  let passed = 0

  // Failed until every check has run: a check that waits for an answer that never comes ends the process early.
  process.exitCode = 1
  register(modules)
  panelChecks(await loadPage('components/log/GroundBattles', { stubs: STUBS }), readers(modules))
  saveChecks(modules)
  skipped.forEach((reason) => console.log(`SKIP ${reason}`))

  for (const { name, run } of checks) {
    try {
      await run()
      passed++
    } catch (error) {
      console.log(`FAIL ${name}\n${error.message}`)
    }
  }

  process.exitCode = passed === checks.length ? 0 : 1
  console.log(`${passed} of ${checks.length} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
