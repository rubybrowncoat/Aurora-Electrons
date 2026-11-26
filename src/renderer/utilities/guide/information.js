import { admitTopics, freezeContent } from './registration'

export const INFORMATION_TOPICS = admitTopics('information', [
  {
    id: 'information.toolbar',
    title: 'Route endpoints, fleet filter, and options',
    subtitle: 'Pick endpoints, reverse runs, filter fleets, and control transit and fuel options.',
    cards: [
      {
        title: 'Run endpoints and transport options',
        body: 'Set From and To places, use the swap button to reverse endpoints, narrow active fleets under Fleets, or open Options and Avoid to restrict jump gates, Lagrange jumps, idle work orders, fuel draw, and hazardous systems.',
        detail: 'Options apply per control across specific tables: stabilised gates and Lagrange points affect both class and fleet runs, Idle work orders reveals zero-volume rows in Civilian work orders, and Take only what the run needs leaves surplus colony or tanker fuel available for subsequent fleets in draw order.',
        anchor: 'information.toolbar.controls',
      },
    ],
    terms: ['round-trip', 'speed', 'civilian-shipping'],
  },
  {
    id: 'information.classes',
    title: 'Fleets on this run',
    subtitle: 'Time each ship class in the selected fleets as an independent single-ship shuttle run.',
    cards: [
      {
        title: 'Single-class run metrics',
        body: 'Compare holds, speed, round-trip time, yearly trips, yearly freight or colonists, fuel per trip, and feasibility status; expand any row to inspect stop-by-stop loading strength.',
        detail: 'Each class is timed alone at top speed over twice the fewest-jump route (with Lagrange jumps and Avoid rules unless disabled), adding origin loading and destination unloading at the slowest ship rate. Shuttle bays over 500 tonnes default to one bay when bays are missing, unsettled logistics bonuses count as 1, non-stabilised gates require adequate jump drives, and single-tank fuel capacity applies except for civilian shipping-line ships. Jump shock, nebula speed limits, and post-jump waits are omitted from class-alone runs, so jump routes represent lower-bound travel times.',
        anchor: 'information.classes.table',
      },
      {
        title: 'Shipping-line payout estimate',
        body: 'Read estimated per-unit civilian shipping payout across the shortest and longest charted runs based on game tariff rates and the race shipping tax.',
        detail: 'Payout subtracts shipping-line tax from the base tariff (halved for computer-run empires). Because saves store no direct link from line receipts to treasury deductions, figures represent line payout rather than net treasury expense.',
        anchor: 'information.classes.payout',
      },
    ],
    terms: ['round-trip', 'speed', 'ton', 'civilian-shipping', 'estimated-output'],
  },
  {
    id: 'information.fleets',
    title: 'Fleets sailing together',
    subtitle: 'Time mixed fleets at their slowest active ship speed with shared fuel and jump-shock waits.',
    cards: [
      {
        title: 'Fleet travel, fuel draw order, and drill-down',
        body: 'Compare collective fleet speed, round trip including jump shock, yearly trips, fuel per trip, and shared refuelling draw index; expand a row to trace leg times, stop refuelling ledgers, and ship roles.',
        detail: 'A fleet sails at the effective maximum of its slowest independent ship, scaling each ship burn to that speed share while hangar-carried or towed ships burn no fuel and add no holds. Every jump adds the longest crew shock draw range plus up to 12 hours subpulse retry margin on the upper bound, leaving round trips unknown if crew data is missing. Colonies with spaceports or refuelling stations serve above local reserves, while stationary tankers with undamaged transfer systems serve richest first above class minimum and local reserve (tankers under 20,000 litres per hour serve recipients of 20 hull spaces or less). Fleets draw shared stock sequentially in Fleets-picker or name order regardless of table sorting.',
        anchor: 'information.fleets.table',
      },
    ],
    terms: ['round-trip', 'speed', 'ton', 'estimated-output'],
  },
  {
    id: 'information.orders',
    title: 'Civilian work orders',
    subtitle: 'Track installation supply, demand, and shipments already in transit across colonies.',
    cards: [
      {
        title: 'Filter work orders by colony or installation',
        body: 'Search by installation, colony, or system name to expand matching groups immediately.',
        anchor: 'information.orders.search',
      },
      {
        title: 'Grouped supply, demand, and en route counts',
        body: 'Expand any installation row to inspect colony-by-colony exports, requests, and shipments currently moving.',
        detail: 'When a shipping-line ship departs with an installation load, the game subtracts that amount from both supplier supply and buyer demand, so en route quantities never double-count inside supply or demand totals. Use Options to reveal idle requests.',
        anchor: 'information.orders.table',
      },
    ],
    terms: ['civilian-shipping'],
  },
])

export const INFORMATION_ANCHORS = freezeContent({
  'information.toolbar.controls': { component: 'pages/information.vue', reason: 'Always shown once transport inputs load.' },
  'information.classes.table': { component: 'pages/information.vue', reason: 'Always shown once transport inputs load.' },
  'information.classes.payout': { component: 'pages/information.vue', reason: 'Shown when civilian shipping lines are active and a destination is selected.' },
  'information.fleets.table': { component: 'pages/information.vue', reason: 'Shown once fleet ship data loads cleanly.' },
  'information.orders.search': { component: 'pages/information.vue', reason: 'Shown when civilian shipping lines are active in the game.' },
  'information.orders.table': { component: 'pages/information.vue', reason: 'Shown when civilian shipping lines are active in the game.' },
})
