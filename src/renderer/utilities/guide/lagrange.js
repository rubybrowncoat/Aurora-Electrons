import { admitTopics, freezeContent } from './registration'

export const LAGRANGE_TOPICS = admitTopics('lagrange', [
  {
    id: 'lagrange.map',
    title: 'Lagrange map',
    subtitle: 'Locate systems by stable Lagrange point count and filter the tables below.',
    cards: [
      {
        title: 'Map coordinates, zoom gestures, and system click',
        body: 'Systems start at galactic map positions, with systems left at map origin placed beside a linked neighbour and unpositioned systems omitted. Wheel zooms, dragging pans, and clicking a system filters Planets and moons and Jump point infrastructure, clears search, and scrolls to Planets and moons.',
        detail: 'Filtering keeps the current view switch in Planets and moons, so a system with only stable points appears empty under To stabilise until switched to Stable or All.',
        anchor: 'lagrange.map.canvas',
      },
      {
        title: 'Map legend and display scale',
        body: 'Dot colour and size step with how many stable Lagrange points the system holds on a display scale, and ring borders mark systems with race colonies.',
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
        body: 'Switch between To stabilise, Stable, and All, filter to Systems with colonies, narrow by Search, or dismiss an active system filter chip.',
        detail: 'Planets and moons of 0.25 Earth masses or more with no point yet appear in To stabilise; Stable and All also include lighter bodies that already hold a point. The top tile counts bodies holding at least one point rather than total distinct points.',
        anchor: 'lagrange.bodies.controls',
      },
      {
        title: 'Stabilisation time formula and table links',
        body: 'Time takes 60 divided by square root of Earth masses in 30-day months, scaled by 2 minus the quickest usable ship captain Production bonus and class crew divided by crew aboard; rows link to Colonization Planner and Galaxy Map, and swap icons mark systems with two or more points.',
        detail: 'Times model the race single quickest ship with an undamaged module, crew aboard, and Production bonus below 2, rather than multi-ship fleets which do not stack. Bonus scaling is an estimate not verified against a completed stabilisation. Saves store existing points rather than computing world-generation rules.',
        anchor: 'lagrange.bodies.table',
      },
    ],
    terms: ['lagrange-point', 'stabilisation', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'lagrange.ships',
    title: 'Stabilisation ships',
    subtitle: 'Review active stabilisation-capable ships, captains, multipliers, and fleet activity.',
    cards: [
      {
        title: 'Ships table and fleet activity resolution',
        body: 'Compare captain Production bonuses, crew ratios, time multipliers, and current Lagrange or jump point work; click a fleet link to open Route Finder.',
        detail: 'Where queued order indices are absent or tied, Doing lists every candidate starting order deterministically. Jump point stabilisation orders omit remaining time because order durations lack a known time unit, detailed in Jump point infrastructure. This panel hides when no ships exist or when required lookup data is withheld.',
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
        body: 'Check charted jump point gates, active race stabilisation orders, nearby minefields and buoys within 1 km per axis, and contacts detected at the point; click a link to inspect the point on the map.',
        detail: 'Minefields and buoys count the race own stationary missile salvos near the point, treating two-stage missile designs as mines and leaving alien salvos under Detected contacts; probes lack a distinct save flag so no probe count is shown. Stabilisation orders omit remaining time because order time lacks a known unit. Earlier contacts mark detections last updated before the current game time.',
        anchor: 'lagrange.infrastructure.table',
      },
    ],
    terms: ['jump-point', 'stabilisation', 'estimated-output'],
  },
])

export const LAGRANGE_ANCHORS = freezeContent({
  'lagrange.map.legend': { component: 'pages/lagrange.vue', reason: 'Always shown in the Lagrange map card head.' },
  'lagrange.map.canvas': { component: 'pages/lagrange.vue', reason: 'Always shown once Lagrange inputs load.' },
  'lagrange.bodies.controls': { component: 'pages/lagrange.vue', reason: 'Always shown once Lagrange inputs load.' },
  'lagrange.bodies.table': { component: 'pages/lagrange.vue', reason: 'Always shown once Lagrange inputs load.' },
  'lagrange.ships.table': { component: 'pages/lagrange.vue', reason: 'Shown when ships with jump point stabilisation modules are known and confirmed.' },
  'lagrange.infrastructure.table': { component: 'pages/lagrange.vue', reason: 'Shown when the race has charted at least one jump point.' },
})
