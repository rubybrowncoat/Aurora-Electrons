// The sections of every page and the choices made about them: which are hidden, which start folded and in what order they are drawn. A section is a top-level panel of a page, drawn by components/page/PageSection.vue under its key `<page>.<slug>` (or `<page>.<family>.<id>` for one of a list), which it writes on the panel as `data-section`. The registry lists each page's sections in their default order with a title, so the Sections drawer and Settings can list a page that is not open.
//
// A section's `width` is the share of the row its designed column takes from the `from` breakpoint up (full width below it), which the section grid keeps when the page is drawn in a chosen order; `wider` gives the share from a larger breakpoint up where the designed column changes there; `view` names the page field and value a section is drawn under; `family` lists the ids of a section drawn once per item; `ownFold` marks a section that folds itself (it keeps its own toggle and takes its starting state from here). A page's `layout` is how the section grid lays its sections out in a chosen order: `flex` in rows, `masonry` in balanced columns.
//
// The choices are one app-wide settings value, `sectionChoices`: `{ version: 1, pages: { <page>: { order: [key], hidden: [key], startsFolded: [key] } } }`, read and written whole and only through this module, since keys hold dots, which a settings path would take for nesting. A page with nothing chosen has no entry, and `order` is left out while the default order stands.
//
// Custom pages (pages/custom.vue) are a second app-wide value, `customPages`: `{ version: 2, categories: [{ id, name, icon }], pages: [{ id, name, category, icon, layout, entries }] }`, read and written whole as well. A custom page draws the chosen sections of other pages in its own grid, in rows (`flex`) or balanced columns (`masonry`), and sits in the navigation under `category`, a sidebar category of the app or a custom one of `categories`, with `icon` (utilities/icons.js; null draws the default). An entry is a section, `{ key, width, startsFolded, title, pins }` at `width` (full, 1/2, 1/3 or 2/3); `title` is the section's title when it was chosen, shown for a key that no longer exists, and `pins` the focus of its source page it was chosen under (the page's link query), if any. An entry may instead be a container, `{ kind: 'container', id, width, layout, entries }`, which takes `width` of the page's row and holds sections (and tile strips) of its own, stacked (`column`) or side by side at their widths within it (`row`); a container holds no container. Or a tile strip, `{ kind: 'tiles', id, width, tiles: [{ key: '<page>.<hook>', title }] }`, single stat tiles of other pages in one row. A record of version 1 has no categories, icons, containers or strips, and reads as version 2 without them.

import { fileSlug } from './file-slug'
import { isIcon } from './icons'
import { PAGES, SECTIONS } from './navigation'
import { TILE_REGISTRY, tileOf } from './tile-registry'

export const STORE_KEY = 'sectionChoices'
export const VERSION = 1

const WIDTHS = ['full', '1/2', '1/3', '2/3', '5/12', '7/12']

const section = (key, title, options = {}) => Object.freeze({ key, title, width: 'full', from: null, wider: null, view: null, family: null, ownFold: false, ...options })
const half = (from) => ({ width: '1/2', from })

const WARNING_GROUPS = [['industry', 'Industry'], ['research', 'Research'], ['colonies', 'Colonies'], ['fleets', 'Fleets'], ['ships', 'Ships'], ['administration', 'Administration'], ['space', 'Contacts and space']]
const HISTORY_CHARTS = [['population', 'Population'], ['wealth', 'Wealth'], ['fleet', 'Fleet tonnage'], ['research', 'Research and exploration'], ['minerals', 'Mineral stockpiles'], ['installations', 'Installations'], ['logistics', 'Fuel and maintenance supplies']]
const INTELLIGENCE_CHARTS = [['diplomacy', 'Diplomatic points'], ['fleet', 'Ships tracked'], ['intelligence', 'Intelligence and translation']]

const family = (entries) => Object.freeze(entries.map(([id, title]) => Object.freeze({ id, title })))

const page = (layout, sections, options = {}) => Object.freeze({ layout, hostable: true, reason: null, ...options, sections: Object.freeze(sections) })

// Pages by their route without the slash (`/` is `empires`), sections in the order the page draws them.
export const SECTION_PAGES = Object.freeze({
  production: page('flex', [
    section('production.work-in-progress', 'Work in progress'),
    section('production.assumed-arrivals', 'Assumed arrivals'),
    section('production.completions', 'Completions', { width: '5/12', from: 'xl' }),
    section('production.idle-capacity', 'Idle capacity by colony', { width: '7/12', from: 'xl' }),
    section('production.component-calculator', 'Component calculator'),
    section('production.procurement-manifest', 'Procurement manifest'),
  ]),
  warnings: page('masonry', [
    section('warnings.group', 'Warnings group', { ...half('xl'), family: family(WARNING_GROUPS) }),
  ]),
  'weapon-readiness': page('flex', [
    section('weapon-readiness.weapons', 'Weapons'),
    section('weapon-readiness.defence', 'Point defence'),
  ]),
  log: page('flex', [
    section('log.pinned', 'Pinned'),
    section('log.archive', 'Event archive'),
    section('log.checklist', 'Short-interval checklist', { ownFold: true }),
    section('log.ground', 'Ground battles'),
    section('log.combat', 'Combat summary'),
    section('log.timeline', 'Timeline'),
    section('log.events', 'Events'),
  ]),
  minerals: page('flex', [
    section('minerals.by-mineral', 'By mineral', { width: '7/12', from: 'xl' }),
    section('minerals.deposits-by-system', 'Deposits by system', { width: '5/12', from: 'xl' }),
    section('minerals.bodies', 'Bodies with deposits'),
    section('minerals.civilian-candidates', 'Civilian mining candidates'),
    section('minerals.civilian-by-system', 'Civilian mining by system'),
    section('minerals.colonies', 'Minerals in the colonies'),
    section('minerals.civilian-policy', 'Civilian mining policy'),
  ]),
  'mineral-outlook': page('flex', [
    section('mineral-outlook.focus', 'Outlook of the chosen mineral'),
    section('mineral-outlook.runway', 'Mineral runway'),
    section('mineral-outlook.uses', 'Mineral uses'),
    section('mineral-outlook.supply', 'Extraction, export and delivered supply'),
    section('mineral-outlook.deficit-sites', 'Sites for a deficit mineral'),
    section('mineral-outlook.investment', 'Mining investment'),
    section('mineral-outlook.deposits-mined', 'Deposits being mined'),
  ]),
  finances: page('flex', [
    section('finances.cycles', 'Income and spending per cycle'),
    section('finances.sources', 'Income and spending by source', half('lg')),
    section('finances.treasury', 'Treasury', half('lg')),
    section('finances.reconciliation', 'Treasury against the log'),
    section('finances.payouts', 'Civilian shipping-line payouts'),
    section('finances.shipping-runway', 'Treasury runway under shipping scenarios'),
  ]),
  notebook: page('flex', [
    section('notebook.changes', 'Economic changes since baseline'),
    section('notebook.editor', 'Note editor'),
    section('notebook.notes', 'Project notes'),
    section('notebook.body-tags', 'Body tags'),
  ]),
  'colony-outlook': page('flex', [
    section('colony-outlook.colonies', 'Colonies'),
    section('colony-outlook.ark', 'Ark population'),
    section('colony-outlook.colonist-floor', 'Colonist floor'),
    section('colony-outlook.mine-bootstrap', 'Mine bootstrap'),
  ]),
  habitability: page('flex', [
    section('habitability.worksheet', 'Colony comparison'),
    section('habitability.candidates', 'Colonization candidates'),
  ]),
  logistics: page('flex', [
    section('logistics.fuel-balance', 'Fuel balance per year', { width: '5/12', from: 'lg', view: { field: 'view', value: 'fuel' } }),
    section('logistics.burn-by-class', 'Burn by class', { width: '7/12', from: 'lg', view: { field: 'view', value: 'fuel' } }),
    section('logistics.colony-fuel', 'Colony fuel and refineries', { view: { field: 'view', value: 'fuel' } }),
    section('logistics.tankers', 'Tankers and fuel service', { view: { field: 'view', value: 'fuel' } }),
    section('logistics.harvesters', 'Sorium harvesters', { view: { field: 'view', value: 'fuel' } }),
    section('logistics.harvester-sizing', 'Harvester fleet sizing', { view: { field: 'view', value: 'fuel' } }),
    section('logistics.maintenance-locations', 'Maintenance locations', { view: { field: 'view', value: 'maintenance' } }),
    section('logistics.msp-supply', 'Maintenance supplies with incoming minerals', { view: { field: 'view', value: 'maintenance' } }),
    section('logistics.base-checklist', 'Frontier base checklist', { view: { field: 'view', value: 'maintenance' } }),
    section('logistics.supply-ships', 'Supply ships', { view: { field: 'view', value: 'maintenance' } }),
    section('logistics.reserves', 'Reserves', { view: { field: 'view', value: 'reserves' } }),
    section('logistics.ordnance', 'Ordnance coverage', { view: { field: 'view', value: 'ordnance' } }),
    section('logistics.empire-summary', 'Empire summary', { view: { field: 'view', value: 'summary' } }),
    section('logistics.replenishment', 'Replenishment sources', { view: { field: 'view', value: 'replenish' } }),
    section('logistics.stations', 'Fleet stations and supply bases', { view: { field: 'view', value: 'stations' } }),
  ]),
  hauling: page('flex', [
    section('hauling.plan', 'Hauling plan'),
    section('hauling.repeating-routes', 'Repeating routes'),
    section('hauling.route-coverage', 'Route coverage'),
    section('hauling.standing-fleets', 'Standing-order fleets'),
    section('hauling.desired-routes', 'Desired routes'),
    section('hauling.deliveries', 'Deliveries by destination', half('xl')),
    section('hauling.freighter-classes', 'Freighter classes', half('xl')),
  ]),
  information: page('flex', [
    section('information.fleets-on-run', 'Fleets on this run'),
    section('information.fleets-together', 'Fleets sailing together'),
    section('information.tug-packages', 'Tug and barge comparison'),
    section('information.cargo-manifest', 'Cargo manifest'),
    section('information.work-orders', 'Civilian work orders'),
  ]),
  map: page('flex', [], { hostable: false, reason: 'no-sections' }),
  intelligence: page('flex', [
    section('intelligence.races', 'Known races'),
    section('intelligence.race', 'The chosen race'),
    section('intelligence.communication', 'Communication attempt'),
    section('intelligence.chart', 'Intelligence chart', { width: '1/3', from: 'lg', family: family(INTELLIGENCE_CHARTS) }),
    section('intelligence.observed', 'Observed'),
  ]),
  'survey-progress': page('flex', [
    section('survey-progress.map', 'Survey map'),
    section('survey-progress.systems', 'Systems'),
    section('survey-progress.fleets', 'Survey fleets'),
    section('survey-progress.queue', 'Saved survey queue'),
    section('survey-progress.probes', 'Probe comparison'),
    section('survey-progress.coverage', 'Probe coverage'),
    section('survey-progress.ground-surveys', 'Ground surveys'),
    section('survey-progress.deployments', 'Specialist deployments'),
    section('survey-progress.targets', 'Survey targets'),
    section('survey-progress.ruins', 'Ruins and ancient constructs'),
    section('survey-progress.xenoarchaeology', 'Xenoarchaeology research'),
    section('survey-progress.formations', 'Ground formations'),
  ]),
  routes: page('flex', [
    section('routes.stops', 'Stops', { width: '5/12', from: 'lg', wider: { xl: '1/3' } }),
    section('routes.map', 'Route map', { width: '7/12', from: 'lg', wider: { xl: '2/3' } }),
    section('routes.detail', 'Route detail'),
    section('routes.fuel', 'Fuel on the route'),
    section('routes.distances', 'Distances from the first stop'),
  ]),
  lagrange: page('flex', [
    section('lagrange.map', 'Lagrange map'),
    section('lagrange.bodies', 'Planets and moons'),
    section('lagrange.stabilisation-ships', 'Stabilisation ships'),
    section('lagrange.jump-point-infrastructure', 'Jump point infrastructure'),
    section('lagrange.deployed-buoys', 'Deployed buoys'),
    section('lagrange.buoy-changes', 'Buoy changes'),
    section('lagrange.foreign-buoys', 'Buoys in other races\' territory'),
    section('lagrange.aether-gates', 'Aether Gate monitoring'),
  ]),
  history: page('flex', [
    section('history.campaign', 'Campaign'),
    section('history.rivals', 'Rivals', { view: { field: 'view', value: 'charts' } }),
    section('history.chart', 'History chart', { ...half('lg'), view: { field: 'view', value: 'charts' }, family: family(HISTORY_CHARTS) }),
    section('history.snapshot-table', 'Snapshot table', { view: { field: 'view', value: 'table' } }),
    section('history.milestones', 'Milestones'),
    section('history.stock-rates', 'Stock rates'),
    section('history.colony-series', 'Colony series'),
    section('history.retention', 'Retention'),
    section('history.backup', 'Backup'),
  ]),
  commanders: page('flex', [
    section('commanders.assignments', 'Better assignments'),
    section('commanders.roster', 'Roster'),
    section('commanders.profiles', 'Officer suitability'),
    section('commanders.former', 'Former commanders'),
    section('commanders.structure', 'Command structure'),
    section('commanders.naval-review', 'Naval command review'),
  ]),
  technologies: page('flex', [], { hostable: false, reason: 'no-sections' }),
  'designed-tech': page('flex', [
    section('designed-tech.category', 'Designs of the chosen category'),
    section('designed-tech.compare', 'Compare designs'),
    section('designed-tech.class', 'Classes that mount the design'),
    section('designed-tech.manual', 'Manual components'),
    section('designed-tech.missile-hit', 'Missile hit chance'),
  ]),
  propulsion: page('flex', [
    section('propulsion.research', 'Engine research'),
    section('propulsion.sets', 'Propulsion sets'),
    section('propulsion.mission-brief', 'Mission brief'),
    section('propulsion.trade-off', 'Trade-off'),
    section('propulsion.efficient-sets', 'Efficient sets'),
    section('propulsion.fuel-tanks', 'Fuel tanks', half('xl')),
    section('propulsion.burn-endurance', 'Burn and endurance', half('xl')),
    section('propulsion.jump-drive', 'Jump drive'),
  ]),
  'class-planner': page('flex', [
    section('class-planner.fittings', 'Fittings', { width: '7/12', from: 'xl' }),
    section('class-planner.summary', 'Figures', { width: '5/12', from: 'xl' }),
    section('class-planner.armour', 'Armour layers', half('xl')),
    section('class-planner.maintenance', 'Engineering and maintenance', half('xl')),
    section('class-planner.crew', 'Deployment and crew', half('xl')),
    section('class-planner.power', 'Weapon power', half('xl')),
    section('class-planner.packages', 'Engineering and storage packages'),
    section('class-planner.sweeps', 'Fuel and sensor sweeps'),
    section('class-planner.jump', 'Jump drives'),
    section('class-planner.bays', 'Hangar bays'),
    section('class-planner.signatures', 'Signatures', half('xl')),
    section('class-planner.type', 'Military or commercial', half('xl')),
    section('class-planner.minerals', 'Minerals'),
    section('class-planner.mission-brief', 'Mission brief'),
    section('class-planner.ships', 'Ships of this class'),
  ]),
  'missile-designer': page('flex', [
    section('missile-designer.scenario', 'Baseline and scenario'),
    section('missile-designer.tech-levels', 'Tech levels'),
    section('missile-designer.comparison', 'Comparison'),
    section('missile-designer.alternatives', 'Alternatives'),
    section('missile-designer.optimiser', 'Missile optimiser'),
    section('missile-designer.launcher-coverage', 'Launcher coverage'),
    section('missile-designer.sensor-sizing', 'Sensor sizing for the target'),
    section('missile-designer.saved', 'Saved comparisons'),
  ]),
  'armour-replay': page('flex', [
    section('armour-replay.hits', 'Armour and hits'),
    section('armour-replay.samples', 'Armour samples'),
    section('armour-replay.attack', 'Attack setup'),
  ]),
  sensors: page('flex', [
    section('sensors.missile-handoff', 'Missile from the Missile Designer'),
    section('sensors.signatures', 'Signatures', { view: { field: 'mode', value: 'passive' } }),
    section('sensors.speed-detection', 'Speed and detection', { view: { field: 'mode', value: 'passive' } }),
    section('sensors.passive-range', 'Passive range', { view: { field: 'mode', value: 'passive' } }),
    section('sensors.thermal-reduction', 'Thermal reduction', { view: { field: 'mode', value: 'passive' } }),
    section('sensors.sizing', 'Sizing', { view: { field: 'mode', value: 'active' } }),
    section('sensors.range-curve', 'Range curve', { view: { field: 'mode', value: 'active' } }),
    section('sensors.saved-pair', 'Saved pair', { view: { field: 'mode', value: 'active' } }),
    section('sensors.hardening', 'Hardening and ECCM', { view: { field: 'mode', value: 'active' } }),
    section('sensors.existing-designs', 'Existing designs', { view: { field: 'mode', value: 'active' } }),
    section('sensors.classes-against-pair', 'Classes against the proposed pair', { view: { field: 'mode', value: 'active' } }),
    section('sensors.beam-requirement', 'Requirement', { view: { field: 'mode', value: 'beam' } }),
    section('sensors.beam-multipliers', 'Multipliers', { view: { field: 'mode', value: 'beam' } }),
    section('sensors.beam-fire-controls', 'Existing beam fire controls', { view: { field: 'mode', value: 'beam' } }),
    section('sensors.fleet-coverage', 'Fleet coverage', { view: { field: 'mode', value: 'fleet' } }),
    section('sensors.fleet-losses', 'Losses', { view: { field: 'mode', value: 'fleet' } }),
    section('sensors.fleet-sources', 'Other sources in the system', { view: { field: 'mode', value: 'fleet' } }),
    section('sensors.lead-time', 'Time to respond', { view: { field: 'mode', value: 'lead' } }),
    section('sensors.lead-sweep', 'Lead time sweep', { view: { field: 'mode', value: 'lead' } }),
  ]),
  shipyards: page('flex', [
    section('shipyards.yards', 'Shipyards', { view: { field: 'view', value: 'yards' } }),
    section('shipyards.growth', 'Yard growth', { view: { field: 'view', value: 'growth' } }),
    section('shipyards.refit-matrix', 'Refit matrix', { view: { field: 'view', value: 'refits' } }),
    section('shipyards.selected-refit', 'Selected refit', { view: { field: 'view', value: 'refits' } }),
    section('shipyards.class-yards', 'Yards for the class'),
    section('shipyards.platform-paths', 'Platform production paths', { view: { field: 'view', value: 'classes' } }),
    section('shipyards.running', 'Running refits and retools'),
    section('shipyards.readiness', 'Class readiness', { view: { field: 'view', value: 'readiness' } }),
    section('shipyards.batches', 'Release batches', { view: { field: 'view', value: 'batches' } }),
    section('shipyards.bridging', 'Bridging', { view: { field: 'view', value: 'bridging' } }),
  ]),
  deployment: page('flex', [
    section('deployment.start', 'Clocks and stocks at the start'),
    section('deployment.stops', 'Stops'),
    section('deployment.checklist', 'Checklist', { width: '5/12', from: 'xl' }),
    section('deployment.timeline', 'Timeline', { width: '7/12', from: 'xl' }),
    section('deployment.ships', 'Ships'),
    section('deployment.carriers', 'Carriers and craft'),
    section('deployment.route', 'Route legs', { width: '7/12', from: 'xl' }),
    section('deployment.gaps', 'What is not counted', { width: '5/12', from: 'xl' }),
  ]),
  empires: page('flex', [
    section('empires.save', 'Save'),
  ], { hostable: false, reason: 'app' }),
  settings: page('masonry', [
    section('settings.display-numbers', 'Formats and computer-run empires', half('md')),
    section('settings.remembered-views', 'Remembered views', half('md')),
    section('settings.buoy-history', 'Buoy history'),
    section('settings.display', 'Theme Manager'),
    section('settings.preferences-io', 'Export and import preferences'),
    section('settings.updates', 'New versions'),
    section('settings.sections', 'Sections'),
  ], { hostable: false, reason: 'app' }),
  about: page('masonry', [
    section('about.app', 'Aurora Electrons', half('md')),
    section('about.links', 'Links', half('md')),
    section('about.data', 'Data', half('md')),
    section('about.built-with', 'Built with', half('md')),
    section('about.credits', 'Credits', { ownFold: true }),
    section('about.contribute', 'Contribute', { ownFold: true }),
  ], { hostable: false, reason: 'app' }),
  custom: page('flex', [
    section('custom.editor', 'Edit the page'),
  ], { hostable: false, reason: 'custom' }),
})

// Whether a name is a page of the registry: an own key, so a stored key such as `constructor.x` names none.
export const isPage = (name) => typeof name === 'string' && Object.prototype.hasOwnProperty.call(SECTION_PAGES, name)

// The page of a route (`/finances` → `finances`, `/` → `empires`); null for a route with no page here.
export const pageOfRoute = (path) => {
  const name = path === '/' ? 'empires' : String(path || '').replace(/^\//, '').split(/[?#]/)[0]

  return isPage(name) ? name : null
}

// The page a key belongs to: its first segment.
export const pageOfKey = (key) => String(key).split('.')[0]

// A page's sections in default order, a family expanded into one entry per item: `{ key, title, width, from, view, ownFold, family }`, where `family` is the key of the family a generated entry belongs to.
export const sectionsOf = (name) => {
  const entry = isPage(name) ? SECTION_PAGES[name] : null

  if (!entry) return []

  return entry.sections.flatMap((one) => (one.family ? one.family.map((item) => ({ ...one, key: `${one.key}.${item.id}`, title: item.title, family: one.key })) : [{ ...one, family: null }]))
}

// The definition of one key, null when no page has it.
export const sectionOf = (key) => sectionsOf(pageOfKey(key)).find((one) => one.key === key) || null

export const isWidth = (width) => WIDTHS.includes(width)

const keysIn = (list, known) => (Array.isArray(list) ? [...new Set(list.filter((key) => typeof key === 'string' && known.has(key)))] : [])

// The stored record as a plain object, `{ version, pages }`, whatever the settings hold: anything else reads as nothing chosen.
export const storedRecord = (config) => {
  const stored = config.get(STORE_KEY)

  return stored && typeof stored === 'object' && stored.version === VERSION && stored.pages && typeof stored.pages === 'object' ? stored : { version: VERSION, pages: {} }
}

// A page's choices from a record: `{ order, hidden, startsFolded }` as lists of keys the registry knows (a key it no longer knows is ignored), `order` null while the default order stands.
export const choicesIn = (record, name) => {
  const known = new Set(sectionsOf(name).map((one) => one.key))
  const stored = (record && record.pages && record.pages[name]) || {}
  const order = keysIn(stored.order, known)

  return { order: order.length ? order : null, hidden: keysIn(stored.hidden, known), startsFolded: keysIn(stored.startsFolded, known) }
}

// A page's keys in the chosen order. A key the stored order lacks (a section added later) goes right after the nearest key before it in the default order that the stored order holds, or first when there is none.
export const ordered = (name, order) => {
  const defaults = sectionsOf(name).map((one) => one.key)

  if (!order || !order.length) return defaults

  const result = order.filter((key) => defaults.includes(key))

  defaults.forEach((key, index) => {
    if (result.includes(key)) return

    const before = defaults.slice(0, index).reverse().find((one) => result.includes(one))

    result.splice(before === undefined ? 0 : result.indexOf(before) + 1, 0, key)
  })

  return result
}

export const isDefaultOrder = (name, order) => {
  const defaults = sectionsOf(name).map((one) => one.key)
  const current = ordered(name, order)

  return current.every((key, index) => key === defaults[index])
}

// The record with a page's choices replaced: keys the registry lacks are dropped, an order equal to the default is left out, and a page with nothing chosen loses its entry. Every other page's entry is kept as stored.
export const withChoices = (record, name, choices) => {
  const known = new Set(sectionsOf(name).map((one) => one.key))
  const order = keysIn(choices.order, known)
  const entry = {}

  if (order.length && !isDefaultOrder(name, order)) entry.order = ordered(name, order)

  const hidden = keysIn(choices.hidden, known)
  const startsFolded = keysIn(choices.startsFolded, known)

  if (hidden.length) entry.hidden = hidden
  if (startsFolded.length) entry.startsFolded = startsFolded

  const pages = { ...((record && record.pages) || {}) }

  if (Object.keys(entry).length) {
    pages[name] = entry
  } else {
    delete pages[name]
  }

  return { version: VERSION, pages }
}

// Writes a page's choices into the settings and returns the record written.
export const saveChoices = (config, name, choices) => {
  const record = withChoices(storedRecord(config), name, choices)

  config.set(STORE_KEY, record)

  return record
}

export const resetPage = (config, name) => saveChoices(config, name, { order: null, hidden: [], startsFolded: [] })

// Whether a section starts folded this session: a fold or unfold by hand in this session wins, then the stored choice.
export const foldedOf = (key, record, session) => {
  if (session && Object.prototype.hasOwnProperty.call(session, key)) return session[key]

  return choicesIn(record, pageOfKey(key)).startsFolded.includes(key)
}

// Custom pages.

export const CUSTOM_KEY = 'customPages'
export const CUSTOM_VERSION = 2
export const CUSTOM_WIDTHS = Object.freeze(['full', '1/2', '1/3', '2/3'])
export const CUSTOM_LAYOUTS = Object.freeze(['flex', 'masonry'])
export const CONTAINER_LAYOUTS = Object.freeze(['column', 'row'])
// The icons drawn for a custom page or a custom category without one of its own.
export const DEFAULT_PAGE_ICON = 'mdi-view-dashboard-edit-outline'
export const DEFAULT_CATEGORY_ICON = 'mdi-folder-star-outline'

// The widths and layouts as the custom page's controls name them.
export const CUSTOM_WIDTH_CHOICES = Object.freeze([{ value: 'full', text: 'Full' }, { value: '2/3', text: 'Two thirds' }, { value: '1/2', text: 'Half' }, { value: '1/3', text: 'One third' }])
export const CUSTOM_LAYOUT_CHOICES = Object.freeze([{ value: 'flex', text: 'Rows' }, { value: 'masonry', text: 'Columns' }])
export const CONTAINER_LAYOUT_CHOICES = Object.freeze([{ value: 'column', text: 'Stacked' }, { value: 'row', text: 'Side by side' }])

// What the router view of a route is keyed by: its path, and for a custom page the page it shows, so each custom page is a page of its own.
export const routeKeyOf = (route) => (route.path === '/custom' ? `/custom?page=${route.query.page || ''}` : route.path)

const CATEGORIES = SECTIONS.map((one) => one.id)
const ID = /^[a-z0-9][a-z0-9-]*$/
const TILE_KEY = /^([a-z0-9][a-z0-9-]*)\.([A-Za-z0-9][A-Za-z0-9-]*)$/

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// The route of a registry page (`empires` → `/`) and its title in the navigation.
export const routeOfPage = (name) => (name === 'empires' ? '/' : `/${name}`)
export const pageTitleOf = (name) => (PAGES.find((one) => one.route === routeOfPage(name)) || { title: name }).title

// Whether a section can be drawn on a custom page: its key is in the registry and its page can be hosted.
export const isHostable = (key) => Boolean(sectionOf(key)) && SECTION_PAGES[pageOfKey(key)].hostable

// Every section a custom page can draw, page by page in registry order: `{ key, title, page, pageTitle }`.
export const hostableSections = () => Object.keys(SECTION_PAGES).filter((name) => SECTION_PAGES[name].hostable).flatMap((name) => sectionsOf(name).map((one) => ({ key: one.key, title: one.title, page: name, pageTitle: pageTitleOf(name) })))

// A focus as a link query holds: text, or a list of texts; anything else is dropped, and the names are sorted so one focus has one spelling.
const pinsIn = (pins) => {
  if (!pins || typeof pins !== 'object' || Array.isArray(pins)) return {}

  const value = (one) => (typeof one === 'number' && Number.isFinite(one) ? String(one) : one)
  const kept = Object.entries(pins).map(([name, one]) => [name, Array.isArray(one) ? one.map(value).filter((item) => typeof item === 'string') : value(one)]).filter(([, one]) => (Array.isArray(one) ? one.length > 0 : typeof one === 'string' && one !== ''))

  return Object.fromEntries(kept.sort(([a], [b]) => a.localeCompare(b)))
}

// A section entry. One whose key names no page of the registry is dropped; one whose page has lost the key is kept, shown as removed.
const entryIn = (entry) => {
  if (!isObject(entry) || entry.kind !== undefined || typeof entry.key !== 'string' || !isPage(pageOfKey(entry.key))) return null

  const pins = pinsIn(entry.pins)
  const kept = { key: entry.key, width: CUSTOM_WIDTHS.includes(entry.width) ? entry.width : 'full', startsFolded: entry.startsFolded === true, title: typeof entry.title === 'string' && entry.title ? entry.title : entry.key }

  if (Object.keys(pins).length) kept.pins = pins

  return kept
}

// A tile strip: each tile names a hook of a page a custom page can host; a tile of another page, or named twice, is dropped.
const tilesIn = (one) => {
  if (!isObject(one) || one.kind !== 'tiles' || typeof one.id !== 'string' || !ID.test(one.id)) return null

  const seen = new Set()
  const tiles = (Array.isArray(one.tiles) ? one.tiles : []).filter((tile) => isObject(tile) && typeof tile.key === 'string' && TILE_KEY.test(tile.key) && isPage(pageOfKey(tile.key)) && SECTION_PAGES[pageOfKey(tile.key)].hostable && !seen.has(tile.key) && seen.add(tile.key)).map((tile) => ({ key: tile.key, title: typeof tile.title === 'string' && tile.title ? tile.title : tile.key }))

  return { kind: 'tiles', id: one.id, width: CUSTOM_WIDTHS.includes(one.width) ? one.width : 'full', tiles }
}

// A page's entries made whole: a section's key and a container's or strip's id each once in the whole page, a container's own entries sections and strips alone.
const entriesIn = (list) => {
  const keys = new Set()
  const ids = new Set()
  const inner = (entry) => {
    if (isObject(entry) && entry.kind === 'tiles') {
      const strip = tilesIn(entry)

      return strip && !ids.has(strip.id) && ids.add(strip.id) ? strip : null
    }

    const one = entryIn(entry)

    return one && !keys.has(one.key) && keys.add(one.key) ? one : null
  }
  const outer = (entry) => {
    if (!isObject(entry) || entry.kind !== 'container') return inner(entry)
    if (typeof entry.id !== 'string' || !ID.test(entry.id) || ids.has(entry.id)) return null

    ids.add(entry.id)

    return { kind: 'container', id: entry.id, width: CUSTOM_WIDTHS.includes(entry.width) ? entry.width : 'full', layout: CONTAINER_LAYOUTS.includes(entry.layout) ? entry.layout : 'column', entries: (Array.isArray(entry.entries) ? entry.entries : []).map(inner).filter(Boolean) }
  }

  return (Array.isArray(list) ? list : []).map(outer).filter(Boolean)
}

// A page under a category of the app or one of `categories` (the ids of the record's custom categories); any other category reads as the first of the app's.
const pageIn = (one, categories) => {
  if (!isObject(one) || typeof one.id !== 'string' || !ID.test(one.id) || typeof one.name !== 'string' || !one.name.trim()) return null

  const category = CATEGORIES.includes(one.category) || categories.has(one.category) ? one.category : CATEGORIES[0]

  return { id: one.id, name: one.name.trim(), category, icon: isIcon(one.icon) ? one.icon : null, layout: CUSTOM_LAYOUTS.includes(one.layout) ? one.layout : 'flex', entries: entriesIn(one.entries) }
}

// A custom category: an id none of the app's categories has, a name, and an icon or null.
const categoryIn = (one) => {
  if (!isObject(one) || typeof one.id !== 'string' || !ID.test(one.id) || CATEGORIES.includes(one.id) || typeof one.name !== 'string' || !one.name.trim()) return null

  return { id: one.id, name: one.name.trim(), icon: isIcon(one.icon) ? one.icon : null }
}

// A record as stored, made whole, a record of version 1 read as version 2: a category or page without an id or a name, or with an id taken before it, is dropped; an entry's key is kept even when the registry no longer has it, so the page can show it as removed.
export const customRecordIn = (stored) => {
  const known = isObject(stored) && (stored.version === 1 || stored.version === CUSTOM_VERSION) && Array.isArray(stored.pages)
  const ids = new Set()
  const categories = known && stored.version === CUSTOM_VERSION && Array.isArray(stored.categories) ? stored.categories.map(categoryIn).filter((one) => one && !ids.has(one.id) && ids.add(one.id)) : []
  const pageIds = new Set()
  const pages = known ? stored.pages.map((one) => pageIn(one, ids)).filter((one) => one && !pageIds.has(one.id) && pageIds.add(one.id)) : []

  return { version: CUSTOM_VERSION, categories, pages }
}

export const storedCustomPages = (config) => customRecordIn(config.get(CUSTOM_KEY))

// Where the first save over a record of version 1 keeps that record as it was, so a return to a release that reads version 1 alone can put it back by hand. Written once and never again.
export const CUSTOM_V1_KEY = 'customPagesV1'

// Writes the whole record and returns it as written. The first time it writes over a stored record of version 1, it keeps that record unchanged under CUSTOM_V1_KEY first.
export const saveCustomPages = (config, record) => {
  const whole = customRecordIn({ ...record, version: CUSTOM_VERSION })
  const stored = config.get(CUSTOM_KEY)

  if (isObject(stored) && stored.version === 1 && config.get(CUSTOM_V1_KEY) === undefined) config.set(CUSTOM_V1_KEY, stored)
  config.set(CUSTOM_KEY, whole)

  return whole
}

export const customPageOf = (record, id) => (record && Array.isArray(record.pages) ? record.pages.find((one) => one.id === id) || null : null)

// The record with one page put in place of the page of its id, or added last.
export const withCustomPage = (record, one) => {
  const pages = record.pages.some((page) => page.id === one.id) ? record.pages.map((page) => (page.id === one.id ? one : page)) : [...record.pages, one]

  return customRecordIn({ ...record, version: CUSTOM_VERSION, pages })
}

export const withoutCustomPage = (record, id) => customRecordIn({ ...record, version: CUSTOM_VERSION, pages: record.pages.filter((one) => one.id !== id) })

// The record with one custom category put in place of the category of its id, or added last.
export const withCustomCategory = (record, one) => {
  const categories = record.categories.some((category) => category.id === one.id) ? record.categories.map((category) => (category.id === one.id ? one : category)) : [...record.categories, one]

  return customRecordIn({ ...record, version: CUSTOM_VERSION, categories })
}

// The record without a custom category, or null while a page is in it: a category in use is never deleted, its pages are moved to another category first.
export const withoutCustomCategory = (record, id) => (record.pages.some((one) => one.category === id) ? null : customRecordIn({ ...record, version: CUSTOM_VERSION, categories: record.categories.filter((one) => one.id !== id) }))

// The custom pages in a category.
export const pagesInCategory = (record, id) => record.pages.filter((one) => one.category === id)

// An id none of `taken` holds, from the time given.
const freshId = (prefix, taken, now) => {
  let step = 0

  while (taken.has(`${prefix}-${(now + step).toString(36)}`)) step += 1

  return `${prefix}-${(now + step).toString(36)}`
}

// An id no page of the record holds, from the time given.
export const newCustomPageId = (record, now = Date.now()) => freshId('page', new Set(record.pages.map((one) => one.id)), now)

// An id no category, of the app or of the record, holds.
export const newCategoryId = (record, now = Date.now()) => freshId('category', new Set([...CATEGORIES, ...record.categories.map((one) => one.id)]), now)

// The categories of the navigation: the app's, then the record's custom ones, `{ id, title, icon, custom }`; a custom category has no accent, so it is drawn in the neutral colour.
export const customCategoriesOf = (record) => ((record && record.categories) || []).map((one) => ({ id: one.id, title: one.name, icon: one.icon || DEFAULT_CATEGORY_ICON, custom: true }))
export const navCategoriesOf = (record) => [...SECTIONS.map((one) => ({ ...one, custom: false })), ...customCategoriesOf(record)]

// The categories a custom page can be placed in, as a select lists them, each with its icon.
export const categoryChoicesOf = (record) => navCategoriesOf(record).map((one) => ({ value: one.id, text: one.title, icon: one.icon }))

// The custom pages as entries of the navigation (utilities/navigation.js `PAGES`), each under its category, with its icon; `categoryTitle` names a custom category, which the app's registry does not know.
export const customNavEntries = (record) => record.pages.map((one) => {
  const custom = record.categories.find((category) => category.id === one.category)
  const count = sectionEntriesOf(one).length

  return { id: one.id, route: `/custom?page=${one.id}`, section: one.category, categoryTitle: custom ? custom.name : null, tab: one.name, title: one.name, icon: one.icon || DEFAULT_PAGE_ICON, blurb: `Custom page of ${count} ${count === 1 ? 'section' : 'sections'}.`, keywords: `custom ${sectionEntriesOf(one).map(({ title }) => title).join(' ')}` }
})

// A new entry for a section, under the focus of its page given as a link query.
export const customEntry = (key, width = 'full', pins = {}) => entryIn({ key, width, startsFolded: false, title: (sectionOf(key) || { title: key }).title, pins })

// The section entries of a page in order, those of a container in its place.
export const sectionEntriesOf = (one) => ((one && one.entries) || []).flatMap((entry) => (entry.kind === 'container' ? entry.entries : [entry])).filter((entry) => entry.kind === undefined)

// What names an entry in its page: a section's key, a container's or strip's id.
export const entryIdOf = (entry) => (entry.kind === undefined ? entry.key : entry.id)

// Where an entry of a page is: its index in the page's list and, inside a container, the container's index and its index there.
const placeOf = (one, id) => {
  for (const [index, entry] of one.entries.entries()) {
    if (entryIdOf(entry) === id) return { index, inner: null }
    if (entry.kind === 'container') {
      const inner = entry.entries.findIndex((child) => entryIdOf(child) === id)

      if (inner >= 0) return { index, inner }
    }
  }

  return null
}

// The page with the list an entry is in changed by `change(list, at)`, which gives the new list.
const inListOf = (one, id, change) => {
  const place = placeOf(one, id)

  if (!place) return one
  if (place.inner === null) return { ...one, entries: change(one.entries, place.index) }

  return { ...one, entries: one.entries.map((entry, index) => (index === place.index ? { ...entry, entries: change(entry.entries, place.inner) } : entry)) }
}

// The page with an entry's fields changed.
export const withEntryChanged = (one, id, fields) => inListOf(one, id, (list, at) => list.map((entry, index) => (index === at ? { ...entry, ...fields } : entry)))

// The page with an entry moved by `step` places within its list (the page's or its container's).
export const withEntryMoved = (one, id, step) => inListOf(one, id, (list, at) => {
  const target = at + step

  if (target < 0 || target >= list.length) return list

  const next = list.slice()
  const [entry] = next.splice(at, 1)

  next.splice(target, 0, entry)

  return next
})

export const withoutEntry = (one, id) => inListOf(one, id, (list, at) => list.filter((_entry, index) => index !== at))

// The page with a section or strip moved to the end of a container; a container is never put in one.
export const withEntryInContainer = (one, id, container) => {
  const place = placeOf(one, id)
  const entry = place && (place.inner === null ? one.entries[place.index] : one.entries[place.index].entries[place.inner])

  if (!entry || entry.kind === 'container' || !one.entries.some((other) => other.kind === 'container' && other.id === container)) return one

  const without = withoutEntry(one, id)

  return { ...without, entries: without.entries.map((other) => (other.kind === 'container' && other.id === container ? { ...other, entries: [...other.entries, entry] } : other)) }
}

// The page with an entry of a container moved out of it, right after the container.
export const withEntryOutOfContainer = (one, id) => {
  const place = placeOf(one, id)

  if (!place || place.inner === null) return one

  const container = one.entries[place.index]
  const entry = container.entries[place.inner]
  const entries = one.entries.slice()

  entries.splice(place.index, 1, { ...container, entries: container.entries.filter((_child, index) => index !== place.inner) }, entry)

  return { ...one, entries }
}

// The page with a new empty container last.
export const withNewContainer = (one, now = Date.now()) => ({ ...one, entries: [...one.entries, { kind: 'container', id: freshId('box', new Set(one.entries.flatMap((entry) => (entry.kind === 'container' ? [entry.id, ...entry.entries.map(entryIdOf)] : [entryIdOf(entry)]))), now), width: 'full', layout: 'column', entries: [] }] })

// The page without a container: its entries kept in its place (`keep`), or removed with it.
export const withoutContainer = (one, id, keep) => ({ ...one, entries: one.entries.flatMap((entry) => (entry.kind === 'container' && entry.id === id ? (keep ? entry.entries : []) : [entry])) })

// What a hosted section's page is mounted with: the entry's focus, and the view or mode the section is drawn under, which wins over a focus that names another.
export const entryPins = (entry) => {
  const definition = sectionOf(entry.key)
  const view = definition && definition.view ? { [definition.view.field]: definition.view.value } : {}

  return pinsIn({ ...(entry.pins || {}), ...view })
}

// The view fields among a section's pins, which the hosted page shows without storing (mixins/persisted-view.js).
export const entryViews = (entry) => {
  const definition = sectionOf(entry.key)

  return definition && definition.view ? { [definition.view.field]: definition.view.value } : {}
}

const mountIdOf = (name, pins) => `${name}?${JSON.stringify(pins)}`

// The pins a strip's tile mounts its page with: the view its row is drawn under (utilities/tile-registry.js), and no focus.
const tilePins = (entry) => (entry.view ? { [entry.view.field]: entry.view.value } : {})

// The source pages a custom page mounts: one per distinct page and pins, in the order of their first section or tile, a container's entries in their place. `{ id, page, route, pins, views, keys, tiles }`: the keys of the sections it draws and of the tiles.
export const mountsOf = (one) => {
  const mounts = []
  const mountOf = (name, pins, views) => {
    const id = mountIdOf(name, pins)
    let found = mounts.find((mount) => mount.id === id)

    if (!found) {
      found = { id, page: name, route: routeOfPage(name), pins, views, keys: [], tiles: [] }
      mounts.push(found)
    }

    return found
  }

  ;((one && one.entries) || []).flatMap((entry) => (entry.kind === 'container' ? entry.entries : [entry])).forEach((entry) => {
    if (entry.kind === 'tiles') {
      entry.tiles.map((tile) => tileOf(tile.key)).filter(Boolean).forEach((found) => mountOf(found.page, pinsIn(tilePins(found)), tilePins(found)).tiles.push(found.key))
    } else if (entry.kind === undefined && isHostable(entry.key)) {
      mountOf(pageOfKey(entry.key), entryPins(entry), entryViews(entry)).keys.push(entry.key)
    }
  })

  return mounts
}

// A strip's tile as its cell draws it: `{ key, title, page, entry, pins, mount }`, `entry` its registry entry and `mount` the mount that draws it, both null for a tile the registry no longer has.
const tileCellOf = (tile) => {
  const entry = tileOf(tile.key)
  const pins = entry ? pinsIn(tilePins(entry)) : {}

  return { key: tile.key, title: tile.title, page: pageOfKey(tile.key), entry, pins, mount: entry ? mountIdOf(entry.page, pins) : null }
}

// A strip's cell: `{ kind, id, key: 'tiles:<id>', width, tiles }`.
const stripCellOf = (strip) => ({ kind: 'tiles', id: strip.id, key: `tiles:${strip.id}`, width: strip.width, tiles: strip.tiles.map(tileCellOf) })

// Every tile a custom page can draw in a strip, page by page in registry order: `{ key, label, page, pageTitle }`.
export const hostableTiles = () => TILE_REGISTRY.filter((entry) => SECTION_PAGES[entry.page].hostable).map((entry) => ({ key: entry.key, label: entry.label, page: entry.page, pageTitle: pageTitleOf(entry.page) }))

// The page with a new empty strip last.
export const withNewStrip = (one, now = Date.now()) => ({ ...one, entries: [...one.entries, { kind: 'tiles', id: freshId('tiles', new Set(one.entries.flatMap((entry) => (entry.kind === 'container' ? [entry.id, ...entry.entries.map(entryIdOf)] : [entryIdOf(entry)]))), now), width: 'full', tiles: [] }] })

// A strip's tiles in the page.
const stripOf = (one, id) => one.entries.flatMap((entry) => (entry.kind === 'container' ? entry.entries : [entry])).find((entry) => entry.kind === 'tiles' && entry.id === id) || null

// The page with a tile added last to a strip, under its registry label; a tile the strip holds already is not added again.
export const withTileAdded = (one, id, key) => {
  const strip = stripOf(one, id)
  const entry = tileOf(key)

  return strip && entry && !strip.tiles.some((tile) => tile.key === key) ? withEntryChanged(one, id, { tiles: [...strip.tiles, { key, title: entry.label }] }) : one
}

// The page with a tile taken out of a strip.
export const withoutTile = (one, id, key) => {
  const strip = stripOf(one, id)

  return strip ? withEntryChanged(one, id, { tiles: strip.tiles.filter((tile) => tile.key !== key) }) : one
}

// The page with a tile of a strip moved by `step` places.
export const withTileMoved = (one, id, key, step) => {
  const strip = stripOf(one, id)
  const at = strip ? strip.tiles.findIndex((tile) => tile.key === key) : -1

  if (at < 0 || at + step < 0 || at + step >= strip.tiles.length) return one

  const tiles = strip.tiles.slice()
  const [tile] = tiles.splice(at, 1)

  tiles.splice(at + step, 0, tile)

  return withEntryChanged(one, id, { tiles })
}

// A section's cell: its entry with the mount that draws it, or `mount: null` when its key is gone from the registry or its page can no longer be hosted.
const sectionCellOf = (entry) => ({ ...entry, page: pageOfKey(entry.key), mount: isHostable(entry.key) ? mountIdOf(pageOfKey(entry.key), entryPins(entry)) : null })

// The cells of a custom page in its order: a section's cell, a strip's (`stripCellOf`), or a container's, `{ kind, id, key: 'container:<id>', width, layout, cells }` with the cells of its sections and strips.
export const cellsOf = (one) => ((one && one.entries) || []).map((entry) => (entry.kind === 'container' ? { kind: 'container', id: entry.id, key: `container:${entry.id}`, width: entry.width, layout: entry.layout, cells: entry.entries.map((child) => (child.kind === 'tiles' ? stripCellOf(child) : sectionCellOf(child))) } : entry.kind === 'tiles' ? stripCellOf(entry) : sectionCellOf(entry)))

// The routes of the pages a custom page draws from, in order.
export const customRoutes = (one) => [...new Set(mountsOf(one).map((mount) => mount.route))]

// Section choices and custom pages in the preferences bundle (utilities/preferences.js, category `sections`): each record travels whole, as the settings hold it.

// A record of section choices as a bundle carries it, made as `withChoices` stores it: a page or key the registry lacks is dropped, a page with nothing chosen has no entry. Null for a value that is not a record of this version.
export const choicesRecordOf = (value) => {
  if (!isObject(value) || value.version !== VERSION || !isObject(value.pages)) return null

  return Object.keys(value.pages).filter((name) => Object.prototype.hasOwnProperty.call(SECTION_PAGES, name)).reduce((record, name) => withChoices(record, name, isObject(value.pages[name]) ? value.pages[name] : {}), { version: VERSION, pages: {} })
}

// A custom pages record as a bundle carries it, made whole by `customRecordIn` (a record of version 1 read as version 2). Null for a value that is not a record of either version, or that holds a category or page `customRecordIn` would drop (no id or name, an id twice).
export const customRecordOf = (value) => {
  if (!isObject(value) || !(value.version === 1 || (value.version === CUSTOM_VERSION && Array.isArray(value.categories))) || !Array.isArray(value.pages)) return null

  const record = customRecordIn(value)

  return record.pages.length === value.pages.length && record.categories.length === (value.version === 1 ? 0 : value.categories.length) ? record : null
}

// The custom pages after an import of a bundle's record over the stored one: each category of the bundle is added, or put in place of the stored category of its id, then each page likewise; a stored category or page the bundle lacks stays.
export const mergeCustomPages = (stored, imported) => imported.pages.reduce((record, one) => withCustomPage(record, one), imported.categories.reduce((record, one) => withCustomCategory(record, one), customRecordIn(stored)))

// The registry pages whose choices differ between two records of section choices, in registry order.
export const choicesChanged = (before, after) => Object.keys(SECTION_PAGES).filter((name) => JSON.stringify(choicesIn(before, name)) !== JSON.stringify(choicesIn(after, name)))

// The custom pages of `after` that `before` lacks (`added`) or holds otherwise (`replaced`), as `{ id, name }`, and the custom categories `after` adds or changes (`categories`); those held alike are in neither.
export const customPagesChanged = (before, after) => {
  const old = customRecordIn(before)
  const next = customRecordIn(after)
  const added = []
  const replaced = []

  next.pages.forEach((one) => {
    const kept = customPageOf(old, one.id)

    if (!kept) added.push({ id: one.id, name: one.name })
    else if (JSON.stringify(kept) !== JSON.stringify(one)) replaced.push({ id: one.id, name: one.name })
  })

  const categories = next.categories.filter((one) => JSON.stringify(old.categories.find((kept) => kept.id === one.id) || null) !== JSON.stringify(one)).map(({ id, name }) => ({ id, name }))

  return { added, replaced, categories }
}

// One custom page in a file of its own: `{ format, version, exportedAt, page: { name, category, icon, layout, entries, customCategory } }`, where `customCategory` (`{ name, icon }`) describes a custom category the page is in, so an import elsewhere can find it or say it is missing. The page's id stays behind: an import always adds a new page. A file of version 1 has no icon, custom category, container or strip, and still reads.

export const PAGE_FORMAT = 'aurora-electrons-custom-page'
export const PAGE_VERSION = 2
// The largest file an import reads. A page of every hostable section is a few tens of kilobytes.
export const PAGE_MAX_BYTES = 1024 * 1024

const PAGE_FILE_KEYS = ['format', 'version', 'exportedAt', 'page']

// The file of a page; `categories` are the record's custom categories, which name the page's own.
export const customPageFile = (one, now = new Date(), categories = []) => {
  const custom = categories.find((category) => category.id === one.category)
  const page = { name: one.name, category: one.category, icon: one.icon, layout: one.layout, entries: one.entries }

  return { format: PAGE_FORMAT, version: PAGE_VERSION, exportedAt: now.toISOString(), page: custom ? { ...page, customCategory: { name: custom.name, icon: custom.icon } } : page }
}

// A file name for a page's export: its name made a file name by `fileSlug` ('page' when nothing of it is left), then the date.
export const customPageFileName = (one, now = new Date()) => `aurora-electrons-custom-page-${fileSlug(one.name) || 'page'}-${now.toISOString().slice(0, 10)}.json`

const shortened = (text) => (text.length > 90 ? `${text.slice(0, 89)}…` : text)

// Every section entry of a list as a file holds it, those of a container (at any depth) in their place.
const fileSections = (list) => (Array.isArray(list) ? list : []).flatMap((entry) => (isObject(entry) && entry.kind === 'container' ? fileSections(entry.entries) : isObject(entry) && entry.kind === 'tiles' ? [] : [entry]))

// Checks a page file's text, changing nothing. `{ errors }` lists each fault by field name (`{ field, message }`), and an empty list means `{ page, dropped }`: the page as `customRecordIn` makes it whole, without an id, its category kept as the file names it and `customCategory` (`{ name, icon }`) for a custom one (`importedCustomPage` places it), and every section entry of the file left out of it because no hostable section of this version has its key (an unknown page, a section gone, a page that cannot be hosted, a key that is not text, a container inside a container), as `{ key, title }`.
export const parseCustomPageFile = (text) => {
  if (typeof text !== 'string' || !text.trim()) return { errors: [{ field: 'file', message: 'is empty' }] }
  if (text.length > PAGE_MAX_BYTES) return { errors: [{ field: 'file', message: `is larger than ${PAGE_MAX_BYTES / 1024} KiB` }] }

  let file

  try {
    file = JSON.parse(text)
  } catch (error) {
    return { errors: [{ field: 'file', message: 'is not JSON' }] }
  }

  if (!isObject(file)) return { errors: [{ field: 'file', message: 'does not hold an object' }] }
  if (file.format !== PAGE_FORMAT) return { errors: [{ field: 'format', message: `must be "${PAGE_FORMAT}"` }] }
  if (file.version !== 1 && file.version !== PAGE_VERSION) return { errors: [{ field: 'version', message: typeof file.version === 'number' && file.version > PAGE_VERSION ? `${file.version} is newer than this version reads (${PAGE_VERSION})` : `must be 1 or ${PAGE_VERSION}` }] }

  const errors = Object.keys(file).filter((key) => !PAGE_FILE_KEYS.includes(key)).map((key) => ({ field: shortened(key), message: 'is not a field of a page file' }))
  const { page } = file

  if (!isObject(page)) {
    errors.push({ field: 'page', message: 'must be an object' })
  } else {
    if (typeof page.name !== 'string' || !page.name.trim()) errors.push({ field: 'page.name', message: 'must be text' })
    if (!Array.isArray(page.entries)) errors.push({ field: 'page.entries', message: 'must be a list' })
  }

  if (errors.length) return { errors }

  // A file of version 1 holds sections alone, under a category of the app.
  const own = file.version === PAGE_VERSION && typeof page.category === 'string' && ID.test(page.category) && !CATEGORIES.includes(page.category) && isObject(page.customCategory) ? categoryIn({ ...page.customCategory, id: page.category }) : null
  const whole = pageIn(file.version === 1 ? { name: page.name, category: page.category, layout: page.layout, entries: fileSections(page.entries), id: 'imported' } : { ...page, id: 'imported' }, new Set(own ? [own.id] : []))
  const hosted = (entry) => entry.kind !== undefined || isHostable(entry.key)
  const entries = whole.entries.filter(hosted).map((entry) => (entry.kind === 'container' ? { ...entry, entries: entry.entries.filter(hosted) } : entry))
  const kept = new Set(sectionEntriesOf({ entries }).map((entry) => entry.key))
  const listed = new Set()
  const dropped = []

  fileSections(page.entries).forEach((entry) => {
    const key = isObject(entry) && typeof entry.key === 'string' ? entry.key : null

    if (key !== null && kept.has(key)) return

    const name = key === null ? '(no key)' : shortened(key)

    if (key !== null && listed.has(key)) return
    if (key !== null) listed.add(key)

    const title = isObject(entry) && typeof entry.title === 'string' && entry.title ? entry.title : name

    dropped.push({ key: name, title: shortened(title) })
  })

  const parsed = { name: whole.name, category: whole.category, icon: whole.icon, layout: whole.layout, entries }

  return { page: own ? { ...parsed, customCategory: { name: own.name, icon: own.icon } } : parsed, dropped }
}

// A name no page of the record holds, compared without regard to case: the name itself, else the name with the first free number from 2 in brackets ("Name (2)"); a number the name already ends in is replaced.
export const freeCustomPageName = (record, name) => {
  const taken = new Set(record.pages.map((one) => one.name.toLowerCase()))

  if (!taken.has(name.toLowerCase())) return name

  const base = name.replace(/ \(\d+\)$/, '')
  let number = 2

  while (taken.has(`${base} (${number})`.toLowerCase())) number += 1

  return `${base} (${number})`
}

// Where a parsed page's custom category is in the record: the category of its id, else of its name (without regard to case). Null when the record has neither, or the page is under a category of the app.
const categoryFoundFor = (record, page) => {
  if (CATEGORIES.includes(page.category)) return null

  const name = page.customCategory ? page.customCategory.name.toLowerCase() : null

  return record.categories.find((one) => one.id === page.category) || record.categories.find((one) => one.name.toLowerCase() === name) || null
}

// The custom category a parsed page names that the record lacks, `{ name, fallback, fallbackTitle }`, where `fallback` is the category of the app it lands in instead (the first) and `fallbackTitle` its title; null when its category is found or is the app's.
export const missingCategoryOf = (record, page) => (CATEGORIES.includes(page.category) || categoryFoundFor(record, page) ? null : { name: page.customCategory ? page.customCategory.name : page.category, fallback: SECTIONS[0].id, fallbackTitle: SECTIONS[0].title })

// A parsed page as a new page of the record: a fresh id, a free name, and its custom category found in the record, else the first category of the app.
export const importedCustomPage = (record, page, now = Date.now()) => {
  const found = categoryFoundFor(record, page)

  return { icon: page.icon, layout: page.layout, entries: page.entries, category: CATEGORIES.includes(page.category) ? page.category : found ? found.id : CATEGORIES[0], id: newCustomPageId(record, now), name: freeCustomPageName(record, page.name) }
}
