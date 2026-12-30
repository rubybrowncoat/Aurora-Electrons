import { admitTopics, freezeContent } from './registration'

export const ROUTES_TOPICS = admitTopics('routes', [
  {
    id: 'routes.toolbar',
    title: 'Route order, speed, and movement options',
    subtitle: 'Choose what the route is ranked by, the speed it is timed at, the movement options and the order of the stops.',
    cards: [
      {
        title: 'Path mode, speed, options, and reverse',
        body: 'Switch [[ui:Route]] between [[ui:Fewest jumps]], [[ui:Shortest]], and [[ui:Fastest time]], enter [[ui:Speed]] directly or pick a ship class, tick the [[ui:Movement settings]] under [[ui:Options]], or reverse stops.',
        detail: '[[ui:Fastest time]] ranks routes by the longest the trip can take, counting the wait for jump shock after each jump, with every body where the fleet meets it at that time. Without a fleet whose crew is known it ranks by shortest distance. The [[ui:Options]] are the checks a fleet\'s own auto-route makes: danger to avoid, military restricted systems, stabilised jump points and Lagrange jumps.',
        anchor: 'routes.toolbar.controls',
      },
    ],
    terms: ['jump-point', 'speed', 'lagrange-point'],
  },
  {
    id: 'routes.stops',
    title: 'Stops',
    subtitle: 'List the route\'s stops in order, with the option of returning to the start and a summary of each leg.',
    cards: [
      {
        title: 'Cycle switch and Add stop',
        body: 'Switch [[ui:Return to start]] to close the loop back to the first stop, or open [[ui:Add stop]] to append systems, colonies, bodies, waypoints, or fleets.',
        anchor: 'routes.stops.tools',
      },
      {
        title: 'Reordering, replacing, and leg arrival positions',
        body: 'Drag a stop by its handle, or use the buttons on its row to move it, change it, add a stop after it or remove it. The summary of the leg to the next stop is shown under each stop.',
        detail: 'A route to a system ends at the jump point it enters by, and the next leg leaves from there; a route that starts at a system starts at its centre. Bodies on circular orbits, moons, trojans and bodies on eccentric orbits within one orbit of their last update are placed where they will be when each leg arrives, and the next leg leaves from that position. The figures on the saved positions keep every body where the save has it.',
        anchor: 'routes.stops.items',
      },
    ],
    terms: ['jump-point', 'lagrange-point', 'speed', 'estimated-output'],
  },
  {
    id: 'routes.map',
    title: 'Route map',
    subtitle: 'View the planned path across known systems shaded by distance or jump count.',
    cards: [
      {
        title: 'Map legend',
        body: 'Stops are ringed and the route is drawn as a green line. Systems that can be reached are blue, lighter the farther they are. Avoided systems are amber and systems out of reach are muted.',
        detail: 'Systems are shaded by jump count when [[ui:Fewest jumps]] is active and by distance in kilometres under [[ui:Shortest]] or [[ui:Fastest time]].',
        anchor: 'routes.map.legend',
      },
      {
        title: 'Interactive system map',
        body: 'Click any system on the map to append it as the last stop of the route.',
        detail: 'A system the game left at the centre of its map is drawn beside a system it links to. The route line breaks where no explored route joins two stops.',
        anchor: 'routes.map.canvas',
      },
    ],
    terms: ['jump-point'],
  },
  {
    id: 'routes.detail',
    title: 'Route detail',
    subtitle: 'Inspect leg-by-leg jump transits, distances, flight durations, and shock waits.',
    cards: [
      {
        title: 'Leg breakdown and elapsed-time rules',
        body: 'Expand or collapse each leg to inspect step distances, Lagrange jumps, stabilised jump-point icons, flight time ranges, and wait bounds.',
        detail: 'A jump takes no time, but it leaves the fleet with jump shock, and the fleet cannot jump again until the shock has cleared. Only the part of the shock that is left when the fleet reaches the next jump point is added as a wait, with up to 12 hours more because the game tries a blocked jump again only at the next subpulse. In nebula systems, dust caps fleet speed at (thinnest armour × 2,500) / dust density. Where a jump shock wait or a nebula cap makes the time a range, each later arrival is one too: the leg is flown at both ends, so its distance can be a range as well, and a leg that cannot be worked out at either end keeps the saved positions. [[ui:Fastest time]] compares routes by the longest time.',
        anchor: 'routes.detail.table',
      },
      {
        title: 'The route as a deployment',
        body: '[[ui:Open in Deployment Planner]] takes a route that starts with a fleet to the clocks, supplies and fuel of its ships. A route with [[ui:Return to start]] on goes to its last stop and back. Any other goes to the last stop but one and ends at the last.',
        detail: 'Stops before that are left out and named beside the table. A fleet of a shipping line has no deployment, because it takes no orders from the race. The fleet sails there at its top speed until another share is set, whatever [[ui:Speed]] is here, and avoids danger and alien systems as it is set to in the game. Here it fills its tanks at every colony or tanker stop that can serve it, the last stop of a return included. There it refuels only at a stop with that order, so the fuel at the end can differ.',
        anchor: 'routes.detail.table',
      },
    ],
    terms: ['jump-point', 'lagrange-point', 'speed', 'estimated-output'],
  },
  {
    id: 'routes.fuel',
    title: 'Fuel on the route',
    subtitle: 'Follow the fuel of the first stop\'s fleet leg by leg, with the refuelling at the stops that can serve it.',
    cards: [
      {
        title: 'Fuel of each ship and the stops that serve',
        body: 'Each ship\'s litres on leaving each stop and on reaching the next, what a colony or a stationary tanker fleet among the stops gives, and why a stop cannot serve.',
        detail: 'The fleet starts at the first stop with the fuel it has aboard now; with [[ui:Return to start]] on, the closing visit at the first stop fills the ships again from what the opening visit left. A colony with a spaceport or refuelling station serves from its stock above the local reserve, at the race\'s refuelling rate for each ship. A stationary tanker fleet serves from the fuel above its class minimum and the local reserve. A fleet among the stops with no ship that can give fuel is listed as one that cannot serve. Systems, jump points and the fleet\'s own place are not refuelling stops. A tanker of the fleet with a refuel status passes fuel to the ships its status serves as the fleet sails, worked out in steps of at most an hour, and the cell of a ship says what it took or gave on the way. The hours of refuelling are shown beside the travel time and are not added to it, so the travel time stays the time in flight that the routes are compared by; Transport adds them to the time of a trip, as its trips a year count every hour of a cycle. The assumptions of the figures are listed in the mark beside the title.',
        anchor: 'routes.fuel.ledger',
      },
      {
        title: 'Fuel sites on the way',
        body: 'Where a leg runs dry, the colonies and tanker fleets in the systems it crosses that would serve the fleet and that the fuel aboard reaches, nearest first. The distances run from where the leg starts to where the site will be when the fleet gets there, or to its saved position where the row says so. [[ui:Insert]] puts the site in the stops before the end of that leg.',
        anchor: 'routes.fuel.sites',
      },
    ],
    terms: ['speed'],
  },
  {
    id: 'routes.distances',
    title: 'Distances from origin',
    subtitle: 'Browse explored-route jumps, distances, and travel times from the first stop to all known systems.',
    cards: [
      {
        title: 'System search',
        body: 'Filter the known systems table by system name.',
        anchor: 'routes.distances.search',
      },
      {
        title: 'Reachability table and quick append',
        body: 'Sort systems by [[ui:Jumps]], [[ui:Distance]], or [[ui:Status]] and click any row to append that system as the next stop.',
        detail: 'Routes to a system finish at the entry jump point and routes from a system begin at system centre using only explored jump points and active movement options.',
        anchor: 'routes.distances.table',
      },
    ],
    terms: ['jump-point', 'speed', 'estimated-output'],
  },
])

export const ROUTES_ANCHORS = freezeContent({
  'routes.toolbar.controls': { component: 'pages/routes.vue', reason: 'Always shown once route inputs load.' },
  'routes.stops.tools': { component: 'components/routes/StopList.vue', reason: 'Always shown once route inputs load.' },
  'routes.stops.items': { component: 'components/routes/StopList.vue', reason: 'Shown once the route has at least one stop.' },
  'routes.map.legend': { component: 'pages/routes.vue', reason: 'Always shown once route inputs load.' },
  'routes.map.canvas': { component: 'pages/routes.vue', reason: 'Always shown once route inputs load.' },
  'routes.detail.table': { component: 'pages/routes.vue', reason: 'Shown once a route has at least one leg.' },
  'routes.fuel.ledger': { component: 'components/routes/RouteFuel.vue', reason: 'Shown when the first stop is a fleet whose ships are read.' },
  'routes.fuel.sites': { component: 'components/routes/RouteFuel.vue', reason: 'Shown when a leg runs dry and a fuel site can serve it.' },
  'routes.distances.search': { component: 'pages/routes.vue', reason: 'Always shown once route inputs load.' },
  'routes.distances.table': { component: 'pages/routes.vue', reason: 'Always shown once route inputs load.' },
})
