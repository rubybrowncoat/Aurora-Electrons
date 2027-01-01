import { admitTopics, freezeContent } from './registration'

export const SENSORS_TOPICS = admitTopics('sensors', [
  {
    id: 'sensors.toolbar',
    title: 'Sensor planner controls',
    subtitle: 'Pick the mode (Active, Passive, Beam FC, Fleet or Lead time), enter its inputs and choose the tech levels.',
    cards: [
      {
        title: 'Planning mode switch',
        body: 'Switch between [[ui:Active]], [[ui:Passive]], [[ui:Beam FC]], [[ui:Fleet]], and [[ui:Lead time]] modes. [[ui:Hide obsolete]] applies to the first three.',
        detail: 'The inputs typed in each mode are kept for the race. The first three modes size designs and share the tech levels chosen; [[ui:Fleet]] reads the sensors a saved fleet carries and shares the target of [[ui:Active]]. [[ui:Lead time]] has inputs of its own and one tech level, the tracking time.',
        anchor: 'sensors.toolbar.mode',
      },
      {
        title: 'Mode inputs',
        state: (s) => {
          if (s.mode === 'passive') return { body: 'Enter [[ui:Speed shares]], [[ui:Enemy thermal sensitivity]], [[ui:Enemy EM sensitivity]], [[ui:Enemy active range]], [[ui:Enemy resolution]], [[ui:Proposed sensor size]], and [[ui:Class for the speed and reduction panels]].', detail: '[[ui:Speed shares]] list percentages of top speed, always keeping idle and full columns visible.' }
          if (s.mode === 'fleet') return { body: 'Choose the [[ui:Target]] and enter its [[ui:Jammer]]. Use [[ui:Class size]] for an own or observed class at its uncloaked tonnage.', detail: 'The fleet, the signatures and the distance of the target are entered separately.' }
          if (s.mode === 'lead') return { body: 'Enter the salvo, sensor, and defence in [[ui:Salvo, sensor and defence]].' }
          if (s.mode === 'beam') return { body: 'Enter [[ui:Wanted range]] and [[ui:Wanted tracking speed]], and toggle [[ui:Single weapon]] where the race holds that technology.', detail: 'The range and the tracking speed are sized separately, each by its own multiplier.' }
          return { body: 'Choose a [[ui:Target]], then set [[ui:Wanted range]], [[ui:Resolution]] and [[ui:Jammer]]. Use [[ui:Own class]] for the fitted cloak or [[ui:Class size]] to try an own or observed class at its uncloaked tonnage.', detail: 'A missile target takes no jammer, for the search sensor or the missile fire control. The figure is kept for a ship target.' }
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
        detail: 'The chip beside the title says whether the control sized is unrestricted or a single weapon one, and the summary tiles give the size and cost of the control with both multipliers.',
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
  {
    id: 'sensors.fleet-target',
    title: 'Fleet and target',
    subtitle: 'Pick the fleet, enter what is known of the target and choose which sensors count.',
    cards: [
      {
        title: 'Fleet, signatures and distance',
        body: 'Pick the [[ui:Fleet]] and enter the target\'s [[ui:Thermal signature]], [[ui:EM signature]], and [[ui:Target distance]].',
        detail: 'Active sensors and missile fire controls read the size and jammer from the toolbar, thermal and EM sensors only the signature of their own kind. A blank signature is unknown, and a blank distance leaves out whether the target is reached.',
        anchor: 'sensors.fleet-target.inputs',
      },
      {
        title: 'Active sensor switches',
        body: 'Take the [[ui:Active sensors]] of each ship [[ui:As saved]], or [[ui:All on]] to see what the fleet could do.',
        detail: 'A ship searches with its active sensors only while they are switched on. Its highest active resolution keeps the sensors above it silent in both settings. Passive sensors have no switch.',
        anchor: 'sensors.fleet-target.switches',
      },
      {
        title: 'Fleets at the same point',
        body: 'Count the other fleets of the race that stand exactly where this one does, with their active sensors as saved.',
        detail: 'They are at the same distance from the target, so what they detect can stand in after a loss. Their fire controls guide only their own weapons and are left out. The switch shows only while such a fleet is there.',
        anchor: 'sensors.fleet-target.together',
      },
    ],
    terms: ['sensor-resolution', 'sensor-jammer', 'fire-control', 'estimated-output'],
  },
  {
    id: 'sensors.fleet-coverage',
    title: 'Fleet coverage',
    subtitle: 'See how far the fleet reaches the target in each kind of detection and fire control.',
    cards: [
      {
        title: 'Range and gravest loss by kind',
        body: 'Read the longest range of each kind against the target, and what the worst loss of one sensor would leave of it.',
        detail: 'Ranges are not added up: the longest one decides. A sensor that is damaged, switched off, above its ship\'s highest active resolution or in a hangar does not count. ELINT modules listen as an EM sensor, with the ratings of one ship added up. A beam fire control has one range against every target. A firing delay, as after a jump, is not shown: it passes and changes no range.',
        anchor: 'sensors.fleet-coverage.table',
      },
    ],
    terms: ['sensor-resolution', 'sensor-jammer', 'fire-control', 'estimated-output'],
  },
  {
    id: 'sensors.fleet-losses',
    title: 'Losses',
    subtitle: 'Find the sensors and ships whose loss shortens or ends a kind of detection.',
    cards: [
      {
        title: 'Sensor or ship',
        body: 'Choose between the loss of [[ui:One sensor]] and of [[ui:One ship]] with everything it carries.',
        detail: 'A second working copy of the same sensor on the ship keeps the range when one is lost, so the two views can differ.',
        anchor: 'sensors.fleet-losses.view',
      },
      {
        title: 'What each loss leaves',
        body: 'The gravest losses come first: nothing left, then the shortest range left, then unknown, then no change.',
        detail: 'A loss that is [[ui:Unknown]] depends on a sensor whose state or range is not known. [[ui:Loses the target]] marks a loss after which the stated distance is out of reach.',
        anchor: 'sensors.fleet-losses.table',
      },
    ],
    terms: ['sensor-resolution', 'sensor-jammer', 'fire-control', 'component-design', 'estimated-output'],
  },
  {
    id: 'sensors.fleet-sources',
    title: 'Other sources in the system',
    subtitle: 'See what else gives the race contacts where the fleet is.',
    cards: [
      {
        title: 'Fleets, colonies and missiles',
        body: 'Each row is a source outside the fleet: another fleet with a working sensor, a colony with tracking stations or ground units that search, or a missile in flight with a sensor of its own.',
        detail: 'Contacts belong to the race, so any source in the system can hold one after the fleet has lost its own. The active range is the longest stored one, before the target\'s size and jammer. Fleets are taken with their active sensors as saved.',
        anchor: 'sensors.fleet-sources.table',
      },
    ],
    terms: ['sensor-resolution', 'estimated-output'],
  },
  {
    id: 'sensors.lead-inputs',
    title: 'Salvo, sensor and defence',
    subtitle: 'Enter the missile salvo, what detects it and what answers it.',
    cards: [
      {
        title: 'Salvo, detection and ship',
        body: 'Enter the [[ui:Salvo speed]], what the salvo is [[ui:Detected by]], and the [[ui:Ship speed]].',
        detail: 'A [[ui:Sensor]] sees a missile by its size, so it needs the [[ui:Missile size]]; a [[ui:Distance]] is taken as entered. One of the race\'s own missiles fills in the speed and the size.',
        anchor: 'sensors.lead-inputs.threat',
      },
      {
        title: 'Defence',
        body: 'Choose what answers the salvo and enter its ranges and [[ui:Recharge time]].',
        detail: '[[ui:Point defence on arrival]] fires in the moment the salvo arrives and needs a contact made before it. [[ui:Area defence]] and [[ui:Interceptor missiles]] get one chance at the end of each increment. [[ui:CIWS]] need no contact. The recharge time is the rate of fire of a beam weapon, the reload time of a launcher or the recharge time of a ground weapon; [[ui:Never recharges]] stands for a box launcher or a weapon without power.',
        anchor: 'sensors.lead-inputs.defence',
      },
      {
        title: 'Timing',
        body: 'Open [[ui:Timing]] for the [[ui:Increment]], the [[ui:Sensor delay]] and the [[ui:Start distance]].',
        detail: 'An increment has 5 to 120 seconds, as the game cuts a longer one to the first missile arrival. Shorter increments give area defence and interceptors more chances. Without a start distance a count can be a range, as it depends on where in an increment the salvo is first seen.',
        anchor: 'sensors.lead-inputs.timing',
      },
    ],
    terms: ['lead-time', 'fire-control', 'sensor-resolution'],
  },
  {
    id: 'sensors.lead-time',
    title: 'Time to respond',
    subtitle: 'See when the salvo is detected and how often one weapon can fire before it arrives.',
    cards: [
      {
        title: 'Firings, detection and tracking',
        body: 'Read how often one weapon or launcher can fire, the distance the salvo is seen at, the lead time, and the tracking bonus on arrival. The accompanying summary counts the other moments by what they are lost to.',
        detail: 'A firing is a chance to shoot, for a turret with all its barrels, and says nothing about hits. The salvo can arrive unseen when it covers the detection distance in one step of the game.',
        anchor: 'sensors.lead-time.answers',
      },
      {
        title: 'Moments one by one',
        body: 'With a [[ui:Start distance]], each moment the weapon could fire is listed with the reason when it cannot.',
        detail: 'The salvo can be out of contact, out of range or inside the minimum range, or the weapon still recharging.',
        anchor: 'sensors.lead-time.moments',
      },
    ],
    terms: ['lead-time', 'fire-control', 'estimated-output'],
  },
  {
    id: 'sensors.lead-sweep',
    title: 'Lead time sweep',
    subtitle: 'Try one input over a range and compare what each value leaves.',
    cards: [
      {
        title: 'Input and range',
        body: 'Choose what to [[ui:Sweep]] and enter [[ui:From]], [[ui:To]], and [[ui:Step]].',
        detail: 'The other inputs stay as entered and are listed alongside the range. The start distance is not used, so the firings are the least and the most.',
        anchor: 'sensors.lead-sweep.range',
      },
      {
        title: 'Lead time and firings',
        body: 'One chart plots the lead time and the other plots the fewest and most firings for one weapon.',
        detail: 'A gap in a line has no figure, and its reason appears in the accompanying note. The table lists every value.',
        anchor: 'sensors.lead-sweep.plot',
      },
    ],
    terms: ['lead-time', 'estimated-output'],
  },
])

export const SENSORS_ANCHORS = freezeContent({
  'sensors.lead-inputs.threat': { component: 'components/sensors/LeadTime.vue', reason: 'Shown in Lead time mode.' },
  'sensors.lead-inputs.defence': { component: 'components/sensors/LeadTime.vue', reason: 'Shown in Lead time mode.' },
  'sensors.lead-inputs.timing': { component: 'components/sensors/LeadTime.vue', reason: 'Shown in Lead time mode.' },
  'sensors.lead-time.answers': { component: 'components/sensors/LeadTimeAnswer.vue', reason: 'Shown in Lead time mode once the game settings are read.' },
  'sensors.lead-time.moments': { component: 'components/sensors/LeadTimeAnswer.vue', reason: 'Shown in Lead time mode with a start distance.' },
  'sensors.lead-sweep.range': { component: 'components/sensors/LeadTimeSweep.vue', reason: 'Shown in Lead time mode once the game settings are read.' },
  'sensors.lead-sweep.plot': { component: 'components/sensors/LeadTimeSweep.vue', reason: 'Shown in Lead time mode in the chart view.' },
  'sensors.fleet-target.inputs': { component: 'components/sensors/FleetRedundancy.vue', reason: 'Shown in Fleet mode.' },
  'sensors.fleet-target.switches': { component: 'components/sensors/FleetRedundancy.vue', reason: 'Shown in Fleet mode.' },
  'sensors.fleet-target.together': { component: 'components/sensors/FleetRedundancy.vue', reason: 'Shown in Fleet mode while another fleet of the race stands at the same point.' },
  'sensors.fleet-coverage.table': { component: 'components/sensors/FleetCoverage.vue', reason: 'Shown in Fleet mode once a fleet is picked.' },
  'sensors.fleet-losses.view': { component: 'components/sensors/FleetSensorLosses.vue', reason: 'Shown in Fleet mode once a fleet is picked.' },
  'sensors.fleet-losses.table': { component: 'components/sensors/FleetSensorLosses.vue', reason: 'Shown in Fleet mode once a fleet is picked.' },
  'sensors.fleet-sources.table': { component: 'components/sensors/SharedSensorSources.vue', reason: 'Shown in Fleet mode once a fleet is picked.' },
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
