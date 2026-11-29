import { admitTopics, freezeContent } from './registration'

export const COMMANDER_TOPICS = admitTopics('commanders', [
  {
    id: 'commanders.suggestions',
    title: 'Better assignments',
    subtitle: 'Compare unassigned candidates against current post holders across colonies, ships, and research.',
    cards: [
      {
        title: 'Assignment views',
        body: 'Switch between [[ui:Governor improvements]], [[ui:Specialist ships]], [[ui:Light naval ships]], and [[ui:Research]] to see where an unassigned commander would do better than the one in the post.',
        anchor: 'commanders.suggestions.views',
      },
      {
        title: 'Governor ranking',
        body: 'Governor suggestions consider unassigned administrators who hold the colony\'s required bonus, ranking by required, then secondary, then tertiary bonus.',
        detail: 'Unrated colonies are listed below the table with the missing input.',
        anchor: 'commanders.suggestions.content',
      },
      {
        title: 'Specialist and light naval ships',
        body: 'Ship views compare unassigned naval officers of the exact required rank; each row shows the best candidate for that post alone (alternatives, not a combined allocation), while "other ranks" notes officers needing promotion or manual assignment.',
        detail: 'Terraformers and mining ships use the captain\'s full bonus. A survey ship with a Science Department uses its science officer, whose rank is one below the rank the class requires and never below the lowest rank. Other survey ships use the captain\'s bonus, which counts half on a class over 20 hull spaces, as the post label says. On a [[ui:Senior CO]] ship the captain\'s rank is one higher; where the class already requires the highest rank, or the save does not store the setting, the ship is listed under [[ui:Cannot be rated, so left out of the table]]. A class declared Light Naval, or an armed class of 20 hull spaces or fewer that is not declared otherwise, is listed under [[ui:Light naval ships]] and ranked by Light Tactical. A declared Light Naval class over 20 hull spaces uses half of Tactical in combat, so its rows show both bonuses. A class declared with another function keeps the post its modules give it. A ship whose class has no stored main function, or one the game does not name, stays under [[ui:Cannot be rated, so left out of the table]] unless its size or its lack of officers rules out Light Naval.',
      },
      {
        title: 'Research scientists',
        body: 'A research suggestion needs an unassigned scientist of the project\'s field whose Research Administration covers the project\'s laboratories. The Research bonus counts four times in the scientist\'s own field and once outside it.',
      },
    ],
    terms: ['commander-bonus', 'research-project', 'hull-space', 'estimated-output'],
  },
  {
    id: 'commanders.roster',
    title: 'Roster',
    subtitle: 'Search, filter, and sort all active commanders by type, post, rank, bonus, and age.',
    cards: [
      {
        title: 'Commander types',
        body: 'Switch between [[ui:Naval officers]], [[ui:Ground officers]], [[ui:Administrators]], and [[ui:Scientists]]; while the roster is focused on one commander, its filters are locked.',
        anchor: 'commanders.roster.type',
      },
      {
        title: 'Roster filters',
        body: 'Filter by [[ui:Unassigned only]], [[ui:Search names and assignments]], [[ui:Sort by bonus]], [[ui:Research field]], [[ui:Post]], [[ui:Rank]], or [[ui:Age from]] and [[ui:Age to]], which include both ends.',
        anchor: 'commanders.roster.filters',
      },
      {
        title: 'Age, health risk, bonuses, and traits',
        body: '[[ui:Age]] is the species\' graduation age plus the elapsed career years, rounded down to whole years. Hover an icon, a rank, a bonus chip or a trait count for its full description.',
        detail: '[[ui:Health risk]] values at 6 or higher are highlighted in warning colour; story characters display a book icon because they never retire.',
        anchor: 'commanders.roster.table',
      },
    ],
    terms: ['commander-bonus'],
  },
  {
    id: 'commanders.former',
    title: 'Former commanders',
    subtitle: 'Inspect the race\'s prisoners and its retired and dead commanders with their career records, and the alien prisoners it holds.',
    cards: [
      {
        title: 'Former groups',
        body: 'Switch between [[ui:Prisoners]], [[ui:Retired]], [[ui:Dead]], and [[ui:Alien prisoners]]; expand a row in any group but [[ui:Alien prisoners]] to read the commander\'s notes and full career history.',
        anchor: 'commanders.former.group',
      },
      {
        title: 'Retention, captors, and tooltips',
        body: 'The game always keeps prisoners, but deletes retired and dead commanders when it saves unless Retain is pressed in Aurora. A prisoner\'s captor is the race that owns the ship or colony holding them, where that is known. [[ui:Alien prisoners]] lists other races\' commanders held on the race\'s ships or colonies.',
        detail: '[[ui:Age at death]] runs to the commander\'s last career record. Hover [[ui:Kills (t)]] for military and commercial tonnage, [[ui:Medals]] for award names, ranks for full titles, and bonus chips for bonus descriptions.',
        anchor: 'commanders.former.table',
      },
    ],
    terms: ['commander-bonus'],
  },
  {
    id: 'commanders.structure',
    title: 'Command structure',
    subtitle: 'Review naval and ground hierarchies with post holders and export them as CSV or Markdown.',
    cards: [
      {
        title: 'View, shipping lines, and exports',
        body: 'Toggle between [[ui:Naval]] and [[ui:Ground]] hierarchies, optionally include [[ui:Shipping lines]] in [[ui:Naval]] view, or download the full structure as [[ui:CSV]] (one row per entry with path) or nested [[ui:Markdown]] with a top-level Mermaid diagram.',
        anchor: 'commanders.structure.controls',
      },
      {
        title: 'Single-branch Markdown export',
        body: 'Pick an admin command or formation under [[ui:Branch]] to open the tree down to it and focus its row, and click [[ui:Branch]] to export it and everything under it as Markdown, with a Mermaid diagram of its own.',
        anchor: 'commanders.structure.branch',
      },
      {
        title: 'Hierarchy tree',
        body: 'Each entry sits under its parent; entries with missing, foreign, or looping parents appear at the top level with a note. [[ui:Holder]] names the commanders serving in the post (an admin command\'s admin, a ship\'s captain, a formation\'s commander) or marks it vacant, not settled, or not read; a fleet is not a post and its cell stays empty. The name\'s tooltip adds the kind and ID. A chevron opens or folds a branch, and [[ui:Below]] counts what a branch holds and its vacant posts: "at least" and an unknown count when some holders are not settled or not read. Naval admin commands start open with their fleets folded; ground formations start folded. [[ui:Expand all]] and [[ui:Collapse all]] open or fold every branch. [[ui:Search]] lists each entry whose name or holder matches, with every entry above it. Arrow keys move through the rows (Right opens or steps in, Left folds or steps out, Enter toggles), and Ctrl-C copies the selected row\'s name as the save stores it.',
        anchor: 'commanders.structure.table',
      },
    ],
    terms: ['commander-bonus'],
  },
])

export const COMMANDER_ANCHORS = freezeContent({
  'commanders.suggestions.views': { component: 'pages/commanders.vue', reason: 'Shown in the Better assignments header once commander inputs finish loading.' },
  'commanders.suggestions.content': { component: 'pages/commanders.vue', reason: 'Shown in Better assignments once commander inputs finish loading.' },
  'commanders.roster.type': { component: 'pages/commanders.vue', reason: 'Shown in the Roster header once commander inputs finish loading.' },
  'commanders.roster.filters': { component: 'pages/commanders.vue', reason: 'Shown in Roster once commander inputs finish loading.' },
  'commanders.roster.table': { component: 'pages/commanders.vue', reason: 'Shown in Roster once commander inputs finish loading.' },
  'commanders.former.group': { component: 'pages/commanders.vue', reason: 'Shown in the Former commanders header once commander inputs finish loading.' },
  'commanders.former.table': { component: 'pages/commanders.vue', reason: 'Shown in Former commanders when the chosen group contains at least one commander.' },
  'commanders.structure.controls': { component: 'pages/commanders.vue', reason: 'Shown in the Command structure header once commander inputs finish loading.' },
  'commanders.structure.branch': { component: 'pages/commanders.vue', reason: 'Shown in Command structure when structure data loads and is exportable.' },
  'commanders.structure.table': { component: 'pages/commanders.vue', reason: 'Shown in Command structure when structure data loads and is exportable.' },
})
