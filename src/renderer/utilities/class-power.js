import { ZERO, add, fromDouble, multiply, subtract, toNumber } from './decimal'
import { COMPONENT_TYPES, compareSources, quantityOf } from './design-data'
import { STATUS, combine, envelope, registerRule, unavailable } from './provenance'
import { isPlannedReactor } from './reactor-design'

const POWER = 'design.classPower'

registerRule({
  id: POWER,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentTypeID', 'FCT_ShipDesignComponents.RechargeRate', 'FCT_ShipDesignComponents.ComponentValue'],
  units: 'power per 5 s',
  note: 'Peak demand adds the recharge rates of the fitted weapons. Spare power is the output of the fitted reactors less that demand.',
})

const column = (fit) => ({ total: ZERO, parts: { fit } })

const contribute = (side, component, count, index, name) => {
  const value = component.quantities[name]

  if (!Number.isFinite(value) || value < 0 || (component.source.origin !== 'imported' && !isPlannedReactor(component))) {
    side.parts[index] = unavailable({ rule: POWER, missing: [`verified power figure for ${component.name}`] })
    return
  }
  const figure = quantityOf(component, name)

  side.parts[index] = figure
  if (figure.value === null) return
  try {
    side.total = add(side.total, multiply(fromDouble(figure.value), fromDouble(count)))
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    side.parts[index] = unavailable({ rule: POWER, missing: [`valid power contribution from ${component.name}`] })
  }
}

const total = (side) => combine({ rule: POWER, parts: side.parts, compute: () => toNumber(side.total) })

const match = (value, stored) => {
  if (value === null || stored === null) return null
  if (value === stored) return 'exact'
  return Math.trunc(value) === stored ? 'truncated' : 'different'
}

// A supplied list is a proposed fit even when it contains the original entries. The saved figures are observations only. An absent set of saved rows cannot establish zero demand.
export const classPower = (shipClass, entries) => {
  const edited = entries !== undefined
  const rows = edited ? entries : shipClass.entries
  const missing = []
  const sources = shipClass.source ? [shipClass.source] : []
  const assumptions = edited ? ['The proposed fittings and counts are hypothetical.'] : []
  const fit = envelope({ rule: POWER, status: edited ? STATUS.ASSUMED : STATUS.CONFIRMED, value: true, units: '', inputs: { present: ['component types and counts'] }, assumptions })
  const weapons = column(fit)
  const reactors = column(fit)

  if (!rows || (!edited && !rows.length)) missing.push('class components')
  if (!shipClass.source) missing.push('class race and save')
  for (const [index, { component, componentId, count }] of (rows || []).entries()) {
    if (count === 0) continue
    const type = COMPONENT_TYPES[component?.type.id]

    if (!type) {
      missing.push(`component type of ${component?.name ?? componentId}`)
      continue
    }
    if (!Number.isFinite(count) || count < 0 || (type.damageAllocation !== 'armour' && !Number.isSafeInteger(count))) {
      missing.push(`count of ${component.name}`)
      continue
    }
    const source = component.source

    if (source.pinned || source.origin !== 'manual') {
      if (sources.some((other) => compareSources(other, source) !== 'same')) {
        missing.push(`a matching race and save for ${component.name}`)
        continue
      }
      if (!sources.some((other) => other.openId === source.openId && other.campaignId === source.campaignId && other.branchId === source.branchId)) sources.push(source)
    }
    if (type.key === 'reactor') contribute(reactors, component, count, index, 'powerOutput')
    else if (type.quantities.some(({ name }) => name === 'rechargeRate')) contribute(weapons, component, count, index, 'rechargeRate')
  }

  const invalid = missing.length ? unavailable({ rule: POWER, missing, assumptions }) : null
  const demand = invalid || total(weapons)
  const output = invalid || total(reactors)
  const spare = combine({ rule: POWER, parts: { output, demand }, compute: () => toNumber(subtract(reactors.total, weapons.total)) })
  const observed = { requiredPower: shipClass.requiredPower ?? null, reactorPower: shipClass.reactorPower ?? null }
  const matches = { demand: edited ? null : match(demand.value, observed.requiredPower), output: edited ? null : match(output.value, observed.reactorPower) }

  return { demand, output, spare, shortfall: spare.value === null ? null : spare.value < 0, observed, matches, edited }
}
