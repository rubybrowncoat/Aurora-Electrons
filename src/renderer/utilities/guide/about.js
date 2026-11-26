import { admitTopics } from './registration'

export const ABOUT_TOPICS = admitTopics('about', [
  {
    id: 'about.links',
    title: 'Links',
    subtitle: 'Where to report bugs and follow updates.',
    cards: [
      { title: 'Issues and updates', body: 'Open an issue on the project repository to report bugs or broken save reads, and check the forum thread for release notes and updates.' },
    ],
  },
  {
    id: 'about.data',
    title: 'Data',
    subtitle: 'Which local files are read only and where the app stores its own state.',
    cards: [
      {
        title: 'Save and app files',
        body: 'The app only reads the Aurora save file and never modifies it automatically. Settings and Empire History snapshots are stored separately in the data folder shown here.',
        detail: 'The one action that writes back to the save is the Galaxy Map Save Positions button, which asks for confirmation first. Remembered page views can be cleared from Settings.',
      },
    ],
  },
  {
    id: 'about.credits',
    title: 'Credits',
    subtitle: 'Bundled assets, adapted themes and third-party licenses.',
    cards: [
      {
        title: 'Bundled assets and notices',
        body: 'Open any notice button in a row to inspect the full license text bundled with that font, icon set or community theme adaptation.',
        detail: 'Code libraries are linked under Built with. Visual inspirations share no source code, fonts or images. Game assets such as portraits and flags are read from the Aurora installation rather than bundled.',
      },
    ],
  },
])
