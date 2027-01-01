import { admitTopics, freezeContent } from './registration'

export const CLASS_PLANNER_TOPICS = admitTopics('class-planner', [
  {
    id: 'class-planner.toolbar',
    title: 'Class, saved plan and alternatives',
    subtitle: 'Open a ship class or a blank hull, and choose which fit to work on.',
    cards: [
      {
        title: 'Class and saved plan',
        body: 'Pick a [[ui:Ship class]] to start from its fittings, or clear it for a blank hull. [[ui:Save]] keeps the alternatives under [[ui:Plan name]], and [[ui:Saved plan]] opens them again.',
        detail: 'A saved plan holds the fittings, not the figures, which are worked out again from the save that is open. It belongs to the race on this branch of the campaign. A part that changed since, or whose ID another design now has, is marked in its row with what changed, and the figures use the design of the open save. A part that is gone leaves the figures unknown until it is taken out.',
        anchor: 'class-planner.toolbar.plan',
      },
      {
        title: 'Saved class and alternatives',
        body: 'Select a fit to show it in every section. The saved class is read-only. [[ui:Copy to edit]] or [[ui:Copy]] makes another alternative, up to three.',
        detail: 'Changes are shown against the saved class. On a blank hull they are shown against the first alternative.',
        anchor: 'class-planner.toolbar.alternatives',
      },
      {
        title: 'Refits, yards and deployment',
        body: 'The links beside the fit open [[ui:Shipyards]] on its refit from or to the saved class, or on when each yard could start it. [[ui:Deployment]] opens the fit in the [[ui:Deployment Planner]].',
        detail: 'An alternative goes there as it was last saved, so it has no link while the plan has unsaved changes. It has no clock or stock of its own in a deployment until one is stated. The yards treat it as a hypothetical class: nothing can start until the class is designed in the game, and there is no date while one of its parts is still to be designed and researched. If the plan was changed elsewhere since it was opened, it has to be opened again first.',
        anchor: 'class-planner.toolbar.shipyards',
      },
    ],
    terms: ['component-design', 'hull-space', 'estimated-output'],
  },
  {
    id: 'class-planner.fittings',
    title: 'Fittings',
    subtitle: 'Set the armour, deployment, drives and parts of the selected fit.',
    cards: [
      {
        title: 'Armour, deployment and sized drives',
        body: 'Set the armour design, [[ui:Layers]] and [[ui:Deployment]]. A new jump drive or cloak is sized for the finished ship and takes the place of the fitted one.',
        detail: 'Left empty, the armour is the best one researched. A hull with [[ui:No armour]] has one layer of structural shell and loses its engines and military parts, as in the game. A new drive or cloak still has to be designed and researched.',
        anchor: 'class-planner.fittings.hull',
      },
      {
        title: 'Adding parts',
        body: '[[ui:Add a part]] lists the race\'s researched designs, obsolete ones last. Picking a design that is already fitted adds one more.',
        detail: 'A [[ui:Manual part]] stands for a design that does not exist yet. It adds its size, cost, crew and minerals to the hull, but no engine power, sensor, weapon, capacity or reactor output. Any fit check that needs a missing quantity reports what could not be checked instead of clearing the check or hiding the part.',
        anchor: 'class-planner.fittings.add',
      },
      {
        title: 'Parts list',
        body: 'Type a count or use the minus and plus buttons. Armour is counted in layers. [[ui:HS]], [[ui:BP]], [[ui:Crew]] and [[ui:Power]] are for all parts of the row together.',
        detail: 'The game fits armour and crew quarters itself, and adds a Bridge above 22 HS, so those rows have no count to edit. In [[ui:Power]], reactors count as plus and the recharge of the weapons as minus, both per 5 seconds.',
        anchor: 'class-planner.fittings.parts',
      },
    ],
    terms: ['hull-space', 'build-points', 'component-design', 'deployment-time'],
  },
  {
    id: 'class-planner.summary',
    title: 'Figures',
    subtitle: 'Every figure of the saved class and its alternatives, side by side.',
    cards: [
      {
        title: 'Figures and changes',
        body: 'Each column is one fit. The small figure beside a value is its change. [[ui:Compare results]] lists the main figures and the minerals, with a text summary, JSON and CSV.',
        detail: 'A figure of the saved class that differs from the one stored in the save also shows the stored one. A dash is a figure that cannot be worked out, not zero. A class without engines has a speed of 1 km/s, as in the game.',
        anchor: 'class-planner.summary.table',
      },
    ],
    terms: ['hull-space', 'speed', 'range-endurance', 'maintenance-life', 'maintenance-supply', 'estimated-output'],
  },
  {
    id: 'class-planner.armour',
    title: 'Armour layers',
    subtitle: 'What more or fewer layers do to the ship.',
    cards: [
      {
        title: 'Layers against the ship',
        body: 'Each row is the whole fit at that number of layers. [[ui:Use]] puts the row in the fit.',
        detail: 'More layers make the hull larger, and a larger hull needs more armour for each layer. New drives and cloaks grow with it.',
        anchor: 'class-planner.armour.table',
      },
    ],
    terms: ['hull-space', 'speed', 'maintenance-life'],
  },
  {
    id: 'class-planner.maintenance',
    title: 'Engineering and maintenance',
    subtitle: 'What more or fewer engineering spaces do to the ship.',
    cards: [
      {
        title: 'Engineering count',
        body: 'Each row is the whole fit with that many of the largest engineering design fitted. The maintenance storage stays as it is.',
        detail: '[[ui:Expected life (years)]] adds up the supplies the expected failures take in each year since the last overhaul, until the full supplies of the class are spent. It is the maintenance life the game gives a class, and the ship can fail sooner or later than that.',
        anchor: 'class-planner.maintenance.table',
      },
    ],
    terms: ['maintenance-life', 'maintenance-supply'],
  },
  {
    id: 'class-planner.crew',
    title: 'Deployment and crew',
    subtitle: 'What a longer or shorter deployment takes.',
    cards: [
      {
        title: 'Crew quarters',
        body: 'The crew quarters the game fits for the crew, hangar berths and deployment.',
        detail: 'The game takes the largest quarters first and tops up with the smallest. That is not always the lightest mix.',
        anchor: 'class-planner.crew.quarters',
      },
      {
        title: 'Deployment table',
        body: 'Each row is the whole fit at that deployment. [[ui:Use]] puts the row in the fit.',
        detail: 'Below 3 months the class carries a smaller crew and is always military. From 3 months the crew stays the same and only its housing grows.',
        anchor: 'class-planner.crew.table',
      },
    ],
    terms: ['deployment-time', 'hull-space'],
  },
  {
    id: 'class-planner.power',
    title: 'Weapon power',
    subtitle: 'Reactor output against what the weapons draw.',
    cards: [
      {
        title: 'Demand and output',
        body: '[[ui:Spare]] is the output left over. The demand is what all weapons take to recharge at their full rate. A shortfall makes them fire more slowly.',
        anchor: 'class-planner.power.balance',
      },
      {
        title: 'Reactor search',
        body: '[[ui:Fit reactors]] looks for the lightest mix of up to ten researched, non-obsolete reactors that covers the demand. [[ui:Apply the package]] replaces the reactors of the fit with it.',
        anchor: 'class-planner.power.search',
      },
    ],
    terms: ['hull-space', 'build-points'],
  },
  {
    id: 'class-planner.packages',
    title: 'Engineering and storage packages',
    subtitle: 'Different ways to reach the same expected life, and what each one costs.',
    cards: [
      {
        title: 'Finding packages',
        body: 'Set a [[ui:Target life]] and the [[ui:Most parts]] to use, then select [[ui:Compare packages]]. [[ui:Stop]] keeps the packages found so far. Changing the fit, target, or save clears them.',
        detail: 'Only engineering spaces and maintenance storage change, with researched designs that are not obsolete, priced at each design\'s actual BP on the settled hull. All other parts, the armour layers and the deployment stay, and a new jump drive or cloak is resized with the hull. Small domains try every package in the part limit. Larger domains run a bounded cost-aware search across both military and commercial options, including small engineering and storage parts.',
        anchor: 'class-planner.packages.search',
      },
      {
        title: 'Recommended package',
        body: 'The cheapest package found that reaches the target, meets the [[ui:Mission brief]] when it has a requirement, keeps the class military or commercial and adds no warning. Search limits and whether the result was exhaustive or bounded appear beside the recommendation.',
        detail: 'A requirement that cannot be judged does not count as met. [[ui:Endurance]], for example, needs the [[ui:Cruise power]] of the brief.',
        anchor: 'class-planner.packages.table',
      },
      {
        title: 'Comparing packages',
        body: 'Each row is the whole ship with that package, settled again with its armour and crew quarters. The small figures are the changes from the [[ui:Current fit]]. [[ui:Use]] puts a package in the fit.',
        detail: 'Efficient packages are not beaten on both cost and supplies together (and life as well when every package within the part limit was tried). Lighter ones cost more or carry fewer supplies; packages failing the brief follow the rest, and those switching military or commercial type come last. [[ui:Mission brief]] names the shortfall.',
        anchor: 'class-planner.packages.table',
      },
      {
        title: 'Expected life',
        body: '[[ui:Expected life (years)]] is how long the full supplies should cover the expected failures without an overhaul. It is an average, so a ship can run out sooner. The series ends at 200 years. A commercial class has no failures.',
        anchor: 'class-planner.packages.table',
      },
    ],
    terms: ['maintenance-life', 'maintenance-supply', 'build-points', 'hull-space'],
  },
  {
    id: 'class-planner.sweeps',
    title: 'Fuel and sensor sweeps',
    subtitle: 'What other fuel loads or sensor counts do to the whole ship.',
    cards: [
      {
        title: 'Range to try',
        body: 'Pick what to [[ui:Sweep]] and set [[ui:From]], [[ui:To]] and [[ui:Step]]. The points are listed before [[ui:Run sweep]] starts, and [[ui:Stop]] keeps those worked out so far.',
        detail: 'Until a value is typed, the range follows the fit. One sweep has at most 200 points. Changing the fit, range, or save clears the result.',
        anchor: 'class-planner.sweeps.range',
      },
      {
        title: 'What stays fixed',
        body: 'Only the fuel tanks or the copies of one sensor change. The parts, armour layers and deployment listed here are the same at every point.',
        detail: 'The hull is settled again at each point, so the armour, crew quarters and speed follow, and a new drive or cloak is resized. Other combinations of parts are not tried, so no point is the best design overall.',
        anchor: 'class-planner.sweeps.fixed',
      },
      {
        title: 'Points',
        body: 'Each row is the whole fit at that point. [[ui:Use]] puts it in the fit, and [[ui:CSV]] exports all rows with their component names and assumptions. [[ui:New warnings]] shows what the current fit is not warned about, such as a jump drive that becomes too small.',
        detail: 'Fuel uses the lightest mix of researched, non-obsolete tanks that holds the litres asked for, so the fuel fitted can be slightly more. The mission brief on this page judges each point: a point stays open when a figure the brief needs is unknown.',
        anchor: 'class-planner.sweeps.table',
      },
    ],
    terms: ['range-endurance', 'speed', 'maintenance-life', 'hull-space'],
  },
  {
    id: 'class-planner.jump',
    title: 'Jump drives',
    subtitle: 'Drives that move this ship, and drives for a tender.',
    cards: [
      {
        title: 'Tender for another class',
        body: 'Pick the largest class the ship should take through a jump point to add tender drives to the table.',
        detail: 'A tender that stays at the jump point can be larger than its own drive allows. One that goes through needs a drive that covers itself as well.',
        anchor: 'class-planner.jump.tender',
      },
      {
        title: 'Drives',
        body: '[[ui:Moves]] says which ships the drive takes, or why it cannot. [[ui:Use]] fits a new drive that is sized again with every change of the hull.',
        detail: 'The capacity limits each ship, not their total. A military drive moves every ship, a commercial one only ships with commercial engines or none. [[ui:Squadron]] is the most ships in a squadron transit, and [[ui:Radius (km)]] the farthest from the jump point they arrive. New drives use the best jump technology of the race. The hull of the ship is settled with each drive.',
        anchor: 'class-planner.jump.table',
      },
    ],
    terms: ['jump-point', 'hull-space'],
  },
  {
    id: 'class-planner.bays',
    title: 'Hangar bays',
    subtitle: 'Which craft the bays of the fit take, and which bays would take them all.',
    cards: [
      {
        title: 'Craft roster',
        body: 'Pick a ship class or another alternative of the plan in [[ui:Add craft]], then set its [[ui:Count]]. The roster is kept with the saved plan and is the same for every alternative.',
        detail: 'Craft are loaded in the order of the list, so those listed first take the space first. A craft of unknown size leaves the space for the rest unknown too. An alternative\'s size comes from the plan, so fits relying on it are marked assumed.',
        anchor: 'class-planner.bays.roster',
      },
      {
        title: 'Space in the bays',
        body: '[[ui:Bays hold]] is the space of all bays together, and a craft can span several of them. A craft fits while its whole size is no more than the space left.',
        detail: 'Military craft may use commercial bays and the other way round, but one class cannot have both kinds of bay. A roster can fill the bays exactly, but an instant build lists a mothership only when it has space to spare. The class window of the game lists craft above 1,000 t only with larger parasites allowed. Fitting says nothing about launch, landing or recovery, which also depend on where the ships are, what is already aboard and damage to the bays.',
        anchor: 'class-planner.bays.fit',
      },
      {
        title: 'Bays for the whole roster',
        body: 'Each row replaces all hangar bays of the fit with researched ones that take the whole roster. [[ui:Use]] puts them in the fit.',
        detail: 'The lightest bays take the fewest HS and the cheapest the fewest BP, counting the bays alone. Another mix can need less crew space, which could make the finished ship slightly lighter or cheaper. Obsolete designs are left out. Armour, crew quarters and speed are worked out again for the finished ship, and a new jump drive or cloak is resized. Any military bay makes the class military.',
        anchor: 'class-planner.bays.packages',
      },
    ],
    terms: ['hull-space', 'build-points', 'component-design'],
  },
  {
    id: 'class-planner.signatures',
    title: 'Signatures',
    subtitle: 'What the ship shows to sensors, with and without a cloak.',
    cards: [
      {
        title: 'Cloak comparison',
        body: 'Cross-section is what active sensors see. Thermal is at full power, and EM is that of the shields when raised.',
        detail: 'A cloak lowers the cross-section only while it covers the whole ship, the cloak included. It changes neither thermal nor EM. A new cloak uses the best cloak technology of the race and is a military part.',
        anchor: 'class-planner.signatures.table',
      },
    ],
    terms: ['hull-space', 'sensor-resolution'],
  },
  {
    id: 'class-planner.type',
    title: 'Military or commercial',
    subtitle: 'The type of the class and what decides it.',
    cards: [
      {
        title: 'Type of the fit',
        body: 'The type the game would give the fit, and what it means for yards and maintenance. [[ui:Refits from the saved class]] opens the [[ui:Shipyard Planner]] with that class.',
        detail: 'A commercial class has no military part, a deployment of 3 months or more, no thermal, EM or active sensor above 1 HS and at least 1 HS of engineering. Commercial and naval yards can build it, and it has no maintenance failures. A military class needs a naval yard, since commercial yards cannot retool for it, and maintenance facilities or its own supplies. A refit can be priced only against a class that exists in the save.',
        anchor: 'class-planner.type.verdict',
      },
      {
        title: 'Reasons',
        body: 'Any one of these makes a class military. Every listed reason must be cleared for it to be commercial.',
        anchor: 'class-planner.type.reasons',
      },
    ],
    terms: ['refit', 'retool', 'deployment-time'],
  },
  {
    id: 'class-planner.minerals',
    title: 'Minerals',
    subtitle: 'What each fit takes to build.',
    cards: [
      {
        title: 'Minerals per ship',
        body: 'The minerals of all parts of one ship, armour and crew quarters included.',
        anchor: 'class-planner.minerals.table',
      },
    ],
    terms: ['build-points'],
  },
  {
    id: 'class-planner.mission-brief',
    title: 'Mission brief',
    subtitle: 'Judge every fit against what the ship is for.',
    cards: [
      {
        title: 'Requirements',
        body: 'Fill in what the ship must do. An empty field is not required. [[ui:Preset]] shows what it would change first.',
        detail: 'The briefs are shared with the [[ui:Propulsion Planner]] and kept for the race on every branch of the campaign.',
        anchor: 'class-planner.mission-brief.requirements',
      },
      {
        title: 'Preferences',
        body: 'Up to three figures that order the fits with the same verdict.',
        anchor: 'class-planner.mission-brief.preferences',
      },
      {
        title: 'Verdicts',
        body: 'Every fit with the requirements it violates or leaves unknown. Expand a row to see each requirement.',
        anchor: 'class-planner.mission-brief.results',
      },
    ],
    terms: ['speed', 'range-endurance', 'deployment-time'],
  },
  {
    id: 'class-planner.ships',
    title: 'Ships of this class',
    subtitle: 'How the ships already built to the saved class are doing.',
    cards: [
      {
        title: 'Class estimate',
        body: 'What a new ship of the saved class should manage: full supplies, a clock at zero and no maintenance support.',
        detail: 'It comes from the saved class alone. The alternatives and the state of the ships do not change it.',
        anchor: 'class-planner.ships.estimate',
      },
      {
        title: 'Ships in the save',
        body: 'Each ship is listed once, with links to the route and the deployment of its fleet. [[ui:Maintenance clock (years)]] is the time since its last overhaul. [[ui:Supplies (MSP)]], [[ui:Deployment (months)]], and [[ui:Crew]] stand against what the class is planned for.',
        detail: 'The deployment clock runs from the last shore leave. A ship past the planned deployment is marked [[ui:Overdue]] and loses morale. Some classes are exempt from the deployment check and are marked [[ui:Not checked]].',
        anchor: 'class-planner.ships.table',
      },
      {
        title: 'Failure rate',
        body: '[[ui:Failure rate without support (% a year)]] is the annual failure rate of the class times the maintenance clock of the ship in years. A ship with full maintenance support has no failures. The rate can pass 100%, which means more than one failure expected in a year.',
        detail: 'Commercial ships, ships in a shipyard task, ships in a military hangar and ships that are exempt from maintenance, because their class was copied from a Swarm class, are not tested for failures. Damaged engineering makes a ship fail more often than its class. How much more is not worked out, so its rate is unknown until it is repaired.',
        anchor: 'class-planner.ships.failures',
      },
    ],
    terms: ['maintenance-life', 'maintenance-supply', 'deployment-time', 'estimated-output'],
  },
])

export const CLASS_PLANNER_ANCHORS = freezeContent({
  'class-planner.toolbar.plan': { component: 'pages/class-planner.vue', reason: 'Always shown once the Class Planner inputs load.' },
  'class-planner.toolbar.alternatives': { component: 'pages/class-planner.vue', reason: 'Always shown once the Class Planner inputs load.' },
  'class-planner.toolbar.shipyards': { component: 'pages/class-planner.vue', reason: 'Always shown once the Class Planner inputs load.' },
  'class-planner.fittings.hull': { component: 'components/planner/class/PlanFittings.vue', reason: 'Shown while an alternative is selected.' },
  'class-planner.fittings.add': { component: 'components/planner/class/PlanFittings.vue', reason: 'Always shown in Fittings.' },
  'class-planner.fittings.parts': { component: 'components/planner/class/PlanFittings.vue', reason: 'Always shown in Fittings.' },
  'class-planner.summary.table': { component: 'components/planner/class/PlanFigures.vue', reason: 'Always shown in Figures.' },
  'class-planner.armour.table': { component: 'components/planner/class/PlanArmour.vue', reason: 'Shown while the hull has armour.' },
  'class-planner.maintenance.table': { component: 'components/planner/class/PlanMaintenance.vue', reason: 'Shown for a military fit when the race has an engineering design.' },
  'class-planner.crew.quarters': { component: 'components/planner/class/PlanCrew.vue', reason: 'Shown once the hull is worked out.' },
  'class-planner.crew.table': { component: 'components/planner/class/PlanCrew.vue', reason: 'Always shown in Deployment and crew.' },
  'class-planner.power.balance': { component: 'components/planner/class/PlanPower.vue', reason: 'Always shown in Weapon power.' },
  'class-planner.power.search': { component: 'components/planner/class/PlanPower.vue', reason: 'Shown while an alternative is selected.' },
  'class-planner.packages.search': { component: 'components/planner/class/PlanPackages.vue', reason: 'Always shown in Engineering and storage packages.' },
  'class-planner.packages.table': { component: 'components/planner/class/PlanPackages.vue', reason: 'Shown once a package is found.' },
  'class-planner.sweeps.range': { component: 'components/planner/class/PlanSweeps.vue', reason: 'Always shown in Fuel and sensor sweeps.' },
  'class-planner.sweeps.fixed': { component: 'components/planner/class/PlanSweeps.vue', reason: 'Always shown in Fuel and sensor sweeps.' },
  'class-planner.sweeps.table': { component: 'components/planner/class/PlanSweeps.vue', reason: 'Shown once a sweep has worked out a point.' },
  'class-planner.jump.tender': { component: 'components/planner/class/PlanJump.vue', reason: 'Always shown in Jump drives.' },
  'class-planner.jump.table': { component: 'components/planner/class/PlanJump.vue', reason: 'Shown once the drives are worked out.' },
  'class-planner.bays.roster': { component: 'components/planner/class/PlanBays.vue', reason: 'Always shown in Hangar bays.' },
  'class-planner.bays.fit': { component: 'components/planner/class/PlanBays.vue', reason: 'Always shown in Hangar bays.' },
  'class-planner.bays.packages': { component: 'components/planner/class/PlanBays.vue', reason: 'Shown once the roster has craft.' },
  'class-planner.signatures.table': { component: 'components/planner/class/PlanSignatures.vue', reason: 'Always shown in Signatures.' },
  'class-planner.type.verdict': { component: 'components/planner/class/PlanClassType.vue', reason: 'Shown once the hull is worked out.' },
  'class-planner.type.reasons': { component: 'components/planner/class/PlanClassType.vue', reason: 'Shown for a military fit.' },
  'class-planner.minerals.table': { component: 'components/planner/class/PlanMinerals.vue', reason: 'Always shown in Minerals.' },
  'class-planner.mission-brief.requirements': { component: 'components/planner/MissionBriefPanel.vue', reason: 'Always shown in Mission brief.' },
  'class-planner.mission-brief.preferences': { component: 'components/planner/MissionBriefPanel.vue', reason: 'Always shown in Mission brief.' },
  'class-planner.mission-brief.results': { component: 'components/planner/MissionBriefPanel.vue', reason: 'Always shown in Mission brief.' },
  'class-planner.ships.estimate': { component: 'components/planner/class/PlanShips.vue', reason: 'Shown while a saved class is chosen.' },
  'class-planner.ships.table': { component: 'components/planner/class/PlanShips.vue', reason: 'Shown while the saved class has ships.' },
  'class-planner.ships.failures': { component: 'components/planner/class/PlanShips.vue', reason: 'Shown while the saved class has ships.' },
})
