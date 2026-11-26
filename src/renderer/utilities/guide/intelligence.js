import { admitTopics, freezeContent } from './registration'

export const INTELLIGENCE_TOPICS = admitTopics('intelligence', [
  {
    id: 'intelligence.races',
    title: 'Known alien races',
    subtitle: 'Compare every encountered alien empire and select one to inspect its details.',
    cards: [
      {
        title: 'Race table and selection',
        body: 'Compare stance, communication state, prisoners processed, diplomatic points, contact dates, and tracked ship totals across encountered empires; click any row to inspect that race below.',
        detail: 'All counts reflect observed intelligence stored for the selected race rather than the alien empire total strength.',
        anchor: 'intelligence.races.table',
      },
    ],
    terms: ['observed-intel', 'ton', 'estimated-output'],
  },
  {
    id: 'intelligence.selected',
    title: 'Selected alien race',
    subtitle: 'Review status badges, diplomacy colour, and suppressed hostile-contact interrupts.',
    cards: [
      {
        title: 'Standing, Diplomacy colour, and interrupt settings',
        body: 'Check current stance, communication standing, fixed-relationship lock, Diplomacy colour, and the count of systems where hostile contact interrupts are silenced.',
        detail: 'A race with no stored colour reads as not set and is drawn in white by the game. Silencing hostile contact interrupts suppresses only event interrupt popups in that system for new or updated hostile contacts; events are still logged and systems without a stored setting stay active.',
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
        body: 'The game runs communication attempts only while status is Attempting communication; other non-established statuses hold processed prisoner counts without running ratings or rolls.',
        detail: 'Each full 200 processed prisoners held at colonies adds 1 to any contact rating below 1, capped at 1 in total. Missing prisoner counts leave ratings below 1 and dependent roll columns withheld.',
        anchor: 'intelligence.communication.summary',
      },
      {
        title: 'Contact rating sources',
        body: 'Because live mutual detection in common systems is evaluated per increment and not saved, contact rating is broken down by source: 0 without mutual detection, 0.5 with mutual detection, or the best working Diplomacy Module captain bonus.',
        detail: 'A captain stored without a Communications bonus row counts as 1; a blank row leaves that source rating unknown. An attempt stalls whenever the alien race marks communication with the empire as impossible, which this save view does not compute.',
        anchor: 'intelligence.communication.ratings',
      },
      {
        title: 'Roll outcome bands',
        body: 'Compare each roll band against each contact rating column to see progress changes from none or negative shifts up to established communication at total 100 or higher.',
        detail: 'A change below minus 3 ends attempts. The game total adds a d100 roll, accumulated progress, the floored average of both species translation traits, plus 20 for a shared primary species, and minus 50 against a special non-player empire; because saves omit translation traits, columns index the final total.',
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
        body: 'Diplomatic points and intelligence and translation progress chart saved branch snapshots over time; Ships tracked reconstructs active and lost ships from first detection to last damage time or last contact time when damage time is absent.',
        detail: 'History snapshots accrue only while the app is open on each save.',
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
        body: 'Switch between Classes, Colonies, Sensors, Ground units, and Systems and species; system chips in Systems and species jump directly to the Galaxy map.',
        anchor: 'intelligence.observed.views',
      },
      {
        title: 'Classification, stale colony values, and interrupts',
        body: 'Observed ship classes group by the class-tree rule: Light Naval above 0 up to 20 hull spaces (1,000 tons), otherwise Military or Commercial by seen engine, or Unknown; saved class types that lag behind observations carry a tag. Faded italic colony figures mark values last seen at peak intelligence rather than current points.',
        detail: 'Sensor ranges and ground unit details reveal only after intelligence crosses their game threshold. Hostile contact interrupts lists each seen system and whether its popup interrupt is silenced; unset systems remain active and events remain logged.',
        anchor: 'intelligence.observed.content',
      },
    ],
    terms: ['observed-intel', 'hull-space', 'ton', 'sensor-resolution', 'estimated-output'],
  },
])

export const INTELLIGENCE_ANCHORS = freezeContent({
  'intelligence.races.table': { component: 'pages/intelligence.vue', reason: 'Always shown once intelligence data loads with at least one alien race.' },
  'intelligence.selected.facts': { component: 'pages/intelligence.vue', reason: 'Shown when an alien race is selected.' },
  'intelligence.communication.summary': { component: 'pages/intelligence.vue', reason: 'Shown when the selected race has not established communication.' },
  'intelligence.communication.ratings': { component: 'pages/intelligence.vue', reason: 'Shown when the selected race status is Attempting communication.' },
  'intelligence.communication.rolls': { component: 'pages/intelligence.vue', reason: 'Shown when Attempting communication has resolvable contact ratings.' },
  'intelligence.observed.views': { component: 'pages/intelligence.vue', reason: 'Shown when an alien race is selected.' },
  'intelligence.observed.content': { component: 'pages/intelligence.vue', reason: 'Shown when an alien race is selected.' },
})
