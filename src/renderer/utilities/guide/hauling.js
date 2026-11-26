import { admitTopics, freezeContent } from './registration'

export const HAULING_TOPICS = admitTopics('hauling', [
  {
    id: 'hauling.plan',
    title: 'Hauling plan',
    subtitle: 'Pair mineral-short colonies with nearest surplus donors, time freighter classes, and check reserves.',
    cards: [
      {
        title: 'Avoid and Fill reserves switches',
        body: 'Toggle Fill reserves to count colony mineral shortages below saved reserves alongside queue shortfalls, or set Avoid options to route planned hauls around hazardous systems.',
        detail: 'Avoid supports three settings: dangerous systems, alien-held systems, and no auto-route systems. Systems cut off by Avoid are listed under unmet shortages; repeating routes below follow saved fleet orders and ignore Avoid settings.',
        anchor: 'hauling.plan.controls',
      },
      {
        title: 'Planned hauls, class timing, and mineral ledger',
        body: 'Sort planned colony-to-colony hauls by tonnes, jump distance, or best single freighter time, expand a row to compare every freighter class and saved versus moving-body trip times, and track planned arrivals in the embedded mineral reserves ledger below.',
        detail: 'Colonies are short when industrial and shipyard build, repair, or refit queues need more than current stock plus in-flight packets (and reserve when Fill reserves is on); donors supply stock above reserves and own queues without counting cargo still in holds. Class times assume full holds, top speed, full crew, no damage, logistics bonuses set to 1, two cargo spaces per tonne of mineral, one shuttle bay assumed for ships over 500 tonnes without bays, and jump-capable escorts for non-stabilised gates. Propagated round trips advance circular bodies, moons, and trojans to each arrival across one year, while eccentric bodies (and moons or trojans orbiting an eccentric parent) propagate within one orbit of their last update; the embedded reserves ledger tracks mineral stock day by day and optionally counts planned hauls.',
        anchor: 'hauling.plan.table',
      },
    ],
    terms: ['haul-shortfall', 'mineral-shortage', 'mass-driver', 'round-trip', 'ton', 'speed', 'estimated-output'],
  },
  {
    id: 'hauling.routes',
    title: 'Repeating routes',
    subtitle: 'Measure round-trip time, yearly cargo capacity, and fuel burn for fleets on repeat orders.',
    cards: [
      {
        title: 'Fleet cycle walk and exclusions',
        body: 'Inspect each repeating fleet route, cycle duration, yearly trips, yearly tonnage or colonists, and fuel use; expand any row for leg distances, slowest-stop loading breakdown, and ship participation.',
        detail: 'Orders are walked sequentially from each arrival or transit exit, applying minimum-distance destination offsets and separating coincident points by 100 km on both axes, which can differ from Route Finder paths. Loading assumes full loads or order quantities where every ship works together and the slowest ship sets stop time (ships over 500 tonnes without shuttle bays count one bay; component cargo uses hold space until unloaded without counting as freight tonnage). Fleet speed equals the slowest ship under its own power while hangar or towed craft burn zero fuel and contribute no holds. Each jump adds a crew jump-shock draw range with up to 12 hours subpulse retry margin on the upper bound, and propagated timings advance non-offset moving targets over a simulated year (eccentric orbits within one update period) with saved-position cycle times shown beside them.',
        anchor: 'hauling.routes.table',
      },
    ],
    terms: ['round-trip', 'ton', 'speed', 'fuel-litres', 'estimated-output'],
  },
  {
    id: 'hauling.coverage',
    title: 'Route coverage',
    subtitle: 'Group repeating fleets that share identical order loops and compare combined yearly capacity.',
    cards: [
      {
        title: 'Only flagged routes filter',
        body: 'Switch on Only flagged routes to narrow the table to duplicated, problematic, or low-capacity route groups.',
        anchor: 'hauling.coverage.filter',
      },
      {
        title: 'Grouped routes and fleet pacing',
        body: 'Compare grouped route capacities once per route regardless of fleet count and expand any group to review member fleets, pacing delays, conditional orders, and links.',
        detail: 'Fleets group by exact saved order path, service, and cargo limits; different order delays form pacing sub-groups within the same route while conditional orders split into separate groups. Template names match by order content because saves store no fleet-to-template link.',
        anchor: 'hauling.coverage.table',
      },
      {
        title: 'Closed non-repeating queues',
        body: 'Check queues that loop back onto themselves once or for a fixed repeat count below the main table without counting as continuous yearly service.',
        anchor: 'hauling.coverage.closed',
      },
    ],
    terms: ['round-trip', 'ton', 'estimated-output'],
  },
  {
    id: 'hauling.desired',
    title: 'Desired routes',
    subtitle: 'Keep player-defined colony route targets and compare them against observed route capacity.',
    cards: [
      {
        title: 'Add desired route records',
        body: 'Click New desired route to record a source colony, destination colony, cargo type, optional annual tonnage demand, and note inside scenario records.',
        anchor: 'hauling.desired.actions',
      },
      {
        title: 'Coverage status against observed routes',
        body: 'Track whether observed repeating fleets cover each wanted route, how many tonnes per year arrive, and any remaining annual shortfall.',
        detail: 'Desired routes are local app records and issue no game orders, nor are they derived from stocks or reserves. Unknown repeating cycle times remain unknown rather than uncovered.',
        anchor: 'hauling.desired.table',
      },
    ],
    terms: ['haul-shortfall', 'ton', 'round-trip'],
  },
  {
    id: 'hauling.deliveries',
    title: 'Deliveries by destination',
    subtitle: 'Sum yearly cargo and colonists unloaded at each colony across repeating routes.',
    cards: [
      {
        title: 'Colony unload credits',
        body: 'Identify which colonies rely most on repeating freight; each unload order credits the colony with whatever cargo the fleet carries upon arrival across every unload stop.',
      },
    ],
    terms: ['ton', 'estimated-output'],
  },
  {
    id: 'hauling.classes',
    title: 'Freighter classes',
    subtitle: 'Compare single-ship hauling benchmarks across designed freighter classes.',
    cards: [
      {
        title: 'Per-ship yearly benchmarks',
        body: 'Compare cargo hold, colonist capacity, top speed, yearly distance at top speed, and yearly fuel burn at full engine power per ship.',
      },
    ],
    terms: ['speed', 'fuel-litres', 'ton'],
  },
])

export const HAULING_ANCHORS = freezeContent({
  'hauling.plan.controls': { component: 'pages/hauling.vue', reason: 'Always shown once hauling inputs load.' },
  'hauling.plan.table': { component: 'pages/hauling.vue', reason: 'Always shown once hauling inputs load.' },
  'hauling.routes.table': { component: 'pages/hauling.vue', reason: 'Always shown once hauling inputs load.' },
  'hauling.coverage.filter': { component: 'components/hauling/RouteGroups.vue', reason: 'Shown once route queues load and saved queues are supported.' },
  'hauling.coverage.table': { component: 'components/hauling/RouteGroups.vue', reason: 'Shown once saved route queues load cleanly.' },
  'hauling.coverage.closed': { component: 'components/hauling/RouteGroups.vue', reason: 'Shown once saved route queues load cleanly.' },
  'hauling.desired.actions': { component: 'components/hauling/RouteDesires.vue', reason: 'Shown once scenario desired-route records settle.' },
  'hauling.desired.table': { component: 'components/hauling/RouteDesires.vue', reason: 'Shown once scenario desired-route records settle.' },
})
