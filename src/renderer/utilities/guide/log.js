import { admitTopics, freezeContent } from './registration'

export const LOG_TOPICS = admitTopics('log', [
  {
    id: 'log.toolbar',
    title: 'Log filters, presets, and options',
    subtitle: 'Narrow logged events by text, keywords, place, and type, save presets, and configure archiving.',
    cards: [
      {
        title: 'Search, presets, and options',
        body: 'Filter by [[ui:Search messages]], [[ui:Keywords (any)]], [[ui:System or colony]], and [[ui:Event types]], save or apply sets of keywords and event types under [[ui:Presets]], or open [[ui:Options]] to collapse daily repeats, restrict to custom-coloured events, or toggle the event archive.',
        detail: 'Collapsing daily repeats folds events of the same type on the same game day into an expandable row without removing messages. Switching off the event archive keeps events already recorded on the branch.',
        anchor: 'log.toolbar.controls',
      },
    ],
    terms: ['game-log', 'game-events-window'],
  },
  {
    id: 'log.pinned',
    title: 'Pinned events',
    subtitle: 'Keep a copy of an event, with a note, after the save no longer holds it.',
    cards: [
      {
        title: 'Branch pins and open-save status',
        body: 'A pin keeps a full copy of its event and shows whether the open save still has it. Each pin has a [[ui:Note]] that can be edited, with [[ui:Read in full]] and [[ui:Unpin]] beside it.',
        detail: 'A pin matches events by time, type, message, and place and not by their position in the save, and one pin covers a group of identical events. Pins belong to the active campaign, race, and branch; a forked branch inherits pins for events up to the fork.',
        anchor: 'log.pinned.list',
      },
    ],
    terms: ['game-log'],
  },
  {
    id: 'log.archive',
    title: 'Event archive',
    subtitle: 'See what the archive has observed on this branch and switch the event list between the open save and the archive.',
    cards: [
      {
        title: 'List source toggle',
        body: 'Switch [[ui:List]] between [[ui:This save]] and [[ui:Archive]] to read every event recorded on this branch, including those the open save no longer holds.',
        detail: 'Each branch keeps its own archive. A forked branch starts with its parent\'s archive up to the fork, and the two are never merged after that.',
        anchor: 'log.archive.source',
      },
      {
        title: 'Observed spans and gaps',
        body: '[[ui:Observed spans]] are the stretches of game time that were read from saves. A stretch without events inside a span had none, but a gap between spans is unknown, not empty.',
        detail: 'Pinning and the [[ui:New]] marker work the same while the list shows the archive, and each pin still says whether the open save holds its event.',
        anchor: 'log.archive.spans',
      },
    ],
    terms: ['game-log', 'snapshot'],
  },
  {
    id: 'log.diagnostic',
    title: 'Short-interval checklist',
    subtitle: 'Review recent fire and boarding events, how far the log covers the chosen window, and the checks to make by hand in the game.',
    cards: [
      {
        title: 'Checklist window',
        body: 'Choose how far back the checklist scans from the open save\'s newest increment.',
        detail: 'The panel starts folded when the default window has no watched events or is not covered by the log.',
        anchor: 'log.diagnostic.window',
      },
      {
        title: 'Coverage and observed events',
        body: 'Read whether the window is [[ui:Observed]] or [[ui:Partial]], which means a gap, an increment that may still change, or a read that failed. Each event listed shows the state of its own increment.',
        anchor: 'log.diagnostic.events',
      },
      {
        title: 'Manual in-game checks',
        body: 'Work through the checks listed under [[ui:Manual checks in the game]] when a short interval stalls. The events in the log are evidence only and do not identify a cause.',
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
        body: 'Set inclusive game dates with [[ui:From]] and [[ui:Through]] or pick a [[ui:Month]] from the menu.',
        anchor: 'log.timeline.dates',
      },
      {
        title: 'Monthly event chart',
        body: 'The bars count the events that match [[ui:Search messages]], [[ui:Keywords (any)]], [[ui:System or colony]] and [[ui:Event types]], whatever dates are set; click any bar to select or clear that month.',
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
        detail: '[[ui:New]] marks events newer than the newest increment seen on the previous visit to this branch (a branch\'s first visit inherits its parent\'s mark up to the fork). [[ui:Hidden in the game]] marks event types hidden in Aurora\'s Events window (kept in the log anyway), and [[ui:(I)]] marks types flagged in the open save to interrupt.',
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
