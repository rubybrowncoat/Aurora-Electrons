import { admitTopics, freezeContent } from './registration'

export const DEPLOYMENT_TOPICS = admitTopics('deployment', [
  {
    id: 'deployment.toolbar',
    title: 'Mission and saved deployments',
    subtitle: 'Choose what flies, where to or for how long, and at which speed.',
    cards: [
      {
        title: 'Mission',
        body: 'Pick a [[ui:Fleet]], a [[ui:Class]] or one alternative of a saved [[ui:Class plan]]. Then set a [[ui:Destination]] or a [[ui:Duration]], the [[ui:Return]] and the [[ui:Cruise speed]].',
        detail: 'A fleet starts where it is. A class needs a start before it has a route. The cruise speed is a share of the top speed of the slowest ship under its own power, rounded down to whole km/s. A slower fleet burns less each day and takes longer, so the range stays the same. A duration with [[ui:Back to the start]] turns around halfway.',
        anchor: 'deployment.toolbar.mission',
      },
      {
        title: 'Saved deployments',
        body: '[[ui:Save]] keeps the mission under its [[ui:Deployment name]], and [[ui:Saved deployment]] opens it again.',
        detail: 'A saved deployment holds the inputs, not the figures, which are worked out again from the save that is open. It belongs to the race on this branch of the campaign. A fleet, class, alternative or place that is gone or has changed since is named when it is opened.',
        anchor: 'deployment.toolbar.saved',
      },
    ],
    terms: ['speed', 'range-endurance'],
  },
  {
    id: 'deployment.start',
    title: 'Clocks and stocks at the start',
    subtitle: 'State what the planned ship leaves with.',
    cards: [
      {
        title: 'Stated clocks and stocks',
        body: 'A class has no maintenance clock, shore leave or stock of its own. Fill in what is known, or use [[ui:Fresh from the yard]] for a new ship with full tanks and stores.',
        detail: 'An empty field is not stated. It is never taken for a fresh clock or an empty tank, and the figures that need it stay unknown.',
        anchor: 'deployment.start.fields',
      },
    ],
    terms: ['maintenance-life', 'deployment-time'],
  },
  {
    id: 'deployment.stops',
    title: 'Stops',
    subtitle: 'Where the fleet stops on the way, and what it gets there.',
    cards: [
      {
        title: 'Setting a stop',
        body: '[[ui:Refuel]], [[ui:Resupply]] and [[ui:Overhaul]] are orders. A fleet at a place with the people or the modules for it gets shore leave and maintenance without one. [[ui:Rest the crews]] keeps it there until they are rested, and [[ui:Stop here]] keeps it at the destination before it goes on.',
        detail: 'The fleet stays until the orders finish. If only a minimum time is known, or no estimate is possible, enter the days in [[ui:Stated stay]]. Shore leave and upkeep take effect once a construction cycle. Consecutive stays at the same place count towards the same cycle.',
        anchor: 'deployment.stops.list',
      },
      {
        title: 'Timing the orders',
        body: 'Choose the sequence in [[ui:Service order]]. Refuelling and resupply run together if the orders are consecutive and the colony supplies both. Transfers involving stationary ships run separately. Their times are minimum estimates.',
        detail: 'An overhaul uses the MSP left after earlier transfers and upkeep. If a tanker or supply ship serves the fleet first, the start of the overhaul is uncertain. Order the overhaul first to estimate when it will finish.',
        anchor: 'deployment.stops.list',
      },
      {
        title: 'What a stop gives',
        body: 'The table has the fleet on the day it arrives and the day it leaves, with what it takes aboard and what the place has left after it.',
        detail: 'Each place is taken with the stocks, capacity and ships it has now. The reserves kept in [[ui:Fuel & Maintenance]] are not drawn on. Where a stock or the length of a stay is not known, the stop says why, and the figures after it are unknown. Behind a tanker or a supply ship they are upper bounds, because nothing tells when its transfer is done. From the day a ship would need that fuel to get on, the supplies, clocks and months of the fleet are unknown.',
        anchor: 'deployment.stops.list',
      },
      {
        title: 'Keeping stops',
        body: '[[ui:Save]] keeps the stops with the deployment. The address of the page does not carry them, so a link to the mission opens without its stops.',
        anchor: 'deployment.stops.list',
      },
    ],
    terms: ['fuel-litres', 'maintenance-supply', 'maintenance-life', 'deployment-time'],
  },
  {
    id: 'deployment.checklist',
    title: 'Checklist',
    subtitle: 'What the whole mission needs against what the ships have.',
    cards: [
      {
        title: 'Limits',
        body: 'Set how much fuel and how many supplies have to be left at the end, and how much of the planned deployment may be used.',
        anchor: 'deployment.checklist.limits',
      },
      {
        title: 'Required and actual',
        body: 'Each line shows the ship that runs out first. [[ui:Required]] is what the planned mission takes from it with the part to keep, and [[ui:Actual]] is what it has now. [[ui:Lasts (days)]] is when it reaches the limit.',
        detail: 'A line is met only when every ship meets it. One ship that cannot be told leaves it unknown. [[ui:Not limited]] means that the mission uses nothing of it up. Tanks are not shared between ships. Full tanks are a comparison and do not count in the result. With stops, a line is that of the tightest stretch between two of them. Fuel that only a tanker may have given never makes a line met.',
        anchor: 'deployment.checklist.table',
      },
    ],
    terms: ['fuel-litres', 'maintenance-supply', 'deployment-time'],
  },
  {
    id: 'deployment.timeline',
    title: 'Timeline',
    subtitle: 'How each budget runs down through the mission.',
    cards: [
      {
        title: 'Charts',
        body: 'Fuel and supplies are shares of full tanks and stores, for the whole fleet and for the ship that runs out first. The clock is the highest of the fleet. The deployment is a share of the planned months.',
        detail: 'On a route the lines end where the first ship runs out of fuel, because the fleet gets no further. A stock that is unknown has no line. The lines of supplies, clock and deployment also end where a ship first needs fuel that only a tanker may have given.',
        anchor: 'deployment.timeline.charts',
      },
      {
        title: 'Moments',
        body: 'The figures of the charts at the start, at each arrival and stop, and wherever a ship runs out or reaches a limit.',
        detail: 'Waits for the jump shock and the speed limits of nebulae count at their longest. Where they or a stop make the mission longer than its distance, the time breakdown is shown alongside the charts.',
        anchor: 'deployment.timeline.moments',
      },
    ],
    terms: ['fuel-litres', 'maintenance-supply', 'deployment-time', 'estimated-output'],
  },
  {
    id: 'deployment.ships',
    title: 'Ships',
    subtitle: 'Every ship now and at the end of the mission.',
    cards: [
      {
        title: 'Two views',
        body: '[[ui:Fuel and supplies]] lists the stocks, and [[ui:Clocks and deployment]] the maintenance clocks, failures and shore leave.',
        anchor: 'deployment.ships.view',
      },
      {
        title: 'Reading the table',
        body: 'The ship that runs out first is listed first. [[ui:As planned]] marks a day that comes after the fleet has run dry. A ship in a hangar or under tow burns nothing. [[ui:No clock]] marks a ship whose maintenance clock the game keeps at now. A ship whose class was copied from a Swarm class is exempt from maintenance: its clock runs on, and it is not tested for failures.',
        detail: 'The failure rate is the annual failure rate of the ship times its maintenance clock in years. The chance for one construction cycle is that rate over the length of the cycle, raised by a poor crew. The engineering bonus of an officer would lower it and is left out. It is unknown once the crew is past its planned deployment, because morale falls from there. The expected use of supplies follows the yearly series behind the maintenance life in the class window. [[ui:Class life (years)]] starts from a fresh clock and full stores, so it is a yardstick and not the limit of one ship.',
        anchor: 'deployment.ships.table',
      },
    ],
    terms: ['fuel-litres', 'maintenance-supply', 'maintenance-life', 'deployment-time', 'estimated-output'],
  },
  {
    id: 'deployment.carriers',
    title: 'Carriers and craft',
    subtitle: 'Which craft recover aboard during the mission, and what holds the others back.',
    cards: [
      {
        title: 'Now and planned',
        body: '[[ui:Now, from the save]] is what the save holds, with the crew and the months the class is planned for under the figures. The planned columns are the same clocks at each arrival. Craft of one class with the same figures share a row, under the carrier they are aboard.',
        detail: 'The planned clocks of a craft aboard move once a construction cycle, as they do in the game. The months since shore leave of a craft follow its carrier. The mission counts from now, and the craft stays aboard all the way.',
        anchor: 'deployment.carriers.table',
      },
      {
        title: 'Recovery aboard',
        body: '[[ui:Recovery aboard]] names the rule each clock follows. A military hangar takes four years off the maintenance clock of a military craft each year. A commercial hangar does nothing for it. A commercial craft has no maintenance clock. A craft that is exempt from maintenance keeps a clock that only grows, and nothing follows from it.',
        detail: 'Underway, months since shore leave fall by 11 per month aboard a carrier just back from its own shore leave, and by less the longer it is away; once away longer than the months planned for the craft, they fall by 1 per month (limited by the craft\'s planned deployment, so a fighter planned for days soon hits the slowest rate). At a colony that gives shore leave (whether or not planned as a stop) or in a fleet with a working recreational module, crew share sets the rate instead: 10 per month at full crew, minus 1 for a ship on its own (so a ship at a tenth of its crew gains nothing back). Over-full or damaged hangars do not change any of this.',
        anchor: 'deployment.carriers.table',
      },
      {
        title: 'Clocks at zero',
        body: '[[ui:Clocks at zero]] is the day on which the maintenance clock and the months since shore leave are both gone. It is unknown when anything it depends on is, and the mark names what is missing.',
        detail: 'The game moves these clocks once a construction cycle, so the day shown uses the shortest cycle length (noted with the table); longer cycles can make it earlier or later. A craft needing longer than the mission has no day, because where the carrier goes afterwards is not planned, and the same holds if the fleet runs dry or would need tanker fuel. A stay counts shore leave only for whole construction cycles of that length that fit inside it. After a longer stop with shore leave, carrier rest is not worked out, leaving dependent craft unknown from there on.',
        anchor: 'deployment.carriers.table',
      },
      {
        title: 'What is not judged',
        body: 'A craft with its clocks at zero is rested and maintained. Its fuel, ordnance and damage are not looked at, and neither is whether it can launch or land.',
        anchor: 'deployment.carriers.limits',
      },
    ],
    terms: ['maintenance-life', 'deployment-time', 'estimated-output'],
  },
  {
    id: 'deployment.route',
    title: 'Route legs',
    subtitle: 'The way there and back, and what it rests on.',
    cards: [
      {
        title: 'Route order',
        body: '[[ui:Fewest jumps]] or [[ui:Shortest]] decides the way. The choice is shared with [[ui:Route Finder & Distances]], and [[ui:Open in Route Finder]] plans the same places there.',
        detail: 'A fleet keeps to its own movement settings. A class follows the settings of the Route Finder. This page has no [[ui:Fastest time]] order and does not read [[ui:Stabilised jump points only]]. It uses the configured cruise speed, while the Route Finder uses the fleet\'s stored speed. With either setting on, the Route Finder can take another way, and the settings line says so.',
        anchor: 'deployment.route.order',
      },
      {
        title: 'Legs',
        body: 'Each leg lists the flight in every system it crosses. The arrival is the planned day, counted from the departure, and the fuel is what is left aboard then.',
        anchor: 'deployment.route.legs',
      },
      {
        title: 'Positions',
        body: 'The legs are flown to every body where the fleet meets it, at both ends of a wait for the jump shock. The distance on the saved positions stands beside them.',
        detail: 'Pathfinding runs on saved positions; places whose orbits cannot be projected keep their saved positions (with the reason and save age noted), as do legs after a stop of unknown length.',
        anchor: 'deployment.route.positions',
      },
    ],
    terms: ['jump-point', 'lagrange-point', 'speed'],
  },
  {
    id: 'deployment.gaps',
    title: 'What is not counted',
    subtitle: 'What a real trip adds to these figures.',
    cards: [
      {
        title: 'Gaps',
        body: 'Read these before a mission that is met by a narrow margin. Most of them make the real trip longer or dearer than the plan.',
        anchor: 'deployment.gaps.list',
      },
    ],
    terms: ['estimated-output'],
  },
])

export const DEPLOYMENT_ANCHORS = freezeContent({
  'deployment.toolbar.mission': { component: 'pages/deployment.vue', reason: 'Always shown once the Deployment Planner inputs load.' },
  'deployment.toolbar.saved': { component: 'pages/deployment.vue', reason: 'Always shown once the Deployment Planner inputs load.' },
  'deployment.start.fields': { component: 'components/planner/deployment/DeploymentStart.vue', reason: 'Shown for a class or a class plan.' },
  'deployment.stops.list': { component: 'components/planner/deployment/DeploymentStops.vue', reason: 'Shown for a route with stops.' },
  'deployment.checklist.limits': { component: 'components/planner/deployment/DeploymentChecklist.vue', reason: 'Always shown in Checklist.' },
  'deployment.checklist.table': { component: 'components/planner/deployment/DeploymentChecklist.vue', reason: 'Always shown in Checklist.' },
  'deployment.timeline.charts': { component: 'components/planner/deployment/DeploymentTimeline.vue', reason: 'Shown once the mission has a length.' },
  'deployment.timeline.moments': { component: 'components/planner/deployment/DeploymentTimeline.vue', reason: 'Shown once the mission has a length.' },
  'deployment.ships.view': { component: 'components/planner/deployment/DeploymentShips.vue', reason: 'Always shown in Ships.' },
  'deployment.ships.table': { component: 'components/planner/deployment/DeploymentShips.vue', reason: 'Always shown in Ships.' },
  'deployment.carriers.table': { component: 'components/planner/deployment/DeploymentCarriers.vue', reason: 'Shown for a fleet with carriers or carried craft.' },
  'deployment.carriers.limits': { component: 'components/planner/deployment/DeploymentCarriers.vue', reason: 'Shown for a fleet with carriers or carried craft.' },
  'deployment.route.order': { component: 'components/planner/deployment/DeploymentRoute.vue', reason: 'Shown unless the mission is a duration.' },
  'deployment.route.legs': { component: 'components/planner/deployment/DeploymentRoute.vue', reason: 'Shown once the mission has a route.' },
  'deployment.route.positions': { component: 'components/planner/deployment/DeploymentRoute.vue', reason: 'Shown once the mission has a route.' },
  'deployment.gaps.list': { component: 'components/planner/deployment/DeploymentGaps.vue', reason: 'Always shown in What is not counted.' },
})
