import { admitTopics, freezeContent } from './registration'

export const LOGISTICS_TOPICS = admitTopics('logistics', [
  {
    id: 'logistics.fuel-balance',
    title: 'Fuel balance per year',
    subtitle: 'Compare yearly refinery and harvester fuel production against estimated fleet burn.',
    cards: [
      {
        title: 'Production versus burn estimates',
        body: 'Review combined yearly output from colony refineries and active harvesters against two ship-burn estimates: lifetime duty average and moving ships running at full power all year.',
        detail: 'Lifetime average scales each class full-power burn by ships on duty over career running time; moving burn assumes every ship that moved in the last increment burns at full power all year. Harvester contribution counts only fuel that fits inside remaining tank room over one year.',
      },
    ],
    terms: ['fuel-litres', 'sorium', 'estimated-output'],
  },
  {
    id: 'logistics.burn',
    title: 'Burn by class',
    subtitle: 'Compare lifetime-average and full-power moving fuel burn across ship classes.',
    cards: [
      {
        title: 'Burn series legend',
        body: 'Compare the two burn bars per class using the series legend: lifetime duty average versus full-power burn for ships moving now.',
        detail: 'Full-power moving burn serves as an upper bound when a ship stays under continuous thrust all year. Hover any bar to read the exact yearly litre estimate.',
        anchor: 'logistics.burn.legend',
      },
    ],
    terms: ['fuel-litres', 'estimated-output'],
  },
  {
    id: 'logistics.refineries',
    title: 'Colony fuel and refineries',
    subtitle: 'See where refineries make fuel, how much Sorium remains, and how long stocks last.',
    cards: [
      {
        title: 'Refinery output and Sorium runway',
        body: 'Sort colonies by fuel stockpile, active refineries, annual output, Sorium stock, or years until Sorium runs out; click a colony name link to open that colony view.',
        detail: 'Each whole refinery produces the racial fuel production rate per year multiplied by the colony overall production modifier (governor and sector bonuses, species rate, economy, efficiency, radiation, stability, and political status), consuming one tonne of Sorium per 2,000 litres. Colonies appear when they hold at least one litre of fuel or any refineries.',
        anchor: 'logistics.refineries.table',
      },
    ],
    terms: ['fuel-litres', 'sorium', 'runway', 'estimated-output'],
  },
  {
    id: 'logistics.tankers',
    title: 'Tankers and fuel service',
    subtitle: 'Separate total stored fuel from transferable surplus and keep local reserves per ship or class.',
    cards: [
      {
        title: 'Fleet fuel totals bar',
        body: 'Read combined stored fuel, eligible transferable surplus, how many ships can serve or are blocked, and empty tanker count above the table.',
        anchor: 'logistics.tankers.totals',
      },
      {
        title: 'Tanker service table',
        body: 'Compare stored fuel, game class minimum, local reserve, transferable surplus, and service permission or block reason for every ship.',
        detail: 'Stored fuel is all fuel currently aboard. Eligible surplus is the whole litres above the larger of the class minimum and the local reserve, where a ship reserve record takes precedence over its class record. Service requires Tanker designation, an undamaged fuel transfer system, a transfer rate above zero, and fuel above the class minimum; ships with rates under 20,000 litres per hour are restricted to recipients of 20 hull spaces or smaller when a recipient is named. A ship without engines acts as a fixed service site with no range of its own, and ships that cannot serve always display a reason rather than zero.',
        anchor: 'logistics.tankers.table',
      },
      {
        title: 'Local fuel reserve records',
        body: 'Click New record to keep a local reserve for a ship or class, filter which scenarios apply, edit or clear saved records, or share records across campaign branches.',
        detail: 'Local reserves live inside app scenario records without writing to the game save. Leaving the field blank clears a reserve, while zero sets an explicit reserve of nothing.',
        anchor: 'logistics.tankers.reserves',
      },
    ],
    terms: ['fuel-litres', 'estimated-output'],
  },
  {
    id: 'logistics.harvesters',
    title: 'Sorium harvesters',
    subtitle: 'Compare hourly harvesting rates, tank fill time, deposit size, and obtainable fuel.',
    cards: [
      {
        title: 'Horizon selector',
        body: 'Choose how far ahead Fits over looks when capping obtainable fuel against remaining tank room and gas-giant Sorium.',
        anchor: 'logistics.harvesters.horizon',
      },
      {
        title: 'Harvester output and deposit table',
        body: 'Compare working rate, fuel that fits over the chosen horizon, free tank room, fill time, deposit Sorium, and fuel donor role per harvester.',
        detail: 'Rate multiplies undamaged harvester modules by the racial fuel production rate, commander and naval administration mining bonuses (using the race root command when unassigned), deposit accessibility, and crew share when short-crewed. The matched deposit is the first gas giant or super-Jovian within one unit on both axes, shared across harvesters there without modelling the half-deposit accessibility drop.',
        anchor: 'logistics.harvesters.table',
      },
    ],
    terms: ['fuel-litres', 'sorium', 'runway', 'estimated-output'],
  },
  {
    id: 'logistics.maintenance',
    title: 'Maintenance locations',
    subtitle: 'Spot colonies and supply-ship pools running short of maintenance supplies or capacity.',
    cards: [
      {
        title: 'Show colonies without ships',
        body: 'Toggle Show colonies without ships to include idle maintenance facilities alongside active maintenance pools.',
        anchor: 'logistics.maintenance.idle',
      },
      {
        title: 'Pool table and row breakdown',
        body: 'Inspect stocks, stock-only production, maintained tonnage against capacity, annual upkeep, net rate, and runway; click any row to inspect capacity sources, draw order, and ship demand.',
        detail: 'Maintained ships draw one quarter of class cost per year, or full cost during overhaul. Commercial classes need no maintenance, whereas military-hangar craft are exempt only when not supply ships (non-commercial supply ships inside hangars still need maintenance). Ships draw at their location from the fullest colony stock first, then fullest supply ship with an undamaged cargo shuttle bay on either ship, then own stock. Over capacity, every ship stays maintained at capacity times economic modifier divided by maintained tonnage. Production uses whole facility units times four times racial maintenance rate times colony modifier; for supply gains including incoming minerals, see Maintenance supplies with incoming minerals.',
        anchor: 'logistics.maintenance.table',
      },
    ],
    terms: ['maintenance-supply', 'maintenance-capacity', 'maintenance-life', 'deployment-time', 'runway', 'estimated-output'],
  },
  {
    id: 'logistics.msp-supply',
    title: 'Maintenance supplies with incoming minerals',
    subtitle: 'Compare colony maintenance production when queued minerals, packets, and planned hauls arrive.',
    cards: [
      {
        title: 'Delivery horizon selector',
        body: 'Switch horizons in the header to set how many years of mining, packets, and freighter hauls count toward colony supply output and the pool breakdown above.',
        anchor: 'logistics.msp-supply.horizon',
      },
      {
        title: 'Colony output scenarios and deliveries',
        body: 'Compare nominal capacity, stock-only output, and queue-idle or queue-active supply estimates; click a row to trace each incoming mineral source and excluded delivery.',
        detail: 'Nominal production uses the floored integer sum of weighted maintenance facilities; actual output also requires surface or orbital population. Colony claims run in game order: industrial work, mass-driver exports above reserve, shipyard work, then maintenance (unprotected by reserves). Queue-active scenarios draw saved phase needs as stock allows while queue-idle scenarios omit them. Colonies donate hauls only from own surplus after local demand, freighter classes serve one planned haul in planner order, and body mining depletes the shared deposit before keeping the colony taxed share.',
        anchor: 'logistics.msp-supply.table',
      },
    ],
    terms: ['maintenance-supply', 'runway', 'estimated-output'],
  },
  {
    id: 'logistics.supply-ships',
    title: 'Supply ships',
    subtitle: 'Review maintenance supply fleets and supplies held above their class minimums.',
    cards: [
      {
        title: 'Supply fleet stocks',
        body: 'Check each supply fleet location and supplies carried above class minimums; unlike Maintenance locations, which reports whole stocks, this table subtracts class minimums.',
        anchor: 'logistics.supply-ships.table',
      },
    ],
    terms: ['maintenance-supply'],
  },
  {
    id: 'logistics.reserves',
    title: 'Reserves and timed ledger: fuel and supplies',
    subtitle: 'Simulate colony fuel and maintenance supply levels day by day against reserves and planned withdrawals.',
    cards: [
      {
        title: 'Daily simulation, minimums, and records',
        body: 'Pick horizons and active scenarios, add reserve or timed withdrawal records per colony, and expand rows to spot the day a withdrawal runs short against held reserves.',
        detail: 'Game minimums track saved mineral reserves (fuel and supplies have none). Class minimums show reference stock retained by fuel tankers or supply ships. Local player reserves are app-stored scenario records that issue no game orders. Each day runs deliveries first, then withdrawals in scenario name order (only drawing above reserve), then refinery Sorium and maintenance mineral consumption. Colonies require identity confirmation across changed saves before records apply.',
      },
    ],
    terms: ['fuel-litres', 'maintenance-supply', 'estimated-output'],
  },
  {
    id: 'logistics.empire-summary',
    title: 'Empire summary',
    subtitle: 'Read the empire logistics columns per colony in game list order with status colour highlights.',
    cards: [
      {
        title: 'Column sort order',
        body: 'Use Order by to choose which logistics column sorts the summary descending, keeping unknown figures at the bottom and equal figures in save storage order.',
        anchor: 'logistics.empire-summary.order',
      },
      {
        title: 'Logistics metrics and service flags',
        body: 'Inspect capacity, orbital capacity, tonnage, annual need, stocks, production rates, and refuel, resupply, or ordnance services per colony.',
        detail: 'Lists every colony with capacity, tonnage, maintenance or fuel stock, maintenance or fuel production, any service, or an unknown figure. Capacity multiplies whole facilities by racial capacity, modifiers, and economic modifier, counting ships exactly at the colony body rather than grouped nearby locations and keeping fractional source sums intact. Both refineries and maintenance supply panels use whole facilities too, differing where turned off, Sorium-empty, mineral-limited, or unpopulated. Amber marks tonnage above orbital capacity or active supply production below annual need; red marks maintenance supply or fuel production switched off despite capacity. Services match spaceport, refuelling station, cargo shuttle station, ordnance transfer station, or nearby maintenance modules.',
        anchor: 'logistics.empire-summary.table',
      },
    ],
    terms: ['maintenance-capacity', 'maintenance-supply', 'fuel-litres', 'estimated-output'],
  },
  {
    id: 'logistics.fleet-stations',
    title: 'Fleet stations and supply bases',
    subtitle: 'Compare fleet positions against noted stations and supply bases with checklists of game actions.',
    cards: [
      {
        title: 'Create station notes',
        body: 'Click New note to record a target station (none, body, or waypoint), optional colony supply base, and note scoped to the campaign, race, and branch.',
        anchor: 'logistics.fleet-stations.new',
      },
      {
        title: 'Show fleets without a note',
        body: 'Toggle Show fleets without a note to inspect noted fleets alone or include every fleet in the save.',
        anchor: 'logistics.fleet-stations.show-all',
      },
      {
        title: 'Station checks, following, and checklists',
        body: 'Review station and base alignment flags and expand any row to compare note, current position, saved move orders, and steps to set inside the game.',
        detail: 'Notes issue no game orders and attach only after save or player confirmation verifies fleet and target identities, so reused IDs never inherit notes silently. Orbiting the station body keeps a fleet on station even as the body moves, whereas matching fixed coordinates within game tolerance counts as on station without following future motion.',
        anchor: 'logistics.fleet-stations.table',
      },
    ],
    terms: ['deployment-time'],
  },
])

export const LOGISTICS_ANCHORS = freezeContent({
  'logistics.burn.legend': { component: 'pages/logistics.vue', reason: 'Shown on the Fuel tab.' },
  'logistics.refineries.table': { component: 'pages/logistics.vue', reason: 'Shown on the Fuel tab.' },
  'logistics.tankers.totals': { component: 'pages/logistics.vue', reason: 'Shown on the Fuel tab once tanker data loads.' },
  'logistics.tankers.table': { component: 'pages/logistics.vue', reason: 'Shown on the Fuel tab once tanker data loads.' },
  'logistics.tankers.reserves': { component: 'pages/logistics.vue', reason: 'Shown on the Fuel tab once tanker data loads.' },
  'logistics.harvesters.horizon': { component: 'pages/logistics.vue', reason: 'Shown on the Fuel tab when the race has Sorium harvesters.' },
  'logistics.harvesters.table': { component: 'pages/logistics.vue', reason: 'Shown on the Fuel tab when the race has Sorium harvesters.' },
  'logistics.maintenance.idle': { component: 'pages/logistics.vue', reason: 'Shown on the Maintenance supplies tab.' },
  'logistics.maintenance.table': { component: 'pages/logistics.vue', reason: 'Shown on the Maintenance supplies tab.' },
  'logistics.msp-supply.horizon': { component: 'components/logistics/MspSupply.vue', reason: 'Shown on the Maintenance supplies tab.' },
  'logistics.msp-supply.table': { component: 'components/logistics/MspSupply.vue', reason: 'Shown on the Maintenance supplies tab once incoming minerals load.' },
  'logistics.supply-ships.table': { component: 'pages/logistics.vue', reason: 'Shown on the Maintenance supplies tab when supply fleets exist.' },
  'logistics.empire-summary.order': { component: 'components/logistics/EmpireSummary.vue', reason: 'Shown on the Empire summary tab.' },
  'logistics.empire-summary.table': { component: 'components/logistics/EmpireSummary.vue', reason: 'Shown on the Empire summary tab when colonies have summary rows.' },
  'logistics.fleet-stations.new': { component: 'components/fleets/FleetStations.vue', reason: 'Shown on the Fleet stations tab once notes load.' },
  'logistics.fleet-stations.show-all': { component: 'components/fleets/FleetStations.vue', reason: 'Shown on the Fleet stations tab once notes load.' },
  'logistics.fleet-stations.table': { component: 'components/fleets/FleetStations.vue', reason: 'Shown on the Fleet stations tab once notes load.' },
})
