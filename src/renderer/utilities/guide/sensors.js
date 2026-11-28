import { admitTopics, freezeContent } from './registration'

export const SENSORS_TOPICS = admitTopics('sensors', [
  {
    id: 'sensors.toolbar',
    title: 'Sensor planner controls',
    subtitle: 'Pick the mode (Active, Passive or Beam FC), enter its inputs and choose the tech levels.',
    cards: [
      {
        title: 'Planning mode switch',
        body: 'Switch between [[ui:Active]], [[ui:Passive]], and [[ui:Beam FC]] modes and toggle [[ui:Hide obsolete]].',
        detail: 'The inputs typed in each mode are kept for the race, and the three modes share the tech levels chosen.',
        anchor: 'sensors.toolbar.mode',
      },
      {
        title: 'Mode inputs',
        state: (s) => {
          if (s.mode === 'passive') return { body: 'Enter [[ui:Speed shares]], [[ui:Enemy thermal sensitivity]], [[ui:Enemy EM sensitivity]], [[ui:Enemy active range]], [[ui:Enemy resolution]], [[ui:Proposed sensor size]], and [[ui:Class for the speed and reduction panels]].', detail: '[[ui:Speed shares]] list percentages of top speed, always keeping idle and full columns visible.' }
          if (s.mode === 'beam') return { body: 'Enter [[ui:Wanted range]] and [[ui:Wanted tracking speed]], and toggle [[ui:Single weapon]] where the race holds that technology.', detail: 'The range and the tracking speed are sized separately, each by its own multiplier.' }
          return { body: 'Choose [[ui:Target]] ([[ui:Tons]], [[ui:Own class]], or [[ui:Missile]]), [[ui:Target size]] or target selection, [[ui:Wanted range]], [[ui:Resolution]], and [[ui:Jammer]].', detail: 'A missile target takes no jammer, for the search sensor or the missile fire control. The figure is kept for a ship target.' }
        },
        anchor: 'sensors.toolbar.inputs',
      },
      {
        title: 'Tech menu levels',
        body: 'Open [[ui:Tech]] to design against current game defaults, earlier researched levels, or a hypothetical next research level.',
        detail: 'Selecting a hypothetical level highlights the [[ui:Tech]] button and adds the assumption to the mark of every figure built on it.',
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
        title: 'Handover summary and status',
        body: 'Inspect the missile\'s size and range, the target signature, resolution and jammer it was evaluated under, and the tech it is built on, as sent from [[ui:Missile Designer]].',
        detail: 'The size and the range are labelled Assumed for a candidate on hypothetical or typed tech, a saved missile that changed since the handover, or a missile built on a tech level that cannot be used; otherwise they are labelled Estimated. The target signature, resolution and jammer are Assumed for every missile.',
        anchor: 'sensors.handoff.figures',
      },
      {
        title: 'Back link and handover persistence',
        body: 'Return to [[ui:Missile Designer]] or open the referenced missile on [[ui:Designed Tech]].',
        detail: 'Changing the mode, the [[ui:Target]], the [[ui:Missile size]], the [[ui:Wanted range]] or a carried [[ui:Resolution]] marks the handover [[ui:Edited since]]; changing [[ui:Jammer]] or tech levels keeps the handover active.',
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
        body: 'Compare base and cloaked cross-section, strongest active EM, shield EM, and thermal signatures across the chosen [[ui:Speed shares]].',
        detail: 'Cross-section is the hull size in HS (its tons over 50), times the cloak rating for a cloaked class, and never under 0.3 HS. The thermal and cross-section figures the rules give are compared with the ones the save stores, and a warning icon marks a class where they differ. The help marker in the [[ui:EM active sensor]] column lists the EM of each active sensor.',
        anchor: 'sensors.signatures.table',
      },
      {
        title: 'Enemy reach against each class',
        body: 'Read the range at which the typed enemy thermal, EM, and active sensors detect each class of the race.',
        detail: 'Calculations assume full shields, undamaged engines, and no towing. [[ui:Speed shares]] define the columns of both [[ui:Signatures]] tables and of [[ui:Thermal reduction]].',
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
        anchor: 'sensors.speed.view',
      },
      {
        title: 'Speed curve and table',
        body: 'See how throttling engine power lowers thermal signature and shrinks enemy passive detection range.',
        detail: 'The curve and the table run from idle to full speed in steps of 5% of top speed; the [[ui:Speed shares]] typed in the toolbar are not used here.',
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
        body: 'Compare the race\'s researched passive sensors with a sensor of the [[ui:Proposed sensor size]] and the typed enemy sensor.',
        detail: 'The table lists every sensor and every signature. The chart draws the first eight sensors of the table and any typed enemy sensor, and leaves out a signature of 0, which a logarithmic axis cannot show.',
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
        body: 'Compare the engine cost and the class\'s thermal signature at each speed share, at every thermal reduction level the race has researched.',
        detail: 'Each engine of the class is designed again at the level, from its own engine and fuel techs. The level sets the share of the engine\'s power that shows as heat, and its cost factor applies only when that share is under 1. The row marked [[ui:Current]] is the level the class\'s engines use.',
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
        body: 'Compare the smallest active search sensor and missile fire control at each legal resolution, with the cheapest pair marked [[ui:Best]]; a class with a working cloak gets a second table for the cloak damaged.',
        detail: 'Cross-section is the size in HS (the typed or class tons over 50), times the cloak rating for a cloaked class, and never under 0.3 HS. The row of the [[ui:Resolution]] chosen in the toolbar, or the [[ui:Best]] row when [[ui:Best]] is chosen, is the proposed pair that [[ui:Range curve]], [[ui:Hardening and ECCM]], and [[ui:Classes against the proposed pair]] use.',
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
        body: 'Type the [[ui:Target sizes]] in tons, separated by commas; each is a point of the curve and a row of the table.',
        detail: 'Each size is turned into a cross-section of at least 0.3 HS (its tons over 50), and every range is worked out against the [[ui:Jammer]] typed in the toolbar.',
        anchor: 'sensors.range-curve.sizes',
      },
      {
        title: 'Reach chart and table',
        body: 'Toggle between the logarithmic chart and the exact comparison table for the proposed pair and saved active sensors.',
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
        body: 'Pick one researched active [[ui:Search sensor]] and one [[ui:Missile fire control]] to test against the toolbar target.',
        detail: 'A missile target takes no jammer, for either design picked.',
        anchor: 'sensors.saved-pair.pickers',
      },
      {
        title: 'Reach check and alternative sizing',
        body: 'See whether each picked sensor reaches the wanted range, which of the two limits the pair, and the best newly sized replacement.',
        detail: 'The pair to design instead is the best one at the saved search sensor\'s resolution when a pair reaches the range there, and the best overall otherwise.',
        anchor: 'sensors.saved-pair.results',
      },
    ],
    terms: ['sensor-resolution', 'sensor-jammer', 'fire-control', 'estimated-output'],
  },
  {
    id: 'sensors.hardening-eccm',
    title: 'Hardening and ECCM',
    subtitle: 'Compare electronic hardening and ECCM levels on the proposed pair.',
    cards: [
      {
        title: 'Hardening and ECCM table',
        body: 'Read the cost of the pair at each hardening and ECCM level and whether it still reaches the range against the jammer.',
        detail: 'Each level by which the target\'s jammer exceeds ECCM scales active range by 0.75, and a missile target takes no jammer. The row carrying the [[ui:Current]] badge marks the tech levels set in the toolbar.',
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
        body: 'Sort researched active sensors and fire controls by reach, [[ui:Size (HS)]], [[ui:Resolution (HS)]], and [[ui:Cost (BP)]], or follow links to [[ui:Designed Tech]].',
        detail: 'Each design links to its row in [[ui:Designed Tech]]. A missile target takes no jammer.',
        anchor: 'sensors.existing-designs.table',
      },
    ],
    terms: ['component-design', 'sensor-resolution', 'sensor-jammer', 'estimated-output'],
  },
  {
    id: 'sensors.class-reach',
    title: 'Classes against the proposed pair',
    subtitle: 'Check proposed search and missile fire control reach against each class with its cloak working and damaged.',
    cards: [
      {
        title: 'Class reach table',
        body: 'Compare detection range for the proposed pair from [[ui:Sizing]] against each saved class with cloak working and damaged.',
        detail: 'The cross-section is the class size in HS (its tons over 50) times the cloak rating while the cloak works, and the size alone when it is damaged; neither goes under 0.3 HS.',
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
        body: 'Read the smallest multiplier that reaches the wanted range and the one that reaches the wanted tracking speed, each sized on its own.',
        detail: 'The chip beside the title says whether the control sized is unrestricted or a single weapon one, and the tiles above give the size and cost of the control with both multipliers.',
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
        body: 'Compare designs at fixed range and tracking multipliers (0.5–4), with the [[ui:Sized]] badge marking the design matching the requirement.',
        detail: 'A range multiplier that takes the range past the 1,400,000 km cap adds size and crew but no range; the cost does not rise either, since it is worked out from the capped range.',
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
        body: 'Check which saved beam fire controls meet wanted range and tracking speed, see which axis limits a design, or open [[ui:Designed Tech]].',
        detail: 'Verdicts show whether each saved design clears both axes or falls short on range, tracking speed or both; a figure the save lacks leaves the verdict Unknown.',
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
