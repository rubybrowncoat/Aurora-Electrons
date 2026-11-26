import { admitTopics, freezeContent } from './registration'

export const SHIPYARDS_TOPICS = admitTopics('shipyards', [
  {
    id: 'shipyards.yards',
    title: 'Shipyards',
    subtitle: 'Filter shipyards, expand active construction or refit tasks, and check slipway pricing.',
    cards: [
      {
        title: 'Filters and colony focus',
        body: 'Toggle Free slipway only, filter by yard or class text with Search, or dismiss a linked colony focus chip.',
        detail: 'Expanding a shipyard row lists every slipway task, with links to Production Recap for the colony and Propulsion Planner for the class.',
        anchor: 'shipyards.yards.controls',
      },
      {
        title: 'Tasks, light yards, and slipway price',
        body: 'Inspect yard type, capacity, slipways, current upgrades or retools, and the BP cost of adding a slipway.',
        detail: 'Slipway price equals capacity over 500 tons times 120 times the race shipyard operations factor, at a tenth for commercial and repair yards. Light yards hold no class tooling and accept any class fitting capacity, while ship-based yards cannot expand or retool. Repeating tasks display how many ships remain to build including the current hull, with remaining time covering them all.',
        anchor: 'shipyards.yards.table',
      },
    ],
    terms: ['slipway', 'retool', 'build-points', 'estimated-output'],
  },
  {
    id: 'shipyards.growth',
    title: 'Yard growth',
    subtitle: 'Price slipway additions, capacity steps, and continual expansion to a target tonnage.',
    cards: [
      {
        title: 'Yard and continual target pickers',
        body: 'Choose a shipyard to evaluate and set a continual capacity target in tons.',
        detail: 'The operations factor multiplies every upgrade and continual step at that yard; light yards offer slipway additions only and leave continual capacity disabled.',
        anchor: 'shipyards.growth.controls',
      },
      {
        title: 'Upgrade pricing table',
        body: 'Compare BP costs, rates, and durations across adding a slipway, discrete capacity steps, and reaching the continual target. A commercial or repair yard pays a tenth.',
        detail: 'Add-slipway price scales linearly with capacity over 500 tons times 120 times the operations factor.',
        anchor: 'shipyards.growth.table',
      },
    ],
    terms: ['slipway', 'build-points', 'ton', 'estimated-output'],
  },
  {
    id: 'shipyards.refit-matrix',
    title: 'Refit matrix',
    subtitle: 'Compare directional refit durations and cost shares across race classes.',
    cards: [
      {
        title: 'Size filter and legend',
        body: 'Limit pairs to classes within 20 percent size, or turn the filter off to compare every pair across the race classes.',
        detail: 'Each cell shows time, cost shares S and T against the source and target classes, and counts of yards able to start or retool. Full BP cost appears in each cell tooltip and in Selected refit below.',
        anchor: 'shipyards.refit-matrix.controls',
      },
      {
        title: 'Refit matrix cells',
        body: 'Click any priced pair in the matrix to load that source-to-target refit into Selected refit and Yards for the selected refit.',
        detail: 'Pairs are directional because added components dominate refit price. Only pairs in the matrix carry eligible yards for both direction checks.',
        anchor: 'shipyards.refit-matrix.table',
      },
    ],
    terms: ['refit', 'retool', 'slipway', 'build-points', 'estimated-output'],
  },
  {
    id: 'shipyards.selected-refit',
    title: 'Selected refit',
    subtitle: 'Inspect refit BP breakdown, mineral needs, component changes, and eligible ships.',
    cards: [
      {
        title: 'From, To, and Swap pickers',
        body: 'Pick source and target classes directly or click Swap to reverse the refit direction.',
        detail: 'Shows both directions side by side so cost and mineral differences are clear before retooling.',
        anchor: 'shipyards.selected-refit.pickers',
      },
      {
        title: 'Cost breakdown and minerals',
        body: 'Read the refit BP cost, shares S and T relative to source and target classes, mineral totals, and existing ships that match the source class.',
        detail: 'Refit cost equals added components cost times 1.2 plus a further share of it equal to the absolute size difference over the source class size.',
        anchor: 'shipyards.selected-refit.breakdown',
      },
      {
        title: 'Component differences',
        body: 'Review every added, removed, or unchanged component alongside its net refit BP and mineral contribution.',
        detail: 'Component quantities match hull-by-hull differences between the saved source and target designs.',
        anchor: 'shipyards.selected-refit.components',
      },
    ],
    terms: ['refit', 'build-points', 'ton', 'estimated-output'],
  },
  {
    id: 'shipyards.class-yards',
    title: 'Yards for a class or refit',
    subtitle: 'Judge every shipyard for ability, queue delay, and retooling cost on the chosen work.',
    cards: [
      {
        title: 'Work and class scope',
        state: (s) => {
          if (s.view === 'refits') return { body: 'Evaluates every shipyard against the source-to-target refit chosen in Selected refit above.', detail: 'Under Refits, both work kind and classes come directly from Selected refit without extra pickers here.' }
          return { body: 'Choose Build, Refit to, or Repair alongside the target class (and source class for Refit to) to test every shipyard.', detail: 'Under Class to yards, switching work kind changes capacity, tooling, and retooling checks immediately.' }
        },
        anchor: 'shipyards.class-yards.controls',
      },
      {
        title: 'Yard eligibility and retool cost',
        body: 'Compare status badges (Can take it, Busy, Retool first, Cannot, Not covered, Not known), delay until free, and retool BP.',
        detail: 'Retool cost equals the lesser of the refit cost and the target class cost, scaled by slipways and the race shipyard operations factor. Light yards accept any class fitting capacity with no tooling needed. Obsolete, shipping-line, over-capacity, and non-commercial flags refuse other classes while a yard already tooled for such a class still offers it with a note; prototype components always refuse. A yard with no tooled class takes any eligible class at once and free.',
        anchor: 'shipyards.class-yards.table',
      },
    ],
    terms: ['refit', 'retool', 'slipway', 'hull-space', 'estimated-output'],
  },
  {
    id: 'shipyards.platform-paths',
    title: 'Platform production paths',
    subtitle: 'Compare colony shipyard builds against industrial station construction for platform classes.',
    cards: [
      {
        title: 'Class and quantity controls',
        body: 'Select a platform or station class and set the number of platforms to build across colonies.',
        detail: 'Quantities size either shipyard slipway tasks or industrial station projects for the full batch.',
        anchor: 'shipyards.platform-paths.controls',
      },
      {
        title: 'Shipyard versus station comparison rules',
        body: 'Contrast a shipyard task (one task for each platform, queueing beyond free slipways) with an industrial station project sharing construction factories.',
        detail: 'Station projects scale by the factory capacity a project takes and what the race has not researched or cannot fit on an orbital yard. A build with zero progress is flagged as makes no progress.',
        anchor: 'shipyards.platform-paths.comparison',
      },
      {
        title: 'Colony table',
        body: 'Inspect rank, build time, BP, total and short minerals, labour held, and the capacity it occupies at each colony.',
        detail: 'Shortfall columns highlight the minerals the colony lacks for the batch, while time and BP reflect current shipyard and factory rates plus any retool delay.',
        anchor: 'shipyards.platform-paths.table',
      },
    ],
    terms: ['slipway', 'build-points', 'production-capacity', 'mineral-shortage', 'workers', 'estimated-output'],
  },
  {
    id: 'shipyards.running',
    title: 'Running refits and retools',
    subtitle: 'Monitor in-progress refit tasks and yard retools with stored versus rule costs.',
    cards: [
      {
        title: 'Active refits and retools table',
        body: 'Track active yard refits and retool orders, compare stored cost against rule cost, and click Show this refit above to inspect a refit pair.',
        detail: 'A refit time left covers every ship the task still builds over the colony shipyard rate, whereas a retool divides its remaining points across the yard slipways scaled by operations.',
        anchor: 'shipyards.running.table',
      },
    ],
    terms: ['refit', 'retool', 'build-points', 'estimated-output'],
  },
])

export const SHIPYARDS_ANCHORS = freezeContent({
  'shipyards.yards.controls': { component: 'pages/shipyards.vue', reason: 'Shown in the Yards view.' },
  'shipyards.yards.table': { component: 'pages/shipyards.vue', reason: 'Shown in the Yards view.' },
  'shipyards.growth.controls': { component: 'pages/shipyards.vue', reason: 'Shown in the Growth view.' },
  'shipyards.growth.table': { component: 'pages/shipyards.vue', reason: 'Shown in the Growth view.' },
  'shipyards.refit-matrix.controls': { component: 'pages/shipyards.vue', reason: 'Shown in the Refits view.' },
  'shipyards.refit-matrix.table': { component: 'pages/shipyards.vue', reason: 'Shown in the Refits view.' },
  'shipyards.selected-refit.pickers': { component: 'pages/shipyards.vue', reason: 'Shown in the Refits view.' },
  'shipyards.selected-refit.breakdown': { component: 'pages/shipyards.vue', reason: 'Shown in the Refits view when both classes are selected.' },
  'shipyards.selected-refit.components': { component: 'pages/shipyards.vue', reason: 'Shown in the Refits view when both classes are selected.' },
  'shipyards.class-yards.controls': { component: 'pages/shipyards.vue', reason: 'Shown in the Class to yards view.' },
  'shipyards.class-yards.table': { component: 'pages/shipyards.vue', reason: 'Shown in the Refits and Class to yards views.' },
  'shipyards.platform-paths.controls': { component: 'components/shipyards/PlatformPaths.vue', reason: 'Shown in the Class to yards view.' },
  'shipyards.platform-paths.comparison': { component: 'components/shipyards/PlatformPaths.vue', reason: 'Shown in the Class to yards view when a platform class is selected.' },
  'shipyards.platform-paths.table': { component: 'components/shipyards/PlatformPaths.vue', reason: 'Shown in the Class to yards view when colonies exist.' },
  'shipyards.running.table': { component: 'pages/shipyards.vue', reason: 'Shown in Refits or Class to yards when any refit or retool is running.' },
})
