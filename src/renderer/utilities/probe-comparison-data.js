import { systemBodyName } from './aurora'
import { MIN_SENSOR_MSP } from './design-rules'
import { MISSILE_LINK_TYPE, compareDesigns, designerContext, loadDesigns, readDesigns, registerDesigner } from './missile-designer'
import { valueOrNull } from './provenance'
import { bodyPointsSql } from './survey'
import { loadTechChoices, resolveChoices, scopeOf } from './tech-scenarios'

const figure = (value) => (Number.isFinite(value) ? value : null)

export const loadProbeLaunches = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.IncrementStartX, FCT_Fleet.IncrementStartY, FCT_RaceSysSurvey.Name as SystemName
    from FCT_Fleet inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.GameID = FCT_Fleet.GameID and FCT_RaceSysSurvey.RaceID = FCT_Fleet.RaceID
    where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID order by FCT_RaceSysSurvey.Name, FCT_Fleet.FleetName, FCT_Fleet.FleetID`, { replacements: { GameID, RaceID } })

  return rows.map((row) => ({ id: row.FleetID, name: `${row.SystemName} · ${row.FleetName}`, systemId: row.SystemID, x: figure(row.IncrementStartX), y: figure(row.IncrementStartY) }))
}

// A missing row means no points only if the race's progress could be read. Conflicting rows leave that body's credit unknown.
const probeProgress = async (database, replacements) => {
  const [rows] = await database.query(`select FCT_MissileGeoSurvey.SystemBodyID, FCT_MissileGeoSurvey.SurveyPoints from FCT_MissileGeoSurvey
    inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_MissileGeoSurvey.SystemBodyID and FCT_SystemBody.GameID = FCT_MissileGeoSurvey.GameID
    where FCT_MissileGeoSurvey.GameID = :GameID and FCT_MissileGeoSurvey.RaceID = :RaceID and FCT_SystemBody.SystemID = :systemId`, { replacements })
  const progress = new Map()

  for (const { SystemBodyID, SurveyPoints } of rows) {
    progress.set(SystemBodyID, progress.has(SystemBodyID) && progress.get(SystemBodyID) !== SurveyPoints ? null : figure(SurveyPoints))
  }

  return progress
}

export const loadProbeTargets = async (database, { GameID, RaceID }, systemId) => {
  const replacements = { GameID, RaceID, systemId }
  const [rows] = await database.query(`select distinct FCT_SystemBody.SystemBodyID, FCT_SystemBody.SystemID, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, FCT_SystemBodyName.Name as SystemBodyName, FCT_Star.ComponentNumber, FCT_SystemBodySurveys.SystemBodyID as Surveyed, case when FCT_SystemBody.BodyTypeID is not null then ${bodyPointsSql()} end as Points
    from FCT_SystemBody inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_SystemBody.SystemID and FCT_RaceSysSurvey.GameID = :GameID and FCT_RaceSysSurvey.RaceID = :RaceID
    left join FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodySurveys.RaceID = :RaceID and FCT_SystemBodySurveys.GameID = :GameID
    left join FCT_BannedBodies on FCT_BannedBodies.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_BannedBodies.RaceID = :RaceID and FCT_BannedBodies.GameID = :GameID
    left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = :RaceID and FCT_SystemBodyName.GameID = :GameID
    left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID and FCT_Star.GameID = :GameID
    where FCT_SystemBody.GameID = :GameID and FCT_SystemBody.SystemID = :systemId and FCT_SystemBody.BodyClass in (1, 2, 3, 5) and (FCT_BannedBodies.SystemBodyID is null or FCT_SystemBodySurveys.SystemBodyID is not null)
    order by FCT_Star.ComponentNumber, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBody.SystemBodyID`, { replacements })

  if (!rows.length) {
    return []
  }

  const progress = await probeProgress(database, replacements).catch(() => null)

  return rows.map((body) => {
    const id = body.SystemBodyID
    const credited = progress === null ? null : progress.has(id) ? progress.get(id) : 0

    return { id, name: systemBodyName(body), systemId: body.SystemID, x: figure(body.Xcor), y: figure(body.Ycor), points: figure(body.Points), credited, complete: body.Surveyed !== null }
  })
}

const hasGeo = (row) => row.Geostrength > 0 || row.MSPGeo >= MIN_SENSOR_MSP

// A carrier with a missing stage might carry a probe. A known chain without a geo sensor is not a survey design.
const possibleGeoStage = (byId, stageId) => {
  const seen = new Set()

  while (!seen.has(stageId)) {
    const row = byId.get(stageId)

    if (!row || hasGeo(row)) {
      return true
    }

    if (!(row.SecondStageID > 0 || row.NumSS > 0)) {
      return false
    }

    seen.add(stageId)
    stageId = row.SecondStageID
  }

  return false
}

const savedProbes = (fixture, byId) => {
  const probes = []

  for (const { id, row, stageOnly } of fixture.designs) {
    const staged = row.SecondStageID > 0 || row.NumSS > 0

    if (!stageOnly && (hasGeo(row) || (staged && possibleGeoStage(byId, row.SecondStageID)))) {
      probes.push({ id, name: row.Name, source: 'saved', speed: figure(row.Speed), range: figure(row.MaxRange), endurance: figure(row.Endurance), strength: figure(row.Geostrength), staged })
    }
  }

  return probes
}

const readComparisons = async (database, scope, saved) => {
  const records = await import('./scenario-records')

  registerDesigner(records.registerAdapter)
  const tech = await loadTechChoices(database, { GameID: saved.fixture.game, RaceID: scope.RaceID })

  return { tech, ...readDesigns(records.openScenarioRecords(), scope, saved, tech) }
}

const proposalFigures = (context, draft, scenario) => {
  let column

  try {
    column = compareDesigns(context, { alternatives: [draft], scenario }).columns[0]
  } catch (error) {
    if (!error.message.startsWith('Missile evaluation:')) {
      throw error
    }

    return { reason: 'The saved inputs do not describe a valid missile.' }
  }

  if (column.unresolvedTech) {
    return { reason: 'A tech choice used by this design could not be matched to the save.' }
  }

  if (!column.valid || column.withheld || column.evaluation.verdict !== 'feasible') {
    return { reason: 'The Missile Designer could not confirm the figures for this design.' }
  }

  const { figures } = column.evaluation

  return { speed: valueOrNull(figures.speed), range: valueOrNull(figures.maxRange), endurance: valueOrNull(figures.endurance), strength: valueOrNull(figures.sensorStrengths.geo) }
}

const proposedProbes = (entry, tech, fixture, byId, designs) => {
  const { payload, links } = entry
  const selection = Object.fromEntries(Object.entries(payload.tech.choices).map(([type, choice]) => {
    const link = links.find((item) => item.type === 'tech' && item.id === choice.techId) || { status: 'unknown' }

    return [type, { techId: choice.techId, name: choice.name, source: choice.kind === 'researched' ? 'preference' : 'scenario', link }]
  }))
  const context = designerContext({ fixture, resolution: resolveChoices(tech, selection) })

  payload.alternatives.forEach((draft, index) => {
    if (draft.kind !== 'designed') {
      return
    }

    const staged = draft.carried.stages > 0 || draft.carried.stageId > 0

    if (!(Number(draft.geoMsp) >= MIN_SENSOR_MSP || (staged && possibleGeoStage(byId, draft.carried.stageId)))) {
      return
    }

    const probe = { id: `${entry.uuid}:${index}`, name: `${entry.name} · ${draft.name.trim() || `Alternative ${index + 1}`}`, source: 'proposed', staged, speed: null, range: null, endurance: null, strength: null }

    designs.push(probe)

    if (entry.ahead) {
      probe.reason = 'The comparison was saved at a later game time.'
    } else if (draft.seededFrom && !links.some((item) => item.type === MISSILE_LINK_TYPE && item.id === draft.seededFrom && item.status === 'linked')) {
      probe.reason = 'The original missile design could not be matched to the save.'
    } else {
      Object.assign(probe, proposalFigures(context, draft, payload.scenario))
    }
  })
}

export const loadProbeDesigns = async (database, { GameID, RaceID, campaignId, branchId, gameTime }) => {
  const saved = await loadDesigns(database, { GameID, RaceID })
  const byId = new Map(saved.fixture.designs.map(({ id, row }) => [id, row]))
  const designs = savedProbes(saved.fixture, byId)
  const scope = scopeOf({ campaign: { campaignId, branchId }, RaceID, gameTime })

  if (!scope) {
    return { designs, comparisonError: 'Saved comparisons need a known campaign and branch.' }
  }

  const comparisons = await readComparisons(database, scope, saved).catch(() => null)

  if (!comparisons || comparisons.error) {
    return { designs, comparisonError: 'The saved missile comparisons could not be read.' }
  }

  for (const entry of comparisons.entries) {
    proposedProbes(entry, comparisons.tech, saved.fixture, byId, designs)
  }

  return { designs, comparisonError: comparisons.notes.length ? 'Some saved missile comparisons could not be read.' : null }
}
