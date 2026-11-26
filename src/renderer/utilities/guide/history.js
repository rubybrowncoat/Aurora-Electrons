import { admitTopics, freezeContent } from './registration'

export const HISTORY_TOPICS = admitTopics('history', [
  {
    id: 'history.toolbar',
    title: 'History span, view mode, export, and clear',
    subtitle: 'Set the time window, switch between charts and table views, download complete CSVs, or clear history.',
    cards: [
      {
        title: 'Span, charts or table toggle, full CSV, and Clear',
        body: 'Pick 10 y, 20 y, 50 y, or All to window tiles, charts, and the table, switch between Charts and Table, export every retained snapshot across all series with toolbar CSV, or open Clear.',
        detail: 'Unlike per-chart Shown CSV buttons, toolbar CSV exports all retained snapshots and series regardless of active span filters or view.',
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
        body: 'Switch timeline branches created by rewound saves or attach unlinked pre-campaign history and ambiguous game matches into the active branch or a separate branch.',
        detail: 'Branches store isolated snapshot timelines past each fork without merging automatically, preventing overwritten dates across divergent timelines.',
        anchor: 'history.campaign.branches',
      },
    ],
    terms: ['snapshot', 'estimated-output'],
  },
  {
    id: 'history.rivals',
    title: 'Rivals',
    subtitle: 'Compare recorded metrics across all known races in the game when spy mode is enabled.',
    cards: [
      {
        title: 'Measure switcher and spy-mode exports',
        body: 'Appears when spy-NPR recording is on and two or more races exist; switch between population, colonies, fleet tonnage, military tonnage, research, systems, or treasury, and export Shown CSV or PNG.',
        detail: 'Rival curves include every recorded race snapshot within the chosen span rather than in-game intelligence estimates.',
        anchor: 'history.rivals.controls',
      },
    ],
    terms: ['snapshot', 'wealth', 'ton', 'research-points', 'estimated-output'],
  },
  {
    id: 'history.charts',
    title: 'History series chart',
    subtitle: 'Review recorded empire series, mineral baseline comparisons, installation filters, and chart exports.',
    cards: [
      {
        title: 'Mineral stockpile scale and Reset range',
        body: 'Switch the Mineral stockpiles chart between Tonnes and Percent change from the first snapshot in the window, or click Reset range to restore the full page span while keeping selected minerals and scale.',
        detail: 'Installations picks which colony installation types plot together. Note Annual income reads a stored column whose income-versus-net scope is unverified, and Commercial tonnage excludes independent shipping-line fleets.',
        anchor: 'history.charts.compare',
      },
      {
        title: 'Series picker toggles',
        body: 'Toggle individual mineral or installation series on and off inside the chart legend chip group.',
        anchor: 'history.charts.picker',
      },
      {
        title: 'Shown CSV and PNG exports',
        body: 'Export only the series, span window, and milestones visible in this chart via Shown CSV or PNG with attached units and sampling notes.',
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
        body: 'Sort snapshots by formatted date, population, colonies, treasury, annual wealth, split Military and Commercial tonnage, research, or systems, or export with Shown CSV.',
        detail: 'Shown CSV exports every snapshot in the chosen window oldest first regardless of current table sorting or pagination.',
        anchor: 'history.table.grid',
      },
    ],
    terms: ['snapshot', 'wealth', 'ton', 'research-points', 'estimated-output'],
  },
  {
    id: 'history.milestones',
    title: 'Milestones',
    subtitle: 'Pin notes to exact game timestamps with optional branch scope and object links.',
    cards: [
      {
        title: 'Adding milestones and moving future notes',
        body: 'Create typed notes pinned to an exact game date, restrict notes to This branch only when needed, or click Move to this save on ahead-of-save notes to pull their timestamp into reach.',
        detail: 'Markers draw at exact game timestamps inside the chart window rather than snapping to snapshot times; notes stamped after the open save stay listed until the game reaches them or they are moved.',
        anchor: 'history.milestones.form',
      },
      {
        title: 'Object link verification across saves and branches',
        body: 'Inspect pinned milestone notes and link status badges across colonies, ships, fleets, systems, and game-log events.',
        detail: 'Links verify by stored object id rather than name so renames stay linked while missing objects read unresolved. Ships, fleets, and systems check creation or discovery timestamps against fork times to detect reused ids; colonies verify system, body, and species and otherwise read not checked.',
        anchor: 'history.milestones.list',
      },
    ],
    terms: ['snapshot', 'game-log', 'estimated-output'],
  },
  {
    id: 'history.stock-rates',
    title: 'Stock rates',
    subtitle: 'Measure annual net change per stock from recorded snapshots and check depletion windows.',
    cards: [
      {
        title: 'Scope, colony selector, stock, and window',
        body: 'Compare Empire colony totals (excluding ships) or an individual followed colony from Colony series across Fuel, Maintenance supplies, or minerals over a window of game years before the latest snapshot.',
        anchor: 'history.stock-rates.controls',
      },
      {
        title: 'Rate verdicts and depletion estimates',
        body: 'Read annual change rates, observation counts, and whether a stock shows a steady decline, transfer step, volatile swing, or growth; expand Observations as a table for raw readings.',
        detail: 'A depletion estimate requires at least 3 distinct snapshot timestamps showing steady decline without major steps or reversals; declines projected beyond 1,000 game years read declining too slowly. Unrecorded stocks, missing colonies, changed owners, or unread saves are omitted rather than read as zero.',
        anchor: 'history.stock-rates.figures',
      },
      {
        title: 'Export CSV and plain-text summary',
        body: 'Export rate figures, assumptions, gaps, and window observations with Shown CSV or Copy text; every export stamps campaign, branch, game, race, and the colony id.',
        anchor: 'history.stock-rates.export',
      },
    ],
    terms: ['snapshot', 'fuel-litres', 'maintenance-supply', 'estimated-output'],
  },
  {
    id: 'history.colony-series',
    title: 'Colony series',
    subtitle: 'Choose which colonies record per-snapshot population, fuel, maintenance supplies, and minerals.',
    cards: [
      {
        title: 'Followed cap and record size',
        body: 'Track followed colony slots against the maximum limit along with estimated and measured file sizes for the active branch.',
        detail: 'Colony series record population, fuel, maintenance supplies, and the eleven minerals on each subsequent save read while the app stays open; installations are not stored, and missed saves leave unobserved intervals.',
        anchor: 'history.colony-series.budget',
      },
      {
        title: 'Follow and Stop following',
        body: 'Toggle Follow or Stop following per colony; stopping preserves prior readings without appending new ones, and new timeline branches seed up to the fork without merging.',
        anchor: 'history.colony-series.list',
      },
    ],
    terms: ['snapshot', 'fuel-litres', 'maintenance-supply', 'estimated-output'],
  },
  {
    id: 'history.retention',
    title: 'Retention',
    subtitle: 'Control snapshot retention sampling limits and the game-log event archive cap.',
    cards: [
      {
        title: 'Retention profile for snapshots and colony series',
        body: 'Review stored counts and sizes across snapshots, colony series, event archives, and observation records, or apply a snapshot retention profile after confirmation.',
        detail: 'A retention profile caps and thins snapshot and colony series on the next save read (leaving unvisited series untouched), while observation records keep a fixed 500-capture window. Raising a cap never restores already-thinned samples.',
        anchor: 'history.retention.profile',
      },
      {
        title: 'Event archive cap and clear recovery',
        body: 'Adjust the event archive cap independently; shrinking cuts the oldest events on the next save capture while raising never restores dropped entries.',
        detail: 'A backup taken before Clear retains removed data: Merge restore restores whole deleted snapshots, event archives, and observation records, whereas an archive or observation file only trimmed by Clear requires Replace restore.',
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
        body: 'Write all campaigns or only the active campaign (including branches, race snapshots, intelligence, colony series, event archives, observation records, milestones, and tags) to a backup file, or load a backup file to preview.',
        detail: 'Unattached pre-campaign records, migration logs, and per-race UI settings are excluded, and restoring never edits an already-resolved campaign attachment or merges separate campaigns.',
        anchor: 'history.backup.actions',
      },
      {
        title: 'Merge, Replace, Keep, and preview table columns',
        body: 'Choose Add or Keep for campaign metadata and annotations and Merge, Replace, or Keep per branch snapshot stream before clicking Apply.',
        detail: 'Preview columns count Stored snapshots now, Backup snapshots in file, Added at unseen timestamps, Same timestamps matching values, Conflicts differing at matching times, Removed under Replace, Thinned to retention caps, and After totals.',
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
  'history.milestones.form': { component: 'pages/history.vue', reason: 'Shown once the campaign and start year are settled.' },
  'history.milestones.list': { component: 'pages/history.vue', reason: 'Shown in the Milestones panel.' },
  'history.stock-rates.controls': { component: 'components/history/StockRates.vue', reason: 'Always shown in the Stock rates panel.' },
  'history.stock-rates.figures': { component: 'components/history/StockRates.vue', reason: 'Shown once recorded snapshots support rate analysis for the chosen stock.' },
  'history.stock-rates.export': { component: 'components/history/StockRates.vue', reason: 'Shown once recorded snapshots support rate analysis.' },
  'history.colony-series.budget': { component: 'components/history/ColonySeries.vue', reason: 'Shown once the campaign of the open save is settled.' },
  'history.colony-series.list': { component: 'components/history/ColonySeries.vue', reason: 'Shown once the colonies of the open save load.' },
  'history.retention.profile': { component: 'pages/history.vue', reason: 'Shown in the Retention panel.' },
  'history.retention.archive': { component: 'pages/history.vue', reason: 'Shown in the Retention panel.' },
  'history.backup.actions': { component: 'pages/history.vue', reason: 'Shown in the Backup panel.' },
  'history.backup.preview': { component: 'pages/history.vue', reason: 'Shown after selecting a valid backup file for restore preview.' },
})
