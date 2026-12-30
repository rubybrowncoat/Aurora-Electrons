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
    return { toggled: {} }
  },
  computed: {
    ...mapGetters(['database', 'savePath', 'GameID', 'RaceID']),

    // How the read of the fleet, race and save open now ended, null until it has. One of another is no answer, even for the moment until the next is in.
    settled() {
      const read = this.fleetWeapons

      return read && read.database === this.database && read.GameID === this.GameID && read.RaceID === this.RaceID && read.fleetId === this.fleetId ? read : null
    },

    current() {
      return this.settled && !this.settled.error ? this.settled : null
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
      this.$asyncComputed.fleetWeapons.update()
    },
  },
  asyncComputed: {
    // Stamped with what it was read for, a failure as well as the rows, so that neither stands for another fleet. Only the read asked for last is kept.
    fleetWeapons: {
      async get() {
        const { database, GameID, RaceID, fleetId } = this

        if (!database || !GameID || !RaceID || fleetId === null) return null
        const subject = { database, GameID, RaceID, fleetId, loaded: null, error: '' }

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
