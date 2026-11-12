import { admitTopics } from './registration'

export const SETTINGS_TOPICS = admitTopics('settings', [
  {
    id: 'settings.preferences',
    title: 'Settings',
    subtitle: 'Display, number format, computer-run empires, theme, export/import.',
    cards: [
      { title: 'Display', body: 'Thousands separator and whether computer-run empire data can be opened. Both apply at once and are kept in the settings file.' },
      { title: 'Reset views', body: 'Reset remembered views to each page defaults. App-wide, except empire-specific things kept per empire.' },
      { title: 'Theme', body: 'Try a preset or theme and return to a plain theme. System follows the OS. Apply keeps it; Cancel returns to kept.' },
      { title: 'Export / import', body: 'Carry preferences to another copy. A file holds only chosen categories. Whole file checked before writing.' },
    ],
  },
])
