import { loadJumpLinks } from './jump-graph'
import { navalAdminRadius, navalAdminRequiredRanks, systemsWithinJumps, wholeCapacity } from './minerals'
import { capacityTerms } from './mining-data'

// An assigned commander whose rank cannot be evaluated (no rank, no rank row or no priority) leaves what the command's required rank and its eligibility depend on unknown: the command, and every command above it, whose required rank counts it.
const RANK_UNEVALUABLE = 'the rank of a naval admin commander in this command or below it is not in the save'
// Why a command's bonus cannot be applied down its chain when the save lacks the officers' ranks.
const RANKS_UNKNOWN = 'the ranks of the naval admin commanders are not in the save'
// Why a command's bonus cannot be applied when its commander has the bonus row and the row, or the command type's share, holds no value.
const BONUS_UNKNOWN = 'the value of a naval admin commander\'s bonus, or the share of its command type'
const NO_BLOCKED = new Set()
// Why a command's reach is not known: an amount of its population's naval headquarters installations is not in the save, so its level, and the radius it sets, are not either.
const LEVEL_UNKNOWN = 'the naval headquarters level of the command\'s population (an installation amount or value is not in the save)'

// The headquarters level of a population from its terms (mining-data.js `capacityTerms`): the category summed in decimal and cut to a whole level, 0 without a headquarters, null while an amount or value is not in the save.
export const headquartersLevel = (terms) => {
  if (terms === null) {
    return 0
  }

  const level = wholeCapacity(null, terms)

  return Number.isFinite(level) ? level : null
}

// The command-type share the game scales each commander bonus by where a naval admin command passes it down: the chain multiplier is 1 + (the commander's bonus - 1) x the share of the command type, times the multiplier of the parent command. The keys are the commander bonus rows the commander's value is read from, the values the `DIM_NavalAdminCommandType` columns the game pairs them with: Survey 2 with Survey, Mining 6, Production 5 and Terraforming 9 with Industrial, Logistics 24 with Logistics, Reaction 13 with Reaction, Engineering 28 with Engineering, Tactical 21 and Light Tactical 39 both with Tactical, and Crew Training 1 with Crew Training (the Fleet Training bonus 37 takes the commander's Crew Training value, row 1, under the Fleet Training share).
export const NAVAL_ADMIN_SHARES = Object.freeze({ 1: Object.freeze(['CrewTraining', 'FleetTraining']), 2: Object.freeze(['Survey']), 5: Object.freeze(['Industrial']), 6: Object.freeze(['Industrial']), 9: Object.freeze(['Industrial']), 13: Object.freeze(['Reaction']), 21: Object.freeze(['Tactical']), 24: Object.freeze(['Logistics']), 28: Object.freeze(['Engineering']), 39: Object.freeze(['Tactical']) })

// The tables and columns `loadNavalAdmins` reads, { [table]: [column] }, for a loader that must know before it runs whether the save has them. `share` is the command-type column it takes. The ranks' own are in `NAVAL_ADMIN_RANK_READS` and count only with `ranks`. A loader that finds one missing leaves the commands unknown instead of letting the query fail.
export const navalAdminReads = (share) => ({
  FCT_NavalAdminCommand: ['NavalAdminCommandID', 'ParentAdminCommandID', 'ShipID', 'MinimumRankPriority', 'PopulationID', 'AdminCommandTypeID', 'GameID', 'RaceID'],
  FCT_Population: ['PopulationID', 'SystemID'],
  FCT_PopulationInstallations: ['PopID', 'Amount', 'PlanetaryInstallationID', 'GameID'],
  DIM_PlanetaryInstallation: ['PlanetaryInstallationID', 'NavalHeadquartersValue'],
  FCT_Ship: ['ShipID', 'FleetID', 'GameID', 'RaceID'],
  FCT_Fleet: ['FleetID', 'SystemID', 'GameID', 'RaceID'],
  DIM_NavalAdminCommandType: ['CommandTypeID', 'Radius', share],
  FCT_Commander: ['CommanderID', 'CommandID', 'CommandType', 'RaceID'],
  FCT_CommanderBonuses: ['CommanderID', 'BonusID', 'BonusValue'],
  FCT_JumpPoint: ['SystemID', 'WarpPointID', 'WPLink', 'GameID'],
  FCT_RaceJumpPointSurvey: ['WarpPointID', 'RaceID', 'Charted', 'Explored'],
  FCT_RaceSysSurvey: ['SystemID', 'RaceID', 'GameID'],
})

// What the officers' ranks add to `navalAdminReads`: without them `loadNavalAdmins` runs with `ranks: false` and every command's chain is unknown.
export const NAVAL_ADMIN_RANK_READS = Object.freeze({
  FCT_Commander: Object.freeze(['RankID']),
  FCT_Ranks: Object.freeze(['RankID', 'Priority', 'RaceID', 'RankType']),
  FCT_Fleet: Object.freeze(['ParentCommandID']),
})

// Why every command's chain is unknown when the race has no naval rank: the rank a command requires is counted on the race's naval ladder, so the save does not settle it.
const LADDER_UNKNOWN = 'the race has no naval ranks, so the rank its commands require is not known'

// The race's naval admin commands with one commander bonus, ready for `navalAdminChainBonus`: { [NavalAdminCommandID]: { SystemID, ParentCommandID, BonusValue, Share, Eligible, Systems } }. `bonusId`: the `FCT_CommanderBonuses.BonusID` (6 Mining, 2 Survey, 39 Light Tactical); `share`: the command-type column that scales it, the one `NAVAL_ADMIN_SHARES` pairs with the bonus ('Industrial', 'Survey', 'Tactical'); any other pair throws. An empty map when no command carries the bonus. Radius, required rank and flag bridges: docs/DATABASE.md § Commander bonus rules.
export const loadNavalAdmins = async (database, { GameID, RaceID, bonusId, share, ranks = true, blocked = NO_BLOCKED }) => {
  if (!(NAVAL_ADMIN_SHARES[Number(bonusId)] || []).includes(share)) {
    throw new Error(`Commander bonus ${bonusId} is not scaled by the naval admin share ${share}`)
  }

  // The headquarters level is the population's naval headquarters category summed as the game sums it, in decimal, then cut to a whole level before the radius is taken from it.
  const admins = await database.query(`select FCT_NavalAdminCommand.NavalAdminCommandID, FCT_NavalAdminCommand.ParentAdminCommandID as ParentCommandID, FCT_NavalAdminCommand.ShipID, FCT_NavalAdminCommand.MinimumRankPriority, case when FCT_NavalAdminCommand.ShipID > 0 then VIR_Flagship.SystemID else FCT_Population.SystemID end as SystemID, VIR_Headquarters.Terms as HeadquartersTerms, ${ranks ? 'FCT_Ranks.Priority' : 'null'} as RankPriority, FCT_CommanderBonuses.BonusValue, FCT_CommanderBonuses.CommanderID is not null as BonusRow, FCT_Commander.CommanderID is not null as Assigned, DIM_NavalAdminCommandType.Radius, DIM_NavalAdminCommandType.${share} as Share from FCT_NavalAdminCommand left join FCT_Population on FCT_Population.PopulationID = FCT_NavalAdminCommand.PopulationID left join (select FCT_PopulationInstallations.PopID, ${capacityTerms('DIM_PlanetaryInstallation.NavalHeadquartersValue')} as Terms from FCT_PopulationInstallations inner join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = ${GameID} and DIM_PlanetaryInstallation.NavalHeadquartersValue > 0 group by FCT_PopulationInstallations.PopID) as VIR_Headquarters on VIR_Headquarters.PopID = FCT_NavalAdminCommand.PopulationID left join (select FCT_Ship.ShipID, FCT_Fleet.SystemID from FCT_Ship inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID}) as VIR_Flagship on VIR_Flagship.ShipID = FCT_NavalAdminCommand.ShipID left join DIM_NavalAdminCommandType on DIM_NavalAdminCommandType.CommandTypeID = FCT_NavalAdminCommand.AdminCommandTypeID left join FCT_Commander on FCT_Commander.CommandID = FCT_NavalAdminCommand.NavalAdminCommandID and FCT_Commander.CommandType = 12 and FCT_Commander.RaceID = FCT_NavalAdminCommand.RaceID left join FCT_CommanderBonuses on FCT_CommanderBonuses.CommanderID = FCT_Commander.CommanderID and FCT_CommanderBonuses.BonusID = ${Number(bonusId)}${ranks ? ' left join FCT_Ranks on FCT_Ranks.RankID = FCT_Commander.RankID' : ''} where FCT_NavalAdminCommand.GameID = ${GameID} and FCT_NavalAdminCommand.RaceID = ${RaceID}`).then(([items]) => items.map(({ HeadquartersTerms, ...admin }) => ({ ...admin, HeadquartersLevel: headquartersLevel(HeadquartersTerms) })))

  const withheld = blocked.has(Number(bonusId)) ? `commander bonus ${bonusId} (its lookup row in the save does not read as expected)` : null

  if (!withheld && !admins.some((admin) => (admin.BonusValue && admin.Share) || admin.BonusRow)) {
    return {}
  }

  // The captains by the command of their fleet, a fleet whose command is none of the race's included: the game attaches such a fleet to the root before it prepares the commands, so its captains count at the root (below).
  const fleetCaptains = !ranks ? [] : await database.query(`select FCT_Fleet.ParentCommandID as NavalAdminCommandID, min(FCT_Ranks.Priority) as RankPriority, sum(FCT_Ranks.Priority is null) as Unranked from FCT_Fleet inner join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID inner join FCT_Commander on FCT_Commander.CommandID = FCT_Ship.ShipID and FCT_Commander.CommandType = 1 and FCT_Commander.RaceID = FCT_Ship.RaceID left join FCT_Ranks on FCT_Ranks.RankID = FCT_Commander.RankID where FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID} group by FCT_Fleet.ParentCommandID`).then(([items]) => items)
  const links = await loadJumpLinks(database, { GameID, RaceID })
  const graph = {}

  links.forEach((link) => {
    ;(graph[link.SystemID] = graph[link.SystemID] || new Set()).add(link.DestinationID)
    ;(graph[link.DestinationID] = graph[link.DestinationID] || new Set()).add(link.SystemID)
  })

  const byId = Object.fromEntries(admins.map((admin) => [admin.NavalAdminCommandID, admin]))

  // A command whose parent is itself or none of the race's commands stands at the top, as in the naval command review: its parent is read as none (0).
  admins.forEach((admin) => {
    if (admin.ParentCommandID === admin.NavalAdminCommandID || !byId[admin.ParentCommandID]) {
      admin.ParentCommandID = 0
    }
  })

  // The root: the first command (by id) with no parent, the one `fleetCommandChain` takes.
  const rootId = admins.map((admin) => admin.NavalAdminCommandID).filter((id) => !byId[id].ParentCommandID).sort((a, b) => a - b)[0]
  const folded = {}

  fleetCaptains.forEach((row) => {
    const id = byId[row.NavalAdminCommandID] ? row.NavalAdminCommandID : rootId

    if (id === undefined) {
      return
    }

    const known = folded[id] || { NavalAdminCommandID: id, RankPriority: null, Unranked: 0 }
    const ranked = [known.RankPriority, row.RankPriority].filter(Number.isFinite)

    folded[id] = { NavalAdminCommandID: id, RankPriority: ranked.length ? Math.min(...ranked) : null, Unranked: known.Unranked + (row.Unranked || 0) }
  })

  const captains = Object.values(folded)
  const ladder = !ranks ? [] : await database.query(`select FCT_Ranks.Priority from FCT_Ranks where FCT_Ranks.RaceID = ${RaceID} and FCT_Ranks.RankType = 0 and FCT_Ranks.Priority is not null`).then(([items]) => items.map((item) => item.Priority))
  const required = ranks ? navalAdminRequiredRanks(byId, Object.fromEntries(captains.map((captain) => [captain.NavalAdminCommandID, captain.RankPriority])), ladder) : {}

  // The commands whose eligibility rests on a rank that cannot be evaluated: those whose own commander's rank cannot, those with a ship commander in a directly attached fleet whose rank cannot, and each one above them (a required rank counts the ranks below it). A vacant command is never eligible, so it is not unknown.
  const reached = new Set()
  const seeds = ranks ? [...admins.filter((admin) => admin.Assigned && !Number.isFinite(admin.RankPriority)), ...captains.filter((captain) => captain.Unranked > 0).map((captain) => byId[captain.NavalAdminCommandID]).filter(Boolean)] : []

  seeds.forEach((seed) => {
    for (let current = seed; current && !reached.has(current.NavalAdminCommandID); current = byId[current.ParentCommandID]) {
      reached.add(current.NavalAdminCommandID)
    }
  })

  const unranked = new Set([...reached].filter((id) => byId[id].Assigned))

  return Object.fromEntries(admins.map((admin) => {
    // A command on a population whose headquarters level is not known may reach any system linked to its own, so its range is every one of them and the command is unknown wherever it may reach.
    const levelUnknown = !admin.ShipID && admin.HeadquartersLevel === null
    const radius = levelUnknown ? Object.keys(graph).length : navalAdminRadius(admin)
    const unevaluable = unranked.has(admin.NavalAdminCommandID)

    return [admin.NavalAdminCommandID, {
      ...admin,
      Eligible: ranks && ladder.length ? admin.RankPriority != null && admin.RankPriority <= required[admin.NavalAdminCommandID] : null,
      Unknown: withheld || (!ranks ? RANKS_UNKNOWN : ladder.length ? null : LADDER_UNKNOWN),
      BonusUnknown: admin.BonusRow && !(Number.isFinite(admin.BonusValue) && Number.isFinite(admin.Share)) ? BONUS_UNKNOWN : null,
      Systems: admin.SystemID == null ? new Set() : systemsWithinJumps(graph, admin.SystemID, radius),
      ...(unevaluable ? { Eligible: null, Unknown: withheld || RANK_UNEVALUABLE } : {}),
      ...(levelUnknown && !withheld && ranks && !unevaluable ? { Unknown: LEVEL_UNKNOWN } : {}),
    }]
  }))
}
