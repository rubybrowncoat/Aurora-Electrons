import { admitTopics, freezeContent } from './registration'

export const MISSILE_DESIGNER_TOPICS = admitTopics('missile-designer', [
  {
    id: 'missile-designer.scenario',
    title: 'Baseline and scenario',
    subtitle: 'Pin a saved missile as baseline, seed alternatives, and set engagement conditions.',
    cards: [
      {
        title: 'Baseline pin and seed controls',
        body: 'Select a saved missile as the baseline, create alternatives with [[ui:Seed from baseline]] or [[ui:Blank design]], or pick one via [[ui:Add a saved missile as an alternative]].',
        detail: 'A baseline preserves the figures stored in the save, while alternatives start either as copies of an existing missile or from empty inputs.',
        anchor: 'missile-designer.scenario.baseline',
      },
      {
        title: 'Hit-chance and sensor scenario fields',
        body: 'Set [[ui:Target speed]], [[ui:Target missile jammer]], [[ui:Tactical modifier]], [[ui:Point-defence figure (planner)]], and [[ui:Target signature]] (in HS).',
        detail: '[[ui:Target speed]], [[ui:Target missile jammer]], and [[ui:Tactical modifier]] are shared with [[ui:Designed Tech]], so a change on either page shows on both. The [[ui:Planner figure]] is the warhead damage times the hit chance times (1 − Point-defence figure / missile speed), and [[ui:Target signature]] sets how far the missile\'s own active sensor reaches against the target.',
        anchor: 'missile-designer.scenario.fields',
      },
    ],
    terms: ['speed', 'sensor-jammer', 'hull-space', 'estimated-output'],
  },
  {
    id: 'missile-designer.tech',
    title: 'Tech levels',
    subtitle: 'Override missile tech lines with earlier researched levels or a hypothetical next level.',
    cards: [
      {
        title: 'Tech line selectors',
        body: 'Adjust any missile tech line from the level the race holds to another researched level or the unresearched next tech level.',
        detail: 'Any design using an unresearched level is labelled [[ui:Hypothetical tech]]. A missile engine is designed at the thrust modifier typed for the missile, and its fuel use is boosted when that is above the race\'s greatest thrust modifier. A ship engine\'s least thrust modifier and largest size do not apply. [[ui:Typed tech]] on an alternative replaces these lines.',
        anchor: 'missile-designer.tech.lines',
      },
    ],
    terms: ['engine-power', 'fuel-litres', 'electronic-hardening', 'estimated-output'],
  },
  {
    id: 'missile-designer.comparison',
    title: 'Comparison',
    subtitle: 'Compare the saved baseline against alternatives side by side.',
    cards: [
      {
        title: 'Columns, units, and agreement',
        body: 'Inspect [[ui:Inputs]], calculated [[ui:Figures]], and the [[ui:Options the designer does not build]] side by side, or export the table with [[ui:Copy summary]].',
        detail: 'The column of a saved missile shows each value the save stores beside the value the rules give from the tech levels the race holds. The two agree when one of those levels gives the stored value. A missile\'s size is the sum of its parts in MSP, raised to 1 MSP when smaller (5 MSP for a ship decoy) and cut to the size limit when one is set. For a saved missile, the hit chance and the planner figure use the speed and warhead the rules give, not the stored ones.',
        anchor: 'missile-designer.comparison.table',
      },
    ],
    terms: ['speed', 'range-endurance', 'hull-space', 'build-points', 'estimated-output'],
  },
  {
    id: 'missile-designer.alternatives',
    title: 'Alternatives',
    subtitle: 'Edit the parts, sizes and options of each alternative.',
    cards: [
      {
        title: 'Alternative draft editors',
        body: 'Tune each alternative\'s name, engine count and size, fuel, warhead, sensors, and options, or switch between [[ui:Tech of the page]] and [[ui:Typed tech]].',
        detail: 'Text that is not a number stays in its field with an error and is never read as 0. An option that needs a tech level the design does not have is not applied, and no figure is shown for that alternative. A second stage, a ship decoy and an enhanced radiation warhead are carried over from the design an alternative was seeded from, and cannot be changed here. A ground attack pod, which the game no longer designs, is shown only on a saved design that stores one.',
        anchor: 'missile-designer.alternatives.drafts',
      },
    ],
    terms: ['engine-power', 'fuel-litres', 'electronic-hardening', 'estimated-output'],
  },
  {
    id: 'missile-designer.optimiser',
    title: 'Missile optimiser',
    subtitle: 'Search for the missile that best meets a goal within the limits set, and add the best results as alternatives.',
    cards: [
      {
        title: 'Goals, constraints, and search',
        body: 'Pick a [[ui:Goal]], set a [[ui:Size limit]] and any limits wanted on BP, range, speed and hit chance, and run [[ui:Optimise]] or [[ui:Match the baseline]].',
        detail: 'Every candidate is designed with the tech levels of the page, and its hit chance is worked out against the scenario. A missile with a second stage or a ship decoy has no hit chance, and a missile with no warhead is left out of the [[ui:Cheapest per warhead]] goal.',
        anchor: 'missile-designer.optimiser.inputs',
      },
      {
        title: 'Decoy timing',
        body: 'Choose [[ui:Match decoy arrival]] and pin a saved offensive missile as the baseline. Set [[ui:Launch distance]] within reach of both missiles. [[ui:Speed tolerance]] and [[ui:Range tolerance]] allow percentage differences either side of the saved figures.',
        detail: 'The [[ui:Unarmed companion]] uses only engines and fuel at researched levels. The arrival gap is the absolute difference in flight times, assuming simultaneous launches at constant speed. Lower BP breaks a tie, then smaller size, then candidate ID. A [[ui:Ship decoy]] has no powered flight. Onboard ECM decoys travel with the missile carrying them.',
      },
      {
        title: 'Best candidates and efficient front',
        body: 'The best candidates are listed beside the efficient front, the candidates that no other beats on every compared figure. The best can be added as alternatives with [[ui:Nominate the best]], and the result exported with [[ui:Copy]] or [[ui:CSV]].',
        detail: 'The efficient front keeps up to 2,000 candidates within the limits that no other candidate beats on every compared figure. Use [[ui:Compare results]] to check the ranked designs against the saved missile. [[ui:Export CSV]] includes all matching rows. [[ui:Export JSON]] keeps the complete list and the search inputs for [[ui:Open JSON]]. A stopped search stays incomplete.',
        anchor: 'missile-designer.optimiser.results',
      },
    ],
    terms: ['speed', 'range-endurance', 'build-points', 'estimated-output'],
  },
  {
    id: 'missile-designer.launcher',
    title: 'Launcher coverage',
    subtitle: 'Compare the reach of the launching ship\'s missile fire control and search sensor, saved or typed, with the missile\'s own sensor and range.',
    cards: [
      {
        title: 'Ship sensor and fire control coverage',
        body: 'Compare the launching ship\'s search sensor and missile fire control against the missile\'s own sensor and range.',
        detail: 'Detection follows the same rule as [[ui:Sensor Planner]]: a sensor reaches a target at its maximum range, cut by the square of the target\'s signature over the sensor\'s resolution when the signature is the smaller, and multiplied by 0.75 for each level the target\'s sensor jammer is above the sensor\'s ECCM. The reach of the ship\'s sensors and of the missile\'s own sensor are never added together. A missile whose own sensor reaches less than the shot is guided from the ship by its missile fire control.',
        anchor: 'missile-designer.launcher.coverage',
      },
    ],
    terms: ['fire-control', 'sensor-resolution', 'sensor-jammer', 'electronic-hardening', 'estimated-output'],
  },
  {
    id: 'missile-designer.sensor-sizing',
    title: 'Sensor sizing for the target',
    subtitle: 'Size shipboard search sensors and missile fire controls against the scenario signature.',
    cards: [
      {
        title: 'Wanted range and target sensor jammer',
        body: 'Type a [[ui:Wanted range]] and a [[ui:Target sensor jammer]]; left blank, they are the baseline missile\'s range and the jammer of [[ui:Launcher coverage]]. The panel also links to [[ui:Sensor Planner]]\'s [[ui:Active]] mode.',
        detail: 'The sizing uses the race\'s sensor tech levels, listed after [[ui:Tech in effect]]: the game\'s pick for each line, or a hypothetical level where one was chosen for the sensors. The missile lines of [[ui:Tech levels]] have no effect on it.',
        anchor: 'missile-designer.sensor-sizing.inputs',
      },
      {
        title: 'Resolution sizing table',
        body: 'Compare the smallest search sensor and missile fire control at each legal resolution for the wanted range and scenario signature.',
        detail: 'Changing range or sensor jammer here leaves [[ui:Baseline, a saved missile]] and [[ui:Launcher coverage]] untouched. [[ui:Sensor Planner]] adds sizing by hull tonnage or class, saved-pair comparison, and hardening trade-offs.',
        anchor: 'missile-designer.sensor-sizing.table',
      },
    ],
    terms: ['fire-control', 'sensor-resolution', 'sensor-jammer', 'electronic-hardening', 'hull-space', 'estimated-output'],
  },
  {
    id: 'missile-designer.records',
    title: 'Saved comparisons',
    subtitle: 'Store named comparison setups on this campaign branch and reopen them on later saves.',
    cards: [
      {
        title: 'Save current comparison',
        body: 'Enter a comparison name and save the pinned baseline, draft inputs, scenario fields, and tech choices for the race.',
        detail: 'Inputs are saved as typed, and tech levels by ID and name. No result is saved: the figures are worked out again when a comparison is opened.',
        anchor: 'missile-designer.records.save',
      },
      {
        title: 'Saved record list',
        body: 'A comparison saved at or before the game time of this save can be opened, and its figures are worked out again from the save. One saved at a later game time needs [[ui:Move to this save]] first. Any of them can be removed with [[ui:Delete]].',
        detail: 'Records created at a later game time stay listed without opening until [[ui:Move to this save]] shifts them or the save catches up. A tech level that is no longer found falls back to the game\'s pick. A saved missile that has changed or is gone is flagged on the comparison, and no other missile takes its place.',
        anchor: 'missile-designer.records.list',
      },
    ],
    terms: ['estimated-output'],
  },
])

export const MISSILE_DESIGNER_ANCHORS = freezeContent({
  'missile-designer.scenario.baseline': { component: 'pages/missile-designer.vue', reason: 'Always shown once Missile Designer inputs load.' },
  'missile-designer.scenario.fields': { component: 'pages/missile-designer.vue', reason: 'Always shown once Missile Designer inputs load.' },
  'missile-designer.tech.lines': { component: 'pages/missile-designer.vue', reason: 'Always shown once Missile Designer inputs load.' },
  'missile-designer.comparison.table': { component: 'pages/missile-designer.vue', reason: 'Shown when at least one baseline or alternative column exists.' },
  'missile-designer.alternatives.drafts': { component: 'pages/missile-designer.vue', reason: 'Always shown in the Alternatives panel body.' },
  'missile-designer.optimiser.inputs': { component: 'pages/missile-designer.vue', reason: 'Always shown in Missile optimiser once inputs load.' },
  'missile-designer.optimiser.results': { component: 'pages/missile-designer.vue', reason: 'Shown after running a missile optimisation search.' },
  'missile-designer.launcher.coverage': { component: 'pages/missile-designer.vue', reason: 'Always shown once Missile Designer inputs load.' },
  'missile-designer.sensor-sizing.inputs': { component: 'pages/missile-designer.vue', reason: 'Always shown in Sensor sizing once inputs load.' },
  'missile-designer.sensor-sizing.table': { component: 'pages/missile-designer.vue', reason: 'Always shown in Sensor sizing once inputs load.' },
  'missile-designer.records.save': { component: 'pages/missile-designer.vue', reason: 'Always shown in Saved comparisons once inputs load.' },
  'missile-designer.records.list': { component: 'pages/missile-designer.vue', reason: 'Shown when saved comparison records exist for the race.' },
})
