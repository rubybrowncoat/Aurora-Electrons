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
        body: 'Read whether the window is [[ui:Observed]] or [[ui:Partial]]. A partial window may lack some of its events, and the reasons are listed. Each event listed shows the state of its own increment.',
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
    id: 'log.ground',
    title: 'Ground battles',
    subtitle: 'Follow each ground battle the log reports, with its losses, its credited kills and how much of it was observed.',
    cards: [
      {
        title: 'Battles and figures',
        body: 'Each row is one stretch of ground combat at one named body. [[ui:Units lost]] is the race\'s own loss. The two credits are the enemy units its ground forces and its supporting ships reported destroyed. Open a row for its increments, the forces involved, how its summaries agree, and the messages themselves. No message names the opponent: a race is shown only when it alone has every reported class name that is known. The count beside it says how many of the reported names are known.',
        detail: 'The game keeps no record of a battle, so the battles are worked out from the messages: a pause longer than the time between two combat rounds, or a logged outcome, ends one. Credit counts killing hits and can exceed what the enemy really lost, so it is never set off against the race\'s loss. No message says which unit made a kill.',
        anchor: 'log.ground.battles',
      },
      {
        title: 'What was observed',
        body: 'The dates say how far the log and the event archive reach. [[ui:Partial]] marks a battle that may hold more than its messages show, and the open row gives the reasons.',
        detail: 'A battle that starts before the first observed date or runs into a gap is always partial, and so is one without a logged outcome until the log reaches past the next combat round. No report means that nothing was logged, not that nothing was lost.',
        anchor: 'log.ground.coverage',
      },
      {
        title: 'Messages in no total',
        body: 'Loss messages do not say whether they belong to a ground battle or a boarding action. They count only when an attack report of the same increment names the same place, and the rest are listed under [[ui:Messages in no total]] with the reason. Losses in the same system during a battle, or within one combat round of it, are also noted on its row.',
        detail: 'A force that was hit without firing back writes no attack report, so its losses often stand here. A loss near two battles is noted at both and tied to neither.',
        anchor: 'log.ground.apart',
      },
    ],
    terms: ['game-log'],
  },
  {
    id: 'log.combat',
    title: 'Combat summary',
    subtitle: 'Add up what the combat messages of an interval report, by launches, point defence, hits and damage.',
    cards: [
      {
        title: 'The interval',
        body: '[[ui:Combat period]] picks a stretch of fighting, the newest at first. [[ui:From]] and [[ui:Through]] set any other interval, and [[ui:System]] narrows it to one system. When the Game Log is filtered by date or system, those filters can be taken over with one button. Its keywords and event types are not, since part of a kind of message would read as a total.',
        detail: 'A pause of more than a day between two combat messages starts a new period.',
        anchor: 'log.combat.interval',
      },
      {
        title: 'What was observed',
        body: 'The line says whether the log and the event archive cover the whole interval. When they do not, the reasons are listed, figures are lower bounds and no rate is given.',
        detail: 'The game can leave out attacks on targets already destroyed, so a figure beside a loss is a lower bound even in an interval that was observed whole.',
        anchor: 'log.combat.coverage',
      },
      {
        title: 'Figures',
        body: 'Each row adds up one kind of message. The game often reports the same shots in several kinds, so rows are never added together. Open a row to split it by weapon, attacker, target or salvo, or to read its messages. [[ui:Show in Events]] filters the [[ui:Events]] list to their days and event types, so the list can hold others as well. [[ui:Unknown]] means that something of the kind was reported without this figure, or may be missing, and [[ui:Not stated]] that none of the messages deals with it. Neither is a zero.',
        detail: 'Salvo contacts repeat whenever a salvo is seen, so they show the most salvos of one increment and the largest salvo, never a number of inbound missiles.',
        anchor: 'log.combat.figures',
      },
      {
        title: 'Messages not read',
        body: 'Messages that are cut short or in a form that is not known are in no figure and no rate. They are listed here by reason, with their text.',
        anchor: 'log.combat.unread',
      },
      {
        title: 'Reports',
        body: 'The latest damage report of each ship in the interval, as the game stated it. Its counters run since they were last cleared, so they are not the damage of the interval and are not added up.',
        anchor: 'log.combat.reports',
      },
    ],
    terms: ['game-log'],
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
        body: 'The bars count the events that match [[ui:Search messages]], [[ui:Keywords (any)]], [[ui:System or colony]], and [[ui:Event types]], whatever dates are set; select any bar to select or clear that month.',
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
        body: 'Select a message to read it in full, expand daily repeats, pin an event, hide an event type, or follow linked systems and colonies; rows preserve the race\'s alert and text colours.',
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
  'log.ground.battles': { component: 'components/log/GroundBattles.vue', reason: 'Shown in Ground battles when the log or the archive holds ground combat messages.' },
  'log.ground.coverage': { component: 'components/log/GroundBattles.vue', reason: 'Shown in Ground battles once the messages are read.' },
  'log.ground.apart': { component: 'components/log/GroundBattles.vue', reason: 'Shown in Ground battles when messages are in no total or belong to boarding actions.' },
  'log.combat.interval': { component: 'components/log/CombatSummary.vue', reason: 'Shown in Combat summary when the log or the archive holds combat messages.' },
  'log.combat.coverage': { component: 'components/log/CombatSummary.vue', reason: 'Shown in Combat summary when the interval was observed at least in part.' },
  'log.combat.figures': { component: 'components/log/CombatSummary.vue', reason: 'Shown in Combat summary when the interval was observed at least in part.' },
  'log.combat.unread': { component: 'components/log/CombatSummary.vue', reason: 'Shown in Combat summary when messages of the interval could not be read.' },
  'log.combat.reports': { component: 'components/log/CombatSummary.vue', reason: 'Shown in Combat summary when the interval holds damage reports.' },
  'log.timeline.dates': { component: 'pages/log.vue', reason: 'Shown in the Timeline header once log inputs finish loading.' },
  'log.timeline.chart': { component: 'pages/log.vue', reason: 'Shown in Timeline when at least one event matches the pre-date filters.' },
  'log.events.list': { component: 'pages/log.vue', reason: 'Shown in Events when at least one event matches the active filters.' },
})
