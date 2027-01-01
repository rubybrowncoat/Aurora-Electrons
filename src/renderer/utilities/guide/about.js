import { admitTopics } from './registration'

export const ABOUT_TOPICS = admitTopics('about', [
  {
    id: 'about.links',
    title: 'Links',
    subtitle: 'Where to report bugs and talk about the app.',
    cards: [
      { title: 'Issues and discussions', body: 'Open an issue on the project repository to report bugs or broken save reads. Use [[ui:Discussions]] for suggestions, comments and general conversation about Aurora Electrons.' },
    ],
  },
  {
    id: 'about.data',
    title: 'Data',
    subtitle: 'Which local files are read-only and where the app stores its own state.',
    cards: [
      {
        title: 'Save and app files',
        state: (s) => {
          if (s.positionsAsSqlFile) return { body: 'Aurora save files are opened read-only. Settings and [[ui:Empire History]] snapshots are stored separately in the data folder shown here.', detail: '[[ui:Galaxy Map]]\'s [[ui:Save positions]] saves the moved systems\' places as an SQL file to apply to the save by hand; the app itself does not write to the save. Remembered page views can be cleared in [[ui:Settings]].' }
          return { body: 'Aurora save files are opened read-only, with one exception. Settings and [[ui:Empire History]] snapshots are stored separately in the data folder shown here.', detail: 'The only action that writes to a save is [[ui:Galaxy Map]]\'s [[ui:Save positions]] button, which asks for confirmation first. Remembered page views can be cleared in [[ui:Settings]].' }
        },
      },
    ],
  },
  {
    id: 'about.credits',
    title: 'Credits',
    subtitle: 'Bundled assets, adapted themes and third-party licences.',
    cards: [
      {
        title: 'Bundled assets and notices',
        body: 'Open any notice button in a row to inspect the full licence text bundled with that font, icon set or community theme adaptation.',
        detail: 'Code libraries are linked under [[ui:Built with]]. Visual inspirations share no source code, fonts or images. Race flags are read from the Aurora installation rather than bundled.',
      },
    ],
  },
])
