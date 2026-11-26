import { admitTopics, freezeContent } from './registration'

export const SURVEY_PROGRESS_TOPICS = admitTopics('survey-progress', [
  {
    id: 'survey-progress.map',
    title: 'Survey map',
    subtitle: 'See remaining survey work across known systems and jump to system breakdowns.',
    cards: [
      {
        title: 'System shading and survey ship rings',
        body: 'Shade colour and dot size track remaining survey points in known systems, with ring outlines highlighting systems holding active survey fleets.',
        anchor: 'survey-progress.map.legend',
      },
      {
        title: 'Map coordinates, zoom gestures, and system click',
        body: 'Systems draw at galactic map positions with origin-parked systems placed beside a linked system and unpositioned systems omitted; wheel zooms, dragging pans, and clicking a system selects it in Systems.',
        detail: 'Clicking a system clears Search systems, sorts Systems by remaining work, expands the selected row, scrolls to Systems, and keeps a finished system visible even when Show fully surveyed is off. Note the Jump points tile scopes to known systems only.',
        anchor: 'survey-progress.map.canvas',
      },
    ],
    terms: ['survey-progress', 'estimated-output'],
  },
  {
    id: 'survey-progress.systems',
    title: 'Systems',
    subtitle: 'Compare remaining gravitational and geological survey points and in-system finish times.',
    cards: [
      {
        title: 'Filter fully surveyed and search systems',
        body: 'Toggle Show fully surveyed to include finished systems, or filter the system table by name with Search systems.',
        anchor: 'survey-progress.systems.controls',
      },
      {
        title: 'Survey points and fleet time estimates',
        body: 'Compare gravitational locations left, geological body points left (excluding banned bodies), assigned ships, and time to finish for ships already in the system; expand a row for individual body points and location costs.',
        detail: 'Each gravitational location uses the stored per-system survey cost, while each non-banned body needs radius divided by 10 points (or divided by 100 for gas giants and super-jovians, minimum 1). Systems with zero locations and zero bodies read Done. Single-sensor fleets work in parallel; dual-sensor fleets split time between surveys for the earliest finish without counting inter-target transit.',
        anchor: 'survey-progress.systems.table',
      },
    ],
    terms: ['survey-progress', 'speed', 'estimated-output'],
  },
  {
    id: 'survey-progress.fleets',
    title: 'Survey fleets',
    subtitle: 'Inspect geological and gravitational survey rates, officer multipliers, and current orders.',
    cards: [
      {
        title: 'Daily survey points and rate estimates',
        body: 'Inspect each survey fleet place, ship names, estimated geological and gravitational points per day, and active orders; click a system or fleet link to open Galaxy Map or Route Finder.',
        detail: 'Daily rate multiplies undamaged sensor rating by 24 hours, officer factor, crew morale, crew share aboard, embarked craft, naval admin Survey share in range, and the shown game survey speed percentage. Officer factor uses Science Department bonus (zero if damaged) times half captain bonus above 20 hull spaces (or full up to 20, or 1 if no captain). Short-crewed ships apply crew share twice and depend on ship order, yielding a range; gravitational rates remain estimates until save reload.',
        anchor: 'survey-progress.fleets.table',
      },
    ],
    terms: ['survey-progress', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'survey-progress.ground',
    title: 'Ground surveys',
    subtitle: 'Review surveyed bodies with remaining ground-survey mineral potential and time left.',
    cards: [
      {
        title: 'Potential levels and team progress',
        body: 'Check each body stored ground survey potential (from 1 to 5), colony status, completed points, daily rate, and remaining duration.',
        detail: 'A ground survey requires a colony and geosurvey formations there; finishing work can raise the body mineral accessibility rather than deposit tonnage. Each unit multiplies equipment rate by game survey speed and the square of its commander Survey multiplier, with zero bonus when over headquarters command capacity and a quarter of any excess above 1 added per superior colony commander.',
        anchor: 'survey-progress.ground.table',
      },
    ],
    terms: ['survey-progress', 'deposit', 'accessibility', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'survey-progress.deployments',
    title: 'Specialist deployments',
    subtitle: 'Track geological survey and xenoarchaeology formations, busy or idle states, and troop bay lifts.',
    cards: [
      {
        title: 'Role filters, state chips, and lift fitting',
        body: 'Filter formations by geological survey or xenoarchaeology capability and readiness state, expand a row for ranked candidate targets, or review whole-race counts below.',
        detail: 'Saves store no mission flag, so busy state comes from colony location on a body with matching work (including inactive ancient constructs for xenoarchaeology). Embarked formations show inactive, unknown places show Location not resolved, unread ruins or unknown ratings read as indeterminate activity and stay off idle counts, and idle units bin-pack largest-first into troop ship bays without reading ship positions.',
        anchor: 'survey-progress.deployments.table',
      },
    ],
    terms: ['survey-progress', 'deployment-time', 'maintenance-life', 'estimated-output'],
  },
  {
    id: 'survey-progress.targets',
    title: 'Survey targets',
    subtitle: 'List known bodies needing ground survey or unidentified alien ruins awaiting specialist teams.',
    cards: [
      {
        title: 'Colony requirements and staffing status',
        body: 'Toggle Without a formation only to highlight unstaffed sites across surveyed bodies with ground survey potential (matching Ground surveys) and surveyed ruins with unidentified builders.',
        detail: 'Unsurveyed bodies and ruins remain unlisted, and inactive ancient constructs do not appear here. Formations work only at a race colony on the target body, counting populated colonies and unpopulated outposts alike.',
        anchor: 'survey-progress.targets.table',
      },
    ],
    terms: ['survey-progress', 'deposit', 'estimated-output'],
  },
  {
    id: 'survey-progress.formations',
    title: 'Ground formations',
    subtitle: 'Audit remote formations stationed outside colonies, template drift, organisation rules, and sightings.',
    cards: [
      {
        title: 'Remote filter, role chips, template basis, and observation switch',
        body: 'Filter to remote formations (stationed at no colony of the race), select roles (shared with Specialist deployments), choose Original or Replacement template comparison, or toggle Observe formations.',
        detail: 'Observation records capture when each formation was first seen at its place and structure on the current branch; switching observation off retains past captures, and a branch fork starts a fresh span.',
        anchor: 'survey-progress.formations.filters',
      },
      {
        title: 'Element comparison, STO obsolescence, and hierarchy',
        body: 'Expand any formation row to compare elements and tonnage against its chosen template, check single troop bay fit, inspect game-derived role, symbol, and echelon, or read branch observation history.',
        detail: 'Obsolete replacement templates holding an STO class require manual replacement review rather than direct upgrade. Formations without element rows or a usable template omit comparison totals; Aurora saves none of role, symbol, and echelon, so each derives from game rules and reads unknown where required fields are missing.',
        anchor: 'survey-progress.formations.table',
      },
    ],
    terms: ['survey-progress', 'estimated-output'],
  },
])

export const SURVEY_PROGRESS_ANCHORS = freezeContent({
  'survey-progress.map.legend': { component: 'pages/survey-progress.vue', reason: 'Always shown in the Survey map card head.' },
  'survey-progress.map.canvas': { component: 'pages/survey-progress.vue', reason: 'Always shown once survey inputs load.' },
  'survey-progress.systems.controls': { component: 'pages/survey-progress.vue', reason: 'Always shown once survey inputs load.' },
  'survey-progress.systems.table': { component: 'pages/survey-progress.vue', reason: 'Always shown once survey inputs load.' },
  'survey-progress.fleets.table': { component: 'pages/survey-progress.vue', reason: 'Always shown once survey inputs load.' },
  'survey-progress.ground.table': { component: 'pages/survey-progress.vue', reason: 'Shown when one or more surveyed bodies hold ground survey potential.' },
  'survey-progress.deployments.table': { component: 'pages/survey-progress.vue', reason: 'Shown when specialist ground formations data loads.' },
  'survey-progress.targets.table': { component: 'pages/survey-progress.vue', reason: 'Shown when specialist ground formations data loads.' },
  'survey-progress.formations.filters': { component: 'pages/survey-progress.vue', reason: 'Shown when ground formations models load without missing lookup columns.' },
  'survey-progress.formations.table': { component: 'pages/survey-progress.vue', reason: 'Shown when ground formations models load without missing lookup columns.' },
})
