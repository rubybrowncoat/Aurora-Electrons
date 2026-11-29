/*
  The xenoarchaeology rating of a race's colonies as the game rates them, worked from SQL and the command rules written out here, never from the app's modules: the oracle of scripts/check-xenoarchaeology.js and scripts/check-ruin-forecast.js.

  Each formation at a colony with equipment of a xenoarchaeology rating gives its units times the summed rating of its class's four slots, times its commander's multiplier: the Xenoarchaeology bonus (16), counting in full only when the formation and those beneath it are no larger than the largest headquarters capacity among its elements, times 1 + a quarter of each superior's bonus above 1 at the same colony, while that superior is within its own capacity.
*/
const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))

// A map from a colony's PopulationID to its rating, for the race `race` of game `game` on the open database `raw`.
const xenoRatings = async (raw, game, race) => {
  const formations = await all(raw, `select f.FormationID as id, f.ParentFormationID as parent, f.PopulationID as pop, m.CommanderID as commander, (select b.BonusValue from FCT_CommanderBonuses b where b.CommanderID = m.CommanderID and b.BonusID = 16) as bonus,
    (select coalesce(sum(e.Units * c.Size), 0) from FCT_GroundUnitFormationElement e join FCT_GroundUnitClass c on c.GroundUnitClassID = e.ClassID where e.FormationID = f.FormationID) as size,
    (select coalesce(max(c.HQCapacity), 0) from FCT_GroundUnitFormationElement e join FCT_GroundUnitClass c on c.GroundUnitClassID = e.ClassID where e.FormationID = f.FormationID) as hq,
    (select sum(e.Units * (coalesce(a.Xenoarchaeology, 0) + coalesce(b.Xenoarchaeology, 0) + coalesce(cc.Xenoarchaeology, 0) + coalesce(d.Xenoarchaeology, 0))) from FCT_GroundUnitFormationElement e join FCT_GroundUnitClass c on c.GroundUnitClassID = e.ClassID left join DIM_GroundComponentType a on a.ComponentTypeID = c.ComponentA left join DIM_GroundComponentType b on b.ComponentTypeID = c.ComponentB left join DIM_GroundComponentType cc on cc.ComponentTypeID = c.ComponentC left join DIM_GroundComponentType d on d.ComponentTypeID = c.ComponentD where e.FormationID = f.FormationID) as xeno
    from FCT_GroundUnitFormation f left join FCT_Commander m on m.CommandID = f.FormationID and m.CommandType = 5 and m.RaceID = f.RaceID where f.GameID = ${game} and f.RaceID = ${race}`)
  const byId = new Map(formations.map((row) => [row.id, row]))
  const total = (row) => Math.trunc(row.size) + formations.filter((child) => child.parent === row.id && child.id !== row.id).reduce((sum, child) => sum + total(child), 0)
  const share = (row) => (total(row) > row.hq ? 0 : 1)
  const bonus = (row) => (row.bonus === null ? 1 : row.bonus)
  const above = (row) => {
    const parent = byId.get(row.parent)

    return parent && parent.pop > 0 && parent.pop === row.pop && parent.commander ? (1 + (bonus(parent) - 1) * 0.25 * share(parent)) * above(parent) : 1
  }
  const multiplier = (row) => (row.commander ? (share(row) < 1 ? 1 + (bonus(row) - 1) * share(row) : bonus(row)) * above(row) : 1)
  const ratings = new Map()

  formations.filter((row) => row.pop > 0 && row.xeno > 0).forEach((row) => ratings.set(row.pop, (ratings.get(row.pop) || 0) + row.xeno * multiplier(row)))

  return ratings
}

module.exports = { xenoRatings }
