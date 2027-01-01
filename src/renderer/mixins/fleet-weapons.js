import { mapGetters } from 'vuex'

import { failureWords } from '../utilities/provenance'
import { loadFleetWeapons } from '../utilities/weapon-readiness'

// The read behind the lists of a fleet's weapons (components/readiness/): the fleet of `fleetId`, or its one ship `shipId`, with the ships that are open. Two lists of the same fleet beside each other read the save once, as the query cache answers the second.
// The host gives `ships`, the ships it lists.
export default {
  props: {
    fleetId: { type: Number, default: null },
    shipId: { type: Number, default: null },
  },
  data() {
    return { toggled: {}, attempt: 0 }
  },
  computed: {
    ...mapGetters(['database', 'savePath', 'GameID', 'RaceID']),

    generation() {
      return this.$store && this.$store.state && this.$store.state.freshness ? this.$store.state.freshness.generation : null
    },

    // How the read of the fleet, race and save open now ended, null until it has. One of another is no answer, even for the moment until the next is in.
    settled() {
      const read = this.fleetWeapons
      const updating = Boolean(this.$asyncComputed && this.$asyncComputed.fleetWeapons && this.$asyncComputed.fleetWeapons.updating)

      return !updating && read && read.database === this.database && read.savePath === this.savePath && read.generation === this.generation && read.GameID === this.GameID && read.RaceID === this.RaceID && read.fleetId === this.fleetId && read.attempt === this.attempt ? read : null
    },

    current() {
      return this.settled && !this.settled.error ? this.settled : null
    },

    revision() {
      return this.current && this.current.loaded ? this.current.loaded.revision || null : null
    },

    revisionKey() {
      const { revision } = this

      return revision ? `${revision.GameID}:${revision.RaceID}:${revision.FleetID}:${revision.gameTime ?? 'unknown'}:${revision.dataVersion ?? 'none'}` : null
    },

    failed() {
      return this.settled ? this.settled.error : ''
    },

    loading() {
      return this.fleetId !== null && !this.settled
    },

    many() {
      return this.ships.length > 1
    },

    // IDs repeat between saves, so the save's file is part of it.
    subject() {
      return [this.savePath, this.GameID, this.RaceID, this.fleetId].join(':')
    },
  },
  watch: {
    // The ships opened are those of one fleet, and stay open when the save is read again.
    subject() {
      this.toggled = {}
    },
  },
  methods: {
    isOpen({ shipId }) {
      return !this.many || Boolean(this.toggled[shipId])
    },

    toggle({ shipId }) {
      this.$set(this.toggled, shipId, !this.toggled[shipId])
    },

    retry() {
      this.attempt += 1
      this.$asyncComputed.fleetWeapons.update()
    },
  },
  asyncComputed: {
    // Stamped with what it was read for, a failure as well as the rows, so that neither stands for another fleet. Only the read asked for last is kept.
    fleetWeapons: {
      async get() {
        const { database, savePath, generation, GameID, RaceID, fleetId, attempt } = this

        if (!database || !GameID || !RaceID || fleetId === null) return null
        const subject = { database, savePath, generation, GameID, RaceID, fleetId, attempt, loaded: null, error: '' }

        try {
          return Object.freeze({ ...subject, loaded: await loadFleetWeapons(database, { GameID, RaceID, FleetID: fleetId }) })
        } catch (error) {
          return Object.freeze({ ...subject, error: failureWords(error) })
        }
      },
      default: null,
    },
  },
}
