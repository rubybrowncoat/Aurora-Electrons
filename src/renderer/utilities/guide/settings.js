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
    id: 'settings.buoy-history',
    title: 'Buoy history',
    subtitle: 'Keep a local record of deployed buoys for one player empire.',
    cards: [
      {
        title: 'Recording a branch',
        body: 'Turn on [[ui:Record buoy changes]] to start at the next save read. Each campaign branch keeps its own observations. After a pause, the first complete reading starts a new comparison.',
        detail: 'Resetting remembered views leaves this choice alone. [[ui:Empire History]] sets the retention limit and can back up or clear the observations.',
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
        body: 'Choose [[ui:Edit themes]] and select a [[ui:Theme to edit]]. Under [[ui:Theme actions]], use [[ui:New theme…]] for Aurora defaults or [[ui:Duplicate draft…]] for a copy including edits. Use [[ui:Save as…]] to keep changes to a built-in theme.',
        detail: '[[ui:Discard draft]] returns to the selected source. Deleting a saved theme or XML preset does not change either applied theme. An XML preset holds Aurora settings only.',
      },
      {
        title: 'Copy game colours',
        body: 'Under [[ui:Theme actions]], use [[ui:Load XML…]] for a game configuration, including one saved as plain text, or [[ui:Load from Aurora]] for the installed file. [[ui:Copy Aurora colours to Electrons…]] lets each destination take the game colour independently. Expand a group to compare individual values.',
        detail: 'A single Aurora colour can supply several roles. For a dark map with light tables, copy the sky background but not the page background. Translucent colours become opaque over the game background. [[ui:Keep changes]] updates the draft, not the applied theme.',
      },
      {
        title: 'Preview and contrast',
        body: 'Choose a sample for either application. Select a feature or a colour key to locate its setting. Compare the same scene under different colour-vision simulations. Readability aids and simulations change only the sample.',
        detail: '[[ui:Preview in Electrons]] changes the live display temporarily. Review contrast problems individually or together. Check the proposed changes before accepting them. Escape ends the preview after any open menu or dialog closes. Cancelling a transfer also undoes the transfer.',
      },
      {
        title: 'Installed files',
        body: 'Open a save in the intended installation. In the desktop app, [[ui:Inspect Aurora folder]] reads that folder without changing it. Close Aurora and choose [[ui:Enable changes]] before writing files. [[ui:Disconnect folder]] ends access without reverting saved changes.',
        detail: '[[ui:Export AuroraConfig.xml]] downloads a copy. [[ui:Apply to Aurora…]] replaces the installed settings, including event retention. The first change each session backs up the previous file as AuroraConfig.xml.bak. If the file changed on disk, compare both versions and resolve competing edits before applying.',
      },
      {
        title: 'Complete themes',
        body: 'Choose [[ui:Import or export a complete theme…]] under [[ui:Theme actions]] to exchange both applications\' settings in one .aurora-theme.json file. Include event colours, medal definitions or ribbon designs as needed. Pictures are not included.',
        detail: 'Import adds a new library theme. Applying either side and restoring optional sections to the working tools are separate actions. Supply any referenced artwork separately.',
      },
      {
        title: 'Events and medals',
        body: 'Under [[ui:Event colours]], compare player races or merge rows from a CSV. Replacement fills missing events with theme colours. Export the whole palette, changes from the loaded baseline or just the selection. Import the file in Aurora for the intended race.',
        detail: 'Under [[ui:Medals]], check the ribbon at its output size before generating a batch. A medal CSV carries definitions, not pictures. A private copy leaves existing awards alone. Replacing shared artwork changes every game that uses the filename.',
      },
      {
        title: 'Pictures and recovery',
        body: 'Use [[ui:Installation audit]] to check backups, missing files and known uses. Review repairs before writing, or enable automatic repairs for this installation during authorised sessions. An unavailable save may still use a picture.',
        detail: 'Under [[ui:Images]], the basket keeps selections across filters and pages. Review all selected files before deleting. Restoring one folder differs from restoring all five from the initial archive. Neither restores XML or toolbar artwork. [[ui:Toolbar icons]] has separate original backups and credits.',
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
    id: 'settings.updates',
    title: 'New versions',
    subtitle: 'Learn when a newer release of the app reads the open save.',
    cards: [
      {
        title: 'What is offered',
        body: 'The footer announces a newer release if it has a file for this system and reads the open save. Select the notice for the notes and [[ui:Open the release page]] for the files on GitHub. [[ui:Download]] saves the file to Downloads only if its size and SHA-256 match the figures from GitHub. Nothing is installed or replaced.',
        detail: 'A dismissed version, and any before it, is not announced again; a later one is. [[ui:About]] keeps a link to it. When a save of an older Aurora version is refused, the refusal names the release that reads such saves.',
      },
      {
        title: 'What is sent',
        body: '[[ui:Check automatically]] asks GitHub for published releases when the app starts, then waits 24 hours between checks while the app stays open. Turn it off to check only with [[ui:Check now]].',
        detail: 'The request names the app and nothing else: no save, race, system or version, and no account or identifier. As with any web request, GitHub sees the network address it comes from. The last request and its outcome appear beside [[ui:Check now]]. Manual and failed requests also restart the 24-hour wait. If GitHub asks the app to wait, even a restart respects that wait. Crash reports leave this request out.',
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
        title: 'Turn review',
        anchor: 'settings.sections.turn',
        body: '[[ui:Preview turn review]] shows the layout before adding a custom page to [[ui:Command]]. A name already in use gets a number. The page reads the current empire when opened.',
        detail: 'The tile labels open the full tools. On the custom page, use [[ui:Edit the page]] to change the layout or remove a section. The original pages keep their own folds and order.',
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
