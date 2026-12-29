import { countedNames } from '../../../utilities/class-plan-view'
import { RESPONSIVENESS, TERMINATION, createRunSlot } from '../../../utilities/search-run'
import { nextTask } from './plan-section'

const IDLE = Object.freeze({ running: false, progress: 0, outcome: null, error: '' })

// A run over the selected plan, a slice at a time: a package search (utilities/class-packages.js, utilities/class-plan.js planReactors) or a sweep (utilities/class-sweeps.js). Its outcome is held until the plan or the save changes, which also ends a run that is still going.
export default {
  data: () => ({ search: IDLE }),
  computed: {
    found() {
      return this.search.outcome ? this.search.outcome.result : null
    },
  },
  watch: {
    evaluation() {
      this.dropSearch()
    },
    context() {
      this.dropSearch(TERMINATION.SAVE_CHANGED)
    },
  },
  beforeDestroy() {
    if (this.$_slot) this.$_slot.invalidate(TERMINATION.CLOSED)
  },
  methods: {
    dropSearch(why = TERMINATION.INPUT_CHANGED) {
      if (this.$_slot) this.$_slot.invalidate(why)
      this.search = IDLE
    },
    stopSearch() {
      if (this.$_slot) this.$_slot.cancel()
    },
    async runSearch(make) {
      if (this.search.running) return
      const slot = (this.$_slot = this.$_slot || createRunSlot())
      const run = slot.start(make())

      this.search = { running: true, progress: 0, outcome: null, error: '' }
      while (run.running) {
        await nextTask()
        if (!slot.isCurrent(run)) return
        run.advance(RESPONSIVENESS.sliceMs)
        this.search.progress = run.progress
      }

      const outcome = slot.publish(run)

      if (outcome && this.$refs.stop && this.$refs.stop.$el === document.activeElement) this.focusRun()
      if (outcome) this.search = { running: false, progress: 1, outcome: Object.freeze(outcome), error: outcome.error || '' }
    },
    applyFound() {
      this.$emit('change', this.found.plan)
      this.focusRun()
    },
    // The control a search starts from (`ref="run"`) takes the focus when the one that had it leaves.
    focusRun() {
      this.$nextTick(() => this.$refs.run?.$el.focus())
    },
    packageText(picks) {
      return countedNames(picks, this.count) || 'none'
    },
  },
}
