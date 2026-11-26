import { admitTopics, freezeContent } from './registration'

export const PROPULSION_TOPICS = admitTopics('propulsion', [
  {
    id: 'propulsion.toolbar',
    title: 'Propulsion search controls',
    subtitle: 'Set hull, target speed, range or endurance, engine limits, and tech levels.',
    cards: [
      {
        title: 'Hull and performance targets',
        body: 'Enter the hull without engines and fuel or pick a Saved class, then set Speed at least, the Range or Endurance goal, and the Cruise power.',
        detail: 'Choosing a saved class copies its hull without engines and fuel and populates its mounted engines for comparison. Changing any target runs the search again.',
        anchor: 'propulsion.toolbar.inputs',
      },
      {
        title: 'Engines menu filters and stepping',
        body: 'Limit the search by engine kind, fewest and most engines, maximum share of the finished ship held by engines and tanks, or a single researched Engine tried.',
        detail: 'An owned engine fixes size, thrust, and fuel use so only its count is searched. Sizes step by 0.1 HS to 10 HS, 0.25 HS to 20 HS, and 1 HS above, and thrust steps by 0.05; turning on researched-limit stepping tries any limit falling between steps once.',
        anchor: 'propulsion.toolbar.engines',
      },
      {
        title: 'Tech menu levels',
        body: 'Each line starts at the level the race designs with, or choose an earlier researched level or a hypothetical next level.',
        detail: 'Selecting a hypothetical next tech level marks every result built on it, and a missing prerequisite is stated next to the affected line.',
        anchor: 'propulsion.toolbar.tech',
      },
    ],
    terms: ['hull-space', 'speed', 'range-endurance', 'engine-power', 'fuel-litres'],
  },
  {
    id: 'propulsion.sets',
    title: 'Propulsion sets',
    subtitle: 'Compare candidate engine and tank sets and inspect the selected set.',
    cards: [
      {
        title: 'Ranked sets and expanded details',
        body: 'Click a row to select a set for the panels below, expand a row to inspect its engine and stock fuel tanks, or export the table to CSV.',
        detail: 'Sets rank by the least HS taken by engines and tanks, then the least BP cost, then higher speed. An engine of 25 HS or more at thrust 0.5 or less is commercial; any other is military. Speed equals total engine power over finished-ship size in HS times 1,000, floored and capped at 270,000 km/s, including fuel tanks in finished-ship size. Saved classes agree when the save stores the same speed.',
        anchor: 'propulsion.sets.table',
      },
      {
        title: 'Status basis',
        body: 'Read the confirmation basis for the currently selected propulsion set.',
        detail: 'Marks beside speed, burn, range, endurance, and BP distinguish confirmed, estimated, assumed, and unavailable values across both the table and the CSV export.',
        anchor: 'propulsion.sets.basis',
      },
    ],
    terms: ['engine-power', 'speed', 'hull-space', 'build-points', 'estimated-output'],
  },
  {
    id: 'propulsion.mission-brief',
    title: 'Mission brief',
    subtitle: 'Judge alternatives against role limits and order passing candidates by priority.',
    cards: [
      {
        title: 'Requirements and presets',
        body: 'Load a starting preset or define size, speed, range, endurance, cargo, hangar, deployment, and classification limits.',
        detail: 'Presets offer starting guidance rather than game rules, using 50 tons per HS. A brief saves for the selected race across every campaign branch.',
        anchor: 'propulsion.mission-brief.requirements',
      },
      {
        title: 'Preferences',
        body: 'Add preference metrics and toggle Min or Max direction to rank alternatives within the same requirement verdict.',
        detail: 'Preferences apply in listed order within a verdict and never promote an alternative past a failed requirement.',
        anchor: 'propulsion.mission-brief.preferences',
      },
      {
        title: 'Verdict table',
        body: 'Inspect how each search alternative and the saved class score across every requirement: meets, open, fails, or no requirement.',
        detail: 'When a requirement passes, fails, or lacks data, the row shows found versus required values and the reason. A propulsion set answers cargo, hangar, and deployment only as unknown and answers classification only when an engine is military, while a saved class uses stored values.',
        anchor: 'propulsion.mission-brief.results',
      },
    ],
    terms: ['hull-space', 'ton', 'speed', 'range-endurance', 'deployment-time', 'estimated-output'],
  },
  {
    id: 'propulsion.trade-off',
    title: 'Trade-off',
    subtitle: 'Visualise hull share against speed or range across non-dominated sets.',
    cards: [
      {
        title: 'Metric and view switches',
        body: 'Switch between Speed and Range metrics and between the scatter Chart and the Table view.',
        detail: 'The Table view provides the exact values behind every charted point, placing the saved class first.',
        anchor: 'propulsion.trade-off.controls',
      },
      {
        title: 'Pareto frontier and status marks',
        state: (s) => {
          if (s.rangeMode === 'range') return { body: 'Shows sets that no other candidate beats on both smaller propulsion share and higher speed or range.', detail: 'Under a Range goal, every set already clears the target, so range variations reflect whole-tank rounding. Saved-class speed, range, and BP carry Confirmed marks when rule and save agree; designed-set BP is marked Estimated.' }
          return { body: 'Shows sets that no other candidate beats on both smaller propulsion share and higher speed or range.', detail: 'Under an Endurance goal, range follows the resulting cruise burn; without a fuel target, range stays unavailable. Saved-class speed, range, and BP carry Confirmed marks when rule and save agree; designed-set BP is marked Estimated.' }
        },
        anchor: 'propulsion.trade-off.view',
      },
    ],
    terms: ['hull-space', 'speed', 'range-endurance', 'build-points', 'estimated-output'],
  },
  {
    id: 'propulsion.efficient',
    title: 'Efficient sets',
    subtitle: 'Compare sets across multiple unweighted least-or-most objectives.',
    cards: [
      {
        title: 'Axis toggles',
        body: 'Toggle Least, Most, or Off for BP, propulsion tonnage, speed, range, endurance, and payload.',
        detail: 'Changing any axis runs the search again. Payload equals the hull without engines or fuel, so it stays constant across one search and never separates sets.',
        anchor: 'propulsion.efficient.axes',
      },
      {
        title: 'Efficient front table',
        body: 'Review every set that meets the targets and is not beaten across all selected axes, expanding rows for tied candidates.',
        detail: 'Comparison evaluates every set tried by the search up to a 2,000-set cap without adding scores across axes. Sets missing any selected axis drop out and are counted in the summary note, and tied sets group under the first found.',
        anchor: 'propulsion.efficient.table',
      },
    ],
    terms: ['build-points', 'ton', 'speed', 'range-endurance', 'hull-space', 'estimated-output'],
  },
  {
    id: 'propulsion.fuel-tanks',
    title: 'Fuel tanks',
    subtitle: 'Inspect stock fuel tank packing for the selected propulsion set.',
    cards: [
      {
        title: 'Tank package breakdown',
        body: 'Lists the researched stock tanks selected to carry the fuel required by the active set and target.',
        detail: 'Packing uses the planner rule rather than an official game rule: fewest total HS holding the litres within tolerance, then fewest BP, then fewest tanks, so several smaller tanks can beat one large tank. Whole tanks add spare litres, and a range target is satisfied at the finished-ship speed including tanks.',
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
        detail: 'Burn scales proportionally with power fraction, so throttling down extends endurance while leaving total range unchanged. Range equals fuel divided by full-power burn times speed times 3,600.',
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
        body: 'Lists self-carrying military and commercial jump drives sized to fit the finished ship and states how many squadron ships each moves.',
        detail: 'A military drive sizes as ship HS divided by efficiency times the larger of 1 and the fourth root of ship HS over 20. Cost equals ship HS divided by efficiency times squadron size and radius multipliers times 5; crew is twice the military-equivalent size rounded, and HTK is its floored square root before the commercial fivefold. A commercial drive multiplies size and squadron capacity by five. Sizing uses the chosen efficiency tech level (defaulting to the game pick) together with default squadron size and radius techs, starting from rounded-up hull HS (or a fifth for commercial) and stepping by 1 HS until self-carrying, leaving armour unchanged.',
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
