<template>
  <div class="pa-3">
    <h3 class="subtitle-1">Crew recovery</h3>
    <load-state :failed="loadErrors.crewRecovery ? 'the ship’s recovery inputs' : ''" :error="loadErrors.crewRecovery" :loading="loadErrors.crewRecovery === undefined" @retry="$asyncComputed.crewRecovery.update()" />
    <template v-if="loadErrors.crewRecovery === null && crewRecovery">
      <div><strong>Capture:</strong> {{ captureText }}<template v-if="crewRecovery.capture.time !== null"> · {{ dateText(crewRecovery.capture.time) }}</template></div>
      <div class="caption">Crew needed: {{ figure(crewRecovery.crewMissing) }} · Overhaul factor: {{ figure(crewRecovery.overhaulFactor, 3) }} · Deployed: {{ duration(crewRecovery.deployedSeconds) }} · Independent cruise: {{ figure(crewRecovery.cruise, 0, ' km/s') }}</div>
      <div v-if="crewRecovery.captureResetSeconds !== null" class="caption">At surrender, the deployment clock is set to twice the class plan ({{ duration(crewRecovery.captureResetSeconds) }}).</div>
      <div v-if="archive && archive.status === 'unavailable'" class="caption warning--text mt-2">Event archive unavailable: {{ archive.reason }}</div>
      <ol class="mt-3 mb-2">
        <li>Replace the missing crew at a colony with more than one million residents, counting those on the surface and in orbit together.</li>
        <li>Take shore leave after replacing the crew; a recreation site alone cannot provide replacements.</li>
      </ol>
      <v-simple-table v-if="crewRecovery.candidates.length" dense>
        <thead><tr><th scope="col">Colony</th><th scope="col">Replacement crew</th><th scope="col">Shore leave after replacement</th><th scope="col">Route from saved position</th></tr></thead>
        <tbody>
          <tr v-for="colony in crewRecovery.candidates" :key="colony.id">
            <th scope="row" class="text-start py-1">{{ colony.name }}<page-link :to="colonyLink(colony.id)" :name="colony.name" /><div class="caption text--secondary">{{ colony.system }}</div></th>
            <td>{{ colony.eligible === true ? 'Eligible' : 'Unknown' }}</td>
            <td>{{ colony.shoreLeave === null ? 'Unknown' : colony.shoreLeave ? 'Available' : 'Unavailable' }}</td>
            <td><div>{{ routeLabels[colony.route.status] }}</div><div v-if="colony.route.km !== null" class="caption">{{ figure(colony.route.km, 0, ' km') }} · {{ figure(colony.route.jumps) }} {{ colony.route.jumps === 1 ? 'jump' : 'jumps' }} · {{ duration(colony.route.seconds) }} · {{ figure(colony.route.fuel, 2, ' L') }}</div></td>
          </tr>
        </tbody>
      </v-simple-table>
      <div v-else class="caption">No replacement colony found in the saved census.</div>
      <div v-for="note in crewRecovery.notes" :key="note" class="caption text--secondary mt-1">{{ note }}</div>
    </template>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import countFormat from '../../mixins/count-format'
import { loadCrewRecovery } from '../../utilities/crew-recovery'
import { linkTo } from '../../utilities/deep-links'
import { gameDateText } from '../../utilities/history-milestones'
import { tracked } from '../../utilities/load-tracking'
import { readArchiveFile } from '../../utilities/log-archive-view'
import LoadState from './LoadState.vue'
import PageLink from './PageLink.vue'

const CAPTURE_LABELS = { log: 'Ship name matches a retained surrender event', archive: 'Ship name matches an archived surrender event', reset: 'Inferred from the crew, overhaul and deployment reset' }
const ROUTE_LABELS = { reachable: 'Reachable on current fuel', 'out-of-fuel': 'Not enough fuel', blocked: 'No usable route', unknown: 'Route not known' }

export default {
  name: 'CrewRecovery',
  components: { LoadState, PageLink },
  mixins: [countFormat],
  props: { shipId: { type: Number, required: true } },
  data: () => ({ loadErrors: {}, routeLabels: ROUTE_LABELS }),
  computed: {
    ...mapGetters(['config', 'database', 'GameID', 'RaceID', 'StartYear', 'campaignId', 'racePrefix']),
    archiveKey() {
      const branchId = this.$store.getters['history/campaign']?.branchId
      if (!this.campaignId || !branchId || !this.RaceID || this.$store.state.RaceNPR || this.config.get(`${this.racePrefix}.logArchive`) !== true) return null

      return { campaignId: this.campaignId, branchId, RaceID: this.RaceID, revision: this.$store.state.history.revision }
    },
    archive() {
      const key = this.archiveKey
      return key ? readArchiveFile(key.campaignId, key.branchId, key.RaceID) : null
    },
    captureText() { return CAPTURE_LABELS[this.crewRecovery.capture.source] || 'Unknown' },
  },
  asyncComputed: {
    crewRecovery: {
      get: tracked('crewRecovery', async function () {
        const { database, GameID, RaceID, shipId, archive } = this
        return database && GameID && RaceID ? await loadCrewRecovery(database, { GameID, RaceID, ShipID: shipId }, archive?.record) : null
      }),
      default: null,
    },
  },
  methods: {
    colonyLink: linkTo.colonyOutlook,
    dateText(time) { return gameDateText(Number(this.StartYear), time) },
    figure(value, places = 0, unit = '') { return Number.isFinite(value) ? `${this.count(value, places)}${unit}` : '—' },
    duration(value) { return Number.isFinite(value) ? this.span(value) : '—' },
  },
}
</script>
