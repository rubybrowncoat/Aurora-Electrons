// The stat tiles each page opens with (components/page/StatTiles.vue), page by page, so a custom page's tile strip can offer any of them and draw one without its page open. A tile is named `<page>.<hook>`: its page as utilities/sections.js names it, and the `hook` the page gives the tile, which StatTiles writes as `data-tile`. `label` names the tile away from its page: its own label, with a figure the page puts in it (a horizon, a focus) named instead, and what the view it is drawn under says where its own label leans on that; `view` is the page field and value the tile's row is drawn under, for a page that draws another row, or none, in its other views; `also` lists the hooks the page gives the same tile in another state (Production's research labs tile is `research-off` for a race that starts no research projects). scripts/check-tile-registry.js checks the list against the pages as drawn.

const tile = (hook, label, also = []) => ({ hook, label, also })
const row = (tiles, view = null) => ({ tiles, view })
const mode = (value) => ({ field: 'mode', value })
const view = (value) => ({ field: 'view', value })

const PAGES = {
  production: [row([tile('jobs', 'Jobs'), tile('construction-free', 'Construction free'), tile('research-idle', 'Research labs idle', ['research-off']), tile('slipways-idle', 'Slipways idle')])],
  warnings: [row([tile('needs-action', 'Needs action'), tile('attention', 'Attention'), tile('info', 'Info'), tile('muted', 'Muted'), tile('snoozed', 'Snoozed')])],
  log: [row([tile('events', 'Events in range'), tile('busiest-type', 'Busiest type'), tile('busiest-month', 'Busiest month'), tile('new-since', 'New since last look')])],
  minerals: [row([tile('in-ground', 'Minerals in the ground'), tile('best-site', 'Best untapped site'), tile('deposits-mined', 'Deposits mined'), tile('free-to-move', 'Free to move')])],
  'mineral-outlook': [row([tile('shortest-runway', 'Shortest runway'), tile('running-down', 'Minerals running down'), tile('deposits-emptying', 'Deposits emptying within the horizon'), tile('mined-per-year', 'Mined per year')])],
  'colony-outlook': [row([tile('population', 'Population'), tile('short-of-workers', 'Colonies short of workers'), tile('infrastructure-support', 'Infrastructure support reached within the horizon'), tile('infrastructure-needed', 'Infrastructure for the horizon\'s growth')])],
  logistics: [row([tile('fuelStock', 'Fuel stock'), tile('fuelPerYear', 'Fuel per year'), tile('mspStock', 'Maintenance supplies'), tile('mspPerYear', 'Supplies per year')])],
  hauling: [row([tile('to-haul', 'To haul'), tile('freighters', 'Freighters and colony ships'), tile('repeating-routes', 'Repeating routes'), tile('moved-per-year', 'Moved per year')])],
  information: [row([tile('freight', 'Freight a year'), tile('colonists', 'Colonists a year'), tile('trips', 'Trips a year'), tile('civilian-freight', 'Civilian freight a year')])],
  intelligence: [row([tile('known-races', 'Known races'), tile('ships-tracked', 'Ships tracked'), tile('ships-destroyed', 'Ships destroyed'), tile('colonies-observed', 'Colonies observed')])],
  'survey-progress': [row([tile('systems-surveyed', 'Systems fully surveyed'), tile('grav-left', 'Gravitational survey left'), tile('geo-left', 'Geological survey left'), tile('capacity', 'Survey capacity')])],
  routes: [row([tile('jumps', 'Jumps'), tile('distance', 'Distance'), tile('time', 'Travel time'), tile('reachable', 'Reachable systems')])],
  lagrange: [row([tile('stable-points', 'Stable Lagrange points'), tile('to-stabilise', 'Planets and moons to stabilise'), tile('quickest', 'Quickest to stabilise'), tile('stabilisation-ships', 'Stabilisation ships')])],
  history: [row([tile('population', 'Population'), tile('treasury', 'Treasury'), tile('fleet-tonnage', 'Fleet tonnage'), tile('research', 'Research')])],
  commanders: [row([tile('commanders', 'Commanders'), tile('unassigned', 'Unassigned'), tile('no-governor', 'Colonies without a governor'), tile('better-assignments', 'Better assignments')])],
  technologies: [row([tile('researched', 'Researched'), tile('output', 'Research output'), tile('next', 'Next to land'), tile('available', 'Available now', ['research-off'])])],
  'designed-tech': [row([tile('designs', 'Designs'), tile('in-use', 'In use'), tile('unused', 'Unused'), tile('obsolete', 'Obsolete')])],
  propulsion: [row([tile('fastest', 'Fastest set within the share'), tile('lightest', 'Lightest set for the targets'), tile('cheapest', 'Cheapest set'), tile('engine-tech', 'Engine and fuel tech')])],
  'class-planner': [row([tile('size', 'Size of the class'), tile('cost', 'Cost of the class'), tile('speed', 'Speed of the class'), tile('range', 'Range of the class'), tile('life', 'Expected maintenance life of the class'), tile('crew', 'Crew of the class'), tile('type', 'Type of the class')])],
  sensors: [
    row([tile('range-reached', 'Range reached'), tile('size-needed', 'Size needed'), tile('best-resolution', 'Best resolution'), tile('pair-cost', 'Cost of the pair')], mode('active')),
    row([tile('beam-range', 'Beam fire control range'), tile('beam-tracking', 'Beam fire control tracking speed'), tile('beam-size', 'Beam fire control size'), tile('beam-cost', 'Beam fire control cost')], mode('beam')),
  ],
  shipyards: [
    row([tile('refits-priced', 'Refits priced'), tile('refit-yards', 'Yards that refit and retool'), tile('refits-running', 'Refits running'), tile('retools-running', 'Retools running')], view('refits')),
    row([tile('shipyards', 'Shipyards'), tile('free-slipways', 'Free slipways'), tile('work-running', 'Work running'), tile('operations', 'Shipyard operations')], view('yards')),
    row([tile('can-take', 'Yards that can take the class now'), tile('busy', 'Yards busy for the class'), tile('after-retool', 'Yards for the class after a retool'), tile('cannot-take', 'Yards that cannot take the class')], view('classes')),
  ],
  deployment: [row([tile('duration', 'Duration of the deployment'), tile('fuel', 'Fuel at the end of the deployment'), tile('supplies', 'Supplies at the end of the deployment'), tile('clock', 'Highest maintenance clock at the end of the deployment'), tile('deployment', 'Deployment of the limiting ship at the end'), tile('verdict', 'Deployment checklist')])],
}

// Every tile, page by page in the order above and each page's tiles in the order it draws them: `{ key, page, hook, label, view, also }`.
export const TILE_REGISTRY = Object.freeze(Object.entries(PAGES).flatMap(([page, rows]) => rows.flatMap((one) => one.tiles.map((entry) => Object.freeze({ key: `${page}.${entry.hook}`, page, hook: entry.hook, label: entry.label, view: one.view ? Object.freeze({ ...one.view }) : null, also: Object.freeze([...entry.also]) })))))

const BY_KEY = new Map(TILE_REGISTRY.map((entry) => [entry.key, entry]))

// The registry entry of a key, null for a key it does not hold.
export const tileOf = (key) => (typeof key === 'string' && BY_KEY.get(key)) || null

// A page's tiles, empty for a page that draws none.
export const tilesOfPage = (page) => TILE_REGISTRY.filter((entry) => entry.page === page)

// The pages that draw a row of tiles.
export const TILE_PAGES = Object.freeze([...new Set(TILE_REGISTRY.map((entry) => entry.page))])

// The tile of an entry among the rows a page draws (each the list of tile objects it passes to StatTiles): the one whose hook is the entry's, or one of its `also`; null when no row drawn holds it.
export const liveTileOf = (rows, entry) => {
  const hooks = [entry.hook, ...entry.also]

  for (const tiles of rows) {
    const found = (tiles || []).find((one) => one && hooks.includes(one.hook))

    if (found) return found
  }

  return null
}
