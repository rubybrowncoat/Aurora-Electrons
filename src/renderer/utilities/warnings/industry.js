import { linkTo } from '../deep-links'
import { roundToDecimal } from '../math'
import { MINERALS, projectShortages, wholeCapacity } from '../minerals'
import { capacityTerms } from '../mining-data'
import { capacityKind, typesOf } from '../production-types'
import { GFCC_INSTALLATION } from '../production'
import { SHIPYARD_TYPE } from '../shipyard-types'
import { QUARTER, allOf, amount, bandOf, bandWords, categoriesOf, checksOf, colonyText, COLONY_COLUMNS, COLONY_JOINS, figure, listWords, rowsOf, signatureOf, unknownCell, verdictRows } from './common'

export const group = { key: 'industry', title: 'Industry', summary: 'Review idle factory capacity, stalled projects and unused shipyards.' }

// The capacity kind of a project as the paused projects list names it (`capacityKind` of utilities/production-types.js): the Ordnance Projects draw on ordnance capacity, the Engineering and Ground Unit Projects on construction.
const PRODUCTION_KINDS = { ordnance: 'Ordnance', fighter: 'Light Naval', construction: 'Construction' }

// The types of one capacity as the list of a SQL `in (...)`, from the one table of types.
const typesClause = (kind) => `IN (${typesOf(kind).join(',')})`

// `FCT_Shipyard.TaskType`: what a yard is busy modifying; 0 is nothing.
const SHIPYARD_ACTIVITIES = {
  1: 'Adding a slipway',
  2: 'Adding 500 tons of capacity',
  3: 'Adding 1,000 tons of capacity',
  4: 'Adding 2,000 tons of capacity',
  5: 'Adding 5,000 tons of capacity',
  6: 'Adding 10,000 tons of capacity',
  7: 'Retooling',
  8: 'Continual capacity upgrade',
  9: 'Spacemaster modification',
}

// The yards that cannot be tooled: a light yard takes any class that fits it, and a repair yard neither builds nor refits.
const UNTOOLED_YARDS = {
  [SHIPYARD_TYPE.LIGHT]: 'Not needed (light yard)',
  [SHIPYARD_TYPE.REPAIR]: 'Not needed (repair yard)',
}

const FACTORY_TYPE = 'the type of an installation of the colony'

// A known productive subtotal proves capacity exists even when an installation type is missing.
const freeCapacityQuery = ({ GameID, RaceID }, { value, types }) => {
  const project = `(FCT_IndustrialProjects.Queue = 0 and FCT_IndustrialProjects.ProductionType ${types})`

  return `select VIR_Capacity.*, 100 - COALESCE(SUM(case when ${project} then FCT_IndustrialProjects.Percentage else 0 end), 0) as FreePercentage from (select FCT_Population.PopulationID, FCT_Population.PopName, ${capacityTerms(`DIM_PlanetaryInstallation.${value}`, `COALESCE(DIM_PlanetaryInstallation.${value} > 0, 0)`)} as CapacityTerms, sum(case when DIM_PlanetaryInstallation.${value} is null then 1 else 0 end) as TypeGaps, ${COLONY_COLUMNS} from FCT_Population join FCT_PopulationInstallations on FCT_Population.PopulationID = FCT_PopulationInstallations.PopID left join DIM_PlanetaryInstallation ON FCT_PopulationInstallations.PlanetaryInstallationID = DIM_PlanetaryInstallation.PlanetaryInstallationID ${COLONY_JOINS} where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} and (DIM_PlanetaryInstallation.${value} > 0 or (DIM_PlanetaryInstallation.${value} is null and FCT_PopulationInstallations.Amount <> 0)) GROUP BY FCT_Population.PopulationID) as VIR_Capacity left join FCT_IndustrialProjects on VIR_Capacity.PopulationID = FCT_IndustrialProjects.PopulationID group by VIR_Capacity.PopulationID order by VIR_Capacity.PopulationID`
}

const freeCapacityRows = (ctx, populations, alias, minimum = 0) => verdictRows(ctx, populations.map((population) => {
  const capacity = wholeCapacity(null, population.CapacityTerms)
  const gaps = population.TypeGaps > 0

  return { ...population, [alias]: gaps ? null : capacity, Verdict: allOf(capacity > 0 ? 1 : gaps ? null : 0, population.FreePercentage > minimum) }
}), {
  missing: () => [FACTORY_TYPE],
  build: (population) => ({
    id: `colony:${population.PopulationID}`,
    cells: {
      colony: colonyText(population),
      installations: population.TypeGaps > 0 ? unknownCell(ctx, [FACTORY_TYPE]) : ctx.count(population[alias]),
      free: `${roundToDecimal(population.FreePercentage, 4)}%`,
    },
    link: linkTo.production(population.PopulationID),
    signature: signatureOf(bandOf(population.FreePercentage / 100, [QUARTER])),
  }),
})

const freeCapacityColumns = (installations) => [
  { key: 'colony', text: 'Colony' },
  { key: 'installations', text: installations, align: 'end' },
  { key: 'free', text: 'Free', align: 'end' },
]

const FREE_CAPACITY_STRUCTURE = ['FCT_PopulationInstallations.Amount', 'DIM_PlanetaryInstallation capacity values', 'FCT_IndustrialProjects.Percentage, Queue, ProductionType']

const freeCapacityNote = (kind) => `A colony with ${kind} installations whose amounts and weights are converted to decimal individually and summed before taking the whole productive count, and whose nonqueued projects hold less than 100% by their stored shares. Fractional inventory below a whole category unit produces no capacity. The displayed factory count is the effective category count, not raw installed inventory; a missing installation type leaves that count unknown.`

const projectKind = (project) => (PRODUCTION_KINDS[capacityKind(project.ProductionType)])

const PROJECT_RUNNING = '(FCT_IndustrialProjects.Queue = 0 and FCT_IndustrialProjects.Pause = 0)'

const PROJECT_PAUSED = '(FCT_IndustrialProjects.Pause = 1)'

export const checks = checksOf([
  {
    key: 'free-construction-capacity',
    group: group.key,
    severity: 'attention',
    material: 'the free share crossing 25% of the capacity',
    captured: [bandWords('free share under 25% of the capacity', 'free share at 25% or more of the capacity')],
    title: (count) => `${amount(count, 'population')} with free construction capacity`,
    rule: 'A colony has construction factories while the industrial projects it is building (not queued) take under 100% of its construction capacity.',
    evidence: {
      verification: 'estimated',
      versions: ['3.3.x'],
      structure: FREE_CAPACITY_STRUCTURE,
      note: freeCapacityNote('construction'),
      assumptions: ['A free share of more than 0.00006% of the capacity counts as free; smaller remainders are rounding.'],
    },
    columns: freeCapacityColumns('Factories'),
    async read(ctx) {
      const populations = await rowsOf(ctx, freeCapacityQuery(ctx, { value: 'ConstructionValue', types: typesClause('construction') }))

      return freeCapacityRows(ctx, populations, 'ConstructionAmount', 0.00006)
    },
  },
  {
    key: 'free-ordnance-capacity',
    group: group.key,
    severity: 'attention',
    material: 'the free share crossing 25% of the capacity',
    captured: [bandWords('free share under 25% of the capacity', 'free share at 25% or more of the capacity')],
    title: (count) => `${amount(count, 'population')} with free ordnance production capacity`,
    rule: 'A colony has ordnance factories while the ordnance projects it is building (not queued) take under 100% of its ordnance capacity.',
    evidence: {
      verification: 'estimated',
      versions: ['3.3.x'],
      structure: FREE_CAPACITY_STRUCTURE,
      note: freeCapacityNote('ordnance'),
    },
    columns: freeCapacityColumns('Factories'),
    async read(ctx) {
      const populations = await rowsOf(ctx, freeCapacityQuery(ctx, { value: 'OrdnanceProductionValue', types: typesClause('ordnance') }))

      return freeCapacityRows(ctx, populations, 'OrdnanceProductionAmount')
    },
  },
  {
    key: 'free-fighter-capacity',
    group: group.key,
    severity: 'attention',
    material: 'the free share crossing 25% of the capacity',
    captured: [bandWords('free share under 25% of the capacity', 'free share at 25% or more of the capacity')],
    title: (count) => `${amount(count, 'population')} with free light naval production capacity`,
    rule: 'A colony has light naval factories while the light naval projects it is building (not queued) take under 100% of its light naval capacity.',
    evidence: {
      verification: 'estimated',
      versions: ['3.3.x'],
      structure: FREE_CAPACITY_STRUCTURE,
      note: freeCapacityNote('light naval'),
    },
    columns: freeCapacityColumns('Factories'),
    async read(ctx) {
      const populations = await rowsOf(ctx, freeCapacityQuery(ctx, { value: 'FighterProductionValue', types: typesClause('fighter') }))

      return freeCapacityRows(ctx, populations, 'FighterProductionAmount')
    },
  },
  {
    key: 'idle-ground-training',
    group: group.key,
    severity: 'info',
    material: 'the unallocated share crossing 25% of the capacity',
    captured: [bandWords('unallocated share under 25% of the capacity', 'unallocated share at 25% or more of the capacity')],
    title: (count) => `${amount(count, 'population')} with idle ground training capacity`,
    rule: 'A colony with people has a positive whole ground force construction complex count, scaled by efficiency, while its nonqueued training tasks leave capacity unallocated.',
    evidence: {
      verification: 'estimated',
      versions: ['3.3.x'],
      structure: ['FCT_PopulationInstallations.Amount', 'FCT_Population.Efficiency, Population', 'FCT_GroundUnitTraining.TaskPercentage'],
      note: 'Only ground force construction complexes count. Their installed amount is floored before multiplying by efficiency and the unallocated share. Raw fractional inventory is shown separately and does not add productive capacity.',
      assumptions: ['The warning uses efficiency-scaled complex equivalents, not a full build-point rate; a remainder above 0.005 equivalents is idle, and a colony with no people is excluded.'],
    },
    columns: [
      { key: 'colony', text: 'Colony' },
      { key: 'installed', text: 'GFCCs installed (raw)', align: 'end' },
      { key: 'staffed', text: 'GFCC equivalents', align: 'end' },
      { key: 'allocated', text: 'Allocated', align: 'end' },
      { key: 'idle', text: 'GFCCs unallocated', align: 'end' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const populations = await rowsOf(ctx, `select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.Population, FCT_Population.Efficiency, VIR_Complexes.Installed, coalesce(VIR_Tasks.Allocated, 0) as Allocated, coalesce(VIR_Tasks.Tasks, 0) as Tasks, coalesce(VIR_Queue.Queued, 0) as Queued, ${COLONY_COLUMNS} from FCT_Population inner join (select FCT_PopulationInstallations.PopID, MAX(FCT_PopulationInstallations.Amount) as Installed from FCT_PopulationInstallations where FCT_PopulationInstallations.GameID = ${GameID} and FCT_PopulationInstallations.PlanetaryInstallationID = ${GFCC_INSTALLATION} group by FCT_PopulationInstallations.PopID) as VIR_Complexes on VIR_Complexes.PopID = FCT_Population.PopulationID left join (select FCT_GroundUnitTraining.PopulationID, SUM(FCT_GroundUnitTraining.TaskPercentage) as Allocated, COUNT(*) as Tasks from FCT_GroundUnitTraining where FCT_GroundUnitTraining.GameID = ${GameID} and FCT_GroundUnitTraining.RaceID = ${RaceID} group by FCT_GroundUnitTraining.PopulationID) as VIR_Tasks on VIR_Tasks.PopulationID = FCT_Population.PopulationID left join (select FCT_GroundUnitTrainingQueue.PopulationID, COUNT(*) as Queued from FCT_GroundUnitTrainingQueue where FCT_GroundUnitTrainingQueue.GameID = ${GameID} group by FCT_GroundUnitTrainingQueue.PopulationID) as VIR_Queue on VIR_Queue.PopulationID = FCT_Population.PopulationID ${COLONY_JOINS} where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} and FCT_Population.Population > 0 order by FCT_Population.PopName`)

      const training = populations.map((population) => {
        const Staffed = wholeCapacity(population.Installed) * population.Efficiency
        const Unallocated = Staffed * (100 - Math.min(100, population.Allocated)) / 100

        return { ...population, Staffed, Unallocated, Verdict: Unallocated > 0.005 }
      }).sort((a, b) => b.Unallocated - a.Unallocated)

      return verdictRows(ctx, training, {
        build: (population) => {
          return {
            id: `colony:${population.PopulationID}`,
            cells: {
              colony: colonyText(population),
              installed: ctx.count(population.Installed, 1),
              staffed: ctx.count(population.Staffed, 1),
              allocated: `${ctx.count(Math.min(100, population.Allocated), 1)}%`,
              idle: ctx.count(population.Unallocated, 1),
            },
            caption: [population.Tasks ? amount(population.Tasks, 'training task') : 'No training task', population.Queued ? `${amount(population.Queued, 'formation')} queued` : ''].filter(Boolean).join(' · '),
            link: linkTo.production(population.PopulationID),
            signature: signatureOf(bandOf((100 - Math.min(100, population.Allocated)) / 100, [QUARTER])),
          }
        },
      })
    },
  },
  {
    key: 'paused-industrial-projects',
    group: group.key,
    severity: 'info',
    title: (count) => amount(count, 'paused industrial project'),
    rule: 'An industrial project is paused: it keeps its share of the colony\'s capacity and builds nothing.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_IndustrialProjects.Pause, Percentage, ProductionType'],
      note: 'A presence check on a stored flag; the share and the capacity kind are stored values.',
    },
    columns: [
      { key: 'project', text: 'Project' },
      { key: 'kind', text: 'Capacity' },
      { key: 'share', text: 'Share', align: 'end' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const projects = await rowsOf(ctx, `select FCT_IndustrialProjects.ProjectID, FCT_IndustrialProjects.PopulationID, FCT_IndustrialProjects.ProductionType, FCT_IndustrialProjects.Description, FCT_IndustrialProjects.Percentage, FCT_IndustrialProjects.Pause, ${PROJECT_PAUSED} as Verdict, FCT_Population.PopName, ${COLONY_COLUMNS} from FCT_IndustrialProjects inner join FCT_Population on FCT_Population.PopulationID = FCT_IndustrialProjects.PopulationID ${COLONY_JOINS} where FCT_IndustrialProjects.GameID = ${GameID} and FCT_IndustrialProjects.RaceID = ${RaceID} and ${PROJECT_PAUSED} is not 0 order by FCT_Population.PopName, FCT_IndustrialProjects.Description`)

      return verdictRows(ctx, projects, {
        build: (project) => {
          const kind = projectKind(project)

          return {
            id: `project:${project.ProjectID}`,
            cells: {
              project: project.Description,
              kind: kind || unknownCell(ctx, ['the capacity kind of the project']),
              share: figure(ctx, project.Percentage, 'the share of the colony\'s capacity the project takes', (known) => `${roundToDecimal(known, 2)}%`),
            },
            caption: colonyText(project),
            link: linkTo.production(project.PopulationID),
          }
        },
      })
    },
  },
  {
    key: 'projects-short-of-minerals',
    group: group.key,
    severity: 'attention',
    material: 'another mineral being short',
    captured: [listWords],
    title: (count) => `${amount(count, 'industrial project')} short of minerals`,
    rule: 'A project that is building (not paused or queued) needs more of a mineral or of fuel than its colony holds for the units it has left; each project is checked against the colony\'s whole stock, and a spied empire is skipped because it builds from its capital\'s stock.',
    evidence: {
      verification: 'estimated',
      structure: ['FCT_IndustrialProjects.Amount, mineral and fuel needs per unit', 'FCT_Population mineral and fuel stockpiles', 'FCT_IndustrialProjects.Queue, Pause'],
      note: 'The stock is compared with the stored needs of the units left, each project against the colony\'s whole stock; that the game builds from the stock the same way is not checked against the game.',
      assumptions: ['Each project is checked against the colony\'s whole stock, not what other projects of the colony would take first.'],
    },
    columns: [
      { key: 'project', text: 'Project' },
      { key: 'short', text: 'Short of' },
      { key: 'covered', text: 'Stock covers', align: 'end' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      if (ctx.RaceNPR) {
        return []
      }

      const needs = MINERALS.map((mineral) => `FCT_IndustrialProjects.${mineral.name}`).join(', ')
      const stocks = MINERALS.map((mineral) => `FCT_Population.${mineral.name} as Stock${mineral.name}`).join(', ')

      const projects = await rowsOf(ctx, `select FCT_IndustrialProjects.ProjectID, FCT_IndustrialProjects.PopulationID, FCT_IndustrialProjects.Description, FCT_IndustrialProjects.Amount, FCT_IndustrialProjects.FuelRequired, FCT_IndustrialProjects.Queue, FCT_IndustrialProjects.Pause, ${PROJECT_RUNNING} as Verdict, ${needs}, ${stocks}, FCT_Population.FuelStockpile as StockFuel, FCT_Population.PopName, ${COLONY_COLUMNS} from FCT_IndustrialProjects inner join FCT_Population on FCT_Population.PopulationID = FCT_IndustrialProjects.PopulationID ${COLONY_JOINS} where FCT_IndustrialProjects.GameID = ${GameID} and FCT_IndustrialProjects.RaceID = ${RaceID} and ${PROJECT_RUNNING} is not 0 order by FCT_Population.PopName, FCT_IndustrialProjects.Description`)

      const judged = projects.flatMap((project) => {
        const short = projectShortages(project)

        return short.length ? [{ ...project, Short: short }] : []
      })

      return verdictRows(ctx, judged, {
        build: (project) => {
          const [limit] = project.Short

          return {
            id: `project:${project.ProjectID}`,
            cells: {
              project: project.Description,
              short: project.Short.map((item) => item.name).join(', '),
              covered: `${ctx.count(limit.covered, 1)} of ${ctx.count(project.Amount, 1)}`,
            },
            caption: colonyText(project),
            link: project.Short.length === 1 && project.Short[0].mineralId ? linkTo.mineralOutlook(project.Short[0].mineralId) : linkTo.production(project.PopulationID),
            signature: signatureOf(categoriesOf(project.Short.map((item) => item.name))),
          }
        },
      })
    },
  },
  {
    key: 'idle-slipways',
    group: group.key,
    severity: 'info',
    material: 'the idle share crossing 25% of the slipways',
    captured: [bandWords('idle share under 25% of the slipways', 'idle share at 25% or more of the slipways')],
    title: (count) => `${amount(count, 'shipyard')} with idle slipways`,
    rule: 'A shipyard has more slipways than shipyard tasks, so the slipways without a task build nothing.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_Shipyard.Slipways, Capacity, TaskType, SYType, BuildClassID', 'FCT_ShipyardTask', 'FCT_ShipClass.ClassName'],
      note: 'A count comparison on stored rows: a shipyard\'s slipways against its shipyard tasks. The class the shipyard is tooled for is shown and does not decide the warning.',
    },
    columns: [
      { key: 'shipyard', text: 'Shipyard' },
      { key: 'class', text: 'Tooled for' },
      { key: 'slipways', text: 'Idle slipways', align: 'end' },
      { key: 'capacity', text: 'Capacity', align: 'end' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const IDLE = '(FCT_Shipyard.Slipways > (select count(*) from FCT_ShipyardTask where FCT_ShipyardTask.ShipyardID = FCT_Shipyard.ShipyardID))'

      const shipyards = await rowsOf(ctx, `select FCT_Shipyard.ShipyardID, FCT_Shipyard.PopulationID, FCT_Shipyard.ShipyardName, FCT_Shipyard.Slipways, FCT_Shipyard.Capacity, FCT_Shipyard.TaskType, FCT_Shipyard.SYType, FCT_Shipyard.BuildClassID, FCT_ShipClass.ClassName, ${IDLE} as Verdict, (select count(*) from FCT_ShipyardTask where FCT_ShipyardTask.ShipyardID = FCT_Shipyard.ShipyardID) as Tasks, FCT_Population.PopName, ${COLONY_COLUMNS} from FCT_Shipyard inner join FCT_Population on FCT_Population.PopulationID = FCT_Shipyard.PopulationID left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Shipyard.BuildClassID and FCT_ShipClass.GameID = FCT_Shipyard.GameID ${COLONY_JOINS} where FCT_Shipyard.GameID = ${GameID} and FCT_Shipyard.RaceID = ${RaceID} and ${IDLE} is not 0 order by FCT_Population.PopName, FCT_Shipyard.ShipyardName`)

      return verdictRows(ctx, shipyards, {
        build: (shipyard) => ({
          id: `shipyard:${shipyard.ShipyardID}`,
          classLabel: UNTOOLED_YARDS[shipyard.SYType] ? undefined : { cell: 'class', id: shipyard.BuildClassID, name: shipyard.ClassName },
          cells: {
            shipyard: shipyard.ShipyardName,
            class: UNTOOLED_YARDS[shipyard.SYType] || (shipyard.BuildClassID === 0 ? 'None' : shipyard.ClassName ? `${shipyard.ClassName} Class` : unknownCell(ctx, ['the class the shipyard is tooled for'])),
            slipways: figure(ctx, shipyard.Slipways, 'the shipyard\'s slipways', (known) => `${ctx.count(known - shipyard.Tasks)} of ${ctx.count(known)}`),
            capacity: figure(ctx, shipyard.Capacity, 'the shipyard\'s capacity', (known) => `${ctx.count(known)} t`),
          },
          caption: [colonyText(shipyard), SHIPYARD_ACTIVITIES[shipyard.TaskType]].filter(Boolean).join(' · '),
          link: linkTo.shipyards({ yard: shipyard.ShipyardID }),
          signature: signatureOf(bandOf(shipyard.Slipways > 0 ? (shipyard.Slipways - shipyard.Tasks) / shipyard.Slipways : null, [QUARTER])),
        }),
      })
    },
  },
  {
    key: 'obsolete-shipyards',
    group: group.key,
    severity: 'attention',
    title: (count) => `${amount(count, 'shipyard')} tooled to an obsolete class`,
    rule: 'A shipyard is set to build a ship class that is marked obsolete.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_Shipyard.BuildClassID', 'FCT_ShipClass.Obsolete'],
      note: 'A presence check on a stored flag: a shipyard whose build class is marked obsolete. A shipyard set to a class whose row is missing is listed apart, as not evaluated; a shipyard set to no class is not a warning.',
    },
    columns: [
      { key: 'shipyard', text: 'Shipyard' },
      { key: 'class', text: 'Builds' },
      { key: 'slipways', text: 'Slipways', align: 'end' },
      { key: 'capacity', text: 'Capacity', align: 'end' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const OBSOLETE = '(case when FCT_Shipyard.BuildClassID = 0 then 0 else (FCT_ShipClass.Obsolete = 1) end)'

      const shipyards = await rowsOf(ctx, `select FCT_Shipyard.ShipyardID, FCT_Shipyard.PopulationID, FCT_Shipyard.ShipyardName, FCT_Shipyard.BuildClassID, FCT_ShipClass.ClassName, FCT_ShipClass.Obsolete as ClassObsolete, FCT_Shipyard.Slipways, FCT_Shipyard.Capacity, ${OBSOLETE} as Verdict, FCT_Population.PopName from FCT_Shipyard left join FCT_ShipClass on FCT_Shipyard.BuildClassID = FCT_ShipClass.ShipClassID and FCT_ShipClass.GameID = FCT_Shipyard.GameID left join FCT_Population on FCT_Shipyard.PopulationID = FCT_Population.PopulationID where FCT_Shipyard.GameID = ${GameID} and FCT_Shipyard.RaceID = ${RaceID} and ${OBSOLETE} is not 0 order by FCT_Shipyard.Capacity * FCT_Shipyard.Slipways desc`)

      return verdictRows(ctx, shipyards, {
        missing: () => ['the stored obsolete flag of the class the shipyard builds'],
        build: (shipyard) => ({
          id: `shipyard:${shipyard.ShipyardID}`,
          classLabel: { cell: 'class', id: shipyard.BuildClassID, name: shipyard.ClassName },
          cells: {
            shipyard: shipyard.ShipyardName,
            class: shipyard.ClassName ? `${shipyard.ClassName} Class` : unknownCell(ctx, ['the class the shipyard builds']),
            slipways: figure(ctx, shipyard.Slipways, 'the shipyard\'s slipways'),
            capacity: figure(ctx, shipyard.Capacity, 'the shipyard\'s capacity', (known) => `${ctx.count(known)} t`),
          },
          caption: shipyard.PopName || undefined,
          link: linkTo.shipyards({ yard: shipyard.ShipyardID }),
        }),
      })
    },
  },
])
