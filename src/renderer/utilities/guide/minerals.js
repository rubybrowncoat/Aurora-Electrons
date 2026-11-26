import { admitTopics, freezeContent } from './registration'

export const MINERAL_TOPICS = admitTopics('minerals', [
  {
    id: 'minerals.toolbar',
    title: 'Mineral and systems',
    subtitle: 'Filter the ground, map, and colony stock panels below.',
    cards: [
      {
        title: 'Scope and options',
        body: 'Mineral focuses the ground, map, deposit, and colony stock tables on one mineral. Systems narrows them to a subset of known systems unless a map click or body selection overrides it.',
        detail: 'Deposit options filter by orbital mining eligibility, minimum accessibility, and minimum tonnage. The civilian mining panels (candidates, system summary, and colony policy) always inspect the whole empire regardless of these filters.',
        anchor: 'minerals.toolbar.picks',
      },
    ],
    terms: ['deposit', 'accessibility'],
  },
  {
    id: 'minerals.by-mineral',
    title: 'By mineral',
    subtitle: 'Compare all minerals and click a row to focus the page on it.',
    cards: [
      {
        title: 'Overview and shortcuts',
        body: 'Each row totals surveyed deposits in scope, how many are being mined, the best untapped site, colony stock free to move, and colonies running short.',
        detail: 'Click a mineral row to focus on it, or click again to return to all minerals. A deposit counts as mined when a colony mines it (including automated mines and civilian complexes) or orbital miners are present, and untapped when unmined and unoccupied by known alien colonies.',
      },
    ],
    terms: ['deposit', 'accessibility', 'mineral-shortage'],
  },
  {
    id: 'minerals.map',
    title: 'Deposits by system',
    subtitle: 'Spot concentrations on the system map and filter to a single system.',
    cards: [
      {
        title: 'Picking a system',
        body: 'Circle size reflects tonnage in scope and colour reflects the best accessibility band. Click a system to filter the deposit and colony tables to it, and click again to clear.',
      },
    ],
    terms: ['deposit', 'accessibility'],
  },
  {
    id: 'minerals.deposits',
    title: 'Bodies with deposits',
    subtitle: 'Rank surveyed bodies by deposit potential, accessibility, and distance.',
    cards: [
      {
        title: 'Filtering deposits',
        body: 'Switch between All, Untapped, and Mined bodies or search by body and system name.',
        anchor: 'minerals.deposits.filters',
      },
      {
        title: 'Deposit scores and mining',
        body: 'Compare per-mine annual yield, accessibility decay, and orbital or civilian complex eligibility; expand a row for individual mineral deposits or select rows to open in the Colonization Planner.',
        detail: 'Accessibility holds until half of a deposit\'s original tonnage remains, then declines proportionally toward the floor. Distance traces the charted jump route from the nearest capital or sizeable colony.',
        anchor: 'minerals.deposits.table',
      },
    ],
    terms: ['mining-rate', 'accessibility', 'deposit', 'ton'],
  },
  {
    id: 'minerals.candidates',
    title: 'Civilian mining candidates',
    subtitle: 'Identify surveyed bodies eligible for new civilian mining complexes.',
    cards: [
      {
        title: 'Ranking weights',
        body: 'Switch between the default Headline order (mining potential, accessibility, tonnage) and a custom Longevity preference weighting reserves, accessibility, and depletion lifetime.',
        anchor: 'minerals.candidates.controls',
      },
      {
        title: 'Candidate eligibility',
        body: 'Lists surveyed bodies within star range that hold over 10,000 t of Duranium or Gallicite at 0.7 accessibility or better and are free of blocking colony installations or orbital miners.',
        detail: 'A body with an empty colony still qualifies unless it has people, mines, civilian complexes, a mass driver, or active orbital miners. Neither ranking predicts the game\'s exact founding roll.',
        anchor: 'minerals.candidates.table',
      },
    ],
    terms: ['civilian-mining', 'deposit', 'accessibility'],
  },
  {
    id: 'minerals.cmc-systems',
    title: 'Civilian mining by system',
    subtitle: 'Compare surveyed systems that qualify for or already host civilian mining complexes.',
    cards: [
      {
        title: 'System totals and wealth',
        body: 'Lists systems containing at least one candidate body or producing complex, splitting eligible bodies into available vs. blocked alongside annual purchase cost and tax income.',
        detail: 'Civilian complexes only expand in systems where the race has a colony above 10 million people. Shown wealth assumes full annual rates per active complex; colonies whose complexes produce nothing are excluded.',
      },
    ],
    terms: ['civilian-mining', 'wealth'],
  },
  {
    id: 'minerals.colonies',
    title: 'Minerals in the colonies',
    subtitle: 'Track colony stockpiles against reserves, build queues, and mass-driver exports.',
    cards: [
      {
        title: 'Reserves, queues, and mass drivers',
        body: 'Freighters and mass drivers only export stock above a colony\'s reserve, whereas local construction and shipyards draw on the whole stockpile.',
        detail: 'Expand a colony row to inspect every mineral individually and locate the nearest colony with stock free to move. Queue needs cover paused and queued industrial jobs plus shipyard builds, repairs, and refits.',
      },
    ],
    terms: ['mineral-shortage', 'mass-driver', 'ton'],
  },
  {
    id: 'minerals.cmc-policy',
    title: 'Civilian mining policy',
    subtitle: 'Review whether producing civilian complexes are bought or taxed and check mass-driver throughput.',
    cards: [
      {
        title: 'Purchase vs. tax and throughput',
        body: 'Bought civilian output fills local mineral reserves after other mining, then ships any excess in mass-driver packets; taxed output yields wealth instead of minerals.',
        detail: 'Buying costs 250 wealth/yr per complex while taxing collects 125 wealth/yr (computer-run empires keep output free). Use Acknowledge on a taxed colony to mark it as intentional without modifying the game save.',
      },
    ],
    terms: ['civilian-mining', 'mass-driver', 'estimated-output'],
  },
])

export const MINERAL_ANCHORS = freezeContent({
  'minerals.toolbar.picks': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
  'minerals.deposits.filters': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
  'minerals.deposits.table': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
  'minerals.candidates.controls': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
  'minerals.candidates.table': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
})
