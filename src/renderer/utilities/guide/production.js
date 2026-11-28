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
        body: 'Filter the job list by job or colony name with [[ui:Search]], or click the filter icon beside a colony to focus both [[ui:Work in progress]] and [[ui:Idle capacity by colony]] on that colony.',
        anchor: 'production.jobs.search',
      },
      {
        title: 'Job forecast, credits, and terraforming',
        body: 'Inspect status, mineral shortfalls, capacity share, rate, and estimated finish dates across research, industry, ship, shipyard, ground training, and terraforming jobs.',
        detail: 'A colony\'s industrial projects are forecast one production cycle at a time, and they all draw on the colony\'s single stock of minerals and fuel. Each mineral request is rounded down to four decimals before the fuel and conversion limits are applied. An Engineering, Ordnance or Ground Unit Project develops an item the race designed, normally for twice the item\'s stored development cost; the line under the job gives both figures. An Ordnance Project draws on ordnance capacity. A Light Naval or Space Station project takes the components in stock when it is created. The lines under it give the credit per unit and the Use Components setting inferred from it. A construction, refit or automatic refit task at a shipyard stores that setting itself. Where the order of a colony\'s projects changes the result, [[ui:Finishes]] shows the earliest date and the latest one across the orders tried. A queued project starts in the cycle after a project of the same category finishes and frees enough share. A colony the cycle forecast cannot run is checked project by project instead, and the reason is shown under the job. A terraforming forecast assumes each increment lasts the minimum construction period and holds gravity and the rate steady. A target of 0 means unlimited addition, so the job has no finish date. For water vapour, condensation is modelled at or below 369 K: temperature, water phase, albedo and gas freezing are updated at each step, while orbital distance, dust and the other gases stay fixed.',
        anchor: 'production.jobs.table',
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
        body: 'Pick a [[ui:Colony]], [[ui:Stock]], [[ui:Days from now]], [[ui:Tonnes]] or [[ui:Litres]], and optional [[ui:Source]], then click [[ui:Add arrival]] to include those quantities in [[ui:Work in progress]], [[ui:Completions]], and [[ui:Component calculator]] forecasts.',
        detail: 'Entered quantities count as stock from the first forecast cycle ending on or after the chosen day. Entries are kept only until the page is left or the race changes.',
        anchor: 'production.arrivals.form',
      },
      {
        title: 'Entered arrivals list',
        body: 'This table lists the arrivals that have been entered and are counted in the forecasts.',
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
        body: 'Each figure is the unused capacity, with the colony\'s total under it. A colony with less than half a point free in every column is left out. "none" means the colony has no installations of that kind, and a dash means the figure is not known, not 0.',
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
        body: 'The stock the colony holds is counted once for the whole batch, not once for each hull. A figure typed over [[ui:In stock]] is used until [[ui:Reset stock]] is clicked or the save is read again.',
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
        detail: 'Where the save leaves a stock amount blank, the total is not known, not zero, and the cell shows how many units are known. Paused projects and freight already in transit do not count as supply. Queued Engineering Projects count as component supply because completed units enter stock, while Ordnance and Ground Unit Projects are not component supply and are only counted in the line above the table.',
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
