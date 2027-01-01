import { admitTopics, freezeContent } from './registration'

export const HAULING_TOPICS = admitTopics('hauling', [
  {
    id: 'hauling.plan',
    title: 'Hauling plan',
    subtitle: 'Pair mineral-short colonies with nearest surplus donors, time freighter classes, and check reserves.',
    cards: [
      {
        title: 'Avoid and Fill reserves switches',
        body: 'Switch on [[ui:Fill reserves]] to count what a colony lacks of its reserve as well as what its queue needs, or set [[ui:Avoid]] to route planned hauls around hazardous systems.',
        detail: '[[ui:Avoid]] supports three settings: [[ui:Avoid danger]], [[ui:Avoid alien systems]], and [[ui:Skip "no auto-route" systems]]. Colonies cut off by [[ui:Avoid]] are listed under unmet shortages; [[ui:Repeating routes]] follows saved fleet orders and ignores [[ui:Avoid]] settings.',
        anchor: 'hauling.plan.controls',
      },
      {
        title: 'Planned hauls and mineral ledger',
        body: 'Sort planned hauls by [[ui:Tonnes]], [[ui:Route]], or [[ui:Best freighter]]. Expand a haul to compare freighter classes, with [[ui:Saved positions]] beside the moving-body round trip. The ledger inside the panel tracks colony minerals day by day and can include planned hauls.',
        detail: 'A colony is short when its industrial projects and shipyard builds, repairs, and refits need more than stock plus inbound packets (or less than its reserve when [[ui:Fill reserves]] is on). Donors give stock above both reserve and their own queue; freighter cargo is excluded. A tonne of mineral takes two cargo points, and ships over 500 tonnes without a shuttle bay count as having one.',
        anchor: 'hauling.plan.table',
      },
      {
        title: 'Class timing and moving-body orbits',
        body: 'Classes are timed fully loaded at top speed, undamaged and fully crewed, assuming Logistics bonuses of 1 and jump-capable escorts at jump points not stabilised on both sides.',
        detail: 'The moving-body round trip averages a year of trips, requiring tank range for the longest outbound and inbound legs. Circular orbits, moons, and trojans propagate to each arrival; eccentric bodies (and their moons or trojans) stay within one orbit of their last update. A final trip past that limit after year-end is excluded from the mean, though its known portion still bounds longest leg and annual totals still scale from the mean.',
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
        body: 'Expand a repeating fleet to inspect leg distances, loading times, and participating ships. Check [[ui:Saved order policy]] to see how each conditional rule compares against saved values and which ends the scan. Ships still in jump shock carry a J marker with remaining seconds.',
        detail: 'Orders run in sequence from where the previous arrival or transit ended. Minimum-distance orders stop short of the target, and orders targeting the fleet\'s own position shift 100 km on both axes, so distances can differ from [[ui:Route Finder & Distances]]. Loading uses full loads or set amounts with all ships working together (slowest sets stop time; ships over 500 tonnes without a shuttle bay count as having one). Mounted components occupy hold space until unloaded without counting as freight. Towed or hangar-carried ships burn no fuel while keeping their holds and loading strength. Jump-shock waits use the longest value of the drawn range (up to 12 hours past clearance). Without minimum-distance orders, moving bodies propagate across a year of cycles (eccentric orbits within one update period); cycles crossing past that limit after year-end drop from the mean while annual totals still scale from it.',
        anchor: 'hauling.routes.table',
      },
    ],
    terms: ['round-trip', 'ton', 'speed', 'fuel-litres', 'estimated-output'],
  },
  {
    id: 'hauling.standing',
    title: 'Standing-order fleets',
    subtitle: 'Find the fleets on the Civilian Contract standing order and see its fuel and payment.',
    cards: [
      {
        title: 'Civilian Contract filter',
        body: 'Switch on [[ui:Civilian Contract only]] to list only the fleets set to the Civilian Contract. A fleet is identified by its saved standing-order row; the installation loads and unloads it queues are ordinary orders that look the same as manual ones.',
        anchor: 'hauling.standing.filter',
      },
      {
        title: 'Fuel and payment',
        body: 'The order burns the ordinary flight fuel and adds a refuel from the colony after its last job only when one is queued. It pays nothing: revenue and tax apply to the ships of a shipping line, whose fleets are left out here. A fleet set to ignore standing orders keeps the order but does not run it.',
        anchor: 'hauling.standing.table',
      },
    ],
    terms: ['fuel-litres'],
  },
  {
    id: 'hauling.coverage',
    title: 'Route coverage',
    subtitle: 'Group repeating fleets that share identical order loops and compare combined yearly capacity.',
    cards: [
      {
        title: 'Only flagged routes filter',
        body: 'Switch on [[ui:Only flagged routes]] to narrow the table to the routes that have a flag or are not [[ui:Served]].',
        anchor: 'hauling.coverage.filter',
      },
      {
        title: 'Grouped routes and fleet pacing',
        body: 'Compare the yearly capacity of each route, which adds up its capable fleets, and expand a route to see its fleets, their pacing, their conditional orders and the related routes.',
        detail: 'Fleets are on the same route when their saved orders follow the same path with the same service and cargo limits. A different delay on the orders only makes a pacing sub-group within the route, while different conditional orders make a separate route. A route takes the name of an order template when its orders match the template\'s content, because the save does not link a fleet to its template.',
        anchor: 'hauling.coverage.table',
      },
      {
        title: 'Closed non-repeating queues',
        body: 'Queues that close on themselves but run once or a fixed number of times appear separately and are never counted as yearly service.',
        anchor: 'hauling.coverage.closed',
      },
    ],
    terms: ['round-trip', 'ton', 'estimated-output'],
  },
  {
    id: 'hauling.desired',
    title: 'Desired routes',
    subtitle: 'Keep a record of the routes wanted between colonies and compare each with what the repeating fleets deliver.',
    cards: [
      {
        title: 'Add desired route records',
        body: 'Select [[ui:New desired route]] to record the colony the cargo comes from, the colony it goes to, the kind of cargo, an optional yearly demand, and a note. The route is stored as a local scenario record.',
        anchor: 'hauling.desired.actions',
      },
      {
        title: 'Coverage status against observed routes',
        body: 'Track whether observed repeating fleets cover each wanted route, how much arrives a year, and any remaining annual shortfall.',
        detail: 'Desired routes are stored locally without issuing game orders and are independent of colony stocks or reserves. A route whose only matching cycle cannot be worked out is shown as [[ui:Not known]], never as uncovered.',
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
        body: 'Identify which colonies rely most on repeating freight; each unload order credits the colony with whatever cargo the fleet carries upon arrival.',
      },
    ],
    terms: ['ton', 'estimated-output'],
  },
  {
    id: 'hauling.classes',
    title: 'Freighter classes',
    subtitle: 'Compare what one ship of each freighter class carries, how far it goes in a year and the fuel it burns.',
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
  'hauling.standing.filter': { component: 'components/hauling/StandingFleets.vue', reason: 'Shown once the standing orders load and the save supports them.' },
  'hauling.standing.table': { component: 'components/hauling/StandingFleets.vue', reason: 'Shown once the standing orders load and at least one fleet holds one.' },
  'hauling.coverage.filter': { component: 'components/hauling/RouteGroups.vue', reason: 'Shown once route queues load and saved queues are supported.' },
  'hauling.coverage.table': { component: 'components/hauling/RouteGroups.vue', reason: 'Shown once saved route queues load cleanly.' },
  'hauling.coverage.closed': { component: 'components/hauling/RouteGroups.vue', reason: 'Shown once saved route queues load cleanly.' },
  'hauling.desired.actions': { component: 'components/hauling/RouteDesires.vue', reason: 'Shown once scenario desired-route records settle.' },
  'hauling.desired.table': { component: 'components/hauling/RouteDesires.vue', reason: 'Shown once scenario desired-route records settle.' },
})
