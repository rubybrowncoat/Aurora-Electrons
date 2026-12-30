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
        body: 'Each row is one finding of the check. The buttons at the end of a row open the page that deals with it, or mute or snooze that row alone. A ship low on supplies also has a link to the deployment of its fleet, where that ship is marked.',
        anchor: 'warnings.group.rows',
      },
      {
        title: 'Crew recovery',
        body: 'Expand a ship that is short of crew to compare possible replacement colonies, routes and fuel needs. Replace the missing crew before taking shore leave at the full rate.',
        detail: 'Surrender events record the ship name but not its ID. Without a matching event, the crew, overhaul and deployment reset can suggest a capture. Without either, capture is unknown.',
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
