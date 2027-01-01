import { admitTopics, freezeContent } from './registration'

export const INFORMATION_TOPICS = admitTopics('information', [
  {
    id: 'information.toolbar',
    title: 'Route endpoints, fleet filter, and options',
    subtitle: 'Pick endpoints, reverse runs, filter fleets, and control transit and fuel options.',
    cards: [
      {
        title: 'Run endpoints and transport options',
        body: 'Set the two ends of the run in [[ui:From]] and [[ui:To]], reverse them with the swap button, and pick the fleets to time under [[ui:Fleets]]. [[ui:Options]] and [[ui:Avoid]] set the rules for jump points, Lagrange jumps, idle work orders, the fuel each ship takes and the systems the route keeps out of.',
        detail: '[[ui:Stabilised jump points only]] and [[ui:Use Lagrange points]] change the route in both tables. [[ui:Idle work orders]] lists the requests in [[ui:Civilian work orders]] that have nothing to supply, ask for or carry. [[ui:Take only what the run needs]] leaves more fuel at the colonies and tankers for the fleets that draw after.',
        anchor: 'information.toolbar.controls',
      },
    ],
    terms: ['round-trip', 'speed', 'civilian-shipping'],
  },
  {
    id: 'information.classes',
    title: 'Fleets on this run',
    subtitle: 'Time each ship class in the selected fleets on its own.',
    cards: [
      {
        title: 'Single-class run metrics',
        body: 'Compare holds, speed, round-trip time, yearly trips, yearly freight or colonists, fuel per trip, and whether the class can make the run; expand a row for its loading strength at each stop.',
        detail: 'Each class is timed alone at top speed over twice the fewest-jump route (with Lagrange jumps and [[ui:Avoid]] rules unless disabled), adding origin loading and destination unloading at the slowest ship rate. A ship over 500 tons with no undamaged cargo shuttle bay counts as having one, and a Logistics bonus the save cannot settle counts as 1. A class with no jump drive that covers its size uses only stabilised jump points. The round trip has to fit in one tank of fuel, except for civilian shipping-line ships. The waits for jump shock and the nebula speed limits are left out of a class timed alone, so a route with jumps takes at least the time shown.',
        anchor: 'information.classes.table',
      },
      {
        title: 'Shipping-line payout estimate',
        body: 'The note under the table estimates what a shipping line is paid for one unit carried over the run, from the game\'s tariff and the race\'s shipping-line tax, over the shortest and the longest route its ships take.',
        detail: 'The payout is the fare less the race\'s shipping-line tax, halved for a computer-run empire. The save does not tie a line\'s receipt to a payment from the treasury, so the figures are what the line is paid, not what the run costs the race.',
        anchor: 'information.classes.payout',
      },
    ],
    terms: ['round-trip', 'speed', 'ton', 'civilian-shipping', 'estimated-output'],
  },
  {
    id: 'information.fleets',
    title: 'Fleets sailing together',
    subtitle: 'Time each fleet as a whole, at the speed of its slowest ship, with its waits after jumps and the fuel it shares with other fleets.',
    cards: [
      {
        title: 'Fleet speed, jumps, and moving bodies',
        body: 'Compare each fleet\'s speed, round trip with jump-shock waits, trips per year, fuel per trip, and fuel draw order. Expand a row for round-trip parts, fuel drawn at each stop (and earlier fleets drawing there), and each ship\'s role.',
        detail: 'A fleet travels at the top speed of its slowest self-powered ship, with each ship burning fuel proportional to its speed share; towed or hangar-carried ships burn no fuel while keeping their holds and loading strength. After a jump, the fleet takes the longest jump shock among its ships (waiting at the next jump point only if it arrives before clearance, plus up to 12 hours for a retried transit); missing crew data leaves no round trip. For endpoints on known orbits, round-trip time and fuel average a year of trips, while tank share and fuel remaining use the longest outbound and inbound legs (an upper bound; a final eccentric-orbit trip past year-end drops from the mean while still bounding longest leg).',
        anchor: 'information.fleets.table',
      },
      {
        title: 'Shared fuel sources and draw order',
        body: 'Fleets draw on shared colony and tanker fuel one after another, following the order selected in [[ui:Fleets]] (or alphabetical by name when none is selected), regardless of table sort.',
        detail: 'Colonies with a spaceport or refuelling station supply fuel above their local reserve. Stationary tankers with an undamaged transfer system supply fuel above class minimum and local reserve, fullest tanker first; tankers rated under 20,000 L/h serve only ships of 20 HS or smaller.',
      },
    ],
    terms: ['round-trip', 'speed', 'ton', 'estimated-output'],
  },
  {
    id: 'information.tug-packages',
    title: 'Tug and barge comparison',
    subtitle: 'Compare designs on the selected run without changing a fleet.',
    cards: [
      {
        title: 'Towed and self-powered designs',
        body: 'Select a [[ui:Tug]] and one or more [[ui:Barges]]. Each barge makes a separate pair with the tug. A barge without engines also appears on its own, without a delivery estimate. Select a [[ui:Conventional freighter]] to time it on its own.',
        detail: 'The round trip includes loading, unloading and waits between jumps. Only the tug burns fuel; the barge adds mass and uses its own loading strength. Without a spaceport or cargo shuttle station, at least one hull must qualify to load cargo. A fleet of light hulls can still unload. The estimates exclude draws on shared stock.',
        anchor: 'information.tug-packages.comparison',
      },
    ],
    terms: ['round-trip', 'speed', 'fuel-litres', 'estimated-output'],
  },
  {
    id: 'information.cargo-manifest',
    title: 'Cargo manifest',
    subtitle: 'Size researched cargo holds for one trip, or plan several trips with an existing class.',
    cards: [
      {
        title: 'Hold packages and saved-hull delivery',
        body: 'List installations and minerals in loading order. One tonne of minerals takes two cargo points. Each installation uses its cargo points from the save. For a one-trip package, all holds on the hull are of the same researched type.',
        detail: '[[ui:Whole installations only]] leaves fractions at the origin. [[ui:Fractional installations (game rule)]] can split an installation across trips. Each load needs a separate order; installations and minerals unload separately. Route estimates exclude officer bonuses. Unless [[ui:Mine outpost kit]] is on, the estimate assumes all requested cargo is available.',
        anchor: 'information.cargo-manifest.calculator',
      },
      {
        title: 'Mine outpost kit',
        body: 'Enter the numbers of automated mines and mass drivers. To add a station, select [[ui:Include one cargo shuttle station]]. Compare the request with the stock at the origin. For a site without a colony, choose a [[ui:Surveyed outpost site]]; otherwise the destination is the colony in [[ui:To]].',
        detail: 'Unloading requires a colony with cargo handling support. A cargo shuttle station cannot help unload the shipment carrying it. The kit travels on one hull of the saved class, regardless of the selection in [[ui:Fleets]].',
        anchor: 'information.cargo-manifest.outpost',
      },
    ],
    terms: ['round-trip', 'ton', 'fuel-litres', 'estimated-output'],
  },
  {
    id: 'information.orders',
    title: 'Civilian work orders',
    subtitle: 'Track installation supply, demand, and shipments already in transit across colonies.',
    cards: [
      {
        title: 'Filter work orders by colony or installation',
        body: 'Search by installation, colony, or system name to expand matching groups.',
        anchor: 'information.orders.search',
      },
      {
        title: 'Grouped supply, demand, and en route counts',
        body: 'Expand an installation row to see each colony\'s supply, demand and shipments en route.',
        detail: 'When a shipping-line ship leaves with installations, the game takes that amount off the supply of the colony it left and off the demand of the colony it is bound for, so what is en route is not counted again in supply or demand. Idle requests are listed when [[ui:Idle work orders]] is on under [[ui:Options]].',
        anchor: 'information.orders.table',
      },
    ],
    terms: ['civilian-shipping'],
  },
])

export const INFORMATION_ANCHORS = freezeContent({
  'information.toolbar.controls': { component: 'pages/information.vue', reason: 'Always shown once transport inputs load.' },
  'information.classes.table': { component: 'pages/information.vue', reason: 'Always shown once transport inputs load.' },
  'information.classes.payout': { component: 'pages/information.vue', reason: 'Shown when civilian shipping lines are active and a destination is selected.' },
  'information.fleets.table': { component: 'pages/information.vue', reason: 'Shown once fleet ship data loads cleanly.' },
  'information.tug-packages.comparison': { component: 'pages/information.vue', reason: 'Shown once the ship designs load.' },
  'information.cargo-manifest.calculator': { component: 'pages/information.vue', reason: 'Shown after the installations and researched holds load.' },
  'information.cargo-manifest.outpost': { component: 'components/page/CargoManifest.vue', reason: 'Shown after the installations and researched holds load.' },
  'information.orders.search': { component: 'pages/information.vue', reason: 'Shown when civilian shipping lines are active in the game.' },
  'information.orders.table': { component: 'pages/information.vue', reason: 'Shown when civilian shipping lines are active in the game.' },
})
