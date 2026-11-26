import { admitTopics, freezeContent } from './registration'

export const PRODUCTION_TOPICS = admitTopics('production', [
  {
    id: 'production.toolbar',
    title: 'Production filters and options',
    subtitle: 'Choose which job kinds appear, how rows are grouped, and whether queued or paused work is included.',
    cards: [
      {
        title: 'Job kinds, row layout, and options',
        body: 'Toggle job types under Show, switch Rows between individual jobs and colony groups, or open Options to show or hide queued and paused jobs in both Work in progress and Completions.',
        detail: 'Queued jobs show industrial projects and research waiting behind an active job. Paused jobs still hold their assigned laboratories, slipways, or industrial shares without making progress.',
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
        body: 'Search by job or colony name, or click the filter icon beside a colony name to focus both Work in progress and Idle capacity by colony on that colony.',
        anchor: 'production.jobs.search',
      },
      {
        title: 'Job forecast, credits, and terraforming',
        body: 'Inspect status, mineral shortfalls, capacity share, rate, and estimated finish dates across construction, ordnance, light naval, ground training, research, and terraforming jobs.',
        detail: 'Industrial projects build cycle by cycle from one shared mineral and fuel stock per colony, flooring each mineral request to four decimals before fuel and conversion limits. Engineering, Ordnance, and Ground Unit Projects develop designed items normally at twice the stored development cost (the line under the job states the exact stored cost), with Ordnance Projects drawing ordnance capacity. Light Naval and Space Station projects deduct stocked components when created and list per-unit credits and the inferred Use Components setting, which construction, refit, and automatic refit shipyard tasks store directly. When project order changes outcomes, Finishes shows the earliest to latest range across tried orders; queued projects start in the cycle after a same-category completion frees enough share, while colonies the cycle forecast cannot run fall back to per-project checks with the reason shown below the job. Terraforming assumes a minimum construction increment, leaves target 0 unlimited with no finish date, holds gravity and rate steady, and for water vapour models condensation at or below 369 K with temperature, water phase, albedo, and gas freezing updated each step while orbital distance, dust, and other gases remain fixed.',
        anchor: 'production.jobs.table',
      },
    ],
    terms: ['production-capacity', 'mineral-shortage', 'build-points', 'terraforming', 'estimated-output'],
  },
  {
    id: 'production.arrivals',
    title: 'Assumed arrivals',
    subtitle: 'Test how hypothetical mineral or fuel deliveries unblock stalled colony projects.',
    cards: [
      {
        title: 'Entering hypothetical deliveries',
        body: 'Pick a Colony, Stock type, Days from now, quantity, and optional Source, then click Add arrival to recompute job finish dates in Work in progress, Completions, and the Component calculator.',
        detail: 'Each arrival adds to the colony stock from the first forecast cycle ending on or after its entered day. Entries live only in memory and clear when the selected race changes.',
        anchor: 'production.arrivals.form',
      },
      {
        title: 'Entered arrivals list',
        body: 'Review active hypothetical deliveries and remove individual rows or click Remove all to restore the save\'s own colony stock.',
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
        body: 'Switch between 1 y, 5 y, and 20 y to bin completions by month, quarter, or year.',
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
        body: 'Compare unused capacity against each colony\'s total; colonies using all their capacity (under half a point free in every category) are omitted, while none marks absent capacity.',
        detail: 'Construction, ordnance, light naval, and ground training (whole GFCCs only) are measured in build points per year; research laboratories and slipways are counted by unassigned units. Paused industrial shares count as idle here, whereas paused research projects and shipyard tasks still hold their laboratories and slipways.',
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
        body: 'Choose a Ship class, Colony, Hulls count, and Deadline, days from now to solve for the smallest construction capacity share that finishes every buildable component on time.',
        anchor: 'production.component-calculator.form',
      },
      {
        title: 'Required share and effects',
        body: 'Read the overall share tile, mineral or capacity bottlenecks, and how releasing share affects other projects at the colony.',
        detail: 'A <= prefix marks a bound sampled over a wide range and >= marks a requirement above the colony\'s entire construction capacity; unsettled searches report that status directly instead of claiming impossibility.',
        anchor: 'production.component-calculator.verdict',
      },
      {
        title: 'Component stock and build table',
        body: 'Held stock pools across all hulls together, and typing into In stock tests temporary stock assumptions (click Reset stock to revert); edits clear when the save reloads.',
        detail: 'One project runs per buildable component on shared construction capacity and minerals. Armour and prototypes are built with the hull, missile engines with their missile, and civilian-line, obsolete, or unresearched components cannot be built by a colony project, so none enter the share.',
        anchor: 'production.component-calculator.table',
      },
    ],
    terms: ['build-points', 'production-capacity', 'component-design', 'estimated-output'],
  },
  {
    id: 'production.procurement',
    title: 'Procurement manifest',
    subtitle: 'Reconcile component shortages, colony stocks, queued production, and transport needs for ship batches.',
    cards: [
      {
        title: 'Ship plans and build colony',
        body: 'Add one or more Ship class plans with hull counts and choose the Needed at colony; classes are allocated in the order listed.',
        anchor: 'production.procurement.form',
      },
      {
        title: 'Component supply and shortage table',
        body: 'Each class draws local stock first, then stock at other colonies, then queued projects; unresearched parts can only be drawn from existing stock, and shortages depending on uncounted supply read "at most".',
        detail: 'A blank stock amount in the save leaves total stock unknown rather than zero, with known rows shown alongside. Paused projects and freight already in transit do not count as supply. Queued Engineering Projects count as component supply because completed units enter stock, whereas Ordnance and Ground Unit Projects are summarized separately above the table.',
        anchor: 'production.procurement.rows',
      },
      {
        title: 'Transport and manufacturing tables',
        body: 'Review which components must move from other colonies to the build site and which colonies have queued or paused manufacturing for the listed plans.',
        anchor: 'production.procurement.moves',
      },
      {
        title: 'Stock claims and export',
        body: 'Inspect shipyard task claims (automatic refits with Use Components or unreadable claims hold back all local stock of that part), add manual Hold stock back claims, or export via CSV and Copy text.',
        detail: 'CSV exports emit one record per plan, component, transport leg, and claim, leaving unknown quantities blank rather than zero.',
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
