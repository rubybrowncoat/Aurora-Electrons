import { toBoolean } from './aurora'
import { ageResult, SERVING_COMMANDER } from './commanders'
import { valueOrNull } from './provenance'
import { annualResearchPointsResult, fieldBonusFor, fieldBonuses, labsResults, loadResearchConstructs, researchCensus, researchMultiplier, SHIELD_TECH_TYPES, unknownLocalField } from './research'
import { loadNoResearchProjects } from './research-data'

export const loadFreeScientists = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select FCT_Commander.CommanderID, FCT_Commander.Name, FCT_Commander.ResSpecID, FCT_Commander.CareerStart, FCT_Commander.HealthRisk, FCT_Species.GraduationAge, case when JOI_Research.CommanderID is null then 1 else JOI_Research.BonusValue end as ResearchBonus, case when JOI_Admin.CommanderID is null then 0 else JOI_Admin.BonusValue end as MaxLabs from FCT_Commander
    left join FCT_Species on FCT_Species.SpeciesID = FCT_Commander.SpeciesID
    left join FCT_CommanderBonuses as JOI_Research on JOI_Research.CommanderID = FCT_Commander.CommanderID and JOI_Research.GameID = FCT_Commander.GameID and JOI_Research.BonusID = 3
    left join FCT_CommanderBonuses as JOI_Admin on JOI_Admin.CommanderID = FCT_Commander.CommanderID and JOI_Admin.GameID = FCT_Commander.GameID and JOI_Admin.BonusID = 27
    where FCT_Commander.GameID = ${GameID} and FCT_Commander.RaceID = ${RaceID} and FCT_Commander.CommanderType = 3 and FCT_Commander.CommandType = 0 and FCT_Commander.Deceased = 0 and ${SERVING_COMMANDER}`)

  return Object.freeze(rows)
}

// Truncate once per colony. A partial installation cannot fill a post at a different colony.
export const loadLabCapacity = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select FCT_Population.PopulationID, case when count(FCT_PopulationInstallations.Amount) = count(*) then cast(sum(FCT_PopulationInstallations.Amount * DIM_PlanetaryInstallation.ResearchValue) as integer) end as Labs from FCT_PopulationInstallations
    inner join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID and DIM_PlanetaryInstallation.ResearchValue > 0
    inner join FCT_Population on FCT_Population.PopulationID = FCT_PopulationInstallations.PopID and FCT_Population.GameID = FCT_PopulationInstallations.GameID
    where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID}
    group by FCT_Population.PopulationID`)

  return rows
}

// Component planners start with free people and uncommitted labs, never the race's combined RP.
export const loadAllocationOptions = async (database, scope) => {
  const { GameID, RaceID } = scope
  const [people, scientists, labs, constructs, noResearch, [rows]] = await Promise.all([
    researchCensus(database, scope),
    loadFreeScientists(database, scope),
    loadLabCapacity(database, scope),
    loadResearchConstructs(database, scope),
    loadNoResearchProjects(database, scope),
    database.query(`select p.PopulationID, p.PopName, s.ResearchRateModifier, r.NPR, r.Research as ResearchBase, r.EconomicProdModifier, p.Efficiency, body.RadiationLevel, p.UnrestPoints, status.ProductionMod, g.ResearchSpeed, ac.AncientConstructID as AnomalyID, ac.ResearchField as LocalConstructField, ac.ResearchBonus as LocalConstructBonus, (select case when count(Facilities) = count(*) then coalesce(sum(Facilities), 0) end from FCT_ResearchProject where GameID = p.GameID and RaceID = p.RaceID and PopulationID = p.PopulationID) as Assigned from FCT_Population p
      left join FCT_Species s on s.SpeciesID = p.SpeciesID
      left join FCT_Race r on r.RaceID = p.RaceID and r.GameID = p.GameID
      left join FCT_Game g on g.GameID = p.GameID
      left join FCT_SystemBody body on body.SystemBodyID = p.SystemBodyID
      left join DIM_PopPoliticalStatus status on status.StatusID = p.PoliticalStatus
      left join FCT_AncientConstruct ac on ac.GameID = p.GameID and ac.SystemBodyID = p.SystemBodyID
      where p.GameID = ${GameID} and p.RaceID = ${RaceID}`),
  ])
  const capacity = new Map(labs.map((row) => [row.PopulationID, row.Labs]))
  const colonies = rows.filter((row) => capacity.has(row.PopulationID)).map((row) => {
    const Labs = capacity.get(row.PopulationID)
    const population = people.get(row.PopulationID)
    const Populated = population?.raceMatches === true ? valueOrNull(population.hasPopulation) : null
    const IdleLabs = Number.isInteger(Labs) && Number.isInteger(row.Assigned) ? Math.max(0, Labs - row.Assigned) : null

    return { ...row, Labs, IdleLabs, Populated }
  })

  return { scientists, colonies, constructs, bonuses: fieldBonuses(constructs), noResearch }
}

const positive = (value) => Number.isInteger(value) && value > 0
const labIssues = (colony, scientist, labs, noResearch) => {
  const issues = []

  if (noResearch?.value !== false) issues.push(noResearch?.value === true ? 'Research is off for the race.' : 'The research setting is unknown.')
  if (!colony) issues.push('No research colony selected.')
  else if (colony.NPR !== 0) issues.push(colony.NPR === 1 ? 'Non-player research follows a different schedule.' : 'Colony control is unknown.')
  else if (colony.Populated !== true) issues.push(colony.Populated === false ? 'The colony has no population.' : 'The colony population is unknown.')
  if (!positive(labs)) issues.push('The lab count must be a positive whole number.')
  if (!scientist) issues.push('No serving scientist available for the post.')
  else if (!Number.isFinite(scientist.MaxLabs)) issues.push(`The lab limit for ${scientist.Name} is unknown.`)
  else if (labs > scientist.MaxLabs) issues.push(`${scientist.Name} can run at most ${Math.trunc(scientist.MaxLabs)} labs.`)

  return issues
}

const unknownLocal = (colony) => colony && unknownLocalField(colony.AnomalyID, colony.LocalConstructField, colony.LocalConstructBonus)

const projectRate = (colony, scientist, labs, fieldId, bonuses, issues = []) => {
  const known = positive(fieldId) && positive(scientist?.ResSpecID) && Number.isFinite(scientist?.ResearchBonus)
  const multiplier = known ? researchMultiplier(scientist.ResearchBonus, scientist.ResSpecID === fieldId) : null

  if (!known) issues.push('The project field, specialty or research bonus is unknown.')
  if (colony && colony.LocalConstructField === fieldId && !Number.isFinite(colony.LocalConstructBonus)) issues.push('The local construct bonus is unknown.')
  if (unknownLocal(colony)) issues.push('The local construct field is unknown.')
  if (issues.length) return { rate: null, multiplier, issues }

  const result = annualResearchPointsResult({ ...colony, CommanderID: scientist.CommanderID, ScientistField: scientist.ResSpecID, ResearchBonus: scientist.ResearchBonus, Facilities: labs }, fieldId, bonuses)
  const rate = valueOrNull(result)

  if (rate === null) issues.push(`Missing: ${result.inputs.missing.join(', ')}.`)
  else if (rate <= 0) issues.push('The labs produce no research points.')

  return { rate: rate > 0 ? rate : null, multiplier, issues }
}

export const allocationRate = (options, { populationId, scientistId, labs, fieldId, reassign = false }) => {
  const colony = options.colonies.find((row) => row.PopulationID === populationId)
  const scientist = options.scientists.find((row) => row.CommanderID === scientistId)
  const issues = labIssues(colony, scientist, labs, options.noResearch)

  if (colony) {
    if (!Number.isInteger(colony.IdleLabs) || (reassign && !Number.isInteger(colony.Labs))) issues.push('The available lab count is unknown.')
    else if (reassign && labs > colony.Labs) issues.push(`${colony.PopName} has only ${colony.Labs} labs in total.`)
    else if (!reassign && labs > colony.IdleLabs) issues.push(colony.IdleLabs === 0 ? `${colony.PopName} has no idle labs.` : `${colony.PopName} has only ${colony.IdleLabs} idle labs.`)
  }

  return projectRate(colony, scientist, labs, fieldId, options.bonuses || fieldBonuses(options.constructs), issues)
}

const holder = (row) => ({ CommanderID: row.CommanderID, Name: row.ScientistName, ResSpecID: row.ScientistField, ResearchBonus: row.ResearchBonus, MaxLabs: row.MaxLabs, CareerStart: row.ScientistCareerStart, GraduationAge: row.ScientistGraduationAge, HealthRisk: row.ScientistHealth })

// Active and paused projects both hold their labs. A queue belongs to one project at one colony.
export const allocationContext = ({ research, projects, labs, constructs, scientists, queue, noResearch }) => {
  const roster = new Map()
  const byId = new Map()
  const faults = []
  const assignments = []
  const add = (person) => {
    const age = Number.isFinite(research.game.GameTime) && Number.isFinite(person.CareerStart) ? valueOrNull(ageResult(person, research.game.GameTime)) : null

    roster.set(person.CommanderID, { ...person, age })
  }

  scientists.forEach(add)
  for (const project of projects) {
    if (byId.has(project.ProjectID)) {
      faults.push(`The assignment on project ${project.ProjectID} is ambiguous.`)
      continue
    }
    if (project.CommanderID && project.ScientistServing) add(holder(project))
    assignments.push({ projectId: project.ProjectID, scientistId: project.CommanderID || null, labs: project.Facilities, successorId: null, after: null })
    byId.set(project.ProjectID, { ...project, queue: [] })
  }
  for (const entry of queue) {
    const project = byId.get(entry.CurrentProjectID)

    if (!project || entry.PopulationID !== project.PopulationID || !Number.isInteger(entry.ResearchOrder) || project.queue.some((item) => item.ResearchOrder === entry.ResearchOrder)) {
      faults.push(`The queue position of technology ${entry.TechID} is unresolved.`)
    } else project.queue.push(entry)
  }
  for (const project of byId.values()) project.queue.sort((a, b) => a.ResearchOrder - b.ResearchOrder)

  const capacity = new Map(labs.map((row) => [row.PopulationID, row.Labs]))
  const built = labs.every((row) => Number.isInteger(row.Labs)) ? labsResults(labs, projects).built.value : null

  return { roster, byId, faults, assignments, capacity, built, bonuses: fieldBonuses(constructs), noResearch, graph: research.graph, state: research.state }
}

// Replacing a lead assumes cancellation and immediate restart. A cancellation removes the queue, so the plan also assumes each follow-on can be added again.
const restartIssue = ({ graph, state }, stage) => {
  const tech = graph.techs.get(stage.TechID)

  if (!tech) return 'The technology is missing from the catalogue.'
  if (tech.prerequisites.some((id) => !state.researched.has(id))) return 'A prerequisite for restarting the project is missing.'
  if (tech.ruinOnly || (tech.raceId !== 0 && tech.raceId !== state.raceId && !state.eligible.has(tech.id)) || (state.noShieldTechnology && SHIELD_TECH_TYPES.includes(tech.typeId))) return 'The technology cannot be restarted as a normal research project.'
  if (state.researched.has(tech.id)) return 'Restarting a known technology as a prototype is not modelled.'

  return null
}

const stageCost = (stage, queued, paused) => {
  if (!queued) return stage.ResearchPointsRequired
  const banked = paused.has(stage.TechID) ? paused.get(stage.TechID) : 0

  return Number.isFinite(stage.DevelopCost) && Number.isFinite(banked) ? Math.max(0, stage.DevelopCost - banked) : null
}

// A division followed by a queue sum can round either side of a handover. On non-negative times this relative margin is at most four ULPs, with no fixed minimum duration.
const beforeBoundary = (time, boundary) => boundary - time > 2 * Number.EPSILON * boundary

// Handover is a time from now, not a forecast of the lead's departure. Keep the unspent time on either side of every queue boundary.
const forecast = (context, row) => {
  const { project, lead, successor, assignment, conflicts } = row
  const { labs, after } = assignment
  let start = 0
  let uninterrupted = 0
  let replaced = lead?.CommanderID !== project.CommanderID

  return [project, ...project.queue].map((stage, index) => {
    const remaining = stageCost(stage, index > 0, context.state.paused)
    const issues = []
    const first = projectRate(project, lead, labs, stage.FieldID, context.bonuses)
    const next = successor ? projectRate(project, successor, labs, stage.FieldID, context.bonuses) : null
    const paused = toBoolean(project.Pause)

    if (paused) issues.push('Paused: labs and scientist remain assigned.')
    else if (project.Pause == null) issues.push('The pause setting is unknown.')
    if (!Number.isFinite(remaining) || remaining < 0) issues.push('RP left are unknown or outside the supported range.')
    const restart = replaced ? restartIssue(context, stage) : null

    if (conflicts.length || issues.length || (lead?.CommanderID !== project.CommanderID && restart) || first.rate === null || uninterrupted === null) uninterrupted = null
    else uninterrupted += remaining / first.rate
    if (restart) issues.push(restart)

    const before = start
    // Compare times first. Multiplying a completion time back by the rate can leave a spurious fraction of an RP for the successor.
    const leadFinish = start !== null && first.rate !== null && Number.isFinite(remaining) ? start + remaining / first.rate : null
    const usesLead = start !== null && remaining > 0 && (!next || beforeBoundary(start, after))
    const handover = !!next && start !== null && remaining > 0 && (!usesLead || (leadFinish !== null && beforeBoundary(after, leadFinish)))
    const leadRP = !usesLead ? 0 : handover ? Math.min(remaining, first.rate * (after - start)) : remaining

    if (start === null) issues.push('The previous completion time is unknown.')
    if (usesLead) issues.push(...first.issues)
    if (handover) {
      const issue = restartIssue(context, stage)

      if (issue && !replaced) issues.push(issue)
      replaced = true
      issues.push(...next.issues)
    }
    if (conflicts.length || issues.length) start = null
    else if (handover) start = (usesLead ? after : start) + (remaining - leadRP) / next.rate
    else if (remaining > 0) start = leadFinish

    const local = !positive(stage.FieldID) || unknownLocal(project) ? null : project.LocalConstructField === stage.FieldID ? project.LocalConstructBonus : 1
    const racial = positive(stage.FieldID) ? fieldBonusFor(context.bonuses, stage.FieldID) : null

    return { stage, remaining, first, next, local, racial, issues, handover, start: before, years: start, uninterrupted, leadRP: start === null ? null : leadRP }
  })
}

// A reservation holds one scientist from now through the chain. It does not contribute any RP until the handover and never requires a second set of labs.
export const allocationSchedule = (context, assignments = context.assignments) => {
  const claims = new Map()
  const demand = new Map()
  const faults = [...context.faults]
  const choices = new Map(assignments.map((item) => [item.projectId, item]))
  let assigned = 0

  if (choices.size !== assignments.length || assignments.some((item) => !context.byId.has(item.projectId))) faults.push('A project is missing or listed twice.')
  const rows = context.assignments.map((current) => {
    const assignment = choices.get(current.projectId) || current
    const { scientistId, successorId, labs, after } = assignment
    const project = context.byId.get(current.projectId)
    const lead = context.roster.get(scientistId)
    const successor = context.roster.get(successorId)
    const conflicts = labIssues(project, lead, labs, context.noResearch)
    const colony = project.PopulationID
    const capacity = context.capacity.has(colony) ? context.capacity.get(colony) : 0
    const row = { project, assignment, lead, successor, conflicts, capacity }

    if (successorId != null) {
      if (!Number.isFinite(after) || after < 0) conflicts.push('Enter a non-negative handover time.')
      if (!successor) conflicts.push('The reserved scientist is unavailable.')
      else if (!Number.isFinite(successor.MaxLabs) || successor.MaxLabs < labs) conflicts.push(Number.isFinite(successor.MaxLabs) ? `${successor.Name} can take over at most ${Math.trunc(successor.MaxLabs)} labs.` : 'The successor’s lab limit is unknown.')
    }
    for (const person of [lead, successor]) {
      if (!person) continue
      const other = claims.get(person.CommanderID)

      if (other === row) conflicts.push('The lead cannot be the successor.')
      else if (other) {
        const reason = `${person.Name} is claimed by both ${other.project.Name} and ${project.Name}.`

        conflicts.push(reason)
        other.conflicts.push(reason)
      } else claims.set(person.CommanderID, row)
    }
    const total = demand.get(colony) ?? 0

    demand.set(colony, positive(labs) ? total + labs : NaN)
    assigned = positive(labs) && assigned !== null ? assigned + labs : null

    return row
  })

  if (context.built === null) faults.push('Total lab capacity is unknown.')
  else if (assigned > context.built) faults.push(`The race has ${context.built} labs for ${assigned} planned assignments.`)
  for (const row of rows) {
    const total = demand.get(row.project.PopulationID)

    row.demand = Number.isFinite(total) ? total : null
    if (!Number.isInteger(row.capacity) || row.demand === null) row.conflicts.push('Colony lab capacity or demand is unknown.')
    else if (total > row.capacity) row.conflicts.push(`${row.project.PopName} has ${row.capacity} labs for ${total} planned assignments.`)
    row.conflicts.push(...faults)
    row.stages = forecast(context, row)
  }

  return { rows, assigned, valid: !faults.length && rows.every((row) => !row.conflicts.length) }
}

const KIND = 'research-allocation'
const PROJECT = 'research-project'
const SCIENTIST = 'scientist'
const registered = new WeakSet()

const validAssignment = (item) => item && positive(item.projectId) && positive(item.scientistId) && positive(item.labs) && (item.successorId === null ? item.after === null : positive(item.successorId) && Number.isFinite(item.after) && item.after >= 0)

const validate = (payload) => {
  if (typeof payload?.name !== 'string' || !payload.name.trim() || !Array.isArray(payload.assignments) || !payload.assignments.length || !payload.assignments.every(validAssignment)) return ['A plan needs a name, projects, scientists, labs and any handover times.']
  const projects = new Set()
  const people = new Set()

  for (const item of payload.assignments) {
    if (projects.has(item.projectId)) return ['The project has two assignments.']
    projects.add(item.projectId)
    for (const id of [item.scientistId, item.successorId]) {
      if (id === null) continue
      if (people.has(id)) return ['The scientist has two posts.']
      people.add(id)
    }
  }

  return []
}

const identity = (type, row) => type === PROJECT ? JSON.stringify([row.PopulationID, row.PopName, row.TechID, row.Name, row.FieldID, row.queue.map((entry) => [entry.TechID, entry.Name, entry.FieldID])]) : JSON.stringify([row.Name, row.CareerStart])
const linkRow = (context, { type, id }) => type === PROJECT ? context.byId.get(id) : type === SCIENTIST ? context.roster.get(id) : null
const linksOf = (assignments) => assignments.flatMap(({ projectId, scientistId, successorId }) => [{ type: PROJECT, id: projectId }, { type: SCIENTIST, id: scientistId }, ...(successorId === null ? [] : [{ type: SCIENTIST, id: successorId }])])

export const registerResearchAllocations = (register) => {
  if (registered.has(register)) return
  register({
    kind: KIND,
    schema: 1,
    validate,
    fingerprint: identity,
    resolve: (links, context) => links.map((link) => linkRow(context, link) || null),
    versions: { 'research.projectRate': '3.3.x', 'research.landing': '3.3.x' },
  })
  registered.add(register)
}

// Never apply a partial plan after a reload: a dropped project can release the very scientist another project reserved.
export const readAllocations = (repository, scope, context) => repository.list(scope, { kind: KIND, context }).map(({ record, payload, links, flags, status }) => {
  const issues = []
  const unsupported = flags.some((flag) => ['newer-schema', 'invalid-payload', 'no-adapter'].includes(flag))

  if (unsupported) issues.push('The plan format is unsupported.')
  else if (status === 'ahead') issues.push('The plan is from a later game time.')
  else {
    if (payload.assignments.length !== context.byId.size || payload.assignments.some((item) => !context.byId.has(item.projectId))) issues.push('The saved plan and current save cover different projects.')
    for (const { type, id } of linksOf(payload.assignments)) {
      const link = links.find((item) => item.type === type && item.id === id)

      if (link?.status !== 'linked') issues.push(`${type === PROJECT ? 'Project' : 'Scientist'} ${id}: ${link?.status || 'unknown'}.`)
    }
  }

  return { id: record.uuid, name: unsupported ? record.uuid : payload.name, issues, assignments: issues.length ? null : payload.assignments }
})

export const saveAllocation = async (repository, scope, context, schedule, name) => {
  if (!schedule.valid) throw new Error('Resolve assignment conflicts before saving.')
  const assignments = schedule.rows.map((row) => row.assignment)
  const links = linksOf(assignments).map((link) => {
    const row = linkRow(context, link)

    if (!row?.Name || (link.type === SCIENTIST && !Number.isFinite(row.CareerStart))) throw new Error('The project or scientist identity is incomplete.')

    return { ...link, fingerprint: identity(link.type, row) }
  })

  if (!(await repository.writable(scope.campaignId))) throw new Error('The campaign is read-only in this tab.')

  return repository.create(scope, {
    policy: 'branch',
    kind: KIND,
    payload: { name: name.trim(), assignments },
    precondition(entries) {
      if (entries.some((entry) => entry.payload.name === name.trim())) throw new Error('The plan name is already in use on this branch.')
    },
    links,
    assumptions: ['Lab counts and modifiers stay fixed. A replacement keeps earned RP and the queue is rebuilt immediately. Reservations are exclusive from now.'],
  })
}
