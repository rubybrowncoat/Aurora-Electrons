// The craft a planned class is to carry, against its hangar bays: which of them fit, what space is left, and the researched bays that would take them all. The fit itself is `bayFit`: one carrier pools the space of its bays, so only the whole size of a craft counts, and military and commercial bays exclude each other. Sizes and capacities are in hull spaces.
//
// A roster is plain data in the order the craft are loaded: `[{ type, id, count }]`, where a 'class' has its ship class id and an 'alternative' names a plan of the same record.

import { bayFit } from './bay-fit'
import { evaluatePlan, partsWith, researched } from './class-plan'
import { componentTotals, quantityOf } from './design-data'
import { combine, registerRule, unavailable, valueOrNull } from './provenance'
import { PACKAGE_STATUS, createTankPacker } from './tank-packing'

const FIT = 'design.bayFit'
const DOCKING = 'design.bayDocking'

registerRule({
  id: FIT,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipClass.Size, ParasiteCapacity, CommercialHangar', 'FCT_ShipDesignComponents.ComponentValue'],
  note: 'A carrier pools the space of its bays. Craft fit while their whole sizes come to no more than that space.',
})

registerRule({
  id: DOCKING,
  versions: ['3.3.x'],
  verification: 'estimated',
  note: 'A craft lands only on a carrier it has reached, and only while the undamaged bays still have space for the whole craft. A class design holds none of that.',
})

export const ROSTER_VERSION = 1
export const MAX_ROSTER = 30
export const MAX_CRAFT = 9999

// The class window lists larger craft only when asked to.
export const LISTED_HS = 20

export const BAY_KINDS = Object.freeze({ military: 43, commercial: 58 })
const BAY_TYPES = Object.freeze(Object.values(BAY_KINDS))

// ---- The stored roster -------------------------------------------------------------------------------------------------

const isCount = (value, most) => Number.isInteger(value) && value >= 1 && value <= most
const hasKeys = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))

// What is wrong with the roster of a record, `{ version, craft }`, as texts. There an alternative is named by its place among the plans, from 1.
export const rosterProblems = (roster, alternatives) => {
  if (!hasKeys(roster, ['version', 'craft']) || roster.version !== ROSTER_VERSION || !Array.isArray(roster.craft)) return ['The craft roster has a format this version cannot read.']
  const { craft } = roster

  if (craft.length > MAX_ROSTER) return [`List ${MAX_ROSTER} kinds of craft or fewer.`]
  if (craft.some((row) => !hasKeys(row, ['type', 'id', 'count']) || !isCount(row.count, MAX_CRAFT) || !(row.type === 'class' ? isCount(row.id, Number.MAX_SAFE_INTEGER) : row.type === 'alternative' && isCount(row.id, alternatives)))) return [`Each craft needs a ship class or an alternative of the plan, and a whole count of 1 to ${MAX_CRAFT}.`]

  return new Set(craft.map(({ type, id }) => `${type}:${id}`)).size === craft.length ? [] : ['List each craft once.']
}

// ---- Fit ---------------------------------------------------------------------------------------------------------------

// The bays of a finished fit: `hangars` as `bayFit` takes them, the kind (null for none, 'mixed' for both), their size and cost as results, and the names of what is not known.
export const baysOf = ({ status, missing, entries }) => {
  const bays = entries.filter(({ component }) => BAY_TYPES.includes(component.type.id))
  const hangars = bays.map(({ component, count }) => ({ typeId: component.type.id, count, damaged: 0, capacityHS: quantityOf(component, 'hangarHS').value }))
  const kinds = Object.keys(BAY_KINDS).filter((kind) => hangars.some(({ typeId }) => typeId === BAY_KINDS[kind]))
  const { sizeHS, cost } = componentTotals(bays).results

  return { entries: bays, hangars, kind: kinds.length > 1 ? 'mixed' : kinds[0] || null, sizeHS, cost, missing: status === 'resolved' ? bays.filter((_bay, index) => !(hangars[index].capacityHS > 0)).map(({ component }) => `hangar capacity of ${component.name}`) : missing }
}

// The most of `count` that pass `fits`, which holds for every smaller number once it holds for one.
const mostOf = (count, fits) => {
  let most = 0
  let above = count + 1

  while (above - most > 1) {
    const middle = Math.floor((most + above) / 2)

    if (fits(middle)) most = middle
    else above = middle
  }

  return most
}

const spaceOf = (craft) => bayFit([], craft).usedHS

export const takesRoster = ({ status }) => status === 'fits' || status === 'exact'

// The roster loaded into the bays of an evaluation (class-plan.js), craft after craft in its order. `craft` is `[{ key, name, sizeHS, count, missing, size }]`, with a size of null when it is not known and the reason in `missing`. `size` is the size as a result where it is worked out rather than stored.
//
// `status` judges the whole roster: 'empty', 'fits', 'exact' (no space left), 'oversized' (one craft is larger than all bays together), 'over-capacity', 'none' (no bays), 'unsupported' (military and commercial bays) or 'unknown'. Each row has the number `taken` aboard, null when that is not known, and the `reason` the others stay behind: 'none', 'unsupported', 'bays' (their capacity is not known), 'size' (the craft's is not), 'oversized', 'space' (a craft before it has no known size) or 'full', with the space left in `leftHS` while every size is known. `spareHS` is the capacity less the whole roster, below 0 when it does not fit. A figure that is not known is null.
//
// `fit`, of a row and of the whole roster, is whether it fits as a result, no stronger than the craft sizes it rests on.
//
// `docking` never has a value: a craft that fits is not thereby able to launch, land or recover.
export const packRoster = (evaluation, craft) => {
  const bays = baysOf(evaluation)
  const { hangars, kind } = bays
  const known = craft.filter(({ sizeHS }) => sizeHS !== null)
  const fixed = bays.missing.length ? 'bays' : kind === 'mixed' ? 'unsupported' : null
  const loaded = []
  let sized = true
  const judge = ({ sizeHS, count }) => {
    if (fixed) return { taken: null, reason: fixed }
    if (!kind) return { taken: 0, reason: 'none' }
    if (sizeHS === null) {
      sized = false
      return { taken: null, reason: 'size' }
    }
    if (bayFit(hangars, [{ sizeHS, count: 1 }]).status === 'oversized') return { taken: 0, reason: 'oversized' }
    if (!sized) return { taken: null, reason: 'space' }
    const taken = mostOf(count, (some) => bayFit(hangars, [...loaded, { sizeHS, count: some }]).status === 'fits')

    if (taken) loaded.push({ sizeHS, count: taken })

    return { taken, reason: taken < count ? 'full' : null, leftHS: bayFit(hangars, loaded).freeHS }
  }
  const judged = craft.map((row) => ({ ...row, spaceHS: row.sizeHS === null ? null : spaceOf([row]), leftHS: null, ...judge(row) }))
  const whole = fixed ? null : bayFit(hangars, known)
  const settled = whole && judged.every(({ taken }) => taken !== null)
  const missing = [...bays.missing, ...craft.flatMap((row) => (row.sizeHS === null ? row.missing : []))]
  const fitOf = (list, value) => (value === null ? unavailable({ rule: FIT, missing }) : combine({ rule: FIT, parts: Object.fromEntries(list.filter(({ size }) => size).map(({ key, name, size }) => [`size of ${name} (${key})`, size])), compute: () => value }))
  // What is taken depends on every craft loaded before, unless there are no bays or the craft alone is larger than all of them.
  const basisOf = ({ reason }, index) => (reason === 'none' ? [] : judged.slice(reason === 'oversized' ? index : 0, index + 1))
  const rows = judged.map((row, index) => ({ ...row, leftHS: settled ? row.leftHS : null, fit: fitOf(basisOf(row, index), row.taken === null ? null : row.taken === row.count) }))
  const { usedHS, freeHS } = settled ? bayFit(hangars, loaded) : { usedHS: null, freeHS: null }
  const statusOf = () => {
    if (!craft.length) return 'empty'
    if (fixed) return fixed === 'bays' ? 'unknown' : fixed
    if (!kind) return 'none'
    if (whole.status !== 'fits') return whole.status

    return !settled ? 'unknown' : whole.freeHS === 0 ? 'exact' : 'fits'
  }

  const status = statusOf()

  return {
    status,
    fit: fitOf(status === 'none' ? [] : known, status === 'unknown' || status === 'unsupported' ? null : status === 'empty' || takesRoster({ status })),
    bays,
    rows,
    capacityHS: whole ? whole.capacityHS : null,
    neededHS: known.length === craft.length ? spaceOf(craft) : null,
    usedHS,
    freeHS,
    spareHS: whole && known.length === craft.length ? whole.freeHS : null,
    missing,
    docking: unavailable({ rule: DOCKING, missing: ['the place and movement of the carrier and its craft', 'craft already aboard or on their way', 'damage to the bays'] }),
  }
}

// The rows `packRoster` takes from a roster on the page, where an alternative is named by the key of its fit. `carrier` is the key of the fit that is to carry them, `nameOf(id)` the name of a class, in this save or not.
export const craftOf = (roster, { classById, fits, carrier, nameOf }) => roster.map(({ type, id, count }) => {
  const fit = type === 'alternative' ? fits.find(({ key }) => key === id) : null
  const shipClass = type === 'class' ? classById.get(id) : null
  const name = fit ? fit.name : nameOf(id)
  const size = fit ? valueOrNull(fit.evaluation.figures.sizeHS) : shipClass ? shipClass.sizeHS : null
  const sizeHS = size > 0 ? size : null
  const missing = sizeHS !== null ? [] : fit ? fit.evaluation.missing : [shipClass ? `size of ${name}` : `${name}, which is not in this save`]

  return { key: `${type}:${id}`, type, id, name, count, sizeHS, size: fit && sizeHS !== null ? fit.evaluation.figures.sizeHS : null, missing, self: type === 'alternative' && id === carrier }
})

// ---- Packages ------------------------------------------------------------------------------------------------------------

const packers = new WeakMap()

// The packer of the researched bays of one kind, kept with the context of the race so that its tables are built once.
const packerOf = (context, kind) => {
  if (!packers.has(context)) packers.set(context, {})
  const kept = packers.get(context)

  if (!kept[kind]) kept[kind] = createTankPacker(researched(context, [BAY_KINDS[kind]]).map((component) => ({ component, id: component.id, name: component.name, hangarHS: component.quantities.hangarHS, sizeHS: component.size.value, cost: component.cost, crew: component.crew })), { capacity: 'hangarHS', tolerance: 0 })

  return kept[kind]
}

// The bays of one kind that take the whole roster and replace every bay of the plan, as `{ kind, packages, reason, missing }`: the lightest by HS and the cheapest by BP, one package when they are the same bays. `proved` holds for every goal it names. Each is the whole ship evaluated anew, `{ goals, picks, proved, plan, evaluation, packing }`, and is given only when the roster fits that finished ship.
//
// Without packages `reason` says why: 'empty', 'self' (the plan is among its own craft), 'unknown' (with `missing`), 'research', 'shell' (a hull without armour carries no military bays) or 'nothing' (no package found).
export const bayPackages = (plan, context, craft, kind) => {
  const nothing = (reason, missing = []) => ({ kind, packages: [], reason, missing })

  if (!craft.length) return nothing('empty')
  if (craft.some(({ self }) => self)) return nothing('self')
  const unknown = craft.flatMap(({ sizeHS, missing }) => (sizeHS === null ? missing : []))

  if (unknown.length) return nothing('unknown', unknown)
  const packer = packerOf(context, kind)

  if (!packer.catalogue.rows) return nothing('research')
  const found = new Map()

  for (const goal of ['lightest', 'cheapest']) {
    const { feasible, status, picks } = packer.pack(spaceOf(craft), goal)
    const key = picks.map(({ id, count }) => `${id}x${count}`).sort().join()
    const same = found.get(key)

    const proved = status === PACKAGE_STATUS.OPTIMAL

    if (same) {
      same.goals.push(goal)
      same.proved = same.proved && proved
    } else if (feasible) found.set(key, { goals: [goal], proved, picks: picks.map(({ component, count }) => ({ component, count })) })
  }

  const fitted = [...found.values()].map((item) => {
    const next = partsWith(plan, context, BAY_TYPES, item.picks)
    const evaluation = evaluatePlan(next, context)

    return { ...item, plan: next, evaluation, packing: packRoster(evaluation, craft) }
  })
  const packages = fitted.filter(({ packing }) => takesRoster(packing))

  if (packages.length || !fitted.length) return packages.length ? { kind, packages, reason: null, missing: [] } : nothing('nothing')
  const [{ packing }] = fitted

  return packing.missing.length ? nothing('unknown', packing.missing) : nothing(plan.noArmour && kind === 'military' ? 'shell' : 'nothing')
}
