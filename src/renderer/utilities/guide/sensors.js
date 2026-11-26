import { admitTopics, freezeContent } from './registration'

export const SENSORS_TOPICS = admitTopics('sensors', [
  {
    id: 'sensors.toolbar',
    title: 'Sensor planner controls',
    subtitle: 'Switch between Active, Passive, and Beam FC planning modes, inputs, and tech levels.',
    cards: [
      {
        title: 'Planning mode switch',
        body: 'Switch between Active, Passive, and Beam FC views and toggle Hide obsolete to filter outdated designs.',
        detail: 'Each planning mode saves its own typed inputs and technology overrides for the selected race.',
        anchor: 'sensors.toolbar.mode',
      },
      {
        title: 'Mode inputs',
        state: (s) => {
          if (s.mode === 'passive') return { body: 'Enter speed shares, assumed enemy thermal, EM, active range and resolution figures, a proposed passive sensor size, and a class to profile.', detail: 'Speed shares list percentages of top speed, always keeping idle and full columns visible.' }
          if (s.mode === 'beam') return { body: 'Enter wanted beam fire control range, tracking speed, and toggle Single weapon where the race holds that technology.', detail: 'Beam fire controls can size independently by range and tracking speed multipliers.' }
          return { body: 'Choose target kind (Tons, Own class, or Missile), target size, wanted detection range, preferred resolution, and target jammer.', detail: 'A missile target ignores the jammer field for both search sensors and missile fire controls, while retaining any entered value for ship targets.' }
        },
        anchor: 'sensors.toolbar.inputs',
      },
      {
        title: 'Tech menu levels',
        body: 'Open Tech to design against current game defaults, earlier researched levels, or a hypothetical next research level.',
        detail: 'A hypothetical selection flags the button and marks every sensor figure calculated from it.',
        anchor: 'sensors.toolbar.tech',
      },
    ],
    terms: ['sensor-resolution', 'sensor-jammer', 'fire-control', 'estimated-output'],
  },
  {
    id: 'sensors.handoff',
    title: 'Missile from the Missile Designer',
    subtitle: 'Review the incoming missile target and return to Missile Designer.',
    cards: [
      {
        title: 'Handover summary and provenance',
        body: 'Inspect the missile size, signature, flight range, hit-chance assumptions, and carried tech lines sent from Missile Designer.',
        detail: 'Figures are marked Assumed for candidates using hypothetical or typed tech, saved missiles altered since export, or unusable tech levels; candidates using usable researched levels keep the detection rule status.',
        anchor: 'sensors.handoff.figures',
      },
      {
        title: 'Back link and handover persistence',
        body: 'Return to Missile Designer or open the referenced missile on Designed Tech.',
        detail: 'Editing mode, target kind, missile size, wanted range, or a carried resolution ends the handover; changing jammer or tech levels keeps the handover active.',
        anchor: 'sensors.handoff.links',
      },
    ],
    terms: ['sensor-resolution', 'sensor-jammer', 'estimated-output'],
  },
  {
    id: 'sensors.signatures',
    title: 'Signatures',
    subtitle: 'Inspect thermal, EM, and cross-section signatures and assumed enemy detection ranges.',
    cards: [
      {
        title: 'Class signature breakdown',
        body: 'Compare base and cloaked cross-section, strongest active EM, shield EM, and thermal signatures across the chosen speed shares.',
        detail: 'Cross-section equals hull tons divided by 50 per HS (or cloak rating), floored at 0.3 HS. Rebuilt thermal and cross-section values are checked against stored save figures, showing a warning control beside any mismatch and a breakdown control on active EM.',
        anchor: 'sensors.signatures.table',
      },
      {
        title: 'Enemy reach against each class',
        body: 'Read the range at which the typed enemy thermal, EM, and active sensors detect each race class.',
        detail: 'Calculations assume full shields, undamaged engines, and no towing. Speed shares define the columns in this table and the tables below.',
        anchor: 'sensors.signatures.reach',
      },
    ],
    terms: ['hull-space', 'engine-power', 'observed-intel', 'estimated-output'],
  },
  {
    id: 'sensors.speed',
    title: 'Speed and detection',
    subtitle: 'Track thermal signature and enemy detection reach from idle to full speed.',
    cards: [
      {
        title: 'Chart and Table toggle',
        body: 'Switch between the plotted thermal curve and the exact figure table for the selected class.',
        detail: 'Both Chart and Table views display the exact same speed-share points.',
        anchor: 'sensors.speed.view',
      },
      {
        title: 'Speed curve and table',
        body: 'See how throttling engine power lowers thermal signature and shrinks enemy passive detection range.',
        detail: 'Speed shares follow the toolbar list, keeping idle and full speed always present.',
        anchor: 'sensors.speed.plot',
      },
    ],
    terms: ['speed', 'engine-power', 'estimated-output'],
  },
  {
    id: 'sensors.passive-range',
    title: 'Passive range',
    subtitle: 'Compare researched passive sensors, proposed sensor size, and enemy sensitivity across target signatures.',
    cards: [
      {
        title: 'Target thermal and EM signatures',
        body: 'Edit comma-separated target thermal and EM signature lists used as the horizontal axis of both plots.',
        detail: 'Each signature list feeds its matching thermal or EM detection panel independently.',
        anchor: 'sensors.passive-range.targets',
      },
      {
        title: 'Detection curves and tables',
        body: 'Compare saved race passive sensors alongside the Proposed sensor size and the typed enemy passive sensor.',
        detail: 'The Table tab lists every researched sensor and point, while the Chart plots up to the eight strongest researched sensors plus any typed enemy sensor and drops points incompatible with log scales.',
        anchor: 'sensors.passive-range.curves',
      },
    ],
    terms: ['hull-space', 'observed-intel', 'estimated-output'],
  },
  {
    id: 'sensors.thermal-reduction',
    title: 'Thermal reduction',
    subtitle: 'Evaluate engine redesigns across thermal reduction tech levels for the selected class.',
    cards: [
      {
        title: 'Reduction levels table',
        body: 'Compare resized engines, ship thermal signature across speed shares, and BP changes from unreduced up to maximum tech.',
        detail: 'Rebuilt thermal engines scale size and cost under the chosen engine tech levels, marking any hypothetical level in use.',
        anchor: 'sensors.thermal-reduction.table',
      },
    ],
    terms: ['engine-power', 'build-points', 'estimated-output'],
  },
  {
    id: 'sensors.active-sizing',
    title: 'Sizing',
    subtitle: 'Find the smallest search sensor and missile fire control per resolution for the target.',
    cards: [
      {
        title: 'Resolution pair sizing table',
        body: 'Compare the smallest active search sensor and missile fire control at each legal resolution, including best cost and cloaked target rows.',
        detail: 'Cross-section equals typed or class tons divided by 50 per HS (or cloak rating), floored at 0.3 HS. The selected best row defines the proposed pair evaluated across Range curve, Saved pair, Hardening and ECCM, and Classes against the proposed pair.',
        anchor: 'sensors.active-sizing.table',
      },
    ],
    terms: ['sensor-resolution', 'sensor-jammer', 'fire-control', 'hull-space', 'estimated-output'],
  },
  {
    id: 'sensors.range-curve',
    title: 'Range curve',
    subtitle: 'Compare the proposed active pair against researched sensors across target sizes.',
    cards: [
      {
        title: 'Target sizes list',
        body: 'Set comma-separated target cross-section tonnages to sweep along the curve and table.',
        detail: 'Each target size evaluates cross-section floored at 0.3 HS under the active jammer setting.',
        anchor: 'sensors.range-curve.sizes',
      },
      {
        title: 'Reach chart and table',
        body: 'Toggle between the logarithmic chart and the exact comparison table for the proposed pair and saved active sensors.',
        detail: 'Chart and Table views present the same target-size calculations.',
        anchor: 'sensors.range-curve.plot',
      },
    ],
    terms: ['sensor-resolution', 'sensor-jammer', 'hull-space', 'estimated-output'],
  },
  {
    id: 'sensors.saved-pair',
    title: 'Saved pair',
    subtitle: 'Test a researched search sensor and missile fire control against the target and compare an alternative.',
    cards: [
      {
        title: 'Sensor and fire control pickers',
        body: 'Pick one researched active search sensor and one missile fire control to test against the toolbar target.',
        detail: 'Missile targets omit jammer attenuation for both picked components.',
        anchor: 'sensors.saved-pair.pickers',
      },
      {
        title: 'Reach check and alternative sizing',
        body: 'See whether each picked sensor reaches the wanted range, which limits the pair, and the best newly sized replacement.',
        detail: 'The comparison repeats active pair sizing at the proposed pair rules so size and cost differences are visible immediately.',
        anchor: 'sensors.saved-pair.results',
      },
    ],
    terms: ['sensor-resolution', 'sensor-jammer', 'fire-control', 'estimated-output'],
  },
  {
    id: 'sensors.hardening-eccm',
    title: 'Hardening and ECCM',
    subtitle: 'Compare electronic hardening and ECCM tiers on the proposed pair.',
    cards: [
      {
        title: 'Hardening and ECCM table',
        body: 'Inspect how higher ECCM levels offset the target jammer and track BP cost across hardening tiers.',
        detail: 'Each point target jammer exceeds ECCM scales active range by 0.75, while missile targets ignore jammer completely. The row carrying the Current badge marks the tech levels set in the toolbar.',
        anchor: 'sensors.hardening-eccm.table',
      },
    ],
    terms: ['electronic-hardening', 'sensor-jammer', 'build-points', 'estimated-output'],
  },
  {
    id: 'sensors.existing-designs',
    title: 'Existing designs',
    subtitle: 'Evaluate every researched active search sensor and missile fire control against the target.',
    cards: [
      {
        title: 'Existing active designs table',
        body: 'Sort researched active sensors and fire controls by reach, size, resolution, and cost, or follow links to Designed Tech.',
        detail: 'Designed Tech links inspect the stored component design in detail; missile targets apply no jammer reduction.',
        anchor: 'sensors.existing-designs.table',
      },
    ],
    terms: ['component-design', 'sensor-resolution', 'sensor-jammer', 'estimated-output'],
  },
  {
    id: 'sensors.class-reach',
    title: 'Classes against the proposed pair',
    subtitle: 'Check proposed search and missile fire control reach against race ships cloaked and uncloaked.',
    cards: [
      {
        title: 'Class reach table',
        body: 'Compare detection range for the proposed pair from Sizing against every saved race class with cloak working and damaged.',
        detail: 'Cross-section uses hull tons over 50 per HS (or cloak rating), floored at 0.3 HS.',
        anchor: 'sensors.class-reach.table',
      },
    ],
    terms: ['hull-space', 'sensor-resolution', 'fire-control', 'estimated-output'],
  },
  {
    id: 'sensors.beam-requirement',
    title: 'Requirement',
    subtitle: 'Size range and tracking speed requirements independently for beam fire controls.',
    cards: [
      {
        title: 'Independent axis sizing table',
        body: 'Compare the single smallest beam fire control for wanted range alone, tracking speed alone, and both combined.',
        detail: 'Shows how much size comes from range multiplier versus tracking speed multiplier, and reflects Single weapon if enabled.',
        anchor: 'sensors.beam-requirement.axes',
      },
    ],
    terms: ['fire-control', 'speed', 'estimated-output'],
  },
  {
    id: 'sensors.beam-multipliers',
    title: 'Multipliers',
    subtitle: 'Inspect beam fire control size, cost, crew, and cap warnings across range and tracking multipliers.',
    cards: [
      {
        title: 'Multiplier grid',
        body: 'Compare combinations up to maximum researched multipliers, with the Sized badge marking the design matching the requirement.',
        detail: 'Range multiplier past the 1,400,000 km cap wastes excess multiplier by adding size and crew without increasing BP cost, since cost uses the capped range.',
        anchor: 'sensors.beam-multipliers.table',
      },
    ],
    terms: ['fire-control', 'electronic-hardening', 'hull-space', 'build-points', 'estimated-output'],
  },
  {
    id: 'sensors.beam-existing',
    title: 'Existing beam fire controls',
    subtitle: 'Judge researched beam fire controls against wanted range and tracking speed.',
    cards: [
      {
        title: 'Beam designs table',
        body: 'Check which saved beam fire controls meet wanted range and tracking speed, see which axis limits a design, or open Designed Tech.',
        detail: 'Verdicts show whether each saved design clears both axes or fails on range, tracking speed, or missing save figures.',
        anchor: 'sensors.beam-existing.table',
      },
    ],
    terms: ['fire-control', 'component-design', 'speed', 'estimated-output'],
  },
])

export const SENSORS_ANCHORS = freezeContent({
  'sensors.toolbar.mode': { component: 'pages/sensors.vue', reason: 'Always shown once Sensor Planner inputs load.' },
  'sensors.toolbar.inputs': { component: 'pages/sensors.vue', reason: 'Always shown once Sensor Planner inputs load.' },
  'sensors.toolbar.tech': { component: 'pages/sensors.vue', reason: 'Always shown once Sensor Planner inputs load.' },
  'sensors.handoff.figures': { component: 'pages/sensors.vue', reason: 'Shown when a missile handover from Missile Designer is active.' },
  'sensors.handoff.links': { component: 'pages/sensors.vue', reason: 'Shown when a missile handover from Missile Designer is active.' },
  'sensors.signatures.table': { component: 'pages/sensors.vue', reason: 'Shown in Passive mode.' },
  'sensors.signatures.reach': { component: 'pages/sensors.vue', reason: 'Shown in Passive mode.' },
  'sensors.speed.view': { component: 'pages/sensors.vue', reason: 'Shown in Passive mode.' },
  'sensors.speed.plot': { component: 'pages/sensors.vue', reason: 'Shown in Passive mode.' },
  'sensors.passive-range.targets': { component: 'pages/sensors.vue', reason: 'Shown in Passive mode.' },
  'sensors.passive-range.curves': { component: 'pages/sensors.vue', reason: 'Shown in Passive mode.' },
  'sensors.thermal-reduction.table': { component: 'pages/sensors.vue', reason: 'Shown in Passive mode.' },
  'sensors.active-sizing.table': { component: 'pages/sensors.vue', reason: 'Shown in Active mode.' },
  'sensors.range-curve.sizes': { component: 'pages/sensors.vue', reason: 'Shown in Active mode.' },
  'sensors.range-curve.plot': { component: 'pages/sensors.vue', reason: 'Shown in Active mode.' },
  'sensors.saved-pair.pickers': { component: 'pages/sensors.vue', reason: 'Shown in Active mode.' },
  'sensors.saved-pair.results': { component: 'pages/sensors.vue', reason: 'Shown in Active mode.' },
  'sensors.hardening-eccm.table': { component: 'pages/sensors.vue', reason: 'Shown in Active mode.' },
  'sensors.existing-designs.table': { component: 'pages/sensors.vue', reason: 'Shown in Active mode.' },
  'sensors.class-reach.table': { component: 'pages/sensors.vue', reason: 'Shown in Active mode.' },
  'sensors.beam-requirement.axes': { component: 'pages/sensors.vue', reason: 'Shown in Beam FC mode.' },
  'sensors.beam-multipliers.table': { component: 'pages/sensors.vue', reason: 'Shown in Beam FC mode.' },
  'sensors.beam-existing.table': { component: 'pages/sensors.vue', reason: 'Shown in Beam FC mode.' },
})
