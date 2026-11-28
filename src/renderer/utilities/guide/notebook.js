import { admitTopics } from './registration'

export const NOTEBOOK_TOPICS = admitTopics('notebook', [
  {
    id: 'notebook.digest',
    title: 'Economic changes since baseline',
    subtitle: 'Compare installations, ships, stockpiles, treasury, followed colonies, and notes against a saved baseline.',
    cards: [
      {
        title: 'Baseline and dismissed items',
        body: '[[ui:Set baseline]] to mark the open save as the starting point, [[ui:Dismiss]] individual changes once reviewed, and use [[ui:Show dismissed]] to bring hidden items back.',
        detail: 'The comparison shows only the net difference between the baseline and the open save, and the app sees only the saves that were open while it ran. Anything built and consumed, emptied and refilled, or edited back between saves leaves no trace. Baselines and dismissed items stay in app storage for this race and branch.',
      },
    ],
    terms: ['project-note', 'snapshot'],
  },
  {
    id: 'notebook.form',
    title: 'Note editor',
    subtitle: 'Write and update notes linked to bodies, colonies, fleets, or technologies.',
    cards: [
      {
        title: 'Creating and linking notes',
        body: 'Choose [[ui:About]] (category), [[ui:System]], and target, then set [[ui:Plan]], [[ui:Status]], and [[ui:Next action]].',
        detail: 'Enable [[ui:Include techs not yet researched]] to link one of them, or toggle [[ui:Share with every branch of this campaign]]. Notes are saved only in app storage.',
      },
    ],
    terms: ['project-note', 'research-project', 'component-design'],
  },
  {
    id: 'notebook.notes',
    title: 'Project notes',
    subtitle: 'Review the notes, filter them by system, and check whether each note\'s link still holds in the open save.',
    cards: [
      {
        title: 'Link checks and branch status',
        body: 'Each note\'s link is checked against the open save, and the chip after its title reads linked, gone, changed, or not checked.',
        detail: 'Renamed targets stay linked under their new name, while missing targets stay readable as stale entries. The save stores no date for a colony or a designed tech, and an ID can be given again, so a link to one reads not checked and the note shows whatever holds that ID now.',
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
        body: 'Choose a system and body, enter a tag, and filter or edit saved tags below. Tags shown here stay synchronised with the [[ui:Galaxy Map]].',
      },
    ],
    terms: ['body-tag'],
  },
])
