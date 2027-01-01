import { admitTopics, freezeContent } from './registration'

// One topic serves every group panel; each panel hosts it once and names itself through its own heading.
export const WARNING_TOPICS = admitTopics('warnings', [
  {
    id: 'warnings.group',
    title: 'Warning group',
    subtitle: 'Review findings in this group and mute or snooze items to hide them.',
    cards: [
      {
        title: 'Checks',
        body: 'Each heading shows a check and its severity. Its buttons narrow the page to that check, mute it, or snooze it.',
        detail: 'Muting hides a check from the summary tiles and lists until unmuted. Snoozing hides it until the chosen game date, or until it clears or changes materially. A permanent mute overrides a snooze.',
        anchor: 'warnings.group.checks',
      },
      {
        title: 'Rows',
        body: 'Each row is one finding of the check. The buttons at the end of a row open the page that handles it, or mute or snooze that row alone. Ships low on supplies also link to their fleet\'s deployment view with that ship highlighted.',
        anchor: 'warnings.group.rows',
      },
      {
        title: 'Crew recovery',
        body: 'Expand an undermanned ship to compare replacement colonies, routes, and fuel needs. Replace missing crew before taking shore leave at the full rate.',
        detail: 'Surrender events record the ship name without its ID. Without a matching event, a crew, overhaul, and deployment reset can suggest a capture; without either, capture stays unknown.',
        anchor: 'warnings.group.recovery',
      },
    ],
  },
])

export const WARNING_ANCHORS = freezeContent({
  'warnings.group.checks': { component: 'pages/warnings.vue', reason: 'Every input has settled and the group lists at least one check.' },
  'warnings.group.rows': { component: 'pages/warnings.vue', reason: 'Every input has settled and a check of the group could be read.' },
  'warnings.group.recovery': { component: 'pages/warnings.vue', reason: 'Shown on a listed crew warning.' },
})
