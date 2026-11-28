import { admitTopics, freezeContent } from './registration'

export const TECHNOLOGY_TOPICS = admitTopics('technologies', [
  {
    id: 'technologies.toolbar',
    title: 'Tech Tree views and search',
    subtitle: 'Switch between Fields, Lines, and Path views or search technologies across fields.',
    cards: [
      {
        title: 'View toggle and search',
        body: 'Switch between [[ui:Fields]] (status groups per field), [[ui:Lines]] (upgrade tracks level by level), and [[ui:Path]] (prerequisite graph and research order), or type in [[ui:Search technologies]] to filter [[ui:Fields]] and [[ui:Lines]] by technology or line name.',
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
        body: 'Sort matching technologies by [[ui:Status]], [[ui:Technology]], or [[ui:RP left]], and click any row to inspect its prerequisite path.',
        anchor: 'technologies.matches.table',
      },
    ],
    terms: ['research-project', 'research-points'],
  },
  {
    id: 'technologies.fields',
    title: 'Field research status',
    subtitle: 'See one field\'s projects in progress and its technologies that are available, waiting on a prerequisite, researched or out of reach.',
    cards: [
      {
        title: 'Status panels',
        body: 'Expand [[ui:In progress]] (running and queued projects with estimated landing dates), [[ui:Available now]], [[ui:Waiting on a prerequisite]], [[ui:Researched]], or [[ui:Out of reach]]; click any technology to open its prerequisite path.',
        detail: 'A landing date is the day the research would finish if it ran continuously. Aurora completes research at the end of an increment, so the real day can be later. Technologies marked [[ui:free with its prerequisite]] unlock automatically with their prerequisite. Technologies with saved points from cancelled research remain listed under [[ui:Waiting on a prerequisite]] or [[ui:Out of reach]] marked [[ui:Not researchable]] (for example ruin-only techs, alien techs, or entries behind an unresearchable prerequisite).',
        anchor: 'technologies.fields.panels',
      },
    ],
    terms: ['research-project', 'research-points', 'estimated-output'],
  },
  {
    id: 'technologies.lines',
    title: 'Upgrade lines',
    subtitle: 'Scan each field\'s upgrade lines level by level and spot the next technology to research.',
    cards: [
      {
        title: 'Level squares and next targets',
        body: 'Each square in a line is a level ordered by stored cost (slim squares unlock free with the level before them); hover or click any square to view its status and cost or open its path, and use [[ui:Hide finished lines]] to focus on unfinished lines.',
        anchor: 'technologies.lines.rows',
      },
    ],
    terms: ['research-project', 'research-points', 'slipway'],
  },
  {
    id: 'technologies.prerequisites',
    title: 'Prerequisites graph',
    subtitle: 'Trace the prerequisite graph leading to the selected technology.',
    cards: [
      {
        title: 'Status legend and fit',
        body: 'Colours match the five research statuses from [[ui:Researched]] to [[ui:Out of reach]].',
        anchor: 'technologies.prerequisites.controls',
      },
      {
        title: 'Interactive prerequisite graph',
        body: 'Arrows point from each prerequisite to what it unlocks, with the researched technologies on the left; click a technology to inspect it, scroll to zoom, and drag to pan.',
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
