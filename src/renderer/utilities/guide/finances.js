import { admitTopics, freezeContent } from './registration'

export const FINANCE_NOTICES = freezeContent({
  retention: 'Aurora keeps at most 365 days of the wealth log, dropping older entries on save. Logs spanning less than a year are scaled to a yearly rate.',
  mapping: 'No log category explicitly isolates shipping-line payouts from other civilian uses, so payouts are not added to spending and no net cost is derived.',
  cap: 'Off-log transactions and the treasury cap are excluded.',
  spread: 'Range across offered windows only; not a probability.',
  cost: 'Government ships are not free; leave blank if running cost is unknown.',
  linesOff: 'Civilian shipping lines are off in this game: the game founds no shipping line and builds or repairs no shipping-line ship, so shipping-line income and payouts come only from lines and ships already in the game, and only those can take up the new contracts of the scenarios.',
})

export const FINANCE_TOPICS = admitTopics('finances', [
  {
    id: 'finances.cycles',
    title: 'Income and spending',
    subtitle: 'Track income, spending and the net change in each production cycle.',
    cards: [
      {
        title: 'Cycle view',
        body: 'Switch between the bar chart and the sortable table to inspect income, spending, and net change per cycle.',
        detail: 'Bars above zero are income and bars below zero are spending; the line shows net change per cycle.',
        anchor: 'finances.cycles.view',
      },
    ],
    terms: ['wealth', 'production-cycle'],
  },
  {
    id: 'finances.sources',
    title: 'Income and spending by source',
    subtitle: 'Annual income and spending grouped by category.',
    cards: [
      {
        title: 'Annual rates and shares',
        body: 'Compare each category within its own side ([[ui:Income]] or [[ui:Spending]]); percentage shares are relative to that side\'s total.',
        detail: 'Categories follow the game\'s own income and spending classification, with engineering, ordnance, ground unit projects, and Lost to Independence counted as spending. A log shorter than a year is scaled up to a 365-day rate.',
      },
    ],
    terms: ['wealth'],
  },
  {
    id: 'finances.treasury',
    title: 'Treasury',
    subtitle: 'Follow the reconstructed treasury balance across the selected window.',
    cards: [
      {
        title: 'Reconstructed balance',
        body: 'Earlier balances are worked back from the current treasury using each logged cycle\'s net change. For recorded balances and annual income on this branch, open [[ui:Wealth history]].',
        detail: 'Because Aurora does not store past treasury totals, this series reflects logged flows only. Unlogged transfers or treasury caps are captured in [[ui:Treasury against the log]].',
      },
    ],
    terms: ['wealth'],
  },
  {
    id: 'finances.reconciliation',
    title: 'Treasury against the log',
    subtitle: 'Compare recorded treasury snapshots against logged income and spending.',
    cards: [
      {
        title: 'Spotting unlogged movements',
        body: 'Subtracting logged net change from the change between two snapshots leaves any unlogged residual.',
        detail: 'A residual of 0 means the wealth log accounts for the full treasury change across that span, while a dash marks a span that cannot be compared, for the reason given under [[ui:What the log holds]]. A residual comes from something the log does not hold, such as a treasury cap or a manual transfer, and the table does not say which.',
      },
    ],
    terms: ['snapshot', 'wealth'],
  },
  {
    id: 'finances.payouts',
    title: 'Civilian shipping-line payouts',
    subtitle: 'Published shipping-line payout rates alongside logged civilian wealth flows.',
    cards: [
      {
        title: 'Worked estimate',
        body: 'Enter a [[ui:Category]], [[ui:Units carried]], and [[ui:One-way loaded distance, billion km]] to preview the gross fare and what the line receives after tax, separate from logged spending totals.',
        detail: 'Shipping-line tax comes out of the gross fare before payout, and computer-run empires pay lines half of the remainder. The table below lists logged civilian flows separately without assuming which category carries payouts.',
        anchor: 'finances.payouts.estimate',
      },
    ],
    terms: ['civilian-shipping', 'wealth'],
  },
  {
    id: 'finances.shipping',
    title: 'Shipping scenarios',
    subtitle: 'Model how pausing contracts, changing tax, or shifting to government freighters affects treasury runway.',
    cards: [
      {
        title: 'Scenario assumptions',
        body: 'Adjust [[ui:Contracts paused, years]], [[ui:Future shipping tax, %]], [[ui:Government transports, running cost per year]], and new contracts to set up the scenarios.',
        anchor: 'finances.shipping.assumptions',
      },
      {
        title: 'Compare scenarios',
        body: 'Compare each scenario with the [[ui:No change]] row and with the budget obligations that are not shipping.',
        detail: 'Calculations assume the current saved shipping-line tax rate held across the window. [[ui:No change]] is the runway shown in the tiles at the top of the page. [[ui:Net now per year]] is the yearly net straight away, and [[ui:Net later per year]] is the yearly net once paused contracts resume or new contracts start. The break-even running cost is the logged contracts less the tax paired with them. A balance below zero is past the point where the treasury runs out. Income from civilian fuel sales is not a shipping tax and is listed apart.',
        anchor: 'finances.shipping.scenarios',
      },
    ],
    terms: ['runway', 'civilian-shipping', 'estimated-output'],
  },
])

export const FINANCE_ANCHORS = freezeContent({
  'finances.cycles.view': { component: 'pages/finances.vue', reason: 'Shown when wealth cycles are present.' },
  'finances.payouts.estimate': { component: 'pages/finances.vue', reason: 'Core inputs ready.' },
  'finances.shipping.assumptions': { component: 'components/finances/ShippingRunway.vue', reason: 'Shown once the shipping tax read settles.' },
  'finances.shipping.scenarios': { component: 'components/finances/ShippingRunway.vue', reason: 'Shown once core inputs and shipping tax read settle.' },
})
