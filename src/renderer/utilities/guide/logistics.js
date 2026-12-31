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
        detail: '[[ui:Lifetime average]] scales each class\'s full-power burn by each ship\'s distance travelled against its age at top speed; moving burn assumes every ship that moved in the last increment burns at full power all year. [[ui:Harvesters, fit in tanks]] counts the fuel the harvesters can put somewhere in a year: a harvester the game drains into its fleet fills the tanks it feeds as well as its own, every other one only the room left in its own tanks. If the drain is unknown, only the harvester’s own tank room counts. [[ui:Made]] then gives a minimum. A minimum cannot determine the annual balance or how long the stock lasts. [[ui:Harvesters, full rate]] is every harvester\'s rate for a year held only to the Sorium in its deposit, the output if every tank were emptied between harvests; it stands beside the Made total and is not added to it.',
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
        body: 'Compare the two burn bars per class using the series legend: [[ui:Lifetime average]] versus [[ui:Moving now, full power]].',
        detail: 'The full-power figure is an upper bound: it assumes each moving ship burns at full power all year. The [[ui:Deployment Planner]] takes the cruise speed of the fleet, so a ship held to a slower fleet burns less there. Hover a bar to read its estimate in litres a year.',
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
        body: 'Sort colonies by [[ui:Fuel]], [[ui:Refineries]], [[ui:Made / yr]], [[ui:Sorium (t)]], or [[ui:Sorium lasts]]; the icon beside a colony\'s name opens that colony in [[ui:Colony Outlook]].',
        detail: 'Each whole refinery produces the racial fuel production rate per year multiplied by the colony\'s overall production modifier (governor and sector bonuses, species rate, economy, efficiency, radiation, stability, and political status), consuming one tonne of Sorium per 2,000 litres. Colonies appear when they hold at least one litre of fuel or any refineries.',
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
        detail: '[[ui:Stored fuel]] is all fuel currently aboard. [[ui:Eligible surplus]] is the whole litres above the larger of the class minimum and the local reserve, where a ship reserve record takes precedence over its class record. Service requires Tanker designation, an undamaged fuel transfer system, a transfer rate above zero, and fuel above the class minimum; ships with rates under 20,000 litres per hour are restricted to recipients of 20 hull spaces or smaller when a recipient is named. A ship without engines is a fixed service site with no range of its own, and ships that cannot serve always display a reason rather than zero.',
        anchor: 'logistics.tankers.table',
      },
      {
        title: 'Local fuel reserve records',
        body: 'Click [[ui:New record]] to keep a local reserve for a ship or class, filter which scenarios apply, edit or clear saved records, or share records across campaign branches.',
        detail: 'Local reserves are stored in scenario records without modifying the save. Leaving the field blank clears a reserve, while zero sets an explicit reserve of 0.',
        anchor: 'logistics.tankers.reserves',
      },
    ],
    terms: ['fuel-litres', 'estimated-output'],
  },
  {
    id: 'logistics.harvesters',
    title: 'Sorium harvesters',
    subtitle: 'Compare yearly harvesting rates, tank fill time, deposit size, and obtainable fuel.',
    cards: [
      {
        title: 'Horizon selector',
        body: 'Choose how far ahead the Fits in column looks. The fuel it shows is limited by the room the harvester can fill and by the Sorium left in the gas giant.',
        anchor: 'logistics.harvesters.horizon',
      },
      {
        title: 'Harvester output and deposit table',
        body: '[[ui:Not learnt]] marks Sorium and rates that need a geological survey. Compare working rate, fuel that fits over the chosen horizon, whether the fleet drains the harvester, free tank room, fill time, deposit Sorium, and fuel donor role per harvester.',
        detail: '[[ui:Rate / yr (uncapped)]] multiplies undamaged harvester modules by the racial fuel production rate, commander and naval administration mining bonuses (using the race\'s root command for a fleet under no command), deposit accessibility, and crew share when short-crewed. The matched deposit is the first gas giant or super-Jovian within one unit on both axes. Harvesters over the same body share its deposit, and the fall in accessibility once less than half of it remains is not applied. Harvesting lands once per construction cycle, into the room the ship has at that moment. The game drains a harvester by itself when its class is a tanker with an undamaged Transfer - Fuel system and a refuelling rate, the ship has a refuel status other than None, its fleet holds a ship that is not a tanker with a refuel status, and the fleet holds a ship its status serves: Fleet serves ships of classes that are not tankers, Subfleet those in its own subfleet, Fleet Tankers other tanker ships, each with undamaged tanks and, for a rate under 20,000 litres per hour, of 20 hull spaces or less. The transfer runs whether or not the fleet has orders; orders that move the harvester off its body stop the harvesting, and the figures follow the position in the save. [[ui:Drained into fleet]] names those ships; a drained harvester\'s fuel is then held to its own room plus their free room, to its refuelling rate over the horizon and to its tanks emptied to the class minimum once per cycle. Fuel moved by orders is not counted, and a drain the save cannot settle reads as not known with its reason, the figure held to the harvester\'s own tanks.',
        anchor: 'logistics.harvesters.table',
      },
    ],
    terms: ['fuel-litres', 'sorium', 'runway', 'estimated-output'],
  },
  {
    id: 'logistics.sizing',
    title: 'Harvester fleet sizing',
    subtitle: 'Size a fleet of one saved harvester class at one gas giant against a yearly fuel demand, with storage for its surplus.',
    cards: [
      {
        title: 'Class, body and demand',
        body: 'Pick the harvester class in [[ui:Harvester class]] and the gas giant in [[ui:Gas giant]], then set [[ui:Demand (L/yr)]], the free room of the storage ships in [[ui:Storage room (L)]] and the Mining bonuses the harvesters will have in [[ui:Mining bonus]]. Leave [[ui:Harvesters]] blank to size the fleet, or set a number to test it.',
        detail: 'A blank demand takes the lifetime-average burn of the fuel balance. The net demand is the demand less what the race already makes, the refineries and the harvesters it has. Before a geological survey, [[ui:Accessibility]] sets an assumed value. Sizing stays conditional and [[ui:Deposit lasts]] reads [[ui:Not learnt]].',
        anchor: 'logistics.sizing.inputs',
      },
      {
        title: 'Sized fleet',
        body: 'Read one harvester\'s output and what holds it, the net demand, the harvesters needed, the fleet\'s output, the surplus or shortfall, how long the storage takes to fill, the fuel over the chosen horizon and how long the deposit lasts.',
        detail: 'One harvester makes its modules times the racial fuel production rate, the Mining bonuses and the deposit\'s accessibility, held to its tanks emptied to the class minimum once per construction cycle and, when the game empties them into the fleet, to the class refuelling rate. The game empties them by itself only for a tanker class with a Transfer - Fuel system and a rate of 20,000 litres per hour or more beside larger storage ships; otherwise the sizing is conditional on emptying them by orders. A harvester that makes nothing, or a fleet whose output does not exceed the net demand, never fills the storage, and the panel says so instead of giving a time. Once the storage is full, the harvesters stop until fuel is drawn from it, so the fuel over the horizon is held to the free room plus the demand drawn. The deposit is shared with the harvesters already at the body.',
        anchor: 'logistics.sizing.results',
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
        body: 'Toggle [[ui:Show colonies without ships]] to include idle maintenance facilities alongside active maintenance pools.',
        anchor: 'logistics.maintenance.idle',
      },
      {
        title: 'Pool table and row breakdown',
        body: 'Inspect stocks, stock-only production, maintained tonnage against capacity, annual upkeep, net rate, and runway; click any row to inspect capacity sources, draw order, and ship demand.',
        detail: 'Maintained ships draw one quarter of class cost per year, or full cost during overhaul. Commercial classes need no maintenance, and craft in a military hangar need none either, unless they are non-commercial supply ships. Ships draw at their location from the fullest colony stock first, then fullest supply ship with an undamaged cargo shuttle bay on either ship, then own stock. Where the tonnage is over capacity, every ship is still maintained, at a share equal to the capacity times the economic modifier over the maintained tonnage. Production uses whole facility units times four times racial maintenance rate times colony modifier; for supply gains including incoming minerals, see [[ui:Maintenance supplies with incoming minerals]].',
        anchor: 'logistics.maintenance.table',
      },
      {
        title: 'Ships exempt from maintenance',
        body: 'A ship is exempt from maintenance when its class was copied from a Swarm class. Its tonnage does not count at a location, it draws no upkeep and it is not tested for failures.',
        detail: 'Its clock grows by a year each year, and neither a hangar nor an overhaul takes it back. Maintenance modules aboard still add capacity. The ships are named above the table.',
        anchor: 'logistics.maintenance.skipped',
      },
      {
        title: 'At a location and away from it',
        body: '[[ui:Lasts]] is how long the shared stock of a location covers the upkeep of the ships there. The [[ui:Deployment Planner]] works out how long a ship away from support lasts on the supplies it has aboard, so the two figures differ for the same ship.',
        detail: 'Both start from the clock and the supplies of the ship in the save. The link beside a ship opens the deployment of its fleet with that ship marked.',
        anchor: 'logistics.maintenance.table',
      },
      {
        title: 'Ordinary upkeep against overhaul',
        body: 'In an open row, compare keeping every ship of the location in ordinary upkeep with putting every ship into overhaul now, over the period chosen in [[ui:Maintenance supplies with incoming minerals]]: the clock age after it, the MSP drawn at each rate, the ships short of stock, the failure allowance at the end clock and the failure chance of one maintenance pass.',
        detail: 'Each run draws the stock day by day as the game does, and each ship\'s clock moves by the share of its need it drew: full ordinary upkeep holds the age, a full overhaul takes four years of age off a year and ends when the age is 0, and less stock or capacity slows that or lets the age grow. The allowance is the MSP a year failures would draw at the end clock if the ship then left maintenance; it is a separate figure, never added to the MSP drawn. A ship that draws its whole need is not tested for failures. The overhaul stops being ahead on the first day its clock is no longer below the ordinary one, which happens when the faster overhaul draw empties the stock; the day each overhaul ends is shown apart. A ship in a shipyard task, or one whose clock is not known, is named with the reason and not compared; craft in a military hangar are not in any location.',
        anchor: 'logistics.maintenance.clock',
      },
    ],
    terms: ['maintenance-supply', 'maintenance-capacity', 'maintenance-life', 'deployment-time', 'runway', 'estimated-output'],
  },
  {
    id: 'logistics.forward-repair',
    title: 'Forward repair sites',
    subtitle: 'Compare individual yards for a damaged ship.',
    cards: [
      {
        title: 'Admission and repair work',
        body: 'Open a row in [[ui:Maintenance locations]] and select a [[ui:Damaged ship]]. Ships in the open maintenance group are listed first. Each yard has its own displacement limit; maintenance capacity does not repair damage.',
        detail: 'A ship at the displacement limit fits. Admission requires a free slipway and a damaged ship with no yard task. Paused tasks still occupy slipways. Repairs require a surface or orbital population. A mobile yard is at its fleet’s position, which can differ from its assigned colony’s position. The finder counts the ship as at the colony only if both are in the same system and less than one coordinate unit apart on each axis.',
      },
      {
        title: 'Routes and mineral stocks',
        body: '[[ui:Route from ship]] follows charted links from the saved fleet position. It considers jump drives, gates, civilian restrictions and the fleet’s danger and alien-system settings. It does not establish propulsion, fuel range or travel time.',
        detail: 'Open [[ui:Repair minerals]] to compare the cost of the full repair with the assigned colony’s stock. Active construction, repairs and refits draw from that stock; scrap and paused tasks do not. A colony may lack enough minerals to finish a repair without work having stopped. The finder does not predict when repairs will start or finish.',
      },
    ],
  },
  {
    id: 'logistics.msp-supply',
    title: 'Maintenance supplies with incoming minerals',
    subtitle: 'Compare colony maintenance production when mined minerals, packets, and planned hauls arrive.',
    cards: [
      {
        title: 'Delivery horizon selector',
        body: 'Switch horizons in the header to set how many years of mining, packets, and freighter hauls count toward colony supply output and the pool breakdown above.',
        anchor: 'logistics.msp-supply.horizon',
      },
      {
        title: 'Colony output scenarios and deliveries',
        body: 'Compare nominal capacity, stock-only output, and queue-idle or queue-active supply estimates; click a row to trace each incoming mineral source and excluded delivery.',
        detail: 'Nominal production uses the weighted sum of maintenance facilities cut to a whole number; actual output also requires surface or orbital population. A colony\'s minerals are drawn in the game\'s order: industrial work first, then mass-driver exports of the stock above the reserve, then shipyard work, then maintenance supplies, which no reserve holds back. The queue-active figure has the industrial and shipyard queues draw what they still need as soon as stock allows; the queue-idle figure leaves both queues out. A colony gives a haul only what is left after its own demand. Each freighter serves one planned haul, in the planner\'s order. All mining on a body draws down the same deposit, and a colony keeps its own share of it, not the taxed or shipped civilian output.',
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
        body: 'Check each supply fleet location and supplies carried above class minimums; unlike [[ui:Maintenance locations]], which reports whole stocks, this table subtracts class minimums.',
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
        detail: 'Game minimums track saved mineral reserves (fuel and supplies have none). Class minimums show reference stock retained by fuel tankers or supply ships. Local player reserves are app-stored scenario records that issue no game orders. Each day runs deliveries first, then withdrawals in scenario name order (only drawing above reserve), then refinery Sorium and maintenance mineral consumption. After the save changes, a record applies to a colony only once the colony is confirmed to be the same one.',
      },
    ],
    terms: ['fuel-litres', 'maintenance-supply', 'estimated-output'],
  },
  {
    id: 'logistics.ordnance',
    title: 'Ordnance coverage',
    subtitle: 'Check which rounds already cover a loadout and where to find the rest.',
    cards: [
      {
        title: 'Rounds aboard',
        body: 'Select a ship count to inspect individual magazines. A ship with its own loadout uses that instead of the class loadout.',
        detail: 'The requested round comes first, then fallbacks in the same series in descending priority order. Only lower numbers qualify. A round outside a series has no fallback. [[ui:Short]] counts missing rounds after reserving alternatives for their own requests and crediting each spare round once.',
      },
      {
        title: 'Stock and magazine space',
        body: 'Choose a [[ui:Fleet]] to start with the colony it orbits. Use [[ui:Colony or collier]] to compare another stockpile. [[ui:In stock]] shows the original count even when several requests share it.',
        detail: '[[ui:Can load]] shares stock in ship ID order. Colonies need an ordnance transfer point and fill requests in descending missile ID order. Colliers supply other ship types in their fleet, largest requests first. Free magazine space must fit the requested round, then each round loaded takes its own size. The estimate uses saved loadouts and class capacity without predicting replacements, damage or transfer times.',
      },
    ],
    terms: [],
  },
  {
    id: 'logistics.empire-summary',
    title: 'Empire summary',
    subtitle: 'Read each colony\'s maintenance, fuel and services as the game\'s empire logistics list gives them, with warnings in colour.',
    cards: [
      {
        title: 'Column sort order',
        body: 'Use [[ui:Order by]] to choose which logistics column sorts the summary descending, keeping unknown figures at the bottom and equal figures in save storage order.',
        anchor: 'logistics.empire-summary.order',
      },
      {
        title: 'Logistics metrics and service flags',
        body: 'Inspect capacity, orbital capacity, tonnage, annual need, stocks, production rates, and refuel, resupply, or ordnance services per colony.',
        detail: 'The table lists every colony with capacity, tonnage, maintenance or fuel stock, maintenance or fuel production, any service, or an unknown figure. Capacity is the maintenance facilities, fractions included, times the racial capacity, the colony\'s modifiers and the economic modifier. Tonnage and annual need count only the ships exactly at the colony\'s body, not the grouped locations that [[ui:Maintenance locations]] lists. Production counts whole facilities and whole refineries, as the [[ui:Fuel]] and [[ui:Maintenance supplies]] tabs do. Those tabs differ where production is turned off, Sorium has run out, minerals are short or the colony has no people. Amber marks tonnage above capacity including orbital or active supply production below annual need; red marks maintenance supply or fuel production switched off despite capacity. Yes marks a refuelling point (a spaceport or refuelling station), a resupply point (a maintenance facility, a cargo shuttle station, a spaceport or a ship with maintenance modules near the colony) or an ordnance transfer point (a spaceport or ordnance transfer station).',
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
        body: 'Click [[ui:New note]] to record a fleet\'s station (none, a body or a waypoint), an optional colony as its supply base and a note. The note is kept for this branch unless it is shared with every branch of the campaign.',
        anchor: 'logistics.fleet-stations.new',
      },
      {
        title: 'Show fleets without a note',
        body: 'Toggle [[ui:Show fleets without a note]] to inspect noted fleets alone or include every fleet in the save.',
        anchor: 'logistics.fleet-stations.show-all',
      },
      {
        title: 'Station checks, following, and checklists',
        body: 'Expand a fleet to compare its station note with its position and saved move queue. In [[ui:Saved order policy]], read the conditional rules in priority order, then check the separate standing list. The checklist describes steps to take in the game.',
        detail: 'A note gives no order in the game. It applies only once the save or the player confirms that the fleet, the station and the base are the ones it named, so a reused ID never picks up a note unasked. A fleet in orbit of its station body stays on station as the body moves. A fleet that only sits at the station\'s coordinates, within the game\'s tolerance, counts as on station too but does not move with the body.',
        anchor: 'logistics.fleet-stations.table',
      },
    ],
    terms: ['deployment-time'],
  },
  {
    id: 'logistics.replenishment',
    title: 'Replenishment sources',
    subtitle: 'Rank the sources a chosen fleet can reach and take fuel or maintenance supplies from.',
    cards: [
      {
        title: 'Fleet, service and amount',
        body: 'Pick the fleet in [[ui:Fleet]], then [[ui:Fuel]] or [[ui:Maintenance supplies]]. Leave [[ui:Amount]] blank to ask for what every ship lacks of a full tank or store, or set the amount the fleet needs; [[ui:Avoid]] keeps the routes out of the systems the danger preferences bar.',
        detail: 'Fuel and maintenance supplies have their own rules. A colony serves fuel only with a spaceport or refuelling station, and a tanker fleet only when it stands still, did not move in the last pulse and holds a tanker that passes the donor gates. A colony serves supplies to a ship of 10 hull spaces or less, a ship with an undamaged cargo shuttle bay, or any ship where the colony has a cargo shuttle station, spaceport, maintenance facility or assigned maintenance modules; a fleet serves supplies from its supply ships with an undamaged cargo shuttle bay. Where overhauls are switched off, no ship draws upkeep on the way.',
        anchor: 'logistics.replenishment.controls',
      },
      {
        title: 'Ranked sources',
        body: 'Read the sources that can serve, fastest first: the distance and jumps of the route, the travel time, the transfer time, the total, what the fleet takes against what it needs there, and what the source holds after the service. The links beside a source open the route there and the same trip as a deployment of the fleet.',
        detail: 'A source that fills the whole need ranks above one that can give only part of it. The need at a source is the amount asked for plus what the trip burns, or the supplies the ships draw on the way, held to what the ships lack there. An amount below what the ships lack is spread over them in proportion to what each lacks. The part of an amount beyond what the ships can hold is named once above the table and counts in no source\'s need. A colony\'s reserve is kept back once for the whole fleet, and a tanker or supply ship keeps its class minimum. A source on a known orbit is reached where it will be when the fleet arrives, and the distance, travel time, fuel burned and upkeep are all of that one flight. [[ui:Conditional]] marks a source that moves but is held at its saved position, whose motion is not known, or whose transfer rate is not validated, so it may not be the closest feasible one.',
        anchor: 'logistics.replenishment.ranked',
      },
      {
        title: 'Sources that cannot serve',
        body: 'Read the sources nearer than the fastest one that cannot serve the fleet, each with the reason: no route, cut off by the avoid settings, out of the fleet\'s fuel range, or a gate of the source.',
        anchor: 'logistics.replenishment.rejected',
      },
    ],
    terms: ['fuel-litres', 'maintenance-supply', 'jump-point', 'estimated-output'],
  },
  {
    id: 'logistics.base-checklist',
    title: 'Frontier base checklist',
    subtitle: 'Check what a prospective base gives a planned roster of ships and what it lacks.',
    cards: [
      {
        title: 'Base, roster and thresholds',
        body: 'Pick the [[ui:System]] and the [[ui:Body]] of the base, add each [[ui:Ship class]] of the roster with its number of [[ui:Ships]], and set the coverage, the years of supplies and the fuel asked for. Mark the services the base is meant to gain in [[ui:Planned services]], then keep the checklist with [[ui:Keep checklist]]; [[ui:Kept checklist]] opens one again.',
        detail: 'The roster sits at the body\'s coordinates. A ship class that is renamed or rebuilt under the same ID is not taken for the one kept: its line counts as not known until the class is picked again. The checklist is the player\'s own and gives no order to the game.',
      },
      {
        title: 'Items, each on its own',
        body: 'Read each item apart: the maintenance capacity against the ships already there and the whole roster, the repair yards against the largest ship of the roster, the supplies and the fuel above the reserves kept against the thresholds, shore leave, and the known protection.',
        detail: 'Capacity covers the tonnage of every ship at the location together, at the race\'s economic modifier, while a repair yard must take the largest ship by itself. Supplies count the firm output of the location\'s colonies with incoming minerals once that panel has read them, and the output of stocked minerals until then. Shore leave needs a colony of the race of at least 0.05 million people, or a fleet of the race with an undamaged recreational module, within one unit in the same system; only classes with a planned deployment need it, and ships under a Training command never take it. With overhauls switched off, no ship draws upkeep, so capacity and supplies are not needed for it.',
      },
      {
        title: 'Present, prospective and not known',
        body: 'A service counts only when the save shows it at the base now. A service queued in a colony\'s construction or marked as planned is prospective and never fills a shortfall; the roster\'s own protection value is shown beside the danger as prospective too.',
        detail: 'A danger rating of 0 says only that the race knows of no danger there. A protection the save cannot settle, a deposit the race has not surveyed and a class that is not known stay not known, never 0. The four shortfalls at the top, maintenance, shore leave, protection and supply, are kept apart: one never makes up for another.',
      },
    ],
    terms: ['maintenance-supply', 'fuel-litres', 'estimated-output'],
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
  'logistics.sizing.inputs': { component: 'components/logistics/HarvesterSizing.vue', reason: 'Shown on the Fuel tab.' },
  'logistics.sizing.results': { component: 'components/logistics/HarvesterSizing.vue', reason: 'Shown on the Fuel tab once a class and a gas giant are picked.' },
  'logistics.maintenance.idle': { component: 'pages/logistics.vue', reason: 'Shown on the Maintenance supplies tab.' },
  'logistics.maintenance.table': { component: 'pages/logistics.vue', reason: 'Shown on the Maintenance supplies tab.' },
  'logistics.maintenance.clock': { component: 'components/logistics/MaintenanceClock.vue', reason: 'Shown on the Maintenance supplies tab in an open location row with a pool.' },
  'logistics.msp-supply.horizon': { component: 'components/logistics/MspSupply.vue', reason: 'Shown on the Maintenance supplies tab.' },
  'logistics.msp-supply.table': { component: 'components/logistics/MspSupply.vue', reason: 'Shown on the Maintenance supplies tab once incoming minerals load.' },
  'logistics.supply-ships.table': { component: 'pages/logistics.vue', reason: 'Shown on the Maintenance supplies tab when supply fleets exist.' },
  'logistics.empire-summary.order': { component: 'components/logistics/EmpireSummary.vue', reason: 'Shown on the Empire summary tab.' },
  'logistics.empire-summary.table': { component: 'components/logistics/EmpireSummary.vue', reason: 'Shown on the Empire summary tab when colonies have summary rows.' },
  'logistics.fleet-stations.new': { component: 'components/fleets/FleetStations.vue', reason: 'Shown on the Fleet stations tab once notes load.' },
  'logistics.fleet-stations.show-all': { component: 'components/fleets/FleetStations.vue', reason: 'Shown on the Fleet stations tab once notes load.' },
  'logistics.fleet-stations.table': { component: 'components/fleets/FleetStations.vue', reason: 'Shown on the Fleet stations tab once notes load.' },
  'logistics.replenishment.controls': { component: 'components/logistics/ReplenishmentSources.vue', reason: 'Shown on the Replenishment tab.' },
  'logistics.replenishment.ranked': { component: 'components/logistics/ReplenishmentSources.vue', reason: 'Shown on the Replenishment tab once a fleet is picked and its sources are ranked.' },
  'logistics.replenishment.rejected': { component: 'components/logistics/ReplenishmentSources.vue', reason: 'Shown on the Replenishment tab when a nearer source cannot serve the fleet.' },
})
