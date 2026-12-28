import { loadComponentSource, loadOwnComponents, recomputedComponent } from './design-data'
import { shipReactorDesign } from './design-rules'
import { ofRule, registerRule, unavailable } from './provenance'
import { REACTOR_TECH_TYPES, loadRaceTech } from './race-tech'

const [TECH, BOOST] = REACTOR_TECH_TYPES
const PROPOSAL = 'design.reactorProposal'

registerRule({
  id: PROPOSAL,
  versions: ['3.3.x'],
  verification: 'assumed',
  structure: ['design.shipReactor', 'FCT_RaceTech.TechID', 'FCT_TechSystem.AdditionalInfo, AdditionalInfo2'],
  note: 'A proposed ship reactor uses a selected size and two researched levels. Its boost also determines the explosion chance.',
  assumptions: ['The proposed design has not been built.'],
})

// A rule name on a generic component is not proof of its output. Rebuild proposals from the selected levels whenever a scenario is reopened.
const proposals = new WeakMap()
export const isPlannedReactor = (component) => proposals.has(component)
export const reactorLevels = (component) => proposals.get(component) || null

export const loadReactorCatalogue = async (database, context, { source } = {}) => {
  const [origin, tech] = await Promise.all([source || loadComponentSource(database, context), loadRaceTech(database, context)])
  const reactors = await loadOwnComponents(database, context, { types: [18], source: origin })

  return Object.freeze({ source: origin, reactors, technology: tech.lines[TECH], boost: tech.lines[BOOST] })
}

const selected = (line, id) => id === undefined ? line.pick : line.levels.find((level) => level.id === id)

export const planReactor = (catalogue, { sizeHS, techId, boostId }) => {
  const tech = selected(catalogue.technology, techId)
  const boost = selected(catalogue.boost, boostId)

  if (!tech || !boost) return unavailable({ rule: PROPOSAL, missing: [!tech ? 'researched reactor technology' : 'researched power plant boost'] })

  const design = shipReactorDesign({ sizeHS, factor: tech.info, boost: boost.info, explosionChance: boost.info2 })

  if (!design.value) return unavailable({ rule: PROPOSAL, missing: design.inputs.missing })

  const { sizeHS: size, powerOutput, cost, crew, htk, explosionChance, maxExplosionSize, minerals, military } = design.value
  const component = recomputedComponent({
    id: `reactor:${tech.id}:${boost.id}:${size}`,
    name: `${tech.name.trim()} · ${size} HS · ×${boost.info}`,
    typeId: 18,
    sizeHS: size,
    cost,
    crew,
    htk,
    minerals,
    powerDemand: 0,
    flags: { military, noMaintFailure: false },
    quantities: { powerOutput, explosionChance, maxExplosionSize },
  }, { source: catalogue.source, rule: PROPOSAL })

  proposals.set(component, Object.freeze({ techId: tech.id, boostId: boost.id, factor: tech.info, boost: boost.info }))
  return ofRule({ rule: PROPOSAL, value: component, inputs: { present: [tech.name, boost.name, 'reactor size'] } })
}
