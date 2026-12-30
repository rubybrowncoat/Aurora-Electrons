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
        detail: '[[ui:Avoid]] supports three settings: [[ui:Avoid danger]], [[ui:Avoid alien systems]], and [[ui:Skip "no auto-route" systems]]. Colonies cut off by [[ui:Avoid]] are listed under unmet shortages; repeating routes below follow saved fleet orders and ignore [[ui:Avoid]] settings.',
        anchor: 'hauling.plan.controls',
      },
      {
        title: 'Planned hauls, class timing, and mineral ledger',
        body: 'Sort the planned hauls by [[ui:Tonnes]], by [[ui:Route]] or by [[ui:Best freighter]]. Expand a haul to compare every freighter class, with the round trip on [[ui:Saved positions]] beside the one where the bodies have moved on. Use the ledger under the table to follow the colonies\' minerals day by day, with the planned hauls counted if wanted.',
        detail: 'A colony is short of a mineral when its industrial projects and its shipyard builds, repairs and refits need more than it holds plus the packets on their way; with [[ui:Fill reserves]] on, it is also short when it holds less than its reserve. A colony gives what it holds above both its reserve and its own queue, and minerals still in a freighter\'s hold are not counted. A class is timed with full holds at top speed, fully crewed and undamaged, with its Logistics bonuses counted as 1. A tonne of mineral takes two tonnes of cargo space, and a ship over 500 tonnes with no shuttle bay counts as having one. At a jump point not stabilised on both sides, a freighter is assumed to have a jump-capable ship with it. The moving-body round trip is the mean of a year of trips, and the class has the range only where its tanks last the longest way out and the longest way back among them, with bodies on circular orbits, moons and trojans placed where they will be at each arrival; a body on an eccentric orbit, or a moon or trojan of one, is moved only within one orbit of its last update. A last trip that meets such a body only after the end of the year, past that limit, is left out of the mean, which is that of the trips before it. The part of it that can be worked out still counts for the longest trip, and the trips and deliveries still count a whole year at that mean. The ledger under the table follows mineral stock day by day and can count the planned hauls.',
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
        body: 'Expand a repeating fleet to inspect leg distances, loading times and participating ships. Under [[ui:Saved order policy]], compare each condition with the saved values to see which rule would end the scan. A ship still in jump shock after transit is marked J under the fleet name with the seconds remaining.',
        detail: 'The orders are followed one after another, each leg starting where the last arrival or transit left the fleet. An order with a minimum distance stops that far short of its destination, and a destination at the fleet\'s own position is first moved 100 km on both axes, so the distance can differ from the [[ui:Route Finder & Distances]]\'s path. Loading assumes full loads, or the amounts set on the orders. Every ship works at once and the slowest sets the time of the stop; a ship over 500 tonnes with no shuttle bay counts as having one. Ship components take hold space until they are unloaded but are not counted as freight. The fleet sails at the speed of its slowest ship under its own power. A ship in a hangar or under tow burns no fuel but uses its own holds and loading strength. After each jump the fleet waits out the jump shock its crews draw; the wait is a range, and the cycle is timed at its longest, up to 12 hours past the moment the shock clears. Where no order has a minimum distance, moving bodies are placed where they will be at each arrival over a year (eccentric orbits within one update period), at both ends of that range, and the cycle time is the mean of the year\'s cycles with the one on the saved positions beside it. A last cycle that meets a body only after the end of the year, past what its orbit is worked out for, is left out of that mean, and the trips and deliveries still count a whole year at it.',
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
        body: 'Below the main table, check the queues that close on themselves but run once or a fixed number of times; they are never counted as yearly service.',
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
        body: 'Click [[ui:New desired route]] to record the colony the cargo comes from, the colony it goes to, the kind of cargo, an optional yearly demand and a note. The route is kept as a scenario record.',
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
