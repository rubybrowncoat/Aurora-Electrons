import { admitTopics } from './registration'

export const EMPIRE_TOPICS = admitTopics('empires', [
  {
    id: 'empires.saves',
    title: 'Save',
    subtitle: 'Open another Aurora save file, revisit a recent one, or retry an unreadable file.',
    cards: [
      {
        title: 'Opening saves',
        body: 'Choose a new save file or pick one from the recent list. Saves are never moved or copied, and nothing writes to one except [[ui:Galaxy Map]]\'s [[ui:Save positions]].',
        detail: 'Picking a save that is already open in another window focuses that window instead of opening a duplicate.',
      },
    ],
  },
])
