import { admitTopics, freezeContent } from './registration'

export const INTELLIGENCE_TOPICS = admitTopics('intelligence', [
  {
    id: 'intelligence.races',
    title: 'Known races',
    subtitle: 'Compare the alien races met and select one to see its details.',
    cards: [
      {
        title: 'Race table and selection',
        body: 'Compare stance, communication state, prisoners processed, diplomatic points, contact dates, and tracked ship totals across the alien races met; click any row to inspect that race below.',
        detail: 'Every count is what the race has observed, not the alien race\'s full strength.',
        anchor: 'intelligence.races.table',
      },
      {
        title: 'Lost Colonies game option',
        body: 'A line above the race table states the Lost Colonies game option while it is on, or while the save does not hold it; with the option off, no line is shown.',
        detail: 'The save stores nothing that marks a colony as founded by the option, so no colony is labelled as one: only the option itself is stated.',
      },
    ],
    terms: ['observed-intel', 'ton', 'estimated-output'],
  },
  {
    id: 'intelligence.selected',
    title: 'Selected alien race',
    subtitle: 'Review status badges, Race colour, and suppressed hostile-contact interrupts.',
    cards: [
      {
        title: 'Standing, Race colour, and interrupt settings',
        body: 'Check current stance, communication standing, fixed-relationship lock, [[ui:Race colour]], and the count of systems where hostile contact interrupts are silenced.',
        detail: '[[ui:Treaties granted]] lists the race\'s own grants. [[ui:Treaties received]] reads [[ui:Not learnt]] because the other race records those grants. With no colour set, the game writes the race name in white on its 3D galactic map. Silencing hostile contacts prevents interruptions but leaves events in the log. Systems without a stored setting stay active.',
        anchor: 'intelligence.selected.facts',
      },
    ],
    terms: ['observed-intel', 'estimated-output'],
  },
  {
    id: 'intelligence.communication',
    title: 'Communication attempt',
    subtitle: 'Inspect processed prisoners, contact rating sources, and expected roll outcomes.',
    cards: [
      {
        title: 'Attempt status and processed prisoners',
        body: 'The game runs communication attempts only while status is Attempting communication; with any other status short of established the panel still shows the [[ui:Prisoners processed]], but no rating or roll.',
        detail: 'Once 200 prisoners of the alien race held at colonies have been processed, they add 1 to a contact rating below 1, which is then held at 1. Where a prisoner count is not saved, a rating below 1 and the roll column that depends on it show no figure.',
        anchor: 'intelligence.communication.summary',
      },
      {
        title: 'Contact rating sources',
        body: 'Whether the two races detect each other in a system they share is worked out each increment and not saved, so the contact rating is listed for each case: 0 when they do not, 0.5 when they do, or the Communications bonus of the best captain on a ship there with a working Diplomacy Module.',
        detail: 'A captain stored without a Communications bonus row counts as 1; a blank row leaves that source rating unknown. An attempt stalls when the alien race holds communication with the race to be impossible, which the page does not work out.',
        anchor: 'intelligence.communication.ratings',
      },
      {
        title: 'Roll outcome bands',
        body: 'The table shows what a roll in each band does to the progress at each contact rating, from a loss of progress up to communication established at a total of 100 or more.',
        detail: 'A change below -3 ends the attempts. The game\'s total is a d100 roll plus the progress so far and the average of the two species\' translation traits, rounded down, with 20 added for a shared primary species and 50 taken off against a special non-player race. The page does not add the translation traits, so the roll bands are bands of that total.',
        anchor: 'intelligence.communication.rolls',
      },
    ],
    terms: ['observed-intel', 'commander-bonus', 'estimated-output'],
  },
  {
    id: 'intelligence.charts',
    title: 'Intelligence history chart',
    subtitle: 'Follow recorded diplomacy, tracked ship lifetimes, and translation progress over time.',
    cards: [
      {
        title: 'Timeline construction and snapshot limits',
        body: 'The [[ui:Diplomatic points]] chart and the [[ui:Intelligence and translation]] chart follow the snapshots recorded on the branch. [[ui:Ships tracked]] is rebuilt from the save: each ship counts from its first detection, and a destroyed one is lost at its last damage time, or at its last contact where no damage time is stored.',
        detail: 'A snapshot is recorded each time Aurora saves while the app is open.',
      },
    ],
    terms: ['observed-intel', 'ton', 'estimated-output'],
  },
  {
    id: 'intelligence.observed',
    title: 'Observed intelligence tables',
    subtitle: 'Switch between observed ship classes, colonies, sensors, ground units, and systems.',
    cards: [
      {
        title: 'Category switcher',
        body: 'Switch between [[ui:Classes]], [[ui:Colonies]], [[ui:Sensors]], [[ui:Ground units]], and [[ui:Systems and species]]; system chips in [[ui:Systems and species]] jump to the [[ui:Galaxy Map]].',
        anchor: 'intelligence.observed.views',
      },
      {
        title: 'Classification, stale colony values, and interrupts',
        body: 'Observed classes are grouped as the game\'s Intelligence window draws them: Light Naval for a size above 0 and up to 20 hull spaces (1,000 tons), otherwise Military or Commercial by the engine seen, and Unknown when none was seen. A class whose saved type differs is marked with the saved type. A colony figure in faded italics is the last value seen, not a current one.',
        detail: '[[ui:Not learnt]] marks details that further observations can reveal. The installation total covers all observed colonies of the selected alien race, including those on other pages. It gives a lower bound if some counts are hidden. [[ui:GPS]] is sensor strength times resolution. An unidentified sensor with no measured resolution has no signal figure. Range and resolution appear above 100 intelligence points. Each ground unit counter appears at 20 observations. [[ui:Hostile contact interrupts]] lists each system the race was seen in and whether its interrupt is silenced.',
        anchor: 'intelligence.observed.content',
      },
    ],
    terms: ['observed-intel', 'hull-space', 'ton', 'sensor-resolution', 'estimated-output'],
  },
])

export const INTELLIGENCE_ANCHORS = freezeContent({
  'intelligence.races.table': { component: 'pages/intelligence.vue', reason: 'Always shown once intelligence data loads with at least one alien race.' },
  'intelligence.selected.facts': { component: 'pages/intelligence.vue', reason: 'Shown when an alien race is selected.' },
  'intelligence.communication.summary': { component: 'pages/intelligence.vue', reason: 'Shown when the selected alien race has not established communication.' },
  'intelligence.communication.ratings': { component: 'pages/intelligence.vue', reason: 'Shown when the selected alien race status is Attempting communication.' },
  'intelligence.communication.rolls': { component: 'pages/intelligence.vue', reason: 'Shown when Attempting communication has resolvable contact ratings.' },
  'intelligence.observed.views': { component: 'pages/intelligence.vue', reason: 'Shown when an alien race is selected.' },
  'intelligence.observed.content': { component: 'pages/intelligence.vue', reason: 'Shown when an alien race is selected.' },
})
