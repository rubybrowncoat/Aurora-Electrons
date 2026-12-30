// Where the Propulsion Planner, the Class Planner and Shipyards meet: a propulsion set as an alternative of a class, an alternative as a class the yards can be judged against, and what a link says of a class or an alternative that the open save or the saved plans do not hold. The query keys are utilities/deep-links.js's, the records class-plans.js's, every figure of a planned class class-plan.js's, and the refit and yard rules refits.js's and shipyard-readiness.js's. Nothing here writes a record or a save.
//
// An edited class travels as its saved record, `{ plan, alternative, name }`, never as a list of parts. The record keeps inputs, so each page works the figures out again from the save that is open.

import { evaluatePlan, partsWith, planOf } from './class-plan'
import { PROPULSION_NAME } from './class-plan-view'
import { PLAN_NAME_LENGTH, alternativeNamed } from './class-plans'
import { cutText, linkTo } from './deep-links'
import { COMPONENT_FUEL_TANK, COMPONENT_TYPES, MINERALS } from './design-data'
import { STANDING } from './planner-links'
import { failureWords } from './provenance'
import { loadRefitComponents, planned } from './refits'
import { markHypothetical } from './tech-scenarios'

// ---- A class a link names ----------------------------------------------------------------------------------------------

// What the save says of a ship class ID the race's classes do not hold: a standing as planner-links.js gives one. The name of another race's class is not told.
export const loadClassStanding = async (database, { GameID, RaceID }, id) => {
  try {
    const [[row]] = await database.query('select FCT_ShipClass.ClassName, FCT_ShipClass.RaceID from FCT_ShipClass where FCT_ShipClass.GameID = :GameID and FCT_ShipClass.ShipClassID = :id', { replacements: { GameID, id } })

    if (!row) return { id, state: STANDING.MISSING, name: '', text: `The save has no ship class with the ID ${id}: the class was deleted, or the link comes from another save.` }
    if (row.RaceID !== RaceID) return { id, state: STANDING.OTHER_RACE, name: '', text: `The ship class ${id} belongs to another race, so it is not opened.` }

    return { id, state: STANDING.HELD, name: row.ClassName, text: '' }
  } catch (error) {
    return { id, state: STANDING.UNKNOWN, name: '', text: `The ship class ${id} could not be checked against the save (${failureWords(error)}).` }
  }
}

// ---- An alternative a link names ---------------------------------------------------------------------------------------

export const PLAN_LINK = Object.freeze({
  // Read, and where the link says it is, or the plan alone was named.
  HELD: 'held',
  // Found by its name at another place in the plan.
  MOVED: 'moved',
  RENAMED: 'renamed',
  REMOVED: 'removed',
  // The link itself does not say what to open.
  REFUSED: 'refused',
  // Several alternatives have the name.
  SHARED: 'shared',
  // No such plan of the race on this branch of the campaign.
  PLAN_MISSING: 'plan-missing',
  // Saved at a later game time than the open save.
  LATER: 'later',
  CLASS_MISSING: 'class-missing',
  // A part or a figure it needs is not in the save.
  UNRESOLVED: 'unresolved',
  UNREADABLE: 'unreadable',
  PENDING: 'pending',
})

const quoted = (name) => `"${cutText(name)}"`

// The class ID an alternative has on Shipyards, beside the numbers of the saved classes: another for each alternative a link can name, so that nothing kept for one is taken for another.
export const variantIdOf = ({ uuid, alternative, name }) => `variant:${uuid}:${alternative}:${name ?? ''}`
export const isVariantId = (id) => typeof id === 'string'

// The alternative `{ uuid, alternative, name }` (deep-links.js `queryClassPlan`) among the saved plans `{ entries, error }` (class-plans.js `readClassPlans`): { id (variantIdOf), state, applies, text, entry, position, name }. `position` and `name` are those it has now, null for a link to the plan alone. Only `held` and `moved` apply; any other state says why and names no other alternative as its stand-in.
export const planLinkState = ({ uuid, alternative, name }, { entries, error }) => {
  const id = variantIdOf({ uuid, alternative, name })
  const entry = entries.find((item) => item.uuid === uuid) || null
  const none = (state, text) => ({ id, state, applies: false, text, entry, position: null, name })

  if (error) return none(PLAN_LINK.UNREADABLE, `The saved class plans cannot be read (${error}), so the link is not opened.`)
  if (!entry) return none(PLAN_LINK.PLAN_MISSING, 'The class plan of the link is not among those saved for the race on this branch of the campaign. It was deleted, or it belongs to another race, campaign or branch.')
  if (entry.ahead) return none(PLAN_LINK.LATER, `The class plan ${quoted(entry.name)} was saved at a later game time than this save.`)
  if (alternative === null) return { id, state: PLAN_LINK.HELD, applies: true, text: '', entry, position: null, name: null }

  const { alternatives } = entry.payload
  const wanted = name ?? alternatives[alternative - 1]?.name
  const found = alternativeNamed(alternatives, alternative, wanted)

  if (!found) return none(PLAN_LINK.REMOVED, `The class plan ${quoted(entry.name)} no longer has ${name === null ? `an alternative ${alternative}` : `the alternative ${quoted(name)}`}.`)
  if (found.name !== wanted) return none(PLAN_LINK.RENAMED, `The class plan ${quoted(entry.name)} no longer has an alternative called ${quoted(wanted)}. It was renamed or removed, and ${quoted(found.name)} is in its place.`)
  if (found.shared && name !== null) return none(PLAN_LINK.SHARED, `Several alternatives of the class plan ${quoted(entry.name)} are called ${quoted(name)}, so the one meant cannot be told. Give each its own name.`)
  const moved = found.position !== alternative

  return { id, state: moved ? PLAN_LINK.MOVED : PLAN_LINK.HELD, applies: true, text: moved ? `The alternative ${quoted(found.name)} is now number ${found.position} of its plan.` : '', entry, position: found.position, name: found.name }
}

// ---- An alternative as a class for the yards ---------------------------------------------------------------------------

// The Class Planner on a class record of the yards: the saved class, or the alternative of its plan.
export const classPlannerLink = (shipClass) => linkTo.classPlanner(shipClass.hypothetical ? shipClass.plan : { class: shipClass.id })

const isSaved = (id) => typeof id === 'number'
const ENGINE_TYPE = Number(Object.keys(COMPONENT_TYPES).find((id) => COMPONENT_TYPES[id].key === 'engine'))

// The alternative a held link names as a class record of refits.js, read against the open save: `state` as `planLinkState` gives it, or `class-missing` or `unresolved` where the save lacks what the alternative needs. When it applies, `variant` is that record with `hypothetical: true`, `plan` (the values of a link back to it), `baseId` and `baseName` (null for a blank hull), `engines` ({ id, name, count }), `basis` (the result its figures rest on) and `undesigned` (the parts no design of the game stands for, as { id, name }), `components` the catalogue rows of its parts and `researched` whether the race has researched each that is designed. `context` is the plan context of the open save and `labelOf` names a class.
export const loadVariant = async (database, scope, state, context, labelOf = ({ name }) => name) => {
  const { entry, position, name } = state
  const plan = entry.payload.alternatives[position - 1]
  const base = plan.baseId === null ? null : context.classById.get(plan.baseId)
  const none = (reason, text) => ({ ...state, state: reason, applies: false, text, variant: null })

  if (base === undefined) return none(PLAN_LINK.CLASS_MISSING, `${entry.issues.find(({ type, id }) => type === 'class' && id === plan.baseId)?.name ?? `The class ${plan.baseId}`}, the saved class of the alternative ${quoted(name)}, is not a class of the race in this save.`)
  const evaluation = evaluatePlan(plan, context)

  if (evaluation.status !== 'resolved') return none(PLAN_LINK.UNRESOLVED, `The figures of the alternative ${quoted(name)} cannot be worked out in this save. Missing: ${evaluation.missing.join('; ')}.`)
  const { entries, figures, classification } = evaluation
  const counts = {}

  for (const { component, count } of entries) counts[component.id] = (counts[component.id] || 0) + count
  const read = await loadRefitComponents(database, scope, entries.map(({ component }) => component.id).filter(isSaved))
  const undesigned = entries.map(({ component }) => component).filter(({ id }) => !isSaved(id))
  const flags = Object.values(read.prototypes)
  const noMinerals = Object.fromEntries(MINERALS.map((mineral) => [mineral, null]))
  const own = Object.fromEntries(undesigned.map((component) => [component.id, Object.freeze({ id: component.id, name: component.name, typeId: component.type.id, cost: component.cost, minerals: component.minerals || noMinerals })]))
  const from = base ? labelOf(base) : null
  const title = `${name} (hypothetical, from ${from ?? 'a blank hull'})`
  const variant = Object.freeze({
    id: state.id,
    name: title,
    sizeHS: figures.sizeHS.value,
    cost: figures.costBP.value,
    crew: figures.crew.value,
    commercial: classification.commercial,
    obsolete: false,
    shippingLine: false,
    otherRace: false,
    prototype: flags.includes(true) ? true : flags.includes(null) ? null : false,
    counts: Object.freeze(counts),
    hypothetical: true,
    plan: Object.freeze({ plan: entry.uuid, alternative: position, name }),
    planName: entry.name,
    baseId: plan.baseId,
    baseName: from,
    engines: Object.freeze(entries.filter(({ component }) => component.type.id === ENGINE_TYPE).map(({ component, count }) => Object.freeze({ id: component.id, name: component.name, count }))),
    basis: markHypothetical(figures.costBP, planned({ name: title, hypothetical: true })),
    undesigned: Object.freeze(undesigned.map((component) => Object.freeze({ id: component.id, name: component.name }))),
  })
  const changed = entry.issues.filter(({ type, id }) => type === 'class' ? id === plan.baseId : id in counts || id === plan.armourId || plan.parts.some((part) => part.id === id))

  return { ...state, text: [state.text, ...changed.map(({ text }) => text)].filter(Boolean).join(' '), variant, components: Object.freeze({ ...read.components, ...own }), researched: read.researched }
}

// ---- A propulsion set as an alternative --------------------------------------------------------------------------------

const cutName = (name) => name.replace(/\s+/g, ' ').slice(0, PLAN_NAME_LENGTH).trim()

// The payload of a class plan (class-plans.js) that is `shipClass` with its engines and fuel tanks replaced by a propulsion set `{ engine, count, tanks }`; `engineName` names an engine that is not designed yet. An engine of the race goes in as the part it is. One that is not designed yet has no ID, and a plan keeps only what a manual part has: its size, BP, crew and type. Its power, fuel use and thermal signature have no place there, so the figures that need them stay unknown until the engine is designed in the game (`engineIsDesigned` tells the two apart).
export const engineIsDesigned = ({ engine }) => isSaved(engine.id)

export const propulsionPayload = (shipClass, set, engineName, context) => {
  const { engine, count, tanks } = set
  const designed = engineIsDesigned(set)
  const picks = [...(designed ? [{ component: engine, count }] : []), ...tanks.map((tank) => ({ component: tank, count: tank.count }))]
  const plan = partsWith(planOf(shipClass), context, [ENGINE_TYPE, COMPONENT_FUEL_TANK], picks)
  const manual = designed ? [] : [{ id: `engine-${engine.sizeHS}-${engine.thrust}`, name: cutName(engineName), typeId: ENGINE_TYPE, unit: 'hs', size: engine.sizeHS, count, cost: engine.cost, crew: engine.crew, powerDemand: null, military: !engine.commercial, minerals: Object.fromEntries(MINERALS.map((name) => [name, null])) }]

  return { name: cutName(`${shipClass.name} propulsion`), baseId: shipClass.id, alternatives: [{ ...plan, name: PROPULSION_NAME, manual }] }
}
