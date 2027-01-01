import { admitTopics } from './registration'

export const EMPIRE_TOPICS = admitTopics('empires', [
  {
    id: 'empires.saves',
    title: 'Save',
    subtitle: 'Open another Aurora save file, revisit a recent one, or retry an unreadable file.',
    cards: [
      {
        title: 'Opening saves',
        state: (s) => {
          if (s.positionsAsSqlFile) return { body: 'Choose a new save file or pick one from the recent list. Saves are opened read-only and never moved, copied, or modified.', detail: '[[ui:Galaxy Map]]\'s [[ui:Save positions]] exports an SQL file to apply by hand rather than writing to the save. Picking a save already open in another window focuses that window instead of opening a duplicate.' }
          return { body: 'Choose a new save file or pick one from the recent list. Saves are never moved or copied, and nothing writes to one except [[ui:Galaxy Map]]\'s [[ui:Save positions]].', detail: 'Picking a save already open in another window focuses that window instead of opening a duplicate.' }
        },
      },
    ],
  },
])
