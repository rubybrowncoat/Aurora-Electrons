// The plots are samples, not observations of the open save. Each stroke, face and caption names its own editable setting.
const line = (ink, d, width = 2, dash = null) => ({ ink, d, width, dash })
const circle = (ink, x, y, radius, width = 0, dash = null) => ({ ink, x, y, radius, width, dash })
const label = (ink, x, y, text, anchor = 'middle') => ({ ink, x, y, text, anchor })
const marker = (ink, x, y, text, size = 5, caption = ink) => [circle(ink, x, y, size), label(caption, x + size + 7, y + 5, text, 'start')]
const name = 'TacMapBodyNameColour'
const orbit = 'TacMapOrbitColour'
const jump = 'JumpPointColour'
const ranges = [['WeaponRange', 'Weapons'], ['FireControl', 'Fire control'], ['ActiveSensor', 'Active'], ['ThermalSensor', 'Thermal'], ['EMSensor', 'EM'], ['ELINTSensor', 'ELINT']]

function contact (ink, x, y, text, dx) {
  return [line(ink, `M${x - dx} ${y + 14}L${x} ${y}`), ...marker(ink, x, y, text)]
}

const tactical = [
  ...[55, 96, 142, 194].map((r) => circle(orbit, 222, 255, r, 1)),
  line(orbit, 'M18 380C58 238 463 22 510 69S262 365 86 413Q8 436 18 380', 1),
  ...ranges.flatMap(([role, text], index) => {
    const ink = `TacMap${role}Colour`
    const radius = 38 + 28 * index

    return [circle(ink, 674, 289, radius, 1.6, '7 5'), label(ink, 674, 284 - radius, text)]
  }),
  circle('TacMapSystemBodyColour', 222, 255, 12),
  label(name, 222, 286, 'Sol'),
  ...marker('ColonyCostLessThanFiveColour', 179, 221, 'Venus', 6, name),
  circle('ColonyCostLessThanTwoColour', 289, 324, 6),
  circle('TacMapSurveyedColour', 289, 324, 12, 2),
  circle('TacMapMineralsColour', 289, 324, 18, 2),
  circle('TacMapColonyColour', 289, 324, 24, 2),
  label(name, 289, 368, 'Earth'),
  ...marker('ColonyCostLessThanThreeColour', 355, 205, 'Mars', 6, name),
  line('TacMapMDPacketColour', 'M355 205L324 261', 1.5),
  ...marker('TacMapMDPacketColour', 324, 261, 'Packet', 4),
  circle('GasGiantColour', 78, 385, 10),
  circle(orbit, 78, 385, 23, 1),
  label(name, 78, 428, 'Jupiter'),
  ...marker('TacMapSystemBodyColour', 101, 385, 'Io', 4, name),
  line('CometColour', 'M350 109L410 67M350 109L390 91', 1.5),
  circle('TacMapCometOutlineColour', 350, 109, 9, 2),
  ...marker('CometColour', 350, 109, 'Comet', 5, name),
  ...marker('TacMapDeepSpacePopColour', 124, 319, 'Port Ares', 5, name),
  line('TacMapDistanceLineColour', 'M36 35L218 35'),
  label('TacMapDistanceLineColour', 127, 28, '180m km'),
  line(jump, 'M25 24h22v22H25Z'),
  circle(jump, 36, 35, 5),
  label(jump, 24, 68, 'JP 1 · Vega', 'start'),
  circle('TacMapRiftOutlineColour', 218, 35, 13),
  circle('TacMapRiftCentreColour', 218, 35, 9),
  label(name, 218, 68, 'Rift'),
  ...marker('TacMapAetherGateColour', 314, 35, 'Aether gate'),
  line('JumpPointAlienColour', 'M467 459h22v22h-22Z', 3),
  circle(jump, 478, 470, 5),
  label(jump, 478, 505, 'JP 2 · Unknown'),
  ...marker('TacMapLagrangePointColour', 207, 393, 'L4'),
  circle('TacMapSurveyLocationColour', 81, 183, 6, 2),
  label(name, 81, 208, 'SL 2'),
  ...marker('TacMapSurveyLocationColour', 348, 413, 'SL 5', 5, name),
  line('TacticalScaleColour', 'M24 492v12M24 498H125M125 492v12'),
  label('TacticalScaleColour', 75, 484, '100m km'),
  line('TacMapFleetColour', 'M634 279L674 289'),
  circle('TacMapFleetColour', 674, 289, 6),
  label('TacMapFleetColour', 674, 310, 'TF 8'),
  circle('TacMapAlienSensorColour', 474, 205, 59, 1.6, '6 4'),
  label('TacMapAlienSensorColour', 474, 137, 'Alien sensor'),
  line('HostileColour', 'M455 219L474 205'),
  circle('HostileColour', 474, 205, 5),
  label('HostileColour', 474, 188, 'Raider'),
  ...contact('NeutralColour', 777, 51, 'Tanker', -20),
  ...contact('FriendlyColour', 556, 61, 'Escort', 12),
  ...contact('AlliedColour', 770, 477, 'Cruiser', -18),
  ...marker('TacMapCivilianColour', 235, 479, 'Freighter 6'),
  line('TacMapSalvoColour', 'M605 275L585 254'),
  ...marker('TacMapSalvoColour', 585, 254, '4×', 4),
  line('WreckColour', 'M458 342l14 14m0 -14l-14 14', 3),
  label('WreckColour', 464, 379, 'Wreck'),
  circle('TacMapLifepodColour', 455, 321, 3),
  label('TacMapLifepodColour', 452, 311, 'Life pods'),
  circle('TacMapWaypointColour', 668, 377, 4),
  label('TacMapWaypointColour', 674, 400, 'Waypoint'),
]

const systems = [
  ['Sol', 118, 252, 'NavalHQ', 'SystemSelected'],
  ['Vega', 236, 84, 'SurveyIncomplete'],
  ['Altair', 398, 176, 'GroundSurvey'],
  ['Tau Ceti', 243, 409, 'MaintenanceLocation'],
  ['Wolf 359', 457, 322, null, 'BlackHole'],
  ['Lacaille', 591, 77, 'DormantJP'],
  ['Sirius', 695, 235, 'MineralSearch'],
  ['Procyon', 816, 94, 'Restricted'],
  ['Ross 128', 607, 432, null, 'Supernova'],
  ['Gliese 1', 792, 400],
]
const standard = 'StandardTextColour'
const galactic = [
  line('GalMapJumpPointConnectionsColour', 'M118 252L236 84L398 176L591 77L695 235L457 322L243 409L118 252M457 322L398 176M607 432L792 400L695 235'),
  line('GalMapStabilisedConnectionsColour', 'M118 252L398 176M457 322L607 432', 4),
  line('GalMapRestrictedColour', 'M695 235L816 94', 3),
  line('GalMapMultiSystemSelectColour', 'M538 349H859V495H538Z'),
  ...systems.flatMap(([text, x, y, status, fill = 'SystemIcon']) => {
    const solid = status === 'SurveyIncomplete' || status === 'DormantJP'
    const rings = status ? [circle(`GalMap${status}Colour`, x, y, 29, 3, solid ? null : '7 5')] : []

    return [...rings, circle(`GalMap${fill}Colour`, x, y, 19), circle('GalMapSystemOutlineColour', x, y, 19, 2), label(standard, x, y + 51, text)]
  }),
  ...[['ColonyCostLessThanTwoColour', 236, 84, 3], ['ColonyCostLessThanThreeColour', 243, 409, 2], ['ColonyCostLessThanFiveColour', 398, 176, 1], ['GalMapCometsColour', 695, 235, 4]].flatMap(([ink, x, y, n]) => [circle(ink, x + 36, y - 25, 13), label(standard, x + 36, y - 19, String(n))]),
]

const sky = [
  ...[64, 110, 208].map((r) => circle('space.bodyOrbit', 298, 256, r, 2)),
  circle('space.label', 298, 256, 10),
  label('space.label', 298, 234, 'Sol'),
  circle('survey.done', 408, 256, 8),
  label('space.label', 423, 263, 'Earth', 'start'),
  circle('survey.left', 298, 48, 7),
  label('space.label', 298, 31, 'Mars'),
  circle('survey.ground', 128, 376, 6),
  label('space.label', 115, 387, 'Station', 'end'),
  line('space.jumpUnexplored', 'M57 78h28v28H57ZM64 92h14M71 85v14', 4),
  label('space.label', 71, 139, 'JP 2 · ?'),
  line('space.jumpExplored', 'M298 256L298 464M284 450h28v28h-28Z', 4),
  label('space.label', 298, 510, 'JP 1 · Vega'),
  ...contact('contacts.hostile', 615, 80, 'Raider', 47),
  ...contact('contacts.unknown', 684, 146, 'Contact 9', 52),
  ...contact('contacts.neutral', 580, 213, 'Tanker', 48),
  ...contact('contacts.friendly', 672, 286, 'Escort', 45),
  ...contact('contacts.allied', 700, 374, 'Cruiser', 57),
  ...contact('contacts.civilian', 567, 460, 'Freighter', 40),
]

function plot (marks, background = 'Background') {
  return Object.freeze({ marks, background, inks: [background, ...new Set(marks.map((mark) => mark.ink))] })
}

export const plots = { tactical: plot(tactical), galactic: plot(galactic), sky: plot(sky, 'space.background') }
