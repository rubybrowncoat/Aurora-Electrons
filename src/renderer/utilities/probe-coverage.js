import { reaches, sensorEffectiveRange } from './design-rules'
import { valueOrNull } from './provenance'
import { ADAPTERS, POSITION_BASIS, positionRecord } from './route-position'

// The saved search design supplies a reference radius at its own resolution, not a signature for the body.
export const sensorRadius = (sensor) => sensor?.kind === 'search' ? valueOrNull(sensorEffectiveRange({ rangeKm: sensor.rangeKm, resolution: sensor.resolution, signature: sensor.resolution })) : null

export const forecastScope = ({ campaignId, branchId, GameID, RaceID }) => campaignId && branchId && GameID && RaceID ? JSON.stringify([campaignId, branchId, GameID, RaceID]) : null

export const MAX_SAMPLES = 500

// Sample the orbit separately so moving the hypothetical probe or changing sensor does not repeat the orbit calculation.
export const datedPositions = ({ body, facts, start, step, count }) => {
  const epoch = facts.clock.gameTime

  if (!Number.isFinite(epoch) || !Number.isFinite(start) || start < epoch || !Number.isInteger(step) || step <= 0 || !Number.isInteger(count) || count < 1 || count > MAX_SAMPLES) return []

  const orbit = facts.orbits.bodies[body.id]
  const endpoint = { family: 'body', id: body.id, SystemID: body.systemId, Xcor: body.x, Ycor: body.y }

  return Array.from({ length: count }, (_, index) => {
    const at = start + step * index
    const record = positionRecord(endpoint, { facts, adapters: ADAPTERS, at })
    const dated = record.observedAt === at && (record.basis === POSITION_BASIS.PROPAGATED || record.departure)
    const fixed = record.moves === false && !record.unknown
    const known = orbit && orbit.systemId === body.systemId

    if (!known || !record.supported || !record.position || !(dated || fixed)) {
      const reasons = record.conditions.filter((code) => code !== 'propagation-unavailable')

      if (!known && facts.orbits.hidden[body.id] !== undefined) return { at, reason: 'orbit-unsurveyed' }

      return { at, reason: reasons[reasons.length - 1] || 'orbit-missing' }
    }

    return { at, position: record.position, approximate: record.conditions.includes('eccentric-cadence') }
  })
}

// Each run describes only the sampled dates. A gap has neither an entry nor an exit, even if its neighbours disagree.
export const probeCoverage = (positions, probe, radius) => {
  const runs = []
  const samples = positions.map(({ at, position, reason }) => {
    if (!position || position.SystemID !== probe.systemId || !Number.isFinite(probe.x) || !Number.isFinite(probe.y)) return { at, km: null, covered: null, reason: reason || 'position-unread' }

    const km = Math.hypot(position.Xcor - probe.x, position.Ycor - probe.y)

    return { at, km, covered: Number.isFinite(radius) && radius > 0 ? reaches(radius, km) : null }
  })

  let run = null

  for (const { at, covered, reason } of samples) {
    if (run && run.covered === covered && run.reason === reason) {
      run.last = at
    } else {
      const crossing = run && run.covered !== null && covered !== null ? [run.last, at] : null

      run = { first: at, last: at, covered, reason, crossing }
      runs.push(run)
    }
  }

  return { samples, runs }
}
