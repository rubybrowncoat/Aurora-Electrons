import { admitTopics, freezeContent } from './registration'

export const COMMANDER_TOPICS = admitTopics('commanders', [
  {
    id: 'commanders.suggestions',
    title: 'Better assignments',
    subtitle: 'Compare unassigned candidates against current post holders across colonies, ships, and research.',
    cards: [
      {
        title: 'Assignment views',
        body: 'Switch between Governor improvements, Specialist ships, Light naval ships, and Research to review candidate gains in each group.',
        anchor: 'commanders.suggestions.views',
      },
      {
        title: 'Governor ranking',
        body: 'Governor suggestions consider unassigned administrators who hold the colony\'s required bonus, ranking by required, then secondary, then tertiary bonus.',
        detail: 'Nothing is assigned automatically from this page; unrated colonies are listed below the table with the missing input.',
        anchor: 'commanders.suggestions.content',
      },
      {
        title: 'Specialist and light naval ships',
        body: 'Ship views compare unassigned naval officers of the exact required rank; each row shows the best candidate for that post alone (alternatives, not a combined allocation), while "other ranks" notes officers needing promotion or manual assignment.',
        detail: 'Terraformers and mining ships use the captain\'s full bonus. Survey ships with a Science Department use the science officer one rank below class rank (clamped at rank 1); other survey ships use the captain\'s bonus (the post label notes halved bonus over 20 hull spaces). Senior CO ships raise the captain\'s rank by one unless the class is already at the highest rank or the setting is missing, which puts the ship in Cannot be rated. Classes declared Light Naval (or armed classes of 20 hull spaces or fewer unless declared otherwise) appear under Light naval ships ranked by Light Tactical, though declared Light Naval classes over 20 hull spaces use half Tactical in combat and show both bonuses. Non-Light-Naval declared classes keep their module-based posts, while ships whose class lacks a stored or named main function stay in Cannot be rated unless ruled out by size or having no officers.',
      },
      {
        title: 'Research scientists',
        body: 'Research suggestions require an unassigned scientist in the project\'s field whose Research Administration covers the project\'s laboratories, weighing Research bonus at four times in-field and once outside.',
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
        body: 'Switch between Naval officers, Ground commanders, Administrators, and Scientists; focusing a specific commander locks the roster filters until cleared.',
        anchor: 'commanders.roster.type',
      },
      {
        title: 'Roster filters',
        body: 'Filter by Unassigned only, Search names and assignments, Sort by bonus, Research field, Post, Rank, or inclusive Age from and Age to bounds.',
        anchor: 'commanders.roster.filters',
      },
      {
        title: 'Age, health risk, bonuses, and traits',
        body: 'Age sums the species graduation age and floored elapsed career years; hover icons, ranks, bonus chips, and trait counts for full descriptions.',
        detail: 'Health risk values at 6 or higher are highlighted in warning colour; story characters display a book icon because they never retire.',
        anchor: 'commanders.roster.table',
      },
    ],
    terms: ['commander-bonus'],
  },
  {
    id: 'commanders.former',
    title: 'Former commanders',
    subtitle: 'Inspect prisoners, retired officers, dead commanders, and held alien prisoners with their career logs.',
    cards: [
      {
        title: 'Former groups',
        body: 'Switch between Prisoners, Retired, Dead, and Alien prisoners; expand any non-held row to read the commander\'s notes and full career history.',
        anchor: 'commanders.former.group',
      },
      {
        title: 'Retention, captors, and tooltips',
        body: 'Prisoners are always kept by the game (captor follows the race owning the holding ship or colony as known) and Alien prisoners lists other races\' commanders held on this race\'s ships or colonies, whereas retired or dead commanders are deleted on save unless Retain is pressed in Aurora.',
        detail: 'Age at death runs to the commander\'s last career record. Hover kills for military vs commercial tonnage, medals for award names, ranks for full titles, and bonus chips for bonus descriptions.',
        anchor: 'commanders.former.table',
      },
    ],
    terms: ['commander-bonus'],
  },
  {
    id: 'commanders.structure',
    title: 'Command structure',
    subtitle: 'Review naval and ground hierarchies with post holders and export CSV or Markdown diagrams.',
    cards: [
      {
        title: 'View, shipping lines, and exports',
        body: 'Toggle between Naval and Ground hierarchies, optionally include Shipping lines in Naval view, or download the full structure as CSV (one row per entry with path) or nested Markdown with a top-level Mermaid diagram.',
        anchor: 'commanders.structure.controls',
      },
      {
        title: 'Single-branch Markdown export',
        body: 'Pick an admin command or formation under Branch and click Branch to export only that subtree and its own Mermaid diagram.',
        anchor: 'commanders.structure.branch',
      },
      {
        title: 'Hierarchy table',
        body: 'Inspect parent-child indentation and post holders; fleets are containers rather than posts, and entries with missing, foreign, or looping parents appear at the top level with a note.',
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
