<template>
  <div>
    <fuel-reserve-reader :key="`${GameID}-${RaceID}`" @reserves="fuelReserveRead = $event" />
    <v-container fluid class="routes-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready" @retry="retryFailedInputs" />

      <template v-if="ready">
        <v-alert v-if="placeProblem" type="warning" dense text class="mb-2" data-places-unread>{{ placeProblem }}<v-btn small text class="ml-2" @click="retryPlaceReads">Retry</v-btn></v-alert>
        <v-alert v-if="timeNotice" type="info" dense text class="mb-2" data-time-notice><ui-prose :text="timeNotice" /></v-alert>

        <div data-guide-host="toolbar">
          <div v-guide-anchor="'routes.toolbar.controls'">
            <div class="toolbar">
              <div class="tool">
                <div class="tool__label caption text--secondary">Route</div>
                <v-btn-toggle v-model="order" mandatory dense>
                  <help-tooltip v-for="option in orders" :key="option.value" placement="bottom" :prose="option.hint">
                    <template #activator="{ on, attrs }">
                      <v-btn :value="option.value" small :data-order="option.value" v-bind="attrs" v-on="on">{{ option.label }}</v-btn>
                    </template>
                  </help-tooltip>
                </v-btn-toggle>
              </div>
              <div class="tool tool--speed">
                <div class="tool__label caption text--secondary">Speed</div>
                <v-text-field v-model.number="speed" type="number" min="1" :placeholder="speedPlaceholder" suffix="km/s" aria-label="Speed in km/s" data-speed dense outlined hide-details />
              </div>
              <div class="tool tool--class-speed">
                <div class="tool__label caption text--secondary">Speed of a class in service</div>
                <v-autocomplete ref="classPick" :items="classOptions" :item-text="speedClassLabel" item-value="ShipClassID" placeholder="Use a ship class's speed" prepend-inner-icon="mdi-rocket-launch-outline" aria-label="Use a ship class's speed" :disabled="!classOptions.length" dense outlined hide-details data-speed-class @change="useClassSpeed">
                  <template #item="{ item }">
                    <v-list-item-content>
                      <v-list-item-title>{{ speedClassLabel(item) }}</v-list-item-title>
                      <v-list-item-subtitle>{{ count(item.MaxSpeed) }} km/s · {{ item.Ships }} {{ item.Ships === 1 ? 'ship' : 'ships' }}{{ item.JumpRating ? '' : ' · no jump drive' }}</v-list-item-subtitle>
                    </v-list-item-content>
                  </template>
                </v-autocomplete>
              </div>
              <div class="tool tool--actions">
                <v-menu offset-y left :close-on-content-click="false" max-width="420">
                  <template #activator="{ on, attrs }">
                    <v-btn outlined aria-label="Route options" v-bind="attrs" v-on="on"><v-icon small left>mdi-tune-variant</v-icon>Options<span v-if="activeOptionCount">&nbsp;({{ activeOptionCount }})</span></v-btn>
                  </template>
                  <v-card class="pa-4">
                    <div class="subtitle-2">Movement settings</div>
                    <v-checkbox v-for="option in optionList" :key="option.key" :input-value="options[option.key]" dense hide-details @change="(value) => setOption(option.key, value)">
                      <template #label>
                        <div>
                          <div class="body-2">{{ option.label }}</div>
                          <div class="caption text--secondary">{{ option.hint }}</div>
                        </div>
                      </template>
                    </v-checkbox>
                    <div v-if="routeFleetLagrange" class="mt-3" data-fleet-lagrange>
                      <div class="body-2">Lagrange mode of {{ routeFleetLagrange.name }}: {{ routeFleetLagrange.mode || 'not recorded' }}</div>
                      <div class="caption text--secondary" data-fleet-lagrange-text>{{ routeFleetLagrange.text }}</div>
                    </div>
                  </v-card>
                </v-menu>
              </div>
              <div class="tool tool--actions">
                <help-tooltip prose="Reverse the stops" :disabled="stopKeys.length < 2"><template #activator="{ on, attrs }"><v-btn icon :disabled="stopKeys.length < 2" aria-label="Reverse the stops" v-bind="attrs" v-on="on" @click="reverse"><v-icon>mdi-swap-vertical</v-icon></v-btn></template></help-tooltip>
              </div>
            </div>
          </div>
          <section-guide topic="routes.toolbar" />
        </div>

        <stat-tiles :tiles="tiles" class="mt-1" />
        <route-positions :positions="shownPositions" :state="positionState" :collapsed.sync="positionsCollapsed" class="mt-1" @retry="retryPosition" />

        <v-row>
          <v-col cols="12" lg="5" xl="4">
            <stop-list :rows="stopRows" :cycle="cycle" :groups="pickerGroups" @insert="insertStop" @replace="replaceStop" @remove="removeStop" @move="moveStop" @need="ensureLarge" @update:cycle="(value) => (cycle = value)" />
          </v-col>
          <v-col cols="12" lg="7" xl="8">
            <v-card is="page-section" section="routes.map" class="panel" data-summary="Explore the planned route across known systems shaded by how far each is from the first stop." elevation="1">
              <div class="panel-head">
                <span>Route map<provenance-mark rule="route.reachShade" /></span>
                <span v-guide-anchor="'routes.map.legend'" class="legend">
                  <span class="legend-item"><span class="dot dot-ring" :style="{ borderColor: theme.ink }" />Stops</span>
                  <span class="legend-item"><span class="line" :style="{ background: colors.route }" />Route</span>
                  <span class="legend-item"><span class="dot" :style="{ background: colors.near }" /><span class="dot" :style="{ background: withAlpha(colors.near, 0.35) }" />Near to far</span>
                  <span class="legend-item"><span class="dot" :style="{ background: colors.avoided }" />Avoided</span>
                  <span class="legend-item"><span class="dot" :style="{ background: colors.out }" />Out of reach</span>
                </span>
              </div>
              <section-guide topic="routes.map" />
              <div v-guide-anchor="'routes.map.canvas'" class="panel-body">
                <system-map :systems="mapNodes" :links="links" :route="plan.systems" :route-color="colors.route" :selected="lastStop ? lastStop.SystemID : null" aria-label="Known systems by distance from the first stop, with the route" @select="(systemId) => insertStop(stopKeys.length, { key: `system:${systemId}`, kind: 'system' })" />
              </div>
            </v-card>
          </v-col>
        </v-row>

        <v-card is="page-section" v-if="detailRows.length" section="routes.detail" class="panel" data-summary="Review each route leg, its jump points, distance and travel time." data-leg-detail elevation="1">
          <div class="panel-head">
            <span>Route detail<provenance-mark rule="route.detailTotal" label /></span>
            <v-btn v-if="deployment" small outlined :to="deployment.link" data-route-deployment><v-icon small left>{{ deployment.icon }}</v-icon>Open in Deployment Planner</v-btn>
          </div>
          <section-guide topic="routes.detail" />
          <v-data-table v-guide-anchor="'routes.detail.table'" :headers="legHeaders" :items="detailRows" item-key="id" group-by="leg" disable-pagination disable-sort hide-default-footer dense>
            <template #[`group.header`]="{ group, headers, toggle, isOpen }">
              <td :colspan="headers.length" class="leg-group">
                <v-btn icon x-small :aria-label="isOpen ? 'Collapse this leg' : 'Expand this leg'" class="mr-2" @click="toggle"><v-icon small>{{ isOpen ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon></v-btn>
                <span class="font-weight-medium">{{ group + 1 }}. {{ legTitle(group) }}</span>
                <span v-if="isUnlearnt(plan.legs[group].gap)" class="unlearnt ml-3" data-unlearnt>Not learnt<provenance-mark :result="plan.legs[group].gap" /></span>
                <span v-else class="text--secondary ml-3"><template v-if="legFigures(group)">{{ legFigures(group).way }} · <span class="text-no-wrap">{{ legFigures(group).time }}<provenance-mark v-if="legTimeResult(group)" :result="legTimeResult(group)" /></span><template v-if="legFigures(group).held"> · {{ legFigures(group).held }}</template></template><template v-else>Route unavailable</template></span>
              </td>
            </template>
            <template #[`item.SystemName`]="{ item }">
              <span class="font-weight-medium" data-leg="system">{{ item.SystemName }}</span>
              <page-link v-if="item.SystemID" class="ml-1" :to="linkTo.map(item.SystemID)" :name="item.SystemName" />
            </template>
            <template #[`item.way`]="{ item }">
              <div v-if="item.note" class="py-1 text--secondary">{{ item.note }}</div>
              <div v-else class="py-1">
                <div>{{ item.from }}</div>
                <div class="leg-next">
                  <v-icon x-small>mdi-arrow-right</v-icon>
                  <span v-if="item.gate">{{ lastWord(item.to)[0] }}<span class="text-no-wrap">{{ lastWord(item.to)[1] }} <help-tooltip prose="A stabilised jump point: ships without a jump drive can transit" dedicated><template #activator="{ on, attrs }"><v-icon x-small :color="colors.route" v-bind="attrs" v-on="on">mdi-gate</v-icon></template></help-tooltip></span></span>
                  <span v-else>{{ item.to }}</span>
                </div>
                <div v-if="item.via" class="caption text--secondary">Lagrange jump from {{ item.via[0] }} to {{ item.via[1] }}</div>
              </div>
            </template>
            <template #[`item.km`]="{ item }"><span v-if="isUnlearnt(item.kmResult)" class="unlearnt" data-unlearnt>Not learnt</span><span v-else class="text-no-wrap" data-leg="km">{{ distanceRange(item.kmLow, item.km) }}</span><provenance-mark v-if="item.kmResult.status !== 'confirmed'" :result="item.kmResult" /></template>
            <template #[`item.total`]="{ item }"><span v-if="isUnlearnt(item.totalResult)" class="unlearnt" data-unlearnt>Not learnt</span><span v-else class="text-no-wrap" data-leg="total">{{ bound(item.totalResult, (km) => distanceRange(item.totalLow, km)) }}</span><provenance-mark v-if="item.totalResult.status !== 'confirmed' || item.totalResult.inputs.hidden.length" :result="item.totalResult" /><div v-if="item.coverage" class="caption text--secondary">{{ item.coverage }}</div></template>
            <template #[`item.flight`]="{ item }"><span v-if="isUnlearnt(item.kmResult)" class="unlearnt" data-unlearnt>Not learnt<provenance-mark :result="item.kmResult" /></span><span v-else class="text-no-wrap" data-leg="flight">{{ flightText(item.flight, item.flightHi) }}</span></template>
            <template #[`item.transit`]="{ item }"><span v-if="isUnlearnt(item.kmResult)" class="unlearnt" data-unlearnt>Not learnt<provenance-mark :result="item.kmResult" /></span><span v-else class="text-no-wrap" data-leg="transit">{{ item.transit === undefined ? '—' : span(item.transit) }}</span></template>
            <template #[`item.wait`]="{ item }"><span v-if="isUnlearnt(item.kmResult)" class="unlearnt" data-unlearnt>Not learnt<provenance-mark :result="item.kmResult" /></span><span v-else class="text-no-wrap" data-leg="wait">{{ waitText(item.wait) }}</span><provenance-mark v-if="item.waitResult" :result="item.waitResult" /></template>
            <template #[`item.time`]="{ item }">
              <span v-if="isUnlearnt(item.timeResult)" class="unlearnt" data-unlearnt>Not learnt</span>
              <span v-else-if="item.coverage" class="text-no-wrap">{{ bound(item.timeResult, elapsedDays) }}</span>
              <template v-else-if="plan.time"><span class="text-no-wrap" data-leg="elapsed">{{ item.elapsed ? span(item.elapsed.hi) : '—' }}</span><span v-if="item.elapsed && item.elapsed.lo !== item.elapsed.hi" class="caption text--secondary ml-1 text-no-wrap">(from <span data-leg="elapsed-lo">{{ span(item.elapsed.lo) }}</span>)</span></template>
              <span v-else class="text-no-wrap">{{ timeText(item.totalResult.value) }}</span><provenance-mark :result="item.timeResult" /><div v-if="item.coverage && item.timeResult.value !== null" class="caption text--secondary">{{ item.coverage }}</div>
            </template>
          </v-data-table>
          <div v-if="deployment" class="panel-body caption text--secondary pb-0" data-route-deployment-note>{{ deployment.text }}</div>
          <div class="panel-body caption text--secondary" data-route-detail-note><span v-if="plan.time && plan.time.startDelay > 0" data-start-offset>The fleet starts with <span data-part="offset">{{ span(plan.time.startDelay) }}</span> of jump shock left from a jump just made, which the first jump waits out. </span>Times are for flying {{ speedText }}, counted from the first stop.<template v-if="shockFoot">{{ ' ' }}<ui-prose :text="shockFoot" /></template><provenance-mark :result="speedResult" /></div>
        </v-card>

        <route-fuel v-if="routeFuelView" :view="routeFuelView" @insert="insertFuelSite" />

        <v-card is="page-section" section="routes.distances" class="panel" data-summary="Compare explored-route distances, jumps and travel times from the first stop to every known system." elevation="1" data-distance-panel>
          <div class="panel-head">
            <span>Distances from {{ origin ? origin.name : '—' }}<provenance-mark rule="route.reachableCount" label /></span>
            <v-text-field v-model="search" v-guide-anchor="'routes.distances.search'" label="Search" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable class="search-field" />
          </div>
          <section-guide topic="routes.distances" />
          <v-data-table v-keyboard-rows v-guide-anchor="'routes.distances.table'" :headers="distanceHeaders" :items="distanceRows" item-key="SystemID" :search="search" :custom-filter="filterSystem" :custom-sort="sortNullLast" :sort-by.sync="distanceTable.sortBy" :sort-desc.sync="distanceTable.sortDesc" :items-per-page.sync="distanceTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: distancePageSizes }" class="clickable-rows" @click:row="(row) => insertStop(stopKeys.length, { key: `system:${row.SystemID}`, kind: 'system' })">
            <template #[`item.Name`]="{ item }">
              <span class="font-weight-medium" data-distance="name">{{ item.Name }}</span>
              <page-link class="ml-1" :to="linkTo.map(item.SystemID)" :name="item.Name" />
            </template>
            <template #[`item.jumpsSort`]="{ item }"><span v-if="item.route">{{ item.route.jumps }}</span><span v-else-if="isUnlearnt(item.jumpsResult)" class="unlearnt" data-unlearnt>Not learnt<provenance-mark :result="item.jumpsResult" /></span><span v-else class="text--secondary">—<provenance-mark :result="item.jumpsResult" /></span></template>
            <template #[`item.kmSort`]="{ item }"><span v-if="item.route" class="text-no-wrap">{{ distance(item.route.km) }}</span><span v-else-if="isUnlearnt(item.kmResult)" class="unlearnt" data-unlearnt>Not learnt</span><span v-else class="text--secondary">—</span><provenance-mark v-if="!item.route || item.kmResult.status !== 'confirmed'" :result="item.kmResult" /></template>
            <template #[`item.time`]="{ item }">
              <template v-if="item.timed"><span class="text-no-wrap" data-distance="elapsed">{{ item.elapsed === null ? '—' : span(item.elapsed.hi) }}</span><span v-if="item.elapsed !== null && item.elapsed.lo !== item.elapsed.hi" class="caption text--secondary ml-1 text-no-wrap">(from <span data-distance="elapsed-lo">{{ span(item.elapsed.lo) }}</span>)</span></template>
              <span v-else-if="isUnlearnt(item.timeResult)" class="unlearnt" data-unlearnt>Not learnt</span>
              <span v-else class="text-no-wrap">{{ item.route ? timeText(item.route.km) : '—' }}</span><provenance-mark :result="item.timeResult" />
            </template>
            <template #[`item.status`]="{ item }">
              <span :class="{ 'text--secondary': !item.reason }">{{ item.status }}</span><provenance-mark v-if="item.assumedAvoid" rule="route.avoidance" />
            </template>
          </v-data-table>
        </v-card>
      </template>
    </v-container>
  </div>
</template>

<script>
import groupBy from 'lodash/groupBy'
import { mapGetters } from 'vuex'
import classLabels from '../mixins/ship-class-label'

import { chartTheme, withAlpha } from '../components/charts/theme'
import SectionGuide from '../components/guide/SectionGuide.vue'
import SystemMap from '../components/exploration/SystemMap.vue'
import HelpTooltip from '../components/help/HelpTooltip.vue'
import UiProse from '../components/help/UiProse.vue'
import FuelReserveReader from '../components/page/FuelReserveReader.vue'
import LoadState from '../components/page/LoadState.vue'
import PageLink from '../components/page/PageLink.vue'
import ProvenanceMark from '../components/page/ProvenanceMark.vue'
import RoutePositions from '../components/page/RoutePositions.vue'
import StatTiles from '../components/page/StatTiles.vue'
import StopList from '../components/routes/StopList.vue'
import RouteFuel from '../components/routes/RouteFuel.vue'
import PageSection from '../components/page/PageSection.vue'
import countFormat from '../mixins/count-format'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import { parseLabelRefs } from '../utilities/label-ref'
import loadState from '../mixins/load-state'
import persistedView, { oneOf, tableView } from '../mixins/persisted-view'
import placeProblems from '../mixins/place-problems'
import routePosition, { POSITION_INPUTS, POSITION_LABELS } from '../mixins/route-position'
import { activeAppearance } from '../utilities/appearance'
import { linkTo, queryId, queryPlace, queryPlaceKeys } from '../utilities/deep-links'
import { missionOfRoute } from '../utilities/deployment-links'
import { ROUTES_TOPICS } from '../utilities/guide/routes'
import { jumpLinks, KM_PER_AU, loadJumpPoints, routeLegs, routeObstacle, routeResults, searchRoutes } from '../utilities/jump-graph'
import { allLoaded, joinLabels, tracked } from '../utilities/load-tracking'
import { NOT_LEARNT, figureText, rangeFigure, rangeText } from '../utilities/math'
import { countLargePlaces, displaySmallPlace, loadBodyPlaces, loadNamedLagrangePoints, loadPlacesByKeys, loadSmallPlaces, loadSurveyPlaces } from '../utilities/place-data'
import { colonyPlaces, fleetPlaces, jumpPointPlaces, lagrangePlaces, PLACE_GROUPS, searchable, systemPlaces } from '../utilities/places'
import { pageByRoute } from '../utilities/navigation'
import { sortNullLast } from '../utilities/production'
import { describeResultRuns, describeRuleRuns, failureWords, isUnlearnt, sumLearnt, valueOrNull } from '../utilities/provenance'
import { fleetProfile, loadFleetShips } from '../utilities/fleet-profile'
import { SERVICE_BOUNDS, SERVICE_KINDS, SERVICE_REASONS, SERVICE_VERDICTS, fuelLedger, fuelSiteCandidates, ledgerNote, ledgerRows, loadFuelSites } from '../utilities/fuel-ledger'
import { avoidance, burnedKms, detailTotal, distanceResult, flightSpeed, planResults, planRoute, searchFromLeg, stepCounts, transitOptions, travelTime, withoutWaits } from '../utilities/route-plan'
import { ADAPTERS, ORBIT_FAMILIES, POSITION_BASIS, lagrangeEndpoint, lagrangeWords, placeEndpoint, positionRecord, routePositions, summarisePositions, viaEndpoints, withPositions, withSavedComparison } from '../utilities/route-position'
import { NEBULA_GAP, elapsedResult, fleetTimingOf, loadSystemDust, routeEvents, searchTiming, speedIn, timingGaps, waitResult, walkEvents } from '../utilities/route-time'
import { AVOID_OPTIONS, loadAvoidSystems } from '../utilities/safe-routes'
import { fleetCanTransit, JUMP_DRIVE_COLUMNS } from '../utilities/transport'

const INPUT_LABELS = {
  systems: 'the known systems',
  jumpPoints: 'the jump points',
  colonies: 'the colonies',
  fleets: 'the fleets',
  classes: 'the ship classes',
  lagrangePoints: 'the Lagrange points',
  smallPlaces: 'the waypoints, wrecks and contacts',
  placeCounts: 'the bodies and survey locations',
  systemDust: 'the nebula density of the systems',
  routeFleetShips: 'the ships of the route\'s fleet',
  fuelSites: 'the refuelling sites',
  ...POSITION_LABELS,
}
// The read that dates the positions alone: the page never waits for it, and the positions note says while it is in flight or failed that their age is unknown.
const OPTIONAL_INPUTS = ['routeFleetShips', 'fuelSites', ...POSITION_INPUTS]
const CORE_INPUTS = Object.keys(INPUT_LABELS).filter((key) => !OPTIONAL_INPUTS.includes(key))

// A fleet's movement settings, as the game's auto-route applies them. None of them keeps a route from leaving its origin.
const OPTIONS = [
  ...AVOID_OPTIONS.map((option) => ({ ...option, config: `routes${option.key.charAt(0).toUpperCase()}${option.key.slice(1)}` })),
  { key: 'civilian', config: 'routesCivilian', default: false, label: 'Civilian shipping', hint: 'Keeps out of military restricted systems and jump points, as shipping lines do.' },
  { key: 'gatesOnly', config: 'routesGatesOnly', default: false, label: 'Stabilised jump points only', hint: 'For ships that cannot make their own jump (no jump drive, or one too small for the largest ship): transits only where the jump point is stabilised on the near side.' },
  { key: 'useLagrange', config: 'routesUseLagrange', default: true, label: 'Use Lagrange points', hint: 'Jumps between stable Lagrange points inside a system when that is shorter, as fleets do unless told not to.' },
]

const ORDERS = [
  { value: 'jumps', label: 'Fewest jumps', hint: 'The game\'s auto-route: the fewest transits, then the shorter way.' },
  { value: 'km', label: 'Shortest', hint: 'The fewest kilometres, as the galactic map\'s distances measure.' },
  { value: 'time', label: 'Fastest time', hint: 'Ranks routes by elapsed time for the fleet taken as the first stop, counting the longest jump shock waits, with every body where the fleet meets it at that time. Without a fleet\'s crew it ranks by distance.' },
]
const SECONDS_PER_DAY = 86400
const DISTANCE_PAGE_SIZES = [15, 30, -1]
// Each movement setting is kept on its own, for every game.
const OPTION_FIELDS = Object.fromEntries(OPTIONS.map((option) => [option.key, { key: option.config, default: option.default }]))

// The places whose lists are read only when the picker lists them, and the kinds of place key those hold.
const BODY_GROUPS = ['planet', 'moon', 'asteroid', 'comet']
const LAZY_GROUPS = [...BODY_GROUPS, 'survey']
const LAZY_KINDS = ['body', 'survey']
const EMPTY_LIST = Object.freeze([])

const firstOf = (value) => (Array.isArray(value) ? value[0] : value)

const FUEL_STATUS = {
  ok: { label: 'Can run', icon: 'mdi-check-circle-outline', color: 'success' },
  range: { label: 'Out of range', icon: 'mdi-alert-circle-outline', color: 'warning' },
  unknown: { label: 'Not known', icon: 'mdi-help-circle-outline', color: 'warning' },
}

// A stop of the route as a stop of the fuel ledger: a colony and a fleet other than the route's own are refuelling stops (a fleet with no ship that can give fuel is rejected for it), and any other place is passed through.
const fuelStopOf = (place, ownFleetId) => {
  const colony = place.kind === 'colony' && place.colony ? place.colony.PopulationID : null
  const fleet = place.kind === 'fleet' && place.fleet && place.fleet.FleetID !== ownFleetId ? place.fleet.FleetID : null

  return { name: place.name, PopulationID: colony, FleetID: fleet, SystemID: place.SystemID, Xcor: place.Xcor, Ycor: place.Ycor, service: colony !== null || fleet !== null }
}

// The systems a leg crosses, in order: the one it starts in and each it flies through.
const legSystems = (leg) => [...new Set([leg.start.SystemID, ...leg.steps.map((step) => (step.kind === 'fly' ? step.SystemID : step.to.SystemID))])]

// The route as a list of stops, each a place key of utilities/deep-links.js, planned leg by leg (utilities/route-plan.js), with the stops' places drawn on the map and listed with their legs.
export default {
  name: 'RoutesPage',
  components: { FuelReserveReader, HelpTooltip, LoadState, PageLink, PageSection, ProvenanceMark, RouteFuel, RoutePositions, SectionGuide, StatTiles, StopList, SystemMap, UiProse },
  deferRaceLink: true,
  mixins: [
    classLabels,
    countFormat,
    deepLink,
    guideTopics,
    loadState(INPUT_LABELS),
    routePosition,
    placeProblems,
    persistedView({
      // The stops keep their repeats, and drop what isn't a place key.
      stopKeys: { key: 'routesStops', default: [], scope: 'race', normalise: (stored) => (Array.isArray(stored) ? queryPlaceKeys(stored.join(',')) : undefined) },
      cycle: { key: 'routesCycle', default: false, scope: 'race', valid: (value) => typeof value === 'boolean' },
      // Only a positive speed is one; anything else is the fleet-class median.
      speed: { key: 'routesSpeed', default: null, scope: 'race', valid: (value) => value > 0 },
      order: { key: 'routesOrder', default: 'jumps', valid: oneOf(ORDERS.map((option) => option.value)) },
      ...OPTION_FIELDS,
      positionsCollapsed: { key: 'routesPositionsCollapsed', default: true, valid: (value) => typeof value === 'boolean' },
      search: { key: 'routesSearch', default: '', scope: 'race' },
      distanceTable: tableView('routesDistancesTable', { sortBy: ['jumpsSort'], sortDesc: [false], itemsPerPage: 15, itemsPerPageOptions: DISTANCE_PAGE_SIZES }),
    }),
  ],
  data() {
    return {
      guideTopics: ROUTES_TOPICS,
      // The fleet key a link named, whose speed and movement settings apply once the fleets have loaded.
      pendingFleet: null,
      // The fleet key whose speed and movement settings the route took; it goes into the link while the route still has them (`linkedFleetId`).
      routeFleet: null,
      // Whether the capital is to be put in front of the stops: a route that has none yet, or whose link names no first stop.
      needsOrigin: false,
      // The bodies and survey locations, by picker group, once read; the places of the stops that are kept without reading those lists; and where each of those stops stands in being read.
      largePlaces: {},
      // The groups whose latest read failed, true by their id.
      largeFailed: {},
      extra: {},
      lazyState: {},
      optionList: OPTIONS,
      orders: ORDERS,
      distancePageSizes: DISTANCE_PAGE_SIZES,
      linkTo,
      // What the reserve reader last reported (`FuelReserveReader`), null before its first report.
      fuelReserveRead: null,
    }
  },
  computed: {
    ...mapGetters(['config', 'database', 'GameID', 'RaceID']),

    context() {
      return { GameID: this.GameID, RaceID: this.RaceID }
    },

    // The routes' failed reads: the core ones only, since the read that dates the positions never holds the page back (`positionState`).
    failedInputs() {
      return CORE_INPUTS.filter((key) => this.loadErrors[key])
    },

    inputsLoaded() {
      return allLoaded(this.loadErrors, CORE_INPUTS)
    },

    appearance() {
      return activeAppearance()
    },

    theme() {
      return chartTheme(this.appearance)
    },

    colors() {
      const [blue, , green] = this.theme.categorical

      return { near: blue, route: green, avoided: this.appearance.status.shortfall, out: withAlpha(this.theme.inkMuted, 0.35) }
    },

    options() {
      return Object.fromEntries(OPTIONS.map((option) => [option.key, this[option.key]]))
    },

    links() {
      return jumpLinks(this.jumpPoints)
    },

    systemById() {
      return Object.fromEntries(this.systems.map((system) => [system.SystemID, system]))
    },

    jumpPointById() {
      return Object.fromEntries(this.jumpPoints.map((jumpPoint) => [jumpPoint.WarpPointID, jumpPoint]))
    },

    // The places read with the page: colonies, systems, jump points, Lagrange points, fleets, and the waypoints, wrecks and the rest. Bodies and survey locations wait until the picker lists them.
    places() {
      const name = (systemId) => this.systemNameOf(systemId)

      return Object.freeze([
        ...searchable([
          ...colonyPlaces(this.colonies, name),
          ...systemPlaces(this.systems),
          ...jumpPointPlaces(this.jumpPoints, name),
          ...lagrangePlaces(this.lagrangePoints, name),
          ...fleetPlaces(this.fleets, name, this.count),
        ], name),
        ...this.smallPlaces.map((place) => displaySmallPlace(place, this)),
      ])
    },

    // A contact is found under each of its rows' keys.
    placeByKey() {
      const found = {}

      this.places.forEach((place) => {
        found[place.key] = place
        ;(place.aliases || EMPTY_LIST).forEach((alias) => {
          found[alias] = place
        })
      })

      return found
    },

    // The picker's types in listing order. A type that is read on demand carries no places until it has been.
    pickerGroups() {
      const eager = {}

      this.places.forEach((place) => {
        ;(eager[place.group] = eager[place.group] || []).push(place)
      })

      return PLACE_GROUPS.map((group) => {
        const lazy = LAZY_GROUPS.includes(group.id)
        const places = lazy ? this.largePlaces[group.id] || null : Object.freeze(eager[group.id] || [])

        return { ...group, count: lazy ? this.placeCounts[group.id] || 0 : places.length, places, failed: Boolean(this.largeFailed[group.id]) }
      })
    },

    // Every stop in order, each with where it stands in the stored list; one the page can't tell stands in as unavailable, so the route breaks there instead of joining its neighbours. A body or survey location the page is still reading is marked `reading`.
    plannedStops() {
      return this.stopKeys.map((key, stopIndex) => {
        const found = this.placeByKey[key] || this.extra[key]

        return found ? { ...found, stopIndex } : { key, name: 'Unavailable stop', unavailable: true, reading: LAZY_KINDS.includes(key.split(':')[0]) && this.lazyState[key] !== 'done', stopIndex }
      })
    },

    // The stops that name a place the page can tell.
    routeStops() {
      return this.plannedStops.filter((stop) => !stop.unavailable)
    },

    // Whether a stop is still being read, so a leg it breaks isn't reported as having no route yet.
    readingStops() {
      return this.plannedStops.some((stop) => stop.reading)
    },

    origin() {
      return this.routeStops[0] || null
    },

    lastStop() {
      return this.routeStops[this.routeStops.length - 1] || null
    },

    // The jump points a route may transit under the gate and civilian options, and what the options assume where the save lacks a gate strength or restriction.
    transit() {
      return transitOptions(this.options, this.jumpPoints)
    },

    // The fleet the route is timed for, its ships read: the one the route took its speed from.
    routeFleetRow() {
      const place = this.routeFleet && this.placeByKey[this.routeFleet]

      return place && place.fleet ? place.fleet : null
    },

    // The Lagrange mode of the route's fleet beside the route options: its mode (`LagrangeStatus`), whether its orders take Lagrange jumps and whether it rides a point, `{ name, mode, text, riding }`; null with no fleet or while the saved facts of the fleets are not read.
    routeFleetLagrange() {
      const fleet = this.routeFleetRow
      const place = this.routeFleet && this.placeByKey[this.routeFleet]
      const words = fleet && place && this.positionRead ? lagrangeWords(positionRecord(placeEndpoint(place), { facts: this.positionRead })) : null

      return words ? { name: fleet.FleetName, ...words } : null
    },

    // What the route's fleet gives the timing (`fleetTimingOf`), null with no fleet, while its ships are being read again or the read failed (the page keeps the rows of the last read, which may be another save's), or when the rows belong to another fleet.
    crewTiming() {
      const fleet = this.routeFleetRow
      const ships = this.routeFleetShips

      if (!fleet || this.loadErrors.routeFleetShips !== null || !ships.length || ships.some((ship) => ship.FleetID !== fleet.FleetID)) {
        return null
      }

      return fleetTimingOf(fleetProfile(ships, fleet, { basis: 'maximum' }).participants, this.systemDust)
    },

    // The timing of the plan: the speed, the nebula caps at the fleet's thinnest armour and the shock the crew draws; null with no speed. The shock is null (not known) with no fleet taken as the first stop.
    timing() {
      const speed = this.effectiveSpeed
      const crew = this.crewTiming

      if (!(speed > 0)) {
        return null
      }

      return { speed, speedIn: speedIn({ speed, dust: this.systemDust, armour: crew ? crew.armour : null }), shock: crew ? crew.shock : null, shockMissing: crew ? crew.shockMissing : ['the crew of a fleet (take a fleet as the first stop)'], startDelay: crew ? crew.startDelay : null, retry: crew ? crew.retry : 0 }
    },

    // What the leg table's note says about missing waits, the end the fastest time compares and an arrival that is a range.
    shockFoot() {
      if (!this.plan.time) {
        return 'The jump shock after each jump and nebula speed limits are not counted without a speed.'
      }

      const crew = this.crewTiming

      if (!crew || !crew.shock) {
        const text = `Jump shock wait requires a fleet crew (${this.crewState}), so jump routes take longer than shown; nebula dust speed limits apply only when fleet armour is known.`

        return this.order === 'time' ? [{ text }, ...parseLabelRefs(' [[ui:Fastest time]] falls back to the shortest distance.')] : [{ text }]
      }

      if (this.order === 'time') {
        return '[[ui:Fastest time]] ranks routes by the upper end of each trip\'s travel time, including jump shock waits, with every body where the fleet meets it at that time.'
      }

      return this.plan.low ? 'The wait for the jump shock or a nebula cap makes a later arrival a range, so distances and times are given with the bodies where the fleet meets them at each end of it.' : ''
    },

    // The order the routes are searched by: fastest time needs the shock a crew draws, so without it the route follows the distance and nothing is called fastest.
    planOrder() {
      return this.order === 'time' && !(this.timing && this.timing.shock) ? 'km' : this.order
    },

    // What fastest time lacks when it cannot rank by time, or an empty text.
    timeNotice() {
      if (this.order !== 'time' || this.planOrder === 'time') {
        return ''
      }

      return this.timing ? [...parseLabelRefs('[[ui:Fastest time]] needs the jump shock a fleet\'s crew draws: '), { text: this.crewState }, { text: '. The route follows the shortest distance until it is known, and no route is called the fastest.' }] : '[[ui:Fastest time]] needs a speed: enter one or take a fleet as the first stop. The route follows the shortest distance until then.'
    },

    // Why the crew is not in: no fleet taken, its ships still being read, or what the fleet lacks.
    crewState() {
      if (!this.routeFleetRow) {
        return 'take a fleet as the first stop'
      } else if (this.routeFleetShipsState.loading) {
        return 'the ships of the fleet are being read'
      } else if (this.routeFleetShipsState.failed) {
        return `the ships of the fleet could not be read (${this.routeFleetShipsState.error})`
      }

      const crew = this.crewTiming

      return crew && crew.shockMissing.length ? `not in the save: ${joinLabels(crew.shockMissing)}` : 'the crew of the fleet is not known'
    },

    // The refuelling sites the fuel ledger reads, null while they are being read or when the read failed.
    fuelSitesRead() {
      return this.loadErrors.fuelSites === null ? this.fuelSites || null : null
    },

    // The fuel the player keeps at colonies and on ships as the ledger reads it, null while the records are not read.
    fuelReserveReader() {
      return this.fuelReserveRead && this.fuelReserveRead.ready ? this.fuelReserveRead.reader : null
    },

    // The mission of the fleet at the first stop in the Deployment Planner, with what it leaves out or takes otherwise. Null for a route of no fleet.
    deployment() {
      const fleet = this.routeFleetRow
      // The fleets of the shipping lines take no orders from the race, and the planner does not offer them.
      const mission = fleet && !(fleet.ShippingLine > 0) && pageByRoute['/deployment'] ? missionOfRoute({ stops: this.stopKeys, cycle: this.cycle }, fleet.FleetID) : null

      if (!mission) return null
      const { to, returnTo, left } = mission
      const nameOf = (key) => (this.placeByKey[key] ? this.placeByKey[key].name : 'a place that is not read yet')
      const speed = this.effectiveSpeed
      // Nothing is said of the speed until the ships are read.
      const staysBehind = this.loadErrors.routeFleetShips !== undefined && !(this.routeProfile && this.routeProfile.effectiveMax === speed)
      // Where the ledger of this page fills the tanks on a stop that goes over. The planner fills them on an order alone.
      const fuelled = this.routeFuel ? this.routeFuel.stops.filter((stop) => stop.index > left.length && stop.permission === 'allowed' && stop.receivedTotal > 0).map(({ stop }) => stop.name) : []
      const back = returnTo === 'origin' ? ' and returns to its start' : returnTo ? ` and ends at ${nameOf(returnTo)}` : ''

      return { link: linkTo.deployment({ fleet: fleet.FleetID, to, returnTo }), icon: pageByRoute['/deployment'].icon, text: `In the Deployment Planner the fleet goes to ${nameOf(to)}${back}, at its top speed, and avoids danger and alien systems as the fleet is set to in the game.${staysBehind ? ` The speed${speed > 0 ? ` of ${this.count(speed)} km/s` : ''} set here does not go with it.` : ''}${fuelled.length ? ` It does not refuel at ${joinLabels(fuelled)} there without a stop with that order.` : ''}${left.length ? ` Left out, because the link takes only the destination and where the trip ends: ${joinLabels(left.map(nameOf))}.` : ''}` }
    },

    // The route's fleet at its top speed (`fleetProfile`), null until its ships are read.
    routeProfile() {
      const fleet = this.routeFleetRow
      const ships = this.routeFleetShips

      return fleet && this.loadErrors.routeFleetShips === null && ships.length && ships.every((ship) => ship.FleetID === fleet.FleetID) ? fleetProfile(ships, fleet, { basis: 'maximum' }) : null
    },

    // The fuel of the route's fleet over the planned legs (`fuelLedger`), when the first stop is that fleet and its ships are read; null otherwise. A colony or a fleet other than the route's own among the stops is a refuelling stop (a fleet with no ship that can give fuel is rejected for it) and every other stop is passed through; a leg with no route has no kilometres, so the run is not known from it, and a plan whose arrivals are ranges burns the fuel of the end that flies farther (`burnedKms`). Nothing is ordered: the ledger only reads the save.
    routeFuel() {
      const fleet = this.routeFleetRow
      const first = this.plannedStops[0]
      const profile = this.routeProfile
      const { legs } = this.plan

      if (!profile || !first || first.key !== this.routeFleet || !legs.length) {
        return null
      }

      const sites = this.fuelSitesRead
      const stops = [legs[0].from, ...legs.map((leg) => leg.to)].map((place) => fuelStopOf(place, fleet.FleetID))

      return fuelLedger({ profile, legs: burnedKms(this.plan), stops, sites, reserves: this.fuelReserveReader, cycle: this.cycle })
    },

    // Where the route's fleet runs dry, the fuel sites on that leg (`fuelSiteCandidates`), with the kilometres to each over the route's options from where and when the leg starts to where the site will be when the fleet reaches it (`saved` marks one that moves and is held at its saved position), and the place in the stops an Insert takes: before the end of the dry leg. Null for a run that does not run dry.
    fuelCandidates() {
      const ledger = this.routeFuel

      if (!ledger || ledger.status !== 'range') {
        return null
      }

      const leg = this.plan.legs[ledger.dryLeg]
      const search = searchFromLeg(leg, { ...this.flightOptions, ...this.searchOptions, timing: this.timing })
      const saved = new Set()
      const distanceOf = (site) => {
        const place = this.placeByKey[`${site.kind === 'colony' ? 'colony' : 'fleet'}:${site.id}`]
        const route = place ? search.toPlace(place) : null
        const record = route && route.arrival && route.arrival.record

        if (route && !(record && record.basis === POSITION_BASIS.PROPAGATED) && positionRecord(placeEndpoint(place), { facts: this.positionRead }).moves !== false) {
          saved.add(`${site.kind}:${site.id}`)
        }

        return route ? route.km : null
      }
      const sites = fuelSiteCandidates(ledger, { sites: this.fuelSitesRead, reserves: this.fuelReserveReader, systems: legSystems(leg), distanceOf })

      return { leg, at: leg.closing ? this.stopKeys.length : leg.to.stopIndex, sites, saved, reach: sites.reach }
    },

    // What the optional reads behind the fuel ledger say while they are in flight or failed: a note for each, with the read to try again when it failed.
    fuelNotes() {
      const sites = this.loadErrors.fuelSites
      const reserves = this.fuelReserveRead
      const notes = []

      if (sites === undefined) {
        notes.push({ key: 'sites', tone: 'text--secondary', text: 'Reading the refuelling sites.', retry: null })
      } else if (typeof sites === 'string') {
        notes.push({ key: 'sites', tone: 'warning--text', text: `The refuelling sites could not be read: ${sites}`, retry: this.retryFuelSites })
      }

      if (reserves && reserves.failed) {
        notes.push({ key: 'reserves', tone: 'warning--text', text: `The fuel reserves could not be read: ${reserves.error}`, retry: reserves.retry })
      } else if (!reserves || reserves.loading) {
        notes.push({ key: 'reserves', tone: 'text--secondary', text: 'Reading the fuel reserves.', retry: null })
      }

      return notes
    },

    // The hours of refuelling at the stops as the page writes them, led by "at least" where a stationary tanker fleet sets them; empty for a run that is not known or refuels for less than a second.
    routeFuelHours() {
      const ledger = this.routeFuel

      if (!ledger || ledger.status === 'unknown' || ledger.hours * 3600 < 1) {
        return ''
      }

      const bound = ledger.stops.some((stop) => stop.bound === 'at-least' && stop.hours > 0)

      return `${bound ? `${SERVICE_BOUNDS['at-least'].before} ` : ''}${this.span(ledger.hours * 3600)}`
    },

    // The fuel ledger as the panel draws it: the litres of each ship at every stop, the service or the reason against it at each refuelling stop, the ship that limits the run, the hours of refuelling and, on a run that runs dry, the fuel sites on the way.
    routeFuelView() {
      const ledger = this.routeFuel

      if (!ledger) {
        return null
      }

      const litres = (value) => (Number.isFinite(value) ? `${this.count(value)} L` : 'Not known')
      const share = (value) => (Number.isFinite(value) ? `${this.count(value * 100)}%` : '')
      const status = FUEL_STATUS[ledger.status] || FUEL_STATUS.unknown
      const columns = [{ key: 'start', kind: 'start', label: 'Aboard' }]

      ledger.stops.forEach((stop, index) => {
        if (stop.serving) {
          columns.push({ key: `received-${index}`, kind: 'received', label: `Received at ${stop.stop.name}`, index })
        }

        if (index < ledger.legs.length) {
          columns.push({ key: `arrival-${index}`, kind: 'arrival', label: `Reaches ${ledger.legs[index].to.name}`, index })
        }
      })

      const cellOf = (row, column) => {
        if (column.kind === 'start') {
          return { key: column.key, kind: column.kind, litres: litres(row.start), share: row.capacity > 0 ? share(row.start / row.capacity) : '' }
        } else if (column.kind === 'received') {
          return { key: column.key, kind: column.kind, litres: row.received[column.index] === null ? '—' : litres(row.received[column.index]), share: '' }
        }

        const leg = row.legs[column.index]

        return leg ? { key: column.key, kind: column.kind, litres: litres(leg.arrival), share: leg.status === 'dry' ? `runs dry, short by ${litres(leg.shortfall)}` : share(leg.arrivalShare), underway: Number.isFinite(leg.underway) && leg.underway !== 0 ? `${leg.underway > 0 ? 'takes' : 'gives'} ${litres(Math.abs(leg.underway))} under way` : '' } : { key: column.key, kind: column.kind, litres: '—', share: '' }
      }
      const partOf = (part, index) => {
        const allowed = part.permission === 'allowed'
        const hours = part.hours === null ? 'Not known' : `${part.bound === 'at-least' ? `${SERVICE_BOUNDS['at-least'].before} ` : ''}${this.span(part.hours * 3600)}`

        return { key: `${index}-${part.key || part.kind}`, kind: SERVICE_KINDS[part.kind], source: part.name, permission: part.permission, reason: part.reason || '', verdict: allowed ? SERVICE_VERDICTS.allowed : `${SERVICE_VERDICTS[part.permission]}: ${SERVICE_REASONS[part.reason]}`, figures: allowed ? [{ key: 'received', label: 'Received by the fleet', text: part.received === null ? 'Not known' : litres(part.received) }, { key: 'residual', label: 'Left after the fleet', text: litres(part.residual) }, { key: 'hours', label: 'Hours', text: hours }] : [] }
      }
      const { limiting } = ledger
      const found = this.fuelCandidates
      const conditional = [...new Set(ledger.stops.flatMap((stop) => (stop.service ? stop.service.services.flatMap((part) => part.conditional) : [])))]

      return {
        status: ledger.status,
        statusText: status.label,
        statusIcon: status.icon,
        statusColor: status.color,
        result: ledger.results.ledger,
        notes: this.fuelNotes,
        verdict: FUEL_STATUS[ledger.status] ? ledgerNote(ledger, { litres, hours: (value) => this.span(value * 3600) }) : 'The fleet cannot be planned on this route.',
        hours: this.routeFuelHours,
        basis: this.fuelBasis,
        columns,
        ships: ledgerRows(ledger).map((row) => ({ id: row.id, name: row.name, cells: columns.map((column) => cellOf(row, column)), returned: row.returned === null ? '—' : litres(row.returned) })),
        stops: ledger.stops.filter((stop) => stop.serving).map((stop) => ({ key: `stop-${stop.index}`, index: stop.index, title: `Refuelling at ${stop.stop.name}`, permission: stop.permission, verdict: stop.service ? '' : SERVICE_REASONS['sites-unread'], parts: stop.service ? stop.service.services.map((part) => partOf(part, stop.index)) : [] })),
        limiting: limiting ? `Limiting ship: ${limiting.name}, ${limiting.dry ? `runs dry on the way to ${limiting.stop}, short by ${litres(limiting.shortfall)}` : `arrives at ${limiting.stop} with ${this.count(limiting.share * 100)}%`}` : '',
        sites: found ? { before: found.leg.to.name, caption: found.sites.length ? `On the way from ${found.leg.from.name} to ${found.leg.to.name} the fuel aboard reaches ${this.distance(found.reach)}; these sites in the systems of that leg can serve the fleet.` : `No colony or tanker fleet in the systems of the leg from ${found.leg.from.name} to ${found.leg.to.name} can serve the fleet within the ${this.distance(found.reach)} the fuel aboard reaches.`, rows: found.sites.map((site) => ({ key: `${site.kind}:${site.id}`, name: site.name, kind: SERVICE_KINDS[site.kind], km: this.distance(site.km), litres: litres(site.litres), saved: found.saved.has(`${site.kind}:${site.id}`), candidate: site })) } : null,
        notices: [...conditional, ...[...new Set(ledger.legs.flatMap((leg) => leg.underway || []))].map((name) => `${name} passes fuel to the ships its refuel status serves as the fleet sails`)],
      }
    },

    // What the distances of the fuel rest on, where a place of the route moves: the arrivals, the end of a range the fuel is for, or the saved positions.
    fuelBasis() {
      const { positions, low } = this.plan

      if (positions.mode === 'static') {
        return positions.records.some((record) => record.moves !== false && record.identity.key !== this.routeFleet) ? 'The distances are to the saved positions of the stops.' : ''
      }

      return `The distances are to where each stop will be when the fleet arrives${positions.mode === 'mixed' ? ', or to the saved position of one that could not be worked out' : ''}, with no time added for refuelling.${low ? ' Where the arrival is a range, the fuel of each leg is that of the end that flies farther on it.' : ''}`
    },

    routeFleetShipsState() {
      const state = this.loadErrors.routeFleetShips

      return { loading: state === undefined, failed: typeof state === 'string', error: state }
    },

    // The search's own timing for the fastest time order: the speed, the caps, the upper case of the shock and the start delay; null for the other orders.
    searchClock() {
      return this.planOrder === 'time' ? searchTiming(this.timing) : null
    },

    // A route's search options: its order, which jump points it may transit and which systems it may enter, and whether it uses Lagrange points.
    searchOptions() {
      const { useLagrange } = this.options

      return {
        order: this.planOrder,
        canTransit: this.transit.canTransit,
        canEnter: (systemId) => !this.avoidReasons[systemId],
        lagrangePoints: useLagrange ? this.lagrangePoints : [],
      }
    },

    // What the plan and the search for a fuel site are flown with.
    flightOptions() {
      return { jumpPoints: this.jumpPoints, facts: this.positionRead, adapters: ADAPTERS, speed: this.effectiveSpeed }
    },

    // The endpoints whose orbits the page reads: the stops that sit on a body or that a Lagrange point carries (the point is read with the stop) the Lagrange points a route may jump between and, for a route with a fleet, the sites that could refuel it.
    orbitEndpoints() {
      const stops = this.routeStops.map(placeEndpoint).filter((endpoint) => ORBIT_FAMILIES.includes(endpoint.family))
      const points = this.options.useLagrange ? this.lagrangePoints.map(lagrangeEndpoint) : []
      const sites = this.routeFleetRow && this.fuelSitesRead ? [...this.fuelSitesRead.colonies.map((colony) => `colony:${colony.PopulationID}`), ...this.fuelSitesRead.fleets.map((fleet) => `fleet:${fleet.FleetID}`)].map((key) => this.placeByKey[key]).filter(Boolean).map(placeEndpoint) : []

      return [...stops, ...points, ...sites]
    },

    // The plan flown at the chosen speed: bodies are where they will be on arrival where the orbits are known (utilities/orbit-propagation.js), and each leg also has its figure on the saved positions.
    plan() {
      return planRoute(this.plannedStops, { cycle: this.cycle, ...this.flightOptions, ...this.searchOptions, timing: this.timing })
    },

    // The plan's jumps and distance as results, null for a plan with no leg. Flags the save lacks that the options read are stated as assumptions on them.
    planFigures() {
      return planResults(this.plan, this.routeAssumptions)
    },

    // The ID of the route's fleet while its speed and movement settings are still the page's. Setting a speed or an option by hand, or taking another fleet's, ends that; editing the stops doesn't.
    linkedFleetId() {
      const place = this.routeFleet && this.placeByKey[this.routeFleet]
      const fleet = place && place.fleet
      const { avoidDanger, avoidAlien, gatesOnly } = this.options

      if (!fleet || (fleet.Speed > 1 && this.speed !== fleet.Speed) || avoidDanger !== Boolean(fleet.AvoidDanger) || avoidAlien !== Boolean(fleet.AvoidAlienSystems) || gatesOnly !== !fleet.CanTransit) {
        return null
      }

      return place.key.split(':')[1]
    },

    // A first stop that is the fleet already names it.
    linkQuery() {
      const fleet = this.routeFleet !== this.stopKeys[0] ? this.linkedFleetId : null

      return this.ready && !this.needsOrigin && !this.pendingFleet ? linkTo.routes({ stops: this.stopKeys, cycle: this.cycle && this.stopKeys.length > 1, fleet }).query : null
    },

    linkLabel() {
      const stops = this.routeStops

      if (stops.length < 2) {
        return stops.length ? stops[0].name : null
      }

      return `${stops[0].name} → ${stops[stops.length - 1].name}${this.cycle ? ' and back' : ''}${stops.length > 2 ? ` (${stops.length} stops)` : ''}`
    },

    // Classes in service that move, fastest first, for the speed menu; their median speed until one is picked.
    classOptions() {
      return this.classes.slice().sort((a, b) => b.MaxSpeed - a.MaxSpeed)
    },

    // The speed the route is flown at, as a result: the speed picked, else the class median, and unavailable with neither (`flightSpeed`).
    speedResult() {
      return flightSpeed(this.speed, this.classOptions.map((shipClass) => shipClass.MaxSpeed))
    },

    effectiveSpeed() {
      return valueOrNull(this.speedResult)
    },

    speedPlaceholder() {
      return this.effectiveSpeed === null ? 'None known' : String(this.effectiveSpeed)
    },

    speedText() {
      return this.effectiveSpeed === null ? 'at no known speed, so no time is given' : `at ${this.count(this.effectiveSpeed)} km/s`
    },

    activeOptionCount() {
      return OPTIONS.filter((option) => this.options[option.key] !== option.default).length
    },

    // Why a route may not enter each system, and whether the reason rests on a flag or rating the save lacks (`avoidance`).
    avoidDetails() {
      const details = {}

      this.systems.forEach((system) => {
        const found = avoidance(system, this.options, this.count)

        if (found) {
          details[system.SystemID] = found
        }
      })

      return details
    },

    // Why a route may not enter each system, or nothing.
    avoidReasons() {
      return Object.fromEntries(Object.entries(this.avoidDetails).map(([systemId, found]) => [systemId, found.reason]))
    },

    // What the options assume where the save lacks a flag, rating or restriction they read.
    routeAssumptions() {
      const assumed = Object.values(this.avoidDetails).filter((found) => found.assumed).length

      return [...this.transit.assumptions, ...(assumed ? [`${assumed} ${assumed === 1 ? 'system is' : 'systems are'} avoided because the save lacks a flag or rating the options read`] : [])]
    },

    // The search from the first stop, for the distance table and the map's shading.
    routes() {
      return this.origin ? searchRoutes(this.jumpPoints, [this.origin], { ...this.searchOptions, timing: this.searchClock }) : null
    },

    // The same search with every option's limit lifted, to tell the systems the options cut off from the ones no explored route reaches at all.
    openRoutes() {
      return this.origin ? searchRoutes(this.jumpPoints, [this.origin], { order: this.planOrder, timing: this.searchClock, lagrangePoints: this.options.useLagrange ? this.lagrangePoints : [] }) : null
    },

    // For each leg without a route, what keeps it out of reach.
    legNotes() {
      const notes = {}

      this.plan.legs.filter((leg) => !leg.route).forEach((leg) => {
        notes[leg.index] = this.legNote(leg)
      })

      return notes
    },

    stopRows() {
      const legOf = {}

      this.plan.legs.forEach((leg) => {
        legOf[leg.index] = leg
      })

      return this.stopKeys.map((key, index) => {
        const place = this.placeByKey[key] || this.extra[key] || null
        const leg = legOf[index]
        const reading = LAZY_KINDS.includes(key.split(':')[0]) && this.lazyState[key] !== 'done'

        return {
          index,
          key,
          status: place ? 'ok' : reading ? 'loading' : 'missing',
          place,
          leg: leg ? { closing: leg.closing, toName: leg.to.name, figures: this.figures(leg), note: this.legNotes[leg.index] || '', result: leg.route ? this.travelResult(leg.route.km, leg.positions) : leg.gap } : null,
        }
      })
    },

    // One row per system a leg crosses: where it comes in, where it leaves, and the distance flown there; the total runs on through the legs.
    detailRows() {
      const rows = []
      const { speedResult } = this
      const timed = this.plan.time || null
      let total = 0
      let totalLow = 0
      const skipped = []
      let clock = { lo: 0, hi: 0 }
      const flown = []
      // The clock after a flight or a wait: null once a part of it is not known.
      const plus = (amount) => (clock === null || amount === null || amount === undefined ? null : typeof amount === 'number' ? { lo: clock.lo + amount, hi: clock.hi + amount } : { lo: clock.lo + amount.lo, hi: clock.hi + amount.hi })

      this.plan.legs.forEach((leg) => {
        flown.push(...(leg.positions ? leg.positions.records : []))

        const passed = summarisePositions(flown, { merge: true })
        const row = (id, fields) => {
          const found = { id: `${leg.index}:${id}`, leg: leg.index, km: 0, total, totalLow, kmResult: distanceResult(0, undefined, leg.positions), totalResult: detailTotal(total, skipped, passed), ...fields }

          found.timeResult = travelTime(found.totalResult, speedResult)

          if (skipped.length) found.coverage = this.coverage(found.totalResult, leg.index + 1)

          if (timed && found.totalResult.value !== null) {
            found.elapsed = clock
            const elapsed = elapsedResult(clock, timed.missing, skipped.length ? 'lo' : 'hi')

            found.timeResult = skipped.length ? withPositions(sumLearnt({ rule: 'route.elapsedTime', results: [elapsed, ...skipped] }), passed) : clock ? withPositions(elapsed, passed) : withoutWaits(found.timeResult, timed.missing)
          }

          rows.push(found)
        }

        if (!leg.route) {
          skipped.push(leg.gap)
          const totalResult = skipped.length === leg.index + 1 ? sumLearnt({ rule: 'route.detailTotal', results: skipped }) : detailTotal(total, skipped, passed)

          row('none', { SystemID: leg.start ? leg.start.SystemID : null, SystemName: leg.start ? this.systemNameOf(leg.start.SystemID) : leg.from.name, note: this.legNotes[leg.index] || 'No explored route', km: null, total: null, totalLow: null, kmResult: leg.gap, totalResult })

          return
        }

        if (!leg.steps.length) {
          row('here', { SystemID: leg.start.SystemID, SystemName: this.systemNameOf(leg.start.SystemID), note: 'Already in the system' })
        }

        leg.steps.forEach((step, number) => {
          if (step.kind === 'fly') {
            total += step.km
            totalLow += step.kmLow === undefined ? step.km : step.kmLow

            // A flight ends at the jump point it jumps through, where the fleet waits and transits; the wait follows the flight, so the row carries both.
            const timing = timed ? this.stepTiming(leg, number) : {}

            if (timed) {
              clock = plus(timing.flight === null || timing.flightHi === null ? null : { lo: timing.flight, hi: timing.flightHi })
              clock = timing.wait === undefined ? clock : plus(timing.wait)
            }

            row(number, {
              ...timing,
              ...(timed && timing.transit === 0 ? { waitResult: withPositions(waitResult(timing.wait, timed.missing), leg.positions) } : {}),
              SystemID: step.SystemID,
              SystemName: this.systemNameOf(step.SystemID),
              from: this.pointName(step.from, leg, 'from'),
              to: this.pointName(step.to, leg, 'to'),
              gate: Boolean(step.to.WarpPointID && step.to.JumpGateStrength > 0),
              via: step.via && step.via.map((point) => point.name),
              km: step.km,
              kmLow: step.kmLow === undefined ? step.km : step.kmLow,
              kmResult: distanceResult(step.km, undefined, leg.positions),
            })
          }
        })

        const last = leg.steps[leg.steps.length - 1]

        if (last && last.kind === 'jump') {
          row('arrived', { SystemID: last.to.SystemID, SystemName: this.systemNameOf(last.to.SystemID), from: this.pointName(last.to, leg, 'from'), to: 'Arrived', gate: false, via: null })
        }
      })

      return rows
    },

    // Computed values are read once, outside the loop: each read inside it would subscribe this property to every dependency of theirs again.
    distanceRows() {
      const { routes, openRoutes, origin, avoidDetails, speedResult, positionRead } = this
      const obstacle = routeObstacle(this.jumpPoints, [origin])
      // Under fastest time a system's time is the elapsed time of the route the search chose: the flights, the waits and the nebula caps, as the leg table walks them.
      const clock = this.planOrder === 'time' ? this.timing : null

      if (!routes) {
        return []
      }

      return this.systems.map((system) => {
        const route = routes.toSystem(system.SystemID)
        const isOrigin = system.SystemID === origin.SystemID
        const found = isOrigin ? null : avoidDetails[system.SystemID] || null
        const reason = found ? found.reason : null
        const blocked = !route && !reason && Boolean(openRoutes.toSystem(system.SystemID))
        const figures = routeResults(route, reason ? `a route into a system the options avoid (${reason})` : blocked ? 'a route the options allow' : route ? null : obstacle({ kind: 'system', SystemID: system.SystemID }))
        const gapKey = isUnlearnt(figures.km) ? NOT_LEARNT : null
        const positions = route ? routePositions([placeEndpoint(origin), ...viaEndpoints(route)], { facts: positionRead }) : null
        const kmResult = withPositions(figures.km, positions)
        const walk = clock && route ? walkEvents(routeEvents(routeLegs(route), clock), clock.shock, { startDelay: clock.startDelay, retry: clock.retry }) : null
        const timeResult = walk ? withPositions(elapsedResult(walk.total, walk.flightHi === null ? [NEBULA_GAP] : timingGaps(clock)), positions) : travelTime(kmResult, speedResult)

        return {
          ...system,
          route,
          reason,
          assumedAvoid: Boolean(found && found.assumed),
          blocked,
          jumpsResult: figures.jumps,
          kmResult,
          positions,
          timeResult,
          timed: Boolean(walk),
          elapsed: walk ? walk.total : null,
          jumpsSort: route ? route.jumps : gapKey,
          kmSort: route ? route.km : gapKey,
          status: isOrigin ? 'First stop' : route ? 'Reachable' : reason ? `Avoided: ${reason}` : blocked ? 'Cut off by the options' : gapKey ? 'No explored route' : 'Route unavailable',
        }
      })
    },

    // The positions the page's figures rest on: the planned legs' and those of the routes the distance table lists (the first stop and the Lagrange points), which are all there is to state with no stop to plan.
    shownPositions() {
      return withSavedComparison(this.plan.positions.records, this.distanceRows.flatMap((row) => (row.positions ? row.positions.records : [])))
    },

    mapNodes() {
      const { colors, theme, order } = this
      const onRoute = new Set(this.plan.systems)
      const numbers = {}

      this.routeStops.forEach((stop) => {
        ;(numbers[stop.SystemID] = numbers[stop.SystemID] || []).push(stop.stopIndex + 1)
      })

      const reachable = this.distanceRows.filter((row) => row.route)
      const farthest = Math.max(1, ...reachable.map((row) => (order === 'jumps' ? row.route.jumps : row.route.km)))

      return this.distanceRows.map((row) => {
        const stop = numbers[row.SystemID]
        const reach = row.route ? (order === 'jumps' ? row.route.jumps : row.route.km) / farthest : null

        return {
          SystemID: row.SystemID,
          Name: stop ? `${[...new Set(stop)].join(', ')} · ${row.Name}` : row.Name,
          Xcor: row.Xcor,
          Ycor: row.Ycor,
          rank: stop ? 3 : onRoute.has(row.SystemID) ? 2 : row.route ? 1 : 0,
          size: stop ? 7 : onRoute.has(row.SystemID) ? 5 : 3.5,
          color: row.route ? withAlpha(colors.near, 1 - 0.65 * reach) : row.reason ? colors.avoided : colors.out,
          ring: stop ? theme.ink : null,
          label: Boolean(stop),
          title: `${row.Name}: ${row.route ? `${row.route.jumps} ${row.route.jumps === 1 ? 'jump' : 'jumps'}, ${this.distance(row.route.km)}, ${row.timed ? (row.elapsed ? this.span(row.elapsed.hi) : 'time not known') : this.timeText(row.route.km)}` : row.status}`,
        }
      }).sort((a, b) => a.rank - b.rank)
    },

    tiles() {
      const { plan, planFigures } = this
      const reachable = this.distanceRows.filter((row) => row.route).length
      const avoided = this.distanceRows.filter((row) => row.reason).length
      const blocked = this.distanceRows.filter((row) => row.blocked).length
      const hidden = this.distanceRows.filter((row) => isUnlearnt(row.kmResult)).length
      const out = this.distanceRows.length - reachable - avoided - blocked - hidden
      const steps = plan.legs.flatMap((leg) => leg.steps)
      const counts = stepCounts(steps)
      const lagrange = counts.lagrange.value
      const legs = plan.legs.length
      const unrouted = this.readingStops ? 'Reading the stops' : plan.missing ? this.coverage(planFigures.km, legs) || `Route unavailable for ${plan.missing} of ${legs} legs` : ''
      const warn = plan.missing > 0 && !this.readingStops
      const jumps = planFigures && planFigures.jumps
      const km = planFigures && planFigures.km
      const flying = km ? travelTime(km, this.speedResult) : null
      const elapsed = planFigures && planFigures.time ? planFigures.time.elapsed : null
      const time = elapsed && elapsed.value !== null ? elapsed : plan.time ? withoutWaits(flying, plan.time.missing) : flying
      const unrecorded = counts.stabilised.inputs.missing.length ? ` (${counts.stabilised.inputs.missing.join(', ')} not recorded)` : ''
      const stabilised = plan.missing === legs ? '' : `${counts.stabilised.value} through stabilised jump points${unrecorded}${lagrange ? `, Lagrange jumps in ${lagrange} ${lagrange === 1 ? 'system' : 'systems'}` : ''}`

      return [
        {
          label: 'Jumps',
          hook: 'jumps',
          value: this.bound(jumps, this.count),
          result: plan.missing ? jumps : null,
          titleProse: jumps ? describeResultRuns(jumps) : describeRuleRuns('route.jumps'),
          note: legs ? unrouted || stabilised : 'Add a second stop below, or click a system on the map',
          icon: warn ? 'mdi-alert-outline' : undefined,
          iconColor: warn ? 'warning' : undefined,
        },
        {
          label: 'Distance',
          hook: 'distance',
          value: this.bound(km, (value) => this.distanceRange(plan.low && plan.low.km, value)),
          result: plan.missing ? km : null,
          titleProse: km ? describeResultRuns(km) : describeRuleRuns('route.distanceKm'),
          note: unrouted || (km && km.value !== null ? `${this.count(km.value / KM_PER_AU, 1)} AU${plan.static ? `; ${this.distance(plan.static.km)} on the saved positions` : ''}` : ''),
        },
        {
          label: 'Travel time',
          hook: 'time',
          value: this.bound(time, (value) => time === elapsed ? this.span(value * SECONDS_PER_DAY) : this.flyTime(value)),
          result: plan.missing ? time : null,
          titleProse: time ? describeResultRuns(time) : describeRuleRuns('route.travelTime'),
          note: unrouted || this.timeNote(plan),
        },
        {
          label: 'Reachable systems',
          hook: 'reachable',
          value: this.origin ? `${this.count(reachable)} of ${this.count(this.distanceRows.length)}` : '—',
          titleProse: describeRuleRuns('route.reachableCount'),
          note: this.origin ? `From ${this.origin.name}: ${avoided} avoided, ${blocked ? `${blocked} cut off by the options, ` : ''}${hidden} with no explored route${out ? `, ${out} unavailable` : ''}` : 'From the first stop',
        },
      ]
    },

    legHeaders() {
      return [
        { text: 'System', value: 'SystemName' },
        { text: 'Way', value: 'way' },
        { text: 'Distance', value: 'km', align: 'end' },
        { text: 'Total', value: 'total', align: 'end' },
        ...(this.plan.time ? [{ text: 'Flight', value: 'flight', align: 'end' }, { text: 'Transit', value: 'transit', align: 'end' }, { text: 'Wait', value: 'wait', align: 'end' }] : []),
        { text: 'Elapsed', value: 'time', align: 'end' },
      ]
    },

    distanceHeaders() {
      return [
        { text: 'System', value: 'Name' },
        { text: 'Jumps', value: 'jumpsSort', align: 'end' },
        { text: 'Distance', value: 'kmSort', align: 'end' },
        { text: 'Travel time', value: 'time', align: 'end', sortable: false },
        { text: 'Status', value: 'status' },
      ]
    },
  },
  watch: {
    ready(ready) {
      if (ready) {
        this.ensureOrigin()
        this.adoptPendingFleet()
      }
    },

    // Another game or race: its stops are restored by the mixin; a route carried over from the old two-place pair joins them, and a race with none starts from its capital.
    persistedViewPrefix(prefix) {
      if (!prefix || prefix === this.routePrefix) return
      this.routePrefix = prefix
      this.needsOrigin = !this.stopKeys.length
      this.adoptLegacyRoute()
      this.pendingFleet = null
      this.routeFleet = null
    },

    stopKeys: 'readStops',
    database: 'resetPlaces',
    GameID: 'resetPlaces',
    RaceID: 'resetPlaces',
  },
  created() {
    this.largeToken = 0
    this.routePrefix = this.persistedViewPrefix
    this.largeRequests = {}
    this.needsOrigin = !this.stopKeys.length
    this.adoptLegacyRoute()
    this.readStops()
  },
  methods: {
    speedClassLabel(item) {
      return this.shipClassLabel(item.ClassName, item.ShipClassID)
    },

    // The speed of a class picked from the list is taken as the speed and the picker starts over, empty.
    useClassSpeed(id) {
      const shipClass = this.classOptions.find((candidate) => candidate.ShipClassID === id)

      if (shipClass) {
        this.speed = shipClass.MaxSpeed
      }

      this.$refs.classPick.resetPick()
    },

    withAlpha,

    filterSystem(_value, query, item) {
      return item.Name.toLowerCase().includes(query.toLowerCase())
    },

    // A route stored as a From and a To becomes the stops, once, and its keys go.
    adoptLegacyRoute() {
      const prefix = this.persistedViewPrefix

      if (!prefix) {
        return
      }

      const keys = ['routesFrom', 'routesTo'].map((name) => `${prefix}.${name}`)
      const [from, to] = keys.map((key) => this.config.get(key))

      if (from === undefined && to === undefined) {
        return
      }

      if (this.config.get(`${prefix}.routesStops`) === undefined) {
        const stops = queryPlaceKeys([from, to].filter(Boolean).join(','))

        if (stops.length) {
          this.stopKeys = stops
          this.needsOrigin = !queryPlace(from)
        }
      }

      keys.forEach((key) => this.config.delete(key))
    },

    // The stops, cycle and fleet as the link names them; with no first stop the route starts from the capital.
    applyLink(query) {
      const from = queryPlaceKeys(query.from).slice(0, 1)
      const fleet = queryId(firstOf(query.fleet))

      this.stopKeys = [...from, ...queryPlaceKeys(query.via), ...queryPlaceKeys(query.to)]
      this.cycle = firstOf(query.cycle) === '1' && this.stopKeys.length > 1
      this.needsOrigin = !from.length
      this.routeFleet = null
      this.pendingFleet = fleet ? `fleet:${fleet}` : from[0] && from[0].startsWith('fleet:') ? from[0] : null
      this.ensureOrigin()
      this.adoptPendingFleet()
    },

    ensureOrigin() {
      if (!this.needsOrigin || !this.ready) {
        return
      }

      const origin = this.places.find((place) => place.Capital) || this.places[0]

      this.needsOrigin = false

      if (origin) {
        this.stopKeys = [origin.key, ...this.stopKeys]
      }
    },

    adoptPendingFleet() {
      if (!this.pendingFleet || !this.ready) {
        return
      }

      const place = this.placeByKey[this.pendingFleet]

      this.pendingFleet = null
      this.adoptFleet(place)
    },

    // A fleet as the first stop, or the one a link names, brings its speed and movement settings, and is the route's fleet until they change.
    adoptFleet(place) {
      if (place && place.fleet) {
        this.routeFleet = place.key

        if (place.fleet.Speed > 1) {
          this.speed = place.fleet.Speed
        }

        this.setOption('avoidDanger', Boolean(place.fleet.AvoidDanger))
        this.setOption('avoidAlien', Boolean(place.fleet.AvoidAlienSystems))
        this.setOption('gatesOnly', !place.fleet.CanTransit)
      }
    },

    // A picked body or survey location is kept as it is: the lists they come from are only read when asked for.
    keepPlace(place) {
      if (LAZY_KINDS.includes(place.kind) && place.name) {
        this.$set(this.extra, place.key, place)
        this.$set(this.lazyState, place.key, 'done')
      }
    },

    insertStop(index, place) {
      const stops = this.stopKeys.slice()

      this.keepPlace(place)
      stops.splice(index, 0, place.key)
      this.stopKeys = stops

      if (index === 0) {
        this.adoptFleet(place)
      }
    },

    replaceStop(index, place) {
      const stops = this.stopKeys.slice()

      this.keepPlace(place)
      stops[index] = place.key
      this.stopKeys = stops

      if (index === 0) {
        this.adoptFleet(place)
      }
    },

    removeStop(index) {
      this.stopKeys = this.stopKeys.filter((_key, at) => at !== index)
    },

    moveStop(from, to) {
      const stops = this.stopKeys.slice()

      stops.splice(to, 0, stops.splice(from, 1)[0])
      this.stopKeys = stops
    },

    // A fuel site of the dry leg put in the stops before the end of that leg; the ledger then reads it as a refuelling stop.
    insertFuelSite(site) {
      const found = this.fuelCandidates
      const place = this.placeByKey[`${site.kind === 'colony' ? 'colony' : 'fleet'}:${site.id}`]

      if (found && place) {
        this.insertStop(found.at, place)
      }
    },

    retryFuelSites() {
      this.$asyncComputed.fuelSites.update()
    },

    reverse() {
      this.stopKeys = this.stopKeys.slice().reverse()
    },

    setOption(key, value) {
      this[key] = Boolean(value)
    },

    // Everything read for the lists and the stops belongs to one game and race.
    resetPlaces() {
      this.largeToken += 1
      this.largeRequests = {}
      this.largePlaces = {}
      this.largeFailed = {}
      this.extra = {}
      this.lazyState = {}
      this.placeProblems = {}
      this.$nextTick(() => this.readStops())
    },

    // Reads the bodies or the survey locations for the picker, once.
    ensureLarge(groupId) {
      const bodies = BODY_GROUPS.includes(groupId)

      if ((!bodies && groupId !== 'survey') || this.largePlaces[groupId] || this.largeRequests[bodies ? 'bodies' : groupId] || !this.database) {
        return
      }

      const token = this.largeToken
      const request = bodies ? 'bodies' : groupId
      const groups = bodies ? BODY_GROUPS : [groupId]

      this.largeRequests[request] = true
      groups.forEach((group) => this.$delete(this.largeFailed, group))
      ;(bodies ? loadBodyPlaces : loadSurveyPlaces)(this.database, this.context).then((found) => {
        if (token === this.largeToken) {
          this.placesRead(request)

          if (bodies) {
            BODY_GROUPS.forEach((group) => this.$set(this.largePlaces, group, Object.freeze(found.filter((place) => place.group === group))))
          } else {
            this.$set(this.largePlaces, groupId, found)
          }
        }
      }, (error) => {
        if (token === this.largeToken) {
          this.largeRequests[request] = false
          groups.forEach((group) => this.$set(this.largeFailed, group, true))
          this.placesFailed(request, `The ${bodies ? 'bodies' : 'survey locations'} could not be read: ${failureWords(error)}`, () => this.ensureLarge(groupId))
        }
      })
    },

    // The places of stops that are bodies or survey locations, which the page didn't read with the rest.
    readStops() {
      const wanted = this.stopKeys.filter((key) => LAZY_KINDS.includes(key.split(':')[0]) && !this.extra[key] && !this.lazyState[key])

      if (!wanted.length || !this.database || !this.GameID || !this.RaceID) {
        return
      }

      const token = this.largeToken

      wanted.forEach((key) => this.$set(this.lazyState, key, 'reading'))

      const settle = () => {
        if (token === this.largeToken) {
          wanted.forEach((key) => this.$set(this.lazyState, key, 'done'))
        }
      }

      loadPlacesByKeys(this.database, this.context, wanted).then((found) => {
        if (token === this.largeToken) {
          this.placesRead('stops', wanted)
          found.forEach((place) => this.$set(this.extra, place.key, place))
        }

        settle()
      }, (error) => {
        settle()

        if (token === this.largeToken) {
          this.placesFailed('stops', `Some stops could not be read: ${failureWords(error)}`, this.readStopsAgain, wanted)
        }
      })
    },

    // Reads the stops of `keys` again after a read that failed.
    readStopsAgain(keys) {
      keys.forEach((key) => this.$delete(this.lazyState, key))
      // A stop taken off the route meanwhile is read no more, so nothing of it is missing.
      this.placesRead('stops', keys.filter((key) => !this.stopKeys.includes(key)))
      this.readStops()
    },

    // The time to fly a route of `km` at the chosen speed, as a result: unavailable with no known speed or no distance.
    travelResult(km, positions = null) {
      return travelTime(distanceResult(km, undefined, positions), this.speedResult)
    },

    // The note under the travel time, as the pieces the tile draws (each { text, part }, `part` the role a figure is drawn under): the speed, then what the figure holds, flight and waits where the crew is read, each as the range its total adds up from (the flight's highest case being the one the travel time counts), else flight alone and what it lacks, with the delay a fleet starts with and the propagated figure against the saved one.
    timeNote(plan) {
      if (this.effectiveSpeed === null) {
        return [{ text: 'No speed known: enter one' }]
      }

      const groups = [[{ text: `At ${this.count(this.effectiveSpeed)} km/s` }]]

      if (plan.time && plan.time.total) {
        const { flight, flightHi, wait } = plan.time

        groups.push([{ text: this.flightText(flight, flightHi), part: 'flight' }, { text: ' flying and ' }, { text: this.waitText(wait), part: 'wait' }, { text: ' waiting' }])
      } else if (plan.time) {
        groups.push([{ text: `flight alone, the waits need ${joinLabels(plan.time.missing)}` }])
      }

      if (plan.time && plan.time.startDelay > 0) {
        groups.push([{ text: `starting with ${this.span(plan.time.startDelay)} of delay` }])
      }

      if (plan.static) {
        groups.push([{ text: `${this.heldTime(plan.static.time, plan.static.km)} on the saved positions` }])
      }

      if (this.routeFuelHours) {
        groups.push([{ text: this.routeFuelHours, part: 'refuel' }, { text: ' refuelling at the stops, not counted' }])
      }

      return groups.flatMap((group, index) => (index ? [{ text: '; ' }, ...group] : group))
    },

    // What a flight of a leg takes and what follows it: { flight (seconds at the lowest case, null when not known), flightHi (at the highest, where a cap the fleet carries from a capped flight holds it at a lower speed longer), transit (0 when the flight ends at a jump point it transits through), wait ({ lo, hi } or null when not known; undefined with no jump) }. The leg's time walk lines up with its steps.
    stepTiming(leg, number) {
      const { events } = leg.time
      const next = events[number + 1] && events[number + 1].kind === 'jump' ? events[number + 1] : null

      return { flight: events[number].seconds, flightHi: events[number].secondsHi, transit: next ? 0 : undefined, wait: next ? next.wait : undefined }
    },

    // A flight as a range from the lowest to the highest case: one figure when they agree, a dash for no flight or one whose either case is not known (a cap the armour cannot weigh leaves the highest case unknown). A body coming nearer can make the flight to it shorter at the highest case of the whole trip.
    flightText(flight, flightHi) {
      if (flight === undefined || flight === null || flightHi === null) {
        return '—'
      }

      return this.spanRange(Math.min(flight, flightHi), Math.max(flight, flightHi))
    },

    // A wait as a range from the lowest to the highest draw of the jump shock: one figure when they agree, a dash for no jump.
    waitText(wait) {
      if (wait === undefined) {
        return '—'
      }

      return wait === null ? 'Not known' : this.spanRange(wait.lo, wait.hi)
    },

    // A range of spans: the unit once when both ends name the same single unit, each end's own text when one names two parts or the ends name different units.
    spanRange(low, high) {
      return rangeText(low, high, { format: (seconds) => this.spanFigure(seconds) })
    },

    // Flying time in the unit that reads best; a real 0 is 0 h and an unknown time a dash.
    flyTime(days) {
      return days === 0 ? '0 h' : this.duration(days)
    },

    timeText(km) {
      const { value } = this.travelResult(km)

      return value === null ? '—' : this.flyTime(value)
    },

    legTimeResult(index) {
      const leg = this.plan.legs[index]

      if (leg && leg.route && leg.time) {
        return leg.time.total ? withPositions(elapsedResult(leg.time.total, this.plan.time.missing), leg.positions) : withoutWaits(this.travelResult(leg.route.km, leg.positions), this.plan.time.missing)
      }

      return leg && leg.route ? this.travelResult(leg.route.km, leg.positions) : null
    },

    sortNullLast,
    isUnlearnt,
    elapsedDays(days) {
      return this.span(days * SECONDS_PER_DAY)
    },
    bound(result, format) {
      if (isUnlearnt(result)) return 'Not learnt'
      if (!result || result.value === null) return '—'

      return result.inputs.hidden.length ? `At least ${format(result.value)}` : format(result.value)
    },
    coverage(result, legs) {
      const hidden = result.inputs.hidden.length

      return hidden && result.status !== 'unavailable' ? `Not learnt for ${hidden} of ${legs} ${legs === 1 ? 'leg' : 'legs'}` : ''
    },

    distanceFigure(km) {
      if (km >= 1e9) {
        return rangeFigure(this.count(km / 1e9, 2), { magnitude: 'bn', unit: ' km' })
      } else if (km >= 1e6) {
        return rangeFigure(this.count(km / 1e6, 1), { magnitude: 'M', unit: ' km' })
      }

      return rangeFigure(this.count(km), { unit: ' km' })
    },

    distance(km) {
      return Number.isFinite(km) ? figureText(this.distanceFigure(km)) : '—'
    },

    // A distance flown at both ends of a range of arrivals, the shorter first; the one distance where there is no other end.
    distanceRange(other, km) {
      return Number.isFinite(other) && Number.isFinite(km) ? rangeText(Math.min(other, km), Math.max(other, km), { format: (value) => this.distanceFigure(value) }) : this.distance(km)
    },

    // The elapsed time on the saved positions as the figure beside it is written: with the waits where the time counts them, the flight alone otherwise.
    heldTime(time, km) {
      return time ? this.span(time.hi) : this.timeText(km)
    },

    // A leg's figures: { way (jumps and distance), time, held (the time on the saved positions, or nothing where it is the same) }, or null for one with no route.
    figures(leg) {
      if (!leg.route) {
        return null
      }

      return {
        way: `${leg.route.jumps} ${leg.route.jumps === 1 ? 'jump' : 'jumps'} · ${this.distanceRange(leg.kmLow, leg.route.km)}`,
        time: leg.time && leg.time.total ? this.span(leg.time.total.hi) : this.timeText(leg.route.km),
        held: Number.isFinite(leg.staticKm) ? `${this.heldTime(leg.staticTime, leg.staticKm)} on the saved positions` : '',
      }
    },

    legTitle(index) {
      const leg = this.plan.legs[index]

      return leg ? `${leg.from.name} → ${leg.to.name}${leg.closing ? ', back to the start' : ''}` : ''
    },

    legFigures(index) {
      const leg = this.plan.legs[index]

      return leg ? this.figures(leg) : null
    },

    systemNameOf(systemId) {
      return (this.systemById[systemId] || {}).Name || `System #${systemId}`
    },

    // A jump point by the system it leads to, as the game names them; the leg's ends by their names. `end` is which end of a flight inside a system the point is: the route's searches are shared between legs that start in the same place, so a point is told by the end it is, not by being the leg's own start.
    pointName(point, leg, end) {
      if (point.WarpPointID) {
        const partner = point.Explored && this.jumpPointById[point.WPLink]

        return partner ? `Jump point to ${this.systemNameOf(partner.SystemID)}` : 'Jump point'
      }

      if (end === 'from') {
        return leg.from.kind === 'system' ? (leg.start.Xcor === 0 && leg.start.Ycor === 0 ? 'System centre' : 'Where the route arrived') : leg.from.name
      }

      return leg.to.name
    },

    // A name split before its last word, so an icon after it wraps with that word.
    lastWord(text) {
      const at = text.lastIndexOf(' ') + 1

      return [text.slice(0, at), text.slice(at)]
    },

    // What keeps a leg from its start to its end out of reach with these options, when a route without them reaches it.
    legNote(leg) {
      if (leg.unavailable) {
        const stops = [leg.from, leg.to].filter((stop) => stop.unavailable)
        const names = joinLabels(stops.map((stop) => `stop ${stop.stopIndex + 1}`))
        const verb = stops.length > 1 ? 'are' : 'is'

        return stops.some((stop) => stop.reading) ? `${names} ${verb} being read` : `${names} ${verb} not available`
      }

      if (isUnlearnt(leg.gap)) return ''

      const { to, start } = leg
      const reason = to.SystemID !== start.SystemID && this.avoidReasons[to.SystemID]

      if (reason) {
        return `${this.systemNameOf(to.SystemID)} is avoided: ${reason}`
      }

      const open = searchRoutes(this.jumpPoints, [start], { order: this.planOrder, timing: this.searchClock, lagrangePoints: this.options.useLagrange ? this.lagrangePoints : [] })
      const found = to.kind === 'system' ? open.toSystem(to.SystemID) : open.toPlace(to)
      const blockers = found ? this.blockers(found) : []

      return blockers.length ? `kept out of reach by the options: ${blockers.length > 3 ? `${blockers.slice(0, 3).join(', ')} and ${blockers.length - 3} more` : joinLabels(blockers)}` : leg.gap.inputs.missing.join('; ')
    },

    // What the options would stop on a route found without them: systems they avoid, and jump points they don't transit, in route order.
    blockers(route) {
      const { gatesOnly, civilian } = this.options
      const found = []

      routeLegs(route).forEach((leg) => {
        if (leg.kind !== 'jump') {
          return
        }

        if (gatesOnly && !(leg.from.JumpGateStrength > 0)) {
          found.push(`the ${Number.isFinite(leg.from.JumpGateStrength) ? 'unstabilised' : 'unrecorded'} jump point in ${this.systemNameOf(leg.from.SystemID)}`)
        } else if (civilian && !this.transit.canTransit(leg.from)) {
          found.push(`the ${leg.from.MilitaryRestricted === null || leg.from.MilitaryRestricted === undefined ? 'unrecorded' : 'military restricted'} jump point in ${this.systemNameOf(leg.from.SystemID)}`)
        }

        const reason = this.avoidReasons[leg.to.SystemID]

        if (reason) {
          found.push(`${this.systemNameOf(leg.to.SystemID)} (${reason})`)
        }
      })

      return [...new Set(found)]
    },
  },
  asyncComputed: {
    // The known systems with what the avoid options look at: the danger rating against the protection value of the race's own ships there (the game counts every fleet present, which fog of war hides), and the controlling race with the race's trade treaty, if any.
    systems: {
      get: tracked('systems', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadAvoidSystems(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    jumpPoints: {
      get: tracked('jumpPoints', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadJumpPoints(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    colonies: {
      get: tracked('colonies', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemID, FCT_Population.Capital, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID where FCT_Population.GameID = ${this.GameID} and FCT_Population.RaceID = ${this.RaceID} order by FCT_Population.Capital desc, FCT_Population.Population desc, FCT_Population.PopName`).then(([items]) => items)
      }),
      default: [],
    },
    // The race's own fleets with ships in known systems, with their movement settings and `CanTransit`, whether the fleet's jump drives carry its ships through a jump point that is not stabilised (`fleetCanTransit`, which reads every ship of the fleet).
    fleets: {
      get: tracked('fleets', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [[fleets], [ships]] = await Promise.all([
          this.database.query(`select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.ShippingLine, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Fleet.Speed, FCT_Fleet.AvoidDanger, FCT_Fleet.AvoidAlienSystems, count(FCT_Ship.ShipID) as Ships from FCT_Fleet inner join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = ${this.RaceID} and FCT_RaceSysSurvey.GameID = ${this.GameID} where FCT_Fleet.GameID = ${this.GameID} and FCT_Fleet.RaceID = ${this.RaceID} group by FCT_Fleet.FleetID order by FCT_Fleet.FleetName`),
          this.database.query(`select FCT_Ship.FleetID, FCT_Ship.MothershipID, FCT_ShipClass.Size, FCT_ShipClass.MilitaryEngines, ${JUMP_DRIVE_COLUMNS} from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_Ship.GameID = ${this.GameID} and FCT_Ship.RaceID = ${this.RaceID}`),
        ])
        const shipsByFleet = groupBy(ships, 'FleetID')

        return Object.freeze(fleets.map((fleet) => ({ ...fleet, CanTransit: fleetCanTransit(shipsByFleet[fleet.FleetID] || []) })))
      }),
      default: [],
    },
    classes: {
      get: tracked('classes', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_ShipClass.ShipClassID, FCT_ShipClass.ClassName, FCT_ShipClass.MaxSpeed, FCT_ShipClass.JumpRating, count(FCT_Ship.ShipID) as Ships from FCT_ShipClass inner join FCT_Ship on FCT_Ship.ShipClassID = FCT_ShipClass.ShipClassID and FCT_Ship.GameID = ${this.GameID} and FCT_Ship.RaceID = ${this.RaceID} where FCT_ShipClass.GameID = ${this.GameID} and FCT_ShipClass.RaceID = ${this.RaceID} and FCT_ShipClass.MaxSpeed > 1 group by FCT_ShipClass.ShipClassID`).then(([items]) => items)
      }),
      default: [],
    },
    // Stable Lagrange points in the known systems, with the planet each sits by. They belong to no race.
    lagrangePoints: {
      get: tracked('lagrangePoints', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadNamedLagrangePoints(this.database, this)
      }),
      default: [],
    },
    // The waypoints, wrecks, life pods, contacts and aether gates of the known systems.
    smallPlaces: {
      get: tracked('smallPlaces', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadSmallPlaces(this.database, this.context, this.count)
      }),
      default: [],
    },
    // How many bodies of each kind and survey locations the known systems hold.
    placeCounts: {
      get: tracked('placeCounts', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await countLargePlaces(this.database, this.context)
      }),
      default: {},
    },
    // The nebula density of the surveyed systems that have dust (`loadSystemDust`): it caps the speed a fleet flies at there.
    systemDust: {
      get: tracked('systemDust', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadSystemDust(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: {},
    },
    // The ships of the route's fleet, whole (`loadFleetShips`): the crew whose jump shock the route is timed with. Optional, so the page renders without it and the notes say while it is in flight or failed.
    routeFleetShips: {
      get: tracked('routeFleetShips', async function () {
        const fleet = this.routeFleetRow

        if (!this.database || !this.GameID || !this.RaceID || !fleet) {
          return []
        }

        return await loadFleetShips(this.database, { GameID: this.GameID, RaceID: this.RaceID, fleetWhere: `FCT_Fleet.FleetID = ${Number(fleet.FleetID)}` })
      }),
      default: [],
    },
    // The colonies and the stationary tanker fleets that can refuel the route's fleet, with the race's refuelling rates (`loadFuelSites`): read only with a fleet as the route's fleet, and optional, so the page renders without it and the fuel panel says while it is in flight or failed.
    fuelSites: {
      get: tracked('fuelSites', async function () {
        if (!this.database || !this.GameID || !this.RaceID || !this.routeFleetRow) {
          return null
        }

        return await loadFuelSites(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.routes-page {
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px 16px;
  }

  .tool {
    min-width: 0;
  }

  .tool__label {
    height: calc(18px * var(--ae-font-scale));
    line-height: calc(18px * var(--ae-font-scale));
  }

  .tool--actions {
    align-self: flex-end;
  }

  .tool--speed {
    flex: 0 0 180px;
  }

  .tool--class-speed {
    flex: 0 1 280px;
  }

  .toolbar .v-btn-toggle .v-btn,
  .tool--actions .v-btn {
    height: 40px !important;
  }

  .search-field {
    min-width: 200px;
    max-width: 260px;
  }

  .panel {
    margin-top: 8px;
  }

  > .panel {
    margin-top: 20px;
  }

  .line {
    display: inline-block;
    width: 18px;
    height: 4px;
    border-radius: 2px;
    margin-right: 6px;
  }

  // A long jump point name wraps beside its arrow.
  .leg-next {
    display: flex;
    align-items: baseline;
    gap: 4px;
  }

  .leg-next > .v-icon {
    flex: none;
  }

  .clickable-rows tbody tr {
    cursor: pointer;
  }

  td {
    font-variant-numeric: tabular-nums;
  }
}
</style>
