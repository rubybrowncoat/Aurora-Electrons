<template>
  <v-card is="page-section" section="routes.fuel" class="panel route-fuel" data-summary="Follow the fuel of the first stop's fleet leg by leg, with the stops that can refuel it." data-route-fuel elevation="1">
    <div class="panel-head">
      <span>Fuel on the route<provenance-mark v-if="view.result" :result="view.result" /></span>
      <span class="text-no-wrap" :data-fuel-status="view.status"><v-icon small :color="view.statusColor" class="mr-1">{{ view.statusIcon }}</v-icon>{{ view.statusText }}</span>
    </div>
    <section-guide topic="routes.fuel" />
    <div class="panel-body">
      <div v-for="note in view.notes" :key="note.key" class="caption" :class="note.tone" :data-fuel-note="note.key">{{ note.text }}<v-btn v-if="note.retry" x-small text color="primary" class="ml-2" @click="note.retry()">Retry</v-btn></div>
      <div v-if="view.verdict" class="body-2 mb-2" data-fuel-verdict>{{ view.verdict }}</div>
      <div v-if="view.hours" class="caption text--secondary mb-2" data-fuel-hours>Refuelling at the stops takes <span data-fuel-hours-value>{{ view.hours }}</span>, beside the travel time and not in it.</div>
      <div v-if="view.basis" class="caption text--secondary mb-2" data-fuel-basis>{{ view.basis }}</div>
      <div v-guide-anchor="'routes.fuel.ledger'" class="route-fuel__scroll">
        <v-simple-table v-if="view.ships.length" dense>
          <thead>
            <tr>
              <th>Ship</th>
              <th v-for="column in view.columns" :key="column.key" class="text-right">{{ column.label }}</th>
              <th class="text-right">Ends with</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="ship in view.ships" :key="ship.id" :data-fuel-ship="ship.id">
              <td class="text-no-wrap">{{ ship.name }}</td>
              <td v-for="cell in ship.cells" :key="cell.key" class="text-right text-no-wrap">
                <span :data-fuel-value="cell.kind" :data-fuel-key="cell.key">{{ cell.litres }}</span>
                <span v-if="cell.share" class="caption text--secondary ml-1">{{ cell.share }}</span>
                <div v-if="cell.underway" class="caption text--secondary" data-fuel-underway>{{ cell.underway }}</div>
              </td>
              <td class="text-right text-no-wrap"><span data-fuel-value="return">{{ ship.returned }}</span></td>
            </tr>
          </tbody>
        </v-simple-table>
      </div>
      <div v-for="stop in view.stops" :key="stop.key" class="caption mt-2" :data-fuel-stop="stop.index" :data-fuel-permission="stop.permission">
        <div class="font-weight-medium">{{ stop.title }}</div>
        <div v-if="!stop.parts.length" class="text--secondary">{{ stop.verdict }}</div>
        <div v-for="part in stop.parts" :key="part.key" :data-fuel-part="part.key" :data-fuel-permission="part.permission" :data-fuel-reason="part.reason">
          <div>{{ part.kind }}<span v-if="part.source">, {{ part.source }}</span>: {{ part.verdict }}</div>
          <div v-for="figure in part.figures" :key="figure.key" class="text--secondary"><span>{{ figure.label }}: </span><span :data-fuel-figure="figure.key">{{ figure.text }}</span></div>
        </div>
      </div>
      <div v-if="view.limiting" class="caption mt-2" data-fuel-limiting>{{ view.limiting }}</div>
      <div v-if="view.sites" v-guide-anchor="'routes.fuel.sites'" class="mt-3" data-fuel-sites>
        <div class="text-subtitle-2">Fuel sites on the way</div>
        <div class="caption text--secondary">{{ view.sites.caption }}</div>
        <v-simple-table v-if="view.sites.rows.length" dense>
          <thead>
            <tr>
              <th>Site</th>
              <th>Kind</th>
              <th class="text-right">From the leg's start</th>
              <th class="text-right">Would give</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="(site, index) in view.sites.rows" :key="site.key" :data-fuel-site="site.key" :data-fuel-site-index="index">
              <td class="text-no-wrap">{{ site.name }}</td>
              <td class="text-no-wrap">{{ site.kind }}</td>
              <td class="text-right text-no-wrap" data-fuel-site-value="km">{{ site.km }}<div v-if="site.saved" class="caption text--secondary" data-fuel-site-saved>to its saved position</div></td>
              <td class="text-right text-no-wrap" data-fuel-site-value="litres">{{ site.litres }}</td>
              <td class="text-right"><v-btn x-small outlined :aria-label="`Insert ${site.name} before ${view.sites.before}`" data-fuel-insert @click="$emit('insert', site.candidate)">Insert</v-btn></td>
            </tr>
          </tbody>
        </v-simple-table>
      </div>
      <div v-for="text in view.notices" :key="text" class="caption text--secondary mt-1" data-fuel-notice>{{ text }}</div>
    </div>
  </v-card>
</template>

<script>
import SectionGuide from '../guide/SectionGuide.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import PageSection from '../page/PageSection.vue'

// The fuel of the route's fleet over the planned legs, as Route Finder works it out (`fuelLedger` of utilities/fuel-ledger.js): the litres of each ship at every stop and leg, the service at each stop that can refuel, the ship that limits the run and, where a leg runs dry, the fuel sites on the way, each with an Insert that emits `insert` with the site. `view` is built by the page; this panel only draws it.
export default {
  name: 'RouteFuel',
  components: { PageSection, ProvenanceMark, SectionGuide },
  props: {
    view: { type: Object, required: true },
  },
}
</script>

<style lang="scss">
.route-fuel__scroll {
  overflow-x: auto;
}
</style>
