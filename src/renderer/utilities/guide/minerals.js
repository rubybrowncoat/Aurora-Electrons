import { admitTopics, freezeContent } from './registration'

export const MINERAL_TOPICS = admitTopics('minerals', [
  {
    id: 'minerals.toolbar',
    title: 'Mineral and systems',
    subtitle: 'Pick the mineral and the systems to read.',
    cards: [
      { title: 'Choosing the mineral and the systems', body: 'The mineral picked scopes every figure on the page. Systems narrows the ground counts; a pick from the map or a row replaces the whole-system view until it is cleared.', anchor: 'minerals.toolbar.picks' },
    ],
  },
  {
    id: 'minerals.by-mineral',
    title: 'By mineral',
    subtitle: 'Compare the minerals, then pick one to focus on.',
    cards: [
      { title: 'By mineral', body: 'One row per mineral: what is in the chosen systems, how much is mined, what the race holds and what colonies still need. A dash is a figure the save does not record, never 0.', anchor: 'minerals.by-mineral.table' },
    ],
  },
  {
    id: 'minerals.map',
    title: 'Deposits by system',
    subtitle: 'Find the systems that hold the picked mineral.',
    cards: [
      { title: 'Picking a system', body: 'Select a system on the map to pick it, and select it again to clear the pick. A pick turns the Systems choice off until it is cleared.', anchor: 'minerals.map.canvas' },
    ],
  },
  {
    id: 'minerals.deposits',
    title: 'Bodies with deposits',
    subtitle: 'Find deposits worth mining and compare them by potential.',
    cards: [
      { title: 'Mining locations', body: 'Surveyed bodies ranked by the deposit of the picked mineral and how easily it can be worked, with the map beside them.', anchor: 'minerals.deposits.table' },
    ],
  },
  {
    id: 'minerals.candidates',
    title: 'Civilian mining candidates',
    subtitle: 'Find the bodies best suited to a civilian mining complex.',
    cards: [
      { title: 'Bodies for complexes', body: 'Surveyed bodies that could host a civilian mining complex, by the reserve in their deposits and how easily they can be reached.', anchor: 'minerals.candidates.table' },
    ],
  },
  {
    id: 'minerals.cmc-systems',
    title: 'Civilian mining by system',
    subtitle: 'Rank the systems for civilian mining.',
    cards: [
      { title: 'System potential', body: 'Each surveyed system\'s civilian mining potential and the wealth its complexes move, sorted by the chosen ranking.', anchor: 'minerals.cmc-systems.table' },
    ],
  },
  {
    id: 'minerals.colonies',
    title: 'Minerals in the colonies',
    subtitle: 'Spot the colonies whose stock falls short of their queues.',
    cards: [
      { title: 'Colony stocks', body: 'What each colony holds of the picked mineral against its own reserve and its build queues, and the shortfall behind a queue that exceeds the stock.', anchor: 'minerals.colonies.table' },
    ],
  },
  {
    id: 'minerals.cmc-policy',
    title: 'Civilian mining policy',
    subtitle: 'Review whether each colony buys the minerals of its complexes or taxes them.',
    cards: [
      { title: 'Policy per colony', body: 'Complexes that produce: what the colony buys and at what price, and the tax the race takes. Acknowledging a policy change here records it on the site; the game is untouched.', anchor: 'minerals.cmc-policy.table' },
    ],
  },
])

export const MINERAL_ANCHORS = freezeContent({
  'minerals.toolbar.picks': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.by-mineral.table': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.map.canvas': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.deposits.table': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.candidates.table': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.cmc-systems.table': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.colonies.table': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.cmc-policy.table': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
})
