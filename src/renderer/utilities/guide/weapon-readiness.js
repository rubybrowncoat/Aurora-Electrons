import { admitTopics, freezeContent } from './registration'

export const WEAPON_READINESS_TOPICS = admitTopics('weapon-readiness', [
  {
    id: 'weapon-readiness.toolbar',
    title: 'Fleet and ship',
    subtitle: 'Choose whose weapons are listed.',
    cards: [
      {
        title: 'Fleet and ship',
        body: 'Pick a [[ui:Fleet]] with ships. [[ui:Ship]] narrows the lists to one of them, and an empty field takes all.',
        detail: 'The choice is kept for the race. A fleet or ship that is gone from the save stays in its field and is named as gone until another one is picked. A link from [[ui:Warnings]] or the [[ui:Deployment Planner]] shows its own ship and leaves the kept choice as it is.',
        anchor: 'weapon-readiness.toolbar.subject',
      },
    ],
    terms: [],
  },
  {
    id: 'weapon-readiness.weapons',
    title: 'Weapons',
    subtitle: 'Which weapons can fire, and what stops the others.',
    cards: [
      {
        title: 'The three states',
        body: 'A [[ui:Ready]] weapon can fire at the end of the next increment of 5 seconds. A [[ui:Blocked]] one cannot, and [[ui:Reason]] says why. [[ui:Unknown]] means that the save does not settle it.',
        detail: 'Equal weapons in one state share a row, which opens to the single weapons with their fire control and target. A weapon that recharges or reloads has the time left when it is known. A folded ship names the most frequent reasons. For launchers the missile chosen counts together with what is aboard, and several launchers can share too few missiles.',
        anchor: 'weapon-readiness.weapons.list',
      },
      {
        title: 'Target and order',
        body: 'A target out of range or an order not given never changes the state of a weapon. Both stand in their own column.',
        detail: 'Target and order are for attack. Point defence picks its targets by the mode of the fire control. A target that is not known may be gone or only out of sight, and the save does not show the race which.',
        anchor: 'weapon-readiness.weapons.list',
      },
      {
        title: 'Holds on a ship',
        body: 'A hold can stop weapons that are ready. In a hangar, weapons on a fire control do not fire at all. A fire delay and synchronous fire hold back attacks only, and a sensor delay holds back point defence only.',
        detail: 'CIWS and decoys wait for none of these delays. Each hold says which weapons it is for, and how long it lasts when that is known.',
        anchor: 'weapon-readiness.weapons.list',
      },
    ],
    terms: ['weapon-readiness', 'fire-control', 'sensor-delay', 'synchronous-fire'],
  },
  {
    id: 'weapon-readiness.defence',
    title: 'Point defence',
    subtitle: 'What the beam weapons could fire at missiles, and what the save assigns.',
    cards: [
      {
        title: 'Possible, assigned and lost',
        body: 'The figures are shots in one pass. [[ui:Possible]] is the most the working fire controls can serve, and [[ui:Assigned in the save]] what they serve now, split by the pass they fire in. The shots lost are the difference better assignments would make up.',
        detail: 'Weapons without a fire control do not have to cost a shot. A ship with one single-weapon fire control and three equal turrets can use only one of them, so nothing is lost by leaving the other two out. Shots are not missiles destroyed, because tracking speed and range still decide the hits.',
        anchor: 'weapon-readiness.defence.list',
      },
      {
        title: 'Modes and fire controls',
        body: 'Only a fire control in a point defence mode fires at missiles. The shots on the others have a row of their own.',
        detail: 'The table of fire controls has the mode, the shots per target and the priority of each. CIWS defend their own ship without a fire control and are told apart from these figures.',
        anchor: 'weapon-readiness.defence.list',
      },
      {
        title: 'Other assignments',
        body: '[[ui:Assume other assignments]] adds fire controls, moves weapons to another one or sets its mode. The outcome has a column of its own, marked [[ui:Hypothetical]].',
        detail: 'Weapons that are not moved stay as in the save. The weapons of one design move together, and those that find no free fire control are named. The figures of the save never change, and the assumption is dropped with another fleet, race or save, or when the page closes.',
        anchor: 'weapon-readiness.defence.list',
      },
    ],
    terms: ['shots-per-pass', 'single-weapon-control', 'fire-control', 'estimated-output'],
  },
])

export const WEAPON_READINESS_ANCHORS = freezeContent({
  'weapon-readiness.toolbar.subject': { component: 'pages/weapon-readiness.vue', reason: 'Always shown once the fleets load.' },
  'weapon-readiness.weapons.list': { component: 'pages/weapon-readiness.vue', reason: 'Always shown in Weapons.' },
  'weapon-readiness.defence.list': { component: 'pages/weapon-readiness.vue', reason: 'Always shown in Point defence.' },
})
