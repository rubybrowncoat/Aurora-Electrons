import { admitTopics, freezeContent } from './registration'

export const LOG_TOPICS = admitTopics('log', [
  {
    id: 'log.toolbar',
    title: 'Log filters, presets, and options',
    subtitle: 'Narrow logged events by text, keywords, place, and type, save presets, and configure archiving.',
    cards: [
      {
        title: 'Search, presets, and options',
        body: 'Filter by Search messages, Keywords (any), System or colony, and Event types, save or apply filter sets under Presets, or open Options to collapse daily repeats, restrict to custom-coloured events, or toggle the event archive.',
        detail: 'Collapsing daily repeats folds identical event types on the same game day into an expandable row without removing messages. Switching off the event archive keeps events already recorded on the branch.',
        anchor: 'log.toolbar.controls',
      },
    ],
    terms: ['game-log', 'game-events-window'],
  },
  {
    id: 'log.pinned',
    title: 'Pinned events',
    subtitle: 'Keep copied records of important events with personal notes even after save retention drops them.',
    cards: [
      {
        title: 'Branch pins and open-save status',
        body: 'Pinned entries store a full copy of the event, show whether the open save still holds it, hold an editable Note, and offer Read in full or Unpin.',
        detail: 'A pin matches events by time, type, message, and place rather than internal row order, and one pin covers identical grouped events. Pins belong to the active campaign, race, and branch; a forked branch inherits pins for events up to the fork.',
        anchor: 'log.pinned.list',
      },
    ],
    terms: ['game-log'],
  },
  {
    id: 'log.archive',
    title: 'Event archive',
    subtitle: 'Inspect archived branch coverage and switch the event list between the open save and the archive.',
    cards: [
      {
        title: 'List source toggle',
        body: 'Switch List between This save and Archive to read past events retained across older captures on this branch.',
        detail: 'Each branch keeps its own archive, inheriting parent records up to the fork without merging later changes.',
        anchor: 'log.archive.source',
      },
      {
        title: 'Observed spans and gaps',
        body: 'Observed spans mark time ranges captured from saves; gaps outside observed spans are unknown rather than empty, whereas empty intervals inside an observed span had no events.',
        detail: 'Pins and New markers keep working in archive view, with pin availability still checked against the open save.',
        anchor: 'log.archive.spans',
      },
    ],
    terms: ['game-log', 'snapshot'],
  },
  {
    id: 'log.diagnostic',
    title: 'Short-interval checklist',
    subtitle: 'Review recent fire and boarding events alongside coverage and manual in-game checks.',
    cards: [
      {
        title: 'Checklist window',
        body: 'Choose how far back the checklist scans from the open save\'s newest increment, or use the title arrow to fold or unfold the panel.',
        detail: 'The panel starts folded when the default window has no watched events or lacks coverage.',
        anchor: 'log.diagnostic.window',
      },
      {
        title: 'Coverage and observed events',
        body: 'Read whether the window is fully covered or Partial (meaning a gap, a still-changing increment, or a failed read) and inspect each watched event with its increment state.',
        anchor: 'log.diagnostic.events',
      },
      {
        title: 'Manual in-game checks',
        body: 'Follow the listed Aurora Fleet window checks when investigating a stalled short interval; logged events alone are evidence and do not identify a cause automatically.',
        anchor: 'log.diagnostic.pointers',
      },
    ],
    terms: ['cease-fire', 'fleet-cease-fire', 'ship-open-fire', 'game-events-window'],
  },
  {
    id: 'log.timeline',
    title: 'Timeline',
    subtitle: 'Spot busy months and filter the event list to a chosen date span.',
    cards: [
      {
        title: 'Date range and month picker',
        body: 'Set inclusive game dates with From and Through or pick a Month directly from the menu.',
        anchor: 'log.timeline.dates',
      },
      {
        title: 'Monthly event chart',
        body: 'Counts reflect Search, Place, and Event types before the date filter; click any bar to select that month, or click it again to clear the dates.',
        anchor: 'log.timeline.chart',
      },
    ],
    terms: ['game-log'],
  },
  {
    id: 'log.events',
    title: 'Events',
    subtitle: 'Read game-log messages from newest to oldest with New, Hidden in the game, and interrupting markers.',
    cards: [
      {
        title: 'Reading, pinning, and markers',
        body: 'Click a message to read it in full, expand daily repeats, pin an event, hide an event type, or follow linked systems and colonies; rows preserve the race\'s alert and text colours.',
        detail: 'New marks events newer than the newest increment seen on the previous visit to this branch (a branch\'s first visit inherits its parent\'s mark up to the fork). Hidden in the game marks event types hidden in Aurora\'s Events window (kept in the log anyway), and (I) marks types flagged in the open save to interrupt.',
        anchor: 'log.events.list',
      },
    ],
    terms: ['game-log', 'game-events-window'],
  },
])

export const LOG_ANCHORS = freezeContent({
  'log.toolbar.controls': { component: 'pages/log.vue', reason: 'Shown at the top of Game Log once log inputs finish loading.' },
  'log.pinned.list': { component: 'components/log/PinnedPanel.vue', reason: 'Shown in Pinned when pins are readable and at least one event is pinned on the branch.' },
  'log.archive.source': { component: 'components/log/ArchivePanel.vue', reason: 'Shown in Event archive when archiving is enabled and supported.' },
  'log.archive.spans': { component: 'components/log/ArchivePanel.vue', reason: 'Shown in Event archive once a branch archive record exists.' },
  'log.diagnostic.window': { component: 'components/log/DiagnosticPanel.vue', reason: 'Shown in the Short-interval checklist header whenever Game Log loads.' },
  'log.diagnostic.events': { component: 'components/log/DiagnosticPanel.vue', reason: 'Shown when the Short-interval checklist is unfolded and a game-time window is available.' },
  'log.diagnostic.pointers': { component: 'components/log/DiagnosticPanel.vue', reason: 'Shown when the Short-interval checklist is unfolded.' },
  'log.timeline.dates': { component: 'pages/log.vue', reason: 'Shown in the Timeline header once log inputs finish loading.' },
  'log.timeline.chart': { component: 'pages/log.vue', reason: 'Shown in Timeline when at least one event matches the pre-date filters.' },
  'log.events.list': { component: 'pages/log.vue', reason: 'Shown in Events when at least one event matches the active filters.' },
})
