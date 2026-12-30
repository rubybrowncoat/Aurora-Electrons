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
        title: 'Fleet travel, fuel draw order, and drill-down',
        body: 'Compare each fleet\'s speed, round trip with its jump shock waits, trips a year, fuel per trip and place in the draw order; expand a row for the parts of its round trip, the fuel taken on at each stop with every fleet that draws there before it, and the part each ship plays.',
        detail: 'A fleet sails at the top speed of its slowest ship under its own power. Each ship burns fuel in proportion to the share of its own top speed it sails at. A ship in a hangar or under tow burns none but uses its own holds and loading strength. After a jump the fleet takes the longest delay any of its ships draws, and it waits at the next jump point only if it gets there before the delay clears. The round trip counts that wait at its longest, with up to 12 hours more for a transit that has to be retried, and no round trip is given where a ship\'s crew data is missing. Where an end of the run moves on a known orbit, the round trip and its fuel are the mean over a year of trips to where the body is at each arrival, not the first trip. The share of the tank and the fuel left on arrival are those of the longest way out and the longest way back of that year. The two can come from different trips, so the share is an upper bound and a run is only given as in range where every trip is. A last trip that meets a body on an eccentric orbit only after the end of the year, past one full orbit, is left out of the mean, which is that of the trips before it. The part of it that can be worked out still counts for the longest trip, and the trips and deliveries still count a whole year at that mean. A colony with a spaceport or refuelling station gives the fuel it holds above its local reserve. A stationary tanker with an undamaged transfer system gives what it holds above its class minimum and its local reserve, the fullest tanker first, and a tanker rated under 20,000 litres an hour serves only ships of 20 hull spaces or less. Fleets draw on the shared stock one after another, in the order they were picked in [[ui:Fleets]], or by name when none is picked, however the table is sorted.',
        anchor: 'information.fleets.table',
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
