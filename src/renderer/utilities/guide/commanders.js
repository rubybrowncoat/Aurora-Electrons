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
        detail: 'Unrated colonies are listed separately with the missing input.',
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
        body: '[[ui:Age]] is the species\' graduation age plus the elapsed career years, rounded down to whole years. Inspect an icon, rank, bonus chip, or trait count for its full description.',
        detail: '[[ui:Health risk]] values at 6 or higher are highlighted in warning colour; story characters display a book icon because they never retire.',
        anchor: 'commanders.roster.table',
      },
    ],
    terms: ['commander-bonus'],
  },
  {
    id: 'commanders.profiles',
    title: 'Officer suitability',
    subtitle: 'Compare the same serving officers under the preset and edited weights.',
    cards: [
      {
        title: 'Weights',
        body: 'Choose a [[ui:Profile]] and set whole weights from 0 to 100. At least one must be positive. The naval and ground reference profiles use the public 3/2/1 and 5/4/3/2/1 weights. The other four profiles favour a particular ground role.',
        detail: 'These are planning preferences, not promotion rules. A stored multiplier of 1 is neutral; missing bonuses stay marked, with naval comparisons substituting 1 and ground comparisons substituting 0.',
        anchor: 'commanders.profiles.weights',
      },
      {
        title: 'Reading the order',
        body: '[[ui:Preset]] shows the original position. [[ui:Order]] uses the edited weights. Each bonus column shows its contribution alongside the stored multiplier and weight. [[ui:Score]] is the sum of those contributions.',
        detail: 'Ties favour the higher sum of all saved bonuses, then the lower officer ID. [[ui:Find officer]] matches a name or exact ID without changing positions. [[ui:Reset weights]] restores the preset.',
        anchor: 'commanders.profiles.order',
      },
      {
        title: 'Preview a rank distribution',
        body: 'Switch from [[ui:Scores]] to [[ui:Rank preview]]. In [[ui:Rank targets]], choose a [[ui:Target shape]] or edit the shares. Each rank receives its whole share of the roster first. Leftover places go to the largest remainders, with the junior rank first on a tie.',
        detail: 'The highest scores fill the most senior ranks. The comparison includes assigned officers and ignores automatic promotion preferences. It does not change the save.',
        anchor: 'commanders.profiles.views',
      },
      {
        title: 'Review posts and keep a scenario',
        body: 'In [[ui:Officer changes]], compare current and proposed ranks. A captain\'s promotion can raise a command\'s requirement even when its holder stays at the same rank. Fixed post shortages show targets that cannot cover existing post ranks. No warning does not guarantee rank and range rules are satisfied.',
        detail: '[[ui:Save scenario]] keeps the profile, weights and shares on this branch. [[ui:Load scenario]] recalculates them for the current roster of the same service. [[ui:CSV]] exports all officers, regardless of the displayed filter.',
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
        detail: '[[ui:Age at death]] runs to the commander\'s last career record. Inspect [[ui:Kills (t)]] for military and commercial tonnage, [[ui:Medals]] for award names, ranks for full titles, and bonus chips for bonus descriptions.',
        anchor: 'commanders.former.table',
      },
    ],
    terms: ['commander-bonus'],
  },
  {
    id: 'commanders.structure',
    title: 'Command structure',
    subtitle: 'Review naval and ground hierarchies with post holders and export them as CSV, Markdown or SVG.',
    cards: [
      {
        title: 'Export the command structure',
        body: 'Choose [[ui:Naval]] or [[ui:Ground]]. Turn on [[ui:Shipping lines]] to include civilian fleets and ships. Folding or searching the tree has no effect on the files.',
        detail: '[[ui:CSV]] gives each entry and its path. [[ui:Markdown]] includes a nested list and a diagram. Both files show the symbol, echelon and units by class for each ground formation. The diagram and the [[ui:SVG]] drawing show only admin commands or formations that head others, with their commanders.',
        anchor: 'commanders.structure.controls',
      },
      {
        title: 'Fleets and sub-fleets',
        body: 'For [[ui:CSV]] and [[ui:Markdown]], set [[ui:Ships]] to group each fleet or sub-fleet by class or hull type, list individual ships or leave ships out. Each ship has its own entry even when the summary groups them.',
        detail: '[[ui:Include parasites]] lists carried ships under their mothership and counts them in the summary. [[ui:Include systems]] adds the current system to each fleet.',
        anchor: 'commanders.structure.ships',
      },
      {
        title: 'Single-branch export',
        body: 'Pick an admin command or formation under [[ui:Branch]] to open the tree down to it and focus its row. [[ui:Branch Markdown]] and [[ui:Branch SVG]] export it and everything under it, with a diagram of that branch alone.',
        anchor: 'commanders.structure.branch',
      },
      {
        title: 'Hierarchy tree',
        body: 'Each entry sits under its parent; entries with missing, foreign, or looping parents appear at the top level with a note. [[ui:Holder]] names the commanders serving in the post (an admin command\'s admin, a ship\'s captain, a formation\'s commander) or marks it vacant, not settled, or not read; a fleet is not a post and its cell stays empty. The name\'s tooltip adds the kind and ID. A chevron opens or folds a branch, and [[ui:Below]] counts what a branch holds and its vacant posts: "at least" and an unknown count when some holders are not settled or not read. Naval admin commands start open with their fleets folded. In [[ui:Ground]], the formations at the top are grouped under the system and then the colony, or the fleet and the ship, that holds them, all folded; these groups are places, not posts, and the exports list the formations alone. [[ui:Expand all]] and [[ui:Collapse all]] open or fold every branch. [[ui:Search]] lists each entry whose name or holder matches, with every entry above it. Arrow keys move through the rows (Right opens or steps in, Left folds or steps out, Enter toggles), and Ctrl-C copies the selected row\'s name as the save stores it.',
        anchor: 'commanders.structure.table',
      },
    ],
    terms: ['commander-bonus'],
  },
  {
    id: 'commanders.review',
    title: 'Naval command review',
    subtitle: 'Check every naval admin command and fleet against the game\'s rules for rank, range and staffing, with the game action that fixes each finding.',
    cards: [
      {
        title: 'How the game decides',
        body: 'A command requires one rank above the most senior captain in its own fleets (one above the lowest rank with none), at least its minimum rank, and one rank above the most senior required rank or holder of any command under it, up to the top of the ladder. A vacant command, a holder junior to that rank, or a system outside the command\'s reach gives a factor of 1 and stops the chain: every command above is lost for the fleets below. A population headquarters reaches 1 + floor(log2(capacity)) jumps times the type\'s radius; a flag bridge reaches only its own system. The parent is asked at the child\'s headquarters, so each link needs its own coverage. A fleet with no command answers to the top command.',
        anchor: 'commanders.review.views',
      },
      {
        title: 'Findings',
        body: 'One row per finding: vacant commands (with Auto-Assign off noted, since the game\'s vacancy fill then passes them by), holders junior to the required rank (with what sets the requirement, the fleets whose chain stops there and the serving officers without a command who qualify), fleets and child headquarters out of reach (with the headquarters capacity that would cover them), commands with no headquarters, commands in a loop of parents, empty commands, and a type whose share gives a fleet\'s main work nothing, which is a suitability note and marked estimated. [[ui:Finding]] narrows the list to one kind. A command\'s name opens the tree at it. Rows the save cannot settle are listed apart under [[ui:Not evaluated]] with the input it lacks.',
        anchor: 'commanders.review.findings',
      },
      {
        title: 'Fleet chains and ranks',
        body: '[[ui:Fleet chains]] lists each fleet with the commands its bonuses pass through, where the chain stops and why, and the bonus factors that reach it. [[ui:Ranks]] sets the commands requiring each rank against the serving officers of that rank and those without a command. [[ui:CSV]] and [[ui:Markdown]] export the findings and the rows not evaluated.',
        anchor: 'commanders.review.views',
      },
      {
        title: 'Try a change',
        body: 'Open [[ui:What if]] and choose a change. [[ui:Apply to scenario]] keeps it for this race across the campaign and runs the review again. Moving an officer leaves the old post vacant. Compare the findings and fleet chains, then use [[ui:Download checklist]] for the actions to take in Aurora.',
        detail: 'The scenario uses the review rules, not every restriction on dragging commands in the game. It assumes no automatic replacements or promotions. History backups include the scenario. The review exports still describe the save.',
        anchor: 'commanders.review.views',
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
  'commanders.profiles.views': { component: 'components/commanders/OfficerProfiles.vue', reason: 'Available whenever the officer panel is expanded.' },
  'commanders.profiles.weights': { component: 'components/commanders/OfficerProfiles.vue', reason: 'The profile controls appear with the serving roster.' },
  'commanders.profiles.order': { component: 'components/commanders/OfficerProfiles.vue', reason: 'Shown when the bonus descriptions, units and weights resolve.' },
  'commanders.former.group': { component: 'pages/commanders.vue', reason: 'Shown in the Former commanders header once commander inputs finish loading.' },
  'commanders.former.table': { component: 'pages/commanders.vue', reason: 'Shown in Former commanders when the chosen group contains at least one commander.' },
  'commanders.structure.controls': { component: 'pages/commanders.vue', reason: 'Shown in the Command structure header once commander inputs finish loading.' },
  'commanders.structure.ships': { component: 'pages/commanders.vue', reason: 'Shown when the naval structure is available for export.' },
  'commanders.structure.branch': { component: 'pages/commanders.vue', reason: 'Shown in Command structure when structure data loads and is exportable.' },
  'commanders.structure.table': { component: 'pages/commanders.vue', reason: 'Shown in Command structure when structure data loads and is exportable.' },
  'commanders.review.views': { component: 'components/commanders/NavalReview.vue', reason: 'Shown in Naval command review once the review is read.' },
  'commanders.review.findings': { component: 'components/commanders/NavalReview.vue', reason: 'Shown in Naval command review on the Findings view.' },
})
