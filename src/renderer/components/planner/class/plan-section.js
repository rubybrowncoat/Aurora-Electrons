import { RESPONSIVENESS } from '../../../utilities/search-run'
import planFormat from './plan-format'

// A new task once the browser has had its turn, which still comes in a hidden window.
export const nextTask = () => new Promise((resolve) => {
  const channel = new MessageChannel()

  channel.port1.onmessage = () => resolve()
  channel.port2.postMessage(null)
})

// How long the plan rests before the tables follow it, so that a run of edits is worked out once.
const REST_MS = 150

// Whether a section is drawn and unfolded, so that a closed one does no work.
export const openSection = (section) => ({
  inject: { sectionHost: { default: null } },
  computed: {
    open() {
      const { getters } = this.$store

      return !getters['sections/isHidden'](section) && !(this.sectionHost ? this.sectionHost.folded(section) : getters['sections/isFolded'](section))
    },
  },
})

// What every section of the Class Planner takes: the selected fit, the fit its changes are shown against (null for the fit itself) and the context of the race. A fit is `{ key, name, saved, plan, evaluation }`; the saved class is read-only, and an edit of the other fits is emitted as a whole new plan (`change`).
//
// `tables` names the tables a section works out row by row: `{ rowsName() { return tasks } }`, each task a function that gives one row. They are worked out only while the section is open, a slice at a time after the plan has come to rest, and shown as `tables.rowsName = { rows, stale }`: `rows` null until the first are in, `stale` while the rows still belong to the plan before. A change that leaves the evaluation and `tableInputs` (what else the tasks read) as they were, a new name for one, works nothing out again.
export default (section, tables = {}) => {
  const names = Object.keys(tables)
  const blank = () => Object.fromEntries(names.map((name) => [name, { rows: null, stale: false, error: '' }]))

  return {
    mixins: [planFormat, openSection(section)],
    props: {
      fit: { type: Object, required: true },
      baseline: { type: Object, default: null },
      context: { type: Object, required: true },
    },
    data: () => ({ tables: blank() }),
    computed: {
      plan() {
        return this.fit.plan
      },
      evaluation() {
        return this.fit.evaluation
      },
      editable() {
        return !this.fit.saved
      },
      tableInputs() {
        return []
      },
      ...Object.fromEntries(names.map((name) => [`${name}Tasks`, function () {
        return this.open ? { fit: this.fit.key, context: this.context, inputs: [this.evaluation, ...this.tableInputs], tasks: tables[name].call(this) } : null
      }])),
    },
    watch: Object.fromEntries(names.map((name) => [`${name}Tasks`, {
      immediate: true,
      handler(request, previous) {
        this.fillTable(name, request, previous)
      },
    }])),
    beforeDestroy() {
      names.forEach((name) => this.fillTable(name, null))
    },
    methods: {
      change(patch) {
        if (this.editable) this.$emit('change', { ...this.plan, ...patch })
      },
      // Applies a row and moves the focus to the row that is now in the fit, since the control used leaves with the change.
      applyRow(patch) {
        this.change(patch)
        this.$nextTick(() => this.$el.querySelector('[data-current]')?.focus())
      },
      async fillTable(name, request, previous = null) {
        const same = Boolean(previous && request) && previous.fit === request.fit && previous.context === request.context

        if (same && !this.tables[name].error && request.inputs.every((input, index) => input === previous.inputs[index])) return
        const runs = (this.$_runs = this.$_runs || {})
        const run = (runs[name] = {})
        const current = () => runs[name] === run

        if (!request) return
        const held = same ? this.tables[name].rows : null

        this.tables[name] = { rows: held, stale: true, error: '' }
        if (held) await new Promise((resolve) => setTimeout(resolve, REST_MS))
        else await nextTask()

        const rows = []
        let started = performance.now()

        try {
          for (const task of request.tasks) {
            if (!current()) return
            rows.push(task())
            if (performance.now() - started > RESPONSIVENESS.sliceMs) {
              await nextTask()
              started = performance.now()
            }
          }
        } catch (error) {
          if (current()) this.tables[name] = { rows: null, stale: false, error: error.message }
          return
        }

        if (current()) this.tables[name] = { rows: Object.freeze(rows), stale: false, error: '' }
      },
    },
  }
}
