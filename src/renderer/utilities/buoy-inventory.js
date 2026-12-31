import { buoyCoverage } from './jump-infrastructure'
import { valueOrNull } from './provenance'
import { readStationarySalvos } from './stationary-salvos'

export const loadBuoyInventory = async (database, { GameID, RaceID }) => {
  const replacements = { GameID, RaceID }
  const [[salvos], [fleets]] = await Promise.all([
    readStationarySalvos(database, replacements),
    database.query(`select f.FleetID, f.FleetName, f.SystemID, f.Xcor, f.Ycor from FCT_Fleet f
      where f.GameID = :GameID and f.RaceID = :RaceID and exists (select 1 from FCT_Ship s where s.GameID = f.GameID and s.RaceID = f.RaceID and s.FleetID = f.FleetID)
      order by f.FleetID`, { replacements }),
  ])

  return { salvos, fleets }
}

const present = (value) => Number.isFinite(value) ? value > 0 : null

export const buoyRows = (salvos) => salvos.map((salvo) => {
  const capabilities = { active: present(salvo.SensorStrength), thermal: present(salvo.ThermalStrength), em: present(salvo.EMStrength), geological: present(salvo.Geostrength) }
  const contacts = [capabilities.active, capabilities.thermal, capabilities.em]
  const monitors = contacts.includes(true) ? true : contacts.includes(null) ? null : false

  return { ...salvo, capabilities, monitors }
})

const positioned = (place) => Number.isFinite(place.Xcor) && Number.isFinite(place.Ycor)

export const guardExposure = (chartedPoints, salvos, fleets, radiusKm) => {
  // Use the chart's buoy placement rule, restricted here to deployed buoys with a contact sensor. It is not a detection-radius calculation.
  const monitors = salvos.filter((salvo) => salvo.monitors !== false).map((salvo) => salvo.monitors === true && salvo.SecondStageID === 0 ? salvo : { ...salvo, TypeSpeed: null })
  const monitorSystems = new Set(monitors.map((salvo) => salvo.SystemID))
  const points = chartedPoints.filter((point) => monitorSystems.has(point.SystemID))
  const coverage = buoyCoverage(points, monitors)
  const bySystem = new Map()

  for (const fleet of fleets) {
    if (!bySystem.has(fleet.SystemID)) bySystem.set(fleet.SystemID, [])
    bySystem.get(fleet.SystemID).push(fleet)
  }

  const validRadius = Number.isFinite(radiusKm) && radiusKm >= 0
  const rows = []

  for (const point of points) {
    const count = valueOrNull(coverage[point.WarpPointID])

    if (count === 0) continue

    let nearest = null
    let distance = Infinity
    let unknown = false

    if (positioned(point)) {
      for (const fleet of bySystem.get(point.SystemID) || []) {
        if (!positioned(fleet)) {
          unknown = true
          continue
        }
        const km = Math.hypot(fleet.Xcor - point.Xcor, fleet.Ycor - point.Ycor)

        if (km < distance) {
          nearest = fleet
          distance = km
        }
      }
    }

    const status = count === null ? 'unknown' : radiusKm === null ? 'unset' : !validRadius ? 'unknown' : distance <= radiusKm ? 'within' : unknown ? 'unknown' : 'outside'

    rows.push({ point, count, nearest, distanceKm: nearest ? distance : null, status })
  }

  return rows
}
