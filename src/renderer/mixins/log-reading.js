import { mapGetters } from 'vuex'

import { pacer } from '../utilities/log-record'
import { failureWords } from '../utilities/provenance'

// For the section `section` of the Game Log, which works something out from the race's messages, in slices and after the page has drawn. `rows` are the save's events as the page read them, with the log's window (`logWindow`), the error of a window that could not be read (`windowFailed`) and the open save, game and race they were read from (`scope`: { database, GameID, RaceID }); `archive` is the race's record in the event archive, or null.
//
// The section defines `readLog(source, pause)`, `source` being { rows, window, failed, archive, database, GameID, RaceID, GameTime }: what `raceRecord` takes and the open save. `reading` is what it returned, for the rows, the archive, the race and the save open now: anything worked out for others is dropped, never shown. `reading` is null while `pending`, or when the reading itself `failed`, which is then the reason. `windowFailure` is the reason the save's log could not be read, or null: the reading then holds the archive alone, and the section says so. A section that is hidden or folded reads nothing until it is opened.
export default (section) => ({
  inject: { sectionHost: { default: null } },
  props: {
    rows: { type: Array, required: true },
    archive: { type: Object, default: null },
  },
  data() {
    return { loaded: null, run: 0 }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'GameTime', 'RaceID']),

    // Whether the section is drawn unfolded. A custom page draws only the sections picked for it, whatever the page itself hides.
    open() {
      const { getters } = this.$store

      return this.sectionHost ? this.sectionHost.placed(section) && !this.sectionHost.folded(section) : !getters['sections/isHidden'](section) && !getters['sections/isFolded'](section)
    },

    // What the section is worked out from, anew whenever any of it changes.
    source() {
      const { rows, archive, database, GameID, RaceID, GameTime } = this

      return { rows, window: rows.logWindow || null, failed: rows.windowFailed || null, archive, database, GameID, RaceID, GameTime }
    },

    // What was worked out, while it is for what is open now.
    current() {
      const { loaded, source } = this

      return loaded && Object.keys(source).every((key) => loaded.source[key] === source[key]) ? loaded : null
    },

    pending() {
      return !this.current
    },

    failed() {
      return this.current ? this.current.failed : null
    },

    reading() {
      return this.current ? this.current.reading : null
    },

    windowFailure() {
      return this.source.failed ? failureWords(this.source.failed) : null
    },
  },
  watch: {
    source: {
      immediate: true,
      handler() {
        this.load()
      },
    },
    open(open) {
      if (!open) {
        this.run++
      } else if (!this.current) {
        this.load()
      }
    },
  },
  beforeDestroy() {
    this.run++
  },
  methods: {
    async load() {
      const run = ++this.run

      if (!this.open) {
        return
      }

      const { source } = this
      const { rows, database, GameID, RaceID } = source

      this.loaded = null

      // The page keeps the rows of the save before until the new ones are read.
      if (!database || !rows.scope || rows.scope.database !== database || rows.scope.GameID !== GameID || rows.scope.RaceID !== RaceID) {
        return
      }

      const pause = pacer(() => run !== this.run)
      let loaded

      try {
        // The page draws before the messages are gone through.
        await pause(true)
        loaded = { source, reading: await this.readLog(source, pause), failed: null }
      } catch (error) {
        loaded = { source, reading: null, failed: failureWords(error) }
      }

      if (run === this.run) {
        this.loaded = Object.freeze(loaded)
      }
    },
  },
})
