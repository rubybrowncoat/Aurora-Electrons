import { admitTopics } from './registration'

export const SETTINGS_TOPICS = admitTopics('settings', [
  {
    id: 'settings.format',
    title: 'Number format and Computer-run empires',
    subtitle: 'Set how large numbers appear and whether computer-run empires can be inspected.',
    cards: [
      {
        title: 'Formatting and empire visibility',
        body: 'Choose the thousands separator used across every page, and decide whether computer-run empires appear on the Empires list and the History rivals chart.',
        detail: 'Both changes apply immediately and are written to the settings file (see About for the file path).',
      },
    ],
  },
  {
    id: 'settings.views',
    title: 'Remembered views',
    subtitle: 'Restore saved page filters, searches and table layouts to their defaults.',
    cards: [
      {
        title: 'Reset scope',
        body: 'Reset either what pages remember for the selected empire alone (chosen systems, colonies, fleets and searches) or every remembered view across the app.',
        detail: 'Defaults take effect the next time each page opens. Display settings, number formatting, computer-run empire visibility, Warnings mutes, Galaxy Map pins and clusters, last-visit markers, Game Log presets, archived events and Empire History data are left untouched.',
      },
    ],
  },
  {
    id: 'settings.display',
    title: 'Display',
    subtitle: 'Preview themes, accents, colour presets, typefaces and text scaling before keeping them.',
    cards: [
      {
        title: 'Themes and presets',
        body: 'Light, Dark and System apply immediately, as do Section accents; choosing System follows the operating system. Selecting a colour preset previews it live across the app until Apply saves it or Cancel restores the previous look.',
        detail: 'Toggling the app-bar lamp switches directly between light and dark mode, ending System or any named preset. Typefaces and text sizes preview the same way and save under their own Apply button; an uninstalled typeface falls back to the bundled font.',
      },
      {
        title: 'Appearance files',
        body: 'Export or import custom colour presets as Electrons JSON files without touching any Aurora save.',
        detail: 'Imported files are validated as a whole and opened as a preview draft showing any omitted colour roles and measured contrast checks. Apply saves the draft; an invalid file changes nothing.',
      },
    ],
  },
  {
    id: 'settings.transfer',
    title: 'Export and import preferences',
    subtitle: 'Move selected preferences to another copy of the app or another empire, with preview and undo.',
    cards: [
      {
        title: 'Portable preference bundles',
        body: 'Export chosen preference categories as a JSON file, or preview an imported file change by change before applying anything.',
        detail: 'An exported bundle stores only the selected categories and nothing from the game save; empire-scoped views transfer without their old IDs into the currently selected empire. Invalid fields reject the whole file cleanly.',
      },
      {
        title: 'Excluded data and undo',
        body: 'Empire History, Warnings mutes and exclusions, last-visit markers, local scenarios and save paths are never exported or imported.',
        detail: 'Each import keeps one undo snapshot in a separate file beside settings; running another import replaces the previous undo.',
      },
    ],
  },
])
