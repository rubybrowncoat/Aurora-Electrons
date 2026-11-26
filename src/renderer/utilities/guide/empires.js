import { admitTopics } from './registration'

export const EMPIRE_TOPICS = admitTopics('empires', [
  {
    id: 'empires.saves',
    title: 'Save',
    subtitle: 'Open another Aurora save file, revisit a recent one, or retry an unreadable file.',
    cards: [
      {
        title: 'Opening and watching saves',
        body: 'Choose a new save file or pick one from the recent list. Saves are opened read-only and never moved, copied, or modified.',
        detail: 'Picking a save that is already open in another window focuses that window instead of opening a duplicate.',
      },
    ],
  },
])
