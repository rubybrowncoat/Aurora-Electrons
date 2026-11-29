import { admitTopics, freezeContent } from './registration'

export const LAGRANGE_TOPICS = admitTopics('lagrange', [
  {
    id: 'lagrange.map',
    title: 'Lagrange map',
    subtitle: 'Locate systems by stable Lagrange point count and filter the tables below.',
    cards: [
      {
        title: 'Map coordinates, zoom gestures, and system click',
        body: 'Systems are drawn where the game\'s galactic map has them. A system the game left at the centre of its map is drawn beside a system it links to, and one with no position is left out. The wheel zooms and dragging pans. Clicking a system limits [[ui:Planets and moons]] and [[ui:Jump point infrastructure]] to it, clears the [[ui:Search]] and scrolls to [[ui:Planets and moons]].',
        detail: 'Filtering keeps the current view switch in [[ui:Planets and moons]], so a system with only stable points appears empty under [[ui:To stabilise]] until switched to [[ui:Stable]] or [[ui:All]].',
        anchor: 'lagrange.map.canvas',
      },
      {
        title: 'Map legend and display scale',
        body: 'A dot\'s colour and size change with the number of stable Lagrange points in its system; the scale is a display choice, not a game rule. A ring marks a system with colonies.',
        anchor: 'lagrange.map.legend',
      },
    ],
    terms: ['lagrange-point', 'stabilisation', 'jump-point', 'estimated-output'],
  },
  {
    id: 'lagrange.bodies',
    title: 'Planets and moons',
    subtitle: 'Filter candidate or stabilised bodies and compare estimated stabilisation durations.',
    cards: [
      {
        title: 'View switch, colony filter, and search',
        body: 'Switch between [[ui:To stabilise]], [[ui:Stable]], and [[ui:All]], filter to [[ui:Systems with colonies]], or narrow by [[ui:Search]].',
        detail: 'Planets and moons of 0.25 Earth masses or more with no point yet appear in [[ui:To stabilise]]; [[ui:Stable]] and [[ui:All]] also include lighter bodies that already hold a point. The [[ui:Stable Lagrange points]] tile counts bodies holding at least one point rather than total distinct points.',
        anchor: 'lagrange.bodies.controls',
      },
      {
        title: 'Stabilisation time formula and table links',
        body: 'Stabilisation time is 60 ÷ √(Earth masses) in 30-day months, scaled by (2 − captain Production bonus) and (class crew ÷ crew aboard) using the fastest usable ship. Rows link to [[ui:Colonization Planner]] and [[ui:Galaxy Map]]; a swap icon marks systems with two or more stable points where ships can jump in-system.',
        detail: 'Times are for the race\'s quickest ship that has an undamaged module, a crew aboard and a Production bonus below 2; more ships in the same fleet do not shorten the time. How the bonus scales the time is an estimate that has not been checked against a finished stabilisation. Stable points are read from the save as they are; the page does not work out where the game generates them.',
        anchor: 'lagrange.bodies.table',
      },
    ],
    terms: ['lagrange-point', 'stabilisation', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'lagrange.ships',
    title: 'Stabilisation ships',
    subtitle: 'See the ships with a stabilisation module, their captains, their time multipliers and what their fleets are doing.',
    cards: [
      {
        title: 'Ships table and what each fleet is doing',
        body: 'Compare captain Production bonuses, crew ratios, time multipliers, and current Lagrange or jump point work; click a fleet link to open [[ui:Route Finder & Distances]].',
        detail: 'Where the save does not say which of a fleet\'s orders comes first, [[ui:Doing]] lists every order that could be first. A jump point stabilisation order shows no time left, because the unit of its stored time is not known; [[ui:Jump point infrastructure]] says more. The panel is hidden when the race has no ship with a stabilisation module, or when the save lacks what the table needs.',
        anchor: 'lagrange.ships.table',
      },
    ],
    terms: ['lagrange-point', 'stabilisation', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'lagrange.infrastructure',
    title: 'Jump point infrastructure',
    subtitle: 'Review jump gates, stabilisation orders, minefields, buoys, and detected contacts.',
    cards: [
      {
        title: 'Gates, salvos, and detection limits',
        body: 'For each charted jump point the table shows whether it is a gate, the race\'s own stabilisation orders, the minefields within 1 km of it on each axis, whether a buoy covers it and the contacts detected there. The link beside a point opens it on the [[ui:Galaxy Map]].',
        detail: '[[ui:Minefields]] counts the race\'s own stationary missile salvos at the point, each salvo once whatever missiles it holds: a salvo of a two-stage design counts as a mine. [[ui:Buoy]] says Buoy when a salvo of a missile type with speed 0 is in the system within 1,000 km of the point on each axis, and None when no salvo is; no sensor is needed, and it reads Unknown while a salvo has no position or no saved missile type. Salvos of other races are counted under [[ui:Detected (other races)]]. The save has no flag for a probe, so [[ui:Probes]] gives no count. A stabilisation order shows no time left, because the unit of its stored time is not known. Earlier contacts are detections last updated before the current game time.',
        anchor: 'lagrange.infrastructure.table',
      },
    ],
    terms: ['jump-point', 'stabilisation', 'estimated-output'],
  },
  {
    id: 'lagrange.buoys',
    title: 'Buoys in other races\' territory',
    subtitle: 'List the race\'s buoys in systems another race controls with the stance toward each controlling race; whether that race fires on them is not in the save.',
    cards: [
      {
        title: 'Stance',
        body: 'Each row is one of the race\'s buoys in a system another race controls, under the race\'s own name for that race. [[ui:Stance]] is the race\'s own recorded stance toward the controlling race, Unknown where it has no record. Whether that race fires on a buoy is not in the race\'s save, so no row carries a verdict. [[ui:Presence]] is the salvos\' share of territorial presence, with a floor of 1,000 t that applies to any positive total.',
        detail: 'The controlling race fires on a buoy when it regards the race as neutral, values the system at Medium or higher and has a hostile contact there at that moment; it treats the buoy as an enemy\'s when it regards the race as hostile, and Allied or Friendly races do not fire. The same race counts the salvos as presence that costs the race standing, in a system it values at Medium or higher, unless it is allied with the race or friendly in a system valued below High, or the relationship is fixed; a colony of the race in the system can also exempt it. What that race thinks of the race and how it values the system are its own and not in the race\'s save, so the outcome is not known from here and no row carries a verdict. Treaties are not read.',
        anchor: 'lagrange.buoys.table',
      },
    ],
    terms: ['jump-point', 'estimated-output'],
  },
  {
    id: 'lagrange.aether',
    title: 'Aether Gate monitoring',
    subtitle: 'See which known systems a monitoring station covers, what a station costs and how far the two ruin-only techs are.',
    cards: [
      {
        title: 'Coverage by system',
        body: 'A station covers only the system it stands in. Each known system is covered, uncovered (a colony and no station) or without a colony; uncovered systems come first, those with the most colonies first, as the places a station would help most. [[ui:Gates seen]] counts the gates of a covered system.',
        detail: 'A system is covered when the stations of the race\'s colonies there add up to 1 or more. Gates of uncovered systems are not seen, so their count reads Unknown. The cost is the installation\'s own row.',
        anchor: 'lagrange.aether.table',
      },
      {
        title: 'Aether Gate Detection and Prevention',
        body: 'The two techs come from ruins only. Detection is needed to build the station; Prevention stops new gates in a system where a colony is covered. Each reads researched, partial with the research points put in, or none.',
        detail: 'Points already put in sit in a paused project or an active one; the points still required fall as research proceeds.',
        anchor: 'lagrange.aether.techs',
      },
    ],
    terms: ['jump-point', 'estimated-output'],
  },
])

export const LAGRANGE_ANCHORS = freezeContent({
  'lagrange.map.legend': { component: 'pages/lagrange.vue', reason: 'Always shown in the Lagrange map card head.' },
  'lagrange.map.canvas': { component: 'pages/lagrange.vue', reason: 'Always shown once Lagrange inputs load.' },
  'lagrange.bodies.controls': { component: 'pages/lagrange.vue', reason: 'Always shown once Lagrange inputs load.' },
  'lagrange.bodies.table': { component: 'pages/lagrange.vue', reason: 'Always shown once Lagrange inputs load.' },
  'lagrange.ships.table': { component: 'pages/lagrange.vue', reason: 'Shown when ships with jump point stabilisation modules are known and confirmed.' },
  'lagrange.infrastructure.table': { component: 'pages/lagrange.vue', reason: 'Shown when the race has charted at least one jump point.' },
  'lagrange.buoys.table': { component: 'pages/lagrange.vue', reason: 'Shown when the race has a buoy in a system another race controls.' },
  'lagrange.aether.table': { component: 'pages/lagrange.vue', reason: 'Shown whenever the race knows any system.' },
  'lagrange.aether.techs': { component: 'pages/lagrange.vue', reason: 'Shown when the save lists the Aether Gate techs.' },
})
