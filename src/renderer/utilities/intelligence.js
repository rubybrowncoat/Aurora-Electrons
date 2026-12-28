// Intelligence: what one race knows about the others, decoded through the viewing race's own intelligence tables.
// Every read goes through the viewing race's own intelligence tables. The `Actual*` columns (and alien ship or population IDs) point at the real objects, so they're never joined.

import { STATUS, envelope, getRule, isAvailable, ofRule, registerRule, unavailable, unlearnt, valueOrNull, weakestStatus } from './provenance'

const INTELLIGENCE_VERSIONS = ['3.3.x']
const START_YEAR = 'the game\'s start year'

export const SECONDS_PER_YEAR = 31536000
// A class's size is stored in size units; one unit is this many tons.
export const TONS_PER_SIZE = 50
// A colony's population is shown above this much intelligence; a sensor's range and resolution above this many points; a ground unit's counters at this many.
const POPULATION_SIZE_THRESHOLD = 100
const SENSOR_THRESHOLD = 100
const GROUND_THRESHOLD = 20

// The rules this module implements, each registered once with the game versions it holds for and how far it is checked (utilities/provenance.js).
registerRule({
  id: 'intelligence.standing',
  versions: INTELLIGENCE_VERSIONS,
  verification: 'confirmed',
  structure: ['FCT_AlienRace.DiplomaticPoints'],
  note: 'The bands of a race\'s diplomatic points as Aurora intelligence reports word them: below -100 [[ui:At war]], below 0 [[ui:Negative]], below 200 [[ui:Neutral]], below 800 [[ui:Positive]], below 4000 [[ui:Friendly]], [[ui:Allied]] above. A saved 0 is neutral.',
})

registerRule({
  id: 'intelligence.diplomaticPoints',
  versions: INTELLIGENCE_VERSIONS,
  units: 'points',
  verification: 'confirmed',
  structure: ['FCT_AlienRace.DiplomaticPoints'],
  note: 'The race\'s saved diplomatic points with an alien race, as stored (rounded to 0.1 in the recorded history).',
})

registerRule({
  id: 'intelligence.rewardAttempts',
  versions: INTELLIGENCE_VERSIONS,
  verification: 'estimated',
  structure: ['recorded history of FCT_AlienRace.AlienRaceIntelligencePoints'],
  note: 'Race intelligence points buy one random discovery each time they pass 100, so a fall between two recorded snapshots marks a likely discovery, though a discovery paid for by a larger rise within the same interval is not seen. Two points are compared only when both are recorded.',
  assumptions: ['every fall of race intelligence between two recorded points is a discovery'],
})

registerRule({
  id: 'intelligence.fleetRebuild',
  versions: INTELLIGENCE_VERSIONS,
  units: 'ships, tons',
  verification: 'estimated',
  structure: ['FCT_AlienShip.FirstDetected, Destroyed, GameTimeDamaged, LastContactTime', 'FCT_AlienClass.TCS'],
  note: 'The tracked fleet over time from saved detection and loss timestamps: a ship counts from its first detection and, once destroyed, is lost at its last damage time. Ships the race has not detected are excluded. A ship whose loss time is missing is left out and named; tonnage leaves a gap while an active ship has no saved size.',
  assumptions: ['a destroyed ship without a damage time is lost at its last contact', 'only the ships the race has detected are counted'],
})

registerRule({
  id: 'intelligence.shipsTracked',
  versions: INTELLIGENCE_VERSIONS,
  units: 'ships',
  verification: 'confirmed',
  structure: ['FCT_AlienShip.Destroyed'],
  note: 'Counts of the race\'s saved alien ship records: those not flagged destroyed (in service) and those flagged destroyed.',
})

registerRule({
  id: 'intelligence.tonsTracked',
  versions: INTELLIGENCE_VERSIONS,
  units: 't',
  verification: 'estimated',
  structure: ['FCT_AlienClass.TCS', 'FCT_AlienShip.AlienClassID, Destroyed'],
  note: 'The stored size of an observed class times 50 tons per hull-space unit, summed over tracked ships in service. A ship whose class has no saved size leaves the sum unavailable.',
  assumptions: ['one size unit of a class is 50 tons'],
})

registerRule({
  id: 'intelligence.coloniesObserved',
  versions: INTELLIGENCE_VERSIONS,
  units: 'colonies',
  verification: 'confirmed',
  structure: ['FCT_AlienPopulation.MaxIntelligence'],
  note: 'Counts of the race\'s alien colony records, and of those whose peak intelligence is above 100, where colony population becomes visible.',
})

registerRule({
  id: 'intelligence.populationLevel',
  versions: INTELLIGENCE_VERSIONS,
  units: 'levels',
  verification: 'confirmed',
  structure: ['FCT_AlienPopulation.MaxIntelligence, AlienPopulationIntelligencePoints'],
  note: 'The detail of a colony its peak intelligence has unlocked: above 100 points the population and installations, above 200 factories, mines, spaceport and cargo station, above 300 refineries, maintenance, refuelling and ordnance stations, above 500 research, ground training, naval HQ and sector command.',
})

registerRule({
  id: 'intelligence.gameYear',
  versions: INTELLIGENCE_VERSIONS,
  units: 'years',
  verification: 'confirmed',
  structure: ['FCT_Game.StartYear', 'FCT_Game.GameTime'],
  note: 'The game year of a time in seconds: the game\'s start year plus the seconds divided by 31,536,000 (the seconds in 365 days). It does not follow leap years, so it places points on a chart and is not a calendar date. Without the start year there is no year.',
})

registerRule({
  id: 'intelligence.contactDate',
  versions: INTELLIGENCE_VERSIONS,
  verification: 'estimated',
  structure: ['FCT_AlienRace.FirstDetected, CommEstablished', 'FCT_AlienShip.LastContactTime', 'FCT_Game.StartYear'],
  note: 'A time in game seconds formatted as a calendar date counted from the game\'s start year. The last ship contact is the latest contact time over the race\'s tracked ships. A race with no tracked ship has no last contact; a missing time or start year is unavailable.',
})

registerRule({
  id: 'intelligence.installations',
  versions: INTELLIGENCE_VERSIONS,
  units: 'installations',
  verification: 'confirmed',
  structure: ['FCT_AlienPopulation.MaxIntelligence, Installations'],
  note: 'The sum of the last installation counts observed at colonies of the selected alien race. Only colonies whose peak intelligence exceeds 100 points contribute.',
})

registerRule({
  id: 'intelligence.sensorReveal',
  versions: INTELLIGENCE_VERSIONS,
  verification: 'confirmed',
  structure: ['FCT_AlienRaceSensor.IntelligencePoints, Strength, Resolution, Range'],
  note: '[[ui:GPS]] is sensor strength times resolution. Before identification, a zero in the resolution field gives no usable signal figure. Range and resolution become visible above 100 intelligence points.',
})

registerRule({
  id: 'intelligence.groundReveal',
  versions: INTELLIGENCE_VERSIONS,
  verification: 'confirmed',
  structure: ['FCT_AlienGroundUnitClass.Hits, Penetrated, Destroyed, WeaponsKnown'],
  note: 'At 20 observations, hits reveal the unit type, penetrations reveal armour and kills reveal hit points. Weapon identification is recorded separately.',
})

registerRule({
  id: 'intelligence.treaties',
  versions: INTELLIGENCE_VERSIONS,
  verification: 'confirmed',
  structure: ['FCT_AlienRace.TradeTreaty, TechTreaty, GeoTreaty, GravTreaty'],
  note: 'The race records the trade, technology, geological and gravitational treaties it grants. Its records do not show which treaties the other side grants.',
})

registerRule({
  id: 'intelligence.translationProgress',
  versions: INTELLIGENCE_VERSIONS,
  verification: 'estimated',
  structure: ['FCT_AlienRace.CommModifier, CommStatus'],
  note: 'The stored progress of an attempt at communication: the sum of changes from attempts so far. An attempt adds its change to it and the total is added to the next roll, so a run of bad rolls pulls it down; a roll reaching 100 completes communication.',
})

registerRule({
  id: 'intelligence.observed',
  versions: INTELLIGENCE_VERSIONS,
  verification: 'confirmed',
  structure: ['FCT_AlienClass', 'FCT_AlienPopulation', 'FCT_AlienRaceSensor', 'FCT_AlienGroundUnitClass', 'FCT_AlienRace.AlienRaceIntelligencePoints, DamageCausedByAlienRace'],
  note: 'A figure stored in the save and shown as recorded: an observed class\'s speed, armour and shields, a colony\'s signatures and counts, a sensor\'s strength and range, a ground unit\'s counters, race intelligence points and damage received.',
})

const LINE_VERSIONS = ['3.3.x']

registerRule({
  id: 'intelligence.raceColour',
  versions: LINE_VERSIONS,
  verification: 'estimated',
  structure: ['FCT_AlienRace.AlienRaceColour'],
  note: 'The colour picked for an alien race in the Diplomacy window, saved as the colour\'s 32-bit ARGB number: alpha in the top byte, then red, green and blue, as a signed integer, so a solid colour is negative. A saved 0, or any colour with an alpha of 0, is no colour set; the game then writes the race\'s name in white on its 3D galactic map. A missing race colour record has no colour.',
})

registerRule({
  id: 'intelligence.hostileInterrupt',
  versions: LINE_VERSIONS,
  verification: 'estimated',
  structure: ['FCT_AlienRaceSystemStatus.NoHostileInterrupt'],
  note: 'Whether the event interrupt is silenced for a new hostile contact or a hostile contact update of one alien race in one system, from the setting the game stores for that pair. It only silences that interrupt: the event is still logged and nothing about the contact changes. A system with no stored setting is not silenced.',
})

registerRule({
  id: 'intelligence.classType',
  versions: LINE_VERSIONS,
  verification: 'confirmed',
  structure: ['FCT_AlienClass.TCS, EngineType, AlienClassType'],
  note: 'The branch Aurora\'s Intelligence window draws an observed class under: Light Naval when the observed size is above 0 and at most 20 hull spaces (1,000 tons, the limit included), otherwise Military for a military engine, Commercial for a commercial one and Unknown for any other engine or none seen. Because Aurora saves that type and only recomputes it when the Intelligence window is drawn, the page groups by the recomputed type and reads the saved type beside it: a class whose saved type differs is marked with it, never hidden.',
})

registerRule({
  id: 'intelligence.prisonerRating',
  versions: LINE_VERSIONS,
  units: 'rating',
  verification: 'estimated',
  structure: ['FCT_Prisoners.PrisonerRaceID, NumPrisoners, NumProcessed', 'FCT_Population.RaceID'],
  note: 'What the prisoners of an alien race held on the race\'s own colonies add to the contact rating of an attempt at communication with it: one for each full 200 processed, counted over all the race\'s groups of that race together, capped at 1 in all. They count only while the rating from contact is below 1. Aurora stops processing a group once 200 are done while there is no communication, though a final batch can pass 200.',
  assumptions: ['one rating for each full 200 prisoners processed, over the race\'s groups together'],
})

registerRule({
  id: 'intelligence.contactRating',
  versions: LINE_VERSIONS,
  units: 'rating',
  verification: 'estimated',
  structure: ['FCT_Ship.ShipID', 'FCT_ClassComponent.ComponentID, NumComponent', 'FCT_DamagedComponent.Number', 'FCT_Commander.CommandType, CommandID', 'FCT_CommanderBonuses.BonusID, BonusValue (Communications)'],
  note: 'The contact rating an attempt at communication runs at: 0 while the two races do not detect each other in a system in common, otherwise 0.5, or the Communications bonus of the best captain among the race\'s ships there with a working Diplomacy Module (a captain with no stored Communications row counts as 1, and a ship without a captain as 0.5). The game checks at each increment whether the two races detect each other and does not save the answer, so the page lists the rating for each case. Prisoners add to ratings below 1 only.',
  assumptions: ['a captain with no stored Communications row has the bonus 1'],
})

// The outcome rule: the game runs an attempt only for a race whose communication status is Attempting communication; the Diplomacy window starts one only from no communication, and communication that is impossible is final.
registerRule({
  id: 'intelligence.attemptOutcome',
  versions: LINE_VERSIONS,
  units: 'progress',
  verification: 'estimated',
  structure: ['FCT_AlienRace.CommModifier, CommStatus'],
  note: 'What one attempt at communication does. The game runs an attempt only for a race whose communication status is [[ui:Attempting communication]]; with any other status ([[ui:No communication]], [[ui:Communication impossible]], [[ui:Communication established]]) no attempt runs and none of what follows applies. A roll of a d100 plus the progress so far, plus the average translation trait of the two races, plus 20 for the same primary species and minus 50 against a special NPR, of 100 or more establishes communication. Below that the roll sets the change to the progress as a multiple of the contact rating: ten times above 90, five above 80, three above 70, twice above 50, once above 25, minus once above 0, minus twice above -25, minus three times above -50, and minus 500 at -50 or less. The change is worded significant (10 or more), moderate (5), minor (3), limited (2), minimal (1) or glacial (0) progress, then no progress with the team struggling (-1 or more), beginning to consider it impossible (-2) or advising it may prove impossible (-3). A change below -3 ends the attempts: communication is impossible, the progress falls by 500 and a race without a fixed relationship loses 100 diplomatic points. Each change is also added to the diplomatic points of a race that is not fixed, and communication adds 10. The page reads neither the translation traits nor the species adjustments: its table gives the outcome for each band of the final roll.',
})

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

// The number, or null when it is not one: a figure the save does not hold is not 0.
const numeric = (value) => (isNumber(value) ? value : null)

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`

// A stored figure of `rule` named `name`.
const storedResult = (rule, value, name) => ofRule({ rule, value, inputs: { present: [name] } })

// A result of `rule` over named numeric inputs ([[value, name], ...]), unavailable when any is missing.
const withInputs = (rule, pairs, compute) => {
  const present = pairs.filter(([value]) => isNumber(value)).map(([, name]) => name)
  const missing = pairs.filter(([value]) => !isNumber(value)).map(([, name]) => name)

  return missing.length ? unavailable({ rule, missing, present }) : ofRule({ rule, value: compute(), inputs: { present } })
}

// A figure of one alien race's record, or of the save, that shows as it is.
export const diplomaticPoints = (value) => storedResult('intelligence.diplomaticPoints', value, 'the diplomatic points')

export const observed = (value, name) => storedResult('intelligence.observed', value, name)

export const translationProgress = (value) => storedResult('intelligence.translationProgress', value, 'the translation progress')

// FCT_AlienClass.AlienClassType, as the game names the branches of its class tree.
export const CLASS_TYPES = { 0: 'Unknown', 1: 'Commercial', 2: 'Military', 3: 'Light Naval' }

// The branches in the order the game draws them.
export const CLASS_BRANCHES = ['Military', 'Commercial', 'Light Naval', 'Unknown']

// A class of this many hull spaces or fewer, and of any size seen, is Light Naval.
export const LIGHT_NAVAL_SIZE = 20
const MILITARY_ENGINE = 1
const COMMERCIAL_ENGINE = 2

// The branch of an observed class row (`FCT_AlienClass`: TCS, EngineType and the saved AlienClassType), as a result of 'intelligence.classType' whose value is { type, label, stored, storedLabel, differs }: the game's rule from the observed size and engine, and the saved type beside it.
export const classType = (row) => {
  const rule = 'intelligence.classType'
  const stored = row.AlienClassType
  const type = row.TCS > 0 && row.TCS <= LIGHT_NAVAL_SIZE ? 3 : row.EngineType === MILITARY_ENGINE ? 2 : row.EngineType === COMMERCIAL_ENGINE ? 1 : 0

  const value = { type, label: CLASS_TYPES[type], stored, storedLabel: CLASS_TYPES[stored] || `Type ${stored}`, differs: stored !== type }

  return ofRule({ rule, value, inputs: { present: ['the observed size', ...(row.TCS > 0 && row.TCS <= LIGHT_NAVAL_SIZE ? [] : ['the observed engine'])] }, assumptions: value.differs ? [`The saved type is ${value.storedLabel}, as of the last time the game drew its window; the observed size and engine place the class under ${value.label}`] : [] })
}

// The branch a class sits under in the tree: the label of a known type, else Unknown.
export const classBranch = (result) => result.value.label

// Prisoners processed for each rating of one, and the processing limit of a group while there is no communication.
export const PRISONER_STEP = 200

// The prisoners the race holds of each alien race, one row per race with the groups, the prisoners and the processed and the groups at the limit. A group belongs to the race that owns the colony holding it.
export const prisonersSql = (GameID, RaceID) => `select FCT_Prisoners.PrisonerRaceID as AlienRaceID, count(*) as Groups, sum(FCT_Prisoners.NumPrisoners) as Held, sum(FCT_Prisoners.NumProcessed) as Processed, sum(case when FCT_Prisoners.NumProcessed >= ${PRISONER_STEP} then 1 else 0 end) as AtLimit from FCT_Prisoners inner join FCT_Population on FCT_Population.PopulationID = FCT_Prisoners.PopulationID where FCT_Prisoners.GameID = ${GameID} and FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} group by FCT_Prisoners.PrisonerRaceID`

// The prisoners of one alien race (its row of `prisonersSql`, undefined when the race holds none: a real 0) and the rating they add, as a result of 'intelligence.prisonerRating' whose value is { groups, held, processed, atLimit, added, toNext }. `added` is 1 from 200 processed (the rating is held at 1), `toNext` the prisoners still to process for it.
export const prisonerRating = (row) => {
  const rule = 'intelligence.prisonerRating'

  if (!row) {
    return ofRule({ rule, value: { groups: 0, held: 0, processed: 0, atLimit: 0, added: 0, toNext: PRISONER_STEP }, inputs: { present: ['no prisoner groups'] } })
  }

  const added = Math.min(1, Math.floor(row.Processed / PRISONER_STEP))

  return ofRule({ rule, value: { groups: row.Groups, held: row.Held, processed: row.Processed, atLimit: row.AtLimit, added, toNext: added ? 0 : PRISONER_STEP - row.Processed }, inputs: { present: ['the processed prisoners'] } })
}

// The race's ships with a Diplomacy Module (component type 67), with the modules they have left after damage (`Working`), their captain and the captain's Communications bonus (bonus 22; null for a captain with no such row, and no captain at all is null in `CaptainID`).
const DIPLOMACY_MODULE = 67
const COMMUNICATIONS = 22
const DIPLOMACY_ROWS = `from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = FCT_ShipClass.ShipClassID and FCT_ShipDesignComponents.ComponentTypeID = ${DIPLOMACY_MODULE}`
const DIPLOMACY_DAMAGE = 'from FCT_DamagedComponent where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ComponentID = FCT_ClassComponent.ComponentID'

const CAPTAIN_ROWS = 'from FCT_Commander where FCT_Commander.GameID = FCT_Ship.GameID and FCT_Commander.RaceID = FCT_Ship.RaceID and FCT_Commander.CommandType = 1 and FCT_Commander.CommandID = FCT_Ship.ShipID and FCT_Commander.Deceased = 0 limit 1'

const COMMUNICATIONS_BONUS = `(select FCT_CommanderBonuses.BonusValue from FCT_CommanderBonuses where FCT_CommanderBonuses.BonusID = ${COMMUNICATIONS} and FCT_CommanderBonuses.CommanderID = (select FCT_Commander.CommanderID ${CAPTAIN_ROWS})) as Communications`

export const diplomacyShipsSql = (GameID, RaceID) => `select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_ShipClass.ClassName, FCT_Fleet.SystemID, FCT_RaceSysSurvey.Name as SystemName, coalesce((select sum(max(FCT_ClassComponent.NumComponent - coalesce((select FCT_DamagedComponent.Number ${DIPLOMACY_DAMAGE}), 0), 0) * FCT_ShipDesignComponents.ComponentValue) ${DIPLOMACY_ROWS}), 0) as Working, (select FCT_Commander.CommanderID ${CAPTAIN_ROWS}) as CaptainID, (select FCT_Commander.Name ${CAPTAIN_ROWS}) as CaptainName, ${COMMUNICATIONS_BONUS} from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Ship.RaceID and FCT_RaceSysSurvey.GameID = FCT_Ship.GameID where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and exists (select 1 ${DIPLOMACY_ROWS}) order by FCT_Ship.ShipName`

const roundRating = (value) => Math.round(value * 1e6) / 1e6

// The rating a contact brings (`base`) with what the prisoners add (`added`, 0 or 1): prisoners count only below 1, and the rating is held at 1 then.
const withPrisoners = (base, added) => (base < 1 ? Math.min(1, roundRating(base + added)) : base)

// Contact ratings by situation. A captain without a Communications row counts as 1; prisoners add to ratings below 1.
export const contactRatings = (ships, prisoners) => {
  const rule = 'intelligence.contactRating'
  const added = prisoners.value.added
  const working = ships.filter((ship) => ship.Working > 0)
  const crewed = working.filter((ship) => ship.CaptainID !== null && ship.CaptainID !== undefined)
  const bonusOf = (ship) => ship.Communications ?? 1
  const byBonus = (a, b) => bonusOf(b) - bonusOf(a) || a.ShipID - b.ShipID
  const rows = [
    { key: 'none', label: 'The two races detect nothing of each other in a system in common', base: 0 },
    { key: 'bare', label: 'They do, and no ship with a working Diplomacy Module is there', base: 0.5 },
    ...(working.length > crewed.length ? [{ key: 'uncrewed', label: 'A ship with a working Diplomacy Module is there and has no captain', base: 0.5 }] : []),
    ...crewed.sort(byBonus).map((ship) => ({ key: `ship:${ship.ShipID}`, label: `${ship.ShipName}, captain ${ship.CaptainName || `of commander ${ship.CaptainID}`}`, base: bonusOf(ship), ship })),
  ].map((row) => ({ ...row, rating: withPrisoners(row.base, added) }))

  return ofRule({ rule, value: { rows, working: working.length, crewed: crewed.length }, inputs: { present: ['the ships with a Diplomacy Module'] }, assumptions: crewed.some((ship) => ship.Communications === null) ? ['a captain with no stored Communications row has the bonus 1'] : [] })
}

// The roll that establishes communication, and the bands below it: a roll above `roll` sets the change to the progress to `factor` times the rating (the lowest band, at -50 or less, to -500).
export const ESTABLISHED_ROLL = 100
export const ATTEMPT_BANDS = [
  { roll: 90, factor: 10 },
  { roll: 80, factor: 5 },
  { roll: 70, factor: 3 },
  { roll: 50, factor: 2 },
  { roll: 25, factor: 1 },
  { roll: 0, factor: -1 },
  { roll: -25, factor: -2 },
  { roll: -50, factor: -3 },
]
const FAILING_CHANGE = -500

// The game's wording of a change to the progress, null for one that ends the attempts.
export const attemptWording = (change) => {
  const steps = [[10, 'significant progress'], [5, 'moderate progress'], [3, 'minor progress'], [2, 'limited progress'], [1, 'minimal progress'], [0, 'glacial progress'], [-1, 'no progress; the contact team is struggling to make a breakthrough'], [-2, 'no progress; the contact team has begun to consider that communication may prove impossible'], [-3, 'no progress; the contact team is advising that communication may prove impossible']]
  const step = steps.find(([least]) => roundRating(change) >= least)

  return step ? step[1] : null
}

// What one attempt at a rating does for a roll, as a result of 'intelligence.attemptOutcome' whose value is { established, impossible, change, wording }: `change` is the change to the progress (null for an attempt that establishes communication), `wording` the game's own, and `impossible` an attempt that ends them. Unavailable without a number for the roll or the rating.
export const attemptOutcome = (roll, rating) => {
  const rule = 'intelligence.attemptOutcome'

  if (!isNumber(roll) || !isNumber(rating)) {
    return unavailable({ rule, missing: [...(isNumber(roll) ? [] : ['the roll']), ...(isNumber(rating) ? [] : ['the contact rating'])] })
  } else if (roll >= ESTABLISHED_ROLL) {
    return ofRule({ rule, value: { established: true, impossible: false, change: null, wording: 'communication established' }, inputs: { present: ['the roll', 'the contact rating'] } })
  }

  const band = ATTEMPT_BANDS.find((entry) => roll > entry.roll)
  const change = band ? roundRating(band.factor * rating) : FAILING_CHANGE
  const wording = attemptWording(change)

  return ofRule({ rule, value: { established: false, impossible: wording === null, change, wording: wording || 'communication impossible' }, inputs: { present: ['the roll', 'the contact rating'] } })
}

// The outcome of each band of the roll at one rating, the best first, as [{ label, outcome }] (`outcome` a result of `attemptOutcome`): the roll that establishes communication, each band above and the roll at -50 or less.
export const attemptRows = (rating) => [
  { label: `${ESTABLISHED_ROLL} or more`, roll: ESTABLISHED_ROLL },
  ...ATTEMPT_BANDS.map((band, index) => ({ label: index ? `Above ${band.roll}, up to ${ATTEMPT_BANDS[index - 1].roll}` : `Above ${band.roll}, below ${ESTABLISHED_ROLL}`, roll: (index ? ATTEMPT_BANDS[index - 1].roll : ESTABLISHED_ROLL) - 0.5 })),
  { label: `${ATTEMPT_BANDS[ATTEMPT_BANDS.length - 1].roll} or less`, roll: ATTEMPT_BANDS[ATTEMPT_BANDS.length - 1].roll },
].map((entry) => ({ label: entry.label, outcome: attemptOutcome(entry.roll, rating) }))

// The game year of a time in seconds, as a result of 'intelligence.gameYear'.
export const gameYear = (startYear, seconds) => withInputs('intelligence.gameYear', [[startYear, START_YEAR], [seconds, 'the time']], () => startYear + seconds / SECONDS_PER_YEAR)

// A time in seconds as a result of 'intelligence.contactDate' (the value is the seconds; the page formats the date from the start year). `name` is the time's name in the missing list.
export const contactTime = (startYear, seconds, name = 'the contact time') => withInputs('intelligence.contactDate', [[startYear, START_YEAR], [seconds, name]], () => seconds)

// The colour stored for an alien race (`FCT_AlienRace.AlienRaceColour`, the 32-bit ARGB number the game saves) as a result of 'intelligence.raceColour' whose value is { set, hex, css }: `set` is false for no colour (a saved 0 or an alpha of 0), `hex` is '#rrggbb' and `css` a colour a style takes. Unavailable when the separate colour read has no row for this race.
export const raceColour = (stored) => {
  const rule = 'intelligence.raceColour'
  const name = 'the colour of the race'

  if (stored === undefined) {
    return unavailable({ rule, missing: [name] })
  }

  const argb = stored >>> 0
  const alpha = argb >>> 24

  if (alpha === 0) {
    return ofRule({ rule, value: { set: false, hex: null, css: null }, inputs: { present: [name] } })
  }

  const hex = `#${(argb & 0xffffff).toString(16).padStart(6, '0')}`
  const css = alpha === 255 ? hex : `rgba(${(argb >>> 16) & 255}, ${(argb >>> 8) & 255}, ${argb & 255}, ${Math.round((alpha / 255) * 1000) / 1000})`

  return ofRule({ rule, value: { set: true, hex, css }, inputs: { present: [name] } })
}

// A colour result in words: 'Not set' for no colour, its hex for a colour and a dash when the save holds none.
export const colourText = (result) => (!isAvailable(result) ? '—' : result.value.set ? result.value.hex : 'Not set')

const NO_SETTING = 'no setting is stored for the system, which the game reads as not silenced'

// The hostile contact setting of one alien race in each system it was seen in or has a stored setting for, as [{ SystemID, name, stored, silenced, result }] by name. `seen` are the race's systems ({ SystemID, Name }) and `stored` its rows of `raceOptionsSql(...).settings`. A system with no stored setting is not silenced, with that as an assumption of its result.
export const hostileSettings = ({ seen, stored }) => {
  const rule = 'intelligence.hostileInterrupt'
  const systems = new Map()

  seen.forEach((system) => systems.set(system.SystemID, { SystemID: system.SystemID, Name: system.Name, row: null }))
  stored.forEach((row) => systems.set(row.SystemID, { SystemID: row.SystemID, Name: row.Name || (systems.get(row.SystemID) || {}).Name, row }))

  return [...systems.values()].map(({ SystemID, Name, row }) => {
    const flag = row ? Boolean(row.NoHostileInterrupt) : false

    return {
      SystemID,
      name: Name || `System ${SystemID}`,
      stored: row !== null,
      silenced: flag,
      result: ofRule({ rule, value: flag, inputs: { present: [row ? 'the hostile contact setting' : 'no stored setting'] }, assumptions: row ? [] : [NO_SETTING] }),
    }
  }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

// What the hostile contact settings of one race say in all, as { text, result }: how many of its systems are silenced, with the result of 'intelligence.hostileInterrupt'.
export const hostileSummary = (settings) => {
  const rule = 'intelligence.hostileInterrupt'
  const silenced = settings.filter((setting) => setting.silenced === true).length

  const text = !settings.length ? 'No system seen' : silenced ? `Silenced in ${silenced} of ${plural(settings.length, 'system', 'systems')}` : 'Not silenced in any system'

  return { text, result: ofRule({ rule, value: silenced, inputs: { present: ['the hostile contact settings'] }, assumptions: settings.some((setting) => !setting.stored) ? [NO_SETTING] : [] }) }
}

// FCT_AlienRace.ContactStatus. `color` is a tone (see `toneColor` in appearance.js).
const CONTACT_STATUS = {
  0: { label: 'Hostile', color: 'error', icon: 'mdi-sword-cross' },
  1: { label: 'Neutral', color: 'inactive', icon: 'mdi-minus-circle-outline' },
  2: { label: 'Friendly', color: 'success', icon: 'mdi-handshake-outline' },
  3: { label: 'Allied', color: 'primary', icon: 'mdi-shield-star-outline' },
  4: { label: 'Civilian', color: 'inactive', icon: 'mdi-ferry' },
  5: { label: 'None', color: 'inactive', icon: 'mdi-help-circle-outline' },
  6: { label: 'Combat', color: 'error', icon: 'mdi-flash-alert-outline' },
}

export const contactStatus = (code) => CONTACT_STATUS[code] || { label: isNumber(code) ? `Status ${code}` : 'Unknown', color: 'inactive', icon: 'mdi-help-circle-outline' }

// FCT_AlienRace.CommStatus
const COMM_STATUS = {
  0: 'No communication',
  1: 'Attempting communication',
  2: 'Communication established',
  3: 'Communication impossible',
}

export const communicationLabel = (code) => COMM_STATUS[code] || (isNumber(code) ? `Status ${code}` : 'Unknown')

// The statuses the Intelligence page tells apart: the game runs attempts only for the one below, and the Diplomacy window starts them from none.
export const NO_COMMUNICATION = 0
export const ATTEMPTING_COMMUNICATION = 1
export const COMMUNICATION_IMPOSSIBLE = 3

// FCT_KnownSpecies.Status
export const SPECIES_STATUS = { 0: 'Discovered', 1: 'Autopsied', 2: 'Fully known' }

// FCT_AlienClass.EngineType
export const ENGINE_TYPES = { 0: 'Unknown', 1: 'Military', 2: 'Commercial', 3: 'FAC', 4: 'Survey', 5: 'Fighter' }

// FCT_AlienClass.AlienClassRole, labelled by the rule that sets it, since the role names themselves are uncertain: 1 for a launcher of size 4 or more, 2 for a smaller one, 3 for a beam whose power need is more than twice its recharge rate, 4 for any other beam.
export const CLASS_ROLES = { 0: 'Unknown', 1: 'Large missiles', 2: 'Small missiles', 3: 'Slow-recharge beams', 4: 'Fast-recharge beams', 5: 'Unknown', 6: 'Unknown' }

// Diplomatic points where treaties and statuses change (NPRs grant above a line and revoke below it).
export const DIPLOMACY_LINES = [
  { y: -100, label: 'Hostile below' },
  { y: 200, label: 'Trade treaty' },
  { y: 800, label: 'Geological treaty, Friendly' },
  { y: 2400, label: 'Gravitational treaty' },
  { y: 4000, label: 'Allied' },
  { y: 6000, label: 'Technology treaty' },
]

// The game's own wording for a relationship's points (the bands its intelligence reports use).
const standingLabel = (points) => (points < -100 ? 'At war' : points < 0 ? 'Negative' : points < 200 ? 'Neutral' : points < 800 ? 'Positive' : points < 4000 ? 'Friendly' : 'Allied')

// A race's standing from its diplomatic points, as a result of 'intelligence.standing'.
export const standing = (points) => ofRule({ rule: 'intelligence.standing', value: standingLabel(points), inputs: { present: ['the diplomatic points'] } })

// Race intelligence points buy one random discovery each time they pass this.
export const REWARD_COST = 100

const hiddenLevel = (level) => unlearnt({ rule: 'intelligence.populationLevel', hidden: `the ${level.label.toLowerCase()} of the colony`, reveal: `intelligence on the colony exceeds ${level.threshold} points`, present: ['the peak intelligence of the colony'] })

// What a colony's intelligence points reveal, above (not at) each threshold.
export const POPULATION_LEVELS = [
  { threshold: POPULATION_SIZE_THRESHOLD, label: 'Population and installations', fields: ['PopulationAmount', 'Installations'] },
  { threshold: 200, label: 'Factories, mines, spaceport and cargo station', fields: ['Factories', 'Mines', 'Spaceport', 'CargoStation'] },
  { threshold: 300, label: 'Refineries, maintenance, refuelling and ordnance stations', fields: ['Refineries', 'MaintenanceFacilities', 'RefuellingStation', 'OrdnanceTransfer'] },
  { threshold: 500, label: 'Research, ground training, naval HQ and sector command', fields: ['ResearchFacilities', 'GFTF', 'NavalHeadquarters', 'SectorCommand'] },
].map((level) => ({ ...level, hidden: hiddenLevel(level) }))

// A signatures-only contact has not reached even the first level.
export const populationLevel = (population) => {
  const count = POPULATION_LEVELS.filter((level) => population.MaxIntelligence > level.threshold).length

  return count ? storedResult('intelligence.populationLevel', count, 'the peak intelligence of the colony') : POPULATION_LEVELS[0].hidden
}

// The peak unlocks a last observation; present intelligence decides whether it is still current.
export const populationField = (population, field) => {
  const level = POPULATION_LEVELS.find((entry) => entry.fields.includes(field))
  const result = population.MaxIntelligence > level.threshold ? storedResult('intelligence.populationLevel', population[field], 'the last observation of the colony') : level.hidden

  return { result, current: population.AlienPopulationIntelligencePoints > level.threshold }
}

// The colonies counted, and those whose peak intelligence is above the population threshold, as results of 'intelligence.coloniesObserved'.
export const coloniesObserved = (populations) => ofRule({ rule: 'intelligence.coloniesObserved', value: populations.length, inputs: { present: ['the colony records'] } })

export const sizedColonies = (populations) => {
  const rule = 'intelligence.coloniesObserved'
  return ofRule({ rule, value: populations.filter((population) => population.MaxIntelligence > POPULATION_SIZE_THRESHOLD).length, inputs: { present: ['the peak intelligence of the colonies'] } })
}

export const sensorReveal = (sensor) => {
  const rule = 'intelligence.sensorReveal'

  const identified = sensor.IntelligencePoints > SENSOR_THRESHOLD
  const reveal = `intelligence on the sensor exceeds ${SENSOR_THRESHOLD} points`
  const range = identified ? storedResult(rule, sensor.Range, 'the observed range') : unlearnt({ rule, hidden: 'the sensor range and resolution', reveal })
  const gps = identified || sensor.Resolution > 0 ? storedResult(rule, sensor.Strength * sensor.Resolution, 'the combined signal') : unlearnt({ rule, hidden: 'the sensor signal', reveal: 'an observation supplies the resolution needed to calculate it' })

  return { range, gps }
}

export const groundReveal = (value, field) => {
  const rule = 'intelligence.groundReveal'

  if (field === 'WeaponsKnown') {
    return value ? storedResult(rule, value, 'the weapon identification') : unlearnt({ rule, hidden: 'the weapons of the unit class', reveal: 'the race identifies them in combat' })
  }

  const [detail, observations] = GROUND_DETAILS[field]

  return value >= GROUND_THRESHOLD ? storedResult(rule, value, observations) : unlearnt({ rule, hidden: detail, reveal: `the race records ${GROUND_THRESHOLD} ${observations}` })
}

const GROUND_DETAILS = {
  Hits: ['the unit type', 'hits'],
  Penetrated: ['the armour strength', 'armour penetrations'],
  Destroyed: ['the hit points', 'kills'],
}

// The time a destroyed ship was lost: its last damage time, else its last contact, else null. A time of 0 is the save's blank.
const lossTime = (ship) => [ship.GameTimeDamaged, ship.LastContactTime].find((time) => isNumber(time) && time > 0) ?? null

// Ships, tonnage and losses known over time, rebuilt from the save's own timestamps: a ship counts from its first detection, and a destroyed one is lost at its last damage time (or, without one, its last contact). `ships`: [{ FirstDetected, Destroyed, GameTimeDamaged, LastContactTime, Tons }], `Tons` null when the class has no saved size. A result of 'intelligence.fleetRebuild' whose value is [{ t, alive, tons, lost }], one point per change, ending at `now`, with `tons` null while a ship in service has no size. A destroyed ship without a loss time is left out.
export const rebuildFleet = (ships, now) => {
  const rule = 'intelligence.fleetRebuild'
  const events = []
  const counts = { unplaced: 0, unsized: 0 }

  ships.forEach((ship) => {
    const lostAt = ship.Destroyed ? lossTime(ship) : null

    if (ship.Destroyed && lostAt === null) {
      counts.unplaced += 1

      return
    }

    const sized = isNumber(ship.Tons) && ship.Tons > 0

    counts.unsized += sized ? 0 : 1
    events.push({ t: ship.FirstDetected, alive: 1, tons: sized ? ship.Tons : 0, unsized: sized ? 0 : 1, lost: 0 })

    if (lostAt !== null) {
      events.push({ t: lostAt, alive: -1, tons: sized ? -ship.Tons : 0, unsized: sized ? 0 : -1, lost: 1 })
    }
  })

  const missing = [
    counts.unplaced ? `the loss time of ${plural(counts.unplaced, 'tracked ship', 'tracked ships')}` : null,
    counts.unsized ? `the size of ${plural(counts.unsized, 'tracked ship', 'tracked ships')}` : null,
  ].filter(Boolean)

  if (!events.length && ships.length) {
    return unavailable({ rule, missing })
  }

  events.sort((a, b) => a.t - b.t)

  const series = []
  let state = { alive: 0, tons: 0, lost: 0, unsized: 0 }

  events.forEach((event) => {
    state = { alive: state.alive + event.alive, tons: state.tons + event.tons, lost: state.lost + event.lost, unsized: state.unsized + event.unsized }

    const point = { t: event.t, alive: state.alive, tons: state.unsized > 0 ? null : state.tons, lost: state.lost }

    if (series.length && series[series.length - 1].t === event.t) {
      series[series.length - 1] = point
    } else {
      series.push(point)
    }
  })

  if (series.length && isNumber(now) && now > series[series.length - 1].t) {
    series.push({ ...series[series.length - 1], t: now })
  }

  return ofRule({ rule, value: series, inputs: { present: ['the tracked ships'], missing } })
}

// Times where race intelligence fell between two recorded points, each one a discovery the points were spent on, as a result of 'intelligence.rewardAttempts' whose value is the times. Two points are compared only when both are recorded; unavailable when none is.
export const rewardAttempts = (snapshots) => {
  const rule = 'intelligence.rewardAttempts'
  const unknown = snapshots.filter((snapshot) => !isNumber(snapshot.intel)).length

  if (snapshots.length && unknown === snapshots.length) {
    return unavailable({ rule, missing: ['the recorded race intelligence'] })
  }

  const times = snapshots.filter((snapshot, index) => index > 0 && isNumber(snapshot.intel) && isNumber(snapshots[index - 1].intel) && snapshot.intel < snapshots[index - 1].intel).map((snapshot) => snapshot.t)

  return ofRule({ rule, value: times, inputs: { present: ['the recorded race intelligence'], missing: unknown ? [`${plural(unknown, 'recorded point', 'recorded points')} without race intelligence`] : [] } })
}

// A recorded figure over time as a result of `rule` (named `name` in the missing list): the value is [{ x: game year, y }] with `y` null where a point has none, which a chart draws as a gap, never 0. A point without a time is left out; unavailable when no point has the figure.
export const snapshotSeries = (snapshots, key, startYear, rule, name) => {
  const points = snapshots.map((snapshot) => ({ x: valueOrNull(gameYear(startYear, snapshot.t)), y: numeric(snapshot[key]) })).filter((point) => point.x !== null)
  const gaps = points.filter((point) => point.y === null).length

  if (gaps === points.length) {
    return unavailable({ rule, missing: [name] })
  }

  const verification = getRule(rule).verification

  return envelope({ value: points, status: gaps ? weakestStatus([verification, STATUS.ESTIMATED]) : verification, rule, inputs: { present: [name], missing: gaps ? [`${plural(gaps, 'recorded point', 'recorded points')} without ${name}`] : [] } })
}

const countShips = (row, key, name) => {
  const rule = 'intelligence.shipsTracked'

  return ofRule({ rule, value: row[key], inputs: { present: [name] } })
}

// The tracked ships of one alien race row from `alienRacesSql` that are in service, and that are destroyed, as results of 'intelligence.shipsTracked'.
export const aliveShips = (row) => countShips(row, 'KnownShips', 'the ships in service')

export const lostShips = (row) => countShips(row, 'DestroyedShips', 'the ships destroyed')

// The ships of each class in service, from the tracked ships ({ AlienClassID, Destroyed }), as results of 'intelligence.shipsTracked' by class ID: a class with no ship has a real 0.
export const aliveByClass = (ships, classes) => Object.fromEntries(classes.map((shipClass) => {
  const rule = 'intelligence.shipsTracked'
  const own = ships.filter((ship) => ship.AlienClassID === shipClass.AlienClassID)

  return [shipClass.AlienClassID, ofRule({ rule, value: own.filter((ship) => !ship.Destroyed).length, inputs: { present: ['the ships of the class'] } })]
}))

// The tons of the tracked ships in service of one alien race row from `alienRacesSql`, as a result of 'intelligence.tonsTracked': unavailable while a ship's destroyed flag or its class's size is not saved. No ship in service is a real 0.
export const trackedTons = (row) => {
  const rule = 'intelligence.tonsTracked'
  const alive = aliveShips(row)

  if (alive.value === 0) {
    return ofRule({ rule, value: 0, inputs: { present: ['the ships in service'] } })
  } else if (!isNumber(row.SizedShips) || !isNumber(row.KnownTons)) {
    return unavailable({ rule, missing: ['the sizes of the observed classes'], present: ['the ships in service'] })
  }

  const unsized = alive.value - row.SizedShips

  if (unsized > 0) {
    return unavailable({ rule, missing: [`the size of ${plural(unsized, 'tracked ship', 'tracked ships')}`], present: ['the ships in service'] })
  }

  return ofRule({ rule, value: row.KnownTons, inputs: { present: ['the ships in service', 'the class sizes'] } })
}

// The tons of an observed class from its size, as a result of 'intelligence.tonsTracked'.
export const classTons = (size) => withInputs('intelligence.tonsTracked', [[size > 0 ? size : null, 'the class size']], () => size * TONS_PER_SIZE)

// The time of an alien race's last ship contact (the latest contact time over its tracked ships), as a result of 'intelligence.contactDate' whose value is the seconds; null when the race has no tracked ship, which is an absence and not an unknown.
export const lastShipContact = (row, startYear) => {
  if (row.TrackedShips === 0) {
    return null
  }

  return contactTime(startYear, row.LastContact, 'the contact times of the tracked ships')
}

// A weapon belongs to one game and observed class. Only the Intelligence table resolves its type label. Scenarios read the observations themselves, without consulting designs.
const CLASS_FIELDS = 'FCT_AlienClass.AlienClassID, FCT_AlienClass.AlienRaceID, FCT_AlienClass.ClassName, nullif(FCT_AlienClass.TCS, 0) as TCS, FCT_AlienClass.MaxSpeed, FCT_AlienClass.EngineType, FCT_AlienClass.AlienClassRole, FCT_AlienClass.ArmourStrength, FCT_AlienClass.ShieldStrength, FCT_AlienClass.ShipCount, FCT_AlienClass.FirstDetected, FCT_AlienClass.DiplomaticShip, FCT_AlienClass.ObservedMissileDefence'
const WEAPON_JOIN = 'FCT_AlienClassWeapon.GameID = FCT_AlienClass.GameID and FCT_AlienClassWeapon.AlienClassID = FCT_AlienClass.AlienClassID'
// Combine designs of the same type without exposing their split. A missing amount makes that type's total unknown.
const WEAPON_TYPES = `select DIM_ComponentType.TypeDescription as WeaponType, case when count(*) = count(case when FCT_AlienClassWeapon.Amount > 0 then 1 end) then sum(FCT_AlienClassWeapon.Amount) end as Quantity from FCT_AlienClassWeapon left join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_AlienClassWeapon.WeaponID and FCT_ShipDesignComponents.GameID in (0, FCT_AlienClassWeapon.GameID) left join DIM_ComponentType on DIM_ComponentType.ComponentTypeID = FCT_ShipDesignComponents.ComponentTypeID where ${WEAPON_JOIN} group by DIM_ComponentType.TypeDescription`
const WEAPON_LABELS = `(select group_concat(coalesce(WeaponType, 'Unknown') || ' ×' || coalesce(Quantity, '?'), ', ') from (${WEAPON_TYPES})) as Weapons`
const WEAPON_FIELDS = 'FCT_AlienClassWeapon.AlienClassID as WeaponClassID, FCT_AlienClassWeapon.WeaponID, FCT_AlienClassWeapon.Amount, FCT_AlienClassWeapon.Range, FCT_AlienClassWeapon.ROF, FCT_AlienClassWeapon.LastFired'

export const loadObservedClasses = async (database, { GameID, RaceID }, { labels = false } = {}) => {
  if (!Number.isInteger(GameID) || !Number.isInteger(RaceID)) {
    throw new TypeError('An observed class needs a game and viewing race')
  }

  const join = labels ? '' : ` left join FCT_AlienClassWeapon on ${WEAPON_JOIN}`
  const details = labels ? `FCT_AlienClass.AlienClassType, ${WEAPON_LABELS}` : WEAPON_FIELDS
  const [rows] = await database.query(`select ${CLASS_FIELDS}, ${details} from FCT_AlienClass${join} where FCT_AlienClass.GameID = ${GameID} and FCT_AlienClass.ViewRaceID = ${RaceID} order by FCT_AlienClass.FirstDetected, FCT_AlienClass.AlienClassID`)

  if (labels) {
    return rows
  }

  const classes = []
  let current

  for (const { WeaponClassID, WeaponID, Amount, Range, ROF, LastFired, ...row } of rows) {
    if (!current || current.AlienClassID !== row.AlienClassID) {
      current = row
      current.weapons = []
      classes.push(current)
    }

    if (WeaponClassID !== null) {
      current.weapons.push({ WeaponID, Amount, Range, ROF, LastFired })
    }
  }

  return classes
}

// Only the viewing race's records, including the treaties it grants. Snapshots cannot represent a lower bound, so population is recorded only when every colony has a known size.
const SHIPS_OF_RACE = 'FCT_AlienShip.GameID = FCT_AlienRace.GameID and FCT_AlienShip.ViewRaceID = FCT_AlienRace.ViewRaceID and FCT_AlienShip.AlienRaceID = FCT_AlienRace.AlienRaceID'

// A class without a measured size contributes neither a tonnage nor a sized ship to a fleet total.
const SHIP_CLASS_JOIN = 'left join FCT_AlienClass on FCT_AlienClass.AlienClassID = FCT_AlienShip.AlienClassID and FCT_AlienClass.GameID = FCT_AlienShip.GameID and FCT_AlienClass.ViewRaceID = FCT_AlienShip.ViewRaceID and FCT_AlienClass.TCS > 0'

export const alienShipsSql = (GameID, RaceID) => `select FCT_AlienShip.AlienRaceID, FCT_AlienShip.AlienClassID, FCT_AlienShip.FirstDetected, FCT_AlienShip.Destroyed, FCT_AlienShip.GameTimeDamaged, FCT_AlienShip.LastContactTime, FCT_AlienClass.TCS * ${TONS_PER_SIZE} as Tons from FCT_AlienShip ${SHIP_CLASS_JOIN} where FCT_AlienShip.GameID = ${GameID} and FCT_AlienShip.ViewRaceID = ${RaceID}`

export const alienRacesSql = (GameID, RaceID) => `select FCT_AlienRace.AlienRaceID, FCT_AlienRace.AlienRaceName, FCT_AlienRace.Abbrev, FCT_AlienRace.ContactStatus, FCT_AlienRace.CommStatus, FCT_AlienRace.CommModifier, FCT_AlienRace.CommEstablished, FCT_AlienRace.DiplomaticPoints, FCT_AlienRace.AlienRaceIntelligencePoints, FCT_AlienRace.DamageCausedByAlienRace, FCT_AlienRace.FirstDetected, FCT_AlienRace.FixedRelationship, FCT_AlienRace.TradeTreaty, FCT_AlienRace.TechTreaty, FCT_AlienRace.GeoTreaty, FCT_AlienRace.GravTreaty, FCT_Game.GameTime as Now, (select count(*) from FCT_AlienClass where FCT_AlienClass.GameID = FCT_AlienRace.GameID and FCT_AlienClass.ViewRaceID = FCT_AlienRace.ViewRaceID and FCT_AlienClass.AlienRaceID = FCT_AlienRace.AlienRaceID) as KnownClasses, (select count(*) from FCT_AlienShip where ${SHIPS_OF_RACE}) as TrackedShips, (select count(*) from FCT_AlienShip where ${SHIPS_OF_RACE} and FCT_AlienShip.Destroyed = 0) as KnownShips, (select sum(FCT_AlienClass.TCS) * ${TONS_PER_SIZE} from FCT_AlienShip ${SHIP_CLASS_JOIN} where ${SHIPS_OF_RACE} and FCT_AlienShip.Destroyed = 0) as KnownTons, (select count(FCT_AlienClass.TCS) from FCT_AlienShip ${SHIP_CLASS_JOIN} where ${SHIPS_OF_RACE} and FCT_AlienShip.Destroyed = 0) as SizedShips, (select count(*) from FCT_AlienShip where ${SHIPS_OF_RACE} and FCT_AlienShip.Destroyed = 1) as DestroyedShips, (select max(FCT_AlienShip.LastContactTime) from FCT_AlienShip where ${SHIPS_OF_RACE}) as LastContact, (select count(*) from FCT_AlienPopulation where FCT_AlienPopulation.GameID = FCT_AlienRace.GameID and FCT_AlienPopulation.ViewingRaceID = FCT_AlienRace.ViewRaceID and FCT_AlienPopulation.AlienRaceID = FCT_AlienRace.AlienRaceID) as KnownPopulations, (select sum(FCT_AlienPopulation.PopulationAmount) from FCT_AlienPopulation where FCT_AlienPopulation.GameID = FCT_AlienRace.GameID and FCT_AlienPopulation.ViewingRaceID = FCT_AlienRace.ViewRaceID and FCT_AlienPopulation.AlienRaceID = FCT_AlienRace.AlienRaceID having min(FCT_AlienPopulation.MaxIntelligence) > ${POPULATION_SIZE_THRESHOLD}) as KnownPopulation, (select count(*) from FCT_AlienSystem where FCT_AlienSystem.GameID = FCT_AlienRace.GameID and FCT_AlienSystem.DetectRaceID = FCT_AlienRace.ViewRaceID and FCT_AlienSystem.AlienRaceID = FCT_AlienRace.AlienRaceID) as KnownSystems, (select count(*) from FCT_AlienGroundUnitClass where FCT_AlienGroundUnitClass.GameID = FCT_AlienRace.GameID and FCT_AlienGroundUnitClass.ViewRaceID = FCT_AlienRace.ViewRaceID and FCT_AlienGroundUnitClass.AlienRaceID = FCT_AlienRace.AlienRaceID) as GroundClasses, (select count(*) from FCT_AlienRaceSensor where FCT_AlienRaceSensor.GameID = FCT_AlienRace.GameID and FCT_AlienRaceSensor.ViewingRaceID = FCT_AlienRace.ViewRaceID and FCT_AlienRaceSensor.AlienRaceID = FCT_AlienRace.AlienRaceID) as KnownSensors from FCT_AlienRace inner join FCT_Game on FCT_Game.GameID = FCT_AlienRace.GameID where FCT_AlienRace.GameID = ${GameID} and FCT_AlienRace.ViewRaceID = ${RaceID} order by FCT_AlienRace.FirstDetected`

// What the page adds to the races: the colour each alien race was given in the Diplomacy window (`colours`, one row per alien race the viewing race knows) and the hostile contact settings the game stores for the systems of the viewing race (`settings`, with the viewing race's name for each system). They are read apart from `alienRacesSql`, which the recorder takes its snapshots with.
export const raceOptionsSql = (GameID, RaceID) => ({
  colours: `select FCT_AlienRace.AlienRaceID, FCT_AlienRace.AlienRaceColour from FCT_AlienRace where FCT_AlienRace.GameID = ${GameID} and FCT_AlienRace.ViewRaceID = ${RaceID}`,
  settings: `select FCT_AlienRaceSystemStatus.AlienRaceID, FCT_AlienRaceSystemStatus.SystemID, FCT_AlienRaceSystemStatus.NoHostileInterrupt, FCT_RaceSysSurvey.Name from FCT_AlienRaceSystemStatus left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.GameID = FCT_AlienRaceSystemStatus.GameID and FCT_RaceSysSurvey.RaceID = FCT_AlienRaceSystemStatus.ViewingRaceID and FCT_RaceSysSurvey.SystemID = FCT_AlienRaceSystemStatus.SystemID where FCT_AlienRaceSystemStatus.GameID = ${GameID} and FCT_AlienRaceSystemStatus.ViewingRaceID = ${RaceID}`,
})

const TREATY_FLAGS = ['TradeTreaty', 'TechTreaty', 'GeoTreaty', 'GravTreaty']

// Bitmask for compact snapshots: trade 1, technology 2, geological 4, gravitational 8.
export const treatiesGranted = (row) => storedResult('intelligence.treaties', TREATY_FLAGS.reduce((mask, flag, index) => mask + (row[flag] ? 2 ** index : 0), 0), 'the treaties the race grants')

export const treatiesReceived = unlearnt({ rule: 'intelligence.treaties', hidden: 'the treaties the alien race grants', reveal: 'the granting race is selected and its own records are shown' })

const round = (value, decimals = 0) => (isNumber(value) ? Math.round(value * 10 ** decimals) / 10 ** decimals : null)

// The recorded part of one alien race row: what changes over time. A figure the save does not hold is null, never 0.
export const intelSnapshot = (row) => ({
  t: row.Now,
  contact: numeric(row.ContactStatus),
  comm: numeric(row.CommStatus),
  translation: round(row.CommModifier, 1),
  points: round(row.DiplomaticPoints, 1),
  intel: round(row.AlienRaceIntelligencePoints, 1),
  granted: valueOrNull(treatiesGranted(row)),
  received: null,
  ships: valueOrNull(aliveShips(row)),
  tons: round(valueOrNull(trackedTons(row))),
  lost: valueOrNull(lostShips(row)),
  classes: numeric(row.KnownClasses),
  populations: numeric(row.KnownPopulations),
  population: round(row.KnownPopulation, 2),
  systems: numeric(row.KnownSystems),
  ground: numeric(row.GroundClasses),
  sensors: numeric(row.KnownSensors),
})

// Whether two snapshots differ in anything but their time.
export const intelChanged = (previous, next) => Object.keys(next).some((key) => key !== 't' && previous[key] !== next[key])

// Treaty names from a mask.
export const treatyNames = (mask) => [[1, 'Trade'], [2, 'Technology'], [4, 'Geological'], [8, 'Gravitational']].filter(([bit]) => mask & bit).map(([, name]) => name)

// One recorded entry per alien race the viewing race knows: [{ AlienRaceID, name, snapshot }].
export const takeIntel = async (database, { GameID, RaceID }, options = {}) => {
  const [rows] = await database.query(alienRacesSql(GameID, RaceID), options)

  return rows.map((row) => ({ AlienRaceID: row.AlienRaceID, name: row.AlienRaceName, snapshot: intelSnapshot(row) }))
}
