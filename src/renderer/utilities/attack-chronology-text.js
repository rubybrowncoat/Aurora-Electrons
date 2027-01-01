import { attackReason, attackRollTest } from './attack-chronology'

const held = {
  closed: 'Fire control closed',
  'already-fired': 'Already fired this phase',
  'no-target': 'No target assigned',
  docked: 'Docked',
  'fire-delay': 'Fire delay in effect',
  'sync-fire': 'Waiting for synchronised fire',
  'damaged-control': 'Damaged fire control',
  'no-ready-mount': 'No ready mount',
  'lost-target': 'Target lost',
  'not-ship-or-salvo': 'Not a ship or salvo',
  'lost-mount': 'Mount no longer working',
  range: 'Outside firing range',
  'zero-chance': 'No chance to hit',
  'no-ground-contact': 'No eligible ground contact',
  'ground-target-unavailable': 'Ship unavailable for ground fire',
  'ground-contact-range': 'Contact beyond ground range',
  'ground-range': 'Ship beyond ground range',
  unassigned: 'No missile assigned',
  unavailable: 'Launcher unavailable',
  'missile-range': 'Beyond missile range',
  maintenance: 'Maintenance failure',
  empty: 'Magazine empty for this design',
  oversize: 'Missile too large for launcher',
  'no-chance': 'No chance to intercept',
  'control-used': 'Control already fired',
  'no-launcher': 'No ready launcher',
  target: 'No eligible target',
  'control-range': 'Beyond control range',
  'inside-minimum': 'Inside minimum AMM range',
  'no-contact': 'No eligible hostile contact',
  quota: 'Enough interceptors already assigned',
  'no-active-contact': 'No active contact',
  'no-current-hostile-contact': 'No current hostile contact',
  'docked-or-delayed': 'Docked or delayed',
  'lost-control': 'Control no longer working',
  'non-beam-control': 'Not a beam fire control',
  'not-controlled-beam': 'Not a controlled beam weapon',
  allocation: 'No further shot assigned',
  'no-target-in-range': 'No target in range',
  'no-defending-ship': 'No defending ship',
  'population-only': 'Population defence only',
  'not-at-population': 'Away from the population',
  'no-ready-ciws': 'No ready CIWS',
  'ciws-range': 'Outside CIWS range',
}
const removed = {
  'direct-fire': 'Destroyed by direct fire',
  'decoy-cleared': 'Decoy cleared',
  exhausted: 'Endurance exhausted',
  defence: 'Destroyed by defensive fire',
  ciws: 'Destroyed by CIWS',
  deployed: 'Second stage deployed',
  inert: 'Inert',
  'lost-guidance': 'Guidance lost',
  'guidance-lost': 'Guidance lost',
  intercepted: 'Intercepted',
  'interception-complete': 'Interception complete',
  'strike-complete': 'Strike complete',
}
const tests = {
  'direct-maintenance': 'Maintenance failure',
  'direct-shot': 'Direct hit',
  'defence-discrimination': 'Select missile rather than decoy',
  'defence-decoy-index': 'Decoy number',
  'defence-shot': 'Defensive hit',
  'defence-ciws-shot': 'CIWS hit',
  'launch-detonation': 'Detonation range draw',
  'flight-acquire': 'Target selection',
  'flight-stage-target': 'Second stage target',
  'impact-strength': 'Strength test',
  'impact-interception': 'Interceptor hit',
  'impact-strike': 'Warhead on target',
  'impact-diversion': 'Divert to ship decoy',
  'hull-intensity': 'Intensity bonus',
  'hull-round': 'Round bonus limit up',
  'hull-bonus': 'Extra inward points',
  'hull-column': 'First column',
  'hull-retardation': 'Pass through armour',
  'internal-chart': 'Component selection',
  'internal-availability': 'Working copy',
  'internal-damage-control': 'Immediate save',
  'internal-crew': 'Crew losses',
  'internal-boarding': 'Boarding losses',
  'internal-station': 'Officer killed',
  'internal-explosion': 'Explosion',
  'internal-power': 'Explosion damage',
  'internal-resistance': 'Resist electronic damage',
  'internal-partial': 'Partial hit takes effect',
  'recovery-component-roll': 'Component repair',
  'recovery-armour-roll': 'Armour repair',
  'recovery-crew': 'Crew escape',
  'recovery-officer': 'Officer escapes',
}
const channels = { active: 'Active', thermal: 'Thermal', em: 'EM', shield: 'Shield' }
const methods = ['Independent stage', 'Active', 'Thermal', 'EM']
const paths = { ready: 'Ready ordnance', offence: 'Offensive launch', amm: 'AMM', decoy: 'Ship decoy' }
const chart = (r) => r.electronic ? 'Electronic' : 'Normal'
const column = (id) => id === 0 ? 'Inside hull' : `Column ${id}`
const join = (...items) => items.filter(Boolean).join(' · ')
const actor = (book, id) => book.actors.get(id)?.label || `Ship ${id}`
const salvo = (id) => `Salvo ${id}`
const copy = (slot) => slot == null ? '' : ` #${slot}`
const part = (ship, id) => ship?.parts.get(id) || `Component ${id}`
const design = (ship, id) => ship?.missiles.get(id) || `Missile design ${id}`

export const attackSource = (book, r) => {
  if (r.missileType != null) return join(r.source ? actor(book, r.source) : 'Unknown launcher', design(book.actors.get(r.source), r.missileType))
  if (r.weapon != null) return r.source ? join(actor(book, r.source), part(book.actors.get(r.source), r.weapon)) : `STO weapon ${r.weapon}`

  return 'Delayed acid'
}

const participants = (book, r, hit) => {
  const s = book.salvos.get(r.salvo)
  const ship = book.actors.get(r.actor)
  const label = r.ground != null ? `STO ${r.ground}` : r.actor ? actor(book, r.actor) : ''
  const targetType = r.targetType ?? (r.path === 'amm' || r.targetMissile != null ? 3 : r.linkedShipId != null ? 1 : s?.targetType)
  const target = !r.targetId ? '' : targetType === 3 ? salvo(r.targetId) : targetType && targetType !== 1 ? `Target ${r.targetId}` : actor(book, r.targetId)
  const showDesign = r.design != null && r.type !== 'flight-deploy'
  const missile = showDesign ? design(ship, r.design) : s && r.salvo != null ? s.name || design(book.actors.get(s.origin), s.design) : ''
  const weapon = r.weapon == null || r.type === 'hull-hit' ? '' : (r.ground != null ? `Weapon ${r.weapon}` : part(ship, r.weapon)) + copy(r.slot ?? r.mount)
  const item = r.component == null ? '' : part(ship, r.component)
  const control = r.control == null ? '' : part(ship, r.control) + copy(r.controlSlot)
  const source = hit?.event && r.actor === hit.actor ? attackSource(book, hit.event) : ''
  const launcher = !label && s?.origin && r.type !== 'flight-detect' ? actor(book, s.origin) : ''
  if (r.type === 'flight-detect') return join(`Race ${r.raceId} → ${label || salvo(r.salvo)}`, missile)
  const origin = label || launcher || (target && r.salvo != null ? salvo(r.salvo) : '')
  const identity = target ? `${origin || 'Unknown'} → ${target}` : source ? `${source} → ${label}` : origin

  return join(identity, weapon, control, item, missile, r.raceId != null && `Race ${r.raceId}`, r.salvo != null && origin !== salvo(r.salvo) && salvo(r.salvo), r.missile != null && `Round ${r.missile}`, r.targetMissile != null && `Target round ${r.targetMissile}`, r.warhead != null && `Warhead ${r.warhead}`, r.shot != null && `Shot ${r.shot}`, r.formation != null && `Formation ${r.formation}`, r.commander != null && `Officer ${r.commander}`) || 'Encounter'
}

const rolled = (r, n) => {
  const test = attackRollTest(r)
  const value = r.sides === null ? n(r.value) : `${n(r.value)} on d${n(r.sides)}`
  const gate = r.gate === 'warhead' ? 'Warhead' : r.gate === 'missile' ? 'Missile' : ''

  return [`Roll ${n(r.index + 1)}: ${value}`, join(gate, tests[r.tag], test && `${test[0]} ${n(test[1])}`, r.column != null && column(r.column), r.attempt != null && `${chart(r)} chart, attempt ${n(r.attempt)}`, r.htk != null && `${n(r.points)} points against ${n(r.htk)} HTK`, r.min != null && `Minimum ${n(r.min)} km, maximum ${n(r.max)} km`, r.tonnes != null && `Ship ${n(r.tonnes)} t, decoys ${n(r.decoys)} t`, r.cost != null && `Cost ${n(r.cost)} MSP, aboard ${n(r.msp)}`)]
}

const outcome = (r, n, book, hit) => {
  const change = (a, b) => `${n(a)} → ${n(b)}`
  const position = () => `(${n(r.x)}, ${n(r.y)}) km`
  const speed = () => `Speed ${n(r.speed)} km/s`
  const endurance = () => `Endurance ${n(r.endurance)} s`
  const rate = (sides) => `Hit ≤ ${n(r.chance)} on d${n(sides)}`
  const mother = () => r.mother && `Mothership: ${actor(book, r.mother)}`
  const expenditure = () => `${n(r.count)} rounds, ${n(r.spent)} spent, ${n(r.retained)} retained, ${n(r.discarded)} discarded`
  const blocked = () => r.reason === 'held' ? r.path === 'amm' ? 'Docked, sensor delay or no magazine capacity' : 'Docked, delayed or waiting for synchronised fire' : held[r.reason]
  switch (r.type) {
    case 'assumed-geometry': return ['Assumed range', `${n(r.range)} km, offset ${n(r.dx)}, ${n(r.dy)} km`]
    case 'increment-planned': return ['Increment planned', `${n(r.requested)} s requested, ${n(r.planned)} s planned in ${n(r.subPulse)} s steps`]
    case 'increment-end': return ['Increment ended', `${n(r.elapsed)} of ${n(r.planned)} s elapsed, salvos left: ${n(r.salvos)}`]
    case 'fire-phase-skipped': return ['Firing phase skipped', 'No end-of-increment fire or acid tick']
    case 'target-gone': return ['Target already destroyed', `Hits not applied: ${n(r.count)}`]
    case 'direct-recharge': return r.seconds ? ['Launcher reload', `${change(r.previous, r.remaining)} s left`] : ['Beam recharge', `Power owed: ${change(r.previous, r.remaining)}`]
    case 'direct-ground-recharge': return ['STO recharge', `${change(r.previous, r.remaining)} s left`]
    case 'direct-maintenance-loss': return ['Mount lost', `Repair needs ${n(r.cost)} MSP, aboard ${n(r.remaining)}`]
    case 'direct-maintenance-repair': return ['Mount repaired', `${n(r.spent)} MSP spent, ${n(r.remaining)} left`]
    case 'direct-unfired': return ['Not fired', blocked()]
    case 'direct-blocked': return ['Fire blocked', join(blocked(), r.reach != null && `Weapon ${n(r.reach)} km, control ${n(r.limit)} km`)]
    case 'direct-fired': return ['Fired', join(`Shots ${n(r.shots)}, power spent ${n(r.power)}`, rate(10000), speed(), `Tracking ×${n(r.bonus)}, jamming ×${n(r.jamming)}`)]
    case 'direct-ground-fired': return ['STO fired', join(`Shots ${n(r.shots)}, recharge ${n(r.timer)} s`, rate(100), speed(), `Jamming ×${n(r.jamming)}`)]
    case 'direct-hit': return ['Hit roll succeeded', 'Awaiting damage resolution']
    case 'direct-miss': return ['Missed']
    case 'direct-salvo': return ['Salvo hit', `Destroyed ${n(r.killed)}, surplus hits ${n(r.overkill)}`]
    case 'defence-blocked': return ['Defence blocked', blocked()]
    case 'defence-spent': return ['Defensive mount committed', join(`Shots available ${n(r.available)}`, r.timer == null ? `Power spent ${n(r.power)}` : `Recharge ${n(r.timer)} s`)]
    case 'defence-assigned': return ['Defensive shot assigned', join(`Actual separation ${n(r.actual)} km`, rate(10000))]
    case 'defence-unfired': return ['Defensive shots unused', join(`${n(r.count)} of ${n(r.available)}`, blocked())]
    case 'defence-skipped': return ['STO fire skipped', `Ship fire already destroyed the missile. Shots skipped: ${n(r.count)}`]
    case 'defence-overkill': return ['Surplus defensive shot', 'Missile already destroyed']
    case 'defence-miss': return ['Defensive shot missed']
    case 'defence-decoy': return ['Onboard decoy hit', r.index == null ? `Decoys left: ${n(r.remaining)}` : `Decoy ${n(r.index)}${r.repeated ? ' hit again' : ''}`]
    case 'defence-kill': return ['Missile destroyed', `Damage ${n(r.damage)}`]
    case 'defence-ciws-spent': return ['CIWS committed', join(`Shots available ${n(r.shots)}`, rate(10000))]
    case 'launch-blocked': return ['Launch blocked', join(blocked(), r.minimum != null && `Minimum ${n(r.minimum)} km`, r.limit != null && `Control ${n(r.limit)} km`)]
    case 'launch-spent': return ['One round spent', `Stock left ${n(r.remaining)}`]
    case 'launch-decoy': return ['Decoy launched']
    case 'launch-fired': return ['Missile launched', join(`Modifier ×${n(r.modifier)}`, `Detonation range ${n(r.detonation)} km`, r.chance != null && `Launch estimate ${n(r.chance)}%`)]
    case 'launch-covered': return ['AMMs held', 'Local point defence judged sufficient']
    case 'launch-decoy-demand': return ['Incoming missile size', `${n(r.total)} MSP, decoys requested ${n(r.demand)}`]
    case 'flight-target': return ['Target selected', join(methods[r.method], `Weight ${n(r.weight)} of ${n(r.total)}`, r.linkedShipId !== r.targetId && `Linked ship: ${r.linkedShipId ? actor(book, r.linkedShipId) : 'None'}`)]
    case 'flight-deploy': return ['Second stage deployed', join(`Salvo ${r.child}, design ${r.design}, rounds ${n(r.count)}`, position())]
    case 'flight-search': return [r.lurker ? 'Waiting in ambush' : 'Searching for a target', endurance()]
    case 'flight-lost': return ['Contact lost']
    case 'flight-arrive': return ['Arrived', join(position(), endurance())]
    case 'flight-move': return ['In flight', join(position(), `Aim (${n(r.aimX)}, ${n(r.aimY)}) km`, `${n(r.remaining)} km left`, endurance())]
    case 'flight-detect': return [`${channels[r.channel]} detection`, join(`Signature ${n(r.strength)}`, r.seconds != null && `Tracking ${n(r.seconds)} s`)]
    case 'guidance-lost': return ['Guidance lost', 'Salvo continues independently']
    case 'salvo-removed': return ['Salvo removed', join(removed[r.reason], `Rounds at removal ${n(r.count)}`)]
    case 'impact-strength': return [r.passed ? 'Strength sufficient' : 'Strength insufficient', `${r.gate === 'warhead' ? 'Warhead' : 'Missile'} strength ${n(r.strength)}, target size ${n(r.size)} MSP, threshold ${n(r.threshold)} of ${n(1000)}`]
    case 'impact-overkill': return ['Interceptor not needed', 'Target already destroyed']
    case 'impact-miss': return [r.targetMissile != null ? 'Interceptor missed' : 'Warhead missed']
    case 'impact-interception': return [r.killed ? 'Target missile destroyed' : 'Target missile still flying', join(r.index ? `Decoy ${n(r.index)}` : 'Missile selected', r.accepted ? 'Target accepted' : 'Target not accepted')]
    case 'impact-interceptor': return [r.spent ? 'Interceptor spent' : 'Interceptor unspent', `${n(r.fired)} of ${n(r.warheads)} warheads fired, kills ${Number(r.killed)}`]
    case 'impact-decoys-lost': return ['Onboard decoys depleted', `${n(r.lost)} lost, ${n(r.remaining)} left`]
    case 'impact-no-target': return ['No target at arrival', r.count != null && `Rounds ${n(r.count)}`]
    case 'impact-interceptor-salvo': return ['Interception ended', join(expenditure(), endurance())]
    case 'impact-parent': return [r.spent ? 'Missile spent' : 'Missile missed', `${n(r.accurate)} of ${n(r.warheads)} warheads on target before diversion`]
    case 'impact-diverted': return ['Warhead diverted to ship decoy']
    case 'impact-landed': return ['Warhead landed', `Damage ${n(r.damage)}, radiation ${n(r.radiation)}`]
    case 'impact-no-warhead': return ['No damaging warhead']
    case 'impact-salvo': return ['Strike ended', join(expenditure(), `Warheads ${n(r.warheads)}, accurate ${n(r.accurate)}, diverted ${n(r.diverted)}, landed ${n(r.landed)}`, speed(), `Jammer ${n(r.level)} (×${n(r.jam)}), chance ${n(r.chance)}%`, endurance())]
    case 'hull-shields': return [r.electronic ? 'Electronic hit on shields' : 'Shields hit', `Damage ${n(r.damage)}, shields spent ${n(r.spent)}, left ${n(r.remaining)}, overflow ${n(r.overflow)}`]
    case 'hull-visit': return [column(r.column), join(`${n(r.points)} in, depth ${change(r.before, r.after)}, ${n(r.absorbed)} absorbed, ${n(r.penetration)} through`, r.unresolved && `Unresolved ${n(r.unresolved)}`)]
    case 'hull-acid-start': return ['Acid burn started', `${column(r.column)}, ${n(r.remaining)} left, interval ${n(r.interval)} s`]
    case 'hull-acid-tick': return ['Acid burn', join(column(r.column), r.inward ? 'One point inward' : `Depth ${change(r.before, r.after)}`, `${n(r.remaining)} left, interval ${n(r.interval)} s`)]
    case 'hull-inward':
      if (hit?.event?.throughBreach != null) return [`${chart(r)} chart`, `${n(r.inward)} inward: ${n(hit.event.throughBreach)} through a breach, ${n(hit.event.alreadyInside)} already inside, ${n(r.intensityBonus)} bonus`]

      return [`${chart(r)} chart`, `${n(r.inward)} inward: ${n(r.penetration)} through armour, ${n(r.bypass)} bypass, ${n(r.intensityBonus)} bonus`]
    case 'hull-hit': return [r.destroyed ? 'Ship destroyed' : r.outcome === 'shield' ? 'Stopped by shields' : r.inward ? 'Internal damage resolved' : 'No inward damage', `Damage ${n(r.damage)}, inward ${n(r.inward)}, grade gain ${n(r.grade)}`]
    case 'internal-rejected': return ['No working copy selected', `${chart(r)} chart, attempt ${n(r.attempt)}, working ${n(r.working)}`]
    case 'internal-exhausted': return ['20 unsuccessful picks', r.electronic ? 'Electronic damage ends' : 'Ship destroyed']
    case 'internal-insufficient-msp': return ['Cannot save component', `Needs ${n(r.cost)} MSP, aboard ${n(r.msp)}`]
    case 'internal-saved': return ['Component saved', `${n(r.cost)} MSP spent, ${n(r.remainingMSP)} left`]
    case 'internal-casualties': return ['Crew casualties', `${n(r.killed)} killed, ${n(r.crew)} left`]
    case 'internal-boarding-loss': return ['Boarding losses', `${n(r.killed)} units lost, ${n(r.remaining)} left`]
    case 'internal-officer': return [r.killed ? 'Officer killed' : 'Officer survived', `Post ${r.post}`]
    case 'internal-ordnance': return ['Ordnance lost', `${n(r.count)} rounds lost, ${n(r.remaining)} left. Damage: ${n(r.primary)} from warheads, ${n(r.secondary)} from second stages`]
    case 'internal-control-lost': return ['Fire control lost']
    case 'internal-secondary-contact': return ['Explosion detected', join(`Damage ${n(r.damage)}`, position())]
    case 'internal-orders-cleared': return ['Fleet orders cleared', `Fleet ${r.fleet}`]
    case 'internal-loss': return ['Component lost', join(`Working ${n(r.working)}`, r.exploded ? 'Explosion' : 'No explosion', `Secondary damage ${n(r.damage)}`)]
    case 'internal-resisted': return ['Electronic hit resisted', `${n(r.points)} points against ${n(r.htk)} HTK, ${n(r.remaining)} points left`]
    case 'internal-hit': return ['Partial hit absorbed', `${n(r.points)} points against ${n(r.htk)} HTK`]
    case 'recovery-shields': return ['Shields recharged', `${change(r.before, r.strength)} in ${n(r.seconds)} s`]
    case 'recovery-component-roll':
    case 'recovery-armour-roll': return [r.success ? 'Repair succeeded' : 'Repair failed', join(mother(), `${n(r.seconds)} s, threshold ${n(r.threshold)}`)]
    case 'recovery-unaffordable': return ['Repair unaffordable', `Needs ${n(r.cost)} MSP`]
    case 'recovery-component': return ['Component repaired', join(`Working ${n(r.working)}, ship spent ${n(r.cost)} MSP`, mother(), r.mother && `Contribution ${n(r.contribution)} MSP`)]
    case 'recovery-armour': return ['Armour repaired', join(`${column(r.column)}, depth ${n(r.depth)}, cost ${n(r.cost)} MSP`, mother())]
    case 'recovery-regeneration': return ['Armour regenerated', `${column(r.column)}, depth ${change(r.before, r.depth)}`]
    case 'recovery-speed': return ['Fleet speed', `${change(r.before, r.speed)} km/s`]
    case 'recovery-detached': return ['Detached from fleet', `Fleet ${r.from} → ${r.to}`]
    case 'recovery-kill': return ['Kill credited', join(`${n(r.tonnes)} t`, r.commercial == null ? 'Class role unknown' : r.commercial ? 'Commercial' : 'Military')]
    case 'recovery-capacity': return [r.field === 'Fuel' ? 'Fuel capacity reduced' : 'Shields limited', change(r.before, r.limit)]
    case 'recovery-colonists': return ['Colonists lost', `${n(r.survivors)} of ${n(r.total)} survived, capacity ${n(r.limit)}`]
    case 'recovery-formation-lost': return ['Formation lost']
    case 'recovery-troops': return ['Troop losses', `${n(r.lost)} lost, ${n(r.remaining)} left`]
    case 'recovery-cargo': return ['Cargo lost', join(({ mineral: 'Minerals', component: 'Components', trade: 'Trade goods' })[r.kind], change(r.before, r.remaining))]
    case 'recovery-officer-escape': return [r.escaped ? 'Officer escaped' : 'Officer lost']
    case 'recovery-escape': return ['Escape pods', `Crew saved ${n(r.crew)}, deaths ${n(r.deaths)}, officers saved ${n(r.officers)}`]
    case 'recovery-orders-cancelled': return ['Orders cancelled', `Orders left ${n(r.remaining)}`]
    case 'recovery-destroyed': return ['Ship destroyed', `Burns cancelled ${n(r.acid)}`]
  }
}

const chartSelection = (book, r, next, n) => {
  if (next?.tag !== 'internal-availability' && next?.type !== 'internal-rejected') return ''
  const ship = book.actors.get(r.actor)
  const line = ship.lines.get(next.component)
  const limit = r.electronic ? line?.ElectronicCTH : line?.ChanceToHit

  return `${part(ship, next.component)} ≤ ${n(limit)}`
}

export const attackRows = (book, start, size, n) => {
  const rows = []
  let index = 0
  for (let i = start; i < Math.min(start + size, book.sequence.length); i++) {
    const r = book.sequence[i]
    while (book.hits[index]?.last < i) index++
    const hit = book.hits[index]?.first <= i ? book.hits[index] : null
    const [action, detail] = r.tag ? rolled(r, n) : outcome(r, n, book, hit)
    const automatic = (r.type === 'impact-strength' || r.type === 'recovery-armour-roll' || r.type === 'recovery-component-roll') && book.sequence[i - 1]?.tag !== r.type
    const result = join(paths[r.path], r.rangeKm != null && `${n(r.rangeKm)} km`, automatic && 'Automatic', detail, r.tag === 'internal-chart' && chartSelection(book, r, book.sequence[i + 1], n), r.linkedShipId && r.linkedShipId !== r.targetId && r.type !== 'flight-target' && `Linked ship: ${actor(book, r.linkedShipId)}`)
    rows.push({ i, elapsed: r.time - book.start, actor: participants(book, r, hit), action, result, type: r.type, tag: r.tag, hit: hit?.last === i ? index + 1 : null })
  }

  return rows
}

export const attackStopText = (book, stop, n) => {
  const roll = stop.tag && join(tests[stop.tag], stop.index != null && `Roll ${n(stop.index + 1)}`, stop.value != null && `Supplied ${n(stop.value)}`, stop.sides === null ? 'Requires 0 ≤ roll < 1' : `Requires d${n(stop.sides)}`)

  return join(`${n(stop.time - book.start)} s`, participants(book, stop), roll, stop.electronic != null && `${chart(stop)} chart`, stop.roll != null && `Roll ${n(stop.roll)}`, stop.column != null && column(stop.column), attackReason(stop.reason))
}
