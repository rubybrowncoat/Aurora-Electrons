// Links between pages. Each page that a link can open on one thing (its focus) reads it from these query keys, and writes its focus back to them as it changes (mixins/deep-link.js), so Back and Forward return it as it was left.
//
// | Page               | Query                                                                    |
// |--------------------|--------------------------------------------------------------------------|
// | `/map`             | `system=<SystemID>`, and `point=<WarpPointID>` to select one jump point of that system (a point of another system, or one the race has not charted, selects none) |
// | `/minerals`        | `mineral=<mineral id>`, and `systems=<SystemID,…>` or `bodies=<bodies>`  |
// | `/habitability`    | `systems=<SystemID,…>` or `bodies=<bodies>`                              |
// | `/mineral-outlook` | `mineral=<mineral id>`                                                   |
// | `/routes`          | `from=<place>`, `via=<place,…>`, `to=<place>`, `cycle=1`, `fleet=<FleetID>` |
// | `/information`     | `from=<place>`, `to=<place>` (a colony or a system)                      |
// | `/survey-progress` | `system=<SystemID>` (a system's survey row), or `formations=<SystemID>` (the ground formations table, of one system) |
// | `/lagrange`        | `system=<SystemID>`                                                      |
// | `/intelligence`    | `race=<AlienRaceID>`                                                     |
// | `/history`         | `chart=<chart key>` on the current branch                                 |
// | `/technologies`    | `tech=<TechSystemID>` (Path view), `field=<ResearchFieldID>` (Fields view) or `view=lines|goals|allocation` |
// | `/colony-outlook`  | `colony=<PopulationID>`                                                  |
// | `/production`      | `colony=<PopulationID>`                                                  |
// | `/commanders`      | `commander=<CommanderID>`, or `colony=<PopulationID>` for its governor   |
// | `/logistics`       | `view=fuel`, `maintenance`, `reserves`, `ordnance`, `summary`, `stations` or `replenish`; with `replenish`, `fleet=<FleetID>` and `service=fuel` or `msp` (the fleet whose sources are ranked, and for what) |
// | `/log`             | `system=<SystemID>` or `colony=<PopulationID>`                           |
// | `/warnings`        | `check=<check key>`, or `severity=<severity key>` and `group=<group key>` |
// | `/weapon-readiness` | `fleet=<FleetID>`, and `ship=<ShipID>` for one of its ships |
// | `/propulsion`      | `class=<ShipClassID>` (the hull of a saved class) or `engine=<SDComponentID>` (an existing engine) |
// | `/class-planner`   | `class=<ShipClassID>` (a saved class of the race, opened with an editable copy) or the class plan keys below (a saved class plan with that alternative selected; with `class` beside `plan`, the saved class of the plan is selected) |
// | `/deployment`      | one of `fleet=<FleetID>` (with `ship=<ShipID>`, the one of its ships the link is about), `class=<ShipClassID>` (a saved class of the race), `plan=<uuid>` with `alternative=1` to `3` (one alternative of a saved class plan; 1 when left out) or `scenario=<uuid>` (a saved deployment); `from=<place>` (the start of a class or a plan: a fleet starts where it is), `to=<place>` or `days=<days>` (a route or a duration, never both), `return=none`, `origin` or `<place>`, and `cruise=<percent>` (of the top speed, above 0 to 100). `queryDeployment` reads them |
// | `/sensors`         | `mode=active`, `passive` or `beam`, `sensor=<SDComponentID>` (an existing sensor or fire control design), or in Active mode a missile as the target (the missile target keys below) |
// | `/missile-designer` | `missile=<MissileID>` (a saved missile of the race, pinned as the baseline) and `name=<its name>` (a link from another page names it, so a missile that changed is told) |
// | `/designed-tech`   | `design=<SDComponentID>` (a component design: its category opens with the design picked) or `missile=<MissileID>` (a missile design: the Missiles category opens with it picked) |
// | `/shipyards`       | `view=yards`, `growth`, `refits`, `classes`, `readiness` (with `to=<ShipClassID>`, the class to build), `batches` or `bridging` (a link with none opens Yards for `yard` or `colony`, else Refits); `yard=<ShipyardID>` (the yard picked: expanded in Yards, priced in Growth), `capacity=<tons>` (absolute whole-ton target for this visit to a named yard in Growth), `colony=<PopulationID>` (the yards of one colony); `from=<ShipClassID>` and `to=<ShipClassID>` (the refit from one saved class to another), or in the Class to yards view `operation=build`, `refit` or `repair` with `to=<ShipClassID>` (`from` for a refit). In the views that take classes, the class plan keys below name an alternative of a class plan in place of `to`, or in place of `from` where a refit names `to` |
//
// The class plan keys name an edited class, which is never carried as a list of parts: `plan=<uuid>` (the saved class plan), `alternative=1` to `3` and `name=<its name>`. An alternative has no ID, so a link from another page names it: one that moved in its plan is followed, and one that was removed or renamed is told and never replaced by another. `queryClassPlan` reads them, and utilities/class-links.js checks them against the saved plans.
//
// The missile target of `/sensors` is what the Missile Designer hands over (`linkTo.sensors({ target })`): `msp=<size in MSP>` and `range=<evaluated range in km>` (the missile is the target and the range the wanted range), `src=saved`, `researched`, `hypothetical` or `manual` (where the figures come from), `missile=<MissileID>` (for `src=saved` only: a candidate is never a saved ID), `name=<the missile's name>`, `sig=<HS>` (the target signature the missile was evaluated against), `res=best` or one of the sensor resolutions in HS (design-rules.js `SENSOR_RESOLUTIONS_HS`) and `jam=<level>` (the resolution and the target's sensor jammer the sizing starts from) and `tech=<type>:<TechSystemID>:<r or h>,…` (the tech levels the design is built on, by line, id and kind: `r` researched, `h` hypothetical; a line is named once). `msp`, `range` and `src` are required; a missile target with a missing or unreadable part, a resolution the window does not offer or a line named twice is refused whole, with the reason shown on the page, and never applied in part.
//
// A mineral id is the `id` in utilities/minerals.js `MINERALS`. `<bodies>` is a JSON array of `bodyReference`s, which carry the names a page shows before its own reads are in. A `<place>` is `<kind>:<id>`, Route Finder's place key: `colony:<PopulationID>`, `fleet:<FleetID>`, `system:<SystemID>`, `body:<SystemBodyID>`, `jump:<WarpPointID>`, `lagrange:<LagrangePointID>`, `waypoint:<WaypointID>`, `wreck:<WreckID>`, `lifepod:<LifepodID>`, `survey:<SurveyLocationID>`, `contact:<UniqueID of the FCT_Contacts row>` or `aether:<AetherGateID>`. A route is `from`, the `via` places in order, then `to`; `cycle=1` closes it back to `from`, and `fleet` names the fleet whose speed and movement settings apply (a `from` that is a fleet brings its own).

import { SENSOR_RESOLUTIONS_HS } from './design-rules'

// The query a link carries: the values given, as strings, and nothing for the ones left out.
export const cleanQuery = (values) => Object.fromEntries(Object.entries(values || {}).filter(([, value]) => value !== undefined && value !== null && value !== '').map(([key, value]) => [key, String(value)]))

// Two queries that open a page the same way.
export const sameQuery = (a, b) => {
  const left = cleanQuery(a)
  const right = cleanQuery(b)
  const keys = Object.keys(left)

  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key])
}

// The router gives a repeated key as an array; a link only ever writes it once.
const single = (value) => (Array.isArray(value) ? value[0] : value)

// An ID from the query, or null when it is missing or isn't a positive whole number.
export const queryId = (value) => {
  const id = Number(single(value))

  return Number.isInteger(id) && id > 0 ? id : null
}

// `1,2,3` as numbers, leaving out anything that isn't an ID.
export const queryIds = (value) => [...new Set(String(single(value) || '').split(',').map(queryId).filter(Boolean))]

// A value of the query as a sentence shows it: the first 80 characters and an ellipsis, so a link that carries a very long value cannot make a notice as long. Only the words use it; the value itself is kept whole for every check and every link written from it.
export const CUT_LENGTH = 80
export const cutText = (value) => {
  const text = String(value)

  return text.length > CUT_LENGTH ? `${text.slice(0, CUT_LENGTH - 1)}…` : text
}

// ---- The missile target of the Sensor Planner ------------------------------------------------------------------------

export const MISSILE_TARGET_SOURCES = Object.freeze(['saved', 'researched', 'hypothetical', 'manual'])

// The most tech levels a link names: the designer reads a dozen lines, so a longer list is no missile of the designer's.
export const MAX_TARGET_TECH = 30

const TARGET_KEYS = Object.freeze(['msp', 'range', 'src', 'missile', 'name', 'sig', 'res', 'jam', 'tech'])
const TECH_KIND_CODES = Object.freeze({ r: 'researched', h: 'hypothetical' })

// A figure as the query writes it: to 12 significant digits, and nothing for one that is not a finite number (an unknown figure is never written as 0).
const figureText = (value) => (typeof value === 'number' && Number.isFinite(value) ? String(Number(value.toPrecision(12))) : null)

// The query values of a missile target, `{ missile, name, msp, range, signature, resolution, jammer, source, tech: [{ type, id, kind }] }` with null for a part it does not have; for `linkTo.sensors({ target })`.
const missileTargetValues = (target) => {
  if (!target) {
    return {}
  }

  const tech = Array.isArray(target.tech) ? target.tech.map(({ type, id, kind }) => `${type}:${id}:${kind === 'hypothetical' ? 'h' : 'r'}`).join(',') : null

  return { missile: target.missile, name: target.name ? String(target.name) : null, msp: figureText(target.msp), range: figureText(target.range), sig: figureText(target.signature), res: target.resolution === 'best' ? 'best' : figureText(target.resolution), jam: figureText(target.jammer), src: target.source, tech }
}

// A number the query gives: null when blank, NaN when it is not a number that is above 0 (or 0 or more with `zero`).
const queryNumber = (value, zero = false) => {
  const text = String(single(value) === undefined ? '' : single(value)).trim()

  if (text === '') {
    return null
  }

  const number = Number(text)

  return Number.isFinite(number) && (zero ? number >= 0 : number > 0) ? number : NaN
}

// The missile target a query names: null when the query has none of its keys, else `{ target, problems }`. A target with any part missing or unreadable has `target: null` and its problems in words, so a page tells why it was not applied and never applies part of it.
export const queryMissileTarget = (query) => {
  const given = (key) => query && single(query[key]) !== undefined && single(query[key]) !== ''

  if (!query || !TARGET_KEYS.some(given)) {
    return null
  }

  const problems = []
  const figure = (key, label, { required = false, zero = false } = {}) => {
    const number = queryNumber(query[key], zero)

    if (number === null && required) {
      problems.push(`${label} is missing`)
    } else if (Number.isNaN(number)) {
      problems.push(`${label} is not a number ${zero ? 'of 0 or more' : 'above 0'}`)
    }

    return Number.isNaN(number) ? null : number
  }

  const msp = figure('msp', 'the missile size (msp)', { required: true })
  const range = figure('range', 'the range', { required: true })
  const signature = figure('sig', 'the target signature (sig)')
  const jammer = figure('jam', 'the jammer (jam)', { zero: true })
  const resolutionText = String(single(query.res) === undefined ? '' : single(query.res)).trim()
  const resolutionNumber = resolutionText === '' || resolutionText === 'best' ? null : queryNumber(resolutionText)
  const source = single(query.src)
  const missile = given('missile') ? queryId(query.missile) : null
  const tech = []

  if (resolutionText !== '' && resolutionText !== 'best' && !SENSOR_RESOLUTIONS_HS.includes(resolutionNumber)) {
    problems.push(`the resolution (res) is ${cutText(resolutionText)}, not best or one of the sensor resolutions (1 to 20, 25 to 200 in fives, 220 to 500 in twenties HS)`)
  }

  if (!MISSILE_TARGET_SOURCES.includes(source)) {
    problems.push(source === undefined || source === '' ? 'where the figures come from (src) is missing' : `where the figures come from (src) is ${cutText(source)}, not one of ${MISSILE_TARGET_SOURCES.join(', ')}`)
  }

  if (given('missile') && missile === null) {
    problems.push('the missile ID (missile) is not a whole number above 0')
  }

  if (source === 'saved' && !given('missile')) {
    problems.push('a saved missile names no missile ID')
  } else if (source !== 'saved' && MISSILE_TARGET_SOURCES.includes(source) && given('missile')) {
    problems.push(`a ${source} candidate is not a saved missile and names no missile ID`)
  }

  const parts = String(single(query.tech) || '').split(',').filter((part) => part !== '')

  if (parts.length > MAX_TARGET_TECH) {
    problems.push(`${parts.length} tech levels are named, and a missile is built on at most ${MAX_TARGET_TECH}`)
  }

  parts.slice(0, MAX_TARGET_TECH).forEach((part) => {
    const match = /^(\d+):(\d+):([rh])$/.exec(part)

    if (match && Number(match[1]) > 0 && Number(match[2]) > 0) {
      if (tech.some((item) => item.type === Number(match[1]))) {
        problems.push(`the tech line ${cutText(match[1])} is named more than once (${cutText(part)}), and a line has one level`)
      } else {
        tech.push({ type: Number(match[1]), id: Number(match[2]), kind: TECH_KIND_CODES[match[3]] })
      }
    } else {
      problems.push(`the tech level "${cutText(part)}" is not <type>:<TechSystemID>:<r or h>`)
    }
  })

  if (source === 'hypothetical' && !tech.some((item) => item.kind === 'hypothetical')) {
    problems.push('a hypothetical missile names no hypothetical tech level')
  } else if ((source === 'researched' || source === 'saved') && tech.some((item) => item.kind === 'hypothetical')) {
    problems.push(`a ${source} missile names a hypothetical tech level`)
  }

  const name = given('name') ? String(single(query.name)) : ''

  return { target: problems.length ? null : { missile, name, msp, range, signature, resolution: resolutionText === '' ? null : resolutionText === 'best' ? 'best' : resolutionNumber, jammer, source, tech }, problems }
}

// ---- The mission of the Deployment Planner ---------------------------------------------------------------------------

export const DEPLOYMENT_SUBJECTS = Object.freeze(['fleet', 'class', 'plan', 'scenario'])
// The alternatives a class plan can have, which a link counts from 1.
export const DEPLOYMENT_ALTERNATIVES = 3

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// The alternative of a class plan a query names: null when it has no `plan` and no `alternative`, else { uuid, alternative, name, problems }. `alternative` and `name` are null when left out: the plan alone. With any problem the page tells why the link was not applied and never applies part of it.
export const queryClassPlan = (query) => {
  const given = (key) => Boolean(query) && single(query[key]) !== undefined && single(query[key]) !== null && single(query[key]) !== ''

  if (!given('plan') && !given('alternative')) {
    return null
  }

  const uuid = given('plan') ? String(single(query.plan)) : null
  const alternative = given('alternative') ? queryId(query.alternative) : null
  const problems = []

  if (uuid === null) {
    problems.push('an alternative is named without a class plan')
  } else if (!UUID.test(uuid)) {
    problems.push(`the saved class plan (plan) is ${cutText(uuid)}, not a record ID`)
  }

  if (given('alternative') && (alternative === null || alternative > DEPLOYMENT_ALTERNATIVES)) {
    problems.push(`the alternative is not a whole number from 1 to ${DEPLOYMENT_ALTERNATIVES}`)
  }

  if (given('name') && !given('alternative')) {
    problems.push('the name of an alternative stands without its number (alternative)')
  }

  return { uuid, alternative, name: given('name') && alternative !== null ? String(single(query.name)) : null, problems }
}

// The fleet and the service a `/logistics` query names for the Replenishment view: { fleet, service, problems }, null for one it leaves out. With a problem nothing of the link is applied.
export const queryReplenish = (query) => {
  const [fleetText, service] = [query.fleet, query.service].map((value) => single(value) || null)
  const fleet = queryId(query.fleet)
  const problems = []

  if (fleetText !== null && fleet === null) {
    problems.push('the fleet ID (fleet) is not a whole number above 0')
  }

  if (service !== null && !['fuel', 'msp'].includes(service)) {
    problems.push(`the service is ${cutText(service)}, not fuel or maintenance supplies`)
  }

  return problems.length ? { fleet: null, service: null, problems } : { fleet, service, problems }
}

// The fleet and the ship a `/weapon-readiness` query names: null when it has neither, else { fleet, ship, problems }, `ship` null for the whole fleet. With a problem nothing of the link is applied.
export const queryWeaponReadiness = (query) => {
  const given = (key) => cleanQuery({ value: single(query[key]) }).value !== undefined
  const [fleet, ship] = [query.fleet, query.ship].map(queryId)
  const problems = []

  if (!given('fleet') && !given('ship')) {
    return null
  }

  if (!given('fleet')) {
    problems.push('a ship is named without its fleet')
  } else if (fleet === null) {
    problems.push('the fleet ID (fleet) is not a whole number above 0')
  }

  if (given('ship') && ship === null) {
    problems.push('the ship ID (ship) is not a whole number above 0')
  }

  return problems.length ? { fleet: null, ship: null, problems } : { fleet, ship, problems }
}

// The mission a `/deployment` query names: null when the query has none of its keys, else { subject, name, ship, from, to, returnTo, cruise, days, problems }. `subject` is { type: 'fleet' | 'class', id }, { type: 'plan', uuid, alternative } (the alternative counted from 1) or { type: 'scenario', uuid }; `name` is the alternative's own name, which tells one that moved from one that is gone (utilities/class-links.js `planLinkState`); `ship` is the ShipID of the ship of the fleet the link is about; `from` and `to` are place keys; `returnTo` is 'none', 'origin' or a place key; `cruise` is a share above 0 to 1 and `days` a duration above 0. A part the query leaves out is null. With any problem every part is null, so a page tells why the link was not applied and never applies part of it.
export const queryDeployment = (query) => {
  const given = (key) => Boolean(query) && single(query[key]) !== undefined && single(query[key]) !== null && single(query[key]) !== ''
  const empty = { subject: null, name: null, ship: null, from: null, to: null, returnTo: null, cruise: null, days: null }

  if (![...DEPLOYMENT_SUBJECTS, 'alternative', 'ship', 'from', 'to', 'return', 'cruise', 'days'].some(given)) {
    return null
  }

  const problems = []
  const named = DEPLOYMENT_SUBJECTS.filter(given)
  const [type] = named
  const placeOf = (key) => {
    const found = given(key) ? queryPlace(query[key]) : null

    if (given(key) && !found) {
      problems.push(`${key} is ${cutText(single(query[key]))}, not a place`)
    }

    return found ? place[found.kind](found.id) : null
  }
  let subject = null
  let name = null

  if (named.length > 1) {
    problems.push(`${named.join(' and ')} are named together, and a deployment is of one of them`)
  } else if (type === 'fleet' || type === 'class') {
    subject = { type, id: queryId(query[type]) }

    if (subject.id === null) {
      problems.push(`the ${type} ID (${type}) is not a whole number above 0`)
    }
  } else if (type === 'plan') {
    const plan = queryClassPlan(query)

    subject = { type, uuid: plan.uuid, alternative: plan.alternative || 1 }
    name = plan.name
    problems.push(...plan.problems)
  } else if (type) {
    const uuid = String(single(query[type]))

    subject = { type, uuid }

    if (!UUID.test(uuid)) {
      problems.push(`the saved deployment (scenario) is ${cutText(uuid)}, not a record ID`)
    }
  }

  if (given('alternative') && type !== 'plan') {
    problems.push('an alternative is named without a class plan')
  }

  const ship = given('ship') ? queryId(query.ship) : null

  if (given('ship') && type !== 'fleet') {
    problems.push('a ship is named without its fleet')
  } else if (given('ship') && ship === null) {
    problems.push('the ship ID (ship) is not a whole number above 0')
  }

  const from = placeOf('from')
  const to = placeOf('to')
  const back = given('return') ? String(single(query.return)) : null
  const returnTo = back === null || back === 'none' || back === 'origin' ? back : placeOf('return')
  const percent = queryNumber(query && query.cruise)
  const days = queryNumber(query && query.days)

  if (type === 'fleet' && from !== null) {
    problems.push('a start (from) is named for a fleet, which starts where it is')
  }

  if (Number.isNaN(percent) || percent > 100) {
    problems.push('the cruise share (cruise) is not a percentage above 0 to 100')
  }

  if (Number.isNaN(days)) {
    problems.push('the duration (days) is not a number above 0')
  }

  if (given('to') && given('days')) {
    problems.push('a destination (to) and a duration (days) are named together, and a deployment takes one of them')
  } else if (given('days') && back !== null && back !== 'none' && back !== 'origin') {
    problems.push('a return to a place needs a destination (to), and the link names a duration')
  }

  return problems.length ? { ...empty, problems } : { subject, name, ship, from, to, returnTo, cruise: percent === null ? null : percent / 100, days, problems }
}

// What the Colonization Planner and the Mineral Breakdown need to name a body before their reads are in.
export const bodyReference = (body) => ({
  SystemBodyID: body.SystemBodyID,
  SystemBodyName: body.SystemBodyName,
  SystemName: body.SystemName,
  BodyClass: body.BodyClass,
  ComponentNumber: body.ComponentNumber,
  PlanetNumber: body.PlanetNumber,
  OrbitNumber: body.OrbitNumber,
})

// The `bodies` query as body references; an unreadable one counts as none.
export const queryBodies = (value) => {
  try {
    const bodies = JSON.parse(single(value) || '[]')

    return Array.isArray(bodies) ? bodies.filter((body) => body && queryId(body.SystemBodyID)) : []
  } catch (error) {
    return []
  }
}

const PLACE_KINDS = ['colony', 'fleet', 'system', 'body', 'jump', 'lagrange', 'waypoint', 'wreck', 'lifepod', 'survey', 'contact', 'aether']

// Frozen, as `linkTo` is, so a page can hand them to its template through `data()` without Vue observing them.
export const place = Object.freeze(Object.fromEntries(PLACE_KINDS.map((kind) => [kind, (id) => `${kind}:${id}`])))

// `fleet:12` as { kind: 'fleet', id: 12 }, or null.
export const queryPlace = (value) => {
  const [kind, id] = String(single(value) || '').split(':')

  return PLACE_KINDS.includes(kind) && queryId(id) ? { kind, id: queryId(id) } : null
}

// `jump:3,wreck:7` as place keys, in order and with repeats; anything that isn't a place is left out.
export const queryPlaceKeys = (value) => String(single(value) || '').split(',').map(queryPlace).filter(Boolean).map(({ kind, id }) => place[kind](id))

// A route's ends in the query's terms: a first place, the places between and a last place. Given as `stops`, an ordered list, the first is `from`, the last (of two or more) is `to` and the rest are `via`; given as `from`, `via` and `to`, each stays as it is, so a link may leave out the origin.
const routeEnds = ({ from, via, to, stops }) => (stops ? { from: stops[0], via: stops.slice(1, -1), to: stops.length > 1 ? stops[stops.length - 1] : undefined } : { from, via, to })

const ids = (values) => (values && values.length ? [...new Set(values)].join(',') : null)
const bodies = (values) => (values && values.length ? JSON.stringify(values.map(bodyReference)) : null)
const link = (path, values) => ({ path, query: cleanQuery(values) })

// The class plan keys of a link: an alternative and its name only beside the plan they are of.
const classPlanValues = ({ plan, alternative, name }) => ({ plan, alternative: plan ? alternative : null, name: plan && alternative ? name : null })

// Router locations for `:to` and `$router.push`.
export const linkTo = Object.freeze({
  map: (systemId, pointId) => link('/map', { system: systemId, point: systemId ? pointId : undefined }),
  minerals: ({ mineral, systems, bodies: picked } = {}) => link('/minerals', { mineral, systems: ids(systems), bodies: bodies(picked) }),
  planner: ({ systems, bodies: picked } = {}) => link('/habitability', { systems: ids(systems), bodies: bodies(picked) }),
  mineralOutlook: (mineralId) => link('/mineral-outlook', { mineral: mineralId }),
  routes: ({ cycle, fleet, ...ends } = {}) => {
    const { from, via, to } = routeEnds(ends)

    return link('/routes', { from, via: via && via.length ? via.join(',') : null, to, cycle: cycle ? 1 : null, fleet })
  },
  transport: ({ from, to } = {}) => link('/information', { from, to }),
  survey: (systemId) => link('/survey-progress', { system: systemId }),
  formations: (systemId) => link('/survey-progress', { formations: systemId }),
  lagrange: (systemId) => link('/lagrange', { system: systemId }),
  intelligence: (alienRaceId) => link('/intelligence', { race: alienRaceId }),
  history: (chart) => link('/history', { chart }),
  techTree: ({ tech, field, view } = {}) => link('/technologies', { tech, field, view }),
  colonyOutlook: (populationId) => link('/colony-outlook', { colony: populationId }),
  production: (populationId) => link('/production', { colony: populationId }),
  commanders: ({ commander, colony } = {}) => link('/commanders', { commander, colony }),
  // `fleet` and `service` ('fuel' or 'msp') are the picks of the Replenishment view, and left out of any other.
  logistics: (view, { fleet, service } = {}) => link('/logistics', { view, ...(view === 'replenish' ? { fleet, service } : {}) }),
  log: ({ system, colony } = {}) => link('/log', { system, colony }),
  warnings: ({ check, severity, group } = {}) => link('/warnings', { check, severity, group }),
  weaponReadiness: ({ fleet, ship } = {}) => link('/weapon-readiness', { fleet, ship: fleet ? ship : null }),
  propulsion: ({ class: classId, engine } = {}) => link('/propulsion', { class: classId, engine }),
  // `plan`, `alternative` and `name` are those of `classPlanValues`.
  classPlanner: ({ class: classId, ...plan } = {}) => link('/class-planner', { class: classId, ...classPlanValues(plan) }),
  // `subject` is one of `fleet` (with `ship`, the one of its ships the link is about), `class`, `plan` (the uuid of a class plan record, with `alternative` from 1 and its `name`) or `scenario` (the uuid of a saved deployment); `cruise` is a share above 0 to 1, `returnTo` 'none', 'origin' or a place key. A value that does not belong to the subject is left out.
  deployment: ({ fleet, ship, class: classId, plan, alternative, name, scenario, from, to, returnTo, cruise, days } = {}) => link('/deployment', { fleet, ship: fleet ? ship : null, class: classId, ...classPlanValues({ plan, alternative, name }), scenario, from: fleet ? null : from, to, return: returnTo, cruise: figureText(cruise === undefined || cruise === null ? null : cruise * 100), days: to ? null : figureText(days) }),
  designedTech: ({ design, missile } = {}) => link('/designed-tech', { design, missile }),
  sensors: ({ mode, sensor, target } = {}) => link('/sensors', { mode: target && !mode ? 'active' : mode, sensor, ...missileTargetValues(target) }),
  missileDesigner: ({ missile, name } = {}) => link('/missile-designer', { missile, name: missile ? name : undefined }),
  // The alternative of a class plan (`plan`, `alternative`, `name`) takes the place of `to`, or of `from` when `to` is given.
  shipyards: ({ view, yard, capacity, colony, class: classId, operation, from, to, ...plan } = {}) => link('/shipyards', { ...(classId ? { view: 'classes', operation, from, to: classId } : { view, yard, capacity: view === 'growth' && yard ? capacity : null, colony, operation, from, to }), ...classPlanValues(plan) }),
})
