import { admitTopics, freezeContent } from './registration'

export const FINANCE_NOTICES = freezeContent({
  retention: 'The save keeps 365 days of the log: the game drops a row a year old or older when it saves, so the 365 d window is the whole history, and a log that spans less than a year is scaled to a year by the time it spans.',
  residual: 'A residual of 0 means the log accounts for the whole change. Only snapshots of the race on this branch are compared. A dash means the span cannot be compared. The causes are a snapshot recorded before the app kept that digest, one taken on another branch, a merged history or a replayed past, one later than this save, or a log that does not cover the span.',
  mapping: 'Nothing states which of them, if any, carries a payout or offsets one, so a payout is not added to the spending and no net cost is worked out.',
  rates: 'The fare and the receipt are shown only where the rates are published.',
  tax: 'The calculation uses the current tax rate because the save keeps no earlier rate. A rate change within the window therefore gives an incorrect split of logged contracts.',
  cap: 'Unlogged changes and the treasury cap are excluded. Treasury against the log shows an unattributed residual, not its cause.',
  cost: 'They are not assumed to be free, and a blank cost gives no estimate.',
  spread: 'It is not a probability.',
})

export const FINANCE_TOPICS = admitTopics('finances', [
  {
    id: 'finances.cycles',
    title: 'Income and spending',
    subtitle: 'Find the production cycles that fed or drained the treasury.',
    cards: [
      { title: 'Income and spending', body: 'Switch between the cycle chart and the sortable table.', anchor: 'finances.cycles.view' },
    ],
  },
  {
    id: 'finances.sources',
    title: 'Income and spending by source',
    subtitle: 'See which categories carry each side of the budget.',
    cards: [
      { title: 'Income and spending by source', body: 'Compare each category within its income or spending group. The bar and percentage measure its share of that side, not of all wealth flows.', detail: 'Classification follows the Income flag in the wealth use table, never an app-owned list. Engineering, ordnance and ground unit projects and Lost to Independence are spending uses in that table. An unrecognised use is also counted as spending. The visible retention note states the saved span and the yearly scaling.', anchor: 'finances.sources.categories' },
    ],
  },
  {
    id: 'finances.treasury',
    title: 'Treasury',
    subtitle: 'Follow the balance that the logged cycles reconstruct.',
    cards: [
      { title: 'Treasury', body: 'Read the balance reconstructed from the logged cycles.', detail: "Starting at today's treasury, the reconstruction subtracts each later cycle's net to recover the balance at an earlier cycle. It is not a series of saved treasury observations; off-log movements belong to the snapshot comparison instead.", anchor: 'finances.treasury.chart' },
    ],
  },
  {
    id: 'finances.reconciliation',
    title: 'Treasury against the log',
    subtitle: 'Stored changes and the part the log does not hold.',
    cards: [
      { title: 'Compare snapshots', body: 'Compare the stored treasury movement with the net booked between adjacent snapshots.', detail: 'Stored change subtracts the earlier treasury from the later one. Logged net includes cycle ends strictly after the earlier snapshot through the later snapshot, inclusive. Subtracting that net from the stored change gives the residual. A snapshot is comparable only if its saved ledger digest is reproduced at the same increment count by the open save. The residual establishes a difference, not its cause: it cannot identify a treasury cap, transfer or other unlogged transaction.', anchor: 'finances.reconciliation.table' },
    ],
  },
  {
    id: 'finances.payouts',
    title: 'Civilian payouts',
    subtitle: 'Published fares apart from logged flows.',
    cards: [
      { title: 'Payouts and the wealth log', body: 'Set the worked fare and receipt beside the logged civilian categories, without treating an estimated payout as a logged expense.', detail: 'The receipt explanation beside the estimate follows the selected category, quantity, loaded distance, saved tax and race kind. The separate log table lists civilian categories as recorded; the expenditure total above the net-cost limitation includes every spending use, not just those categories.', anchor: 'finances.payouts.estimate' },
    ],
  },
  {
    id: 'finances.shipping',
    title: 'Shipping scenarios',
    subtitle: 'Compare estimates without changing the save.',
    cards: [
      { title: 'Compare scenarios', body: 'Compare each scenario against No change and the non-shipping obligations.', detail: 'No change reuses the treasury tiles\' net and runway. The alternatives replace the installation-contract flows and paired tax, leaving other logged flows unchanged. Civilian harvester fuel income is kept separate from shipping taxes and remains in the civilian net. New contracts use the published payout calculation. Across the windows repeats the scenario for each offered wealth window and reports the earliest and latest exhaustion, rather than a confidence interval.', anchor: 'finances.shipping.scenarios' },
      { title: 'Scenario assumptions', body: 'Set the pause, future tax, transport cost and new-contract start before comparing alternatives. Add a contract supplies another planned line; Remove drops that line.', anchor: 'finances.shipping.assumptions' },
    ],
  },
])

export const FINANCE_ANCHORS = freezeContent({
  'finances.cycles.view': { component: 'pages/finances.vue', reason: 'Core inputs ready and a complete wealth window has cycles.' },
  'finances.sources.categories': { component: 'pages/finances.vue', reason: 'Core inputs ready and a complete wealth window has cycles.' },
  'finances.treasury.chart': { component: 'pages/finances.vue', reason: 'Core inputs ready, a complete wealth window has cycles and the treasury series can be reconstructed.' },
  'finances.reconciliation.table': { component: 'pages/finances.vue', reason: 'Core inputs ready and the snapshot comparison can be made.' },
  'finances.payouts.estimate': { component: 'pages/finances.vue', reason: 'Core inputs ready.' },
  'finances.shipping.scenarios': { component: 'components/finances/ShippingRunway.vue', reason: 'Core inputs ready and the optional tax read has settled without a read failure.' },
  'finances.shipping.assumptions': { component: 'components/finances/ShippingRunway.vue', reason: 'The optional tax read has settled without a read failure.' },
})
