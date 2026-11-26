import { admitTopics, freezeContent } from './registration'

export const MINERAL_OUTLOOK_TOPICS = admitTopics('mineral-outlook', [
  {
    id: 'mineral-outlook.toolbar',
    title: 'Outlook controls',
    subtitle: 'Set the ledger window, projection horizon, and focus mineral.',
    cards: [
      {
        title: 'Window, horizon, and mineral',
        body: 'Ledger window picks the history span used for yearly rates, Horizon sets how many years deposits and stockpiles are projected, and Mineral chooses which mineral the outlook, supply, and deficit sections follow.',
        anchor: 'mineral-outlook.toolbar.controls',
      },
    ],
    terms: ['runway', 'ton', 'estimated-output'],
  },
  {
    id: 'mineral-outlook.outlook',
    title: 'Selected mineral outlook',
    subtitle: 'Track the chosen mineral\'s projected stockpile and mining output over the horizon.',
    cards: [
      {
        title: 'Breakdown and ledger flows',
        body: 'Open Mineral Breakdown to inspect this mineral\'s deposits and colony stocks, or open Sources and uses when the save holds a mineral ledger.',
        anchor: 'mineral-outlook.outlook.actions',
      },
      {
        title: 'Projected stockpile and output',
        body: 'Chart how current stock (including minerals in transit) and extraction change over the horizon at today\'s net rate.',
        detail: 'Continuous decline keeps mining capability and non-mining flows fixed. Deposit output holds steady above half the original tonnage, then declines as accessibility falls toward 0.1 without per-increment rounding.',
        anchor: 'mineral-outlook.outlook.charts',
      },
    ],
    terms: ['runway', 'accessibility', 'estimated-output'],
  },
  {
    id: 'mineral-outlook.runway',
    title: 'Mineral runway',
    subtitle: 'Compare every mineral\'s stock, yearly flows, and remaining runway.',
    cards: [
      {
        title: 'Reading runway rows',
        body: 'Click any mineral row to focus the outlook, supply, and deficit panels on it, and sort by runway to spot shortfalls early.',
        detail: 'When a mineral ledger is present, production and use annualise logged flows (excluding freighter and mass-driver transfers between colonies) and add unlogged mining at colonies shipping bought civilian output by mass driver. Without a ledger, production uses mine output and use is modelled over the next 12 months. Runway thresholds mark under 2 years critical and under 5 years as a warning; 12-month queue demand holds capacities and shares fixed with unlimited minerals and fuel, starting queued jobs only when a completion frees their full share.',
        anchor: 'mineral-outlook.runway.table',
      },
    ],
    terms: ['runway', 'mining-rate', 'ton', 'estimated-output'],
  },
  {
    id: 'mineral-outlook.uses',
    title: 'Mineral uses',
    subtitle: 'See which activities consume minerals and toggle them out of the runway.',
    cards: [
      {
        title: 'Testing use cuts',
        body: 'Toggle Count in runway switches to test how pausing or delaying a category lengthens a mineral\'s runway without changing the save.',
        detail: 'Saves with a ledger report annualised logged spending by purpose with nothing modelled on top. Saves without a ledger model industry queues, fuel refining, maintenance supplies, and active shipyards over 12 months (maintenance capped by colony stock without hauling; shipbuilding assumes minerals reach yards as needed; ground unit training is not modelled). Any category missing required inputs leaves the runway unknown until switched off.',
        anchor: 'mineral-outlook.uses.table',
      },
    ],
    terms: ['runway', 'ton', 'estimated-output'],
  },
  {
    id: 'mineral-outlook.supply',
    title: 'Extraction, export and delivered supply',
    subtitle: 'Separate local extraction at mining sites from supply delivered to destination colonies.',
    cards: [
      {
        title: 'Sites and hypothetical deliveries',
        body: 'Inspect what each site extracts, keeps in local stock, and sends by packet or freighter, or type a temporary Delivery, t/yr and To colony to test moving supply.',
        detail: 'Purchased civilian output fills a colony\'s own stock up to its reserve first (after other mines add their output), and only the remainder goes into a packet; stock above reserve exports through the site\'s mass drivers. Hypothetical deliveries are never saved or counted elsewhere.',
        anchor: 'mineral-outlook.supply.sites',
      },
      {
        title: 'Destinations and packet arrivals',
        body: 'Track destination stocks, packets in flight, stock after arrival, routed supply, and observed receipts.',
        detail: 'Aurora does not store packet origins, so incoming packets count once at their destination (in flight until arrival, then in stockpile). Freighter orders are not read; observed columns remain unknown rather than zero in saves without a ledger.',
        anchor: 'mineral-outlook.supply.destinations',
      },
    ],
    terms: ['civilian-mining', 'mass-driver', 'ton', 'estimated-output'],
  },
  {
    id: 'mineral-outlook.sites',
    title: 'Sites for a deficit mineral',
    subtitle: 'Rank surveyed deposits by how quickly a carrier can bring a first load to a chosen colony.',
    cards: [
      {
        title: 'Delivery and carrier inputs',
        body: 'Pick the destination colony, builder colony, mine type and count, then enter or copy a carrier\'s speed, cargo hold, jump drive setting, and Lagrange toggle.',
        anchor: 'mineral-outlook.sites.setup',
      },
      {
        title: 'Site ranking and estimates',
        body: 'Surveyed deposits (excluding exhausted sites and known alien colonies) sort by earliest first delivery, then larger yearly delivery, then larger deposit; unranked rows hold under one load or lack an input.',
        detail: 'Unworked sites add builder construction and delivery transit before mining begins; first-load extraction models falling accessibility once past half mined. Carriers fly out empty and back loaded along explored jump routes using two hold tonnes per tonne of mineral, while supplying mass-driver routes deliver immediately. Estimates assume a free carrier at the destination with no loading, refuelling, acceleration, or colony-founding delay.',
        anchor: 'mineral-outlook.sites.table',
      },
    ],
    terms: ['deposit', 'accessibility', 'mining-rate', 'jump-point', 'mass-driver', 'estimated-output'],
  },
  {
    id: 'mineral-outlook.deposits',
    title: 'Deposits being mined',
    subtitle: 'Check remaining tonnage, extraction rate, and depletion dates for worked deposits.',
    cards: [
      {
        title: 'Deposit filters',
        body: 'Enable All minerals to show worked deposits outside the focus mineral, or Empty within to filter to deposits depleting inside the horizon.',
        anchor: 'mineral-outlook.deposits.filters',
      },
      {
        title: 'Depletion table and timelines',
        body: 'Compare accessibility, yearly extraction, half-mined and empty-in dates, and timeline bars (solid while output holds, lighter while accessibility falls); expand a row to plot output over time.',
        detail: 'Surface rates include governor, sector, stability, and radiation modifiers. Orbital mining estimates apply crew share, commander, and naval-admin bonuses without deducting damaged modules and may read low below half mined. Forecasts keep mining capacity fixed without per-increment rounding.',
        anchor: 'mineral-outlook.deposits.table',
      },
    ],
    terms: ['deposit', 'accessibility', 'mining-rate', 'estimated-output'],
  },
])

export const MINERAL_OUTLOOK_ANCHORS = freezeContent({
  'mineral-outlook.toolbar.controls': { component: 'pages/mineral-outlook.vue', reason: 'Shown at the top of the Mineral Outlook page.' },
  'mineral-outlook.outlook.actions': { component: 'pages/mineral-outlook.vue', reason: 'Shown once a mineral is selected and core forecast inputs finish loading.' },
  'mineral-outlook.outlook.charts': { component: 'pages/mineral-outlook.vue', reason: 'Shown once a mineral is selected and core forecast inputs finish loading.' },
  'mineral-outlook.runway.table': { component: 'pages/mineral-outlook.vue', reason: 'Shown once core forecast inputs finish loading.' },
  'mineral-outlook.uses.table': { component: 'pages/mineral-outlook.vue', reason: 'Shown once core forecast inputs finish loading.' },
  'mineral-outlook.supply.sites': { component: 'components/minerals/MineralSupply.vue', reason: 'Shown when a mineral is selected and supply inputs finish loading.' },
  'mineral-outlook.supply.destinations': { component: 'components/minerals/MineralSupply.vue', reason: 'Shown when a mineral is selected and supply inputs finish loading.' },
  'mineral-outlook.sites.setup': { component: 'components/minerals/DeficitSites.vue', reason: 'Shown when a mineral is selected and deficit site inputs finish loading.' },
  'mineral-outlook.sites.table': { component: 'components/minerals/DeficitSites.vue', reason: 'Shown when a mineral is selected and deficit site inputs finish loading.' },
  'mineral-outlook.deposits.filters': { component: 'pages/mineral-outlook.vue', reason: 'Shown once deposit mining inputs finish loading.' },
  'mineral-outlook.deposits.table': { component: 'pages/mineral-outlook.vue', reason: 'Shown once deposit mining inputs finish loading.' },
})
