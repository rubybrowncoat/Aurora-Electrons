import { admitTopics, freezeContent } from './registration'

export const COLONY_OUTLOOK_TOPICS = admitTopics('colony-outlook', [
  {
    id: 'colony-outlook.toolbar',
    title: 'Outlook controls',
    subtitle: 'Set the forecast horizon, worker demand basis, attention filter, and colony search.',
    cards: [
      {
        title: 'Horizon, worker basis, and filters',
        body: 'Choose how many years ahead to project, toggle [[ui:Workers needed]] between [[ui:Today\'s installations]] and [[ui:With the queue]], restrict the table to colonies needing attention, or search by colony and system.',
        detail: 'A colony needs attention when it is short of workers now, at the horizon, or along the way when queues are counted, or when it is expected to outgrow its infrastructure within the horizon.',
        anchor: 'colony-outlook.toolbar.controls',
      },
    ],
    terms: ['population-growth', 'workers', 'infrastructure'],
  },
  {
    id: 'colony-outlook.colonies',
    title: 'Colonies',
    subtitle: 'Compare population growth, body capacity, infrastructure support, and worker balance.',
    cards: [
      {
        title: 'Worker bar key',
        body: 'Bar segments show how surface and orbital population split across [[ui:Services]], [[ui:Agriculture]], [[ui:Working]], [[ui:Free]], and [[ui:Short]].',
        anchor: 'colony-outlook.colonies.legend',
      },
      {
        title: 'Growth and workforce projections',
        body: 'Review population forecasts, body crowding (tick mark at one-third capacity where growth begins slowing), infrastructure limits, and worker surpluses; expand a row for charts, tables, and queued jobs.',
        detail: 'Growth runs month by month with climate, colony cost, radiation, and governor held fixed. Crowding counts every race\'s surface residents (other races held at snapshot values). Infrastructure deficits shrink population gradually rather than imposing a hard cap; only ordinary infrastructure counts (doubled on low-gravity worlds). Agriculture draws from surface colonists first, then services draw from surface plus fixed orbital colonists; shipboard shipyards need no colony workers. Under [[ui:With the queue]], the headline forecast uses supported completion dates while [[ui:At worst]] includes every possible completion.',
        anchor: 'colony-outlook.colonies.table',
      },
      {
        title: 'Orbital support',
        body: 'Expand a colony to compare colony cost and infrastructure per million surface residents now, at periapsis, and at apoapsis. Moons follow their parent planet\'s orbit.',
        detail: 'The highest of the three costs sets the infrastructure needed to cover the orbit, using the colony\'s species and colonisation skill (low gravity doubles the requirement). Estimates use the saved atmosphere with no dates; changing [[ui:Horizon]] affects the population forecast only.',
        anchor: 'colony-outlook.colonies.orbit',
      },
    ],
    terms: ['population-growth', 'body-capacity', 'colony-cost', 'infrastructure', 'workers', 'estimated-output'],
  },
  {
    id: 'colony-outlook.ark',
    title: 'Ark population',
    subtitle: 'Track colonists living aboard Ark ships at colony coordinates and their empty standard berths.',
    cards: [
      {
        title: 'Orbital colonists and ship breakdown',
        body: 'Compare orbital population and empty standard berths by colony body; expand a row to inspect ships in orbit, or inspect the separate list of Ark ships not counted toward a colony.',
        detail: 'An Ark ship counts at a colony when its fleet is non-civilian, has no move orders, and sits at the body\'s coordinates (matching coordinates across systems list the ship on each body, while totals count it once). A fleet assigned to a colony on the body counts there. Cryogenic berths and colonists beyond standard berths are excluded. Orbital colonists contribute to services and industrial workers (not surface growth or agriculture) and stay fixed over the horizon.',
        anchor: 'colony-outlook.ark.table',
      },
    ],
    terms: ['ark', 'workers', 'estimated-output'],
  },
  {
    id: 'colony-outlook.floor',
    title: 'Colonist floor',
    subtitle: 'Check how many colonists each colony can spare without understaffing industry.',
    cards: [
      {
        title: 'Testing a colonist batch',
        body: 'Enter a [[ui:Batch (M people)]] to see, for each colony, the people left and the workers it would be short if it supplied the whole batch alone.',
        anchor: 'colony-outlook.floor.batch',
      },
      {
        title: 'Staffing floor and retained limits',
        body: '[[ui:Staffing floor]] is the smallest population that still staffs existing installations and planetary shipyards. Enter a [[ui:Retained floor, M]] to keep at least that many colonists (blank means no floor, not zero). Expand a row for the worker split and emigrant pool.',
        detail: '[[ui:Can give]] follows the tighter limit and drops to zero if the colony is already short of workers. Colonists aboard Ark ships cannot be removed and are excluded from surface population. The emigrant pool limits only civilian shipping-line pickups, which require an imperial colony marked as a source and not restricted to military use; future pickups depend on unassigned ships, queued loads, and the next refresh\'s colonisation pressure.',
        anchor: 'colony-outlook.floor.table',
      },
      {
        title: 'Emigration pressure',
        body: 'Expand a colony to compare the two calculations: both start at 2 percentage points plus colony cost (current cost on a time increment; highest orbital cost in Aurora\'s Economics window). Only stored pressure sets the pool ceiling (that percentage of surface population).',
        detail: 'Radiation adds 1 point per 50 units; missing infrastructure adds the missing fraction × 25 × current cost; positive pre-crowding growth adds the fraction of all surface residents over body capacity. Outside the capital, player colonies over 10 million people require protection based on population, species militancy, and political status (unmet fraction divided by 10 on a time increment, or multiplied by 10 in the Economics window). Missing inputs leave a total unknown; neither calculation predicts pickups.',
        anchor: 'colony-outlook.floor.pressure',
      },
    ],
    terms: ['workers', 'infrastructure', 'ark', 'estimated-output'],
  },
  {
    id: 'colony-outlook.bootstrap',
    title: 'Mine bootstrap',
    subtitle: 'Compare building mines locally, importing them by freighter, or deploying ground engineers.',
    cards: [
      {
        title: 'Bootstrap setup',
        body: 'Pick the [[ui:Colony to gain mining]], [[ui:Mine type]], [[ui:Number of mines]], and [[ui:Builder for the import]] to compare all three routes side by side.',
        anchor: 'colony-outlook.bootstrap.controls',
      },
      {
        title: 'Route comparison and limits',
        body: 'Compare [[ui:Import]] (built elsewhere and hauled, reporting freight and labour deficits), [[ui:Local industry]] (built with the colony\'s idle capacity at saved efficiency), and [[ui:Ground-force assistance]] (built by engineer formations moved whole from other colonies).',
        detail: 'A freighter class crosses unstabilised jump points only when its jump drives are large enough for it. Any other class takes a route over stabilised jump points when there is one, and otherwise needs a jump tender. [[ui:Ground-force assistance]] is unavailable where the save lacks required columns and stays an upper bound because fortification work is not stored. The comparison leaves out mines that already stand elsewhere, the time troops take to travel and minerals held at other colonies, and it takes the troop ships to be free.',
        anchor: 'colony-outlook.bootstrap.routes',
      },
    ],
    terms: ['build-points', 'workers', 'jump-point', 'estimated-output'],
  },
])

export const COLONY_OUTLOOK_ANCHORS = freezeContent({
  'colony-outlook.toolbar.controls': { component: 'pages/colony-outlook.vue', reason: 'Shown at the top of the Colony Outlook page.' },
  'colony-outlook.colonies.legend': { component: 'pages/colony-outlook.vue', reason: 'Shown once colony outlook inputs finish loading.' },
  'colony-outlook.colonies.table': { component: 'pages/colony-outlook.vue', reason: 'Shown once colony outlook inputs finish loading.' },
  'colony-outlook.colonies.orbit': { component: 'components/colonies/OrbitSupport.vue', reason: 'Shown when a colony row is expanded.' },
  'colony-outlook.ark.table': { component: 'pages/colony-outlook.vue', reason: 'Shown when colony outlook inputs load and the race has Ark ships.' },
  'colony-outlook.floor.batch': { component: 'components/colonies/ColonistFloor.vue', reason: 'Shown once colonist source inputs finish loading.' },
  'colony-outlook.floor.table': { component: 'components/colonies/ColonistFloor.vue', reason: 'Shown once colonist source inputs finish loading.' },
  'colony-outlook.floor.pressure': { component: 'components/colonies/ColonistFloor.vue', reason: 'Shown when a colony row is expanded.' },
  'colony-outlook.bootstrap.controls': { component: 'pages/colony-outlook.vue', reason: 'Shown once colony outlook inputs finish loading.' },
  'colony-outlook.bootstrap.routes': { component: 'pages/colony-outlook.vue', reason: 'Shown when mine bootstrap inputs load and are not failing.' },
})
