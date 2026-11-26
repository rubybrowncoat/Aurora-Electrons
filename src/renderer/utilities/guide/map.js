import { admitTopics, freezeContent } from './registration'

export const MAP_TOPICS = admitTopics('map', [
  {
    id: 'map.toolbar',
    title: 'Map layers, layout, and actions',
    subtitle: 'Find systems, switch colours and borders, arrange positions, tag bodies, or save map coordinates.',
    cards: [
      {
        title: 'Find, Colour by, Borders, and Tag',
        body: 'Find centres on a known system, Colour by shades systems by survey progress, colonies, habitability, stars, sectors, alien control, clusters, distance, or discovery era, Borders outlines regions or networks, and Tag marks bodies.',
        detail: 'Discovery era shows the year slider when systems were discovered after game start. Tag highlights systems holding a tagged planet, moon, asteroid, or comet; ruins and ancient constructs also require a completed body survey.',
        anchor: 'map.toolbar.layers',
      },
      {
        title: 'Arrange, Free layout, Revert, Recovery, and Save positions',
        body: 'Rebuild or tidy positions with Arrange, drag or scramble nodes with Free layout, restore saved game coordinates with Revert, open the Recovery ledger, or write adjusted coordinates back to the save.',
        detail: 'Pin in place locks individual systems before arranging. Clustering keeps multi-selected systems together when arranging, and Save positions is the only action that modifies the save file.',
        anchor: 'map.toolbar.actions',
      },
    ],
    terms: ['jump-point', 'sector', 'survey-progress', 'body-tag', 'estimated-output'],
  },
  {
    id: 'map.galaxy',
    title: 'Galaxy map',
    subtitle: 'Inspect known systems, jump links, markers, and selected system details.',
    cards: [
      {
        title: 'Map legend and era filter',
        body: 'Read active layer shades, colony rings, and link types from the legend; bracketed counts count systems for most entries, links for stabilised endpoints, jumps or distance on Far, and years on Found first or last.',
        detail: 'System marker size blends colony count and stored population, falling back to colony count alone when population is missing. Discovery era adds the year slider when systems were found after the start year.',
        anchor: 'map.galaxy.legend',
      },
      {
        title: 'Galactic canvas and view controls',
        body: 'Systems start at their saved galactic map positions until Arrange, Free layout, or dragging moves them locally; Shift-click or Shift-drag selects multiple systems, right-click opens quick actions, and Shift-wheel zooms faster.',
        detail: 'Quick actions jump to Minerals, Colonization Planner, Pin, or System view. Centre, Fit, Lock, and Export as PNG adjust or save the viewport image, while Revert discards unsaved moves.',
        anchor: 'map.galaxy.canvas',
      },
      {
        title: 'System and multi-select side panel',
        body: 'Review survey shares, colonies, stars, ruins, wrecks, formations, and links for the selected system, or use Pin in place and Make a cluster separately when multiple systems are selected.',
        detail: 'A system joins at most one cluster at a time, and clusters drop when reduced to a single member. Remote ground formations count units stationed at no colony of the race, and body tags stay tied to one specific body id.',
        anchor: 'map.galaxy.side',
      },
      {
        title: 'Show markers and name hierarchy',
        body: 'Open Show on the map to add indicators for habitable worlds, ruins, constructs, rifts, wrecks, ships, shipyards, waypoints, remote formations, contacts, flags, tagged bodies, danger, or discovery dates.',
        detail: 'Dim systems with none fades unmarked systems to highlight tracked features, and Hierarchy switches system label emphasis between Restrained and Emphasised.',
        anchor: 'map.galaxy.tracker',
      },
    ],
    terms: ['jump-point', 'sector', 'colony-cost', 'deposit', 'body-tag', 'estimated-output'],
  },
  {
    id: 'map.system-view',
    title: 'System view',
    subtitle: 'Inspect a single system starfield, planetary orbits, and charted jump points.',
    cards: [
      {
        title: 'Orbits, jump markers, and navigation',
        body: 'Wheel zoom and drag pan the system map, left-click snaps to a body or marker, and right-click on a named explored jump point switches directly to the destination system.',
        detail: 'Orange markers are explored jump points, red markers are unexplored jump points, and a square outline indicates a stabilised jump gate. The Hierarchy setting from the galaxy map controls orbit line weight and label scale.',
        anchor: 'map.system-view.canvas',
      },
    ],
    terms: ['jump-point', 'estimated-output'],
  },
  {
    id: 'map.recovery',
    title: 'Recovery ledger',
    subtitle: 'Track local review statuses for life pods and wrecks across known systems.',
    cards: [
      {
        title: 'Observation toggle and filters',
        body: 'Filter pods and wrecks by kind, ownership, or kept status, or enable Observe life pods and wrecks to record which captures first saw each object at its present anchor and details.',
        detail: 'Statuses and observation records are stored locally in the app branch record and issue no orders to the save. Observed since marks the earliest capture in the current branch span; a branch fork begins a new span.',
        anchor: 'map.recovery.controls',
      },
      {
        title: 'Ledger status tracking and object identity',
        body: 'Assign Pending, Acknowledged, or Personal status per row; items missing from later saves remain listed as no longer observed with their kept status intact.',
        detail: 'Wreck cargo contents and pod life-support durations are not read, partial wrecks after incomplete collection remain listed, and pods with only officers aboard read as no crew with officer count. Objects anchored to a body or Lagrange point track by anchor.',
        anchor: 'map.recovery.table',
      },
    ],
    terms: ['jump-point', 'estimated-output'],
  },
])

export const MAP_ANCHORS = freezeContent({
  'map.toolbar.layers': { component: 'pages/map.vue', reason: 'Always shown once map data loads.' },
  'map.toolbar.actions': { component: 'pages/map.vue', reason: 'Always shown once map data loads.' },
  'map.galaxy.legend': { component: 'pages/map.vue', reason: 'Always shown in the Galaxy map card head.' },
  'map.galaxy.canvas': { component: 'pages/map.vue', reason: 'Always shown once map data loads.' },
  'map.galaxy.side': { component: 'pages/map.vue', reason: 'Shown when one or more systems, or a jump point, are selected on the map.' },
  'map.galaxy.tracker': { component: 'pages/map.vue', reason: 'Always shown in the Galaxy map footer controls.' },
  'map.system-view.canvas': { component: 'pages/map.vue', reason: 'Shown while the System view dialog is open.' },
  'map.recovery.controls': { component: 'components/map/RecoveryLedger.vue', reason: 'Shown while the Recovery ledger dialog is open and scenario records are ready.' },
  'map.recovery.table': { component: 'components/map/RecoveryLedger.vue', reason: 'Shown while the Recovery ledger dialog is open and scenario records are ready.' },
})
