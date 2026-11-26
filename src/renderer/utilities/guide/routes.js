import { admitTopics, freezeContent } from './registration'

export const ROUTES_TOPICS = admitTopics('routes', [
  {
    id: 'routes.toolbar',
    title: 'Route order, speed, and movement options',
    subtitle: 'Set path objective, travel speed or class benchmark, movement restrictions, and stop order.',
    cards: [
      {
        title: 'Path mode, speed, options, and reverse',
        body: 'Switch Route between Fewest jumps, Shortest, and Fastest time, enter Speed directly or pick a ship class, toggle civilian or gate/Lagrange rules under Options, or reverse stops.',
        detail: 'Fastest time ranks paths by upper-bound elapsed time including crew jump-shock waits on saved positions, falling back to shortest distance when no fleet crew provides shock data. Options match fleet auto-route checks for avoided danger, military-restricted systems, stabilised gates, and Lagrange jumps.',
        anchor: 'routes.toolbar.controls',
      },
    ],
    terms: ['jump-point', 'speed', 'lagrange-point'],
  },
  {
    id: 'routes.stops',
    title: 'Stops',
    subtitle: 'Build an ordered stop list, toggle cycle return, and read leg summaries.',
    cards: [
      {
        title: 'Cycle switch and Add stop',
        body: 'Switch Return to start to close the loop back to the first stop, or open Add stop to append systems, colonies, bodies, waypoints, or fleets.',
        anchor: 'routes.stops.tools',
      },
      {
        title: 'Reordering, replacing, and leg arrival positions',
        body: 'Drag stops by their handles or use row buttons to move, replace, append after, or remove stops while reading per-leg jump and time totals underneath.',
        detail: 'Systems arrive at the entry jump point and depart from it (starting from system centre when a system is first). Circular bodies, moons, trojans, and eccentric orbits within one orbit of their last update advance to each leg arrival time so the next leg departs from that updated position, while saved-position times hold every body still.',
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
        body: 'Match ring markers for stops, green lines for planned route legs, blue shading for reachability, amber for avoided systems, and muted nodes for unreachable systems.',
        detail: 'Systems are shaded by jump count when Fewest jumps is active and by distance in kilometres under Shortest or Fastest time.',
        anchor: 'routes.map.legend',
      },
      {
        title: 'Interactive system map',
        body: 'Click any system node on the galactic map to append it as the last stop of the route.',
        detail: 'Systems left at the map origin appear beside a linked neighbour system, and legs lacking an explored route draw as a straight bridge line.',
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
        detail: 'Transits themselves take zero seconds, while each fleet jump draws a crew shock delay waited out only for the portion not spent during subsequent flight and stops up to 12 hours of subpulse retry margin. Nebula dust caps speed using thinnest fleet armour times 2,500 over system density at fleet passes. Elapsed times evaluate on saved body positions because wait ranges yield no single arrival instant.',
        anchor: 'routes.detail.table',
      },
    ],
    terms: ['jump-point', 'lagrange-point', 'speed', 'estimated-output'],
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
        body: 'Sort systems by jumps, distance, travel time, or status and click any row to append that system as the next stop.',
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
  'routes.distances.search': { component: 'pages/routes.vue', reason: 'Always shown once route inputs load.' },
  'routes.distances.table': { component: 'pages/routes.vue', reason: 'Always shown once route inputs load.' },
})
