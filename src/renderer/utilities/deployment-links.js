// Where the Deployment Planner meets the other pages: the mission a route of Route Finder stands for and back, the ship a link was made for, and where the ship that limits a budget leads. The query keys are utilities/deep-links.js's, and every figure of a mission is deployment-plan.js's.

import { linkTo } from './deep-links'
import { STANDING } from './planner-links'
import { failureWords } from './provenance'

// ---- Route Finder ------------------------------------------------------------------------------------------------------

// The stops of Route Finder as a mission of the fleet `fleetId`: { to, returnTo, left }, or null for a route that does not start with that fleet or goes nowhere. A route back to its start goes to the last stop and returns. Any other goes to the last stop but one and ends at the last, or to its only one. `left` holds the stops in between, which no link carries. `routeFinderLink` is the way back.
export const missionOfRoute = ({ stops, cycle }, fleetId) => {
  if (stops.length < 2 || stops[0] !== `fleet:${fleetId}`) return null
  const visits = stops.slice(1)

  if (cycle) return { to: visits[visits.length - 1], returnTo: 'origin', left: visits.slice(0, -1) }

  return visits.length === 1 ? { to: visits[0], returnTo: null, left: [] } : { to: visits[visits.length - 2], returnTo: visits[visits.length - 1], left: visits.slice(0, -2) }
}

// Route Finder on the places of a mission in the order they are flown, or null without a start or a destination. `start`, `to` and a place to return to are place keys, `returnTo` is also 'none' or 'origin', and `stops` are { place, phase } as the page has them.
export const routeFinderLink = ({ start, to, returnTo, stops = [] }) => {
  if (!start || !to) return null
  const placesOf = (phase) => stops.filter((stop) => stop.phase === phase).map(({ place }) => place)
  const elsewhere = returnTo && returnTo !== 'none' && returnTo !== 'origin' ? [returnTo] : []
  const keys = [start, ...placesOf('out'), to, ...placesOf('back'), ...elsewhere]

  return linkTo.routes({ stops: keys.filter((key, index) => key !== keys[index - 1]), cycle: returnTo === 'origin' })
}

// ---- The ship that limits a budget -------------------------------------------------------------------------------------

// The class of a ship of the mission in the Class Planner. The one ship of a class plan is the alternative itself, `name` being the one it has now, and never the saved class it came from.
export const shipClassLink = (subject, ship, name = null) => {
  if (subject.type === 'plan') return linkTo.classPlanner({ plan: subject.uuid, alternative: subject.alternative, name })

  return ship.ShipClassID ? linkTo.classPlanner({ class: ship.ShipClassID }) : null
}

const SERVICE_OF = Object.freeze({ fuel: 'fuel', fuelFull: 'fuel', supplies: 'msp' })

// What supports a budget (a key of `BUDGETS` in deployment-plan.js) of a fleet in Fuel & Maintenance: the sources the fleet can take fuel or supplies from, or the supply base noted for it. The maintenance clock ('clock') is no budget, and its support is the maintenance locations. Null for a class or a plan, which has no ship to support.
export const supportLink = (subject, budget) => {
  if (subject.type !== 'fleet') return null
  if (budget === 'clock') return linkTo.logistics('maintenance')
  const service = SERVICE_OF[budget]

  return service ? linkTo.logistics('replenish', { fleet: subject.id, service }) : linkTo.logistics('stations')
}

// ---- The ship a link was made for --------------------------------------------------------------------------------------

// Whether the ship a link names is still in the fleet it names: a standing as planner-links.js gives one, { id, state, name, text }, `text` without its full stop and empty when it is. A ship of another race is not named.
export const loadShipStanding = async (database, { GameID, RaceID }, { ship, fleet }) => {
  try {
    const [[row]] = await database.query('select FCT_Ship.ShipName, FCT_Ship.RaceID, FCT_Ship.FleetID, FCT_Fleet.FleetName from FCT_Ship left join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID and FCT_Fleet.GameID = FCT_Ship.GameID where FCT_Ship.GameID = :GameID and FCT_Ship.ShipID = :ship', { replacements: { GameID, ship } })

    if (!row || row.RaceID !== RaceID) return { id: ship, state: row ? STANDING.OTHER_RACE : STANDING.MISSING, name: '', text: `ship ${ship} is not a ship of the race in this save` }
    if (row.FleetID !== fleet) return { id: ship, state: STANDING.CHANGED, name: row.ShipName, text: `${row.ShipName} is no longer in the fleet of the link${row.FleetName ? `, but in ${row.FleetName}` : ''}` }

    return { id: ship, state: STANDING.HELD, name: row.ShipName, text: '' }
  } catch (error) {
    return { id: ship, state: STANDING.UNKNOWN, name: '', text: `ship ${ship} could not be checked against the save (${failureWords(error)})` }
  }
}
