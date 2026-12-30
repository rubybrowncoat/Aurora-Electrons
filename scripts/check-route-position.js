/*
  Checks the route-position contract (src/renderer/utilities/route-position.js, the plan that carries it, the mixin and the strip that show it, and the Route Finder, Transport and Hauling pages that use it) without a save.

  Every statement runs on endpoints, saved facts and a small SQLite database made here and on the real utilities, mixin, component and pages. Nothing is read from a save. The statements cover the acceptance of AE-087-02:
  - static positions are reproducible at a save timestamp: the same endpoints and facts give the same records whatever the arrival time asked for, each position is the one the save stores, and a body's age is the game time less the time the bodies were last moved;
  - a body, a fleet and a contact each give their own age and assumption, a fleet with orders and a contact are held where they are with nothing invented for later, and a contact seen before the game time is not supported;
  - a clock that is not read gives no age (never 0) and a place that never moves has none to give;
  - one gate states the mode: a family takes the propagated basis only with an adapter that gives a position, an adapter that cannot falls back to the saved position and says so, and the route's mode counts only the endpoints that move;
  - every dependent output states the same positions: the plan's legs, its totals and its running distances, a Transport run, a Hauling plan and a repeating route all take the records of the same endpoints from the same gate, so their mode and unknown conditions agree;
  - a result that rests on positions is an estimate that names what is held and unknown, an unavailable one stays so, and a route of fixed places is left as it was;
  - the read keeps to the race, and a fleet follows a body only at its exact position;
  - the kind of the body a place stands on (a body, a colony, a Lagrange point, an order's destination, a waypoint, a fleet orbiting a body or riding a Lagrange point) is read from the saved fields as the game moves it, every body that moves, an independent asteroid and a trojan included, following the one planet and moon switch whatever the asteroid switch the save stores says, a fixed body with no parent never moving, and is unknown where the fields were not read, driven from the real loaders over saves of every kind of body;
  - a fleet at a Lagrange point (`OrbitLagrangeID`) follows it only while it stands at the point's position, a waypoint carried by one moves with it, the mode of a fleet is `LagrangeStatus` (never the `AutoLP` text) and says whether an order takes Lagrange jumps, and the clock reads the cadence of the update (`OrbitalMovementInSubPulse`, `SubPulseLength` and the length of the latest increment);
  - each page tracks the read as an optional input under the key its label has, never holds the page back, shows the strip in its loading, failed and ready states and has a summary on every panel;
  - on the planted sub-pulse-motion-on specimen of scripts/lib/option-specimens.js (the fresh 3.3 save with the orbit update moved into each sub-pulse) the loader reads the update order on, and a fleet that reaches the race's capital world within the first step finds the world moved by that step, where the save as stored has it at its saved coordinates (`planted-sub-pulse`).

  Each planted fault (a copy of one source with one change, loaded in place of it) must fail the checks it names. Each benign edit and all of them together must leave every check green. Representative faults also run with all rewrites, for every check and reader path. Prints `N of N checks passed`; a check that fails, a fault that no named check catches and a fault whose anchor does not match each set exit code 1. `--no-mutations` skips the faults and the benign edits. `--only=text|text` selects fault and rewrite names or their stable `fault:N`, `composed:N`, `benign:N` and `benign:all` keys; the head still runs every check. `--detail` prints the named failures that catch a fault.

  The pages are checked by what they do (their computed rows evaluated on a pseudo instance) and by the compiled templates' elements and bound expressions. No statement matches source text or prose; only a planted fault names a source anchor, and each is found by an identifier, a key or a code expression.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const compiler = require('vue/compiler-sfc')
const sqlite3 = require('sqlite3')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { loadPage, loadModule, instantiate } = require('./lib/page-loader')
const { patched } = require('./lib/mutant-source')
const { mutating, refusePlanting } = require('./lib/no-mutations')
const { inParallel, jobs, runChild, lastJson } = require('./lib/check-pool')
const { chunksOf, spread } = require('./lib/mutant-chunks')
const { FIXTURE, PLAYED } = require('./lib/fixtures')
const { plantedSpecimen } = require('./lib/option-specimens')

const root = path.resolve(__dirname, '..')
const inRenderer = (...parts) => path.join(root, 'src', 'renderer', ...parts)

const FILES = {
  position: inRenderer('utilities', 'route-position.js'),
  plan: inRenderer('utilities', 'route-plan.js'),
  orbit: inRenderer('utilities', 'orbit-propagation.js'),
  jumpGraph: inRenderer('utilities', 'jump-graph.js'),
  mixin: inRenderer('mixins', 'route-position.js'),
  component: inRenderer('components', 'page', 'RoutePositions.vue'),
  routesPage: inRenderer('pages', 'routes.vue'),
  transportPage: inRenderer('pages', 'information.vue'),
  haulingPage: inRenderer('pages', 'hauling.vue'),
}

const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')]))

const memo = (make) => {
  let made = null

  return () => made || (made = make())
}

// ---- Fixtures ------------------------------------------------------------------------------------------------------
const GAME_TIME = 1000000
const BODY_TIME = 900000
const KM = 1e6

// The synthetic facts carry an update order and the sub-pulse and increment lengths a save stores; the app reads only the order, and the flights run in the loaded copy whose fixed step is a second so boundary jumps fit inside the arrival tolerance. The loader and real-save checks run the shipped 1,800-second step.
const CADENCE = { orbitalMovementInSubPulse: 1, subPulseLength: 1, incrementLength: 432000 }

const CLOCK = { gameTime: GAME_TIME, lastGrowthTime: BODY_TIME, orbitalMotion: 1, ...CADENCE }

// The race's fleets as the read gives them: 5 idle since 950000, 6 orbiting a body with nothing queued, 7 with two queued orders, 11 anchored to fleet 5 with no orders of its own, 13 riding the Lagrange point of a planet (91), 14 riding a point of an asteroid (92), which the game never moves, and 15 anchored to point 91 but no longer at its position. Each has the mode `LagrangeStatus` stores. The race's waypoints: 31 carried by no body, 32 by a planet, 33 by an asteroid, 34 with an orbit association that is not recorded, 38 carried by the point of a planet, 39 by a point that never moves and 40 by a point that is not recorded.
const FACTS = {
  clock: CLOCK,
  fleets: {
    5: { lastMoveTime: 950000, following: false, orders: 0, anchor: 0 },
    6: { lastMoveTime: 100, following: true, group: 'moving', orders: 0, anchor: 0 },
    7: { lastMoveTime: 970000, following: false, orders: 2, anchor: 0 },
    11: { lastMoveTime: 960000, following: false, orders: 0, anchor: 5 },
    13: { lastMoveTime: 960000, following: true, group: 'moving', point: 91, mode: 'plotted', orders: 0, anchor: 0 },
    14: { lastMoveTime: 960000, following: true, group: 'static', point: 92, mode: 'manual', orders: 0, anchor: 0 },
    15: { lastMoveTime: 960000, following: false, group: null, point: 91, mode: 'dynamic', orders: 0, anchor: 0 },
  },
  waypoints: {
    31: { orbit: 0, point: 0, group: null },
    32: { orbit: 3, point: 0, group: 'moving' },
    33: { orbit: 4, point: 0, group: 'moving' },
    34: { orbit: null, point: 0, group: null },
    38: { orbit: 0, point: 91, group: 'moving' },
    39: { orbit: 0, point: 92, group: 'static' },
    40: { orbit: 0, point: null, group: null },
  },
  problems: [],
}

const BODY = { family: 'body', key: 'body:3', id: 3, name: 'Earth', SystemID: 1, Xcor: 10, Ycor: 5, group: 'moving' }
const FIXED = { family: 'jump-point', key: 'jump:11', id: 11, name: 'Gate', SystemID: 1, Xcor: 100, Ycor: 0 }
const IDLE = { family: 'fleet', key: 'fleet:5', id: 5, name: 'Idle', SystemID: 1, Xcor: 1, Ycor: 1 }
const FOLLOWER = { family: 'fleet', key: 'fleet:6', id: 6, name: 'Follower', SystemID: 1, Xcor: 10, Ycor: 5 }
const BUSY = { family: 'fleet', key: 'fleet:7', id: 7, name: 'Busy', SystemID: 1, Xcor: 2, Ycor: 2 }
const ANCHORED = { family: 'fleet', key: 'fleet:11', id: 11, name: 'Anchored', SystemID: 1, Xcor: 5, Ycor: 5 }
const WAYPOINTS = Object.fromEntries([[31, 'Fixed waypoint'], [32, 'Planet waypoint'], [33, 'Asteroid waypoint'], [34, 'Unread waypoint']].map(([id, name]) => [id, { family: 'waypoint', key: `waypoint:${id}`, id, name, SystemID: 1, Xcor: 7, Ycor: 7 }]))
const SEEN = { family: 'contact', key: 'contact:9', id: 9, name: 'Seen', SystemID: 1, Xcor: 3, Ycor: 3, lastUpdate: 990000 }
const CURRENT = { ...SEEN, key: 'contact:10', id: 10, name: 'Current', lastUpdate: GAME_TIME }
const RIDER = { family: 'fleet', key: 'fleet:13', id: 13, name: 'Rider', SystemID: 1, Xcor: 20, Ycor: 20 }
const HELD_RIDER = { family: 'fleet', key: 'fleet:14', id: 14, name: 'Rider of a held point', SystemID: 1, Xcor: 30, Ycor: 30 }
const LEFT_POINT = { family: 'fleet', key: 'fleet:15', id: 15, name: 'Left its point', SystemID: 1, Xcor: 21, Ycor: 20 }
const POINT_WAYPOINTS = Object.fromEntries([[38, 'Waypoint at a planet\'s point'], [39, 'Waypoint at a held point'], [40, 'Waypoint at an unread point']].map(([id, name]) => [id, { family: 'waypoint', key: `waypoint:${id}`, id, name, SystemID: 1, Xcor: 20, Ycor: 20 }]))

const stop = (kind, id, extra = {}) => ({ key: `${kind}:${id}`, kind, name: `${kind} ${id}`, SystemID: 1, Xcor: 10, Ycor: 5, ...extra })

const jumpPoint = (WarpPointID, SystemID, WPLink, Xcor) => ({ WarpPointID, SystemID, WPLink, Distance: 0, Xcor, Ycor: 0, JumpGateStrength: 0, Explored: 1, MilitaryRestricted: 0, IgnoreForDistance: 0 })

// Systems 1 and 2 joined by one explored link, a mile apart.
const LINKS = [jumpPoint(11, 1, 21, 1000), jumpPoint(21, 2, 11, 0)]

const asJson = (value) => JSON.parse(JSON.stringify(value))

// A summary with its records and assumptions in a fixed order, to compare what two paths state whatever order they list it in.
const canonical = (positions) => ({ ...asJson(positions), records: asJson(positions.records).sort((a, b) => (a.identity.key < b.identity.key ? -1 : 1)), assumptions: [...positions.assumptions].sort() })

// ---- A SQLite database that answers the loader's queries --------------------------------------------------------------
const RIDER_TABLES = `
  create table FCT_Wrecks (WreckID, GameID, SystemID, OrbitLagrangeID, Xcor, Ycor);
  create table FCT_Lifepods (LifepodID, GameID, SystemID, OrbitLagrangeID, Xcor, Ycor);
  create table FCT_MissileSalvo (MissileSalvoID, GameID, SystemID, OrbitLagrangeID, Xcor, Ycor, RaceID);
`

const SCHEMA = `
  ${RIDER_TABLES}
  create table FCT_RaceSysSurvey (GameID, RaceID, SystemID);
  create table FCT_Game (GameID integer, GameTime real, LastGrowthTime real, OrbitalMotion integer, OrbitalMotionAst integer, OrbitalMovementInSubPulse integer, SubPulseLength integer);
  create table FCT_Increments (IncrementID integer, GameID integer, GameTime real, Length integer);
  create table FCT_Fleet (FleetID integer, GameID integer, RaceID integer, LastMoveTime real, OrbitBodyID integer, Xcor real, Ycor real, AnchorFleetID integer, OrbitLagrangeID integer, LagrangeStatus integer, AutoLP text, SystemID integer default 1);
  create table FCT_MoveOrders (FleetID integer, GameID integer, MoveOrder integer);
  create table FCT_SystemBody (SystemBodyID integer, Xcor real, Ycor real, BodyClass integer, TrojanAsteroid integer, ParentBodyID integer, FixedBody integer, FixedBodyParentID integer, GameID integer);
  create table FCT_LagrangePoint (LagrangePointID integer, GameID integer, PlanetID integer, Xcor real, Ycor real, SystemID integer default 1);
  create table FCT_Waypoint (WaypointID integer, GameID integer, RaceID integer, OrbitBodyID integer, OrbitLagrangeID integer, SystemID integer default 1, Xcor real, Ycor real);
`

// Every fleet stores the legacy `AutoLP` text 'TRUE' as the saves of the line do, whatever its mode: the mode is `LagrangeStatus` (0 Manual, 1 Plotted, 2 Dynamic, as listed below), so a read that took the text for the mode would give every fleet the same one.
const ROWS = `
  insert into FCT_Game values (1, 1000000, 900000, 1, 0, 1, 7200);
  insert into FCT_Increments values (1, 1, 100000, 5000), (2, 1, 990000, 10000), (3, 2, 999999, 777);
  insert into FCT_SystemBody values (3, 10, 5, 1, 0, 0, 0, 0, 1);
  insert into FCT_SystemBody values (4, 12, 5, 3, 0, 0, 0, 0, 1);
  insert into FCT_LagrangePoint (LagrangePointID, GameID, PlanetID, Xcor, Ycor) values (91, 1, 3, 20, 20), (92, 1, 4, 30, 30);
  insert into FCT_Fleet values (5, 1, 2, 950000, 0, 1, 1, 0, 0, 0, 'TRUE', 1);
  insert into FCT_Fleet values (6, 1, 2, 100, 3, 10, 5, 0, 0, 2, 'TRUE', 1);
  insert into FCT_Fleet values (7, 1, 2, 970000, 0, 2, 2, 0, 0, 1, 'TRUE', 1);
  insert into FCT_Fleet values (8, 1, 2, 960000, 3, 10, 6, 0, 0, 2, 'TRUE', 1);
  insert into FCT_Fleet values (9, 1, 2, null, 3, 0, 0, 0, 0, 2, 'TRUE', 1);
  insert into FCT_Fleet values (10, 1, 2, 960000, 4, 10, 5, 0, 0, 0, 'TRUE', 1);
  insert into FCT_Fleet values (11, 1, 2, 960000, 0, 5, 5, 5, 0, 2, 'TRUE', 1);
  insert into FCT_Fleet values (12, 1, 2, 960000, 0, 6, 6, null, 0, null, 'TRUE', 1);
  insert into FCT_Fleet values (13, 1, 2, 960000, 0, 20, 20, 0, 91, 1, 'TRUE', 1);
  insert into FCT_Fleet values (14, 1, 2, 960000, 0, 30, 30, 0, 92, 0, 'TRUE', 1);
  insert into FCT_Fleet values (15, 1, 2, 960000, 0, 21, 20, 0, 91, 2, 'TRUE', 1);
  insert into FCT_Fleet values (16, 1, 2, 960000, 0, 20, 20, 0, 93, 2, 'TRUE', 1);
  insert into FCT_Fleet values (20, 1, 3, 960000, 0, 4, 4, 0, 0, 0, 'TRUE', 1);
  insert into FCT_Fleet values (21, 2, 2, 960000, 0, 4, 4, 0, 0, 0, 'TRUE', 1);
  insert into FCT_MoveOrders values (7, 1, 1), (7, 1, 2), (7, 2, 1), (21, 2, 1);
  insert into FCT_Waypoint (WaypointID, GameID, RaceID, OrbitBodyID, OrbitLagrangeID, Xcor, Ycor) values (31, 1, 2, 0, 0, 7, 7), (32, 1, 2, 3, 0, 7, 7), (33, 1, 2, 4, 0, 7, 7), (34, 1, 2, null, 0, 7, 7), (35, 1, 2, 99, 0, 7, 7), (36, 1, 3, 3, 0, 7, 7), (37, 2, 2, 3, 0, 7, 7), (38, 1, 2, 0, 91, 20, 20), (39, 1, 2, 0, 92, 20, 20);
`

// The loaders' `database.query(sql, { replacements })` over a node-sqlite3 handle.
const wrapped = (raw) => ({
  query: (sql, { replacements = {} } = {}) => new Promise((resolve, reject) => raw.all(sql.replace(/:([A-Za-z]+)\b/g, (_match, name) => String(replacements[name])), (error, found) => (error ? reject(error) : resolve([found])))),
  close: () => raw.close(),
})

const databaseOf = async (schema, rows) => {
  const raw = new sqlite3.Database(':memory:')
  const exec = (sql) => new Promise((resolve, reject) => raw.exec(sql, (error) => (error ? reject(error) : resolve())))

  await exec(schema)
  await exec(rows)

  return wrapped(raw)
}

const STORE = { getters: {}, state: {}, dispatch: async () => {} }

// ---- The world: the modules, the mixin, the component and the pages as shipped, or with edits planted -------------------
const resolved = (edit, text) => {
  if (!edit.at) {
    return edit
  }

  const found = [...text.matchAll(new RegExp(edit.at.source, `${edit.at.flags.replace('g', '')}g`))]

  if (found.length !== 1) {
    throw new Error(`The edit of ${edit.target} (${edit.label}) matches ${found.length} times, not once`)
  }

  return { ...edit, from: found[0][0], to: edit.to(found[0]) }
}

const worldOf = (edits = []) => {
  const text = { ...ORIGINALS }

  edits.forEach((edit) => {
    const change = resolved(edit, text[edit.target])

    text[edit.target] = patched(FILES[edit.target], text[edit.target], change.from, change.to)
  })

  // Carry condition and assumption identities through the real result pipeline without reading their captions.
  const tagged = (source, table) => patched(FILES.position, source, `export const ${table} = Object.freeze(`, `export const ${table} = ((entries) => Object.freeze(Object.fromEntries(Object.keys(entries).map((key) => [key, '${table}:' + key]))))(`)
  const position = ['CONDITIONS', 'ASSUMPTIONS'].reduce(tagged, text.position)

  // Two loaded copies: the shipped one runs the app's fixed 1,800-second step, and the fine one rewrites that constant to a second in the loaded copy only, labelled test-only, because a synthetic flight whose boundary jump is a movement of 1,800 seconds cannot settle inside the arrival tolerance. The loader, the real-save case and the fixed-step contract run the shipped copy.
  const sourceOf = (seconds) => ({ 'route-position': position, 'route-plan': text.plan, 'orbit-propagation': text.orbit.replace('export const STEP_SECONDS = 1800', `export const STEP_SECONDS = ${seconds}`), 'jump-graph': text.jumpGraph })
  const pageSourcesOf = (utility) => ({
    'utilities/route-position': utility['route-position'],
    'utilities/route-plan': utility['route-plan'],
    'utilities/orbit-propagation': utility['orbit-propagation'],
    'utilities/jump-graph': utility['jump-graph'],
    'mixins/route-position': text.mixin,
    'components/page/RoutePositions': text.component,
    'pages/routes': text.routesPage,
    'pages/information': text.transportPage,
    'pages/hauling': text.haulingPage,
  })
  const labelsOf = 'export default (labels) => ({ computed: { inputLabels: () => labels } })'
  const loaded = (seconds) => {
    const utilitySources = sourceOf(seconds)
    const pageSources = pageSourcesOf(utilitySources)
    const modules = memo(() => loadUtilities(['route-position', 'route-plan', 'orbit-propagation', 'jump-graph', 'transport', 'haul-plan', 'provenance', 'places', 'fleet-profile', 'route-time', 'replenishment-sources', 'deployment-plan', 'deployment-stops', 'place-data', 'deep-links'], { sources: utilitySources }))
    const component = memo(() => loadPage('components/page/RoutePositions', { sources: pageSources }))
    const load = (name) => memo(() => loadPage(name, { sources: pageSources, modules: { 'mixins/load-state': labelsOf } }))
    // Export the cache function from the page's own private graph, so its database wrapper and cached calculations use one WeakMap even when another page loads between them.
    const kept = (name) => {
      let cache = null
      const load = memo(async () => {
        const source = patched(`${name}.vue`, pageSources[name], '</script>', "\nexport { cacheQueries as __routePositionCacheQueries } from '../utilities/query-cache'\n</script>")
        const page = await loadModule(name, { sources: { ...pageSources, [name]: source }, modules: { 'mixins/load-state': labelsOf } })

        cache = { cacheQueries: page.__routePositionCacheQueries }

        return page.default
      })

      return { cache: () => cache, load }
    }
    const transport = kept('pages/information')
    const hauling = kept('pages/hauling')

    return { modules, component, routes: load('pages/routes'), transport: transport.load, hauling: hauling.load, caches: { transport: transport.cache, hauling: hauling.cache } }
  }
  const shipped = loaded(1800)
  const fine = loaded(1)

  return { text, ...shipped, fine, shippedModules: shipped.modules }
}

// ---- The checks --------------------------------------------------------------------------------------------------------
const CHECKS = []
const check = (name, description, run, fine = false) => CHECKS.push({ name, description, run, fine })
// A check of a synthetic flight, run in the loaded copy whose step is rewritten to a second.
const checkFine = (name, description, run) => check(name, description, run, true)

const positionsOf = async (w, endpoints, options = { facts: FACTS }) => (await w.modules())['route-position'].routePositions(endpoints, options)

const recordOf = (positions, key) => positions.records.find((record) => record.identity.key === key)

check('static-baseline', 'static positions are reproducible at a save timestamp: the same records whatever the arrival time, the saved position and the age as the game time less the last body update', async (w) => {
  const endpoints = [BODY, FIXED, IDLE, BUSY, SEEN]
  const first = await positionsOf(w, endpoints)
  const again = await positionsOf(w, endpoints, { facts: JSON.parse(JSON.stringify(FACTS)) })
  const later = await positionsOf(w, endpoints, { facts: FACTS, at: 9e9 })
  const earlier = await positionsOf(w, endpoints, { facts: FACTS, at: 5 })

  assert.deepEqual(asJson(first), asJson(again), 'the same facts, the same records')
  assert.deepEqual(asJson(first), asJson(later), 'the arrival time moves nothing on the static basis')
  assert.deepEqual(asJson(first), asJson(earlier))
  assert.equal(first.mode, 'static')
  first.records.forEach((record) => {
    assert.equal(record.basis, 'static', `${record.identity.key} is on the static basis`)
    assert.ok(Object.isFrozen(record), `${record.identity.key} is frozen`)
    assert.deepEqual({ ...record.position }, { SystemID: 1, Xcor: record.position.Xcor, Ycor: record.position.Ycor })
  })

  const body = recordOf(first, 'body:3')

  assert.deepEqual({ ...body.position }, { SystemID: 1, Xcor: 10, Ycor: 5 }, 'the position is the one the save stores')
  assert.equal(body.observedAt, GAME_TIME)
  assert.equal(body.age, 0, 'saved coordinates are current at the game time, not the construction time')
  assert.equal(body.clock, 'body')
  assert.equal(body.moves, true)
  assert.equal(body.identity.family, 'body')
})

check('legs-own-age', 'a body, a fleet and a contact each give their own age and assumption, a fleet with orders and a contact are held with no later position invented, and a contact seen earlier is not supported', async (w) => {
  const positions = await positionsOf(w, [BODY, IDLE, FOLLOWER, BUSY, SEEN, CURRENT, FIXED])
  const [body, idle, follower, busy, seen, current, fixed] = positions.records

  assert.equal(body.age, 0)
  assert.equal(idle.age, GAME_TIME - 950000, 'an idle fleet is dated by its last move')
  assert.equal(idle.clock, 'fleet')
  assert.equal(idle.moves, false)
  assert.equal(follower.clock, 'body', 'a fleet orbiting a body moves with it and takes the body clock')
  assert.equal(follower.age, 0)
  assert.equal(busy.age, GAME_TIME - 970000)
  assert.equal(seen.age, GAME_TIME - 990000, 'a contact is dated by its last update')
  assert.equal(seen.clock, 'contact')
  assert.equal(current.age, 0, 'a contact seen at the game time is current')
  assert.equal(new Set([body, idle, busy, seen].map((record) => record.assumption)).size, 4, 'each family states its own assumption')
  assert.equal(new Set([body.age, idle.age, busy.age, seen.age]).size, 4, 'and its own age')

  assert.ok(busy.conditions.includes('fleet-orders'), 'queued orders are said')
  assert.equal(busy.moves, null, 'whether a fleet with orders moves is not known')
  assert.deepEqual({ ...busy.position }, { SystemID: 1, Xcor: 2, Ycor: 2 }, 'and no later position is invented for it')
  assert.ok(!idle.conditions.includes('fleet-orders'))
  assert.ok(seen.conditions.includes('contact-motion'), 'a contact moves on its own')
  assert.ok(seen.conditions.includes('stale-contact'))
  assert.equal(seen.supported, false, 'a contact seen before the game time is not carried forward')
  assert.equal(current.supported, true)
  assert.deepEqual({ ...seen.position }, { SystemID: 1, Xcor: 3, Ycor: 3 }, 'a contact stays where it was seen')

  assert.equal(fixed.age, null, 'a place that never moves has no age to give')
  assert.equal(fixed.moves, false)
  assert.deepEqual(fixed.conditions, [])
  assert.equal(positions.moving, 5, 'everything but the fixed place and the idle fleet moves or may')
  assert.deepEqual(positions.unsupported, ['contact:9'])
  assert.ok(positions.unknown)
  assert.ok(positions.caveat)
  assert.equal(positions.oldest, GAME_TIME - 970000, 'the oldest moving position is the independent busy fleet')
})

check('motion-switch', 'whether a body moves follows the game\'s one orbital motion switch, an unrecorded switch is unknown, the asteroid switch gates nothing and the life pod family is not supported', async (w) => {
  const off = await positionsOf(w, [BODY], { facts: { ...FACTS, clock: { ...CLOCK, orbitalMotion: 0 } } })

  assert.equal(off.records[0].moves, false, 'a body that does not move is exact')
  assert.equal(off.caveat, false)

  const unknown = await positionsOf(w, [BODY], { facts: { ...FACTS, clock: { ...CLOCK, orbitalMotion: null } } })

  assert.equal(unknown.records[0].moves, null)
  assert.ok(unknown.records[0].conditions.includes('motion-switch'))

  const rock = { ...BODY, key: 'body:4', id: 4, group: 'asteroid' }
  const bodyFields = { id: 4, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance: 2, bearing: 90, year: 8760, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: 1, ycor: 1 }
  const readOf = (fields) => ({ bodies: { 4: { ...bodyFields, ...fields } }, stars: {}, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: {} })
  const held = readOf({})
  const clockOf = (planets, asteroids) => ({ ...CLOCK, orbitalMotion: planets, orbitalMotionAst: asteroids })
  const pickedOnly = await positionsOf(w, [rock], { facts: { ...FACTS, clock: clockOf(1, 0) } })

  assert.equal(pickedOnly.records[0].moves, null, 'a picker label does not read the fixed flag or parent classification')
  assert.deepEqual(pickedOnly.records[0].conditions, ['motion-classification'])

  for (const asteroids of [0, null, 1]) {
    const split = await positionsOf(w, [rock], { facts: { ...FACTS, orbits: held, clock: clockOf(1, asteroids) } })

    assert.equal(split.records[0].moves, true, `an independent asteroid moves with the planet and moon switch, its own switch reading ${asteroids} gating nothing`)
    assert.deepEqual(split.records[0].conditions, [])
  }

  const frozen = await positionsOf(w, [rock], { facts: { ...FACTS, orbits: held, clock: clockOf(0, 1) } })

  assert.equal(frozen.records[0].moves, false, 'with planet and moon motion off nothing moves, whatever the asteroid switch says')
  assert.deepEqual(frozen.records[0].conditions, [])
  assert.equal(frozen.caveat, false)

  const unread = await positionsOf(w, [rock], { facts: { ...FACTS, orbits: held, clock: clockOf(null, 1) } })

  assert.equal(unread.records[0].moves, null, 'a planet and moon switch that was never read leaves it unknown, whatever the asteroid switch says')
  assert.ok(unread.records[0].conditions.includes('motion-switch'))

  for (const planets of [1, 0, null]) {
    const fixed = await positionsOf(w, [rock], { facts: { ...FACTS, orbits: readOf({ fixed: 1, fixedParentId: 0 }), clock: clockOf(planets, 1) } })

    assert.equal(fixed.records[0].moves, false, `a fixed body with no parent is held where it is saved, a known value (planet switch ${planets})`)
    assert.deepEqual(fixed.records[0].conditions, [])
    assert.equal(fixed.caveat, false)
  }

  const drifting = await positionsOf(w, [{ family: 'lifepod', key: 'lifepod:1', id: 1, SystemID: 1, Xcor: 1, Ycor: 1 }])

  drifting.records.forEach((record) => {
    assert.equal(record.supported, false)
    assert.ok(record.conditions.includes('drift-unobserved'))
  })
  assert.equal((await positionsOf(w, [{ family: 'moon-base', key: 'x:1', id: 1, SystemID: 1, Xcor: 1, Ycor: 1 }])).records[0].conditions[0], 'family-unknown')
})

check('unread-classification', 'unread body, waypoint and following-fleet classifications stay unknown with motion on and static with motion off', async (w) => {
  const rp = (await w.modules())['route-position']
  const endpoints = [{ ...BODY, group: 'planet' }, WAYPOINTS[32], FOLLOWER]

  for (const group of [null, undefined, 'unknown', 'planet']) {
    for (const motion of [1, 0]) {
      const facts = { ...FACTS, clock: { ...CLOCK, orbitalMotion: motion }, fleets: { ...FACTS.fleets, 6: { ...FACTS.fleets[6], group } }, waypoints: { ...FACTS.waypoints, 32: { ...FACTS.waypoints[32], group } } }
      const records = rp.routePositions(endpoints, { facts }).records

      records.forEach((record) => {
        assert.equal(record.moves, motion === 0 ? false : null, `${record.family}: unread classification is not movement`)
        assert.equal(record.conditions.includes('motion-classification'), motion === 1, `${record.family}: the cause is disclosed`)
      })
    }
  }
})

check('point-identity', 'a fleet follows only its referenced point in the same game and system; coincidence without identity and inconsistent references do not make followers', async (w) => {
  const rp = (await w.modules())['route-position']
  const rows = ROWS + `
    insert into FCT_LagrangePoint values (94, 1, 3, 20, 20, 2), (95, 2, 3, 20, 20, 1), (96, 1, 3, 20, 20, 1);
    insert into FCT_Fleet values (30, 1, 2, 960000, 0, 20, 20, 0, 94, 2, 'TRUE', 1), (31, 1, 2, 960000, 0, 20, 20, 0, 95, 2, 'TRUE', 1), (32, 1, 2, 960000, 0, 20, 20, 0, 0, 2, 'TRUE', 1), (33, 1, 2, 960000, 0, 20, 20, 0, 96, 2, 'TRUE', 1);
  `
  const database = await databaseOf(SCHEMA, rows)
  const facts = await rp.loadPositionFacts(database, { GameID: 1, RaceID: 2 })

  for (const id of [30, 31]) {
    assert.equal(facts.fleets[id].following, false, 'a same-position point in another system or game is not the referenced local point')
    assert.equal(facts.fleets[id].pointInconsistent, true)
    const record = rp.positionRecord({ ...RIDER, id, key: 'fleet:' + id }, { facts })

    assert.ok(record.conditions.includes('fleet-point-inconsistent'))
    assert.notEqual(record.assumption, 'fleet-following')
    assert.equal(record.clock, 'fleet')
  }
  assert.equal(facts.fleets[32].following, false, 'coincident coordinates without a positive reference do not imply following')
  assert.equal(facts.fleets[33].following, true, 'a consistent positive identity at exactly the point follows')
  database.close()
})

check('motion-matrix', 'whether an endpoint moves follows the one motion switch for every kind of place, a switch read as 0 being known to be off and one never read unknown, the asteroid switch the save stores gating nothing: branch by planet switch by asteroid switch, each cell against the rule written out here', async (w) => {
  const rp = (await w.modules())['route-position']
  const rock = (id, extra = {}) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance: 2, bearing: 90, year: 8760, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: 1, ycor: 1, ...extra })
  const bodies = { 1: rock(1, { bodyClass: 1, eccentricity: 0.1 }), 2: rock(2, { bodyClass: 2, parentId: 1 }), 3: rock(3, { trojan: 60, parentId: 1 }), 4: rock(4), 5: rock(5, { bodyClass: 5, eccentricity: 0.5 }), 6: rock(6, { eccentricity: 0.3 }), 7: rock(7, { fixed: 1, fixedParentId: 0 }), 8: rock(8, { fixed: 1, fixedParentId: 1 }), 9: rock(9, { fixed: 1, fixedParentId: 4 }), 10: rock(10, { fixed: 1, fixedParentId: null }) }
  const orbits = { bodies, stars: {}, points: { 91: { id: 91, planetId: 1 }, 92: { id: 92, planetId: 4 } }, hidden: {}, hiddenPoints: {}, bodyOf: { 71: 1, 72: 4 } }
  const at = { SystemID: 1, Xcor: 1, Ycor: 1 }
  const body = (id, group) => ({ family: 'body', key: 'body:' + id, id, ...at, ...(group ? { group } : {}) })
  const waypoint = (id) => ({ family: 'waypoint', key: 'waypoint:' + id, id, ...at })
  const waypoints = { 1: { orbit: 0, point: 0, group: null }, 2: { orbit: 1, point: 0, group: 'moving' }, 3: { orbit: 4, point: 0, group: 'moving' }, 4: { orbit: 4, point: 0, group: 'unknown' }, 5: { orbit: null, point: 0, group: null }, 6: { orbit: 9, point: 0, group: 'static' }, 7: { orbit: 0, point: 91, group: 'moving' }, 8: { orbit: 0, point: 92, group: 'static' }, 9: { orbit: 0, point: null, group: null } }

  // The rule: nothing moves with the planet and moon switch off; a fixed body with no parent never moves; every other body (a planet, moon, comet, trojan or independent asteroid, or what rides one) follows the planet switch whatever the asteroid switch says; what is not read is unknown.
  const planetRule = (planets) => (planets === 1 ? true : planets === 0 ? false : null)
  const unreadRule = (planets) => (planets === 0 ? false : null)
  const BRANCHES = [
    { name: 'planet', endpoint: body(1), rule: planetRule },
    { name: 'moon', endpoint: body(2), rule: planetRule },
    { name: 'trojan of a planet', endpoint: body(3), rule: planetRule },
    { name: 'comet', endpoint: body(5), rule: planetRule },
    { name: 'fixed body with no parent', endpoint: body(7), rule: () => false },
    { name: 'fixed body of a planet', endpoint: body(8), rule: planetRule },
    { name: 'fixed body of an independent asteroid', endpoint: body(9), rule: planetRule },
    { name: 'fixed body whose parent was not read', endpoint: body(10), rule: unreadRule },
    { name: 'type 15 order on a fixed body with no parent', endpoint: rp.orderEndpoint({ DestinationType: 15, DestinationID: 7, SystemID: 1, X: 1, Y: 1 }), rule: () => false },
    { name: 'type 15 order on a fixed body of a planet', endpoint: rp.orderEndpoint({ DestinationType: 15, DestinationID: 8, SystemID: 1, X: 1, Y: 1 }), rule: planetRule },
    { name: 'type 15 order on a fixed body of an independent asteroid', endpoint: rp.orderEndpoint({ DestinationType: 15, DestinationID: 9, SystemID: 1, X: 1, Y: 1 }), rule: planetRule },
    { name: 'type 15 order on a fixed body whose parent was not read', endpoint: rp.orderEndpoint({ DestinationType: 15, DestinationID: 10, SystemID: 1, X: 1, Y: 1 }), rule: unreadRule },
    { name: 'independent asteroid, circular', endpoint: body(4), rule: planetRule },
    { name: 'independent asteroid, eccentric', endpoint: body(6), rule: planetRule },
    { name: 'body the orbit read lacks, picked as a planet', endpoint: body(99, 'planet'), rule: unreadRule },
    { name: 'body the orbit read lacks, picked as an asteroid', endpoint: body(98, 'asteroid'), rule: unreadRule },
    { name: 'body the orbit read lacks, picked as a moon', endpoint: body(97, 'moon'), rule: unreadRule },
    { name: 'body the orbit read lacks, picked as a comet', endpoint: body(96, 'comet'), rule: unreadRule },
    { name: 'body the orbit read lacks, with no group', endpoint: body(95), rule: unreadRule },
    { name: 'colony whose body the orbit read lacks', endpoint: { family: 'colony', key: 'colony:79', id: 79, ...at }, rule: unreadRule },
    { name: 'Lagrange point whose body the orbit read lacks', endpoint: { family: 'lagrange-point', key: 'lagrange:99', id: 99, ...at }, rule: unreadRule },
    { name: 'colony on a planet', endpoint: { family: 'colony', key: 'colony:71', id: 71, ...at }, rule: planetRule },
    { name: 'colony on an asteroid', endpoint: { family: 'colony', key: 'colony:72', id: 72, ...at }, rule: planetRule },
    { name: 'Lagrange point of a planet', endpoint: { family: 'lagrange-point', key: 'lagrange:91', id: 91, ...at }, rule: planetRule },
    { name: 'Lagrange point of an asteroid, which the game never moves', endpoint: { family: 'lagrange-point', key: 'lagrange:92', id: 92, ...at }, rule: () => false },
    { name: 'waypoint carried by no body', endpoint: waypoint(1), rule: () => false },
    { name: 'waypoint carried by a planet', endpoint: waypoint(2), rule: planetRule },
    { name: 'waypoint carried by an asteroid', endpoint: waypoint(3), rule: planetRule },
    { name: 'waypoint carried by a body of unread kind', endpoint: waypoint(4), rule: unreadRule },
    { name: 'waypoint carried by a body that stays', endpoint: waypoint(6), rule: () => false },
    { name: 'waypoint whose body is unread', endpoint: waypoint(5), rule: () => null, unread: 'waypoint-orbit-unread' },
    { name: 'waypoint carried by the point of a planet', endpoint: waypoint(7), rule: planetRule },
    { name: 'waypoint carried by a point the game never moves', endpoint: waypoint(8), rule: () => false },
    { name: 'waypoint whose point is unread', endpoint: waypoint(9), rule: () => null, unread: 'waypoint-orbit-unread' },
    { name: 'fleet riding the point of a planet', endpoint: { family: 'fleet', key: 'fleet:13', id: 13, ...at }, rule: planetRule },
    { name: 'fleet riding a point the game never moves', endpoint: { family: 'fleet', key: 'fleet:14', id: 14, ...at }, rule: () => false },
    { name: 'fleet that left its point', endpoint: { family: 'fleet', key: 'fleet:15', id: 15, ...at }, rule: () => false },
    { name: 'system centre', endpoint: { family: 'system', key: 'system:1', id: 1, ...at }, rule: () => false },
    { name: 'jump point', endpoint: { family: 'jump-point', key: 'jump:1', id: 1, ...at }, rule: () => false },
  ]
  const SWITCHES = [1, 0, null]
  let cells = 0

  BRANCHES.forEach((branch) => {
    SWITCHES.forEach((planets) => {
      SWITCHES.forEach((rocks) => {
        const facts = { ...FACTS, waypoints, orbits, clock: { ...CLOCK, orbitalMotion: planets, orbitalMotionAst: rocks } }
        const [record] = rp.routePositions([branch.endpoint], { facts }).records
        const expected = branch.rule(planets, rocks)
        const label = branch.name + ', planets ' + planets + ', asteroids ' + rocks

        cells += 1
        assert.equal(record.moves, expected, label + ': moves ' + expected)
        assert.equal(record.supported, true, label + ': the contract supports the place')
        assert.equal(record.conditions.includes('motion-switch'), expected === null && planets === null && !branch.unread, label + ': names an unread switch')
        assert.equal(record.conditions.includes('motion-classification'), expected === null && planets === 1 && !branch.unread, label + ': names unread classification')
      })
    })
  })
  assert.equal(cells, BRANCHES.length * 9)
})

check('clock-unread', 'a clock that is not read gives no age and never 0, the summary says so and the age result is unavailable', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const unread = rp.routePositions([BODY, IDLE, FIXED], { facts: null })

  assert.equal(unread.ageKnown, false)
  assert.equal(unread.oldest, null)
  assert.equal(unread.clockRead, false)
  unread.records.filter((record) => record.family !== 'jump-point').forEach((record) => assert.equal(record.age, null, `${record.identity.key} has no age`))
  assert.ok(recordOf(unread, 'body:3').conditions.includes('clock-unread'))
  assert.ok(unread.caveat)
  assert.equal(rp.ageResult(unread).status, 'unavailable')
  assert.equal(rp.ageResult(unread).value, null)
  assert.equal(recordOf(unread, 'jump:11').age, null)

  const partial = rp.routePositions([BODY], { facts: { clock: { ...CLOCK, gameTime: null }, fleets: {}, problems: [] } })

  assert.equal(partial.records[0].age, null, 'a game time that is not read leaves no age')
  assert.equal(partial.ageKnown, false)

  const behind = rp.routePositions([SEEN], { facts: { ...FACTS, clock: { ...CLOCK, gameTime: SEEN.lastUpdate - 10 } } })

  assert.equal(behind.records[0].age, null, 'a contact dated after the game time has no age')
  assert.ok(behind.records[0].conditions.includes('clock-inconsistent'))
  const construction = rp.routePositions([BODY], { facts: { ...FACTS, clock: { ...CLOCK, lastGrowthTime: GAME_TIME + 10 } } })

  assert.equal(construction.records[0].age, 0, 'construction time is not a coordinate epoch')
  assert.ok(!construction.records[0].conditions.includes('clock-inconsistent'))

  const nothing = rp.routePositions([FIXED], { facts: null })

  assert.equal(rp.ageResult(nothing), null, 'no endpoint depends on a clock, so there is no age to state')
  assert.equal(nothing.caveat, false)

  const unseen = rp.routePositions([{ ...SEEN, lastUpdate: null }], { facts: FACTS })

  assert.equal(unseen.records[0].age, null, 'a contact with no last update has no age')
  assert.ok(unseen.records[0].conditions.includes('contact-age-unread'))
  assert.equal(rp.routePositions([IDLE], { facts: { ...FACTS, fleets: {} } }).records[0].conditions[0], 'fleet-state-unread', 'a fleet the read does not hold is not guessed')
})

const ageFiguresOf = (text) => [...String(text ?? '').matchAll(/([+\u2212-]?\d+(?:\.\d+)?)/g)].map(([, value]) => Number(value.replace('−', '-')))

check('gate-adapter', 'one gate states the mode: a family takes the propagated basis only with an adapter that gives a position, a failing adapter falls back to the saved position and says so, and only endpoints that move count', async (w) => {
  const rp = (await w.modules())['route-position']
  const ahead = { position: { SystemID: 1, Xcor: 99, Ycor: 98 }, observedAt: GAME_TIME + 500, conditions: [] }
  const seen = []
  const adapters = { body: (endpoint, context) => { seen.push([endpoint.key, context.at, context.base.basis]); return ahead } }

  assert.equal(rp.familyBasis('body', adapters), 'propagated')
  assert.equal(rp.familyBasis('fleet', adapters), 'static', 'a family with no adapter stays static')
  assert.equal(rp.familyBasis('body', {}), 'static')

  const propagated = rp.routePositions([BODY, FIXED], { facts: FACTS, adapters, at: 1234 })
  const body = recordOf(propagated, 'body:3')

  assert.equal(body.basis, 'propagated')
  assert.deepEqual({ ...body.position }, ahead.position)
  assert.equal(body.observedAt, ahead.observedAt)
  assert.equal(body.age, -500, 'the propagated position is 500 seconds after the game time, not before it')
  assert.ok(ageFiguresOf(rp.ageText(body.age)).includes(8), 'an ahead position displays its duration')
  assert.deepEqual(ageFiguresOf(rp.ageText(0)), [], 'a current position has no duration figure')
  assert.deepEqual(ageFiguresOf(rp.ageText(null)), [], 'an unread age has no duration figure')
  assert.equal(body.assumption, 'propagated')
  assert.deepEqual(seen, [['body:3', 1234, 'static']], 'the adapter gets the endpoint, the arrival time and the static record')
  assert.equal(propagated.mode, 'propagated', 'a place that never moves takes no part in the mode')
  assert.equal(recordOf(propagated, 'jump:11').basis, 'static')

  assert.equal(rp.routePositions([BODY, BUSY], { facts: FACTS, adapters }).mode, 'mixed', 'a fleet that has no adapter is held')
  assert.equal(rp.routePositions([BODY, BODY], { facts: FACTS }).mode, 'static')
  assert.equal(rp.routePositions([FIXED], { facts: FACTS, adapters }).mode, 'static')

  const failing = rp.routePositions([BODY], { facts: FACTS, adapters: { body: () => null } })
  const kept = failing.records[0]

  assert.equal(kept.basis, 'static')
  assert.deepEqual({ ...kept.position }, { SystemID: 1, Xcor: 10, Ycor: 5 }, 'the saved position stands')
  assert.ok(kept.conditions.includes('propagation-unavailable'))
  assert.equal(kept.unknown, true)
  assert.equal(failing.mode, 'static')
  assert.ok(failing.unknown)

  const unsupported = rp.routePositions([SEEN], { facts: FACTS, adapters: { contact: () => ahead } })

  assert.equal(unsupported.records[0].basis, 'propagated')
  assert.equal(unsupported.records[0].supported, false, 'an adapter cannot lift what the contract does not support')
  assert.equal(rp.routePositions([SEEN], { facts: FACTS, adapters: { contact: () => ({ ...ahead, supported: false }) } }).records[0].supported, false)
  assert.equal(rp.routePositions([CURRENT], { facts: FACTS, adapters: { contact: () => ({ ...ahead, supported: false }) } }).records[0].supported, false, 'and an adapter can withdraw support')

  const throwing = rp.routePositions([BODY], { facts: FACTS, adapters: { body: () => { throw new Error('unavailable orbit') } } })

  assert.equal(throwing.records[0].basis, 'static', 'an adapter that throws falls back as one that gives nothing does')
  assert.deepEqual({ ...throwing.records[0].position }, { SystemID: 1, Xcor: 10, Ycor: 5 })
  assert.ok(throwing.records[0].conditions.includes('propagation-unavailable'))
  assert.equal(throwing.mode, 'static')

  const fixedOnly = rp.routePositions([FIXED], { facts: FACTS, adapters: { 'jump-point': () => ahead } })

  assert.equal(fixedOnly.records[0].basis, 'propagated')
  assert.equal(fixedOnly.mode, 'static', 'a place that never moves takes no part in the mode, an adapter that answered for it or not')

  const still = { facts: { ...FACTS, clock: { ...CLOCK, orbitalMotion: 0 } }, adapters }

  assert.equal(rp.routePositions([BODY], still).mode, 'static', 'a body that does not move is not propagated in the mode')
  assert.equal(rp.routePositions([BODY, BUSY], still).mode, 'static', 'and with a fleet an adapter leaves, the route has nothing propagated that moves')
  assert.equal(rp.routePositions([BODY, BUSY], { ...still, adapters: { ...adapters, fleet: () => ahead } }).mode, 'propagated')
})

check('same-gate', 'every dependent route output states the same positions: the plan\'s legs, totals and running distances, a Transport run and a Hauling plan take the same records from the same gate', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const plan = m['route-plan']
  const graph = m['jump-graph']
  const origin = stop('colony', 7, { name: 'Mars' })
  const target = stop('fleet', 7, { SystemID: 2, Xcor: 5, Ycor: 5 })
  const lagrange = [{ SystemID: 1, Xcor: 100, Ycor: 0, LagrangePointID: 31 }, { SystemID: 1, Xcor: 900, Ycor: 0, LagrangePointID: 32 }]
  const planned = plan.planRoute([origin, target], { cycle: false, jumpPoints: LINKS, lagrangePoints: lagrange, facts: FACTS })
  const [leg] = planned.legs

  assert.ok(leg.route, 'a route joins the stops')
  assert.deepEqual(planned.legs.map((one) => asJson(one.positions)), [asJson(planned.positions)], 'one leg: the plan states the leg\'s positions')

  const keys = planned.positions.records.map((record) => record.identity.key)

  assert.ok(keys.includes('colony:7') && keys.includes('fleet:7'), 'both stops are stated')
  assert.ok(keys.includes('lagrange:31') && keys.includes('lagrange:32'), 'and the Lagrange points the leg jumps between')
  assert.ok(planned.positions.conditions.some((one) => one.code === 'fleet-orders'), 'the fleet\'s queued orders are tracked')

  // Transport states a run's endpoints and the Lagrange points of its route through the same calls.
  const route = graph.searchRoutes(LINKS, [{ SystemID: 1, Xcor: 10, Ycor: 5 }], { order: 'jumps', lagrangePoints: lagrange }).toPlace({ SystemID: 2, Xcor: 5, Ycor: 5 })
  const transport = rp.routePositions([rp.placeEndpoint(origin), rp.placeEndpoint(target), ...rp.viaEndpoints(route)], { facts: FACTS })

  assert.deepEqual(asJson(transport), asJson(planned.positions), 'Transport and Route Finder state the same positions for the same route')

  // Hauling reaches the same colony through a colony row and through an order, and the record is the same.
  const colonyRow = { PopulationID: 7, PopName: 'Mars', SystemID: 1, Xcor: 10, Ycor: 5 }
  const viaRow = rp.routePositions([rp.colonyPlaceEndpoint(colonyRow)], { facts: FACTS }).records[0]
  const viaOrder = rp.routePositions([rp.orderEndpoint({ DestinationType: 2, DestinationID: 3, PopulationID: 7, label: 'Mars', SystemID: 1, X: 10, Y: 5 })], { facts: FACTS }).records[0]
  const viaStop = rp.routePositions([rp.placeEndpoint(origin)], { facts: FACTS }).records[0]

  assert.deepEqual(asJson(viaRow), asJson(viaOrder), 'a colony row and an order that names it')
  assert.deepEqual(asJson({ ...viaRow, identity: null }), asJson({ ...viaStop, identity: null }), 'a colony row and a stop of the same colony')
  assert.equal(viaRow.identity.key, viaStop.identity.key)
  assert.equal(rp.orderEndpoint({ DestinationType: 10, DestinationID: 5, SystemID: 1, X: 1, Y: 1 }).family, 'fleet')
  assert.equal(rp.orderEndpoint({ DestinationType: 6, DestinationID: 9, SystemID: 1, X: 1, Y: 1 }).family, 'contact')
  assert.equal(rp.orderEndpoint({ DestinationType: 12, DestinationID: 31, SystemID: 1, X: 1, Y: 1 }).family, 'lagrange-point')

  // The figures of the plan state the summary's mode and unknown conditions.
  const figures = plan.planResults(planned)

  assert.equal(figures.km.status, 'estimated')
  planned.positions.missing.forEach((missing) => assert.ok(figures.km.inputs.missing.includes(missing), 'the distance names what the positions lack'))
  planned.positions.assumptions.forEach((held) => assert.ok(figures.km.assumptions.includes(held)))
  assert.deepEqual(plan.distanceResult(KM, undefined, planned.positions).inputs.missing, figures.km.inputs.missing)
  assert.deepEqual(plan.detailTotal(KM, [], planned.positions).inputs.missing, figures.km.inputs.missing)

  // Without the read every output holds the saved positions with their age unknown.
  const waiting = plan.planRoute([origin, target], { cycle: false, jumpPoints: LINKS, lagrangePoints: lagrange })

  assert.equal(waiting.positions.ageKnown, false)
  assert.equal(plan.planResults(waiting).km.status, 'estimated')
  assert.ok(waiting.positions.conditions.some((one) => one.code === 'clock-unread'))

  // A plan with no adapters is the static one; with adapters, the read clock and a speed it is flown, the arrival positions are stated beside the figure on the saved ones, and an adapter that gives no position leaves the saved one with its reason.
  const ahead = (endpoint) => ({ position: { SystemID: endpoint.SystemID, Xcor: endpoint.Xcor + 1, Ycor: endpoint.Ycor }, observedAt: GAME_TIME + 1, conditions: [] })
  const bodies = [stop('body', 3), stop('body', 4, { SystemID: 2, Xcor: 1, Ycor: 1 })]
  const saved = plan.planRoute(bodies, { cycle: false, jumpPoints: LINKS, facts: FACTS })
  const given = plan.planRoute(bodies, { cycle: false, jumpPoints: LINKS, facts: FACTS, adapters: { body: ahead }, speed: 1000 })
  const declined = plan.planRoute(bodies, { cycle: false, jumpPoints: LINKS, facts: FACTS, adapters: { body: () => ({ reasons: ['orbit-family'] }) }, speed: 1000 })

  assert.equal(saved.positions.mode, 'static', 'a plan with no adapters does not claim a position its distances did not use')
  assert.equal(saved.static, undefined, 'and has no second figure to state')
  assert.equal(given.positions.mode, 'propagated', 'a plan flown with adapters and a speed states the arrival positions')
  assert.equal(given.static.km, saved.km, 'beside the figure on the saved positions')
  assert.equal(declined.positions.mode, 'static', 'an adapter that gives no position leaves the saved one')
  assert.equal(declined.km, saved.km)
  assert.ok(declined.positions.conditions.some((one) => one.code === 'propagation-unavailable'), 'and says so')

  // Each leg of a longer route states its own positions, and the plan the union.
  const three = plan.planRoute([origin, target, stop('contact', 9, { SystemID: 2, Xcor: 1, Ycor: 1 })], { cycle: false, jumpPoints: LINKS, facts: FACTS })

  assert.equal(three.legs.length, 2)
  assert.ok(three.legs[0].positions.records.every((record) => record.identity.key !== 'contact:9'))
  assert.ok(three.legs[1].positions.records.some((record) => record.identity.key === 'contact:9'))
  assert.ok(three.positions.records.some((record) => record.identity.key === 'contact:9'))
  assert.ok(three.positions.conditions.some((one) => one.code === 'contact-motion'), 'the plan states the unknowns of every endpoint, not the first\'s')
  assert.ok(three.legs[1].positions.unknown)
  assert.equal(new Set(three.positions.records.map((record) => record.identity.key)).size, three.positions.records.length, 'the union lists each endpoint once')

  await sameFlight({ ...w, ...w.fine })
})

check('timed-basis', 'the fastest-time order meets the bodies where they are on arrival: a plan timed with adapters and a speed is flown, states the figure on the saved positions beside it, and its waits and elapsed time say the same positions as its distance', async (w) => {
  const m = await w.modules()
  const plan = m['route-plan']
  const bodies = [stop('body', 3), stop('body', 4, { SystemID: 2, Xcor: 1, Ycor: 1 })]
  const ahead = (endpoint) => ({ position: { SystemID: endpoint.SystemID, Xcor: endpoint.Xcor + 1, Ycor: endpoint.Ycor }, observedAt: GAME_TIME + 1, conditions: [] })
  const timing = { speed: 1000, speedIn: null, shock: { lo: 10, hi: 20 }, startDelay: 0, retry: 5 }
  const base = { cycle: false, jumpPoints: LINKS, facts: FACTS, order: 'time', timing }
  const timed = plan.planRoute(bodies, base)
  const flown = plan.planRoute(bodies, { ...base, adapters: { body: ahead }, speed: 1000 })
  const figures = plan.planResults(flown)

  assert.ok(timed.time && timed.time.total, 'the plan is timed')
  assert.equal(timed.static, undefined, 'with no adapters there is no second figure')
  assert.equal(flown.positions.mode, 'propagated', 'the timed order is flown')
  assert.ok(Math.abs(flown.km - (Math.hypot(990, 5) + Math.hypot(2, 1))) < 1e-9, 'to where the adapter has the body')
  assert.ok(Math.abs(flown.static.km - (Math.hypot(990, 5) + Math.hypot(1, 1))) < 1e-9, 'with the saved distance beside it')
  assert.ok(Math.abs(flown.time.total.hi - flown.km / 1000) < 1e-9, 'and the time is that of the flight')
  assert.equal(figures.km.status, 'estimated')
  ;['elapsed', 'wait'].forEach((name) => {
    assert.equal(figures.time[name].status, 'estimated', name + ' rests on positions that move')
    flown.positions.missing.forEach((missing) => assert.ok(figures.time[name].inputs.missing.includes(missing), name + ' names what the positions lack'))
    flown.positions.assumptions.forEach((held) => assert.ok(figures.time[name].assumptions.includes(held), name + ' states the positions held'))
  })

  // A time that is not known has no fastest route to fly.
  const untimed = plan.planRoute(bodies, { ...base, timing: { ...timing, startDelay: null }, adapters: { body: ahead }, speed: 1000 })

  assert.equal(untimed.positions.mode, 'static')
  assert.equal(untimed.static, undefined)
})

// ---- The independent orbits -------------------------------------------------------------------------------------------
// Two bodies on circular orbits three systems apart, the middle one crossed between two jump points 1,000 km apart, so its second transit waits for the jump shock. Every expected figure is worked out here from the circle alone: where a body is at a time, and by bisection when a fleet meets it.
const FAR_AU = 149600000
const farBody = (id, systemId, distance, bearing, year) => Object.freeze({ id, systemId, starId: systemId, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: distance * FAR_AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * FAR_AU * Math.sin(((bearing - 90) * Math.PI) / 180) })
const FAR_LINKS = [jumpPoint(11, 1, 21, 3e8), jumpPoint(21, 2, 11, 0), jumpPoint(22, 2, 31, 1000), jumpPoint(31, 3, 22, 3e8)].map((point) => ({ ...point, JumpGateStrength: 1 }))
const FAR_GATES = Object.fromEntries(FAR_LINKS.map(({ WarpPointID, Xcor, Ycor }) => [WarpPointID, { Xcor, Ycor }]))
const HOME = farBody(3, 1, 1, 90, 8760)
const AWAY = farBody(4, 3, 3, 0, 26280)

// A body's bearing falls as time goes on.
const circleAt = (body, time) => {
  const angle = ((body.bearing - 90 - (360 * (time - GAME_TIME)) / (body.year * 3600)) * Math.PI) / 180

  return { Xcor: body.distance * FAR_AU * Math.cos(angle), Ycor: body.distance * FAR_AU * Math.sin(angle) }
}

const gapOf = (a, b) => Math.hypot(a.Xcor - b.Xcor, a.Ycor - b.Ycor)

// When a fleet that leaves `from` at `time` meets the body.
const meeting = (body, from, time, speed) => {
  let lo = time
  let hi = time + (gapOf(from, { Xcor: 0, Ycor: 0 }) + body.distance * FAR_AU) / speed

  for (let round = 0; round < 80; round += 1) {
    const middle = (lo + hi) / 2

    if (gapOf(from, circleAt(body, middle)) > speed * (middle - time)) {
      lo = middle
    } else {
      hi = middle
    }
  }

  return hi
}

// A voyage of `events` flown until `until` seconds have gone (once with none): { fly: a body or a point }, { stop: seconds } and { jump: true }, which waits for `delay` seconds after the transit before it, or { release: true }, which leaves the fleet where the body is. A fleet at a body stays with it. Gives the km of each flight, its mean over the runs, the waits and the time of one run, and of the ways of three flights the longest of each, their sum and the longest whole run. `leaveOut` takes the last run out of all of them and gives its ways as `dropped`; `total` is the time of every run flown.
const voyage = (events, { start, speed, delay, until = 0, leaveOut = false }) => {
  const runs = []
  let time = GAME_TIME
  let place = start
  let since = Infinity

  do {
    const run = { kms: [], waited: 0, seconds: -time }

    events.forEach((event) => {
      if (event.fly) {
        const from = place.id ? circleAt(place, time) : place
        const arrives = event.fly.id ? meeting(event.fly, from, time, speed) : time + gapOf(from, event.fly) / speed

        run.kms.push((arrives - time) * speed)
        since += arrives - time
        time = arrives
        place = event.fly
      } else if (event.stop !== undefined) {
        since += event.stop
        time += event.stop
      } else if (event.release) {
        place = circleAt(place, time)
      } else {
        const waited = Math.max(0, delay - since)

        run.waited += waited
        time += waited
        since = 0
        place = event.at
      }
    })
    run.seconds += time
    runs.push(run)
  } while (time - GAME_TIME < until)

  const wayOf = (run) => run.kms.reduce((legs, km, index) => legs.map((leg, way) => (way === Math.floor(index / 3) ? leg + km : leg)), [0, 0])
  const total = runs.reduce((sum, run) => sum + run.seconds, 0)
  // The ways of the last run, where it is left out.
  const dropped = leaveOut ? wayOf(runs.pop()) : null

  const kms = runs[0].kms.map((_km, index) => runs.reduce((total, run) => total + run.kms[index], 0) / runs.length)

  const ways = runs.map(wayOf)
  const longestWays = [0, 1].map((way) => Math.max(...ways.map((legs) => legs[way])))
  const longest = { ways: longestWays, trip: longestWays[0] + longestWays[1], whole: Math.max(...ways.map(([out, back]) => out + back)) }

  return { first: runs[0], runs: runs.length, longest, dropped, total, kms, km: kms.reduce((total, km) => total + km, 0), waited: runs[runs.length - 1].waited, seconds: runs.reduce((total, run) => total + run.seconds, 0) / runs.length }
}

const FAR_OUT = [{ fly: FAR_GATES[11] }, { jump: true, at: FAR_GATES[21] }, { fly: FAR_GATES[22] }, { jump: true, at: FAR_GATES[31] }]
const FAR_BACK = [{ fly: FAR_GATES[31] }, { jump: true, at: FAR_GATES[22] }, { fly: FAR_GATES[21] }, { jump: true, at: FAR_GATES[11] }]
const farFacts = (bodies) => ({ bodies: Object.fromEntries(bodies.map((one) => [one.id, one])), stars: Object.fromEntries([1, 2, 3].map((id) => [id, { id, component: 1, xcor: 0, ycor: 0 }])), points: {}, hidden: {}, hiddenPoints: {}, bodyOf: { 7: 3, 8: 4, 9: 5 } })
// Within 200 km, which a body of 30 km/s covers in the seconds the arrival is solved to.
const nearKm = (actual, expected, message) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= 200, `${message}: ${actual} km, expected ${expected}`)
const nearSeconds = (actual, expected, message) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= 5, `${message}: ${actual} s, expected ${expected}`)
const nearShare = (actual, expected, message) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= 1e-5 * Math.abs(expected), `${message}: ${actual}, expected ${expected}`)

// Every consumer of a flown route on one long run: a fleet that burns 10 L an hour starts at HOME, a colony is on HOME and one on AWAY. Each states the figures the circles give, a change of the far orbit moves every one of them, and an orbit that is not read leaves every one on the saved positions with its reason. A consumer is `read(world)`, what its page shows, beside `sail(voyages, places, shown)`, what the voyages between the places give under the same names (`shown` is what the page showed, for the loading hours, which are not the matter here); one more consumer is one more row.
const YEAR = 31536000
const FAR_SPEED = 1000
const FAR_CARGO = 1000
const FAR_TANK = 10000
const litresOver = (km) => km / FAR_SPEED / 360
const burnedOver = (run) => litresOver(Math.max(run.km, run.kmLow))
// The kilometres of each way at the end of the time that flies farther on it.
const fartherWays = (run) => [0, 3].map((from) => Math.max(...[run.kms, run.kmsLow].map((kms) => kms.slice(from, from + 3).reduce((total, km) => total + km, 0))))
const roundRun = ({ home, away, start }, [load, unload]) => [[...FAR_OUT, { fly: away }, { stop: unload }, ...FAR_BACK, { fly: home }, { stop: load }], start]
const jumpOrder = (id, from, to) => ({ FleetID: 5, MoveOrder: id, OrderDelay: 0, MinDistance: 0, ActionName: 'Transit', MoveActionID: 1, Jumps: 1, DestinationType: 1, DestinationID: from.WarpPointID, PopulationID: 0, PopName: null, Description: `Jump ${id}`, SystemID: from.SystemID, X: from.Xcor, Y: from.Ycor, ExitSystemID: to.SystemID, ExitX: to.Xcor, ExitY: to.Ycor })
const colonyOrder = (id, place, extra) => ({ FleetID: 5, MoveOrder: id, OrderDelay: 0, MinDistance: 0, Jumps: 0, DestinationType: 2, DestinationID: place.SystemID === 1 ? 3 : 4, PopulationID: place.colony.PopulationID, PopName: place.name, Description: place.name, ShuttleCapacity: 1, ServiceNames: 'Spaceport', SystemID: place.SystemID, X: place.Xcor, Y: place.Ycor, ExitSystemID: place.SystemID, ExitX: place.Xcor, ExitY: place.Ycor, ...extra })

const FAR_CONSUMERS = {
  'Route Finder': {
    page: 'routes',
    read: ({ page, m, facts, orbitFacts, home, away, fleet, ships, sites = NO_SITES, places = [] }) => {
      const start = { key: 'fleet:5', kind: 'fleet', name: 'Convoy', SystemID: 1, Xcor: HOME.xcor, Ycor: HOME.ycor, fleet }
      const stops = [start, away]
      const searchOptions = { order: 'jumps' }
      const found = m['jump-graph'].searchRoutes(FAR_LINKS, [start], searchOptions)
      const vm = instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: facts, orbitFacts, plannedStops: stops, stopKeys: stops.map((one) => one.key), placeByKey: Object.fromEntries([...stops, home, ...places].map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => `System ${id}`, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: FAR_LINKS, lagrangePoints: [], cycle: true, searchOptions, speedResult: { ...SPEED, value: FAR_SPEED }, origin: start, routes: found, openRoutes: found, avoidDetails: {}, systems: [1, 2, 3].map((SystemID) => ({ SystemID, Name: `System ${SystemID}` })), routeFleet: 'fleet:5', routeFleetShips: ships, systemDust: {}, fuelSitesRead: sites, fuelReserveRead: NO_RESERVES } })
      const { plan, routeFuel } = vm

      return { mode: plan.positions.mode, codes: plan.positions.conditions.map((one) => one.code), figures: { km: plan.km, kmLow: plan.low ? plan.low.km : plan.km, seconds: plan.time.total.hi, secondsLow: plan.time.total.lo, arrivalFuel: routeFuel.legs[1] ? routeFuel.legs[1].ships[0].arrival : null }, candidates: vm.fuelCandidates, plan }
    },
    sail: ({ once }, { away, start }) => {
      const run = once([...FAR_OUT, { fly: away }, ...FAR_BACK, { fly: { Xcor: HOME.xcor, Ycor: HOME.ycor } }], start)
      const [out, back] = fartherWays(run)

      return { ...run, arrivalFuel: FAR_TANK - litresOver(out + back) }
    },
  },
  Transport: {
    page: 'transport',
    read: ({ page, m, facts, orbitFacts, home, away, ships, database }) => {
      const reach = { route: m['jump-graph'].searchRoutes(FAR_LINKS, [home], { order: 'jumps' }).toPlace(away), open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }
      const [run] = instantiate(page, { $store: STORE, database, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: facts, orbitFacts, handlingSupport: FULL_OFFICERS, origin: home, destination: away, reachOf: () => reach, fuelSites: NO_SITES, fuelReserveRead: NO_RESERVES, fleetShips: ships, systemDust: {} } }).fleetRuns
      const { annual } = run.simulation

      return { mode: annual.status, codes: annual.reasons, handling: run.handlingSeconds, figures: { km: annual.meanKm * 2, kmLow: (annual.low || annual).meanKm * 2, seconds: run.tripSeconds, fuel: run.fuel, arrivalFuel: run.returnShare * FAR_TANK, share: run.fuelShare, delivery: run.tonsYear }, run }
    },
    sail: ({ year }, places, { handling }) => {
      const run = year(...roundRun(places, [handling / 2, handling / 2]))

      return { ...run, fuel: burnedOver(run), arrivalFuel: FAR_TANK - litresOver(run.longest.ways[0] + run.longest.ways[1]), share: litresOver(run.longest.trip) / FAR_TANK, delivery: (YEAR / run.seconds) * FAR_CARGO }
    },
  },
  'the routes of Hauling': {
    page: 'hauling',
    read: ({ page, facts, orbitFacts, home, away, ships, database }) => {
      const [one, two, three, four] = FAR_LINKS
      const orders = [colonyOrder(1, home, { ActionName: 'Load', MoveActionID: 62 }), jumpOrder(2, one, two), jumpOrder(3, three, four), colonyOrder(4, away, { ActionName: 'Unload', MoveActionID: 63 }), jumpOrder(5, four, three), jumpOrder(6, two, one)]
      const [row] = instantiate(page, { $store: STORE, database, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: facts, orbitFacts, handlingSupport: FULL_OFFICERS, systemDust: {}, fleets: [{ FleetID: 5, FleetName: 'Convoy', Ships: 1, CargoCapacity: FAR_CARGO, ColonistCapacity: 200, ShuttleTechnology: 1.5, Speed: FAR_SPEED, FuelPerHour: 10 }], orders, fleetShips: ships, plan: { hauls: [], unmet: [] }, freighters: [], shuttleTechnology: 1.5, mineralDeliveries: {} } }).routeRows

      return { mode: row.positions.mode, codes: row.positions.conditions.map((found) => found.code), handling: row.handlingHours * 3600, figures: { seconds: row.year.cycleDays * 86400, secondsLow: row.year.cycleLowDays * 86400, yearFuel: row.year.fuel, delivery: row.year.minerals } }
    },
    // A tonne of minerals takes two points of the hold. Where the ends of the time fly other distances the fuel is that of the end that burns more in a year.
    sail: ({ year }, places, { handling }) => {
      const run = year(...roundRun(places, [handling / 2, handling / 2]))

      return { ...run, yearFuel: Math.max((litresOver(run.km) * YEAR) / run.seconds, Math.abs(run.km - run.kmLow) > 1 ? (litresOver(run.kmLow) * YEAR) / run.secondsLow : 0), delivery: ((YEAR / run.seconds) * FAR_CARGO) / 2 }
    },
  },
  'the haul plan': {
    page: 'hauling',
    read: ({ page, facts, orbitFacts, home, away, ships, database, savedKm }) => {
      const hauls = [{ from: home.colony, to: away.colony, km: savedKm, jumps: 2, tonnes: 1100, queue: 100, minerals: [], detour: null }]
      const [row] = instantiate(page, { $store: STORE, database, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: facts, orbitFacts, handlingSupport: FULL_OFFICERS, fleets: [], orders: [], fleetShips: [], jumpPoints: FAR_LINKS, plan: { hauls, unmet: [] }, freighters: [{ ...ships[0], Ships: 1 }], shuttleTechnology: 1.5, mineralDeliveries: {} } }).planRows
      const [estimate] = row.estimates

      return { mode: estimate.flown.annual.status, codes: estimate.flown.annual.reasons, handling: estimate.handlingSeconds, savedKm: row.km, figures: { km: estimate.flown.annual.meanKm * 2, seconds: estimate.tripSeconds, share: estimate.fuelShare }, estimate }
    },
    // A class has no crew, so it waits for nothing.
    sail: ({ free }, places, { handling }) => {
      const run = free(...roundRun(places, [handling / 2, handling / 2]))

      return { ...run, share: litresOver(run.longest.trip) / FAR_TANK }
    },
  },
  'the replenishment sources': {
    read: ({ m, facts, orbitFacts, away, fleet, ships }) => {
      const colony = { ...away.colony, SystemName: 'Three', SystemBodyID: 4, Population: 5, FuelStockpile: 1e6, FuelProdStatus: 0, RefuellingPoints: 1, Refineries: 0, MaintenanceStockpile: 0, ShuttleCapacity: 0, MaintenanceFacilities: 0, AssignedModules: 0 }
      const [row] = m['replenishment-sources'].rankSources({ service: 'fuel', fleet, ships: ships.map((ship) => ({ ...ship, Fuel: 6000 })), runtime: new Map(), amount: null, sites: { gameTime: GAME_TIME, rates: { MaxRefuellingRate: 80000, UnderwayReplenishmentRate: 0 }, colonies: [colony], fleets: [] }, sources: { colonies: [colony], fleets: [] }, jumpPoints: FAR_LINKS, avoid: null, facts: { ...facts, orbits: orbitFacts }, reserves: { colony: () => null, ship: () => null, supplies: () => null } }).ranked

      return { mode: row.position.basis, codes: row.reasons, saved: row.saved, conditions: row.conditions, figures: { km: row.km, seconds: row.travelSeconds, received: row.received } }
    },
    sail: ({ free }, { away, start }) => {
      const { first } = free([...FAR_OUT, { fly: away }], start)
      const km = first.kms.reduce((total, one) => total + one, 0)

      return { km, seconds: first.seconds, received: 4000 + km / FAR_SPEED / 360 }
    },
  },
  // The fleet stays five days at the far colony and ends at the one it set out from. Each way burns the fuel of the end that flies farther.
  'the Deployment Planner': {
    ownLegs: true,
    read: ({ m, facts, orbitFacts, home, away, deployment: { basis, services }, stay = {} }) => {
      const start = { key: 'fleet:5', kind: 'fleet', name: 'Convoy', SystemID: 1, Xcor: HOME.xcor, Ycor: HOME.ycor }
      const route = m['deployment-plan'].missionRoute(basis, { origin: start, destination: away, returnTo: home, stops: [{ place: away, phase: 'back', orders: [], days: 5, rest: false, ...stay }].filter(() => stay), jumpPoints: FAR_LINKS, facts: { ...facts, orbits: orbitFacts } })
      const { mission, ships } = m['deployment-plan'].evaluateDeployment(basis, { cruise: FAR_SPEED / 4000, route, services, reserves: NO_RESERVES.reader })
      const { shock, retry } = m['route-time'].fleetTimingOf(m['fleet-profile'].fleetProfile(basis.ships.map(({ row }) => row), basis.fleet).participants, {})
      const [ship] = ships

      return { mission, mode: mission.positions.mode, codes: mission.positions.conditions.map((one) => one.code), saved: mission.saved, timing: { shock, retry }, figures: { km: mission.km.value, kmLow: mission.low ? mission.low.km : mission.km.value, seconds: mission.time.total.value * 86400, secondsLow: mission.time.shortest.value * 86400, burnedHours: ship.fuel.used.value / (ship.fuel.burn.value / 24) } }
    },
    sail: ({ once }, { home, away, start }) => {
      const run = once([...FAR_OUT, { fly: away }, { stop: 5 * 86400 }, ...FAR_BACK, { fly: home }], start)
      const farther = fartherWays(run)

      return { ...run, burnedHours: (farther[0] + farther[1]) / FAR_SPEED / 3600 }
    },
  },
}

// Sol Defence of the played save, twelve ships of 4,000 km/s, with tanks that never run dry: what flies the mission.
const deploymentOf = async (m) => {
  const raw = new sqlite3.Database(path.join(root, PLAYED.file), sqlite3.OPEN_READONLY)
  const database = wrapped(raw)

  try {
    const scope = { GameID: PLAYED.gameId, RaceID: PLAYED.raceId }
    const [basis, services] = [await m['deployment-plan'].loadDeploymentBasis(database, scope, { type: 'fleet', id: 624416 }), await m['deployment-stops'].loadMissionServices(database, scope)]

    return { basis: { ...basis, dust: {}, ships: basis.ships.map((ship) => ({ ...ship, fuel: { ...ship.fuel, value: 1e9 } })) }, services }
  } finally {
    raw.close()
  }
}

const sameFlight = async (w) => {
  const m = await w.modules()
  const ships = [HAULER({ FleetSpeed: FAR_SPEED, UseMaximumSpeed: 0, Fuel: FAR_TANK, FuelCapacity: FAR_TANK })]
  const fleet = { FleetID: 5, FleetName: 'Convoy', SystemID: 1, Xcor: HOME.xcor, Ycor: HOME.ycor, Speed: FAR_SPEED }
  const { shock, retry } = m['route-time'].fleetTimingOf(m['fleet-profile'].fleetProfile(ships, fleet, { basis: 'maximum' }).participants, {})
  const colonyOn = (id, body, name) => ({ key: `colony:${id}`, kind: 'colony', name, colony: COLONY({ PopulationID: id, PopName: name, SystemID: body.systemId, Xcor: body.xcor, Ycor: body.ycor }), SystemID: body.systemId, Xcor: body.xcor, Ycor: body.ycor })
  const facts = { ...FACTS, clock: { ...CLOCK } }
  const pointOf = (body) => ({ Xcor: body.xcor, Ycor: body.ycor })
  const savedKm = gapOf(pointOf(HOME), FAR_GATES[11]) + 1000 + gapOf(FAR_GATES[31], pointOf(AWAY))
  const deployment = await deploymentOf(m)
  const joinLongest = (a, b) => {
    const ways = a.ways.map((km, way) => Math.max(km, b.ways[way]))

    return { ways, trip: ways[0] + ways[1], whole: Math.max(a.whole, b.whole) }
  }
  const both = (timing) => (events, start, until) => {
    const [high, low] = [timing.shock.hi + timing.retry, timing.shock.lo].map((delay) => voyage(events, { start, speed: FAR_SPEED, delay, until }))

    return { km: high.km, kmLow: low.km, seconds: high.seconds, secondsLow: low.seconds, kms: high.kms, kmsLow: low.kms, longest: joinLongest(high.longest, low.longest) }
  }
  const voyagesAt = (timing) => ({
    once: (events, start) => both(timing)(events, start, 0),
    year: (events, start) => both(timing)(events, start, YEAR),
    free: (events, start) => voyage(events, { start, speed: FAR_SPEED, delay: 0, until: YEAR }),
  })
  const agrees = (name, shown, places) => {
    const expected = FAR_CONSUMERS[name].sail(voyagesAt(shown.timing || { shock, retry }), places, shown)

    Object.entries(shown.figures).forEach(([key, value]) => (key.startsWith('km') ? nearKm : key.startsWith('seconds') ? nearSeconds : nearShare)(value, expected[key], `${name}, ${key}`))
  }
  // The far body on another orbit from the same saved position.
  const FASTER = farBody(4, 3, 3, 0, 18000)

  for (const [name, consumer] of Object.entries(FAR_CONSUMERS)) {
    const page = consumer.page ? await w[consumer.page]() : null
    const database = consumer.page && w.caches[consumer.page] ? w.caches[consumer.page]().cacheQueries({ query: async () => [[]] }) : null
    const read = (bodies) => consumer.read({ page, m, facts, orbitFacts: farFacts(bodies), home: colonyOn(7, HOME, 'Home'), away: colonyOn(8, AWAY, 'Away'), fleet, ships, database, savedKm, deployment })
    const shown = read([HOME, AWAY])
    const changed = read([HOME, FASTER])
    const unread = read([HOME])

    assert.equal(shown.mode, 'propagated', name)
    agrees(name, shown, { home: HOME, away: AWAY, start: consumer.page === 'transport' || consumer.page === 'hauling' ? HOME : pointOf(HOME) })
    agrees(name, changed, { home: HOME, away: FASTER, start: consumer.page === 'transport' || consumer.page === 'hauling' ? HOME : pointOf(HOME) })
    Object.keys(shown.figures).forEach((key) => assert.ok(Math.abs(changed.figures[key] / shown.figures[key] - 1) > 1e-5, `${name}: ${key} moves with the orbit`))
    assert.deepEqual(read([HOME, AWAY]).figures, shown.figures, `${name}: and back`)

    // A mission ends at another place that moves, on a leg of its own, which is still flown to where that will be.
    assert.equal(unread.mode, consumer.ownLegs ? 'mixed' : 'static', `${name}: an orbit that is not read leaves the saved positions`)
    assert.ok(unread.codes.includes('orbit-missing'), `${name}: and says why`)
    agrees(name, unread, { home: consumer.ownLegs ? HOME : pointOf(HOME), away: pointOf(AWAY), start: pointOf(HOME) })
  }

  // A far body that comes nearer while the fleet waits, so the shortest waits fly farther and burn more.
  const NEARING = farBody(4, 3, 3, 180, 26280)
  const mission = FAR_CONSUMERS['the Deployment Planner'].read({ m, facts, orbitFacts: farFacts([HOME, NEARING]), home: colonyOn(7, HOME, 'Home'), away: colonyOn(8, NEARING, 'Away'), deployment })

  agrees('the Deployment Planner', mission, { home: HOME, away: NEARING, start: pointOf(HOME) })
  assert.ok(mission.figures.burnedHours * 3600 * FAR_SPEED > mission.figures.km + 1e5, 'the fuel is of more than the distance at the longest waits')

  // A tank that lasts the mean round trip of the year and not the longest does not last: the time and the litres are the mean's, the verdict, the share of the tank and what is left the longest's.
  const verdictWorld = { m, facts, orbitFacts: farFacts([HOME, AWAY]), home: colonyOn(7, HOME, 'Home'), away: colonyOn(8, AWAY, 'Away'), fleet, savedKm }
  const tanked = (litres) => ships.map((ship) => ({ ...ship, Fuel: litres, FuelCapacity: litres }))
  const transportPage = await w.transport()
  const haulingPage = await w.hauling()
  const fleetOn = (litres) => FAR_CONSUMERS.Transport.read({ ...verdictWorld, page: transportPage, database: w.caches.transport().cacheQueries({ query: async () => [[]] }), ships: tanked(litres) })
  const haulOn = (litres) => FAR_CONSUMERS['the haul plan'].read({ ...verdictWorld, page: haulingPage, database: w.caches.hauling().cacheQueries({ query: async () => [[]] }), ships: tanked(litres) })
  const roomy = fleetOn(FAR_TANK)
  const roundOf = ({ handling }) => roundRun({ home: HOME, away: AWAY, start: HOME }, [handling / 2, handling / 2])
  const fleetYear = voyagesAt({ shock, retry }).year(...roundOf(roomy))
  const fleetTank = (burnedOver(fleetYear) + litresOver(fleetYear.longest.trip)) / 2
  const tight = fleetOn(fleetTank)

  assert.ok(litresOver(fleetYear.longest.trip) > burnedOver(fleetYear) * 1.01, 'the longest trip burns over 1% more than the mean')
  assert.deepEqual([roomy.run.status, tight.run.status], ['ok', 'range'], 'a fleet')
  nearShare(roomy.run.fuel, burnedOver(fleetYear), 'the litres are the mean trip\'s')
  nearSeconds(tight.run.tripSeconds, roomy.run.tripSeconds, 'and the time does not change')

  // The verdict and the share rest on one distance, the longest way out and the longest way back, which can be of different trips: a tank just short of it does not last, and one just over it is used to just under 100%.
  const [short, enough] = [0.999, 1.001].map((part) => fleetOn(litresOver(fleetYear.longest.trip) * part))

  assert.ok(fleetYear.longest.trip > fleetYear.longest.whole + 1e6, 'the two ways are of different trips here')
  assert.deepEqual([short.run.status, enough.run.status], ['range', 'ok'])
  nearShare(enough.run.fuelShare, 1 / 1.001, 'the share beside a tank that just lasts')

  // The panel's ship has the litres of the mean trip and the share of the row.
  const [participant] = roomy.run.participantRows

  nearShare(participant.perTrip, burnedOver(fleetYear), 'the litres of the ship')
  nearShare(participant.share, litresOver(fleetYear.longest.trip) / FAR_TANK, 'and its share')

  const roomyHaul = haulOn(FAR_TANK)
  const haulYear = voyagesAt({ shock, retry }).free(...roundOf(roomyHaul))
  const haulTank = (litresOver(haulYear.km) + litresOver(haulYear.longest.trip)) / 2
  const tightHaul = haulOn(haulTank)

  assert.ok(litresOver(haulYear.km) < haulTank && haulTank < litresOver(haulYear.longest.trip))
  assert.deepEqual([roomyHaul.estimate.status, tightHaul.estimate.status], ['ok', 'range'], 'a planned haul')
  nearSeconds(tightHaul.estimate.tripSeconds, roomyHaul.estimate.tripSeconds, 'whose time does not change')

  const classVm = instantiate(transportPage, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: facts, orbitFacts: farFacts([HOME, AWAY]), handlingSupport: FULL_OFFICERS, origin: verdictWorld.home, destination: verdictWorld.away, fleetShips: [] } })
  const classReach = { route: m['jump-graph'].searchRoutes(FAR_LINKS, [verdictWorld.home], { order: 'jumps' }).toPlace(verdictWorld.away), open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }
  const classOn = (litres) => classVm.runOf({ FleetID: 5, FleetName: 'Convoy', civilian: false }, { ShipClassID: 1, ClassName: 'Freighter', ships: tanked(litres) }, classReach, { origin: m.transport.colonyEndpoint(verdictWorld.home.colony), destination: m.transport.colonyEndpoint(verdictWorld.away.colony) })
  const roomyClass = classOn(FAR_TANK)
  const classYear = voyagesAt({ shock, retry }).free(...roundOf({ handling: roomyClass.handlingSeconds }))
  const classTank = (litresOver(classYear.km) + litresOver(classYear.longest.trip)) / 2
  const tightClass = classOn(classTank)

  assert.deepEqual([roomyClass.status, tightClass.status], ['ok', 'range'], 'a class of a fleet')
  nearShare(roomyClass.fuelShare, litresOver(classYear.longest.trip) / FAR_TANK, 'its share is the longest trip\'s')
  nearShare(roomyClass.fuel, litresOver(classYear.km), 'its litres the mean\'s')

  // A mission held to a lower speed by the nebula of the system it starts in keeps that speed to the moving body and back, waits included.
  const missionOf = (basis, place = colonyOn(8, AWAY, 'Away'), stay, extra = {}) => FAR_CONSUMERS['the Deployment Planner'].read({ m, facts: { ...facts, ...extra.facts }, orbitFacts: extra.orbits || farFacts([HOME, AWAY]), home: colonyOn(7, HOME, 'Home'), away: place, deployment: { ...deployment, basis }, stay })
  const armour = Math.min(...deployment.basis.ships.map(({ row }) => row.ArmourThickness))
  const slowed = missionOf({ ...deployment.basis, dust: { 1: armour * 5 } })
  const slowOut = [...FAR_OUT, { fly: AWAY }, { stop: 5 * 86400 }, ...FAR_BACK, { fly: HOME }]
  const [slowHigh, slowLow] = [slowed.timing.shock.hi + slowed.timing.retry, slowed.timing.shock.lo].map((delay) => voyage(slowOut, { start: pointOf(HOME), speed: 500, delay }))

  assert.equal(slowed.mode, 'propagated')
  nearKm(slowed.figures.km, slowHigh.km, 'a held speed: the distance is that of the slower arrival')
  nearSeconds(slowed.figures.seconds, slowHigh.seconds, 'and the time')
  nearSeconds(slowed.figures.secondsLow, slowLow.seconds, 'at both ends')
  assert.ok(Math.abs(slowHigh.km - voyage(slowOut, { start: pointOf(HOME), speed: FAR_SPEED, delay: slowed.timing.shock.hi + slowed.timing.retry }).km) > 1e5, 'which is another distance than at full speed')

  // A body beside its gate that is left at once: the wait at the gate is the delay less the flight there and back, so it moves with the body.
  const BESIDE = farBody(4, 3, 2.1, 90, 26280)
  const touch = [...FAR_OUT, { fly: BESIDE }, ...FAR_BACK]
  const beside = missionOf(deployment.basis, colonyOn(8, BESIDE, 'Away'), null, { orbits: farFacts([HOME, BESIDE]) })
  const [touchHigh, touchLow] = [beside.timing.shock.hi + beside.timing.retry, beside.timing.shock.lo].map((delay) => voyage([...touch, { fly: HOME }], { start: pointOf(HOME), speed: FAR_SPEED, delay }))
  const stillWait = voyage([...FAR_OUT, { fly: pointOf(BESIDE) }, ...FAR_BACK, { fly: pointOf(HOME) }], { start: pointOf(HOME), speed: FAR_SPEED, delay: beside.timing.shock.hi + beside.timing.retry }).waited
  const { plan: besidePlan } = FAR_CONSUMERS['Route Finder'].read({ ...verdictWorld, page: await w.routes(), orbitFacts: farFacts([HOME, BESIDE]), away: colonyOn(8, BESIDE, 'Away'), ships })
  const besideFound = voyage([...touch, { fly: pointOf(HOME) }], { start: pointOf(HOME), speed: FAR_SPEED, delay: shock.hi + retry })

  assert.ok(Math.abs(touchHigh.waited - stillWait) > 100, 'the wait is another one than at the saved position')
  nearSeconds(beside.figures.seconds, touchHigh.seconds, 'a mission that touches a body beside its gate, at the longest')
  nearSeconds(beside.figures.secondsLow, touchLow.seconds, 'and at the shortest')
  nearSeconds(besidePlan.time.wait.hi, besideFound.waited, 'and the wait Route Finder states')

  // An orbit worked out for the shortest time and not for the longest keeps the saved position at both ends of the mission's leg, with the limit as its reason; the other end of the leg says which place holds it.
  const BRIEF = Object.freeze({ ...farBody(4, 3, 0.05, 90, 130), bodyClass: 1, eccentricity: 0.1, xcor: 0.05 * 1.1 * FAR_AU, ycor: 0 })
  const refusedAt = missionOf(deployment.basis, colonyOn(8, BRIEF, 'Away'), null, { orbits: farFacts([HOME, BRIEF]) })
  const [refusedLeg] = refusedAt.mission.segments
  const briefDirect = gapOf(pointOf(HOME), FAR_GATES[11]) + 1000 + gapOf(FAR_GATES[31], pointOf(BRIEF))
  const [briefHigh, briefLow] = [refusedAt.timing.shock.hi + refusedAt.timing.retry, refusedAt.timing.shock.lo].map((delay) => voyage([...FAR_OUT, { fly: pointOf(BRIEF) }], { start: pointOf(HOME), speed: FAR_SPEED, delay }).seconds)

  assert.ok(briefLow < BRIEF.year * 3600 && briefHigh > BRIEF.year * 3600, `only the longest time passes one orbit: ${briefLow} and ${briefHigh}`)
  assert.ok(Math.abs(refusedLeg.km - briefDirect) < 1, 'the leg is the saved one')
  assert.equal(refusedLeg.kmLow === undefined || refusedLeg.kmLow === refusedLeg.km, true, 'at both ends')
  assert.ok(refusedAt.codes.includes('orbit-horizon'), 'and says why')

  // A stop at a body and a destination on it are one place: the flight between them is of nothing, and what is burned stays that of the way there and back.
  const [sameBody, oneCall] = [{ place: stop('body', 4, { SystemID: 3, Xcor: AWAY.xcor, Ycor: AWAY.ycor }), phase: 'out' }, {}].map((stay) => missionOf(deployment.basis, undefined, stay))

  assert.ok(sameBody.mission.segments.some((segment) => segment.kind === 'flight' && segment.km < 200), 'a flight of no distance but what the arrival is solved to')
  nearKm(sameBody.figures.burnedHours * 3600 * FAR_SPEED, oneCall.figures.burnedHours * 3600 * FAR_SPEED, 'burns nothing')

  // A tanker fleet that rides a Lagrange point carries the fleet it fills, and not one that only calls on it. The point belongs to a planet, whose orbit is only worked out with an eccentricity, here one too small to leave the circle.
  const RIDDEN = farBody(91, 3, 3, 60, 26280)
  const rider = { key: 'fleet:13', kind: 'fleet', group: 'fleet', name: 'Tanker', SystemID: 3, Xcor: RIDDEN.xcor, Ycor: RIDDEN.ycor }
  const riding = { facts: { fleets: { ...FACTS.fleets, 13: { ...FACTS.fleets[13], riding: true } } }, orbits: { ...farFacts([HOME, { ...AWAY, bodyClass: 1, eccentricity: 1e-9 }]), points: { 91: { id: 91, systemId: 3, planetId: 4, distance: 3, bearing: 60, xcor: RIDDEN.xcor, ycor: RIDDEN.ycor } } } }
  const [filled, called] = [['refuel'], []].map((orders) => missionOf(deployment.basis, rider, { orders, days: 5 }, riding))
  const [carried, released] = [[], [{ release: true }]].map((parting) => voyage([...FAR_OUT, { fly: RIDDEN }, ...parting, { stop: 5 * 86400 }, ...FAR_BACK, { fly: HOME }], { start: pointOf(HOME), speed: FAR_SPEED, delay: filled.timing.shock.hi + filled.timing.retry }))

  assert.ok(Math.abs(carried.longest.ways[1] - released.longest.ways[1]) > 1e6, 'five days take the point away')
  assert.equal(filled.mission.segments.length, 3, 'there, the stay and back')
  ;[[filled, carried, 'a fleet it fills leaves from where the point has gone'], [called, released, 'one that only calls leaves from where it met it']].forEach(([{ mission }, run, message]) => [mission.segments[0], mission.segments[2]].forEach((segment, way) => nearKm(segment.km, run.longest.ways[way], message)))

  // The saved distance stands beside the arrival's, and the haul plan ranks on it.
  const world = { m, facts, orbitFacts: farFacts([HOME, AWAY]), home: colonyOn(7, HOME, 'Home'), away: colonyOn(8, AWAY, 'Away'), fleet, ships, database: null, savedKm }
  const source = FAR_CONSUMERS['the replenishment sources'].read(world)

  nearKm(source.saved.km, savedKm, 'the source\'s saved distance')
  nearSeconds(source.saved.seconds, savedKm / FAR_SPEED, 'and its time')
  assert.ok(!source.conditions.includes('source-moves'), 'a source flown to where it will be is firm')
  // Where the fleet runs dry on the way back, the distance to a fuel site runs from where and when it leaves the far body, at the longest time, to where the site will be.
  const SITE = farBody(5, 3, 3.3, 5, 14000)
  const depot = colonyOn(9, SITE, 'Depot')
  const dryAt = async (bodies) => FAR_CONSUMERS['Route Finder'].read({ ...world, page: await w.routes(), orbitFacts: farFacts(bodies), ships: ships.map((ship) => ({ ...ship, Fuel: 2800 })), places: [depot], sites: { ...NO_SITES, colonies: [{ PopulationID: 9, PopName: 'Depot', SystemID: 3, SystemBodyID: 5, Population: 5, FuelStockpile: 1e6, FuelProdStatus: 0, RefuellingPoints: 1, Refineries: 0 }] } }).candidates
  const { first } = voyage([...FAR_OUT, { fly: AWAY }], { start: pointOf(HOME), speed: FAR_SPEED, delay: shock.hi + retry })
  const leaves = GAME_TIME + first.seconds
  const flown = await dryAt([HOME, AWAY, SITE])
  const held = await dryAt([HOME, AWAY])

  assert.deepEqual([flown.leg.index, flown.sites.map((site) => site.id)], [1, [9]], 'the site serves the way back')
  nearKm(flown.sites[0].km, (meeting(SITE, circleAt(AWAY, leaves), leaves, FAR_SPEED) - leaves) * FAR_SPEED, 'the site where the fleet meets it')
  assert.equal(flown.saved.size, 0)
  nearKm(held.sites[0].km, gapOf(circleAt(AWAY, leaves), pointOf(SITE)), 'a site whose orbit is not read, at its saved position')
  assert.deepEqual([...held.saved], ['colony:9'], 'and the row says so')
  assert.equal(FAR_CONSUMERS['the haul plan'].read({ ...world, page: await w.hauling() }).savedKm, savedKm, 'a haul is ranked on the saved distance')
}

checkFine('timed-clock', 'a plan or a cycle whose elapsed time is a range is flown at both ends of it, keeps the saved positions with the reason where either end cannot be worked out, and one whose time is the flight alone has one end', async (w) => {
  const m = await w.modules()
  const plan = m['route-plan']
  const rp = m['route-position']
  const speed = 1000
  const shock = { lo: 100, hi: 200 }
  const retry = 40000
  const timing = { speed, speedIn: null, shock, startDelay: 0, retry }
  const facts = { ...FACTS, orbits: farFacts([HOME, AWAY]) }
  const stops = [stop('body', 3, { Xcor: HOME.xcor, Ycor: HOME.ycor }), stop('body', 4, { SystemID: 3, Xcor: AWAY.xcor, Ycor: AWAY.ycor })]
  const planned = (given = {}, places = stops) => plan.planRoute(places, { cycle: true, jumpPoints: FAR_LINKS, facts, adapters: rp.ADAPTERS, speed, timing, ...given })
  const there = [...FAR_OUT, { fly: AWAY }, ...FAR_BACK, { fly: HOME }]
  const longest = voyage(there, { start: HOME, speed, delay: shock.hi + retry })
  const shortest = voyage(there, { start: HOME, speed, delay: shock.lo })

  assert.ok(Math.abs(longest.km - shortest.km) > 1e5, 'the two ends meet the bodies more than 100,000 km apart')

  ;['jumps', 'km', 'time'].forEach((order) => {
    const flown = planned({ order })

    assert.equal(flown.positions.mode, 'propagated', order)
    nearKm(flown.km, longest.km, `${order}: the distance at the longest time`)
    nearKm(flown.low.km, shortest.km, `${order}: the distance at the shortest`)
    nearSeconds(flown.time.total.hi, longest.seconds, `${order}: the longest time`)
    nearSeconds(flown.time.total.lo, shortest.seconds, `${order}: the shortest`)
    nearSeconds(flown.time.wait.hi, longest.waited, `${order}: the longest waits`)
    flown.legs.forEach((leg, index) => {
      nearKm(leg.route.km, longest.kms.slice(index * 3, index * 3 + 3).reduce((total, km) => total + km, 0), `${order}: leg ${index} at the longest`)
      nearKm(leg.kmLow, shortest.kms.slice(index * 3, index * 3 + 3).reduce((total, km) => total + km, 0), `${order}: leg ${index} at the shortest`)
    })
  })

  // A plan that waits for nothing has one arrival, and so does one of places that do not move.
  const lone = planned({}, [stops[0], stop('jump', 11, FAR_GATES[11])])

  assert.equal(lone.positions.mode, 'propagated')
  assert.equal(lone.low, undefined, 'a flight alone is one arrival')
  assert.ok(lone.static, 'with the saved positions beside it')

  const gates = [stop('jump', 11, FAR_GATES[11]), stop('jump', 31, { SystemID: 3, ...FAR_GATES[31] })]
  const still = planned({}, gates)
  const slowed = planned({ timing: { ...timing, shock: { lo: 0, hi: 0 }, retry: 0, speedIn: () => 500 } }, gates)

  assert.ok(still.time.wait.hi > 0)
  assert.ok(slowed.time.flight > slowed.km / speed)
  ;[still, slowed].forEach((one) => assert.deepEqual([one.positions.mode, one.static, one.low], ['static', undefined, undefined], 'places that do not move have no second figure'))

  // A body whose orbit is not read keeps the leg at its saved position, with the reason, at both ends.
  const unread = planned({ facts: { ...FACTS, orbits: farFacts([HOME]) } })
  const saved = plan.planRoute(stops, { cycle: true, jumpPoints: FAR_LINKS, facts, timing })

  assert.ok(Math.abs(unread.legs[0].route.km - saved.legs[0].route.km) < 1e-6, 'the leg to it is the saved one')
  assert.ok(unread.legs[0].positions.conditions.some((one) => one.code === 'orbit-missing'), 'and says why')
  assert.equal(unread.legs[0].kmLow === undefined || unread.legs[0].kmLow === unread.legs[0].route.km, true, 'at both ends')

  // An orbit worked out for the shortest time and not for the longest, which passes its limit of one orbit: the leg keeps the saved position at both ends, and says why.
  const brief = Object.freeze({ ...farBody(4, 3, 0.05, 90, 130), bodyClass: 1, eccentricity: 0.1, xcor: 0.05 * 1.1 * FAR_AU, ycor: 0 })
  const briefly = (shocks) => planned({ cycle: false, facts: { ...FACTS, orbits: farFacts([HOME, brief]) }, timing: { ...timing, ...shocks } }, [stops[0], stop('body', 4, { SystemID: 3, Xcor: brief.xcor, Ycor: 0 })])
  const within = briefly({ shock: { lo: shock.lo, hi: shock.lo }, retry: 0 })
  const beyond = briefly({})
  const direct = gapOf({ Xcor: HOME.xcor, Ycor: HOME.ycor }, FAR_GATES[11]) + 1000 + gapOf(FAR_GATES[31], { Xcor: brief.xcor, Ycor: 0 })

  assert.equal(within.positions.mode, 'propagated', 'the shortest time is within the limit')
  assert.ok(Math.abs(beyond.km - direct) < 1e-3 && Math.abs(beyond.low.km - direct) < 1e-3, 'both ends stand on the saved distance')
  assert.equal(beyond.positions.mode, 'static')
  assert.ok(beyond.positions.conditions.some((one) => one.code === 'orbit-horizon'), 'and the limit is the reason')

  // The fuel is that of the end that flies farther, whichever it is.
  const farther = [AWAY, farBody(4, 3, 3, 180, 26280)].map((body) => {
    const places = [stops[0], stop('body', 4, { SystemID: 3, Xcor: body.xcor, Ycor: body.ycor })]
    const flown = planned({ cycle: false, facts: { ...FACTS, orbits: farFacts([HOME, body]) } }, places)
    const [hi, lo] = [shock.hi + retry, shock.lo].map((delay) => voyage([...FAR_OUT, { fly: body }], { start: HOME, speed, delay }).km)

    nearKm(plan.burnedKms(flown)[0], Math.max(hi, lo), 'the kilometres the fuel is worked out over')

    return hi > lo
  })

  assert.deepEqual([...farther].sort(), [false, true], 'one body is farther at the longest time, one at the shortest')

  // A cycle over a year.
  const horizon = 31536000
  const [near, far] = stops.map(rp.placeEndpoint)
  const steps = m['jump-graph'].routeLegs(m['jump-graph'].searchRoutes(FAR_LINKS, [near], { order: 'jumps' }).toPlace(far))
  const hops = [{ steps, from: near, to: far, wait: 5000 }, { steps: m['jump-graph'].reverseSteps(steps), from: far, to: near, wait: 7000 }]
  const cycles = (extra = {}) => plan.simulateCycles({ hops, facts, adapters: rp.ADAPTERS, speed, timing, ...extra })
  const yearOf = (delay) => voyage([...FAR_OUT, { fly: AWAY }, { stop: 5000 }, ...FAR_BACK, { fly: HOME }, { stop: 7000 }], { start: HOME, speed, delay, until: horizon })
  const [high, low] = [yearOf(shock.hi + retry), yearOf(shock.lo)]
  const year = cycles()

  assert.equal(year.annual.status, 'propagated')
  assert.deepEqual([year.annual.cycles, year.annual.low.cycles], [high.runs, low.runs])
  nearKm(year.annual.meanKm * 2, high.km, 'the mean cycle at the longest time')
  nearKm(year.annual.low.meanKm * 2, low.km, 'the mean cycle at the shortest')
  nearKm(year.first.kmTotal, high.first.kms.reduce((total, km) => total + km, 0), 'the first cycle')
  nearSeconds(year.first.seconds, high.first.seconds, 'and its time')

  const free = cycles({ timing: null })

  assert.equal(free.annual.low, null, 'a cycle that waits for nothing has one end')
  assert.equal(cycles({ timing: { ...timing, shock: { lo: 0, hi: 0 }, retry: 0 } }).annual.low, null)
  nearKm(free.annual.meanKm * 2, yearOf(0).km, 'the mean cycle with no wait')

  const refusedYear = cycles({ facts: { ...FACTS, orbits: farFacts([HOME]) } })

  assert.equal(refusedYear.annual.status, 'static')
  assert.ok(refusedYear.annual.reasons.includes('orbit-missing'), 'a year that cannot be worked out says why')
  // The place that is worked out stands on the saved position with the one that is not, and names it.
  const [heldHome, heldAway] = [3, 4].map((id) => refusedYear.annual.positions.records.find((record) => record.identity.key === `body:${id}`))

  assert.ok(heldAway.conditions.includes('orbit-missing') && !heldAway.conditions.includes('other-place-held'), 'the place with no orbit gives its own reason')
  assert.ok(heldHome.conditions.includes('other-place-held') && !heldHome.conditions.includes('orbit-missing'), 'and the other one that it is held with it')
  assert.ok(heldHome.details.some((text) => text.includes(heldAway.identity.name)), 'by name')
  assert.equal(refusedYear.annual.low, null)
  assert.deepEqual(refusedYear.first.km, refusedYear.static.km, 'and its first cycle is the saved distance')
  assert.equal(refusedYear.annual.meanKm, refusedYear.static.meanKm)
})

check('year-last-cycle', 'a year whose last cycle meets a body only after its end, past the limit of its orbit, rests on the cycles before it in the mean, the longest trip, the count and the time covered, and says so; a refusal within the year, or in the only cycle, keeps the saved positions with its reason', async (w) => {
  const m = await w.modules()
  const speed = 1000
  const shock = { lo: 100, hi: 200 }
  const retry = 40000
  const timing = { speed, speedIn: null, shock, startDelay: 0, retry }
  const horizon = 31536000
  const near = { family: 'body', key: 'body:3', id: 3, name: 'body 3', SystemID: 1, Xcor: HOME.xcor, Ycor: HOME.ycor }
  const far = { family: 'body', key: 'body:4', id: 4, name: 'body 4', SystemID: 3, Xcor: AWAY.xcor, Ycor: AWAY.ycor }
  const steps = m['jump-graph'].routeLegs(m['jump-graph'].searchRoutes(FAR_LINKS, [near], { order: 'jumps' }).toPlace(far))
  const hops = [{ steps, from: near, to: far, wait: 5000 }, { steps: m['jump-graph'].reverseSteps(steps), from: far, to: near, wait: 7000 }]
  // Within what the bodies travel in the 1,800 s of a step, twice a cycle.
  const closeKm = (actual, expected, message) => assert.ok(Math.abs(actual - expected) <= 120000, `${message}: ${actual} km, expected ${expected}`)
  // A planet whose year is a few hours longer than the one simulated, so the last cycle meets it past the limit of its orbit: the year is that of the cycles before, all of its figures on the same ones. Its orbit is a circle but for an eccentricity too small to leave it.
  const planetOf = (year) => ({ ...farBody(3, 1, 1, 90, year), bodyClass: 1, eccentricity: 1e-9 })
  const planetYear = (year, extra = {}) => m['route-plan'].simulateCycles({ hops, adapters: m['route-position'].ADAPTERS, speed, timing, facts: { ...FACTS, orbits: farFacts([planetOf(year), AWAY]) }, ...extra })
  const LONG = 8766
  const flownWith = (year, delay, leaveOut) => voyage([...FAR_OUT, { fly: AWAY }, { stop: 5000 }, ...FAR_BACK, { fly: farBody(3, 1, 1, 90, year) }, { stop: 7000 }], { start: farBody(3, 1, 1, 90, year), speed, delay, until: horizon, leaveOut })
  const spared = planetYear(LONG)
  const [sparedHigh, sparedLow] = [shock.hi + retry, shock.lo].map((delay) => flownWith(LONG, delay, true))

  assert.ok(flownWith(LONG, shock.hi + retry, false).seconds * (sparedHigh.runs + 1) > LONG * 3600, 'the last cycle ends past the orbit')
  assert.deepEqual([spared.annual.status, spared.annual.leftOut, spared.annual.reasons], ['propagated', true, []], 'the year stands on the moved bodies, and says that a cycle is left out')
  assert.deepEqual([spared.annual.cycles, spared.annual.low.cycles], [sparedHigh.runs, sparedLow.runs], 'the cycles before it')
  closeKm(spared.annual.meanKm * 2, sparedHigh.km, 'their mean')
  closeKm(spared.annual.low.meanKm * 2, sparedLow.km, 'at both ends')
  // The way out of the cycle that is left out was flown, and counts for the longest; its way back is the one that is not worked out.
  closeKm(spared.annual.longest.ways[0], Math.max(...[sparedHigh, sparedLow].flatMap((run) => [run.longest.ways[0], run.dropped[0]])), 'the longest way out')
  closeKm(spared.annual.longest.ways[1], Math.max(sparedHigh.longest.ways[1], sparedLow.longest.ways[1]), 'the longest way back')
  assert.equal(spared.annual.longest.last, 'part', 'and says that a way is missing from them')
  assert.ok(Math.abs(spared.annual.covered / sparedHigh.runs - sparedHigh.seconds) <= 120, 'the time covered is theirs')
  assert.ok(spared.annual.positions.records.every((record) => !record.conditions.includes('orbit-horizon')), 'no position names a limit that no figure met')

  // An orbit that ends within the year keeps the saved positions, and so does one refused in the only cycle.
  const early = planetYear(8000)
  const single = planetYear(LONG, { hops: hops.map((hop) => ({ ...hop, wait: LONG * 3600 })) })

  assert.deepEqual([early, single].map(({ annual }) => [annual.status, annual.leftOut, annual.reasons.includes('orbit-horizon')]), [['static', false, true], ['static', false, true]])
  assert.equal(early.annual.meanKm, early.static.meanKm)

  // An orbit that ends between the last cycles of the two ends leaves one of them out, and one that ends after both leaves none.
  const [BETWEEN, AFTER, STOOD] = [9229, 9396, 9200]
  const flownBoth = (year) => [shock.hi + retry, shock.lo].map((delay) => flownWith(year, delay, false))
  const [apart, inside] = [BETWEEN, AFTER].map(flownBoth)
  const [between, after] = [BETWEEN, AFTER].map((year) => planetYear(year).annual)

  assert.ok(apart[0].total > BETWEEN * 3600 && apart[1].total < BETWEEN * 3600, 'the longest time alone passes the orbit')
  assert.deepEqual([between.status, between.leftOut, between.low.leftOut, between.cycles, between.low.cycles], ['propagated', true, false, apart[0].runs - 1, apart[1].runs], 'only that end leaves its last cycle out')
  assert.ok(inside.every(({ total }) => total > horizon && total < AFTER * 3600), 'both last cycles end after the year and within the orbit')
  assert.deepEqual([after.status, after.leftOut, after.low.leftOut, after.longest.last, after.cycles, after.low.cycles], ['propagated', false, false, null, ...inside.map(({ runs }) => runs)], 'and count')

  // An orbit that ends while the fleet stands at its last stop refuses that stop and no flight: the cycle leaves the mean, and both of its ways still count for the longest trip.
  const LINGER = 1728000
  const lingering = (year) => voyage([...FAR_OUT, { fly: AWAY }, { stop: 5000 }, ...FAR_BACK, { fly: farBody(3, 1, 1, 90, year) }, { stop: LINGER }], { start: farBody(3, 1, 1, 90, year), speed, delay: 0, until: horizon, leaveOut: true })
  const stood = planetYear(STOOD, { timing: null, hops: [hops[0], { ...hops[1], wait: LINGER }] }).annual
  const standing = lingering(STOOD)
  const lands = standing.total - LINGER

  assert.ok(lands < STOOD * 3600 && standing.total > STOOD * 3600, `the orbit ends during the last wait: ${lands} to ${standing.total}`)
  assert.deepEqual([stood.status, stood.leftOut, stood.cycles, stood.longest.last], ['propagated', true, standing.runs, 'whole'])
  stood.longest.ways.forEach((km, way) => closeKm(km, Math.max(standing.longest.ways[way], standing.dropped[way]), `the longest of way ${way}, the last one among them`))

  // The words carry the trips the mean is of and the time those take, and no other figure.
  const told = (annual) => {
    const seen = { trips: [], days: [] }

    m['route-plan'].yearWords(annual, { count: (trips) => seen.trips.push(trips), days: (seconds) => seen.days.push(seconds) })

    return seen
  }
  const [[toldTrips], [toldDays]] = [told(stood).trips, told(stood).days]

  assert.deepEqual([toldTrips, told(after)], [standing.runs, { trips: [], days: [] }], 'a year with nothing left out has no such figures')
  assert.ok(Math.abs(toldDays - standing.seconds * standing.runs) <= 120 * standing.runs, 'the days are those of the trips that are kept')
  assert.deepEqual(told(spared.annual).trips, [sparedHigh.runs, sparedLow.runs], 'and each end has its own')

  // A tank between the longest trip of the cycles that are kept and the way out of the one that is left out does not last: the far body draws away all year, so that way is the longest. The row says that a trip is left out.
  const page = await w.transport()
  const receding = farBody(4, 3, 3, 90, 26280)
  const planet = (year) => ({ ...farBody(3, 1, 1, 270, year), bodyClass: 1, eccentricity: 1e-9 })
  const colonyOn = (id, body, name) => ({ key: `colony:${id}`, kind: 'colony', name, colony: COLONY({ PopulationID: id, PopName: name, SystemID: body.systemId, Xcor: body.xcor, Ycor: body.ycor }), SystemID: body.systemId, Xcor: body.xcor, Ycor: body.ycor })
  const rowOf = (year, litres) => {
    const [origin, destination] = [colonyOn(7, planet(year), 'Home'), colonyOn(8, receding, 'Away')]
    const vm = instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: { ...FACTS, clock: { ...CLOCK } }, orbitFacts: farFacts([planet(year), receding]), handlingSupport: FULL_OFFICERS, origin, destination, fleetShips: [] } })
    const reach = { route: m['jump-graph'].searchRoutes(FAR_LINKS, [origin], { order: 'jumps' }).toPlace(destination), open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }

    return vm.runOf({ FleetID: 5, FleetName: 'Convoy', civilian: false }, { ShipClassID: 1, ClassName: 'Freighter', ships: [HAULER({ FleetSpeed: FAR_SPEED, UseMaximumSpeed: 0, Fuel: litres, FuelCapacity: litres })] }, reach, { origin: m.transport.colonyEndpoint(origin.colony), destination: m.transport.colonyEndpoint(destination.colony) })
  }
  const roomy = rowOf(LONG, FAR_TANK)
  const [stopOver, home] = [roomy.handlingSeconds / 2, farBody(3, 1, 1, 270, LONG)]
  const receded = voyage([...FAR_OUT, { fly: receding }, { stop: stopOver }, ...FAR_BACK, { fly: home }, { stop: stopOver }], { start: home, speed: FAR_SPEED, delay: 0, until: horizon, leaveOut: true })
  const [keptLitres, neededLitres] = [receded.longest.ways[0], receded.dropped[0]].map((out) => litresOver(out + receded.longest.ways[1]))

  assert.ok(neededLitres > keptLitres * 1.005, `the way that is left out is the longest: ${neededLitres} L against ${keptLitres} L`)
  assert.deepEqual([(keptLitres + neededLitres) / 2, neededLitres * 1.001].map((litres) => rowOf(LONG, litres).status), ['range', 'ok'], 'the tank has to last the way out of the trip that is left out')

  const marks = elementsOf(templateOf(w.text.transportPage, 'information.vue')).filter((node) => attrOf(node, 'data-last-trip') !== undefined)

  assert.equal(marks.length, 2, 'both tables have the note in the details of a row')
  marks.forEach((node) => assert.deepEqual([LONG, AFTER].map((year) => Boolean(evaluated(node.if, { item: rowOf(year, FAR_TANK) }))), [true, false], 'which shows for a year with a trip left out only'))
})

check('lagrange-named', 'read from a save, every Lagrange point has the name the pickers give it, and the strip of a run through two of them, planned or flown for a year, writes those names', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const raw = new sqlite3.Database(path.join(root, FIXTURE.file), sqlite3.OPEN_READONLY)

  try {
    const database = wrapped(raw)
    const scope = { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
    const [points, jumpPoints, facts] = [await m['place-data'].loadNamedLagrangePoints(database, scope), await m['jump-graph'].loadJumpPoints(database, scope), await rp.loadPositionFacts(database, scope)]
    const saved = await rowsOf(raw, 'select lp.LagrangePointID as id, lp.SystemID, lp.Distance, coalesce(s.ComponentNumber, 0) as star, n.Name as body from FCT_LagrangePoint lp left join FCT_SystemBody b on b.SystemBodyID = lp.PlanetID left join FCT_Star s on s.StarID = b.StarID left join FCT_SystemBodyName n on n.SystemBodyID = lp.PlanetID and n.RaceID = ? and n.GameID = lp.GameID where lp.GameID = ?', FIXTURE.raceId, FIXTURE.gameId)
    // The number of a point is its place among those of its system, nearest first from the primary star out.
    const numberOf = (row) => 1 + saved.filter((other) => other.SystemID === row.SystemID && (other.star < row.star || (other.star === row.star && (other.Distance < row.Distance || (other.Distance === row.Distance && other.id < row.id))))).length

    assert.ok(points.length > 1)
    points.forEach((point) => {
      const row = saved.find(({ id }) => id === point.LagrangePointID)

      assert.ok(point.name.startsWith(`LP${numberOf(row)} (`) && point.name.length > `LP${numberOf(row)} ()`.length, `${point.LagrangePointID}: ${point.name}`)
      assert.ok(!row.body || point.name.includes(row.body), `${point.name} sits by ${row.body}`)
    })
    assert.deepEqual(m.places.lagrangePlaces(points, String).map(({ name }) => name), points.map(({ name }) => name), 'the pickers write the same')

    // Hauling writes the points of an Intra-system Jump as the game does in the order: the same names, but for the spaces the page draws as one.
    const jumps = (await rowsOf(raw, 'select FleetID, MoveOrder, MoveActionID, Description, DestinationType, DestinationID, DestinationItemID, 0 as PopulationID, 1 as Jumps from FCT_MoveOrders where GameID = ? and RaceID = ? and DestinationType = 12 and MoveActionID = 124', FIXTURE.gameId, FIXTURE.raceId)).map((order) => ({ ...order, ActionName: 'Intra-system Jump' }))
    const nameOf = (id) => points.find((point) => point.LagrangePointID === id).name
    const written = Object.values(instantiate(await w.hauling(), { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), orders: jumps, ships: [] } }).ordersByFleet).flat()

    assert.ok(written.length)
    written.forEach((order) => assert.deepEqual([order.label, order.exitLabel].map((text) => text.replace(/\s+/g, ' ')), [order.DestinationID, order.DestinationItemID].map(nameOf), order.Description))

    const colonies = await rowsOf(raw, 'select p.PopulationID, p.PopName, p.SystemID, b.Xcor, b.Ycor from FCT_Population p join FCT_SystemBody b on b.SystemBodyID = p.SystemBodyID where p.GameID = ? and p.RaceID = ? order by p.PopulationID limit 12', FIXTURE.gameId, FIXTURE.raceId)
    const runs = colonies.flatMap((from) => {
      const search = m['jump-graph'].searchRoutes(jumpPoints, [from], { order: 'jumps', lagrangePoints: points })

      return colonies.filter((to) => to !== from).map((to) => ({ from, to, route: search.toPlace(to) }))
    })
    const { from, to, route } = runs.find((run) => rp.viaEndpoints(run.route).length === 2)
    const names = rp.viaEndpoints(route).map(({ name }) => name)
    const ends = [from, to].map(rp.colonyPlaceEndpoint)
    const steps = m['jump-graph'].routeLegs(route)
    const year = m['route-plan'].simulateCycles({ hops: [{ steps, from: ends[0], to: ends[1], wait: 5000 }, { steps: m['jump-graph'].reverseSteps(steps), from: ends[1], to: ends[0], wait: 5000 }], facts, adapters: rp.ADAPTERS, speed: 5000, lagrangePoints: points })

    ;[rp.routePositions([...ends, ...rp.viaEndpoints(route)], { facts }), year.annual.positions].forEach((positions) => {
      const drawn = rp.describePositions(positions).flatMap((group) => group.names)

      names.forEach((name) => assert.ok(drawn.includes(name), `${name} is not among ${drawn.join(', ')}`))
      drawn.forEach((name) => assert.ok(!/:\d/.test(name), `a key is drawn: ${name}`))
    })
  } finally {
    raw.close()
  }
})

check('result-caveat', 'a result that rests on positions is an estimate that names what is held and unknown, an unavailable one stays so, the jumps are left alone and a route of fixed places stays as it was', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const plan = m['route-plan']
  const moving = rp.routePositions([BODY, BUSY], { facts: FACTS })
  const fixed = rp.routePositions([FIXED], { facts: FACTS })
  const exact = plan.distanceResult(KM)

  assert.equal(exact.status, 'confirmed')
  assert.equal(plan.distanceResult(KM, undefined, fixed).status, 'confirmed', 'fixed places leave the distance as it was')

  const caveat = plan.distanceResult(KM, undefined, moving)

  assert.equal(caveat.status, 'estimated')
  assert.equal(caveat.value, KM, 'the value is the same figure')
  assert.ok(caveat.inputs.missing.includes(rp.CONDITIONS['fleet-orders']) && caveat.assumptions.includes(rp.ASSUMPTIONS['body-held']))
  assert.equal(rp.withPositions({ ...exact, status: 'assumed' }, moving).status, 'estimated', 'an assumed result rests on the positions too, and an estimate is the weaker')
  assert.equal(rp.withPositions(exact, null), exact)
  assert.equal(rp.withPositions(null, moving), null)

  const none = plan.distanceResult(null, 'the distance', moving)

  assert.equal(none.status, 'unavailable', 'an unavailable result is never raised to an estimate')
  assert.equal(none.value, null)
  assert.deepEqual(none.inputs.missing, ['the distance'], 'and names only what it lacked')
  assert.deepEqual(none.assumptions, plan.distanceResult(null, 'the distance').assumptions, 'and takes no assumption of the positions')

  const unseen = (await w.modules()).provenance.unlearnt({ rule: 'route.distanceKm', hidden: ['a route'], reveal: 'survey' })
  const kept = rp.withPositions(unseen, moving)

  assert.deepEqual([kept.status, kept.value, kept.inputs.missing, kept.assumptions, kept.inputs.hidden], ['unlearnt', null, [], unseen.assumptions, ['a route, until survey']], 'a result that is not learnt names what reveals it and nothing of the positions')

  const untimed = plan.travelTime(caveat, plan.flightSpeed(null, []))

  assert.equal(untimed.status, 'unavailable')
  assert.deepEqual([untimed.inputs.missing, untimed.assumptions], [plan.flightSpeed(null, []).inputs.missing, plan.travelTime(exact, plan.flightSpeed(null, [])).assumptions], 'a time with no speed names the speed and nothing of the positions')
  assert.ok(plan.travelTime(caveat, plan.flightSpeed(10, [])).inputs.missing.includes(rp.CONDITIONS['fleet-orders']), 'a time that is known still says what it rests on')

  const stops = [stop('system', 1, { Xcor: 0, Ycor: 0 }), stop('system', 2, { SystemID: 2, Xcor: 0, Ycor: 0 })]
  const flat = plan.planRoute(stops, { cycle: false, jumpPoints: LINKS, facts: FACTS })
  const flatFigures = plan.planResults(flat)

  assert.equal(flat.positions.caveat, false)
  assert.equal(flatFigures.km.status, 'confirmed', 'systems and jump points are fixed')

  const bodies = plan.planRoute([stop('body', 3), stop('body', 4, { SystemID: 2, Xcor: 1, Ycor: 1 })], { cycle: false, jumpPoints: LINKS, facts: FACTS })
  const figures = plan.planResults(bodies)

  assert.equal(figures.km.status, 'estimated')
  assert.equal(figures.jumps.status, 'confirmed', 'the jumps do not rest on a position')
  assert.deepEqual(figures.jumps.inputs.missing, [])
  assert.ok(plan.detailTotal(KM, [], bodies.positions).status === 'estimated')
  assert.ok(plan.detailTotal(KM, [], flat.positions).status === 'confirmed')
})

check('waypoint-carried', 'a waypoint carried by a body or by a Lagrange point moves with the clock and switch of what carries it, one carried by none is fixed, and one whose association is not read is unknown, never fixed', async (w) => {
  const rp = (await w.modules())['route-position']
  const [fixed, planet, rock, unread] = Object.values(WAYPOINTS)
  const positions = rp.routePositions([fixed, planet, rock, unread], { facts: FACTS })
  const [fixedRecord, planetRecord, rockRecord, unreadRecord] = positions.records

  assert.equal(fixedRecord.moves, false, 'a waypoint carried by no body stays where it is')
  assert.equal(fixedRecord.age, null)
  assert.deepEqual(fixedRecord.conditions, [])
  assert.equal(fixedRecord.assumption, 'fixed')
  assert.equal(planetRecord.moves, true, 'a waypoint carried by a planet moves with it')
  assert.equal(planetRecord.clock, 'body')
  assert.equal(planetRecord.age, 0, 'saved carried positions are current at GameTime')
  assert.deepEqual(planetRecord.conditions, [])
  assert.deepEqual({ ...planetRecord.position }, { SystemID: 1, Xcor: 7, Ycor: 7 }, 'it is held where the save has it')
  assert.equal(rockRecord.moves, true)
  assert.equal(unreadRecord.moves, null, 'a waypoint whose association is not recorded is not said to stay or to move')
  assert.ok(unreadRecord.conditions.includes('waypoint-orbit-unread'))
  assert.equal(unreadRecord.unknown, true)
  assert.equal(new Set([fixedRecord, planetRecord, unreadRecord].map((record) => `${record.assumption}|${record.conditions.join(',')}|${record.moves}`)).size, 3, 'fixed, carried and unread are each stated apart')
  assert.ok(positions.caveat)
  assert.equal(positions.moving, 3)
  assert.ok(positions.conditions.some((one) => one.code === 'waypoint-orbit-unread' && one.keys.join() === unread.key))

  const switched = (clock) => rp.routePositions([planet, rock], { facts: { ...FACTS, clock: { ...CLOCK, ...clock } } })

  assert.deepEqual(switched({ orbitalMotion: 0 }).records.map((record) => record.moves), [false, false], 'with motion off a carried waypoint does not move, and states none of the unknowns')
  assert.equal(switched({ orbitalMotion: 0 }).caveat, false)
  assert.deepEqual(switched({ orbitalMotionAst: 0 }).records.map((record) => record.moves), [true, true], 'a waypoint carried by an asteroid follows the one switch alone: the asteroid switch the save stores gates nothing')
  assert.ok(!switched({ orbitalMotionAst: 0 }).records[1].conditions.includes('motion-switch'))
  assert.deepEqual(switched({ orbitalMotionAst: null }).records.map((record) => record.moves), [true, true], 'and one never read gates nothing either')
  assert.ok(!switched({ orbitalMotionAst: null }).records[1].conditions.includes('motion-switch'))
  assert.deepEqual(switched({ orbitalMotion: null }).records.map((record) => record.moves), [null, null], 'a switch the save does not record leaves it unknown')

  const unknownBody = (clock) => rp.routePositions([rock], { facts: { ...FACTS, waypoints: { 33: { orbit: 4, point: 0, group: 'unknown' } }, clock: { ...CLOCK, ...clock } } })

  assert.equal(unknownBody({ orbitalMotionAst: 0 }).records[0].moves, null, 'unread classification cannot establish motion')
  assert.ok(unknownBody({ orbitalMotionAst: 0 }).records[0].conditions.includes('motion-classification'))
  assert.equal(unknownBody({ orbitalMotion: null }).records[0].moves, null, 'and is unknown with that switch unread')

  const [atPlanet, atHeld, atUnread] = Object.values(POINT_WAYPOINTS)
  const pointed = rp.routePositions([atPlanet, atHeld, atUnread], { facts: FACTS })
  const [pointedRecord, heldRecord, unreadPointRecord] = pointed.records

  assert.equal(pointedRecord.moves, true, 'a waypoint at the Lagrange point of a planet moves with the point')
  assert.equal(pointedRecord.clock, 'body')
  assert.equal(pointedRecord.age, 0)
  assert.deepEqual({ ...pointedRecord.lagrange }, { point: 91 }, 'and says which point carries it')
  assert.equal(heldRecord.moves, false, 'one at a point of a body the game never moves stays')
  assert.equal(heldRecord.assumption, 'fixed')
  assert.deepEqual({ ...heldRecord.lagrange }, { point: 92 })
  assert.equal(unreadPointRecord.moves, null, 'one whose point is not recorded is unknown, never fixed')
  assert.ok(unreadPointRecord.conditions.includes('waypoint-orbit-unread'))
  assert.equal(pointedRecord.lagrange.mode, undefined, 'a waypoint has no mode')

  const never = rp.routePositions([fixed, planet], { facts: { ...FACTS, waypoints: undefined } })

  never.records.forEach((record) => assert.ok(record.conditions.includes('waypoint-orbit-unread'), `${record.identity.key}: a read that holds no waypoints leaves the association unread`))
  assert.ok(rp.routePositions([{ ...fixed, key: 'waypoint:99', id: 99 }], { facts: FACTS }).records[0].conditions.includes('waypoint-orbit-unread'), 'a waypoint the read does not hold is not guessed')

  const waiting = rp.routePositions([fixed], { facts: null })

  assert.equal(waiting.records[0].unknown, true, 'while the read is not in, a waypoint is not said to stay')
  assert.ok(waiting.records[0].conditions.includes('waypoint-orbit-unread'))
  assert.equal(waiting.ageKnown, false)
})

check('fleet-anchored', 'a fleet anchored to another fleet may move in formation without orders of its own, so where it will be is not known, and an anchor the save does not record is unknown', async (w) => {
  const rp = (await w.modules())['route-position']
  const positions = rp.routePositions([IDLE, ANCHORED], { facts: FACTS })
  const [idle, anchored] = positions.records

  assert.equal(idle.moves, false)
  assert.equal(anchored.moves, null, 'an anchored fleet with an empty queue is not idle')
  assert.ok(anchored.conditions.includes('fleet-anchored'))
  assert.ok(!anchored.conditions.includes('fleet-orders'))
  assert.notEqual(anchored.assumption, idle.assumption)
  assert.equal(anchored.unknown, true)
  assert.deepEqual({ ...anchored.position }, { SystemID: 1, Xcor: 5, Ycor: 5 }, 'no later position is invented for it')
  assert.equal(positions.moving, 1)
  assert.ok(positions.caveat)

  const orbiting = rp.routePositions([FOLLOWER], { facts: { ...FACTS, fleets: { 6: { ...FACTS.fleets[6], anchor: 5 } } } }).records[0]

  assert.equal(orbiting.moves, null, 'a fleet at a body but anchored to a fleet is not carried by the body alone')
  assert.ok(orbiting.conditions.includes('fleet-anchored'))

  const both = rp.routePositions([BUSY], { facts: { ...FACTS, fleets: { 7: { ...FACTS.fleets[7], anchor: 5 } } } }).records[0]

  assert.ok(both.conditions.includes('fleet-orders') && both.conditions.includes('fleet-anchored'), 'queued orders and an anchor are each said')

  const unread = rp.routePositions([IDLE], { facts: { ...FACTS, fleets: { 5: { ...FACTS.fleets[5], anchor: null } } } }).records[0]

  assert.equal(unread.moves, null, 'an anchor that is not recorded is not none')
  assert.ok(unread.conditions.includes('fleet-state-unread'))

  const missing = rp.routePositions([IDLE], { facts: { ...FACTS, fleets: { 5: { lastMoveTime: 950000, following: false, orders: 0 } } } }).records[0]

  assert.ok(missing.conditions.includes('fleet-state-unread'), 'and neither is a read that has no anchor at all')
})

check('lagrange-anchor', 'a fleet at a Lagrange point rides it only while it stands at the point\'s saved position (OrbitLagrangeID), and says the point and the mode LagrangeStatus gives it (never AutoLP) and whether its orders take Lagrange jumps: Plotted always, Manual never, Dynamic only with no order queued, none of it known where the save does not say', async (w) => {
  const rp = (await w.modules())['route-position']
  const graph = (await w.modules())['jump-graph']
  const [rider, held, left] = rp.routePositions([RIDER, HELD_RIDER, LEFT_POINT], { facts: FACTS }).records

  assert.equal(rider.moves, true, 'a fleet at the point of a planet moves with it')
  assert.equal(rider.assumption, 'fleet-following')
  assert.equal(rider.clock, 'body')
  assert.equal(rider.age, 0, 'followers are current at GameTime')
  assert.deepEqual({ ...rider.lagrange }, { point: 91, mode: 'plotted', shortcuts: true }, 'its point, its Plotted mode and that its orders take Lagrange jumps')
  assert.equal(held.moves, false, 'a fleet at a point of a body the game never moves a point for stays')
  assert.deepEqual({ ...held.lagrange }, { point: 92, mode: 'manual', shortcuts: false })
  assert.equal(left.moves, false, 'a fleet whose point moved on without it has left it and stays where it is')
  assert.equal(left.assumption, 'fleet-idle')
  assert.equal(left.clock, 'fleet')
  assert.deepEqual({ ...left.lagrange }, { point: 91, mode: 'dynamic', shortcuts: true }, 'though it is still said to be anchored to the point, with a Dynamic mode and no order queued')

  const fleetWith = (patch, endpoint = RIDER, clock = {}) => rp.routePositions([endpoint], { facts: { ...FACTS, clock: { ...CLOCK, ...clock }, fleets: { [endpoint.id]: { ...FACTS.fleets[endpoint.id], ...patch } } } }).records[0]

  assert.equal(fleetWith({ mode: 'dynamic', orders: 2 }).lagrange.shortcuts, false, 'a Dynamic fleet with an order queued does not take Lagrange jumps')
  assert.equal(fleetWith({ mode: 'dynamic', orders: 0 }).lagrange.shortcuts, true, 'and takes them with none queued')
  assert.equal(fleetWith({ mode: 'dynamic', orders: null }).lagrange.shortcuts, null, 'a queue that is not read leaves it unknown')
  assert.equal(fleetWith({ mode: 'plotted', orders: 2 }).lagrange.shortcuts, true, 'a Plotted fleet takes them whatever is queued')
  assert.equal(fleetWith({ mode: 'manual', orders: 0 }).lagrange.shortcuts, false, 'a Manual fleet never does')
  assert.equal(fleetWith({ mode: null }).lagrange.mode, null, 'a mode the save does not state is not Manual')
  assert.equal(fleetWith({ mode: null }).lagrange.shortcuts, null)
  assert.equal(fleetWith({ point: null }).lagrange.point, null, 'nor is a point it does not state none')

  assert.equal(fleetWith({}, RIDER, { orbitalMotion: 0 }).moves, false, 'with motion off the point stands still, and so does the fleet')
  assert.equal(fleetWith({}, RIDER, { orbitalMotion: null }).moves, null, 'a switch that was never read leaves it unknown')
  assert.ok(fleetWith({}, RIDER, { orbitalMotion: null }).conditions.includes('motion-switch'))
  assert.equal(fleetWith({}, RIDER, { orbitalMotionAst: 0 }).moves, true, 'and the asteroid switch the save stores gates nothing')
  assert.equal(fleetWith({ following: null }).moves, null, 'a fleet whose position against its point is not read is not said to ride it or not')
  assert.ok(fleetWith({ following: null }).conditions.includes('fleet-state-unread'))
  assert.equal(fleetWith({ orders: 1 }).moves, null, 'a rider with an order queued may leave the point, so where it will be is not known')
  assert.equal(fleetWith({ anchor: 5 }).moves, null, 'and so may one anchored to another fleet')

  assert.deepEqual([0, 1, 2, 3, undefined, null, ''].map((status) => graph.lagrangeModeOf(status)), ['manual', 'plotted', 'dynamic', null, null, null, null], 'LagrangeStatus 0, 1 and 2 are Manual, Plotted and Dynamic and any other value is none of them')
  assert.deepEqual(Object.values(graph.LAGRANGE_MODES), ['manual', 'plotted', 'dynamic'])
  assert.equal(graph.lagrangeModeOf('TRUE'), null, 'the AutoLP text is no mode')
})

check('unread-position', 'a present endpoint with no coordinate is unknown, whether it moves or not, and is never described as holding its saved position', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const plan = m['route-plan']
  const unplaced = [{ ...BODY, Xcor: null }, { ...FIXED, Ycor: null }, { ...WAYPOINTS[31], Xcor: undefined }, { ...IDLE, Xcor: null, Ycor: null }, { ...BODY, key: 'body:8', id: 8, Xcor: Number.NaN }]

  for (const clock of [CLOCK, { ...CLOCK, orbitalMotion: 0 }]) {
    const positions = rp.routePositions(unplaced, { facts: { ...FACTS, clock } })

    positions.records.forEach((record) => {
      assert.equal(record.position, null, `${record.identity.key}: no position is stated`)
      assert.ok(record.conditions.includes('position-unread'), `${record.identity.key}: the unread position is said, moving or not (motion switch ${clock.orbitalMotion})`)
      assert.equal(record.unknown, true)
      assert.notEqual(record.assumption, 'fixed', `${record.identity.key}: a position that is not recorded does not hold at any time`)
    })
    assert.ok(positions.caveat)
    assert.ok(positions.unknown)
    rp.describePositions(positions).forEach((group) => {
      assert.ok(group.conditions.some((one) => one.code === 'position-unread'), 'the strip states it for each group')
      assert.notEqual(group.assumption, 'fixed')
    })
  }

  const placed = rp.routePositions([BODY, FIXED, WAYPOINTS[31]], { facts: { ...FACTS, clock: { ...CLOCK, orbitalMotion: 0 } } })

  assert.equal(placed.caveat, false, 'a placed fixed endpoint is still exact')
  assert.ok(placed.records.every((record) => !record.conditions.includes('position-unread')))
  assert.ok(rp.routePositions([rp.placeEndpoint(stop('system', 1, { Xcor: undefined, Ycor: undefined }))], { facts: FACTS }).records[0].conditions.length === 0, 'a system is its own centre')

  const planned = plan.planRoute([stop('colony', 7), stop('body', 3, { Xcor: null })], { cycle: false, jumpPoints: LINKS, facts: FACTS })

  assert.equal(planned.legs[0].route, null)
  assert.ok(planned.legs[0].positions.conditions.some((one) => one.code === 'position-unread'), 'a leg to a place with no coordinate states it')
  assert.ok(planned.positions.unknown)
})

check('effective-start', 'a leg states the position it is flown from: the stop before it, the jump point a system stop was reached at, or where the fleet already was when the system is the one it is in', async (w) => {
  const plan = (await w.modules())['route-plan']
  const mover = stop('body', 3, { Xcor: 100, Ycor: 20 })
  const goal = stop('waypoint', 31, { Xcor: 300, Ycor: 20 })
  const kept = plan.planRoute([mover, stop('system', 1, { Xcor: 0, Ycor: 0 }), goal], { cycle: false, jumpPoints: LINKS, facts: FACTS })
  const [first, second] = kept.legs

  assert.deepEqual({ ...second.start }, { SystemID: 1, Xcor: 100, Ycor: 20 }, 'a same-system stop leaves the fleet where it was')
  assert.equal(second.route.km, 200)
  assert.deepEqual(second.positions.records.map((record) => record.identity.key).sort(), ['body:3', 'waypoint:31'], 'the leg states the body it starts from, not the system centre')
  assert.deepEqual({ ...second.positions.records.find((record) => record.identity.key === 'body:3').position }, { SystemID: 1, Xcor: 100, Ycor: 20 })
  assert.equal(second.positions.caveat, true, 'and the body\'s caveat stays on the leg')
  assert.ok(second.positions.moving >= 1)
  assert.ok(first.positions.records.some((record) => record.identity.key === 'system:1'))

  const through = plan.planRoute([mover, stop('system', 2, { SystemID: 2, Xcor: 0, Ycor: 0 }), stop('waypoint', 31, { SystemID: 2, Xcor: 40, Ycor: 0 })], { cycle: false, jumpPoints: LINKS, facts: FACTS })
  const [, after] = through.legs

  assert.deepEqual({ ...after.start }, { SystemID: 2, Xcor: 0, Ycor: 0 }, 'a system is reached at the jump point a route comes in through')
  assert.deepEqual(after.positions.records.map((record) => record.identity.key).sort(), ['jump:21', 'waypoint:31'], 'the leg states that jump point as its start')
  assert.deepEqual({ ...after.positions.records.find((record) => record.identity.key === 'jump:21').position }, { ...after.start })
  assert.equal(after.positions.caveat, false, 'a jump point and a waypoint nothing carries are exact')

  for (const planned of [kept, through]) {
    planned.legs.forEach((leg) => assert.deepEqual({ ...leg.positions.records[0].position }, { ...leg.start }, 'the first record of a leg is the position it is flown from'))
  }

  const cut = plan.planRoute([mover, { key: 'colony:8', name: 'Lost', unavailable: true }, stop('system', 1, { Xcor: 0, Ycor: 0 }), goal], { cycle: false, jumpPoints: LINKS, facts: FACTS })

  assert.deepEqual({ ...cut.legs[2].start }, { SystemID: 1, Xcor: 0, Ycor: 0 }, 'after an unavailable stop the fleet is at the next stop')
  assert.ok(cut.legs[2].positions.records.some((record) => record.identity.key === 'system:1'))
  assert.ok(cut.legs[2].positions.records.every((record) => record.identity.key !== 'body:3'))
})

check('order-identity', 'an order\'s destination is keyed as every page names the place, a survey location by its own ID and never by its number within a system, and an order through a jump point or a Lagrange point leaves the fleet at the far side', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const typed = [[1, {}], [2, {}], [2, { PopulationID: 7, PopulationRaceID: 2 }], [4, { SurveyLocationID: 648661 }], [5, {}], [6, {}], [7, {}], [8, {}], [10, {}], [12, {}], [14, {}], [15, {}]]

  typed.forEach(([type, extra]) => {
    const order = { DestinationType: type, DestinationID: 9, PopulationID: 0, SystemID: 1, X: 1, Y: 2, ...extra }

    assert.equal(rp.orderEndpoint(order).key, m.places.orderPlaceKey(order, 2), `destination type ${type}: the key of the place the pages name`)
    assert.equal(rp.orderEndpoint(order).id, Number(rp.orderEndpoint(order).key.split(':')[1]), `destination type ${type}: its id is the one in the key`)
  })

  const survey = (SystemID, SurveyLocationID) => ({ DestinationType: 4, DestinationID: 1, PopulationID: 0, SurveyLocationID, SystemID, X: 5, Y: 5, label: `Location in ${SystemID}` })
  const sols = rp.routePositions([survey(21625, 648661), survey(21629, 648781)].map(rp.orderEndpoint), { facts: FACTS })

  assert.equal(sols.records.length, 2, 'survey locations of equal number in two systems are two endpoints')
  assert.deepEqual(sols.records.map((record) => record.identity.id), [648661, 648781])
  assert.equal(sols.records[0].identity.family, 'survey-location')

  const unread = rp.routePositions([survey(21625, null), survey(21629, undefined)].map(rp.orderEndpoint), { facts: FACTS })

  assert.equal(unread.records.length, 2, 'a survey location whose ID is not read is not taken for another of the same number')
  unread.records.forEach((record) => {
    assert.equal(record.identity.id, null, 'and has no id')
    assert.notEqual(record.identity.key, m.places.orderPlaceKey({ ...survey(1, 1), SurveyLocationID: 1 }, 2), 'nor for the location of that ID')
  })

  const transit = { DestinationType: 12, DestinationID: 31, PopulationID: 0, SystemID: 1, X: 100, Y: 0, Jumps: 1, ExitDestinationID: 32, ExitSystemID: 1, ExitX: 900, ExitY: 0, label: 'Jump', exitLabel: 'Landing' }
  const exit = rp.orderExitEndpoint(transit)

  assert.equal(exit.key, m.places.orderPlaceKey({ ...transit, DestinationID: 32 }, 2), 'a Lagrange jump comes out at the point it names')
  assert.equal(exit.family, 'lagrange-point')
  assert.deepEqual([exit.SystemID, exit.Xcor, exit.Ycor], [1, 900, 0])
  assert.equal(exit.name, 'Landing')
  assert.notEqual(exit.key, rp.orderEndpoint(transit).key)

  const gate = rp.orderExitEndpoint({ DestinationType: 1, DestinationID: 11, PopulationID: 0, SystemID: 1, X: 1000, Y: 0, Jumps: 1, ExitDestinationID: 21, ExitSystemID: 2, ExitX: 0, ExitY: 0 })

  assert.deepEqual([gate.family, gate.key, gate.SystemID, gate.Xcor], ['jump-point', m.places.orderPlaceKey({ DestinationType: 1, DestinationID: 21 }, 2), 2, 0], 'and a transit through a jump point in the system on the far side')

  const stays = { ...transit, Jumps: 0 }

  assert.deepEqual(asJson(rp.orderExitEndpoint(stays)), asJson(rp.orderEndpoint(stays)), 'an order that goes through nothing leaves the fleet where it went')
  assert.equal(rp.orderExitEndpoint({ ...transit, ExitDestinationID: null }).id, null, 'an exit whose identity is not read has none')
  assert.equal(rp.routePositions([rp.orderEndpoint(transit), rp.orderExitEndpoint({ ...transit, ExitDestinationID: undefined })], { facts: FACTS }).records.length, 2, 'and is not taken for the point the order goes to')
})

// ---- The read ----------------------------------------------------------------------------------------------------------
check('loader-schema', 'the read gives the clock, the race\'s fleets and waypoints, a fleet follows a body only at its exact position and the read keeps to the race and game', async (w) => {
  const rp = (await w.shippedModules())['route-position']
  const database = await databaseOf(SCHEMA, ROWS)
  const facts = await rp.loadPositionFacts(database, { GameID: 1, RaceID: 2 })

  assert.deepEqual({ ...facts.clock }, { gameTime: GAME_TIME, lastGrowthTime: BODY_TIME, orbitalMotion: true, orbitalMovementInSubPulse: true }, 'the clock and the update order of the orbit update, and no asteroid switch; the saved sub-pulse and increment lengths are not read')
  assert.ok(!('orbitalMotionAst' in facts.clock), 'the asteroid switch the save stores is read by nothing')
  assert.deepEqual(Object.keys(facts.fleets).map(Number).sort((a, b) => a - b), [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], 'the race\'s fleets in the game, no other race\'s or game\'s')
  assert.deepEqual({ ...facts.fleets[5] }, { lastMoveTime: 950000, following: false, group: null, point: 0, mode: 'manual', orders: 0, anchor: 0 })
  assert.equal(facts.fleets[11].anchor, 5, 'the fleet a fleet is anchored to')
  assert.equal(facts.fleets[12].anchor, null, 'an anchor that is stored as null is unknown, not none')
  assert.deepEqual(Object.keys(facts.waypoints).map(Number).sort((a, b) => a - b), [31, 32, 33, 34, 35, 38, 39], 'the race\'s waypoints in the game, no other race\'s or game\'s')
  assert.deepEqual({ ...facts.waypoints[31] }, { orbit: 0, point: 0, group: null }, 'a waypoint carried by no body')
  assert.deepEqual({ ...facts.waypoints[32] }, { orbit: 3, point: 0, group: 'moving' })
  assert.deepEqual({ ...facts.waypoints[33] }, { orbit: 4, point: 0, group: 'moving' }, 'an independent asteroid moves like any body')
  assert.deepEqual({ ...facts.waypoints[34] }, { orbit: null, point: 0, group: null }, 'an association stored as null is unknown, not none')
  assert.deepEqual({ ...facts.waypoints[35] }, { orbit: 99, point: 0, group: 'unknown' }, 'a body the read does not hold leaves its kind unknown')
  assert.deepEqual({ ...facts.waypoints[38] }, { orbit: 0, point: 91, group: 'moving', riding: true }, 'a waypoint anchored to the Lagrange point of a planet')
  assert.deepEqual({ ...facts.waypoints[39] }, { orbit: 0, point: 92, group: 'static', riding: true }, 'and one at a point of a body the game never moves a point for')
  assert.equal(facts.fleets[6].following, true, 'a fleet at its body\'s exact position follows it')
  assert.equal(facts.fleets[8].following, false, 'a fleet beside its body does not')
  assert.equal(facts.fleets[6].group, 'moving', 'the motion group of the body a fleet orbits is read: a planet')
  assert.equal(facts.fleets[10].group, 'moving', 'an independent asteroid')
  assert.equal(facts.fleets[7].group, null, 'and a fleet that orbits no body has none')
  assert.equal(facts.fleets[9].lastMoveTime, null)
  assert.equal(facts.fleets[7].orders, 2, 'queued orders are counted for the game')
  assert.equal(facts.fleets[5].orders, 0)
  assert.deepEqual(Object.fromEntries([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map((id) => [id, facts.fleets[id].mode])), { 5: 'manual', 6: 'dynamic', 7: 'plotted', 8: 'dynamic', 9: 'dynamic', 10: 'manual', 11: 'dynamic', 12: null, 13: 'plotted', 14: 'manual', 15: 'dynamic', 16: 'dynamic' }, 'the mode of a fleet is its LagrangeStatus (0 Manual, 1 Plotted, 2 Dynamic) and never the AutoLP text every row stores')
  assert.deepEqual({ ...facts.fleets[13] }, { lastMoveTime: 960000, following: true, group: 'moving', point: 91, mode: 'plotted', orders: 0, anchor: 0, riding: true }, 'a fleet at exactly its Lagrange point\'s position rides it, the point of a planet moving')
  assert.deepEqual({ ...facts.fleets[14] }, { lastMoveTime: 960000, following: true, group: 'static', point: 92, mode: 'manual', orders: 0, anchor: 0, riding: true }, 'at a point the game never moves, it rides a point that stays')
  assert.equal(facts.fleets[15].following, false, 'a fleet that has left its point does not ride it')
  assert.equal(facts.fleets[15].point, 91, 'though the point it was anchored to is still read')
  assert.equal(facts.fleets[16].pointInconsistent, true, 'the referenced point is absent from the fleet’s system')
  assert.deepEqual(facts.problems, [])
  assert.ok(Object.isFrozen(facts) && Object.isFrozen(facts.fleets) && Object.isFrozen(facts.waypoints))
  assert.equal(rp.routePositions([ANCHORED], { facts }).records[0].moves, null, 'an anchored fleet read from the save is not idle')
  assert.equal(rp.routePositions([WAYPOINTS[32]], { facts }).records[0].moves, true, 'a carried waypoint read from the save moves')
  assert.equal(rp.routePositions([WAYPOINTS[31]], { facts }).records[0].moves, false)

  const other = await rp.loadPositionFacts(database, { GameID: 1, RaceID: 3 })

  assert.deepEqual(Object.keys(other.fleets), ['20'], 'another race reads its own fleets')
  assert.deepEqual(Object.keys(other.waypoints), ['36'], 'and its own waypoints')
  assert.deepEqual(Object.keys((await rp.loadPositionFacts(database, { GameID: 2, RaceID: 2 })).fleets), ['21'])
  assert.deepEqual(Object.keys((await rp.loadPositionFacts(database, { GameID: 2, RaceID: 2 })).waypoints), ['37'])
  assert.equal((await rp.loadPositionFacts(database, { GameID: 2, RaceID: 2 })).clock.gameTime, null, 'a game with no row has no clock')
  database.close()
})

// ---- The saves of the line ---------------------------------------------------------------------------------------------
// The two saves of the 3.2 line the repository carries, read as they are and compared with queries written another way. The cadence each stores (a sub-pulse of 7200 seconds and an increment of 432000 on the interim fixture, 1800 and 63000 on the played save), the one mode every fleet has by `LagrangeStatus` (the interim fixture has Manual and Dynamic fleets, the played save only Dynamic, and `AutoLP` stores one value in all of them, so a mode taken from it would be one for every fleet), and the anchors to a Lagrange point (none) are what the facts must give.
const SAVES = [[FIXTURE, { subPulseLength: 7200, incrementLength: 432000, modes: ['dynamic', 'manual'] }], [PLAYED, { subPulseLength: 1800, incrementLength: 63000, modes: ['dynamic'] }]]

const rowsOf = (raw, sql, ...params) => new Promise((resolve, reject) => raw.all(sql, params, (error, found) => (error ? reject(error) : resolve(found))))

// A switch as the game stores it, read the way the game takes it: 1 on, 0 off, anything else not known.
const storedSwitch = (stored) => (stored === 1 ? true : stored === 0 ? false : null)

check('real-saves', 'read from each save of the line the clock gives the update order the save stores and no asteroid switch, every fleet has the mode LagrangeStatus stores and the Lagrange point it is anchored to, every waypoint its point, and an eccentric body of the save is advanced in the app\'s fixed 1,800-second steps with the estimate stated, all against queries written another way', async (w) => {
  // The shipped step: this is the consumer and real-save case the fixed-step contract is checked on.
  const modules = await w.shippedModules()
  const rp = modules['route-position']
  const orbit = modules['orbit-propagation']
  const MODES = { 0: 'manual', 1: 'plotted', 2: 'dynamic' }

  for (const [save, expected] of SAVES) {
    const file = path.join(root, save.file)

    if (!fs.existsSync(file)) {
      console.log(`SKIP real-saves: ${save.file} is not there`)

      continue
    }

    const raw = new sqlite3.Database(file, sqlite3.OPEN_READONLY)
    const database = wrapped(raw)
    const where = { GameID: save.gameId, RaceID: save.raceId }
    const label = save.file
    const [game] = await rowsOf(raw, 'select GameTime, LastGrowthTime, OrbitalMotion, OrbitalMovementInSubPulse, SubPulseLength from FCT_Game where GameID = ?', save.gameId)
    const read = await rp.loadPositionFacts(database, where)

    assert.deepEqual({ ...read.clock }, { gameTime: game.GameTime, lastGrowthTime: game.LastGrowthTime, orbitalMotion: storedSwitch(game.OrbitalMotion), orbitalMovementInSubPulse: storedSwitch(game.OrbitalMovementInSubPulse) }, label + ': the clock is what the save stores, and not the sub-pulse and increment lengths it also stores')
    assert.equal(read.clock.orbitalMovementInSubPulse, true, label + ': the orbit update runs in each sub-pulse')
    assert.equal(orbit.STEP_SECONDS, 1800, label + ': the app advances in fixed 1,800-second steps, whatever length the save stores')
    assert.equal(game.SubPulseLength, expected.subPulseLength, label + ': the length the save stores is still the one the queries read, and no longer selects the step')
    assert.ok(!('orbitalMotionAst' in read.clock), label + ': the asteroid switch the save stores is not read')

    const fleets = await rowsOf(raw, 'select FleetID, LagrangeStatus, OrbitLagrangeID, AutoLP from FCT_Fleet where GameID = ? and RaceID = ?', save.gameId, save.raceId)

    assert.ok(fleets.length > 0, label + ': the race has fleets')
    assert.equal(Object.keys(read.fleets).length, fleets.length, label + ': every fleet of the race is read')
    fleets.forEach((fleet) => {
      assert.equal(read.fleets[fleet.FleetID].mode, MODES[fleet.LagrangeStatus], label + ': fleet ' + fleet.FleetID + ' has the mode LagrangeStatus stores')
      assert.equal(read.fleets[fleet.FleetID].point, fleet.OrbitLagrangeID, label + ': fleet ' + fleet.FleetID + ' has the point it is anchored to')
    })
    assert.deepEqual([...new Set(Object.values(read.fleets).map((fleet) => fleet.mode))].sort(), expected.modes, label + ': the modes the fleets have')
    assert.equal(new Set(fleets.map((fleet) => String(fleet.AutoLP))).size, 1, label + ': AutoLP stores one value in every fleet, whatever the mode')
    assert.equal(fleets.filter((fleet) => fleet.OrbitLagrangeID > 0).length, 0, label + ': no fleet of the save is anchored to a Lagrange point')

    const waypoints = await rowsOf(raw, 'select WaypointID, OrbitBodyID, OrbitLagrangeID from FCT_Waypoint where GameID = ? and RaceID = ?', save.gameId, save.raceId)

    assert.equal(Object.keys(read.waypoints).length, waypoints.length, label + ': every waypoint of the race is read')
    waypoints.forEach((waypoint) => assert.deepEqual({ orbit: read.waypoints[waypoint.WaypointID].orbit, point: read.waypoints[waypoint.WaypointID].point }, { orbit: waypoint.OrbitBodyID, point: waypoint.OrbitLagrangeID }, label + ': waypoint ' + waypoint.WaypointID + ' has the body and the point it is carried by'))

    // The eccentric body of the longest year the save holds, so a month of fixed 1,800-second steps stays inside its orbit and the one-orbit horizon does not decide the case.
    const [body] = await rowsOf(raw, 'select SystemBodyID, SystemID, StarID, BodyClass, OrbitalDistance, Bearing, Year, Eccentricity, EccentricityDirection, Xcor, Ycor from FCT_SystemBody where GameID = ? and BodyClass in (1, 5) and Eccentricity > 0.05 and Year > 0 and (FixedBody is null or FixedBody = 0) order by Year desc limit 1', save.gameId)

    assert.ok(body, label + ': the save has an eccentric planet or comet')

    const endpoint = { family: 'body', key: 'body:' + body.SystemBodyID, id: body.SystemBodyID, SystemID: body.SystemID, Xcor: body.Xcor, Ycor: body.Ycor, group: body.BodyClass === 5 ? 'comet' : 'planet' }
    const orbits = await orbit.loadOrbitFacts(database, where, [endpoint])
    const [record] = rp.routePositions([endpoint], { facts: { ...read, orbits }, adapters: rp.ADAPTERS, at: read.clock.gameTime + 30 * 86400 }).records

    // The same arithmetic transcribed here at the app's fixed 1,800-second step, from the save's own orbit fields: a month is 1,440 whole steps and no remainder, so the position is recomputed rather than pinned to what the app gives.
    const AU = 149600000
    const [star] = await rowsOf(raw, 'select Xcor, Ycor from FCT_Star where GameID = ? and StarID = ?', save.gameId, body.StarID)
    const axis = body.OrbitalDistance
    const eccentricity = body.Eccentricity
    const rotation = ((body.EccentricityDirection || 0) * Math.PI) / 180
    const pointOf = (bearing) => {
      const semi = axis * Math.sqrt(1 - eccentricity * eccentricity)
      const theta = ((450 - bearing) * Math.PI) / 180
      const radius = (axis * semi) / Math.sqrt((semi * Math.cos(theta)) ** 2 + (axis * Math.sin(theta)) ** 2)
      const angle = ((bearing - 90) * Math.PI) / 180 + rotation

      return { Xcor: star.Xcor + (axis * eccentricity * Math.cos(rotation) + radius * Math.cos(angle)) * AU, Ycor: star.Ycor + (axis * eccentricity * Math.sin(rotation) + radius * Math.sin(angle)) * AU }
    }
    const stepped = (bearing) => {
      const here = pointOf(bearing)
      const distance = Math.hypot(here.Xcor - star.Xcor, here.Ycor - star.Ycor) / AU
      const mean = Math.sqrt(2 / axis - 1 / axis)
      const current = Math.sqrt(Math.max(0, 2 / distance - 1 / axis))
      const next = bearing - (1800 / (body.Year * 3600)) * (current / mean) * 360

      return next < 0 ? next + 360 : next
    }
    const month = 30 * 86400
    let bearing = body.Bearing

    for (let step = 0; step < Math.floor(month / 1800); step += 1) {
      bearing = stepped(bearing)
    }

    if (month % 1800 > 0) {
      bearing = stepped(bearing)
    }

    const forecast = pointOf(bearing)

    assert.equal(record.basis, 'propagated', label + ': the eccentric body is worked out')
    assert.ok(record.conditions.includes('eccentric-cadence'), label + ': and its estimate is stated')
    assert.ok(Math.hypot(record.position.Xcor - forecast.Xcor, record.position.Ycor - forecast.Ycor) <= 1e-6, label + ': recomputed at 1,800-second steps, not re-pinned')
    assert.notDeepEqual({ ...record.position }, { SystemID: body.SystemID, Xcor: body.Xcor, Ycor: body.Ycor }, label + ': a month on it is not where the save has it')
    raw.close()
  }
})

check('planted-sub-pulse', 'on the planted sub-pulse-motion-on specimen (the fresh 3.3 save with the orbit update in each sub-pulse) the loader reads the update order on, and a fleet that reaches the race\'s capital world within the first step finds it moved by that step, where the save as stored (the update after the increment) has it at its saved coordinates', async (w) => {
  const modules = await w.modules()
  const rp = modules['route-position']
  const orbit = modules['orbit-propagation']
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-sub-pulse-'))
  const specimen = plantedSpecimen('sub-pulse-motion-on', folder)
  const stored = path.join(folder, 'stored.db')
  const where = { GameID: specimen.gameId, RaceID: specimen.raceId }

  // The capital world as the save stores it, and the record of a 5 km flight to it at 1,000 km/s (faster than the world) from the game time.
  const flownTo = async (file) => {
    const raw = new sqlite3.Database(file, sqlite3.OPEN_READONLY)

    try {
      const [body] = await rowsOf(raw, 'select FCT_SystemBody.SystemBodyID, FCT_SystemBody.SystemID, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID where FCT_Population.GameID = ? and FCT_Population.RaceID = ? and FCT_Population.Capital = 1', where.GameID, where.RaceID)
      const database = wrapped(raw)
      const endpoint = { family: 'body', key: `body:${body.SystemBodyID}`, id: body.SystemBodyID, name: 'Capital', SystemID: body.SystemID, Xcor: body.Xcor, Ycor: body.Ycor }
      const read = await rp.loadPositionFacts(database, where)
      const facts = { ...read, orbits: await orbit.loadOrbitFacts(database, where, [endpoint]) }
      const from = { Xcor: body.Xcor, Ycor: body.Ycor + 5 }

      return { body, clock: read.clock, record: rp.positionRecord(endpoint, { facts, adapters: rp.ADAPTERS, at: read.clock.gameTime, from, speed: 1000 }), stepOn: rp.positionRecord(endpoint, { facts, adapters: rp.ADAPTERS, at: read.clock.gameTime + orbit.STEP_SECONDS }) }
    } finally {
      await new Promise((resolve) => raw.close(resolve))
    }
  }

  try {
    fs.copyFileSync(path.join(root, specimen.file), stored)

    const on = await flownTo(specimen.copy)
    const off = await flownTo(stored)
    const distance = (record, place) => Math.hypot(record.position.Xcor - place.Xcor, record.position.Ycor - place.Ycor)

    assert.equal(on.clock.orbitalMovementInSubPulse, true, 'the specimen reads the update order on')
    assert.equal(off.clock.orbitalMovementInSubPulse, false, 'the save as stored reads it off')
    assert.ok(off.record.position && distance(off.record, off.body) <= 1e-3, 'with the update after the increment the fleet finds the world at its saved coordinates')
    assert.ok(on.record.position && distance(on.record, on.body) > 1000, 'with the update in each sub-pulse the world has moved by the first step')
    assert.ok(on.stepOn.position && distance(on.record, on.stepOn.position) <= 1e-3, 'to where the world is one step after the game time')
  } finally {
    [specimen.copy, stored].filter((file) => fs.existsSync(file)).forEach((file) => fs.unlinkSync(file))
    fs.rmdirSync(folder)
  }
})

// ---- A save of every kind of body, read by the real loaders -----------------------------------------------------------
const OWNER_COLUMNS = ['SystemBodyID', 'GameID', 'SystemID', 'StarID', 'BodyClass', 'TrojanAsteroid', 'OrbitalDistance', 'Bearing', 'Year', 'Eccentricity', 'EccentricityDirection', 'ParentBodyID', 'ParentBodyType', 'FixedBody', 'FixedBodyParentID', 'Xcor', 'Ycor']

// Each body as the save stores it. 1 a planet, 2 its moon, 3 its trojan, 4 an independent asteroid, 5 a comet, 6 an eccentric independent asteroid, 7 the trojan and 8 the moon of the asteroid, 9 a trojan held fixed with no fixed parent, 10 the body of a deep-space population created at the gas giant 12 (class 3, fixed, its fixed parent the gas giant), 11 an asteroid with no trojan angle stored, 13 a deep-space location (fixed, no parent), 14 a fixed body whose fixed parent is the independent asteroid, 15 a trojan whose fixed parent is the planet, 16 a deep-space population at a gas giant that no place stands on and 17 a trojan of an asteroid that no place stands on (their parents are read only by following them).
const OWNERS = [
  { id: 1, name: 'planet', row: { BodyClass: 1, OrbitalDistance: 1, Bearing: 90, Year: 8760, Eccentricity: 0.1 } },
  { id: 2, name: 'moon of a planet', row: { BodyClass: 2, OrbitalDistance: 0.002, Bearing: 10, Year: 100, ParentBodyID: 1, ParentBodyType: 1 } },
  { id: 3, name: 'trojan of a planet', row: { BodyClass: 3, TrojanAsteroid: 60, OrbitalDistance: 1, Bearing: 150, Year: 8760, ParentBodyID: 1, ParentBodyType: 1 } },
  { id: 4, name: 'independent asteroid', row: { BodyClass: 3, OrbitalDistance: 2.5, Bearing: 10, Year: 30000 } },
  { id: 5, name: 'comet', row: { BodyClass: 5, OrbitalDistance: 5, Bearing: 90, Year: 100000, Eccentricity: 0.5 } },
  { id: 6, name: 'eccentric independent asteroid', row: { BodyClass: 3, OrbitalDistance: 3, Bearing: 30, Year: 40000, Eccentricity: 0.3 } },
  { id: 7, name: 'trojan of an asteroid', row: { BodyClass: 3, TrojanAsteroid: 60, OrbitalDistance: 2.5, Bearing: 70, Year: 30000, ParentBodyID: 4, ParentBodyType: 3 } },
  { id: 8, name: 'moon of an asteroid', row: { BodyClass: 2, OrbitalDistance: 0.001, Bearing: 50, Year: 50, ParentBodyID: 4, ParentBodyType: 3 } },
  { id: 9, name: 'trojan held fixed', row: { BodyClass: 3, TrojanAsteroid: 60, OrbitalDistance: 1, Bearing: 150, Year: 8760, ParentBodyID: 1, ParentBodyType: 1, FixedBody: 1 } },
  { id: 10, name: 'deep-space population at a gas giant', row: { BodyClass: 3, OrbitalDistance: 4, Bearing: 200, Year: 1, ParentBodyType: 0, FixedBody: 1, FixedBodyParentID: 12 } },
  { id: 11, name: 'asteroid with no trojan angle stored', row: { BodyClass: 3, TrojanAsteroid: null, OrbitalDistance: 2.5, Bearing: 10, Year: 30000 } },
  { id: 12, name: 'gas giant', row: { BodyClass: 1, OrbitalDistance: 4, Bearing: 200, Year: 30000 } },
  { id: 13, name: 'deep-space location', row: { BodyClass: 3, OrbitalDistance: 6, Bearing: 300, Year: 1, FixedBody: 1 } },
  { id: 14, name: 'fixed body of an independent asteroid', row: { BodyClass: 3, OrbitalDistance: 2.5, Bearing: 10, Year: 1, FixedBody: 1, FixedBodyParentID: 4 } },
  { id: 15, name: 'trojan whose fixed parent is the planet', row: { BodyClass: 3, TrojanAsteroid: 60, OrbitalDistance: 1, Bearing: 90, Year: 8760, ParentBodyID: 1, ParentBodyType: 1, FixedBody: 1, FixedBodyParentID: 1 } },
  { id: 16, name: 'deep-space population at a gas giant that is no place', row: { BodyClass: 3, OrbitalDistance: 7, Bearing: 20, Year: 1, FixedBody: 1, FixedBodyParentID: 19 } },
  { id: 17, name: 'trojan of an asteroid that is no place', row: { BodyClass: 3, TrojanAsteroid: 60, OrbitalDistance: 3.5, Bearing: 80, Year: 35000, ParentBodyID: 18, ParentBodyType: 3 } },
]

// Bodies that are only the parent of another: the body a trojan orbits (18) and the gas giant of a deep-space population (19). A read that does not follow a parent never meets one, because no place stands on it.
const PARENT_ONLY = [
  { id: 18, name: 'asteroid that is a parent only', row: { BodyClass: 3, OrbitalDistance: 3.5, Bearing: 20, Year: 35000 } },
  { id: 19, name: 'gas giant that is a parent only', row: { BodyClass: 1, OrbitalDistance: 7, Bearing: 20, Year: 40000 } },
]

const PICKER_GROUPS = { 1: 'planet', 2: 'moon', 3: 'asteroid', 5: 'comet' }

// The classes of body the game's coordinate update of a Lagrange point sets a position for: a planet (1) and a moon (2), the only owners it moves a point for. A point is made only for those in the matrix; a point on any other owner (a trojan, an independent asteroid, a comet, a fixed body) is malformed data, checked apart with its own expectation.
const LAGRANGE_OWNER_CLASSES = [1, 2]

const POINT_OWNERS = OWNERS.filter((owner) => LAGRANGE_OWNER_CLASSES.includes(owner.row.BodyClass))

const MALFORMED_POINT_OWNERS = OWNERS.filter((owner) => !LAGRANGE_OWNER_CLASSES.includes(owner.row.BodyClass))

// The bodies a deep-space population or location is: class 3 bodies the game creates fixed, and the destination type 15 of a move order reaches.
const FIXED_OWNERS = OWNERS.filter((owner) => owner.row.FixedBody)

const AU_KM = 149600000

// The saved row of a body, with the defaults a save stores and the position of the orbit it is on; a fixed body with a fixed parent has the parent's.
const ownerRows = () => {
  const rows = {}

  ;[...OWNERS, ...PARENT_ONLY].forEach((owner) => {
    const row = { SystemBodyID: owner.id, GameID: 1, SystemID: 1, StarID: 1, TrojanAsteroid: 0, Eccentricity: 0, EccentricityDirection: 0, ParentBodyID: 0, ParentBodyType: 0, FixedBody: 0, FixedBodyParentID: 0, ...owner.row }

    // An eccentric orbit is saved at its far point on the bearing 90, where the rebuilt position equals the saved one.
    const reach = row.OrbitalDistance * AU_KM * (row.Eccentricity > 0 && row.Bearing === 90 ? 1 + row.Eccentricity : 1)

    row.Xcor = reach * Math.cos(((row.Bearing - 90) * Math.PI) / 180)
    row.Ycor = reach * Math.sin(((row.Bearing - 90) * Math.PI) / 180)
    rows[owner.id] = row
  })
  Object.values(rows).filter((row) => row.FixedBody > 0 && row.FixedBodyParentID > 0).forEach((row) => {
    row.Xcor = rows[row.FixedBodyParentID].Xcor
    row.Ycor = rows[row.FixedBodyParentID].Ycor
  })

  return rows
}

const OWNER_ROWS = ownerRows()

// A database of the loaders' tables with those bodies, a colony, a waypoint and a fleet on each and a Lagrange point on each of `pointOwners`, the motion switches given (null stores none).
const ownerDatabase = (switches, pointOwners = POINT_OWNERS) => {
  const sql = (value) => (value === null || value === undefined ? 'null' : value)
  const bodyRow = (owner) => `insert into FCT_SystemBody (${OWNER_COLUMNS.join(', ')}) values (${OWNER_COLUMNS.map((name) => sql(OWNER_ROWS[owner.id][name])).join(', ')});`

  return databaseOf(`
    ${RIDER_TABLES}
    create table FCT_Game (GameID, GameTime, LastGrowthTime, OrbitalMotion, OrbitalMotionAst, OrbitalMovementInSubPulse, SubPulseLength);
    create table FCT_Fleet (FleetID, GameID, RaceID, LastMoveTime, OrbitBodyID, Xcor, Ycor, AnchorFleetID, SystemID, OrbitLagrangeID, LagrangeStatus);
    create table FCT_MoveOrders (FleetID, GameID);
    create table FCT_SystemBody (${OWNER_COLUMNS.join(', ')});
    create table FCT_Star (StarID, GameID, ComponentNumber, Xcor, Ycor);
    create table FCT_LagrangePoint (LagrangePointID, GameID, SystemID, PlanetID, Distance, Bearing, Xcor, Ycor);
    create table FCT_Population (PopulationID, GameID, SystemBodyID);
    create table FCT_RaceSysSurvey (GameID, RaceID, SystemID);
    create table FCT_Waypoint (WaypointID, GameID, RaceID, OrbitBodyID, OrbitLagrangeID, SystemID, Xcor, Ycor);
  `, `
    insert into FCT_Game values (1, 1000000, 900000, ${sql(switches[0])}, ${sql(switches[1])}, 1, 7200);
    insert into FCT_Star values (1, 1, 1, 0, 0);
    insert into FCT_RaceSysSurvey values (1, 2, 1);
    ${[...OWNERS, ...PARENT_ONLY].map(bodyRow).join('\n    ')}
    ${OWNERS.map((owner) => `insert into FCT_Population values (${70 + owner.id}, 1, ${owner.id}); insert into FCT_Waypoint values (${100 + owner.id}, 1, 2, ${owner.id}, 0, 1, 0, 0); insert into FCT_Fleet values (${300 + owner.id}, 1, 2, 950000, ${owner.id}, ${OWNER_ROWS[owner.id].Xcor}, ${OWNER_ROWS[owner.id].Ycor}, 0, 1, 0, 0);`).join('\n    ')}
    ${pointOwners.map((owner) => `insert into FCT_LagrangePoint values (${90 + owner.id}, 1, 1, ${owner.id}, 0.1, 30, 1, 1);`).join('\n    ')}
    insert into FCT_Waypoint values (201, 1, 2, 0, 0, 1, 0, 0), (202, 1, 2, 99, 0, 1, 0, 0);
  `)
}

// ---- The oracle: the game's own position update, transcribed ---------------------------------------------------------
// Whether a body's saved position goes stale in one orbital update of the game, as the game orders the work, and the saved columns that answer reads. Nothing is updated with the planet and moon switch off. With it on, in this order: the primary list (planets, comets and asteroids that are no trojan, none of them a fixed body) turns each body on its own orbit, whatever the asteroid switch stored says, which gates nothing; every moon turns; every trojan takes its parent's bearing; every Lagrange point takes its planet's; every fixed body that has a fixed parent takes the parent's position; and the fleets and waypoints tied to a body take the body's. The game sets the fixed flag only on a class 3 body (the only writer is the creation of a deep-space population or location), so that flag is read for class 3 only.
const gameUpdate = (rows, id, planets) => {
  const moved = (target) => {
    const row = rows[target]
    const bodyClass = row.BodyClass
    const fixed = row.FixedBody > 0

    if (fixed && row.FixedBodyParentID > 0) {
      return moved(row.FixedBodyParentID)
    } else if (bodyClass === 2) {
      return true
    } else if (bodyClass === 3 && row.TrojanAsteroid === null) {
      return null
    } else if (bodyClass === 3 && row.TrojanAsteroid !== 0) {
      return moved(row.ParentBodyID)
    } else if (bodyClass === 1 || bodyClass === 5) {
      return !fixed
    }

    return bodyClass === 3 && !fixed
  }
  const outcomes = new Set()

  ;(planets === null ? [0, 1] : [planets]).forEach((planetSwitch) => {
    outcomes.add(planetSwitch === 0 ? false : moved(id))
  })

  return outcomes.size === 1 ? [...outcomes][0] : null
}

// What the update does to a Lagrange point: the coordinate update sets a position only for a planet or a moon, so a point owned by anything else is never moved, whatever the switches say, and reads nothing of its owner but the class.
const pointUpdate = (rows, id, planets) => (LAGRANGE_OWNER_CLASSES.includes(rows[id].BodyClass) ? gameUpdate(rows, id, planets) : false)

check('loader-motion-matrix', 'whether a place moves with the bodies follows the game\'s own position update for every place that derives a motion group from saved fields (a body, an order\'s destination of type 2 or, on a fixed body, type 15, a colony, a Lagrange point of a planet or a moon, a waypoint, a fleet orbiting a body) on every kind of body (planet, moon, comet, trojan, independent asteroid, a deep-space population at a gas giant, a deep-space location, fixed bodies of other parents), read by the real loaders from stored orbital fields, with each switch read on, read off or never read, against an oracle that transcribes the update', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const orbit = m['orbit-propagation']
  const at = { SystemID: 1, Xcor: 1, Ycor: 1 }
  const SWITCHES = [1, 0, null]
  let cells = 0

  for (const planets of SWITCHES) {
    for (const rocks of SWITCHES) {
      const database = await ownerDatabase([planets, rocks])
      const places = [
        ...OWNERS.flatMap((owner) => [
          { label: owner.name + ', picked', owner, endpoint: { family: 'body', key: 'body:' + owner.id, id: owner.id, ...at, group: PICKER_GROUPS[owner.row.BodyClass] } },
          { label: owner.name + ', an order\'s destination', owner, endpoint: rp.orderEndpoint({ DestinationType: 2, DestinationID: owner.id, SystemID: 1, X: 1, Y: 1 }) },
          { label: 'a colony on the ' + owner.name, owner, endpoint: rp.orderEndpoint({ PopulationID: 70 + owner.id, SystemID: 1, X: 1, Y: 1 }) },
          { label: 'a waypoint on the ' + owner.name, owner, endpoint: rp.orderEndpoint({ DestinationType: 5, DestinationID: 100 + owner.id, SystemID: 1, X: 1, Y: 1 }) },
          { label: 'a fleet orbiting the ' + owner.name, owner, endpoint: { family: 'fleet', key: 'fleet:' + (300 + owner.id), id: 300 + owner.id, ...at } },
        ]),
        ...FIXED_OWNERS.map((owner) => ({ label: 'a type 15 order on the ' + owner.name, owner, endpoint: rp.orderEndpoint({ DestinationType: 15, DestinationID: owner.id, SystemID: 1, X: 1, Y: 1 }) })),
        ...POINT_OWNERS.map((owner) => ({ label: 'a Lagrange point of the ' + owner.name, owner, point: true, endpoint: rp.orderEndpoint({ DestinationType: 12, DestinationID: 90 + owner.id, SystemID: 1, X: 1, Y: 1 }) })),
      ]
      const read = await rp.loadPositionFacts(database, { GameID: 1, RaceID: 2 })
      const orbits = await orbit.loadOrbitFacts(database, { GameID: 1, RaceID: 2 }, places.map((place) => place.endpoint))
      const facts = { ...read, orbits }

      assert.deepEqual({ orbitalMotion: read.clock.orbitalMotion }, { orbitalMotion: storedSwitch(planets) }, 'the loader read the switch the save stores')
      assert.ok(!('orbitalMotionAst' in read.clock), 'and not the asteroid switch it also stores')
      OWNERS.forEach((owner) => {
        const update = gameUpdate(OWNER_ROWS, owner.id, 1)
        const group = update === null ? 'unknown' : update ? 'moving' : 'static'

        assert.equal(read.waypoints[100 + owner.id].group, group, 'the body of a waypoint on the ' + owner.name + ': the position read makes out its motion group as the update moves it, and not at all where a field it rests on was not read')
      })
      places.forEach((place) => {
        const [record] = rp.routePositions([place.endpoint], { facts }).records
        const expected = (place.point ? pointUpdate : gameUpdate)(OWNER_ROWS, place.owner.id, planets)
        const label = place.label + ', planets ' + planets + ', asteroids ' + rocks + ' stored'

        cells += 1
        assert.equal(record.moves, expected, label + ': moves ' + expected)
        assert.equal(record.supported, true, label + ': the contract supports the place')
        assert.equal(record.conditions.includes('motion-switch'), expected === null && planets === null, label + ': names an unread switch')
        assert.equal(record.conditions.includes('motion-classification'), expected === null && planets === 1, label + ': names unread classification')
      })

      const none = rp.routePositions([rp.orderEndpoint({ DestinationType: 5, DestinationID: 201, SystemID: 1, X: 1, Y: 1 })], { facts }).records[0]
      const missing = rp.routePositions([rp.orderEndpoint({ DestinationType: 5, DestinationID: 202, SystemID: 1, X: 1, Y: 1 })], { facts }).records[0]

      assert.equal(none.moves, false, 'a waypoint on no body stays')
      assert.equal(missing.moves, planets === 0 ? false : null, 'an unread owner classification cannot assert motion')
      database.close()
    }
  }

  assert.equal(cells, SWITCHES.length * SWITCHES.length * (OWNERS.length * 5 + FIXED_OWNERS.length + POINT_OWNERS.length))

  // The motion group is the same wherever it is read: the position read's group of a waypoint and of a fleet and the orbit read's group of the body agree for every body, and are the group the update gives it.
  const database = await ownerDatabase([1, 0])
  const read = await rp.loadPositionFacts(database, { GameID: 1, RaceID: 2 })
  const orbits = await orbit.loadOrbitFacts(database, { GameID: 1, RaceID: 2 }, OWNERS.map((owner) => ({ family: 'body', id: owner.id })))

  OWNERS.forEach((owner) => {
    const value = gameUpdate(OWNER_ROWS, owner.id, 1)
    const groupOfUpdate = value === null ? 'unknown' : value ? 'moving' : 'static'

    assert.equal(read.waypoints[100 + owner.id].group, groupOfUpdate, owner.name + ': the position read groups the owner of a waypoint as the update moves it')
    assert.equal(read.fleets[300 + owner.id].group, groupOfUpdate, owner.name + ': and the body a fleet orbits')
    assert.equal(orbit.groupOf(orbits, { family: 'body', id: owner.id }), groupOfUpdate, owner.name + ': and so does the orbit read')
  })
  database.close()
})

check('fixed-body-order', 'a type 15 order (a deep space population, reached as the fixed class 3 body it stands on) is a body the contract knows and supports, and read by the real loaders a fixed body with no parent is supported and stays where it is saved on either basis, stating nothing, for every pair of switches, while one with a fixed parent moves as the update moves it and is held at its saved position with the reason it is not propagated', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const orbit = m['orbit-propagation']
  const order = (id, type = 15) => ({ DestinationType: type, DestinationID: id, PopulationID: 0, SystemID: 1, X: 1, Y: 1 })
  const SWITCHES = [1, 0, null]
  let cells = 0

  assert.ok(!rp.FAMILY_NAMES.includes('deep-space-population'), 'no family is kept for a deep space population: an order that reaches one names its body')
  ;[1, 2, 4, 5, 6, 7, 8, 10, 12, 14, 15].forEach((type) => assert.ok(rp.FAMILY_NAMES.includes(rp.orderEndpoint(order(9, type)).family), 'destination type ' + type + ': the family of an order is one the contract knows'))
  assert.equal(rp.orderEndpoint(order(9)).family, 'body')
  assert.equal(rp.orderEndpoint(order(9)).key, rp.orderEndpoint(order(9, 2)).key, 'a deep space population and a body are one place to the pages')

  for (const planets of SWITCHES) {
    for (const rocks of SWITCHES) {
      const database = await ownerDatabase([planets, rocks])
      const endpoints = FIXED_OWNERS.map((owner) => rp.orderEndpoint(order(owner.id)))
      const read = await rp.loadPositionFacts(database, { GameID: 1, RaceID: 2 })
      const orbits = await orbit.loadOrbitFacts(database, { GameID: 1, RaceID: 2 }, endpoints)
      const facts = { ...read, orbits }

      FIXED_OWNERS.forEach((owner, index) => {
        const expected = gameUpdate(OWNER_ROWS, owner.id, planets)

        ;[['saved positions', rp.NO_ADAPTERS], ['propagation offered', rp.ADAPTERS]].forEach(([basis, adapters]) => {
          const positions = rp.routePositions([endpoints[index]], { facts, adapters })
          const [record] = positions.records
          const label = 'type 15 order on the ' + owner.name + ', ' + basis + ', planets ' + planets + ', asteroids ' + rocks

          cells += 1
          assert.equal(record.supported, true, label + ': supported')
          assert.equal(record.moves, expected, label + ': moves ' + expected)
          assert.equal(record.basis, 'static', label + ': stands on the saved position, as the app has no orbit for a fixed body')
          assert.equal(record.conditions.includes('motion-switch'), expected === null, label + ': names the switch only when it is unknown')
          assert.equal(record.conditions.includes('orbit-family'), basis === 'propagation offered' && expected !== false, label + ': is refused for its family only when it moves or may')

          if (expected === false) {
            assert.deepEqual(record.conditions, [], label + ': a body that stays states nothing')
            assert.equal(record.assumption, 'fixed', label + ': and is held as fixed')
            assert.deepEqual([positions.caveat, positions.moving, positions.mode, [...positions.unsupported]], [false, 0, 'static', []], label + ': and its summary carries no caveat')
          }
        })
      })
      database.close()
    }
  }
  assert.equal(cells, SWITCHES.length * SWITCHES.length * FIXED_OWNERS.length * 2)

  const location = FIXED_OWNERS.find((owner) => owner.row.FixedBodyParentID === undefined && !owner.row.TrojanAsteroid)

  SWITCHES.forEach((planets) => assert.equal(gameUpdate(OWNER_ROWS, location.id, planets), false, 'the oracle: a fixed body with no parent never moves, whatever the switch says'))
})

check('lagrange-owner-class', 'a Lagrange point whose owner is neither a planet nor a moon (a trojan, an independent asteroid, a comet, a fixed body) is never moved by the game\'s coordinate update, so read by the real loaders it stays where it is saved for every pair of switches, whatever its owner\'s other fields say', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const orbit = m['orbit-propagation']
  const SWITCHES = [1, 0, null]
  let cells = 0

  assert.ok(MALFORMED_POINT_OWNERS.length > 0 && MALFORMED_POINT_OWNERS.every((owner) => !POINT_OWNERS.includes(owner)), 'the owners that are neither a planet nor a moon are the ones the matrix leaves out')
  for (const planets of SWITCHES) {
    for (const rocks of SWITCHES) {
      const database = await ownerDatabase([planets, rocks], MALFORMED_POINT_OWNERS)
      const points = MALFORMED_POINT_OWNERS.map((owner) => ({ owner, endpoint: rp.orderEndpoint({ DestinationType: 12, DestinationID: 90 + owner.id, SystemID: 1, X: 1, Y: 1 }) }))
      const read = await rp.loadPositionFacts(database, { GameID: 1, RaceID: 2 })
      const orbits = await orbit.loadOrbitFacts(database, { GameID: 1, RaceID: 2 }, points.map((point) => point.endpoint))

      points.forEach(({ owner, endpoint }) => {
        const facts = { ...read, orbits }
        const [record] = rp.routePositions([endpoint], { facts }).records
        const [offered] = rp.routePositions([endpoint], { facts, adapters: rp.ADAPTERS }).records
        const expected = pointUpdate(OWNER_ROWS, owner.id, planets)
        const label = 'a Lagrange point of the ' + owner.name + ', planets ' + planets + ', asteroids ' + rocks + ' stored'
        const saved = { SystemID: endpoint.SystemID, Xcor: endpoint.Xcor, Ycor: endpoint.Ycor }

        cells += 1
        assert.equal(record.moves, expected, label + ': moves ' + expected)
        assert.equal(record.conditions.includes('motion-switch'), expected === null && planets === null, label + ': names an unread switch')
        assert.equal(record.conditions.includes('motion-classification'), expected === null && planets === 1, label + ': names unread classification')
        ;[[record, 'on saved positions'], [offered, 'with propagation offered']].forEach(([one, basis]) => {
          assert.equal(one.supported, true, label + ', ' + basis + ': supported')
          assert.equal(one.basis, 'static', label + ', ' + basis + ': stands on the saved position')
          assert.deepEqual(one.position, saved, label + ', ' + basis + ': at the saved coordinates')
          assert.equal(one.moves, expected, label + ', ' + basis + ': moves ' + expected)

          if (expected === false) {
            assert.deepEqual(one.conditions, [], label + ', ' + basis + ': a point that stays states nothing')
            assert.equal(one.assumption, 'fixed', label + ', ' + basis + ': and is held as fixed')
          }
        })
        const adapted = rp.ADAPTERS['lagrange-point'](endpoint, { facts, at: read.clock.gameTime + orbit.STEP_SECONDS })

        if (planets === null) {
          assert.deepEqual(adapted.reasons, ['motion-switch'], label + ': an unread point or update switch is explicitly refused')
        } else {
          assert.ok(adapted.position, label + ': a readable static point has a resolved position')
          assert.deepEqual(asJson(adapted.position), { SystemID: endpoint.SystemID, Xcor: orbits.points[endpoint.id].xcor, Ycor: orbits.points[endpoint.id].ycor }, label + ': a static point uses its own readable saved coordinates, not its owner orbit')
        }
      })
      database.close()
    }
  }
  assert.equal(cells, SWITCHES.length * SWITCHES.length * MALFORMED_POINT_OWNERS.length)
})

check('fixed-proxy-results', 'a deep-space population at a gas giant and a fixed body of an independent asteroid (fixed class 3 bodies that take their parent\'s position, whatever the asteroid switch the save stores says), their colonies, waypoints on them and fleets orbiting them move with the one planet switch: with it on a saved distance to each is an estimate, the body and the colony are refused for the family they are with their reason, and a Route Finder plan from each to a propagated comet is mixed; a deep-space location, with no parent, stays where it is saved and states nothing', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const orbit = m['orbit-propagation']
  const plan = m['route-plan']
  const page = await w.routes()
  const graph = m['jump-graph']
  const searchOptions = { order: 'jumps' }

  for (const switches of [[1, 0], [1, 1], [1, null], [0, 1], [null, 0]]) {
    const database = await ownerDatabase(switches)
    const read = await rp.loadPositionFacts(database, { GameID: 1, RaceID: 2 })
    const stopsOf = (id) => {
      const row = OWNER_ROWS[id]
      const near = { SystemID: 1, Xcor: row.Xcor, Ycor: row.Ycor }

      return { body: { ...near, kind: 'body', key: 'body:' + id, name: 'Body ' + id, group: 'asteroid' }, colony: { ...near, kind: 'colony', key: 'colony:' + (70 + id), name: 'Colony ' + id }, waypoint: { ...near, kind: 'waypoint', key: 'waypoint:' + (100 + id), name: 'Waypoint ' + id }, fleet: { ...near, kind: 'fleet', key: 'fleet:' + (300 + id), name: 'Fleet ' + id } }
    }
    const comet = { SystemID: 1, Xcor: OWNER_ROWS[5].Xcor, Ycor: OWNER_ROWS[5].Ycor, kind: 'body', key: 'body:5', name: 'Comet', group: 'comet' }
    const centre = { kind: 'system', key: 'system:1', name: 'Centre', SystemID: 1, Xcor: 0, Ycor: 0 }
    const orbits = await orbit.loadOrbitFacts(database, { GameID: 1, RaceID: 2 }, [...[10, 13, 14, 5].flatMap((id) => Object.values(stopsOf(id)).filter((stop) => ['body', 'colony'].includes(stop.kind)).map(rp.placeEndpoint))])
    const facts = { ...read, orbits }
    const make = (stop) => {
      const stops = [stop, comet]
      const found = graph.searchRoutes([], [stops[0]], searchOptions)

      return instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: read, orbitFacts: orbits, plannedStops: stops, stopKeys: stops.map((one) => one.key), placeByKey: Object.fromEntries(stops.map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => 'System ' + id, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: [], lagrangePoints: [], cycle: false, searchOptions, speedResult: { ...SPEED, value: 1500 }, origin: stops[0], routes: found, openRoutes: found, avoidDetails: {}, systems: [{ SystemID: 1, Name: 'One' }] } })
    }
    const planetsOn = switches[0] === 1
    const exact = (id) => gameUpdate(OWNER_ROWS, id, switches[0])

    for (const [id, name] of [[10, 'a deep-space population at a gas giant'], [13, 'a deep-space location'], [14, 'a fixed body of an independent asteroid']]) {
      Object.values(stopsOf(id)).forEach((stop) => {
        const label = name + ', ' + stop.kind + ', switches ' + switches
        const [record] = rp.routePositions([rp.placeEndpoint(stop)], { facts, adapters: rp.ADAPTERS }).records
        const km = plan.planResults(plan.planRoute([centre, stop], { cycle: false, jumpPoints: [], facts })).km

        assert.equal(record.moves, exact(id), label + ': moves ' + exact(id))
        assert.equal(km.status, exact(id) === false ? 'confirmed' : 'estimated', label + ': a saved distance to it is ' + (exact(id) === false ? 'confirmed' : 'an estimate'))
        if (planetsOn) {
          const vm = make(stop)

          const own = recordOf(vm.plan.positions, stop.key)

          assert.equal(own.moves, exact(id), label + ': the plan states whether it moves')
          assert.equal(own.basis, 'static', label + ': and stands on the saved position')
          assert.equal(own.conditions.includes('orbit-family'), exact(id) === true && ['body', 'colony'].includes(stop.kind), label + ': the body and the colony of the one that moves are refused for the family they are in, never taken for stationary')
          assert.equal(recordOf(vm.plan.positions, 'body:5').basis, 'propagated', label + ': the comet is worked out')
          assert.equal(vm.plan.positions.mode, exact(id) ? 'mixed' : 'propagated', label + ': a plan from it to the comet reads ' + (exact(id) ? 'mixed' : 'propagated'))
        }
      })
    }
    database.close()
  }
})

check('waypoint-owner-results', 'a waypoint on a trojan of a moving planet and one on an independent asteroid or its trojan are each an estimate with the asteroid switch the save stores off, as the waypoint on the planet is, and a Route Finder plan from it to a planet worked out is stated mixed, while a waypoint on no body stays where it is saved and states nothing', async (w) => {
  const m = await w.modules()
  const rp = m['route-position']
  const orbit = m['orbit-propagation']
  const plan = m['route-plan']
  const page = await w.routes()
  const graph = m['jump-graph']
  const database = await ownerDatabase([1, 0])
  const read = await rp.loadPositionFacts(database, { GameID: 1, RaceID: 2 })
  const waypointStop = (id) => stop('waypoint', id, { Xcor: id * 1000, Ycor: 0 })
  const orbits = await orbit.loadOrbitFacts(database, { GameID: 1, RaceID: 2 }, [1, 5].map((id) => ({ family: 'body', id })))
  const bodyStop = (id) => stop('body', id, { Xcor: orbits.bodies[id].xcor, Ycor: orbits.bodies[id].ycor, group: PICKER_GROUPS[OWNERS[id - 1].row.BodyClass] })
  const facts = { ...read, orbits }
  const km = (stops) => plan.planResults(plan.planRoute(stops, { cycle: false, jumpPoints: LINKS, facts })).km

  // The distance between two places that stay where they are saved is confirmed; one end that moves makes it an estimate. The asteroid switch the save stores (0 here) gates nothing.
  assert.equal(km([waypointStop(201), waypointStop(104)]).status, 'estimated', 'a waypoint on an independent asteroid moves with the one switch, the asteroid switch the save stores gating nothing')
  assert.equal(km([waypointStop(201), waypointStop(103)]).status, 'estimated', 'a waypoint on a trojan moves with its planet')
  assert.equal(km([waypointStop(201), waypointStop(101)]).status, 'estimated', 'as the waypoint on the planet does')
  assert.equal(km([waypointStop(201), waypointStop(107)]).status, 'estimated', 'a waypoint on the trojan of an independent asteroid moves with it')
  assert.equal(km([waypointStop(201), waypointStop(109)]).status, 'estimated', 'a trojan held fixed is still moved with its parent, as the update does not leave it out')
  assert.equal(km([waypointStop(201), waypointStop(202)]).status, 'estimated', 'a waypoint on a body the read does not hold is not said to stay')

  const searchOptions = { order: 'jumps' }
  const make = (waypointId) => {
    const stops = [bodyStop(1), waypointStop(waypointId), bodyStop(5)]
    const found = graph.searchRoutes([], [stops[0]], searchOptions)

    return instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: read, orbitFacts: orbits, plannedStops: stops, stopKeys: stops.map((one) => one.key), placeByKey: Object.fromEntries(stops.map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => 'System ' + id, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: [], lagrangePoints: [], cycle: false, searchOptions, speedResult: { ...SPEED, value: 1500 }, origin: stops[0], routes: found, openRoutes: found, avoidDetails: {}, systems: [{ SystemID: 1, Name: 'One' }] } })
  }

  // A plan from the planet, by a waypoint, to a comet worked out on its own: a waypoint that moves is a saved position beside it, so the plan is mixed; one that stays adds nothing to the mode.
  ;[[101, 'mixed', 'a waypoint on the planet'], [103, 'mixed', 'a waypoint on the trojan of the planet'], [104, 'mixed', 'a waypoint on an independent asteroid'], [109, 'mixed', 'a waypoint on a trojan held fixed'], [201, 'propagated', 'a waypoint on no body']].forEach(([id, mode, name]) => {
    const vm = make(id)

    assert.equal(recordOf(vm.plan.positions, 'body:5').basis, 'propagated', name + ': the comet is worked out')
    assert.equal(vm.plan.positions.mode, mode, name + ': the plan reads ' + mode + ' with the asteroid switch the save stores off')
  })
  database.close()
})

// ---- The mixin, the strip and the pages ---------------------------------------------------------------------------------
const loadErrorsOf = (state) => new Proxy({}, { get: (_target, key) => (key === 'positionFacts' ? state : null), has: () => true })

const PAGES = [['routes', 'pages/routes'], ['transport', 'pages/information'], ['hauling', 'pages/hauling']]

check('optional-read', 'each page tracks the position read under the key it labels it with, holds nothing back while it loads or fails, and reads again for another race', async (w) => {
  const database = await databaseOf(SCHEMA, ROWS)

  for (const [name] of PAGES) {
    const page = await w[name]()
    const make = (state, extra = {}) => instantiate(page, { $store: STORE, database, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(state), ...extra } })
    const reads = instantiate(page, { $store: STORE, database, GameID: 1, RaceID: 2, data: { loadErrors: {} } })

    assert.ok(Object.hasOwn(reads.inputLabels, 'positionFacts'), `${name}: registered read key`)
    await reads.runAsync('positionFacts')
    assert.equal(reads.loadErrors.positionFacts, null, `${name}: tracked under its label`)
    assert.equal(reads.positionFacts.clock.gameTime, GAME_TIME)
    assert.deepEqual(Object.keys(reads.positionFacts.fleets).map(Number).sort((a, b) => a - b), [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], `${name}: the race's fleets`)
    assert.deepEqual(Object.keys(reads.positionFacts.waypoints).map(Number).sort((a, b) => a - b), [31, 32, 33, 34, 35, 38, 39], `${name}: the race's waypoints`)
    assert.equal(reads.positionRead, reads.positionFacts, `${name}: the facts once the read succeeded`)

    const elsewhere = instantiate(page, { $store: STORE, database, GameID: 1, RaceID: 3, data: { loadErrors: {} } })

    await elsewhere.runAsync('positionFacts')
    assert.deepEqual(Object.keys(elsewhere.positionFacts.fleets), ['20'], `${name}: another race reads again`)

    for (const state of [undefined, 'the read failed']) {
      const waiting = make(state, { positionFacts: reads.positionFacts })

      assert.equal(waiting.positionRead, null, `${name} ${state}: a read that is not in gives no facts`)
      assert.equal(waiting.positionState.loading, state === undefined)
      assert.equal(waiting.positionState.failed.length > 0, state !== undefined)
      assert.deepEqual(waiting.failedInputs, [], `${name} ${state}: the read holds the page back from nothing`)
      assert.equal(waiting.inputsLoaded, true)
    }

    assert.equal(make(null, { positionFacts: reads.positionFacts }).positionState.loading, false)
  }

  database.close()
})

const elementsOf = (rootNode) => {
  const found = []
  const walk = (node) => {
    found.push(node)
    node.children.filter((child) => child.type === 1).forEach(walk)
    ;(node.ifConditions || []).slice(1).forEach(({ block }) => walk(block))
    Object.values(node.scopedSlots || {}).forEach(walk)
  }

  walk(rootNode)

  return found
}

const attrOf = (node, name) => {
  const found = node.attrsList.find((attr) => attr.name === name || attr.name === `:${name}`)

  return found ? found.value : undefined
}

const templateOf = (source, filename) => {
  const parsed = compiler.parse({ source, filename })

  return compiler.compileTemplate({ source: (parsed.descriptor || parsed).template.content, filename, id: filename }).ast
}

const classTokens = (node) => (node.staticClass || '').replace(/["']/g, '').split(/\s+/)

const TEMPLATES = [['routes', 'routesPage', 'routes.vue'], ['transport', 'transportPage', 'information.vue'], ['hauling', 'haulingPage', 'hauling.vue']]

// A bound expression of a template evaluated against a page instance: a name the page does not have throws.
// eslint-disable-next-line no-new-func
const evaluated = (expression, scope) => new Function('scope', `with (scope) { return (${expression}) }`)(scope)

const scopeOf = (vm) => new Proxy({}, { has: (_target, key) => typeof key === 'string' && key in vm, get: (_target, key) => (typeof key === 'symbol' ? undefined : vm[key]) })

// What a node's click handler sends through the instance's `$emit` (which the instance was made to record into `sent`) when the component handles a click, whichever of Vue's handler forms the template wrote: a method path, a function expression, or statements.
const emittedBy = (node, vm, sent) => {
  const from = sent.length
  const scope = scopeOf(vm)
  const source = node.events.click.value.trim()
  const callable = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\['[^']*'\]|\["[^"]*"\]|\[\d+\]|\[[A-Za-z_$][\w$]*\])*$/.test(source) || /^(?:function(?:\s+[\w$]+)?\s*\(|(?:[\w$]+|\([^)]*\))\s*=>)/.test(source)

  const event = { type: 'click' }

  if (callable) evaluated(source, scope)(event)
  // eslint-disable-next-line no-new-func
  else new Function('scope', '$event', 'with (scope) { ' + source + '\n}')(scope, event)

  return sent.slice(from)
}

// The scoped slots of a data table by name, as the template wrote it: a slot used by two tables is listed twice.
const slotsOf = (nodes, name) => nodes.filter((node) => node.tag === 'template' && typeof node.slotTarget === 'string' && node.slotTarget.replace(/[`'"]/g, '') === name)

const marksIn = (node) => elementsOf(node).filter((one) => one.tag === 'provenance-mark')

const resultOf = (mark) => attrOf(mark, 'result')

check('strip-bound', 'each page binds the position strip to its positions and read state and handles retry', async (w) => {
  for (const [name, source, file] of TEMPLATES) {
    const nodes = elementsOf(templateOf(w.text[source], file))
    const strips = nodes.filter((node) => node.tag === 'route-positions')

    assert.ok(strips.length >= 1, `${name}: the strip is shown`)

    strips.forEach((strip) => {
      assert.ok(attrOf(strip, 'positions'), `${name}: the strip has positions`)
      assert.equal(attrOf(strip, 'state'), 'positionState', `${name}: and the read's state`)
      assert.equal(strip.events?.retry?.value, 'retryPosition', `${name}: the strip retries the read`)
      assert.ok(!classTokens(strip).includes('panel'), `${name}: the strip is not a panel`)
    })

    const panels = nodes.filter((node) => classTokens(node).includes('panel'))

    assert.ok(panels.length > 0, `${name}: the page has panels`)
  }
})

check('strip-component', 'the strip says it is reading while the read is in flight, names a failed read with a retry, states the age with a mark and never shows an age before the read', async (w) => {
  const rp = (await w.modules())['route-position']
  const component = await w.component()
  const positions = rp.routePositions([BODY, BUSY, SEEN, FIXED], { facts: FACTS })
  const unread = rp.routePositions([BODY, BUSY], { facts: null })
  const sent = []
  const vmOf = (given, state) => instantiate(component, { $store: STORE, emit: (...args) => sent.push(args), data: { positions: given, state } })
  const ready = vmOf(positions, { loading: false, failed: '', error: '' })

  assert.equal(ready.age.value, GAME_TIME - 970000, 'the oldest moving position is the busy fleet')
  assert.ok(ageFiguresOf(ready.ageValue).includes(8.3), 'the rendered age carries the stored duration')
  assert.equal(ready.groups.length, rp.describePositions(positions).length)
  assert.ok(ready.groups.some((group) => group.conditions.some((condition) => condition.code === 'fleet-orders')), 'a fleet with orders is listed with its condition')

  // A place without a name, or whose name is its key, is called by its kind.
  const nameless = rp.routePositions([...rp.FAMILY_NAMES, 'other'].flatMap((family, index) => [null, `${family}:${index + 1}`].map((name, second) => ({ family, key: `${family}:${index + 1}${second ? '' : '0'}`, id: index + 1, name, SystemID: 1, Xcor: index, Ycor: second }))), { facts: FACTS })
  const drawn = vmOf(nameless, { loading: false, failed: '', error: '' })

  drawn.groups.flatMap((group) => group.names).forEach((name) => assert.ok(name && !/:\d/.test(name), `a place is drawn by its key: ${name}`))
  assert.equal(new Set(nameless.records.map((record) => rp.positionName(record.identity))).size, rp.FAMILY_NAMES.length + 1, 'each kind has words of its own')

  // A place the save does not hold is known by its key alone, and neither its name nor the reason of its mission draws it.
  const deployment = (await w.modules())['deployment-plan']

  Object.values((await w.modules())['deep-links'].place).map((keyOf) => keyOf(4321)).forEach((key) => {
    const name = rp.namelessPlace(key)
    const { status, reason } = deployment.missionRoute({ place: FIXED }, { destination: { key, name, unavailable: true }, jumpPoints: [] })

    assert.equal(status, 'unavailable')
    ;[name, reason].forEach((text) => assert.ok(text && !text.includes('4321') && !text.includes(key), `a key is drawn: ${text}`))
    assert.ok(reason.includes(name), 'and the reason names the kind of place')
  })

  const loading = vmOf(positions, { loading: true, failed: '', error: '' })

  assert.equal(loading.age, null, 'no age while the read is in flight')

  const failed = vmOf(unread, { loading: false, failed: 'the age of the saved positions', error: 'x' })

  assert.equal(failed.age.status, 'unavailable', 'a failed read leaves the age unavailable')
  assert.ok(!/\d/.test(failed.ageValue), 'an unread age displays no figure')

  const nodes = elementsOf(templateOf(w.text.component, 'RoutePositions.vue'))
  const marks = nodes.filter((node) => node.tag === 'provenance-mark')

  assert.ok(marks.some((mark) => attrOf(mark, 'rule') === 'route.position'), 'the positions carry their rule')
  assert.ok(marks.some((mark) => attrOf(mark, 'result') === 'age'), 'the age carries its result')
  const alert = nodes.find((node) => node.tag === 'v-alert')
  const retries = alert ? elementsOf(alert).filter((node) => node.tag === 'v-btn' && node.events && node.events.click && emittedBy(node, failed, sent).some((args) => args[0] === 'retry')) : []

  assert.equal(retries.length, 1, 'the failed read can be retried: its alert has one button that emits retry')
  assert.equal(Boolean(evaluated(alert.if, scopeOf(failed))) && !evaluated(alert.if, scopeOf(ready)), true, 'the alert with the retry shows for a failed read only')
  assert.ok(nodes.some((node) => attrOf(node, 'data-condition') !== undefined), 'each unknown condition is listed')
  assert.ok(rp.ageResult(positions).rule.id === 'route.positionAge')
})

check('strip-collapse', 'a strip that has a choice to fold shows its groups unless folded, states how many groups are folded away and how many of them have unknowns, and hands back the opposite choice on its toggle; Hauling binds both its strips to one choice that starts folded', async (w) => {
  const rp = (await w.modules())['route-position']
  const component = await w.component()
  const positions = rp.routePositions([BODY, BUSY, SEEN, FIXED], { facts: FACTS })
  const groups = rp.describePositions(positions)
  const unknown = groups.filter((group) => group.conditions.length).length
  const nodes = elementsOf(templateOf(w.text.component, 'RoutePositions.vue'))
  const find = (name) => nodes.find((node) => node.attrsList.some((attr) => attr.name === name) || classTokens(node).includes(name))
  const list = find('route-positions__groups')
  const toggle = find('data-positions-toggle')
  const hidden = find('data-positions-hidden')
  const emitted = []
  const sent = []
  const vmOf = (collapsed) => instantiate(component, { $store: STORE, emit: (...args) => sent.push(args), data: { positions, state: { loading: false, failed: '', error: '' }, collapsed } })
  const shown = (node, vm) => node.if === undefined || Boolean(evaluated(node.if, scopeOf(vm)))
  const clicked = (vm) => emitted.push(...emittedBy(toggle, vm, sent))

  assert.ok(list && toggle && hidden, 'the strip has its list of groups, its toggle and its count of the groups folded away')
  assert.ok(unknown > 0 && unknown < groups.length, 'the fixture has groups with unknowns and groups without')

  const open = vmOf(false)
  const folded = vmOf(true)
  const fixed = vmOf(null)

  assert.equal(shown(list, open) && shown(list, fixed), true, 'the groups show unless the strip is folded')
  assert.equal(shown(list, folded), false, 'a folded strip leaves its groups out')
  assert.deepEqual([shown(toggle, open), shown(toggle, folded), shown(toggle, fixed)], [true, true, false], 'the toggle shows where the host keeps a choice, and only there')
  assert.deepEqual([shown(hidden, open), shown(hidden, folded), shown(hidden, fixed)], [false, true, false], 'the count of what is folded away shows only on a folded strip')
  const counts = ageFiguresOf(folded.hiddenText)

  assert.ok([groups.length, unknown].every((count) => counts.includes(count)), 'it counts the groups and those with unknowns')

  clicked(open)
  clicked(folded)
  assert.deepEqual(emitted, [['update:collapsed', true], ['update:collapsed', false]], 'the toggle hands back the opposite choice')

  const hauling = await w.hauling()
  const strips = elementsOf(templateOf(w.text.haulingPage, 'hauling.vue')).filter((node) => node.tag === 'route-positions')

  assert.equal(strips.length, 2, 'Hauling has two strips')
  strips.forEach((strip) => assert.ok(strip.attrsList.some((attr) => attr.name === ':collapsed.sync' && attr.value === 'positionsCollapsed'), 'each strip of Hauling keeps its choice in the one field'))
  assert.equal(instantiate(hauling, { $store: STORE, database: null, GameID: 1, RaceID: 2 }).positionsCollapsed, true, 'the groups start folded on Hauling')
})

const UNSURE = { ...FACTS, clock: { ...CLOCK, orbitalMotion: null } }

const SPEED = { status: 'assumed', value: 1000, rule: { id: 'route.speed' }, inputs: { present: [], missing: [] }, assumptions: [], units: 'km/s' }

// Two routes to one destination of one distance and one jump, by other jump points: found routes, as the search leaves them.
const ROUTE_BY = (destination, km, gates) => {
  const out = { kind: 'fly', at: { WarpPointID: gates[0].out, SystemID: 1, Xcor: gates[0].x, Ycor: gates[0].y }, previous: null, origin: { SystemID: 1, Xcor: 10, Ycor: 5 }, legKm: 1, via: null }
  const jump = { kind: 'jump', at: { WarpPointID: gates[0].in, SystemID: destination.SystemID, Xcor: gates[0].x + 7, Ycor: gates[0].y + 7 }, previous: out }

  return { km, jumps: 1, end: { kind: 'fly', at: destination, previous: jump, legKm: 1, via: null } }
}

const LAGRANGE = [{ SystemID: 1, Xcor: 100, Ycor: 0, LagrangePointID: 31 }, { SystemID: 1, Xcor: 900, Ycor: 0, LagrangePointID: 32 }]

// A result that rests on positions carries the synthetic condition tokens and is estimated.
const statesPositions = (result, positions, message) => {
  assert.ok(result, message)
  assert.equal(result.status, 'estimated', message)
  positions.conditions.forEach(({ code }) => assert.ok(result.inputs.missing.includes(`CONDITIONS:${code}`), `${message}: the ${code} condition`))
}

check('pages-routes', 'Route Finder states every leg, total, running distance and distance row with the positions it rests on, over the legs flown so far', async (w) => {
  const page = await w.routes()
  const graph = (await w.modules())['jump-graph']
  const rp = (await w.modules())['route-position']
  const seen = stop('contact', 9, { name: 'Seen', lastUpdate: 990000 })
  const mars = stop('colony', 7, { name: 'Mars' })
  const busy = stop('fleet', 7, { SystemID: 2, Xcor: 5, Ycor: 5, name: 'Busy' })
  const stops = [seen, mars, busy]
  const searchOptions = { order: 'jumps', lagrangePoints: LAGRANGE }
  const make = (facts, extra = {}) => instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(facts ? null : undefined), positionFacts: facts, plannedStops: stops, stopKeys: stops.map((one) => one.key), placeByKey: Object.fromEntries(stops.map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => `System ${id}`, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: LINKS, lagrangePoints: LAGRANGE, cycle: false, searchOptions, speedResult: SPEED, origin: mars, routes: graph.searchRoutes(LINKS, [mars], searchOptions), openRoutes: graph.searchRoutes(LINKS, [mars], searchOptions), avoidDetails: {}, systems: [{ SystemID: 1, Name: 'One' }, { SystemID: 2, Name: 'Two' }], ...extra } })
  const vm = make(UNSURE)
  const [first, second] = vm.plan.legs

  assert.ok(second.route && first.route, 'a route joins every pair of stops')
  assert.ok(second.positions.records.some((record) => record.identity.key === 'fleet:7' && record.conditions.includes('fleet-orders')), 'the plan reads the fleet\'s orders from the facts')
  assert.ok(!second.positions.records.some((record) => record.identity.key === 'contact:9'), 'a leg states its own endpoints')
  assert.ok(vm.plan.positions.records.some((record) => record.identity.key === 'contact:9'), 'and the plan all of them')
  statesPositions(vm.planFigures.km, vm.plan.positions, 'the plan\'s distance')
  assert.equal(vm.planFigures.jumps.status, 'confirmed', 'the jumps do not rest on a position')

  const rows = vm.stopRows

  statesPositions(rows[1].leg.result, second.positions, 'the time of the leg the second stop leaves')
  statesPositions(rows[0].leg.result, first.positions, 'the time of the first leg')
  assert.ok(!rows[1].leg.result.inputs.missing.includes(rp.CONDITIONS['contact-motion']), 'a leg states only its own unknowns: the contact is not an endpoint of the second leg')
  assert.ok(rows[0].leg.result.inputs.missing.includes(rp.CONDITIONS['contact-motion']), 'and the first leg, which ends at the contact, does')
  statesPositions(vm.legTimeResult(1), second.positions, 'the time of a leg in the detail')

  const detail = vm.detailRows
  const last = detail[detail.length - 1]

  assert.ok(detail.length > 0)
  detail.filter((row) => row.leg === 1 && row.km !== null).forEach((row) => {
    statesPositions(row.kmResult, second.positions, 'the distance flown in a system')
    statesPositions(row.totalResult, vm.plan.positions, 'the running distance, over the legs flown so far')
    statesPositions(row.timeResult, vm.plan.positions, 'the running time')
  })
  assert.equal(last.leg, 1)
  detail.filter((row) => row.leg === 0 && row.km !== null).forEach((row) => assert.ok(!row.totalResult.inputs.missing.includes(rp.CONDITIONS['fleet-orders']), 'the first leg total does not rest on the later fleet'))

  const [row] = vm.distanceRows.filter((one) => one.SystemID === 2)

  assert.ok(row.route, 'a system is reached')
  assert.equal(row.kmResult.status, 'estimated', 'a distance from a colony rests on the colony\'s position')
  assert.equal(row.timeResult.status, 'estimated')
  assert.equal(row.jumpsResult.status, 'confirmed')

  const waiting = make(undefined)

  assert.equal(waiting.plan.positions.ageKnown, false, 'while the read is not in the age is unknown')
  assert.deepEqual(waiting.failedInputs, [])
  assert.ok(waiting.plan.positions.conditions.some((one) => one.code === 'clock-unread'))

  assert.ok(!vm.travelResult(KM).inputs.missing.some((input) => input.startsWith('CONDITIONS:')), 'a distance stated with no positions has no position condition')

  const single = make(UNSURE, { plannedStops: [mars], stopKeys: [mars.key] })
  const nodes = elementsOf(templateOf(w.text.routesPage, 'routes.vue'))
  const [strip] = nodes.filter((node) => node.tag === 'route-positions')
  const shown = evaluated(attrOf(strip, 'positions'), scopeOf(single))

  assert.equal(single.plan.legs.length, 0, 'one stop has no leg')
  assert.ok(shown.records.some((record) => record.identity.key === 'colony:7'), 'the strip still states the first stop\'s position')
  assert.equal(shown.caveat, true)
  assert.equal(shown.ageKnown, true)
  assert.equal(shown.oldest, 0, 'saved body coordinates are current at GameTime')
  assert.ok(evaluated(attrOf(strip, 'positions'), scopeOf(vm)).records.some((record) => record.identity.key === 'contact:9'), 'with legs, the strip states every leg\'s positions as well')

  const [kmSlot] = slotsOf(nodes, 'item.kmSort')
  const kmMarks = marksIn(kmSlot).filter((mark) => resultOf(mark) === 'item.kmResult')

  assert.equal(kmMarks.length, 1, 'the distance column marks every distance with its result')
  assert.equal(evaluated(kmMarks[0].if, scopeOf({ item: { route: { km: 1 }, kmResult: row.kmResult } })), true, 'a distance resting on a position is marked')
  assert.equal(evaluated(kmMarks[0].if, scopeOf({ item: { route: null, kmResult: { status: 'confirmed' } } })), true, 'a row with no route is marked as well')
})

check('pages-routes-mixed', 'Route Finder states what every leg states: a return leg that crosses the horizon of an orbit the first leg left in its range gives a running distance and time that name the horizon, and a plan flown on the moved bodies beside a table row of saved distances is not stated as wholly flown', async (w) => {
  const page = await w.routes()
  const modules = await w.modules()
  const graph = modules['jump-graph']
  const rp = modules['route-position']
  const AU = 149600000
  const rock = (id, distance, bearing, year, extra = {}) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: distance * AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * AU * Math.sin(((bearing - 90) * Math.PI) / 180), ...extra })
  const factsOf = (rocks) => ({ bodies: Object.fromEntries(rocks.map((one) => [one.id, one])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: {} })
  const stopOf = (one) => stop('body', one.id, { Xcor: one.xcor, Ycor: one.ycor })
  const searchOptions = { order: 'jumps' }
  const make = (rocks, { links, cycle }) => {
    const stops = rocks.map(stopOf)
    const [first] = stops
    const found = graph.searchRoutes(links, [first], searchOptions)

    return instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: { ...FACTS, clock: { ...CLOCK } }, orbitFacts: factsOf(rocks), plannedStops: stops, stopKeys: stops.map((one) => one.key), placeByKey: Object.fromEntries(stops.map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => 'System ' + id, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: links, lagrangePoints: [], cycle, searchOptions, speedResult: { ...SPEED, value: 1500 }, origin: first, routes: found, openRoutes: found, avoidDetails: {}, systems: [{ SystemID: 1, Name: 'One' }, { SystemID: 2, Name: 'Two' }] } })
  }

  const eccentric = rock(1, 1, 90, 6000, { bodyClass: 1, eccentricity: 0.2, xcor: 1.2 * AU, ycor: 0 })
  const far = rock(2, 150, 90, 16100000)
  const back = make([eccentric, far], { links: [], cycle: true })
  const [out, home] = back.plan.legs

  assert.equal(out.positions.mode, 'propagated', 'the first leg flies on the moved bodies')
  assert.ok(home.positions.conditions.some((one) => one.code === 'orbit-horizon'), 'the return leg arrives past the horizon of the eccentric orbit')
  assert.ok(!out.positions.conditions.some((one) => one.code === 'orbit-horizon'), 'the first leg does not')
  assert.ok(back.plan.positions.conditions.some((one) => one.code === 'orbit-horizon'), 'the plan names the horizon')

  const returning = back.detailRows.filter((row) => row.leg === 1 && row.km !== null)

  assert.ok(returning.length > 0, 'the return leg flies a distance')
  returning.forEach((row) => {
    assert.ok(row.totalResult.inputs.missing.includes(rp.CONDITIONS['orbit-horizon']), 'the running distance names the horizon')
    assert.ok(row.timeResult.inputs.missing.includes(rp.CONDITIONS['orbit-horizon']), 'the running time names the horizon')
    statesPositions(row.totalResult, back.plan.positions, 'the running distance, over the legs flown so far')
    statesPositions(row.timeResult, back.plan.positions, 'the running time')
  })

  // A body arrived at flown and arrived at again beyond its horizon is stated on the saved position in the running totals of the legs after.
  const twice = make([far, eccentric, far, eccentric], { links: [], cycle: false })
  const met = twice.plan.positions.records.find((record) => record.identity.key === 'body:1')
  const late = twice.detailRows.filter((row) => row.leg === 2 && row.km !== null)

  assert.equal(met.basis, 'static', 'the body stands on the saved position in the plan once a later arrival fell back')
  assert.ok(met.conditions.includes('orbit-horizon'), 'and names the horizon')
  assert.ok(late.length > 0, 'the last leg flies a distance')
  late.forEach((row) => {
    assert.ok(row.totalResult.inputs.missing.includes(rp.CONDITIONS['orbit-horizon']), 'the running distance names the horizon')
    assert.ok(row.timeResult.inputs.missing.includes(rp.CONDITIONS['orbit-horizon']), 'the running time names the horizon')
  })

  const near = rock(1, 1, 90, 8760)
  const next = rock(2, 2, 0, 17520)
  const there = make([near, next], { links: LINKS, cycle: false })
  const [row] = there.distanceRows.filter((one) => one.SystemID === 2)

  assert.equal(there.plan.positions.mode, 'propagated', 'the plan flies on the moved bodies')
  assert.ok(row.route && row.route.km > 0, 'a system is listed at a distance from the first stop')
  assert.equal(there.shownPositions.mode, 'mixed', 'the strip says both while a row of the table stands on the saved position')

  const firstStop = there.shownPositions.records.filter((record) => record.identity.key === 'body:1')

  assert.deepEqual(firstStop.map((record) => record.basis), ['static'], 'the first stop, left from and never arrived at, is the saved one the table measures from')
  assert.equal(there.shownPositions.records.find((record) => record.identity.key === 'body:2').basis, 'propagated', 'and the stop that is arrived at is flown')

  const view = instantiate(await w.component(), { $store: STORE, data: { positions: there.shownPositions, state: { loading: false, failed: '', error: '' } } })

  assert.deepEqual(view.groups.map((group) => group.assumption).sort(), ['body-held', 'propagated'], 'and the strip shows both assumption groups')

  // A plan that comes back to its first stop arrives at it, and the table still measures from the saved one: both stay.
  const round = make([near, next], { links: LINKS, cycle: true })
  const first = round.shownPositions.records.filter((record) => record.identity.key === 'body:1')

  assert.deepEqual(first.map((record) => record.basis).sort(), ['propagated', 'static'], 'the first stop is stated as flown and as saved, neither replacing the other')
  assert.equal(round.shownPositions.mode, 'mixed')
})

const HAULER = (extra = {}) => ({ ShipID: 1, ShipName: 'Hauler', FleetID: 5, FleetName: 'Convoy', ClassName: 'Freighter', Size: 20, ShuttleStrength: 2, DesignedShuttleStrength: 2, CargoShuttleStrength: 2, CurrentCrew: 100, ClassCrew: 100, CargoCapacity: 1000, ColonistCapacity: 200, NavalAdminCommandID: 10, MaxSpeed: 1000, EnginePower: 20, UndamagedEnginePower: 20, OverhaulFactor: 1, GradePoints: 100, CrewMorale: 1, SensorDelay: 0, RaceNPR: 0, FuelEfficiency: 0.5, FuelCapacity: 1e9, Fuel: 1e9, MaintenanceState: 0, MothershipID: 0, TractorTargetShipID: 0, TractorParentShipID: 0, TractorTargetShipyardID: 0, TowedSize: null, TowedTargetShipID: null, CarrierMothershipID: null, CarrierFleetID: null, ShuttleTechnology: 1.5, MilitaryEngines: 0, Drive: 0, AnyDrive: 0, FleetSpeed: 1000, UseMaximumSpeed: 1, ...extra })

const COLONY = (extra = {}) => ({ PopName: 'Mars', PopulationID: 7, SystemID: 1, Xcor: 10, Ycor: 5, ShuttleCapacity: 1, ServiceNames: 'Spaceport', ...extra })

const FULL_OFFICERS = { mode: 'loaded', withheld: null, gaps: { commander: null, admin: null, governor: null, sector: null }, commanders: {}, governors: {}, sectors: {}, admins: {} }

check('pages-routes-matrix', 'Every distance, time, caption and strip of Route Finder agrees with how it was computed, in every scenario: no speed known, every arrival refused, a plan wholly flown, one flown beside a table of saved distances, a cycle and no read', async (w) => {
  const page = await w.routes()
  const modules = await w.modules()
  const graph = modules['jump-graph']
  const rp = modules['route-position']
  const component = await w.component()
  const AU = 149600000
  const rock = (id, distance, bearing, year) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: distance * AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * AU * Math.sin(((bearing - 90) * Math.PI) / 180) })
  const rocks = [rock(1, 1, 90, 8760), rock(2, 2, 0, 17520)]
  const orbits = { bodies: Object.fromEntries(rocks.map((one) => [one.id, one])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: {} }
  const stops = rocks.map((one) => stop('body', one.id, { Xcor: one.xcor, Ycor: one.ycor }))
  const claims = (result) => Boolean(result) && result.assumptions.includes(rp.ASSUMPTIONS.propagated)
  const groupsOf = (positions) => [...new Set(instantiate(component, { $store: STORE, data: { positions, state: { loading: false, failed: '', error: '' } } }).groups.map((group) => group.assumption))].sort()
  const known = (value) => (value === null ? { status: 'unavailable', value: null, rule: { id: 'route.speed' }, inputs: { present: [], missing: ['a speed'] }, assumptions: [], units: 'km/s' } : { ...SPEED, value })
  const make = ({ speed, links, cycle, read = true }) => {
    const found = graph.searchRoutes(links, [stops[0]], { order: 'jumps' })

    return instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(read ? null : undefined), positionFacts: read ? FACTS : undefined, orbitFacts: read ? orbits : undefined, plannedStops: stops, stopKeys: stops.map((one) => one.key), placeByKey: Object.fromEntries(stops.map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => 'System ' + id, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: links, lagrangePoints: [], cycle, searchOptions: { order: 'jumps' }, speedResult: known(speed), origin: stops[0], routes: found, openRoutes: found, avoidDetails: {}, systems: [{ SystemID: 1, Name: 'One' }, { SystemID: 2, Name: 'Two' }] } })
  }

  // What each scenario must read: the plan's own strip and the page's strip (the plan with the table's saved positions), the groups the strip shows, and whether any time or distance claims a position worked out.
  const SCENARIOS = [
    { name: 'no speed known', speed: null, links: LINKS, cycle: false, plan: 'static', shown: 'static', groups: ['body-held'], flown: false },
    { name: 'a speed of 1 km/s, no arrival worked out', speed: 1, links: LINKS, cycle: false, plan: 'static', shown: 'static', groups: ['body-held'], flown: false },
    { name: 'a speed of 10 km/s, no arrival worked out', speed: 10, links: LINKS, cycle: false, plan: 'static', shown: 'static', groups: ['body-held'], flown: false },
    { name: 'a speed of 10 km/s, a cycle', speed: 10, links: [], cycle: true, plan: 'static', shown: 'static', groups: ['body-held'], flown: false },
    { name: 'a plan wholly flown, the table of the first system beside it', speed: 1500, links: [], cycle: false, plan: 'propagated', shown: 'mixed', groups: ['body-held', 'propagated'], flown: true },
    { name: 'a plan flown beside a table of saved distances', speed: 1500, links: LINKS, cycle: false, plan: 'propagated', shown: 'mixed', groups: ['body-held', 'propagated'], flown: true },
    { name: 'a cycle flown', speed: 1500, links: [], cycle: true, plan: 'propagated', shown: 'mixed', groups: ['body-held', 'propagated'], flown: true },
    { name: 'no read', speed: 1500, links: [], cycle: false, read: false, plan: 'static', shown: 'static', groups: ['body-held'], flown: false },
  ]

  SCENARIOS.forEach((scenario) => {
    const vm = make(scenario)
    const label = 'Route Finder, ' + scenario.name

    assert.equal(vm.plan.positions.mode, scenario.plan, label + ': the plan reads ' + scenario.plan)
    assert.equal(vm.shownPositions.mode, scenario.shown, label + ': the strip reads ' + scenario.shown)
    assert.deepEqual(groupsOf(vm.shownPositions), scenario.groups, label + ': and shows its assumption groups')
    vm.plan.legs.forEach((leg) => assert.equal(Boolean(leg.positions) && leg.positions.mode === 'propagated', scenario.flown, label + ': a leg reads propagated only when it is flown'))
    vm.detailRows.forEach((row) => {
      if (row.km !== null && row.km > 0) {
        assert.equal(claims(row.timeResult), scenario.flown, label + ': the running time claims positions worked out only when flown')
        assert.equal(claims(row.totalResult), scenario.flown, label + ': the running distance claims them only when flown')
      }
    })
  })
})

check('pages-fixed-bodies', 'a fixed body with no parent (a deep-space location, which nothing moves) is held at its saved position without a propagated claim or an orbital-speed refusal, and a moving planet on the same round trip keeps its propagated year', async (w) => {
  const page = await w.transport()
  const modules = await w.modules()
  const graph = modules['jump-graph']
  const rp = modules['route-position']
  const AU = 149600000
  const asteroid = Object.freeze({ id: 1, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance: 1.8, bearing: 38, year: 22000, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 1, fixedParentId: 0, xcor: 1.8 * AU * Math.cos(((38 - 90) * Math.PI) / 180), ycor: 1.8 * AU * Math.sin(((38 - 90) * Math.PI) / 180) })
  const planet = Object.freeze({ id: 2, systemId: 1, starId: 1, bodyClass: 1, trojan: 0, distance: 3.1, bearing: 90, year: 400000, eccentricity: 0.1, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: 3.1 * 1.1 * AU, ycor: 0 })
  const orbitsOf = (bodies) => ({ bodies: Object.fromEntries(bodies.map((one) => [one.id, one])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: { 7: 1, 8: 2 } })
  const place = (id, body) => ({ kind: 'colony', key: 'colony:' + id, name: 'Colony ' + id, colony: COLONY({ PopulationID: id, Xcor: body.xcor, Ycor: body.ycor }), SystemID: 1, Xcor: body.xcor, Ycor: body.ycor })
  const facts = { ...FACTS, clock: { ...CLOCK, orbitalMotion: 1 } }

  // Two fixed bodies with no parent, flown fast and flown below the orbital speed: nothing is worked out and nothing is refused.
  const other = Object.freeze({ ...asteroid, id: 2, distance: 3.1, bearing: 198, year: 40000, xcor: 3.1 * AU * Math.cos(((198 - 90) * Math.PI) / 180), ycor: 3.1 * AU * Math.sin(((198 - 90) * Math.PI) / 180) })

  ;[900, 10].forEach((speed) => {
    const origin = place(7, asteroid)
    const destination = place(8, other)
    const reach = { route: graph.searchRoutes([], [origin]).toPlace(destination), open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }
    const ship = HAULER({ MaxSpeed: speed, FleetSpeed: speed, EnginePower: speed / 50, UndamagedEnginePower: speed / 50, UseMaximumSpeed: 0 })
    const vm = instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: facts, orbitFacts: orbitsOf([asteroid, other]), handlingSupport: FULL_OFFICERS, origin, destination, reachOf: () => reach, fleetShips: [ship] } })

    assert.equal(vm.fleetRuns.length, 1, speed + ' km/s: the fleet is timed')
    vm.fleetRuns.forEach((run) => {
      assert.equal(run.simulation.annual.status, 'static', speed + ' km/s: the year of fixed bodies is static')
      assert.deepEqual(run.simulation.annual.reasons, [], speed + ' km/s: with no refusal')
      assert.equal(run.propagation, null, speed + ' km/s: and no comparison caption')
    })
    assert.equal(vm.endpointPositions.mode, 'static')
    assert.ok(!vm.endpointPositions.conditions.some((one) => one.code === 'fleet-slower' || one.code === 'motion-switch'), speed + ' km/s: the strip names neither the speed nor the switch')
  })

  // A round trip between a fixed body and a moving planet slower than the planet's neighbours keeps the planet's propagation.
  const origin = place(7, asteroid)
  const destination = place(8, planet)
  const reach = { route: graph.searchRoutes([], [origin]).toPlace(destination), open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }
  const ship = HAULER({ MaxSpeed: 20, FleetSpeed: 20, EnginePower: 0.4, UndamagedEnginePower: 0.4, UseMaximumSpeed: 0 })
  const vm = instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: facts, orbitFacts: orbitsOf([asteroid, planet]), handlingSupport: FULL_OFFICERS, origin, destination, reachOf: () => reach, fleetShips: [ship] } })
  const moved = rp.positionRecord(rp.placeEndpoint(destination), { facts: { ...facts, orbits: orbitsOf([asteroid, planet]) }, adapters: rp.ADAPTERS, from: rp.placeEndpoint(origin), speed: 20 })

  assert.equal(moved.basis, 'propagated', 'the planet is worked out on its own')
  assert.equal(vm.fleetRuns.length, 1, 'the fleet is timed')
  vm.fleetRuns.forEach((run) => {
    assert.equal(run.simulation.annual.status, 'propagated', 'the year keeps the planet\'s arrival')
    assert.ok(!run.simulation.annual.reasons.includes('fleet-slower') && !run.simulation.annual.reasons.includes('motion-switch'), 'the fixed body refuses nothing')
    assert.ok(run.simulation.annual.meanKm !== run.simulation.static.km.reduce((sum, value) => sum + value, 0) / 2, 'and the mean is the propagated one, not the saved')
    assert.equal(run.simulation.first.positions.mode, 'propagated')
  })
})

// The refuelling sites and fuel reserves of a save with no colony or tanker fleet that serves and no fuel kept back, read: a run is decided by the tanks alone.
const NO_SITES = { gameTime: 1, rates: { MaxRefuellingRate: 80000, UnderwayReplenishmentRate: 0 }, colonies: [], fleets: [] }
const NO_RESERVES = { ready: true, reader: { colony: () => null, ship: () => null } }

check('pages-transport', 'Transport states a run\'s time and distance with the same positions, the Lagrange points of its route included, for a class and for a fleet, and adds nothing to a route of fixed places', async (w) => {
  const page = await w.transport()
  const modules = await w.modules()

  const rp = modules['route-position']
  const transport = modules.transport
  const place = (kind, id, extra = {}) => ({ kind, key: `${kind}:${id}`, name: `${kind} ${id}`, colony: COLONY(), SystemID: 1, Xcor: 10, Ycor: 5, ...extra })
  const here = place('colony', 7)
  const there = place('fleet', 7, { SystemID: 2, Xcor: 5, Ycor: 5 })
  const route = modules['jump-graph'].searchRoutes(LINKS, [{ SystemID: 1, Xcor: 10, Ycor: 5 }], { order: 'jumps', lagrangePoints: LAGRANGE }).toPlace(there)
  const reach = { route, open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }
  const make = (facts, data = {}, database = null) => instantiate(page, { $store: STORE, database, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(facts ? null : undefined), positionFacts: facts, handlingSupport: FULL_OFFICERS, origin: here, destination: there, reachOf: () => reach, fuelSites: NO_SITES, fuelReserveRead: NO_RESERVES, fleetShips: [HAULER({ FleetSpeed: 300, UseMaximumSpeed: 0 })], ...data } })
  const group = { FleetID: 5, FleetName: 'Convoy', civilian: false }
  const shipClass = { ShipClassID: 1, ClassName: 'Freighter', ships: [HAULER()] }
  const ends = { origin: transport.colonyEndpoint(COLONY()), destination: transport.colonyEndpoint(COLONY({ PopulationID: 8, ShuttleCapacity: 0 })) }
  const vm = make(UNSURE)

  // A simulation of a run is kept under the path it flies: the same path again is the one kept, and another path of the same distance and jump count is worked out afresh, as it would be with nothing kept.
  const database = w.caches.transport().cacheQueries({ query: async () => [[]] })
  const kept = make(UNSURE, {}, database)
  const viaA = { ...reach, route: ROUTE_BY(there, route.km, [{ out: 1, in: 2, x: 100, y: 0 }]) }
  const viaB = { ...reach, route: ROUTE_BY(there, route.km, [{ out: 3, in: 4, x: 900, y: 400 }]) }
  const trip = { handlingSeconds: 0, stops: [], service: { origin: 0, destination: 0 } }
  const flownA = kept.simulate(viaA, 1000, trip)

  assert.ok(flownA, 'the run is simulated')
  assert.equal(kept.simulate(viaA, 1000, trip), flownA, 'the same path is kept')
  assert.notEqual(kept.simulate(viaB, 1000, trip), flownA, 'another path is not the one kept')
  assert.deepEqual(asJson(kept.simulate(viaB, 1000, trip)), asJson(vm.simulate(viaB, 1000, trip)), 'and is what it is with nothing kept')
  assert.notDeepEqual(asJson(vm.simulate(viaA, 1000, trip)), asJson(vm.simulate(viaB, 1000, trip)), 'the two paths are not one flight')

  // The clock of the cycle is part of what is kept: the same run with another jump shock is worked out afresh, and one with no time is the flight alone.
  const cycled = { ...trip, cycle: { total: { lo: 1, hi: 2 } } }
  const crewOf = (hi) => ({ shock: { lo: 5, hi }, retry: 0, dust: {}, armour: 5 })
  const waited = kept.simulate(viaA, 1000, cycled, crewOf(9))

  assert.equal(kept.simulate(viaA, 1000, cycled, crewOf(9)), waited, 'the same clock is kept')
  assert.notEqual(kept.simulate(viaA, 1000, cycled, crewOf(9000)), waited, 'another clock is not the one kept')
  assert.equal(kept.simulate(viaA, 1000, { ...trip, cycle: { total: null } }, crewOf(9)), flownA, 'a cycle with no time has no clock')

  const expected = rp.routePositions([rp.placeEndpoint(here), rp.placeEndpoint(there), ...rp.viaEndpoints(route)], { facts: UNSURE })
  const stated = vm.positionsOf(reach)

  assert.ok(rp.viaEndpoints(route).length === 2, 'the route jumps between two Lagrange points')
  assert.deepEqual(asJson(stated), asJson(expected), 'a run states its endpoints and the Lagrange points of its route through the gate')
  assert.ok(stated.records.some((record) => record.identity.key === 'lagrange:31'))
  assert.ok(stated.records.some((record) => record.identity.key === 'fleet:7'), 'the destination is stated')
  assert.ok(stated.caveat)

  const [run] = vm.fleetRuns

  statesPositions(run.provenance, stated, 'the fleet\'s time')
  statesPositions(run.pathResult, stated, 'the fleet\'s distance')
  assert.equal(run.pathResult.value, route.km)

  const classRun = vm.runOf(group, shipClass, reach, ends)
  const waiting = make(undefined)
  const waitingClass = waiting.runOf(group, shipClass, reach, ends)
  const waitingRun = waiting.fleetRuns[0]
  const pageNodes = elementsOf(templateOf(w.text.transportPage, 'information.vue'))
  const FIGURES = { trips: ['trips/yr', (row) => row.trips], tonsYear: ['t/yr', (row) => row.tonsYear], colonistsYear: ['colonists/yr', (row) => row.colonistsYear], fuel: ['L', (row) => row.fuel], fuelShare: ['%', (row) => row.fuelShare * 100], fuelReturn: ['%', (row) => row.returnShare * 100] }
  const TABLES = [
    ['fleetRuns', run, waitingRun, { trips: 'transport.fleetTrip', tonsYear: 'transport.fleetTrip', colonistsYear: 'transport.fleetTrip', fuel: 'transport.fleetBurn', fuelShare: 'transport.fleetBurn', fuelReturn: 'fuelService.ledger' }],
    ['rows', classRun, waitingClass, { trips: 'transport.freightPerYear', tonsYear: 'transport.freightPerYear', colonistsYear: 'transport.freightPerYear', fuel: 'transport.fuelPerTrip', fuelShare: 'transport.fuelPerTrip' }],
  ]

  TABLES.forEach(([table, known, unread, rules]) => {
    const marks = ['item.trips', 'item.tonsYear', 'item.colonistsYear', 'item.fuel'].flatMap((name) => slotsOf(pageNodes, name).filter((one) => attrOf(one.parent, 'items') === table).flatMap(marksIn))
    const fields = marks.map((mark) => (/^item\.results\.(\w+)$/.exec(resultOf(mark) || '') || [])[1])

    assert.ok(known.results && unread.results, `${table}: a run that works has a result for each yearly and fuel figure`)
    marks.forEach((mark) => assert.equal(attrOf(mark, 'rule'), undefined, `${table}: a mark is a result of the row, not the rule alone`))
    assert.deepEqual([...fields].sort(), Object.keys(rules).sort(), `${table}: each yearly and fuel figure has one mark of the row's result`)
    marks.forEach((mark, index) => {
      const [units, shown] = FIGURES[fields[index]]

      ;[[known, true], [unread, false]].forEach(([row, loaded]) => {
        const result = evaluated(resultOf(mark), scopeOf({ item: row }))

        assert.equal(result.rule.id, rules[fields[index]], `${table}, ${fields[index]}: the rule of the figure`)
        assert.equal(result.units, units, `${table}, ${fields[index]}: its own units, not the trip's`)
        assert.equal(result.value, shown(row), `${table}, ${fields[index]}: the figure displayed beside the mark`)

        if (loaded) {
          statesPositions(result, stated, `${table}, ${fields[index]}: the positions the row's time rests on`)
        } else {
          assert.ok(result.inputs.missing.includes(rp.CONDITIONS['clock-unread']), `${table}, ${fields[index]}: the unread clock while the read is not in`)
        }
      })
    })
  })

  statesPositions(classRun.provenance, stated, 'the class\'s time')
  statesPositions(vm.safeFields(reach).pathResult, stated, 'a class\'s distance, with no avoid setting on')

  assert.equal(waiting.positionsOf(reach).ageKnown, false, 'the age is unknown while the read is not in')
  assert.ok(waiting.runOf(group, shipClass, reach, ends).provenance.inputs.missing.includes(rp.CONDITIONS['clock-unread']))
  assert.deepEqual(waiting.failedInputs, [])

  const fixedPlace = (id) => ({ kind: 'system', key: `system:${id}`, name: `system ${id}`, SystemID: id, Xcor: 0, Ycor: 0, colony: COLONY() })
  const flat = make(UNSURE, { origin: fixedPlace(1), destination: fixedPlace(2), reachOf: () => ({ ...reach, route: { km: KM, jumps: 2 } }) })

  assert.equal(flat.endpointPositions.caveat, false)
  assert.equal(flat.safeFields({ ...reach, route: { km: KM, jumps: 2 } }).pathResult, null, 'systems are fixed: nothing to add to the distance')
  const plain = flat.runOf(group, shipClass, { ...reach, route: { km: KM, jumps: 2 } }, ends).provenance

  stated.missing.forEach((missing) => assert.ok(!plain.inputs.missing.includes(missing), 'and the time names none of the positions\' unknowns'))
  assert.deepEqual(plain.assumptions.filter((one) => stated.assumptions.includes(one)), [], 'and takes none of their assumptions')
  const savedEnds = rp.routePositions([rp.placeEndpoint(here), rp.placeEndpoint(there), ...rp.viaEndpoints(route)], { facts: UNSURE })
  const strip = vm.endpointPositions

  assert.deepEqual(strip.records.map((record) => record.identity.key).sort(), savedEnds.records.map((record) => record.identity.key).sort(), 'the strip states the origin, the destination and the Lagrange points the saved distance is measured through')
  savedEnds.records.forEach((record) => assert.ok(record.conditions.every((code) => strip.records.find((one) => one.identity.key === record.identity.key).conditions.includes(code)), 'and each with what its saved position rests on'))
  assert.equal(make(UNSURE, { destination: null }).endpointPositions, null, 'no strip without a destination')

  const working = { ...classRun, status: 'ok', ships: 1, trips: 730, km: route.km, jumps: route.jumps, cargo: 10, colonists: 1, tonsYear: 7300, colonistsYear: 730 }
  const second = { ...working, trips: 5, tonsYear: 100, colonistsYear: 10 }
  const tiled = make(UNSURE, { rows: [working, second], civilianRuns: [working], CivilianShippingLinesActive: true })
  const annual = tiled.tiles.filter((tile) => tile.result)
  const tileOf = (rule, units) => annual.find((tile) => tile.result.rule.id === rule && tile.result.units === units)
  const expectedTiles = [[tileOf('transport.freightPerYear', 't/yr'), 7400, 0, ' t'], [tileOf('transport.freightPerYear', 'colonists/yr'), 740, 0, ''], [tileOf('transport.tripsPerYear', 'trips/yr'), 735, 1, ''], [tileOf('transport.civilianFreight', 't/yr'), 7300, 0, ' t']]

  assert.equal(annual.length, 4, 'every annual tile carries a result')
  expectedTiles.forEach(([tile, value, digits, suffix]) => {
    assert.ok(tile, 'the tile has a result in its own rule and units')
    assert.equal(tile.result.value, value, 'the result holds the quantity the tile displays')
    assert.equal(tile.value, `${tiled.count(value, digits)}${suffix}`, 'and that quantity is the one displayed')
    statesPositions(tile.result, stated, 'an annual tile')
  })
  assert.ok(annual.every((tile) => tile.result.rule.id !== 'transport.roundTrip'), 'no annual tile states a round trip')
  assert.equal(make(UNSURE, { rows: [], civilianRuns: [], CivilianShippingLinesActive: true }).tiles.filter((tile) => tile.result).length, 0, 'and none with no run to state')
})

checkFine('pages-hauling-mixed', 'Hauling states what every independent simulation states: a fast class and a slow one on one haul, and a fast fleet and a slow one on one route, give a plan strip, a route strip and a delivery total that say the slow one kept the saved positions, whichever comes first', async (w) => {
  const page = await w.hauling()
  const rp = (await w.modules())['route-position']
  const AU = 149600000
  const rock = (id, distance, bearing, year) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: distance * AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * AU * Math.sin(((bearing - 90) * Math.PI) / 180) })
  const rocks = [rock(1, 1, 90, 8760), rock(2, 2, 0, 17520)]
  const orbitFacts = { bodies: Object.fromEntries(rocks.map((one) => [one.id, one])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: { 7: 1, 8: 2 } }
  const colony = (id, rockIndex) => COLONY({ PopulationID: id, PopName: `Colony ${id}`, Xcor: rocks[rockIndex].xcor, Ycor: rocks[rockIndex].ycor })
  const order = (fleet, id, extra) => ({ FleetID: fleet, OrderDelay: 0, ActionName: 'Load', Jumps: 0, MinDistance: 0, ExitSystemID: 1, SystemID: 1, DestinationType: 2, DestinationID: 3, MoveActionID: 62, Description: 'Load', PopName: 'Mars', PopulationID: 7, ShuttleCapacity: 1, ServiceNames: 'Spaceport', X: rocks[0].xcor, Y: rocks[0].ycor, ExitX: rocks[0].xcor, ExitY: rocks[0].ycor, ...extra, MoveOrder: id })
  const unload = { ActionName: 'Unload', MoveActionID: 63, Description: 'Unload', PopName: 'Venus', PopulationID: 8, ShuttleCapacity: 0, X: rocks[1].xcor, Y: rocks[1].ycor, ExitX: rocks[1].xcor, ExitY: rocks[1].ycor }
  const fleetOf = (id, speed) => ({ FleetID: id, FleetName: `Convoy ${id}`, Ships: 1, CargoCapacity: 1000, ColonistCapacity: 200, ShuttleTechnology: 1.5, Speed: speed, FuelPerHour: 99 })
  const km = Math.hypot(rocks[0].xcor - rocks[1].xcor, rocks[0].ycor - rocks[1].ycor)
  const haul = { from: colony(7, 0), to: colony(8, 1), km, jumps: 0, tonnes: 1100, queue: 100, minerals: [], detour: null }
  const classOf = (name, speed) => HAULER({ Ships: 2, ClassName: name, ShipClassID: speed, MaxSpeed: speed })
  const FAST = 1500
  const SLOW = 10
  const make = (classes, speeds) => instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: FACTS, orbitFacts, handlingSupport: FULL_OFFICERS, fleets: speeds.map((speed, index) => fleetOf(5 + index, speed)), orders: speeds.flatMap((_speed, index) => [order(5 + index, 1), order(5 + index, 2, unload)]), fleetShips: speeds.map((speed, index) => HAULER({ FleetID: 5 + index, FleetName: `Convoy ${5 + index}`, ShipID: 1 + index, MaxSpeed: speed, FleetSpeed: speed, UseMaximumSpeed: 0 })), plan: { hauls: [haul], unmet: [] }, freighters: classes.map(([name, speed]) => classOf(name, speed)), shuttleTechnology: 1.5, mineralDeliveries: {} } })
  const codesOf = (positions) => positions.conditions.map((one) => one.code)

  ;[[['Fast', FAST], ['Slow', SLOW]], [['Slow', SLOW], ['Fast', FAST]]].forEach((classes) => {
    const order = classes.map(([name]) => name).join(' then ')
    const vm = make(classes, [FAST, SLOW])
    const [row] = vm.planRows
    const flown = (name) => row.estimates.find((estimate) => estimate.flown && estimate.flown.speed === classes.find(([one]) => one === name)[1])

    assert.equal(flown('Fast').flown.annual.status, 'propagated', `${order}: the fast class flies on the moved bodies`)
    assert.equal(flown('Slow').flown.annual.status, 'static', `${order}: the slow class does not`)
    assert.equal(row.positionRecords.length > 0, true)
    assert.equal(vm.planPositions.mode, 'mixed', `${order}: the plan strip says that the fast class meets the colonies on arrival and the slow one at the saved positions`)
    assert.ok(codesOf(vm.planPositions).includes('fleet-slower'), `${order}: and why`)
    assert.ok(row.pathResult && !row.pathResult.inputs.missing.includes(rp.CONDITIONS['fleet-slower']), `${order}: the haul's own distance is the saved one and states no refusal of a flight`)
    assert.ok(row.estimates.filter((estimate) => estimate.flown && estimate.flown.annual.status === 'static').every((estimate) => estimate.result.inputs.missing.includes(rp.CONDITIONS['fleet-slower'])), `${order}: the time of the slow class names the refusal`)
    assert.ok(vm.planPositions.records.every((record) => record.basis === 'static' || !record.conditions.includes('fleet-slower')), `${order}: a record that carries the refusal is not stated as propagated`)
  })

  ;[[FAST, SLOW], [SLOW, FAST]].forEach((speeds) => {
    const order = speeds.join(' then ')
    const vm = make([['Fast', FAST]], speeds)
    const rows = vm.routeRows

    assert.deepEqual(rows.map((one) => one.positions.mode).sort(), ['propagated', 'static'], `${order}: one fleet is flown and the other is not`)
    assert.equal(vm.fleetPositions.mode, 'mixed', `${order}: the route strip says that the fast fleet meets the stops on arrival and the slow one at the saved positions`)
    assert.ok(codesOf(vm.fleetPositions).includes('fleet-slower'), `${order}: and why`)

    const total = vm.deliveryRows.find((one) => one.kind === 'minerals' || one.PopulationID === 8)

    assert.ok(total, `${order}: the deliveries are totalled`)
    assert.ok(total.result.inputs.missing.includes(rp.CONDITIONS['fleet-slower']), `${order}: the delivery total names the refusal of the slow fleet`)
  })
})

check('pages-transport-mixed', 'Transport states what every independent run states: two fleets refused for different reasons, one by a body it cannot overtake and one by a year of more cycles than the simulation takes, give a strip that names both, whichever comes first', async (w) => {
  const page = await w.transport()
  const AU = 149600000
  const rock = (id, distance, bearing, year) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: distance * AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * AU * Math.sin(((bearing - 90) * Math.PI) / 180) })
  const rocks = [rock(1, 1, 90, 8760), rock(2, 2, 0, 17520)]
  const orbitFacts = { bodies: Object.fromEntries(rocks.map((one) => [one.id, one])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: { 7: 1, 8: 2 } }
  const place = (id, rockIndex) => ({ kind: 'colony', key: 'colony:' + id, name: 'Colony ' + id, colony: COLONY({ PopulationID: id, Xcor: rocks[rockIndex].xcor, Ycor: rocks[rockIndex].ycor }), SystemID: 1, Xcor: rocks[rockIndex].xcor, Ycor: rocks[rockIndex].ycor })
  const here = place(7, 0)
  const there = place(8, 1)
  const km = Math.hypot(rocks[0].xcor - rocks[1].xcor, rocks[0].ycor - rocks[1].ycor)
  const reach = { route: { km, jumps: 0, end: { kind: 'fly', at: there, previous: null, origin: { SystemID: 1, Xcor: here.Xcor, Ycor: here.Ycor }, legKm: km, via: null } }, open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }
  const make = (speeds) => instantiate(page, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: FACTS, orbitFacts, handlingSupport: FULL_OFFICERS, origin: here, destination: there, reachOf: () => reach, fleetShips: speeds.map((speed, index) => HAULER({ FleetID: 5 + index, FleetName: 'Convoy ' + (5 + index), ShipID: 1 + index, FleetSpeed: speed, MaxSpeed: speed, EnginePower: speed / 50, UndamagedEnginePower: speed / 50, UseMaximumSpeed: 0 })) } })

  ;[[10, 100000], [100000, 10]].forEach((speeds) => {
    const order = speeds.join(' then ')
    const vm = make(speeds)
    const reasons = vm.fleetRuns.map((run) => run.simulation && run.simulation.annual.reasons).flat()

    assert.ok(reasons.includes('fleet-slower'), order + ': one fleet cannot overtake the body')
    assert.ok(reasons.includes('cycles-capped'), order + ': the other fleet flies more cycles than the simulation takes')
    assert.equal(vm.endpointPositions.mode, 'static', order + ': the strip says the endpoints stand on the saved positions')

    const codes = vm.endpointPositions.conditions.map((one) => one.code)

    assert.ok(codes.includes('fleet-slower'), order + ': the strip names the body the slow fleet cannot overtake')
    assert.ok(codes.includes('cycles-capped'), order + ': and the cap of the fast one')
  })
})

checkFine('pages-saved-distance', 'Hauling and Transport state each figure with the positions it rests on: a distance measured on the saved coordinates is not stated as worked out for the arrival when every simulated year succeeds, the time is, and the strips state both', async (w) => {
  const hauling = await w.hauling()
  const transport = await w.transport()
  const modules = await w.modules()
  const rp = modules['route-position']
  const AU = 149600000
  const rock = (id, distance, bearing, year) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: distance * AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * AU * Math.sin(((bearing - 90) * Math.PI) / 180) })
  const rocks = [rock(1, 1, 90, 8760), rock(2, 2, 0, 17520)]
  const orbitFacts = { bodies: Object.fromEntries(rocks.map((one) => [one.id, one])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: { 7: 1, 8: 2 } }
  const claims = (result) => result.assumptions.includes(rp.ASSUMPTIONS.propagated)
  const SPEED_KM = 1500

  // Hauling: a class and a fleet that both fly on the moved bodies.
  const colony = (id, rockIndex) => COLONY({ PopulationID: id, PopName: 'Colony ' + id, Xcor: rocks[rockIndex].xcor, Ycor: rocks[rockIndex].ycor })
  const order = (id, extra) => ({ FleetID: 5, OrderDelay: 0, ActionName: 'Load', Jumps: 0, MinDistance: 0, ExitSystemID: 1, SystemID: 1, DestinationType: 2, DestinationID: 3, MoveActionID: 62, Description: 'Load', PopName: 'Mars', PopulationID: 7, ShuttleCapacity: 1, ServiceNames: 'Spaceport', X: rocks[0].xcor, Y: rocks[0].ycor, ExitX: rocks[0].xcor, ExitY: rocks[0].ycor, ...extra, MoveOrder: id })
  const unload = { ActionName: 'Unload', MoveActionID: 63, Description: 'Unload', PopName: 'Venus', PopulationID: 8, ShuttleCapacity: 0, X: rocks[1].xcor, Y: rocks[1].ycor, ExitX: rocks[1].xcor, ExitY: rocks[1].ycor }
  const km = Math.hypot(rocks[0].xcor - rocks[1].xcor, rocks[0].ycor - rocks[1].ycor)
  const haul = { from: colony(7, 0), to: colony(8, 1), km, jumps: 0, tonnes: 1100, queue: 100, minerals: [], detour: null }
  const vm = instantiate(hauling, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: FACTS, orbitFacts, handlingSupport: FULL_OFFICERS, fleets: [{ FleetID: 5, FleetName: 'Convoy 5', Ships: 1, CargoCapacity: 1000, ColonistCapacity: 200, ShuttleTechnology: 1.5, Speed: SPEED_KM, FuelPerHour: 99 }], orders: [order(1), order(2, unload)], fleetShips: [HAULER({ FleetID: 5, FleetName: 'Convoy 5', MaxSpeed: SPEED_KM, FleetSpeed: SPEED_KM, UseMaximumSpeed: 0 })], plan: { hauls: [haul], unmet: [] }, freighters: [HAULER({ Ships: 2, ClassName: 'Fast', ShipClassID: 1, MaxSpeed: SPEED_KM })], shuttleTechnology: 1.5, mineralDeliveries: {} } })
  const [planned] = vm.planRows
  const flownClass = planned.estimates.find((estimate) => estimate.flown)
  const [fleet] = vm.routeRows

  assert.equal(flownClass.flown.annual.status, 'propagated', 'the class flies on the moved bodies')
  assert.ok(claims(flownClass.result), 'its round trip is worked out for the arrival')
  assert.ok(planned.pathResult, 'the haul\'s distance has a result')
  assert.ok(!claims(planned.pathResult), 'the haul\'s distance is measured on the saved coordinates, so it does not say the positions were worked out for the arrival')
  assert.equal(planned.pathResult.value, haul.km)
  const bothBases = async (positions, message) => {
    const view = instantiate(await w.component(), { $store: STORE, data: { positions, state: { loading: false, failed: '', error: '' } } })

    assert.equal(positions.mode, 'mixed', message + ': flown and saved, so mixed')
    assert.ok(positions.records.some((record) => record.basis === 'propagated') && positions.records.some((record) => record.basis === 'static'), message + ': neither basis replaced the other')
    assert.ok(view.groups.some((group) => group.assumption === 'propagated') && view.groups.some((group) => group.assumption !== 'propagated'), message + ': the strip shows both assumption groups')
  }

  await bothBases(vm.planPositions, 'the plan strip')
  assert.equal(fleet.positions.mode, 'propagated', 'the fleet flies on the moved bodies')
  assert.ok(claims(fleet.results.cycle), 'the cycle time of the route is worked out for the arrival')
  assert.ok(fleet.distanceResult && !claims(fleet.distanceResult), 'the route\'s distance is measured on the saved coordinates')
  assert.ok(fleet.legResults.every((result) => !claims(result)), 'and so is each leg')
  await bothBases(vm.fleetPositions, 'the route strip')

  // Transport: a class and a fleet that both fly on the moved bodies.
  const place = (id, rockIndex) => ({ kind: 'colony', key: 'colony:' + id, name: 'Colony ' + id, colony: COLONY({ PopulationID: id, Xcor: rocks[rockIndex].xcor, Ycor: rocks[rockIndex].ycor }), SystemID: 1, Xcor: rocks[rockIndex].xcor, Ycor: rocks[rockIndex].ycor })
  const here = place(7, 0)
  const there = place(8, 1)
  const reach = { route: { km, jumps: 0, end: { kind: 'fly', at: there, previous: null, origin: { SystemID: 1, Xcor: here.Xcor, Ycor: here.Ycor }, legKm: km, via: null } }, open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }
  const ship = (extra) => HAULER({ MaxSpeed: SPEED_KM, FleetSpeed: SPEED_KM, EnginePower: SPEED_KM / 50, UndamagedEnginePower: SPEED_KM / 50, UseMaximumSpeed: 0, ...extra })
  const run = instantiate(transport, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: FACTS, orbitFacts, handlingSupport: FULL_OFFICERS, origin: here, destination: there, reachOf: () => reach, fleetShips: [ship()] } })
  const [flownFleet] = run.fleetRuns
  const ends = { origin: modules.transport.colonyEndpoint(COLONY()), destination: modules.transport.colonyEndpoint(COLONY({ PopulationID: 8, ShuttleCapacity: 0 })) }
  const classRun = { ...run.runOf({ FleetID: 5, FleetName: 'Convoy', civilian: false }, { ShipClassID: 1, ClassName: 'Freighter', ships: [ship()] }, reach, ends), ...run.safeFields(reach) }

  assert.equal(flownFleet.simulation.annual.status, 'propagated', 'the fleet flies on the moved bodies')
  assert.ok(claims(flownFleet.provenance), 'its round trip is worked out for the arrival')
  assert.ok(flownFleet.pathResult && !claims(flownFleet.pathResult), 'the fleet\'s distance is measured on the saved coordinates')
  assert.equal(classRun.simulation.annual.status, 'propagated', 'the class flies on the moved bodies')
  assert.ok(claims(classRun.provenance), 'its round trip is worked out for the arrival')
  assert.ok(classRun.pathResult && !claims(classRun.pathResult), 'the class\'s distance is measured on the saved coordinates')
  await bothBases(run.endpointPositions, 'the Transport strip')
})

check('pages-position-matrix', 'Every displayed time, distance, caption and strip of Transport and Hauling agrees with how it was computed, in every scenario: no run, no ships, a class that cannot move, every arrival refused, a round trip beyond the tank, a destination no orbit serves, a body past its horizon and a journey wholly flown', async (w) => {
  const transport = await w.transport()
  const hauling = await w.hauling()
  const modules = await w.modules()
  const rp = modules['route-position']
  const AU = 149600000
  const rock = (id, distance, bearing, year, extra = {}) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: distance * AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * AU * Math.sin(((bearing - 90) * Math.PI) / 180), ...extra })
  const circular = [rock(1, 1, 90, 8760), rock(2, 2, 0, 17520)]
  const eccentric = [rock(1, 0.01, 90, 24, { bodyClass: 1, eccentricity: 0.2, xcor: 0.012 * AU, ycor: 0 }), rock(2, 2, 0, 17520)]
  const orbitsOf = (rocks, bodyOf) => ({ bodies: Object.fromEntries(rocks.map((one) => [one.id, one])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf, problems: [] })
  const claims = (result) => Boolean(result) && result.assumptions.includes(rp.ASSUMPTIONS.propagated)
  const component = await w.component()
  const groupsOf = (positions) => [...new Set(instantiate(component, { $store: STORE, data: { positions, state: { loading: false, failed: '', error: '' } } }).groups.map((group) => group.assumption))].sort()
  const codesOf = (positions) => positions.conditions.map((one) => one.code)
  const FUEL_TANK = { FuelCapacity: 1, Fuel: 1 }

  // Expected strip mode, assumption groups and simulation outcome.
  const SCENARIOS = [
    { name: 'no ships or runs', rocks: circular, speed: null, rows: false, mode: 'static', groups: ['body-held'] },
    { name: 'a class that cannot move', rocks: circular, speed: 0, mode: 'static', groups: ['body-held'], flown: false },
    { name: 'every arrival refused', rocks: circular, speed: 10, mode: 'static', groups: ['body-held'], compared: true, codes: ['fleet-slower'], flown: false },
    { name: 'a round trip beyond the tank', rocks: circular, speed: 1500, tank: FUEL_TANK, mode: 'mixed', groups: ['body-held', 'propagated'], compared: true, operational: false, flown: true },
    { name: 'a destination no orbit serves', rocks: circular, speed: 1500, bodyOf: { 7: 1 }, mode: 'static', groups: ['body-held'], compared: true, flown: false },
    { name: 'a body past its horizon', rocks: eccentric, speed: 1500, mode: 'static', groups: ['body-held'], compared: true, codes: ['orbit-horizon'], flown: false },
    { name: 'a journey wholly flown', rocks: circular, speed: 1500, mode: 'mixed', groups: ['body-held', 'propagated'], compared: true, operational: true, flown: true },
  ]
  const km = (rocks) => Math.hypot(rocks[0].xcor - rocks[1].xcor, rocks[0].ycor - rocks[1].ycor)
  const figuresOf = (text) => [...text.matchAll(/([+\u2212-]?\d+(?:[,'’]\d{3})*(?:\.\d+)?)(?:\s*(k|M|bn)\b)?/g)].map(([, value, magnitude]) => Number(value.replace(/[,'’]/g, '').replace('−', '-')) * ({ k: 1e3, M: 1e6, bn: 1e9 }[magnitude] ?? 1)).sort((a, b) => a - b)
  const signed = (value, format) => `${value < 0 ? '−' : '+'}${format(Math.abs(value))}`

  // Transport: the class row, the fleet row and the strip.
  SCENARIOS.forEach((scenario) => {
    const { rocks, speed } = scenario
    const distance = km(rocks)
    const place = (id, index) => ({ kind: 'colony', key: 'colony:' + id, name: 'Colony ' + id, colony: COLONY({ PopulationID: id, Xcor: rocks[index].xcor, Ycor: rocks[index].ycor }), SystemID: 1, Xcor: rocks[index].xcor, Ycor: rocks[index].ycor })
    const here = place(7, 0)
    const there = place(8, 1)
    const reach = { route: { km: distance, jumps: 0, end: { kind: 'fly', at: there, previous: null, origin: { SystemID: 1, Xcor: here.Xcor, Ycor: here.Ycor }, legKm: distance, via: null } }, open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }
    const ship = speed === null ? null : HAULER({ MaxSpeed: speed, FleetSpeed: speed, EnginePower: speed / 50, UndamagedEnginePower: speed / 50, UseMaximumSpeed: 0, ...(scenario.tank || {}) })
    const vm = instantiate(transport, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: FACTS, orbitFacts: orbitsOf(rocks, scenario.bodyOf || { 7: 1, 8: 2 }), handlingSupport: FULL_OFFICERS, origin: here, destination: there, reachOf: () => reach, fuelSites: NO_SITES, fuelReserveRead: NO_RESERVES, fleetShips: ship ? [ship] : [] } })
    const classRows = ship ? [{ ...vm.runOf({ FleetID: 5, FleetName: 'Convoy', civilian: false }, { ShipClassID: 1, ClassName: 'Freighter', ships: [ship] }, reach, vm.endpoints), ...vm.safeFields(reach) }] : []
    const rows = [...classRows, ...vm.fleetRuns]
    const label = 'Transport, ' + scenario.name

    assert.equal(rows.length, scenario.rows === false ? 0 : 2, label + ': the class row and the fleet row there are')
    assert.equal(vm.endpointPositions.mode, scenario.mode, label + ': the strip reads ' + scenario.mode)
    assert.deepEqual(groupsOf(vm.endpointPositions), scenario.groups, label + ': and shows its assumption groups')
    ;(scenario.codes || []).forEach((code) => assert.ok(codesOf(vm.endpointPositions).includes(code), label + ': the strip names ' + code))
    rows.forEach((row) => {
      const shown = row.status === 'ok' || row.status === 'range'

      assert.equal(Boolean(row.propagation), Boolean(scenario.compared), label + ': a row has a comparison only when simulated')
      if (row.propagation) {
        assert.ok(shown, label + ': a comparison has a time')
        assert.equal(row.propagation.moved, scenario.flown, label + ': a comparison distinguishes flown and saved positions')
        if (scenario.flown) {
          assert.equal(row.propagation.operational, scenario.operational, label + ': throughput only applies to an operational trip')
          const { used, held } = row.propagation
          const figures = [vm.duration(used.days), vm.duration(held.days)]

          if (scenario.operational) {
            figures.push(signed(used.trips - held.trips, (value) => vm.count(value, 2)))
            for (const key of ['tons', 'colonists']) {
              if (used[key] !== null) {
                figures.push(signed(used[key] - held[key], (value) => vm.count(value)))
              }
            }
          }

          assert.deepEqual(figuresOf(vm.propagationText(row)), figuresOf(figures.join('; ')), label + ': the comparison carries both durations and only runnable throughput figures')
        }
      }

      if (shown) {
        assert.equal(claims(row.provenance), scenario.flown === true, label + ': the time claims positions worked out only when the year was flown')
        assert.ok(!claims(row.pathResult), label + ': the saved distance never claims it')
      }
    })
  })

  // A route that crosses Lagrange points rests its saved distance on them too, so the strip lists them beside the endpoints.
  const crossing = (() => {
    const here = { kind: 'colony', key: 'colony:7', name: 'colony 7', colony: COLONY(), SystemID: 1, Xcor: 10, Ycor: 5 }
    const there = { kind: 'fleet', key: 'fleet:7', name: 'fleet 7', colony: COLONY(), SystemID: 2, Xcor: 5, Ycor: 5 }
    const route = modules['jump-graph'].searchRoutes(LINKS, [{ SystemID: 1, Xcor: 10, Ycor: 5 }], { order: 'jumps', lagrangePoints: LAGRANGE }).toPlace(there)
    const reach = { route, open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }

    return instantiate(transport, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: UNSURE, handlingSupport: FULL_OFFICERS, origin: here, destination: there, reachOf: () => reach, fleetShips: [HAULER({ FleetSpeed: 300, UseMaximumSpeed: 0 })] } })
  })()

  assert.ok(crossing.endpointPositions.records.some((record) => record.identity.family === 'lagrange-point'), 'the strip lists the Lagrange points the saved distance rests on')

  // Hauling: the haul rows, the route rows and the two strips.
  SCENARIOS.forEach((scenario) => {
    const { rocks, speed } = scenario
    const colony = (id, index) => COLONY({ PopulationID: id, PopName: 'Colony ' + id, Xcor: rocks[index].xcor, Ycor: rocks[index].ycor })
    const order = (id, extra) => ({ FleetID: 5, OrderDelay: 0, ActionName: 'Load', Jumps: 0, MinDistance: 0, ExitSystemID: 1, SystemID: 1, DestinationType: 2, DestinationID: id, MoveActionID: 62, Description: 'Load', PopName: 'Mars', PopulationID: 7, ShuttleCapacity: 1, ServiceNames: 'Spaceport', X: rocks[0].xcor, Y: rocks[0].ycor, ExitX: rocks[0].xcor, ExitY: rocks[0].ycor, ...extra, MoveOrder: id })
    const unload = { ActionName: 'Unload', MoveActionID: 63, Description: 'Unload', PopName: 'Venus', PopulationID: 8, ShuttleCapacity: 0, X: rocks[1].xcor, Y: rocks[1].ycor, ExitX: rocks[1].xcor, ExitY: rocks[1].ycor }
    const haul = { from: colony(7, 0), to: colony(8, 1), km: km(rocks), jumps: 0, tonnes: 1100, queue: 100, minerals: [], detour: null }
    const some = speed !== null
    const data = { loadErrors: loadErrorsOf(null), positionFacts: FACTS, orbitFacts: orbitsOf(rocks, scenario.bodyOf || { 7: 1, 8: 2 }), handlingSupport: FULL_OFFICERS, fleets: some ? [{ FleetID: 5, FleetName: 'Convoy 5', Ships: 1, CargoCapacity: 1000, ColonistCapacity: 200, ShuttleTechnology: 1.5, Speed: speed, FuelPerHour: 99 }] : [], orders: some ? [order(1), order(2, unload)] : [], fleetShips: some ? [HAULER({ FleetID: 5, FleetName: 'Convoy 5', MaxSpeed: speed, FleetSpeed: speed, EnginePower: speed / 50, UndamagedEnginePower: speed / 50, UseMaximumSpeed: 0 })] : [], plan: { hauls: [haul], unmet: [] }, freighters: some ? [HAULER({ Ships: 2, ClassName: 'Class', ShipClassID: 1, MaxSpeed: speed, ...(scenario.tank || {}) })] : [], shuttleTechnology: 1.5, mineralDeliveries: {} }
    const vm = instantiate(hauling, { $store: STORE, database: null, GameID: 1, RaceID: 2, data })
    const label = 'Hauling, ' + scenario.name
    const [planned] = vm.planRows
    const estimates = planned.estimates
    const wholly = scenario.mode === 'mixed'

    assert.equal(vm.planPositions.mode, scenario.mode, label + ': the plan strip reads ' + scenario.mode)
    assert.deepEqual(groupsOf(vm.planPositions), scenario.groups, label + ': and shows its assumption groups')
    ;(scenario.codes || []).forEach((code) => assert.ok(codesOf(vm.planPositions).includes(code), label + ': the plan strip names ' + code))
    assert.equal(estimates.length, some ? 1 : 0, label + ': one estimate for the available class')
    estimates.forEach((estimate) => {
      if (scenario.flown) {
        assert.equal(estimate.status, scenario.operational ? 'ok' : 'range', label + ': the estimated run is either operational or beyond the tank')
        const figures = [vm.fixed(estimate.tripDays, 1), vm.fixed(estimate.heldDays, 1)]

        if (scenario.operational) {
          const { shipClass, trips } = estimate
          const held = modules['haul-plan'].haulByClass(haul, shipClass, vm.shuttleTechnology)
          const tonnes = (trips - held.trips) * shipClass.CargoCapacity / 2

          figures.push(signed(trips - held.trips, (value) => vm.fixed(value, 2)), signed(tonnes, (value) => vm.tons(value)))
        }

        assert.deepEqual(figuresOf(estimate.propagationText), figuresOf(figures.join('; ')), label + ': the comparison carries both durations and only runnable throughput figures')
      }

      if (estimate.timed) {
        assert.equal(claims(estimate.result), scenario.flown === true, label + ': the time claims positions worked out only when the year was flown')
      }
    })
    assert.ok(!planned.pathResult || !claims(planned.pathResult), label + ': the saved distance never claims it')

    if (some) {
      const [fleet] = vm.routeRows

      assert.equal(vm.fleetPositions.mode, wholly ? 'mixed' : 'static', label + ': the route strip reads ' + (wholly ? 'mixed' : 'static'))
      assert.deepEqual(groupsOf(vm.fleetPositions), scenario.groups, label + ': and shows its assumption groups')
      assert.ok(!fleet.distanceResult || !claims(fleet.distanceResult), label + ': the saved distance of the route never claims it')

      if (fleet.year && scenario.tank === undefined) {
        assert.equal(claims(fleet.results.cycle), scenario.flown === true, label + ': the cycle time claims positions worked out only when the year was flown')
      }
    }
  })
})

checkFine('pages-endpoint-matrix', 'Every distance, time, caption and strip of Route Finder, Transport and Hauling agrees with the positions its figures used whatever the endpoints are and the game\'s motion switches say: places that never move (system centres, jump points, waypoints held by no body, a fleet), a body no family serves, an asteroid, a colony, a Lagrange point and a body beside a fleet, with the planet switch on or off and the asteroid switch the save stores on or off, which gates nothing, flown fast or refused', async (w) => {
  const transport = await w.transport()
  const hauling = await w.hauling()
  const routes = await w.routes()
  const modules = await w.modules()
  const component = await w.component()
  const graph = modules['jump-graph']
  const rp = modules['route-position']
  const AU = 149600000
  const FAST = 1500
  const SLOW = 10
  const at = (distance, bearing) => ({ xcor: distance * AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * AU * Math.sin(((bearing - 90) * Math.PI) / 180) })
  const rock = (id, distance, bearing, year, extra = {}) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, ...at(distance, bearing), ...extra })
  const MOVING = [rock(1, 1, 90, 8760), rock(2, 2, 0, 17520)]
  const PINNED = [rock(1, 1, 90, 8760, { fixed: 1, fixedParentId: 0 }), rock(2, 2, 0, 17520, { fixed: 1, fixedParentId: 0 })]
  const GAS_GIANT = rock(3, 4, 200, 30000, { bodyClass: 1 })
  const PROXIES = [rock(1, 1, 90, 8760, { fixed: 1, fixedParentId: 3 }), rock(2, 2, 0, 17520, { fixed: 1, fixedParentId: 3 }), GAS_GIANT]
  const moon = (id, parent, km, bearing, year) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 2, trojan: 0, distance: km, bearing, year, eccentricity: 0, direction: 0, parentId: parent.id, parentType: 3, fixed: 0, xcor: parent.xcor + km * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: parent.ycor + km * Math.sin(((bearing - 90) * Math.PI) / 180) })
  const MOONS = [moon(5, MOVING[0], 1e6, 90, 240), moon(6, MOVING[1], 2e6, 0, 480)]
  const point = (id, owner) => Object.freeze({ id, systemId: 1, planetId: owner.id, distance: owner.distance / AU, bearing: (owner.bearing + 60) % 360, xcor: MOVING[owner.parentId - 1].xcor + owner.distance * Math.cos(((owner.bearing + 60 - 90) * Math.PI) / 180), ycor: MOVING[owner.parentId - 1].ycor + owner.distance * Math.sin(((owner.bearing + 60 - 90) * Math.PI) / 180) })
  const POINTS = { 31: point(31, MOONS[0]), 32: point(32, MOONS[1]) }
  const orbitsOf = (rocks, bodyOf = { 7: 1, 8: 2 }, points = {}) => ({ bodies: Object.fromEntries(rocks.map((one) => [one.id, one])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points, hidden: {}, hiddenPoints: {}, bodyOf, problems: [] })
  const claims = (result) => Boolean(result) && result.assumptions.includes(rp.ASSUMPTIONS.propagated)
  const groupsOf = (positions) => [...new Set(instantiate(component, { $store: STORE, data: { positions, state: { loading: false, failed: '', error: '' } } }).groups.map((group) => group.assumption))].sort()
  const codesOf = (positions) => positions.conditions.map((one) => one.code)
  const known = (value) => ({ ...SPEED, value })
  const place = (kind, id, extra = {}) => ({ ...stop(kind, id), colony: COLONY({ PopulationID: id }), ...extra })
  const here = (rocks) => ({ SystemID: 1, Xcor: rocks[0].xcor, Ycor: rocks[0].ycor })
  const there = (rocks) => ({ SystemID: 1, Xcor: rocks[1].xcor, Ycor: rocks[1].ycor })
  const FLEETS = { ...FACTS.fleets, 8: { lastMoveTime: 960000, following: false, orders: 1, anchor: 0 } }
  const WAYPOINTS = { ...FACTS.waypoints, 41: { orbit: 0, point: 0, group: null } }

  // The endpoint kinds. The expectation of a cell is told by the class of its kind: 'inert' never moves, is carried by no body or is a fixed body with no parent (nothing to compare), 'pinned' is a body that moves and no family serves (a refusal that is stated), 'moving' is served, and 'beside' is served beside a fleet whose motion is unknown.
  const KINDS = [
    { name: 'system centres', inert: true, links: LINKS, rocks: MOVING, origin: place('system', 1, { SystemID: 1, Xcor: 0, Ycor: 0 }), destination: place('system', 2, { SystemID: 2, Xcor: 0, Ycor: 0 }) },
    { name: 'jump points', inert: true, links: LINKS, rocks: MOVING, origin: place('jump', 11, { SystemID: 1, Xcor: 1000, Ycor: 0 }), destination: place('jump', 21, { SystemID: 2, Xcor: 0, Ycor: 0 }) },
    { name: 'waypoints held by no body', inert: true, rocks: MOVING, facts: { waypoints: WAYPOINTS }, origin: place('waypoint', 31, here(MOVING)), destination: place('waypoint', 41, there(MOVING)) },
    { name: 'fleets', inert: true, rocks: MOVING, facts: { fleets: FLEETS }, origin: place('fleet', 7, here(MOVING)), destination: place('fleet', 8, there(MOVING)) },
    { name: 'deep-space locations that never move', inert: true, rocks: PINNED, origin: place('body', 1, here(PINNED)), destination: place('body', 2, there(PINNED)) },
    { name: 'deep-space populations at a gas giant', pinned: true, rocks: PROXIES, origin: place('body', 1, here(PROXIES)), destination: place('body', 2, there(PROXIES)) },
    { name: 'asteroids', moving: true, rocks: MOVING, origin: place('body', 1, here(MOVING)), destination: place('body', 2, there(MOVING)) },
    { name: 'colonies', moving: true, rocks: MOVING, origin: place('colony', 7, here(MOVING)), destination: place('colony', 8, there(MOVING)) },
    { name: 'Lagrange points of moons', moving: true, rocks: [...MOVING, ...MOONS], points: POINTS, origin: place('lagrange', 31, { SystemID: 1, Xcor: POINTS[31].xcor, Ycor: POINTS[31].ycor }), destination: place('lagrange', 32, { SystemID: 1, Xcor: POINTS[32].xcor, Ycor: POINTS[32].ycor }) },
    { name: 'an asteroid beside a fleet', beside: true, rocks: MOVING, facts: { fleets: FLEETS }, origin: place('body', 1, here(MOVING)), destination: place('fleet', 8, there(MOVING)) },
  ]
  const MOTIONS = [
    { name: 'motion on', clock: CLOCK },
    { name: 'planet motion off', clock: { ...CLOCK, orbitalMotion: 0 } },
    { name: 'asteroid motion off as the save stores it', clock: { ...CLOCK, orbitalMotionAst: 0 } },
  ]

  // Expected strip modes, whether a comparison was made, whether the time claims positions worked out, and the Route Finder plan and page modes (a one-way plan arrives only at its last stop).
  const QUIET = { strip: 'static', compared: false, flown: false, plan: 'static', shown: 'static' }
  const expectOf = (kind, motion, speed) => {
    if (kind.inert || motion.name === 'planet motion off') {
      return QUIET
    } else if (kind.pinned || speed === SLOW) {
      return { ...QUIET, compared: true }
    }

    return { strip: 'mixed', compared: true, flown: true, plan: kind.beside ? 'static' : 'propagated', shown: kind.beside ? 'static' : 'propagated' }
  }

  // Each kind meets each motion once and each outcome in at least one of its three motions, and each motion meets each outcome with more than one kind: every pair of the three axes.
  const CELLS = KINDS.flatMap((kind, k) => MOTIONS.map((motion, m) => ({ kind, motion, speed: (k + m) % 2 ? SLOW : FAST })))

  const reachOf = (kind) => ({ route: graph.searchRoutes(kind.links || [], [{ SystemID: kind.origin.SystemID, Xcor: kind.origin.Xcor, Ycor: kind.origin.Ycor }], { order: 'jumps' }).toPlace(kind.destination), open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false })
  const factsOf = (kind, motion) => ({ ...FACTS, ...(kind.facts || {}), clock: motion.clock })

  CELLS.forEach(({ kind, motion, speed }) => {
    const label = kind.name + ', ' + motion.name + ', ' + (speed === FAST ? 'flown fast' : 'refused')
    const expected = expectOf(kind, motion, speed)
    const facts = factsOf(kind, motion)
    const orbitFacts = orbitsOf(kind.rocks, { 7: 1, 8: 2 }, kind.points || {})
    const reach = reachOf(kind)

    // Transport: the class row, the fleet row and the strip.
    const ship = HAULER({ MaxSpeed: speed, FleetSpeed: speed, EnginePower: speed / 50, UndamagedEnginePower: speed / 50, UseMaximumSpeed: 0 })
    const run = instantiate(transport, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: facts, orbitFacts, handlingSupport: FULL_OFFICERS, origin: kind.origin, destination: kind.destination, reachOf: () => reach, fuelSites: NO_SITES, fuelReserveRead: NO_RESERVES, fleetShips: [ship] } })
    const classRow = { ...run.runOf({ FleetID: 5, FleetName: 'Convoy', civilian: false }, { ShipClassID: 1, ClassName: 'Freighter', ships: [ship] }, reach, run.endpoints), ...run.safeFields(reach) }

    ;[classRow, ...run.fleetRuns].forEach((row) => {
      assert.equal(row.status, 'ok', label + ': Transport times the row')
      assert.equal(Boolean(row.propagation), expected.compared, label + ': Transport records whether a comparison was made')
      if (row.propagation) {
        assert.equal(row.propagation.moved, expected.flown, label + ': a comparison distinguishes flown and saved positions')
      }

      assert.equal(claims(row.provenance), expected.flown, label + ': Transport time claims positions worked out only when they were')
      assert.ok(!claims(row.pathResult), label + ': Transport saved distance never claims them')
    })
    assert.equal(run.endpointPositions.mode, expected.strip, label + ': Transport strip reads ' + expected.strip)
    assert.equal(groupsOf(run.endpointPositions).includes('propagated'), expected.flown, label + ': Transport strip shows a propagated group only when flown')
    assert.equal(codesOf(run.endpointPositions).includes('propagation-unavailable'), expected.compared && !expected.flown, label + ': Transport reports a refusal only when a comparison was attempted')

    // Route Finder: the plan's legs and detail rows, the plan strip and the page strip.
    const stops = [kind.origin, kind.destination]
    const found = graph.searchRoutes(kind.links || [], [stops[0]], { order: 'jumps' })
    const finder = instantiate(routes, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: facts, orbitFacts, plannedStops: stops, stopKeys: stops.map((one) => one.key), placeByKey: Object.fromEntries(stops.map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => 'System ' + id, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: kind.links || [], lagrangePoints: [], cycle: false, searchOptions: { order: 'jumps' }, speedResult: known(speed), origin: stops[0], routes: found, openRoutes: found, avoidDetails: {}, systems: [{ SystemID: 1, Name: 'One' }, { SystemID: 2, Name: 'Two' }] } })

    assert.equal(finder.plan.positions.mode, expected.plan, label + ': Route Finder plan reads ' + expected.plan)
    assert.equal(finder.shownPositions.mode === 'static', expected.shown === 'static', label + ': Route Finder strip reads ' + expected.shown)
    finder.plan.legs.forEach((leg) => assert.equal(Boolean(leg.positions) && leg.positions.mode !== 'static', expected.plan !== 'static', label + ': Route Finder leg reads propagated only when its arrival was worked out'))
    finder.detailRows.forEach((row) => {
      if (row.km !== null && row.km > 0) {
        assert.equal(claims(row.timeResult), expected.plan !== 'static', label + ': Route Finder running time claims positions worked out only when they were')
        assert.equal(claims(row.totalResult), expected.plan !== 'static', label + ': Route Finder running distance claims them only when they were')
      }
    })
    assert.equal(groupsOf(finder.shownPositions).some((group) => group === 'propagated' || group === 'departure'), expected.plan !== 'static', label + ': Route Finder strip shows a propagated or departure group only when flown')

    if (expected === QUIET) {
      assert.ok(!groupsOf(finder.plan.positions).some((group) => group === 'propagated' || group === 'departure'), label + ': the plan\'s own strip, with nothing that moves, shows neither')
    }
    assert.equal(codesOf(finder.shownPositions).includes('propagation-unavailable'), expected.compared && !expected.flown && !kind.beside, label + ': Route Finder reports a refusal only when a comparison was attempted')
  })

  // Hauling reaches colonies only (a haul between two, a route of orders at two): the colony cells of each motion, flown fast and refused.
  const colonies = KINDS.find((kind) => kind.name === 'colonies')

  MOTIONS.forEach((motion) => {
    ;[FAST, SLOW].forEach((speed) => {
      const label = 'Hauling, colonies, ' + motion.name + ', ' + (speed === FAST ? 'flown fast' : 'refused')
      const expected = expectOf(colonies, motion, speed)
      const rocks = colonies.rocks
      const colony = (id, index) => COLONY({ PopulationID: id, PopName: 'Colony ' + id, Xcor: rocks[index].xcor, Ycor: rocks[index].ycor })
      const order = (id, extra) => ({ FleetID: 5, OrderDelay: 0, ActionName: 'Load', Jumps: 0, MinDistance: 0, ExitSystemID: 1, SystemID: 1, DestinationType: 2, DestinationID: id, MoveActionID: 62, Description: 'Load', PopName: 'Mars', PopulationID: 7, ShuttleCapacity: 1, ServiceNames: 'Spaceport', X: rocks[0].xcor, Y: rocks[0].ycor, ExitX: rocks[0].xcor, ExitY: rocks[0].ycor, ...extra, MoveOrder: id })
      const unload = { ActionName: 'Unload', MoveActionID: 63, Description: 'Unload', PopName: 'Venus', PopulationID: 8, ShuttleCapacity: 0, X: rocks[1].xcor, Y: rocks[1].ycor, ExitX: rocks[1].xcor, ExitY: rocks[1].ycor }
      const haul = { from: colony(7, 0), to: colony(8, 1), km: Math.hypot(rocks[0].xcor - rocks[1].xcor, rocks[0].ycor - rocks[1].ycor), jumps: 0, tonnes: 1100, queue: 100, minerals: [], detour: null }
      const data = { loadErrors: loadErrorsOf(null), positionFacts: factsOf(colonies, motion), orbitFacts: orbitsOf(rocks), handlingSupport: FULL_OFFICERS, fleets: [{ FleetID: 5, FleetName: 'Convoy 5', Ships: 1, CargoCapacity: 1000, ColonistCapacity: 200, ShuttleTechnology: 1.5, Speed: speed, FuelPerHour: 99 }], orders: [order(1), order(2, unload)], fleetShips: [HAULER({ FleetID: 5, FleetName: 'Convoy 5', MaxSpeed: speed, FleetSpeed: speed, EnginePower: speed / 50, UndamagedEnginePower: speed / 50, UseMaximumSpeed: 0 })], plan: { hauls: [haul], unmet: [] }, freighters: [HAULER({ Ships: 2, ClassName: 'Class', ShipClassID: 1, MaxSpeed: speed })], shuttleTechnology: 1.5, mineralDeliveries: {} }
      const vm = instantiate(hauling, { $store: STORE, database: null, GameID: 1, RaceID: 2, data })
      const [planned] = vm.planRows
      const [fleet] = vm.routeRows

      assert.equal(vm.planPositions.mode, expected.strip, label + ': the plan strip reads ' + expected.strip)
      assert.equal(vm.fleetPositions.mode, expected.strip, label + ': the route strip reads ' + expected.strip)
      assert.equal(groupsOf(vm.planPositions).includes('propagated'), expected.flown, label + ': the plan strip shows a propagated group only when flown')
      assert.equal(groupsOf(vm.fleetPositions).includes('propagated'), expected.flown, label + ': the route strip shows a propagated group only when flown')
      planned.estimates.forEach((estimate) => {
        assert.equal(claims(estimate.result), expected.flown, label + ': the haul time claims positions worked out only when they were')
      })
      assert.equal(claims(fleet.results.cycle), expected.flown, label + ': the cycle time claims positions worked out only when they were')
      assert.ok(!claims(planned.pathResult) && !claims(fleet.distanceResult), label + ': the saved distances never claim them')
    })
  })
})

checkFine('pages-hauling', 'Hauling states a repeating route and a planned haul with the positions of their endpoints, and the strips the union of every route and every haul', async (w) => {
  const page = await w.hauling()
  const m = await w.modules()
  const rp = m['route-position']
  const order = (fleet, id, extra = {}) => ({ FleetID: fleet, OrderDelay: 0, ActionName: 'Load', Jumps: 0, MinDistance: 0, X: 10, Y: 5, ExitX: 10, ExitY: 5, ExitSystemID: 1, SystemID: 1, DestinationType: 2, DestinationID: 3, MoveActionID: 62, Description: 'Mars: Load', PopName: 'Mars', PopulationID: 7, ShuttleCapacity: 1, ServiceNames: 'Spaceport', ...extra, MoveOrder: id })
  const orders = [order(5, 1), order(5, 2, { ActionName: 'Unload', MoveActionID: 63, Description: 'Venus: Unload', PopName: 'Venus', PopulationID: 8, ShuttleCapacity: 0, X: 3 * KM, ExitX: 3 * KM }), order(5, 3, { DestinationType: 6, DestinationID: 9, PopulationID: 0, PopName: null, Description: 'Seen again', ActionName: 'Move', MoveActionID: 2, X: 3 * KM + 10, ExitX: 3 * KM + 10 }), order(6, 1, { DestinationType: 6, DestinationID: 10, PopulationID: 0, PopName: null, Description: 'Seen', ActionName: 'Move' })]
  const fleet = (id) => ({ FleetID: id, FleetName: `Cycle ${id}`, Ships: 1, CargoCapacity: 1000, ColonistCapacity: 200, ShuttleTechnology: 1.5, Speed: 300, FuelPerHour: 99 })
  const haul = (from, to) => ({ from: COLONY({ PopulationID: from, PopName: `Colony ${from}` }), to: COLONY({ PopulationID: to, PopName: `Colony ${to}`, Xcor: 3 * KM }), km: 3 * KM, jumps: 1, tonnes: 1100, queue: 100, minerals: [], detour: null })
  const hauls = [haul(7, 8), haul(7, 9)]

  const make = (facts, extra = {}, database = null) => instantiate(page, { $store: STORE, database, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(facts ? null : undefined), positionFacts: facts, handlingSupport: FULL_OFFICERS, fleets: [fleet(5), fleet(6)], orders, fleetShips: [HAULER({ FleetSpeed: 300, UseMaximumSpeed: 0 })], plan: { hauls, unmet: [] }, freighters: [HAULER({ Ships: 2 })], shuttleTechnology: 1.5, mineralDeliveries: {}, ...extra } })
  const vm = make(UNSURE)

  // A route simulation is kept under the delay of its orders and a haul simulation under the path it flies: the same again is the one kept, a change of either is worked out afresh and equals what it is with nothing kept.
  const database = w.caches.hauling().cacheQueries({ query: async () => [[]] })
  const kept = make(UNSURE, {}, database)
  const plain = make(UNSURE)
  const pair = (delay) => [order(5, 1), order(5, 2, { ActionName: 'Unload', MoveActionID: 63, Description: 'Venus: Unload', PopName: 'Venus', PopulationID: 8, ShuttleCapacity: 0, X: 3 * KM, ExitX: 3 * KM, OrderDelay: delay })]
  const handling = { stops: [{ seconds: 0 }, { seconds: 0 }] }
  const sailing = { Speed: 300 }
  const cycleOf = (vm, delay) => vm.simulateRoute(pair(delay), sailing, handling, {})
  const stayed = cycleOf(kept, 0)

  assert.ok(stayed, 'the route is simulated')
  assert.equal(cycleOf(kept, 0), stayed, 'the same orders are kept')
  assert.notEqual(cycleOf(kept, 864000), stayed, 'orders with another delay are not the ones kept')
  assert.deepEqual(asJson(cycleOf(kept, 864000)), asJson(cycleOf(plain, 864000)))

  // The delay of an order is spent before the flight to it, where the fleet is, and the handling of the stop after the arrival: with bodies that move, spending the delay at the stop instead changes the flight.
  const AU = 149600000
  const rock = (id, distance, bearing, year) => Object.freeze({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: distance * AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * AU * Math.sin(((bearing - 90) * Math.PI) / 180) })
  const rocks = [rock(1, 1, 90, 8760), rock(2, 2, 0, 17520)]
  const orbitFacts = { bodies: Object.fromEntries(rocks.map((one) => [one.id, one])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: {} }
  const flying = make(FACTS, { orbitFacts })
  const toRock = (id, extra = {}) => ({ PopulationID: 0, DestinationType: 2, DestinationID: id, PopName: null, Description: `Rock ${id}`, ActionName: 'Move', MoveActionID: 2, X: rocks[id - 1].xcor, Y: rocks[id - 1].ycor, ExitX: rocks[id - 1].xcor, ExitY: rocks[id - 1].ycor, ...extra })
  const bodies = (delay) => [order(5, 1, toRock(1)), order(5, 2, toRock(2, { OrderDelay: delay }))]
  const delayed = flying.simulateRoute(bodies(864000), sailing, handling, {})
  const engine = (delay, wait) => {
    const [one, two] = bodies(0).map((o) => [rp.orderEndpoint({ ...o, label: o.Description }), rp.orderExitEndpoint({ ...o, label: o.Description })])
    const hop = (from, to, extra) => ({ steps: [{ kind: 'fly', SystemID: 1, from, to, via: null }], from, to, leave: to, wait: 0, ...extra })

    return m['route-plan'].simulateCycles({ hops: [hop(one[1], two[0], { delay, wait }), hop(two[1], one[0], {})], facts: { ...FACTS, orbits: orbitFacts }, adapters: rp.ADAPTERS, speed: 300 })
  }

  assert.equal(delayed.annual.status, 'propagated', 'the bodies are moved on')
  assert.deepEqual(delayed.first.km, engine(864000, 0).first.km, 'the delay is spent before the flight')
  assert.notDeepEqual(delayed.first.km, engine(0, 864000).first.km, 'and not as the stop\'s handling after the arrival')

  const moved = haul(7, 8)
  const trip = { tripSeconds: 100, stops: [] }
  const freighter = { MaxSpeed: 1000 }
  const byA = { km: moved.km, jumps: 1, end: ROUTE_BY(moved.to, moved.km, [{ out: 1, in: 2, x: 100, y: 0 }]).end }
  const byB = { km: moved.km, jumps: 1, end: ROUTE_BY(moved.to, moved.km, [{ out: 3, in: 4, x: 900, y: 400 }]).end }
  const hauled = kept.flyHaul(moved, byA, freighter, trip)

  assert.ok(hauled, 'the haul is simulated')
  assert.equal(kept.flyHaul(moved, byA, freighter, trip), hauled, 'the same path is kept')
  assert.notEqual(kept.flyHaul(moved, byB, freighter, trip), hauled, 'another path of the same distance is not the one kept')
  assert.deepEqual(asJson(kept.flyHaul(moved, byB, freighter, trip)), asJson(plain.flyHaul(moved, byB, freighter, trip)))
  assert.notDeepEqual(asJson(plain.flyHaul(moved, byA, freighter, trip)), asJson(plain.flyHaul(moved, byB, freighter, trip)), 'the two paths are not one flight')
  const [row, other] = vm.routeRows
  const forFleet = (id) => orders.filter((one) => one.FleetID === id).flatMap((one) => [rp.orderEndpoint({ ...one, label: one.PopName || one.Description }), rp.orderExitEndpoint({ ...one, label: one.PopName || one.Description })])
  const expected = rp.routePositions(forFleet(5), { facts: UNSURE, adapters: rp.ADAPTERS })

  assert.deepEqual(canonical(row.positions), canonical(expected), 'a repeating route states its orders\' destinations through the gate, the bodies that move as flown to')
  assert.deepEqual(asJson(other.positions), asJson(rp.routePositions(forFleet(6), { facts: UNSURE })))
  assert.ok(row.year, 'the route has a year')
  Object.values(row.results).forEach((result) => statesPositions(result, expected, 'a figure of the route'))
  statesPositions(row.distanceResult, rp.routePositions(forFleet(5), { facts: UNSURE }), 'the route\'s distance')
  assert.equal(row.distanceResult.value, row.route.km)
  assert.ok(vm.fleetPositions.conditions.some((one) => one.code === 'contact-motion'), 'the strip states the unknowns of every route')
  assert.equal(vm.fleetPositions.records.length, new Set([...row.positions.records, ...other.positions.records].map((record) => record.identity.key)).size)

  const ends = (from, to) => rp.routePositions([rp.colonyPlaceEndpoint(from), rp.colonyPlaceEndpoint(to)], { facts: UNSURE })
  const [planned] = vm.planRows

  assert.ok(planned.estimates.length > 0)
  planned.estimates.forEach((estimate) => statesPositions(estimate.result, ends(hauls[0].from, hauls[0].to), 'a haul\'s time per class'))
  planned.estimates.filter((estimate) => estimate.timed).forEach((estimate) => {
    const ends01 = ends(hauls[0].from, hauls[0].to)

    assert.equal(estimate.oneShipResult.value, estimate.oneShipDays, 'the days for one ship are the figure displayed')
    assert.equal(estimate.classResult.value, estimate.classDays, 'and the days of the class')
    ;[estimate.oneShipResult, estimate.classResult].forEach((result) => {
      assert.equal(result.rule.id, 'hauling.haulDays', 'a haul\'s days are worked out by their own rule')
      assert.equal(result.units, 'days')
      statesPositions(result, ends01, 'a haul\'s days to complete')
    })
  })
  assert.ok(planned.best.holds > 1, 'the best class needs more than one hold')
  assert.notEqual(planned.best.oneShipDays, planned.best.tripDays, 'so the days for one ship are not the days of one trip')
  assert.notEqual(planned.best.classDays, planned.best.oneShipDays, 'and the days of the class are not those of one ship')
  assert.equal(planned.best.oneShipResult.value, planned.best.oneShipDays)
  statesPositions(planned.pathResult, ends(hauls[0].from, hauls[0].to), 'a haul\'s distance')
  assert.equal(planned.pathResult.value, hauls[0].km)
  assert.deepEqual(vm.planPositions.records.map((record) => record.identity.key).sort(), ['colony:7', 'colony:8', 'colony:9'], 'the strip states every colony of every haul once')

  const waiting = make(undefined)

  assert.equal(waiting.routeRows[0].positions.ageKnown, false)
  assert.equal(waiting.planPositions.ageKnown, false)
  assert.deepEqual(make(UNSURE, { plan: { hauls: [], unmet: [] } }).planPositions.records, [], 'no strip without a haul')

  assert.equal(row.legResults.length, row.route.legs.length, 'every leg has a result of its own')
  assert.ok(!row.legResults[0].inputs.missing.includes(rp.CONDITIONS['contact-motion']), 'a leg between colonies states none of the contact\'s unknowns')
  assert.ok(row.legResults[1].inputs.missing.includes(rp.CONDITIONS['contact-motion']), 'a leg to the contact does')
  assert.ok(row.legResults[row.legResults.length - 1].inputs.missing.includes(rp.CONDITIONS['contact-motion']), 'and the one back from it')
  statesPositions(planned.best.result, ends(hauls[0].from, hauls[0].to), 'the best class\'s days')
  assert.equal(planned.jumpsResult.value, hauls[0].jumps, 'the jump count result is the haul\'s own figure')
  assert.equal(planned.jumpsResult.rule.id, 'route.jumps', 'the jump count carries its own mark')
  assert.equal(planned.jumpsResult.status, 'confirmed', 'and it does not rest on a position')

  const kinds = [['minerals', 5], ['installations', 3], ['colonists', 100]]
  const delivered = make(UNSURE, { routeRows: [{ year: { trips: 2 }, cargo: { deliveries: kinds.map(([kind, amount]) => ({ PopulationID: 8, kind, name: 'Venus', amount })) }, FleetName: 'Cycle 5', positions: row.positions }] }).deliveryRows

  assert.equal(delivered.length, kinds.length)
  kinds.forEach(([kind, amount]) => {
    const total = delivered.find((one) => one.kind === kind)

    statesPositions(total.result, row.positions, `a delivery total of ${kind}`)
    assert.equal(total.result.value, total.amount, `a delivery total of ${kind} is the figure displayed`)
    assert.equal(total.amount, 2 * amount)
    assert.equal(total.result.units, kind === 'colonists' ? 'colonists/yr' : 't/yr', `a delivery total of ${kind} is in what it counts`)
  })

  // A leg after a transit starts at the order's exit, and the exit joins the route's summary.
  const transit = [order(8, 1), order(8, 2, { DestinationType: 12, DestinationID: 31, PopulationID: 0, PopName: null, Description: 'Jump', ActionName: 'Jump', MoveActionID: 124, Jumps: 1, X: 100, Y: 0, ExitX: 900, ExitY: 0, ExitDestinationID: 32 }), order(8, 3, { DestinationType: 5, DestinationID: 31, PopulationID: 0, PopName: null, Description: 'Held', ActionName: 'Move', MoveActionID: 2, X: 1000, Y: 0, ExitX: 1000, ExitY: 0 })]
  const [crossing] = make(FACTS, { orders: transit, fleets: [fleet(8)] }).routeRows
  const legKeys = crossing.legPositions.map((positions) => positions.records.map((record) => record.identity.key))

  assert.equal(crossing.legPositions.length, crossing.route.legs.length, 'every leg states its own positions')
  assert.deepEqual(legKeys[0], ['colony:7', 'lagrange:31'], 'a leg into the transit ends where the transit starts')
  assert.deepEqual(legKeys[1], ['lagrange:32', 'waypoint:31'], 'the leg after it starts at the far side, not at the point the order went to')
  assert.deepEqual({ ...crossing.legPositions[1].records[0].position }, { SystemID: 1, Xcor: 900, Ycor: 0 }, 'at the exit\'s position')
  assert.deepEqual(crossing.positions.records.map((record) => record.identity.key).sort(), ['colony:7', 'lagrange:31', 'lagrange:32', 'waypoint:31'], 'the exit Lagrange point is in the route\'s summary')
  assert.equal(crossing.legResults[1].status, 'estimated', 'the leg from the exit rests on the Lagrange point\'s clock')

  // The read of the orders names where each order comes out and its survey location.
  const sent = []
  const reader = instantiate(page, { $store: STORE, database: { query: async (sql) => { sent.push(sql); return [[]] } }, GameID: 1, RaceID: 2, data: { loadErrors: {} } })

  await reader.runAsync('orders')

  const asked = sent.find((sql) => /FCT_MoveOrders/.test(sql))

  assert.ok(asked, 'the page reads the orders')
  assert.ok(/\bas ExitDestinationID\b/.test(asked), 'the read gives the identity of the point an order comes out at')
  assert.ok(/\bSurveyLocationID\b/.test(asked), 'and of a survey location')

  const nodes = elementsOf(templateOf(w.text.haulingPage, 'hauling.vue'))
  const slot = (name) => slotsOf(nodes, name).flatMap((one) => marksIn(one).map((mark) => ({ mark, slot: one })))
  const [distanceMark] = slot('item.km').filter(({ mark }) => resultOf(mark) === 'item.pathResult')
  const [jumpsMark] = slot('item.km').filter(({ mark }) => resultOf(mark) === 'item.jumpsResult')

  assert.ok(distanceMark && jumpsMark, 'the distance and the jump count each have a mark')
  assert.ok(!(distanceMark.mark.parent.children || []).some((one) => (one.text || '').includes('item.jumps')), 'the distance mark does not sit with the jump count')
  assert.ok((jumpsMark.mark.parent.children || []).some((one) => (one.text || '').includes('item.jumps')), 'the jump count\'s mark sits with it')
  assert.equal(slot('item.bestSort').filter(({ mark }) => resultOf(mark) === 'item.best.oneShipResult').length, 1, 'the best class\'s days are marked')

  const expanded = slot('expanded-item').map(({ mark }) => resultOf(mark))

  assert.ok(expanded.length >= 3, 'a haul\'s three times per class are marked')
  assert.equal(expanded.filter((one) => one === 'item.legResults[index]').length, 1, 'a leg of a route is marked')
  assert.equal(slot('item.amount').filter(({ mark }) => resultOf(mark) === 'item.result').length, 1, 'a delivery total is marked')

  const waitingPlan = make(undefined).planRows[0]
  const bestMarks = slot('item.bestSort').map(({ mark }) => resultOf(mark))
  const cellsOf = [[bestMarks, { item: waitingPlan }, [waitingPlan.best.oneShipDays]], [expanded.filter((one) => typeof one === 'string' && one.startsWith('estimate.')), { estimate: waitingPlan.estimates.find((one) => one.timed) }, null]]

  assert.deepEqual(bestMarks, ['item.best.oneShipResult'], 'the best class\'s days are marked with the days for one ship')
  assert.equal(expanded.filter((one) => one === 'estimate.oneShipResult').length, 1, 'the days for one ship are marked with their own result')
  assert.equal(expanded.filter((one) => one === 'estimate.classResult').length, 1, 'and the days of a class')
  assert.equal(expanded.filter((one) => one === 'estimate.result').length, 1, 'and the one trip with its own')
  cellsOf.forEach(([expressions, scope, shown]) => expressions.forEach((expression) => {
    const result = evaluated(expression, scopeOf(scope))

    assert.ok(result.inputs.missing.includes(rp.CONDITIONS['clock-unread']), 'a figure of a haul names the unread clock while the read is not in')
    assert.ok(shown === null || shown.includes(result.value), 'and holds the figure displayed')
  }))
})

// ---- Objects a Lagrange point carries ---------------------------------------------------------------------------------
// No save of the line holds an object anchored to a Lagrange point (neither the fixture nor the played save has a fleet, waypoint, wreck, life pod or salvo whose point is above 0), so each witness plants them on a copy of each save, made in the temporary directory and removed after, and reads the copy with the real loaders, the real utilities and the real pages. The saves themselves are never written.
const onCopy = async (save, body) => {
  const file = path.join(root, save.file)

  if (!fs.existsSync(file)) {
    console.log(`SKIP anchor-planted-saves: ${save.file} is not there`)

    return null
  }

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-302-05-'))
  const copy = path.join(directory, path.basename(save.file))

  fs.copyFileSync(file, copy)

  const raw = new sqlite3.Database(copy)

  try {
    return await body(raw)
  } finally {
    await new Promise((resolve) => raw.close(resolve))
    fs.unlinkSync(copy)
    fs.rmdirSync(directory)
  }
}

const runOn = (raw, sql, params = []) => new Promise((resolve, reject) => raw.run(sql, params, (error) => (error ? reject(error) : resolve())))

// How far a fleet that references a point stands from it, in kilometres, where it is planted not to ride it.
const OFF_POINT_KM = 5000

// What is planted on the copy of a save: a Lagrange point of a planet that the game moves (the first, in a system the race has surveyed with two other bodies, whose orbit is rebuilt by the contract), a fleet parked at it, a fleet at it with two move orders to the bodies of its system, a fleet that references it but stands apart, and a waypoint, a wreck, a life pod and a missile salvo at it, with a wreck that stands apart and a salvo of another race. `where` names the save's game and race.
const plantOn = async (raw, save, modules) => {
  const rp = modules['route-position']
  const orbit = modules['orbit-propagation']
  const g = save.gameId
  const r = save.raceId
  const where = { GameID: g, RaceID: r }
  const before = wrapped(raw)
  const clock = (await rp.loadPositionFacts(before, where)).clock
  const candidates = await rowsOf(raw, 'select lp.LagrangePointID as id, lp.SystemID, lp.PlanetID, lp.Xcor, lp.Ycor from FCT_LagrangePoint lp join FCT_SystemBody b on b.SystemBodyID = lp.PlanetID and b.GameID = lp.GameID where lp.GameID = ? and lp.Xcor is not null and lp.SystemID in (select SystemID from FCT_RaceSysSurvey where GameID = ? and RaceID = ?) and b.BodyClass = 1 and b.Eccentricity > 0.05 and b.Year > 0 and (b.FixedBody is null or b.FixedBody = 0) and (select count(*) from FCT_SystemBody o where o.GameID = lp.GameID and o.SystemID = lp.SystemID and o.SystemBodyID != lp.PlanetID and o.BodyClass in (1, 2, 3, 5) and o.Xcor is not null) >= 2 order by lp.LagrangePointID limit 12', g, g, r)
  let point = null

  for (const candidate of candidates) {
    const endpoint = { family: 'lagrange-point', key: `lagrange:${candidate.id}`, id: candidate.id, name: null, SystemID: candidate.SystemID, Xcor: candidate.Xcor, Ycor: candidate.Ycor }
    const orbits = await orbit.loadOrbitFacts(before, where, [endpoint])

    if (!point && rp.positionRecord(endpoint, { facts: { clock, fleets: {}, waypoints: {}, orbits }, adapters: rp.ADAPTERS, at: clock.gameTime + 24 * orbit.STEP_SECONDS }).basis === 'propagated') {
      point = candidate
    }
  }

  assert.ok(point, `${save.file}: a point of a planet the contract moves, in a surveyed system`)

  const bodies = await rowsOf(raw, 'select SystemBodyID as id, BodyClass, Xcor, Ycor from FCT_SystemBody where GameID = ? and SystemID = ? and SystemBodyID != ? and BodyClass in (1, 2, 3, 5) and Xcor is not null order by (Xcor - ?) * (Xcor - ?) + (Ycor - ?) * (Ycor - ?) limit 2', g, point.SystemID, point.PlanetID, point.Xcor, point.Xcor, point.Ycor, point.Ycor)
  const [park, ordered, apart] = (await rowsOf(raw, 'select FleetID from FCT_Fleet where GameID = ? and RaceID = ? order by FleetID limit 3', g, r)).map((row) => row.FleetID)
  const nextOf = async (table, key) => (await rowsOf(raw, `select coalesce(max(${key}), 0) + 1 as id from ${table}`))[0].id
  const ids = { waypoint: await nextOf('FCT_Waypoint', 'WaypointID'), wreck: await nextOf('FCT_Wrecks', 'WreckID'), lifepod: await nextOf('FCT_Lifepods', 'LifepodID'), salvo: await nextOf('FCT_MissileSalvo', 'MissileSalvoID'), order: await nextOf('FCT_MoveOrders', 'MoveOrderID') }
  const at = { Xcor: point.Xcor, Ycor: point.Ycor }
  const off = { Xcor: point.Xcor + OFF_POINT_KM, Ycor: point.Ycor }

  for (const [fleet, standing] of [[park, at], [ordered, at], [apart, off]]) {
    await runOn(raw, 'update FCT_Fleet set SystemID = ?, Xcor = ?, Ycor = ?, OrbitBodyID = 0, OrbitLagrangeID = ?, AnchorFleetID = 0 where FleetID = ? and GameID = ?', [point.SystemID, standing.Xcor, standing.Ycor, point.id, fleet, g])
  }

  await runOn(raw, 'delete from FCT_MoveOrders where GameID = ? and FleetID in (?, ?, ?)', [g, park, ordered, apart])

  for (const [index, body] of bodies.entries()) {
    await runOn(raw, "insert into FCT_MoveOrders (MoveOrderID, GameID, RaceID, FleetID, MoveActionID, MoveOrder, StartSystemID, DestinationType, DestinationID, PopulationID, DestinationItemType, DestinationItemID, MaxItems, OrderDelay, OrbDistance, MinDistance, NewSystemID, NewWarpPointID, Description, Arrived) values (?, ?, ?, ?, 2, ?, ?, 2, ?, 0, 0, 0, 0, 0, 0, 0, ?, 0, 'planted', 0)", [ids.order + index, g, r, ordered, index + 1, point.SystemID, body.id, point.SystemID])
  }

  await runOn(raw, 'insert into FCT_Waypoint (WaypointID, GameID, RaceID, SystemID, OrbitBodyID, OrbitLagrangeID, Xcor, Ycor) values (?, ?, ?, ?, 0, ?, ?, ?)', [ids.waypoint, g, r, point.SystemID, point.id, at.Xcor, at.Ycor])
  await runOn(raw, 'insert into FCT_Wrecks (WreckID, GameID, SystemID, OrbitLagrangeID, Xcor, Ycor) values (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)', [ids.wreck, g, point.SystemID, point.id, at.Xcor, at.Ycor, ids.wreck + 1, g, point.SystemID, point.id, off.Xcor, off.Ycor])
  await runOn(raw, 'insert into FCT_Lifepods (LifepodID, GameID, SystemID, OrbitLagrangeID, Xcor, Ycor) values (?, ?, ?, ?, ?, ?)', [ids.lifepod, g, point.SystemID, point.id, at.Xcor, at.Ycor])
  await runOn(raw, 'insert into FCT_MissileSalvo (MissileSalvoID, GameID, RaceID, SystemID, OrbitLagrangeID, Xcor, Ycor) values (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?)', [ids.salvo, g, r, point.SystemID, point.id, at.Xcor, at.Ycor, ids.salvo + 1, g, r + 1, point.SystemID, point.id, at.Xcor, at.Ycor])

  return { point, bodies, fleets: { park, ordered, apart }, ids, at, off, where }
}

// The game's total distance of the move orders to bodies of the fleet's system with no minimum distance, no new warp point and no jump inside the system: the distance from where the fleet is to the destination of the first order and on from each to the next, each destination being where the save has the body, read by queries of its own.
const orderDistanceOf = async (raw, save, fleet, start) => {
  const orders = await rowsOf(raw, 'select DestinationID from FCT_MoveOrders where FleetID = ? and GameID = ? order by MoveOrder', fleet, save.gameId)
  let position = start
  let total = 0

  for (const { DestinationID } of orders) {
    const [body] = await rowsOf(raw, 'select Xcor, Ycor from FCT_SystemBody where SystemBodyID = ? and GameID = ?', DestinationID, save.gameId)

    total += Math.hypot(position.Xcor - body.Xcor, position.Ycor - body.Ycor)
    position = body
  }

  return total
}

const sameXY = (position) => ({ Xcor: position.Xcor, Ycor: position.Ycor })

// Independent transcription of the game's orbit update, restricted to the planted eccentric planet and its point. Inputs are queried from the copy, not taken from the app's orbit/arrival adapters. A snapshot applies whole calls then one final update call for the remainder; movement arrivals explicitly request their phase's whole-call time.
const sourceOrbitOf = async (raw, save, point) => {
  const [body] = await rowsOf(raw, 'select b.OrbitalDistance as a, b.Bearing as bearing, b.Year as year, b.Eccentricity as e, b.EccentricityDirection as direction, s.Xcor as x, s.Ycor as y from FCT_SystemBody b join FCT_Star s on s.StarID = b.StarID where b.GameID = ? and b.SystemBodyID = ?', save.gameId, point.PlanetID)
  const [lp] = await rowsOf(raw, 'select Distance as a from FCT_LagrangePoint where GameID = ? and LagrangePointID = ?', save.gameId, point.id)
  const au = 149600000
  const xy = (a, bearing) => {
    const theta = (450 - bearing) * Math.PI / 180
    const b = a * Math.sqrt(1 - body.e ** 2)
    const radius = a * b / Math.sqrt((b * Math.cos(theta)) ** 2 + (a * Math.sin(theta)) ** 2)
    const direction = body.direction * Math.PI / 180
    const angle = (bearing - 90) * Math.PI / 180 + direction

    return { Xcor: body.x + (a * body.e * Math.cos(direction) + radius * Math.cos(angle)) * au, Ycor: body.y + (a * body.e * Math.sin(direction) + radius * Math.sin(angle)) * au }
  }

  return (elapsed, length, atPoint = true) => {
    let bearing = body.bearing

    for (let remaining = elapsed; remaining > 0; remaining -= Math.min(length, remaining)) {
      const position = xy(body.a, bearing)
      const radius = Math.hypot(position.Xcor - body.x, position.Ycor - body.y) / au
      const ratio = Math.sqrt(2 / radius - 1 / body.a) / Math.sqrt(1 / body.a)

      bearing = ((bearing - 360 * Math.min(length, remaining) / (body.year * 3600) * ratio) % 360 + 360) % 360
    }
    return xy(atPoint ? lp.a : body.a, atPoint ? (bearing + 60) % 360 : bearing)
  }
}

check('anchor-planted-saves', 'on a copy of each save of the line with objects planted at one of its Lagrange points, read by the real loaders: a fleet parked there is placed at the point\'s position at the save\'s time and stays with it after every whole call, its route\'s distance and time are the sum the game makes of its move orders, a waypoint, a wreck, a life pod and a missile salvo at the point ride it, and what stands apart, or is another race\'s, does not; and Route Finder, Transport and Hauling take the anchored positions as they take the point\'s', async (w) => {
  const modules = await w.modules()
  const rp = modules['route-position']
  const orbit = modules['orbit-propagation']
  const planner = modules['route-plan']
  const graph = modules['jump-graph']
  const routes = await w.routes()
  const transport = await w.transport()
  const hauling = await w.hauling()

  for (const save of [FIXTURE, PLAYED]) {
    await onCopy(save, async (raw) => {
      const label = save.file
      const plant = await plantOn(raw, save, modules)
      const { point, bodies, fleets, ids, at, off, where } = plant
      const database = wrapped(raw)
      const read = await rp.loadPositionFacts(database, where)
      const standing = (family, id, place = at) => ({ family, key: `${family}:${id}`, id, name: `${family} ${id}`, SystemID: point.SystemID, Xcor: place.Xcor, Ycor: place.Ycor })
      const rides = [standing('fleet', fleets.park), standing('waypoint', ids.waypoint), standing('wreck', ids.wreck), standing('lifepod', ids.lifepod), standing('salvo', ids.salvo)]
      const apart = [standing('fleet', fleets.apart, off), standing('salvo', ids.salvo + 1)]
      const ordered = standing('fleet', fleets.ordered)
      const places = bodies.map((body) => ({ family: 'body', key: `body:${body.id}`, id: body.id, name: `body ${body.id}`, SystemID: point.SystemID, Xcor: body.Xcor, Ycor: body.Ycor, group: PICKER_GROUPS[body.BodyClass] }))
      const orbits = await orbit.loadOrbitFacts(database, where, [...rides, ...apart, ordered, ...places])
      const facts = { ...read, orbits }
      const call = orbit.STEP_SECONDS
      const pointPlace = { family: 'lagrange-point', key: `lagrange:${point.id}`, id: point.id, name: null, SystemID: point.SystemID, Xcor: point.Xcor, Ycor: point.Ycor }

      assert.deepEqual(asJson(read.problems), [], `${label}: the planted save reads whole`)

      // What carries what, by the one rule.
      assert.deepEqual([read.fleets[fleets.park], read.fleets[fleets.ordered]].map((one) => [one.riding === true, one.point]), [[true, point.id], [true, point.id]], `${label}: the fleets at the point ride it`)
      assert.ok(!read.fleets[fleets.apart].riding && !read.fleets[fleets.apart].pointInconsistent, `${label}: the fleet that references it and stands apart does not`)
      assert.deepEqual([read.waypoints[ids.waypoint], read.wrecks[ids.wreck], read.lifepods[ids.lifepod], read.salvos[ids.salvo]].map((one) => [one.riding, one.point]), [[true, point.id], [true, point.id], [true, point.id], [true, point.id]], `${label}: a waypoint, a wreck, a life pod and a salvo at the point ride it`)
      assert.equal(read.wrecks[ids.wreck + 1].riding, true, `${label}: a displaced wreck is selected by its point reference`)
      assert.equal(read.salvos[ids.salvo + 1], undefined, `${label}: a salvo of another race is not read`)
      assert.deepEqual(Object.keys(orbits.points).map(Number), [point.id], `${label}: the orbit of the point is read, though no page asked for it`)

      // At the save's time the object is where the point is; after each whole call it is where the point's own record puts the point.
      rides.forEach((object) => {
        const record = rp.positionRecord(object, { facts, adapters: rp.ADAPTERS, at: read.clock.gameTime })

        assert.deepEqual({ ...record.position }, { SystemID: point.SystemID, ...at }, `${label}, ${object.key}: placed at the point's position at the save's time`)
        assert.deepEqual({ ...record.anchor }, { point: point.id }, `${label}, ${object.key}: states the point it rides`)
        assert.ok(record.supported && !record.conditions.includes('wreck-orbit-tie') && !record.conditions.includes('drift-unobserved') && !record.conditions.includes('salvo-unanchored'), `${label}, ${object.key}: held for none of the reasons an unanchored object is`)

        ;[1, 24, 100].forEach((calls) => {
          const time = read.clock.gameTime + calls * call
          const found = rp.positionRecord(object, { facts, adapters: rp.ADAPTERS, at: time })
          const own = rp.positionRecord(pointPlace, { facts, adapters: rp.ADAPTERS, at: time })

          assert.equal(own.basis, 'propagated', `${label}: the point is moved on after ${calls} calls`)
          assert.equal(found.basis, 'propagated', `${label}, ${object.key}: so is the object after ${calls} calls`)
          assert.deepEqual(sameXY(found.position), sameXY(own.position), `${label}, ${object.key}: at the point's own position after ${calls} calls`)
          assert.ok(Math.hypot(found.position.Xcor - at.Xcor, found.position.Ycor - at.Ycor) > 1000, `${label}, ${object.key}: and not at the saved one`)
        })
      })

      const leaving = rp.positionRecord(ordered, { facts, adapters: rp.ADAPTERS, at: read.clock.gameTime + 24 * call })

      assert.equal(leaving.basis, 'static', `${label}: a fleet with queued orders may leave the point, so it is held where it is`)
      assert.equal(leaving.anchor, undefined)
      assert.ok(leaving.conditions.includes('fleet-orders'))

      apart.forEach((object) => {
        const found = rp.positionRecord(object, { facts, adapters: rp.ADAPTERS, at: read.clock.gameTime + 24 * call })

        assert.equal(found.basis, 'static', `${label}, ${object.key}: stays at its saved position`)
        assert.equal(found.anchor, undefined)
        assert.ok(!found.conditions.includes('propagation-unavailable'), `${label}, ${object.key}: and no motion is refused for it`)
      })

      // The route of the fleet with orders, and of the one parked at the same point, from there: the distance and the time are the game's sum over the orders.
      const expected = await orderDistanceOf(raw, save, fleets.ordered, at)
      const speed = 1000
      const stopOf = (object) => stop(object.family, object.id, { SystemID: object.SystemID, Xcor: object.Xcor, Ycor: object.Ycor })
      const bodyStops = places.map((one) => stop('body', one.id, { SystemID: one.SystemID, Xcor: one.Xcor, Ycor: one.Ycor }))
      const options = { cycle: false, jumpPoints: [], facts }

      assert.ok(expected > 0, `${label}: the planted orders are a flight`)
      ;[ordered, rides[0]].forEach((fleet) => {
        const stops = [stopOf(fleet), ...bodyStops]
        const held = planner.planRoute(stops, options)
        const flown = planner.planRoute(stops, { ...options, adapters: rp.ADAPTERS, speed })

        assert.ok(Math.abs(held.km - expected) <= 1e-9 * expected, `${label}, ${fleet.key}: the distance of the route is the sum of its orders (${held.km} against ${expected})`)
        assert.ok(Math.abs(flown.static.km - expected) <= 1e-9 * expected, `${label}, ${fleet.key}: and so is its figure on the saved positions beside the flown one`)
        assert.deepEqual(sameXY(flown.legs[0].start), at, `${label}, ${fleet.key}: it starts at the point's position at the save's time`)
        assert.deepEqual(sameXY(flown.legs[0].positions.records.find((record) => record.identity.key === fleet.key).position), at, `${label}, ${fleet.key}: and is placed there`)
      })

      // Q7 acceptance substitution: there is no stored order distance. The game computes it live and divides by Speed. With orbital movement explicitly off, this saved-order oracle, written from the game's rules, also predicts the actual returned per-leg seconds, not another expression of plan.km.
      for (const fleet of [ordered, rides[0]]) {
        const controlled = planner.planRoute([stopOf(fleet), ...bodyStops], { ...options, facts: { ...facts, clock: { ...facts.clock, orbitalMotion: 0 } }, adapters: rp.ADAPTERS, speed })
        let previous = at
        let expectedSeconds = 0

        controlled.legs.forEach((leg, index) => {
          const body = bodies[index]
          const seconds = Math.hypot(previous.Xcor - body.Xcor, previous.Ycor - body.Ycor) / speed

          assert.ok(Math.abs(leg.seconds - seconds) <= seconds * 1e-9, `${label}, ${fleet.key}: actual leg ${index} seconds match the order/time oracle`)
          expectedSeconds += seconds
          previous = body
        })
        assert.ok(Math.abs(controlled.legs.reduce((sum, leg) => sum + leg.seconds, 0) - expectedSeconds) <= expectedSeconds * 1e-9, `${label}: actual ETA is the sum of the timed orders`)
      }

      // Route Finder takes a leg to an anchored fleet as the leg to its point.
      const searchOptions = { order: 'jumps', lagrangePoints: [] }
      const route = (stops, extra = {}) => instantiate(routes, { $store: STORE, database: null, GameID: save.gameId, RaceID: save.raceId, data: { loadErrors: loadErrorsOf(null), positionFacts: read, orbitFacts: orbits, plannedStops: stops, stopKeys: stops.map((one) => one.key), placeByKey: Object.fromEntries(stops.map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => `System ${id}`, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: [], lagrangePoints: [], cycle: false, searchOptions, speedResult: SPEED, origin: stops[0], routes: graph.searchRoutes([], [stops[0]], searchOptions), openRoutes: graph.searchRoutes([], [stops[0]], searchOptions), avoidDetails: {}, systems: [{ SystemID: point.SystemID, Name: 'One' }], ...extra } })
      const pointStop = stop('lagrange', point.id, { SystemID: point.SystemID, Xcor: point.Xcor, Ycor: point.Ycor })

      ;[rides[0], rides[1], rides[2], rides[3]].forEach((object) => {
        const toObject = route([bodyStops[0], stopOf(object)]).plan
        const toPoint = route([bodyStops[0], pointStop]).plan

        assert.equal(toObject.legs[0].route.km, toPoint.legs[0].route.km, `${label}, Route Finder, ${object.key}: the leg to it is the leg to its point`)
        assert.notEqual(toObject.legs[0].route.km, toObject.legs[0].staticKm, `${label}, Route Finder, ${object.key}: not the leg to where it was saved`)
      })

      // Transport flies a run to an anchored fleet as the run to its point.
      const trip = { handlingSeconds: 0, stops: [], service: { origin: 0, destination: 0 } }
      const placeOf = (kind, id, extra) => ({ kind, key: `${kind}:${id}`, name: `${kind} ${id}`, colony: COLONY(), SystemID: point.SystemID, ...extra })
      const run = (destination) => {
        const origin = placeOf('body', places[0].id, { Xcor: places[0].Xcor, Ycor: places[0].Ycor })
        const reach = { route: graph.searchRoutes([], [{ SystemID: point.SystemID, Xcor: origin.Xcor, Ycor: origin.Ycor }], { order: 'jumps' }).toPlace(destination), open: null, profile: { gates: false, civilian: false }, blockers: [], safe: null, pending: false }
        const vm = instantiate(transport, { $store: STORE, database: null, GameID: save.gameId, RaceID: save.raceId, data: { loadErrors: loadErrorsOf(null), positionFacts: read, orbitFacts: orbits, handlingSupport: FULL_OFFICERS, origin, destination, reachOf: () => reach, fuelSites: NO_SITES, fuelReserveRead: NO_RESERVES, fleetShips: [HAULER({ FleetSpeed: 300, UseMaximumSpeed: 0 })] } })

        return { vm, reach, simulated: vm.simulate(reach, speed, trip) }
      }
      const toFleet = run(placeOf('fleet', fleets.park, { Xcor: at.Xcor, Ycor: at.Ycor }))
      const toLagrange = run(placeOf('lagrange', point.id, { Xcor: point.Xcor, Ycor: point.Ycor }))

      assert.deepEqual(toFleet.vm.orbitEndpoints.map((one) => one.family).sort(), ['body', 'fleet'], `${label}, Transport: the orbit read is asked for an anchored fleet`)
      assert.ok(toFleet.simulated && toLagrange.simulated, `${label}, Transport: the runs are simulated`)
      assert.deepEqual(asJson(toFleet.simulated.annual.flights), asJson(toLagrange.simulated.annual.flights), `${label}, Transport: the flights to a fleet at a point are the flights to the point`)
      assert.ok(toFleet.simulated.first.km.every(Number.isFinite) && toFleet.simulated.first.km[0] !== toFleet.reach.route.km, `${label}, Transport: and not the flights to where it was saved`)
      assert.deepEqual(asJson(toFleet.simulated.first.km), asJson(toLagrange.simulated.first.km), `${label}, Transport: the first cycle is the first cycle to the point`)

      // Hauling flies a repeating route whose orders go to an anchored object as one whose orders go to its point.
      const order = (index, kind, destination) => ({ FleetID: 5, OrderDelay: 0, ActionName: 'Move', Jumps: 0, MinDistance: 0, X: destination.Xcor, Y: destination.Ycor, ExitX: destination.Xcor, ExitY: destination.Ycor, ExitSystemID: point.SystemID, SystemID: point.SystemID, DestinationType: kind.type, DestinationID: kind.id, MoveActionID: 2, Description: kind.name, PopName: null, PopulationID: 0, ShuttleCapacity: 0, ServiceNames: null, MoveOrder: index })
      const sailing = { Speed: 1000 }
      const handling = { stops: [{ seconds: 0 }, { seconds: 0 }] }
      const cycleOf = (kind) => instantiate(hauling, { $store: STORE, database: null, GameID: save.gameId, RaceID: save.raceId, data: { loadErrors: loadErrorsOf(null), positionFacts: read, orbitFacts: orbits, handlingSupport: FULL_OFFICERS, fleets: [], orders: [], fleetShips: [HAULER({ FleetSpeed: 300, UseMaximumSpeed: 0 })], plan: { hauls: [], unmet: [] }, freighters: [HAULER({ Ships: 2 })], shuttleTechnology: 1.5, mineralDeliveries: {} } }).simulateRoute([order(1, kind, kind.at), order(2, { type: 2, id: places[0].id, name: 'body' }, places[0])], sailing, handling, {})
      const pointCycle = cycleOf({ type: 12, id: point.id, name: 'point', at })

      assert.ok(pointCycle && pointCycle.first.km.every(Number.isFinite), `${label}, Hauling: the route to the point is flown`)

      const staticKm = Math.hypot(at.Xcor - places[0].Xcor, at.Ycor - places[0].Ycor)

      assert.ok(pointCycle.first.km.some((km) => Math.abs(km - staticKm) > 1), `${label}, Hauling: a flight to where the point is by then is not the flight to where it was saved`)
      ;[['waypoint', 5, ids.waypoint], ['wreck', 8, ids.wreck], ['lifepod', 7, ids.lifepod], ['fleet', 10, fleets.park]].forEach(([family, type, id]) => {
        const cycle = cycleOf({ type, id, name: family, at })

        assert.deepEqual(asJson(cycle.first.km), asJson(pointCycle.first.km), `${label}, Hauling: a route whose order goes to a ${family} at the point flies as the route to the point`)
        assert.deepEqual(asJson(cycle.annual.flights), asJson(pointCycle.annual.flights), `${label}, Hauling: and so does its year`)
      })
    })
  }
})

check('anchor-waited-visitors', 'real Hauling cycles on both planted copies leave a point-only waypoint visitor at arrival through nonzero waits and delays across orbital calls in both modes; a body arrival assigns an orbit and carries its visitor', async (w) => {
  const modules = await w.modules()
  const rp = modules['route-position']
  const orbit = modules['orbit-propagation']
  const hauling = await w.hauling()

  for (const save of [FIXTURE, PLAYED]) {
    await onCopy(save, async (raw) => {
      const { point, ids, fleets, where, at } = await plantOn(raw, save, modules)
      const sourceAt = await sourceOrbitOf(raw, save, point)
      const database = w.caches.hauling().cacheQueries(wrapped(raw))
      const read = await rp.loadPositionFacts(database, where)
      const fixed = { family: 'waypoint', id: ids.waypoint + 10, key: `waypoint:${ids.waypoint + 10}`, SystemID: point.SystemID, Xcor: at.Xcor + 1e6, Ycor: at.Ycor }
      const waypoint = { family: 'waypoint', id: ids.waypoint, key: `waypoint:${ids.waypoint}`, SystemID: point.SystemID, ...at }
      const wreck = { family: 'wreck', id: ids.wreck, key: `wreck:${ids.wreck}`, SystemID: point.SystemID, ...at }
      const fleet = { family: 'fleet', id: fleets.park, key: `fleet:${fleets.park}`, SystemID: point.SystemID, ...at }
      const orbits = await orbit.loadOrbitFacts(database, where, [waypoint])
      const owner = orbits.bodies[point.PlanetID]
      const body = { family: 'body', id: point.PlanetID, key: `body:${point.PlanetID}`, SystemID: point.SystemID, Xcor: owner.xcor, Ycor: owner.ycor }
      const speed = 1e8
      const orderOf = (index, endpoint, delay, action = 2) => ({ FleetID: 5, OrderDelay: delay, ActionName: 'Move', Jumps: 0, MinDistance: 0, X: endpoint.Xcor, Y: endpoint.Ycor, ExitX: endpoint.Xcor, ExitY: endpoint.Ycor, ExitSystemID: point.SystemID, SystemID: point.SystemID, DestinationType: { body: 2, waypoint: 5, wreck: 8, fleet: 10 }[endpoint.family], DestinationID: endpoint.id, MoveActionID: action, Description: endpoint.key, PopName: null, PopulationID: 0, ShuttleCapacity: 0, ServiceNames: null, MoveOrder: index })

      for (const mode of [1, 0]) {
        const length = 1800
        const clock = { ...read.clock, orbitalMotion: 1, orbitalMovementInSubPulse: mode }
        const positionFacts = { ...read, clock, waypoints: { ...read.waypoints, [fixed.id]: { orbit: 0, point: 0 } } }
        const vm = instantiate(hauling, { $store: STORE, database, GameID: save.gameId, RaceID: save.raceId, data: { loadErrors: loadErrorsOf(null), positionFacts, orbitFacts: orbits, handlingSupport: FULL_OFFICERS, fleets: [], orders: [], fleetShips: [HAULER()], plan: { hauls: [], unmet: [] }, freighters: [HAULER()], shuttleTechnology: 1.5, mineralDeliveries: {} } })

        // The harness reevaluates computed getters on every read; retain the same position-read identity that Vue caches until its inputs change.
        const positionRead = vm.positionRead

        vm.positionRead = positionRead

        for (const [wait, delay] of [[length * 2.5, 0], [0, length * 2.5], [length, length * 2]]) {
          // Nonzero-time Salvage (107) copies wreck associations. The game copies stationary fleet associations for all nine listed actions, including the three ordnance-hub actions.
          for (const [destination, action, carries] of [[waypoint, 2, false], [body, 2, true], [wreck, 107, wait > 0], [wreck, 151, false], [fleet, 2, false], ...[191, 192, 194, 210, 224, 230, 231, 233, 234].map((action) => [fleet, action, true])]) {
            const sourceArrival = mode ? sourceAt(length, length, destination !== body) : destination
            const firstKm = Math.hypot(sourceArrival.Xcor - fixed.Xcor, sourceArrival.Ycor - fixed.Ycor)
            const arrivalTime = firstKm / speed
            const leaveTime = arrivalTime + wait + delay
            const sourceDeparture = carries ? sourceAt(leaveTime, length, destination !== body) : sourceArrival
            const returnKm = Math.hypot(sourceDeparture.Xcor - fixed.Xcor, sourceDeparture.Ycor - fixed.Ycor)
            const result = vm.simulateRoute([orderOf(1, fixed, delay), orderOf(2, destination, 0, action)], { Speed: speed }, { stops: [{ seconds: 0 }, { seconds: wait }] }, {})
            const label = `${save.file}, mode ${mode}, ${destination.family}, action ${action}, wait ${wait}, delay ${delay}`

            assert.ok(result, `${label}: real page returns a cycle`)
            assert.ok(Math.abs(result.first.km[0] - firstKm) < 1e-4, `${label}: arrival uses the game's movement phase`)
            assert.ok(Math.abs(result.first.km[1] - returnKm) < 1e-4, `${label}: departure follows the visitor association, not the destination's motion`)
            assert.ok(Math.abs(result.first.seconds - (firstKm / speed + wait + delay + returnKm / speed)) < 1e-4, `${label}: actual cycle seconds include the departure in the game's order`)
            if (!carries) {
              const wronglyCarried = sourceAt(leaveTime, length)

              assert.ok(Math.abs(returnKm - Math.hypot(wronglyCarried.Xcor - fixed.Xcor, wronglyCarried.Ycor - fixed.Ycor)) > 1, `${label}: carrying the visitor would change its departure`)
            }
          }
        }
        for (const destination of [wreck, fleet]) {
          const unread = vm.simulateRoute([orderOf(1, fixed, 0), orderOf(2, destination, 0, null)], { Speed: speed }, { stops: [{ seconds: 0 }, { seconds: length * 2.5 }] }, {})

          assert.ok(unread.annual.reasons.includes('visitor-association-unread'), `${save.file}, mode ${mode}, ${destination.family}: unread arrival action is disclosed, not assumed`)
          assert.ok(unread.first.positions.conditions.some((condition) => condition.code === 'visitor-association-unread'), 'the first cycle also discloses the unknown visitor association')
        }
      }
    })
  }
})

check('anchor-pages', 'each page asks for the orbit of what a Lagrange point may carry: Route Finder, Transport and Hauling list the fleets, waypoints, wrecks, life pods and salvos of their stops and orders with the bodies and points, and not a contact', async (w) => {
  const modules = await w.modules()
  const rp = modules['route-position']
  const graph = modules['jump-graph']
  const families = ['body', 'colony', 'fleet', 'lagrange-point', 'lifepod', 'salvo', 'waypoint', 'wreck']

  assert.deepEqual([...rp.ORBIT_FAMILIES].sort(), families, 'the families whose orbits are read')

  // Route Finder
  const routes = await w.routes()
  const stops = [stop('colony', 7), stop('fleet', 13), stop('waypoint', 38), stop('wreck', 61), stop('lifepod', 62), stop('contact', 9), stop('body', 3), stop('jump', 11)]
  const searchOptions = { order: 'jumps', lagrangePoints: LAGRANGE }
  const finder = instantiate(routes, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: FACTS, plannedStops: stops, stopKeys: stops.map((one) => one.key), placeByKey: Object.fromEntries(stops.map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => `System ${id}`, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: LINKS, lagrangePoints: LAGRANGE, cycle: false, searchOptions, speedResult: SPEED, origin: stops[0], routes: graph.searchRoutes(LINKS, [stops[0]], searchOptions), openRoutes: graph.searchRoutes(LINKS, [stops[0]], searchOptions), avoidDetails: {}, systems: [{ SystemID: 1, Name: 'One' }, { SystemID: 2, Name: 'Two' }] } })

  assert.deepEqual(finder.orbitEndpoints.filter((one) => one.family !== 'lagrange-point').map((one) => one.key).sort(), ['body:3', 'colony:7', 'fleet:13', 'lifepod:62', 'waypoint:38', 'wreck:61'], 'Route Finder asks for its anchorable stops, and not a contact or a jump point')

  // Transport
  const transport = await w.transport()
  const place = (kind, id) => ({ kind, key: `${kind}:${id}`, name: `${kind} ${id}`, colony: COLONY(), SystemID: 1, Xcor: 10, Ycor: 5 })
  const viewOf = (origin, destination) => instantiate(transport, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: FACTS, handlingSupport: FULL_OFFICERS, origin, destination, reachOf: () => ({ route: null }), fuelSites: NO_SITES, fuelReserveRead: NO_RESERVES, fleetShips: [HAULER()] } })

  ;['fleet', 'waypoint', 'wreck', 'lifepod'].forEach((kind) => {
    assert.deepEqual(viewOf(place('colony', 7), place(kind, 13)).orbitEndpoints.map((one) => one.family).sort(), ['colony', kind].sort(), `Transport asks for the orbit of a ${kind} destination`)
  })
  assert.deepEqual(viewOf(place('colony', 7), place('contact', 9)).orbitEndpoints.map((one) => one.family), ['colony'], 'and not of a contact')

  // Hauling
  const hauling = await w.hauling()
  const order = (type, id, extra = {}) => ({ FleetID: 5, OrderDelay: 0, ActionName: 'Move', Jumps: 0, MinDistance: 0, X: 1, Y: 1, ExitX: 1, ExitY: 1, ExitSystemID: 1, SystemID: 1, DestinationType: type, DestinationID: id, MoveActionID: 2, Description: `order ${type}`, PopName: null, PopulationID: 0, ShuttleCapacity: 0, ServiceNames: null, MoveOrder: id, ...extra })
  const hauler = instantiate(hauling, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(null), positionFacts: FACTS, handlingSupport: FULL_OFFICERS, fleets: [], orders: [order(5, 38), order(8, 61), order(7, 62), order(10, 13), order(6, 9)], fleetShips: [HAULER()], plan: { hauls: [], unmet: [] }, freighters: [HAULER()], shuttleTechnology: 1.5, mineralDeliveries: {} } })

  assert.deepEqual([...new Set(hauler.orbitEndpoints.map((one) => one.key))].sort(), ['fleet:13', 'lifepod:62', 'waypoint:38', 'wreck:61'], 'Hauling asks for the orbit of an order\'s destination that a point may carry, and not of a contact')
})

check('anchor-lagrange-mode', 'Route Finder shows the Lagrange mode of the route\'s fleet beside its route options, the game\'s own name for it (Manual, Plotted or Dynamic) with what it does to the route\'s orders and whether the fleet rides a point, and shows nothing for a route with no fleet, with the facts not read or for a fleet the facts lack', async (w) => {
  const modules = await w.modules()
  const rp = modules['route-position']
  const graph = modules['jump-graph']
  const routes = await w.routes()
  const searchOptions = { order: 'jumps', lagrangePoints: LAGRANGE }
  const facts = { ...FACTS, fleets: { ...FACTS.fleets, 13: { ...FACTS.fleets[13], riding: true }, 5: { ...FACTS.fleets[5], mode: 'manual', point: 0 }, 7: { ...FACTS.fleets[7], mode: 'dynamic', point: 0 }, 9: { lastMoveTime: 960000, following: false, orders: 0, anchor: 0, mode: 'dynamic', point: 0 }, 10: { ...FACTS.fleets[5], mode: null, point: 0 } } }
  const fleetStop = (id, name) => stop('fleet', id, { name: `${name} (place)`, fleet: { FleetID: id, FleetName: name } })
  const mars = stop('colony', 7, { name: 'Mars' })
  const view = (routeFleet, positionFacts, stops) => instantiate(routes, { $store: STORE, database: null, GameID: 1, RaceID: 2, data: { loadErrors: loadErrorsOf(positionFacts ? null : undefined), positionFacts, routeFleet, plannedStops: [mars], stopKeys: [mars.key], placeByKey: Object.fromEntries(stops.map((one) => [one.key, one])), extra: {}, lazyState: {}, legNotes: {}, systemNameOf: (id) => `System ${id}`, pointName: () => 'a point', lagrangeName: () => 'a Lagrange point', jumpPoints: LINKS, lagrangePoints: LAGRANGE, cycle: false, searchOptions, speedResult: SPEED, origin: mars, routes: graph.searchRoutes(LINKS, [mars], searchOptions), openRoutes: graph.searchRoutes(LINKS, [mars], searchOptions), avoidDetails: {}, systems: [{ SystemID: 1, Name: 'One' }, { SystemID: 2, Name: 'Two' }] } })
  const places = [fleetStop(13, 'Rider'), fleetStop(5, 'Idle'), fleetStop(7, 'Busy'), fleetStop(15, 'Left')]

  // The words, from the record of the fleet.
  const words = (id) => rp.lagrangeWords(rp.positionRecord({ family: 'fleet', key: `fleet:${id}`, id, name: 'f', SystemID: 1, Xcor: 1, Ycor: 1 }, { facts }))
  const rider = words(13)
  const manual = words(5)
  const dynamic = words(7)
  const free = words(9)

  assert.equal(rider.mode, 'Plotted', 'the mode is the game\'s LagrangeStatus')
  assert.equal(rider.riding, true)
  assert.equal(manual.mode, 'Manual')
  assert.equal(manual.riding, false)
  assert.equal(dynamic.mode, 'Dynamic')
  assert.equal(rp.lagrangeWords(null), null)
  assert.equal(free.mode, 'Dynamic')
  assert.equal(rp.lagrangeWords({}), null, 'a record with no Lagrange facts has none to show')
  assert.equal(words(10).mode, null, 'a mode the save does not record is not guessed')

  // The page, in the Options panel's own element.
  const nodes = elementsOf(templateOf(w.text.routesPage, 'routes.vue'))
  const [block] = nodes.filter((node) => node.attrsList.some((attr) => attr.name === 'data-fleet-lagrange'))
  const shown = (vm) => {
    const scope = new Proxy({}, { has: (_target, key) => key === '_s' || (typeof key === 'string' && key in vm), get: (_target, key) => (key === '_s' ? (value) => (value === null || value === undefined ? '' : String(value)) : typeof key === 'symbol' ? undefined : vm[key]) })

    const on = Boolean(evaluated(block.if, scope))
    const words = (node) => node.children.map((child) => (child.type === 2 ? evaluated(child.expression, scope) : child.text)).join('')

    return { block: on, line: on ? words(block.children[0]) : null }
  }

  assert.ok(block, 'the panel has the Lagrange mode block')
  assert.ok(block.parent && elementsOf(block.parent).some((node) => node.tag === 'v-checkbox'), 'beside the route options the panel holds')

  const riderView = view('fleet:13', facts, places)
  const shownRider = shown(riderView)

  assert.deepEqual([riderView.routeFleetLagrange.name, riderView.routeFleetLagrange.mode, riderView.routeFleetLagrange.riding], ['Rider', 'Plotted', true])
  assert.equal(shownRider.block, true)
  assert.ok(shownRider.line.includes(rider.mode) && shownRider.line.includes(riderView.routeFleetLagrange.name))
  const idle = shown(view('fleet:5', facts, places))

  assert.ok(idle.line.includes('Idle') && idle.line.includes(manual.mode), 'the actual fleet and its game mode are rendered')
  assert.equal(view(null, facts, places).routeFleetLagrange, null, 'no fleet, nothing shown')
  assert.equal(shown(view(null, facts, places)).block, false)
  assert.equal(view('fleet:13', undefined, places).routeFleetLagrange, null, 'the facts not in, nothing shown')
  assert.equal(shown(view('fleet:13', undefined, places)).block, false)
  assert.equal(view('fleet:13', { ...facts, fleets: {} }, places).routeFleetLagrange, null, 'a fleet the facts lack has nothing to show')
  assert.equal(view('fleet:13', facts, places.map((one) => ({ ...one, fleet: undefined }))).routeFleetLagrange, null, 'a place that is not a fleet row, nothing')
})

// ---- Faults ----------------------------------------------------------------------------------------------------------
// Each plants one change in one source, and the checks named must fail on it. [label, target, text, replacement, the checks that must fail]
const AGE = 'let age = gameClock && isTime(state.observedAt) ? gameClock.gameTime - state.observedAt : null'

/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  ['an age is not worked out', 'position', AGE, 'let age = gameClock && isTime(state.observedAt) ? 0 : null', ['legs-own-age']],
  ['an age that is not read is 0', 'position', AGE, 'let age = gameClock && isTime(state.observedAt) ? gameClock.gameTime - state.observedAt : 0', ['clock-unread']],
  ['a position dated after the game time still has an age', 'position', 'if (age !== null && age < 0) {', 'if (false) {', ['clock-unread']],
  ['queued orders are not said', 'position', 'if (found.orders > 0) {', 'if (false) {', ['legs-own-age']],
  ['a fleet with orders is taken as idle', 'position', 'moves: mayMove ? null : isTime(found.lastMoveTime) ? false : null', 'moves: false', ['legs-own-age']],
  ['a contact is not dated by its last update', 'position', 'observedAt: isTime(endpoint.lastUpdate) ? endpoint.lastUpdate : null, moves: null, assumption: \'contact-held\'', 'observedAt: null, moves: null, assumption: \'contact-held\'', ['legs-own-age']],
  ['a contact seen earlier is supported', 'position', ' && !conditions.includes(\'stale-contact\')', '', ['legs-own-age']],
  ['a fleet at its body\'s position takes the fleet clock', 'position', 'return { clock: \'body\', observedAt: bodyClockOf(facts) ? facts.clock.gameTime : null, moves: mayMove', 'return { clock: \'fleet\', observedAt: bodyClockOf(facts) ? facts.clock.gameTime : null, moves: mayMove', ['legs-own-age']],
  ['an unrecorded motion switch is taken as moving', 'position', 'if (moves === null && clock) {', 'if (false) {', ['motion-switch']],
  ['a switch that is off is taken as moving', 'position', 'const planets = switchOf(clock && clock.orbitalMotion)', 'const planets = switchOf(clock && clock.orbitalMotion) === false ? true : switchOf(clock && clock.orbitalMotion)', ['motion-switch']],
  ['a life pod is supported', 'position', 'spec.supported !== false', 'true', ['motion-switch']],
  ['the gate ignores the adapters', 'position', 'typeof adapters[family] === \'function\' ? POSITION_BASIS.PROPAGATED : POSITION_BASIS.STATIC', 'POSITION_BASIS.STATIC', ['gate-adapter']],
  ['a failing adapter is not said', 'position', 'const kept = [...new Set([...base.conditions, \'propagation-unavailable\', ...(found && Array.isArray(found.reasons) ? found.reasons : [])])]', 'const kept = base.conditions', ['gate-adapter']],
  ['a failing adapter leaves the record propagated', 'position', 'return Object.freeze({ ...base, conditions: kept, ...(found && found.details ? { details: found.details } : {}), unknown: true })', 'return Object.freeze({ ...base, basis: POSITION_BASIS.PROPAGATED, conditions: kept, unknown: true })', ['gate-adapter']],
  ['an adapter lifts what is not supported', 'position', 'supported: supported && found.supported !== false', 'supported: found.supported !== false', ['gate-adapter']],
  ['the mode is always static', 'position', 'return propagated === 0 ? ROUTE_MODE.STATIC : propagated === subjects.length ? ROUTE_MODE.PROPAGATED : ROUTE_MODE.MIXED', 'return ROUTE_MODE.STATIC', ['gate-adapter']],
  ['a place that never moves takes part in the mode whatever an adapter did for it', 'position', 'const subjects = records.filter((record) => record.moves !== false && !record.departure)', 'const subjects = records.filter((record) => (record.moves !== false || record.basis === POSITION_BASIS.PROPAGATED) && !record.departure)', ['gate-adapter']],
  ['a switch that is off leaves a body undecided', 'position', 'const moves = planets === false || group === \'static\' ? false : kindGroup(group) === \'unknown\' ? null : planets', 'const moves = group === \'static\' ? false : planets === false ? null : kindGroup(group) === \'unknown\' ? null : planets', ['motion-switch']],
  ['a throwing adapter is reported propagated', 'position', '} catch (error) {\n      found = null\n    }', '} catch (error) {\n      found = { position: base.position, observedAt: base.observedAt, conditions: [] }\n    }', ['gate-adapter']],
  ['a propagated position loses its signed age', 'position', 'age: clock ? clock.gameTime - found.observedAt : null, supported:', 'age: clock ? Math.abs(clock.gameTime - found.observedAt) : null, supported:', ['gate-adapter']],
  ['a position ahead of the game reads as current', 'position', '} else if (seconds === 0) {', '} else if (seconds <= 0) {', ['gate-adapter']],
  ['the summary lists the conditions of the first endpoint only', 'position', 'const codes = [...new Set(records.flatMap((record) => record.conditions))].sort()', 'const codes = [...new Set(records.slice(0, 1).flatMap((record) => record.conditions))].sort()', ['same-gate', 'legs-own-age']],
  ['a place is listed once for each stop', 'position', 'if (!kept) {\n      byKey.set(key, record)', 'if (!kept) {\n      byKey.set(`${key}#${byKey.size}`, record)', ['same-gate']],
  ['an order that names a colony is its body', 'position', 'const colony = order.PopulationID > 0', 'const colony = false', ['same-gate']],
  ['a Lagrange point is not keyed', 'position', 'key: point.LagrangePointID ? place.lagrange(point.LagrangePointID) : `lagrange:${point.SystemID}:${point.Xcor}:${point.Ycor}`', 'key: `lagrange:${point.SystemID}`', ['same-gate']],
  ['a caveat is stated with nothing to caveat', 'position', 'if (!result || !positions || !positions.caveat) {', 'if (!result || !positions) {', ['result-caveat']],
  ['an unavailable result is raised to an estimate', 'position', 'if (result.status === \'unavailable\') {', 'if (false) {', ['result-caveat']],
  ['a result is only assumed on uncertain positions', 'position', 'status: weakestStatus([result.status, \'estimated\'])', "status: 'assumed'", ['result-caveat', 'same-gate']],
  ['what is missing is not named', 'position', 'inputs: { present: result.inputs.present, missing: [...result.inputs.missing, ...positions.missing] }', 'inputs: { present: result.inputs.present, missing: result.inputs.missing }', ['result-caveat', 'same-gate']],
  ['a fleet is found by the wrong key', 'position', 'facts.fleets ? facts.fleets[endpoint.id] : null', 'facts.fleets ? facts.fleets[endpoint.key] : null', ['legs-own-age']],
  ['a fleet beside its body follows it', 'position', ' and FCT_SystemBody.Ycor = FCT_Fleet.Ycor', '', ['loader-schema']],
  ['the fleets of every race are read', 'position', ' and FCT_Fleet.RaceID = :RaceID', '', ['loader-schema']],
  ['the orders of every game are counted', 'position', ' and FCT_MoveOrders.GameID = FCT_Fleet.GameID)', ')', ['loader-schema']],
  ['the plan ignores the positions in its distance', 'plan', 'km: withPositions(made(\'route.distanceKm\', plan.km), plan.positions)', 'km: made(\'route.distanceKm\', plan.km)', ['same-gate', 'result-caveat', 'pages-routes']],
  ['the plan caveats its jumps', 'plan', 'jumps: made(\'route.jumps\', plan.jumps)', 'jumps: withPositions(made(\'route.jumps\', plan.jumps), plan.positions)', ['result-caveat', 'pages-routes']],
  ['a leg leaves out the Lagrange points it jumps between', 'plan', ', ...viaEndpoints(route)], { facts, adapters: NO_ADAPTERS })', '], { facts, adapters: NO_ADAPTERS })', ['same-gate']],
  ['a leg is not given the facts', 'plan', ', ...viaEndpoints(route)], { facts, adapters: NO_ADAPTERS })', ', ...viaEndpoints(route)], { adapters: NO_ADAPTERS })', ['same-gate']],
  ['a leg is given the adapters the plan was handed', 'plan', 'const held = walkPlan(stops, { cycle, jumpPoints, facts, options, timing, flight: null })', 'const held = walkPlan(stops, { cycle, jumpPoints, facts, options, timing, flight: flightOf({ facts, adapters, speed }) })', ['same-gate']],
  ['the plan states only its first leg', 'plan', 'summarisePositions(legs.flatMap((leg) => (leg.positions ? leg.positions.records : [])), { merge: true })', 'summarisePositions(legs.slice(0, 1).flatMap((leg) => (leg.positions ? leg.positions.records : [])), { merge: true })', ['same-gate']],
  ['a running distance leaves out the positions', 'plan', 'value: total, inputs: { present: ROUTE_INPUTS } }), positions)', 'value: total, inputs: { present: ROUTE_INPUTS } }))', ['same-gate', 'result-caveat']],
  ['a distance leaves out the positions', 'plan', ': unavailable({ rule: \'route.distanceKm\', missing: [missing] }), positions)', ': unavailable({ rule: \'route.distanceKm\', missing: [missing] }))', ['same-gate', 'result-caveat']],
  ['the read is tracked under another key', 'mixin', 'get: tracked(\'positionFacts\',', 'get: tracked(\'positionRead\',', ['optional-read']],
  ['the read is made for no race', 'mixin', 'return loadPositionFacts(database, { GameID, RaceID })', 'return loadPositionFacts(database, { GameID, RaceID: 2 })', ['optional-read']],
  ['the read holds back the state of a read that has failed', 'mixin', 'failed: joinLabels(failed.map(([key]) => POSITION_LABELS[key]))', 'failed: \'\'', ['optional-read']],
  ['the facts are used while the read is not in', 'mixin', 'if (this.loadErrors.positionFacts !== null) {', 'if (false) {', ['optional-read']],
  ['Route Finder does not label the read', 'routesPage', '  ...POSITION_LABELS,\n', '', ['optional-read']],
  ['Route Finder waits for the read', 'routesPage', '...POSITION_INPUTS', '', ['optional-read']],
  ['Transport does not label the read', 'transportPage', '  ...POSITION_LABELS,\n', '', ['optional-read']],
  ['Transport waits for the read', 'transportPage', '...POSITION_INPUTS', '', ['optional-read']],
  ['Hauling spends an order\'s delay after the arrival', 'haulingPage', 'delay: order.OrderDelay || 0, wait: handling.stops[index].seconds, transit', 'wait: handling.stops[index].seconds + (order.OrderDelay || 0), transit', ['pages-hauling']],
  ['Hauling keeps a route simulation without the delay', 'haulingPage', 'hop.leave.key, hop.action, hop.delay, hop.wait', 'hop.leave.key, hop.action, hop.wait', ['pages-hauling']],
  ['Hauling keeps a haul simulation without its path', 'haulingPage', 'route.km, pathKey(steps), wait(\'origin\')', 'route.km, wait(\'origin\')', ['pages-hauling']],
  ['Transport keeps a run simulation without its path', 'transportPage', 'reach.route.km, path, this.useLagrange', 'reach.route.km, this.useLagrange', ['pages-transport']],
  ['Hauling\'s delivery total keeps the first fleet\'s record of a stop', 'haulingPage', 'summarisePositions(records, { merge: true })', 'summarisePositions(records)', ['pages-hauling-mixed']],
  ['Route Finder\'s running total keeps the first leg\'s record of a body', 'routesPage', 'const passed = summarisePositions(flown, { merge: true })', 'const passed = summarisePositions(flown)', ['pages-routes-mixed']],
  ['Hauling states a haul\'s distance with the positions of its flights', 'haulingPage', 'withPositions(this.avoid.active ? pathResult({ km: haul.km }, this.avoid) : distanceResult(haul.km), positions)', 'withPositions(this.avoid.active ? pathResult({ km: haul.km }, this.avoid) : distanceResult(haul.km), flights.length ? flights[0].flown.annual.positions : positions)', ['pages-saved-distance']],
  ['Hauling states a route\'s distance with the positions of its flights', 'haulingPage', "withPositions(ofRule({ rule: 'hauling.routeDistance', value: route.km }), savedPositions)", "withPositions(ofRule({ rule: 'hauling.routeDistance', value: route.km }), positions)", ['pages-saved-distance']],
  ['Hauling\'s plan strip leaves out the saved positions of the distances', 'haulingPage', 'this.planRows.flatMap((row) => row.savedRecords))', '[])', ['pages-saved-distance']],
  ['Hauling\'s route strip leaves out the saved positions of the distances', 'haulingPage', 'this.routeRows.flatMap((row) => row.savedPositions.records))', '[])', ['pages-saved-distance']],
  ['Transport states a fleet\'s distance with the positions of its flight', 'transportPage', 'const run = { ...base, ...this.safeFields(reach), ...this.ledgerFields(ledger, stage), status,', 'const run = { ...base, ...this.safeFields(reach), ...this.ledgerFields(ledger, stage), pathResult: withPositions(pathResult(reach.route, this.avoid), positions), status,', ['pages-saved-distance']],
  ['Transport\'s strip leaves out the saved positions of the distances', 'transportPage', 'withSavedComparison(flown, [...ends.records, ...saved])', 'withSavedComparison(flown, [...ends.records])', ['pages-position-matrix']],
  ['Hauling\'s plan strip lets a saved distance replace a flown colony', 'haulingPage', 'return withSavedComparison(this.planRows.flatMap((row) => row.positionRecords), this.planRows.flatMap((row) => row.savedRecords))', 'return summarisePositions([...this.planRows.flatMap((row) => row.positionRecords), ...this.planRows.flatMap((row) => row.savedRecords)], { merge: true })', ['pages-saved-distance']],
  ['Hauling\'s route strip lets a saved distance replace a flown stop', 'haulingPage', 'return withSavedComparison(this.routeRows.flatMap((row) => row.positions.records), this.routeRows.flatMap((row) => row.savedPositions.records))', 'return summarisePositions([...this.routeRows.flatMap((row) => row.positions.records), ...this.routeRows.flatMap((row) => row.savedPositions.records)], { merge: true })', ['pages-saved-distance']],
  ['Transport\'s strip lets a saved distance replace a flown endpoint', 'transportPage', 'return withSavedComparison(flown, [...ends.records, ...saved])', 'return withSavedComparison([...flown, ...ends.records, ...saved], [])', ['pages-saved-distance']],
  ['Route Finder\'s strip lets a table row replace a flown stop', 'routesPage', 'return withSavedComparison(this.plan.positions.records, this.distanceRows.flatMap((row) => (row.positions ? row.positions.records : [])))', 'return summarisePositions([...this.plan.positions.records, ...this.distanceRows.flatMap((row) => (row.positions ? row.positions.records : []))], { merge: true })', ['pages-routes-mixed']],
  ['a saved comparison replaces the simulated record of its endpoint', 'position', "${record.identity.key}${record.comparison ? '|saved' : ''}`", '${record.identity.key}`', ['pages-saved-distance', 'pages-routes-mixed']],
  ['a page strip keeps the first simulation\'s record of an endpoint', 'position', 'return summarisePositions([...simulated, ...saved].map(beside), { merge: true })', 'return summarisePositions([...simulated, ...saved].map(beside))', ['pages-hauling-mixed', 'pages-transport-mixed']],
  ['a saved departure is labelled propagated', 'position', 'if (found.departure) {', 'if (false) {', ['pages-routes-matrix']],
  ['a saved departure counts toward the strip\'s mode', 'position', 'record.moves !== false && !record.departure', 'record.moves !== false', ['pages-routes-matrix']],
  ['a refusal is counted against a saved departure', 'plan', 'const refused = (record) => record.basis !== POSITION_BASIS.PROPAGATED && !record.departure', 'const refused = (record) => record.basis !== POSITION_BASIS.PROPAGATED', ['pages-position-matrix']],
  ['Transport drops the comparison of a class row beyond the tank', 'transportPage', 'const timed = works || status === \'range\'', 'const timed = works', ['pages-position-matrix']],
  ['Transport drops the comparison of a fleet row beyond the tank', 'transportPage', '      const timed = runs\n      const left = ', '      const timed = works\n      const left = ', ['pages-position-matrix']],
  ['Transport counts the throughput of a row beyond the tank', 'transportPage', 'const throughput = !found.operational ? \'\'', 'const throughput = false ? \'\'', ['pages-position-matrix']],
  ['Hauling counts the throughput of a row beyond the tank', 'haulingPage', 'const throughput = used.status === \'ok\' ?', 'const throughput = true ?', ['pages-position-matrix']],
  ['Transport\'s strip rebuilds the saved ends by orbit', 'transportPage', 'const ends = routePositions([placeEndpoint(this.origin), placeEndpoint(this.destination)], { facts: this.positionRead })', 'const ends = routePositions([placeEndpoint(this.origin), placeEndpoint(this.destination)], { facts: this.positionRead, adapters: ADAPTERS })', ['pages-position-matrix']],
  ['a year in which nothing moves is stated propagated', 'plan', 'const status = unmoved || flownPositions.mode === ROUTE_MODE.STATIC ? \'static\' : \'propagated\'', 'const status = unmoved ? \'static\' : \'propagated\'', ['pages-endpoint-matrix']],
  ['a year in which nothing moves has a comparison', 'plan', 'compared: status === \'propagated\' || unmoved,', 'compared: true,', ['pages-endpoint-matrix']],
  ['a year of places that never move is capped', 'plan', 'const capped = everything.some((record) => record.moves !== false) && years.some(', 'const capped = years.some(', ['pages-endpoint-matrix']],
  ['a refusal at a place that never moves counts', 'plan', 'record.basis !== POSITION_BASIS.PROPAGATED && !record.departure && record.moves !== false', 'record.basis !== POSITION_BASIS.PROPAGATED && !record.departure', ['pages-endpoint-matrix']],
  ['a place that never moves states a refusal', 'position', '    if (base.moves === false && !base.anchor) {\n      return Object.freeze({ ...base, unknown: base.conditions.length > 0 })\n    }\n\n', '', ['pages-endpoint-matrix']],
  ['a place that never moves is a propagated group', 'position', 'supported: supported && found.supported !== false, conditions: lasting, unknown: lasting.length > 0, assumption: base.moves === false ? base.assumption : \'propagated\' })', 'supported: supported && found.supported !== false, conditions: lasting, unknown: lasting.length > 0, assumption: \'propagated\' })', ['pages-endpoint-matrix']],
  ['a place that never moves is a departure group', 'position', 'assumption: base.moves === false ? base.assumption : \'departure\', departure: true })', 'assumption: \'departure\', departure: true })', ['pages-endpoint-matrix']],
  ['Transport states a comparison for a year in which nothing moves (class row)', 'transportPage', '}))), statusSort: works ? 0 : 1, simulation, propagation: timed && simulation && simulation.annual.compared ?', '}))), statusSort: works ? 0 : 1, simulation, propagation: timed && simulation ?', ['pages-endpoint-matrix']],
  ['Transport states a comparison for a year in which nothing moves (fleet row)', 'transportPage', 'participantRows(profile, known ? trip : null), statusSort: works ? 0 : 1, simulation, propagation: timed && known && simulation && simulation.annual.compared ?', 'participantRows(profile, known ? trip : null), statusSort: works ? 0 : 1, simulation, propagation: timed && known && simulation ?', ['pages-endpoint-matrix']],
  ['the asteroid switch the save stores gates a body', 'position', 'const planets = switchOf(clock && clock.orbitalMotion)', 'const planets = switchOf(clock && clock.orbitalMotionAst) === false ? false : switchOf(clock && clock.orbitalMotion)', ['motion-matrix', 'motion-switch', 'waypoint-carried', 'lagrange-anchor', 'pages-endpoint-matrix']],
  ['a body is unknown while the asteroid switch the save stores was never read', 'position', 'const planets = switchOf(clock && clock.orbitalMotion)', 'const planets = switchOf(clock && clock.orbitalMotionAst) === null ? null : switchOf(clock && clock.orbitalMotion)', ['motion-matrix', 'motion-switch']],
  ['a Lagrange point ignores the body it rides', 'orbit', 'endpoint.family === \'lagrange-point\' ? ((orbits.points || {})[endpoint.id] || {}).planetId : endpoint.id', 'endpoint.id', ['motion-matrix']],
  ['a body of unread orbits is taken for one that stays', 'position', 'const group = groupOf(facts && facts.orbits, endpoint) || endpoint.group', 'const group = groupOf(facts && facts.orbits, endpoint) || \'static\'', ['motion-matrix', 'motion-switch', 'loader-motion-matrix']],
  ['a fleet orbiting a body is not given the group of its body', 'position', 'orbitMotion({ group: kindGroup(found.group) }, facts, conditions), assumption: mayMove', 'orbitMotion(endpoint, facts, conditions), assumption: mayMove', ['loader-motion-matrix', 'lagrange-anchor']],
  ['a group the read did not make out is taken for one that stays', 'position', '(group === \'moving\' || group === \'static\' ? group : \'unknown\')', '(group === \'moving\' || group === \'static\' ? group : \'static\')', ['motion-matrix', 'waypoint-carried', 'loader-motion-matrix']],
  ['a body of the orbit read is taken for one that stays', 'orbit', 'return body ? motionOf(orbits.bodies, id) : null', 'return body ? \'static\' : null', ['motion-matrix', 'loader-motion-matrix']],
  ['a trojan is the group of a class 3 body, whatever its parent moves by', 'orbit', '  } else if (body.trojan !== 0 && body.parentId > 0) {\n    return motionOf(bodies, body.parentId, depth + 1)\n  }', '  } else if (false) {\n    return motionOf(bodies, body.parentId, depth + 1)\n  }', ['loader-motion-matrix', 'waypoint-owner-results']],
  ['a moon is taken for one that stays', 'orbit', '  } else if (body.bodyClass === 2) {\n    return \'moving\'', '  } else if (body.bodyClass === 2) {\n    return \'static\'', ['motion-matrix', 'loader-motion-matrix']],
  ['a fixed body with a fixed parent is taken for one that stays', 'orbit', 'return motionOf(bodies, body.fixedParentId, depth + 1)', 'return \'static\'', ['loader-motion-matrix', 'fixed-proxy-results', 'motion-matrix']],
  ['a fixed body whose parent was not read is taken for one that stays', 'orbit', 'if (fixed && !isNumber(body.fixedParentId)) {\n    return \'unknown\'', 'if (fixed && !isNumber(body.fixedParentId)) {\n    return \'static\'', ['loader-motion-matrix', 'motion-matrix']],
  ['a fixed body with no parent moves', 'orbit', '  return fixed ? \'static\' : \'moving\'\n}', '  return \'moving\'\n}', ['loader-motion-matrix', 'motion-matrix', 'fixed-proxy-results', 'pages-fixed-bodies']],
  ['a comet is taken for one that stays', 'orbit', '  } else if (body.bodyClass === 1 || body.bodyClass === 5) {\n    return fixed ? \'static\' : \'moving\'', '  } else if (body.bodyClass === 1 || body.bodyClass === 5) {\n    return \'static\'', ['motion-matrix', 'loader-motion-matrix']],
  ['a body whose fixed flag was not read is taken for one that is not fixed', 'orbit', ' || !isNumber(body.fixed)', '', ['loader-motion-matrix']],
  ['a class 3 body whose trojan angle was not read is taken for no trojan', 'orbit', 'body.bodyClass !== 3 || !isNumber(body.trojan)', 'body.bodyClass !== 3', ['loader-motion-matrix']],
  ['a trojan whose parent was not read is taken for a body that moves', 'orbit', '} else if (body.trojan !== 0 && !isNumber(body.parentId)) {\n    return \'unknown\'', '} else if (body.trojan !== 0 && !isNumber(body.parentId)) {\n    return \'moving\'', ['loader-motion-matrix']],
  ['the orbit read leaves out the fixed parent of a body', 'orbit', 'fixedParentId: numberOrNull(row.FixedBodyParentID)', 'fixedParentId: 0', ['loader-motion-matrix', 'fixed-proxy-results']],
  ['the orbit read does not follow the fixed parent of a body', 'orbit', ';[row.ParentBodyID, row.FixedBodyParentID].filter', ';[row.ParentBodyID].filter', ['loader-motion-matrix']],
  ['the position read does not follow the fixed parent of a body', 'position', 'pending.push(...[known[row.SystemBodyID].parentId, known[row.SystemBodyID].fixedParentId])', 'pending.push(...[known[row.SystemBodyID].parentId])', ['loader-motion-matrix']],
  ['the position read leaves out the fixed parent', 'position', 'FCT_SystemBody.FixedBodyParentID as FixedParent', 'null as FixedParent', ['loader-motion-matrix', 'fixed-proxy-results']],
  ['a body that stays moves with the planet switch', 'position', 'planets === false || group === \'static\' ? false', 'planets === false ? false', ['loader-motion-matrix', 'motion-matrix', 'fixed-proxy-results', 'pages-fixed-bodies']],
  ['a waypoint on a body that stays is taken for one that moves', 'position', "const moves = orbitMotion({ group: point !== null && found.group === 'static' ? 'moving' : kindGroup(found.group) }, facts, conditions)", "const moves = orbitMotion({ group: 'moving' }, facts, conditions)", ['waypoint-carried', 'loader-motion-matrix']],
  ['Hauling does not label the read', 'haulingPage', '  ...POSITION_LABELS,\n', '', ['optional-read']],
  ['Hauling waits for the read', 'haulingPage', '...POSITION_INPUTS', '', ['optional-read']],
  ['Route Finder plans without the facts', 'routesPage', 'facts: this.positionRead, ', '', ['pages-routes']],
  ['Route Finder states a stop row\'s leg time without its positions', 'routesPage', 'result: leg.route ? this.travelResult(leg.route.km, leg.positions) :', 'result: leg.route ? this.travelResult(leg.route.km) :', ['pages-routes']],
  ['Route Finder states a leg\'s detail time without its positions', 'routesPage', 'withoutWaits(this.travelResult(leg.route.km, leg.positions), this.plan.time.missing)', 'withoutWaits(this.travelResult(leg.route.km), this.plan.time.missing)', ['pages-routes']],
  ['Route Finder states a running distance without the legs flown', 'routesPage', 'totalResult: detailTotal(total, skipped, passed)', 'totalResult: detailTotal(total, skipped)', ['pages-routes']],
  ['Route Finder states a distance flown in a system without its positions', 'routesPage', 'kmResult: distanceResult(step.km, undefined, leg.positions)', 'kmResult: distanceResult(step.km)', ['pages-routes']],
  ['Route Finder counts only the leg flown for the running distance', 'routesPage', 'flown.push(...(leg.positions ? leg.positions.records : []))', 'flown.splice(0, flown.length, ...(leg.positions ? leg.positions.records : []))', ['pages-routes']],
  ['Route Finder states a system\'s distance without its positions', 'routesPage', 'const kmResult = withPositions(figures.km, positions)', 'const kmResult = figures.km', ['pages-routes']],
  ['Route Finder leaves the positions out of a travel result', 'routesPage', 'travelTime(distanceResult(km, undefined, positions), this.speedResult)', 'travelTime(distanceResult(km), this.speedResult)', ['pages-routes']],
  ['Route Finder does not show the strip', 'routesPage', / (?:@retry|v-on:retry)="retryPosition"/, () => '', ['strip-bound']],
  ['Transport leaves a class\'s time as it was', 'transportPage', 'provenance: withPositions(tripResult(trip), positions)', 'provenance: tripResult(trip)', ['pages-transport']],
  ['Transport leaves a fleet\'s time as it was', 'transportPage', 'provenance: withPositions(fleetTripResult(trip), positions)', 'provenance: fleetTripResult(trip)', ['pages-transport']],
  ['Transport leaves a run\'s distance as it was', 'transportPage', 'return withPositions(this.avoid.active ? pathResult(reach.route, this.avoid) : distanceResult(reach.route.km), positions)', 'return this.avoid.active ? pathResult(reach.route, this.avoid) : distanceResult(reach.route.km)', ['pages-transport']],
  ['Transport states a class\'s distance only with an avoid setting', 'transportPage', 'if (!this.avoid.active && !positions.caveat) {', 'if (!this.avoid.active) {', ['pages-transport']],
  ['Transport leaves out the Lagrange points of the route', 'transportPage', ', ...viaEndpoints(reach.route)]', ']', ['pages-transport']],
  ['Transport states no destination', 'transportPage', 'routePositions([placeEndpoint(this.origin), placeEndpoint(this.destination), ...viaEndpoints', 'routePositions([placeEndpoint(this.origin), ...viaEndpoints', ['pages-transport']],
  ['Transport does not bind the strip', 'transportPage', ' :state="positionState"', '', ['strip-bound']],
  ['Hauling leaves a haul\'s time as it was', 'haulingPage', 'const result = withPositions(tripResult(estimate), flown ? flown.annual.positions : positions)', 'const result = tripResult(estimate)', ['pages-hauling']],
  ['Hauling leaves a haul\'s distance as it was', 'haulingPage', 'withPositions(this.avoid.active ? pathResult({ km: haul.km }, this.avoid) : distanceResult(haul.km), positions)', 'this.avoid.active ? pathResult({ km: haul.km }, this.avoid) : distanceResult(haul.km)', ['pages-hauling']],
  ['Hauling leaves a route\'s figures as they were', 'haulingPage', '[name, withPositions(result, positions)]', '[name, result]', ['pages-hauling']],
  ['Hauling leaves a route\'s distance as it was', 'haulingPage', "withPositions(ofRule({ rule: 'hauling.routeDistance', value: route.km }), savedPositions)", "ofRule({ rule: 'hauling.routeDistance', value: route.km })", ['pages-hauling']],
  ['Hauling states a route without its orders', 'haulingPage', 'routePositions(orders.flatMap((order) => [orderEndpoint(order), orderExitEndpoint(order)]), { facts: this.positionRead })', 'routePositions([], { facts: this.positionRead })', ['pages-hauling']],
  ['Hauling\'s strip states only the first haul', 'haulingPage', 'return withSavedComparison(this.planRows.flatMap((row) => row.positionRecords), this.planRows.flatMap((row) => row.savedRecords))', 'return withSavedComparison(this.planRows.slice(0, 1).flatMap((row) => row.positionRecords), this.planRows.slice(0, 1).flatMap((row) => row.savedRecords))', ['pages-hauling']],
  ['Hauling\'s strip states only the first route', 'haulingPage', 'return withSavedComparison(this.routeRows.flatMap((row) => row.positions.records), this.routeRows.flatMap((row) => row.savedPositions.records))', 'return withSavedComparison(this.routeRows.slice(0, 1).flatMap((row) => row.positions.records), this.routeRows.slice(0, 1).flatMap((row) => row.savedPositions.records))', ['pages-hauling']],
  ['Hauling does not bind the plan strip', 'haulingPage', /<route-positions(?=[^>]*:positions="planPositions")([^>]*?) :state="positionState"([^>]*>)/, (m) => `<route-positions${m[1]}${m[2]}`, ['strip-bound']],
  ['Hauling does not bind the routes strip', 'haulingPage', /<route-positions(?=[^>]*:positions="fleetPositions")([^>]*?) :state="positionState"([^>]*>)/, (m) => `<route-positions${m[1]}${m[2]}`, ['strip-bound']],
  ['the strip shows an age while the read is in flight', 'component', 'return this.state.loading ? null : ageResult(this.positions)', 'return ageResult(this.positions)', ['strip-component']],
  ['the strip has no retry', 'component', '@click="$emit(\'retry\')"', '', ['strip-component']],
  ['the strip does not mark the age', 'component', ':result="age"', '', ['strip-component']],
  ['Route Finder\'s strip leaves out the routes of the distance table', 'routesPage', ', this.distanceRows.flatMap((row) => (row.positions ? row.positions.records : [])))', ', [])', ['pages-routes']],
  ['Route Finder\'s strip states the plan\'s legs only', 'routesPage', 'return withSavedComparison(this.plan.positions.records, this.distanceRows.flatMap((row) => (row.positions ? row.positions.records : [])))', 'return this.plan.positions', ['pages-routes']],
  ['Route Finder does not mark a distance of the table', 'routesPage', '<provenance-mark v-if="!item.route || item.kmResult.status !== \'confirmed\'" :result="item.kmResult" />', '', ['pages-routes']],
  ['Route Finder marks a distance of the table only when there is a route', 'routesPage', 'v-if="!item.route || item.kmResult.status !== \'confirmed\'"', 'v-if="item.kmResult.status !== \'confirmed\'"', ['pages-routes']],
  ['Transport states no figure of a year', 'transportPage', 'results: runs.map((run) => run.provenance)', 'results: []', ['pages-transport']],
  ['Transport states no civilian figure of a year', 'transportPage', 'result: this.CivilianShippingLinesActive !== false ? yearOf(civilian, \'transport.civilianFreight\', civilianTonsYear, \'t/yr\') : null,', 'result: null,', ['pages-transport']],
  ['Transport states civilian freight as the race\'s', 'transportPage', '\'transport.civilianFreight\', civilianTonsYear', '\'transport.freightPerYear\', civilianTonsYear', ['pages-transport']],
  ['Transport leaves the freight tile as it was', 'transportPage', 'yearOf(working, \'transport.freightPerYear\', tonsYear, \'t/yr\')', 'null', ['pages-transport']],
  ['Transport leaves the colonists tile as it was', 'transportPage', 'yearOf(working, \'transport.freightPerYear\', colonistsYear, \'colonists/yr\')', 'null', ['pages-transport']],
  ['Transport leaves the trips tile as it was', 'transportPage', 'yearOf(working, \'transport.tripsPerYear\', trips, \'trips/yr\')', 'null', ['pages-transport']],
  ['Transport states the freight tile as a round trip', 'transportPage', '\'transport.freightPerYear\', tonsYear', '\'transport.roundTrip\', tonsYear', ['pages-transport']],
  ['Transport states the colonists tile with the freight', 'transportPage', '\'transport.freightPerYear\', colonistsYear, \'colonists/yr\'', '\'transport.freightPerYear\', tonsYear, \'colonists/yr\'', ['pages-transport']],
  ['Transport states the trips tile as a single trip', 'transportPage', '\'transport.tripsPerYear\', trips, \'trips/yr\'', '\'transport.tripsPerYear\', 1, \'trips/yr\'', ['pages-transport']],
  ['Transport states a yearly figure in days', 'transportPage', '\'transport.freightPerYear\', tonsYear, \'t/yr\'', '\'transport.freightPerYear\', tonsYear, \'days\'', ['pages-transport']],
  ...[['rows', 'class'], ['fleetRuns', 'fleet']].flatMap(([items, table]) => ['trips', 'tonsYear', 'colonistsYear', 'fuel', 'fuelShare'].map((field) => [`Transport marks a ${table} table's ${field} with the rule alone`, 'transportPage', new RegExp(`(:items="${items}"[^]*?)<provenance-mark :result="item\\.results\\.${field}" />`), (m) => `${m[1]}<provenance-mark rule="transport.fleetTrip" />`, ['pages-transport']])),
  ['Transport states a class\'s figures without the positions', 'transportPage', 'results: [run.provenance], value, units })\n        const results = { trips: figure(\'transport.freightPerYear\'', 'results: [tripResult(trip)], value, units })\n        const results = { trips: figure(\'transport.freightPerYear\'', ['pages-transport']],
  ['Transport states a fleet\'s figures without the positions', 'transportPage', 'results: [run.provenance], value, units })\n        const results = { trips: figure(\'transport.fleetTrip\'', 'results: [fleetTripResult(trip)], value, units })\n        const results = { trips: figure(\'transport.fleetTrip\'', ['pages-transport']],
  ['Transport rules a fleet\'s fuel as its trip', 'transportPage', 'figure(\'transport.fleetBurn\', trip.fuelPerTrip, \'L\')', 'figure(\'transport.fleetTrip\', trip.fuelPerTrip, \'L\')', ['pages-transport']],
  ['Transport rules a fleet\'s share of a tank as its trip', 'transportPage', 'figure(\'transport.fleetBurn\', trip.fuelShare * 100, \'%\')', 'figure(\'transport.fleetTrip\', trip.fuelShare * 100, \'%\')', ['pages-transport']],
  ['Transport rules a class\'s fuel as its freight', 'transportPage', 'figure(\'transport.fuelPerTrip\', trip.fuelPerShip * count, \'L\')', 'figure(\'transport.freightPerYear\', trip.fuelPerShip * count, \'L\')', ['pages-transport']],
  ['Transport rules a class\'s share of a tank as its round trip', 'transportPage', 'figure(\'transport.fuelPerTrip\', trip.fuelShare * 100, \'%\')', 'figure(\'transport.roundTrip\', trip.fuelShare * 100, \'%\')', ['pages-transport']],
  ['Transport rules a class\'s trips as its fuel', 'transportPage', 'figure(\'transport.freightPerYear\', trip.trips, \'trips/yr\')', 'figure(\'transport.fuelPerTrip\', trip.trips, \'trips/yr\')', ['pages-transport']],
  ['Transport states a class\'s freight as its trips', 'transportPage', 'figure(\'transport.freightPerYear\', base.cargo === null ? null : base.cargo * trip.trips, \'t/yr\')', 'figure(\'transport.freightPerYear\', trip.trips, \'t/yr\')', ['pages-transport']],
  ['Transport states a fleet\'s freight as its trip days', 'transportPage', 'figure(\'transport.fleetTrip\', trip.tonsYear, \'t/yr\')', 'figure(\'transport.fleetTrip\', trip.tripSeconds / SECONDS_PER_DAY, \'t/yr\')', ['pages-transport']],
  ['Transport states a fleet\'s share of a tank as a fraction', 'transportPage', 'figure(\'transport.fleetBurn\', trip.fuelShare * 100, \'%\')', 'figure(\'transport.fleetBurn\', trip.fuelShare, \'%\')', ['pages-transport']],
  ['a derived figure takes the value of its results', 'position', 'compute: () => value, units', 'compute: (values) => Object.values(values)[0], units', ['pages-transport', 'pages-hauling']],
  ['a derived figure keeps the units of its rule', 'position', 'compute: () => value, units', 'compute: () => value', ['pages-transport']],
  ['Hauling states the days of a class with the days of one trip', 'haulingPage', 'classResult: days(estimate.classDays)', 'classResult: days(estimate.tripDays)', ['pages-hauling']],
  ['Hauling states the days for one ship with the days of one trip', 'haulingPage', 'oneShipResult: days(estimate.oneShipDays)', 'oneShipResult: days(estimate.tripDays)', ['pages-hauling']],
  ['Hauling states the days to complete a haul as a round trip', 'haulingPage', 'rule: \'hauling.haulDays\'', 'rule: \'transport.roundTrip\'', ['pages-hauling']],
  ['Hauling states the days to complete a haul without its positions', 'haulingPage', 'results: [result], value', 'results: [tripResult(estimate)], value', ['pages-hauling']],
  ['Hauling marks the best class with one trip', 'haulingPage', '<provenance-mark v-if="item.best.oneShipResult" :result="item.best.oneShipResult" />', '<provenance-mark v-if="item.best.result" :result="item.best.result" />', ['pages-hauling']],
  ['Hauling does not mark the best class\'s days', 'haulingPage', '<provenance-mark v-if="item.best.oneShipResult" :result="item.best.oneShipResult" />', '', ['pages-hauling']],
  ['Hauling does not mark the days for one ship', 'haulingPage', '<provenance-mark v-if="estimate.oneShipResult" :result="estimate.oneShipResult" />', '', ['pages-hauling']],
  ['Hauling does not mark the days of a class', 'haulingPage', '<provenance-mark v-if="estimate.classResult" :result="estimate.classResult" />', '', ['pages-hauling']],
  ['Hauling marks the days for one ship with one trip', 'haulingPage', '<provenance-mark v-if="estimate.oneShipResult" :result="estimate.oneShipResult" />', '<provenance-mark v-if="estimate.result" :result="estimate.result" />', ['pages-hauling']],
  ['Hauling marks the days of a class with one trip', 'haulingPage', '<provenance-mark v-if="estimate.classResult" :result="estimate.classResult" />', '<provenance-mark v-if="estimate.result" :result="estimate.result" />', ['pages-hauling']],
  ['Hauling does not mark the distance of a leg', 'haulingPage', '<provenance-mark v-if="item.legResults[index].status !== \'confirmed\'" :result="item.legResults[index]" />', '', ['pages-hauling']],
  ['Hauling does not mark a delivery total', 'haulingPage', '<provenance-mark :result="item.result" />', '', ['pages-hauling']],
  ['Hauling marks the jump count with the distance\'s result', 'haulingPage', '<provenance-mark :result="item.jumpsResult" />', '<provenance-mark v-if="item.pathResult" :result="item.pathResult" />', ['pages-hauling']],
  ['Hauling gives the jump count a zero result', 'haulingPage', 'jumpsResult: routeFigures({ jumps: haul.jumps, km: haul.km }).jumps,', 'jumpsResult: routeFigures({ jumps: 0, km: haul.km }).jumps,', ['pages-hauling']],
  ['Hauling leaves a leg\'s distance as it was', 'haulingPage', "withPositions(ofRule({ rule: 'hauling.routeDistance', value: leg.km }), legPositions[index])", "ofRule({ rule: 'hauling.routeDistance', value: leg.km })", ['pages-hauling']],
  ['Hauling states a leg with the positions of its own start', 'haulingPage', 'orders[(index + 1) % orders.length]', 'orders[index]', ['pages-hauling']],
  ['Hauling\'s delivery totals leave out the positions of the fleets', 'haulingPage', 'total.records.push(...row.positions.records)', 'total.records.push()', ['pages-hauling']],
  ['Hauling leaves a delivery total as it was', 'haulingPage', /result: withPositions\((ofRule\(\{ rule: 'hauling\.deliveries', [^\n]*?\}\)), summarisePositions\(records, \{ merge: true \}\)\)/, (match) => `result: ${match[1]}`, ['pages-hauling']],
  ['Hauling states a delivery of colonists in tonnes', 'haulingPage', 'units: total.kind === \'colonists\' ? \'colonists/yr\' : \'t/yr\', ', '', ['pages-hauling']],
  ['Hauling states a delivery of freight in colonists', 'haulingPage', 'units: total.kind === \'colonists\' ? \'colonists/yr\' : \'t/yr\', ', 'units: \'colonists/yr\', ', ['pages-hauling']],
  ['Hauling starts a leg where the order before it went', 'haulingPage', 'routePositions([orderExitEndpoint(orders[index]), ', 'routePositions([orderEndpoint(orders[index]), ', ['pages-hauling']],
  ['Hauling leaves the exits of the orders out of a route\'s summary', 'haulingPage', 'routePositions(orders.flatMap((order) => [orderEndpoint(order), orderExitEndpoint(order)]), { facts: this.positionRead })', 'routePositions(orders.map(orderEndpoint), { facts: this.positionRead })', ['pages-hauling']],
  ['Hauling does not read where an order comes out', 'haulingPage', 'as ExitDestinationID,', 'as ExitDestination,', ['pages-hauling']],
  ['a transit leaves the fleet where it went', 'position', 'export const orderExitEndpoint = (order) => (order.Jumps ? ', 'export const orderExitEndpoint = (order) => (false ? ', ['order-identity', 'pages-hauling']],
  ['an order names a survey location by its number in the system', 'position', 'order.DestinationType === 4 ? order.SurveyLocationID : order.DestinationID', 'order.DestinationID', ['order-identity']],
  ['an identity that is not read is keyed by the number of the destination', 'position', 'id === null ? `${kind}:unread:${order.SystemID}:${order.DestinationID}`', 'id === null ? `${kind}:${order.DestinationID}`', ['order-identity']],
  ['an order is keyed by the name of its family', 'position', ': place[kind](id)', ': `${family}:${id}`', ['order-identity', 'pages-hauling']],
  ['a waypoint is taken as fixed', 'position', 'waypoint: { clock: \'body\', motion: \'carried\' }', 'waypoint: { clock: \'none\', motion: \'fixed\' }', ['waypoint-carried']],
  ['a waypoint whose association is not read is taken as fixed', 'position', 'if (!found || !Number.isInteger(found.orbit) || (found.orbit <= 0 && !Number.isInteger(found.point))) {', 'if (!found) {', ['waypoint-carried']],
  ['a waypoint the read does not hold is taken as fixed', 'position', 'facts && facts.waypoints ? facts.waypoints[endpoint.id] : null', 'facts && facts.waypoints ? facts.waypoints[endpoint.id] : { orbit: 0, point: 0, group: null }', ['waypoint-carried']],
  ['a waypoint carried by a body always moves', 'position', "const moves = orbitMotion({ group: point !== null && found.group === 'static' ? 'moving' : kindGroup(found.group) }, facts, conditions)", 'const moves = true', ['waypoint-carried']],
  ['the read leaves out the orbit of a waypoint', 'position', 'FCT_Waypoint.OrbitBodyID as Orbit', '0 as Orbit', ['loader-schema']],
  ['the read of waypoints takes every race\'s', 'position', ' from FCT_Waypoint where FCT_Waypoint.GameID = :GameID and FCT_Waypoint.RaceID = :RaceID', ' from FCT_Waypoint where FCT_Waypoint.GameID = :GameID', ['loader-schema']],
  ['an association stored as null reads as none', 'position', 'orbit: row.Orbit === null || row.Orbit === undefined ? null : Number(row.Orbit)', 'orbit: Number(row.Orbit)', ['loader-schema']],
  ['an anchored fleet with no orders is idle', 'position', 'const mayMove = found.orders > 0 || found.anchor > 0', 'const mayMove = found.orders > 0', ['fleet-anchored', 'loader-schema']],
  ['an anchor is not said', 'position', 'if (found.anchor > 0) {', 'if (false) {', ['fleet-anchored']],
  ['an anchor that is not read is taken as none', 'position', ' || found.anchor === null || found.anchor === undefined) {', ') {', ['fleet-anchored']],
  ['an anchor stored as null reads as none', 'position', 'anchor: unread(row.Anchor) ? null : Number(row.Anchor)', 'anchor: Number(row.Anchor)', ['loader-schema']],
  ['an unread position is not said', 'position', 'if (!isPosition(endpoint)) {', 'if (false) {', ['unread-position']],
  ['an unread position is said only of a place that moves', 'position', 'if (!isPosition(endpoint)) {', 'if (!isPosition(endpoint) && state.moves !== false) {', ['unread-position']],
  ['an endpoint with no position holds its saved position', 'position', 'state = { ...state, assumption: \'unplaced\' }', 'state = { ...state }', ['unread-position']],
  ['a system takes the coordinates of its stop', 'position', 'Xcor: stop.kind === \'system\' ? 0 : stop.Xcor', 'Xcor: stop.Xcor', ['unread-position']],
  ['a leg starts at the stop before it', 'plan', 'routePositions([origin, placeEndpoint(to), ...viaEndpoints(route)]', 'routePositions([placeEndpoint(stops[index]), placeEndpoint(to), ...viaEndpoints(route)]', ['effective-start']],
  ['a system reached through a jump point is where the route came from', 'plan', 'origin = jumpEndpoint(arrival)', 'origin = placeEndpoint(to)', ['effective-start']],
  ['a system stop in the system the fleet is in resets where it started', 'plan', 'if (to.kind === \'system\' && route) {\n    const arrival', 'if (to.kind === \'system\' && route) {\n    departure.origin = placeEndpoint(to)\n    const arrival', ['effective-start']],
  ['an unavailable stop leaves the start as it was', 'plan', 'departure.origin = to.unavailable ? null : placeEndpoint(to)', 'departure.origin = to.unavailable ? null : departure.origin', ['effective-start']],
  ['the timed order keeps the saved positions', 'plan', 'options.order === \'time\' && !clocked', 'options.order === \'time\'', ['timed-basis']],
  ['a plan that waits for the jump shock is flown on adapters', 'plan', '(plan.time.wait.hi === 0 && plan.time.flightHi', '(plan.time.flightHi', ['timed-clock']],
  ['a plan flown at a cap is flown on adapters', 'plan', ' && plan.time.flightHi === plan.time.flight && Math.abs(plan.time.flight * speed - plan.km) <= 1e-9 * plan.km)', ')', ['timed-clock']],
  ['a plan with a time is not flown', 'plan', 'const flight = held.missing ? null', 'const flight = held.missing || held.time ? null', ['timed-basis', 'timed-clock']],
  ['a year with a wait is flown at its longest time alone', 'plan', 'const low = high.exact ? null : flyYear(\'lo\')', 'const low = null', ['timed-clock', 'same-gate']],
  ['a year that keeps the saved positions does not say why', 'plan', 'reasons: unmoved ? (reasons.length ? reasons : [\'propagation-unavailable\']) : []', 'reasons: []', ['timed-clock']],
  ['the first pass of a cycle on the saved positions is the flown one', 'plan', 'const firstHeld = Boolean(low) && unmoved', 'const firstHeld = false', ['timed-clock']],
  ['a cycle that does not wait has a second end', 'plan', 'const low = high.exact ? null : flyYear(\'lo\')', 'const low = flyYear(\'lo\')', ['timed-clock']],
  ['Hauling does not hand the clock of the cycle to the year', 'haulingPage', 'adapters: ADAPTERS, speed: sailing.Speed, timing: clock }', 'adapters: ADAPTERS, speed: sailing.Speed }', ['same-gate']],
  ['Hauling times a range on the flights of its longest end', 'haulingPage', '!flown ? heldWalk : annual.low ? rangeWalk(', '!flown ? heldWalk : false ? rangeWalk(', ['same-gate']],
  ['Transport does not hand the clock of the cycle to the year', 'transportPage', 'speed, lagrangePoints, timing: clock }', 'speed, lagrangePoints }', ['same-gate']],
  ['Transport times a range on the flights of its longest end', 'transportPage', 'const mean = annual.low ? rangedTrip(', 'const mean = false ? rangedTrip(', ['same-gate']],
  ['the elapsed time leaves out the positions', 'plan', 'const timed = (result) => withPositions(routeTotal(result.rule.id, routed ? result : null, gaps), plan.positions)', 'const timed = (result) => routeTotal(result.rule.id, routed ? result : null, gaps)', ['timed-basis']],
  ['a leg after a wait leaves at one time', 'plan', 'timing: clocked ? timing : null, startDelay', 'timing: null, startDelay', ['timed-clock']],
  ['Hauling leaves the transits out of the year', 'haulingPage', 'transit: transits[index] || null }', 'transit: null }', ['same-gate']],
  ['Transport keeps a simulation without its clock', 'transportPage', 'timingKey(clock, steps.filter((step) => step.kind === \'fly\').map((step) => step.SystemID))', 'null', ['pages-transport']],
  ['a deep space population order names a family the contract does not keep', 'position', '\'aether-gate\', 15: \'body\' })', '\'aether-gate\', 15: \'deep-space-population\' })', ['fixed-body-order']],
  ['a deep space population order is a life pod', 'position', '\'aether-gate\', 15: \'body\' })', '\'aether-gate\', 15: \'lifepod\' })', ['fixed-body-order']],
  ['a family is kept for a deep space population no order reaches', 'position', '  lifepod: { clock: \'none\', motion: \'drift\', supported: false },\n', '  lifepod: { clock: \'none\', motion: \'drift\', supported: false },\n  \'deep-space-population\': { clock: \'none\', motion: \'drift\', supported: false },\n', ['fixed-body-order']],
  ['a place that never moves is not supported', 'position', '(spec.supported !== false || Boolean(state.anchor)) && !conditions.includes(\'stale-contact\')', '(spec.supported !== false || Boolean(state.anchor)) && state.moves !== false && !conditions.includes(\'stale-contact\')', ['fixed-body-order', 'motion-matrix']],
  ['a Lagrange point moves with an owner that is no planet or moon', 'orbit', 'if (body && endpoint.family === \'lagrange-point\' && ', 'if (false && body && endpoint.family === \'lagrange-point\' && ', ['lagrange-owner-class', 'motion-matrix']],
  ['a Lagrange point stays only with an asteroid owner', 'orbit', /isNumber\(body\.bodyClass\) && !POINT_OWNER_CLASSES\.includes\(body\.bodyClass\)|\(!POINT_OWNER_CLASSES\.includes\(body\.bodyClass\)\) && isNumber\(body\.bodyClass\)/, () => 'body.bodyClass === 3', ['lagrange-owner-class']],
  ['a Lagrange point of a body that is no planet or moon is propagated', 'orbit', '} else if (!POINT_OWNER_CLASSES.includes(body.bodyClass)) {', '} else if (false && !POINT_OWNER_CLASSES.includes(body.bodyClass)) {', ['lagrange-owner-class']],
  ['the strip shows its groups when folded', 'component', '<ul v-if="!collapsed" class="route-positions__groups">', '<ul class="route-positions__groups">', ['strip-collapse']],
  ['the strip hides its groups when not folded', 'component', '<ul v-if="!collapsed" class="route-positions__groups">', '<ul v-if="collapsed === null" class="route-positions__groups">', ['strip-collapse']],
  ['the toggle hands back the choice it has', 'component', '@click="$emit(\'update:collapsed\', !collapsed)"', '@click="$emit(\'update:collapsed\', collapsed)"', ['strip-collapse']],
  ['the folded strip counts every group as one with unknowns', 'component', 'this.groups.filter((group) => group.conditions.length).length', 'this.groups.length', ['strip-collapse']],
  ['Hauling does not keep the choice of the plan strip', 'haulingPage', /(<route-positions(?=[^>]*:positions="planPositions")[^>]*?) :collapsed\.sync="positionsCollapsed"/, (m) => m[1], ['strip-collapse']],
  ['Hauling does not keep the choice of the routes strip', 'haulingPage', /(<route-positions(?=[^>]*:positions="fleetPositions")[^>]*?) :collapsed\.sync="positionsCollapsed"/, (m) => m[1], ['strip-collapse']],
  ['Hauling starts with its groups showing', 'haulingPage', "positionsCollapsed: { key: 'haulingPositionsCollapsed', default: true,", "positionsCollapsed: { key: 'haulingPositionsCollapsed', default: false,", ['strip-collapse']],
  ['the mode of a fleet is read from AutoLP', 'position', 'FCT_Fleet.LagrangeStatus as LagrangeStatus', 'FCT_Fleet.AutoLP as LagrangeStatus', ['loader-schema', 'real-saves']],
  ['a NULL fleet mode reads as manual', 'position', 'mode: lagrangeModeOf(row.LagrangeStatus)', 'mode: lagrangeModeOf(row.LagrangeStatus || 0)', ['loader-schema']],
  ['the Lagrange point of a fleet is not read', 'position', 'FCT_Fleet.OrbitLagrangeID as OrbitPoint', '0 as OrbitPoint', ['loader-schema']],
  ['a fleet whose point moved on without it still rides it', 'position', ' and FCT_LagrangePoint.Xcor = FCT_Fleet.Xcor and FCT_LagrangePoint.Ycor = FCT_Fleet.Ycor) then 1', ') then 1', ['loader-schema']],
  ['a fleet at a Lagrange point is not said to ride it', 'position', '${followingPoint} as FollowingPoint', '0 as FollowingPoint', ['loader-schema']],
  ['a point of a body that is no planet or moon is taken to move', 'position', 'points[row.LagrangePointID] = Number.isFinite(classes[owner]) && !POINT_OWNER_CLASSES.includes(classes[owner]) ? \'static\' : groups[owner] || \'unknown\'', 'points[row.LagrangePointID] = groups[owner] || \'unknown\'', ['loader-schema']],
  ['a Dynamic fleet takes Lagrange jumps with an order queued', 'jumpGraph', 'mode === \'dynamic\' && Number.isInteger(queued) ? queued === 0 : null', 'mode === \'dynamic\' ? true : null', ['lagrange-anchor']],
  ['a Manual fleet takes Lagrange jumps', 'jumpGraph', 'mode === \'manual\' ? false :', 'mode === \'manual\' ? true :', ['lagrange-anchor']],
  ['the mode of a fleet is not handed on', 'position', 'mode: found.mode === undefined ? null : found.mode,', 'mode: null,', ['lagrange-anchor']],
  ['a waypoint at a Lagrange point does not say the point', 'position', ', ...(found.point > 0 ? { lagrange: { point: found.point } } : {})', '', ['waypoint-carried']],
  ['the update order is not read', 'position', 'orbitalMovementInSubPulse: motion[SUB_PULSE_MOTION] }', 'orbitalMovementInSubPulse: null }', ['loader-schema', 'real-saves']],
  ['the fixed step is read from the save', 'orbit', 'export const STEP_SECONDS = 1800', 'export const STEP_SECONDS = 7200', ['real-saves']],
  ['the asteroid switch is read into the clock', 'position', 'orbitalMotion: motion[ORBITAL_MOTION], ', 'orbitalMotion: motion[ORBITAL_MOTION], orbitalMotionAst: motion[ORBITAL_MOTION], ', ['loader-schema', 'loader-motion-matrix', 'real-saves']],
  ['an eccentric position does not state its cadence', 'orbit', 'conditions: state.advanced ? [\'eccentric-cadence\'] : [] }', 'conditions: [] }', ['real-saves']],
  ['unread classification is asserted to move', 'position', "kindGroup(group) === 'unknown' ? null : planets", 'planets', ['unread-classification', 'loader-motion-matrix']],
  ['unread classification is not disclosed', 'position', "planets === null ? 'motion-switch' : 'motion-classification'", "'motion-switch'", ['unread-classification']],
  ['point identity ignores the fleet system', 'position', ' and FCT_LagrangePoint.SystemID = FCT_Fleet.SystemID', '', ['point-identity']],
  ['point identity ignores the fleet game', 'position', ' and FCT_LagrangePoint.GameID = FCT_Fleet.GameID', '', ['point-identity']],
  ['inconsistent point references are not disclosed', 'position', "if (found && found.pointInconsistent) {\n    conditions.push('fleet-point-inconsistent')", "if (false) {\n    conditions.push('fleet-point-inconsistent')", ['point-identity']],
  ['an anchored object is held at the saved position', 'orbit', 'position: { ...found.position, SystemID: endpoint.SystemID }', 'position: { SystemID: endpoint.SystemID, Xcor: endpoint.Xcor, Ycor: endpoint.Ycor }', ['anchor-planted-saves']],
  ['an anchored object takes the point of its own ID', 'orbit', 'key: `lagrange:${anchor.point}`, id: anchor.point,', 'key: `lagrange:${anchor.point}`, id: endpoint.id,', ['anchor-planted-saves']],
  ['the anchor adapter serves every object', 'orbit', 'anchorAdapter.serves = (state) => Boolean(state && state.anchor)', 'anchorAdapter.serves = () => true', ['anchor-planted-saves']],
  ['the orbit read leaves out the points of anchored objects', 'orbit', ', ...anchored.flatMap((entry) => entry.points)', '', ['anchor-planted-saves']],
  ['non-fleet followers again require coincidence', 'position', 'FCT_LagrangePoint.Xcor is not null and FCT_LagrangePoint.Ycor is not null', 'FCT_LagrangePoint.Xcor = ${table}.Xcor and FCT_LagrangePoint.Ycor = ${table}.Ycor', ['anchor-planted-saves']],
  ['no object is taken to ride a point', 'position', 'found.riding === true && Number.isInteger(found.point) && found.point > 0', 'found.riding === false && Number.isInteger(found.point) && found.point > 0', ['anchor-planted-saves']],
  ['a wreck, life pod or salvo does not state its point', 'position', "assumption: moves === false ? 'fixed' : 'anchor-held', anchor: { point } }", "assumption: moves === false ? 'fixed' : 'anchor-held' }", ['anchor-planted-saves']],
  ['a waypoint a point carries does not state its point', 'position', '...(point !== null ? { anchor: { point } } : {})', '', ['anchor-planted-saves']],
  ['a fleet with orders is taken to ride its point', 'position', '...(!mayMove && ridingPoint(found) !== null ?', '...(ridingPoint(found) !== null ?', ['anchor-planted-saves']],
  ['a record asks the adapter for every object', 'position', ' && servesState(adapters[endpoint.family], () => state)', '', ['anchor-planted-saves']],
  ['the salvos and wrecks of anyone are read', 'position', '${table}.OrbitLagrangeID > 0 and ${scope}`', '${table}.OrbitLagrangeID > 0`', ['anchor-planted-saves']],
  ['a fleet a point carries is not propagated', 'position', ' fleet: anchorAdapter,', '', ['anchor-planted-saves']],
  ['a missile salvo a point carries is not propagated', 'position', ', salvo: anchorAdapter })', ' })', ['anchor-planted-saves']],
  ['a life pod a point carries is not propagated', 'position', ' lifepod: anchorAdapter,', '', ['anchor-planted-saves']],
  ['the orbit is not read for what a point may carry', 'position', "Object.freeze(['body', 'colony', 'lagrange-point', ...ANCHOR_FAMILIES])", "Object.freeze(['body', 'colony', 'lagrange-point'])", ['anchor-pages', 'anchor-planted-saves']],
  ['Route Finder does not ask for the orbit of an anchorable stop', 'routesPage', 'const stops = this.routeStops.map(placeEndpoint).filter((endpoint) => ORBIT_FAMILIES.includes(endpoint.family))', "const stops = this.routeStops.map(placeEndpoint).filter((endpoint) => ['body', 'colony'].includes(endpoint.family))", ['anchor-pages']],
  ['Transport does not ask for the orbit of an anchorable destination', 'transportPage', '.map(placeEndpoint).filter((endpoint) => ORBIT_FAMILIES.includes(endpoint.family))', ".map(placeEndpoint).filter((endpoint) => ['body', 'colony'].includes(endpoint.family))", ['anchor-pages', 'anchor-planted-saves']],
  ['Hauling does not ask for the orbit of an anchorable destination', 'haulingPage', 'return [...colonies, ...orders].filter((endpoint) => ORBIT_FAMILIES.includes(endpoint.family))', "return [...colonies, ...orders].filter((endpoint) => ['body', 'colony'].includes(endpoint.family))", ['anchor-pages']],
  ['a fleet that rides a point is not said to', 'position', 'const riding = Boolean(record.anchor)', 'const riding = false', ['anchor-lagrange-mode']],
  ['Route Finder names the stop, not the fleet', 'routesPage', 'return words ? { name: fleet.FleetName, ...words } : null', 'return words ? { name: place.name, ...words } : null', ['anchor-lagrange-mode']],
  ['Route Finder hides the Lagrange mode of the fleet', 'routesPage', 'v-if="routeFleetLagrange" class="mt-3" data-fleet-lagrange>', 'v-if="false" class="mt-3" data-fleet-lagrange>', ['anchor-lagrange-mode']],
  ['saved body positions use the construction epoch', 'position', 'observedAt: clock ? clock.gameTime : null, moves, assumption: spec.motion', 'observedAt: clock ? clock.lastGrowthTime : null, moves, assumption: spec.motion', ['static-baseline']],
  ['ETA reporting changes conversion without changing distance', 'plan', '{ seconds: flight.speed ? run.seconds : null }', '{ seconds: flight.speed ? run.seconds / 3600 : null }', ['anchor-planted-saves']],
  ['a point-only waypoint carries its visitor through a wait', 'plan', 'hop.wait > 0 && carries(target, hop.action, hop.wait)', 'hop.wait > 0', ['anchor-waited-visitors']],
  ['a point-only waypoint carries its visitor through a delay', 'plan', 'carries(hop.from, previous.action, previous.wait) && endpointOf(hop.from)', 'endpointOf(hop.from)', ['anchor-waited-visitors']],
  ['an assigned body orbit does not carry its visitor', 'plan', "return Boolean(endpoint) && (endpoint.family === 'body'", "return false && (endpoint.family === 'body'", ['anchor-waited-visitors']],
  ['action assigned wreck and fleet visitors never follow', 'plan', "return endpoint.family === 'wreck' ? action === 107 && wait > 0 : carriesFleet(point, facts, [191, 192, 194, 210, 224, 230, 231, 233, 234].includes(action))\n", 'return false\n', ['anchor-waited-visitors']],
  ['an unlisted arrival action carries its visitor', 'plan', "return endpoint.family === 'wreck' ? action === 107 && wait > 0 : carriesFleet(point, facts, [191, 192, 194, 210, 224, 230, 231, 233, 234].includes(action))\n", 'return true\n', ['anchor-waited-visitors']],
  ['an unread arrival action is silently assumed', 'plan', "'propagation-unavailable', 'visitor-association-unread'", "'propagation-unavailable'", ['anchor-waited-visitors']],
  ['Hauling loses the arrival action', 'haulingPage', 'action: order.MoveActionID, delay:', 'action: 2, delay:', ['anchor-waited-visitors']],
  ['Hauling reuses a cycle across different arrival actions', 'haulingPage', 'hop.leave.key, hop.action, hop.delay', 'hop.leave.key, hop.delay', ['anchor-waited-visitors']],
  ['the update order is read as off whatever the save stores', 'position', 'orbitalMovementInSubPulse: motion[SUB_PULSE_MOTION] }', 'orbitalMovementInSubPulse: false }', ['planted-sub-pulse', 'real-saves']],
]
/* eslint-enable no-template-curly-in-string */

// ---- Benign edits ----------------------------------------------------------------------------------------------------
// Rewrites are located by the attribute, key or code they belong to, never by the wording they replace.
const STRING = '\'[^\'\\n]*\''

const BENIGN = [
  { label: 'an assumption reworded with its qualifier moved last', target: 'position', at: new RegExp(`(\\n {2}fixed: )${STRING}`), to: (m) => `${m[1]}'the saved position is exact at any time, as the place stays where it is'` },
  { label: 'a condition reworded', target: 'position', at: new RegExp(`(\\n {2}'fleet-orders': )${STRING}`), to: (m) => `${m[1]}'orders are queued for the fleet and where it goes is not known'` },
  { label: 'a mode label reworded', target: 'component', at: new RegExp(`(\\n {2}static: )${STRING}`), to: (m) => `${m[1]}'Positions as the save stores them'` },
  { label: 'the label of the read reworded', target: 'mixin', at: new RegExp(`(\\n {2}positionFacts: )${STRING}`), to: (m) => `${m[1]}'when each saved position was stored'` },
  { label: 'the strip attributes reordered and its retry written with v-on longhand', target: 'routesPage', at: /<route-positions (:positions="[^"]*") (:state="[^"]*") (class="[^"]*") (@retry="[^"]*") \/>/, to: (m) => `<route-positions ${m[4].replace('@retry', 'v-on:retry')} ${m[3]} ${m[2]} ${m[1]} />` },
  { label: 'the attributes of the strip of Transport reordered', target: 'transportPage', at: /<route-positions (v-if="[^"]*") (:positions="[^"]*") (:state="[^"]*") (class="[^"]*") (@retry="[^"]*") \/>/, to: (m) => `<route-positions ${m[5]} ${m[4]} ${m[3]} ${m[2]} ${m[1]} />` },
  { label: 'the attributes of the strip of Hauling plan reordered', target: 'haulingPage', at: /<route-positions (v-if="planPositions[^"]*") (:positions="planPositions") (:state="[^"]*") (:collapsed\.sync="[^"]*") (class="[^"]*") (@retry="[^"]*") \/>/, to: (m) => `<route-positions ${m[6]} ${m[5]} ${m[4]} ${m[3]} ${m[2]} ${m[1]} />` },
  { label: 'the attributes of the Hauling plan panel reordered', target: 'haulingPage', at: /<v-card (is="page-section" section="[^"]*") (class="panel")([^>]*?) (elevation="1")([^>]*?)>(?=(?:(?!<v-card is="page-section" section="[^"]*" class="panel")[\s\S])*?:items="planRows")/, to: (m) => `<v-card ${m[1]} ${m[4]} ${m[2]}${m[3]}${m[5]}>` },
  { label: 'the optional inputs of Transport listed in the opposite order', target: 'transportPage', at: /(const OPTIONAL_INPUTS = )\[('[^']*'(?:, '[^']*')*), (\.\.\.POSITION_INPUTS)\]/, to: (m) => `${m[1]}[${m[3]}, ${m[2].split(', ').reverse().join(', ')}]` },
  { label: 'the optional inputs of Hauling listed in the opposite order', target: 'haulingPage', at: /(const OPTIONAL_INPUTS = )\[('[^']*'(?:, '[^']*')*), (\.\.\.DESIRE_INPUTS), (\.\.\.POSITION_INPUTS)\]/, to: (m) => `${m[1]}[${m[4]}, ${m[3]}, ${m[2].split(', ').reverse().join(', ')}]` },
  { label: 'the label of a position that is current reworded', target: 'position', at: /(\} else if \(seconds === 0\) \{\n {4}return )'[^'\n]*'/, to: (m) => `${m[1]}'at the save time'` },
  { label: 'the label of an age that is not read reworded', target: 'position', at: /(if \(!isTime\(seconds\)\) \{\n {4}return )'[^'\n]*'/, to: (m) => `${m[1]}'not recorded'` },
  { label: 'the label of an age the strip does not read reworded', target: 'component', at: /(this\.age && this\.age\.status !== 'unavailable' \? ageText\(this\.age\.value\) : )'[^'\n]*'/, to: (m) => `${m[1]}'not recorded'` },
  { label: 'the fixed-parent condition parenthesised with its conjuncts reordered', target: 'orbit', at: /\} else if \(fixed && body\.fixedParentId > 0\) \{/, to: () => '} else if ((body.fixedParentId > 0) && fixed) {' },
  { label: 'the test of a plan with no route written as its negation', target: 'plan', at: /const flight = held\.missing \? null : (flightOf\(\{ facts, adapters, speed \}\))/, to: (m) => `const flight = !held.missing ? ${m[1]} : null` },
  { label: 'the condition of a life pod reworded', target: 'position', at: new RegExp(`(\\n {2}'drift-unobserved': )${STRING}`), to: (m) => `${m[1]}'no motion of a life pod is recorded by the save'` },
  { label: 'the owner class test of a Lagrange point parenthesised with its conjuncts reordered', target: 'orbit', at: /isNumber\(body\.bodyClass\) && !POINT_OWNER_CLASSES\.includes\(body\.bodyClass\)/, to: () => '(!POINT_OWNER_CLASSES.includes(body.bodyClass)) && isNumber(body.bodyClass)' },
  { label: 'the retry of the strip written with a trailing semicolon', alone: true, target: 'component', at: /@click="(\$emit\('retry'\))"/, to: (m) => `@click="${m[1]};"` },
  { label: 'the retry of the strip written as an arrow function', alone: true, target: 'component', at: /@click="(\$emit\('retry'\))"/, to: (m) => `@click="() => ${m[1]}"` },
  { label: 'the retry of the strip written with the click event forwarded', alone: true, target: 'component', at: /@click="(\$emit\('retry'\))"/, to: (m) => `@click="$event && ${m[1]}"` },
  { label: 'the retry of the strip written as a named function', alone: true, target: 'component', at: /@click="(\$emit\('retry'\))"/, to: (m) => `@click="function retry () { ${m[1]} }"` },
  { label: 'the condition of an unread update order reworded', target: 'position', at: new RegExp(`(\\n {2}'movement-phase-unread': )${STRING}`), to: (m) => `${m[1]}'the saved order of the orbit update is not recorded'` },
  { label: 'the condition of a waypoint at an unread point reworded', target: 'position', at: new RegExp(`(\\n {2}'waypoint-orbit-unread': )${STRING}`), to: (m) => `${m[1]}'the body or Lagrange point that carries the waypoint is not recorded'` },
].map((edit, index) => ({ ...edit, id: `benign:${index}` }))

// The edits that rewrite what a planted fault anchors on are run alone, never composed with the faults or with the other edits.
const COMBINED = BENIGN.filter((edit) => !edit.alone)

const STANDALONE = new Set([
  'benign:0',
  'benign:4',
  'benign:8',
  'benign:13',
  ...BENIGN.filter((edit) => edit.alone).map((edit) => edit.id),
])

// Composed faults keep each reader under the rewrites too: utility and loader branches, page inputs, computed rows and summaries, and each independently bound template field.
const COMPOSED = new Set([
  0,
  1,
  8,
  11,
  21,
  22,
  26,
  37,
  45,
  49,
  51,
  53,
  55,
  56,
  57,
  58,
  59,
  60,
  61,
  62,
  63,
  65,
  66,
  67,
  68,
  70,
  71,
  73,
  74,
  75,
  79,
  86,
  87,
  88,
  89,
  90,
  92,
  94,
  95,
  96,
  97,
  99,
  101,
  106,
  107,
  108,
  111,
  112,
  113,
  116,
  117,
  118,
  119,
  121,
  123,
  124,
  125,
  126,
  130,
  131,
  132,
  133,
  134,
  135,
  136,
  137,
  138,
  139,
  140,
  141,
  142,
  145,
  146,
  147,
  148,
  150,
  151,
  152,
  157,
  158,
  159,
  160,
  161,
  162,
  163,
  164,
  165,
  166,
  167,
  168,
  179,
  180,
  183,
  184,
  185,
  186,
  187,
  188,
  189,
  190,
  191,
  193,
  195,
  197,
  198,
  199,
  201,
  202,
  203,
  206,
  210,
  213,
  218,
  222,
  223,
  224,
  225,
  226,
  227,
  228,
  232,
  236,
  238,
  240,
  244,
  247,
  248,
  251,
  254,
  258,
  264,
  267,
  269,
  270,
  272,
  273,
  274,
  275,
  276,
  277,
  278,
  279,
  280,
  281,
  282,
  283,
  284,
  285,
  286,
  287,
  288,
  289,
  290,
  291,
  292,
  293,
  294,
  295,
  296,
  297,
  298,
  299,
  300,
  301,
  302,
  303,
  304,
  305,
  306,
  307,
  308,
  309,
  310,
])

// ---- Run ----------------------------------------------------------------------------------------------------------------
const run = async (checks, world) => {
  const failures = []

  for (const { name, run: body, fine } of checks) {
    try {
      await body(fine ? { ...world, ...world.fine } : world)
    } catch (error) {
      failures.push({ name, error })
    }
  }

  return failures
}

const detail = process.argv.includes('--detail')
const describeTime = (label, began) => `TIME ${label}: ${((performance.now() - began) / 1000).toFixed(3)} s; RSS ${(process.memoryUsage().rss / 1048576).toFixed(0)} MiB`

const describeFailure = ({ name, error }) => `${name}: ${(error && error.message ? error.message : String(error)).split('\n').slice(0, 6).join('\n  ')}`

const benignVariants = (keep) => [
  ...BENIGN.filter((edit) => STANDALONE.has(edit.id) && keep(edit.id, edit.label)).map((edit) => ({ id: edit.id, label: `benign edit kept: ${edit.label}`, edits: [edit] })),
  ...(keep('benign:all', 'every benign edit applied') ? [{ id: 'benign:all', label: 'every benign edit applied: every check stays green', edits: COMBINED }] : []),
]

const faultVariants = (keep) => FAULTS.flatMap(([label, target, from, to, fails], index) => {
  const planted = from instanceof RegExp ? { target, at: from, to } : { target, from, to }
  const composedLabel = `${label}, on the sources with every benign edit`

  return [
    ...(keep(`fault:${index}`, label) ? [{ id: `fault:${index}`, label, edits: [planted], fails }] : []),
    ...(COMPOSED.has(index) && keep(`composed:${index}`, composedLabel) ? [{ id: `composed:${index}`, label: composedLabel, edits: [...COMBINED, planted], fails }] : []),
  ]
})

const runBenign = async ({ label, edits }) => {
  const began = performance.now()

  try {
    return (await run(CHECKS, worldOf(edits))).map(describeFailure)
  } finally {
    if (detail) {
      console.log(describeTime(label, began))
    }
  }
}

// A fault is credited only for failing a value assertion, not for throwing in the subject.
const runFault = async ({ label, edits, fails }) => {
  refusePlanting(label)
  const began = performance.now()
  const world = worldOf(edits)
  const missed = []

  for (const name of fails) {
    const [failed] = await run(CHECKS.filter((one) => one.name === name), world)

    if (!failed || kindOf(failed.error) !== 'assertion' || isSubjectThrow(failed.error)) {
      missed.push(name)
    }

    if (detail && failed) {
      console.log(`CAUGHT ${label}: ${describeFailure(failed)}`)
    }
  }

  if (detail) {
    console.log(describeTime(`planted fault ${label}`, began))
  }

  return missed
}

const CHUNK_ARG = '--variant-chunk='
const CHUNK_RESULT = 'ROUTE_POSITION_CHUNK '

const childMain = async (ids) => {
  refusePlanting('route-position variant chunk')
  const all = () => true
  const byId = new Map([...benignVariants(all), ...faultVariants(all)].map((variant) => [variant.id, variant]))
  const variants = ids.map((id) => byId.get(id))

  if (new Set(ids).size !== ids.length || variants.some((variant) => !variant)) {
    throw new Error(`Invalid route-position variant chunk: ${ids.join(',')}`)
  }

  const outcomes = await inParallel(variants, (variant) => variant.fails ? runFault(variant) : runBenign(variant), 1)
  const results = outcomes.map((outcome, index) => ({ id: ids[index], ...(outcome instanceof Error ? { error: outcome.message } : { value: outcome }) }))

  process.stdout.write(`${CHUNK_RESULT}${JSON.stringify(results)}\n`, () => process.exit(0))
}

// SQLite callbacks and module loads can interleave, but the simulation work still shares one JS thread.
const runVariants = async (variants, work) => {
  if (jobs() === 1 || variants.length < 2) {
    return inParallel(variants, work, 1)
  }

  const chunks = chunksOf(variants.length)
  const outcomes = await inParallel(chunks, async (indexes) => {
    const ids = indexes.map((index) => variants[index].id)
    const args = [`${CHUNK_ARG}${ids.join(',')}`, ...(detail ? ['--detail'] : [])]
    const onLine = (line, stream) => {
      if (stream === 'stderr') {
        console.error(line)
      } else if (!line.startsWith(CHUNK_RESULT)) {
        console.log(line)
      }
    }
    const child = await runChild(__filename, args, { onLine })
    const results = lastJson(child, CHUNK_RESULT)

    if (child.code !== 0 || results.length !== ids.length || results.some(({ id }, index) => id !== ids[index])) {
      throw new Error(`Invalid result from route-position variant chunk: ${ids.join(',')}`)
    }

    return results.map(({ value, error }) => error === undefined ? value : new Error(error))
  })

  return spread(chunks, outcomes)
}

const main = async () => {
  const chunk = process.argv.find((argument) => argument.startsWith(CHUNK_ARG))

  if (chunk) {
    return childMain(chunk.slice(CHUNK_ARG.length).split(','))
  }

  const only = process.argv.find((argument) => argument.startsWith('--only='))
  const selected = only ? only.slice('--only='.length).split('|').filter(Boolean) : []
  const keep = (key, label) => !only || selected.some((text) => key === text || label.includes(text))
  const mutate = mutating()
  const began = performance.now()
  const failures = await run(CHECKS, worldOf())

  if (detail) {
    console.log(describeTime('head', began))
  }

  let passed = CHECKS.length - failures.length
  let total = CHECKS.length

  failures.forEach((failure) => console.log(`FAIL ${describeFailure(failure)}`))

  if (mutate) {
    const known = new Set(CHECKS.map(({ name }) => name))

    FAULTS.forEach(([label, , , , fails]) => fails.forEach((name) => assert.ok(known.has(name), `${label}: no check named ${name}`)))
    const covered = new Set(FAULTS.flatMap(([, , , , fails]) => fails))

    CHECKS.forEach(({ name }) => assert.ok(covered.has(name), `${name}: no planted fault names this check`))
    const composedCoverage = new Set(FAULTS.flatMap(([, , , , fails], index) => COMPOSED.has(index) ? fails : []))

    CHECKS.forEach(({ name }) => assert.ok(composedCoverage.has(name), `${name}: no composed fault names this check`))

    const stages = benignVariants(keep)
    const benign = await runVariants(stages, runBenign)

    benign.forEach((outcome, index) => {
      total += 1

      if (outcome instanceof Error) {
        console.log(`FAIL ${stages[index].label}: ${outcome.message}`)
      } else if (outcome.length) {
        console.log(`FAIL ${stages[index].label}: ${outcome.join('; ')}`)
      } else {
        passed += 1
      }
    })

    const attempts = faultVariants(keep)
    const outcomes = await runVariants(attempts, runFault)

    outcomes.forEach((outcome, index) => {
      total += 1

      if (outcome instanceof Error) {
        console.log(`FAIL planted fault ${attempts[index].label}: ${outcome.message}`)
      } else if (outcome.length) {
        console.log(`FAIL planted fault ${attempts[index].label}: still passes ${outcome.join(', ')}`)
      } else {
        passed += 1
      }
    })
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exit(passed === total ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
