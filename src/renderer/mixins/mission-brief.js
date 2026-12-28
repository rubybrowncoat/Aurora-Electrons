import { mapGetters } from 'vuex'

import { PRESETS, PRESET_KEYS, additionsOf, applyPreview, deleteBrief, emptyBrief, evaluateBrief, moveBrief, normaliseBrief, previewPreset, problemsOf, readBriefs, registerBriefs, sameBrief, saveBrief, withAxes, withField } from '../utilities/mission-briefs'
import { scopeOf } from '../utilities/tech-scenarios'
import { oneOf } from './persisted-view'

// The two fields a page declares in its own `persistedView` (a component takes one persisted view: two share their method names): the uuid of the brief the race last had open, and the unit its size is typed in.
export const briefSelectedField = (key) => ({ key, default: null, scope: 'race', valid: (value) => value === null || typeof value === 'string' })
export const briefSizeUnitField = (key) => ({ key, default: 'tons', valid: oneOf(['hs', 'tons']) })

// The mission briefs of the race on a page that judges alternatives against them (utilities/mission-briefs.js): the draft being edited, the saved briefs, the preview of a preset and the verdict of every alternative. The briefs are one set for the race, whichever page edits them. Another save, or another race of it, empties the draft.
//
// The page declares `briefSelected` and `briefSizeUnit` with the fields above, lists this mixin after its `persistedView` (the brief last opened has to be restored for a new race before the briefs of that race are looked through for it), and gives:
// - `briefAlternatives`, a computed list of `{ id, name, figures }`, as `evaluateBrief` takes it;
// - `briefReady`, a computed flag, only where the section is drawn before the page's inputs are in: nothing is judged while it is false;
// - `onBriefApplied(draft, applied)`, a method, only where a preset sets something on the page beside the draft: called once the ticked fields (`applied`, their keys) are in the draft.
//
// The section's card, head and guide are the page's own, since its key and topic are literals of the page; components/planner/MissionBriefChips.vue, MissionBriefActions.vue and MissionBriefPanel.vue draw the rest, the last from `briefPanel`, and the last two answer through `briefListeners`.
export default {
  data() {
    return {
      // The draft every alternative is judged against, the saved brief it was opened from (its uuid) and what a preset would change, as ticked fields, before it is applied.
      briefDraft: emptyBrief(),
      briefOrigin: null,
      // The revision and the payload the draft was opened at (or last saved at), kept apart from the list, which a later read moves on: a save is judged against these, so a change another writer made meanwhile is found however often the list was read again.
      briefBaseline: null,
      // The fields whose typed text is not a figure (the panel reports them) and a count the panel starts its text over at when another brief is opened.
      briefInvalid: [],
      briefOpening: 0,
      briefPreview: null,
      briefAccepted: [],
      briefPresets: PRESET_KEYS.map((key) => ({ key, label: PRESETS[key].label, summary: PRESETS[key].summary })),
      // Why the last write of a brief failed, the stored brief a stale save found, a brief waiting for the answer to discarding the unsaved changes, and a count that makes the briefs be read again after a write.
      briefMessage: '',
      briefSaveTried: false,
      briefConflict: null,
      pendingBrief: null,
      briefRevision: 0,
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'GameTime']),

    briefContext() {
      return { GameID: this.GameID, RaceID: this.RaceID }
    },

    // The campaign and branch of the open save once settled, and the scope of the race's briefs: null until both are known.
    briefScope() {
      return scopeOf({ campaign: this.$store.getters['history/campaign'], RaceID: this.RaceID, gameTime: this.GameTime })
    },

    // The briefs of the race in the campaign as the open save reads them (see readBriefs); one made at a later game time is listed apart and is not applied.
    briefRead() {
      return { ...readBriefs(this.briefRecords ? this.briefRecords.repository : null, this.briefScope), revision: this.briefRevision }
    },

    briefSaved() {
      return this.briefRead.entries.filter((entry) => !entry.ahead)
    },

    briefAhead() {
      return this.briefRead.entries.filter((entry) => entry.ahead)
    },

    // The saved brief the draft was opened from, at the revision it was opened at, or null for a new one (or one another tab deleted). The list's own revision is never used: it moves on with every read.
    briefEntry() {
      const listed = this.briefOrigin !== null && this.briefBaseline !== null && this.briefSaved.some((entry) => entry.uuid === this.briefOrigin)

      return listed ? { uuid: this.briefOrigin, revision: this.briefBaseline.revision, payload: this.briefBaseline.payload } : null
    },

    briefProblems() {
      return problemsOf(this.briefDraft)
    },

    briefCanSave() {
      return this.briefProblems.length === 0 && this.briefInvalid.length === 0
    },

    // Whether the draft says something else than the saved brief it was opened from (or than a blank one), or a field holds text that is not a figure yet.
    briefDirty() {
      return this.briefInvalid.length > 0 || !sameBrief(this.briefDraft, this.briefEntry ? this.briefEntry.payload : emptyBrief())
    },

    briefReady() {
      return true
    },

    briefEvaluation() {
      return evaluateBrief(this.briefDraft, this.briefReady ? this.briefAlternatives : [])
    },

    briefNotice() {
      const details = [this.briefRecords && this.briefRecords.error ? `The scenario records are not available (${this.briefRecords.error}), so a brief cannot be kept.` : '', this.briefRead.error ? `The briefs cannot be read (${this.briefRead.error.message}).` : '', ...this.briefRead.notes.map((note) => note.reason)].filter(Boolean).join(' ')

      if (Array.isArray(this.briefMessage)) {
        return details ? [...this.briefMessage, { text: ` ${details}` }] : this.briefMessage
      }

      return [this.briefMessage, details].filter(Boolean).join(' ')
    },

    briefPanel() {
      return {
        draft: this.briefDraft,
        identity: this.briefOpening,
        saved: this.briefSaved,
        ahead: this.briefAhead,
        selected: this.briefEntry ? this.briefEntry.uuid : null,
        evaluation: this.briefEvaluation,
        preview: this.briefPreview,
        accepted: this.briefAccepted,
        sizeUnit: this.briefSizeUnit,
        message: this.briefNotice,
        saveTried: this.briefSaveTried,
        conflict: this.briefConflict,
        pending: this.pendingBrief,
      }
    },

    briefListeners() {
      return {
        select: this.selectBrief,
        new: this.newBrief,
        preset: this.previewBriefPreset,
        field: this.setBriefField,
        axes: this.setBriefAxes,
        invalid: this.setBriefInvalid,
        'size-unit': this.setBriefSizeUnit,
        toggle: this.toggleBriefItem,
        apply: this.applyBriefPreview,
        'cancel-preview': this.cancelBriefPreview,
        save: () => this.saveBriefDraft(false),
        'save-over': () => this.saveBriefDraft(true),
        remove: this.removeBrief,
        move: this.moveBriefHere,
        discard: this.discardPendingBrief,
        keep: this.keepPendingBrief,
      }
    },
  },
  watch: {
    briefContext() {
      this.clearBrief()
    },

    database() {
      this.clearBrief()
    },

    // The briefs are read again (the records load after the page, a save was made, a write landed): the brief the race last opened is restored once it is there.
    briefSaved() {
      this.restoreBrief()
    },
  },
  methods: {
    onBriefApplied() {},

    // Empties the draft and what hangs on it. The brief the race last opened stays remembered, so the briefs of the next save restore it.
    clearBrief() {
      this.briefDraft = emptyBrief()
      this.briefOrigin = null
      this.briefBaseline = null
      this.briefInvalid = []
      this.briefOpening += 1
      this.briefPreview = null
      this.briefAccepted = []
      this.briefMessage = ''
      this.briefSaveTried = false
      this.briefConflict = null
      this.pendingBrief = null
    },

    // Opens a saved brief (target.uuid) or a blank one (target.blank) as the draft.
    enterBrief(target) {
      const entry = target.blank ? null : this.briefSaved.find((item) => item.uuid === target.uuid) || null

      this.clearBrief()
      this.briefOrigin = entry ? entry.uuid : null
      this.briefBaseline = entry ? { revision: entry.revision, payload: normaliseBrief(entry.payload) } : null
      this.briefDraft = entry ? normaliseBrief(entry.payload) : emptyBrief()
      this.briefSelected = entry ? entry.uuid : null
    },

    // Opens the target at once, or asks first when the draft has changes that would be lost.
    requestBrief(target) {
      if (this.briefDirty) {
        this.pendingBrief = target
      } else {
        this.enterBrief(target)
      }
    },

    // Opens the saved brief `uuid` (none or null opens a blank one). A brief that is not listed as applying to this save, one made at a later game time among them, is not opened.
    selectBrief(uuid) {
      if (uuid && !this.briefSaved.some((entry) => entry.uuid === uuid)) {
        return
      }

      this.requestBrief(uuid ? { uuid } : { blank: true })
    },

    newBrief() {
      this.requestBrief({ blank: true })
    },

    discardPendingBrief() {
      if (this.pendingBrief) {
        this.enterBrief(this.pendingBrief)
      }
    },

    keepPendingBrief() {
      this.pendingBrief = null
    },

    // Opens the brief the race last had open, once its briefs are read and nothing has been opened or typed.
    restoreBrief() {
      if (this.briefOrigin === null && !this.briefDirty && this.briefSelected && this.briefSaved.some((entry) => entry.uuid === this.briefSelected)) {
        this.enterBrief({ uuid: this.briefSelected })
      }
    },

    setBriefField(key, value) {
      this.briefDraft = withField(this.briefDraft, key, value)
    },

    // The fields the panel holds text in that is not a figure: the draft cannot be kept while there are any, and they count as changes.
    setBriefInvalid(keys) {
      this.briefInvalid = keys
    },

    setBriefAxes(axes) {
      this.briefDraft = withAxes(this.briefDraft, axes)
    },

    setBriefSizeUnit(unit) {
      this.briefSizeUnit = unit
    },

    // Lists what a preset would change in the draft, every empty field ticked and every field that has a value not, and changes nothing.
    previewBriefPreset(key) {
      this.briefPreview = previewPreset(this.briefDraft, key)
      this.briefAccepted = additionsOf(this.briefPreview)
      this.briefMessage = ''
    },

    toggleBriefItem(key) {
      this.briefAccepted = this.briefAccepted.includes(key) ? this.briefAccepted.filter((item) => item !== key) : [...this.briefAccepted, key]
    },

    // Writes the ticked fields of the preview to the draft. The saved brief changes only on Save.
    applyBriefPreview() {
      if (!this.briefPreview) {
        return
      }

      const outcome = applyPreview(this.briefDraft, this.briefPreview, this.briefAccepted)

      this.briefDraft = outcome.draft
      const applied = outcome.applied.length
      this.briefMessage = applied ? [{ text: `${applied} ${applied === 1 ? 'field' : 'fields'} of the ` }, { label: this.briefPreview.label }, { text: ' preset applied to the draft. The saved brief stays as it is until ' }, this.briefEntry ? { label: 'Save' } : { text: 'Save' }, { text: '.' }] : 'No field was ticked, so the draft is unchanged.'
      this.briefPreview = null
      this.briefAccepted = []

      if (applied) {
        this.onBriefApplied(outcome.draft, outcome.applied)
      }
    },

    cancelBriefPreview() {
      this.briefPreview = null
      this.briefAccepted = []
    },

    // Keeps the draft: a new record, or the saved brief it was opened from. A saved brief that changed meanwhile is not written over unless `overwrite` says so.
    async saveBriefDraft(overwrite) {
      this.briefSaveTried = true

      if (!this.briefCanSave) {
        this.briefMessage = this.briefInvalid.length ? 'A field holds text that is not a figure, so the brief is not kept. Correct the field or empty it.' : `The brief is not valid: ${this.briefProblems.join('; ')}`

        return
      }

      const payload = normaliseBrief(this.briefDraft)
      const outcome = await saveBrief(this.briefRecords ? this.briefRecords.repository : null, this.briefScope, { entry: this.briefEntry, payload, overwrite })

      if (outcome.ok) {
        this.briefOrigin = outcome.record.uuid
        this.briefBaseline = { revision: outcome.record.revision, payload }
        this.briefSelected = outcome.record.uuid
        this.briefConflict = null
        this.briefMessage = ''
        this.briefSaveTried = false
        this.briefRevision += 1
      } else if (outcome.code === 'revision-conflict') {
        this.briefConflict = { name: outcome.stored.name, revision: outcome.revision }
        this.briefMessage = ''
      } else {
        this.briefMessage = outcome.message
      }
    },

    async removeBrief() {
      const entry = this.briefEntry

      if (!entry) {
        return
      }

      const outcome = await deleteBrief(this.briefRecords ? this.briefRecords.repository : null, this.briefScope, entry)

      if (outcome.ok) {
        this.clearBrief()
        this.briefSelected = null
        this.briefRevision += 1
      } else {
        this.briefMessage = outcome.message
      }
    },

    // Moves a brief made at a later game time to this save, so that it applies here.
    async moveBriefHere(uuid) {
      const entry = this.briefAhead.find((item) => item.uuid === uuid)

      if (!entry) {
        return
      }

      const outcome = await moveBrief(this.briefRecords ? this.briefRecords.repository : null, this.briefScope, entry)

      if (outcome.ok) {
        this.briefMessage = `The brief ${entry.name} now applies to this save.`
        this.briefRevision += 1
      } else {
        this.briefMessage = outcome.message
      }
    },
  },
  asyncComputed: {
    // The repository of scenario records, loaded when the page is: its module needs the app's settings store, so a page that is read without it still loads.
    briefRecords: {
      async get() {
        try {
          const records = await import('../utilities/scenario-records')

          registerBriefs(records.registerAdapter)

          return Object.freeze({ repository: records.openScenarioRecords(), error: null })
        } catch (error) {
          return Object.freeze({ repository: null, error: error.message })
        }
      },
      default: null,
    },
  },
}
