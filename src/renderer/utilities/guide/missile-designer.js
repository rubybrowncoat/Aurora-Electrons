import { admitTopics, freezeContent } from './registration'

export const MISSILE_DESIGNER_TOPICS = admitTopics('missile-designer', [
  {
    id: 'missile-designer.scenario',
    title: 'Baseline and scenario',
    subtitle: 'Pin a saved missile as baseline, seed alternatives, and set engagement conditions.',
    cards: [
      {
        title: 'Baseline pin and seed controls',
        body: 'Select a saved missile as the baseline and add alternatives seeded from the baseline, another saved missile, or a blank draft.',
        detail: 'A baseline preserves the figures stored in the save, while alternatives start either as copies of an existing missile or from empty inputs.',
        anchor: 'missile-designer.scenario.baseline',
      },
      {
        title: 'Hit-chance and sensor scenario fields',
        body: 'Set target speed, target missile jammer, launcher tactical modifier, point-defence planner attenuation, and target thermal or EM signature.',
        detail: 'Target speed, missile jammer, and launcher tactical modifier stay synchronised with the hit-chance scenario on Designed Tech. Point defence uses warhead times hit chance times one minus attenuation over speed, while target signature drives onboard active seeker reach.',
        anchor: 'missile-designer.scenario.fields',
      },
    ],
    terms: ['speed', 'sensor-jammer', 'estimated-output'],
  },
  {
    id: 'missile-designer.tech',
    title: 'Tech levels',
    subtitle: 'Override missile tech lines with earlier researched levels or a hypothetical next level.',
    cards: [
      {
        title: 'Tech line selectors',
        body: 'Adjust any missile tech line from the level the race holds to another researched level or the unresearched next tech level.',
        detail: 'Any design using an unresearched level carries a hypothetical marker. Missile engines use the missile thrust modifier and include the race greatest thrust modifier for overboost fuel scaling, while ship least thrust modifier and largest engine size never apply; typed tech on an alternative overrides these lines.',
        anchor: 'missile-designer.tech.lines',
      },
    ],
    terms: ['engine-power', 'fuel-litres', 'electronic-hardening', 'estimated-output'],
  },
  {
    id: 'missile-designer.comparison',
    title: 'Comparison',
    subtitle: 'Compare the saved baseline against alternatives side by side with provenance marks.',
    cards: [
      {
        title: 'Columns, units, and agreement',
        body: 'Inspect inputs, calculated figures, and gated options side by side, or copy the comparison table as plain text.',
        detail: 'Saved columns show stored values next to rule-rebuilt values from held tech levels; agreement means some held level reproduces the stored value. Sizes sum every part in MSP up to the size limit, floored at 1 MSP (or 5 MSP for a ship decoy). Saved missiles use recomputed speed and warhead for hit chance and the planner figure.',
        anchor: 'missile-designer.comparison.table',
      },
    ],
    terms: ['speed', 'range-endurance', 'hull-space', 'build-points', 'estimated-output'],
  },
  {
    id: 'missile-designer.alternatives',
    title: 'Alternatives',
    subtitle: 'Edit part counts, sizes, and carried or researched options per alternative.',
    cards: [
      {
        title: 'Alternative draft editors',
        body: 'Tune each alternative name, engine count and size, fuel, warhead, seekers, and options, or toggle between page tech and typed tech.',
        detail: 'Invalid non-numeric text keeps its inline error without substituting zero. Options lacking a required tech level are blocked and hide dependent output figures. Second stage, ship decoy, and enhanced radiation warhead carry over from seeded designs, and obsolete ground pods appear only on existing saves.',
        anchor: 'missile-designer.alternatives.drafts',
      },
    ],
    terms: ['engine-power', 'fuel-litres', 'electronic-hardening', 'estimated-output'],
  },
  {
    id: 'missile-designer.optimiser',
    title: 'Missile optimiser',
    subtitle: 'Search feasible missile configurations for an optimisation goal and nominate top candidates.',
    cards: [
      {
        title: 'Goals, constraints, and search budget',
        body: 'Pick an objective, set optional size, cost, range, speed, or hit-chance limits, launch Search or Match the baseline, and Cancel to stop early.',
        detail: 'Designs optimise under the page tech lines and scenario hit-chance rules. Missiles with second stage or ship decoy lack a hit chance, and missiles without warheads drop out of cheapest per warhead.',
        anchor: 'missile-designer.optimiser.inputs',
      },
      {
        title: 'Best candidates and efficient front',
        body: 'Inspect top candidates alongside the non-dominated efficient front, nominate sets to Comparison, or export with Copy and CSV.',
        detail: 'The efficient front keeps up to 2,000 candidates that no other candidate dominates across all compared metrics within limits.',
        anchor: 'missile-designer.optimiser.results',
      },
    ],
    terms: ['speed', 'range-endurance', 'build-points', 'estimated-output'],
  },
  {
    id: 'missile-designer.launcher',
    title: 'Launcher coverage',
    subtitle: 'Check saved or typed ship fire control and search sensor reach for the missile.',
    cards: [
      {
        title: 'Ship sensor and fire control coverage',
        body: 'Compare the launching ship search sensor and missile fire control against the missile onboard seeker and flight range.',
        detail: 'Detection uses the same rule as Sensor Planner, scaling by the squared ratio of target signature over resolution and reducing by 0.75 per point target sensor jammer exceeds ECCM. Ship sensors and missile seekers never sum, so fire control guides the shot when it outranges the seeker.',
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
        body: 'Adjust wanted range and target sensor jammer starting from baseline range and launcher jammer, or open Sensor Planner Active mode.',
        detail: 'Sensor sizing reads the race sensor tech lines shown in the Tech in effect note (game default or any hypothetical sensor level kept in the shared scenario), independently of the missile tech lines above.',
        anchor: 'missile-designer.sensor-sizing.inputs',
      },
      {
        title: 'Resolution sizing table',
        body: 'Compare the smallest search sensor and missile fire control at each legal resolution for the wanted range and scenario signature.',
        detail: 'Changing range or sensor jammer here leaves Baseline and Launcher coverage untouched. Sensor Planner adds sizing by hull tonnage or class, saved-pair comparison, and hardening trade-offs.',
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
        body: 'Enter a comparison name and save the pinned baseline, draft inputs, scenario fields, and tech choices for the current race.',
        detail: 'Inputs save as text and tech levels by identifier and name rather than frozen outputs.',
        anchor: 'missile-designer.records.save',
      },
      {
        title: 'Saved record list',
        body: 'Reopen any record at or before the current game time to recompute figures against the active save, or delete stale entries.',
        detail: 'Records created at a later game time stay listed without opening until the save advances. Unresolved tech lines fall back to the game pick, and altered or missing saved missiles show a warning without re-pointing.',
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
