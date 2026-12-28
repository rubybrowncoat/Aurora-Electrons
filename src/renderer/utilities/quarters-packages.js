import { classCrew } from './class-crew'
import { ZERO, add, compare, floor, floorRatio, fromDouble, fromString, less, multiply, subtract, toNumber } from './decimal'
import { quantityOf } from './design-data'
import { ARMOUR_COMPONENT_TYPE } from './design-rules'
import { STATUS, combine, envelope, isAvailable, registerRule, unavailable } from './provenance'
import { PACKAGE_STATUS, createTankPacker } from './tank-packing'

const GAME = 'design.quartersFit'
const LIGHTEST = 'design.lightestQuarters'
const QUARTERS_COMPONENT_TYPE = 2
const FIVE_TONS = fromString('5')
const FIGURES = ['crewHoused', 'sizeHS', 'cost', 'crew']
const structure = ['FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentTypeID, ComponentValue, Size, Cost, Crew']

registerRule({
  id: GAME,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure,
  note: 'Each class update replaces the fitted crew quarters. Every quarters design in the game can be used, even without research. Designs are taken from the largest capacity down, each as many whole times as the remaining demand allows. One more of the smallest design covers any remainder. From five tons of demand upwards, only designs costing at least 1 BP are used.',
})

registerRule({
  id: LIGHTEST,
  versions: ['x'],
  verification: 'assumed',
  structure,
  note: 'The crew quarters that cover the demand in the fewest HS, then the fewest BP, then the fewest fittings.',
  assumptions: ['The lightest package is a planning choice. The next class update replaces it with the standard allocation.'],
})

const catalogues = new WeakMap()

// Designs of equal capacity keep the order of the catalogue.
const prepare = (catalogue) => {
  if (!catalogues.has(catalogue)) {
    const designs = catalogue.filter(({ type }) => type.id === QUARTERS_COMPONENT_TYPE).map((component) => ({ component, id: component.id, name: component.name, tons: component.quantities.crewHoused, sizeHS: component.size.value, cost: component.cost, crew: component.crew })).sort((a, b) => b.tons - a.tons)

    catalogues.set(catalogue, { designs, packer: createTankPacker(designs, { capacity: 'tons', tolerance: 0 }) })
  }

  return catalogues.get(catalogue)
}

const rowOf = ({ component, count }) => ({ component, componentId: component.id, count })

// Without any design a class update would fit nothing. An empty catalogue more likely means a failed read, so the package is unknown.
const gameFit = ({ designs }, demand) => {
  const unknown = designs.filter(({ tons, cost }) => !(tons > 0) || !Number.isFinite(cost))

  if (!designs.length || unknown.length) return { rows: null, missing: designs.length ? unknown.map(({ name }) => `capacity and cost of ${name}`) : ['a crew quarters design'] }
  const rows = []
  let left = fromString(demand)
  const offered = less(left, FIVE_TONS) ? designs : designs.filter(({ cost }) => cost >= 1)

  for (const [index, { component, tons }] of offered.entries()) {
    const capacity = fromDouble(tons)
    let count = floorRatio(left, capacity)

    if (index === offered.length - 1 && less(multiply(fromDouble(count), capacity), left)) count++
    if (count) {
      rows.push(rowOf({ component, count }))
      // Only whole tons come off the demand, even for a design of fractional capacity.
      left = subtract(left, floor(multiply(fromDouble(count), capacity)))
    }
  }

  return { rows, missing: [], proved: true }
}

const lightestFit = ({ designs, packer }, demand) => {
  const { excluded } = packer.catalogue

  if (!designs.length || excluded.length) return { rows: null, missing: designs.length ? excluded.map(({ name }) => `positive capacity and size, and cost, of ${name}`) : ['a crew quarters design'] }
  const pack = packer.pack(demand)

  return pack.feasible ? { rows: pack.picks.map(rowOf), missing: [], proved: pack.status === PACKAGE_STATUS.OPTIMAL } : { rows: null, missing: ['a crew quarters demand within range'] }
}

const FITS = Object.freeze({ game: gameFit, lightest: lightestFit })

// Quarters and armour without crew of their own cannot change the demand, so the slow crew calculation is not repeated while only they change.
const decidesDemand = ({ component }) => !component || component.crew !== 0 || (component.type.id !== QUARTERS_COMPONENT_TYPE && component.type.id !== ARMOUR_COMPONENT_TYPE)

const sameRows = (a, b) => a.length === b.length && a.every(({ component, count }, index) => component === b[index].component && count === b[index].count)

// The `quarters` option of sizeClassHull. `catalogue` is the list from loadQuartersDesigns. `choice` is 'game' for what a class update fits, or 'lightest'. Quarters with crew of their own raise the demand they answer, which can swing between two fits for good and leave the hull unresolved.
export const quartersProvider = (shipClass, { catalogue, plannedDeployment = shipClass.plannedDeployment, choice = 'game' }) => {
  const prepared = prepare(catalogue)
  let deciding = null
  let rows = null

  return ({ entries }) => {
    const next = entries.filter(decidesDemand)

    if (!deciding || !sameRows(next, deciding)) {
      const { quarters } = classCrew(shipClass, { entries: next, plannedDeployment })

      deciding = next
      rows = quarters.value === null ? null : FITS[choice](prepared, quarters.value).rows
    }

    return rows
  }
}

const packageOf = (rule, rows, parts, demand, tonsPerPerson) => {
  for (const { component } of rows) {
    for (const figure of FIGURES) parts[`${figure} of ${component.name} (${component.id})`] = quantityOf(component, figure)
  }

  return combine({
    rule,
    parts,
    inputs: { present: ['component counts'] },
    compute: () => {
      const total = (figure) => rows.reduce((sum, { component, count }) => add(sum, multiply(fromDouble(quantityOf(component, figure).value), fromDouble(count))), ZERO)
      const capacity = total('crewHoused')
      const required = demand === null ? null : fromString(demand)
      const covered = required && compare(capacity, required) >= 0

      return {
        requestedTons: demand,
        tons: toNumber(capacity),
        excessTons: required && (covered ? toNumber(subtract(capacity, required)) : 0),
        shortTons: required && (covered ? 0 : toNumber(subtract(required, capacity))),
        peopleHoused: tonsPerPerson?.m ? floorRatio(capacity, tonsPerPerson) : null,
        count: rows.reduce((sum, { count }) => sum + count, 0),
        sizeHS: toNumber(total('sizeHS')),
        cost: toNumber(total('cost')),
        crew: toNumber(total('crew')),
        entries: rows,
      }
    },
  })
}

const warningOf = (demand, fitted) => {
  if (!isAvailable(demand)) return { kind: 'unknown-demand', missing: demand.inputs.missing }
  if (!isAvailable(fitted)) return { kind: 'unknown-housing', missing: fitted.inputs.missing }

  const { tons, shortTons } = fitted.value

  return shortTons > 0 ? { kind: 'short-housing', demandTons: demand.value, capacityTons: tons, shortTons } : null
}

const sameWeight = (a, b) => a.sizeHS === b.sizeHS && a.cost === b.cost

// The fitted quarters beside the two packages for the same demand. Pass the entries of a sized hull, or none for the saved class. `fitted`, `game` and `lightest` are provenance results. Two lightest packages can differ in rows, so a package counts as lightest by its HS and BP. `warning` is null only when a known demand is covered.
export const describeQuarters = (shipClass, { catalogue, entries = shipClass.entries, plannedDeployment = shipClass.plannedDeployment }) => {
  const people = classCrew(shipClass, { entries, plannedDeployment })
  const demand = people.quarters
  const prepared = prepare(catalogue)
  const tonsPerPerson = people.effectiveEfficiency === null ? null : multiply(fromDouble(Math.max(3, plannedDeployment) ** (1 / 3)), fromDouble(people.effectiveEfficiency))
  const proposed = (rule, fit) => {
    if (!isAvailable(demand)) return unavailable({ rule, missing: demand.inputs.missing })
    const { rows, missing, proved } = fit(prepared, demand.value)

    if (!rows) return unavailable({ rule, missing })
    const parts = { 'crew quarters demand': demand }

    if (!proved) parts.proof = envelope({ rule, value: false, status: STATUS.ESTIMATED, assumptions: ['The package covers the demand but is not proved the lightest.'] })

    return packageOf(rule, rows, parts, demand.value, tonsPerPerson)
  }
  const held = {}
  const rows = []

  if (!entries) held['class components'] = null
  for (const entry of entries || []) {
    if (entry.count === 0) continue
    if (!entry.component) held[`component ${entry.componentId}`] = null
    else if (entry.component.type.id === QUARTERS_COMPONENT_TYPE) rows.push(entry)
  }
  if (isAvailable(demand)) held['crew quarters demand'] = demand

  const fitted = packageOf('component.additiveTotals', rows, held, demand.value, tonsPerPerson)
  const game = proposed(GAME, gameFit)
  const lightest = proposed(LIGHTEST, lightestFit)
  const compared = (a, b, test) => (isAvailable(a) && isAvailable(b) ? test(a.value, b.value) : null)
  const countsOf = ({ entries: list }) => list.map(({ component, count }) => `${component.id}x${count}`).sort().join()

  return {
    people,
    demand,
    fitted,
    game,
    lightest,
    fittedIsGame: compared(fitted, game, (a, b) => countsOf(a) === countsOf(b)),
    fittedIsLightest: compared(fitted, lightest, (a, b) => a.shortTons === 0 && sameWeight(a, b)),
    gameIsLightest: compared(game, lightest, (a, b) => a.shortTons === 0 && sameWeight(a, b)),
    warning: warningOf(demand, fitted),
  }
}
