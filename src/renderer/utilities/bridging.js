import { valueOrNull } from './provenance'
import { SIZE_BAND, inBand, noRetoolCheck, refitOf, retoolCost, toolingLimit, yardEligibility } from './refits'
import { continualPrice } from './shipyard-growth'
import { SHIPYARD_TYPE } from './shipyard-types'

// Reserve enough comparisons for the whole candidate before starting it. Neither a prefix of the targets nor a prefix of the yards can establish a match.
export const BRIDGE_LIMIT = 40000

// A decimal hull size can land a few binary digits either side of an exact whole ton.
const exactTons = (tons) => Math.abs(tons - Math.round(tons)) <= Number.EPSILON * tons * 2 ? Math.round(tons) : tons
const tonsOf = (shipClass) => exactTons(shipClass.sizeHS * 50)

const sizeBand = (targets) => {
  const sizes = targets.map(tonsOf)
  const low = Math.ceil(exactTons(Math.max(...sizes) / (1 + SIZE_BAND)))
  const high = Math.floor(exactTons(Math.min(...sizes) / (1 - SIZE_BAND)))

  return { low, high, empty: low > high }
}

const unknownClass = (cls) => cls.shippingLine === null || cls.otherRace === null || cls.prototype === null || cls.obsolete === null || !(cls.sizeHS > 0)

export const classRestriction = (cls) => {
  if (cls.shippingLine) {
    return 'Shipping line'
  } else if (cls.otherRace) {
    return 'Other race'
  } else if (cls.prototype) {
    return 'Prototype components'
  } else if (unknownClass(cls)) {
    return cls.sizeHS > 0 ? 'Class flags unknown' : 'Size unknown'
  }

  return ''
}

const byChanges = (a, b) => a.changes - b.changes || a.total - b.total || a.retool - b.retool || a.add - b.add || Number(a.busy) - Number(b.busy) || a.yard.id - b.yard.id

// Pricing a bridge means assigning that exact tooling. A yard that can build the bridge as an alternative need not be able to build its targets: compatibility is not transitive.
const compareYards = (bridge, yards, targets, context, operations, largest) => {
  const capacity = Math.ceil(Math.max(tonsOf(bridge), largest))
  const options = []
  const gaps = new Set()
  const blocked = new Set()
  const commercial = targets.every((target) => target.commercial === true)
  const military = targets.some((target) => target.commercial === false)

  for (const yard of yards) {
    const light = yard.type === SHIPYARD_TYPE.LIGHT
    const assign = !light && yard.tooledId !== bridge.id
    const grow = yard.capacity !== null && yard.capacity < capacity

    if (yard.type === SHIPYARD_TYPE.REPAIR) {
      blocked.add('Repair yards cannot build ships')
    } else if (bridge.obsolete && (assign || light)) {
      blocked.add('Obsolete tooling cannot be assigned')
    } else if (yard.type === SHIPYARD_TYPE.COMMERCIAL && !commercial) {
      if (military) {
        blocked.add('A commercial yard cannot take a military target')
      } else {
        gaps.add('target commercial flag')
      }
    } else if (light && grow) {
      blocked.add('Light yards cannot expand')
    } else if (yard.shipBased && (grow || assign)) {
      blocked.add('Ship-based yards cannot expand or retool')
    } else if (yard.capacity === null || !(yard.slipways > 0)) {
      gaps.add('yard capacity or slipways')
    } else {
      const result = yardEligibility(grow ? { ...yard, capacity } : yard, bridge, 'build', context)

      if (result.state === 'ineligible') {
        result.blockers.forEach((reason) => blocked.add(reason))
        continue
      } else if (result.state === 'unknown' || result.state === 'unsupported') {
        result.result.inputs.missing.forEach((reason) => gaps.add(reason))
        continue
      }

      const { tooled, refit } = result.tooling
      const retoolPrice = assign ? retoolCost({ tooling: tooled, target: bridge, refit, slipways: yard.slipways, operations: valueOrNull(operations) }).cost : null
      const growthPrice = grow ? continualPrice({ yard, target: capacity, operations }) : null
      const retool = assign ? valueOrNull(retoolPrice) : 0
      const growth = grow ? valueOrNull(growthPrice) : 0

      if (growth === null || retool === null) {
        const missing = growth === null ? growthPrice.inputs.missing : retoolPrice.inputs.missing

        missing.forEach((reason) => gaps.add(reason))
        continue
      }

      options.push({ yard, tooled, assign, light, busy: result.slipways.free <= 0, changes: Number(assign) + Number(grow), add: grow ? capacity - yard.capacity : 0, growth, retool, total: growth + retool })
    }
  }

  options.sort(byChanges)

  return { capacity, options, gaps: [...gaps], blocked: [...blocked], best: options[0] || null }
}

export const findBridges = ({ classes, targets, yards, context, operations, limit = BRIDGE_LIMIT }) => {
  const rows = []
  const rejected = { flags: 0, size: 0, cost: 0, unknown: 0 }
  const result = { rows, rejected, checked: 0, partial: false, band: null, route: null, invalid: targets.filter((target) => classRestriction(target)) }

  if (!targets.length || result.invalid.length) {
    return result
  }

  const largest = Math.max(...targets.map(tonsOf))
  // An obsolete class can still serve as existing tooling but cannot be assigned to a new yard.
  const current = new Set(yards.filter((yard) => yard.type === SHIPYARD_TYPE.NAVAL || yard.type === SHIPYARD_TYPE.COMMERCIAL).map((yard) => yard.tooledId))
  const work = targets.length + yards.length

  for (const bridge of classes) {
    if ((result.checked + 1) * work > limit) {
      result.partial = true
      break
    }

    result.checked++
    const restriction = classRestriction(bridge)

    if (restriction || (bridge.obsolete && !current.has(bridge.id)) || targets.some((target) => target.obsolete && target.id !== bridge.id)) {
      if (unknownClass(bridge) && !bridge.shippingLine && !bridge.otherRace && !bridge.prototype) {
        rejected.unknown++
      } else {
        rejected.flags++
      }
      continue
    }

    if (targets.some((target) => !inBand(bridge, target))) {
      rejected.size++
      continue
    }

    const transitions = []
    let failure = null

    for (const target of targets) {
      const same = target.id === bridge.id
      const refit = same ? null : refitOf(bridge, target, context)
      const check = noRetoolCheck(bridge, target, refit)

      if (check.ok === false) {
        failure = 'cost'
        break
      } else if (check.ok === null) {
        failure = 'unknown'
      } else {
        transitions.push({ target, cost: same ? 0 : valueOrNull(refit), same })
      }
    }

    if (failure) {
      rejected[failure]++
      continue
    }

    const comparison = compareYards(bridge, yards, targets, context, operations, largest)

    rows.push({ bridge, transitions, limit: toolingLimit(bridge), ...comparison })
  }

  if (!rows.length && !result.partial && !rejected.unknown && !targets.some((target) => target.obsolete)) {
    result.band = sizeBand(targets)
  }

  rows.sort((a, b) => a.best && b.best ? byChanges(a.best, b.best) : Number(Boolean(b.best)) - Number(Boolean(a.best)))

  return result
}
