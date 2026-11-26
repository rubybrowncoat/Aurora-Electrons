import { admitTopics } from './registration'

export const NOTEBOOK_TOPICS = admitTopics('notebook', [
  {
    id: 'notebook.digest',
    title: 'Economic changes since baseline',
    subtitle: 'Compare installations, ships, stockpiles, treasury, followed colonies, and notes against a saved baseline.',
    cards: [
      {
        title: 'Baseline and dismissed items',
        body: 'Set a baseline to mark the open save as the starting point, dismiss individual changes once reviewed, and use Show dismissed to bring hidden items back.',
        detail: 'Comparisons only report net differences between observed saves while the app was open. Anything built and consumed, emptied and refilled, or edited back between saves leaves no trace. Baselines and dismissed items stay in app storage for this race and branch without modifying the save.',
      },
    ],
    terms: ['project-note', 'snapshot'],
  },
  {
    id: 'notebook.form',
    title: 'Note editor',
    subtitle: 'Write and update personal notes linked to bodies, colonies, fleets, or technologies.',
    cards: [
      {
        title: 'Creating and linking notes',
        body: 'Pick an object type, system, and target, then set a plan title, status, and next action.',
        detail: 'Enable Include techs not yet researched to link planned research projects, or share a note across every branch of the campaign. Notes are saved only in app storage and never write orders to the save.',
      },
    ],
    terms: ['project-note', 'research-project', 'component-design'],
  },
  {
    id: 'notebook.notes',
    title: 'Project notes',
    subtitle: 'Review stored notes, filter by system, and check whether each save link still matches.',
    cards: [
      {
        title: 'Link checks and branch status',
        body: 'Each note checks its target against the open save and marks whether the link is active, missing, changed, or unchecked.',
        detail: 'Renamed targets stay linked under their new name, while missing targets stay readable as stale entries. Colonies and designed techs lack creation timestamps, so links to them show as not checked and display whatever currently holds that slot.',
      },
    ],
    terms: ['project-note', 'component-design'],
  },
  {
    id: 'notebook.tags',
    title: 'Body tags',
    subtitle: 'Attach short labels to bodies in known systems and share them with the Galaxy Map.',
    cards: [
      {
        title: 'Tagging bodies',
        body: 'Choose a system and body, enter a tag, and filter or edit saved tags below. Tags shown here stay synchronized with the Galaxy Map.',
      },
    ],
    terms: ['body-tag'],
  },
])
