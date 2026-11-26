import { admitTopics, freezeContent } from './registration'

export const TECHNOLOGY_TOPICS = admitTopics('technologies', [
  {
    id: 'technologies.toolbar',
    title: 'Tech Tree views and search',
    subtitle: 'Switch between Fields, Lines, and Path views or search technologies across fields.',
    cards: [
      {
        title: 'View toggle and search',
        body: 'Switch between Fields (status groups per field), Lines (upgrade tracks level by level), and Path (prerequisite graph and research order), or type in Search technologies to filter Fields and Lines by technology or category name.',
        anchor: 'technologies.toolbar.controls',
      },
    ],
    terms: ['research-project', 'research-points'],
  },
  {
    id: 'technologies.matches',
    title: 'Search matches',
    subtitle: 'Compare matching technologies across every research field.',
    cards: [
      {
        title: 'Cross-field results',
        body: 'Sort matching technologies by status, name, or remaining RP, and click any row to inspect its prerequisite path.',
        anchor: 'technologies.matches.table',
      },
    ],
    terms: ['research-project', 'research-points'],
  },
  {
    id: 'technologies.fields',
    title: 'Field research status',
    subtitle: 'Inspect active projects, available technologies, waiting prerequisites, researched techs, and blocked entries in one field.',
    cards: [
      {
        title: 'Status panels',
        body: 'Expand In progress (running and queued projects with estimated landing dates), Available now, Waiting on a prerequisite, Researched, or Out of reach; click any technology to open its prerequisite path.',
        detail: 'Landing dates mark the continuous completion day, whereas Aurora finishes projects at the end of an increment so completion can occur slightly later. Technologies marked "free with its prerequisite" unlock automatically with their prerequisite. Technologies with saved points from cancelled research remain listed under Waiting on a prerequisite or Out of reach marked not researchable (for example ruin-only techs, alien techs, or entries behind an unresearchable prerequisite).',
        anchor: 'technologies.fields.panels',
      },
    ],
    terms: ['research-project', 'research-points', 'estimated-output'],
  },
  {
    id: 'technologies.lines',
    title: 'Upgrade lines',
    subtitle: 'Scan each field\'s upgrade tracks level by level and spot the next technology to research.',
    cards: [
      {
        title: 'Level squares and next targets',
        body: 'Each square in a line is a level ordered by stored cost (slim squares unlock free with the level before them); hover or click any square to view its status and cost or open its path, and use Hide finished lines to focus on incomplete tracks.',
        anchor: 'technologies.lines.rows',
      },
    ],
    terms: ['research-project', 'research-points', 'slipway'],
  },
  {
    id: 'technologies.prerequisites',
    title: 'Prerequisites graph',
    subtitle: 'Trace the prerequisite network leading to the selected technology.',
    cards: [
      {
        title: 'Status legend and fit',
        body: 'Colours match the five research statuses from Researched to Out of reach; click Fit to re-centre the prerequisite graph.',
        anchor: 'technologies.prerequisites.controls',
      },
      {
        title: 'Interactive prerequisite tree',
        body: 'Arrows point from each prerequisite to what it unlocks, with already-researched nodes on the left; click any node to inspect that technology, scroll to zoom, and drag to pan.',
        anchor: 'technologies.prerequisites.graph',
      },
    ],
    terms: ['research-project', 'research-points'],
  },
  {
    id: 'technologies.order',
    title: 'Research in this order',
    subtitle: 'Follow the remaining prerequisites in a valid research sequence.',
    cards: [
      {
        title: 'Ordered steps',
        body: 'Lists remaining prerequisites before the selected technology along with each step\'s remaining RP; click any entry to switch focus to that technology.',
        anchor: 'technologies.order.list',
      },
    ],
    terms: ['research-project', 'research-points'],
  },
  {
    id: 'technologies.opens',
    title: 'Opens',
    subtitle: 'See which technologies wait directly on the selected technology.',
    cards: [
      {
        title: 'Unlocked technologies',
        body: 'Lists technologies that require the selected technology directly; click any entry to trace its own path.',
        anchor: 'technologies.opens.list',
      },
    ],
    terms: ['research-project', 'component-design'],
  },
])

export const TECHNOLOGY_ANCHORS = freezeContent({
  'technologies.toolbar.controls': { component: 'pages/technologies.vue', reason: 'Shown at the top of Tech Tree to switch views and search.' },
  'technologies.matches.table': { component: 'components/research/FieldsView.vue', reason: 'Shown in Fields view while a search query is entered.' },
  'technologies.fields.panels': { component: 'components/research/FieldsView.vue', reason: 'Shown in Fields view when no search query is entered and a field is selected.' },
  'technologies.lines.rows': { component: 'components/research/LinesView.vue', reason: 'Shown in Lines view for each field with matching upgrade lines.' },
  'technologies.prerequisites.controls': { component: 'components/research/PathView.vue', reason: 'Shown in Path view when a technology is selected.' },
  'technologies.prerequisites.graph': { component: 'components/research/PathView.vue', reason: 'Shown in Path view when a technology is selected.' },
  'technologies.order.list': { component: 'components/research/PathView.vue', reason: 'Shown in Path view when a technology is selected.' },
  'technologies.opens.list': { component: 'components/research/PathView.vue', reason: 'Shown in Path view when a technology is selected.' },
})
