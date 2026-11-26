import { admitTopics, freezeContent } from './registration'

export const COLONY_OUTLOOK_TOPICS = admitTopics('colony-outlook', [
  {
    id: 'colony-outlook.toolbar',
    title: 'Outlook controls',
    subtitle: 'Set the forecast horizon, worker demand basis, attention filter, and colony search.',
    cards: [
      {
        title: 'Horizon, worker basis, and filters',
        body: 'Choose how many years ahead to project, toggle Workers needed between Today\'s installations and With the queue, restrict the table to colonies needing attention, or search by colony and system.',
        detail: 'Attention flags colonies short of workers now, at the horizon, or along the way when queues are counted, as well as colonies expected to outgrow their infrastructure within the horizon.',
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
        body: 'Bar segments show how surface and orbital population split across Services, Agriculture, Working, Free, and Short.',
        anchor: 'colony-outlook.colonies.legend',
      },
      {
        title: 'Growth and workforce projections',
        body: 'Review population forecasts, body crowding (tick mark at one-third capacity where growth begins slowing), infrastructure limits, and worker surpluses; expand a row for charts, tables, and queued jobs.',
        detail: 'Growth runs in monthly steps with climate, colony cost, radiation, and governor fixed at the snapshot; all races\' surface residents count toward crowding (other races held fixed), and infrastructure shortfalls shrink population rather than capping it cleanly. Only ordinary infrastructure supplies support, with low gravity doubling the requirement. Agriculture draws from surface colonists first, then services draw from surface plus fixed orbital colonists; shipboard shipyards need no colony workers. Under With the queue, the headline forecast counts jobs with supported completion dates while At worst includes every completion that could happen; colonies with low efficiency also appear on Warnings.',
        anchor: 'colony-outlook.colonies.table',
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
        body: 'Compare orbital population and empty standard berths by colony body; expand a row to inspect ships in orbit, or check the lower list for Ark ships not counted toward a colony.',
        detail: 'Stationary ships without move orders or civilian status match colony coordinates across systems, keeping same-body colony assignments and counting each ship once in totals even at shared coordinates. Cryogenic berths and colonists beyond standard berths are excluded. Orbital colonists contribute to services and industry workers (not surface growth or agriculture) and stay fixed over the forecast horizon.',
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
        body: 'Enter a Batch (M people) to see remaining population and worker shortfalls if that single colony supplies the entire batch.',
        anchor: 'colony-outlook.floor.batch',
      },
      {
        title: 'Staffing floor and retained limits',
        body: 'Compare each colony\'s Staffing floor (minimum colonists needed for current installations and planetary shipyards) with any optional Retained floor, M (blank means no floor, not zero); expand a row for worker splits and emigrant pools.',
        detail: 'Can give follows the tighter limit and drops to zero if a colony is already short of workers. Ark orbital colonists count as neither removable colonists nor surface population. Emigrant pools limit only civilian shipping-line pickups from eligible imperial source colonies; future shipping-line pickups stay unknown because future ships, queued loads, and refreshed pressure are not stored.',
        anchor: 'colony-outlook.floor.table',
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
        body: 'Pick the Colony to gain mining, Mine type, Number of mines, and Builder for the import to compare all three routes side by side.',
        anchor: 'colony-outlook.bootstrap.controls',
      },
      {
        title: 'Route comparison and limits',
        body: 'Compare Import (built elsewhere and hauled, reporting freight and labour deficits), Local industry (built with the colony\'s idle capacity at saved efficiency), and Ground-force assistance (moved whole engineer formations).',
        detail: 'Freighters cross unstabilised jump points only when equipped with large enough jump drives, otherwise routing through stabilised gates or requiring a jump tender. Ground-force assistance is unavailable where the save lacks required columns and stays an upper bound because fortification work is not stored. Existing mines elsewhere, free transport ships, troop travel time, and off-colony mineral stocks are excluded.',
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
  'colony-outlook.ark.table': { component: 'pages/colony-outlook.vue', reason: 'Shown when colony outlook inputs load and the race has Ark ships.' },
  'colony-outlook.floor.batch': { component: 'components/colonies/ColonistFloor.vue', reason: 'Shown once colonist source inputs finish loading.' },
  'colony-outlook.floor.table': { component: 'components/colonies/ColonistFloor.vue', reason: 'Shown once colonist source inputs finish loading.' },
  'colony-outlook.bootstrap.controls': { component: 'pages/colony-outlook.vue', reason: 'Shown once colony outlook inputs finish loading.' },
  'colony-outlook.bootstrap.routes': { component: 'pages/colony-outlook.vue', reason: 'Shown when mine bootstrap inputs load and are not failing.' },
})
