import { admitTopics } from './registration'

export const SETTINGS_TOPICS = admitTopics('settings', [
  {
    id: 'settings.format',
    title: 'Formats and computer-run empires',
    subtitle: 'Set how large numbers and ship class names appear and whether computer-run empires can be inspected.',
    cards: [
      {
        title: 'Formatting and empire visibility',
        body: 'Choose the [[ui:Thousands separator]] used across every page. [[ui:Ship class names]] shows the class alone or prefixes its short or full hull designation when known. [[ui:Computer-run empires]] lists those empires alongside player empires and adds the [[ui:Rivals]] chart to [[ui:Empire History]].',
        detail: 'These changes apply immediately and are written to the settings file (see [[ui:About]] for the file path).',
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
        detail: 'Defaults take effect the next time each page opens. Themes, number formatting, computer-run empire visibility, [[ui:Warnings]] mutes, [[ui:Galaxy Map]] pins and clusters, last-visit markers, [[ui:Game Log]] presets, archived events and [[ui:Empire History]] data are left untouched.',
      },
    ],
  },
  {
    id: 'settings.display',
    title: 'Theme Manager',
    subtitle: 'Choose a theme for each app. Saving a theme does not apply it to either app.',
    cards: [
      {
        title: 'Themes and presets',
        body: '[[ui:Light]], [[ui:Dark]] and [[ui:System]] apply immediately, as do [[ui:Section accents]]. [[ui:System]] follows the operating system. Select an [[ui:Electrons theme]] to preview it across the app. [[ui:Apply]] keeps it. [[ui:Cancel]] or leaving [[ui:Settings]] restores the previous look.',
        detail: 'The app-bar theme toggle switches directly between light and dark mode, ending [[ui:System]] or any named preset. Typefaces and text sizes preview the same way and save under their own [[ui:Apply]] button; an uninstalled typeface falls back to the bundled font.',
      },
      {
        title: 'Appearance files',
        body: 'Export the appearance shown, or import one, as a JSON file in the app\'s own format.',
        detail: 'Imported files are validated as a whole and opened as a preview draft showing any omitted colour roles and measured contrast checks. [[ui:Apply]] saves the draft; an invalid file changes nothing.',
      },
      {
        title: 'Aurora presets',
        body: 'Experimental presets use dated screenshots. The installation sample uses a recorded palette file. Select a preset to see its source and the colours that changed for readability.',
        detail: 'Open [[ui:Native colour fields and adjustments]] under the installation sample to compare the original values with the preset. To use a local file instead, choose it under [[ui:Aurora palette]].',
      },
      {
        title: 'Shared library',
        body: 'Choose [[ui:Edit themes]] and select a [[ui:Theme to edit]]. Use [[ui:New]] to start from Aurora defaults or [[ui:Duplicate]] to copy the current colours. [[ui:Save as]] keeps edits to a default as a separate theme. [[ui:Remove]] deletes a saved theme without changing the colours already in use.',
        detail: 'Select a feature in the game preview to edit its colour. The [[ui:Electrons]] tab includes colours that have no Aurora equivalent. [[ui:Preview in Electrons]] checks contrast before [[ui:Apply to Electrons]] keeps the result.',
      },
      {
        title: 'Copy game colours',
        body: 'Use [[ui:Load XML]] to open an AuroraConfig.xml, or [[ui:Load from Aurora]] for the connected folder. [[ui:Copy Aurora colours to Electrons]] previews matching colours on the current Electrons theme. Unmatched roles and the typeface stay as they are.',
        detail: '[[ui:Export AuroraConfig.xml]] writes a separate file. To change the installed file, close Aurora, open a save in its folder and choose [[ui:Edit Aurora folder]] in the desktop app. [[ui:Apply to Aurora]] changes only Aurora. The first edit keeps the previous file as AuroraConfig.xml.bak.',
      },
      {
        title: 'Events, awards and pictures',
        body: 'Use [[ui:Event colours]] and [[ui:Medals]] to export CSV files for import in the game. Choose [[ui:Toolbar icons]] to replace or restore toolbar artwork. Under [[ui:Images]], [[ui:Restore backup]] restores one folder and [[ui:Restore all originals]] covers all five.',
        detail: 'Pictures are shared by every game in the folder. Connecting backs up the pictures and repairs missing images referenced by the save. Repairs are recorded in ATM/ATM.log. Neither the database nor the game program is edited.',
      },
      {
        title: 'Aurora palette',
        body: 'Read the colours the game loads from its AuroraConfig.xml and preview them as a draft on the maps, the contact and survey marks, the warnings and the planner\'s tones.',
        detail: 'The file is only read, never written. Each field is listed as taken as it is, taken with a difference, not taken, unsupported, unknown, unreadable or repeated, and a mapped colour the file lacks takes the default the game draws without it. A file that is not well formed or declares another version changes nothing; [[ui:Apply]] keeps the draft like an appearance file, and it is read back at the next start.',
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
        detail: 'An exported bundle stores only the selected preference categories; the views of an empire are imported into the empire selected now, whichever empire they came from. One invalid field rejects the whole file.',
      },
      {
        title: 'Excluded data and undo',
        body: '[[ui:Empire History]], [[ui:Warnings]] mutes and exclusions, last-visit markers, local scenarios and save paths are never exported or imported.',
        detail: 'Each import keeps one undo snapshot in a separate file beside settings; running another import replaces the previous undo.',
      },
      {
        title: 'Sections and custom pages',
        body: '[[ui:Sections and custom pages]] carries every page\'s section choices, the custom pages and the custom categories. The preview names the pages whose choices change, the custom pages added or replaced and the custom categories added or changed.',
        detail: 'An import replaces the section choices with the file\'s; a custom page of the file is added, or replaces the page it was exported from, and every other custom page stays. A file without the category leaves both untouched. Under [[ui:One custom page]], [[ui:Export page]] saves a single custom page to a file, and [[ui:Import page]] adds a file\'s page as a new one: a name already in use gets a number, such as "Name (2)", and a section this version lacks is listed and left out. A page in a custom category this app does not have, by id or by name, is placed under [[ui:Command]] instead, and the import says so.',
      },
    ],
  },
  {
    id: 'settings.sections',
    title: 'Sections',
    subtitle: 'Choose, page by page, which sections show, which start folded and their order.',
    cards: [
      {
        title: 'Every page in one list',
        anchor: 'settings.sections.pages',
        body: 'Pages are listed by their sidebar category. A page\'s row counts its sections and the hidden and folded ones; its arrow lists the sections with the controls of the page\'s [[ui:Sections]] drawer: the eye shows or hides a section, the arrows move it, and the fold mark makes it open folded every time the page opens.',
        detail: 'Settings and each page\'s drawer hold the same choices, so a change in one shows in the other at once. The choices are app-wide, the same for every empire.',
      },
      {
        title: 'Folding and moving on the page',
        body: 'A double-click on a section\'s title bar folds or unfolds it, as the arrow in its title does; a double-click on a control in the bar does neither. In a page\'s [[ui:Sections]] drawer a row can also be dragged: the other rows make room as it moves, and it lands in the gap shown.',
        detail: 'A fold made on the page lasts until the app closes; the fold mark is the choice that is kept.',
      },
      {
        title: 'Custom categories',
        anchor: 'settings.sections.categories',
        body: '[[ui:New category]] with an [[ui:Icon]] and [[ui:Add]] makes a sidebar category for custom pages, drawn after the app\'s own in the sidebar while a page is in it. Each category\'s [[ui:Name]] and [[ui:Icon]] change in place.',
        detail: 'A category that holds a page cannot be deleted: move its pages to another category first. Custom categories are drawn in the neutral colour, apart from the accents of the app\'s categories.',
      },
      {
        title: 'Custom pages',
        body: 'Custom pages follow the built-in pages of their category, with their icons. Each row opens its page, deletes it, and its arrow sets its [[ui:Name]], [[ui:Category]] and [[ui:Icon]], which change it in the sidebar at once.',
        detail: 'Sections are added to a custom page from the [[ui:Sections]] drawer of their own page, and arranged on the custom page itself.',
      },
      {
        title: 'Reset, delete and undo',
        body: '[[ui:Reset the page]] brings back a page\'s designed order with every section shown and none folded; [[ui:Reset all]] does it for every page.',
        detail: 'A reset or the deletion of a custom page keeps one undo, what it replaced, until the next reset or deletion from here. [[ui:Undo]] puts the choices back over anything chosen for the same pages since, and a deleted custom page back after the custom pages there are now. A reset from a page\'s drawer, or a deletion from the custom page itself, keeps no undo.',
      },
    ],
  },
])
