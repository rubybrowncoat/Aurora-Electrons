import { admitTopics, freezeContent } from './registration'

// One topic serves every group panel; each panel hosts it once and names itself through its own heading.
export const WARNING_TOPICS = admitTopics('warnings', [
  {
    id: 'warnings.group',
    title: 'Warning group',
    subtitle: 'Review the findings of this group and mute or snooze what is not wanted.',
    cards: [
      {
        title: 'Checks',
        body: 'Each heading names a check and its severity. Its buttons narrow the page to that check, mute it, or snooze it.',
        detail: 'A mute keeps the check out of the tiles and the lists until it is unmuted. A snooze keeps it out until the chosen game date, or until it clears or changes materially. A permanent mute outranks a snooze.',
        anchor: 'warnings.group.checks',
      },
      {
        title: 'Rows',
        body: 'Each row is one finding of the check. The buttons at the end of a row mute or snooze that row alone.',
        anchor: 'warnings.group.rows',
      },
    ],
  },
])

export const WARNING_ANCHORS = freezeContent({
  'warnings.group.checks': { component: 'pages/warnings.vue', reason: 'Every input has settled and the group lists at least one check.' },
  'warnings.group.rows': { component: 'pages/warnings.vue', reason: 'Every input has settled and a check of the group could be read.' },
})
