import { admitTopics } from './registration'

export const SETTINGS_TOPICS = admitTopics('settings', [
  {
    id: 'settings.format',
    title: 'Number format and Computer-run empires',
    subtitle: 'Set how numbers read and which empires can be opened.',
    cards: [
      { title: 'Display', body: 'Thousands separator and whether computer-run empire data can be opened. Both apply at once and are kept in the settings file.' },
    ],
  },
  {
    id: 'settings.views',
    title: 'Remembered views',
    subtitle: 'Return the pages to their own defaults.',
    cards: [
      { title: 'Reset views', body: 'Reset remembered views to each page defaults. App-wide, except empire-specific things kept per empire.' },
    ],
  },
  {
    id: 'settings.display',
    title: 'Display',
    subtitle: 'Try a look before keeping it.',
    cards: [
      { title: 'Theme', body: 'Try a preset or theme and return to a plain theme. System follows the OS. Apply keeps it; Cancel returns to kept.' },
    ],
  },
  {
    id: 'settings.transfer',
    title: 'Export and import preferences',
    subtitle: 'Move preferences to another copy of the app.',
    cards: [
      { title: 'Export / import', body: 'Carry preferences to another copy. A file holds only chosen categories. Whole file checked before writing.' },
    ],
  },
])
