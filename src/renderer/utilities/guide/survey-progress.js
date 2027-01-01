import { admitTopics, freezeContent } from './registration'

export const SURVEY_PROGRESS_TOPICS = admitTopics('survey-progress', [
  {
    id: 'survey-progress.map',
    title: 'Survey map',
    subtitle: 'See remaining survey work across known systems and jump to system breakdowns.',
    cards: [
      {
        title: 'System shading and survey ship rings',
        body: 'A system\'s colour shows which surveys are left in it, and the size of its dot how many points remain. A ring marks a system with survey ships in it.',
        anchor: 'survey-progress.map.legend',
      },
      {
        title: 'Map coordinates, zoom gestures, and selecting a system',
        body: 'Systems are drawn where the game\'s galactic map has them. A system the game left at its centre is drawn beside a linked system, and one with no place at all is left out. The wheel zooms, a drag pans, and selecting a system highlights it in [[ui:Systems]].',
        detail: 'Selecting a system clears [[ui:Search systems]], sorts [[ui:Systems]] by remaining work, expands the selected row, scrolls to [[ui:Systems]], and keeps a finished system visible even when [[ui:Show fully surveyed]] is off. The [[ui:Gravitational survey left]] tile counts known systems only.',
        anchor: 'survey-progress.map.canvas',
      },
    ],
    terms: ['survey-progress', 'estimated-output'],
  },
  {
    id: 'survey-progress.systems',
    title: 'Systems',
    subtitle: 'Compare remaining gravitational and geological survey points and in-system finish times.',
    cards: [
      {
        title: 'Filter fully surveyed and search systems',
        body: 'Toggle [[ui:Show fully surveyed]] to include finished systems, or filter the system table by name with [[ui:Search systems]].',
        anchor: 'survey-progress.systems.controls',
      },
      {
        title: 'Survey points and fleet time estimates',
        body: 'Compare gravitational locations left, geological body points left (excluding banned bodies), the survey fleets there, and time to finish for ships already in the system; expand a row for individual body points and location costs.',
        detail: 'Each gravitational location takes the number of points the save stores for its system. Each body that is not banned takes its radius in km divided by 10, or by 100 for a gas giant or superjovian, and at least 1 point. Systems with zero locations and zero bodies read Done. Fleets with one kind of sensor work side by side. A fleet with both kinds divides its time between the two surveys so that the system is finished soonest, and travel between targets is not counted.',
        anchor: 'survey-progress.systems.table',
      },
    ],
    terms: ['survey-progress', 'speed', 'estimated-output'],
  },
  {
    id: 'survey-progress.fleets',
    title: 'Survey fleets',
    subtitle: 'Inspect geological and gravitational survey rates, officer multipliers, and current orders.',
    cards: [
      {
        title: 'Daily survey points and rate estimates',
        body: 'Inspect each survey fleet\'s location, ship names, estimated geological and gravitational points per day, and active orders; select a system or fleet link to open [[ui:Galaxy Map]] or [[ui:Route Finder & Distances]].',
        detail: 'A fleet\'s points a day are worked out ship by ship: the rating of its undamaged sensors times 24 hours, its officer factor, its crew morale and the share of its crew aboard. The ships are added up, embarked ones included, and the sum is multiplied by the naval admin Survey share in range and by the game\'s survey speed. The officer factor is the science officer\'s Survey bonus, which applies only while the Science Department is undamaged, times the captain\'s bonus: the full bonus for a ship of 20 hull spaces or less, half of it for a larger one, and 1 with no captain. The game applies a short-crewed ship\'s crew share twice, and the result depends on the order of the ships, so such a fleet\'s rate lies in a range. The game keeps a fleet\'s gravitational rate in memory until the save is reloaded, so the rate shown may not be the game\'s until then.',
        anchor: 'survey-progress.fleets.table',
      },
      {
        title: 'Return rules and ship limits',
        body: 'Expand a fleet to inspect [[ui:Conditional orders]] beside its fuel, maintenance supplies and planned deployment. The first true condition ends the scan, even if its action finds no destination.',
        detail: 'A standing order chooses survey targets only when the move queue is empty. The geological distance limit applies to bodies, not survey locations, system moves or return routes. Copy-on-detach settings do not turn either scan on or off. The return estimate assumes no active diversion because the save does not record whether one is in progress. The route link shows the endpoints for comparison, not a queued order.',
        anchor: 'survey-progress.fleets.table',
      },
    ],
    terms: ['survey-progress', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'survey-progress.queue',
    title: 'Saved survey queue',
    subtitle: 'Compare flight time with the work left in each saved survey order.',
    cards: [
      {
        title: 'Orders and remaining targets',
        body: 'Select a [[ui:Survey fleet]] to follow the saved orders through the last survey. The count beside each fleet includes surveys already in progress. The save does not identify who issued an order.',
        detail: 'The counts outside the queues exclude each distinct open target with a saved survey order. An order for a target already surveyed still carries its own work. The time in [[ui:Systems]] remains an optimal split of all local work without travel, not the time for a fleet to fly a route.',
        anchor: 'survey-progress.queue.fleet',
      },
      {
        title: 'Flight and work',
        body: 'An arrived survey has no flight left. Divide the remaining points by the current fleet rate for the survey kind. A fleet with both sensors completes one order at a time. The next flight starts at the transit exit or where the fleet finishes work.',
        detail: 'Static positions come from the save. Fixed points need no clock. Ages compare saved positions with game time, even when the estimate advances a body to departure or arrival. Propagation uses half-hour steps for flight and an estimated update schedule. An unknown leg prevents a queue total, but later fixed legs can still have distances and flight times.',
        anchor: 'survey-progress.queue.legs',
      },
    ],
    terms: ['survey-progress', 'speed', 'estimated-output'],
  },
  {
    id: 'survey-progress.probes',
    title: 'Probe comparison',
    subtitle: 'Find the quickest probe design for the geological survey work left on one body.',
    cards: [
      {
        title: 'Launch and target',
        body: 'Select a [[ui:Launch fleet]] and a [[ui:Survey body]] in the same system. Set [[ui:Probe count]] to compare salvos of equal size. Proposed designs come from saved comparisons in [[ui:Missile Designer]].',
        detail: 'The fleet supplies the launch position only. The comparison assumes a normal waypoint on the body and holds both positions fixed. It does not check launchers or ammunition. A staged probe has no rank if its deployment or arrival is uncertain.',
        anchor: 'survey-progress.probes.controls',
      },
      {
        title: 'Time to finish',
        body: '[[ui:Total]] adds [[ui:Travel]] to the time needed at the body. Only points already credited to probes reduce the work left. A completed survey needs no launch.',
        detail: 'Multiply the geological strength per probe by the number of probes and apply the game\'s survey speed percentage to get the hourly rate. Aurora credits surviving probes at construction updates. A powered probe needs at least one subpulse of endurance left on arrival, and it may run out before the next update.',
        anchor: 'survey-progress.probes.results',
      },
    ],
    terms: ['survey-progress', 'speed', 'estimated-output'],
  },
  {
    id: 'survey-progress.coverage',
    title: 'Probe coverage',
    subtitle: 'Estimate when a body leaves a stationary probe behind.',
    cards: [
      {
        title: 'Fixed position and range',
        body: 'Select a system and body. [[ui:Body at save]] leaves the probe where the body was at the time of the save. Choose [[ui:Coordinates]] to enter a different position in that system.',
        detail: 'Choose a [[ui:Saved active sensor]] to use its range against an unjammed target at design resolution, or clear the sensor and enter a [[ui:Hypothetical radius (km)]]. The body counts as in range even at the boundary. Its signature is unknown and the probe need not carry the selected sensor in Aurora.',
        anchor: 'survey-progress.coverage.controls',
      },
      {
        title: 'Reading the forecast',
        body: 'Leave [[ui:Start date]] blank to begin at the save, or enter YYYY-MM-DD with an optional time (HH:mm:ss). Move the slider to read the separation at each sample. Shorten [[ui:Sample every (h)]] to narrow the gap between samples.',
        detail: 'Each row groups consecutive samples with the same result. Missing positions break a run. An eccentric orbit limits the forecast to less than one orbit from the save, including for moons and trojans that follow the parent body. The interval between samples bounds a change in the model, not the timing error in Aurora.',
        anchor: 'survey-progress.coverage.samples',
      },
    ],
    terms: ['estimated-output'],
  },
  {
    id: 'survey-progress.ground',
    title: 'Ground surveys',
    subtitle: 'Review the surveyed bodies where a ground survey could still find minerals, with the time left.',
    cards: [
      {
        title: 'Potential levels and team progress',
        body: 'Check each body\'s stored ground survey potential (Minimal to Excellent), colony status, completed points, daily rate, and remaining duration.',
        detail: 'A ground survey needs a colony on the body and geosurvey formations there. A finished survey can find a new deposit, enlarge a known one or raise its accessibility. Each formation gives its equipment rating times the game\'s survey speed and the square of its commander\'s Survey multiplier. The commander\'s bonus does not count when the formation and its subordinates exceed what its headquarters can command, and each superior commander at the same colony multiplies it by 1 plus a quarter of that commander\'s own bonus above 1.',
        anchor: 'survey-progress.ground.table',
      },
    ],
    terms: ['survey-progress', 'deposit', 'accessibility', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'survey-progress.deployments',
    title: 'Specialist deployments',
    subtitle: 'Track geological survey and xenoarchaeology formations, busy or idle states, and troop bay lifts.',
    cards: [
      {
        title: 'Role filters, state chips, and lift fitting',
        body: 'Filter formations by geological survey or xenoarchaeology role and by state, expand a row for ranked candidate targets, or review whole-race counts.',
        detail: 'The save stores no task for a formation, so a formation counts as busy when it stands at a colony on a body that has work for its role; for xenoarchaeology that includes an ancient construct that is not active. An embarked formation counts as not working, and one whose place is not stored shows Location not resolved. Where the ruins could not be read or a rating is unknown, the formation shows Activity not known and is left out of the idle count. Idle formations are packed into the troop ships\' bays, the largest first, without reading where the ships are.',
        anchor: 'survey-progress.deployments.table',
      },
    ],
    terms: ['survey-progress', 'deployment-time', 'maintenance-life', 'estimated-output'],
  },
  {
    id: 'survey-progress.targets',
    title: 'Survey targets',
    subtitle: 'List known bodies needing ground survey or unidentified alien ruins awaiting specialist teams.',
    cards: [
      {
        title: 'Colony requirements and staffing status',
        body: 'The table lists the surveyed bodies with ground survey potential, the same ones as [[ui:Ground surveys]], and the surveyed ruins whose builders are not identified. [[ui:Without a formation only]] keeps the targets where no formation is working.',
        detail: '[[ui:Work left]] shows survey points for geological targets. At a ruin, the installation count stays hidden until the race identifies the builders. Unsurveyed bodies and inactive ancient constructs are not targets. Formations can work at a colony even if it has no residents.',
        anchor: 'survey-progress.targets.table',
      },
    ],
    terms: ['survey-progress', 'deposit', 'estimated-output'],
  },
  {
    id: 'survey-progress.forecast',
    title: 'Ruins and ancient constructs',
    subtitle: 'Estimate the odds that xenoarchaeology formations identify a ruin\'s builders or activate a construct, and the pace of a dig.',
    cards: [
      {
        title: 'Reading the odds',
        body: 'Each known ruin and each ancient construct on a colony body is one row, with the colonies of the race there and their ratings. [[ui:A cycle]] and [[ui:A year]] give the chance of identifying the builders or activating the construct; [[ui:Mean wait or time to dig]] gives the mean wait for that first success.',
        detail: 'The game rolls once a construction cycle against a threshold of the summed xenoarchaeology rating times the cycle\'s years times 100, and succeeds when a roll of 1 to 10,000 falls strictly below it. A ruin\'s identification sums the formations of every colony of the race on the body; a construct rolls once for each colony with formations, and activates when any succeeds. The game keeps no progress between rolls, so time already waited brings success no nearer.',
        anchor: 'survey-progress.forecast.table',
      },
      {
        title: 'Digging an identified ruin',
        body: 'After identification, the row shows the installations expected per cycle and per year, and the expected time to recover those left. Until then, the dig forecast and the installation count are hidden. The total counts each surveyed ruin once, even with several colonies. It is a lower bound if any counts remain hidden.',
        detail: 'Each construction element at a colony on the body rolls once a cycle and recovers at most one installation: its threshold is its morale times its commander\'s Xenoarchaeology bonus times 500 times the cycle\'s years times its units, construction rating and commander\'s Production bonus. A formation with Do not recover on, and a colony with No ruin recovery checked, add nothing. Each recovery may raise morale and the commander\'s bonus, so the pace drifts upward from what is shown. The installations left count only once the builders are identified; before that the game shows no count, and neither does this panel.',
        anchor: 'survey-progress.forecast.table',
      },
    ],
    terms: ['survey-progress', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'survey-progress.xenoarchaeology',
    title: 'Xenoarchaeology research',
    subtitle: 'See the artifacts each colony holds and the research its xenoarchaeology formations draw from them and from an ancient construct.',
    cards: [
      {
        title: 'Construct research and the share left for artifacts',
        body: 'Read each colony\'s xenoarchaeology rating, the research points a year its formations draw from an active ancient construct on its body, and the share of their time left for the artifacts.',
        detail: 'The rating is the formations\' equipment times each commander\'s Xenoarchaeology multiplier. A year of construct study gives the rating times the race\'s research rate over 200, the body\'s radiation factor and the game\'s research speed over 100, in full. The threshold below it is what the construct takes of the formations\' time before anything is left for the artifacts: output at or below it leaves nothing, and output above it leaves the part above it. A colony that holds artifacts and has its construct priority off studies only the artifacts. On a construct that is not active the formations try to activate it and leave nothing for the artifacts.',
        anchor: 'survey-progress.xenoarchaeology.table',
      },
      {
        title: 'Artifacts and study rate',
        body: 'Compare the artifacts held with the artifacts studied a year, each worth one research point, and the time the ones held last at that rate.',
        detail: 'A year studies the rating times the share left times 2 times the same research factor, never more than the colony holds. A technology found by the study has a cost cap that depends on the level of the ruin on the colony\'s body; the game does not show the race that level, so no cap shows here. Whatever artifacts a body may still hold beyond those the colonies keep are hidden in the game and do not show here.',
        anchor: 'survey-progress.xenoarchaeology.table',
      },
    ],
    terms: ['survey-progress', 'research-points', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'survey-progress.formations',
    title: 'Ground formations',
    subtitle: 'Find the formations stationed at no colony, compare each formation with its template, and read its role, symbol and echelon and when it was observed.',
    cards: [
      {
        title: 'Remote filter, role chips, template basis, and observation switch',
        body: 'Toggle [[ui:Remote only]] to restrict to formations outside colonies, filter by roles, choose [[ui:Original template]] or [[ui:Replacement template]] comparison, or toggle [[ui:Observe formations]].',
        detail: 'Observation records capture when each formation was first seen where it is and as it is on the current branch; switching observation off retains past captures, and a branch fork starts a fresh span.',
        anchor: 'survey-progress.formations.filters',
      },
      {
        title: 'Element comparison, STO obsolescence, and hierarchy',
        body: 'Expand a formation row to compare its elements and tonnage with the chosen template, to see whether it fits a single troop bay, and to read the role, symbol and echelon the game\'s rules give it and what was observed of it on the branch.',
        detail: 'A template marked obsolete that holds STO classes calls for a replacement review, not a direct upgrade of the STO class. A formation with no element rows or no usable template is not compared. Aurora saves none of role, symbol and echelon, so each is worked out from the game\'s rules and reads unknown where the save lacks what the rule needs.',
        anchor: 'survey-progress.formations.table',
      },
    ],
    terms: ['survey-progress', 'estimated-output'],
  },
])

export const SURVEY_PROGRESS_ANCHORS = freezeContent({
  'survey-progress.map.legend': { component: 'pages/survey-progress.vue', reason: 'Always shown in the Survey map card head.' },
  'survey-progress.map.canvas': { component: 'pages/survey-progress.vue', reason: 'Always shown once survey inputs load.' },
  'survey-progress.systems.controls': { component: 'pages/survey-progress.vue', reason: 'Always shown once survey inputs load.' },
  'survey-progress.systems.table': { component: 'pages/survey-progress.vue', reason: 'Always shown once survey inputs load.' },
  'survey-progress.fleets.table': { component: 'pages/survey-progress.vue', reason: 'Always shown once survey inputs load.' },
  'survey-progress.probes.controls': { component: 'components/exploration/ProbeComparison.vue', reason: 'Shown while choosing a launch fleet and survey body.' },
  'survey-progress.probes.results': { component: 'components/exploration/ProbeComparison.vue', reason: 'Shows design availability and estimates for the selected body.' },
  'survey-progress.coverage.controls': { component: 'components/exploration/ProbeCoverage.vue', reason: 'Shown while choosing a fixed position, radius and dates.' },
  'survey-progress.coverage.samples': { component: 'components/exploration/ProbeCoverage.vue', reason: 'Shows the dated separations and coverage intervals for the selected body.' },
  'survey-progress.ground.table': { component: 'pages/survey-progress.vue', reason: 'Shown when one or more surveyed bodies hold ground survey potential.' },
  'survey-progress.deployments.table': { component: 'pages/survey-progress.vue', reason: 'Shown when specialist ground formations data loads.' },
  'survey-progress.targets.table': { component: 'pages/survey-progress.vue', reason: 'Shown when specialist ground formations data loads.' },
  'survey-progress.formations.filters': { component: 'pages/survey-progress.vue', reason: 'Shown when ground formations models load without missing lookup columns.' },
  'survey-progress.formations.table': { component: 'pages/survey-progress.vue', reason: 'Shown when ground formations models load without missing lookup columns.' },
  'survey-progress.xenoarchaeology.table': { component: 'pages/survey-progress.vue', reason: 'Shown when the save holds what the research ledger reads.' },
  'survey-progress.forecast.table': { component: 'pages/survey-progress.vue', reason: 'Shown once the ruins or the colonies of the research ledger have been read.' },
})
