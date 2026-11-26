import { admitTopics, freezeContent } from './registration'

export const HABITABILITY_TOPICS = admitTopics('habitability', [
  {
    id: 'habitability.toolbar',
    title: 'Planner controls',
    subtitle: 'Choose the species, scoring goal, system scope, ranking weights, and transit estimate.',
    cards: [
      {
        title: 'Species, goal, and terraformers',
        body: 'Pick a specific species or the best per body, set the Goal between People, Minerals, and Both, and enter how many terraformers to assume for time estimates.',
        detail: 'Terraformer years assume unboosted installations at the race\'s base rate and game speed; actual colony breakdowns appear inside expanded body details.',
        anchor: 'habitability.toolbar.goal',
      },
      {
        title: 'Ranking weights and transit',
        body: 'Open Ranking to tune deposit thresholds, mineral weights, and cost, time, and distance scales, or open Transit to pick a representative ship speed and drive.',
        detail: 'Scores blend potential population capacity and surveyed mineral value, discounted by colony cost, minimum terraforming duration, and distance from the nearest populated colony.',
        anchor: 'habitability.toolbar.ranking',
      },
      {
        title: 'Systems, filters, and plan states',
        body: 'Narrow candidates by Active systems or Filters, click entries in Plan states to filter by habitability readiness, and isolate selected bodies for side-by-side comparison.',
        anchor: 'habitability.toolbar.filters',
      },
    ],
    terms: ['colony-cost', 'terraforming', 'body-capacity', 'jump-point'],
  },
  {
    id: 'habitability.bodies',
    title: 'Colonization candidates',
    subtitle: 'Browse ranked targets, compare species suitability, and expand terraforming blueprints.',
    cards: [
      {
        title: 'Table columns and row details',
        body: 'Sort any column, queue bodies for side-by-side comparison with the playlist icon, and expand a row to inspect per-species suitability, orbital seasons, gas limits, and deposits.',
        detail: 'Unsurveyed bodies hide mineral deposits until geologically surveyed by the race. Bodies missing required physical or species values stay marked as Unknown rather than showing 0.',
      },
    ],
    terms: ['colony-cost', 'infrastructure', 'deposit', 'accessibility', 'estimated-output'],
  },
  {
    id: 'habitability.worksheet',
    title: 'Colony comparison',
    subtitle: 'Compare selected candidates side by side using raw cost, capacity, and mineral figures.',
    cards: [
      {
        title: 'Side-by-side figures',
        body: 'Compare raw colony cost, population limit, and every mineral\'s tonnage and accessibility for the selected bodies. Pick a Species in the panel header to compare all selected bodies for that species.',
        detail: 'Colony cost uses the worst point in each body\'s orbit, and deposits appear only for bodies the race has geologically surveyed. Every column sorts independently without combining values into a ranking score.',
      },
    ],
    terms: ['colony-cost', 'body-capacity', 'deposit', 'accessibility'],
  },
])

export const HABITABILITY_ANCHORS = freezeContent({
  'habitability.toolbar.goal': { component: 'pages/habitability.vue', reason: 'Shown whenever the planner toolbar renders.' },
  'habitability.toolbar.ranking': { component: 'pages/habitability.vue', reason: 'Shown whenever the planner toolbar renders.' },
  'habitability.toolbar.filters': { component: 'pages/habitability.vue', reason: 'Shown whenever the planner toolbar renders.' },
})
