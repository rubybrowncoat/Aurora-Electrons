// Whether a track of FCT_Contacts is one the race holds now, as an SQL condition over the track joined to its FCT_Game: the game brings every track it still detects up to the game time at each sensor pass and treats a track of any other time as lost, which it keeps, with the time it was last detected, for up to a year. Null while either time is not stored. A contact has a track for each way it is detected, and is held while one of them is.
export const HELD_CONTACT = 'FCT_Contacts.LastUpdate = FCT_Game.GameTime'

// A track without an attributed race stores 0. A nonzero reference to a race that no longer exists is not an identification the observer can learn.
export const DANGLING_CONTACT_RACE = 'FCT_AlienRace.AlienRaceID is null and FCT_Contacts.ContactRaceID <> 0 and not exists (select 1 from FCT_Race where FCT_Race.GameID = FCT_Contacts.GameID and FCT_Race.RaceID = FCT_Contacts.ContactRaceID)'
