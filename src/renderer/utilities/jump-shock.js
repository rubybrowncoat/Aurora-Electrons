// Which ships of a fleet are under jump shock, as the game's ship list marks them: a ship carries the mark `J` while its stored jump-shock timer `FCT_Ship.SensorDelay` is above 0. A transit sets that timer to the crew-adjusted shock (a standard transit draws 121 to 180 seconds at a crew performance of 1, a squadron transit 11 to 30, each scaled by 2 less the performance) and the game counts it down by the elapsed seconds, so a saved timer above 0 is a ship still in shock at the save's time. The last transit time (`LastTransitTime`) is not part of the mark: the timer already carries what is left of the shock, and the elapsed time since the transit is not compared with a duration anywhere in the status.
//
// A ship whose timer the save does not hold is not marked and not cleared: it is listed as not known, never as free of shock. Every ship of the fleet counts, a docked one included, as in the ship list; only the ships that fly independently hold a fleet back from a transit (see `startDelayOf` of utilities/route-time.js).

export const JUMP_SHOCK_MARK = 'J'

const known = (value) => Number.isFinite(value)

// The state of one ship from its stored timer: shocked (with the seconds left), clear, or unknown.
export const shockOfShip = (ship) => {
  const timer = ship ? ship.SensorDelay : undefined

  if (!known(timer)) {
    return { state: 'unknown', seconds: null }
  }

  return timer > 0 ? { state: 'shocked', seconds: timer } : { state: 'clear', seconds: 0 }
}

// The shock of a fleet's participants (`participants` as a fleet profile lists them: { name, ship }): { shocked: [{ key, name, seconds }] in the order given, unknown: [names], marked } where `marked` is whether any ship is in shock.
export const fleetJumpShock = (participants) => {
  const shocked = []
  const unknown = []

  participants.forEach((participant) => {
    const shock = shockOfShip(participant.ship)

    if (shock.state === 'shocked') {
      shocked.push({ key: participant.ship.ShipID, name: participant.name, seconds: shock.seconds })
    } else if (shock.state === 'unknown') {
      unknown.push(participant.name)
    }
  })

  return { shocked, unknown, marked: shocked.length > 0 }
}
