import { admitTopics, freezeContent } from './registration'

export const PROPULSION_TOPICS = admitTopics('propulsion', [
  {
    id: 'propulsion.toolbar',
    title: 'Propulsion search controls',
    subtitle: 'Set hull, target speed, range or endurance, engine limits, and tech levels.',
    cards: [
      {
        title: 'Hull and performance targets',
        body: 'Enter the [[ui:Hull without engines and fuel]] or pick a [[ui:Saved class]], then set [[ui:Speed at least]], the [[ui:Range]] or [[ui:Endurance]] goal, and the [[ui:Cruise power]].',
        detail: 'Choosing a saved class copies its hull without engines and fuel and lists the class, with the engines it mounts, as the first row of the table for comparison. Changing any target runs the search again.',
        anchor: 'propulsion.toolbar.inputs',
      },
      {
        title: 'Engines menu filters and stepping',
        body: 'Limit the search by engine kind, fewest and most engines, maximum share of the finished ship held by engines and tanks, or a single researched [[ui:Engine]].',
        detail: 'Picking an [[ui:Engine]] the race already has fixes the size, thrust and fuel use, so only the number of engines is searched. Sizes step by 0.1 HS to 10 HS, 0.25 HS to 20 HS, and 1 HS above, and thrust steps by 0.05; turning on [[ui:Try a researched limit between two steps]] tries any limit falling between steps once.',
        anchor: 'propulsion.toolbar.engines',
      },
      {
        title: 'Tech menu levels',
        body: 'Each line starts at the level the race designs with; an earlier researched level or a hypothetical next level can be chosen instead.',
        detail: 'Selecting a hypothetical next tech level labels every result built on it as [[ui:Hypothetical tech]], and states any missing prerequisite beside the affected line.',
        anchor: 'propulsion.toolbar.tech',
      },
    ],
    terms: ['hull-space', 'speed', 'range-endurance', 'engine-power', 'fuel-litres'],
  },
  {
    id: 'propulsion.research',
    title: 'Engine research',
    subtitle: 'Compare the selected engine with current technology and estimate research time.',
    cards: [
      {
        title: 'Choose a team',
        body: 'Select a [[ui:Research colony]], a free [[ui:Scientist]] and a number of [[ui:Labs]]. Only idle labs count unless [[ui:Reassign labs]] is on.',
        detail: 'Reassignment assumes other projects release the labs first. Pausing a project does not release its labs. This comparison does not change the save.',
        anchor: 'propulsion.research.team',
      },
      {
        title: 'Read the stages',
        body: 'Each selected technology and its unfinished prerequisites count once. Select another row in [[ui:Propulsion sets]] to price a new project for that engine design.',
        detail: 'The final project covers one design, not every copy of the engine. A missing cost or unknown rate leaves the total time unknown. The estimate excludes prototype conversion and construction.',
        anchor: 'propulsion.research.stages',
      },
    ],
    terms: ['research-project', 'research-points', 'engine-power', 'build-points'],
  },
  {
    id: 'propulsion.sets',
    title: 'Propulsion sets',
    subtitle: 'Compare candidate engine and tank sets and inspect the selected set.',
    cards: [
      {
        title: 'Ranked sets and expanded details',
        body: 'Click a row to select a set for the panels below, expand a row to inspect its engine and stock fuel tanks, or export the table to [[ui:CSV]].',
        detail: 'Sets rank by the least HS taken by engines and tanks, then the least BP cost, then higher speed. An engine of 25 HS or more at thrust 0.5 or less is commercial; any other is military. Speed is the total engine power divided by the size of the finished ship in HS, fuel tanks included, times 1,000, rounded down and capped at 270,000 km/s. The speed of a saved class is confirmed when the save stores the same figure.',
        anchor: 'propulsion.sets.table',
      },
      {
        title: 'Status basis',
        body: 'See how far each figure of the selected set is confirmed.',
        detail: 'The status mark beside speed, burn, range, endurance and BP says whether the value is confirmed, estimated, assumed or unavailable, and the CSV gives the same status in a column beside each.',
        anchor: 'propulsion.sets.basis',
      },
    ],
    terms: ['engine-power', 'speed', 'hull-space', 'build-points', 'estimated-output'],
  },
  {
    id: 'propulsion.mission-brief',
    title: 'Mission brief',
    subtitle: 'Judge every alternative against the ship\'s requirements, and order those with the same verdict by the preferences.',
    cards: [
      {
        title: 'Requirements and presets',
        body: 'Load a starting preset or define size, speed, range, endurance, cargo, hangar, deployment, and classification limits.',
        detail: 'A preset is a starting point, not a game rule. Sizes are converted at 50 tons per HS. A brief is saved for the race and is there on every branch of the campaign.',
        anchor: 'propulsion.mission-brief.requirements',
      },
      {
        title: 'Preferences',
        body: 'Pick up to three figures to prefer and set each to [[ui:Min]] or [[ui:Max]]. They order the alternatives that reach the same verdict.',
        detail: 'Preferences apply in listed order within a verdict and never promote an alternative past a failed requirement.',
        anchor: 'propulsion.mission-brief.preferences',
      },
      {
        title: 'Verdict table',
        body: 'The table gives the verdict of every set of the search and of the saved class: [[ui:Meets]], [[ui:Open]], [[ui:Fails]] or [[ui:No requirement]]. A row can be opened to see each requirement.',
        detail: 'Each requirement is shown with the value required, the value found and the reason. A propulsion set has no cargo, hangar or deployment figure, so those stay unknown, and it has a classification only when an engine is military. A saved class uses the values the save stores.',
        anchor: 'propulsion.mission-brief.results',
      },
    ],
    terms: ['hull-space', 'ton', 'speed', 'range-endurance', 'deployment-time', 'estimated-output'],
  },
  {
    id: 'propulsion.trade-off',
    title: 'Trade-off',
    subtitle: 'See how much of the ship the propulsion takes against speed or range, for the sets that no other beats on both.',
    cards: [
      {
        title: 'Metric and view switches',
        body: 'Switch between [[ui:Speed]] and [[ui:Range]], and between the chart and the table.',
        detail: 'The table gives the exact values of every point of the chart, with the saved class first.',
        anchor: 'propulsion.trade-off.controls',
      },
      {
        title: 'Sets no other beats',
        state: (s) => {
          if (s.rangeMode === 'range') return { body: 'The panel shows the sets that no other set beats on both counts: a smaller share of the ship and a higher speed or range.', detail: 'Under a [[ui:Range]] goal, every set already clears the target, so the ranges differ only because fuel tanks come whole. Saved-class speed, range, and BP show as Confirmed when the formula matches the save; designed-set BP is Estimated.' }
          return { body: 'The panel shows the sets that no other set beats on both counts: a smaller share of the ship and a higher speed or range.', detail: 'With an [[ui:Endurance]] goal, the range follows from the fuel that endurance needs at [[ui:Cruise power]]. With no target there is no fuel, and the range is unavailable. Saved-class speed, range, and BP show as Confirmed when the formula matches the save; designed-set BP is Estimated.' }
        },
        anchor: 'propulsion.trade-off.view',
      },
    ],
    terms: ['hull-space', 'speed', 'range-endurance', 'build-points', 'estimated-output'],
  },
  {
    id: 'propulsion.efficient',
    title: 'Efficient sets',
    subtitle: 'Pick the axes that matter, each as Least or Most, and see the sets that no other set beats on all of them.',
    cards: [
      {
        title: 'Axis toggles',
        body: 'Toggle [[ui:Least]], [[ui:Most]], or [[ui:Off]] for [[ui:BP]], [[ui:Propulsion tonnage]], [[ui:Speed]], [[ui:Range]], [[ui:Endurance]], and [[ui:Payload]].',
        detail: 'Changing any axis runs the search again. Payload equals the hull without engines or fuel, so it stays constant across one search and never separates sets.',
        anchor: 'propulsion.efficient.axes',
      },
      {
        title: 'Efficient front table',
        body: 'The table lists every set that meets the targets and that no other set beats on all the axes picked. A row can be expanded to see the sets tied with it.',
        detail: 'Every set that meets the targets is compared, and the table holds at most 2,000 sets; a comparison cut at that limit is marked [[ui:Provisional]]. A set is beaten only when another is at least as good on every axis and better on one, and nothing is added up into a score. A set with no figure on a picked axis takes no part and is counted in the note above the table, and tied sets are listed under the first one found.',
        anchor: 'propulsion.efficient.table',
      },
    ],
    terms: ['build-points', 'ton', 'speed', 'range-endurance', 'hull-space', 'estimated-output'],
  },
  {
    id: 'propulsion.fuel-tanks',
    title: 'Fuel tanks',
    subtitle: 'See the stock fuel tanks that carry the fuel of the selected set.',
    cards: [
      {
        title: 'Tank package breakdown',
        body: 'The table lists the researched stock tanks chosen to carry the fuel the selected set needs for its target.',
        detail: 'The game has no packing rule, so the planner uses its own: the fewest HS that hold the litres, then the fewest BP, then the fewest tanks, so several small tanks can beat one large one. Tanks come whole, so some litres are spare, and a range target is met at the speed of the finished ship with its tanks.',
        anchor: 'propulsion.fuel-tanks.table',
      },
    ],
    terms: ['fuel-litres', 'hull-space', 'build-points', 'estimated-output'],
  },
  {
    id: 'propulsion.burn',
    title: 'Burn and endurance',
    subtitle: 'Compare hourly fuel consumption, range, and endurance across power settings.',
    cards: [
      {
        title: 'Power settings table',
        body: 'Shows hourly burn, range, and endurance for the selected set at full power, half power, and the chosen cruise power.',
        detail: 'Burn is proportional to power, so throttling down extends endurance while leaving total range unchanged. Range is the hours the fuel lasts at full power, times the speed in km/s, times 3,600.',
        anchor: 'propulsion.burn.table',
      },
    ],
    terms: ['engine-power', 'fuel-litres', 'range-endurance', 'speed', 'estimated-output'],
  },
  {
    id: 'propulsion.jump-drive',
    title: 'Jump drive',
    subtitle: 'Inspect automatic military and commercial jump drive designs for the finished hull.',
    cards: [
      {
        title: 'Drive sizing and squadron limits',
        body: 'The table lists a military and a commercial jump drive, each sized to move the finished ship with the drive aboard, and the note under it gives the squadron limits of the design.',
        detail: 'The size of a military drive is ship HS / (efficiency × the larger of 1 and the fourth root of (ship HS / 20)). Its cost is ship HS / efficiency × the squadron size multiplier × the squadron radius multiplier × 5. Its crew is twice its size, rounded, and its HTK is the square root of its size, rounded down. A commercial drive is five times the size and moves a ship five times as large; its crew and HTK come from the size before the five times. The design uses the jump drive efficiency level chosen in [[ui:Tech]], which starts at the game\'s pick, and the default squadron size and radius techs. It designs for the hull\'s HS rounded up (a fifth of that for a commercial drive) and raises that by 1 HS until the drive can move the hull with the drive aboard. The armour is left as it is.',
        anchor: 'propulsion.jump-drive.table',
      },
    ],
    terms: ['jump-point', 'hull-space', 'build-points', 'estimated-output'],
  },
])

export const PROPULSION_ANCHORS = freezeContent({
  'propulsion.toolbar.inputs': { component: 'pages/propulsion.vue', reason: 'Always shown once Propulsion Planner inputs load.' },
  'propulsion.toolbar.engines': { component: 'pages/propulsion.vue', reason: 'Always shown once Propulsion Planner inputs load.' },
  'propulsion.toolbar.tech': { component: 'pages/propulsion.vue', reason: 'Always shown once Propulsion Planner inputs load.' },
  'propulsion.research.team': { component: 'components/planner/EngineResearch.vue', reason: 'Shown for an engine technology choice that needs research.' },
  'propulsion.research.stages': { component: 'components/planner/EngineResearch.vue', reason: 'Shown for the selected technology path and engine design.' },
  'propulsion.sets.table': { component: 'pages/propulsion.vue', reason: 'Always shown in Propulsion sets once inputs load.' },
  'propulsion.sets.basis': { component: 'pages/propulsion.vue', reason: 'Shown when a propulsion set row is selected.' },
  'propulsion.mission-brief.requirements': { component: 'components/planner/MissionBriefPanel.vue', reason: 'Always shown inside Mission brief once inputs load.' },
  'propulsion.mission-brief.preferences': { component: 'components/planner/MissionBriefPanel.vue', reason: 'Always shown inside Mission brief once inputs load.' },
  'propulsion.mission-brief.results': { component: 'components/planner/MissionBriefPanel.vue', reason: 'Always shown inside Mission brief once inputs load.' },
  'propulsion.trade-off.controls': { component: 'pages/propulsion.vue', reason: 'Always shown in the Trade-off panel head.' },
  'propulsion.trade-off.view': { component: 'pages/propulsion.vue', reason: 'Always shown in the Trade-off panel body.' },
  'propulsion.efficient.axes': { component: 'pages/propulsion.vue', reason: 'Always shown in Efficient sets once inputs load.' },
  'propulsion.efficient.table': { component: 'pages/propulsion.vue', reason: 'Shown when at least two axes are active and search is not running.' },
  'propulsion.fuel-tanks.table': { component: 'pages/propulsion.vue', reason: 'Shown when a propulsion set is selected.' },
  'propulsion.burn.table': { component: 'pages/propulsion.vue', reason: 'Shown when a propulsion set is selected.' },
  'propulsion.jump-drive.table': { component: 'pages/propulsion.vue', reason: 'Shown when a propulsion set is selected and jump drive sizing succeeds.' },
})
