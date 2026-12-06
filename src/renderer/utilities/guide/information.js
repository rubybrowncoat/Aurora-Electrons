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
        body: 'Compare each fleet\'s speed, round trip with its jump shock waits, trips a year, fuel per trip and place in the draw order; expand a row for the parts of its round trip, the fuel taken on at each stop and the part each ship plays.',
        detail: 'A fleet sails at the top speed of its slowest ship under its own power. Each ship burns fuel in proportion to the share of its own top speed it sails at. A ship in a hangar or under tow burns none but uses its own holds and loading strength. After a jump the fleet takes the longest delay any of its ships draws, and it waits at the next jump point only if it gets there before the delay clears. The round trip counts that wait at its longest, with up to 12 hours more for a transit that has to be retried, and no round trip is given where a ship\'s crew data is missing. A colony with a spaceport or refuelling station gives the fuel it holds above its local reserve. A stationary tanker with an undamaged transfer system gives what it holds above its class minimum and its local reserve, the fullest tanker first, and a tanker rated under 20,000 litres an hour serves only ships of 20 hull spaces or less. Fleets draw on the shared stock one after another, in the order they were picked in [[ui:Fleets]], or by name when none is picked, however the table is sorted.',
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
        title: 'Tow a different load on the same run',
        body: 'Pick a [[ui:Tug]], one or more [[ui:Barges]], and a [[ui:Conventional freighter]]. Each package pairs one tug with one barge. An engine-less barge also appears on its own with no delivery estimate.',
        detail: 'Each estimate uses undamaged designs, full crews at standard readiness, full tanks and saved route positions. It includes loading and unloading and the waits between jumps, but no officer bonuses, refuelling or shared stock draws. The tug burns the fuel; the barge adds mass and uses its own loading strength. Without a spaceport or cargo shuttle station, loading requires a qualifying hull, and a fleet made entirely of light hulls can unload even when it cannot load.',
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
        body: 'List the installations and minerals in loading order. One tonne of minerals takes two cargo points. The cargo points of each installation come from the save. Each hold package fits repeats of one researched component on the same hull; the cost covers the holds alone.',
        detail: 'The whole-installation plan leaves any fraction uncarried. Fractional loading can split one installation across trips. The saved hull uses the selected route with a return on every trip, starting each trip with full tanks. Handling includes an order for each load and separate unloading for installations and minerals. Estimates ignore officers and time to refuel. Ordinary manifests assume the requested cargo is available.',
        anchor: 'information.cargo-manifest.calculator',
      },
      {
        title: 'Mine outpost kit',
        body: 'Set the numbers of automated mines and mass drivers, and include a cargo shuttle station if needed. The origin’s saved inventory is compared with the kit. Pick a surveyed site to check a first delivery before a colony stands there, or use the colony in [[ui:To]].',
        detail: 'Cargo cannot be unloaded until a colony exists. At a colony, the shipment still needs cargo handling support before it unloads. A station in the hold does not serve the shipment carrying it. A kit uses one hull of the saved class, regardless of the fleets selected above.',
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
