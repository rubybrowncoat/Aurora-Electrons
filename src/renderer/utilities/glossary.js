// Page guidance and local glossary definitions share one source for the guide and help popovers.
//
// How far a figure holds is stated by its mark (components/page/ProvenanceMark.vue), never by a definition: no entry names a rule or a verification. scripts/check-glossary.js enforces it.

import { FEATURES } from './features'
import { PAGES } from './navigation'

const term = (id, name, definition, units = '') => Object.freeze({ id, term: name, units, definition })

export const TERMS = Object.freeze([
  term('hull-space', 'Hull space (HS)', 'The volume unit of ships and components. One HS is 50 tons of displacement, so a ship\'s tonnage is its hull spaces times 50, and component, hull and tank sizes are quoted in HS.', 'HS'),
  term('ton', 'Ton (t)', 'The mass unit of ships, cargo and minerals; kt is a thousand tons. Mineral stock, deposit amounts, yearly mining output and freight loads are counted in tons.', 't, kt, t/yr'),
  term('build-points', 'Build points (BP)', 'The unit for construction project costs and colony or shipyard output. Dividing remaining cost by yearly BP output gives completion time; required minerals are drawn separately from colony stock.', 'BP, BP per year'),
  term('research-points', 'Research points (RP)', 'The unit for research project costs and laboratory output. The estimated time left is RP still to pay divided by yearly output; dividing total cost by yearly output only gives the duration of an unstarted project.', 'RP, RP per year'),
  term('wealth', 'Wealth', 'The race\'s currency. It builds up in a treasury, and each production cycle logs what came in and what was spent by category. The [[ui:Finances]] page adds those logs up, so what the game does not log as income or spending is missing from its totals.', 'wealth, wealth/yr'),
  term('production-cycle', 'Production cycle', 'One step of the economy at which wealth income and spending are logged. [[ui:Finances]] estimates the cycle length from the shortest gap between logged dates, or assumes a length if only one date is known.', 'days'),
  term('production-capacity', 'Production capacity', 'The work a colony can start or carry each period, kept in separate pools: construction, ordnance, light naval, training, research and slipways. Idle capacity is the part of a pool no job uses, but a paused industrial job can still reserve its share.', 'BP, RP, per year'),
  term('mineral-shortage', 'Mineral shortage', 'A colony is short of a mineral for its queue when the queued projects still need at least a ton more than the colony holds. Mineral on its way, by mass driver or freighter, does not change that; a job that waits for a short mineral stalls until stock arrives.', 't'),
  term('haul-shortfall', 'Hauling shortfall', 'What a colony still lacks of a mineral once the mass-driver packets on their way to it are counted as held: enough to meet the queue\'s needs and, if reserves are included, enough extra to reach the reserve. A queue or reserve shortage under one ton does not count. Freighter cargo already under way is not counted.', 't'),
  term('deposit', 'Mineral deposit', 'The amount of one mineral, in tons, that a surveyed body holds, together with the accessibility that governs how fast mines can take it. A body with no deposit survey has no known deposits, which is not the same as having none.', 't'),
  term('accessibility', 'Accessibility', 'How easily a deposit can be mined, from 0.1 to 1. Yearly output from a deposit scales with it. Above half of a deposit\'s original amount accessibility stays the same, and below that it falls toward 0.1 as the deposit is worked down.', '0.1 to 1'),
  term('mining-rate', 'Mining output', 'The tons per year that a colony\'s mines or an orbital miner extract from a deposit. Output scales with mine count and type, racial mine production, colony efficiency and deposit accessibility, and is shown as an estimate of the current rate.', 't/yr'),
  term('runway', 'Runway', 'How many years a stock lasts at today\'s yearly net loss: the stock over the net loss. What counts as the stock depends on the page: [[ui:Mineral Outlook]] counts the tons held plus the cargo on its way, [[ui:Finances]] the treasury over the yearly wealth shortfall, and [[ui:Fuel & Maintenance]] a location\'s MSP plus all MSP aboard its supply ships over upkeep less production. A stock with no net loss has no end to run to, and an unknown input leaves the runway unknown, never 0.', 'years'),
  term('civilian-mining', 'Civilian mining complex', 'Mining installations run by civilian companies. A player race chooses for each colony whether to buy their output or tax it, and a bought output can be shipped to another colony by mass driver.', 't/yr, wealth/yr'),
  term('mass-driver', 'Mass driver', 'An installation that fires packets of minerals at another colony. Packets in flight are counted apart from the stock of either colony until they land.', 't'),
  term('fuel-litres', 'Fuel (L)', 'Fuel is stored and burned in litres. A ship\'s tank capacity, stock and burn are in L, L/h or L/yr, and a refinery turns Sorium into fuel at 2,000 L per ton.', 'L, L/h, L/yr'),
  term('sorium', 'Sorium', 'The mineral that fuel refineries turn into fuel. Harvester ships take it from gas giants. How long a colony can keep refining is its Sorium stock over what the refineries use each year.', 't'),
  term('engine-power', 'Engine power and fuel use', 'Engine power (EP) is an engine\'s thrust rating. Fuel use is stated in litres per engine-power hour (L/EPH), so a ship burns its total EP times that figure each hour at full power. Below the speed limit, speed rises with total EP and falls with the ship\'s mass.', 'EP, L/EPH'),
  term('speed', 'Speed', 'Ship speed in kilometres per second. Travel time over a leg equals distance divided by speed, and a fleet can go no faster than its slowest ship moving under its own power.', 'km/s'),
  term('range-endurance', 'Range and endurance', 'Range is the distance a full tank carries a ship, and it does not change with speed, because fuel per kilometre is the same at every speed. Endurance is the hours the tank lasts at a stated power, so a slower cruise stretches endurance and not range.', 'km, hours'),
  term('maintenance-supply', 'Maintenance supply points (MSP)', 'The stock of spare parts that keeps ships serviceable. Colonies hold and produce it, ships carry their own, and supply ships can move the spare stock above their class minimum. At a maintenance location the stock lasts as long as it covers the net yearly loss, upkeep less production, and does not run out while production meets upkeep; a ship away from maintenance can expect to spend more MSP on repairs each year.', 'MSP, MSP/yr'),
  term('maintenance-capacity', 'Maintenance capacity', 'The tons of ship that the maintenance facilities of a location can service. Coverage is capacity divided by the tonnage of the assigned ships, multiplied by the race\'s economic modifier, up to 100%.', 't'),
  term('maintenance-life', 'Maintenance life', 'How long a military ship\'s MSP are expected to last away from a maintenance location, in years. The ship\'s failure rate climbs every year since the last overhaul and each failure takes supplies, so the draw grows year on year until the stored MSP are spent. Engineering spaces and stored MSP lengthen it, and it should reach past the deployment time the ship is meant to serve.', 'years'),
  term('deployment-time', 'Deployment time', 'The months a crew is meant to go between periods of shore leave, set in a class design. Maintenance life and fuel endurance should cover it, because crew morale suffers once a ship stays out longer.', 'months'),
  term('colony-cost', 'Colony cost', 'How hostile a body is to a species, taken from the worst of its environment factors and scaled by the race\'s colonisation skill. A body at 0 needs no infrastructure; the higher the cost, the more infrastructure each million colonists need.', 'colony cost'),
  term('infrastructure', 'Infrastructure', 'Support required on a hostile body for each million colonists. [[ui:Colony Outlook]] compares ordinary infrastructure against the colony\'s requirement and supported population. Low gravity doubles the requirement rather than adding a separate infrastructure type.', 'infrastructure per M people'),
  term('body-capacity', 'Body capacity', 'The millions of people a body holds before population growth stops. It follows the body\'s surface area and the species\' density, and can be lower on very wet bodies and on tide-locked planets.', 'M people'),
  term('population-growth', 'Population growth', 'The yearly rate at which a colony gains or loses surface population. All races\' surface residents on a body count toward crowding: positive growth slows above a third of capacity and stops at capacity. Radiation and an infrastructure shortfall can make the rate negative. A horizon projection estimates the increments rather than imposing a hard population ceiling; other races\' surface populations stay fixed at their snapshot values.', 'per year, M people'),
  term('workers', 'Workers', 'The share of a colony\'s population that staffs installations and planetary shipyards; ship-based shipyards need none. Understaffed installations run below capacity, and [[ui:Colony Outlook]] compares worker demand against available workers.', 'M workers'),
  term('terraforming', 'Terraforming', 'Changing a body\'s atmosphere and temperature toward a species\' needs. The rate equals the race\'s terraforming rate times the game\'s speed setting times active installations, measured in atmospheres of an Earth-sized body per year.', 'atm per year'),
  term('ark', 'Ark', 'A ship that houses population aboard. At a colony its people can count as orbital population: separate from surface growth and agriculture, but included in the people available for services and manufacturing.', 'M people'),
  term('round-trip', 'Round trip and cycle time', 'The days a hauler needs to load, travel to its destination, unload and return. Trips per year equal 365 divided by the cycle length, and annual capacity equals cargo load times trips per year.', 'days, moves/yr'),
  term('civilian-shipping', 'Civilian shipping line', 'Civilian fleets that carry installations and colonists between colonies to meet work orders. For freight and colonists, the line is paid per unit carried and per billion km, at rates that depend on the game version of the save.', 'wealth per unit per billion km'),
  term('jump-point', 'Jump point', 'A gateway between two systems. Routes only pass through jump points the race has charted and explored, so a known system can stay out of reach until the points that lead to it are.', 'jumps, km'),
  term('sector', 'Sector', 'A group of systems that can be placed under one sector commander. The map can colour systems by sector.', ''),
  term('survey-progress', 'Survey progress', 'Gravitational survey finds the jump points of a system and geological survey the mineral deposits of its bodies. Each is a stock of points to work off, so the time estimate depends on the points left and how the fleets divide their time between the two surveys.', 'survey points'),
  term('lagrange-point', 'Lagrange point', 'A location in a system tied to a planet or moon. Ships can jump between a system\'s stable points, which shortens a trip inside the system, and a point that is not yet stable has to be stabilised first.', 'points per system'),
  term('stabilisation', 'Stabilisation time', 'The days a ship with a stabilisation module needs to make a body\'s Lagrange point stable. The page estimates it from the body\'s mass and the multiplier of the quickest ship with a working module, up to the game\'s time limit.', 'days'),
  term('commander-bonus', 'Commander bonus', 'A rating that scales the output of the post a commander holds: a governor\'s bonus works on a colony, a ship commander\'s on the ship, and a scientist\'s on research.', 'bonus'),
  term('snapshot', 'History snapshot', 'A record the app writes from a save when it reads it, in its own file and not in the game\'s. A trend only spans the dates recorded, so a gap in the line is a missing value for that figure.', ''),
  term('buoy-observation', 'Buoy observation', 'A local record of the stationary salvos without targets or second stages in one save. An empty inventory is an observation. A failed read leaves a gap.', ''),
  term('observed-intel', 'Observed figure', 'What the race has learned of another empire through sensors, contact and translation. A figure is an observation and not the empire\'s full state, and what has not been observed is unknown, not zero.', ''),
  term('research-project', 'Research project', 'A technology with a cost in RP and prerequisites. Its prerequisites must be complete before research can start. The RP left is the stored remainder of a running project, or the development cost less the points banked in paused research, and its remaining time is estimated by dividing the RP left by the yearly research output.', 'RP'),
  term('component-design', 'Component design', 'A saved design of one ship component, with its size in HS, cost in BP and the figures of its type. A design is in use when a class mounts it, unused when none does, and obsolete when the race has marked it obsolete.', 'HS, BP'),
  term('refit', 'Refit', 'Converting a ship of one class into another at a yard. The cost and time depend on the components that change, and the reverse refit between two classes is a separate figure.', 'BP, days'),
  term('retool', 'Retooling', 'Preparing a yard to build or refit a class it is not tooled for. It has its own cost and time, and a yard that is already tooled for the class needs none.', 'BP, days'),
  term('slipway', 'Slipway', 'One of a yard\'s build slots. Each holds one ship under construction or refit at a time, so more slipways let more ships proceed together.', 'slipways'),
  term('warning-check', 'Warning check', 'A test run over the save that flags a condition worth a look, such as idle fleets or stock running short. A muted warning, or a muted check, stays out of the lists and tiles until it is unmuted, even if the condition worsens; [[ui:Show muted warnings]] brings them back to unmute them one at a time, and [[ui:Unmute all]] clears every mute.', ''),
  term('game-log', 'Game log', 'The events the game records as time passes, each with a type, a date and a message.', ''),
  term('project-note', 'Project note', 'A note about one body, colony, fleet or tech, with a status and a next action. It is stored locally for the campaign and race and changes nothing in the save. Its link is checked each time the save is read, and a note whose target is gone is marked [[ui:Stale]].', ''),
  term('body-tag', 'Body tag', 'A short label attached to a single planet, moon, asteroid or comet so it can be found from [[ui:Project Notebook]] and [[ui:Galaxy Map]]. It is stored locally for the campaign, race and branch and changes nothing in the save. A tag whose body is gone stays listed as stale.', ''),
  term('estimated-output', 'Estimated figure', 'A value computed from save data rather than read directly from the game. Select the status mark to see whether a figure is confirmed (read from the save or matching verified game rules), estimated (approximate or unverified), assumed (based on an entered or chosen input), not learnt (hidden from the race) or unavailable (a required input is missing). Neither a hidden nor a missing figure counts as zero.', ''),
  term('sensor-resolution', 'Sensor resolution', 'The size of target an active sensor is built to see. A target with a cross-section under the resolution is seen at the sensor\'s range cut by the square of the cross-section over the resolution, so a target half the resolution is seen at a quarter of the range. A larger resolution suits larger targets and needs a larger sensor to reach the same range against a small one.', 'HS'),
  term('sensor-jammer', 'Sensor jammer', 'A target\'s defence against active sensors. Each level of jammer above the sensor\'s ECCM cuts the sensor\'s range to 0.75 of it; ECCM at or above the jammer cuts nothing. It is a different figure from the target\'s missile jammer used to calculate hit chance, which does not change a sensor\'s range.', ''),
  term('fire-control', 'Fire control', 'The sensor that guides weapons onto a target. A missile fire control reaches twice the range of a search sensor of the same size, resolution and technology. A beam fire control has a range, capped at 1,400,000 km, and a tracking speed, each set by its own multiplier; a single weapon control is restricted to one weapon.', 'km, km/s'),
  term('lead-time', 'Lead time', 'The time between the moment a sensor sees a missile salvo and its arrival: the distance it is seen at, divided by the speed it closes at. A ship that flies away lowers the closing speed. A ship as fast as the salvo is never reached.', 's'),
  term('cease-fire', 'Cease fire (tactical map)', 'A control of the game\'s tactical map, Cease Fire All Ships on its Miscellaneous tab, that closes the offensive fire controls of the race\'s ships other than commercial ones. It leaves each fire control\'s target in place, and it is not known to end combat or stop a boarding already under way.', ''),
  term('game-events-window', 'Events window (game)', 'The game\'s own list of logged events, which draws on the same log the [[ui:Game Log]] page reads. Its Show All Events option brings back the event types the race hid there, so an event absent from that window can still be in the log.', ''),
  term('fleet-cease-fire', 'Cease fire fleet (Fleet window)', 'A control of the game\'s Fleet window, Cease Fire Fleet, that closes the fire controls of every ship of the selected fleet, ships carried by a mothership included; a selected ship stands for its fleet. It leaves each fire control\'s target in place, and it is not known to end combat or stop a boarding already under way.', ''),
  term('ship-open-fire', 'Open and cease fire toggles (Fleet window)', 'Two controls of the game\'s Fleet window for the selected ship. Open Fire All opens working fire controls with a target, and Cease Fire All closes all working fire controls; Open Fire FC and Cease Fire FC flip the one fire control picked in the ship\'s combat list. Neither changes a target, and neither is known to end combat or stop a boarding already under way.', ''),
  term('weapon-readiness', 'Weapon readiness', 'Whether a weapon could fire at the end of the next increment of 5 seconds, by its damage, fire control, power, reload and missiles. A target and an order to fire are no part of it. A weapon the save does not say enough about is unknown, not ready or blocked.', ''),
  term('sensor-delay', 'Sensor delay', 'The time in which a ship cannot use its fire controls in defence, such as after a jump. Missiles that arrive before it ends are not met by weapons on a fire control. CIWS and decoys do not wait for it. The fire delay is a time of its own and holds back attacks.', 'seconds'),
  term('synchronous-fire', 'Synchronous fire', 'A setting of a ship that makes it wait with its attack while another ship of the fleet with the same setting still has a fire delay, so that they fire together. Point defence does not wait.', ''),
  term('single-weapon-control', 'Single-weapon fire control', 'A beam fire control built to serve one weapon, which may be a turret with several barrels. Any other beam fire control serves every weapon assigned to it.', ''),
  term('shots-per-pass', 'Shots in one pass', 'What the beam weapons of a ship fire when each fires once, with every barrel of a turret counted. It is an upper limit for the missiles they can stop, because a shot can miss.', 'shots'),
  term('electronic-hardening', 'Hardening and ECCM', 'Protection a sensor or fire control is built with. Under the current design rule electronic hardening sets the chance its electronics are destroyed by electronic damage and adds no cost, while ECCM adds Corbomite on top of the sensor\'s Uridium, raising the BP cost according to the ECCM level; a design stored under an older rule keeps the cost it was built with. ECCM lowers the jammer a sensor meets, so a higher level keeps more of its range against a jamming target.', 'BP'),
])

// What each page's help shows: terms in reading order, by route. A route is a page of the registry (utilities/navigation.js); scripts/check-glossary.js holds every page that belongs to a section to an entry.
const PAGE_HELP = Object.freeze({
  '/production': {
    overview: '[[ui:Production Recap]] collects every colony\'s construction, ordnance, light naval, shipyard, research, ground training, and terraforming jobs alongside remaining time and idle capacity. Finish dates are estimates based on current capacity and colony stock.',
    usage: [
      'Use [[ui:Show]] to filter job types, [[ui:Rows]] to switch between [[ui:Jobs]] and [[ui:By colony]], and [[ui:Options]] to include or hide [[ui:Queued jobs]] and [[ui:Paused jobs]].',
      '[[ui:Work in progress]] lists each job\'s status and estimated finish date, with search and single-colony focus.',
      '[[ui:Assumed arrivals]] adds temporary mineral or fuel deliveries that feed into [[ui:Work in progress]], [[ui:Completions]], and [[ui:Component calculator]] until the page is left or the race changes.',
      '[[ui:Completions]] groups upcoming finishes by month, quarter, or year over [[ui:1 y]], [[ui:5 y]], or [[ui:20 y]], split by job kind.',
      '[[ui:Idle capacity by colony]] shows unused BP, research labs, and slipways per colony, with links to [[ui:Colony Outlook]], [[ui:Colonization Planner]], and [[ui:Commanders]].',
      '[[ui:Component calculator]] finds the construction share needed to build a ship class\'s components by a deadline, with editable stock figures.',
      '[[ui:Procurement manifest]] tallies component shortfalls for a batch of hulls at a target colony, including remote stock, transfers needed, and shipyard claims, with [[ui:CSV]] and [[ui:Copy text]] exports.',
    ],
    terms: ['build-points', 'research-points', 'production-capacity', 'mineral-shortage', 'slipway', 'estimated-output'],
  },
  '/warnings': {
    overview: '[[ui:Warnings]] runs checks across fleets, ships, industry, colonies, research, administration and contacts. Flagged items stay listed until resolved in the save, muted, or snoozed; mutes and snoozes are stored locally per race.',
    usage: [
      'Filter warnings by [[ui:Severity]] ([[ui:Needs action]], [[ui:Attention]] or [[ui:Info]]), [[ui:Group]] or [[ui:Search warnings]], or isolate a single check from its header.',
      'Summary tiles count active warnings by severity, with muted and snoozed counts shown separately.',
      'Each group lists its checks with their row counts. A check with more than ten rows shows ten of them until [[ui:Show all]] is clicked, and rows link to the page that deals with them.',
      'Mute hides a row or check for good, and [[ui:Snooze]] hides it until a game date, until it clears, or until it changes materially.',
      'Open [[ui:Options]] to show muted and snoozed warnings again or to clear every mute. The same menu sets the maintenance level below which a ship is listed, and whether fleets parked at colonies and anchorages count as idle.',
    ],
    terms: ['warning-check', 'maintenance-supply', 'fuel-litres', 'mineral-shortage', 'estimated-output'],
  },
  '/weapon-readiness': {
    overview: '[[ui:Weapon Readiness]] lists the weapons of a fleet or of one ship, whether each can fire and what stops it, and compares the point defence the ship could put up with what its fire controls are assigned. It reads the save and gives no order in the game.',
    usage: [
      'Pick a [[ui:Fleet]], and a [[ui:Ship]] to see that one alone. The ships of a fleet are folded, with their weapons counted by state.',
      '[[ui:Weapons]] gives the state of each weapon with the reason, the fire control, the missile and the target. Holds on the whole ship, such as a fire delay, stand apart.',
      '[[ui:Point defence]] shows the shots possible in one pass against those assigned, and what is lost for want of assignments. [[ui:Assume other assignments]] tries others without changing the figures of the save.',
      '[[ui:Warnings]] links here from a ship set to open fire, and the [[ui:Deployment Planner]] from the ships of a fleet.',
    ],
    terms: ['weapon-readiness', 'fire-control', 'single-weapon-control', 'sensor-delay', 'synchronous-fire', 'shots-per-pass', 'estimated-output'],
  },
  '/log': {
    overview: '[[ui:Game Log]] displays events logged for the race, newest first, with filtering, custom colours, pins and an optional event archive that retains events dropped by later saves. Pins and archives are stored locally per race and branch; filter presets are shared by every race and campaign.',
    usage: [
      '[[ui:Search messages]], [[ui:Keywords (any)]], [[ui:System or colony]] and [[ui:Event types]] narrow the [[ui:Events]] list, and [[ui:Presets]] saves and reapplies filter sets.',
      '[[ui:Options]] collapses daily repeats, filters to custom-coloured events, and toggles the event archive.',
      '[[ui:Pinned]] keeps a copy of each pinned event, with a note. [[ui:Event archive]] shows which spans of game time were observed on this branch, and the [[ui:Events]] list can be switched there between [[ui:This save]] and [[ui:Archive]]. [[ui:Short-interval checklist]] lists the recent fire and boarding events, [[ui:Ground battles]] totals the ground combat messages by battle, and [[ui:Combat summary]] adds up the ship combat messages of an interval.',
      '[[ui:Timeline]] counts events by month under the active filters; click a month to set or clear [[ui:From]] and [[ui:Through]], or pick a [[ui:Month]] directly.',
      'In [[ui:Events]], click a message to read it in full, expand daily repeats, pin an event, hide its type, or open a place on the [[ui:Galaxy Map]] or [[ui:Colonization Planner]].',
    ],
    terms: ['game-log', 'production-cycle', 'cease-fire', 'fleet-cease-fire', 'ship-open-fire', 'game-events-window'],
  },
  '/minerals': {
    overview: '[[ui:Mineral Breakdown]] compares surveyed mineral deposits against mining output, colony stockpiles, reserves, mass-driver exports, and civilian mining.',
    usage: [
      'Use [[ui:Mineral]], [[ui:Also require]], [[ui:Systems]], and [[ui:Options]] to focus the map, deposit table, and colony table on one mineral, multi-mineral bodies, or selected systems.',
      'Open [[ui:By mineral]] to compare totals by mineral, select any row to focus the page on it, or open its runway in [[ui:Mineral Outlook]].',
      'Check [[ui:Bodies with deposits]] for surveyed deposits, [[ui:Civilian mining candidates]] and [[ui:Civilian mining by system]] for bodies eligible for civilian mining complexes, and [[ui:Minerals in the colonies]] for stockpiles and mass-driver exports.',
      'Review [[ui:Civilian mining policy]] to see which colonies buy or tax civilian output, and mark taxed colonies as intended.',
    ],
    terms: ['deposit', 'accessibility', 'mining-rate', 'mineral-shortage', 'civilian-mining', 'mass-driver', 'ton', 'estimated-output'],
  },
  '/mineral-outlook': {
    overview: '[[ui:Mineral Outlook]] projects each mineral\'s stockpile and mining output alongside depletion dates for active deposits. It separates local extraction from supply shipped to other colonies, ranks replacement sites for a deficit mineral, and compares ground mines against an orbital mining platform.',
    usage: [
      'Use [[ui:Ledger window]], [[ui:Horizon]], and [[ui:Mineral]] to set how much ledger history yearly rates use, how far ahead forecasts run, and which mineral the outlook, supply, and site panels follow.',
      'Select any row in [[ui:Mineral runway]] to switch the focus mineral, or toggle individual uses in [[ui:Mineral uses]] to test runway changes.',
      'Compare extraction sites against destination colonies in [[ui:Extraction, export and delivered supply]], or enter temporary deliveries.',
      'Configure destination colonies, mine counts, and a representative carrier in [[ui:Sites for a deficit mineral]], compare ground mines against a platform in [[ui:Mining investment]], and check [[ui:Deposits being mined]] for upcoming depletion.',
    ],
    terms: ['runway', 'mining-rate', 'deposit', 'accessibility', 'ton', 'estimated-output'],
  },
  '/finances': {
    overview: '[[ui:Finances]] adds up the wealth income and spending that the game logs each production cycle, and shows them beside the treasury balance and the treasury snapshots recorded on this branch. Unlogged transactions are excluded from totals, and shipping scenarios are estimates.',
    usage: [
      '[[ui:Window]] selects [[ui:30 d]], [[ui:90 d]], [[ui:180 d]] or [[ui:365 d]] of wealth history.',
      '[[ui:Wealth history]] opens the treasury and annual income chart in [[ui:Empire History]] for this campaign branch. It uses local snapshots, not the reconstructed balance.',
      'Switch Income and spending between bar chart and table views to inspect per-cycle income, spending and net change.',
      '[[ui:Income and spending by source]] groups annual flows by category, and [[ui:Treasury]] charts the reconstructed balance worked back from the current treasury.',
      '[[ui:Treasury against the log]] compares recorded branch snapshots against logged wealth flows to show unlogged changes.',
      'Under [[ui:Worked estimate of a payout]], a payout can be estimated from a [[ui:Category]], the [[ui:Units carried]] and the [[ui:One-way loaded distance, billion km]].',
      '[[ui:Treasury runway under shipping scenarios]] shows how the treasury\'s runway changes with the horizon; [[ui:Future shipping tax, %]]; [[ui:Contracts paused, years]]; [[ui:Government transports, running cost per year]]; and the contracts added with [[ui:Add a contract]].',
      'Click any status mark beside a figure to inspect its inputs and assumptions.',
    ],
    terms: ['wealth', 'production-cycle', 'civilian-shipping', 'civilian-mining', 'runway', 'estimated-output'],
  },
  '/notebook': {
    overview: '[[ui:Project Notebook]] keeps notes, body tags shared with the [[ui:Galaxy Map]], and a digest of what changed in the economy since a chosen baseline. Notes and tags are stored locally per race and branch.',
    usage: [
      'Check [[ui:Economic changes since baseline]] to inspect net differences since the last saved baseline, dismiss reviewed items, or update the baseline to the open save.',
      'Use [[ui:New note]] to link a [[ui:Plan]], [[ui:Status]], and [[ui:Next action]] to a body, colony, fleet, or technology, and optionally share it across every branch of the campaign.',
      'Filter the notes in [[ui:Project notes]] by [[ui:System]]. The chip after each note\'s title says whether the note still points at the same object in the open save.',
      'Use [[ui:Body tags]] to put a short tag on a body of any known system and to filter the list by [[ui:Tag]]. The same tags appear on the [[ui:Galaxy Map]].',
    ],
    terms: ['project-note', 'body-tag', 'research-project', 'component-design'],
  },
  '/colony-outlook': {
    overview: '[[ui:Colony Outlook]] projects each colony\'s population growth, crowding, infrastructure support and need for workers. It also shows the people living aboard Ark ships, how many colonists each colony can spare and three ways to start mining at a colony.',
    usage: [
      'Set [[ui:Horizon]], [[ui:Workers needed]] ([[ui:Today\'s installations]] vs. [[ui:With the queue]]), and [[ui:Only colonies that need attention]] in the toolbar to find upcoming crowding or worker shortfalls.',
      'Expand any row in [[ui:Colonies]] to inspect its growth chart, worker breakdown, and queued installation or shipyard jobs, or check [[ui:Ark population]] for colonists aboard orbiting Arks.',
      'Enter a colonist [[ui:Batch (M people)]] and optional [[ui:Retained floor, M]] limits in [[ui:Colonist floor]] to see how many colonists each colony can spare without understaffing industry.',
      'Choose a [[ui:Colony to gain mining]], [[ui:Mine type]], and [[ui:Number of mines]] in [[ui:Mine bootstrap]] to compare importing mines, building locally, and deploying ground engineers.',
    ],
    terms: ['population-growth', 'body-capacity', 'infrastructure', 'workers', 'ark', 'estimated-output'],
  },
  '/habitability': {
    overview: '[[ui:Colonization Planner]] ranks known bodies as settlement candidates for each species by population capacity, mineral deposits, colony cost, terraforming work, and distance. The ranking is the planner\'s own scoring.',
    usage: [
      'Select a [[ui:Species]], scoring [[ui:Goal]], [[ui:Terraformers]] count, and [[ui:Active systems]] in the toolbar, or tune [[ui:Ranking]], [[ui:Filters]], and [[ui:Transit]].',
      'Use the view buttons, body classes and [[ui:Plan states]] to narrow the candidate table. [[ui:Zero cost]] includes settled worlds and excludes bodies that still need terraforming to reach zero colony cost.',
      'Expand any row in [[ui:Colonization candidates]] to inspect per-species suitability, orbital seasons, limiting factors, terraforming stages, and mineral deposits.',
      'Select bodies with the add icon at the start of each row to open [[ui:Colony comparison]] above the table and sort raw colony cost, population limit, and surveyed mineral deposits side by side.',
    ],
    terms: ['colony-cost', 'infrastructure', 'body-capacity', 'terraforming', 'accessibility', 'jump-point', 'estimated-output'],
  },
  '/logistics': {
    overview: '[[ui:Fuel & Maintenance]] compares fuel and maintenance supply production against fleet burn and upkeep by colony and ship, alongside reserve records and fleet station notes. Fuel burn, upkeep and how long stocks last are estimates; reserve records and station notes are stored locally.',
    usage: [
      'Under [[ui:Ordnance]], compare saved loadouts with the rounds aboard each ship. Choose a colony or collier to check stock, including lower-priority alternatives in the same series.',
      'Under [[ui:Fuel]], review [[ui:Fuel balance per year]], [[ui:Burn by class]], [[ui:Colony fuel and refineries]] and Sorium runways, [[ui:Tankers and fuel service]] with local reserve records, and [[ui:Sorium harvesters]].',
      'Under [[ui:Maintenance supplies]], expand a maintenance location to see where its capacity and stock come from. The tables below it show the supplies each colony makes once incoming minerals are counted over the chosen horizon, and the supplies that supply ships carry above their class minimums.',
      'Under [[ui:Reserves]], simulate colony fuel and maintenance supply stocks day by day against reserves and planned withdrawals using local scenario records.',
      'Under [[ui:Empire summary]], compare each colony\'s maintenance, fuel and services, sorted by the column chosen in [[ui:Order by]]. Under [[ui:Fleet stations]], check whether each fleet is at the station and supply base noted for it, with a checklist of what to set in the game.',
      'A rate the save does not give shows a dash, not zero; click any status mark beside a figure to inspect its inputs and assumptions.',
    ],
    terms: ['fuel-litres', 'sorium', 'maintenance-supply', 'maintenance-capacity', 'maintenance-life', 'deployment-time', 'runway', 'estimated-output'],
  },
  '/hauling': {
    overview: '[[ui:Hauling Planner]] finds the colonies that are short of minerals and pairs each with the nearest colony that has stock to spare and the freighter class that would carry the haul soonest. It also reviews the freight routes that fleets already run on repeat. Planned hauls and desired routes issue no game orders.',
    usage: [
      'In [[ui:Hauling plan]], switch on [[ui:Fill reserves]] to count what colonies lack of their reserves too, and set [[ui:Avoid]] to route hauls around hazardous systems. Expand a haul to compare the freighter classes, and to see the round trip on saved positions beside the one with the bodies moved on. Use the ledger under the table to follow the colonies\' minerals day by day against their reserves.',
      'In [[ui:Repeating routes]], check the fleets that run cycle orders. In [[ui:Route coverage]], see those fleets grouped by the route they fly, and in [[ui:Desired routes]] keep a record of the routes wanted between colonies.',
      'Use [[ui:Deliveries by destination]] to see the cargo each colony receives in a year, and [[ui:Freighter classes]] to compare cargo, speed, yearly distance and full-power fuel burn per ship.',
      'Cycle times, trips, and fuel are estimates described in each panel guide; unsettled Logistics bonuses count as 1, and fleets unable to load or missing crew data are excluded from totals with reasons shown.',
    ],
    terms: ['haul-shortfall', 'mineral-shortage', 'mass-driver', 'round-trip', 'ton', 'speed', 'fuel-litres', 'estimated-output'],
  },
  '/information': {
    overview: '[[ui:Transport Capacity]] works out how long freighters and colony ships take to run back and forth between two places, by class and by fleet, and how much they could carry in a year. It also lists the civilian work orders. Trip times assume full loads under the rules in each panel guide.',
    usage: [
      'The run is set with [[ui:From]] and [[ui:To]] and can be reversed with the swap button, and the tables can be limited to the fleets picked in [[ui:Fleets]]. The rules for the route, for the fuel each ship takes and for listing idle work orders are under [[ui:Options]] and [[ui:Avoid]].',
      'In [[ui:Fleets on this run]] each class of a fleet is timed on its own, and under the table is an estimate of what a civilian shipping line is paid over the run.',
      'In [[ui:Fleets sailing together]] each fleet is timed as a whole, at the speed of its slowest ship, with its waits after jumps and the fuel it takes on from colonies and tankers.',
      'Search and expand [[ui:Civilian work orders]] to see installation supply, demand, and shipments en route.',
      'Classes unable to load show no trip time, and a fleet whose crew data is missing has no round-trip time.',
    ],
    terms: ['round-trip', 'speed', 'civilian-shipping', 'ton', 'estimated-output'],
  },
  '/map': {
    overview: FEATURES.positionsAsSqlFile ? '[[ui:Galaxy Map]] displays known systems and jump links, coloured by survey progress, [[ui:Colonies]], [[ui:Sectors]], [[ui:Alien control]] or another choice of [[ui:Colour by]]. Systems can be arranged and pinned in place, and their bodies tagged. The app never writes to the save: [[ui:Save positions]] saves the moved systems\' places as an SQL file to apply to the save with a SQLite editor, and tags, pins, clusters and recovery statuses are stored locally.' : '[[ui:Galaxy Map]] displays known systems and jump links, coloured by survey progress, [[ui:Colonies]], [[ui:Sectors]], [[ui:Alien control]] or another choice of [[ui:Colour by]]. Systems can be arranged and pinned in place, and their bodies tagged. [[ui:Save positions]] is the one action in the app that writes to the save; tags, pins, clusters and recovery statuses are stored locally.',
    usage: [
      'The map can be centred on a system with [[ui:Find]] and coloured by a measure picked in [[ui:Colour by]]. Groups of systems such as sectors can be outlined with [[ui:Borders]], and the systems that hold a body with a chosen tag can be picked out with [[ui:Tag]].',
      FEATURES.positionsAsSqlFile ? 'Markers can be added to the systems from the binoculars button under the map, where [[ui:Dim systems with none of these]] fades the systems that get none. The systems can be laid out on a grid with [[ui:Arrange]] and their positions saved as an SQL file with [[ui:Save positions]], and [[ui:Recovery]] opens the ledger of life pods and wrecks.' : 'Markers can be added to the systems from the binoculars button under the map, where [[ui:Dim systems with none of these]] fades the systems that get none. The systems can be laid out on a grid with [[ui:Arrange]] and their positions written to the save with [[ui:Save positions]], and [[ui:Recovery]] opens the ledger of life pods and wrecks.',
      ...(FEATURES.positionsAsSqlFile ? ['Apply the positions file to the save with [[link:https://sqlitebrowser.org/|DB Browser for SQLite]] (free, for Windows, macOS and Linux), with Aurora closed; the guide of the map\'s toolbar lists the steps.'] : []),
      'Several systems can be selected with Shift-click or Shift-drag, then pinned or made into a cluster from the side panel. A right-click on a system opens its quick menu, which leads to [[ui:System view]]. The buttons at the top right of the map centre, fit, lock and export it, and [[ui:Colour by]] [[ui:Discovery era]] can add a year slider to the legend.',
      'A system the save leaves at the centre of the galactic map is drawn beside a linked system until the map is saved.',
    ],
    terms: ['jump-point', 'sector', 'survey-progress', 'body-tag', 'estimated-output'],
  },
  '/intelligence': {
    overview: '[[ui:Intelligence]] collects observed data on every encountered alien race: stance, communication, diplomacy, ship classes, colonies, sensors, ground units, systems and species. The diplomacy and intelligence charts are drawn from the snapshots recorded on the branch, and every figure is what was observed, not the alien race\'s full state.',
    usage: [
      '[[ui:Known races]] lists every alien race met with its [[ui:Stance]], [[ui:Communication]] (plus [[ui:Prisoners processed]]) and [[ui:Diplomatic points]]; click a row to select it.',
      '[[ui:Race colour]] is the colour picked for the race in the Diplomacy window and shows as not set when none is; [[ui:Hostile contact interrupts]] counts the systems where the hostile contact event interrupt is silenced, which [[ui:Systems and species]] lists system by system. The setting only silences that interrupt, the event is still logged, and a system with no stored setting is not silenced.',
      'Diplomacy and intelligence charts track points over recorded snapshots, while [[ui:Ships tracked]] is rebuilt from ship detection and loss timestamps in the save.',
      '[[ui:Observed]] switches between [[ui:Classes]] (grouped into [[ui:Ship Classes - Military]], [[ui:Ship Classes - Commercial]], [[ui:Ship Classes - Light Naval]] and [[ui:Ship Classes - Unknown]] branches with saved-type mismatch notes), [[ui:Colonies]], [[ui:Sensors]], [[ui:Ground units]] and [[ui:Systems and species]].',
      '[[ui:Communication attempt]] appears until communication is established and shows the [[ui:Prisoners processed]]. While the status is Attempting communication it also shows where the contact rating comes from and what each band of the roll does; with any other status no attempt runs. A rating that depends on a prisoner count the save does not hold, or on a Communications bonus stored without a value, shows no figure, and neither does its roll column. What has not been observed is shown as unknown rather than zero.',
    ],
    terms: ['observed-intel', 'estimated-output'],
  },
  '/survey-progress': {
    overview: '[[ui:Survey Progress]] shows how much gravitational and geological survey work is left in the known systems, and lists the survey fleets and the specialist ground formations. Rates and completion times are estimates; formation observation records are stored locally.',
    usage: [
      '[[ui:Survey map]] shades each known system by the work left; click a system to show its details in [[ui:Systems]].',
      '[[ui:Systems]] lists each system\'s gravitational and geological progress, points left and estimated completion time; [[ui:Show fully surveyed]] includes finished systems and [[ui:Search systems]] filters by name.',
      '[[ui:Survey fleets]] lists each survey fleet\'s location, activity and points per day. The chip above the table gives the game\'s survey speed, and the link beside a fleet name opens [[ui:Route Finder & Distances]].',
      'Select a fleet in [[ui:Saved survey queue]] to compare flight and work through the last saved survey. The system estimate still measures work alone.',
      '[[ui:Probe comparison]] estimates travel and remaining geological survey time for saved and proposed probe designs.',
      '[[ui:Probe coverage]] plots the distance from a fixed probe position to a body and shows which samples fall within range.',
      '[[ui:Ground surveys]], shown where bodies still have potential mineral deposits to uncover, lists the bodies a ground survey team can inspect with progress and time remaining; [[ui:Specialist deployments]] tracks each geosurvey and xenoarchaeology formation with its state.',
      '[[ui:Survey targets]] lists the surveyed bodies and ruins that still have work for a formation, and [[ui:Without a formation only]] keeps those where none is working. [[ui:Ground formations]] compares each formation with its [[ui:Original template]] or [[ui:Replacement template]], and [[ui:Observe formations]] records since when each has been seen where it is. Travel between targets is omitted from duration estimates.',
    ],
    terms: ['survey-progress', 'speed', 'deployment-time', 'maintenance-life', 'estimated-output'],
  },
  '/routes': {
    overview: '[[ui:Route Finder & Distances]] plans multi-stop routes across explored jump points, estimates travel time at a chosen speed, and lists distances from the first stop to every known system.',
    usage: [
      'Choose [[ui:Fewest jumps]], [[ui:Shortest]], or [[ui:Fastest time]] on the toolbar, set a [[ui:Speed]] directly or pick a ship class, adjust movement [[ui:Options]], or reverse stops.',
      'Add, reorder, replace, or remove places in [[ui:Stops]], switch on [[ui:Return to start]] to bring the route back to its first stop, and click systems on [[ui:Route map]] or rows in the Distances table to append them.',
      'Expand legs in [[ui:Route detail]] to inspect jump transits, Lagrange shortcuts, flight times, and the range of each jump shock wait.',
      'The section guide of each panel explains its rules, among them stabilised jump points, nebula speed limits and where moving bodies are when a leg arrives.',
      'For a computer-run empire the shock of a standard transit, in whole seconds after the crew\'s effect, is halved and the fraction dropped; the shock of a squadron transit is not changed. Where the save\'s race flag cannot be read, the shock of a standard transit is not timed.',
    ],
    terms: ['jump-point', 'speed', 'lagrange-point', 'estimated-output'],
  },
  '/lagrange': {
    overview: '[[ui:Lagrange Points]] maps stable Lagrange points across known systems, estimates stabilisation times for candidate planets and moons, and lists infrastructure at each charted jump point.',
    usage: [
      '[[ui:Lagrange map]] shades each known system by how many stable points it has; click a system to filter its planets and moons in [[ui:Planets and moons]].',
      '[[ui:Planets and moons]] lists the bodies [[ui:To stabilise]], the [[ui:Stable]] ones or [[ui:All]], and can be limited to [[ui:Systems with colonies]] or searched. Each body links to the [[ui:Colonization Planner]] and the [[ui:Galaxy Map]].',
      '[[ui:Stabilisation ships]] appears where the race has ships with a stabilisation module, listing captains, crews, multipliers and current orders; a system with two or more stable points lets ships jump between them.',
      '[[ui:Jump point infrastructure]] appears once charted jump points exist, tracking gate status, fleet stabilisation orders, mines, sensor buoys, and detected alien salvos; any unrecorded count reads Unknown rather than zero.',
      '[[ui:Deployed buoys]] lists buoy positions and sensor kinds. Enter a [[ui:Guard radius (km)]] to compare fleet distances at charted jump points with a nearby sensor buoy.',
      '[[ui:Buoy changes]] compares consecutive observations on this branch when recording is enabled in [[ui:Settings]].',
    ],
    terms: ['lagrange-point', 'stabilisation', 'jump-point', 'estimated-output', 'buoy-observation'],
  },
  '/history': {
    overview: '[[ui:Empire History]] charts snapshots recorded locally each time a save is read—population, wealth, fleet tonnage, research, minerals, installations and supplies—alongside rivals when spy mode is enabled. History, milestones and backups are stored by campaign and branch; rewound saves start a new branch rather than overwriting earlier records.',
    usage: [
      'The active branch\'s history can be limited to the last [[ui:10 y]], [[ui:20 y]] or [[ui:50 y]], or shown whole with [[ui:All]], as charts or as a table. It can be exported in full with [[ui:CSV]], whatever span is shown, and trimmed with [[ui:Clear]].',
      '[[ui:Rivals]] appears with the charts when spy mode is on and at least two races are recorded. Each chart can be exported with [[ui:Shown CSV]] or [[ui:PNG]], and the table lists each snapshot\'s date, population, colonies, treasury, military and commercial tonnage, research and systems.',
      'Branches are switched and older history is attached in [[ui:Campaign]], and notes are pinned to an exact game time in [[ui:Milestones]], with a link to an object if wanted. [[ui:Stock rates]] shows how fast a stock changes, and the colonies it can follow are chosen in [[ui:Colony series]].',
      'The number of snapshots kept and the size of the event archive are set in [[ui:Retention]]. In [[ui:Backup]] the history can be exported to a file and restored from one, with a preview before anything is written.',
    ],
    terms: ['snapshot', 'wealth', 'research-points', 'estimated-output'],
  },
  '/commanders': {
    overview: '[[ui:Commanders]] lists every active commander with rank, post, bonuses and health and the former commanders kept in the save with their careers, suggests unassigned candidates who outscore current post holders, and displays naval and ground command structures.',
    usage: [
      '[[ui:Better assignments]] switches between [[ui:Governor improvements]], [[ui:Specialist ships]], [[ui:Light naval ships]] and [[ui:Research]], listing posts where an unassigned officer scores higher than the current holder; rows are independent alternatives rather than a single allocation plan.',
      '[[ui:Roster]] filters active commanders by type, unassigned status, bonus, [[ui:Research field]], [[ui:Post]], [[ui:Rank]] and age; a commander opened from a link on another page is shown alone, with the filters switched off.',
      'In [[ui:Officer suitability]], adjust the weights to compare the new order with the preset. Use [[ui:Rank preview]] to review a proposed distribution and the posts it affects. Both views include serving officers regardless of the roster filters.',
      '[[ui:Former commanders]] lists [[ui:Prisoners]], [[ui:Retired]] and [[ui:Dead]] with expandable career histories, and [[ui:Alien prisoners]] with where each is held.',
      '[[ui:Command structure]] lays out [[ui:Naval]] admin chains, fleets and ships or [[ui:Ground]] formations with their commanders, optional [[ui:Shipping lines]], and [[ui:CSV]], [[ui:Markdown]] or [[ui:SVG]] export.',
    ],
    terms: ['commander-bonus', 'research-project', 'estimated-output'],
  },
  '/technologies': {
    overview: '[[ui:Tech Tree]] shows what the race can research, which technologies it needs for a set of goals and how lab assignments affect completion times.',
    usage: [
      '[[ui:Search technologies]] matches names across all fields in [[ui:Fields]] and [[ui:Lines]].',
      'In [[ui:Fields]], choose a research field to view [[ui:In progress]] projects, [[ui:Available now]], [[ui:Waiting on a prerequisite]], [[ui:Researched]] and [[ui:Out of reach]] technologies, or search across all fields and click a row to inspect it.',
      'In [[ui:Lines]], review upgrade lines level by level, hide completed lines with [[ui:Hide finished lines]], and follow shipyard links to the [[ui:Shipyard Planner]].',
      'In [[ui:Path]], pick a [[ui:Technology]] to graph its prerequisites, review [[ui:Research in this order]] for remaining steps, and check [[ui:Opens]] for the technologies that need it.',
      'In [[ui:Goals]], select technologies to see their combined research cost and export the steps. Shared prerequisites count once.',
      'In [[ui:Allocation]], compare proposed lab assignments with running projects and reserve replacement scientists. Plans stay local to the campaign branch.',
    ],
    terms: ['research-project', 'research-points', 'component-design', 'estimated-output'],
  },
  '/designed-tech': {
    overview: '[[ui:Designed Tech]] lists known component designs by category, showing specs, the classes that mount them and ships in service, with side-by-side comparison. Comparison picks are remembered locally per category and race.',
    usage: [
      'The table shows the designs of the [[ui:Category]] chosen and can be searched by name or type. [[ui:Filters]] can hide obsolete, commercial and civilian designs or show only the unused ones, and can add [[ui:Per hull space figures]] to the table.',
      'Expand any design row to see the ship classes carrying it and ships in service, or follow sensor and missile links to their planners.',
      'Tick two or three designs to compare them side by side. Rows that differ are tinted, and the best and worst values are marked when the designs are of one component type.',
      'Use [[ui:Manual components]] to total proposed fittings and save them as a local scenario. The designs in the game stay unchanged.',
      'A figure the save does not hold is shown as a dash, never as 0, and a pick is dropped when its design is no longer known.',
    ],
    terms: ['component-design', 'hull-space', 'build-points', 'estimated-output'],
  },
  '/propulsion': {
    overview: '[[ui:Propulsion Planner]] searches engine and fuel-tank combinations that meet a hull\'s target speed and range or endurance using the race\'s researched technologies, and ranks them by the share of the ship they take, smallest first.',
    usage: [
      'Set [[ui:Bare hull]] or pick a [[ui:Saved class]]. [[ui:Finished limit]] caps the ship with engines and tanks fitted. Set [[ui:Full speed at least]], then choose [[ui:Range]] or [[ui:Endurance]] at the selected [[ui:Cruise power]]. Use [[ui:Engines]] to filter by kind, count, share or a single [[ui:Engine]], and [[ui:Stop]] to halt the search.',
      'Choose a hypothetical engine level in [[ui:Tech]] to see [[ui:Engine research]]. Compare its prerequisites and a new design project at a chosen colony, scientist and lab count.',
      'In [[ui:Propulsion sets]], the engine and tank sets found are ranked by least HS; any row can be expanded for its engine and fuel tanks, and the table can be exported with [[ui:CSV]]. In [[ui:Mission brief]], a ship\'s requirements and preferences are written down, and a saved brief is kept on every branch of the campaign.',
      'Use [[ui:Trade-off]] to compare [[ui:Speed]], [[ui:Range]] or full-power [[ui:Burn]] with the share of the ship taken by engines and tanks. [[ui:Efficient sets]] compares designs on any combination of the selected axes.',
      '[[ui:Fuel tanks]], [[ui:Burn and endurance]], and [[ui:Jump drive]] follow the set selected in the table: the stock tanks that hold its fuel, its burn and endurance at full power, half power and [[ui:Cruise power]], and the jump drives sized for the finished ship. A dash means a value is not available, not that it is zero.',
    ],
    terms: ['engine-power', 'fuel-litres', 'speed', 'range-endurance', 'hull-space', 'build-points', 'maintenance-supply', 'estimated-output'],
  },
  '/class-planner': {
    overview: '[[ui:Class Planner]] takes a saved ship class or a blank hull, changes its fittings and compares up to three alternatives with the saved class. Plans are kept locally for the race on each branch, and the classes in the game stay as they are.',
    usage: [
      'Pick a [[ui:Ship class]], or leave it empty for a blank hull. Opening a class makes an editable copy beside the read-only saved class. [[ui:Save]] keeps the alternatives, and [[ui:Saved plan]] opens them again.',
      'Set armour, deployment and parts in [[ui:Fittings]]. The tiles, the warnings and every other section follow the selected fit.',
      '[[ui:Figures]] compares all fits, with JSON and CSV export in [[ui:Compare results]]. [[ui:Minerals]] lists what each one takes to build.',
      '[[ui:Armour layers]], [[ui:Deployment and crew]] and [[ui:Engineering and maintenance]] show the fit at other values, and [[ui:Use]] applies a row. [[ui:Fit reactors]] searches for a package and shows it before it is applied.',
      '[[ui:Engineering and storage packages]] compares mixes of engineering spaces and maintenance storage that reach a target life, with every other part of the ship kept.',
      '[[ui:Fuel and sensor sweeps]] tries a range of fuel loads or sensor counts on the selected fit and exports the points as CSV.',
      '[[ui:Hangar bays]] checks a roster of craft against the bays of the selected fit and offers researched bays that take all of it.',
      '[[ui:Jump drives]] and [[ui:Signatures]] size new drives and cloaks for the finished ship. [[ui:Military or commercial]] gives every reason for the type. [[ui:Mission brief]] judges the fits against what the ship is for.',
      '[[ui:Ships of this class]] lists the ships already built to the saved class, with their clocks, supplies and crew.',
    ],
    terms: ['hull-space', 'build-points', 'component-design', 'speed', 'range-endurance', 'maintenance-life', 'deployment-time', 'estimated-output'],
  },
  '/missile-designer': {
    overview: '[[ui:Missile Designer]] compares a saved missile against custom or hypothetical alternatives under one target scenario of speed, jammer strength, tactical modifier and signature. Saved comparisons are stored locally per race and branch.',
    usage: [
      'Use [[ui:Baseline and scenario]] to pin a saved missile, seed or create alternatives, and set [[ui:Target speed]], [[ui:Target missile jammer]], [[ui:Tactical modifier]], [[ui:Point-defence figure (planner)]], and [[ui:Target signature]].',
      'Adjust [[ui:Tech levels]] (including a hypothetical next level), inspect side-by-side figures in [[ui:Comparison]], and tune engine, warhead, and options in [[ui:Alternatives]].',
      'Run [[ui:Missile optimiser]] to search feasible designs for a [[ui:Goal]], [[ui:Match the baseline]], or [[ui:Nominate the best]]; check in [[ui:Launcher coverage]] how far the launching ship\'s sensors reach against the target, and in [[ui:Sensor sizing for the target]] how large they would have to be.',
      'Store and reopen named comparisons in [[ui:Saved comparisons]]; the guide of each section gives its rules and caps, and says what is shown when a figure is missing.',
    ],
    terms: ['speed', 'range-endurance', 'engine-power', 'fuel-litres', 'sensor-resolution', 'sensor-jammer', 'estimated-output'],
  },
  '/armour-replay': {
    overview: '[[ui:Armour Sandbox]] follows a ship attack from firing orders to damage aboard. Use [[ui:Armour and hits]] instead to start with hits that have already landed.',
    usage: [
      'Set the starting armour and shields or pick a [[ui:Saved ship]]. Use [[ui:Add hit]] to try another shot against the armour that remains.',
      'Select a hit number to inspect its pattern, change the shot or remove it. Later hits use the revised damage.',
      'In [[ui:Armour samples]], repeat the replay hits at different columns or use [[ui:Weapon salvos]] to compare several armour thicknesses at once.',
      'In [[ui:Attack setup]], choose both ships or use [[ui:Load example]]. Follow the rolls in [[ui:Attack sequence]] or use [[ui:Keep as A]] to compare two setups over repeated trials.',
    ],
    terms: ['hull-space', 'estimated-output'],
  },
  '/sensors': {
    overview: '[[ui:Sensor Planner]] sizes active search sensors, missile fire controls and beam fire controls to meet target range and tracking requirements, evaluates class thermal and EM signatures against assumed enemy passive sensors, shows what a fleet still detects after losing a sensor, and works out how long before its arrival a missile salvo is seen.',
    usage: [
      'Switch between [[ui:Active]], [[ui:Passive]], [[ui:Beam FC]], [[ui:Fleet]], and [[ui:Lead time]] modes in the toolbar. In the first three, toggle [[ui:Hide obsolete]] and open [[ui:Tech]] to design with game picks, earlier researched levels, or hypothetical next steps.',
      'In [[ui:Active]] mode, size search sensors and missile fire controls in [[ui:Sizing]], inspect [[ui:Range curve]], test a [[ui:Saved pair]], compare [[ui:Hardening and ECCM]], check [[ui:Existing designs]] (linking to [[ui:Designed Tech]]), and check [[ui:Classes against the proposed pair]].',
      'In [[ui:Passive]] mode, enter [[ui:Speed shares]], assumed enemy sensors, and a [[ui:Proposed sensor size]] to compare [[ui:Signatures]], [[ui:Speed and detection]], [[ui:Passive range]], and engine [[ui:Thermal reduction]].',
      'In [[ui:Beam FC]] mode, size the [[ui:Wanted range]] and the [[ui:Wanted tracking speed]] separately in [[ui:Requirement]], for a single weapon control when [[ui:Single weapon]] is switched on, compare [[ui:Multipliers]], and judge [[ui:Existing beam fire controls]] against wanted range and tracking speed.',
      'In [[ui:Fleet]] mode, pick a [[ui:Fleet]] and enter what is known of the target. [[ui:Fleet coverage]] then shows what its working sensors reach, [[ui:Losses]] what is left after one sensor or one ship is gone, and [[ui:Other sources in the system]] what else gives the race contacts there.',
      'In [[ui:Lead time]] mode, enter a missile salvo, what detects it and what answers it. [[ui:Time to respond]] then shows the lead time and how often one weapon can fire, and [[ui:Lead time sweep]] tries one input over a range.',
      'A missile handed over from [[ui:Missile Designer]] opens the page in [[ui:Active]] mode with the missile as the target. Its panel stays at the top and is marked [[ui:Edited since]] once the [[ui:Mode]], [[ui:Target]], [[ui:Missile size]], [[ui:Wanted range]] or [[ui:Resolution]] is changed.',
    ],
    terms: ['hull-space', 'sensor-resolution', 'sensor-jammer', 'fire-control', 'lead-time', 'electronic-hardening', 'engine-power', 'speed', 'observed-intel', 'estimated-output'],
  },
  '/shipyards': {
    overview: '[[ui:Shipyard Planner]] lists every shipyard\'s active tasks and expansion costs, prices refits between classes, and identifies which yards can build, refit or repair a class now or after retooling. Costs and times are estimates.',
    usage: [
      'Use [[ui:Yards]] and [[ui:Growth]] to inspect active tasks and expansion costs. [[ui:Refits]] prices conversions and [[ui:Class to yards]] checks which yards can take the class.',
      'Use [[ui:Readiness]] to see when each shipyard can start building a class, and what extra slipways, more capacity or a retool would cost and change.',
      'Use [[ui:Batches]] to keep refits that wait for research, with the ships planned for each, and see what each one waits for next.',
      'Use [[ui:Bridging]] to find a class that fits the tooling limits for several target classes and compare the cost of preparing a yard. The tonnage range alone does not establish that a new design would qualify.',
      'Under [[ui:Yards]], expand a yard to list its tasks and upgrade prices. Under [[ui:Growth]], compare the cost of adding a slipway, of each capacity step and of a [[ui:Continual target (t)]] for one yard; a light yard can only add slipways, and a ship-based yard cannot be upgraded.',
      'Under [[ui:Refits]], browse the [[ui:Refit matrix]], pick a cell to inspect cost breakdown, minerals, and component changes in [[ui:Selected refit]], and monitor [[ui:Running refits and retools]].',
      'Under [[ui:Class to yards]], judge every shipyard on [[ui:Build]], [[ui:Refit to]], or [[ui:Repair]] work alongside [[ui:Platform production paths]] for station versus shipyard construction; each section guide states the pricing and eligibility rules.',
    ],
    terms: ['refit', 'retool', 'slipway', 'build-points', 'hull-space', 'estimated-output'],
  },
  '/deployment': {
    overview: '[[ui:Deployment Planner]] takes a fleet, a ship class or an alternative of a class plan on a mission and shows what fuel, supplies, maintenance clocks and shore leave it uses. Deployments are kept locally for the race on each branch, and no order is given in the game.',
    usage: [
      'Pick what to [[ui:Deploy]], then a [[ui:Destination]] or a [[ui:Duration]], the [[ui:Return]] and the [[ui:Cruise speed]]. For a class, state its clocks and stocks in [[ui:Clocks and stocks at the start]].',
      '[[ui:Add a stop]] puts a place between the start and the destination, or after it. [[ui:Stops]] sets what is ordered there and shows what the place gives.',
      '[[ui:Checklist]] compares what the mission needs with what the ships have, under the limits set there, and names the ship that runs out first. [[ui:Timeline]] shows when.',
      '[[ui:Ships]] lists every ship now and at the end. [[ui:Route legs]] shows the way with the age of the positions behind it, and links to [[ui:Route Finder & Distances]].',
      '[[ui:Carriers and craft]] sets the clocks and crew of each carrier beside those of its craft and gives the day a craft has recovered aboard.',
      '[[ui:What is not counted]] says what a real trip adds. No figure of the page is a chance of coming home.',
    ],
    terms: ['fuel-litres', 'range-endurance', 'speed', 'maintenance-supply', 'maintenance-life', 'deployment-time', 'estimated-output'],
  },
})
// Freeze the backing graph before an importer can change copy used by overview definitions.
for (const entry of Object.values(PAGE_HELP)) {
  Object.freeze(entry.usage)
  Object.freeze(entry.terms)
  Object.freeze(entry)
}

const termById = Object.freeze(Object.fromEntries(TERMS.map((entry) => [entry.id, entry])))

export { PAGE_HELP, termById }

// The pages that belong to a section of the navigation, which are the ones a help is owed to; Empires, Settings and About stand outside it.
export const helpRoutes = () => PAGES.filter(({ section, planned }) => section && !planned).map(({ route }) => route)

// The help of a route with its text and terms in full: { route, title, overview, usage, terms }, or null for a route with none.
export const helpFor = (route) => {
  const entry = PAGE_HELP[route]
  const page = PAGES.find((item) => item.route === route)

  if (!entry || !page) {
    return null
  }

  return {
    route,
    title: page.title,
    overview: entry.overview,
    usage: entry.usage,
    terms: entry.terms.map((id) => termById[id]),
  }
}

export const overviewTopicsFor = (route) => {
  const page = PAGES.find((item) => item.route === route)
  if (!page || page.planned) return []
  const help = helpFor(route)
  return [{
    id: `${route === '/' ? 'empires' : route.slice(1)}.overview`,
    title: page.title,
    subtitle: 'Page overview and controls.',
    cards: help ? [{ title: 'About this page', body: help.overview }, ...help.usage.map((body, index) => ({ title: `Using this page ${index + 1}`, body }))] : [{ title: page.title, body: page.blurb }],
    terms: help ? help.terms.map(({ id }) => id) : [],
  }]
}
