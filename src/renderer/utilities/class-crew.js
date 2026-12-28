import { ZERO, add, fitsDouble, floor, fromDouble, multiply, toDouble, toInteger, toNumber } from './decimal'
import { compareSources, quantityOf } from './design-data'
import { ARMOUR_COMPONENT_TYPE } from './design-rules'
import { STATUS, combine, envelope, registerRule, unavailable } from './provenance'

const CREW = 'design.classCrew'
const QUARTERS = 'design.quartersDemand'
const THREE_MONTH_ROOT = 3 ** (1 / 3)
const SWARM = 2

registerRule({
  id: CREW,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipClass.PlannedDeployment', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.Crew'],
  units: 'crew',
  note: 'Each fitting contributes whole crew. Below three months the total scales with the cube root of deployment relative to three months, rounded down. The minimum crew is one.',
})

registerRule({
  id: QUARTERS,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipClass.PlannedDeployment', 'FCT_ShipClass.CrewDesignEfficiency', 'FCT_Race.CrewDesignEfficiency', 'FCT_Race.SpecialNPRID', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentTypeID', 'FCT_ShipDesignComponents.ComponentValue'],
  units: 't',
  note: 'Accommodation includes flight crew berths. Below three months the race’s current efficiency applies at three months. Otherwise the class’s efficiency applies at the planned deployment, with a minimum of one ton.',
})

const nonNegative = (value) => Number.isFinite(value) && value >= 0 && (Number.isSafeInteger(value) || fitsDouble(value))

// A fractional armour count can matter on a modified design. Crew is truncated per component row, but hangar space is truncated only after both kinds of hangar have been added together.
const crewOnRow = (crew, count) => Number.isInteger(crew) && Number.isInteger(count) ? crew * count : toInteger(floor(multiply(fromDouble(crew), fromDouble(count))))

const fittings = (entries, source) => {
  const crew = {}
  const hangars = {}
  const missing = []
  let origin = source
  let total = 0
  let hangarHS = ZERO

  if (!entries) missing.push('class components')
  for (const [index, { component, componentId, count }] of (entries || []).entries()) {
    if (count === 0) continue
    if (!component) {
      missing.push(`component ${componentId}`)
      continue
    }
    const type = component.type.id

    if (!nonNegative(count) || (!Number.isInteger(count) && type !== ARMOUR_COMPONENT_TYPE)) {
      missing.push(`count of ${component.name}`)
      continue
    }
    if (component.source.pinned) {
      if (!origin) origin = component.source
      else if (compareSources(origin, component.source) !== 'same') missing.push(`a matching race and save for ${component.name}`)
    }

    const people = quantityOf(component, 'crew')

    crew[index] = people
    if (nonNegative(people.value)) total += crewOnRow(people.value, count)
    else if (people.value !== null) crew[index] = unavailable({ rule: CREW, missing: [`crew of ${component.name}`] })

    if (type === null) hangars[index] = unavailable({ rule: QUARTERS, missing: [`component type of ${component.name}`] })
    if (type === 43 || type === 58) {
      const space = quantityOf(component, 'hangarHS')

      hangars[index] = space
      if (nonNegative(space.value)) hangarHS = add(hangarHS, multiply(fromDouble(space.value), fromDouble(count)))
      else if (space.value !== null) hangars[index] = unavailable({ rule: QUARTERS, missing: [`hangar space of ${component.name}`] })
    }
  }

  return { crew, hangars, missing, total, flightCrewBerths: missing.length || Object.values(hangars).some((part) => part.value === null) ? null : toInteger(floor(hangarHS)) }
}

// The tons of quarters `people` need for `months` at a crew design `efficiency` (a decimal value), before any minimum.
const tonsFor = (people, root, efficiency) => toNumber(multiply(fromDouble(people * root), efficiency))
export const quartersFor = ({ people, months, efficiency }) => tonsFor(people, months ** (1 / 3), fromDouble(efficiency))

// Demand is measured before selecting any quarters. Flight crew need berths but do not enter the class crew or its short deployment reduction.
export const classCrew = (shipClass, { entries = shipClass.entries, plannedDeployment = shipClass.plannedDeployment } = {}) => {
  const months = nonNegative(plannedDeployment) ? toDouble(fromDouble(plannedDeployment)) : null
  const shortDeployment = months === null ? null : months < 3
  const edited = entries !== shipClass.entries || plannedDeployment !== shipClass.plannedDeployment
  const fit = fittings(entries, shipClass.source)
  const assumptions = edited ? ['The specified fit and deployment are hypothetical'] : []
  const missing = fit.missing

  if (months === null) missing.push('planned deployment in months')
  fit.crew.deployment = missing.length ? unavailable({ rule: CREW, missing, assumptions }) : envelope({ rule: CREW, value: months, units: 'months', inputs: { present: ['planned deployment in months', 'component counts'] }, status: edited ? STATUS.ASSUMED : STATUS.CONFIRMED, assumptions })
  const crew = combine({ rule: CREW, parts: fit.crew, compute: () => Math.max(1, shortDeployment ? Math.floor(fit.total * (months ** (1 / 3) / THREE_MONTH_ROOT)) : fit.total) })
  const { specialNprId } = shipClass

  if (!Number.isInteger(specialNprId) || specialNprId === SWARM) {
    const quarters = unavailable({ rule: QUARTERS, missing: [specialNprId === SWARM ? 'ordinary crew quarters for the Swarm' : 'race type'], assumptions })

    return { crew, quarters, shortDeployment, flightCrewBerths: null, peopleToHouse: null, effectiveEfficiency: null }
  }

  const efficiency = shortDeployment ? shipClass.raceCrewDesignEfficiency : shipClass.crewDesignEfficiency
  const factor = months !== null && nonNegative(efficiency) ? fromDouble(efficiency) : null
  const effectiveEfficiency = factor === null ? null : toNumber(factor)
  const efficiencyName = shortDeployment ? 'race crew design efficiency' : 'class crew design efficiency'
  const parts = fit.hangars

  parts.crew = crew
  if (months !== null && effectiveEfficiency === null) parts[efficiencyName] = null
  const { flightCrewBerths } = fit
  const peopleToHouse = crew.value === null || flightCrewBerths === null ? null : crew.value + flightCrewBerths
  const quarters = combine({
    rule: QUARTERS,
    parts,
    inputs: { present: effectiveEfficiency === null ? [] : [efficiencyName] },
    compute: () => {
      const root = shortDeployment ? THREE_MONTH_ROOT : months ** (1 / 3)
      const tons = tonsFor(peopleToHouse, root, factor)

      return shortDeployment ? tons : Math.max(1, tons)
    },
  })

  return { crew, quarters, shortDeployment, flightCrewBerths, peopleToHouse, effectiveEfficiency }
}
