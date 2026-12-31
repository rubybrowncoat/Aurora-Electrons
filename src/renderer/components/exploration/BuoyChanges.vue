<template>
  <div class="px-4 pb-4" data-buoy-history>
    <div v-if="!branch">No campaign branch has been identified for this save.</div>
    <template v-else>
      <div v-if="!run" class="mb-2">Recording is off. Enable buoy history in <router-link to="/settings">Settings</router-link>.</div>
      <div v-if="history.error" role="alert">Buoy history could not be read: {{ history.error }}.</div>
      <div v-else-if="!captures.length">{{ run ? 'The next complete save read will establish the first observation.' : 'No observations on this branch.' }}</div>
      <template v-else>
        <div class="d-flex align-center flex-wrap">
          <v-autocomplete v-if="captures.length > 1" v-model="chosen" class="buoy-date mr-4 mb-2" label="Observation" dense outlined hide-details :items="dates" />
          <div class="mb-2" :data-buoy-state="result.state">
            <strong v-if="captures.length === 1">{{ date(after.t) }} · </strong>
            <template v-if="result.state === 'compared'">{{ tally(after) }} · {{ tally(before) }} at {{ date(before.t) }}</template>
            <template v-else-if="result.state === 'baseline'">First observation: {{ tally(after) }}. No earlier comparison.</template>
            <template v-else-if="result.state === 'gap'">{{ tally(after) }}. First observation after a gap, so no comparison.</template>
            <template v-else>{{ gaps[result.state] }} No comparison.</template>
          </div>
        </div>
        <div v-if="result.state === 'compared'" class="caption text--secondary">{{ coverage[result.coverage] }} A missing salvo alone gives no cause.</div>
        <div v-if="result.state === 'compared' && !result.changes.length" class="mt-2">No previously recorded salvo changed or disappeared.</div>
        <v-data-table v-if="result.changes.length" :headers="headers" :items="result.changes" item-key="old.id" dense :items-per-page="10">
          <template #[`item.old.name`]="{ item }">{{ item.old.name }}<div class="caption text--secondary">Salvo {{ item.old.id }}</div></template>
          <template #[`item.old.place`]="{ item }">{{ position(item.old) }}</template>
          <template #[`item.kind`]="{ item }">
            {{ labels[item.kind] }}
            <div v-if="item.next" class="caption">{{ detail(item.old, item.next) }}</div>
            <div v-if="item.time !== undefined" class="caption">{{ date(item.time) }}</div>
          </template>
        </v-data-table>
      </template>
    </template>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import countFormat from '../../mixins/count-format'
import { gameTime } from '../../utilities/aurora'
import { buoyFileProblem, buoyRun, compareBuoys } from '../../utilities/buoy-history'
import { buoyStore, eventStore } from '../../utilities/history'
import { eventFileProblem } from '../../utilities/event-archive'

export default {
  name: 'BuoyChanges',
  mixins: [countFormat],
  data: () => ({
    picked: null,
    gaps: { failed: 'The inventory read failed.', incomplete: 'The inventory was incomplete.', limit: 'The inventory exceeded the recording limit.' },
    labels: { moved: 'Position changed', identity: 'Possible replacement or change of identity', absent: 'No longer present', destroyed: 'Self-destruction reported', changed: 'Missiles or sensors changed' },
    coverage: { observed: 'The event archive covers this interval.', partial: 'The event archive is incomplete or disputed for this interval.', unavailable: 'No event archive available for this interval.' },
    headers: [{ text: 'Design', value: 'old.name' }, { text: 'Earlier position and missiles', value: 'old.place' }, { text: 'Change', value: 'kind' }],
  }),
  computed: {
    ...mapGetters(['config', 'campaignId', 'RaceID', 'StartYear']),
    branch() { return this.$store.getters['history/campaign']?.branchId },
    run() { return buoyRun(this.config.store, this.campaignId, this.RaceID) },
    history() {
      const revision = this.$store.state.history.revision

      try {
        const file = buoyStore(this.campaignId, this.branch).store

        return Object.freeze({ revision, error: buoyFileProblem(file), captures: file.races?.[this.RaceID] })
      } catch (error) {
        return { revision, error: error.message }
      }
    },
    captures() { return this.history.error ? [] : this.history.captures || [] },
    dates() { return this.captures.map(({ t, gap }) => ({ text: `${this.date(t)}${gap ? ' (gap)' : ''}`, value: t })).reverse() },
    index() {
      const index = this.captures.findIndex(({ t }) => t === this.picked)

      return index < 0 ? this.captures.length - 1 : index
    },
    chosen: {
      get() { return this.after.t },
      set(value) { this.picked = value },
    },
    after() { return this.captures[this.index] },
    before() { return this.captures[this.index - 1] },
    archive() {
      if (!this.captures.length) return null
      try {
        const file = eventStore(this.campaignId, this.branch).store

        return eventFileProblem(file) ? null : Object.freeze(file)
      } catch {
        return null
      }
    },
    result() { return compareBuoys(this.before, this.after, this.before?.rows && this.after.rows ? this.archive : null, this.RaceID) },
  },
  methods: {
    date(t) { return gameTime(this.StartYear, t).format('YYYY-MM-DD HH:mm:ss') },
    tally(capture) { return `${this.count(capture.rows.length, 0)} ${capture.rows.length === 1 ? 'salvo' : 'salvos'}` },
    position(row) { return `${row.place} (${this.count(row.x, 2)}, ${this.count(row.y, 2)} km) · ${this.count(row.count, 0)} ${row.count === 1 ? 'missile' : 'missiles'}` },
    detail(old, next) {
      const parts = []

      if (next.id !== old.id) parts.push(`Salvo ${next.id}`)
      if (next.design !== old.design) parts.push(next.name)
      if (next.launch !== old.launch) parts.push(`Launch time changed from ${this.date(old.launch)} to ${this.date(next.launch)}`)
      if (next.sensor !== old.sensor) parts.push(next.sensor ? 'Sensors present' : 'No sensors')
      if (next.count !== old.count || next.system !== old.system || next.x !== old.x || next.y !== old.y) parts.push(this.position(next))

      return parts.join(' · ')
    },
  },
}
</script>

<style scoped>
.buoy-date {
  max-width: 290px;
}
</style>
