import { admitTopics, freezeContent } from './registration'

export const MINERAL_TOPICS = admitTopics('minerals', [
  {
    id: 'minerals.toolbar',
    title: 'Mineral and systems',
    subtitle: 'Filter the deposit, map, and colony panels on this page.',
    cards: [
      {
        title: 'Scope and options',
        body: 'The map and the deposit and colony tables can be focused on one mineral with [[ui:Mineral]], and narrowed to some of the known systems with [[ui:Systems]]. A system picked on the map, or a selection of bodies, takes the place of the [[ui:Systems]] choice.',
        detail: '[[ui:Options]] filters by orbital mining eligibility, minimum accessibility, and minimum tonnage. The civilian mining panels (candidates, system summary, and colony policy) are not affected by these filters.',
        anchor: 'minerals.toolbar.picks',
      },
      {
        title: 'Several minerals at once',
        body: 'With a mineral picked in [[ui:Mineral]], [[ui:Also require]] adds the other minerals a body must hold. The deposit table then lists only the bodies where every required mineral has a recorded deposit that passes [[ui:Accessibility from]] and [[ui:Tonnes from]], with one sortable column per mineral giving its tonnes and accessibility.',
        detail: '[[ui:Per mine]] and [[ui:Potential]] stay those of the mineral in [[ui:Mineral]], and the tiles, the map, the colony table and the runway link follow that mineral alone. A deposit without a recorded amount or accessibility never counts as held.',
        anchor: 'minerals.toolbar.require',
      },
    ],
    terms: ['deposit', 'accessibility'],
  },
  {
    id: 'minerals.by-mineral',
    title: 'By mineral',
    subtitle: 'Compare all minerals and select a row to focus the page on it.',
    cards: [
      {
        title: 'Overview and shortcuts',
        body: '[[ui:Not learnt]] counts unsurveyed bodies, not deposits. Tonnage and deposit counts are lower bounds until every body in scope has a geological survey. Each row shows surveyed deposits in scope, how many are being mined, the best untapped site, colony stock free to move, and colonies running short.',
        detail: 'Select a mineral row to focus on it, or select it again to return to all minerals. A deposit counts as mined when a colony mines it (including automated mines and civilian complexes) or orbital miners are present, and untapped when unmined and unoccupied by known alien colonies.',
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
        body: 'Circle size reflects tonnage in scope and colour reflects the best accessibility band. Select a system to filter the deposit and colony tables to it, and select it again to clear.',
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
        body: 'Switch between [[ui:All]], [[ui:Untapped]], and [[ui:Mined]] bodies or search by body and system name.',
        anchor: 'minerals.deposits.filters',
      },
      {
        title: 'Deposit scores and mining',
        body: 'Compare what one mine would dig a year, whether accessibility is holding or falling, and whether orbital miners or a civilian mining complex could work the body; expand a row for individual mineral deposits or select rows to open in the [[ui:Colonization Planner]].',
        detail: 'Accessibility holds until half of a deposit\'s original tonnage remains, then falls with what is left, to 0.1 when the deposit is empty. [[ui:Distance]] is measured along the charted jump route from the nearest of the capital and the colonies of a million people or more.',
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
        body: 'Switch between [[ui:Headline]] (mining potential, accessibility, tonnage) and [[ui:Longevity preference]] (reserves, accessibility, depletion lifetime).',
        anchor: 'minerals.candidates.controls',
      },
      {
        title: 'Candidate eligibility',
        body: 'Lists surveyed bodies within reach of their star that hold over 10,000 t of Duranium or Gallicite at 0.7 accessibility or better and are free of blocking colony installations or orbital miners.',
        detail: 'A colony on a body does not rule it out unless the colony has people, an automated mine, a civilian mining complex, a mass driver or orbital miners at work. Neither ranking predicts the game\'s founding roll.',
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
        body: 'Lists every system that has a candidate body or a colony with a complex. The bodies that qualify are split into [[ui:Available]] and [[ui:Blocked]], and [[ui:Income]] and [[ui:Expenditure]] give the year\'s tax on the complexes and the year\'s cost of buying their output.',
        detail: 'Civilian complexes are only founded in systems where the race has a colony above 10 million people. [[ui:Income]] and [[ui:Expenditure]] count every complex at the full yearly rate. The game charges and pays only while a complex produces, so the logged amounts can be lower.',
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
        detail: 'Expand a colony row to inspect every mineral individually and locate the nearest colony with stock free to move. [[ui:Queue needs]] covers every industrial job, paused and queued ones included, and the shipyard tasks that build, repair or refit.',
      },
    ],
    terms: ['mineral-shortage', 'mass-driver', 'ton'],
  },
  {
    id: 'minerals.cmc-policy',
    title: 'Civilian mining policy',
    subtitle: 'Review whether the output of producing civilian complexes is bought or taxed and check mass-driver throughput.',
    cards: [
      {
        title: 'Purchase vs. tax and throughput',
        body: 'Until the race surveys the body, [[ui:Not learnt]] replaces output and any payments that depend on it. Bought civilian output fills local mineral reserves after other mining, then ships any excess in mass-driver packets; taxed output yields wealth instead of minerals.',
        detail: 'Buying costs 250 wealth/yr per complex while taxing collects 125 wealth/yr (a computer-run empire keeps the output free of charge). Select [[ui:Acknowledge as intended]] on a taxed colony to mark taxation as deliberate.',
      },
    ],
    terms: ['civilian-mining', 'mass-driver', 'estimated-output'],
  },
])

export const MINERAL_ANCHORS = freezeContent({
  'minerals.toolbar.picks': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
  'minerals.toolbar.require': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
  'minerals.deposits.filters': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
  'minerals.deposits.table': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
  'minerals.candidates.controls': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
  'minerals.candidates.table': { component: 'pages/minerals.vue', reason: 'Shown once mineral inputs load.' },
})
