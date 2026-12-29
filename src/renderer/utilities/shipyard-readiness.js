// When each shipyard can start building a class, and how many it builds a year: as the yard stands, and after each kind of yard work (extra slipways, fixed capacity steps, continual growth to the class's size, a retool). A yard is followed as phases, each a state of the yard and the day it begins: now, after the activity in progress, after each step of an alternative. A start is the first day a phase that takes the class has a slipway free. The eligibility, the prices and the times are those of utilities/refits.js and utilities/shipyard-growth.js, and the time left of a running task is the Production Recap's. Every figure is a result of a registered rule (utilities/provenance.js), so a step with no known end leaves the start unavailable and names the step. Nothing here writes to the save.

import { TONS_PER_HS } from './design-rules'
import { platformAssignment } from './forward-repair'
import { ACTIVITY_MINERALS, activityMineralUse } from './legacy-consumption'
import { MINERALS } from './minerals'
import { admissionOf, shortOf } from './platform-paths'
import { finishDays } from './production'
import { combine, isAvailable, registerRule, sumResults, unavailable, valueOrNull } from './provenance'
import { REFIT_TASK_TYPES, figure, refitRate, retoolCost, retoolTime, takesClass, yardEligibility } from './refits'
import { CAPACITY_STEPS, CONTINUAL_ACTIVITY, RETOOL_ACTIVITY, SHIPYARD_TASK_TYPES, SHIPYARD_UPGRADE_TYPES, SLIPWAY_ACTIVITY, UPGRADE_UNIT_TONS, activityFinish, capacityStepPrice, continualPrice, continualTime, slipwayPrice, taskFinish, upgradeTime } from './shipyard-growth'
import { growsInCapacity } from './shipyard-types'
import { markHypothetical } from './tech-scenarios'

const VERSIONS = ['3.3.x']
const WORK = 'shipyardReadiness.work'
const START = 'shipyardReadiness.start'
const FIRST = 'shipyardReadiness.firstShip'
const YEARLY = 'shipyardReadiness.shipsPerYear'
const DRAW = 'shipyardReadiness.draw'
const REPAIR_TASK = 1
const SCRAP_TASK = 3
const AUTO_REFIT_TASK = 4
// What the start of a class that only the app holds rests on. All its parts are designs of the game: one that lacks a design has no day, because its research takes a time nothing here knows.
export const DESIGN_FIRST = 'The class is designed in the game today'
// The most slipways one comparison adds: each is a yard activity of its own.
export const MAX_EXTRA_SLIPWAYS = 20

registerRule({
  id: WORK,
  versions: VERSIONS,
  units: 'days',
  verification: 'estimated',
  structure: ['shipyardGrowth.slipwayPrice', 'shipyardGrowth.capacityStep', 'shipyardGrowth.continualPrice', 'refit.retool', 'production.shipyardUpgradeFinish', 'production.shipyardContinual', 'FCT_Shipyard.TaskType, PauseActivity'],
  note: 'The steps of an alternative in turn. A yard has one activity at a time, so its first step waits for the activity in progress and each later one for the step before it. A retool lists only classes that fit the capacity, so growth comes before it. Each step is priced and timed at the yard as the earlier steps leave it. Assigning a class to a yard with no tooled class is free and immediate.',
  assumptions: ['The activity in progress is left to finish and is not replaced.', 'The colony\'s rates do not change and its Duranium and Neutronium last.'],
})

registerRule({
  id: START,
  versions: VERSIONS,
  units: 'days',
  verification: 'estimated',
  structure: ['refit.yardEligibility', WORK, 'production.shipFinish', 'FCT_Shipyard.Slipways, TaskType, PopulationID, ParentShipID', 'FCT_ShipyardTask.ShipyardID, TaskTypeID, NumShips, Paused', 'FCT_Fleet.AssignedPopulationID'],
  note: 'The first day the yard takes the class with a slipway free. Slipway tasks run at their full rate during any slipway, capacity or retool activity, paused or not, and new ones can start. The old tooling holds until a retool completes, and a fixed capacity step counts only when it completes, while a continual upgrade adds capacity each construction period. A paused task keeps its slipway. An automatic refit takes the next ship of its class at the colony, so its slipway has no known release. A yard with more tasks than slipways has no start. A ship-based yard works only while its ship is assigned to the yard\'s colony. A batch whose class the yard stops listing after a retool ends with the ship in hand.',
  assumptions: ['A slipway that frees is given to the class at once.'],
})

registerRule({
  id: FIRST,
  versions: VERSIONS,
  units: 'days',
  verification: 'estimated',
  structure: [START, 'production.shipRate', 'FCT_ShipClass.Cost'],
  note: 'The day the first ship is complete: the start plus the class\'s cost over the colony\'s build rate for the class. The colony\'s stored components are not credited, which would shorten it.',
  assumptions: ['The minerals are in stock and the colony\'s rates do not change.'],
})

registerRule({
  id: YEARLY,
  versions: VERSIONS,
  units: 'ships/yr',
  verification: 'estimated',
  structure: ['production.shipRate', 'FCT_ShipClass.Cost', 'FCT_Shipyard.Slipways'],
  note: 'The ships of the class the yard completes a year once every slipway with a known release builds it: those slipways times the colony\'s build rate for the class over the class\'s cost. Each slipway works at the full rate of the class. A slipway held by a paused task or an automatic refit is not counted.',
  assumptions: ['The minerals are in stock and the colony\'s rates do not change.'],
})

registerRule({
  id: DRAW,
  versions: VERSIONS,
  units: '',
  verification: 'estimated',
  structure: [WORK, 'FCT_Population.Duranium, Neutronium'],
  note: 'What the yard work takes beside its build points: as much wealth as build points, and half as much Duranium and half as much Neutronium from the colony\'s stock. A continual upgrade pays for its last construction period in full, so it can take a little more.',
})

const NOW = figure({ rule: WORK, value: 0, present: ['the yard as it stands'], units: 'days' })
const total = (values) => Object.values(values).reduce((sum, value) => sum + value, 0)
const latest = (values) => Math.max(...Object.values(values))

// A figure worked out from `parts`, [label, result] pairs: `compute` over their values, as weak as the weakest of them. A part with no value leaves it unavailable, each gap under its part's label, so the step that lacks a date is named; a part with no label has named its gaps already.
const dated = (rule, parts, compute, units = 'days') => {
  const gaps = parts.flatMap(([label, result]) => (isAvailable(result) ? [] : result.inputs.missing.map((gap) => (label ? `${label}: ${gap}` : gap))))

  return gaps.length ? unavailable({ rule, missing: [...new Set(gaps)], units }) : combine({ rule, parts: Object.fromEntries(parts.map(([, result], index) => [`part ${index + 1}`, result])), compute, units })
}

// The whole tons of capacity a class needs. A decimal hull size can land a binary digit above an exact ton.
export const capacityFor = (shipClass) => Math.ceil(shipClass.sizeHS * TONS_PER_HS - 1e-9)

// The fixed steps that add at least `tons` with the least capacity above it, in the fewest steps, since the player orders each one. The small ones come first: each step raises the yard's rate for the next, so this is the quickest order of these steps. More and smaller steps could be done sooner.
export const capacityStepsFor = (tons) => {
  const steps = []
  let left = Math.ceil(tons / UPGRADE_UNIT_TONS) * UPGRADE_UNIT_TONS

  for (const step of [...CAPACITY_STEPS].reverse()) {
    while (left >= step.tons) {
      steps.unshift(step)
      left -= step.tons
    }
  }

  return steps
}

// The yard's activity in progress as { phases, after, unsupported, running }: `running` is { label, taskType, capacity (the tons it takes the yard to, null for one that adds none), end (its finish, a result), passes (the day a continual upgrade passes `need` tons before its end, a result, null for none), approx, paused }, null for no activity; `phases` the yard now and, where the activity ends, as it leaves the yard; `after` the phase an alternative's first step follows, whose start is unavailable while the activity has no known end; `unsupported` the name of an activity the rules do not cover. A continual upgrade that passes `need` tons on its way has a phase there too. A phase is { yard, start, approx }.
const activityPhases = (yard, need, modifiers) => {
  const now = { yard, start: NOW, approx: false }

  if (yard.taskType === 0) {
    return { phases: [now], after: now, unsupported: null, running: null }
  }

  const name = SHIPYARD_UPGRADE_TYPES[yard.taskType] || `Activity ${yard.taskType}`
  const step = CAPACITY_STEPS.find((candidate) => candidate.taskType === yard.taskType)
  const continual = yard.taskType === CONTINUAL_ACTIVITY
  const changes = step ? { capacity: yard.capacity + step.tons } : continual ? { capacity: Math.max(yard.capacity, yard.capacityTarget) } : yard.taskType === SLIPWAY_ACTIVITY ? { slipways: yard.slipways + 1 } : yard.taskType === RETOOL_ACTIVITY ? { tooledId: yard.retoolId ?? undefined } : null

  if (changes === null) {
    return { phases: [], after: null, unsupported: name, running: null }
  }

  const label = `${name} (in progress)`
  const endOf = (shape) => (shape.paused ? unavailable({ rule: WORK, missing: [`${label}: paused, with no end`] }) : dated(WORK, [[label, activityFinish(modifiers, shape).result]], total))
  const after = { yard: { ...yard, ...changes, taskType: 0, retoolId: null, requiredBP: 0, completedBP: 0, paused: false }, start: endOf(yard), approx: continual }
  const running = { label: name, taskType: yard.taskType, capacity: changes.capacity ?? null, end: after.start, passes: null, approx: continual, paused: yard.paused }

  if (yard.paused) {
    return { phases: [now], after, unsupported: null, running }
  }

  const passing = continual && need > yard.capacity && need < yard.capacityTarget ? [{ yard: { ...yard, capacity: need }, start: endOf({ ...yard, capacityTarget: need }), approx: true }] : []

  return { phases: [now, ...passing, after], after, unsupported: null, running: { ...running, passes: passing.length ? passing[0].start : null } }
}

const taskLabel = (task) => `${SHIPYARD_TASK_TYPES[task.taskType] || `Task ${task.taskType}`} of ${task.className || task.name || 'a ship'}`

// When a running task leaves its slipway over `phases`, as { result, cut, ends, label }: the Recap's time left for the whole batch. Where the yard stops listing the class of a build or a refit before the batch is done, no later ship of it starts, and the slipway frees with the ship then in hand; `cut` is then { task, ships }, the ships of the batch left unbuilt (null for an automatic refit, which has no count), and `ends` the index of the phase that ends the batch (null for none).
const releaseOf = (task, phases, modifiers, context) => {
  const label = taskLabel(task)
  const whole = task.paused ? unavailable({ rule: START, missing: [`${label}: paused, so its slipway stays taken`] }) : dated(START, [[label, taskFinish(modifiers, task).result]], total)
  const automatic = task.taskType === AUTO_REFIT_TASK
  const repeats = automatic || task.hulls > 1

  if (task.paused || !repeats) {
    return { result: whole, cut: null, ends: null, label }
  }

  const made = task.taskType === REPAIR_TASK || task.taskType === SCRAP_TASK ? null : context.classesById[REFIT_TASK_TYPES.includes(task.taskType) ? task.refitId : task.classId]
  const listed = (phase) => takesClass(yardEligibility(phase.yard, made, 'build', context))
  const ends = made ? phases.findIndex((phase, index) => index > 0 && phase.yard.tooledId !== phases[0].yard.tooledId && !listed(phase)) : -1
  const end = phases[ends]

  if (!end || !isAvailable(end.start) || !isAvailable(whole)) {
    return { result: automatic ? unavailable({ rule: START, missing: [`${label}: when it runs out of ships to refit`] }) : whole, cut: null, ends: null, label }
  }

  const first = taskFinish(modifiers, { ...task, hulls: 1 }).result
  const each = taskFinish(modifiers, { ...task, remaining: task.totalBP, hulls: 1 }).result
  const later = Math.max(0, Math.ceil((end.start.value - first.value) / each.value))

  if (!automatic && later >= task.hulls - 1) {
    return { result: whole, cut: null, ends: null, label }
  }

  return { result: dated(START, [['', end.start], [label, first], [label, each]], (parts) => parts['part 2'] + later * parts['part 3']), cut: { task, ships: automatic ? null : task.hulls - 1 - later }, ends, label }
}

// When a yard with `slipways` slipways can take one more task, as { result, release }: now, or once enough of the running tasks are done, `release` being the last of those, one no retool cuts short before one it does on the same day. The releases with no known day are left out while enough others are known, so the day is the latest it can be.
const slipwayFree = (releases, slipways) => {
  const waits = releases.length - slipways + 1

  if (waits <= 0) {
    return { result: NOW, release: null }
  }

  const known = releases.filter(({ result }) => isAvailable(result)).sort((a, b) => a.result.value - b.result.value || Number(a.cut !== null) - Number(b.cut !== null))

  if (known.length < waits) {
    return { result: unavailable({ rule: START, missing: [...new Set(releases.flatMap(({ result }) => (isAvailable(result) ? [] : result.inputs.missing)))] }), release: null }
  }

  return { result: dated(START, known.slice(0, waits).map(({ result }) => ['', result]), latest), release: known[waits - 1] }
}

// Why a yard does not take the class, as { text, subject }. A capacity too small is marked `kind: 'capacity'`.
const reasonsOf = (eligibility) => {
  if (eligibility.state === 'retool') {
    return (eligibility.tooling.kind === 'unassigned' ? ['The yard has no tooled class'] : eligibility.tooling.failed).map((text) => ({ text, subject: 'yard' }))
  }

  return eligibility.blockers.map((text) => ({ text, subject: eligibility.yardBlockers.includes(text) ? 'yard' : 'class', ...(text === eligibility.capacityBlocker ? { kind: 'capacity' } : {}) }))
}

// The reasons of the yard as it is now, then those only its running activity leaves. A capacity too small is always the present one, with `need`, `capacity` and the `upgrade` that is raising it (null for none).
const presentReasons = ({ yard, need, running }, now, later) => {
  const present = takesClass(now) ? [] : reasonsOf(now)
  const added = reasonsOf(later).filter((reason) => !present.some(({ text, kind }) => text === reason.text || (kind && kind === reason.kind)))
  const retooled = running !== null && running.taskType === RETOOL_ACTIVITY

  return [...present, ...added.map((reason) => (retooled ? { ...reason, text: `After the retool in progress: ${reason.text}` } : reason))].map((reason) => (reason.kind === 'capacity' ? { ...reason, need, capacity: yard.capacity, upgrade: running && running.capacity !== null ? running : null } : reason))
}

// The first day the class can be laid down over `phases`: { state ('now', 'dated', 'undated' or 'blocked'), start, approx, limited (the class is taken only until a later phase), at (the index of the phase it starts in), wait (the days from that phase to a free slipway and the task waited for, null for none), held (why each slipway with no known release has none: 'paused', 'automatic' for an automatic refit, or 'unknown'), cuts, reasons }. A day after the yard stops taking the class is no start, and neither is one that may be after it.
const startOver = ({ phases, tasks, shipClass, modifiers, context, situation }) => {
  const verdicts = phases.map((phase) => yardEligibility(phase.yard, shipClass, 'build', context))
  const releases = tasks.map((task) => releaseOf(task, phases, modifiers, context))
  const cuts = releases.flatMap(({ cut }) => (cut ? [cut] : []))
  const held = tasks.filter((_, index) => !isAvailable(releases[index].result)).map((task) => (task.paused ? 'paused' : task.taskType === AUTO_REFIT_TASK ? 'automatic' : 'unknown'))
  const none = { approx: false, limited: false, at: null, wait: null, held, cuts, reasons: [] }
  const candidates = []
  let closes = false

  phases.forEach((phase, index) => {
    if (!takesClass(verdicts[index])) {
      return
    }

    const end = phases.find((_, later) => later > index && !takesClass(verdicts[later]))
    const { result, release } = slipwayFree(releases, phase.yard.slipways)
    const start = dated(START, [['', phase.start], ['', result]], latest)
    const waits = isAvailable(start) && start.value > phase.start.value
    const candidate = { start, approx: phase.approx && !waits, limited: Boolean(end), at: index, wait: waits ? { label: release.label, ends: release.ends, time: dated(START, [['', phase.start], ['', start]], (parts) => parts['part 2'] - parts['part 1']) } : null }

    if (!end || !isAvailable(start) || start.value === 0) {
      candidates.push(candidate)
    } else if (!isAvailable(end.start)) {
      candidates.push({ start: unavailable({ rule: START, missing: end.start.inputs.missing }) })
    } else if (start.value < end.start.value) {
      candidates.push(candidate)
    } else {
      closes = true
    }
  })

  const first = candidates.filter(({ start }) => isAvailable(start)).sort((a, b) => a.start.value - b.start.value)[0]
  // A slipway freed by the retool that ends its batch waits for that retool, so the start is in the phase the retool opens, though an earlier one takes the class too.
  const ends = first?.wait?.ends ?? null
  const found = (ends !== null && candidates.find(({ at, start }) => at === ends && isAvailable(start) && start.value === first.start.value)) || first

  if (found) {
    return { ...none, state: found.start.value === 0 ? 'now' : 'dated', ...found }
  }

  const gaps = [...candidates.flatMap(({ start }) => start.inputs.missing), ...verdicts.filter(({ state }) => state === 'unknown' || state === 'unsupported').flatMap(({ result }) => result.inputs.missing)]

  if (gaps.length) {
    return { ...none, state: 'undated', start: unavailable({ rule: START, missing: [...new Set(gaps)] }) }
  }

  const reasons = presentReasons(situation, verdicts[0], verdicts[verdicts.length - 1])

  return { ...none, state: 'blocked', start: null, reasons: closes ? [{ text: 'No slipway frees before the yard stops taking the class', subject: 'yard' }, ...reasons] : reasons }
}

// A plan of yard work: the phases so far, the steps that opened them, the phase the next one follows and the index of the one the activity in progress leaves (`from`).
const planFrom = ({ phases, after }) => {
  const all = phases.includes(after) ? phases : [...phases, after]

  return { phases: all, steps: [], after, from: all.length - 1 }
}

const withStep = (plan, { kind, label, tons = null, price, time, yard, approx = false }) => {
  const start = dated(WORK, [['', plan.after.start], [label, time]], total)
  const phase = { yard, start, approx: plan.after.approx || approx }

  return { phases: [...plan.phases, phase], steps: [...plan.steps, { kind, label, tons, price, time, approx, opens: plan.phases.length }], after: phase, from: plan.from }
}

const withSlipways = (plan, count, { modifiers, operations }) => {
  let next = plan

  for (let added = 0; added < count; added++) {
    const { yard } = next.after
    const price = slipwayPrice({ yard, operations })

    next = withStep(next, { kind: 'slipway', label: SHIPYARD_UPGRADE_TYPES[SLIPWAY_ACTIVITY], price, time: upgradeTime(modifiers, yard, SLIPWAY_ACTIVITY, price).result, yard: { ...yard, slipways: yard.slipways + 1 } })
  }

  return next
}

const withSteps = (plan, need, { modifiers, operations }) => capacityStepsFor(need - plan.after.yard.capacity).reduce((next, step) => {
  const { yard } = next.after
  const price = capacityStepPrice({ yard, step, operations })

  return withStep(next, { kind: 'capacity', label: SHIPYARD_UPGRADE_TYPES[step.taskType], tons: step.tons, price, time: upgradeTime(modifiers, yard, step.taskType, price).result, yard: { ...yard, capacity: yard.capacity + step.tons } })
}, plan)

const withContinual = (plan, need, { modifiers, operations }) => {
  const { yard } = plan.after
  const price = continualPrice({ yard, target: need, operations })

  return withStep(plan, { kind: 'continual', label: SHIPYARD_UPGRADE_TYPES[CONTINUAL_ACTIVITY], tons: need - yard.capacity, price, time: continualTime(modifiers, yard, need, price).result, yard: { ...yard, capacity: need }, approx: true })
}

const toolingPrice = (yard, eligibility, shipClass, operations) => retoolCost({ tooling: eligibility.tooling.tooled, target: shipClass, refit: eligibility.tooling.refit, slipways: yard.slipways, operations: valueOrNull(operations) })

const assignment = (price) => ({ kind: 'assign', label: 'Assign the class', price, time: figure({ rule: WORK, value: 0, present: ['a free and immediate assignment'], units: 'days' }) })

// The retool a yard still needs once the plan is done, if any.
const withRetool = (plan, shipClass, { modifiers, operations, context }) => {
  const { yard } = plan.after
  const eligibility = yardEligibility(yard, shipClass, 'build', context)

  if (eligibility.state !== 'retool') {
    return plan
  }

  const { kind, cost } = toolingPrice(yard, eligibility, shipClass, operations)
  const work = kind === 'immediate' ? assignment(cost) : { kind: 'retool', label: SHIPYARD_UPGRADE_TYPES[RETOOL_ACTIVITY], price: cost, time: retoolTime(modifiers, yard, cost) }

  return withStep(plan, { ...work, yard: { ...yard, tooledId: shipClass.id } })
}

// A free assignment is no activity, so it needs no wait for the one in progress: from the first phase whose yard lists the class for one, the yard is tooled for it. Returns the plan unchanged where no phase does.
const withAssignment = (plan, shipClass, { operations, context }) => {
  const from = plan.phases.findIndex(({ yard }) => {
    const eligibility = yardEligibility(yard, shipClass, 'build', context)

    return eligibility.state === 'retool' && toolingPrice(yard, eligibility, shipClass, operations).kind === 'immediate'
  })

  if (from < 0) {
    return plan
  }

  const { tooledId } = plan.phases[from].yard
  const { cost } = toolingPrice(plan.phases[from].yard, yardEligibility(plan.phases[from].yard, shipClass, 'build', context), shipClass, operations)
  const phases = plan.phases.map((phase, index) => (index >= from && phase.yard.tooledId === tooledId ? { ...phase, yard: { ...phase.yard, tooledId: shipClass.id } } : phase))

  return { phases, steps: [{ ...assignment(cost), approx: false, opens: from }], after: phases[phases.length - 1], from: plan.from }
}

const sumOr = (rule, results, units) => (results.length ? sumResults({ rule, results, units }) : figure({ rule, value: 0, present: ['no yard work'], units }))

// The cost of an alternative's steps: { price (the build points), days (the yard work's own days, without the wait for the activity in progress), wealth, minerals, short (what the colony's stock lacks of them now, null while either is not known) }.
const workOf = (steps, stock) => {
  const price = sumOr(WORK, steps.map((step) => step.price), 'BP')
  const days = steps.length ? dated(WORK, steps.map((step) => [step.label, step.time]), total) : NOW
  const wealth = combine({ rule: DRAW, parts: { 'the build points of the yard work': price }, compute: total, units: 'wealth' })
  const minerals = combine({ rule: DRAW, parts: { 'the build points of the yard work': price }, compute: (values) => Object.fromEntries(MINERALS.map(({ name }) => [name, ACTIVITY_MINERALS.includes(name) ? activityMineralUse(total(values)) : 0])), units: 'units' })

  return { price, days, wealth, minerals, short: shortOf(valueOrNull(minerals), stock) }
}

// What the start of an alternative waits for, in order, then the work it does not wait for (`later`), whenever that completes: the activity in progress ({ kind: 'activity', label, capacity, time, approx }, `capacity` the tons it has reached by then, null for one that adds none), the steps of the plan and the wait for a slipway ({ kind: 'wait', label, time }). The times of those before the start add up to it. `from` is the index of the phase the activity leaves the yard in, `pending` whether an alternative with no start waits for the activity.
const legsOf = ({ plan, running, from, at, wait, pending }) => {
  const works = plan.steps.some(({ kind }) => kind !== 'assign')
  const activity = (index, later) => ({ kind: 'activity', label: running.label, capacity: running.capacity === null ? null : plan.phases[index].yard.capacity, time: plan.phases[index].start, approx: running.approx, later })
  const isLater = ({ opens }) => at !== null && opens > at
  const legs = []

  if (running && (at === null ? works || pending : at > 0)) {
    legs.push(activity(at === null ? from : Math.min(at, from), false))
  }

  legs.push(...plan.steps.filter((step) => !isLater(step)).map((step) => ({ ...step, later: false })))

  if (wait) {
    legs.push({ kind: 'wait', label: wait.label, time: wait.time, approx: false, later: false })
  }

  if (running && works && at !== null && at < from) {
    legs.push(activity(from, true))
  }

  return [...legs, ...plan.steps.filter(isLater).map((step) => ({ ...step, later: true }))]
}

export const ALTERNATIVES = Object.freeze(['standing', 'slipways', 'steps', 'continual', 'retool'])

// The chain of one yard to `shipClass`: { yard, state, blockers, tasks, need, alternatives, best }. `state` and `blockers` ({ text, subject: 'yard', 'class' or 'colony' }) are what the yard is to the class today, `need` the tons the class takes, and `best` the alternative that starts first, null when none has a day. An alternative is { key (one of ALTERNATIVES), state ('now', 'design' (as soon as a hypothetical class is designed in the game: such a class never starts 'now'), 'dated', 'undated', 'blocked' or 'unneeded'), start, first, perYear (results, null where there is none; `perYear` only for a start with a day), slipways (those `perYear` counts), held (as startOver gives it: the slipways it does not count), approx, limited, cuts, reasons (a capacity too small also has kind 'capacity', need, capacity and upgrade), upgrade (the activity that makes growth unneeded, null for none), steps, legs (legsOf), work }. An alternative with a step that has no known end has no day, whatever the yard can do meanwhile. `parent`: the ship that carries a ship-based yard, a row of loadYardParents. `colony`: { stock, minerals } of loadPlatformSources and `modifiers` its production modifiers; `operations` shipyardOperations's result; `extraSlipways` how many the slipway alternative adds.
export const yardReadiness = ({ yard, parent = null, shipClass, extraSlipways = 1, colony = {}, modifiers, operations, components, researched = null, context }) => {
  const env = { modifiers, operations, context }
  const today = yardEligibility(yard, shipClass, 'build', context)
  const need = capacityFor(shipClass)
  const rate = refitRate(modifiers, shipClass)
  const cost = shipClass.cost > 0 ? shipClass.cost : null
  const oneShip = finishDays({ rule: FIRST, rate, remaining: cost, remainingName: 'the class\'s cost above 0' }).result
  const undesigned = shipClass.undesigned || []
  const existing = undesigned.length ? { ...shipClass, counts: Object.fromEntries(Object.entries(shipClass.counts).filter(([id]) => !undesigned.some((part) => part.id === id))) } : shipClass
  const admission = admissionOf({ shipClass: existing, components, researched, stock: colony.stock, hulls: 1, wording: (name, held, needed) => `The race has not researched ${name}: the colony holds ${held} of the ${needed} a ship needs` })
  const stockBlockers = admission.blockers.map((text) => ({ text, subject: 'colony' }))
  const activity = activityPhases(yard, need, modifiers)
  const none = { start: null, first: null, perYear: null, slipways: null, approx: false, limited: false, cuts: [], reasons: [], steps: [], legs: [], held: [], upgrade: null, work: workOf([], colony.minerals) }
  const situation = { yard, need, running: activity.running }
  const assignment = yard.shipBased ? platformAssignment(yard, parent) : 'assigned'
  const away = assignment === 'elsewhere' ? [{ text: 'The ship that carries the yard is not assigned to its colony', subject: 'yard' }] : []
  // Which start a yard with more tasks than slipways would have is not established.
  const unsettled = [...undesigned.map(({ name }) => `research of ${name}`), ...(yard.tasks > yard.slipways ? [`${yard.tasks} tasks on ${yard.slipways} ${yard.slipways === 1 ? 'slipway' : 'slipways'}: when the yard takes another`] : []), ...(assignment === 'unknown' ? ['the colony the yard\'s ship is assigned to'] : [])]
  const undated = (key, missing) => ({ ...none, key, state: 'undated', start: unavailable({ rule: START, missing }) })
  const blocked = (key, reasons) => ({ ...none, key, state: 'blocked', reasons })
  const yearly = (slipways) => (cost === null ? unavailable({ rule: YEARLY, missing: ['the class\'s cost above 0'], units: 'ships/yr' }) : combine({ rule: YEARLY, parts: { 'the build rate': rate }, compute: (values) => values['the build rate'] * slipways / cost, inputs: { present: ['the class\'s cost', 'the yard\'s slipways'] }, units: 'ships/yr' }))

  const evaluate = (key, plan) => {
    // A free assignment waits for nothing, so only the other steps can leave the chain open. A class the yard makes no progress on has no start either.
    const open = [...unsettled, ...(plan.steps.some(({ kind }) => kind !== 'assign') && !isAvailable(plan.after.start) ? plan.after.start.inputs.missing : isAvailable(oneShip) ? [] : oneShip.inputs.missing)]
    const found = startOver({ phases: plan.phases, tasks: yard.taskRows, shipClass, modifiers, context, situation })
    const verdict = open.length && found.state !== 'blocked' ? { ...found, state: 'undated', start: unavailable({ rule: START, missing: [...new Set([...(isAvailable(found.start) ? [] : found.start.inputs.missing), ...open])] }), approx: false, at: null, wait: null } : found
    // The yard as the last phase with a known day leaves it.
    const last = plan.phases.filter(({ start }) => isAvailable(start)).pop().yard
    const lasting = (verdict.state === 'now' || verdict.state === 'dated') && takesClass(yardEligibility(last, shipClass, 'build', context))

    const { at, wait, state, start, ...rest } = verdict
    const assumed = shipClass.hypothetical && !undesigned.length ? [DESIGN_FIRST] : []
    const slipways = last.slipways - verdict.held.length
    const legs = legsOf({ plan, running: activity.running, from: plan.from, at, wait, pending: verdict.state === 'undated' && !takesClass(today) })

    return { ...none, ...rest, key, state: state === 'now' && shipClass.hypothetical ? 'design' : state, start: markHypothetical(start, assumed), first: start && markHypothetical(dated(FIRST, [['', start], ['One ship', oneShip]], total), assumed), perYear: lasting ? markHypothetical(yearly(slipways), assumed) : null, slipways: lasting ? slipways : null, steps: plan.steps, legs, work: workOf(plan.steps, colony.minerals) }
  }

  const alternativesOf = () => {
    if (stockBlockers.length || away.length) {
      return ALTERNATIVES.map((key) => blocked(key, [...stockBlockers, ...away]))
    } else if (activity.unsupported) {
      return ALTERNATIVES.map((key) => undated(key, [`${activity.unsupported} (in progress): the rules for what the yard can do meanwhile`]))
    } else if (admission.missing.length) {
      return ALTERNATIVES.map((key) => undated(key, admission.missing))
    }

    const standing = evaluate('standing', { phases: activity.phases, steps: [], after: activity.after, from: activity.phases.length - 1 })
    const base = withAssignment(planFrom(activity), shipClass, env)
    const settled = yardEligibility(base.after.yard, shipClass, 'build', context)
    const grown = yardEligibility({ ...base.after.yard, capacity: Math.max(base.after.yard.capacity, need) }, shipClass, 'build', context)
    const fixed = yard.shipBased ? [{ text: 'A ship-based yard cannot be modified', subject: 'yard' }] : grown.state === 'ineligible' ? reasonsOf(grown) : []
    const rest = (build) => ALTERNATIVES.slice(1).map((key) => build(key))

    if (fixed.length) {
      return [standing, ...rest((key) => blocked(key, fixed))]
    } else if (settled.state === 'unknown' || settled.state === 'unsupported') {
      return [standing, ...rest((key) => undated(key, settled.result.inputs.missing))]
    }

    const small = settled.state === 'ineligible'
    const fits = takesClass(settled)
    const tooSmall = () => presentReasons(situation, today, settled)
    const unneeded = (key) => ({ ...none, key, state: 'unneeded', upgrade: yard.capacity < need && !takesClass(today) ? activity.running : null })
    const growth = (key, grow) => (!small ? unneeded(key) : growsInCapacity(yard.type) ? evaluate(key, withRetool(grow(base), shipClass, env)) : blocked(key, tooSmall()))

    return [
      standing,
      small ? blocked('slipways', tooSmall()) : evaluate('slipways', withSlipways(withRetool(base, shipClass, env), extraSlipways, env)),
      growth('steps', (plan) => withSteps(plan, need, env)),
      growth('continual', (plan) => withContinual(plan, need, env)),
      small ? blocked('retool', tooSmall()) : fits && !base.steps.length ? unneeded('retool') : evaluate('retool', withRetool(base, shipClass, env)),
    ]
  }

  const alternatives = alternativesOf()
  const ranked = alternatives.filter(({ state }) => state === 'now' || state === 'design' || state === 'dated').sort((a, b) => a.start.value - b.start.value || (valueOrNull(a.work.price) ?? Infinity) - (valueOrNull(b.work.price) ?? Infinity))

  return { yard, state: today.state, blockers: [...stockBlockers, ...away, ...(takesClass(today) ? [] : presentReasons(situation, today, today))], tasks: yard.taskRows, need, alternatives, best: ranked[0] || null }
}

const rankOf = (row) => (row.best ? 0 : row.alternatives.some(({ state }) => state === 'undated') ? 1 : 2)

// Every yard's chain to a class, the earliest start first, then the yards with no known day, then those that cannot take it. `colonies` and `modifiersOf` are by PopulationID, `parents` the ships that carry yards, as loadYardParents reads them.
export const classReadiness = ({ yards, parents = null, colonies, modifiersOf, ...inputs }) => yards.map((yard) => yardReadiness({ ...inputs, yard, parent: parents?.get(yard.id), colony: colonies[yard.populationId], modifiers: modifiersOf[yard.populationId] })).sort((a, b) => rankOf(a) - rankOf(b) || (a.best ? a.best.start.value - b.best.start.value || (valueOrNull(b.best.perYear) ?? 0) - (valueOrNull(a.best.perYear) ?? 0) : 0))
