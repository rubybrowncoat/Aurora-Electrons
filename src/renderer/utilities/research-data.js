// The race's No Research Projects setting (`FCT_Race.NoResearchProjects`): a race the game never lets start a research project, which develops components, missiles and ground unit classes by Engineering, Ordnance and Ground Unit Projects instead (the game hides and refuses the project buttons of such a race, leaves out its idle research facilities event and keeps the research installations out of its construction choices). The switch is read by the game options reader (utilities/game-options.js), so a save without the column, without the race's row or with a value that is no flag gives `read: false` and `value: null` (the setting is not known), never `false`.

import { NO_RESEARCH, loadGameOption } from './game-options'

// What the pages say of a race that starts no research projects: the game hides and refuses the project buttons of such a race and labs added to a project by hand, leaves its idle research facilities out of its events, and the race develops components, missiles and ground unit classes with Engineering, Ordnance and Ground Unit Projects on the Industry tab of Production, each for twice the development cost.
export const NO_RESEARCH_WORDS = 'Research is off for the race by its No Research Projects setting: the game starts no research project for it and adds no lab to one by hand, so its idle labs are not warned about. It develops components, missiles and ground unit classes by Engineering, Ordnance and Ground Unit Projects on the Industry tab of Production, each for twice the development cost.'

export const NO_RESEARCH_UNREAD = Object.freeze({ read: false, value: null })

// `{ read, value }`: `value` is true when the race starts no research projects, false when it does, null when the save does not say; `read` is whether it says.
export const loadNoResearchProjects = async (database, { GameID, RaceID }) => {
  if (!database || !GameID || !RaceID) {
    return NO_RESEARCH_UNREAD
  }

  const value = await loadGameOption(database, { GameID, RaceID }, NO_RESEARCH)

  return value === null ? NO_RESEARCH_UNREAD : { read: true, value }
}
