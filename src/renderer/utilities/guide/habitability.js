import { admitTopics, freezeContent } from './registration'

export const HABITABILITY_TOPICS = admitTopics('habitability', [
  {
    id: 'habitability.toolbar',
    title: 'Planner controls',
    subtitle: 'Choose the species, scoring goal, system scope, ranking weights, and transit estimate.',
    cards: [
      {
        title: 'Species, goal, and terraformers',
        body: 'Pick one species or [[ui:Best of all species]], set the [[ui:Goal]] to [[ui:People]], [[ui:Minerals]] or [[ui:Both]], and enter how many terraformers to assume for time estimates.',
        detail: 'Terraformer years assume unboosted installations at the race\'s base rate and game speed; the expanded row of a body lists the real terraforming capacity of each colony the race has there.',
        anchor: 'habitability.toolbar.goal',
      },
      {
        title: 'Ranking weights and transit',
        body: 'Open [[ui:Ranking]] to tune deposit thresholds, mineral weights, and cost, time, and distance scales, or open [[ui:Transit]] to pick a representative ship speed and drive.',
        detail: 'A score counts population capacity, surveyed mineral value or both, as the [[ui:Goal]] sets, discounted by colony cost, the years of terraforming, and distance from the nearest populated colony.',
        anchor: 'habitability.toolbar.ranking',
      },
      {
        title: 'Systems, filters, and plan states',
        body: 'Narrow candidates by [[ui:Active systems]] or [[ui:Filters]], click a state in [[ui:Plan states]] to show only the bodies in it, and use [[ui:Isolate in Planner]] to list only the bodies picked for comparison.',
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
        body: 'Sort any column, select bodies for side-by-side comparison with the add icon at the start of each row, and expand a row to inspect per-species suitability, orbital seasons, gas limits, and deposits.',
        detail: 'A body\'s deposits are shown only once the race has surveyed it geologically. Bodies missing required physical or species values stay marked as [[ui:Unknown]] rather than showing 0.',
      },
      {
        title: 'Best or fastest plan',
        body: 'Where the two give a body different plans, a toggle beside the terraforming blueprint of an expanded row chooses between them: [[ui:Best]] the plan that leaves the lowest colony cost and then holds the most people, [[ui:Fastest]] the plan that leaves the same lowest colony cost and then has the shortest terraforming time the planner states. A body whose two plans are the same shows its one plan and no toggle. The choice applies to every body and species: the ranking, the plan state, the colony cost and the stage table all follow it, and it is kept with the planner settings of the campaign.',
        detail: 'A plan\'s time is its work over the colony\'s terraforming capacity. A plan that drains surface water has only a minimum time, since the water evaporates into the air at its own pace, so [[ui:Fastest]] takes a drain over another plan only when the drain\'s minimum is shorter than that plan\'s time. The two modes differ where people and time pull apart, as on an oxygen breather\'s ocean above 75 %: [[ui:Best]] drains it to 75 %, which holds more people, and [[ui:Fastest]] can keep it as it is, which takes less time. Neither mode ever leaves a higher colony cost than the other.',
        anchor: 'habitability.bodies.plan-mode',
      },
      {
        title: 'Water on the surface',
        body: 'The ranking counts gas work. The blueprint also estimates when the surface reaches the planned coverage. After the vapour step, condensation can overlap later gas work. The other end of the range adds the full wait after the last gas. Both estimates assume constant capacity and the planned amount of vapour.',
        detail: 'At most 0.1 atm condenses each year, enough for four percentage points of cover. Above 369 K condensation stops. Liquid water keeps some vapour in the air as humidity, which changes with pressure and coverage. Ice counts towards coverage without providing liquid water. A drain removes vapour as the surface evaporates, so its time already includes that work and has no known upper limit.',
        anchor: 'habitability.bodies.water',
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
        body: 'Compare raw colony cost, population limit, and every mineral\'s tonnage and accessibility for the selected bodies. Pick a [[ui:Species]] in the panel header to compare all selected bodies for that species.',
        detail: 'Colony cost uses the worst point in each body\'s orbit. [[ui:Not learnt]] means the race has not surveyed the body geologically. A surveyed body with no deposit shows 0 tonnes and no accessibility. Each column sorts separately. The comparison has no combined score.',
      },
    ],
    terms: ['colony-cost', 'body-capacity', 'deposit', 'accessibility'],
  },
])

export const HABITABILITY_ANCHORS = freezeContent({
  'habitability.toolbar.goal': { component: 'pages/habitability.vue', reason: 'Shown whenever the planner toolbar renders.' },
  'habitability.toolbar.ranking': { component: 'pages/habitability.vue', reason: 'Shown whenever the planner toolbar renders.' },
  'habitability.toolbar.filters': { component: 'pages/habitability.vue', reason: 'Shown whenever the planner toolbar renders.' },
  'habitability.bodies.plan-mode': { component: 'components/planner/BodyDetail.vue', reason: 'Shown in the detail of an expanded row whose Best and Fastest plans differ.' },
  'habitability.bodies.water': { component: 'components/planner/BodyDetail.vue', reason: 'Shown when an expanded plan changes surface coverage.' },
})
