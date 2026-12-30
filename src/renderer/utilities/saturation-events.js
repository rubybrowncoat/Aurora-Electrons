// The combat events of the game log as typed records: missile launches, missile contacts, point defence, decoys, impacts and damage. Pure: an event of the race's own log in, a record out with the raw text kept. The texts carry the names the race's own log has, and nothing here looks one up elsewhere, so a record says no more about another race than its message does.
//
// The game writes one combat pass several times over (a row per attack, a point defence summary, a report per damaged ship), so every record has a `kind`, and a total is taken inside one kind only. `restates` of a kind names the kinds whose rows it counts again.
//
// A figure is a number the text states, or a 0 where the game leaves a clause out only when its figure is zero. A stated figure the game writes without its last part is also in `least`. A figure the message does not give is in `unavailable` with no value, never 0.
//
// The game writes whole texts, and one cut by a copy is unparsed where the cut shows. Inside its last number, or before a clause the game may leave out, a cut leaves a text like any other, and its figures are read as they stand.

import { rowFingerprint } from './event-archive'
import { roundToDecimal } from './math'

// Raise it when a text is read differently, so that a stored total can be told from one of another reading.
export const PARSER_VERSION = 1

// What each count counts.
export const METRICS = Object.freeze({
  missilesLaunched: 'missiles launched',
  missilesSeen: 'missiles of one salvo contact when the message was written',
  missilesLost: 'own missiles that destroyed themselves',
  missilesSearching: 'own missiles that lost their target and fly on',
  shots: 'weapon shots',
  interceptors: 'interceptor missiles that reached the salvo',
  warheads: 'warheads that reached the target',
  missiles: 'missiles that reached the target',
  missilesHit: 'hits on missiles, without the hits on their decoys',
  missilesDestroyed: 'missiles destroyed',
  missileDecoyHits: 'hits on decoys the missiles carry',
  reportedKills: 'hits on missiles the summary calls kills, more than the missiles destroyed where ordered fire overshot',
  overkillShots: 'shots at missiles already destroyed',
  shipDecoyHits: 'hits drawn off by decoys a ship launched',
  hits: 'hits on the target',
  shieldHits: 'hits stopped by shields',
  armourHits: 'hits stopped by armour',
  penetratingHits: 'hits through the armour',
  impacts: 'detonations or beam impacts seen by sensors',
  shieldDamage: 'points of shield damage',
  armourDamage: 'points of armour damage',
  damage: 'points of damage',
  componentsHit: 'ship components hit',
  crewCasualties: 'crew lost',
  groundUnitsHit: 'ground units hit',
  groundUnitsDestroyed: 'ground units destroyed',
  civilianDeaths: 'civilians killed',
  installationsDestroyed: 'installations destroyed',
  slipwaysDestroyed: 'slipways destroyed',
})

const LAYERS = ['shieldHits', 'armourHits', 'penetratingHits']
const STRUCK = [...LAYERS, 'shipDecoyHits']
const COLONY = ['groundUnitsHit', 'groundUnitsDestroyed', 'civilianDeaths', 'installationsDestroyed', 'slipwaysDestroyed']
const DEFENCE = ['pd-beam', 'pd-fighter', 'pd-ground', 'pd-interceptor']
const FIRE = ['fire-beam', 'fire-fighter', 'fire-ground', 'fire-missile']
const RECEIVED = ['received-beam', 'received-ground', 'received-missile']

const kind = (side, sums, { restates = [], rate = null, asOf = null } = {}) => Object.freeze({ side, sums: Object.freeze(sums), restates: Object.freeze(restates), rate: rate && Object.freeze(rate), asOf })

// What the counters of a ship's report count. The game clears them at the start of every increment and of some passes, and writes a report only when there was damage.
const COUNTERS = 'since the counters of the ship were last cleared'

// The kinds of record. `side`: 'out' the race's own fire, 'in' fire at the race, 'own' its own ships and missiles, 'seen' what it saw, whoever fired: the report on a target adds the hits of every race that attacked it. `sums`: the counts that may be added over the records of the kind. `rate`: the two counts whose quotient is a rate, only where every message states both. `asOf`: the counts are a state as observed, of which no sum and no difference says what an interval brought, and what they count. The hits of an attack are stated only when there were none or the target was destroyed, so attacks add their hits by layer and no plain hits.
export const KINDS = Object.freeze({
  launch: kind('out', ['missilesLaunched']),
  'launch-interceptor': kind('out', ['missilesLaunched']),
  'launch-held': kind('own', []),
  'no-missiles': kind('own', []),
  'no-decoys': kind('own', []),
  'wrong-ordnance': kind('own', []),
  'target-lost': kind('own', ['missilesSearching']),
  'self-destruct': kind('own', ['missilesLost']),
  'salvo-contact': kind('seen', [], { asOf: 'when the message was written' }),
  'pd-beam': kind('out', ['shots', 'missilesDestroyed', 'missileDecoyHits'], { rate: ['missilesDestroyed', 'shots'] }),
  'pd-fighter': kind('out', ['shots', 'missilesDestroyed', 'missileDecoyHits'], { rate: ['missilesDestroyed', 'shots'] }),
  'pd-ground': kind('out', ['shots', 'missilesDestroyed', 'missileDecoyHits'], { rate: ['missilesDestroyed', 'shots'] }),
  'pd-interceptor': kind('out', ['interceptors', 'warheads', 'missilesHit', 'missilesDestroyed', 'missileDecoyHits'], { rate: ['missilesDestroyed', 'warheads'] }),
  'fire-at-salvo': kind('out', ['shots', 'missilesHit', 'missileDecoyHits'], { rate: ['missilesHit', 'shots'] }),
  'pd-holder': kind('out', []),
  'pd-summary': kind('out', ['shots', 'reportedKills', 'missileDecoyHits', 'overkillShots'], { restates: ['pd-beam', 'pd-fighter', 'pd-ground', 'fire-at-salvo', 'launch-interceptor'] }),
  'fire-beam': kind('out', ['shots', ...STRUCK, ...COLONY]),
  'fire-fighter': kind('out', ['shots', ...STRUCK, ...COLONY]),
  'fire-ground': kind('out', ['shots', ...STRUCK, ...COLONY]),
  'fire-missile': kind('out', ['warheads', 'missiles', ...STRUCK, ...COLONY]),
  bombardment: kind('out', ['civilianDeaths', 'installationsDestroyed'], { restates: FIRE }),
  'target-report': kind('seen', [], { restates: [...FIRE, 'ram'], asOf: COUNTERS }),
  ram: kind('out', ['damage', ...STRUCK]),
  'received-beam': kind('in', ['shots', ...STRUCK, ...COLONY]),
  'received-ground': kind('in', ['shots', ...STRUCK]),
  'received-missile': kind('in', ['missiles', ...STRUCK, ...COLONY]),
  'received-flak': kind('in', [...STRUCK]),
  'received-ram': kind('in', ['damage', ...STRUCK]),
  'destroyed-ship-attack': kind('in', [], { restates: [...RECEIVED, 'received-ram'] }),
  'side-damage': kind('in', ['damage', 'armourDamage', ...COLONY]),
  'ship-report': kind('own', [], { restates: [...RECEIVED, 'received-flak', 'received-ram', 'side-damage'], asOf: COUNTERS }),
  'ship-destroyed': kind('own', []),
  'seen-impact': kind('seen', ['impacts'], { restates: [...DEFENCE, 'fire-at-salvo', ...FIRE, ...RECEIVED] }),
  'seen-explosion': kind('seen', []),
})

// ---- The texts -----------------------------------------------------------------------------------------------------

// The game writes its texts with a comma for thousands and a point for decimals whatever the player's system uses, and joins clauses with runs of spaces, read here as any white space.
const INT = '\\d+'
const GROUPED = '\\d{1,3}(?:,\\d{3})+|\\d+'
const DECIMAL = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?'
const PERCENT = `-?(?:${DECIMAL})|NaN`
const SALVO = 'Salvo ID ?\\d+'

// A label with its number, under a name where the number is a count and without one where the text only has to have it.
const clause = (label, name, number = INT, after = '') => `\\s+${label} (${name ? `?<${name}>` : '?:'}${number})${after}`
const maybe = (text) => `(?:${text})?`

const RANGE = clause('Range', null, GROUPED, ' km')
const CHANCE = clause('Chance to Hit', null, PERCENT, '%')
const PER_HIT = clause('Damage per Hit', null, DECIMAL)
const DESTROYED = `${clause('Missiles Destroyed', 'missilesDestroyed')}${maybe(clause('Decoys Destroyed', 'missileDecoyHits'))}`
const LAYER_HITS = `${maybe(clause('Shield Hits', 'shieldHits'))}${maybe(clause('Armour Hits', 'armourHits'))}${maybe(clause('Penetrating Hits', 'penetratingHits'))}`
const OUTCOME = `(?:\\s+(?<none>No hits)|\\s+The target was destroyed by (?<lethal>${INT}) hits|${LAYER_HITS})${maybe(clause('Ship Decoy Hits', 'shipDecoyHits'))}`
const SPEED = clause('New Target Speed', null, GROUPED, ' km/s')
const YARD = `\\s+Slipways Destroyed: (?<slipwaysDestroyed>${INT})|\\s+(?<yard>Shipyard Destroyed)`
const LIST = '\\s+Destroyed Installations:(?<installations>(?:\\s+\\D+? \\d+(?:\\.\\d+)?)+)'
const COLONY_FIRED = `(?:${YARD}|${maybe(`\\s+Chance to Hit: (?:${PERCENT})%(?:\\s+No Ground Units Hit|\\s+Ground Units Hit (?<groundUnitsHit>${GROUPED}))`)}${maybe(clause('Ground Units Destroyed', 'groundUnitsDestroyed', GROUPED))}${maybe(clause('Estimated Civilian deaths', 'deathsMillions', DECIMAL, 'm'))}${maybe(clause('Destroyed Installations:', 'installationsDestroyed', GROUPED))})`
const COLONY_RECEIVED = `(?:${YARD}|${maybe(`\\s+Ground Units Hit\\s+(?<groundUnitsHit>${GROUPED})`)}${maybe(clause('Ground Units Destroyed', 'groundUnitsDestroyed', GROUPED))}${maybe(clause('Civilian deaths', 'civilianDeaths', GROUPED))}${maybe(LIST)})`
const REPORT_HITS = `${maybe(clause('Total Hits', 'hits'))}${LAYER_HITS}${maybe(clause('Decoy Hits', 'shipDecoyHits'))}`

// Between the launching ship and its missiles, with their number.
const LAUNCHED = / has launched (\d+)x /g

// A shape is one form of text: the kind it gives, the pattern of the whole text (`head` is the part that holds the names), `names` the parts of the head in order with the `marks` between them, `counts` the figures the kind states and `opening` how a text of this form begins, so that one cut short is told from an unknown one. `attribution` 'partial' is a text that names one side only and 'none' one that names neither. `actor` is what a ship's name must look like where the text may also name none. `hides` are the kinds of which the loss the text tells of may have kept other rows out of the log.
const shape = (id, kindId, pattern, { names = [], marks = [], target = null, targetKind = null, counts = [], opening, attribution = 'named', actor = null, hides = [] }) => Object.freeze({ id, kind: kindId, pattern: new RegExp(`^${pattern}$`), names, marks, target, targetKind, counts, opening, attribution, actor, hides })

// A ship's name is its hull's abbreviation, a number where the race uses hull numbers, a space and the name.
const SHIP_NAME = /^\S* \S/

const HEAD = '(?<head>.+?)'
const SALVO_HEAD = `(?<head>.+? attacked ${SALVO} with .+?)\\.`
const IS_SALVO = new RegExp(`^${SALVO}$`)
const ATTACK = { names: ['actor', 'target', 'weapon'], marks: [' attacked ', ' with '], opening: / attacked / }
const ATTACKED_BY = { names: ['target', 'actor'], marks: [' attacked by '], opening: / attacked by / }

const beamShapes = (kindId) => [
  shape('beam-ship', kindId, `${HEAD}\\.${RANGE}${CHANCE}${clause('Shots', 'shots')}${PER_HIT}${OUTCOME}${SPEED}`, { ...ATTACK, targetKind: 'ship', counts: ['shots', 'hits', ...STRUCK] }),
  shape('beam-colony', kindId, `${HEAD}\\.${clause('Shots', 'shots')}${PER_HIT}${COLONY_FIRED}`, { ...ATTACK, targetKind: 'colony', counts: ['shots', ...COLONY] }),
]

const MISSILE_FROM = { names: ['weapon', 'actor', 'target'], marks: [' from ', ' attacked '], opening: /^\d+x .* attacked / }
const MISSILE_ALONE = { names: ['weapon', 'target'], marks: [' attacked '], opening: /^\d+x .* attacked /, attribution: 'partial' }
const MISSILE_SHIP = `(?<warheads>${INT})x ${HEAD}\\.${CHANCE}${PER_HIT}${OUTCOME}${SPEED}`
const MISSILE_COLONY = `(?<missiles>${INT})x ${HEAD}\\.${PER_HIT}${COLONY_FIRED}`

const missileShapes = (words) => [
  shape('missile-ship', 'fire-missile', MISSILE_SHIP, { ...words, targetKind: 'ship', counts: ['warheads', 'hits', ...STRUCK] }),
  shape('missile-colony', 'fire-missile', MISSILE_COLONY, { ...words, targetKind: 'colony', counts: ['missiles', ...COLONY] }),
]

const beamDefence = (kindId) => [
  shape('beam-salvo', kindId, `${SALVO_HEAD}${RANGE}${CHANCE}${clause('Shots', 'shots')}${DESTROYED}`, { ...ATTACK, target: IS_SALVO, targetKind: 'salvo', counts: ['shots', 'missilesDestroyed', 'missileDecoyHits'] }),
]

const INTERCEPT = `${CHANCE}${maybe(clause('Warheads', 'warheads'))}${clause('Missiles Hit', 'missilesHit')}${DESTROYED}`
const ELECTRONIC = '(?:\\s+\\(Electronic Damage\\))?'

const SALVO_CONTACT = /^(?:New|Updated) \w* ?Salvo contact:/

const CONTACT_SHAPES = [shape('contact', 'salvo-contact', `(?:New|Updated) \\w+ Salvo contact:\\s+(?<head>\\[.*?\\])(?:\\s+Size (?:${GROUPED}) Missile x(?<seen>${INT})\\s+\\(Salvo ID ?(?<salvo>${INT})\\)|\\s+(?<seenAlone>${INT})x)?.*?\\s+(?:${GROUPED}) km/s`, { names: ['actor'], targetKind: 'salvo', counts: ['missilesSeen'], opening: SALVO_CONTACT, attribution: 'partial' })]

const DESTROYED_ATTACK = { counts: LAYERS, targetKind: 'ship' }

// The forms each event type holds. A type absent here is no part of the report.
const SHAPES = new Map([
  [15, [
    shape('launch', 'launch', `(?<head>.+? has launched ${INT}x .+? from .+? targeted on .+)\\.${RANGE}${clause('Estimated Chance to Hit', null, PERCENT, '%')}`, { names: ['actor', 'weapon', 'launcher', 'target'], marks: [LAUNCHED, ' from ', ' targeted on '], counts: ['missilesLaunched'], opening: / has launched / }),
    shape('launch-held', 'launch-held', `${HEAD} as there was no chance to hit the target`, { names: ['actor', 'weapon'], marks: [' did not launch '], opening: / did not launch / }),
  ]],
  [16, [
    shape('no-missiles', 'no-missiles', `${HEAD} as no missiles of the required type are available in the ship's magazines\\.`, { names: ['actor', 'weapon'], marks: [/ cannot laun?ch a /g], opening: / cannot laun?ch a / }),
    shape('no-decoys', 'no-decoys', `${HEAD} as no decoys of the required type are available`, { names: ['actor', 'weapon'], marks: [/ cannot laun?ch a /g], opening: / cannot laun?ch a / }),
  ]],
  [27, [shape('destroyed', 'ship-destroyed', `${HEAD} has suffered a catastrophic failure and exploded!(?:\\s+Loss of Cargo:\\s+\\S.*)?`, { names: ['target'], targetKind: 'ship', opening: / has suffered a catastrophic failure/, attribution: 'partial' })]],
  [28, [
    shape('ship-report', 'ship-report', `${HEAD} Damage Report:${REPORT_HITS}(?:\\s+(?<gone>Ship Destroyed)|${maybe(clause('Shield Damage', 'shieldDamage', DECIMAL))}${maybe(clause('Armour Damage', 'armourDamage'))}${maybe(clause('Components Hit', 'componentsHit'))}(?:\\s+Components Destroyed:\\s+\\d+x .+?)?${maybe(clause('Crew Casualties', 'crewCasualties'))}${maybe(clause('Current Shields', null, PERCENT, '%'))}${clause('Current Armour', null, PERCENT, '%')}${clause('Maximum Speed', null, GROUPED, ' km/s')}(?:\\s+\\(Detached from parent fleet due to damage\\))?)`, { names: ['target'], targetKind: 'ship', counts: ['hits', ...STRUCK, 'shieldDamage', 'armourDamage', 'componentsHit', 'crewCasualties'], opening: / Damage Report:/, attribution: 'partial' }),
    shape('target-report', 'target-report', `${HEAD} Attack Report:${REPORT_HITS}(?:\\s+(?<gone>Target Destroyed))?`, { names: ['target'], targetKind: 'ship', counts: ['hits', ...STRUCK], opening: / Attack Report:/, attribution: 'partial' }),
  ]],
  [52, [
    shape('self-destruct', 'self-destruct', `(?<missilesLost>${INT})x ${HEAD} has no target and no onboard sensors and will therefore self-destruct`, { names: ['weapon'], counts: ['missilesLost'], opening: / has no target/ }),
    shape('target-lost', 'target-lost', `(?<missilesSearching>${INT})x ${HEAD} cannot locate its target\\. it will continue to the last known target location and use onboard sensors to search for a new target`, { names: ['weapon'], counts: ['missilesSearching'], opening: / cannot locate its target/ }),
  ]],
  [200, [shape('stranded', 'self-destruct', `A salvo with (?<missilesLost>${INT})x ${HEAD} has no sensors, no second stage and no method of movement\\. Therefore it has self-destructed`, { names: ['weapon'], counts: ['missilesLost'], opening: /^A salvo with / })]],
  [285, [
    shape('impact', 'seen-impact', `New Combat Contact:\\s+(?<impacts>${GROUPED})x (?<head>(?:Surface )?(?:Energy Weapon Impact|Nuclear Detonation)): Strength (?:${DECIMAL})`, { names: ['weapon'], counts: ['impacts'], opening: /^New Combat Contact:/, attribution: 'none' }),
    shape('secondary', 'seen-explosion', `New Combat Contact:\\s+(?<head>Secondary (?:Magazine|Power System) Explosion): Strength (?:${DECIMAL})`, { names: ['weapon'], opening: /^New Combat Contact:/, attribution: 'none' }),
  ]],
  [294, [
    shape('acid', 'side-damage', `${HEAD} suffered internal damage as a result of previous acid-based attacks\\.${clause('Total Damage', 'damage', DECIMAL)}`, { names: ['target'], targetKind: 'ship', counts: ['damage'], opening: / suffered internal damage/, attribution: 'partial' }),
    shape('acid-armour', 'side-damage', `${HEAD} has suffered (?<armourDamage>${INT}) armour damage as a result of previous attacks from acid-based weapons\\.`, { names: ['target'], targetKind: 'ship', counts: ['armourDamage'], opening: / has suffered /, attribution: 'partial' }),
  ]],
  [326, [shape('wrong-ordnance', 'wrong-ordnance', `${HEAD} as the ordnance is too large for the launcher\\.`, { names: ['actor', 'weapon'], marks: [/ cannot laun?ch a /g], opening: / cannot laun?ch a / })]],
  [331, beamDefence('pd-beam')],
  [332, [shape('ground-salvo', 'pd-ground', `(?:${INT})x (?<head>.+? of .+? attacked ${SALVO})\\.${RANGE}${CHANCE}${clause('Shots', 'shots')}${DESTROYED}`, { names: ['weapon', 'actor', 'target'], marks: [' of ', ' attacked '], target: IS_SALVO, targetKind: 'salvo', counts: ['shots', 'missilesDestroyed', 'missileDecoyHits'], opening: / attacked Salvo/ })]],
  [333, [
    shape('interceptor', 'pd-interceptor', `(?<interceptors>${INT})x (?<head>.+? from .+? attacked ${SALVO})\\.${INTERCEPT}`, { ...MISSILE_FROM, actor: SHIP_NAME, target: IS_SALVO, targetKind: 'salvo', counts: ['interceptors', 'warheads', 'missilesHit', 'missilesDestroyed', 'missileDecoyHits'] }),
    shape('interceptor-alone', 'pd-interceptor', `(?<interceptors>${INT})x (?<head>.+? attacked ${SALVO})\\.${INTERCEPT}`, { ...MISSILE_ALONE, target: IS_SALVO, targetKind: 'salvo', counts: ['interceptors', 'warheads', 'missilesHit', 'missilesDestroyed', 'missileDecoyHits'] }),
  ]],
  [334, beamShapes('fire-beam')],
  [335, missileShapes(MISSILE_FROM)],
  [336, beamShapes('fire-ground')],
  [337, missileShapes(MISSILE_ALONE)],
  [338, [shape('received-ground', 'received-ground', `${HEAD}\\.${RANGE}${clause('Shots', 'shots')}${PER_HIT}${OUTCOME}`, { names: ['target', 'actor'], marks: [' attacked by surface-based energy weapons based on '], targetKind: 'ship', counts: ['shots', 'hits', ...STRUCK], opening: / attacked by / })]],
  [339, [
    shape('received-ship', 'received-beam', `${HEAD} using energy weapons\\.${RANGE}${clause('Shots', 'shots')}${PER_HIT}${ELECTRONIC}${OUTCOME}`, { ...ATTACKED_BY, targetKind: 'ship', counts: ['shots', 'hits', ...STRUCK] }),
    shape('received-ship-unknown', 'received-beam', `${HEAD} attacked by unknown energy weapons\\.${PER_HIT}${ELECTRONIC}${OUTCOME}`, { names: ['target'], targetKind: 'ship', counts: ['shots', 'hits', ...STRUCK], opening: / attacked by /, attribution: 'partial' }),
    // A colony's text says "Hits" before the number of shots fired at it: a rule of the writer, so the figure is read as shots.
    shape('received-colony-unknown', 'received-beam', `${HEAD} attacked by unknown ship using energy weapons\\.${clause('Hits', 'shots')}${PER_HIT}${COLONY_RECEIVED}`, { names: ['target'], targetKind: 'colony', counts: ['shots', ...COLONY], opening: / attacked by /, attribution: 'partial' }),
    shape('received-colony', 'received-beam', `${HEAD} using energy weapons\\.${RANGE}${clause('Hits', 'shots')}${PER_HIT}${COLONY_RECEIVED}`, { ...ATTACKED_BY, targetKind: 'colony', counts: ['shots', ...COLONY] }),
  ]],
  [340, [
    shape('received-missile-colony', 'received-missile', `${HEAD} attacked by missiles\\.${clause('Hits', 'missiles')}${PER_HIT}${COLONY_RECEIVED}`, { names: ['target'], targetKind: 'colony', counts: ['missiles', ...COLONY], opening: / attacked by /, attribution: 'partial' }),
    shape('received-missile-ship', 'received-missile', `${HEAD} attacked by missiles\\.${PER_HIT}${OUTCOME}`, { names: ['target'], targetKind: 'ship', counts: ['missiles', 'hits', ...STRUCK], opening: / attacked by /, attribution: 'partial' }),
  ]],
  [341, [shape('received-flak', 'received-flak', `${HEAD} was attacked by AA fire\\.${PER_HIT}${OUTCOME}`, { names: ['target'], targetKind: 'ship', counts: ['hits', ...STRUCK], opening: / was attacked by /, attribution: 'partial' })]],
  [342, [shape('boarding', 'side-damage', `${HEAD} suffered collateral damage as a result of boarding combat\\.${clause('Total Damage', 'damage', DECIMAL)}`, { names: ['target'], targetKind: 'ship', counts: ['damage'], opening: / suffered collateral damage/, attribution: 'partial' })]],
  [344, [shape('collateral', 'side-damage', `${HEAD} suffered collateral damage\\.${clause('Total Damage', 'damage', DECIMAL)}${COLONY_RECEIVED}`, { names: ['target'], targetKind: 'colony', counts: ['damage', ...COLONY], opening: / suffered collateral damage/, attribution: 'partial' })]],
  [345, [
    shape('lost-ground', 'destroyed-ship-attack', `${HEAD}\\.${RANGE}${clause('Shots', 'shots')}${PER_HIT}${LAYER_HITS}`, { ...DESTROYED_ATTACK, names: ['target', 'actor'], marks: [' attacked by surface-based energy weapons based on '], counts: ['shots', ...LAYERS], opening: / attacked by /, hides: ['received-ground'] }),
    shape('lost-ship', 'destroyed-ship-attack', `${HEAD} using energy weapons\\.${RANGE}${clause('Shots', 'shots')}${PER_HIT}${LAYER_HITS}`, { ...DESTROYED_ATTACK, ...ATTACKED_BY, counts: ['shots', ...LAYERS], hides: ['received-beam'] }),
    shape('lost-missile', 'destroyed-ship-attack', `${HEAD} attacked by missiles\\.${PER_HIT}${LAYER_HITS}`, { ...DESTROYED_ATTACK, names: ['target'], opening: / attacked by /, attribution: 'partial', hides: ['received-missile'] }),
    shape('lost-unknown', 'destroyed-ship-attack', `${HEAD} attacked by (?:unknown energy weapons|unknown ship using energy weapons)\\.${PER_HIT}${LAYER_HITS}`, { ...DESTROYED_ATTACK, names: ['target'], opening: / attacked by /, attribution: 'partial', hides: ['received-beam'] }),
    shape('lost-ram', 'destroyed-ship-attack', `${HEAD} rammed (?:by enemy ship\\.\\s+Damage received|enemy ship\\. Self-inflicted damage) (?<damage>${DECIMAL})${LAYER_HITS}`, { ...DESTROYED_ATTACK, names: ['target'], counts: ['damage', ...LAYERS], opening: / rammed /, attribution: 'partial', hides: ['received-ram'] }),
    // Flak, boarding and acid have no words of their own here: the game writes an empty text for them.
    shape('lost-unstated', 'destroyed-ship-attack', '(?<head>)', { ...DESTROYED_ATTACK, opening: /^$/, attribution: 'none', hides: ['received-flak', 'side-damage'] }),
  ]],
  [346, beamDefence('pd-fighter')],
  [347, beamShapes('fire-fighter')],
  [348, missileShapes(MISSILE_FROM)],
  [349, [shape('fleet', 'pd-holder', '(?<head>.*\\S.*)', { names: ['actor'], opening: /\S/, attribution: 'partial' })]],
  [352, [shape('bombardment', 'bombardment', `The bombardment of ${HEAD} resulted in civilian deaths of (?<deathsMillions>${DECIMAL})m and the destruction of (?<installationsDestroyed>${GROUPED}) installations`, { names: ['target'], targetKind: 'colony', counts: ['civilianDeaths', 'installationsDestroyed'], opening: /^The bombardment of /, attribution: 'partial' })]],
  [354, [shape('colony', 'pd-holder', '(?<head>.*\\S.*)', { names: ['actor'], opening: /\S/, attribution: 'partial' })]],
  [355, [shape('summary', 'pd-summary', `${HEAD}:${clause('Shots', 'shots')}${clause('Missile Kills', 'reportedKills')}${clause('Decoy Hits', 'missileDecoyHits')}${clause('Overkill', 'overkillShots')}${clause('Avg CTH', null, PERCENT, '%')}${clause('Hit', null, PERCENT, '%')}${clause('Kill', null, PERCENT, '%')}`, { names: ['weapon'], targetKind: 'salvo', counts: ['shots', 'reportedKills', 'missileDecoyHits', 'overkillShots'], opening: /:\s+Shots /, attribution: 'partial' })]],
  [365, [shape('ram', 'ram', `${HEAD}\\.${CHANCE}${clause('Damage Caused', 'damage', DECIMAL)}${OUTCOME}${SPEED}`, { names: ['actor', 'target'], marks: [' rammed '], targetKind: 'ship', counts: ['damage', 'hits', ...STRUCK], opening: / rammed / })]],
  [366, [
    shape('rammed-back', 'ram', `${HEAD}\\. Damage caused to Ramming Ship (?<damage>${DECIMAL})${OUTCOME}${SPEED}`, { names: ['actor', 'target'], marks: [' was rammed by '], targetKind: 'ship', counts: ['damage', 'hits', ...STRUCK], opening: / was rammed by / }),
    shape('rammed', 'received-ram', `${HEAD}${clause('Damage caused', 'damage', DECIMAL)}${OUTCOME}`, { names: ['target', 'actor'], marks: [' rammed by '], targetKind: 'ship', counts: ['damage', 'hits', ...STRUCK], opening: / rammed by / }),
    shape('ramming', 'received-ram', `${HEAD} receiving (?<damage>${DECIMAL}) damage as a result\\.${OUTCOME}`, { names: ['target', 'actor'], marks: [' rammed '], targetKind: 'ship', counts: ['damage', 'hits', ...STRUCK], opening: / rammed / }),
  ]],
  // A missile salvo comes in the same types as every other contact, by the race's stance towards its owner: only a text that opens as a salvo contact is of the report.
  ...[181, 182, 183, 184, 191, 206, 207, 208, 209, 210, 362, 363, 364].map((type) => [type, CONTACT_SHAPES]),
])

const CONTACT_TYPES = new Set([...SHAPES].filter(([, shapes]) => shapes === CONTACT_SHAPES).map(([type]) => type))

// The event types the parser reads.
export const SATURATION_TYPES = Object.freeze([...SHAPES.keys()].sort((a, b) => a - b))

// ---- Reading a text ------------------------------------------------------------------------------------------------

const numberOf = (text) => Number(text.replace(/,/g, ''))

// Where a mark stands in a text: [{ at, end }], a mark being a string or a global expression.
const placesOf = (text, mark) => {
  if (mark instanceof RegExp) {
    return [...text.matchAll(mark)].map((match) => ({ at: match.index, end: match.index + match[0].length }))
  }

  const places = []

  for (let at = text.indexOf(mark); at !== -1; at = text.indexOf(mark, at + 1)) {
    places.push({ at, end: at + mark.length })
  }

  return places
}

// Every way to cut a head at its marks into names that are not empty. Names are the players' own text and may hold a mark ("Death from Above"), so a head with more than one way says nothing certain about who fired at what.
const readingsOf = (text, marks) => {
  if (!marks.length) {
    return text.trim() ? [[text]] : []
  }

  const [mark, ...rest] = marks

  return placesOf(text, mark).filter(({ at }) => text.slice(0, at).trim()).flatMap(({ at, end }) => readingsOf(text.slice(end), rest).map((names) => [text.slice(0, at), ...names]))
}

const LISTED = /\D+? (\d+(?:\.\d+)?)(?=\s|$)/g

// The counts a match gives, by the rules of the game's writer: a clause it leaves out only at zero reads 0, a figure it does not write is unavailable.
const countsOf = (form, groups) => {
  const counts = {}
  const unavailable = []
  const least = []
  const lethal = groups.lethal !== undefined
  // The report of a destroyed ship leaves out the hits of the attack that destroyed it, and the rows written at its loss leave out what was not yet resolved: what they state is a least value, and neither says zero by silence.
  const silent = groups.gone !== undefined || form.kind === 'destroyed-ship-attack'
  const stated = (name, value) => { counts[name] = value }

  form.counts.forEach((name) => {
    if (groups[name] !== undefined) {
      stated(name, numberOf(groups[name]))
      silent && name !== 'shots' && name !== 'damage' && least.push(name)
    } else if (name === 'missilesLaunched') {
      const launched = [...groups.head.matchAll(LAUNCHED)]

      launched.length === 1 ? stated(name, numberOf(launched[0][1])) : unavailable.push(name)
    } else if (name === 'missilesSeen') {
      const seen = groups.seen || groups.seenAlone

      seen ? stated(name, numberOf(seen)) : unavailable.push(name)
    } else if (name === 'warheads') {
      // Only a missile with several warheads has the clause: without it each interceptor is one.
      stated(name, counts.interceptors)
    } else if (name === 'missiles' || name === 'shots') {
      unavailable.push(name)
    } else if (name === 'hits' && form.kind !== 'ship-report' && form.kind !== 'target-report') {
      // The hits of an attack are in its text only when there were none or when they destroyed the target. The layers do not add up to them: a hit that did nothing is in no layer.
      lethal ? stated(name, numberOf(groups.lethal)) : groups.none ? stated(name, 0) : unavailable.push(name)
    } else if (name === 'slipwaysDestroyed') {
      // A colony's text has no slipways and a shipyard's always has one of the two.
      groups.yard && unavailable.push(name)
    } else if (COLONY.includes(name) && (groups.slipwaysDestroyed !== undefined || groups.yard)) {
      // A shipyard's text has no ground units, civilians or installations.
    } else if (name === 'civilianDeaths' && groups.deathsMillions !== undefined) {
      // Written in millions to two or three decimals: "0m" is fewer than the last one shows, not none.
      const deaths = Math.round(numberOf(groups.deathsMillions) * 1000000)

      deaths ? stated(name, deaths) : unavailable.push(name)
    } else if (name === 'installationsDestroyed' && groups.installations) {
      stated(name, [...groups.installations.matchAll(LISTED)].reduce((sum, [, amount]) => sum + Number(amount), 0))
    } else if (silent || (lethal && LAYERS.includes(name))) {
      unavailable.push(name)
    } else {
      stated(name, 0)
    }
  })

  return { counts, least, unavailable }
}

const salvoOf = (text) => {
  const match = /^Salvo ID ?(\d+)$/.exec(text || '')

  return match ? Number(match[1]) : null
}

// The words the game writes for a target its attacker has no name for. A named ship always stands behind its hull's abbreviation.
const UNNAMED = new Set(['Unknown', 'Target'])

// The kinds whose other rows a record's loss may have kept out of the log. An attack on a ship or shipyard that an earlier attack of the same pass destroyed writes no row for its attacker, and an attack on the race's own ship only the one of the loss.
const hiddenBy = (form, destroyed) => {
  if (!destroyed || form.hides.length) {
    return form.hides
  }

  return FIRE.includes(form.kind) || form.kind === 'target-report' || form.kind === 'ram' ? [...FIRE, 'ram'] : RECEIVED.includes(form.kind) ? RECEIVED : []
}

// Every way to read a text as one form, a record each: none when it is not of that form.
const readForm = (form, text) => {
  const match = form.pattern.exec(text)

  if (!match) {
    return []
  }

  const { groups } = match
  const destroyed = Boolean(groups.gone || groups.lethal || groups.yard) || form.kind === 'ship-destroyed' || form.kind === 'destroyed-ship-attack'
  const readings = form.names.length ? readingsOf(groups.head, form.marks) : [[]]

  return readings.map((reading) => Object.fromEntries(form.names.map((name, index) => [name, reading[index]]))).filter((names) => (!form.target || form.target.test(names.target)) && (!form.actor || form.actor.test(names.actor))).map((names) => {
    // Fire ordered at a salvo and point defence fire share a type and a text but for one space before the number, and a launch at a salvo is told by its target alone.
    const ordered = (form.kind === 'pd-beam' || form.kind === 'pd-fighter') && /^Salvo ID\d/.test(names.target)
    const salvo = groups.salvo === undefined ? salvoOf(names.target) : Number(groups.salvo)
    const read = countsOf(form, groups)

    if (ordered) {
      // Its figure is the hits, which may be more than the missiles that were left.
      read.counts.missilesHit = read.counts.missilesDestroyed
      delete read.counts.missilesDestroyed
      read.unavailable.push('missilesDestroyed')
    }

    return {
      kind: ordered ? 'fire-at-salvo' : form.kind === 'launch' && salvo !== null ? 'launch-interceptor' : form.kind,
      shape: form.id,
      names,
      salvo,
      targetKind: form.targetKind || (salvo === null ? null : 'salvo'),
      destroyed,
      attribution: form.attribution === 'named' && UNNAMED.has(names.target) ? 'partial' : form.attribution,
      ...read,
      estimated: read.counts.civilianDeaths !== undefined && groups.deathsMillions !== undefined ? ['civilianDeaths'] : [],
      hides: hiddenBy(form, destroyed),
    }
  })
}

// Why a text of a known type could not be read: 'empty', 'several' (more than one message), 'conflicting' (its readings count different things), 'unfinished' (it opens as a known form and does not end as one: cut short, or a form this version does not know) or 'unknown'.
const reasonOf = (shapes, text) => (!text ? 'empty' : shapes.some((form) => form.opening.test(text)) ? 'unfinished' : 'unknown')

// The record of a text over every form of its type and every way to read it, or { reason } where it has none. The names the readings do not agree on are withheld: "15x Lance from DD-01 Fury attacked .." names a missile and its ship, or a missile called so whose ship is gone. The salvo's number is withheld the same way.
const readText = (shapes, text) => {
  const [first, ...others] = shapes.flatMap((form) => readForm(form, text))

  if (!first) {
    return { reason: reasonOf(shapes, text) }
  }

  if (!others.length) {
    return first
  }

  if (others.some((read) => read.kind !== first.kind || JSON.stringify(read.counts) !== JSON.stringify(first.counts))) {
    return { reason: 'conflicting' }
  }

  const names = Object.keys(Object.assign({}, first.names, ...others.map((read) => read.names)))

  return { ...first, names: Object.fromEntries(names.map((name) => [name, others.every((read) => read.names[name] === first.names[name]) ? first.names[name] : null])), salvo: others.every((read) => read.salvo === first.salvo) ? first.salvo : null, attribution: 'ambiguous' }
}

// A text that a copy broke over lines is read with each break as a space; the raw text is kept as it came.
const joined = (raw) => (/[\r\n]/.test(raw) ? raw.replace(/\s*[\r\n]+\s*/g, ' ').trim() : raw)

// Whether a text of several lines holds more than one message, which would read as the last one with the others in its names: from some line on it is a whole message, and what stands before opens as one too. A holder's text is any name, so it proves nothing.
const severalIn = (shapes, raw) => {
  const lines = /[\r\n]/.test(raw) ? raw.split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean) : []
  const forms = shapes.filter((form) => form.kind !== 'pd-holder')

  return lines.some((_line, index) => index > 0 && forms.some((form) => form.opening.test(`${lines.slice(0, index).join(' ')} `)) && forms.some((form) => readForm(form, lines.slice(index).join(' ')).length))
}

// One event of the race's log ({ EventType, MessageText, SMOnly }) as a record, or null when it is no part of the report: another type, another sort of contact, or an event only the game master sees. A record is { version, type, raw, state: 'read', kind, shape, names: { actor, weapon, launcher, target }, salvo, targetKind, destroyed, attribution, counts, least, unavailable, estimated, hides } or { version, type, raw, state: 'unparsed', reason }. `estimated` are the counts the text rounds.
//
// `attribution` says how far the text tells who fired at what: 'named' (both sides), 'partial' (one side), 'none', or 'ambiguous' (the text can be read in more than one way: a name that differs between them is withheld as null, and the counts stand). `salvo` is the number the message gives; the game counts on from the highest salvo in flight when a save is loaded, so a number comes back in a later battle.
export const parseEvent = ({ EventType, MessageText, SMOnly }) => {
  const type = Number(EventType)
  const shapes = SHAPES.get(type)

  if (!shapes || Number(SMOnly)) {
    return null
  }

  const raw = MessageText === null || MessageText === undefined ? null : String(MessageText)
  const text = raw === null ? '' : joined(raw)

  if (CONTACT_TYPES.has(type) && !SALVO_CONTACT.test(text)) {
    return null
  }

  const unparsed = (reason) => ({ version: PARSER_VERSION, type, raw, state: 'unparsed', reason })

  if (raw === null) {
    return unparsed('empty')
  }

  if (severalIn(shapes, raw)) {
    return unparsed('several')
  }

  const read = readText(shapes, text)

  return read.reason ? unparsed(read.reason) : { version: PARSER_VERSION, type, raw, state: 'read', ...read }
}

// ---- A set of events -----------------------------------------------------------------------------------------------

// The records of a list of events, one per group of identical rows with how many there were: { ...record, key, copies, IncrementID, Time, SystemID }. The key is the archive's fingerprint. Identical rows are separate events and each counts. The rows are those of one save, or of one archive record (`archiveRows`), where the archive has reconciled the captures: two saves are never listed one after the other here, since what both hold would count twice.
export const recordsOf = (rows) => {
  const groups = new Map()

  rows.forEach((row) => {
    if (!SHAPES.has(Number(row.EventType))) {
      return
    }

    const key = rowFingerprint(row)
    const known = groups.get(key)

    if (known) {
      known.copies++
      return
    }

    const record = parseEvent(row)

    if (record) {
      groups.set(key, { ...record, key, copies: 1, IncrementID: row.IncrementID, Time: row.Time, SystemID: row.SystemID })
    }
  })

  return [...groups.values()]
}

const eventsOf = (records) => records.reduce((sum, { copies }) => sum + copies, 0)

// Whether a loss that kept rows out of the log can have kept out a part of this metric: a ship's loss hides attacks on ships, a shipyard's those on colonies.
const hidesMetric = (record, metric) => (record.targetKind === 'colony' ? ![...STRUCK, 'warheads'].includes(metric) : ![...COLONY, 'missiles'].includes(metric))

// One metric added over the records of a kind, or null when none of their texts could state it. `losses` are the records whose loss hides rows of the kind.
const sumOf = (metric, records, losses, partial) => {
  const given = records.filter((record) => metric in record.counts)
  const without = eventsOf(records.filter((record) => record.unavailable.includes(metric)))

  if (!given.length && !without) {
    return null
  }

  const hidden = eventsOf(losses.filter((record) => hidesMetric(record, metric)))
  // The texts carry at most three decimals; more are the noise of adding them.
  const value = roundToDecimal(given.reduce((sum, { counts, copies }) => sum + counts[metric] * copies, 0), 3)
  const open = partial || without > 0 || hidden > 0
  const about = given.some((record) => record.estimated.includes(metric))
  const reading = open && !value ? 'unknown' : about ? (open ? 'about-partial' : 'about') : open ? 'at-least' : 'exact'

  return { value: reading === 'unknown' ? null : value, reading, without, hidden }
}

// The totals of a list of records, those of one window: { kinds: Map(kind -> { events, records, counts: { [metric]: { value, reading, without, hidden } } }), hidden: Map(kind -> events), unparsed: { events, records } }. Kinds are never added together, and a kind whose counts are a state (`asOf`) gives its records and no figure.
//
// `reading` says what the value is: 'exact' (the sum of the readable rows that apply, with no contribution known to be missing; never all shots or all attacks, since the game can leave out attacks on a target already destroyed), 'at-least' (more may have happened), 'about' (the game rounds it), 'about-partial' (rounded, and more may have happened: no lower bound either) or 'unknown' (null, never 0: the messages say no more than "0 or above"). More may have happened where some events do not give the figure (`without` counts them), where a loss may have kept rows of the kind out of the log (`hidden` counts the losses), or where the log of the window is `partial`.
//
// `hidden` on the whole names the kinds of which rows may be missing for a loss, those with no row at all included. A kind in neither map has no message: whether that means none happened is for the window's coverage to say. The caller states both options, since a figure would look exact without them: `partial`, whether the log of the window has gaps, and `losses`, the records of the whole window, of which `records` may be a part.
export const totalsOf = (records, { partial, losses }) => {
  if (typeof partial !== 'boolean' || !Array.isArray(losses)) {
    throw new TypeError('totalsOf needs `partial` and the `losses` of the whole window')
  }

  const hiding = losses.filter((record) => record.state === 'read' && record.hides.length)
  const unparsed = records.filter((record) => record.state === 'unparsed')
  const kinds = new Map()
  const hidden = new Map()

  records.forEach((record) => {
    if (record.state === 'read') {
      kinds.has(record.kind) ? kinds.get(record.kind).records.push(record) : kinds.set(record.kind, { records: [record] })
    }
  })
  hiding.forEach((record) => record.hides.forEach((kindId) => hidden.set(kindId, (hidden.get(kindId) || 0) + record.copies)))

  kinds.forEach((total, kindId) => {
    const own = hiding.filter((record) => record.hides.includes(kindId))
    const sums = KINDS[kindId].sums.map((metric) => [metric, sumOf(metric, total.records, own, partial)])

    total.events = eventsOf(total.records)
    total.counts = Object.fromEntries(sums.filter(([, sum]) => sum))
  })

  return { kinds, hidden, unparsed: { events: eventsOf(unparsed), records: unparsed } }
}

// The rate of a kind's total, 0 to 1 (hits per shot for fire ordered at a salvo, missiles destroyed per attempt for the rest), over the rows that were read, or null: the kind has no rate, an event lacks one of the two counts, or nothing was fired. The shots of point defence include those at missiles already destroyed.
export const rateOf = (kindId, total) => {
  const { rate } = KINDS[kindId]

  if (!rate || !total) {
    return null
  }

  const [scored, tried] = rate.map((metric) => total.counts[metric])

  return scored && tried && scored.reading === 'exact' && tried.reading === 'exact' && tried.value > 0 ? scored.value / tried.value : null
}
