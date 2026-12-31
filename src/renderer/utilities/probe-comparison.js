const SECONDS_PER_HOUR = 3600
const nonnegative = (value) => Number.isFinite(value) && value >= 0
const hasPosition = (place) => Number.isFinite(place.x) && Number.isFinite(place.y)

export const compareProbes = ({ launch, target, designs, count, surveySpeed, pulseSeconds }) => {
  if (!launch || !target) {
    return { distanceKm: null, remainingPoints: null, rows: [] }
  }

  const sameSystem = launch.systemId === target.systemId
  const distanceKm = sameSystem && hasPosition(launch) && hasPosition(target) ? Math.hypot(target.x - launch.x, target.y - launch.y) : null
  const remainingPoints = target.complete ? 0 : nonnegative(target.points) && nonnegative(target.credited) ? Math.max(0, target.points - target.credited) : null
  const validCount = Number.isSafeInteger(count) && count > 0
  const rows = designs.map((design) => {
    const speed = nonnegative(design.speed) ? Math.trunc(design.speed) : null
    const rate = validCount && nonnegative(design.strength) && nonnegative(surveySpeed) ? design.strength * count * surveySpeed / 100 : null
    const ratePerHour = nonnegative(rate) ? rate : null
    const surveySeconds = remainingPoints === 0 ? 0 : remainingPoints !== null && ratePerHour > 0 ? SECONDS_PER_HOUR * remainingPoints / ratePerHour : null
    const row = { ...design, travelSeconds: null, surveySeconds, totalSeconds: null, ratePerHour, rank: null, status: 'unavailable', reason: null }
    const refuse = (reason, status = 'unavailable') => Object.assign(row, { reason, status, ...(status === 'unreachable' ? { surveySeconds: null } : {}) })

    if (remainingPoints === 0) return Object.assign(row, { totalSeconds: 0, ratePerHour: design.staged || design.reason ? null : ratePerHour, status: 'complete' })
    if (design.reason || design.staged) {
      row.ratePerHour = null
      row.surveySeconds = null
      return refuse(design.reason || 'Stage separation and arrival are not resolved for this comparison.')
    }
    if (!sameSystem) return refuse('The launch and target are in different systems.', 'unreachable')
    if (!nonnegative(distanceKm) || speed === null) return refuse('The launch position, target position or probe speed is not known.')
    if (distanceKm > 0 && speed === 0) return refuse('The probe cannot move to the target.', 'unreachable')

    const travelSeconds = distanceKm === 0 ? 0 : distanceKm / speed

    if (speed > 0 && (!nonnegative(design.range) || !nonnegative(design.endurance))) return refuse('Range or endurance is not known.')
    if (speed > 0 && (distanceKm > design.range || travelSeconds > design.endurance)) return refuse('The probe cannot reach the target within range.', 'unreachable')

    row.travelSeconds = travelSeconds

    // Powered probes meeting a normal waypoint must retain fuel for the arrival. Future construction updates are not determined by the saved pulse.
    if (speed > 0 && travelSeconds === design.endurance) return refuse('The probe reaches the target with no endurance left for the survey.', 'unreachable')
    if (speed > 0 && pulseSeconds > 0 && design.endurance - travelSeconds < pulseSeconds) return refuse('The probe has less than one saved subpulse of endurance left at arrival.')
    if (remainingPoints === null) return refuse('The remaining geological survey points are not known.')
    if (!validCount) return refuse('Set a positive whole number of probes.')
    if (ratePerHour === null || !nonnegative(surveySeconds)) return refuse(ratePerHour === 0 ? 'The probes cannot add geological survey points.' : 'The geological survey rate or duration is not known.')

    return Object.assign(row, { totalSeconds: travelSeconds + surveySeconds, status: 'conditional' })
  })

  rows.sort((a, b) => (a.totalSeconds ?? Infinity) - (b.totalSeconds ?? Infinity) || a.name.localeCompare(b.name) || String(a.id).localeCompare(String(b.id)))
  let rank = 0

  for (const row of rows) {
    if (row.status === 'conditional') row.rank = ++rank
  }

  return { distanceKm, remainingPoints, rows }
}
