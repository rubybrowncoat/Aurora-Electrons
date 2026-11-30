import { linkTo } from '../deep-links'
import { loadNavalHierarchy } from '../naval-hierarchy'
import { loadNavalReview } from '../naval-review'
import { amount, checksOf, colonyText, COLONY_COLUMNS, COLONY_JOINS, figure, lacking, rowsOf, unknownCell, verdictRows } from './common'

// The most fleets a row of the junior holder check names; the rest are counted.
const FLEETS_NAMED = 5

export const group = { key: 'administration', title: 'Administration', summary: 'Review colonies, naval administrations and sectors missing a required governor or commander.' }

// The name of the colony a post is based at: blank where it has none (a colony id of 0), a dash with the unavailable result where its id or the colony's name is not stored.
const baseCell = (ctx, row) => row.PopName || (row.PopulationID === 0 ? '' : unknownCell(ctx, [row.PopulationID === null ? 'the colony the post is based at' : 'the name of the colony the post is based at']))

export const checks = checksOf([
  {
    key: 'governorless-populations',
    group: group.key,
    severity: 'attention',
    title: (count) => amount(count, 'population') + ' without governor',
    rule: 'A colony with people on it has no governor.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_Population.Population', 'FCT_Commander.CommandID', 'FCT_Commander.CommandType'],
      note: 'A presence check on stored rows: a colony with a stored population above 0 that no governor (a commander row of command type 3) is assigned to. A commander of another command type whose command id equals the colony\'s, such as an academy commandant or a ground formation\'s commander, does not count. A colony whose population is not stored is listed apart, as not evaluated.',
    },
    columns: [
      { key: 'colony', text: 'Colony' },
      { key: 'population', text: 'Population', align: 'end' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const populations = await rowsOf(ctx, `select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.Population, (FCT_Population.Population > 0) as Verdict, ${COLONY_COLUMNS} from FCT_Population left join FCT_Commander on FCT_Population.PopulationID = FCT_Commander.CommandID and FCT_Commander.CommandType = 3 and FCT_Commander.GameID = ${GameID} ${COLONY_JOINS} where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} and FCT_Commander.CommanderID is NULL and (FCT_Population.Population > 0) is not 0 order by FCT_Population.Population desc`)

      return verdictRows(ctx, populations, {
        missing: (population) => lacking(population, { Population: 'the colony\'s population' }),
        build: (population) => ({
          id: `colony:${population.PopulationID}`,
          cells: {
            colony: colonyText(population),
            population: figure(ctx, population.Population, 'the colony\'s population', (known) => ctx.count(known * 1000000)),
          },
          link: linkTo.commanders({ colony: population.PopulationID }),
        }),
      })
    },
  },
  {
    key: 'commanderless-naval-administrations',
    group: group.key,
    severity: 'attention',
    title: (count) => amount(count, 'naval administration') + ' without commander',
    rule: 'A naval administration has no commander.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_NavalAdminCommand', 'FCT_Commander.CommandID', 'FCT_Commander.CommandType'],
      note: 'A naval administration with no assigned naval administration commander. Commanders assigned to other command types whose target matches this administration, such as ground formation commanders, do not count.',
    },
    columns: [
      { key: 'administration', text: 'Administration' },
      { key: 'colony', text: 'Colony' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const administrations = await rowsOf(ctx, `select FCT_NavalAdminCommand.NavalAdminCommandID, FCT_NavalAdminCommand.AdminCommandName, FCT_NavalAdminCommand.PopulationID, FCT_Population.PopName from FCT_NavalAdminCommand left join FCT_Commander on FCT_NavalAdminCommand.NavalAdminCommandID = FCT_Commander.CommandID and FCT_Commander.CommandType = 12 and FCT_Commander.GameID = ${GameID} left join FCT_Population on FCT_NavalAdminCommand.PopulationID = FCT_Population.PopulationID where FCT_NavalAdminCommand.GameID = ${GameID} and FCT_NavalAdminCommand.RaceID = ${RaceID} and FCT_Commander.CommanderID is NULL`)

      return administrations.map((administration) => ({
        id: `admin:${administration.NavalAdminCommandID}`,
        cells: {
          administration: administration.AdminCommandName,
          colony: baseCell(ctx, administration),
        },
        link: linkTo.commanders(),
      }))
    },
  },
  {
    key: 'junior-naval-administrations',
    group: group.key,
    severity: 'attention',
    title: (count) => amount(count, 'naval administration') + ' with a junior commander',
    rule: 'A naval administration\'s commander is junior to the rank the game requires, so the command passes no bonus.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_NavalAdminCommand', 'FCT_Commander.RankID', 'FCT_Ranks.Priority', 'FCT_NavalAdminCommand.MinimumRankPriority', 'FCT_Fleet.ParentCommandID'],
      note: 'The rank a command requires is the one the naval command review on the Commanders page derives: one above the most senior captain of its own fleets (fleets under no command count at the root), or one above the lowest naval rank when it has none, raised to its stored minimum, and raised again until it is senior to every command under it and to their commanders, at most the top of the race\'s naval ladder. A command whose commander is of a lower rank is not effective under the strict rule and passes no bonus to the fleets whose chain reaches it; they are listed. A command whose holder rank or requirement the save cannot settle is listed apart, as not evaluated.',
    },
    columns: [
      { key: 'administration', text: 'Administration' },
      { key: 'holder', text: 'Commander' },
      { key: 'required', text: 'Required rank' },
      { key: 'reason', text: 'Because' },
      { key: 'fleets', text: 'Fleets losing the chain' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx
      const model = await loadNavalHierarchy(ctx.database, { GameID, RaceID })
      const review = await loadNavalReview(ctx.database, { GameID, RaceID }, model)
      const fleetNames = new Map(review.fleets.map((fleet) => [fleet.id, fleet.name]))
      const fleetsCell = (ids) => (ids.length ? `${ctx.count(ids.length)}: ${ids.slice(0, FLEETS_NAMED).map((id) => fleetNames.get(id)).join(', ')}${ids.length > FLEETS_NAMED ? ` and ${ctx.count(ids.length - FLEETS_NAMED)} more` : ''}` : ctx.count(0))
      const link = (command) => linkTo.commanders({ commander: command.holder.id })
      const holderText = (command) => `${command.holder.name || `commander ${command.holder.id}`} (${review.rankName(command.holder.priority)})`
      const junior = review.findings.filter((finding) => finding.kind === 'junior').map((finding) => {
        const command = review.commands.get(finding.commandId)

        return {
          id: `admin:${command.id}`,
          cells: { administration: command.name, holder: holderText(command), required: review.rankName(command.required.priority), reason: command.required.reason.text, fleets: fleetsCell(finding.data.lostFleets) },
          link: link(command),
        }
      })
      const unsettled = review.notEvaluated.filter((item) => item.subject === 'command' && review.commands.get(item.id).standing === 'unknown').map((item) => {
        const command = review.commands.get(item.id)

        return {
          id: `admin:${command.id}`,
          cells: { administration: command.name, holder: command.holder.missing ? unknownCell(ctx, [command.holder.missing]) : holderText(command), required: unknownCell(ctx, [item.missing]), reason: '', fleets: '' },
          link: link(command),
          unevaluated: ctx.unknown([item.missing]),
        }
      })

      return [...junior, ...unsettled.filter((row, at) => unsettled.findIndex((other) => other.id === row.id) === at)]
    },
  },
  {
    key: 'commanderless-sectors',
    group: group.key,
    severity: 'attention',
    title: (count) => amount(count, 'sector') + ' without commander',
    rule: 'A sector has no commander.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_SectorCommand', 'FCT_Commander.CommandID', 'FCT_Commander.CommandType'],
      note: 'A sector with no assigned sector commander. Commanders assigned to other command types whose target matches this sector, such as ground formation commanders, do not count.',
    },
    columns: [
      { key: 'sector', text: 'Sector' },
      { key: 'colony', text: 'Colony' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const sectors = await rowsOf(ctx, `select FCT_SectorCommand.SectorCommandID, FCT_SectorCommand.SectorName, FCT_SectorCommand.PopulationID, FCT_Population.PopName from FCT_SectorCommand left join FCT_Commander on FCT_SectorCommand.SectorCommandID = FCT_Commander.CommandID and FCT_Commander.CommandType = 4 and FCT_Commander.GameID = ${GameID} left join FCT_Population on FCT_SectorCommand.PopulationID = FCT_Population.PopulationID where FCT_SectorCommand.GameID = ${GameID} and FCT_SectorCommand.RaceID = ${RaceID} and FCT_Commander.CommanderID is NULL`)

      return sectors.map((sector) => ({
        id: `sector:${sector.SectorCommandID}`,
        cells: {
          sector: sector.SectorName,
          colony: baseCell(ctx, sector),
        },
        link: linkTo.commanders(),
      }))
    },
  },
])
