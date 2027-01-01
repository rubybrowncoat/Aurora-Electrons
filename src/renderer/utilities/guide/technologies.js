import { admitTopics, freezeContent } from './registration'

export const TECHNOLOGY_TOPICS = admitTopics('technologies', [
  {
    id: 'technologies.toolbar',
    title: 'Tech Tree views and search',
    subtitle: 'Find technologies, compare research goals or plan lab assignments.',
    cards: [
      {
        title: 'View toggle and search',
        body: 'Filter [[ui:Fields]] or [[ui:Lines]] by name in [[ui:Search technologies]]. Open [[ui:Path]] for a single technology, [[ui:Goals]] for shared prerequisites or [[ui:Allocation]] to compare scientists and lab assignments.',
        anchor: 'technologies.toolbar.controls',
      },
    ],
    terms: ['research-project', 'research-points'],
  },
  {
    id: 'technologies.goals',
    title: 'Research goals',
    subtitle: 'Count shared work once across all selected technologies.',
    cards: [
      {
        title: 'Choose goals',
        body: 'Use [[ui:Add goal]] to find a technology or [[ui:Add from Path]] to include the last target. The selection stays with this campaign, race and branch.',
        detail: 'A goal that no longer matches the save stays on the list for review. Remove it or choose its replacement before relying on the total.',
        anchor: 'technologies.goals.selection',
      },
      {
        title: 'Read the research order',
        body: 'Each unfinished technology appears once, before the goals that need it. Points already earned reduce the cost. [[ui:Export CSV]] includes the goals, the steps and the assumptions.',
        detail: 'The ideal duration uses current output across all active labs. It does not predict when the saved queue will finish.',
        anchor: 'technologies.goals.order',
      },
    ],
    terms: ['research-project', 'research-points', 'estimated-output'],
  },
  {
    id: 'technologies.allocation',
    title: 'Research allocation',
    subtitle: 'Compare lab assignments and reserve successors for running projects.',
    cards: [
      {
        title: 'Assign labs and scientists',
        body: 'Choose a [[ui:Project]], a [[ui:Lead scientist]] and the number of [[ui:Labs]]. A scientist cannot lead two overlapping projects. A reservation sets someone aside for a later handover.',
        detail: 'Check the number of labs at the colony and the scientist\'s administration limit. Age and health risk inform the choice, not the date of a handover.',
        anchor: 'technologies.allocation.assignments',
      },
      {
        title: 'Compare the estimates',
        body: 'Change [[ui:Reserve successor]] or [[ui:Handover after (years)]] to see how a change of lead affects the estimate. The comparison assumes uninterrupted work under the stated conditions.',
        detail: '[[ui:Save plan]] stores the comparison locally for this campaign branch. It does not change the game\'s assignments.',
        anchor: 'technologies.allocation.comparison',
      },
    ],
    terms: ['research-project', 'research-points', 'estimated-output'],
  },
  {
    id: 'technologies.matches',
    title: 'Search matches',
    subtitle: 'Compare matching technologies across every research field.',
    cards: [
      {
        title: 'Cross-field results',
        body: 'Sort matching technologies by [[ui:Status]], [[ui:Technology]], or [[ui:RP left]], and select any row to inspect its prerequisite path.',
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
        body: 'Expand [[ui:In progress]] (running and queued projects with estimated landing dates), [[ui:Available now]], [[ui:Waiting on a prerequisite]], [[ui:Researched]], or [[ui:Out of reach]]; select any technology to open its prerequisite path.',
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
        body: 'Each square in a line is a level ordered by stored cost (slim squares unlock free with the level before them); inspect or select any square to view its status and cost or open its path, and use [[ui:Hide finished lines]] to focus on unfinished lines.',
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
        body: 'Arrows point from each prerequisite to what it unlocks, with the researched technologies on the left; select a technology to inspect it, scroll to zoom, and drag to pan.',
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
        body: 'Lists remaining prerequisites before the selected technology along with each step\'s remaining RP; select any entry to switch focus to that technology.',
        detail: 'A missing prerequisite, cycle, unreachable technology, invalid balance or unsupported custom project leaves the total and ideal duration unknown. Disabled research or no known positive output also rules out a duration.',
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
        body: 'Lists technologies that require the selected technology directly; select any entry to trace its own path.',
        anchor: 'technologies.opens.list',
      },
    ],
    terms: ['research-project', 'component-design'],
  },
])

export const TECHNOLOGY_ANCHORS = freezeContent({
  'technologies.toolbar.controls': { component: 'pages/technologies.vue', reason: 'Shown at the top of Tech Tree to switch views and search.' },
  'technologies.goals.selection': { component: 'components/research/GoalsView.vue', reason: 'Shown in Goals view.' },
  'technologies.goals.order': { component: 'components/research/GoalsView.vue', reason: 'Shown in Goals view for a selection of technologies.' },
  'technologies.allocation.assignments': { component: 'components/research/AllocationView.vue', reason: 'Shown in Allocation view with projects to assign.' },
  'technologies.allocation.comparison': { component: 'components/research/AllocationView.vue', reason: 'Shown in Allocation view for the proposed assignments.' },
  'technologies.matches.table': { component: 'components/research/FieldsView.vue', reason: 'Shown in Fields view while a search query is entered.' },
  'technologies.fields.panels': { component: 'components/research/FieldsView.vue', reason: 'Shown in Fields view when no search query is entered and a field is selected.' },
  'technologies.lines.rows': { component: 'components/research/LinesView.vue', reason: 'Shown in Lines view for each field with matching upgrade lines.' },
  'technologies.prerequisites.controls': { component: 'components/research/PathView.vue', reason: 'Shown in Path view when a technology is selected.' },
  'technologies.prerequisites.graph': { component: 'components/research/PathView.vue', reason: 'Shown in Path view when a technology is selected.' },
  'technologies.order.list': { component: 'components/research/PathView.vue', reason: 'Shown in Path view when a technology is selected.' },
  'technologies.opens.list': { component: 'components/research/PathView.vue', reason: 'Shown in Path view when a technology is selected.' },
})
