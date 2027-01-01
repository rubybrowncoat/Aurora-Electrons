import { admitTopics, freezeContent } from './registration'

export const MAP_TOPICS = admitTopics('map', [
  {
    id: 'map.toolbar',
    title: 'Map layers, layout, and actions',
    subtitle: 'Find systems, switch colours and borders, arrange positions, filter by body tag, or save map coordinates.',
    cards: [
      {
        title: 'Find, Colour by, Borders, and Tag',
        body: 'The map can be centred on a known system with [[ui:Find]], which Ctrl-F focuses and which matches part of a name in any case. [[ui:Colour by]] shades the systems by survey progress, [[ui:Colonies]], [[ui:Habitability]], [[ui:Star type]], [[ui:Sectors]], [[ui:Alien control]], [[ui:Clusters]], distance or [[ui:Discovery era]], and [[ui:Borders]] outlines groups such as [[ui:Sectors]] and [[ui:Stabilised networks]]. [[ui:Tag]] picks out the systems that hold a body with the chosen tag.',
        detail: '[[ui:Discovery era]] shows the year slider when systems were discovered after game start. [[ui:Tag]] highlights systems holding a tagged planet, moon, asteroid, or comet; ruins and ancient constructs also require a completed body survey.',
        anchor: 'map.toolbar.layers',
      },
      {
        title: 'Arrange, Free layout, Revert, Recovery, and Save positions',
        state: (s) => {
          if (s.positionsAsSqlFile) return { body: '[[ui:Rebuild]] or [[ui:Tidy]] positions with [[ui:Arrange]], apply [[ui:Forces]] or [[ui:Scramble]] from [[ui:Free layout]], restore saved game coordinates with [[ui:Revert]], open the [[ui:Recovery ledger]], or save adjusted coordinates as an SQL file with [[ui:Save positions]] and [[ui:Save file]].', detail: '[[ui:Pin in place]] locks individual systems before arranging. Clustering keeps multi-selected systems together when arranging. Aurora Electrons does not change the save, and the moved systems keep their places on the map until the file is applied. To apply the file:[[br]]1. Close Aurora and back up AuroraDB.db.[[br]]2. Open AuroraDB.db in [[link:https://sqlitebrowser.org/|DB Browser for SQLite]] (free, for Windows, macOS and Linux) with Open Database.[[br]]3. On the Execute SQL tab, open the file with Open SQL file(s) and run it with Execute all/selected SQL (Ctrl+Return).[[br]]4. Select Write Changes (Ctrl+S).[[br]]5. Start Aurora and load the game.[[br]]From a command line, sqlite3 -bail AuroraDB.db ".read map-positions.sql" does the same.' }
          return { body: '[[ui:Rebuild]] or [[ui:Tidy]] positions with [[ui:Arrange]], apply [[ui:Forces]] or [[ui:Scramble]] from [[ui:Free layout]], restore saved game coordinates with [[ui:Revert]], open the [[ui:Recovery ledger]], or write adjusted coordinates back to the save.', detail: '[[ui:Pin in place]] locks individual systems before arranging. Clustering keeps multi-selected systems together when arranging, and [[ui:Save positions]] is the only action that modifies the save file.' }
        },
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
        body: 'Read active layer shades, colony rings, and link types from the legend; a number in brackets counts systems for most entries, links for stabilised endpoints, jumps or distance on [[ui:Far]], and years on [[ui:Found first]] or [[ui:Found last]].',
        detail: 'System marker size blends colony count and stored population, falling back to colony count alone when population is missing. [[ui:Discovery era]] adds the year slider when systems were found after the start year.',
        anchor: 'map.galaxy.legend',
      },
      {
        title: 'The map and its view controls',
        body: 'Systems start at their saved galactic map positions until [[ui:Arrange]], [[ui:Free layout]], or dragging moves them locally; Shift-click or Shift-drag selects multiple systems, right-click opens quick actions, and Shift-wheel zooms faster.',
        detail: 'The quick actions open [[ui:Minerals]] or [[ui:Colonization Planner]] for the selection, pin or unpin it, or open [[ui:System view]] for a single system. The buttons at the top right of the map centre on the capital or selected system, [[ui:Fit the map]], lock dragging, or [[ui:Export as PNG]]; [[ui:Revert]] discards unsaved moves.',
        anchor: 'map.galaxy.canvas',
      },
      {
        title: 'System and multi-select side panel',
        body: 'Review survey shares, colonies, stars, ruins, wrecks, formations, and links for the selected system, or use [[ui:Pin in place]] and [[ui:Make a cluster]] when multiple systems are selected.',
        detail: 'The installation count at each surveyed ruin stays hidden until the race identifies its builders. A system belongs to one cluster at a time, and a cluster left with one system ends. Remote ground formations are those stationed at no colony of the race, and a body tag stays with its body.',
        anchor: 'map.galaxy.side',
      },
      {
        title: 'Construct surveys and settlement',
        body: 'Select a system to inspect [[ui:Ancient constructs]] on surveyed bodies. Xenoarchaeology formations at a colony can activate a dormant construct by completing a survey. Activation requires no minimum population and reveals the research field and local bonus.',
        detail: 'Matching local projects can benefit even before activation. The racial bonus requires an active construct and at least 1 million people at a single colony. Each qualifying colony adds a tenth of the local increase to the field. The estimated population includes eligible Ark occupants. The gap measures the shortfall at each colony, not survey progress.',
        anchor: 'map.galaxy.side',
      },
      {
        title: 'Show markers and name hierarchy',
        body: 'Open the markers menu (binoculars icon) to add indicators for [[ui:Habitable worlds]], [[ui:Ruins]], [[ui:Ancient constructs]], [[ui:Aether rifts]], [[ui:Wrecks]], [[ui:Ships]], [[ui:Shipyards]], [[ui:Waypoints]], [[ui:Remote ground formations]], [[ui:Alien contacts now]], [[ui:System flags]], [[ui:Tagged bodies]], [[ui:Danger and protection]], or [[ui:Discovery date]].',
        detail: '[[ui:Dim systems with none of these]] fades systems without a chosen marker. Under [[ui:Hierarchy]], [[ui:Restrained]] softens links, grid dots and unmarked names. [[ui:Emphasised]] restores full contrast. Under [[ui:Map background]], choose [[ui:Horsehead and Flame Nebula]] to replace the dots and border shading with a faint photograph. Clear it to restore the solid background. The map stays solid if the preset or hierarchy leaves too little contrast. [[ui:Export as PNG]] fits the same background to the whole map.',
        anchor: 'map.galaxy.tracker',
      },
    ],
    terms: ['jump-point', 'sector', 'colony-cost', 'deposit', 'body-tag', 'estimated-output'],
  },
  {
    id: 'map.system-view',
    title: 'System view',
    subtitle: 'Inspect one system: its stars, the orbits of its planets and its charted jump points.',
    cards: [
      {
        title: 'Orbits, jump markers, and navigation',
        body: 'The wheel zooms the system map and a drag pans it. A left-click centres the view on a body or marker, and a right-click on an explored jump point opens the system it leads to.',
        detail: 'Explored and unexplored jump points are drawn in two colours, orange and red in most appearances, and a square outline marks a stabilised jump point. The [[ui:Hierarchy]] setting from the galaxy map controls orbit line weight and label scale.',
        anchor: 'map.system-view.canvas',
      },
    ],
    terms: ['jump-point', 'estimated-output'],
  },
  {
    id: 'map.recovery',
    title: 'Recovery ledger',
    subtitle: 'Keep a status for each life pod and wreck in the known systems.',
    cards: [
      {
        title: 'Observation toggle and filters',
        body: 'The list can be filtered by kind, by owner and by status. With [[ui:Observe life pods and wrecks]] on, the pods and wrecks are recorded at each capture, so a row can say since when it has been seen where it is and as it is.',
        detail: 'Statuses and observation records are stored locally on the active branch without modifying the save. Observed since marks the earliest capture in the current branch span; a branch fork begins a new span.',
        anchor: 'map.recovery.controls',
      },
      {
        title: 'Ledger status tracking and object identity',
        body: 'Assign [[ui:Pending]], [[ui:Acknowledged]], or [[ui:Personal recovery]] status per row; items missing from later saves remain listed as no longer observed with their kept status intact.',
        detail: 'What a wreck holds and how long a pod\'s life support lasts are not read. A wreck that a salvage left partly emptied stays listed, and a pod with only officers aboard is shown as no crew, with its number of officers. A pod or wreck tied to a body or a Lagrange point is identified by that point, not by where it is now.',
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
