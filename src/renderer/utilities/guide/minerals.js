import { admitTopics, freezeContent } from './registration'

export const MINERAL_TOPICS = admitTopics('minerals', [
  {
    id: 'minerals.overview',
    title: 'Mineral breakdown',
    subtitle: 'Mineable deposits, and stock against reserves and queues in each colony.',
    cards: [
      { title: 'Choosing the mineral and the systems', body: 'The mineral picked scopes every figure on the page. Systems narrows the ground counts; a pick from the map or a row replaces the whole-system view until it is cleared.', anchor: 'minerals.toolbar' },
      { title: 'By mineral', body: 'One row per mineral: what is in the chosen systems, how much is mined, what the race holds and what colonies still need. A dash is a figure the save does not record, never 0.', anchor: 'minerals.by-mineral' },
      { title: 'Mining locations', body: 'Surveyed bodies ranked by the deposit of the picked mineral and how easily it can be worked, with the map beside them.', anchor: 'minerals.deposits' },
      { title: 'Colony stocks', body: 'What each colony holds of the picked mineral against its own reserve and its build queues, and the shortfall behind a queue that exceeds the stock.', anchor: 'minerals.colonies' },
    ],
  },
  {
    id: 'minerals.cmc',
    title: 'Civilian mining complexes',
    subtitle: 'System potential, and the purchase or tax policy at colonies with complexes.',
    cards: [
      { title: 'Bodies for complexes', body: 'Surveyed bodies that could host a civilian mining complex, by the reserve in their deposits and how easily they can be reached.', anchor: 'minerals.orbital' },
      { title: 'System potential', body: 'Each surveyed system\'s civilian mining potential and the wealth its complexes move, sorted by the chosen ranking.', anchor: 'minerals.cmc-systems' },
      { title: 'Policy per colony', body: 'Complexes that produce: what the colony buys and at what price, and the tax the race takes. Acknowledging a policy change here records it on the site; the game is untouched.', anchor: 'minerals.cmc-policy' },
    ],
  },
])

export const MINERAL_ANCHORS = freezeContent({
  'minerals.toolbar': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.by-mineral': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.deposits': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.colonies': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.orbital': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.cmc-systems': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
  'minerals.cmc-policy': { component: 'pages/minerals.vue', reason: 'All required page inputs are ready.' },
})
