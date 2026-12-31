import { admitTopics, freezeContent } from './registration'

export const HISTORY_TOPICS = admitTopics('history', [
  {
    id: 'history.toolbar',
    title: 'History span, view mode, export, and clear',
    subtitle: 'Set the time window, switch between charts and table views, download complete CSVs, or clear history.',
    cards: [
      {
        title: 'Span, charts or table toggle, full CSV, and Clear',
        body: 'Pick [[ui:10 y]], [[ui:20 y]], [[ui:50 y]] or [[ui:All]] to set how far back the tiles, the charts and the table reach, and use the two buttons beside them to switch between the charts and the table. [[ui:CSV]] exports every retained snapshot of every series, and [[ui:Clear]] opens a dialog that removes snapshots.',
        detail: 'Unlike per-chart [[ui:Shown CSV]] buttons, toolbar [[ui:CSV]] exports all retained snapshots and series regardless of active span filters or view.',
        anchor: 'history.toolbar.controls',
      },
    ],
    terms: ['snapshot', 'estimated-output'],
  },
  {
    id: 'history.campaign',
    title: 'Campaign and branches',
    subtitle: 'Identify which campaign and timeline branch the save belongs to and resolve ambiguous records.',
    cards: [
      {
        title: 'Branch selection and older history attachment',
        body: 'Pick the branch to show; a rewound save starts a branch of its own. History kept from before campaigns were recorded, and a save that may or may not belong to a recorded campaign, can be merged into the branch or kept as a new branch.',
        detail: 'After a fork each branch keeps its own snapshots and nothing merges them, so one branch never overwrites the dates of another.',
        anchor: 'history.campaign.branches',
      },
    ],
    terms: ['snapshot', 'estimated-output'],
  },
  {
    id: 'history.rivals',
    title: 'Rivals',
    subtitle: 'Compare recorded metrics across every recorded race in the game when spy mode is enabled.',
    cards: [
      {
        title: 'Measure switcher and spy-mode exports',
        body: 'The panel appears when spy mode is on and two or more races are recorded. The chart can be switched between [[ui:Population]], [[ui:Colonies]], [[ui:Fleet tonnage]], [[ui:Military tonnage]], [[ui:Research]], [[ui:Known systems]] and [[ui:Treasury]], and exported with [[ui:Shown CSV]] or [[ui:PNG]].',
        detail: 'Rival curves include every recorded race snapshot within the chosen span rather than in-game intelligence estimates.',
        anchor: 'history.rivals.controls',
      },
    ],
    terms: ['snapshot', 'wealth', 'ton', 'research-points', 'estimated-output'],
  },
  {
    id: 'history.charts',
    title: 'History series chart',
    subtitle: 'Read each recorded series over time, with a comparison of minerals against their first snapshot, a choice of installation types and an export for each chart.',
    cards: [
      {
        title: 'Mineral stockpile scale and Reset range',
        body: 'Switch the [[ui:Mineral stockpiles]] chart between [[ui:Stock (t)]] and [[ui:Change (%)]] from the first snapshot in the window, or click [[ui:Reset range]] to restore the full page span while keeping selected minerals and scale.',
        detail: 'The chips of the [[ui:Installations]] chart pick the installation types it draws. [[ui:Annual income]] is a stored value, and whether it counts income or net is not verified. [[ui:Commercial]] tonnage leaves out the ships of shipping lines.',
        anchor: 'history.charts.compare',
      },
      {
        title: 'Series picker toggles',
        body: 'Click a chip above the chart to show or hide that mineral or installation.',
        anchor: 'history.charts.picker',
      },
      {
        title: 'Shown CSV and PNG exports',
        body: 'Use [[ui:Shown CSV]] or [[ui:PNG]] to export only what this chart shows now: its series, its span and its milestones, with their units and the sampling notes.',
        anchor: 'history.charts.export',
      },
    ],
    terms: ['snapshot', 'wealth', 'ton', 'research-points', 'fuel-litres', 'maintenance-supply', 'estimated-output'],
  },
  {
    id: 'history.table',
    title: 'Snapshot table',
    subtitle: 'Inspect every recorded empire snapshot in sortable rows and export the window to CSV.',
    cards: [
      {
        title: 'Chronological rows and full-window CSV',
        body: 'The snapshots can be sorted by [[ui:Date]], [[ui:Population (M)]], [[ui:Colonies]], [[ui:Treasury]], [[ui:Military (t)]], [[ui:Commercial (t)]], [[ui:Research (RP)]] or [[ui:Systems]], and exported with [[ui:Shown CSV]].',
        detail: '[[ui:Shown CSV]] exports every snapshot in the chosen window oldest first regardless of current table sorting or pagination.',
        anchor: 'history.table.grid',
      },
    ],
    terms: ['snapshot', 'wealth', 'ton', 'research-points', 'estimated-output'],
  },
  {
    id: 'history.milestones',
    title: 'Milestones',
    subtitle: 'Pin a note to an exact game time, for the whole campaign or for one branch, with a link to an object if wanted.',
    cards: [
      {
        title: 'Adding milestones and moving future notes',
        body: 'Add a note with a type at an exact game date, and switch on [[ui:This branch only]] to keep it for this branch. A note dated later than the open save has a [[ui:Move to this save]] button, which keeps its time and makes it belong to this save, so that it is drawn.',
        detail: 'A marker is drawn at the note\'s exact game time, not at the nearest snapshot, and only within the span the charts show. A note dated later than the open save is listed but not drawn until the game reaches it or it is moved.',
        anchor: 'history.milestones.form',
      },
      {
        title: 'How a link to an object is checked',
        body: 'The list shows each note with the state of its link, which can be to a colony, a ship, a fleet, a system or a game-log event.',
        detail: 'A link is checked by the object\'s stored id, not its name, so a renamed object stays linked and one that is gone reads unresolved. Because the game can give an id to a new object, a ship, fleet or system reads linked only when its creation or discovery time shows it is the one that was linked. The save stores no date for a colony, so a colony link reads not checked when its system, body and species still match, and unresolved when they differ.',
        anchor: 'history.milestones.list',
      },
    ],
    terms: ['snapshot', 'game-log', 'estimated-output'],
  },
  {
    id: 'history.stock-rates',
    title: 'Stock rates',
    subtitle: 'Measure annual net change per stock from recorded snapshots and check depletion estimates.',
    cards: [
      {
        title: 'Scope, colony selector, stock, and window',
        body: 'Choose [[ui:Empire]] for the stocks of every colony together (ships are not counted) or [[ui:Colony]] for one colony followed in [[ui:Colony series]], then the [[ui:Stock]] and the number of game years before the latest snapshot to measure over.',
        anchor: 'history.stock-rates.controls',
      },
      {
        title: 'Rate verdicts and depletion estimates',
        body: 'Read annual change rates, observation counts, and whether a stock shows a steady decline, transfer step, volatile swing, or growth; expand [[ui:Observations as a table]] for raw readings.',
        detail: 'A depletion estimate requires at least 3 observations at different game times that show a steady decline without major steps or reversals; declines projected beyond 1,000 game years read declining too slowly. Unrecorded stocks, missing colonies, changed owners, or unread saves are omitted rather than read as zero.',
        anchor: 'history.stock-rates.figures',
      },
      {
        title: 'Export CSV and plain-text summary',
        body: 'Export rate figures, assumptions, gaps, and window observations with [[ui:Shown CSV]] or [[ui:Copy text]]; every export includes its campaign, branch, game and race, and the colony\'s id.',
        anchor: 'history.stock-rates.export',
      },
    ],
    terms: ['snapshot', 'fuel-litres', 'maintenance-supply', 'estimated-output'],
  },
  {
    id: 'history.colony-series',
    title: 'Colony series',
    subtitle: 'Choose the colonies whose population, fuel, maintenance supplies and minerals are recorded with each snapshot.',
    cards: [
      {
        title: 'Followed cap and record size',
        body: 'The first rows give the number of colonies followed against the limit for the race, and the estimated and measured size of their record on this branch.',
        detail: 'Colony series record population, fuel, maintenance supplies, and the eleven minerals on each subsequent save read while the app stays open; installations are not stored, and missed saves leave unobserved intervals.',
        anchor: 'history.colony-series.budget',
      },
      {
        title: 'Follow and Stop following',
        body: 'Each colony has a [[ui:Follow]] or [[ui:Stop following]] button. A colony that is no longer followed keeps its readings and gets no new ones, and a new branch starts with the readings up to its fork and is never merged with another.',
        anchor: 'history.colony-series.list',
      },
    ],
    terms: ['snapshot', 'fuel-litres', 'maintenance-supply', 'estimated-output'],
  },
  {
    id: 'history.retention',
    title: 'Retention',
    subtitle: 'Set how many snapshots each series keeps and the cap on the event archive.',
    cards: [
      {
        title: 'Retention profile for snapshots and colony series',
        body: 'Review stored counts and sizes or change the retention profile. Buoy history drops whole captures, oldest first, to keep consecutive observations together.',
        detail: 'A retention profile caps and thins the snapshot and colony series when the recorder next saves them; a series it does not save then is left as it is. An observation record always keeps its newest 500 captures, whatever the profile. Raising a cap never brings back samples that were thinned.',
        anchor: 'history.retention.profile',
      },
      {
        title: 'Event archive cap and clear recovery',
        body: 'Adjust the event archive cap independently; shrinking cuts the oldest events on the next save capture while raising never restores dropped entries.',
        detail: 'A backup taken before [[ui:Clear]] still holds what was removed. Restoring it with [[ui:Merge]] brings back snapshots, event archives and observation records that were removed whole; an archive or observation record that [[ui:Clear]] only trimmed comes back with [[ui:Replace]].',
        anchor: 'history.retention.archive',
      },
    ],
    terms: ['snapshot', 'game-log', 'estimated-output'],
  },
  {
    id: 'history.backup',
    title: 'Backup',
    subtitle: 'Export campaign records, race histories, colony series, archives, and annotations to a transferable file.',
    cards: [
      {
        title: 'Export all or current campaign and restore file selection',
        body: 'Write all campaigns or only the active campaign to a backup file, or load a file to preview. A backup includes branches, race snapshots, intelligence, colony series, event archives, object observations, buoy history, milestones and tags.',
        detail: 'The history from before campaigns were recorded that is still unattached, the migration record and each race\'s settings are not in a backup. A restore never changes an answer already given about a campaign and never merges two campaigns.',
        anchor: 'history.backup.actions',
      },
      {
        title: 'Merge, Replace, Keep, and preview table columns',
        body: 'Choose [[ui:Add]] or [[ui:Keep]] for the [[ui:Campaign record]] and for the [[ui:Annotations]], and [[ui:Merge]], [[ui:Replace]] or [[ui:Keep]] for each branch, then click [[ui:Apply]].',
        detail: 'The preview table counts snapshots for each branch: [[ui:Stored]] is the number kept now and [[ui:Backup]] the number in the file. Of the backup\'s snapshots, [[ui:Added]] are at a game time with none stored, [[ui:Same]] are equal to the stored one and [[ui:Conflicts]] differ from the stored one at the same game time. [[ui:Removed]] are the stored snapshots that [[ui:Replace]] drops, [[ui:Thinned]] are those cut to fit the retention cap, and [[ui:After]] is the number once the restore is applied.',
        anchor: 'history.backup.preview',
      },
    ],
    terms: ['snapshot', 'game-log', 'estimated-output'],
  },
])

export const HISTORY_ANCHORS = freezeContent({
  'history.toolbar.controls': { component: 'pages/history.vue', reason: 'Always shown when Empire History is enabled for the selected race.' },
  'history.campaign.branches': { component: 'pages/history.vue', reason: 'Shown when the open save is matched or pending campaign resolution.' },
  'history.rivals.controls': { component: 'pages/history.vue', reason: 'Shown in Charts view when spy-NPR mode is enabled and two or more races are recorded.' },
  'history.charts.compare': { component: 'pages/history.vue', reason: 'Shown only inside the Mineral stockpiles chart card.' },
  'history.charts.picker': { component: 'pages/history.vue', reason: 'Shown inside Mineral stockpiles and Installations chart cards.' },
  'history.charts.export': { component: 'pages/history.vue', reason: 'Shown in every chart card in Charts view.' },
  'history.table.grid': { component: 'pages/history.vue', reason: 'Shown while the view toggle is set to Table.' },
  'history.milestones.form': { component: 'pages/history.vue', reason: 'Shown once the save is matched to a campaign.' },
  'history.milestones.list': { component: 'pages/history.vue', reason: 'Shown in the Milestones panel.' },
  'history.stock-rates.controls': { component: 'components/history/StockRates.vue', reason: 'Always shown in the Stock rates panel.' },
  'history.stock-rates.figures': { component: 'components/history/StockRates.vue', reason: 'Shown once recorded snapshots support rate analysis for the chosen stock.' },
  'history.stock-rates.export': { component: 'components/history/StockRates.vue', reason: 'Shown once recorded snapshots support rate analysis.' },
  'history.colony-series.budget': { component: 'components/history/ColonySeries.vue', reason: 'Shown once the save is matched to a campaign.' },
  'history.colony-series.list': { component: 'components/history/ColonySeries.vue', reason: 'Shown once the colonies of the open save load.' },
  'history.retention.profile': { component: 'pages/history.vue', reason: 'Shown once the save is matched to a campaign.' },
  'history.retention.archive': { component: 'pages/history.vue', reason: 'Shown once the save is matched to a campaign.' },
  'history.backup.actions': { component: 'pages/history.vue', reason: 'Shown in the Backup panel.' },
  'history.backup.preview': { component: 'pages/history.vue', reason: 'Shown after selecting a valid backup file for restore preview.' },
})
