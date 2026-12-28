import { ZERO, add, equal, floor, fromDouble, multiply, positive, toDouble, toInteger, toNumber } from './decimal'
import { compareSources, quantityOf } from './design-data'
import { ARMOUR_COMPONENT_TYPE } from './design-rules'
import { STATUS, combine, envelope, registerRule, unavailable } from './provenance'

const rule = 'design.classHull'
const MAX_INT = 2147483647
const DEFAULT_LIMIT = 1024

registerRule({
  id: rule,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipClass.ArmourThickness', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentTypeID, ComponentValue, Size, Cost'],
  note: 'Each layer covers a quarter of the surface of a sphere with the volume of the whole hull. Width drops the fraction, with a minimum of one. The armour count uses the full area and the whole part of the armour rating.',
  assumptions: ['The first size excludes armour and any fittings being replaced. The class summary counts that first total towards the greater of ten passes or three per layer. The planner continues until the armour count and replacement fittings settle, within the pass limit.'],
})

const unresolved = (iterations, reason) => ({ status: 'unresolved', iterations, result: unavailable({ rule, missing: [reason] }) })
const compatible = (source, component) => component?.size.family === 'hs' && component.size.value >= 0 && Number.isFinite(component.size.value) && component.cost >= 0 && Number.isFinite(component.cost) && (!source || !component.source.pinned || compareSources(source, component.source) === 'same')

// Only the changing fittings need a new subtotal on each pass. The game adds the component products as decimals before taking the hull size as a double.
const subtotal = (entries, source, start = { size: ZERO, cost: ZERO }) => {
  let { size, cost } = start

  for (const { component, count } of entries) {
    if (!compatible(source, component) || !Number.isSafeInteger(count) || count <= 0) return null
    const copies = fromDouble(count)

    size = add(size, multiply(fromDouble(component.size.value), copies))
    cost = add(cost, multiply(fromDouble(component.cost), copies))
  }

  return { size, cost }
}

// A provider may work out a fresh design under the same id. Even a change which leaves HS alone can affect the other provider on the next pass.
const sameFit = (a, b) => a.length === b.length && a.every(({ component, count }, index) => count === b[index].count && (component === b[index].component || JSON.stringify(component) === JSON.stringify(b[index].component)))

const finish = (iterations, value, rating, edited) => {
  const parts = { rating }

  for (const [index, { component }] of value.entries.entries()) {
    parts[`size ${index}`] = quantityOf(component, 'sizeHS')
    parts[`cost ${index}`] = quantityOf(component, 'cost')
  }

  if (edited) parts.fit = envelope({ rule, value, status: STATUS.ASSUMED, assumptions: ['The proposed fittings or armour layers replace those of the saved class.'] })
  const result = combine({ rule, parts, inputs: { present: ['armour layers', 'component counts'] }, compute: () => value })

  return { status: result.value ? 'resolved' : 'unresolved', iterations, result }
}

// jumpDrive, quarters and cloak are pure functions of the previous { sizeHS, entries }. Each returns all its replacement entries, [] to fit none or null when unknown. None sees the saved fittings it replaces, but each sees what the others fitted on the previous pass. maxPasses counts armour updates, excluding the initial subtotal.
export const sizeClassHull = (shipClass, options = {}) => {
  const { entries = shipClass.entries, layers: requested = shipClass.armourThickness, maxPasses = DEFAULT_LIMIT, jumpDrive, quarters, cloak } = options
  const providers = []

  if (jumpDrive !== undefined) providers.push({ key: 'jumpDrive', fit: jumpDrive })
  if (quarters !== undefined) providers.push({ key: 'crewQuarters', fit: quarters })
  if (cloak !== undefined) providers.push({ key: 'cloakingDevice', fit: cloak })
  if (providers.some(({ fit }) => typeof fit !== 'function')) return unresolved(0, 'replacement fittings')
  if (!Number.isInteger(requested) || requested > MAX_INT || !Number.isSafeInteger(maxPasses) || maxPasses < 1) return unresolved(0, 'whole armour layers and a positive pass limit')
  if (!Array.isArray(entries)) return unresolved(0, 'class components')

  const layers = Math.max(1, requested)
  const minimum = Math.max(10, layers * 3) - 1
  const fixed = []
  let armour = options.armour

  for (const entry of entries) {
    if (entry.count === 0) continue
    const type = entry.component?.type

    if (type?.id === ARMOUR_COMPONENT_TYPE) {
      if (options.armour !== undefined) continue
      if (armour) return unresolved(0, 'a single armour design')
      armour = entry.component
    } else if (!providers.some(({ key }) => key === type?.key)) {
      fixed.push(entry)
    }
  }

  if (armour?.type?.id !== ARMOUR_COMPONENT_TYPE || !compatible(shipClass.source, armour)) return unresolved(0, 'armour design with size and cost')
  const source = shipClass.source || armour.source
  const rating = quantityOf(armour, 'armourRating')

  if (!(rating.value > 0) || rating.value > MAX_INT + 1) return unresolved(0, 'armour rating')
  const divisor = toInteger(floor(fromDouble(rating.value)))

  if (!divisor || divisor > MAX_INT) return unresolved(0, 'positive whole armour rating')
  let iterations = 0

  try {
    const bare = subtotal(fixed, source)

    if (!bare || !positive(bare.size)) return unresolved(0, 'non-armour hull with known size and cost from the selected race and save')
    const unitSize = fromDouble(armour.size.value)
    const unitCost = fromDouble(armour.cost)
    let size = bare.size
    let count = ZERO
    let before = count
    let steady = false
    let variable = []
    let previous = fixed

    while (iterations < maxPasses) {
      iterations++
      let fittings = bare
      let unchanged = true

      if (providers.length) {
        const state = { sizeHS: toNumber(size), entries: previous }
        const next = []

        for (const { key, fit } of providers) {
          const rows = fit(state)

          if (!Array.isArray(rows) || rows.some((row) => row?.component?.type?.key !== key)) return unresolved(iterations, 'replacement fittings of the requested type')
          next.push(...rows)
        }

        fittings = subtotal(next, source, bare)
        if (!fittings) return unresolved(iterations, 'replacement fittings with known size and cost from the selected race and save')
        unchanged = sameFit(next, variable)
        variable = next
      }

      const surfaceArea = Math.pow(Math.pow(toDouble(size) * 0.75 / Math.PI, 1 / 3), 2) * 4 * Math.PI
      const volume = layers * (surfaceArea / 4)
      const armourWidth = Math.max(1, Math.trunc(volume / layers))
      const nextCount = fromDouble(volume / divisor)
      // The size follows from the armour count while the fittings stay the same, so a count that returns after two passes swings for good. More armour never asks for less, which leaves only rounding to swing. Two unchanged passes show both counts to the replacement fittings before the size is accepted.
      const settled = unchanged && (equal(nextCount, count) || (steady && equal(nextCount, before)))

      if (armourWidth > MAX_INT) return unresolved(iterations, 'armour width in range')
      before = count
      count = nextCount
      steady = unchanged
      const armourSize = multiply(unitSize, count)

      size = add(fittings.size, armourSize)
      if (providers.length || (settled && iterations >= minimum)) {
        previous = [...fixed, ...variable, { component: armour, componentId: armour.id, count: toNumber(count) }]
      }
      if (settled && iterations >= minimum) {
        const armourCost = multiply(unitCost, count)
        const value = { sizeHS: toNumber(size), cost: toNumber(add(fittings.cost, armourCost)), layers, surfaceArea, armourWidth, armourCount: toNumber(count), armourCost: toNumber(armourCost), armourHS: toNumber(armourSize), entries: previous }

        return finish(iterations, value, rating, providers.length || entries !== shipClass.entries || options.armour !== undefined || requested !== shipClass.armourThickness)
      }
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return unresolved(iterations, 'hull figures within the decimal range')
  }

  return unresolved(iterations, 'stable hull within the pass limit')
}
