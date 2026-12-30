import { admitTopics, freezeContent } from './registration'

export const SHIPYARDS_TOPICS = admitTopics('shipyards', [
  {
    id: 'shipyards.yards',
    title: 'Shipyards',
    subtitle: 'Filter shipyards, expand a yard to list its tasks, and check slipway pricing.',
    cards: [
      {
        title: 'Filters and colony focus',
        body: 'Toggle [[ui:Free slipway only]] or search the list by yard or colony name.',
        detail: 'Expanding a shipyard row lists every slipway task, with links to [[ui:Production Recap]] for the colony and [[ui:Propulsion Planner]] for the class.',
        anchor: 'shipyards.yards.controls',
      },
      {
        title: 'Tasks, light yards, and slipway price',
        body: 'Inspect yard type, capacity, slipways, current upgrades or retools, and the BP cost of adding a slipway.',
        detail: 'Slipway price equals capacity over 500 tons times 120 times the race shipyard operations factor, at a tenth for commercial and repair yards. Light yards hold no class tooling and accept any class within their capacity, while ship-based yards cannot expand or retool. Repeating tasks display how many ships remain to build including the current hull, with remaining time covering them all.',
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
        body: 'Compare BP costs and durations across adding a slipway, discrete capacity steps, and reaching the continual target. A commercial or repair yard pays a tenth.',
        detail: 'Add-slipway price is capacity over 500 tons times 120 times the operations factor.',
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
        body: 'Keep [[ui:Within 20% of the size]] active for near-size pairs, filter with [[ui:Classes with ships]] or [[ui:Hide obsolete]], or search class names.',
        detail: 'Each cell shows time, cost shares S and T against the source and target classes, and counts of yards able to start or retool. Full BP cost appears in each cell tooltip and in [[ui:Selected refit]] below.',
        anchor: 'shipyards.refit-matrix.controls',
      },
      {
        title: 'Refit matrix cells',
        body: 'Click any priced pair in the matrix to load that source-to-target refit into [[ui:Selected refit]] and [[ui:Yards for the selected refit]].',
        detail: 'Each cell is directional (row From to column To) because only the added components are paid for and removed ones give no credit, and reports counts of yards ready to start versus requiring a retool.',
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
        title: 'From class, To class, and swap pickers',
        body: 'Pick [[ui:From class]] and [[ui:To class]] directly, or click the swap button between them to reverse the refit direction.',
        detail: '[[ui:Selected refit]] inspects one direction ([[ui:From class]] to [[ui:To class]]) at a time; swapping reverses the direction so cost and mineral differences can be compared. A link from the [[ui:Class Planner]] puts an alternative of a saved plan in one of the pickers as a hypothetical class.',
        anchor: 'shipyards.selected-refit.pickers',
      },
      {
        title: 'Cost breakdown and minerals',
        body: 'Read the refit BP cost, its share of the source class\'s cost and of the target class\'s cost, mineral totals, and existing ships that match the source class.',
        detail: 'Refit cost equals added components cost times 1.2 plus a further share of it equal to the absolute size difference over the source class size.',
        anchor: 'shipyards.selected-refit.breakdown',
      },
      {
        title: 'Component differences',
        body: 'Review every component the two classes differ in: its count in each class, the change and the BP it adds.',
        anchor: 'shipyards.selected-refit.components',
      },
    ],
    terms: ['refit', 'build-points', 'ton', 'estimated-output'],
  },
  {
    id: 'shipyards.class-yards',
    title: 'Yards for a class or refit',
    subtitle: 'See which shipyards can take the chosen work, how long a refit takes at each and what a retool costs.',
    cards: [
      {
        title: 'Work and class scope',
        state: (s) => {
          if (s.view === 'refits') return { body: 'Every shipyard is judged against the refit chosen in [[ui:Selected refit]] above.', detail: 'Under [[ui:Refits]], both work kind and classes come directly from [[ui:Selected refit]] without extra pickers here.' }
          return { body: 'Choose [[ui:Build]], [[ui:Refit to]], or [[ui:Repair]] alongside the target class (and source class for [[ui:Refit to]]) to test every shipyard.', detail: 'Under [[ui:Class to yards]], switching work kind changes capacity, tooling, and retooling checks.' }
        },
        anchor: 'shipyards.class-yards.controls',
      },
      {
        title: 'Yard eligibility and retool cost',
        body: 'Compare status badges ([[ui:Can take it]], [[ui:Once designed]] or what else a hypothetical class waits for, [[ui:Busy: every slipway working]], [[ui:Retool first]], [[ui:Cannot]], [[ui:Not covered]], [[ui:Not known]]), the refit time at each yard, and the retool\'s BP and time.',
        detail: 'Retool cost equals the lesser of the refit cost and the target class cost, scaled by slipways and the race shipyard operations factor. Light yards accept any class within their capacity with no tooling needed. A class that is obsolete, a shipping line\'s, larger than the capacity or not commercial at a commercial yard cannot be taken, except by the yard already tooled for it, which lists it with a note; a class with prototype components is never taken. A yard with no tooled class takes any eligible class immediately at no retool cost.',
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
        body: 'Select a platform or station class and set the number of platforms to build.',
        detail: 'The number sets how many shipyard tasks a yard gets, one for each platform, or how large the one station project is.',
        anchor: 'shipyards.platform-paths.controls',
      },
      {
        title: 'Shipyard versus station comparison rules',
        body: 'Contrast a shipyard task (one task for each platform, queueing beyond free slipways) with an industrial station project sharing construction factories.',
        detail: 'A station project\'s time is worked out on the share of the colony\'s construction capacity that its other projects leave free. The colony needs a spaceport, the class must have no armour, and a component the race has not researched must already be in the colony\'s stock for the whole batch. A path that can never finish is marked [[ui:Makes no progress]].',
        anchor: 'shipyards.platform-paths.comparison',
      },
      {
        title: 'Colony table',
        body: 'Inspect each path\'s status, build time, BP, total and short minerals, labour held, and the capacity it takes.',
        detail: 'The [[ui:Minerals]] column lists what the colony is short of for the batch. The time is worked out at the colony\'s shipyard and construction rates today and includes a retool where the yard needs one; BP is what is left to build after the colony\'s stored components.',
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
        body: 'Track active yard refits and retool orders, compare stored cost against rule cost, and click the eye button beside a refit\'s target class to inspect a refit pair.',
        detail: 'A refit\'s time left covers every ship left in the task at the colony\'s shipyard rate for the class. A retool\'s time left is its build points left divided by the product of the yard\'s modification rate and its number of slipways.',
        anchor: 'shipyards.running.table',
      },
    ],
    terms: ['refit', 'retool', 'build-points', 'estimated-output'],
  },
  {
    id: 'shipyards.readiness',
    title: 'Class readiness',
    subtitle: 'Compare the ways each shipyard can start building a class, by day, cost and ships a year.',
    cards: [
      {
        title: 'Class and extra slipways',
        body: 'Choose the [[ui:Class]] to build and how many [[ui:Extra slipways]] that alternative adds. [[ui:Hide yards that cannot take it]] keeps only the yards that can build it now or after some work.',
        detail: 'Extra slipways are added one after another, since a yard has one activity at a time.',
        anchor: 'shipyards.readiness.controls',
      },
      {
        title: 'Start days and blockers',
        body: 'Each yard shows whether it can start [[ui:As it stands]] and its [[ui:Earliest start]]. Expand a yard to compare the alternatives and see what holds its slipways.',
        detail: 'A free slipway counts only at a yard that takes the class. A paused task keeps its slipway, and an automatic refit keeps taking ships, so neither has a day it frees. A hypothetical class never starts at once: its days count from today as if it were designed in the game today, and it has none while one of its parts is still to be designed and researched. If a step has no known end, the alternative shows [[ui:No known day]] and names the step. [[ui:Ships a year]] counts only the slipways with a known release.',
        anchor: 'shipyards.readiness.table',
      },
      {
        title: 'Yard work and running tasks',
        body: 'Slipway tasks run at full rate during any growth or retool, and new ones can start. The old tooling holds until the retool completes.',
        detail: 'Work on the yard waits for its activity in progress. The times listed under an alternative add up to its start day. Later marks work the start does not wait for, whenever it completes. Growth comes before a retool, which lists only classes that fit. A retool ends a running batch early if the yard no longer lists its class: the ship in hand is finished and the rest are not started. Yard work takes as much wealth as BP, and half as much each of Duranium and Neutronium.',
      },
    ],
    terms: ['slipway', 'retool', 'build-points', 'estimated-output'],
  },
  {
    id: 'shipyards.batches',
    title: 'Release batches',
    subtitle: 'Keep the refits that wait for research and follow the technology, components, refit and yard of each.',
    cards: [
      {
        title: 'Making a batch',
        body: 'Name the batch, select the class to refit from, the number of ships and the technologies it waits for. [[ui:Refit to]] can stay empty until the new class is designed. Technologies kept as research goals are listed first.',
        detail: 'Batches are kept locally for the race on this branch, and an unfinished form is still there after another page is opened. A batch saved at a later game time than the open save is listed but not worked out until [[ui:Use on this save]] is selected.',
        anchor: 'shipyards.batches.editor',
      },
      {
        title: 'Four separate states',
        body: '[[ui:Waits for next]] names the first open step, and its icon shows whether there is something to do now, something to wait for, a block or a gap in the save. [[ui:Technology]] is met only once every technology is researched: a running or queued project is not enough. Expand a batch to see each technology.',
        detail: '[[ui:Components]] looks for a ship component designed from each technology and asks for a review while there is none, even when the research is done. A production rate or a missile technology has no ship component to wait for. A few technologies only set limits in the component designer. The save does not record which designs rely on them, so their state is not known.',
        anchor: 'shipyards.batches.table',
      },
      {
        title: 'Refit, yard and fleet',
        body: '[[ui:Refit]] shows whether the two classes can be refitted at any shipyard and the cost of one ship. [[ui:Yard]] shows when the first shipyard that takes the refit can start on the target class.',
        detail: 'The yard date starts from today and does not wait for the research. Where the yard needs a retool, more capacity or another slipway first, that work is the next step and the date counts from ordering it today. The research time is not known, because the queue does not fix which scientists and labs each technology gets. The number of ships of the class comes from the open save, so a batch larger than the fleet says so.',
      },
    ],
    terms: ['research-project', 'research-points', 'refit', 'slipway', 'build-points', 'estimated-output'],
  },
  {
    id: 'shipyards.bridging',
    title: 'Bridging',
    subtitle: 'Find one class to tool a yard for so it can build several designs.',
    cards: [
      {
        title: 'Which classes qualify?',
        body: 'Choose [[ui:Target classes]]. Each target must be 80% to 120% of the bridge size, with a refit from the bridge costing at most a fifth of the bridge class cost.',
        detail: 'Only added components cost BP. Reversing the direction can change both the cost and the limit. The bridge can itself be a target. The test covers tooling, not whether a ship is present or a refit task can start. If no class fits, a hypothetical whole-ton range checks size alone.',
        anchor: 'shipyards.bridging.targets',
      },
      {
        title: 'Preparing a yard',
        body: 'Expand a bridge to compare yards. Each change of tooling or increase in capacity counts once. [[ui:Setup]] adds the direct retool cost to the estimated continual growth cost for the largest hull.',
        detail: 'The comparison prices tooling for the bridge itself. A yard that can already build the bridge as an alternative might not cover its targets. A light yard needs no tooling but cannot expand. A commercial yard requires commercial targets. Work in progress and travel time do not enter the price.',
        anchor: 'shipyards.bridging.results',
      },
    ],
    terms: ['refit', 'retool', 'build-points', 'slipway', 'estimated-output'],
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
  'shipyards.readiness.controls': { component: 'components/shipyards/ClassReadiness.vue', reason: 'Shown in the Readiness view.' },
  'shipyards.readiness.table': { component: 'components/shipyards/ClassReadiness.vue', reason: 'Shown in the Readiness view when a class is selected.' },
  'shipyards.batches.editor': { component: 'components/shipyards/ReleaseBatches.vue', reason: 'Shown in the Batches view while a batch is edited.' },
  'shipyards.batches.table': { component: 'components/shipyards/ReleaseBatches.vue', reason: 'Shown in the Batches view when a batch is saved.' },
  'shipyards.bridging.targets': { component: 'components/shipyards/ShipyardBridging.vue', reason: 'Shown in the Bridging view.' },
  'shipyards.bridging.results': { component: 'components/shipyards/ShipyardBridging.vue', reason: 'Shown when target classes are selected.' },
})
