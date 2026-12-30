// The clocks the game moves once a construction cycle: shore leave, upkeep, an overhaul and a military hangar all take their time off a ship's clock when a cycle ends, and none of it in between. Every time is in seconds.
//
// A schedule is { cycle, since }: the length of a cycle and the time since the last one. The game runs one as soon as more than its shortest length has passed, so every moment worked out here is that of the shortest cycles.

const SHORE_LEAVE = 10
const TOLERANCE = 1e-6

// A clock `left` seconds from zero, moved once a cycle until `horizon`: { clearAt, points, stop }. `rateAt(seconds)` gives { rate }, the seconds it falls for each second of the cycle that ends then, or { reason } when that is not known, which ends the run in `stop`. `clearAt` is null for a clock that is not clear by then.
export const cycleCourse = (left, { cycle, since }, horizon, rateAt) => {
  const points = [{ seconds: 0, left }]

  if (!(left > TOLERANCE)) return { clearAt: 0, points, stop: null }
  for (let seconds = Math.max(0, cycle - since), rest = left; seconds <= horizon + TOLERANCE; seconds += cycle) {
    const { rate, reason } = rateAt(seconds)

    if (reason) return { clearAt: null, points, stop: { seconds, reason } }
    rest = Math.max(0, rest - rate * cycle)
    points.push({ seconds, left: rest })
    if (rest <= TOLERANCE) return { clearAt: seconds, points, stop: null }
  }

  return { clearAt: null, points, stop: null }
}

export const leftAt = ({ points }, seconds) => points.reduce((left, point) => (point.seconds <= seconds + TOLERANCE ? point.left : left), points[0].left)

// The time since the last cycle, `seconds` from now.
export const sinceAt = ({ cycle, since }, seconds) => {
  const first = Math.max(0, cycle - since)

  if (seconds < first - TOLERANCE) return since + seconds
  const passed = Math.max(0, seconds - first) % cycle

  return cycle - passed <= TOLERANCE ? 0 : passed
}

// The age of a clock that also runs between two cycles, `seconds` from now: what the last cycle left and the time since. Until the first one it is the age it has now and that time.
export const runningAt = (course, now, schedule, seconds) => (seconds < Math.max(0, schedule.cycle - schedule.since) - TOLERANCE ? now + seconds : leftAt(course, seconds) + sinceAt(schedule, seconds))

// The moments of the cycles that end within the next `seconds`.
export const cycleEnds = ({ cycle, since }, seconds) => {
  const first = Math.max(0, cycle - since)

  return seconds < first - TOLERANCE ? [] : Array.from({ length: Math.floor((seconds - first + TOLERANCE) / cycle) + 1 }, (_empty, index) => first + index * cycle)
}

// How fast the months of a craft aboard fall, in months a month, from those its carrier has been away and those planned for the craft.
export const carrierLeaveRate = (months, planned) => 1 + SHORE_LEAVE * Math.max(0, 1 - months / planned)
