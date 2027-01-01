import { admitTopics, freezeContent } from './registration'

export const PRODUCTION_TOPICS = admitTopics('production', [
  {
    id: 'production.toolbar',
    title: 'Production filters and options',
    subtitle: 'Choose which job kinds appear, how rows are grouped, and whether queued or paused work is included.',
    cards: [
      {
        title: 'Job kinds, row layout, and options',
        body: 'Toggle job types under [[ui:Show]], switch [[ui:Rows]] between [[ui:Jobs]] and [[ui:By colony]], or open [[ui:Options]] to toggle [[ui:Queued jobs]] and [[ui:Paused jobs]] in both [[ui:Work in progress]] and [[ui:Completions]].',
        detail: 'Queued jobs are industrial projects and research waiting behind an active job. Paused jobs still hold their assigned laboratories, slipways, or industrial shares without making progress.',
        anchor: 'production.toolbar.controls',
      },
    ],
    terms: ['production-capacity', 'build-points', 'research-points', 'slipway'],
  },
  {
    id: 'production.jobs',
    title: 'Work in progress',
    subtitle: 'Track active, queued, paused, and stalled colony jobs with their rates and finish forecasts.',
    cards: [
      {
        title: 'Search and colony focus',
        body: 'Filter the job list by job or colony name with [[ui:Search]], or select the filter icon beside a colony to focus both [[ui:Work in progress]] and [[ui:Idle capacity by colony]] on that colony.',
        anchor: 'production.jobs.search',
      },
      {
        title: 'Job forecast and project terms',
        body: 'Inspect status, mineral shortfalls, capacity share, rate, and estimated finish dates across research, industry, ship, shipyard, ground training, and terraforming jobs. Where the order of a colony\'s projects changes the result, [[ui:Finishes]] shows the earliest and latest dates across the orders tried.',
        detail: 'Industrial projects are forecast one production cycle at a time against the colony\'s single stock of minerals and fuel, flooring each mineral request to four decimals before fuel and conversion limits apply. Queued projects start in the cycle after a project of the same category finishes and frees enough share. If the cycle forecast cannot run a colony, the page falls back to a per-project check and states the reason on the job row.',
        anchor: 'production.jobs.table',
      },
      {
        title: 'Development projects, component credits, and terraforming',
        body: 'Extra lines on a job row show development costs, component credits from colony stock, and stored Use Components settings where the save records them.',
        detail: 'Engineering, Ordnance, and Ground Unit Projects develop race-designed items, usually at twice the stored development cost (Ordnance Projects use ordnance capacity). Light Naval and Space Station projects deduct stocked components when created; their extra lines show the credit per unit and what the stored cost implies about Use Components, whereas shipyard construction, refit, and automatic refit tasks store that flag directly. Terraforming forecasts hold gravity and rate steady at the minimum construction period; a 0 atm target adds without limit and has no finish date. Water vapour condenses at or below 369 K, updating temperature, phase, albedo, and gas freezing each step while holding orbital distance, dust, and other gases fixed.',
      },
    ],
    terms: ['production-capacity', 'mineral-shortage', 'build-points', 'terraforming', 'estimated-output'],
  },
  {
    id: 'production.arrivals',
    title: 'Assumed arrivals',
    subtitle: 'Test how manual mineral or fuel deliveries unblock stalled colony projects.',
    cards: [
      {
        title: 'Entering manual deliveries',
        body: 'Select a [[ui:Colony]], [[ui:Stock]], [[ui:Days from now]], [[ui:Tonnes]] or [[ui:Litres]], and an optional [[ui:Source]], then choose [[ui:Add arrival]] to include those quantities in [[ui:Work in progress]], [[ui:Completions]], and [[ui:Component calculator]] forecasts.',
        detail: 'Entered quantities count as stock from the first forecast cycle ending on or after the chosen day. Entries are kept only until the page is left or the race changes.',
        anchor: 'production.arrivals.form',
      },
      {
        title: 'Entered arrivals list',
        body: 'Shows every manual delivery currently counted in the page\'s forecasts. Remove individual rows or choose [[ui:Remove all]] to revert to save stock.',
        anchor: 'production.arrivals.list',
      },
    ],
    terms: ['mineral-shortage', 'fuel-litres', 'ton'],
  },
  {
    id: 'production.completions',
    title: 'Completions',
    subtitle: 'Count upcoming job completions per period across the chosen horizon.',
    cards: [
      {
        title: 'Horizon scale',
        body: 'Switch between [[ui:1 y]], [[ui:5 y]], and [[ui:20 y]] to count completions by month, quarter, or year.',
        anchor: 'production.completions.horizon',
      },
      {
        title: 'Completion chart and exclusions',
        body: 'Compare finishing jobs by kind over the chosen horizon; paused jobs, jobs that never start, and jobs short of minerals with no finish date are omitted.',
        anchor: 'production.completions.chart',
      },
    ],
    terms: ['production-capacity', 'mineral-shortage', 'estimated-output'],
  },
  {
    id: 'production.idle-capacity',
    title: 'Idle capacity by colony',
    subtitle: 'Find unused build points, research laboratories, and slipways across colonies.',
    cards: [
      {
        title: 'Reading unused capacity',
        body: 'Each figure shows unused capacity with the colony\'s total beneath it. Colonies with less than half a point free in every column are omitted; "none" means no installations of that type are built, and a dash means the figure is unknown rather than 0.',
        detail: 'Construction, ordnance, light naval, and ground training (whole GFCCs only) are measured in build points per year; research laboratories and slipways are counted as the number not assigned to a project or a task. Paused industrial shares count as idle here, whereas paused research projects and shipyard tasks still hold their laboratories and slipways.',
        anchor: 'production.idle-capacity.table',
      },
    ],
    terms: ['production-capacity', 'build-points', 'research-points', 'slipway'],
  },
  {
    id: 'production.component-calculator',
    title: 'Component calculator',
    subtitle: 'Estimate the construction share required to build a ship class\'s components by a deadline.',
    cards: [
      {
        title: 'Class, colony, hulls, and deadline',
        body: 'Choose a [[ui:Ship class]], a [[ui:Colony]], the number of [[ui:Hulls]] and a [[ui:Deadline, days from now]]. The calculator then finds the smallest share of the colony\'s construction capacity that finishes every buildable component by that deadline.',
        anchor: 'production.component-calculator.form',
      },
      {
        title: 'Required share and effects',
        body: 'Read the [[ui:Share needed]] tile for the share of construction capacity the batch takes. The lines under the tiles say whether the colony can do it, which mineral or how much capacity is short if it cannot, and what its other projects would have to release.',
        detail: '≤ marks a share found by sampling a wide range, so a smaller one may exist, and ≥ marks a share above the colony\'s whole capacity. Where the search is not settled, the panel reports that, and does not claim the colony cannot do it.',
        anchor: 'production.component-calculator.verdict',
      },
      {
        title: 'Component stock and build table',
        body: 'The colony\'s stock is counted once across the whole batch, not per hull. Any figure entered in [[ui:In stock]] overrides the save until [[ui:Reset stock]] is chosen or the save reloads.',
        detail: 'One project runs per buildable component on shared construction capacity and minerals. Armour and prototypes are built with the hull, missile engines with their missile, and civilian-line, obsolete, or unresearched components cannot be built by a colony project, so none enter the share.',
        anchor: 'production.component-calculator.table',
      },
    ],
    terms: ['build-points', 'production-capacity', 'component-design', 'estimated-output'],
  },
  {
    id: 'production.procurement',
    title: 'Procurement manifest',
    subtitle: 'Find which components a batch of hulls still lacks, where the stock sits and what has to move to the build colony.',
    cards: [
      {
        title: 'Ship plans and build colony',
        body: 'Choose a Ship class and its [[ui:Hulls]], add further classes with [[ui:Add a class]], and pick the colony under [[ui:Needed at]]. Stock and queued projects go to the classes in the order listed.',
        anchor: 'production.procurement.form',
      },
      {
        title: 'Component supply and shortage table',
        body: 'Each class takes stock at the build colony first, then stock at other colonies, then queued projects. A component the race has not researched can only come from stock. Where some supply is not known and so is not counted, the shortage reads "at most".',
        detail: 'Where the save leaves a stock amount blank, the total is unknown rather than zero and the cell shows how many units are known. Paused projects and freight already in transit do not count as supply. Queued Engineering Projects count as component supply because completed units enter stock; Ordnance and Ground Unit Projects do not, and are tallied separately alongside the table.',
        anchor: 'production.procurement.rows',
      },
      {
        title: 'Transport and manufacturing tables',
        body: 'Review which components have to move from other colonies to the build colony, and which colonies have queued or paused projects making components for the plans.',
        anchor: 'production.procurement.moves',
      },
      {
        title: 'Stock claims and export',
        body: 'Under [[ui:Claims on the stock]], read what the shipyard tasks hold back. An automatic refit with Use Components on holds back its colony\'s whole stock of the components it adds. Add a claim by hand with [[ui:Hold stock back]], and export the manifest with [[ui:CSV]] or [[ui:Copy text]].',
        detail: 'The CSV has one record for each plan, component, transport leg and claim. A quantity that is not known is left blank, not written as 0.',
        anchor: 'production.procurement.claims',
      },
    ],
    terms: ['component-design', 'refit', 'build-points', 'ton'],
  },
])

export const PRODUCTION_ANCHORS = freezeContent({
  'production.toolbar.controls': { component: 'pages/production.vue', reason: 'Shown at the top of Production Recap once save inputs finish loading.' },
  'production.jobs.search': { component: 'pages/production.vue', reason: 'Shown in the Work in progress header once save inputs finish loading.' },
  'production.jobs.table': { component: 'pages/production.vue', reason: 'Shown in Work in progress once save inputs finish loading.' },
  'production.arrivals.form': { component: 'pages/production.vue', reason: 'Shown in Assumed arrivals once save inputs finish loading.' },
  'production.arrivals.list': { component: 'pages/production.vue', reason: 'Shown in Assumed arrivals only after at least one arrival is added.' },
  'production.completions.horizon': { component: 'pages/production.vue', reason: 'Shown in the Completions header once save inputs finish loading.' },
  'production.completions.chart': { component: 'pages/production.vue', reason: 'Shown in Completions once save inputs finish loading.' },
  'production.idle-capacity.table': { component: 'pages/production.vue', reason: 'Shown in Idle capacity by colony once save inputs finish loading.' },
  'production.component-calculator.form': { component: 'components/production/ComponentCalculator.vue', reason: 'Shown when the race has at least one ship class and one colony with construction capacity.' },
  'production.component-calculator.verdict': { component: 'components/production/ComponentCalculator.vue', reason: 'Shown when the race has at least one ship class and one colony with construction capacity.' },
  'production.component-calculator.table': { component: 'components/production/ComponentCalculator.vue', reason: 'Shown when the race has at least one ship class and one colony with construction capacity.' },
  'production.procurement.form': { component: 'components/production/ProcurementManifest.vue', reason: 'Shown when the race has at least one ship class and one colony.' },
  'production.procurement.rows': { component: 'components/production/ProcurementManifest.vue', reason: 'Shown when all manifest plans and target colony inputs are valid.' },
  'production.procurement.moves': { component: 'components/production/ProcurementManifest.vue', reason: 'Shown when all manifest plans and target colony inputs are valid.' },
  'production.procurement.claims': { component: 'components/production/ProcurementManifest.vue', reason: 'Shown when all manifest plans and target colony inputs are valid.' },
})
