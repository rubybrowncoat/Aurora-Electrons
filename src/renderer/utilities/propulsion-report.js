import { makeReport, stat } from './design-export'
import { TONS_PER_HS } from './design-rules'
import { candidateId, finishedTons } from './design-search'
import { separatedNumber } from './math'
import { briefAdapter, normaliseBrief } from './mission-briefs'
import { STATUS, getRule, ofRule, registerRule, unavailable } from './provenance'
import { PROPULSION_TECH_TYPES } from './race-tech'
import { markHypothetical } from './tech-scenarios'

const SAVED = 'design.savedPropulsionFigures'

registerRule({
  id: SAVED,
  versions: getRule('design.classSize').versions,
  verification: STATUS.CONFIRMED,
  structure: ['FCT_ShipClass.Cost, Crew, FuelCapacity', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentValue, FuelEfficiency, EnginePowerMod'],
  note: 'Class cost, crew and fuel capacity are read as stored. Engine figures use the mounted components, with the fuel rate weighted by engine power.',
})

export const PROPULSION_COLUMNS = Object.freeze([
  { key: 'speed', label: 'Speed', unit: 'km/s' },
  { key: 'rangeBn', label: 'Full-power range', unit: 'bn km' },
  { key: 'enduranceDays', label: 'Cruise endurance', unit: 'days' },
  { key: 'burn', label: 'Full-power burn', unit: 'L/h' },
  { key: 'litres', label: 'Fuel capacity', unit: 'L' },
  { key: 'totalTons', label: 'Ship size', unit: 'tons' },
  { key: 'propulsionHS', label: 'Engines and tanks', unit: 'HS' },
  { key: 'share', label: 'Propulsion share', unit: '%' },
  { key: 'cost', label: 'Propulsion cost', unit: 'BP' },
  { key: 'crew', label: 'Propulsion crew', unit: '' },
  { key: 'count', label: 'Engines', unit: '' },
  { key: 'power', label: 'Engine power', unit: 'EP' },
  { key: 'thrust', label: 'Thrust modifier', unit: '×' },
  { key: 'fuelPerEph', label: 'Fuel rate', unit: 'L/EP hour' },
  { key: 'tankHS', label: 'Tanks', unit: 'HS' },
  { key: 'classCrew', label: 'Saved class crew', unit: '' },
  { key: 'classCost', label: 'Saved class cost', unit: 'BP' },
])

const fieldsOf = (row, selectedClass, assumptions) => {
  const { pinned, provenance } = row
  const engineRule = pinned || row.set.engine.id !== undefined ? SAVED : 'design.engineDesign'
  const figure = (value, rule, missing) => {
    const known = Number.isFinite(value)
    const result = known ? ofRule({ value, rule }) : unavailable({ rule, missing: [missing] })

    return stat(known ? value : null, pinned ? result : markHypothetical(result, assumptions))
  }
  const classTotal = (key) => figure(pinned ? selectedClass.stored[key] : null, SAVED, pinned ? `saved class ${key}` : `The propulsion set does not include ${key} for the rest of the ship`)

  return {
    speed: stat(row.speed, provenance.speed),
    rangeBn: stat(row.rangeBn, provenance.rangeBn),
    enduranceDays: stat(row.enduranceDays, provenance.enduranceDays),
    burn: stat(row.burn, provenance.burn),
    litres: pinned ? figure(row.litres, SAVED, 'saved fuel capacity') : provenance.tanks ? stat(row.litres, provenance.tanks) : figure(row.litres, 'design.packTanks', 'tank capacity'),
    totalTons: figure(pinned ? finishedTons(row.totalHS) : row.set.totalTons ?? row.totalHS * TONS_PER_HS, pinned ? 'design.classSize' : 'brief.setSize', 'ship size'),
    propulsionHS: figure(row.propulsionHS, 'design.propulsionShare', 'engine or tank size'),
    share: figure(row.share * 100, 'design.propulsionShare', 'ship or propulsion size'),
    cost: stat(row.cost, provenance.cost),
    crew: figure(row.crew, 'design.propulsionCrew', 'engine or tank crew'),
    count: figure(row.count, engineRule, 'engine count'),
    power: figure(row.power, engineRule, 'engine power'),
    thrust: figure(row.thrust, engineRule, 'thrust modifier for a single engine design'),
    fuelPerEph: figure(row.fuelPerEph, engineRule, 'fuel rate for powered engines'),
    tankHS: provenance.tanks ? stat(row.tankHS, provenance.tanks) : figure(row.tankHS, 'design.propulsionShare', 'tank size'),
    classCrew: classTotal('crew'),
    classCost: classTotal('cost'),
  }
}

const technologyOf = (resolution) => PROPULSION_TECH_TYPES.filter((type) => resolution[type]).map((type) => {
  const { level, kind, hypothetical, requested } = resolution[type]

  return { type, kind, hypothetical, requested, level: level ? { id: level.id, name: level.name, info: level.info, info2: level.info2 } : null }
})

export const propulsionReport = ({ outcome, rows, selectedClass = null, techResolution = {}, assumptions = [], brief = null }) => {
  const { input } = outcome.descriptor
  const hull = selectedClass ? { origin: 'Saved class', id: selectedClass.id, name: selectedClass.name } : { origin: 'Manual hull', tons: input.hullTons ?? input.hullHS * TONS_PER_HS }
  const technology = input.engine ? [] : technologyOf(techResolution)
  const origin = input.engine ? 'Saved engine' : assumptions.length ? 'Next tech' : 'Proposed'
  const alternatives = []
  let baseline = null

  for (const row of rows) {
    const fields = fieldsOf(row, selectedClass, assumptions)

    if (row.pinned) {
      const { id, name, sizeHS, fuel, engines, tanks, stored } = selectedClass

      const overLimit = input.maxTons != null && fields.totalTons.value > input.maxTons

      baseline = { id: `class:${id}`, name, origin: overLimit ? 'Saved class (over\u00A0limit)' : 'Saved class', inputs: { id, sizeHS, fuel, engines, tanks, speed: stored.speed, cost: stored.cost, crew: stored.crew, ...(input.maxTons != null ? { overLimit } : {}) }, fields }
    } else {
      const { engine, count, tanks, tankPackage } = row.set
      const name = `${count} × ${row.name}`

      alternatives.push({ id: candidateId(row.set), name, origin, inputs: { engine, count, tanks, tankPackage }, fields })
    }
  }

  return makeReport({
    kind: 'propulsion',
    outcome,
    scenario: { hull, technology },
    brief: brief && !briefAdapter.validate(brief).length ? { schema: briefAdapter.schema, ...normaliseBrief(brief) } : null,
    columns: PROPULSION_COLUMNS,
    baseline,
    rows: alternatives,
    assumptions: [...assumptions, ...(input.maxTons != null ? [`Finished limit: ${separatedNumber(input.maxTons)} tons including engines and fuel tanks.`] : []), selectedClass ? `Class: ${selectedClass.name}` : `Manual hull: ${separatedNumber(hull.tons)} tons without engines or fuel tanks`, `Cruise power: ${Number(((input.fraction ?? 1) * 100).toPrecision(8))}%. Propulsion cost and crew cover only the engines and tanks. Fuel capacity is the saved class capacity or the capacity of the proposed tanks.`],
  })
}

export const propulsionSummaryLines = ({ fields }, format) => {
  const part = (key, suffix, prefix = '') => {
    const value = fields[key].value

    return Number.isFinite(value) ? `${prefix}${format(Number(value.toPrecision(8)))}${suffix}` : ''
  }
  const line = (...parts) => parts.filter(Boolean).join('    ')
  const propulsion = line(part('propulsionHS', ' HS'), part('crew', ' crew'), part('cost', ' BP'))

  return [
    line(part('totalTons', ' tons'), part('classCrew', ' crew'), part('classCost', ' BP'), part('speed', ' km/s')),
    propulsion && `Engines and tanks: ${propulsion}`,
    line(part('power', ' EP'), part('burn', ' L/h at full power'), part('litres', ' L capacity')),
    line(part('rangeBn', ' bn km at full power', 'Range '), part('enduranceDays', ' days', 'Cruise endurance ')),
  ].filter(Boolean)
}
