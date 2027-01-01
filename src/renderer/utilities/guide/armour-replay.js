import { admitTopics, freezeContent } from './registration'

export const ARMOUR_REPLAY_TOPICS = admitTopics('armour-replay', [
  {
    id: 'armour-replay.hits',
    title: 'Armour and hits',
    subtitle: 'Try different hits on the same armour and follow the damage from one hit to the next.',
    cards: [
      {
        title: 'Starting damage',
        body: 'Choose [[ui:Manual]] to enter a target or [[ui:Saved ship]] for its current shields and armour. [[ui:Class]] starts with intact armour. Enter any missing dimensions and the assumed shield strength. Changing targets keeps the hits.',
        detail: 'Enter the current shield strength, not the maximum. For damaged armour, list each affected column once with cells already lost, separated by a colon (leave empty for intact armour). [[ui:No armour]] sends all whole points past shields straight inside.',
        anchor: 'armour-replay.hits.target',
      },
      {
        title: 'Hits in order',
        body: 'Enter [[ui:Damage]] at impact, before shields. [[ui:First column]] takes the first part of the pattern, not necessarily the strongest. The pattern wraps from the last column to the first.',
        detail: 'A particle lance puts all its damage in one column. A laser concentrates damage more than a conventional warhead. High-power microwaves cost three shield points per point of damage, ignore armour and affect only electronics. Each shot starts with the shields and armour left by the last one.',
        anchor: 'armour-replay.hits.shots',
      },
      {
        title: 'Meson hits',
        body: 'A meson cannon ignores shields and does one point of damage. Enter [[ui:Retardation]] as a fraction from 0 to 1. Supply a [[ui:Meson d1000]] roll only for positive retardation on a column with armour left.',
        detail: 'With half retardation and two cells left, a roll under 250 passes straight through and leaves both cells intact. A roll of 250 or more removes one cell instead. With one cell left the threshold rises to 500.',
        anchor: 'armour-replay.hits.shots',
      },
      {
        title: 'Extra damage',
        body: 'In [[ui:Intensity rolls (optional)]], separate rolls with commas. Start with a d1000. On success, add a d100 for rounding, then a damage roll if the rounded number of sides is positive.',
        detail: 'Divide damage left after shields by hull size in HS and multiply by 1,000. An intensity of at least 50 allows a bonus if the first roll is less than the intensity. Divide the remaining damage by five for the die size. Round up if the d100 is at most the fractional part times 100. At 7.5 damage against 150 HS, rolls of 49, 50, 2 give two extra points.',
        anchor: 'armour-replay.hits.shots',
      },
      {
        title: 'Reading the grid',
        body: 'Select a hit number to see the armour just after that shot. Layer 1 faces outwards. [[ui:Lost]] counts all missing cells in each column, including any lost before the first hit.',
        detail: 'A column can lose its last cell without passing a point inside. Another hit on the same column can then penetrate without making a new breach. A wide pattern can visit the same column more than once in a single hit.',
        anchor: 'armour-replay.hits.grid',
      },
      {
        title: 'Points reaching the interior',
        body: '[[ui:Overflow]] is damage left after shields. Drop the fraction for each hit to get [[ui:Whole points]]. Armour absorbs some or all of these unless the hit bypasses it.',
        detail: '[[ui:Inward]] adds [[ui:Penetration]], [[ui:Bypass]] and [[ui:Intensity bonus]]. Extra damage can reach the interior even if armour absorbs every whole point. Where a roll could change the result, leaving it blank keeps the total unknown.',
        anchor: 'armour-replay.hits.results',
      },
    ],
    terms: ['hull-space'],
  },
  {
    id: 'armour-replay.samples',
    title: 'Armour samples',
    subtitle: 'Compare the damage that gets through different thicknesses of armour.',
    cards: [
      {
        title: 'Same hits, different columns',
        body: 'For [[ui:Replay hits]], set [[ui:Trials]] and a [[ui:Seed]], then select [[ui:Run samples]]. Each trial starts from the same initial grid and shields. Impact columns and meson rolls are sampled afresh, not taken from the replay.',
        detail: 'Select [[ui:Keep as A]], change the target or hits in [[ui:Armour and hits]], then select [[ui:Compare A and B]]. Each pair uses the same draw for each hit, scaled to the width of each grid. [[ui:Import JSON]] opens either a saved landed-hit file or an ordered salvo report without losing the current analysis if the file fails checks.',
        anchor: 'armour-replay.samples.controls',
      },
      {
        title: 'Compare armour thicknesses',
        body: 'Select [[ui:Weapon salvos]] to start with intact armour instead of the replay target. Set [[ui:Columns]], [[ui:Fewest layers]] and [[ui:Most layers]]. Enter the damage at impact and the number of hits that landed, then select [[ui:Compare layers]].',
        detail: 'Compare up to 32 consecutive thicknesses. Each trial uses the same columns and meson rolls at every thickness. Use the same [[ui:Seed]] to repeat the comparison, or [[ui:Export JSON]] to save the inputs, assumptions, omissions and results for later verification.',
        anchor: 'armour-replay.samples.mode',
      },
      {
        title: 'Timing the hits',
        body: 'Use [[ui:Add salvo]] for another weapon or a later volley. [[ui:Gap before (s)]] is the time since the preceding salvo. With a gap of zero, hits still land in list order but shields have no time to recharge.',
        detail: 'Each trial starts at [[ui:Full shields]]. During a gap, multiply the seconds by [[ui:Recharge (points/s)]] to find how much strength returns, up to the starting strength. Armour stays damaged. The limit is 32 salvos and 1,000 hits in all.',
        anchor: 'armour-replay.samples.salvos',
      },
      {
        title: 'Reading the sample',
        body: 'A breach means a column lost its last intact cell and is not itself internal damage. Penetration counts points that passed through the armour grid. Electronic bypass affects electronics only and is listed separately from grid penetration. Calculations stop at the hull, without extra intensity damage, component losses, repairs or ship survival.',
        detail: 'Opening a saved ordered salvo report replays it before showing the verified results, and [[ui:Load into editor]] restores the target, salvos, trials and seed. Intervals describe sampling uncertainty. Paired results share the same draws. An incomplete run counts only trials that finished at every thickness and cannot be exported.',
        anchor: 'armour-replay.samples.results',
      },
    ],
    terms: ['estimated-output'],
  },
  {
    id: 'armour-replay.attack',
    title: 'Attack setup',
    subtitle: 'Follow an attack from the order to fire to the equipment left working on the target.',
    cards: [
      {
        title: 'Try a worked attack',
        body: 'Choose a [[ui:Worked example]] and select [[ui:Load example]] to replace all ships and orders with editable assumptions. Use [[ui:Replay controls]] to go straight to the supplied rolls.',
        detail: 'With a defender from Weapon Readiness, choose the attacker or select [[ui:Use example salvo]]. [[ui:Compare defences]] runs the same attack against the saved assignments and the proposed ones.',
        anchor: 'armour-replay.attack.examples',
      },
      {
        title: 'Separation and motion',
        body: 'Enter [[ui:Assumed range (km)]] or leave it blank to measure the distance between two positions in the same system. Use [[ui:Position and velocity]] to enter both velocity components for each ship.',
        detail: 'A speed alone gives no direction. The relative speed is the length of the difference between the two velocity vectors. A lost contact gives a last known position, not a current range.',
        anchor: 'armour-replay.attack.range',
      },
      {
        title: 'What the save supplies',
        body: 'Choose a [[ui:Source]] for each side. A saved ship gives the equipment still working and the ammunition aboard. A class gives the design. A contact supplies only what the race detected.',
        detail: 'Class detection, the last firing of a weapon and the latest contact are separate dates. Reported armour strength gives neither grid dimension. Enter lost cells as column:depth pairs separated by commas, or 0 for intact armour.',
        anchor: 'armour-replay.attack.sides',
      },
      {
        title: 'Assumptions',
        body: 'Enter missing values or use [[ui:Add assumed mount]] for a weapon outside the saved fit. A turret already counts all its barrels in the shots per mount.',
        detail: 'The selected sources need not describe opposing ships. Check the orders and specify any missing conditions. [[ui:Export inputs]] saves the starting figures, not a replay. Changing the save, branch or viewing race clears the setup.',
        anchor: 'armour-replay.attack.sides',
      },
      {
        title: 'Supporting defence',
        body: 'Select [[ui:Add supporting ship]] to give the target an escort. Check both coordinates in [[ui:Position and velocity]], then set the weapon assignments and [[ui:Order]] for each control. Use [[ui:Remove support]] to return to two ships.',
        detail: 'The escort shares active detections with the target. An assumed separation keeps a known target in place and moves the firing ship. Controlled beams and interceptors can cover another ship, but CIWS and ship decoys cannot. Only the chosen ships and batteries take part.',
        anchor: 'armour-replay.attack.sides',
      },
      {
        title: 'Launching without a target',
        body: 'For a mine or an independently guided missile, set [[ui:Launch ready ordnance]] on the firing ship. This fleet order uses ready launchers before normal fire, regardless of the assigned target.',
        detail: 'An [[ui:Active missile seeker]] can acquire a detected ship within range. A stationary mine still needs the target within separation range to release its second stage. A missile waiting for a target can leave the attack unfinished.',
        anchor: 'armour-replay.attack.sides',
      },
      {
        title: 'Replay one attack',
        body: 'Set [[ui:Calculation]] to [[ui:Seeded attack]] or [[ui:Supplied rolls]], then select [[ui:Replay attack]]. A seed repeats the modelled draws. It cannot recover rolls from a played battle.',
        detail: 'For [[ui:Rolls in order]], give a whole number from 1 to the number of sides for each die. A random fraction starts at 0 and must be less than 1. The next roll depends on the earlier results. The calculation stops at a missing roll or an unknown value it needs.',
        anchor: 'armour-replay.attack.run',
      },
      {
        title: 'Test a ship from Weapon Readiness',
        body: 'Choose a firing ship or select [[ui:Use example salvo]]. With a proposed assignment, select [[ui:Compare defences]] to run the saved and proposed defences against the same attack.',
        detail: 'Check [[ui:Inspect attack]] for the shots spent and missiles destroyed in each replay. A missed shot used charge. A weapon without a detection, enough charge or sufficient range may never fire. Check the launch as well: jamming can keep the attacker from firing.',
        anchor: 'armour-replay.attack.run',
      },
      {
        title: 'Compare two setups',
        body: 'Use [[ui:Keep as A]], edit the setup for B, then select [[ui:Compare A and B]]. Keep the total duration the same. Matching events use the same draws in each pair.',
        detail: 'Choose [[ui:Trials]] without keeping A to sample one setup. Check how many trials finished before interpreting an estimate. A missile still in flight or an acid burn still due can change the outcome.',
        anchor: 'armour-replay.attack.run',
      },
      {
        title: 'Read the damage',
        body: 'Follow [[ui:Attack sequence]] in time order. Use [[ui:Inspect hit]] to examine the armour after a landed hit. Check [[ui:Equipment at last event]] for the condition at the end of the run.',
        detail: 'A shot that never fired is not a miss. Several successful rolls may precede target destruction, with no further hits applied afterwards. A stopped calculation does not establish that the ship survived.',
        anchor: 'armour-replay.attack.result',
      },
      {
        title: 'Reopen a report',
        body: 'Use [[ui:Export report]] for the inputs, assumptions, draws and results. [[ui:Open report]] recalculates the attack from the file before showing it.',
        detail: 'A report uses its own snapshot, not the current save. If the file is incompatible or its results differ, the current result stays in place. Files from [[ui:Armour samples]] open there instead.',
        anchor: 'armour-replay.attack.run',
      },
    ],
    terms: ['hull-space'],
  },
])

export const ARMOUR_REPLAY_ANCHORS = freezeContent({
  'armour-replay.attack.examples': { component: 'components/armour/AttackSetup.vue', reason: 'Shown in Attack setup.' },
  'armour-replay.attack.run': { component: 'components/armour/AttackRun.vue', reason: 'Shown in Attack setup.' },
  'armour-replay.attack.result': { component: 'components/armour/AttackRun.vue', reason: 'Shown after replaying an attack or opening a report.' },
  'armour-replay.attack.range': { component: 'components/armour/AttackSetup.vue', reason: 'Shown in Attack setup.' },
  'armour-replay.attack.sides': { component: 'components/armour/AttackSetup.vue', reason: 'Shown in Attack setup.' },
  'armour-replay.samples.controls': { component: 'components/armour/ArmourSamples.vue', reason: 'Shown in Armour samples.' },
  'armour-replay.samples.mode': { component: 'components/armour/ArmourSamples.vue', reason: 'Shown in Armour samples.' },
  'armour-replay.samples.salvos': { component: 'components/armour/ArmourSamples.vue', reason: 'Shown when Weapon salvos mode is selected.' },
  'armour-replay.samples.results': { component: 'components/armour/ArmourSamples.vue', reason: 'Shown after a sampling run.' },
  'armour-replay.hits.target': { component: 'pages/armour-replay.vue', reason: 'Always shown in Armour and hits.' },
  'armour-replay.hits.shots': { component: 'pages/armour-replay.vue', reason: 'Always shown in Armour and hits.' },
  'armour-replay.hits.grid': { component: 'pages/armour-replay.vue', reason: 'Shown when the target and all hits are valid.' },
  'armour-replay.hits.results': { component: 'pages/armour-replay.vue', reason: 'Shown after at least one valid hit on a known target.' },
})
