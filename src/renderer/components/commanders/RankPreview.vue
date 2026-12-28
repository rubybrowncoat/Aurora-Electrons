<template>
  <div data-rank-preview>
    <div v-if="error" class="panel-body" role="alert">Rank preview unavailable. {{ error }} <v-btn text small @click="load">Retry</v-btn></div>
    <div v-else-if="!context" class="panel-body" role="status">Reading ranks and occupied posts…</div>
    <div v-else-if="ladderError" class="panel-body" role="alert">{{ ladderError }}</div>
    <template v-else>
      <div class="panel-body pt-0">
        <div class="rank-controls d-flex flex-wrap align-center">
          <v-select :value="shape" :items="shapes" label="Target shape" dense outlined hide-details class="rank-shape" @change="setShape" />
          <v-autocomplete ref="plans" :items="plans.items" item-text="name" item-value="id" label="Load scenario" dense outlined hide-details class="rank-plan" :disabled="!plans.items.length" @change="restore" />
          <v-text-field v-model="name" label="New scenario name" dense outlined hide-details class="rank-plan" />
          <v-btn small outlined :disabled="!canSave" :loading="saving" @click="save">Save scenario</v-btn>
          <v-btn small text :disabled="!!preview.problem" aria-label="Download rank preview as CSV" @click="download"><v-icon small left>mdi-download</v-icon>CSV</v-btn>
        </div>
        <div v-if="plans.error || duplicate || notice" class="body-2 mt-1" role="status">{{ plans.error || (duplicate ? 'Choose a different scenario name.' : notice) }}</div>
        <div class="body-2 mt-2">Hypothetical · Posts stay occupied. The preview checks rank requirements, not legal reassignment. Excluded: {{ count(context.excluded) }} retired, deceased or captured.</div>
        <div v-if="preview.problem" class="body-2 mt-1" role="alert"><v-icon small color="warning" class="mr-1">mdi-alert-outline</v-icon>{{ preview.problem }}</div>
        <template v-else>
          <div class="body-2 mt-1" data-rank-summary><strong>Rank changes: {{ count(preview.changed) }}</strong> · Posts to review: {{ count(preview.review) }} · New mismatches: {{ count(preview.failed) }} · Unresolved posts: {{ count(preview.unresolved) }} · Unknown current ranks: {{ count(preview.unknown) }}</div>
          <div v-if="preview.shortages.length" class="body-2 mt-1" data-rank-shortages>
            <strong><v-icon small color="warning" class="mr-1">mdi-alert-outline</v-icon>The target cannot cover all fixed post requirements.</strong>
            <div v-for="issue in preview.shortages" :key="issue">{{ issue }}</div>
          </div>
        </template>
        <div class="rank-controls d-flex flex-wrap align-center mt-3">
          <v-btn-toggle v-model="view" mandatory dense>
            <v-btn small value="targets">Rank targets</v-btn>
            <v-btn small value="officers" :disabled="!!preview.problem">Officer changes</v-btn>
          </v-btn-toggle>
          <v-select v-if="view === 'officers'" v-model="filter" :items="filters" label="Show" dense outlined hide-details class="rank-shape" />
          <span v-else class="body-2">Shares are relative weights, not percentages. Priority 1 is the highest rank.</span>
        </div>
      </div>
      <v-simple-table v-if="view === 'targets'" dense data-rank-targets>
        <thead>
          <tr><th>Priority</th><th>Rank</th><th>Share</th><th class="text-right">Current</th><th class="text-right">Target</th><th class="text-right">Change</th></tr>
        </thead>
        <tbody>
          <tr v-for="(rank, index) in context.ranks" :key="rank.RankID" :data-rank-priority="rank.Priority">
            <td>{{ rank.Priority }}</td>
            <td>{{ rank.RankName }}</td>
            <td class="py-1">
              <v-text-field :value="shares[index]" :aria-label="`${rank.RankName} share`" :error="!validShare(shares[index])" type="number" min="0" max="1000000" step="1" dense outlined hide-details class="rank-share" @input="editShare(index, $event)" />
            </td>
            <template v-if="preview.buckets">
              <td class="text-right">{{ count(preview.buckets[index].actual) }}</td>
              <td class="text-right font-weight-medium">{{ count(preview.buckets[index].target) }}</td>
              <td class="text-right">{{ difference(preview.buckets[index].target - preview.buckets[index].actual) }}</td>
            </template>
            <td v-else colspan="3" class="text-right">—</td>
          </tr>
        </tbody>
        <tfoot v-if="preview.buckets">
          <tr v-if="preview.unknown"><th colspan="3">Unknown current rank</th><th class="text-right">{{ count(preview.unknown) }}</th><th colspan="2" /></tr>
          <tr><th colspan="3">All officers</th><th class="text-right">{{ count(preview.assignments.length) }}</th><th class="text-right">{{ count(preview.assignments.length) }}</th><th /></tr>
        </tfoot>
      </v-simple-table>
      <v-data-table v-else-if="preview.assignments" :headers="headers" :items="shown" :page.sync="page" :items-per-page="10" :footer-props="{ itemsPerPageOptions: [10, 25, 50] }" item-key="person.CommanderID" disable-sort dense no-data-text="No matching officers" data-rank-officers>
        <template #item="{ item }">
          <tr :data-rank-officer="item.person.CommanderID">
            <td>{{ count(item.position) }}</td>
            <td class="py-1"><strong>{{ item.person.Name }}</strong> <span class="caption text--secondary">#{{ item.person.CommanderID }}</span><div>{{ postName(item.person) }}</div></td>
            <td class="text-right">{{ count(item.score, 3) }}</td>
            <td>{{ item.current ? item.current.RankName : 'Unknown' }}</td>
            <td>{{ item.target.RankName }}</td>
            <td class="text-right">{{ item.change === null ? 'Unknown' : difference(item.change) }}</td>
            <td class="py-1">
              <template v-if="item.status">
                <strong v-if="item.status === 'New mismatch'"><v-icon small color="warning">mdi-alert-outline</v-icon> {{ item.status }}</strong>
                <span v-else>{{ item.status }}</span>
                <div v-if="item.post && item.post.issue">{{ item.post.issue }}</div>
                <div v-else-if="item.post">{{ requirement(item.post) }}</div>
              </template>
              <span v-else>—</span>
            </td>
          </tr>
        </template>
      </v-data-table>
    </template>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import countFormat from '../../mixins/count-format'
import { ladderIssue, loadRankPreview, postName, rankCsv, rankPreview, rankShape, validShare } from '../../utilities/rank-preview'
import { readRankScenarios, registerRankScenarios, saveRankScenario } from '../../utilities/rank-scenarios'
import { scopeOf } from '../../utilities/tech-scenarios'

export default {
  mixins: [countFormat],
  props: {
    service: { type: Number, required: true },
    ranking: { type: Object, required: true },
    profile: { type: Object, required: true },
    weights: { type: Array, required: true },
    search: { type: String, default: '' },
  },
  data: () => ({
    context: null,
    error: '',
    shape: 'doubling',
    shapes: [{ text: 'Doubling', value: 'doubling' }, { text: 'Equal shares', value: 'equal' }, { text: 'Custom', value: 'custom' }],
    shares: [],
    view: 'targets',
    filter: 'all',
    filters: [{ text: 'All officers', value: 'all' }, { text: 'Changed ranks', value: 'changed' }, { text: 'Posts to review', value: 'review' }, { text: 'New mismatches', value: 'failed' }, { text: 'Unresolved', value: 'unknown' }],
    headers: [{ text: 'Order', value: 'position' }, { text: 'Officer and post', value: 'person' }, { text: 'Score', value: 'score', align: 'end' }, { text: 'Current rank', value: 'current' }, { text: 'Proposed rank', value: 'target' }, { text: 'Levels gained', value: 'change', align: 'end' }, { text: 'Post rank check', value: 'status' }],
    name: '',
    notice: '',
    revision: 0,
    saving: false,
    page: 1,
  }),
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'GameTime']),
    source() {
      return { database: this.database, GameID: this.GameID, RaceID: this.RaceID, type: this.service }
    },
    scope() {
      return scopeOf({ campaign: this.$store.getters['history/campaign'], RaceID: this.RaceID, gameTime: this.GameTime })
    },
    ladderError() {
      return this.context && ladderIssue(this.context)
    },
    preview() {
      return this.context ? rankPreview(this.context, this.ranking, this.shares) : null
    },
    shown() {
      const query = this.search?.trim().toLowerCase()

      return this.preview.assignments.filter(({ person, change, status, review }) => {
        if (query && !person.Name.toLowerCase().includes(query) && String(person.CommanderID) !== query) return false
        if (this.filter === 'changed') return !!change
        if (this.filter === 'review') return review
        if (this.filter === 'failed') return status === 'New mismatch'
        if (this.filter === 'unknown') return change === null || status === 'Unknown'
        return true
      })
    },
    plans() {
      if (!this.records || !this.scope) return { items: [], error: 'Saving scenarios requires an open campaign and branch.' }
      if (this.records.error) return { items: [], error: this.records.error }
      try {
        return { items: readRankScenarios(this.records.repository, this.scope, this.context.ranks), revision: this.revision }
      } catch (error) {
        return { items: [], error: error.message }
      }
    },
    duplicate() {
      return this.plans.items.some((item) => item.name === this.name.trim())
    },
    canSave() {
      return !this.plans.error && !this.duplicate && !!this.name.trim() && !this.preview.problem
    },
  },
  watch: {
    source: { immediate: true, handler: 'load' },
    preview(value) {
      if (value?.problem) this.view = 'targets'
      this.page = 1
    },
    filter() {
      this.page = 1
    },
    search(value) {
      this.page = 1
      if (value && this.preview?.assignments) this.view = 'officers'
    },
  },
  methods: {
    postName,
    validShare,
    async load() {
      const source = this.source

      this.context = null
      this.error = ''
      this.notice = ''
      this.name = ''
      this.view = 'targets'
      this.filter = 'all'
      try {
        const context = await loadRankPreview(source.database, source, source.type)

        if (source !== this.source || this._isDestroyed) return
        this.context = context
        this.setShape('doubling')
      } catch (error) {
        if (source === this.source) this.error = error.message
      }
    },
    setShape(shape) {
      this.shape = shape
      if (shape !== 'custom') this.shares = rankShape(this.context.ranks, shape)
      this.view = 'targets'
      this.notice = ''
    },
    editShare(index, value) {
      this.shape = 'custom'
      this.$set(this.shares, index, value === '' ? '' : Number(value))
      this.notice = ''
    },
    difference(n) {
      return `${n > 0 ? '+' : ''}${this.count(n)}`
    },
    requirement(post) {
      const rank = (priority) => this.context.ranks[priority - 1]?.RankName || 'Unknown'
      const change = post.before !== post.after ? `${rank(post.before)} → ` : ''

      return `${post.exact ? 'Exactly' : 'At least'} ${change}${rank(post.after)}`
    },
    restore(id) {
      const plan = this.plans.items.find((item) => item.id === id)

      this.$refs.plans.resetPick()
      if (!plan) return
      if (plan.issues.length) {
        this.notice = `Scenario not loaded. ${plan.issues.join(' ')}`
        return
      }
      this.$emit('restore', plan)
      this.setShape('custom')
      this.shares = [...plan.shares]
      this.name = ''
      this.notice = `Loaded ${plan.name} against the current roster.`
    },
    async save() {
      const { context, scope } = this
      const payload = { name: this.name.trim(), profileId: this.profile.id, weights: [...this.weights], shares: [...this.shares] }

      this.saving = true
      try {
        await saveRankScenario(this.records.repository, scope, context.ranks, payload)
        this.revision++
        if (context === this.context && scope === this.scope) {
          if (this.name.trim() === payload.name) this.name = ''
          this.notice = `Saved ${payload.name} on this branch.`
        }
      } catch (error) {
        if (context === this.context && scope === this.scope) this.notice = error.message
      } finally {
        this.saving = false
      }
    },
    download() {
      const text = rankCsv(this.preview, this.profile, this.weights, this.shares, this.context.excluded)
      const link = document.createElement('a')

      link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
      link.download = `rank-preview-${this.profile.id}.csv`
      link.click()
      URL.revokeObjectURL(link.href)
    },
  },
  asyncComputed: {
    records: {
      async get() {
        try {
          const records = await import('../../utilities/scenario-records')

          registerRankScenarios(records.registerAdapter)
          return Object.freeze({ repository: records.openScenarioRecords() })
        } catch (error) {
          return { error: error.message }
        }
      },
      default: null,
    },
  },
}
</script>

<style scoped>
.rank-controls {
  gap: 8px;
}
.rank-shape {
  flex: 1 1 190px;
  max-width: 220px;
}
.rank-plan {
  flex: 1 1 210px;
  max-width: 320px;
}
.rank-share {
  max-width: 124px;
}
</style>
