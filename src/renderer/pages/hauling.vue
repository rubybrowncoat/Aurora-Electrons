<template>
  <div>
    <v-container fluid class="hauling-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready" @retry="retryFailedInputs" />

      <template v-if="ready">
        <stat-tiles :tiles="tiles" />

        <v-card is="page-section" section="hauling.plan" class="panel" data-summary="Plan hauls to cover colony mineral shortages and compare the freighters that could carry them." elevation="1" data-hauling-plan>
          <div class="panel-head">
            <span>Hauling plan<provenance-mark rule="hauling.planTonnes" label /></span>
            <span v-guide-anchor="'hauling.plan.controls'" class="d-flex align-center flex-wrap plan-tools">
              <avoid-options :options="avoidOptionList" :settings="avoidSettings" :count="avoidCount" @change="setAvoid" />
              <v-switch v-model="planReserves" label="Fill reserves" dense hide-details class="mt-0" data-hauling-fill-reserves />
            </span>
          </div>
          <section-guide topic="hauling.plan" />
          <div v-if="avoidNote" class="panel-body py-2 caption" :class="avoidNote.tone" data-avoid-note>{{ avoidNote.text }}<v-btn v-if="avoidState.failed" x-small text class="ml-2" @click="retryAvoid">Retry</v-btn></div>
          <route-positions v-if="planPositions.records.length" :positions="planPositions" :state="positionState" :collapsed.sync="positionsCollapsed" class="panel-body py-2" @retry="retryPosition" />
          <v-data-table v-keyboard-rows v-guide-anchor="'hauling.plan.table'" :headers="planHeaders" :items="planRows" item-key="key" :expanded.sync="planExpanded" show-expand single-expand :sort-by.sync="planTable.sortBy" :sort-desc.sync="planTable.sortDesc" :items-per-page.sync="planTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: routePageSizes }" :no-data-text="planEmptyText" @click:row="(item, { expand, isExpanded }) => expand(!isExpanded)">
            <template #[`item.toName`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium">{{ item.from.PopName }} → {{ item.to.PopName }}<page-link :to="item.transportLink" :name="item.linkName" class="ml-1" /><page-link :to="item.routesLink" :name="item.linkName" /></div>
                <div class="caption text--secondary">{{ item.reasonText }}</div>
                <div v-if="mineralDeliveries[item.to.PopulationID]" class="caption text--secondary">The routes already bring {{ tons(mineralDeliveries[item.to.PopulationID]) }} of minerals here a year</div>
              </div>
            </template>
            <template #[`item.mineralsText`]="{ item }">
              <div class="caption route-cell">{{ item.mineralsText }}</div>
            </template>
            <template #[`item.tonnes`]="{ item }">
              <span class="text-no-wrap">{{ tons(item.tonnes) }}</span>
            </template>
            <template #[`item.km`]="{ item }">
              <div class="text-no-wrap">{{ item.km ? gkm(item.km) : 'In system' }}<provenance-mark v-if="item.pathResult" :result="item.pathResult" /></div>
              <div class="caption text--secondary text-no-wrap">{{ item.jumps }} {{ item.jumps === 1 ? 'jump' : 'jumps' }}<provenance-mark :result="item.jumpsResult" /></div>
              <div v-if="item.detourRuns.length" class="caption route-cell" data-detour><ui-prose :text="item.detourRuns" /></div>
              <help-tooltip v-if="item.ungated" :prose="ungatedTitle" dedicated><template #activator="{ on, attrs }"><div class="caption warning--text text-no-wrap" v-bind="attrs" v-on="on">{{ item.ungated }} not stabilised</div></template></help-tooltip>
            </template>
            <template #[`item.bestSort`]="{ item }">
              <template v-if="item.best">
                <div class="text-no-wrap">{{ shipClassLabel(item.best.shipClass.ClassName, item.best.shipClass.ShipClassID) }}</div>
                <div class="caption text--secondary text-no-wrap">{{ count(item.best.holds) }} {{ item.best.holds === 1 ? 'hold' : 'holds' }}, {{ fixed(item.best.oneShipDays, 1) }} d for one ship<provenance-mark v-if="item.best.oneShipResult" :result="item.best.oneShipResult" /></div>
              </template>
              <span v-else class="text--secondary">{{ freighters.length ? 'No class can' : 'No freighters' }}</span>
            </template>
            <template #expanded-item="{ headers, item }">
              <td :colspan="headers.length" class="py-3">
                <div class="caption text--secondary mb-1">Freighter classes on this haul</div>
                <v-simple-table dense class="legs-table">
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th class="text-right">Holds<help-marker subject="Holds" prose="A tonne of mineral takes two tonnes of a ship's cargo capacity, so a hold carries half the class's cargo in minerals." /></th>
                      <th class="text-right">Round trip<provenance-mark rule="hauling.haulDays" /></th>
                      <th class="text-right">Saved positions<help-marker subject="Saved positions" prose="The round trip timed with every body where the save has it. The [[ui:Round trip]] column times it with each body moved on to where it is when the freighter arrives." /></th>
                      <th class="text-right">One ship</th>
                      <th class="text-right">All its ships</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="estimate in item.estimates" :key="estimate.shipClass.ShipClassID">
                      <td class="caption">{{ shipClassLabel(estimate.shipClass.ClassName, estimate.shipClass.ShipClassID) }}</td>
                      <td class="caption text-right">{{ count(estimate.holds) }}</td>
                      <td class="caption text-right text-no-wrap">{{ estimate.timed ? `${fixed(estimate.tripDays, 1)} d` : '—' }}<provenance-mark v-if="estimate.result" :result="estimate.result" /></td>
                      <td class="caption text-right">
                        <div v-if="estimate.heldDays !== null" class="text-no-wrap">{{ fixed(estimate.heldDays, 1) }} d</div>
                        <div v-if="estimate.propagationText" class="text--secondary propagation-note" data-propagation>{{ estimate.propagationText }}</div>
                        <span v-else-if="estimate.heldDays === null" class="text--secondary">—</span>
                      </td>
                      <td class="caption text-right text-no-wrap">{{ estimate.timed ? `${fixed(estimate.oneShipDays, 1)} d` : '—' }}<provenance-mark v-if="estimate.oneShipResult" :result="estimate.oneShipResult" /></td>
                      <td class="caption text-right text-no-wrap">{{ estimate.timed ? `${fixed(estimate.classDays, 1)} d with ${count(estimate.shipClass.Ships)}` : '—' }}<provenance-mark v-if="estimate.classResult" :result="estimate.classResult" /></td>
                      <td class="caption warning--text">{{ estimate.note }}</td>
                    </tr>
                  </tbody>
                </v-simple-table>
                <div v-if="item.minerals.length > 1" class="caption text--secondary mt-2">{{ item.mineralDetail }}</div>
              </td>
            </template>
          </v-data-table>
          <div v-if="unmetRows.length" class="panel-body pt-0">
            <div class="caption warning--text">No colony on a charted route has stock to spare for:</div>
            <div v-for="row in unmetRows" :key="row.key" class="caption">{{ row.name }}: {{ row.text }}<div v-for="cut in row.cuts" :key="cut.key" class="text--secondary" data-cut-off><ui-prose :text="cut.runs" /></div></div>
          </div>
          <resource-reserves :key="`${GameID}-${RaceID}`" embedded kind="minerals" :colonies="colonies" :plan="plan" :timed="plannedDays" />
          <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice data-propagation-basis>A stop where it is not known whether a ship can load gets no time. Moving-body arrivals fall back to saved positions when a target lacks a survey, fails the orbit check, or matches or outpaces the freighter.</div>
        </v-card>

        <v-card is="page-section" section="hauling.repeating-routes" class="panel" data-summary="Compare repeating fleets by their stops, cycle time, yearly moves and fuel use." elevation="1" data-hauling-routes>
          <div class="panel-head">
            <span>Repeating routes<provenance-mark rule="hauling.cycleTime" label /></span>
            <v-chip x-small label color="warning" data-wip-chip>WIP</v-chip>
          </div>
          <section-guide topic="hauling.routes" />
          <wip-notice title="The repeating routes section" panel />
          <div v-if="handlingSupportNote" class="panel-body py-2 caption" :class="handlingSupportNote.tone" data-handling-note>{{ handlingSupportNote.text }}<v-btn v-if="handlingSupportState.failed" x-small text class="ml-2" @click="retryHandlingSupport">Retry</v-btn></div>
          <route-positions v-if="fleetPositions.records.length" :positions="fleetPositions" :state="positionState" :collapsed.sync="positionsCollapsed" class="panel-body py-2" @retry="retryPosition" />
          <v-data-table v-keyboard-rows v-guide-anchor="'hauling.routes.table'" data-hauling-fleets :headers="routeHeaders" :items="routeRows" item-key="FleetID" :expanded.sync="expanded" show-expand single-expand :sort-by.sync="routesTable.sortBy" :sort-desc.sync="routesTable.sortDesc" :items-per-page.sync="routesTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: routePageSizes }" @click:row="(item, { expand, isExpanded }) => expand(!isExpanded)">
            <template #[`item.FleetName`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium" data-fleet-name :data-fleet-name-id="item.FleetID">{{ item.FleetName }}<page-link :to="item.routesLink" :name="item.routesName" class="ml-1" /></div>
                <div class="caption text--secondary">{{ item.Ships }} {{ item.Ships === 1 ? 'ship' : 'ships' }}<provenance-mark rule="transport.fleetSpeed" /> at {{ item.speedText }}<provenance-mark v-if="item.profile.status === 'ok'" rule="transport.fleetSpeed" /><template v-if="item.savedText"> {{ item.savedText }}<provenance-mark rule="transport.fleetSpeed" /></template></div>
                <div v-if="item.jumpShock.marked" class="caption warning--text" data-jump-shock><help-tooltip :prose="jumpShockTitle" dedicated><template #activator="{ on, attrs }"><span class="jump-shock-mark" data-jump-shock-mark :aria-label="`Under jump shock: ${jumpShockMark}`" v-bind="attrs" v-on="on">{{ jumpShockMark }}</span></template></help-tooltip> {{ item.jumpShockText }}</div>
                <div v-if="item.jumpShock.unknown.length" class="caption text--secondary" data-jump-shock-unknown>Jump shock not in the save for {{ item.jumpShockUnknownText }}.</div>
              </div>
            </template>
            <template #[`item.route`]="{ item }">
              <div class="caption route-cell" data-route-stops>{{ stopsByFleet[item.FleetID] || 'No stops, only moves' }}</div>
            </template>
            <template #[`item.kmSort`]="{ item }">
              <span v-if="item.route.km !== null" class="text-no-wrap" data-haul="round-trip">{{ gkm(item.route.km) }}<provenance-mark v-if="item.distanceResult" :result="item.distanceResult" /></span>
              <help-tooltip v-else :text="item.route.problem" :disabled="!item.route.problem" dedicated><template #activator="{ on, attrs }"><span class="warning--text" v-bind="attrs" v-on="on">Can't trace<provenance-mark v-if="item.distanceResult" :result="item.distanceResult" /></span></template></help-tooltip>
            </template>
            <template #[`item.cycleSort`]="{ item }">
              <template v-if="item.year">
                <help-tooltip :text="`${fixed(item.year.movingDays, 1)} days moving, ${fixed(item.handlingHours, 1)} hours loading and unloading${item.delayHours > 0 ? `, ${fixed(item.delayHours, 1)} hours of order delays` : ''}${item.waitText ? `, ${item.waitText} waiting for the jump shock` : ''}`" dedicated><template #activator="{ on, attrs }"><span class="text-no-wrap" data-haul="cycle" v-bind="attrs" v-on="on">{{ fixed(item.year.cycleDays, 1) }} d</span></template></help-tooltip><span v-if="item.year.cycleLowDays !== item.year.cycleDays" class="caption text--secondary ml-1 text-no-wrap">(from <span data-haul="cycle-low">{{ fixed(item.year.cycleLowDays, 1) }} d</span>)</span><provenance-mark :result="item.results.cycle" />
              </template>
              <template v-else>
                <span class="text--secondary">—</span><provenance-mark v-if="item.results" :result="item.results.cycle" />
              </template>
              <div v-if="item.blocked.length" class="caption warning--text">Can't load: {{ item.blockedText }}. Left out of the totals.</div>
              <div v-if="item.unknown.length" class="caption warning--text">Not known whether the ships can load: {{ item.unknownText }}. Left out of the totals.</div>
              <div v-if="item.profileText && item.route.km !== null" class="caption warning--text" data-fleet-profile-reason>{{ item.profileText }}. Left out of the totals.</div>
              <div v-if="item.propagationText" class="caption text--secondary route-cell" data-propagation>{{ item.propagationText }}</div>
            </template>
            <template #[`item.tripsSort`]="{ item }">
              <template v-if="item.year">
                <span class="text-no-wrap"><span data-haul="trips">{{ fixed(item.year.trips, 1) }}</span><provenance-mark :result="item.results.cycle" /></span>
              </template>
              <template v-else>
                <span class="text--secondary">—</span><provenance-mark v-if="item.results" :result="item.results.cycle" />
              </template>
            </template>
            <template #[`item.movedSort`]="{ item }">
              <template v-if="item.year">
                <span v-if="item.freightText" class="text-no-wrap"><span data-haul="moved">{{ item.freightText }}</span><provenance-mark :result="item.results.freight" /></span>
                <span v-if="item.freightText && item.colonistsText">, </span>
                <span v-if="item.colonistsText" class="text-no-wrap">{{ item.colonistsText }}<provenance-mark :result="item.results.colonists" /></span>
                <div v-if="item.componentsText" class="caption" data-haul="components">{{ item.componentsText }}</div>
                <span v-if="!item.freightText && !item.colonistsText && !item.componentsText" class="text--secondary">No cargo delivered</span>
              </template>
              <template v-else>
                <span class="text--secondary">—</span><provenance-mark v-if="item.results" :result="item.results.freight" />
              </template>
            </template>
            <template #[`item.fuelSort`]="{ item }">
              <template v-if="item.year">
                <span class="text-no-wrap">{{ litres(item.year.fuel) }}<provenance-mark :result="item.results.fuel" /></span>
              </template>
              <template v-else>
                <span class="text--secondary">—</span><provenance-mark v-if="item.results" :result="item.results.fuel" />
              </template>
            </template>
            <template #expanded-item="{ headers, item }">
              <td :colspan="headers.length" class="py-3">
                <div v-if="item.route.legs.length">
                  <div class="caption text--secondary mb-1">One cycle, {{ item.route.legs.length }} legs</div>
                  <v-simple-table dense class="legs-table">
                    <tbody>
                      <tr v-for="(leg, index) in item.route.legs" :key="index">
                        <td class="caption">{{ leg.from }}</td>
                        <td class="caption text--secondary">→</td>
                        <td class="caption">{{ leg.to }}</td>
                        <td class="caption text-right text-no-wrap">{{ gkm(leg.km) }}<provenance-mark v-if="item.legResults[index].status !== 'confirmed'" :result="item.legResults[index]" /></td>
                      </tr>
                    </tbody>
                  </v-simple-table>
                </div>
                <div v-else class="caption warning--text">{{ item.route.problem }}</div>
                <div v-if="item.year" class="caption text--secondary mt-2" data-cycle-parts>Each cycle: <span data-part="moving">{{ fixed(item.year.movingDays, 2) }}</span> days moving{{ item.waitText || item.delayHours > 0 ? ',' : ' and' }} <span data-part="handling">{{ fixed(item.handlingHours, 1) }}</span> hours loading and unloading<template v-if="item.delayHours > 0">{{ item.waitText ? ',' : ' and' }} <span data-part="delay">{{ fixed(item.delayHours, 1) }}</span> hours of order delays</template><template v-if="item.waitText"> and <span data-part="wait">{{ item.waitText }}</span> waiting for the jump shock<provenance-mark v-if="item.results.wait" :result="item.results.wait" /></template>.<span v-if="item.limiting"> The slowest stop is {{ item.limiting.place }}, set by {{ item.limiting.ship.ShipName }} at a loading strength of {{ fixed(item.limiting.strength, 1) }}.</span></div>
                <handling-breakdown v-if="item.cargo.settled" :rows="item.handlingRows" class="mt-2" />
                <div v-else class="caption text--secondary mt-2" data-cargo-unsettled>{{ item.cargo.unmodelled || cargoUnsettled }}</div>
                <fleet-profile :participants="item.participantRows" :speeds="item.speeds" :reasons="[]" :conditions="item.profileNotes" class="mt-2" />
                <div v-if="item.cargo.holdShare > 0 && item.cargo.holdShare < 1" class="caption text--secondary mt-2" data-hold-share>The amounts set on its mineral orders fill {{ count(item.cargo.holdShare * 100) }}% of the hold (a tonne of mineral takes two tonnes of cargo space): {{ item.tripText }} a trip.</div>
                <fleet-order-decision :key="`${GameID}-${RaceID}-${item.FleetID}`" :database="database" :game-id="GameID" :race-id="RaceID" :fleet-id="item.FleetID" :queue-length="(ordersByFleet[item.FleetID] || []).length" :profile="item.profile" :route-link="item.routesLink" />
              </td>
            </template>
          </v-data-table>
          <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice data-fleet-basis>Routes with unknown loading status, zero active holds, or missing ship crew are left out of the totals, with the reason shown. Overhauls and refuelling are not counted. A cycle with a minimum-distance order keeps its destinations at their saved positions, and the legs listed under a route are the saved ones.</div>
        </v-card>

        <route-groups :audit="routeAudit" :state="routeQueuesState" :separator="separator" :finder-link="groupFinder" :fleet-link="fleetPlace" @retry="retryRouteQueues" />

        <standing-fleets :read="standingFleets" :state="standingFleetsState" :separator="separator" :fleet-link="fleetPlace" @retry="retryStandingFleets" />

        <route-desires :state="desireState" :read="desireRead" :covers="routeAudit ? routeAudit.desires : []" :repository="desireRepository" :repository-error="desireRepositoryError" :scope="desireScope" :context="desireContext" :choices="desireChoices" :separator="separator" @retry="retryDesires" @changed="desiresChanged" />

        <v-row>
          <v-col cols="12" xl="6">
            <v-card is="page-section" section="hauling.deliveries" class="panel" data-summary="Compare yearly cargo deliveries to each colony from repeating routes." elevation="1">
              <div class="panel-head"><span>Deliveries by destination<provenance-mark rule="hauling.deliveries" label /></span></div>
              <section-guide topic="hauling.deliveries" />
              <v-data-table :headers="deliveryHeaders" :items="deliveryRows" item-key="key" :sort-by.sync="deliveriesTable.sortBy" :sort-desc.sync="deliveriesTable.sortDesc" :items-per-page.sync="deliveriesTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: summaryPageSizes }" dense>
                <template #[`item.destination`]="{ item }">
                  <span>{{ item.destination }}</span><page-link :to="colonyLink(item.PopulationID)" :name="item.destination" class="ml-1" />
                </template>
                <template #[`item.amount`]="{ item }">{{ item.kind === 'colonists' ? `${count(item.amount)} people` : tons(item.amount) }}<provenance-mark :result="item.result" /></template>
              </v-data-table>
            </v-card>
          </v-col>
          <v-col cols="12" xl="6">
            <v-card is="page-section" section="hauling.freighter-classes" class="panel" data-summary="Compare freighter classes by capacity, speed, yearly distance and fuel use." elevation="1">
              <div class="panel-head"><span>Freighter classes<provenance-mark rule="hauling.classYear" label /></span></div>
              <section-guide topic="hauling.classes" />
              <v-data-table :headers="classHeaders" :items="classRows" item-key="ShipClassID" :sort-by.sync="classesTable.sortBy" :sort-desc.sync="classesTable.sortDesc" :items-per-page.sync="classesTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: summaryPageSizes }" dense>
                <template #[`item.ClassName`]="{ item }">
                  <span class="font-weight-medium">{{ shipClassLabel(item.ClassName, item.ShipClassID) }}</span>
                </template>
                <template #[`item.CargoCapacity`]="{ item }">{{ tons(item.CargoCapacity) }}</template>
                <template #[`item.ColonistCapacity`]="{ item }">{{ count(item.ColonistCapacity) }}</template>
                <template #[`item.MaxSpeed`]="{ item }">{{ count(item.MaxSpeed) }}</template>
                <template #[`item.gkm`]="{ item }">{{ count(item.gkm) }}</template>
                <template #[`item.fuel`]="{ item }">{{ litres(item.fuel) }}</template>
              </v-data-table>
            </v-card>
          </v-col>
        </v-row>
      </template>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import classLabels from '../mixins/ship-class-label'

import FleetProfile from '../components/page/FleetProfile.vue'
import FleetOrderDecision from '../components/fleets/FleetOrderDecision.vue'
import HandlingBreakdown from '../components/page/HandlingBreakdown.vue'
import SectionGuide from '../components/guide/SectionGuide.vue'
import HelpMarker from '../components/help/HelpMarker.vue'
import HelpTooltip from '../components/help/HelpTooltip.vue'
import UiProse from '../components/help/UiProse.vue'
import AvoidOptions from '../components/page/AvoidOptions.vue'
import LoadState from '../components/page/LoadState.vue'
import PageLink from '../components/page/PageLink.vue'
import ProvenanceMark from '../components/page/ProvenanceMark.vue'
import WipNotice from '../components/page/WipNotice.vue'
import RoutePositions from '../components/page/RoutePositions.vue'
import ResourceReserves from '../components/logistics/ResourceReserves.vue'
import RouteDesires from '../components/hauling/RouteDesires.vue'
import RouteGroups from '../components/hauling/RouteGroups.vue'
import StandingFleets from '../components/hauling/StandingFleets.vue'
import StatTiles from '../components/page/StatTiles.vue'
import PageSection from '../components/page/PageSection.vue'
import avoidRoutes from '../mixins/avoid-routes'
import guideTopics from '../mixins/guide-topics'
import handlingSupport from '../mixins/handling-support'
import loadState from '../mixins/load-state'
import persistedView, { tableView } from '../mixins/persisted-view'
import routePosition, { POSITION_INPUTS, POSITION_LABELS } from '../mixins/route-position'
import routeDesires, { DESIRE_INPUTS, DESIRE_LABELS } from '../mixins/route-desires'
import { STOCK_COLUMNS, colonyMinerals, loadPacketsInFlight, loadQueueNeeds, stockExporting } from '../utilities/colony-minerals'
import { linkTo, place } from '../utilities/deep-links'
import { HAULING_TOPICS } from '../utilities/guide/hauling'
import { HAUL_REASONS, haulByClass, planHauls } from '../utilities/haul-plan'
import { CARGO_POINTS, CARGO_UNSETTLED, classYear, cycleCargo, cycleHandling, cycleWalk, orderClock, propagatedRoute, routeResults, routeYear, walkRoute } from '../utilities/hauling'
import { fleetProfile, hauledFleet, loadFleetShips, participantRows } from '../utilities/fleet-profile'
import { JUMP_SHOCK_MARK, fleetJumpShock } from '../utilities/jump-shock'
import { loadJumpPoints, pathKey, reverseSteps, routeLegs, routeResults as routeFigures, searchRoutes } from '../utilities/jump-graph'
import { loadHandlingSupport } from '../utilities/handling-support'
import { timeHauls } from '../utilities/msp-supply'
import { avoidFields, cutOffRuns, detourRuns, loadAvoidSystems, pathResult, unreadResult } from '../utilities/safe-routes'
import { ofRule, unavailable } from '../utilities/provenance'
import { allLoaded, tracked } from '../utilities/load-tracking'
import { derive } from '../utilities/query-cache'
import { rangeFigure, rangeText, roundToDecimal, separatedNumber } from '../utilities/math'
import { capacitySum, capacityTerms } from '../utilities/mining-data'
import { orderPlaceKey } from '../utilities/places'
import { distanceResult, simulateCycles, yearWords } from '../utilities/route-plan'
import { cachedPropagation } from '../utilities/orbit-propagation'
import { ADAPTERS, CONDITIONS, ORBIT_FAMILIES, colonyPlaceEndpoint, figureOf, orderEndpoint, orderExitEndpoint, routePositions, summarisePositions, withPositions, withSavedComparison } from '../utilities/route-position'
import { fleetTimingOf, loadSystemDust, rangeWalk, timingKey } from '../utilities/route-time'
import { auditOf, colonyChoices, desiresOf } from '../utilities/route-audit'
import { loadStandingFleets } from '../utilities/civilian-contract'
import { loadOrderBodies, orderBodyName } from '../utilities/order-bodies'
import { loadRouteQueues } from '../utilities/route-queues'
import { cycleStopsOf } from '../utilities/route-signatures'
import { CLASS_SHUTTLE_STRENGTH_COLUMNS, SHUTTLE_SERVICE_COLUMNS, bareEndpoint, colonyEndpoint, handlingRows, shuttleServiceJoin, judgedBy, tripResult } from '../utilities/transport'

const INPUT_LABELS = {
  classes: 'the freighter classes',
  fleets: 'the repeating fleets',
  fleetShips: 'their ships',
  orders: 'their orders',
  colonies: 'the colonies',
  needs: 'what their build queues need',
  packets: 'the mass-driver packets in flight',
  jumpPoints: 'the jump points',
  shuttleTechnology: 'the shuttle technology',
  systemDust: 'the nebula density of the systems',
  handlingSupport: 'the officers\' Logistics bonuses',
  avoidSystems: 'the danger and control of the systems',
  ...POSITION_LABELS,
  routeQueues: 'the saved queues',
  standingFleets: 'the standing orders',
  orderBodies: 'the bodies of the colonies the orders name',
  ...DESIRE_LABELS,
}
// The reads that feed one optional feature alone: the page never waits for them, and each has its own note when it is not in (the officers' Logistics bonuses, the danger and control the avoid settings read).
const OPTIONAL_INPUTS = ['handlingSupport', 'avoidSystems', 'routeQueues', 'standingFleets', 'orderBodies', ...DESIRE_INPUTS, ...POSITION_INPUTS]
const CORE_INPUTS = Object.keys(INPUT_LABELS).filter((key) => !OPTIONAL_INPUTS.includes(key))
// DIM_MoveAction: "Move to Location".
const MOVE_TO_LOCATION = 2
const ROUTE_PAGE_SIZES = [15, 30, -1]
const SUMMARY_PAGE_SIZES = [10, 25, -1]

// A colony's place as a route search takes it.
const colonyPlace = (colony) => ({ SystemID: colony.SystemID, Xcor: colony.Xcor, Ycor: colony.Ycor })

// The tables an order's destination sits in, each joined only for its own DestinationType (body, survey location, waypoint, contact, life pod, wreck, fleet, aether gate), so at most one of them gives the point. Jump points and Lagrange points come first in `orderPoint`: they are the only ones whose far side can differ from where the fleet went. The aether gates come last.
const DESTINATIONS = ['FCT_SystemBody', 'VIR_Survey', 'VIR_Waypoint', 'VIR_Contact', 'VIR_Lifepod', 'VIR_Wreck', 'VIR_Destination', 'VIR_AetherGate']
const orderPoint = (crossings, column) => `coalesce(${[...crossings, ...DESTINATIONS].map((table) => `${table}.${column}`).join(', ')})`

// Whether a figure is one the save gave: a number that is not NaN or infinite. Unknown is not zero, so an absent figure reads as a dash and a real 0 as 0.
const known = (value) => typeof value === 'number' && Number.isFinite(value)

const compact = (value) => {
  const size = Math.abs(value)

  if (size >= 1e9) {
    return `${roundToDecimal(value / 1e9, 2)} bn`
  } else if (size >= 1e6) {
    return `${roundToDecimal(value / 1e6, 2)} M`
  } else if (size >= 1e3) {
    return `${roundToDecimal(value / 1e3, 1)} k`
  }

  return `${roundToDecimal(value, 0)}`
}

// The place an order names: its description without the action ("Acrab: Load All Minerals" -> "Acrab").
const placeOf = (order) => {
  const description = order.Description || ''
  const at = order.ActionName ? description.lastIndexOf(`: ${order.ActionName}`) : -1

  return at > 0 ? description.slice(0, at) : description || order.ActionName
}

// The places a cycle visits, in order: where each order goes, leaving out transits (they only cross a jump point or Lagrange point), unnamed places and repeats, and the last when it is the first again (`cycleStopsOf`).
const cycleStops = (orders, raceId) => cycleStopsOf(orders.filter((order) => !order.Jumps).map((order) => orderPlaceKey(order, raceId)))

// The read-only inputs of a repeating cycle need stable identities across visits. Track each page's request separately, including cache hits and failures.
const cycleInput = (key, read) => tracked(key, function () {
  return derive(this.database, `hauling.${key}`, [this.GameID, this.RaceID], () => read.call(this).then(Object.freeze))
})

export default {
  name: 'HaulingPage',
  components: { AvoidOptions, FleetOrderDecision, FleetProfile, HandlingBreakdown, HelpMarker, HelpTooltip, LoadState, PageLink, PageSection, ProvenanceMark, ResourceReserves, RouteDesires, RouteGroups, RoutePositions, SectionGuide, StandingFleets, StatTiles, UiProse, WipNotice },
  mixins: [
    classLabels,
    avoidRoutes,
    guideTopics,
    handlingSupport,
    routeDesires,
    routePosition,
    loadState(INPUT_LABELS),
    persistedView({
      planReserves: { key: 'haulingPlanReserves', default: false },
      positionsCollapsed: { key: 'haulingPositionsCollapsed', default: true, valid: (value) => typeof value === 'boolean' },
      ...avoidFields('hauling'),
      planTable: tableView('haulingPlanTable', { sortBy: ['tonnes'], sortDesc: [true], itemsPerPage: 15, itemsPerPageOptions: ROUTE_PAGE_SIZES }),
      routesTable: tableView('haulingRoutesTable', { sortBy: ['movedSort'], sortDesc: [true], itemsPerPage: 15, itemsPerPageOptions: ROUTE_PAGE_SIZES }),
      deliveriesTable: tableView('haulingDeliveriesTable', { itemsPerPage: 10, itemsPerPageOptions: SUMMARY_PAGE_SIZES }),
      classesTable: tableView('haulingClassesTable', { itemsPerPage: 10, itemsPerPageOptions: SUMMARY_PAGE_SIZES }),
    }),
  ],
  data() {
    return {
      guideTopics: HAULING_TOPICS,
      // Adding keys later wakes every computed value that depends on any read's status.
      loadErrors: Object.fromEntries(Object.keys(INPUT_LABELS).map((key) => [key, undefined])),
      cargoUnsettled: CARGO_UNSETTLED,
      expanded: [],
      planExpanded: [],
      ungatedTitle: 'Jump points on the route that are not stabilised on both sides: freighters without a jump drive need a jump-capable ship with them.',
      jumpShockMark: JUMP_SHOCK_MARK,
      jumpShockTitle: 'Marked as the ship list marks it: the ship still carries a jump shock timer. The time shown is what the timer held when the game was saved.',
      routePageSizes: ROUTE_PAGE_SIZES,
      summaryPageSizes: SUMMARY_PAGE_SIZES,
    }
  },
  computed: {
    ...mapGetters(['config', 'database', 'GameID', 'RaceID']),

    // The reads that hold the page back: every one but the officers' bonuses, which have their own note.
    failedInputs() {
      return CORE_INPUTS.filter((key) => this.loadErrors[key])
    },

    inputsLoaded() {
      return allLoaded(this.loadErrors, CORE_INPUTS)
    },

    separator() {
      const selectedSeparator = this.config.get('selectedSeparator', 'Tick')

      return selectedSeparator === 'Tick' ? "'" : selectedSeparator === 'Comma' ? ',' : selectedSeparator === 'Dash' ? '-' : selectedSeparator === 'Space' ? ' ' : ''
    },

    shipsByFleet() {
      const byFleet = {}

      this.fleetShips.forEach((ship) => {
        ;(byFleet[ship.FleetID] = byFleet[ship.FleetID] || []).push(ship)
      })

      return byFleet
    },

    // The state of the saved queues' read for the route coverage panel.
    routeQueuesState() {
      const error = this.loadErrors.routeQueues

      return { loading: error === undefined, failed: error ? INPUT_LABELS.routeQueues : '', error: error || '' }
    },

    // The state of the standing orders' read for their panel.
    standingFleetsState() {
      const error = this.loadErrors.standingFleets

      return { loading: error === undefined, failed: error ? INPUT_LABELS.standingFleets : '', error: error || '' }
    },

    // The route rows by fleet, for the coverage of each route.
    routeRowsByFleet() {
      return Object.fromEntries(this.routeRows.map((row) => [row.FleetID, row]))
    },

    colonyNames() {
      return Object.fromEntries(this.colonies.map((colony) => [place.colony(colony.PopulationID), colony.PopName]))
    },

    // The routes the saved orders make, grouped, with the fleets on each and the player's desired routes set against them (utilities/route-audit.js). The queues count only while their latest read has succeeded (`loadErrors.routeQueues` is null): the plugin keeps the last value while a re-read is pending or has failed, and that value belongs to the save read before.
    routeAudit() {
      return auditOf({ queues: this.loadErrors.routeQueues === null ? this.routeQueues : null, raceId: this.RaceID, ships: this.shipsByFleet, rows: this.routeRowsByFleet, colonyNames: this.colonyNames, desires: desiresOf(this.desireRead.entries) })
    },

    desireChoices() {
      return colonyChoices(this.desireContext ? this.desireContext.objects : null)
    },

    ordersByFleet() {
      const byFleet = {}

      this.orders.forEach((order) => {
        const label = placeOf(order)
        const exitLabel = !order.Jumps ? label : order.DestinationType === 1 ? `${order.ArrivalSystemName || 'next system'} (arrival)` : order.Description && order.Description.includes(' Jump to ') ? order.Description.split(' Jump to ').pop() : label
        const endpoint = order.PopulationID > 0 ? colonyEndpoint(order, label) : bareEndpoint(label)
        // A positive undamaged bay total proves the receiver's +1. The fleet-ship read does not include maintenance modules (or all non-cycling receivers), so an unproven addition stays unknown, never a made-up zero.
        const TargetCargoSupport = order.TargetCargoSupport ?? ((this.shipsByFleet[order.DestinationID] || []).some((ship) => ship.ShuttleStrength > 0) ? 1 : null)

        ;(byFleet[order.FleetID] = byFleet[order.FleetID] || []).push({ ...order, TargetCargoSupport, label, exitLabel, endpoint })
      })

      return byFleet
    },

    // Names arrive separately from the orders and do not change the route or its timing.
    stopsByFleet() {
      const bodies = this.loadErrors.orderBodies === null ? this.orderBodies : {}

      return Object.fromEntries(this.fleets.map(({ FleetID }) => {
        const stops = (this.ordersByFleet[FleetID] || []).filter((order) => !order.Jumps && order.MoveActionID !== MOVE_TO_LOCATION).map((order) => {
          const body = orderBodyName(order, bodies)

          return `${order.label}${body ? ` (${body})` : ''}: ${order.ActionName}`
        })

        return [FleetID, stops.join(' → ')]
      }))
    },

    // The position mixin builds a fresh snapshot on each read. Compare its plain saved values once, not once per simulation, and keep a partial read separate from a complete one.
    flightFacts() {
      const facts = this.positionRead

      return facts && this.database ? derive(this.database, facts.orbits ? 'hauling.orbits' : 'hauling.positions', [this.GameID, this.RaceID, JSON.stringify(facts)], () => Object.freeze(facts)) : facts
    },

    // Everything fixed by the saved fleet and queue, independent of officers and projected arrivals.
    routeCycles() {
      const { database, GameID, RaceID, fleets, orders, fleetShips, systemDust } = this

      return derive(database, 'hauling.cycles', [GameID, RaceID, fleets, orders, fleetShips, systemDust], () => fleets.map((fleet) => {
        const orders = this.ordersByFleet[fleet.FleetID] || []
        const offset = orders.some((order) => order.MinDistance > 0)
        const route = walkRoute(orders)
        const ships = this.shipsByFleet[fleet.FleetID] || []
        const profile = fleetProfile(ships, fleet, { basis: 'saved' })
        const sailing = hauledFleet(fleet, profile)
        const cargo = cycleCargo(orders, sailing)
        const delay = orders.reduce((sum, order) => sum + (order.OrderDelay || 0), 0)
        const timing = fleetTimingOf(profile.participants, systemDust, { holdsSpeed: profile.useMaximumSpeed === false })

        return { fleet, orders, offset, route, profile, sailing, cargo, delay, timing }
      }))
    },

    routeRows() {
      const { routeCycles, officerSupport, flightFacts, separator } = this
      const rows = () => routeCycles.map(({ fleet, orders, offset, route, profile, sailing, cargo, delay, timing }) => {
        const handling = cycleHandling(orders, cargo, sailing, profile.cargo.ships, { support: this.officerSupport })
        const heldWalk = cycleWalk(orders, sailing, route, handling, timing)
        const held = routeYear(sailing, route, cargo, handling, delay, heldWalk)
        const simulation = this.simulateRoute(orders, sailing, handling, held, heldWalk, timing)
        const annual = simulation && simulation.annual.status === 'propagated' ? simulation.annual : null
        const flown = annual ? propagatedRoute(route, annual.flights) : null
        const flownWalk = flown ? cycleWalk(orders, sailing, flown, handling, timing) : null
        // A year whose time is a range meets the bodies at other places at each end of it, so each end is the walk of its own flights.
        const walk = !flown ? heldWalk : annual.low ? rangeWalk(cycleWalk(orders, sailing, propagatedRoute(route, annual.low.flights), handling, timing), flownWalk) : flownWalk
        const year = flown ? routeYear(sailing, flown, cargo, handling, delay, walk) : held
        const waitText = year && year.waitDays !== null ? (year.waitLowDays === year.waitDays ? `${this.fixed(year.waitDays * 24, 1)} hours` : rangeText(year.waitLowDays * 24, year.waitDays * 24, { format: (value) => rangeFigure(this.fixed(value, 1), { unit: ' hours' }) })) : ''
        const speedText = profile.status === 'ok' ? `${this.count(profile.cruise)} km/s` : 'no speed'
        const savedText = profile.status === 'ok' && Number.isFinite(profile.savedSpeed) && profile.savedSpeed !== profile.cruise ? `(saved ${this.count(profile.savedSpeed)})` : ''
        const capital = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`
        const savedPositions = routePositions(orders.flatMap((order) => [orderEndpoint(order), orderExitEndpoint(order)]), { facts: this.positionRead })
        const positions = offset ? summarisePositions(savedPositions.records.map((record) => ({ ...record, conditions: [...record.conditions, 'order-offset'], unknown: true }))) : simulation ? simulation.annual.positions : savedPositions
        const legPositions = route.legs.map((_leg, index) => routePositions([orderExitEndpoint(orders[index]), orderEndpoint(orders[(index + 1) % orders.length])], { facts: this.positionRead }))
        const found = routeResults(route, year, handling, walk)
        const results = found && Object.fromEntries(Object.entries(found).map(([name, result]) => [name, withPositions(result, positions)]))
        const freightText = year ? [year.minerals ? `${this.tons(year.minerals)} minerals` : null, year.installations ? `${this.tons(year.installations)} installations` : null].filter(Boolean).join(', ') : ''
        const colonistsText = year && year.colonists ? `${this.count(year.colonists)} colonists` : ''
        const componentsText = year && cargo.deliveries.some((delivery) => delivery.kind === 'components' && delivery.amount > 0) ? 'Components delivered, not counted in tonnage' : ''
        const tripText = [cargo.perTrip.minerals ? `${this.tons(cargo.perTrip.minerals)} of minerals` : null, cargo.perTrip.installations ? `${this.tons(cargo.perTrip.installations)} of installations` : null].filter(Boolean).join(' and ')
        const routesLink = this.routesLink(fleet, orders)
        const shock = fleetJumpShock(profile.participants)

        return Object.freeze({
          ...fleet,
          Speed: sailing.Speed,
          profile,
          speedText,
          savedText,
          profileText: profile.reasons.map((reason) => capital(reason.text)).join('; '),
          profileNotes: profile.notes.map((note) => capital(note.text)),
          participantRows: participantRows(profile),
          jumpShock: shock,
          jumpShockText: shock.shocked.map((ship) => `${ship.name} ${this.count(ship.seconds)} s`).join(', '),
          jumpShockUnknownText: shock.unknown.join(', '),
          speeds: { cruise: profile.cruise, cruiseSource: profile.cruiseSource, saved: profile.savedSpeed, useMaximum: profile.useMaximumSpeed, effectiveMax: profile.effectiveMax, designMax: profile.designMax, limiting: profile.limiting ? profile.limiting.name : '' },
          route,
          cargo,
          tripText,
          year,
          waitText,
          delayHours: delay / 3600,
          propagationText: offset ? `Saved positions kept: ${CONDITIONS['order-offset']}.` : simulation ? this.routeNote(simulation, year, held) : '',
          routesLink: routesLink.to,
          routesName: routesLink.name,
          handlingHours: handling.seconds === null ? null : handling.seconds / 3600,
          handlingRows: handlingRows(handling.stops.map((stop, index) => ({ key: `${fleet.FleetID}-${index}`, label: `${stop.order.label}: ${stop.order.ActionName}`, breakdown: stop.breakdown }))),
          estimate: handling.estimate,
          limiting: handling.limiting,
          blocked: handling.blocked,
          blockedText: handling.blocked.map((problem) => problem.text).join('; '),
          unknown: handling.unknown,
          unknownText: handling.unknown.map((problem) => problem.text).join('; '),
          results,
          positions,
          legPositions,
          legResults: route.legs.map((leg, index) => withPositions(ofRule({ rule: 'hauling.routeDistance', value: leg.km }), legPositions[index])),
          savedPositions,
          distanceResult: route.missing && route.missing.length ? unavailable({ rule: 'hauling.routeDistance', missing: route.missing }) : route.km !== null ? withPositions(ofRule({ rule: 'hauling.routeDistance', value: route.km }), savedPositions) : null,
          freightText,
          colonistsText,
          componentsText,
          kmSort: route.km ?? Infinity,
          cycleSort: year ? year.cycleDays : Infinity,
          tripsSort: year ? year.trips : -1,
          movedSort: year ? year.minerals + year.installations + year.colonists / 1000 : -1,
          fuelSort: year ? year.fuel : -1,
        })
      })

      // A retry or a new visit may still be waiting on either optional input. Don't evict the completed rows for a temporary estimate.
      return officerSupport && flightFacts && flightFacts.orbits ? derive(this.database, 'hauling.rows', [routeCycles, officerSupport, flightFacts, separator], rows) : rows()
    },

    deliveryRows() {
      const totals = {}

      this.routeRows.forEach((row) => {
        if (!row.year) {
          return
        }

        row.cargo.deliveries.forEach((delivery) => {
          const key = `${delivery.PopulationID}-${delivery.kind}`
          const total = (totals[key] = totals[key] || { key, PopulationID: delivery.PopulationID, destination: delivery.name, kind: delivery.kind, amount: 0, fleets: new Set(), records: [] })

          total.amount += row.year.trips * delivery.amount
          total.fleets.add(row.FleetName)
          total.records.push(...row.positions.records)
        })
      })

      return Object.values(totals).map(({ records, ...total }) => ({ ...total, fleetCount: total.fleets.size, fleetNames: [...total.fleets].join(', '), result: withPositions(ofRule({ rule: 'hauling.deliveries', value: total.amount, units: total.kind === 'colonists' ? 'colonists/yr' : 't/yr', inputs: { present: ['the saved orders of the fleets'] } }), summarisePositions(records, { merge: true })) })).sort((a, b) => b.amount - a.amount)
    },

    classRows() {
      return this.classes.map((shipClass) => ({ ...shipClass, ...classYear(shipClass) }))
    },

    // Each colony's minerals as colony-minerals.js gives them.
    colonyStocks() {
      const { needs, packets } = this

      return this.colonies.map((colony) => ({ colony, minerals: colonyMinerals(colony, needs[colony.PopulationID], packets[colony.PopulationID], stockExporting(colony)) }))
    },

    // The hauls under the avoid settings; none while a setting is on and the systems it reads are not in, since a plan over a guess would be the baseline passing as the safe one.
    plan() {
      return this.avoidPending ? { hauls: [], unmet: [] } : planHauls(this.colonyStocks, { jumpPoints: this.jumpPoints, reserves: this.planReserves, avoid: this.avoid })
    },

    // The places whose orbits are read: the colonies of the planned hauls and every order's destination and exit.
    orbitEndpoints() {
      const colonies = this.plan.hauls.flatMap((haul) => [colonyPlaceEndpoint(haul.from), colonyPlaceEndpoint(haul.to)])
      const orders = this.orders.flatMap((order) => [orderEndpoint(order), orderExitEndpoint(order)])

      return [...colonies, ...orders].filter((endpoint) => ORBIT_FAMILIES.includes(endpoint.family))
    },

    // The days each planned haul takes with the freighters it is given, for the reserve ledger.
    plannedDays() {
      const { plan, freighters, shuttleTechnology } = this

      return plan.hauls.length ? timeHauls({ plan, freighters, shuttleTechnology }) : []
    },

    // The positions the planned hauls rest on: every colony they draw from or deliver to, as the freighter classes' flights moved them and, beside them, as the saved distance of the haul takes them (`withSavedComparison`). Each class and each route is its own simulation, so a colony one of them kept at its saved position says so whichever comes first.
    planPositions() {
      return withSavedComparison(this.planRows.flatMap((row) => row.positionRecords), this.planRows.flatMap((row) => row.savedRecords))
    },

    // The positions the repeating routes rest on: every order's destination as the fleet's simulated year left it, and, beside it, as the saved distances (the route's and each leg's, whose ends the saved summary holds) take it (`withSavedComparison`), so a stop the year moved on that a distance still takes at its saved position says so without replacing it.
    fleetPositions() {
      return withSavedComparison(this.routeRows.flatMap((row) => row.positions.records), this.routeRows.flatMap((row) => row.savedPositions.records))
    },

    freighters() {
      return this.classes.filter((shipClass) => shipClass.CargoCapacity > 0)
    },

    // Tonnes of minerals the running routes bring each colony a year.
    mineralDeliveries() {
      return Object.fromEntries(this.deliveryRows.filter((row) => row.kind === 'minerals').map((row) => [row.PopulationID, row.amount]))
    },

    // Each haul with every freighter class timed on it, those that can carry it first and the quickest single ship before the others.
    planRows() {
      const { freighters, shuttleTechnology } = this
      const reasons = (item) => Object.keys(HAUL_REASONS).filter((reason) => item[reason] >= 1).map((reason) => `${this.tons(item[reason])} ${HAUL_REASONS[reason].label}`).join(', ')
      const searches = new Map()
      // The haul's route searched from the giving colony, the way the cargo sails, once per colony.
      const routeOf = (haul) => {
        if (!searches.has(haul.from.PopulationID)) {
          searches.set(haul.from.PopulationID, searchRoutes(this.jumpPoints, [colonyPlace(haul.from)], this.avoid.active ? { order: 'km', canEnter: this.avoid.canEnter } : { order: 'km' }))
        }

        return searches.get(haul.from.PopulationID).toPlace(colonyPlace(haul.to))
      }

      return this.plan.hauls.map((haul) => {
        const positions = routePositions([colonyPlaceEndpoint(haul.from), colonyPlaceEndpoint(haul.to)], { facts: this.positionRead })
        const route = this.positionRead ? routeOf(haul) : null
        const estimates = freighters.map((shipClass) => {
          const name = this.shipClassLabel(shipClass.ClassName, shipClass.ShipClassID)
          const held = haulByClass(haul, shipClass, shuttleTechnology, 'minerals', name)
          const flown = this.flyHaul(haul, route, shipClass, held)
          const over = (km) => haulByClass({ ...haul, km }, shipClass, shuttleTechnology, 'minerals', name)
          const moved = Boolean(flown) && flown.annual.status === 'propagated'
          // The days are the mean of the year; whether the tanks last is the longest round trip's to say.
          const estimate = moved ? judgedBy(over(flown.annual.meanKm), over(flown.annual.longest.trip / 2)) : held
          const problems = estimate.problems.map((problem) => problem.text).join('; ')
          const note = estimate.status === 'range' ? `${moved ? 'The longest round trip of the year' : 'A round trip'} needs more fuel than its tanks hold` : estimate.status === 'blocked' ? `Can't load or unload: ${problems}` : estimate.status === 'unknown' ? `Not known: ${problems}` : estimate.status === 'immobile' ? 'The class has no speed' : ''

          const timed = estimate.status === 'ok' || estimate.status === 'range'
          const result = withPositions(tripResult(estimate), flown ? flown.annual.positions : positions)
          const days = (value) => (timed ? figureOf({ rule: 'hauling.haulDays', results: [result], value, units: 'days' }) : result)

          return { ...estimate, timed, note, result, oneShipResult: days(estimate.oneShipDays), classResult: days(estimate.classDays), flown, heldDays: moved ? held.tripDays : null, propagationText: this.haulNote(shipClass, held, estimate, flown, timed) }
        }).sort((a, b) => Number(b.status === 'ok') - Number(a.status === 'ok') || Number(b.timed) - Number(a.timed) || (a.oneShipDays ?? 0) - (b.oneShipDays ?? 0))
        const best = estimates.find((estimate) => estimate.status === 'ok') || null
        const ends = { from: place.colony(haul.from.PopulationID), to: place.colony(haul.to.PopulationID) }
        const flights = estimates.filter((estimate) => estimate.flown)
        const positionRecords = flights.length ? flights.flatMap((estimate) => estimate.flown.annual.positions.records) : positions.records

        return {
          ...haul,
          toName: haul.to.PopName,
          estimates,
          best,
          bestSort: best ? best.oneShipDays : Infinity,
          positionRecords,
          savedRecords: positions.records,
          linkName: `${haul.from.PopName} to ${haul.to.PopName}`,
          mineralsText: haul.minerals.map((mineral) => `${mineral.name} ${this.tons(mineral.tonnes)}`).join(', '),
          reasonText: reasons({ queue: haul.queue, reserve: haul.tonnes - haul.queue }),
          detourRuns: haul.detour ? detourRuns(haul.detour, this.gkm) : [],
          pathResult: this.avoid.active || positions.caveat ? withPositions(this.avoid.active ? pathResult({ km: haul.km }, this.avoid) : distanceResult(haul.km), positions) : null,
          jumpsResult: routeFigures({ jumps: haul.jumps, km: haul.km }).jumps,
          mineralDetail: `${haul.minerals.map((mineral) => `${mineral.name}: ${reasons(mineral)}`).join('. ')}.`,
          transportLink: linkTo.transport(ends),
          routesLink: linkTo.routes(ends),
        }
      })
    },

    // What no colony on a charted route can cover, by colony.
    unmetRows() {
      const byColony = new Map()

      this.plan.unmet.forEach(({ colony, mineral, reason, tonnes, cut }) => {
        if (!byColony.has(colony.PopulationID)) {
          byColony.set(colony.PopulationID, { key: colony.PopulationID, name: colony.PopName, parts: [], cuts: new Map() })
        }

        const row = byColony.get(colony.PopulationID)

        row.parts.push(`${mineral.name} ${this.tons(tonnes)} ${HAUL_REASONS[reason].label}`)
        const cuts = cut || []

        cuts.forEach((source) => row.cuts.set(source.colony.PopulationID, [{ text: `${source.colony.PopName}: ` }, ...cutOffRuns(source.cutOff)]))
      })

      return [...byColony.values()].map(({ cuts, ...row }) => ({ ...row, text: row.parts.join(', '), cuts: Array.from(cuts, ([key, runs]) => ({ key, runs })) }))
    },

    planEmptyText() {
      if (this.avoidPending) {
        return this.avoidNote.text
      } else if (this.plan.unmet.length) {
        return 'No colony on a charted route has stock to spare for what the others lack.'
      }

      return this.planReserves ? 'None of the colonies lacks a mineral for its queue or its reserve.' : 'None of the colonies lacks a mineral for its queue.'
    },

    planHeaders() {
      return [
        { text: 'Haul', value: 'toName' },
        { text: 'Minerals', value: 'mineralsText', sortable: false, width: '30%' },
        { text: 'Tonnes', value: 'tonnes', align: 'end' },
        { text: 'Route', value: 'km', align: 'end' },
        { text: 'Best freighter', value: 'bestSort', align: 'end' },
        { text: '', value: 'data-table-expand' },
      ]
    },

    tiles() {
      const counted = this.routeRows.filter((row) => row.year)
      const untraced = this.routeRows.filter((row) => row.route.km === null).length
      const blocked = this.routeRows.filter((row) => row.route.km !== null && row.blocked.length).length
      const idle = this.routeRows.filter((row) => row.route.km !== null && !row.blocked.length && !(row.Speed > 0)).length
      const unknown = this.routeRows.filter((row) => row.route.km !== null && row.unknown.length && !row.blocked.length).length
      const sum = (key) => counted.reduce((total, row) => total + row.year[key], 0)
      const cargo = this.classes.reduce((total, shipClass) => total + shipClass.CargoCapacity * shipClass.Ships, 0)
      const colonists = this.classes.reduce((total, shipClass) => total + shipClass.ColonistCapacity * shipClass.Ships, 0)
      const ships = this.classes.reduce((total, shipClass) => total + shipClass.Ships, 0)
      const planned = this.plan.hauls.reduce((total, haul) => total + haul.tonnes, 0)
      const missing = this.plan.unmet.reduce((total, row) => total + row.tonnes, 0)
      const destinations = new Set(this.plan.hauls.map((haul) => haul.to.PopulationID)).size

      return [
        {
          label: 'To haul',
          hook: 'to-haul',
          value: this.avoidPending ? '—' : this.tons(planned),
          ...(this.avoidPending ? { result: unreadResult() } : {}),
          note: [this.plan.hauls.length ? `${this.count(this.plan.hauls.length)} ${this.plan.hauls.length === 1 ? 'haul' : 'hauls'} to ${this.count(destinations)} ${destinations === 1 ? 'colony' : 'colonies'}` : null, missing >= 1 ? `${this.tons(missing)} with no source` : null].filter(Boolean).join(', ') || this.planEmptyText,
          icon: missing >= 1 ? 'mdi-alert' : null,
          iconColor: 'warning',
        },
        {
          label: 'Freighters and colony ships',
          hook: 'freighters',
          value: this.count(ships),
          note: `${this.tons(cargo)} of cargo space, ${this.count(colonists)} colonist berths`,
        },
        {
          label: 'Repeating routes',
          hook: 'repeating-routes',
          value: `${this.routeRows.length}`,
          note: `${counted.length === this.routeRows.length ? 'All traced' : `${counted.length} counted: ${[untraced ? `${untraced} can't be traced` : null, blocked ? `${blocked} can't load` : null, unknown ? `${unknown} not known to load` : null, idle ? `${idle} not moving` : null].filter(Boolean).join(', ')}`}; ${counted.length ? `${this.litres(sum('fuel'))} of fuel a year at the set speed` : 'no fuel figure'}`,
          icon: counted.length === this.routeRows.length ? null : 'mdi-alert',
          iconColor: 'warning',
        },
        {
          label: 'Moved per year',
          hook: 'moved-per-year',
          value: counted.length || !this.routeRows.length ? this.tons(sum('minerals') + sum('installations')) : '—',
          note: counted.length ? `${this.tons(sum('minerals'))} minerals, ${this.tons(sum('installations'))} installations, ${this.count(sum('colonists'))} colonists` : this.routeRows.length ? 'No route could be timed' : 'No fleet repeats its orders',
        },
      ]
    },

    routeHeaders() {
      return [
        { text: 'Fleet', value: 'FleetName' },
        { text: 'Stops', value: 'route', sortable: false, width: '34%' },
        { text: 'Round trip', value: 'kmSort', align: 'end' },
        { text: 'Cycle', value: 'cycleSort', align: 'end' },
        { text: 'Trips / yr', value: 'tripsSort', align: 'end' },
        { text: 'Moves / yr', value: 'movedSort', align: 'end' },
        { text: 'Fuel / yr', value: 'fuelSort', align: 'end' },
        { text: '', value: 'data-table-expand' },
      ]
    },

    deliveryHeaders() {
      return [
        { text: 'Destination', value: 'destination' },
        { text: 'Cargo', value: 'kind' },
        { text: 'Per year', value: 'amount', align: 'end' },
        { text: 'Routes', value: 'fleetCount', align: 'end' },
      ]
    },

    classHeaders() {
      return [
        { text: 'Class', value: 'ClassName' },
        { text: 'Ships', value: 'Ships', align: 'end' },
        { text: 'Cargo', value: 'CargoCapacity', align: 'end' },
        { text: 'Colonists', value: 'ColonistCapacity', align: 'end' },
        { text: 'km/s', value: 'MaxSpeed', align: 'end' },
        { text: 'Bn km / yr', value: 'gkm', align: 'end' },
        { text: 'Fuel / yr', value: 'fuel', align: 'end' },
      ]
    },
  },
  methods: {
    colonyLink(populationId) {
      return linkTo.colonyOutlook(populationId)
    },
    // Route Finder with the fleet's cycle as its stops and its own speed and movement settings; a fleet with no stop to name opens on the fleet itself.
    routesLink(fleet, orders) {
      const stops = cycleStops(orders, this.RaceID)

      return stops.length ? { to: linkTo.routes({ stops, cycle: true, fleet: fleet.FleetID }), name: `${fleet.FleetName}'s cycle` } : { to: linkTo.routes({ from: place.fleet(fleet.FleetID) }), name: fleet.FleetName }
    },
    // Route Finder with a route group's places as its stops and the first fleet's own speed and movement settings.
    groupFinder(group) {
      const stops = cycleStopsOf(group.stops.filter((stop) => !/^(survey|type\d+):/.test(stop)))

      return stops.length ? linkTo.routes({ stops, cycle: true, fleet: group.fleets[0].FleetID }) : null
    },
    fleetPlace(fleetId) {
      return linkTo.routes({ from: place.fleet(fleetId) })
    },
    retryRouteQueues() {
      this.$asyncComputed.routeQueues.update()
    },
    retryStandingFleets() {
      this.$asyncComputed.standingFleets.update()
    },
    count(value) {
      return known(value) ? separatedNumber(roundToDecimal(value, 0), this.separator) : '—'
    },
    fixed(value, decimals) {
      return known(value) ? roundToDecimal(value, decimals).toFixed(decimals) : '—'
    },
    tons(value) {
      return known(value) ? `${compact(value)} t` : '—'
    },
    litres(value) {
      return known(value) ? `${compact(value)} L` : '—'
    },
    gkm(km) {
      return km >= 1e9 ? `${roundToDecimal(km / 1e9, 2)} bn km` : `${roundToDecimal(km / 1e6, 1)} M km`
    },

    // A route's cycle flown cycle after cycle for a year with the bodies moved on to each arrival (utilities/route-plan.js `simulateCycles`): from each order's exit to the next order's destination, the stop's loading and unloading as the wait there and its delay before the flight to it, the next leg leaving from the arrival position. Null while the positions are not read, for a route that is not timed, or one that reaches no body, colony or Lagrange point. A cycle with a time counts its waits for the jump shock and its nebula caps (`orderClock`), and is flown at both ends of a range. Kept per save, speed, route and clock.
    simulateRoute(orders, sailing, handling, held, walk, timing) {
      const positionRead = this.flightFacts

      if (!positionRead || !held || !(sailing.Speed > 0) || !orders.length || orders.some((order) => !Number.isFinite(order.MinDistance) || order.MinDistance > 0)) {
        return null
      }

      const { clock, transits } = walk && walk.total ? orderClock(orders, sailing, timing) : { clock: null, transits: [] }
      const hops = orders.map((order, index) => {
        const from = orderExitEndpoint(orders[(index + orders.length - 1) % orders.length])
        const to = orderEndpoint(order)

        return { steps: [{ kind: 'fly', SystemID: order.SystemID, from, to, via: null }], from, to, leave: orderExitEndpoint(order), action: order.MoveActionID, delay: order.OrderDelay || 0, wait: handling.stops[index].seconds, transit: transits[index] || null }
      })
      const cycle = [...hops.slice(1), hops[0]]

      if (!cycle.some((hop) => ORBIT_FAMILIES.includes(hop.to.family) || ORBIT_FAMILIES.includes(hop.leave.family) || ORBIT_FAMILIES.includes(hop.from.family))) {
        return null
      }

      const scenario = JSON.stringify([...cycle.map((hop) => [hop.to, hop.leave, hop.action, hop.delay, hop.wait, hop.transit]), timingKey(clock, orders.map((order) => order.SystemID))])

      return cachedPropagation(this.database, positionRead.orbits ? 'hauling-route' : 'hauling-route-static', { facts: positionRead, profile: sailing.Speed, scenario }, () => simulateCycles({ hops: cycle, facts: positionRead, adapters: ADAPTERS, speed: sailing.Speed, timing: clock }))
    },

    // A haul's round trip flown cycle after cycle for a year by one freighter class (`simulateCycles`): out loaded, back empty on the same jump points, loading at the giving colony and unloading at the short one as waits. Null while the positions are not read, when the route searched from the giving colony is not the planned haul's, or for a class that is not timed.
    flyHaul(haul, route, shipClass, trip) {
      const positionRead = this.flightFacts

      if (!positionRead || !route || Math.abs(route.km - haul.km) > 1 || !(shipClass.MaxSpeed > 0) || trip.tripSeconds === null) {
        return null
      }

      const wait = (where) => trip.stops.filter((stop) => stop.where === where).reduce((sum, stop) => sum + stop.seconds, 0)
      const origin = colonyPlaceEndpoint(haul.from)
      const destination = colonyPlaceEndpoint(haul.to)
      const steps = routeLegs(route)
      const hops = [{ steps, from: origin, to: destination, wait: wait('destination') }, { steps: reverseSteps(steps), from: destination, to: origin, wait: wait('origin') }]
      const scenario = JSON.stringify([origin, destination, route.jumps, route.km, pathKey(steps), hops[1].wait, hops[0].wait])

      return cachedPropagation(this.database, positionRead.orbits ? 'hauling-haul' : 'hauling-haul-static', { facts: positionRead, profile: shipClass.MaxSpeed, scenario }, () => simulateCycles({ hops, facts: positionRead, adapters: ADAPTERS, speed: shipClass.MaxSpeed }))
    },

    yearWordsOf(annual, longest) {
      return yearWords(annual, { longest, count: String, days: (seconds) => `${this.fixed(seconds / 86400, 1)} d` })
    },

    // What the flight changed against the saved positions for one class on a haul, or why they stand: the propagated and saved round trip with the throughput of one ship between them.
    haulNote(shipClass, held, used, flown, timed) {
      const positionRead = this.flightFacts

      if (!positionRead || !timed || (flown && !flown.annual.compared)) {
        return ''
      } else if (!flown) {
        return `Saved positions kept: ${positionRead.clock && Number.isFinite(positionRead.clock.gameTime) ? 'the haul searched again from the giving colony does not match the planned route' : CONDITIONS['clock-unread']}.`
      } else if (flown.annual.status !== 'propagated') {
        const codes = flown.annual.reasons.filter((code) => code !== 'propagation-unavailable' || flown.annual.reasons.length === 1)

        return `Saved positions kept: ${codes.map((code) => CONDITIONS[code]).join('; ')}.`
      }

      const signed = (value, text) => `${value < 0 ? '−' : '+'}${text(Math.abs(value))}`
      const tonnes = (trips) => (trips * shipClass.CargoCapacity) / CARGO_POINTS.minerals

      const { mean, note } = this.yearWordsOf(flown.annual, true)
      const throughput = used.status === 'ok' ? `; ${signed(used.trips - held.trips, (value) => this.fixed(value, 2))} trips/yr, ${signed(tonnes(used.trips) - tonnes(held.trips), compact)} t/yr per ship` : ''

      return `${this.fixed(used.tripDays, 1)} d with arrival positions, ${mean}, against ${this.fixed(held.tripDays, 1)} d on the saved positions${throughput}. ${note}`.trim()
    },

    // A route's propagated cycle beside the saved one, with the yearly moves between them, or why the saved positions stand.
    routeNote(simulation, year, held) {
      if (!simulation.annual.compared) {
        return ''
      } else if (simulation.annual.status !== 'propagated') {
        const codes = simulation.annual.reasons.filter((code) => code !== 'propagation-unavailable' || simulation.annual.reasons.length === 1)

        return `Saved positions kept: ${codes.map((code) => CONDITIONS[code]).join('; ')}.`
      }

      const signed = (value, text) => `${value < 0 ? '−' : '+'}${text(Math.abs(value))}`
      const moved = (value) => value.minerals + value.installations

      // A route has no longest trip on the page.
      const { mean, note } = this.yearWordsOf(simulation.annual, false)
      const ranged = Boolean(simulation.annual.low)
      const days = (value) => (ranged ? rangeText(value.cycleLowDays, value.cycleDays, { format: (day) => rangeFigure(this.fixed(day, 2), { unit: ' d' }) }) : `${this.fixed(value.cycleDays, 2)} d`)

      return `${days(year)} with arrival positions, ${mean}, against ${days(held)} on the saved positions; ${signed(year.trips - held.trips, (value) => this.fixed(value, 2))} trips/yr, ${signed(moved(year) - moved(held), compact)} t/yr${ranged ? ' at the longest time' : ''}. ${note}`.trim()
    },
  },
  asyncComputed: {
    // Classes with cargo or colonist space that can move, how many of the race's own ships use them, and the figures a round trip is timed with.
    classes: {
      get: tracked('classes', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_ShipClass.ShipClassID, FCT_ShipClass.ClassName, FCT_ShipClass.CargoCapacity, FCT_ShipClass.ColonistCapacity, FCT_ShipClass.MaxSpeed, FCT_ShipClass.EnginePower * FCT_ShipClass.FuelEfficiency as FuelPerHour, FCT_ShipClass.Size, ${CLASS_SHUTTLE_STRENGTH_COLUMNS}, FCT_ShipClass.Crew as ClassCrew, FCT_ShipClass.EnginePower, FCT_ShipClass.FuelEfficiency, FCT_ShipClass.FuelCapacity, count(FCT_Ship.ShipID) as Ships from FCT_ShipClass inner join FCT_Ship on FCT_Ship.ShipClassID = FCT_ShipClass.ShipClassID and FCT_Ship.ShippingLineID = 0 where FCT_ShipClass.GameID = ${this.GameID} and FCT_ShipClass.RaceID = ${this.RaceID} and (FCT_ShipClass.CargoCapacity > 0 or FCT_ShipClass.ColonistCapacity > 0) and FCT_ShipClass.MaxSpeed > 1 group by FCT_ShipClass.ShipClassID order by Ships desc`).then(([items]) => items)
      }),
      default: [],
    },
    // Fleets on repeat (FCT_Fleet.CycleMoves) with cargo or colonist space. Speed is the set speed.
    fleets: {
      get: cycleInput('fleets', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.Speed, count(FCT_Ship.ShipID) as Ships, sum(FCT_ShipClass.CargoCapacity) as CargoCapacity, sum(FCT_ShipClass.ColonistCapacity) as ColonistCapacity, sum(FCT_ShipClass.EnginePower * FCT_ShipClass.FuelEfficiency) as FuelPerHour, max(FCT_Race.CargoShuttleLoadModifier) as ShuttleTechnology from FCT_Fleet inner join FCT_Race on FCT_Race.RaceID = FCT_Fleet.RaceID inner join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_Fleet.GameID = ${this.GameID} and FCT_Fleet.RaceID = ${this.RaceID} and FCT_Fleet.CycleMoves = 1 and FCT_Fleet.ShippingLine = 0 group by FCT_Fleet.FleetID having sum(FCT_ShipClass.CargoCapacity) > 0 or sum(FCT_ShipClass.ColonistCapacity) > 0 order by FCT_Fleet.FleetName`).then(([items]) => items)
      }),
      default: [],
    },
    // Their ships whole (`loadFleetShips`): the strength of their undamaged cargo shuttle bays, size and crew (for loading time), and what the fleet's speed, burn and counted cargo come from (engines, overhaul, hangars and tows).
    fleetShips: {
      get: cycleInput('fleetShips', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadFleetShips(this.database, { GameID: this.GameID, RaceID: this.RaceID, fleetWhere: 'FCT_Fleet.CycleMoves = 1 and FCT_Fleet.ShippingLine = 0' })
      }),
      default: [],
    },
    // Those fleets' orders with where each one goes (SystemID, X, Y) and where the fleet is after it (ExitSystemID, ExitX, ExitY), as the game measures a fleet's orders: the destination's stored place, whatever kind it is, and for a jump point or Lagrange point the far side when the order goes through it. Only a transit (DIM_MoveAction TransitOrder) or an Intra-system Jump (124) comes out on the far side (`Jumps`); any other order leaves the fleet where it went. A survey location is numbered within the system the order starts in; a contact is the row with the order's UniqueID.
    orders: {
      get: cycleInput('orders', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_MoveOrders.FleetID, FCT_MoveOrders.MoveOrder, FCT_MoveOrders.MoveActionID, DIM_MoveAction.Description as ActionName, FCT_MoveOrders.Description, FCT_MoveOrders.DestinationType, FCT_MoveOrders.DestinationID, case when (FCT_MoveOrders.DestinationType = 1 and DIM_MoveAction.TransitOrder > 0) or (FCT_MoveOrders.DestinationType = 12 and FCT_MoveOrders.MoveActionID = 124) then 1 else 0 end as Jumps, FCT_MoveOrders.PopulationID, FCT_MoveOrders.MaxItems, FCT_MoveOrders.DestinationItemID, FCT_MoveOrders.OrderDelay, FCT_MoveOrders.MinDistance, FCT_Population.PopName, FCT_Population.RaceID as PopulationRaceID, ${orderPoint(['VIR_Exit', 'VIR_LagrangeIn'], 'SystemID')} as SystemID, ${orderPoint(['VIR_Exit', 'VIR_LagrangeIn'], 'Xcor')} as X, ${orderPoint(['VIR_Exit', 'VIR_LagrangeIn'], 'Ycor')} as Y, ${orderPoint(['VIR_Arrival', 'VIR_LagrangeOut'], 'SystemID')} as ExitSystemID, ${orderPoint(['VIR_Arrival', 'VIR_LagrangeOut'], 'Xcor')} as ExitX, ${orderPoint(['VIR_Arrival', 'VIR_LagrangeOut'], 'Ycor')} as ExitY, case FCT_MoveOrders.DestinationType when 1 then VIR_Arrival.WarpPointID when 12 then VIR_LagrangeOut.LagrangePointID else FCT_MoveOrders.DestinationID end as ExitDestinationID, VIR_ArrivalSystem.Name as ArrivalSystemName, VIR_Survey.SurveyLocationID, case when FCT_Population.PopulationID is null then null else coalesce(VIR_Service.ShuttleCapacity, 0) end as ShuttleCapacity, VIR_Service.ServiceNames from FCT_MoveOrders inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_MoveOrders.FleetID and FCT_Fleet.CycleMoves = 1 and FCT_Fleet.ShippingLine = 0 left join DIM_MoveAction on DIM_MoveAction.MoveActionID = FCT_MoveOrders.MoveActionID left join FCT_JumpPoint as VIR_Exit on FCT_MoveOrders.DestinationType = 1 and VIR_Exit.WarpPointID = FCT_MoveOrders.DestinationID left join FCT_RaceJumpPointSurvey as VIR_ExitSurvey on VIR_ExitSurvey.WarpPointID = VIR_Exit.WarpPointID and VIR_ExitSurvey.RaceID = FCT_MoveOrders.RaceID left join FCT_RaceJumpPointSurvey as VIR_ExitFar on VIR_ExitFar.WarpPointID = VIR_Exit.WPLink and VIR_ExitFar.RaceID = FCT_MoveOrders.RaceID and VIR_ExitFar.Charted = 1 left join FCT_JumpPoint as VIR_Arrival on FCT_MoveOrders.DestinationType = 1 and VIR_Arrival.WarpPointID = case when DIM_MoveAction.TransitOrder > 0 then (case when FCT_MoveOrders.NewWarpPointID > 0 then FCT_MoveOrders.NewWarpPointID else (case when VIR_ExitSurvey.Explored = 1 or VIR_ExitFar.Explored = 1 then VIR_Exit.WPLink else null end) end) else FCT_MoveOrders.DestinationID end left join FCT_RaceSysSurvey as VIR_ArrivalSystem on VIR_ArrivalSystem.SystemID = VIR_Arrival.SystemID and VIR_ArrivalSystem.RaceID = FCT_MoveOrders.RaceID and VIR_ArrivalSystem.GameID = FCT_MoveOrders.GameID left join FCT_SystemBody on FCT_MoveOrders.DestinationType in (2, 15) and FCT_SystemBody.SystemBodyID = FCT_MoveOrders.DestinationID left join FCT_LagrangePoint as VIR_LagrangeIn on FCT_MoveOrders.DestinationType = 12 and VIR_LagrangeIn.LagrangePointID = FCT_MoveOrders.DestinationID left join FCT_LagrangePoint as VIR_LagrangeOut on FCT_MoveOrders.DestinationType = 12 and VIR_LagrangeOut.LagrangePointID = case when FCT_MoveOrders.MoveActionID = 124 then FCT_MoveOrders.DestinationItemID else FCT_MoveOrders.DestinationID end left join FCT_SurveyLocation as VIR_Survey on FCT_MoveOrders.DestinationType = 4 and VIR_Survey.GameID = FCT_MoveOrders.GameID and VIR_Survey.SystemID = FCT_MoveOrders.StartSystemID and VIR_Survey.LocationNumber = FCT_MoveOrders.DestinationID left join FCT_Waypoint as VIR_Waypoint on FCT_MoveOrders.DestinationType = 5 and VIR_Waypoint.GameID = FCT_MoveOrders.GameID and VIR_Waypoint.WaypointID = FCT_MoveOrders.DestinationID left join FCT_Contacts as VIR_Contact on FCT_MoveOrders.DestinationType = 6 and VIR_Contact.GameID = FCT_MoveOrders.GameID and VIR_Contact.UniqueID = FCT_MoveOrders.DestinationID left join FCT_Lifepods as VIR_Lifepod on FCT_MoveOrders.DestinationType = 7 and VIR_Lifepod.GameID = FCT_MoveOrders.GameID and VIR_Lifepod.LifepodID = FCT_MoveOrders.DestinationID left join FCT_Wrecks as VIR_Wreck on FCT_MoveOrders.DestinationType = 8 and VIR_Wreck.GameID = FCT_MoveOrders.GameID and VIR_Wreck.WreckID = FCT_MoveOrders.DestinationID left join FCT_Fleet as VIR_Destination on FCT_MoveOrders.DestinationType = 10 and VIR_Destination.GameID = FCT_MoveOrders.GameID and VIR_Destination.FleetID = FCT_MoveOrders.DestinationID left join FCT_AetherGates as VIR_AetherGate on FCT_MoveOrders.DestinationType = 14 and VIR_AetherGate.GameID = FCT_MoveOrders.GameID and VIR_AetherGate.AetherGateID = FCT_MoveOrders.DestinationID left join FCT_Population on FCT_Population.PopulationID = FCT_MoveOrders.PopulationID and FCT_MoveOrders.PopulationID > 0 ${shuttleServiceJoin(this.GameID, 'FCT_MoveOrders.PopulationID')} where FCT_MoveOrders.GameID = ${this.GameID} and FCT_MoveOrders.RaceID = ${this.RaceID} order by FCT_MoveOrders.FleetID, FCT_MoveOrders.MoveOrder`).then(([items]) => items)
      }),
      default: [],
    },
    // The race's colonies: stock and reserve of each mineral, the body's place, whether a spaceport or cargo shuttle station works there, and its mass drivers.
    colonies: {
      get: tracked('colonies', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [colonies] = await this.database.query(`select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemID, FCT_Population.MassDriverDest, ${STOCK_COLUMNS}, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, ${SHUTTLE_SERVICE_COLUMNS}, case when VIR_Installations.PopID is null then 0 else VIR_Installations.MassDrivers end as MassDrivers, VIR_Installations.MassDriverTerms from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID left join (select FCT_PopulationInstallations.PopID, ${capacitySum('DIM_PlanetaryInstallation.MassDriverValue', 'DIM_PlanetaryInstallation.MassDriverValue > 0')} as MassDrivers, ${capacityTerms('DIM_PlanetaryInstallation.MassDriverValue', 'DIM_PlanetaryInstallation.MassDriverValue > 0')} as MassDriverTerms from FCT_PopulationInstallations left join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = ${this.GameID} group by FCT_PopulationInstallations.PopID) as VIR_Installations on VIR_Installations.PopID = FCT_Population.PopulationID ${shuttleServiceJoin(this.GameID, 'FCT_Population.PopulationID')} where FCT_Population.GameID = ${this.GameID} and FCT_Population.RaceID = ${this.RaceID}`)

        return Object.freeze(colonies)
      }),
      default: [],
    },
    // What each colony's queue still needs, by colony.
    needs: {
      get: tracked('needs', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadQueueNeeds(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: {},
    },
    // Mass-driver packets in flight, by the colony they are bound for.
    packets: {
      get: tracked('packets', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadPacketsInFlight(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: {},
    },
    // The race's charted jump points, for the routes between colonies.
    jumpPoints: {
      get: tracked('jumpPoints', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadJumpPoints(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    // The race's cargo shuttle technology, which speeds every load and unload. Null when the race row has none: the loading strength is then unknown, not 1.
    shuttleTechnology: {
      get: tracked('shuttleTechnology', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        const [[race]] = await this.database.query(`select FCT_Race.CargoShuttleLoadModifier from FCT_Race where FCT_Race.RaceID = ${this.RaceID}`)

        return race && race.CargoShuttleLoadModifier > 0 ? race.CargoShuttleLoadModifier : null
      }),
      default: null,
    },
    // The officers' Logistics bonuses that multiply a ship's loading strength (`loadHandlingSupport`): optional, so the page renders without them and counts each as unknown until they are in. Null when the race row is not selected.
    handlingSupport: {
      get: tracked('handlingSupport', async function () {
        const { database, GameID, RaceID } = this

        if (!database || !GameID || !RaceID) {
          return null
        }

        return await derive(database, 'hauling.handlingSupport', [GameID, RaceID], () => loadHandlingSupport(database, { GameID, RaceID }).then(Object.freeze))
      }),
      default: null,
    },
    // The known systems with the danger and control the avoid settings read (`loadAvoidSystems`): optional, so the page renders at once and plans under a setting only once it is in.
    avoidSystems: {
      get: tracked('avoidSystems', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadAvoidSystems(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    // The nebula density of the systems the race has surveyed that have dust (`loadSystemDust`): what caps a fleet's speed in a system, which the cycle's flights are timed with.
    systemDust: {
      get: cycleInput('systemDust', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadSystemDust(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: () => ({}),
    },
    // The stored queues of the race's fleets (`loadRouteQueues`): optional, so the page renders without them and the coverage panel has its own loading and failure note. Null until read.
    routeQueues: {
      get: tracked('routeQueues', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadRouteQueues(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    // The bodies of the colonies the orders name, shown beside each stop. Optional: a stop shows no body while this is not in.
    orderBodies: {
      get: tracked('orderBodies', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadOrderBodies(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: {},
    },
    // The race's fleets with standing orders, for the Civilian Contract view.
    standingFleets: {
      get: tracked('standingFleets', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadStandingFleets(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.hauling-page {
  td {
    font-variant-numeric: tabular-nums;
  }

  .plan-tools {
    gap: 12px;
  }

  .jump-shock-mark {
    display: inline-block;
    min-width: 18px;
    padding: 0 4px;
    border: 1px solid currentcolor;
    border-radius: 4px;
    font-weight: 500;
    text-align: center;
  }

  .route-cell {
    max-width: 520px;
    padding: 4px 0;
  }

  .propagation-note {
    max-width: 280px;
    margin-left: auto;
    white-space: normal;
  }

  .legs-table {
    max-width: 760px;
    background: transparent !important;
  }
}
</style>
