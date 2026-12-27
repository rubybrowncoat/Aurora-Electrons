import { admitTopics, freezeContent } from './registration'

export const MINERAL_OUTLOOK_TOPICS = admitTopics('mineral-outlook', [
  {
    id: 'mineral-outlook.toolbar',
    title: 'Outlook controls',
    subtitle: 'Set the ledger window, projection horizon, and focus mineral.',
    cards: [
      {
        title: 'Window, horizon, and mineral',
        body: '[[ui:Ledger window]] is how many days of history the yearly rates are worked out from, and [[ui:Horizon]] is how many years ahead deposits and stockpiles are projected. The mineral picked under [[ui:Mineral]] is the one the outlook, supply and deficit sections show.',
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
        body: 'Open [[ui:Mineral Breakdown]] to inspect this mineral\'s deposits and colony stocks, or open [[ui:Sources and uses]] when the save holds a mineral ledger.',
        anchor: 'mineral-outlook.outlook.actions',
      },
      {
        title: 'Projected stockpile and output',
        body: 'The charts show how the stock, minerals in transit included, and the mining output change over the horizon.',
        detail: 'The projection keeps mining capability and non-mining flows fixed. Deposit output holds steady above half the original tonnage, then declines as accessibility falls toward 0.1 without per-increment rounding.',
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
        body: 'Click any mineral row to focus the outlook, supply, and deficit panels on it, and sort by [[ui:Runway]] to spot shortfalls early.',
        detail: 'When a mineral ledger is present, [[ui:Produced / yr]] and [[ui:Used / yr]] are the ledger\'s flows over the window, scaled to a year, without the transfers between colonies by freighter or mass driver. Mining the game does not log is added; it happens at colonies that buy their civilian complexes\' output and send it on by mass driver. Without a ledger, production uses mine output and use is modelled over the next 12 months. Runway thresholds mark under 5 years critical and under 25 years as a warning; [[ui:Industry queue (12 mo)]] is what the industry queue would use in the next 12 months if capacities and shares stayed fixed and minerals and fuel never ran short; a queued job starts only when a finished one frees its full share.',
        anchor: 'mineral-outlook.runway.table',
      },
    ],
    terms: ['runway', 'mining-rate', 'ton', 'estimated-output'],
  },
  {
    id: 'mineral-outlook.uses',
    title: 'Mineral uses',
    subtitle: 'See which uses consume minerals and toggle them out of the runway.',
    cards: [
      {
        title: 'Testing use cuts',
        body: 'Switch a use off under [[ui:Count in runway]] to see how much longer a mineral lasts without it.',
        detail: 'With a ledger, each use is what the ledger logged, scaled to a year, with nothing modelled on top. Without a ledger, the uses are modelled over 12 months from the industry queues, fuel refining, maintenance supplies and active shipyards. Maintenance is capped by the stock each colony holds, with nothing hauled in; shipbuilding assumes minerals reach the yards as needed; ground unit training is not modelled. A use that is missing an input it needs leaves the runway unknown until it is switched off.',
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
        body: 'Inspect what each site extracts, keeps in local stock, and sends by packet or freighter, or type a temporary [[ui:Delivery, t/yr]] and [[ui:To colony]] to test moving supply.',
        detail: 'Purchased civilian output fills a colony\'s own stock up to its reserve first (after other mines add their output), and only the remainder goes into a packet; stock above reserve exports through the site\'s mass drivers. Hypothetical deliveries are not saved and do not feed into the runway totals.',
        anchor: 'mineral-outlook.supply.sites',
      },
      {
        title: 'Destinations and packet arrivals',
        body: 'For each destination colony, the table shows its stock, the packets in flight to it, its stock once they arrive, what the sites send it by route and what the ledger saw it receive.',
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
        body: 'Choose the destination in [[ui:Deliver to colony]]. For new mines, set [[ui:Build new mines at]], [[ui:Mine type]] and [[ui:Number of mines]]. Enter [[ui:Speed (km/s)]] and [[ui:Cargo hold (points)]] or use [[ui:Take from a ship class]]. Set the jump drive and [[ui:Lagrange jumps]].',
        anchor: 'mineral-outlook.sites.setup',
      },
      {
        title: 'Site ranking and estimates',
        body: '[[ui:Not learnt]] counts bodies in known systems that lack a geological survey, whether or not they hold the mineral. Surveyed deposits (excluding exhausted sites and known alien colonies) rank by earliest [[ui:First delivery]], then larger yearly delivery, then larger deposit. Unranked rows either hold less than one carrier load or lack a required input.',
        detail: 'For an unworked site, the estimate includes time to build the mines at the selected colony and carry them to the site. [[ui:First load]] accounts for falling accessibility after half the deposit has been mined. The carrier starts free at the destination colony, flies out empty and returns loaded through explored jump points. If a mass driver already supplies the colony from the site, delivery is immediate. The estimate excludes loading, refuelling, acceleration and time to found a colony.',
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
        body: 'Switch on [[ui:All minerals]] to list the worked deposits of every mineral, or Empty within to list only the deposits that run out within the horizon.',
        anchor: 'mineral-outlook.deposits.filters',
      },
      {
        title: 'Depletion table and timelines',
        body: 'Compare [[ui:Accessibility]], [[ui:Mined / yr]], [[ui:Half mined in]] and [[ui:Empty in]] times, and timeline bars (solid while output holds, lighter while accessibility falls); expand a row to plot output over time.',
        detail: 'Surface rates include governor, sector, stability, and radiation modifiers. The orbital estimate applies the crew share and the commander\'s and naval admin\'s bonuses. It counts every mining module of the class, damaged ones included, and may read low once a deposit is mined below half. Forecasts keep mining capacity fixed without per-increment rounding.',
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
