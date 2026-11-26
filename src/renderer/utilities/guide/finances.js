import { admitTopics, freezeContent } from './registration'

export const FINANCE_NOTICES = freezeContent({
  retention: 'Aurora keeps at most 365 days of the wealth log, dropping older entries on save. Logs spanning less than a year are scaled to a yearly rate.',
  mapping: 'No log category explicitly isolates shipping-line payouts from other civilian uses, so payouts are not added to spending and no net cost is derived.',
  cap: 'Off-log transactions and the treasury cap are excluded.',
  spread: 'Range across offered windows only; not a probability.',
  cost: 'Government ships are not free; leave blank if running cost is unknown.',
})

export const FINANCE_TOPICS = admitTopics('finances', [
  {
    id: 'finances.cycles',
    title: 'Income and spending',
    subtitle: 'Track net income and spending across individual production cycles.',
    cards: [
      {
        title: 'Cycle view',
        body: 'Switch between the bar chart and the sortable table to inspect income, spending, and net balance per cycle.',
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
        body: 'Compare each category within its own side (income or spending); percentage shares are relative to that side\'s total.',
        detail: 'Categories follow the game\'s own income and spending classification, with engineering, ordnance, ground unit projects, and Lost to Independence counted as spending. Shorter logs than a year scale up to a 365-day rate.',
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
        body: 'Trace earlier balances worked backward from the current treasury using each logged cycle\'s net change.',
        detail: 'Because Aurora does not store past treasury totals, this series reflects logged flows only. Unlogged transfers or treasury caps are captured in Treasury against the log.',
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
        detail: 'A residual of 0 means the wealth log accounts for the full treasury change across that span, while a dash marks a snapshot missing verified branch history. Differences come from off-log events such as treasury caps or manual transfers without attributing a cause.',
      },
    ],
    terms: ['snapshot', 'wealth'],
  },
  {
    id: 'finances.payouts',
    title: 'Civilian payouts',
    subtitle: 'Published shipping-line payout rates alongside logged civilian wealth flows.',
    cards: [
      {
        title: 'Worked estimate',
        body: 'Enter a cargo category, units carried, and loaded distance to preview the gross fare and what the line receives after tax, separate from logged spending totals.',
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
        body: 'Adjust contract pause length, future tax rate, government running costs, and new contracts to build what-if alternatives without modifying the save.',
        anchor: 'finances.shipping.assumptions',
      },
      {
        title: 'Compare scenarios',
        body: 'Compare each alternative against the baseline No change runway and non-shipping obligations.',
        detail: 'Calculations assume the current saved shipping-line tax rate held across the window. No change matches the Finances tiles runway; Net now and Net later cover the first lasting stretch and final stretch. Break-even running cost equals logged contracts minus paired tax, balances below zero are past exhaustion, and civilian harvester fuel sales stay separate from shipping taxes.',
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
