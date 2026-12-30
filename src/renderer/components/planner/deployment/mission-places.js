import { systemBodyName } from '../../../utilities/aurora'
import { loadJumpPoints } from '../../../utilities/jump-graph'
import { allLoaded, tracked } from '../../../utilities/load-tracking'
import { countLargePlaces, displaySmallPlace, loadBodyPlaces, loadPlacesByKeys, loadSmallPlaces, loadSurveyPlaces } from '../../../utilities/place-data'
import { PLACE_GROUPS, colonyPlaces, fleetPlaces, jumpPointPlaces, lagrangePlaces, searchable, systemPlaces } from '../../../utilities/places'
import { failureWords } from '../../../utilities/provenance'
import { loadAvoidSystems } from '../../../utilities/safe-routes'

// The places a mission can start at, go to and return to, grouped as Route Finder's place picker takes them, with the reads behind them. The page has `database`, `GameID`, `RaceID`, `loadErrors` and the formats of `count-format` and `ship-class-label`.
//
// Bodies and survey locations can run to hundreds of thousands, so a group of them is read when the picker lists it (`needPlaces`), and one that a mission, a saved deployment or a link names is read by its key (`lookUp`).
export const PLACE_LABELS = {
  systems: 'the known systems',
  jumpPoints: 'the jump points',
  colonies: 'the colonies',
  fleets: 'the fleets',
  lagrangePoints: 'the Lagrange points',
  smallPlaces: 'the waypoints, wrecks and contacts',
  placeCounts: 'the bodies and survey locations',
}

const PLACE_INPUTS = Object.keys(PLACE_LABELS)
const BODY_GROUPS = ['planet', 'moon', 'asteroid', 'comet']
const LAZY_GROUPS = [...BODY_GROUPS, 'survey']
const isLazy = (key) => ['body', 'survey'].includes(key.split(':')[0])
const NONE = Object.freeze([])

const rowsOf = async (database, sql) => Object.freeze((await database.query(sql))[0])
const read = (name, load, fallback) => ({
  get: tracked(name, async function () {
    const { database, GameID, RaceID } = this
    const latest = (this.$_latestRead = this.$_latestRead || {})
    const own = (latest[name] = { rows: null })

    own.rows = database && GameID && RaceID ? await load.call(this, database, { GameID, RaceID }) : fallback

    return own.rows
  }),
  default: fallback,
})

export default {
  data: () => ({
    // The groups read on demand, the places read by key, and which keys have been looked up.
    largePlaces: {},
    extraPlaces: {},
    lookedUp: {},
    // Why the latest read of places failed, and what reads them again.
    placeProblem: '',
    placeRetry: null,
  }),
  computed: {
    // Whether the page holds the rows its latest reads gave. A read counts as loaded (`loadErrors`) a moment before its rows replace the ones of the save or race before.
    placesHeld() {
      return allLoaded(this.loadErrors, PLACE_INPUTS) && PLACE_INPUTS.every((key) => this[key] === this.$_latestRead[key].rows)
    },
    systemNames() {
      return new Map(this.systems.map(({ SystemID, Name }) => [SystemID, Name]))
    },
    fleetById() {
      return new Map(this.fleets.map((fleet) => [fleet.FleetID, fleet]))
    },
    places() {
      const name = this.systemName

      return Object.freeze([
        ...searchable([...colonyPlaces(this.colonies, name), ...systemPlaces(this.systems), ...jumpPointPlaces(this.jumpPoints, name), ...lagrangePlaces(this.lagrangePoints, name, this.lagrangeName), ...fleetPlaces(this.fleets.filter(({ SystemID, Ships }) => Ships > 0 && this.systemNames.has(SystemID)), name, this.count)], name),
        ...this.smallPlaces.map((item) => displaySmallPlace(item, this)),
      ])
    },
    // A contact answers to the key of each of its rows.
    placeByKey() {
      return new Map(this.places.flatMap((item) => [item.key, ...(item.aliases || NONE)].map((key) => [key, item])))
    },
    placeGroups() {
      const listed = new Map(PLACE_GROUPS.map(({ id }) => [id, []]))

      this.places.forEach((item) => listed.get(item.group).push(item))

      return PLACE_GROUPS.map((group) => {
        const places = LAZY_GROUPS.includes(group.id) ? this.largePlaces[group.id] || null : Object.freeze(listed.get(group.id))

        return { ...group, places, count: places ? places.length : this.placeCounts[group.id] || 0 }
      })
    },
  },
  watch: {
    database: 'forgetPlaces',
    GameID: 'forgetPlaces',
    RaceID: 'forgetPlaces',
  },
  methods: {
    systemName(id) {
      return this.systemNames.get(id) || `System #${id}`
    },
    lagrangeName(point) {
      return systemBodyName(point, { Name: point.SystemName })
    },
    // The place of a key. One that is not in the save is `unavailable`, and `reading` while a body or survey location is still looked up.
    placeOf(key) {
      return this.placeByKey.get(key) || this.extraPlaces[key] || { key, name: key, unavailable: true, reading: isLazy(key) && !this.lookedUp[key] }
    },
    keepPlace(item) {
      if (!isLazy(item.key)) return
      this.$set(this.extraPlaces, item.key, item)
      this.$set(this.lookedUp, item.key, true)
    },
    forgetPlaces() {
      this.$_placeReads = {}
      this.largePlaces = {}
      this.extraPlaces = {}
      this.lookedUp = {}
      this.placesRead()
    },
    placesRead() {
      this.placeProblem = ''
      this.placeRetry = null
    },
    // Reads the bodies and survey locations of `keys` that are not read yet, and settles once every one of them is looked up.
    async lookUp(keys) {
      const reads = (this.$_placeReads = this.$_placeReads || {})
      const wanted = [...new Set(keys)].filter((key) => isLazy(key) && !this.lookedUp[key])
      const fresh = wanted.filter((key) => !reads[key])

      if (fresh.length) {
        const request = loadPlacesByKeys(this.database, { GameID: this.GameID, RaceID: this.RaceID }, fresh).then((found) => {
          if (reads !== this.$_placeReads) return
          this.placesRead()
          found.forEach(this.keepPlace)
          fresh.forEach((key) => this.$set(this.lookedUp, key, true))
        }, (error) => {
          if (reads !== this.$_placeReads) return
          fresh.forEach((key) => delete reads[key])
          this.placeProblem = `Some places of the mission could not be read: ${failureWords(error)}.`
          this.placeRetry = () => this.lookUp(fresh)
        })

        fresh.forEach((key) => (reads[key] = request))
      }
      await Promise.all(wanted.map((key) => reads[key]))
    },
    needPlaces(group) {
      const reads = (this.$_placeReads = this.$_placeReads || {})
      const bodies = BODY_GROUPS.includes(group)
      const name = bodies ? 'bodies' : group

      if (!LAZY_GROUPS.includes(group) || reads[name]) return
      reads[name] = (bodies ? loadBodyPlaces : loadSurveyPlaces)(this.database, { GameID: this.GameID, RaceID: this.RaceID }).then((found) => {
        if (reads !== this.$_placeReads) return
        this.placesRead()
        ;(bodies ? BODY_GROUPS : [group]).forEach((id) => this.$set(this.largePlaces, id, Object.freeze(found.filter((item) => item.group === id))))
      }, (error) => {
        if (reads !== this.$_placeReads) return
        delete reads[name]
        this.placeProblem = `The ${bodies ? 'bodies' : 'survey locations'} could not be read: ${failureWords(error)}.`
        this.placeRetry = () => this.needPlaces(group)
      })
    },
  },
  asyncComputed: {
    systems: read('systems', loadAvoidSystems, NONE),
    jumpPoints: read('jumpPoints', loadJumpPoints, NONE),
    colonies: read('colonies', (database, { GameID, RaceID }) => rowsOf(database, `select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemID, FCT_Population.Capital, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} order by FCT_Population.Capital desc, FCT_Population.Population desc, FCT_Population.PopName`), NONE),
    // Every fleet of the race, those without ships too, so that a link or a saved deployment of one is told apart from a fleet that is gone.
    fleets: read('fleets', (database, { GameID, RaceID }) => rowsOf(database, `select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Fleet.Speed, FCT_Fleet.ShippingLine, FCT_Fleet.AvoidDanger, FCT_Fleet.AvoidAlienSystems, (select count(*) from FCT_Ship where FCT_Ship.FleetID = FCT_Fleet.FleetID and FCT_Ship.GameID = FCT_Fleet.GameID) as Ships from FCT_Fleet where FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID} order by FCT_Fleet.FleetName`), NONE),
    lagrangePoints: read('lagrangePoints', (database, { GameID, RaceID }) => rowsOf(database, `select FCT_LagrangePoint.LagrangePointID, FCT_LagrangePoint.SystemID, FCT_LagrangePoint.Xcor, FCT_LagrangePoint.Ycor, FCT_LagrangePoint.Distance, FCT_RaceSysSurvey.Name as SystemName, FCT_SystemBody.SystemBodyID, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBodyName.Name as SystemBodyName, FCT_Star.ComponentNumber from FCT_LagrangePoint inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_LagrangePoint.SystemID and FCT_RaceSysSurvey.RaceID = ${RaceID} and FCT_RaceSysSurvey.GameID = ${GameID} left join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_LagrangePoint.PlanetID left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_LagrangePoint.PlanetID and FCT_SystemBodyName.RaceID = ${RaceID} and FCT_SystemBodyName.GameID = ${GameID} left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID where FCT_LagrangePoint.GameID = ${GameID}`), NONE),
    smallPlaces: read('smallPlaces', function (database, scope) {
      return loadSmallPlaces(database, scope, this.count)
    }, NONE),
    placeCounts: read('placeCounts', countLargePlaces, Object.freeze({})),
  },
}
