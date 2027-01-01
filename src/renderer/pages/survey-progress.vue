<template>
  <div>
    <v-container fluid class="survey-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready" @retry="retryFailedInputs" />

      <template v-if="ready">
        <stat-tiles :tiles="tiles" />

        <v-card is="page-section" section="survey-progress.map" class="panel" data-summary="Explore known systems shaded by their remaining survey work." elevation="1">
          <div class="panel-head">
            <span>Survey map</span>
            <span v-guide-anchor="'survey-progress.map.legend'" class="legend">
              <span v-for="item in mapLegend" :key="item.key" class="legend-item"><span class="dot" :style="{ background: item.color }" />{{ item.label }}</span>
              <span class="legend-item"><span class="dot dot-ring" :style="{ borderColor: theme.ink }" />Survey ships</span>
            </span>
          </div>
          <section-guide topic="survey-progress.map" />
          <div v-guide-anchor="'survey-progress.map.canvas'" class="panel-body">
            <system-map :systems="mapNodes" :links="links" :selected="selectedSystemId" aria-label="Known systems coloured by the survey work left" @select="selectSystem" />
          </div>
        </v-card>

        <v-card is="page-section" ref="systemsPanel" section="survey-progress.systems" class="panel" data-summary="Compare gravitational and geological survey progress by system, with points left and time needed by the ships there." elevation="1">
          <div class="panel-head">
            <span>Systems<provenance-mark rule="survey.bodyPoints" /></span>
            <span v-guide-anchor="'survey-progress.systems.controls'" class="d-flex align-center">
              <v-switch v-model="showSurveyed" label="Show fully surveyed" dense hide-details class="mt-0 mr-4" />
              <v-text-field v-model="search" label="Search systems" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable class="search-field" />
            </span>
          </div>
          <section-guide topic="survey-progress.systems" />
          <v-data-table v-keyboard-rows v-guide-anchor="'survey-progress.systems.table'" :headers="systemHeaders" :items="visibleSystems" item-key="SystemID" :expanded.sync="expanded" show-expand single-expand :sort-by.sync="systemsTable.sortBy" :sort-desc.sync="systemsTable.sortDesc" :item-class="(item) => (item.SystemID === selectedSystemId ? 'is-selected-row' : '')" :page.sync="page" :items-per-page.sync="systemsTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" @click:row="onSystemClick">
            <template #[`item.Name`]="{ item }">
              <span class="font-weight-medium">{{ item.Name }}</span>
              <page-link class="ml-1" :to="linkTo.map(item.SystemID)" :name="item.Name" />
            </template>
            <template #[`item.gravSort`]="{ item }">
              <div class="progress-cell">
                <div class="meter"><div class="meter-fill" :style="{ width: `${item.gravShare * 100}%`, background: colors.grav }" /></div>
                <span class="caption text-no-wrap">{{ item.LocationsSurveyed }} / {{ item.Locations }}</span>
              </div>
            </template>
            <template #[`item.gravPoints`]="{ item }">
              <span :class="{ 'text--secondary': !item.gravPoints }">{{ item.gravPoints ? count(item.gravPoints) : 'Done' }}</span>
            </template>
            <template #[`item.geoSort`]="{ item }">
              <div class="progress-cell">
                <div class="meter"><div class="meter-fill" :style="{ width: `${item.geoShare * 100}%`, background: colors.geo }" /></div>
                <span class="caption text-no-wrap">{{ item.BodiesSurveyed }} / {{ item.Bodies }}</span>
              </div>
            </template>
            <template #[`item.geoPoints`]="{ item }">
              <span :class="{ 'text--secondary': !item.geoPoints }">{{ item.geoPoints ? count(item.geoPoints) : 'Done' }}</span>
            </template>
            <template #[`item.shipsHere`]="{ item }">
              <span v-if="item.fleetsHere.length" class="caption">{{ item.fleetsHere.join(', ') }}</span>
              <span v-else class="text--secondary">—</span>
            </template>
            <template #[`item.etaSort`]="{ item }">
              <span v-if="item.eta !== null" class="text-no-wrap">{{ duration(item.eta) }}</span>
              <span v-else-if="item.etaUnknown" class="text--secondary">Rates unknown</span>
              <span v-else-if="item.gravPoints || item.geoPoints" class="text--secondary">No ships here</span>
              <span v-else class="text--secondary">—</span>
            </template>
            <template #expanded-item="{ headers, item }">
              <td :colspan="headers.length" class="py-3">
                <div v-if="item.unsurveyedBodies.length">
                  <div class="caption text--secondary mb-2">Bodies left to survey geologically</div>
                  <div class="body-chips">
                    <v-chip v-for="body in item.unsurveyedBodies" :key="body.SystemBodyID" small class="mr-1 mb-1">{{ body.name }} · {{ count(body.Points) }} pts</v-chip>
                  </div>
                </div>
                <div v-else class="caption text--secondary">Every body here has been surveyed geologically.</div>
                <div v-if="item.Locations - item.LocationsSurveyed > 0" class="caption text--secondary mt-2">
                  {{ item.Locations - item.LocationsSurveyed }} survey locations left at {{ count(item.PointsPerLocation) }} points each.
                </div>
              </td>
            </template>
          </v-data-table>
        </v-card>

        <v-card is="page-section" section="survey-progress.fleets" class="panel" data-summary="Compare survey fleets by location, current activity and survey rate." elevation="1">
          <div class="panel-head">
            <span>Survey fleets</span>
            <v-chip small>Survey speed {{ surveySpeed }}%</v-chip>
          </div>
          <section-guide topic="survey-progress.fleets" />
          <v-data-table v-guide-anchor="'survey-progress.fleets.table'" :headers="fleetHeaders" :items="fleetRows" item-key="FleetID" :sort-by.sync="fleetsTable.sortBy" :sort-desc.sync="fleetsTable.sortDesc" show-expand single-expand disable-pagination hide-default-footer>
            <template #[`item.FleetName`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium">{{ item.FleetName }}<page-link class="ml-1" :to="linkTo.routes({ from: place.fleet(item.FleetID) })" :name="item.FleetName" /></div>
                <div class="caption text--secondary">{{ item.shipNames }}</div>
              </div>
            </template>
            <template #[`item.SystemName`]="{ item }">
              {{ item.SystemName }}
              <page-link class="ml-1" :to="linkTo.map(item.SystemID)" :name="item.SystemName" />
            </template>
            <template #[`item.geoRate`]="{ item }">
              <span :class="{ 'text--secondary': !item.geoRate }">{{ item.geoRate ? count(item.geoRate) : '—' }}</span><provenance-mark v-if="item.geoRate !== 0" :result="item.geo" />
            </template>
            <template #[`item.gravRate`]="{ item }">
              <span :class="{ 'text--secondary': !item.gravRate }">{{ item.gravRate ? count(item.gravRate) : '—' }}</span><provenance-mark v-if="item.gravRate !== 0" :result="item.grav" />
            </template>
            <template #[`item.activity`]="{ item }">
              <span class="text-no-wrap">
                <v-icon small :color="item.activity.color">{{ item.activity.icon }}</v-icon>
                {{ item.activity.label }}
              </span>
              <div v-if="item.activity.note" class="caption text--secondary">{{ item.activity.note }}</div>
            </template>
            <template #[`item.policy`]="{ item }">
              <span v-if="!item.audit">Policy unknown</span>
              <span v-else-if="item.audit.shadows.length">Rule {{ item.audit.shadows[0].row.Priority }} never runs. Earlier rule {{ item.audit.shadows[0].earlier.Priority }}: {{ item.audit.shadows[0].earlier.orderLabel }}.</span>
              <span v-else>{{ item.audit.refuel === 'stored' ? 'Refuel rule stored' : item.audit.refuel === 'absent' ? 'No conditional refuel rule' : 'Refuel rule unknown' }}</span>
            </template>
            <template #[`item.data-table-expand`]="{ item, expand, isExpanded }">
              <v-btn icon small :aria-expanded="isExpanded ? 'true' : 'false'" :aria-label="`Fallback policy for ${item.FleetName}`" @click.stop="expand(!isExpanded)"><v-icon small>{{ isExpanded ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon></v-btn>
            </template>
            <template #expanded-item="{ headers, item }">
              <td :colspan="headers.length">
                <survey-policy v-if="policy" :key="`${GameID}:${RaceID}:${item.FleetID}`" :database="database" :game-id="GameID" :race-id="RaceID" :fleet-id="item.FleetID" :queue-length="item.queueLength" :policy="policy" />
                <div v-else class="py-2">The saved order lists are unavailable.</div>
              </td>
            </template>
          </v-data-table>
        </v-card>

        <v-card is="page-section" section="survey-progress.queue" class="panel" data-summary="Compare flight and survey work through a fleet’s last saved survey order." elevation="1">
          <div class="panel-head">
            <span>Saved survey queue</span>
          </div>
          <section-guide topic="survey-progress.queue" />
          <div v-guide-anchor="'survey-progress.queue.fleet'" class="d-flex align-center flex-wrap px-4 pb-3">
            <v-autocomplete v-if="fleetRows.length" v-model="queueFleetId" :items="fleetRows" item-value="FleetID" :item-text="queueLabel" label="Survey fleet" class="survey-queue-picker my-1 mr-4" dense outlined hide-details clearable />
            <span v-else class="mr-4">No survey fleets.</span>
            <div class="body-2">
              <div>Outside all saved queues: {{ count(coverage.bodies) }} bodies · {{ count(coverage.locations) }} survey locations</div>
              <div class="caption text--secondary">Route completion unknown for unassigned targets and future standing orders.</div>
            </div>
          </div>
          <div v-guide-anchor="'survey-progress.queue.legs'">
            <survey-queue v-if="queueFleet && queueFleet.surveys" :key="`${GameID}:${RaceID}:${queueFleet.FleetID}`" :fleet="queueFleet" />
            <div v-else-if="queueFleet" class="px-4 pb-3 body-2">No saved survey orders. Next survey and flight time unknown.</div>
            <div v-else-if="fleetRows.length && !fleetRows.some((row) => row.surveys)" class="px-4 pb-3 body-2">No survey fleet has a saved survey order.</div>
          </div>
        </v-card>

        <v-card is="page-section" section="survey-progress.probes" class="panel" data-summary="Compare travel and remaining geological survey time for saved and proposed probes." elevation="1">
          <div class="panel-head">
            <span>Probe comparison</span>
          </div>
          <section-guide topic="survey-progress.probes" />
          <probe-comparison v-if="database && GameID && RaceID" :key="`${campaignId}:${branchId}:${GameID}:${RaceID}`" :branch-id="branchId" :game="game" />
        </v-card>

        <v-card is="page-section" section="survey-progress.coverage" class="panel" data-summary="See when a known body moves into or out of range of a stationary probe." elevation="1">
          <div class="panel-head">
            <span>Probe coverage</span>
          </div>
          <section-guide topic="survey-progress.coverage" />
          <probe-coverage v-if="database && GameID && RaceID" :key="`${campaignId}:${branchId}:${GameID}:${RaceID}:${$store.state.freshness.generation}`" :branch-id="branchId" :systems="systems" :game-time="game && game.GameTime" />
        </v-card>

        <v-card is="page-section" v-if="groundRows.length" section="survey-progress.ground-surveys" class="panel" data-summary="Compare bodies with ground-survey mineral potential, their survey progress and time left." elevation="1">
          <div class="panel-head">
            <span>Ground surveys</span>
            <v-chip small>{{ groundRows.length }} {{ groundRows.length === 1 ? 'body' : 'bodies' }} with potential</v-chip>
          </div>
          <section-guide topic="survey-progress.ground" />
          <v-data-table v-guide-anchor="'survey-progress.ground.table'" :headers="groundHeaders" :items="groundRows" item-key="SystemBodyID" :sort-by.sync="groundTable.sortBy" :sort-desc.sync="groundTable.sortDesc" disable-pagination hide-default-footer>
            <template #[`item.name`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium">{{ item.name }}</div>
                <div v-if="item.PopName" class="caption text--secondary">{{ item.PopName }}</div>
              </div>
            </template>
            <template #[`item.Potential`]="{ item }">{{ potentialLabel(item.Potential) }}</template>
            <template #[`item.progressSort`]="{ item }">
              <div class="progress-cell">
                <div class="meter"><div class="meter-fill" :style="{ width: `${Math.min(1, item.progress) * 100}%`, background: colors.geo }" /></div>
                <span class="caption text-no-wrap">{{ count(item.PointsDone) }} / {{ count(item.PointsRequired) }}</span>
              </div>
            </template>
            <template #[`item.PointsPerDay`]="{ item }"><span :class="{ 'text--secondary': !item.PointsPerDay }">{{ item.PointsPerDay ? fixed(item.PointsPerDay, 2) : '—' }}</span><provenance-mark v-if="item.PointsPerDay !== 0" :result="item.rate" /></template>
            <template #[`item.etaSort`]="{ item }">
              <span v-if="item.eta !== null" class="text-no-wrap">{{ duration(item.eta) }}</span>
              <span v-else-if="item.rateUnknown" class="text--secondary">Rate unknown</span>
              <span v-else class="text--secondary">{{ item.PopulationID ? 'No survey teams' : 'No colony' }}</span>
            </template>
          </v-data-table>
        </v-card>

        <v-card is="page-section" v-if="deployment" section="survey-progress.deployments" class="panel" data-deploy="panel" data-summary="Review geological survey and xenoarchaeology formations, their activity and known deployment targets." elevation="1">
          <div class="panel-head">
            <span>Specialist deployments</span>
            <v-chip small>{{ count(deployTotals.formations) }} {{ deployTotals.formations === 1 ? 'formation' : 'formations' }}</v-chip>
          </div>
          <section-guide topic="survey-progress.deployments" />
          <div class="panel-body pb-0">
            <v-chip-group v-model="deployRoles" multiple column aria-label="Roles shown" data-deploy="roles">
              <v-chip v-for="choice in roleChoices" :key="choice.value" :value="choice.value" :data-deploy-chip="choice.value" :data-count="deployTotals[choice.value]" filter outlined small>{{ choice.text }} ({{ count(deployTotals[choice.value]) }})</v-chip>
            </v-chip-group>
            <v-chip-group v-model="deployStates" multiple column aria-label="States shown" data-deploy="states">
              <v-chip v-for="choice in stateChoices" :key="choice.value" :value="choice.value" :data-deploy-chip="choice.value" :data-count="deployTotals.states[choice.value]" filter outlined small>{{ choice.text }} ({{ count(deployTotals.states[choice.value]) }})</v-chip>
            </v-chip-group>
          </div>
          <v-data-table v-keyboard-rows v-guide-anchor="'survey-progress.deployments.table'" :headers="deployHeaders" :items="deployList" item-key="id" show-expand single-expand :expanded.sync="deployExpanded" :sort-by.sync="deployTable.sortBy" :sort-desc.sync="deployTable.sortDesc" :items-per-page.sync="deployTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" no-data-text="No formation matches the roles and states chosen" @click:row="toggleRow">
            <template #[`item.name`]="{ item }">
              <div class="py-2" :data-deploy-formation="item.id">
                <div class="font-weight-medium" data-deploy-name>{{ item.name }}</div>
                <div v-if="item.abbreviation" class="caption text--secondary">{{ item.abbreviation }}</div>
              </div>
            </template>
            <template #[`item.stateOrder`]="{ item }">
              <div class="py-2" :data-deploy-state="item.state">
                <span class="text-no-wrap" data-deploy-state-label>
                  <v-icon small :color="stateStyle(item.state).color">{{ stateStyle(item.state).icon }}</v-icon>
                  {{ item.stateLabel }}
                </span>
                <div v-if="item.workLabel" class="caption text--secondary" data-deploy-work>{{ item.workLabel }}</div>
                <div v-for="reason in item.stateReasons" :key="reason.kind" class="caption text--secondary">
                  <span v-if="isUnlearnt(reason.result)" class="unlearnt" data-unlearnt>Ruin survey: Not learnt<provenance-mark :result="reason.result" /></span>
                  <template v-else>{{ reason.message }}</template>
                </div>
              </div>
            </template>
            <template #[`item.systemName`]="{ item }">
              <template v-if="item.system">
                <span class="font-weight-medium">{{ item.system.name }}</span>
                <page-link class="ml-1" :to="linkTo.map(item.system.id)" :name="item.system.name" />
              </template>
              <span v-else class="text--secondary">{{ item.heldBy }}</span>
            </template>
            <template #[`item.geo`]="{ item }"><span :class="{ 'text--secondary': !item.geo }">{{ ratingText(item.geo) }}</span></template>
            <template #[`item.xeno`]="{ item }"><span :class="{ 'text--secondary': !item.xeno }">{{ ratingText(item.xeno) }}</span></template>
            <template #[`item.mass`]="{ item }">{{ item.mass === null ? 'Unknown' : count(item.mass) }}</template>
            <template #[`item.candidateSort`]="{ item }">{{ candidateLabel(item.candidates) }}</template>
            <template #[`item.liftSort`]="{ item }">
              <span :class="{ 'text--secondary': item.lift.kind !== 'one' && item.lift.kind !== 'several' }">{{ liftLabel(item.lift) }}</span>
            </template>
            <template #expanded-item="{ headers, item }">
              <td :colspan="headers.length" class="py-3">
                <div v-if="candidateList(item).length">
                  <div class="caption text--secondary mb-2">Known targets for {{ item.name }}, colonies of the race first and the nearest first</div>
                  <div v-for="candidate in candidateList(item)" :key="candidate.target.key" class="caption">
                    <span class="font-weight-medium">{{ candidate.target.name }}</span>
                    · {{ candidate.target.role === 'geo' ? 'Ground survey' : 'Ruins' }}
                    · {{ colonyText(candidate.target.colony) }}
                    · <span v-if="isUnlearnt(candidate.target.left)" class="unlearnt" data-unlearnt>Installations not learnt<provenance-mark :result="candidate.target.left" /></span>
                    <template v-else>{{ count(candidate.target.left) }} points</template>
                    <span v-if="candidate.sameSystem"> · In its system</span>
                    <span v-if="candidate.staffed"> · {{ count(candidate.staffed) }} {{ candidate.staffed === 1 ? 'formation works' : 'formations work' }} there</span>
                  </div>
                </div>
                <div v-else class="caption text--secondary">No known target is left for the roles of {{ item.name }}.</div>
              </td>
            </template>
          </v-data-table>
          <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice>{{ count(deployTotals.others) }} {{ deployTotals.others === 1 ? 'formation of the race is' : 'formations of the race are' }} no geological or xenoarchaeology specialist, or {{ deployTotals.others === 1 ? 'has' : 'have' }} a rating the save leaves unknown.</div>
        </v-card>

        <v-card is="page-section" v-if="deployment" section="survey-progress.targets" class="panel" data-targets="panel" data-summary="Find known bodies with work for geological survey or xenoarchaeology formations." elevation="1">
          <div class="panel-head">
            <span>Survey targets</span>
            <span class="d-flex align-center">
              <v-switch v-model="deployUnstaffed" label="Without a formation only" dense hide-details class="mt-0 mr-4" data-deploy="unstaffed" />
              <v-chip small>{{ count(targetList.length) }} {{ targetList.length === 1 ? 'target' : 'targets' }}</v-chip>
            </span>
          </div>
          <section-guide topic="survey-progress.targets" />
          <v-data-table v-guide-anchor="'survey-progress.targets.table'" :headers="targetHeaders" :items="targetList" item-key="key" :custom-sort="sortNullLast" :sort-by.sync="targetsTable.sortBy" :sort-desc.sync="targetsTable.sortDesc" :items-per-page.sync="targetsTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" no-data-text="No known target matches the roles and the scope chosen">
            <template #[`item.name`]="{ item }">
              <span class="font-weight-medium" :data-target-key="item.key">{{ item.name }}</span>
              <page-link v-if="item.systemId" class="ml-1" :to="linkTo.map(item.systemId)" :name="item.systemName || item.name" />
            </template>
            <template #[`item.colonyName`]="{ item }"><span :class="{ 'text--secondary': !item.colony }">{{ colonyText(item.colony) }}</span></template>
            <template #[`item.left`]="{ item }">
              <span v-if="isUnlearnt(item.installations)" class="unlearnt" data-unlearnt>Installations not learnt<provenance-mark :result="item.installations" /></span>
              <template v-else>{{ count(item.left) }} points</template>
            </template>
            <template #[`item.status`]="{ item }"><span :class="{ 'text--secondary': item.status !== 'unstaffed' }">{{ targetStatus(item.status) }}</span></template>
          </v-data-table>
          <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice>{{ ruinSummary }}</div>
        </v-card>

        <v-card is="page-section" v-if="forecast" section="survey-progress.ruins" class="panel" data-forecast="panel" data-summary="Estimate the odds of identifying each known ruin and activating each ancient construct on a colony body, and the installations a year a dig recovers." elevation="1">
          <div class="panel-head">
            <span>Ruins and ancient constructs</span>
            <v-chip small>{{ count(forecast.length) }} {{ forecast.length === 1 ? 'site' : 'sites' }}</v-chip>
          </div>
          <section-guide topic="survey-progress.forecast" />
          <div v-if="ruinTotal" class="px-4 pt-2 caption" data-ruin-total>
            Installations left:
            <span v-if="isUnlearnt(ruinTotal.result)" class="unlearnt" data-unlearnt>Not learnt for {{ count(ruinTotal.hidden) }} of {{ count(ruinTotal.sites) }} {{ ruinTotal.sites === 1 ? 'ruin' : 'ruins' }}</span>
            <template v-else-if="isAvailable(ruinTotal.result)">
              <template v-if="ruinTotal.hidden">At least </template><span data-figure="ruin-total">{{ count(ruinTotal.result.value) }}</span><template v-if="ruinTotal.hidden">; not learnt for {{ count(ruinTotal.hidden) }} of {{ count(ruinTotal.sites) }} ruins</template>
            </template>
            <template v-else>Unknown</template>
            <provenance-mark :result="ruinTotal.result" />
          </div>
          <v-data-table v-guide-anchor="'survey-progress.forecast.table'" :headers="forecastHeaders" :items="forecast" item-key="key" :custom-sort="sortNullLast" :sort-by.sync="forecastTable.sortBy" :sort-desc.sync="forecastTable.sortDesc" :items-per-page.sync="forecastTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" no-data-text="No known ruin, and no ancient construct on a colony body">
            <template #[`item.name`]="{ item }">
              <div class="py-2" :data-forecast-site="item.key">
                <span class="font-weight-medium">{{ item.name }}</span>
                <page-link v-if="item.systemId" class="ml-1" :to="linkTo.map(item.systemId)" :name="item.systemName || item.name" />
                <div class="caption text--secondary">{{ siteText(item) }}</div>
              </div>
            </template>
            <template #[`item.stateOrder`]="{ item }">
              <span :data-forecast-state="item.state">{{ forecastState(item) }}</span>
              <div v-if="item.dig" class="caption text--secondary">
                <span v-if="isUnlearnt(item.dig.left)" class="unlearnt" data-unlearnt>Installations not learnt<provenance-mark :result="item.dig.left" /></span>
                <span v-else><span data-figure="ruin-left">{{ isAvailable(item.dig.left) ? count(item.dig.left.value) : 'Unknown' }}</span> installations left<provenance-mark :result="item.dig.left" /></span>
              </div>
            </template>
            <template #[`item.colonyCount`]="{ item }">
              <div class="py-2">
                <div v-for="colony in item.colonies" :key="colony.id" class="caption text-no-wrap" :data-forecast-colony="colony.id">{{ forecastColony(item, colony) }}</div>
                <span v-if="!item.colonies.length" class="text--secondary">No colony of the race</span>
              </div>
            </template>
            <template v-for="part in forecastParts" #[`item.${part}Sort`]="{ item }">
              <div :key="part" class="py-2">
                <span v-if="item.cells[part].text" :class="{ 'text--secondary': !item.cells[part].result }" :data-figure="`forecast-${part}`" :data-value="item.cells[part].value">{{ item.cells[part].text }}</span><provenance-mark v-if="item.cells[part].result" :result="item.cells[part].result" />
                <div v-if="item.cells[part].note" class="caption text--secondary">{{ item.cells[part].note }}</div>
                <div v-if="part === 'wait' && item.identify" class="caption">
                  <span v-if="isUnlearnt(item.dig.time)" class="unlearnt" data-unlearnt>Dig: Not learnt<provenance-mark :result="item.dig.time" /></span>
                  <span v-else>Dig: Unknown<provenance-mark :result="item.dig.time" /></span>
                </div>
              </div>
            </template>
          </v-data-table>
          <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice>Every figure is an estimate at the formations, morale and commanders the save holds now. The game keeps no progress between its rolls, so a mean wait is no deadline.</div>
        </v-card>

        <v-card is="page-section" v-if="xenoColonies" section="survey-progress.xenoarchaeology" class="panel" data-xeno="panel" data-summary="Review the artifacts each colony holds and the research its xenoarchaeology formations draw from them and from ancient constructs." elevation="1">
          <div class="panel-head">
            <span>Xenoarchaeology research</span>
            <v-chip small>{{ count(xenoRows.length) }} {{ xenoRows.length === 1 ? 'colony' : 'colonies' }}</v-chip>
          </div>
          <section-guide topic="survey-progress.xenoarchaeology" />
          <v-data-table v-guide-anchor="'survey-progress.xenoarchaeology.table'" :headers="xenoHeaders" :items="xenoRows" item-key="id" :sort-by.sync="xenoTable.sortBy" :sort-desc.sync="xenoTable.sortDesc" :items-per-page.sync="xenoTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" no-data-text="No colony of the race holds artifacts, has accrued xenoarchaeology research or stands on an ancient construct">
            <template #[`item.name`]="{ item }">
              <div class="py-2" :data-xeno-colony="item.id">
                <div class="font-weight-medium">{{ item.name }}</div>
                <div class="caption text--secondary">{{ item.bodyName }}<page-link v-if="item.systemId" class="ml-1" :to="linkTo.map(item.systemId)" :name="item.systemName || item.bodyName" /></div>
              </div>
            </template>
            <template #[`item.constructOrder`]="{ item }">
              <div class="py-2" :data-xeno-construct="item.construct ? constructState(item.construct) : 'none'">
                <span :class="{ 'text--secondary': !item.construct }">{{ constructText(item.construct) }}</span>
                <div v-if="item.construct" class="caption text--secondary" :data-xeno-priority="String(item.priority)">{{ priorityText(item) }}</div>
              </div>
            </template>
            <template #[`item.ratingSort`]="{ item }"><span :class="{ 'text--secondary': !item.rating }" :data-figure="'xeno-rating'">{{ ratingText(item.rating) }}</span><div v-if="item.formations" class="caption text--secondary">{{ count(item.formations) }} {{ item.formations === 1 ? 'formation' : 'formations' }}</div></template>
            <template #[`item.constructSort`]="{ item }">
              <template v-if="item.constructRate">
                <span data-figure="construct-rate" :data-value="figureData(item.constructRate)">{{ figureOf(item.constructRate, 1) }}</span><provenance-mark :result="item.constructRate" />
                <div v-if="item.threshold" class="caption text--secondary">Threshold <span data-figure="construct-threshold" :data-value="figureData(item.threshold)">{{ figureOf(item.threshold, 0) }}</span><provenance-mark :result="item.threshold" /></div>
              </template>
              <span v-else class="text--secondary">—</span>
              <div v-if="item.accruedConstruct" class="caption text--secondary">{{ count(item.accruedConstruct, 1) }} accrued</div>
            </template>
            <template #[`item.shareSort`]="{ item }"><span data-figure="artifact-share" :data-value="figureData(item.share)">{{ shareText(item.share) }}</span><provenance-mark :result="item.share" /></template>
            <template #[`item.artifactSort`]="{ item }">
              <span :class="{ 'text--secondary': !item.artifacts }" data-figure="artifacts">{{ item.artifacts ? count(item.artifacts, 1) : '—' }}</span>
              <div v-if="item.accruedArtifacts" class="caption text--secondary">{{ count(item.accruedArtifacts, 1) }} accrued</div>
            </template>
            <template #[`item.studySort`]="{ item }">
              <template v-if="item.artifactRate">
                <span data-figure="artifact-rate" :data-value="figureData(item.artifactRate)">{{ figureOf(item.artifactRate, 1) }}</span><provenance-mark :result="item.artifactRate" />
                <div v-if="item.studyTime" class="caption text--secondary">About <span data-figure="study-time">{{ yearsText(item.studyTime) }}</span> for those held<provenance-mark :result="item.studyTime" /></div>
              </template>
              <span v-else class="text--secondary">—</span>
            </template>
          </v-data-table>
        </v-card>

        <v-card is="page-section" v-if="formations" ref="formationsPanel" section="survey-progress.formations" class="panel" data-summary="Review ground formations by geological survey, xenoarchaeology or other roles." elevation="1">
          <div class="panel-head">
            <span>Ground formations</span>
            <span class="d-flex align-center">
              <v-chip v-if="formationSystem" small close class="mr-4" @click:close="formationSystem = null">{{ formationSystemName }}</v-chip>
              <v-switch v-model="remoteOnly" label="Remote only" dense hide-details class="mt-0 mr-4" data-formations="remote" />
              <v-chip small>{{ count(formationList.length) }} of {{ count(formationTotals.formations) }} {{ formationTotals.formations === 1 ? 'formation' : 'formations' }}</v-chip>
            </span>
          </div>
          <section-guide topic="survey-progress.formations" />
          <div v-guide-anchor="'survey-progress.formations.filters'" class="panel-body pb-0">
            <v-chip-group v-model="remoteRoles" multiple column aria-label="Roles shown">
              <v-chip v-for="option in roleOptions" :key="option.value" :value="option.value" filter outlined small>{{ option.text }} ({{ count(formationTotals[option.value]) }})</v-chip>
            </v-chip-group>
            <v-btn-toggle v-model="formationBasis" mandatory dense class="mb-2" aria-label="Template compared with" data-compare="basis">
              <v-btn v-for="basis in bases" :key="basis.value" :value="basis.value" small :data-compare-basis="basis.value">{{ basis.text }}</v-btn>
            </v-btn-toggle>
            <div v-if="observable" class="d-flex align-center flex-wrap mb-2" data-observe="control">
              <v-switch :input-value="observeChoice" label="Observe formations" dense hide-details class="mt-0 mr-4" data-observe="switch" @change="setObserve" />
              <span class="caption text--secondary" data-observe="purpose">{{ observationPurpose }} About {{ observationSize }} as stored for the formations now (an estimate).</span>
              <div v-if="observeMessage" class="caption error--text" role="alert" data-observe="message">{{ observeMessage }}</div>
            </div>
          </div>
          <v-data-table v-keyboard-rows v-guide-anchor="'survey-progress.formations.table'" :headers="formationHeaders" :items="formationList" item-key="id" show-expand single-expand :expanded.sync="formationExpanded" :sort-by.sync="formationsTable.sortBy" :sort-desc.sync="formationsTable.sortDesc" :items-per-page.sync="formationsTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" no-data-text="No formation matches the roles and the scope chosen" @click:row="toggleRow">
            <template #[`item.name`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium">{{ item.name }}</div>
                <div v-if="item.abbreviation" class="caption text--secondary">{{ item.abbreviation }}</div>
              </div>
            </template>
            <template #[`item.systemName`]="{ item }">
              <template v-if="item.system">
                <span class="font-weight-medium">{{ item.system.name }}</span>
                <page-link class="ml-1" :to="linkTo.map(item.system.id)" :name="item.system.name" />
              </template>
              <div v-else class="caption text--secondary">
                <div v-for="reason in item.reasons" :key="reason.kind">{{ reason.message }}</div>
              </div>
            </template>
            <template #[`item.where`]="{ item }">
              <span :class="{ 'text--secondary': item.remote !== true }">{{ item.where }}</span>
            </template>
            <template #[`item.roleLabel`]="{ item }">
              <span :class="['text-no-wrap', { 'text--secondary': item.roles.undetermined }]">{{ item.roleLabel }}</span>
            </template>
            <template #[`item.geo`]="{ item }"><span :class="{ 'text--secondary': !item.geo }">{{ ratingText(item.geo) }}</span></template>
            <template #[`item.xeno`]="{ item }"><span :class="{ 'text--secondary': !item.xeno }">{{ ratingText(item.xeno) }}</span></template>
            <template #[`item.gapOrder`]="{ item }">
              <span :class="['text-no-wrap', { 'text--secondary': item.gapOrder >= 3 }]" :data-compare-gap="item.id" :data-compare-order="item.gapOrder"><span v-for="(part, index) in item.gapParts" :key="index" :data-figure="part.role">{{ part.text }}</span></span>
            </template>
            <template #[`item.observedSort`]="{ item }">
              <div :data-observed="item.id" :data-observed-state="item.observed.state">
                <div class="font-weight-medium" data-observed-headline>{{ item.observed.headline }}</div>
                <div class="caption text--secondary" data-observed-summary>{{ item.observed.summary }}</div>
              </div>
            </template>
            <template #expanded-item="{ headers, item }">
              <td :colspan="headers.length" class="py-3" data-compare="detail" :data-compare-formation="item.id">
                <div v-if="item.observed" class="mb-2" data-observed-detail :data-observed-formation="item.id" :data-observed-state="item.observed.state">
                  <div class="font-weight-medium" data-observed-headline>{{ item.observed.headline }}</div>
                  <div v-for="(line, index) in item.observed.details" :key="index" class="caption text--secondary" data-observed-line>{{ line }}</div>
                </div>
                <div class="font-weight-medium" data-compare-template :data-compare-template-id="compareOf(item).template.id">{{ basisText(compareOf(item).which) }}: <span v-for="(part, index) in templateOf(compareOf(item).template)" :key="index" :data-figure="part.role">{{ part.text }}</span></div>
                <div class="caption text--secondary mb-2" data-compare-identity :data-compare-same="String(compareOf(item).identity.sameTemplate)">{{ identityLabel(compareOf(item)) }}</div>
                <div v-if="compareOf(item).state !== 'compared'" class="mb-2" data-compare-none :data-compare-state="compareOf(item).state">{{ noComparison(compareOf(item)) }}</div>
                <v-simple-table v-else dense class="mb-2" data-compare-classes>
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th class="text-right">Actual</th>
                      <th class="text-right">Intended</th>
                      <th class="text-right">Short</th>
                      <th class="text-right">Over</th>
                      <th class="text-right">Actual mass (t)</th>
                      <th class="text-right">Intended mass (t)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in compareOf(item).classes" :key="row.classId" data-compare-class :data-compare-class-id="row.classId" :data-compare-status="row.status">
                      <td>{{ row.className || `Class ${row.classId}` }}<span v-if="row.sto" class="caption text--secondary"> · STO</span></td>
                      <td class="text-right" data-compare-cell="actual">{{ unitsText(row.actual) }}</td>
                      <td class="text-right" data-compare-cell="intended">{{ unitsText(row.intended) }}</td>
                      <td class="text-right" data-compare-cell="short">{{ unitsText(row.deficit) }}</td>
                      <td class="text-right" data-compare-cell="over">{{ unitsText(row.excess) }}</td>
                      <td class="text-right" data-compare-cell="mass-actual">{{ massText(row.actualMass) }}</td>
                      <td class="text-right" data-compare-cell="mass-intended">{{ massText(row.intendedMass) }}</td>
                    </tr>
                  </tbody>
                </v-simple-table>
                <div class="caption">
                  <span data-figure="mass-actual">{{ massText(compareOf(item).actualMass.value) }} t</span> actual<span v-if="compareOf(item).state === 'compared'">, <span data-figure="mass-intended">{{ massText(compareOf(item).intendedMass.value) }} t</span> intended</span>
                </div>
                <div class="caption" data-compare="carry">
                  <div data-compare-carry="now" :data-compare-fit="compareOf(item).carry.now.kind">Now: <span v-for="(part, index) in carryOf(compareOf(item).carry.now)" :key="index" :data-figure="part.role">{{ part.text }}</span></div>
                  <div v-if="compareOf(item).state === 'compared'" data-compare-carry="intended" :data-compare-fit="compareOf(item).carry.intended.kind">At the intended mass: <span v-for="(part, index) in carryOf(compareOf(item).carry.intended)" :key="index" :data-figure="part.role">{{ part.text }}</span></div>
                </div>
                <div v-if="compareOf(item).state === 'compared'" class="caption" data-compare="obsolete" :data-compare-flag="String(compareOf(item).obsolescence.flag)" :data-compare-review="String(compareOf(item).obsolescence.review)">{{ obsolescenceLabel(compareOf(item).obsolescence) }}</div>
                <div v-if="item.organisation" class="caption mt-2" data-organisation :data-organisation-formation="item.id">
                  <div v-for="line in organisationOf(item.organisation)" :key="line.key" :data-organisation-line="line.key">{{ line.text }}</div>
                </div>
              </td>
            </template>
          </v-data-table>
          <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice>
            {{ count(formationTotals.formations) }} {{ remoteOnly ? (formationTotals.formations === 1 ? 'formation in scope (remote, or at a colony the save does not hold)' : 'formations in scope (remote, or at a colony the save does not hold)') : (formationTotals.formations === 1 ? 'formation' : 'formations') }}, {{ count(formationTotals.placed) }} {{ formationTotals.placed === 1 ? 'is' : 'are' }} in a system the race has named and {{ count(formationTotals.unplaced) }} {{ formationTotals.unplaced === 1 ? 'has' : 'have' }} none. In the whole race {{ count(formationTotals.remote) }} {{ formationTotals.remote === 1 ? 'is' : 'are' }} remote, {{ count(formationTotals.atColonies) }} at colonies{{ formationTotals.remoteUnknown ? ` and ${count(formationTotals.remoteUnknown)} at a colony the save does not hold` : '' }}.
          </div>
          <div v-if="observationKey" class="px-4 pb-3 pt-2 caption text--secondary" data-observe="note">{{ observationRule }} <span data-observe="record">{{ observationNote }}</span></div>
        </v-card>
      </template>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import { chartTheme, withAlpha } from '../components/charts/theme'
import { activeAppearance } from '../utilities/appearance'
import SectionGuide from '../components/guide/SectionGuide.vue'
import ProbeComparison from '../components/exploration/ProbeComparison.vue'
import ProbeCoverage from '../components/exploration/ProbeCoverage.vue'
import SystemMap from '../components/exploration/SystemMap.vue'
import SurveyPolicy from '../components/exploration/SurveyPolicy.vue'
import SurveyQueue from '../components/exploration/SurveyQueue.vue'
import LoadState from '../components/page/LoadState.vue'
import PageLink from '../components/page/PageLink.vue'
import ProvenanceMark from '../components/page/ProvenanceMark.vue'
import StatTiles from '../components/page/StatTiles.vue'
import PageSection from '../components/page/PageSection.vue'
import countFormat from '../mixins/count-format'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import loadState from '../mixins/load-state'
import persistedView, { tableView } from '../mixins/persisted-view'
import { systemBodyName } from '../utilities/aurora'
import { cleanQuery, linkTo, place, queryId } from '../utilities/deep-links'
import { SURVEY_PROGRESS_TOPICS } from '../utilities/guide/survey-progress'
import { loadJumpLinks } from '../utilities/jump-graph'
import { tracked } from '../utilities/load-tracking'
import { NOT_LEARNT, roundToDecimal } from '../utilities/math'
import { navalAdminChain } from '../utilities/minerals'
import { loadNavalAdmins } from '../utilities/naval-admins'
import { sortNullLast } from '../utilities/production'
import { failureWords, isAvailable, isUnlearnt, sumLearnt, sumResults, unavailable, valueOrNull } from '../utilities/provenance'
import { bodyPointsSql, fleetSurveyRate, groundCommandMultipliers, groundSurveyRate, loadGroundCommand, loadSurveyShips } from '../utilities/survey'
import { surveyCoverage, surveyKind } from '../utilities/survey-queue'
import { loadSurveyOrders } from '../utilities/survey-queue-data'
import { surveyDays } from '../utilities/survey-eta'
import { decodeOrderPolicy, loadOrderPolicy } from '../utilities/order-explainer'
import { surveyDecision, surveyStanding } from '../utilities/survey-policy'
import { formationRows, remoteOnlyView, REMOTE_DEFINITION, ROLE_OPTIONS, rolesView, rowTotals, selectRows } from '../utilities/remote-formations'
import { loadGroundFormations, loadTroopBays } from '../utilities/ground-formations'
import { organisationLines } from '../utilities/ground-organisation'
import { durationText, bytesText } from '../utilities/history'
import { gameDateText } from '../utilities/history-milestones'
import { observationEstimate, observedKinds, readObservations, readOpenSave, saveObservationChoice } from '../utilities/observations'
import { OBSERVATION_PURPOSE, OBSERVATION_RULE, observationRows, observationText, readObservationRecord, recordNote } from '../utilities/observation-view'
import { BASES, basisView, carryParts, compareFormation, gapOf, identityText, noComparisonText, obsolescenceText, templateParts } from '../utilities/formation-composition'
import { candidatesOf, candidateText, colonyGeoTeams, colonyXenoTeams, constructBodies, deploymentTotals, liftText, loadConstructSites, loadRuinSites, rolesView as deployRolesView, ROLE_CHOICES, ruinTargets, selectDeployments, specialistRows, STATE_CHOICES, statesView as deployStatesView, targetRows, geoTargets } from '../utilities/specialist-deployments'
import { constructBonus } from '../utilities/map-features'
import { loadXenoColonies, xenoLedgerRows, XENOARCHAEOLOGY_BONUS } from '../utilities/xenoarchaeology'
import { forecastRows, loadRecoveryElements } from '../utilities/ruin-forecast'

const INPUT_LABELS = {
  game: 'the game settings',
  systems: 'the known systems',
  bodies: 'the unsurveyed bodies',
  links: 'the jump points',
  ships: 'the survey ships',
  orders: 'fleet orders',
  policy: 'standing and conditional orders',
  groundSurveys: 'ground surveys',
  formations: 'the ground formations',
  groundCommanders: 'the ground survey commanders',
  ruinSites: 'the known ruins',
  constructSites: 'the ancient constructs',
  troopBays: 'the troop ships',
  navalAdmins: 'naval admin commands',
  observationRead: 'the formations observed',
  xenoCommanders: 'the xenoarchaeology commanders',
  xenoColonies: 'the artifacts and xenoarchaeology research of the colonies',
  recoveryElements: 'the construction formations at the ruins',
}
// FCT_SystemBody.GroundMineralSurvey, as the Minerals page labels it.
const POTENTIAL = { 1: 'Minimal', 2: 'Low', 3: 'Good', 4: 'High', 5: 'Excellent' }
const PAGE_SIZES = [15, 30, -1]
// The ground survey of a colony with no formation of the race.
const NO_TEAM = Object.freeze({ units: 0, base: 0, formations: Object.freeze([]), unknown: Object.freeze([]) })
const STATE_STYLE = { idle: { icon: 'mdi-sleep', color: 'warning' }, busy: { icon: 'mdi-hammer-wrench', color: 'success' }, embarked: { icon: 'mdi-ferry', color: '' }, unresolved: { icon: 'mdi-help-circle-outline', color: '' }, unknown: { icon: 'mdi-help-rhombus-outline', color: '' } }
const TARGET_STATUS = { worked: 'A formation is working here', unstaffed: 'No formation here', 'no-colony': 'No colony yet' }
// The construct column sorts active first, then inactive, then no construct.
const CONSTRUCT_ORDER = { active: 0, inactive: 1 }
// The order the forecast's state column sorts by, and the words of each state.
const FORECAST_STATES = { found: ['Builders not identified', 0], identified: ['Identified', 1], used: ['Exhausted', 2], inactive: ['Not active', 3], active: ['Active', 4], unknown: ['Not stored', 5] }

export default {
  name: 'SurveyProgressPage',
  components: { LoadState, PageLink, PageSection, ProbeComparison, ProbeCoverage, ProvenanceMark, SectionGuide, StatTiles, SurveyPolicy, SurveyQueue, SystemMap },
  deferRaceLink: true,
  mixins: [
    countFormat,
    deepLink,
    guideTopics,
    loadState(INPUT_LABELS),
    persistedView({
      showSurveyed: { key: 'surveyShowSurveyed', default: false },
      search: { key: 'surveySearch', default: '', scope: 'race' },
      systemsTable: tableView('surveySystemsTable', { sortBy: ['remaining'], sortDesc: [true], itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }),
      fleetsTable: tableView('surveyFleetsTable', {}),
      groundTable: tableView('surveyGroundTable', {}),
      remoteRoles: rolesView,
      remoteOnly: remoteOnlyView,
      formationsTable: tableView('surveyFormationsTable', { sortBy: ['systemName'], sortDesc: false, itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }),
      formationBasis: basisView,
      deployRoles: deployRolesView,
      deployStates: deployStatesView,
      deployUnstaffed: { key: 'deployUnstaffedOnly', scope: 'race', default: false },
      deployTable: { ...tableView('surveyDeployTable', { sortBy: ['stateOrder'], sortDesc: false, itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }), scope: 'race' },
      targetsTable: { ...tableView('surveyTargetsTable', { sortBy: ['name'], sortDesc: false, itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }), scope: 'race' },
      xenoTable: { ...tableView('surveyXenoTable', { sortBy: ['artifactSort'], sortDesc: true, itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }), scope: 'race' },
      forecastTable: { ...tableView('surveyForecastTable', { sortBy: ['stateOrder'], sortDesc: false, itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }), scope: 'race' },
    }),
  ],
  data() {
    return {
      guideTopics: SURVEY_PROGRESS_TOPICS,
      observeChoice: false,
      observeMessage: '',
      observationRule: OBSERVATION_RULE,
      observationPurpose: OBSERVATION_PURPOSE,
      pageSizes: PAGE_SIZES,
      forecastParts: ['cycle', 'year', 'wait'],
      expanded: [],
      page: 1,
      selectedSystemId: null,
      queueFleetId: null,
      formationSystem: null,
      formationsPending: false,
      deployExpanded: [],
      formationExpanded: [],
      bases: BASES,
      revealPending: false,
      linkTo,
      place,
    }
  },
  computed: {
    ...mapGetters(['config', 'database', 'GameID', 'RaceID', 'StartYear', 'racePrefix', 'campaignId']),

    appearance() {
      return activeAppearance()
    },

    theme() {
      return chartTheme(this.appearance)
    },

    colors() {
      const { geological, gravitational, both } = this.appearance.survey

      return { geo: geological, grav: gravitational, both, done: withAlpha(this.theme.inkMuted, 0.45) }
    },

    mapLegend() {
      return [
        { key: 'both', label: 'Both surveys left', color: this.colors.both },
        { key: 'grav', label: 'Gravitational left', color: this.colors.grav },
        { key: 'geo', label: 'Geological left', color: this.colors.geo },
        { key: 'done', label: 'Fully surveyed', color: this.colors.done },
      ]
    },

    // The game's survey speed in percent; null while the game settings are not known, which leaves the rates unavailable.
    surveySpeed() {
      return this.game ? this.game.SurveySpeed : null
    },

    // One row per survey fleet with its geological and gravitational points a day: `geo` and `grav` are provenance results (utilities/provenance.js) and `geoRate` and `gravRate` their values, null when unavailable.
    fleetRows() {
      const { surveySpeed: speed, navalAdmins } = this
      const fleets = {}

      this.ships.forEach((ship) => {
        const fleet = (fleets[ship.FleetID] = fleets[ship.FleetID] || { FleetID: ship.FleetID, FleetName: ship.FleetName, SystemID: ship.SystemID, SystemName: ship.SystemName, NavalAdminCommandID: ship.NavalAdminCommandID, Moving: ship.Moving, ships: [] })

        fleet.ships.push(ship)
      })

      return Object.values(fleets).map((fleet) => {
        const ships = fleet.ships.slice().sort((a, b) => a.ShipID - b.ShipID)
        const { bonus: admin, unknown: adminGap } = navalAdminChain(navalAdmins, fleet.SystemID, fleet.NavalAdminCommandID)
        const geo = fleetSurveyRate(ships, 'geo', { speed, admin, adminGap })
        const grav = fleetSurveyRate(ships, 'grav', { speed, admin, adminGap })
        const orders = this.orders.filter((order) => order.FleetID === fleet.FleetID)
        const decoded = decodeOrderPolicy(this.policy, fleet.FleetID, { queueLength: orders.length })

        return {
          ...fleet,
          shipNames: ships.map((ship) => (ship.MothershipID ? `${ship.ShipName} (embarked)` : ship.ShipName)).join(', '),
          geo,
          grav,
          geoRate: valueOrNull(geo),
          gravRate: valueOrNull(grav),
          audit: decoded.shape === 'rules' ? surveyDecision(decoded) : null,
          queueLength: orders.length,
          orders,
          surveys: orders.filter(surveyKind).length,
          activity: this.activity(orders, decoded),
        }
      }).sort((a, b) => a.FleetName.localeCompare(b.FleetName))
    },

    queueFleet() {
      return this.fleetRows.find((fleet) => fleet.FleetID === this.queueFleetId)
    },

    coverage() {
      return surveyCoverage(this.systemRows, this.orders)
    },

    bodiesBySystem() {
      const bySystem = {}

      this.bodies.forEach((body) => {
        ;(bySystem[body.SystemID] = bySystem[body.SystemID] || []).push({ ...body, name: systemBodyName(body) })
      })

      return bySystem
    },

    // Computed values are read once, outside the loop: each read inside it would subscribe this property to every dependency of theirs again, which is every unsurveyed body.
    systemRows() {
      const { fleetRows, bodiesBySystem } = this

      return this.systems.map((system) => {
        const fleets = fleetRows.filter((fleet) => fleet.SystemID === system.SystemID)
        const gravPoints = Math.max(0, system.Locations - system.LocationsSurveyed) * system.PointsPerLocation
        const geoPoints = system.GeoPoints || 0
        const etaUnknown = Boolean(gravPoints || geoPoints) && fleets.some((fleet) => fleet.geoRate === null || fleet.gravRate === null)
        const eta = gravPoints || geoPoints ? (etaUnknown ? null : surveyDays(gravPoints, geoPoints, fleets)) : null

        return {
          ...system,
          gravPoints,
          geoPoints,
          remaining: gravPoints + geoPoints,
          gravShare: system.Locations ? system.LocationsSurveyed / system.Locations : 1,
          geoShare: system.Bodies ? system.BodiesSurveyed / system.Bodies : 1,
          gravSort: system.Locations ? system.LocationsSurveyed / system.Locations : 1,
          geoSort: system.Bodies ? system.BodiesSurveyed / system.Bodies : 1,
          fleetsHere: fleets.map((fleet) => fleet.FleetName),
          shipsHere: fleets.length,
          eta,
          etaUnknown,
          etaSort: eta ?? Infinity,
          unsurveyedBodies: bodiesBySystem[system.SystemID] || [],
        }
      })
    },

    visibleSystems() {
      const search = (this.search || '').toLowerCase()

      return this.systemRows.filter((system) => (this.showSurveyed || system.remaining > 0 || system.SystemID === this.selectedSystemId) && (!search || system.Name.toLowerCase().includes(search)))
    },

    // Surveyed systems first, so the ones with work left draw on top.
    mapNodes() {
      const maxRemaining = Math.max(...this.systemRows.map((system) => system.remaining), 1)

      return this.systemRows.map((system) => {
        const status = system.gravPoints && system.geoPoints ? 'both' : system.gravPoints ? 'grav' : system.geoPoints ? 'geo' : 'done'

        return {
          ...system,
          size: system.remaining ? 5 + 9 * Math.sqrt(system.remaining / maxRemaining) : 3.5,
          color: this.colors[status],
          ring: system.shipsHere ? this.theme.ink : null,
          label: system.remaining > 0 || system.shipsHere > 0,
          title: `${system.Name}: ${system.remaining ? `${this.count(system.remaining)} survey points left` : 'fully surveyed'}${system.shipsHere ? `, ${system.fleetsHere.join(', ')}` : ''}`,
        }
      }).sort((a, b) => a.remaining - b.remaining)
    },

    // The effective Survey multiplier of each formation that has a commander (`groundCommandMultipliers`), as a map from the formation's id: the commander's bonus cut to the capacity of the formation's headquarters, times what the commanders above at the same colony pass down. A formation with no commander is not in it and counts as 1; one whose multiplier the save does not settle is null.
    commanderMultipliers() {
      return this.groundCommanders ? groundCommandMultipliers(this.groundCommanders) : null
    },

    // The geosurvey units, rating and formations of each colony, from the model's formations (`colonyGeoTeams`), so a colony's ground survey rate and the specialist list use the same ratings.
    colonyTeams() {
      return this.formations ? colonyGeoTeams(this.formations, this.commanderMultipliers) : null
    },

    // The effective Xenoarchaeology multiplier of each formation that has a commander, as `commanderMultipliers` gives the Survey one, over the commanders' Xenoarchaeology bonus (16).
    xenoMultipliers() {
      return this.xenoCommanders ? groundCommandMultipliers(this.xenoCommanders) : null
    },

    // The xenoarchaeology rating and formations of each colony (`colonyXenoTeams`), the rating the research ledger and the ruin forecast read.
    colonyXeno() {
      return this.formations ? colonyXenoTeams(this.formations, this.xenoMultipliers) : null
    },

    // The research ledger's colonies (`xenoLedgerRows`) with the keys their columns sort by, a figure that is not known sorting below every known one.
    xenoRows() {
      if (!this.xenoColonies) {
        return null
      }

      const sortOf = (result) => (result && result.status !== 'unavailable' ? result.value : -1)

      return xenoLedgerRows(this.xenoColonies, this.colonyXeno).map((row) => ({ ...row, constructOrder: row.construct ? CONSTRUCT_ORDER[this.constructState(row.construct)] : 3, ratingSort: row.rating ?? -1, constructSort: sortOf(row.constructRate), shareSort: sortOf(row.share), artifactSort: row.artifacts, studySort: sortOf(row.artifactRate) }))
    },

    // The forecast of the race's known ruins and of the ancient constructs on its colony bodies (`forecastRows`), each row with the cells the table draws and the keys its columns sort by; null until the ruins or the colonies have been read.
    forecast() {
      if (!this.ruinSites && !this.xenoColonies) {
        return null
      }

      const rows = forecastRows({ ruins: this.ruinSites, ledger: this.xenoRows, teams: this.colonyXeno, recovery: this.recoveryElements })

      return rows.map((row) => {
        const cells = this.forecastCells(row)
        const waitSort = row.identify?.wait === null && isUnlearnt(row.dig.time) ? NOT_LEARNT : cells.wait.value < 0 ? null : cells.wait.value

        return { ...row, cells, stateOrder: FORECAST_STATES[row.state][1], colonyCount: row.colonies.length, cycleSort: cells.cycle.value, yearSort: cells.year.value, waitSort }
      })
    },

    ruinTotal() {
      if (!this.ruinSites) return null

      const results = this.forecast.filter((site) => site.dig).map((site) => site.dig.left)

      if (!results.length) return null

      return { result: sumLearnt({ rule: 'map.ruinInstallations', results }), hidden: results.filter(isUnlearnt).length, sites: results.length }
    },

    forecastHeaders() {
      return [
        { text: 'Site', value: 'name' },
        { text: 'State', value: 'stateOrder' },
        { text: 'Colonies of the race', value: 'colonyCount' },
        { text: 'A cycle', value: 'cycleSort', align: 'end' },
        { text: 'A year', value: 'yearSort', align: 'end' },
        { text: 'Mean wait or time to dig', value: 'waitSort', align: 'end' },
      ]
    },

    xenoHeaders() {
      return [
        { text: 'Colony', value: 'name' },
        { text: 'Ancient construct', value: 'constructOrder' },
        { text: 'Xenoarchaeology', value: 'ratingSort', align: 'end' },
        { text: 'Construct RP / year', value: 'constructSort', align: 'end' },
        { text: 'Share for artifacts', value: 'shareSort', align: 'end' },
        { text: 'Artifacts held', value: 'artifactSort', align: 'end' },
        { text: 'Artifact RP / year', value: 'studySort', align: 'end' },
      ]
    },

    groundRows() {
      const { colonyTeams: teams } = this

      return this.groundSurveys.map((row) => {
        const team = row.PopulationID ? (teams ? teams.get(row.PopulationID) || NO_TEAM : null) : NO_TEAM
        const teamUnknown = team === null || team.unknown.length > 0
        const rate = groundSurveyRate(teamUnknown ? null : team.formations, this.surveySpeed)
        const perDay = valueOrNull(rate)
        const remaining = Math.max(0, row.PointsRequired - row.PointsDone)
        const eta = perDay > 0 ? remaining / perDay : null

        return {
          ...row,
          Units: team ? team.units : 0,
          rate,
          PointsPerDay: perDay,
          rateUnknown: rate.status === 'unavailable' && ((team !== null && team.units > 0) || teamUnknown),
          name: row.SystemBodyName ? `${row.SystemName} · ${row.SystemBodyName}` : systemBodyName(row, { Name: row.SystemName }),
          progress: row.PointsRequired > 0 ? row.PointsDone / row.PointsRequired : 0,
          progressSort: row.PointsRequired > 0 ? row.PointsDone / row.PointsRequired : 0,
          eta,
          etaSort: eta ?? Infinity,
        }
      })
    },

    // Only surveyed ruins are targets. An unsurveyed colony may have work (`unseen`); an unread list leaves every colony in doubt.
    deployment() {
      if (!this.formations) {
        return null
      }

      const ruins = this.ruinSites ? ruinTargets(this.ruinSites) : { targets: [], states: null, unseen: null }
      const constructs = this.constructSites ? constructBodies(this.constructSites) : null

      return Object.freeze({ ...specialistRows(this.formations, { geo: geoTargets(this.groundRows), xeno: ruins.targets, unseen: ruins.unseen, constructs }, this.troopBays.troops), ruinStates: ruins.states })
    },

    deployTotals() {
      return this.deployment ? deploymentTotals(this.deployment.rows, this.deployment.others, this.deployment.index) : null
    },

    // The ruin counts the targets rest on, as a sentence, or that the ruins could not be read.
    ruinSummary() {
      const states = this.deployment ? this.deployment.ruinStates : null

      if (!states) {
        return 'The ruins of the race could not be read from this save, so no xenoarchaeology target is listed and the activity of a xenoarchaeology formation at a colony is not known.'
      }

      return `Of the ruins on the surveyed bodies, ${this.count(states.found)} await identification of their builders, ${this.count(states.identified)} have been identified and ${this.count(states.used)} have no installations left.`
    },

    deployList() {
      return this.deployment ? selectDeployments(this.deployment.rows, { roles: this.deployRoles, states: this.deployStates }) : []
    },

    // The targets in the roles on, with only those no formation works when asked.
    targetList() {
      if (!this.deployment) {
        return []
      }

      return targetRows(this.deployment.index, this.deployment.rows).filter((row) => this.deployRoles.includes(row.role) && (!this.deployUnstaffed || row.status !== 'worked'))
    },

    roleChoices() {
      return ROLE_CHOICES
    },

    stateChoices() {
      return STATE_CHOICES
    },

    deployHeaders() {
      return [
        { text: 'Formation', value: 'name' },
        { text: 'State', value: 'stateOrder' },
        { text: 'System', value: 'systemName' },
        { text: 'Role', value: 'roleLabel' },
        { text: 'Geological', value: 'geo', align: 'end' },
        { text: 'Xenoarchaeology', value: 'xeno', align: 'end' },
        { text: 'Mass (t)', value: 'mass', align: 'end' },
        { text: 'Candidates', value: 'candidateSort' },
        { text: 'Troop lift', value: 'liftSort' },
        { text: '', value: 'data-table-expand' },
      ]
    },

    targetHeaders() {
      return [
        { text: 'Target', value: 'name' },
        { text: 'Kind', value: 'roleLabel' },
        { text: 'Colony', value: 'colonyName' },
        { text: 'Work left', value: 'left', align: 'end' },
        { text: 'Formations busy', value: 'busy', align: 'end' },
        { text: 'Idle with the role', value: 'idle', align: 'end' },
        { text: 'Status', value: 'status' },
      ]
    },

    // Every formation once (`formationRows`), whatever the table shows.
    formationAll() {
      return this.formations ? Object.freeze(formationRows(this.formations)) : []
    },

    // The rows in the scope chosen: the roles on, the remote ones only if asked, and the system a link named.
    formationList() {
      const rows = selectRows(this.formationAll, { roles: this.remoteRoles, remoteOnly: this.remoteOnly })

      return (this.formationSystem === null ? rows : rows.filter((row) => row.system && row.system.id === this.formationSystem)).map((row) => ({ ...row, gapParts: this.formationCompared.get(row.id).gap.parts, gapOrder: this.formationCompared.get(row.id).gap.order, ...(this.observationKey ? this.observedFields(row.id) : {}) }))
    },

    // The observation of a formation is offered for a player race of a settled campaign and branch.
    observable() {
      return !!this.campaignId && !!this.branchId && !!this.RaceID && !this.$store.state.RaceNPR
    },

    branchId() {
      const settled = this.$store.getters['history/campaign']

      return settled ? settled.branchId : null
    },

    // Whether the race is observed: a player race of a settled branch with the choice on.
    observing() {
      return this.observable && !!this.observeChoice
    },

    // What changes the record the page reads: the choice, the branch, the race, and the recorder having written (its pass is asked for at the switch). Null while the race is not observed.
    observationKey() {
      return this.observing ? `${this.campaignId}|${this.branchId}|${this.RaceID}|${this.$store.state.history.revision}` : null
    },

    // The branch's file as it stands: { status: 'ok', record } (record null while the race has none), { status: 'unavailable', reason }, or null while the race is not observed. Derived, never copied, so it is the file the recorder last wrote.
    observationFile() {
      return this.observationKey ? readObservationRecord(this.campaignId, this.branchId, this.RaceID, 'formation') : null
    },

    // What the record says of each formation of the open save, by id; a formation is unread while the record or the open save could not be read.
    observationStates() {
      const usable = this.observationFile && this.observationFile.status === 'ok' && this.observationRead && this.observationRead.objects

      return observationRows(usable ? this.observationFile.record : null, usable ? this.observationRead.objects : null, usable ? this.observationRead.open : null)
    },

    // Why the record or the open save cannot be compared, or the account of the record.
    observationNote() {
      const file = this.observationFile

      if (!file) {
        return ''
      }

      if (file.status !== 'ok') {
        return `The observation record cannot be read (${file.reason}), so no span is shown and nothing is written to it.`
      }

      if (this.observationRead && this.observationRead.failed) {
        return `The open save could not be read for the observation (${failureWords(this.observationRead.failed)}).`
      }

      if (this.observationRead && this.observationRead.objects && !this.observationRead.open) {
        return 'The game time of the open save could not be read for the observation, so nothing is compared.'
      }

      return recordNote(file.record, { date: this.observedDate, duration: durationText })
    },

    // The size the record would take for the formations the open save holds now: every formation of the race, since the recorder reads them all whatever the table shows (`remoteOnly`, the roles and the system).
    observationSize() {
      return bytesText(observationEstimate({ objects: this.formationAll.length }))
    },

    // Every formation's comparison with the template chosen (`formationBasis`) and the short statement the table gives it, by formation id.
    formationCompared() {
      const compared = new Map()

      if (this.formations) {
        this.formations.formations.forEach((node) => {
          const comparison = compareFormation(node, this.formationBasis, this.troopBays.troops)

          compared.set(node.id, { comparison, gap: gapOf(comparison) })
        })
      }

      return compared
    },

    formationTotals() {
      return this.formations ? rowTotals(this.formations, { remoteOnly: this.remoteOnly }) : null
    },

    formationSystemName() {
      const row = this.formationAll.find((item) => item.system && item.system.id === this.formationSystem)

      return `System ${row ? row.system.name : this.formationSystem}`
    },

    // The roles the chips offer: one for formations with no role to count them under only where there are some.
    roleOptions() {
      return ROLE_OPTIONS.filter((option) => option.value !== 'unknown' || this.formationTotals.unknown > 0)
    },

    remoteDefinition() {
      return REMOTE_DEFINITION
    },

    formationHeaders() {
      return [
        { text: 'Formation', value: 'name' },
        { text: 'System', value: 'systemName' },
        { text: 'Held by', value: 'heldBy' },
        { text: 'Where', value: 'where' },
        { text: 'Role', value: 'roleLabel' },
        { text: 'Geological', value: 'geo', align: 'end' },
        { text: 'Xenoarchaeology', value: 'xeno', align: 'end' },
        { text: 'Against template', value: 'gapOrder' },
        ...(this.observationKey ? [{ text: 'Observed', value: 'observedSort' }] : []),
        { text: '', value: 'data-table-expand', sortable: false },
      ]
    },

    tiles() {
      const systems = this.systemRows
      const done = systems.filter((system) => !system.remaining).length
      const grav = systems.filter((system) => system.gravPoints > 0)
      const geo = systems.filter((system) => system.geoPoints > 0)
      const locations = grav.reduce((sum, system) => sum + system.Locations - system.LocationsSurveyed, 0)
      const bodies = geo.reduce((sum, system) => sum + system.unsurveyedBodies.length, 0)
      const geoRate = valueOrNull(sumResults({ rule: 'survey.geoRate', results: this.fleetRows.map((fleet) => fleet.geo) }))
      const gravRate = valueOrNull(sumResults({ rule: 'survey.gravRate', results: this.fleetRows.map((fleet) => fleet.grav) }))
      const idle = this.fleetRows.filter((fleet) => fleet.activity.idle).length

      return [
        {
          label: 'Systems fully surveyed',
          hook: 'systems-surveyed',
          value: `${done} of ${systems.length}`,
          note: systems.length - done ? `${systems.length - done} with work left` : 'Every known system is done',
          icon: systems.length - done ? null : 'mdi-check-circle',
          iconColor: 'success',
        },
        {
          label: 'Gravitational survey left',
          hook: 'grav-left',
          value: locations ? `${this.count(locations)} locations` : 'None',
          note: locations ? `${this.count(grav.reduce((sum, system) => sum + system.gravPoints, 0))} points in ${grav.length} ${grav.length === 1 ? 'system' : 'systems'}` : 'Every jump point in known systems found',
        },
        {
          label: 'Geological survey left',
          hook: 'geo-left',
          value: bodies ? `${this.count(bodies)} bodies` : 'None',
          note: bodies ? `${this.count(geo.reduce((sum, system) => sum + system.geoPoints, 0))} points in ${geo.length} ${geo.length === 1 ? 'system' : 'systems'}` : 'Every body has been surveyed',
        },
        {
          label: 'Survey capacity',
          hook: 'capacity',
          value: `${this.fleetRows.length} ${this.fleetRows.length === 1 ? 'fleet' : 'fleets'}`,
          note: `${geoRate === null ? 'Unknown' : this.count(geoRate)} geological and ${gravRate === null ? 'unknown' : this.count(gravRate)} gravitational points a day${idle ? `; ${idle} idle` : ''}`,
          icon: idle ? 'mdi-sleep' : null,
          iconColor: 'warning',
        },
      ]
    },

    systemHeaders() {
      return [
        { text: 'System', value: 'Name' },
        { text: 'Gravitational', value: 'gravSort' },
        { text: 'Points left', value: 'gravPoints', align: 'end' },
        { text: 'Geological', value: 'geoSort' },
        { text: 'Points left', value: 'geoPoints', align: 'end' },
        { text: 'Survey fleets here', value: 'shipsHere' },
        { text: 'Survey time', value: 'etaSort', align: 'end' },
        { text: '', value: 'data-table-expand' },
      ]
    },

    fleetHeaders() {
      return [
        { text: 'Fleet', value: 'FleetName' },
        { text: 'System', value: 'SystemName' },
        { text: 'Geological pts / day', value: 'geoRate', align: 'end' },
        { text: 'Gravitational pts / day', value: 'gravRate', align: 'end' },
        { text: 'Doing', value: 'activity', sortable: false },
        { text: 'Fallback policy', value: 'policy', sortable: false },
        { text: '', value: 'data-table-expand', sortable: false },
      ]
    },

    groundHeaders() {
      return [
        { text: 'Body', value: 'name' },
        { text: 'Potential', value: 'Potential' },
        { text: 'Progress', value: 'progressSort' },
        { text: 'Teams (units)', value: 'Units', align: 'end' },
        { text: 'Points / day', value: 'PointsPerDay', align: 'end' },
        { text: 'Time left', value: 'etaSort', align: 'end' },
      ]
    },

    selectedSystem() {
      return this.systems.find((system) => system.SystemID === this.selectedSystemId) || null
    },

    linkQuery() {
      return cleanQuery({ system: this.selectedSystemId, formations: this.formationSystem })
    },

    linkLabel() {
      return this.selectedSystem && this.selectedSystem.Name
    },
  },
  watch: {
    // A system a link names is shown once the reads have it.
    systemRows() {
      this.revealLinked()
    },
    formationAll() {
      this.revealFormations()
    },
    // The panel is drawn only once every input has arrived: a link that named a system's formations is retried then.
    ready() {
      this.revealFormations()
    },
    // The choice follows the race and campaign the page shows.
    racePrefix: {
      immediate: true,
      handler(prefix) {
        this.queueFleetId = null
        this.observeMessage = ''
        this.observeChoice = prefix ? observedKinds(this.config.store, this.campaignId, this.RaceID).includes('formation') : false
      },
    },
  },
  methods: {
    applyLink(query) {
      this.selectedSystemId = queryId(query.system)
      this.formationSystem = queryId(query.formations)
      this.formationsPending = this.formationSystem !== null
      this.revealPending = this.selectedSystemId !== null

      if (this.revealPending) {
        this.revealLinked()
      } else {
        this.expanded = []
      }

      this.revealFormations()
    },

    // Brings the formations table into view once it has rows and the page draws it, for a link that named a system's formations, with its title and filters below the fixed app bar. The link stays pending until the panel exists, and then scrolls once.
    revealFormations() {
      if (this.formationsPending && this.formationAll.length && this.ready) {
        this.$nextTick(() => {
          // The section as drawn: in place, in the section grid, or nowhere while it is hidden (components/page/PageSection.vue).
          const element = this.$refs.formationsPanel ? this.$refs.formationsPanel.element() : null

          if (this.formationsPending && element) {
            this.formationsPending = false
            this.$vuetify.goTo(element)
          }
        })
      }
    },

    // A formation's comparison with the template chosen as the intent (`formationCompared`).
    compareOf(item) {
      return this.formationCompared.get(item.id).comparison
    },

    // A mass in tonnes, with the decimals it has; a mass the save does not give is unknown.
    massText(value) {
      return value === null ? 'Unknown' : Number.isInteger(value) ? this.count(value) : this.count(value, 2)
    },

    // The words of a comparison that is not made, of a template's obsolescence and of a troop fit.
    noComparison(comparison) {
      return noComparisonText(comparison)
    },

    obsolescenceLabel(obsolescence) {
      return obsolescenceText(obsolescence)
    },

    carryOf(fit) {
      return carryParts(fit, this.count)
    },

    // The text of a count that may not be known.
    unitsText(value) {
      return value === null ? 'Unknown' : this.count(value)
    },

    // The template as the module names it.
    templateOf(template) {
      return templateParts(template)
    },

    // The lines of a formation's organisation: the game's role, symbol and echelon and the naming of its original template.
    organisationOf(organisation) {
      return organisationLines(organisation)
    },

    // The name of a basis the comparison is made against.
    basisText(which) {
      return this.bases.find((basis) => basis.value === which).text
    },

    identityLabel(comparison) {
      return identityText(comparison)
    },

    // The icon and colour of a state, the words of a target's status and of a colony, and the work left on a target.
    stateStyle(state) {
      return STATE_STYLE[state]
    },

    targetStatus(status) {
      return TARGET_STATUS[status]
    },

    colonyText(colony) {
      return colony ? `${colony.name || `Colony ${colony.id}`}${colony.population === 0 ? ' (no residents)' : ''}` : 'No colony'
    },

    isAvailable,
    isUnlearnt,
    sortNullLast,

    liftLabel(lift) {
      return liftText(lift, this.count)
    },

    candidateLabel(candidates) {
      return candidateText(candidates, this.count)
    },

    // The targets a formation could serve, nearest first (`candidatesOf`).
    candidateList(item) {
      return candidatesOf(item, this.deployment.index, this.deployment.rows)
    },

    // A click on a formation's row opens its detail, or closes it, as the expander does; the system's link in the row opens the map.
    toggleRow(_item, { expand, isExpanded }) {
      expand(!isExpanded)
    },

    ratingText(value) {
      return value === null ? 'Unknown' : value > 0 ? this.fixed(value, 2) : '—'
    },

    // A figure of a provenance result with its decimals, or Unknown when it is unavailable; the value as the hooks read it.
    figureOf(result, decimals) {
      return result.status === 'unavailable' ? 'Unknown' : this.count(result.value, decimals)
    },

    figureData(result) {
      return result.status === 'unavailable' ? 'unknown' : String(result.value)
    },

    shareText(result) {
      return result.status === 'unavailable' ? 'Unknown' : `${this.count(result.value * 100, 0)}%`
    },

    yearsText(result) {
      return this.duration(result.value * 365)
    },

    // The state of a construct: active or inactive.
    constructState(construct) {
      return construct.active ? 'active' : 'inactive'
    },

    // A construct as its state, field and research bonus; None when the body holds none.
    constructText(construct) {
      if (!construct) {
        return 'None'
      }

      const bonus = valueOrNull(constructBonus(construct))
      const state = { active: 'Active', inactive: 'Not active' }[this.constructState(construct)]

      return `${state} · ${construct.field || 'Field not stored'} +${bonus}%`
    },

    // Whether the colony's construct priority is set and what it does with the artifacts the colony holds.
    priorityText(item) {
      return item.takesPart === false ? 'Construct priority off: the artifacts are studied instead' : `Construct priority ${item.priority ? 'on' : 'off'}`
    },

    // The three figures of a forecast row as the table draws them: { text, value (the sort key, -1 for no figure), result (the provenance result, null for no figure), note }.
    forecastCells(row) {
      const none = (text, note = '') => ({ text, value: -1, result: null, note })
      const known = isAvailable
      const percent = (result) => ({ text: known(result) ? `${this.count(result.value * 100, 2)}%` : 'Unknown', value: known(result) ? result.value : -1, result, note: '' })
      const wait = (result, note = '') => (result === null ? none('No success at this rating', note) : { text: known(result) ? this.duration(result.value * 365) : 'Unknown', value: known(result) ? result.value : -1, result, note })
      const installations = (result, decimals) => ({ text: known(result) ? `${this.count(result.value, decimals)} installations` : 'Unknown', value: known(result) ? result.value : -1, result, note: '' })
      const odds = (found, note) => (found.none ? { cycle: none('No xenoarchaeology formation here'), year: none('—'), wait: none(row.identify ? '' : '—', note) } : { cycle: percent(found.cycle), year: percent(found.year), wait: wait(found.wait, note) })
      const blank = (text) => ({ cycle: none(text), year: none('—'), wait: none('—') })

      if (row.kind === 'ruin') {
        if (row.state === 'found') {
          return odds(row.identify, '')
        } else if (row.state === 'used') {
          return blank('Nothing left')
        } else if (row.state === 'unknown') {
          return blank('Installations left not stored')
        }

        if (row.dig.elements === 0 && known(row.dig.perCycle)) {
          return blank('No construction formation counts')
        }

        return { cycle: installations(row.dig.perCycle, 2), year: installations(row.dig.perYear, 1), wait: row.dig.time === null ? none('Never at this rate') : wait(row.dig.time) }
      }

      if (row.state === 'inactive') {
        return odds(row.activate, row.activate.colonies.length > 1 ? `${this.count(row.activate.colonies.length)} colonies roll each cycle` : '')
      } else if (row.state === 'active') {
        const rate = sumResults({ rule: 'xeno.constructRate', results: row.output.colonies.map((colony) => colony.constructRate || unavailable({ rule: 'xeno.constructRate', missing: ['the construct research of a colony'] })) })

        return { cycle: none('—'), year: { text: known(rate) ? `${this.count(rate.value, 1)} RP` : 'Unknown', value: known(rate) ? rate.value : -1, result: rate, note: 'Research from the construct' }, wait: none('—') }
      }

      return blank('State not stored')
    },

    // What a site is: the ruin and its builders once identified, or the construct's field and bonus.
    siteText(row) {
      if (row.kind === 'ruin') {
        return `${row.label}${row.builders ? ` · ${row.builders}` : ''}`
      }

      const bonus = valueOrNull(constructBonus({ bonus: row.bonus }))

      return `Ancient construct · ${row.field || 'Field not stored'} +${bonus}%`
    },

    forecastState(row) {
      return FORECAST_STATES[row.state][0]
    },

    // A colony of the race at a site, with its xenoarchaeology rating and, at a ruin, the construction rating that digs and whether its ruin recovery is off.
    forecastColony(row, colony) {
      const recovery = colony.recovers === false ? ' (ruin recovery off)' : colony.recovers === null ? ' (ruin recovery not stored)' : ''
      const construction = row.kind === 'ruin' ? ` · construction ${colony.construction === null ? 'unknown' : this.fixed(colony.construction, 2)}${recovery}` : ''

      return `${colony.name}: xenoarchaeology ${colony.xeno === null ? 'unknown' : this.fixed(colony.xeno, 2)}${construction}`
    },

    revealLinked() {
      if (this.revealPending && this.revealSystem(this.selectedSystemId)) {
        this.revealPending = false
      }
    },

    onSystemClick(item, { expand, isExpanded }) {
      this.selectedSystemId = item.SystemID
      this.revealPending = false
      expand(!isExpanded)
    },

    selectSystem(systemId) {
      this.selectedSystemId = systemId
      this.revealPending = false

      if (this.revealSystem(systemId)) {
        this.$nextTick(() => {
          const element = this.$refs.systemsPanel ? this.$refs.systemsPanel.element() : null

          if (element) {
            element.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
        })
      }
    },

    // Expands the system's row, on the page of the table it falls on; false while the system isn't among the rows.
    revealSystem(systemId) {
      const row = this.systemRows.find((system) => system.SystemID === systemId)

      if (!row) {
        return false
      }

      this.setUnsaved('search', '')
      this.setUnsaved('systemsTable', { ...this.systemsTable, sortBy: ['remaining'], sortDesc: [true] })
      this.expanded = [row]

      // The row's page in the order the table will show: unfiltered, most work left first (the table's numeric sort is a stable subtraction too, so ties keep the same order).
      const sorted = this.visibleSystems.slice().sort((a, b) => b.remaining - a.remaining)
      const target = this.systemsTable.itemsPerPage > 0 ? Math.floor(sorted.findIndex((system) => system.SystemID === systemId) / this.systemsTable.itemsPerPage) + 1 : 1

      this.page = target
      // The table clamps the page to the pages it has before the cleared search widens the list.
      this.$nextTick(() => {
        this.page = target
      })

      return true
    },

    queueLabel(fleet) {
      return `${fleet.FleetName} · ${fleet.SystemName} · ${fleet.surveys ? `${fleet.surveys} ${fleet.surveys === 1 ? 'survey' : 'surveys'}` : 'no surveys'}`
    },

    activity(orders, decoded) {
      const standing = (decoded.standing || []).filter((row) => surveyStanding.has(row.StandingOrderID)).map((row) => row.orderLabel || `Order #${row.StandingOrderID}`)

      // The current order (lowest MoveOrder) decides; a survey order further down is still to come.
      if (orders.length && surveyKind(orders[0])) {
        return { label: orders[0].Arrived ? 'Surveying' : 'Approaching survey', note: orders[0].Description, icon: 'mdi-radar', color: 'success' }
      } else if (orders.length) {
        return { label: 'Under way', note: orders[0].Description, icon: 'mdi-arrow-right-bold', color: '' }
      } else if (decoded.shape !== 'rules') {
        return { label: 'No queued orders', note: 'Standing orders unknown', icon: 'mdi-help-circle-outline', color: '' }
      } else if (standing.length) {
        return { label: 'Standing orders', note: standing.join(', '), icon: 'mdi-autorenew', color: '' }
      }

      return { label: 'Idle', note: 'No orders and no survey standing orders', icon: 'mdi-sleep', color: 'warning', idle: true }
    },

    potentialLabel(value) {
      return POTENTIAL[value] || '—'
    },
    fixed(value, decimals) {
      return roundToDecimal(value, decimals).toFixed(decimals)
    },

    // ---- Observation ----

    // The choice is kept per race and campaign; switching on asks the recorder for a pass on the open save, so what it holds is captured at once. Switching off keeps what was recorded.
    setObserve(on) {
      this.observeMessage = ''

      try {
        saveObservationChoice(this.config, this.campaignId, this.RaceID, 'formation', !!on)
      } catch (error) {
        this.observeMessage = `The choice could not be saved: ${error.message}`

        return
      }

      this.observeChoice = !!on

      if (on) {
        this.$store.commit('history/capture')
      }
    },

    observedDate(seconds) {
      return this.StartYear ? gameDateText(this.StartYear, seconds).slice(0, 10) : `${roundToDecimal(seconds / 31536000, 2)} y elapsed`
    },

    // What one formation's row says of its observation: the state, the words and the figure the column sorts by (a formation with no span sorts last).
    observedFields(id) {
      const found = this.observationStates.get(id) || { state: 'unread', span: null }
      const text = observationText(found, { date: this.observedDate, duration: durationText })

      return { observed: { state: found.state, ...text }, observedSort: found.span ? found.span.first : Number.MAX_SAFE_INTEGER }
    },
  },
  asyncComputed: {
    game: {
      get: tracked('game', async function () {
        if (!this.database || !this.GameID) {
          return null
        }

        return await this.database.query(`select FCT_Game.SurveySpeed, FCT_Game.SubPulseLength, FCT_Game.GameTime from FCT_Game where FCT_Game.GameID = ${this.GameID}`).then(([items]) => items[0] || null)
      }),
      default: null,
    },
    // Known systems with their gravitational locations (done of all) and geological bodies (planets, moons, asteroids, comets; points left on the ones neither surveyed nor banned). The large reads are frozen: read-only rows Vue needn't observe.
    systems: {
      get: tracked('systems', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.Name, FCT_RaceSysSurvey.Xcor, FCT_RaceSysSurvey.Ycor, FCT_System.JumpPointSurveyPoints as PointsPerLocation, coalesce(VIR_Locations.Locations, 0) as Locations, coalesce(VIR_Surveyed.Locations, 0) as LocationsSurveyed, coalesce(VIR_Bodies.Bodies, 0) as Bodies, coalesce(VIR_Bodies.Surveyed, 0) as BodiesSurveyed, coalesce(VIR_Bodies.Points, 0) as GeoPoints from FCT_RaceSysSurvey inner join FCT_System on FCT_System.SystemID = FCT_RaceSysSurvey.SystemID left join (select FCT_SurveyLocation.SystemID, count(*) as Locations from FCT_SurveyLocation where FCT_SurveyLocation.GameID = ${this.GameID} group by FCT_SurveyLocation.SystemID) as VIR_Locations on VIR_Locations.SystemID = FCT_RaceSysSurvey.SystemID left join (select FCT_RaceSurveyLocation.SystemID, count(*) as Locations from FCT_RaceSurveyLocation where FCT_RaceSurveyLocation.GameID = ${this.GameID} and FCT_RaceSurveyLocation.RaceID = ${this.RaceID} group by FCT_RaceSurveyLocation.SystemID) as VIR_Surveyed on VIR_Surveyed.SystemID = FCT_RaceSysSurvey.SystemID left join (select FCT_SystemBody.SystemID, count(*) as Bodies, sum(case when FCT_SystemBodySurveys.SystemBodyID is null then 0 else 1 end) as Surveyed, sum(case when FCT_SystemBodySurveys.SystemBodyID is null and FCT_BannedBodies.SystemBodyID is null then ${bodyPointsSql()} else 0 end) as Points from FCT_SystemBody left join FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodySurveys.RaceID = ${this.RaceID} and FCT_SystemBodySurveys.GameID = ${this.GameID} left join FCT_BannedBodies on FCT_BannedBodies.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_BannedBodies.RaceID = ${this.RaceID} and FCT_BannedBodies.GameID = ${this.GameID} where FCT_SystemBody.GameID = ${this.GameID} and FCT_SystemBody.BodyClass in (1, 2, 3, 5) group by FCT_SystemBody.SystemID) as VIR_Bodies on VIR_Bodies.SystemID = FCT_RaceSysSurvey.SystemID where FCT_RaceSysSurvey.GameID = ${this.GameID} and FCT_RaceSysSurvey.RaceID = ${this.RaceID}`).then(([items]) => Object.freeze(items))
      }),
      default: [],
    },
    bodies: {
      get: tracked('bodies', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_SystemBody.SystemID, FCT_SystemBody.SystemBodyID, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBodyName.Name as SystemBodyName, FCT_Star.ComponentNumber, ${bodyPointsSql()} as Points from FCT_SystemBody inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_SystemBody.SystemID and FCT_RaceSysSurvey.RaceID = ${this.RaceID} and FCT_RaceSysSurvey.GameID = ${this.GameID} left join FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodySurveys.RaceID = ${this.RaceID} and FCT_SystemBodySurveys.GameID = ${this.GameID} left join FCT_BannedBodies on FCT_BannedBodies.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_BannedBodies.RaceID = ${this.RaceID} and FCT_BannedBodies.GameID = ${this.GameID} left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = ${this.RaceID} left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID where FCT_SystemBody.GameID = ${this.GameID} and FCT_SystemBody.BodyClass in (1, 2, 3, 5) and FCT_SystemBodySurveys.SystemBodyID is null and FCT_BannedBodies.SystemBodyID is null order by FCT_SystemBody.SystemID, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber`).then(([items]) => Object.freeze(items))
      }),
      default: [],
    },
    // Jump links the race has explored, from either end, to a charted point in a system it knows.
    links: {
      get: tracked('links', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadJumpLinks(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    // Ships with geological or gravitational sensors, with their undamaged sensors, crew and officers (`loadSurveyShips`).
    ships: {
      get: tracked('ships', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadSurveyShips(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    orders: {
      get: tracked('orders', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return loadSurveyOrders(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    policy: {
      get: tracked('policy', async function () {
        if (!this.database || !this.GameID || !this.RaceID) { return null }
        return Object.freeze(await loadOrderPolicy(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: null,
    },
    // Geologically surveyed bodies with ground-survey potential left, with the race's colony there (progress in GroundGeoSurvey) and its geosurvey formations' points a day.
    groundSurveys: {
      get: tracked('groundSurveys', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_SystemBody.SystemBodyID, FCT_SystemBody.SystemID, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBodyName.Name as SystemBodyName, FCT_Star.ComponentNumber, FCT_RaceSysSurvey.Name as SystemName, FCT_SystemBody.GroundMineralSurvey as Potential, ${bodyPointsSql()} as PointsRequired, FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.Population as ColonyPopulation, coalesce(FCT_Population.GroundGeoSurvey, 0) as PointsDone from FCT_SystemBody inner join FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodySurveys.RaceID = ${this.RaceID} and FCT_SystemBodySurveys.GameID = ${this.GameID} inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_SystemBody.SystemID and FCT_RaceSysSurvey.RaceID = ${this.RaceID} and FCT_RaceSysSurvey.GameID = ${this.GameID} left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = ${this.RaceID} left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID left join FCT_Population on FCT_Population.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_Population.RaceID = ${this.RaceID} and FCT_Population.GameID = ${this.GameID} where FCT_SystemBody.GameID = ${this.GameID} and FCT_SystemBody.GroundMineralSurvey > 0 order by FCT_SystemBody.GroundMineralSurvey desc, FCT_Population.PopulationID desc`).then(([items]) => items)
      }),
      default: [],
    },
    // The race's ground formations with what the multiplier of a commander rests on (`loadGroundCommand`), which the ground survey rate of a colony reads through `groundCommandMultipliers`.
    groundCommanders: {
      get: tracked('groundCommanders', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return Object.freeze(await loadGroundCommand(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: null,
    },
    // The race's ground formations with their commanders' Xenoarchaeology bonus (`loadGroundCommand` over bonus 16), which the xenoarchaeology rating of a formation reads through `groundCommandMultipliers`.
    xenoCommanders: {
      get: tracked('xenoCommanders', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return Object.freeze(await loadGroundCommand(this.database, { GameID: this.GameID, RaceID: this.RaceID }, XENOARCHAEOLOGY_BONUS))
      }),
      default: null,
    },
    // The colonies with artifacts, accrued xenoarchaeology research, an ancient construct on their body or a ground formation (`loadXenoColonies`).
    xenoColonies: {
      get: tracked('xenoColonies', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return Object.freeze(await loadXenoColonies(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: null,
    },
    // The construction elements of the race's formations at colonies, the colonies' No ruin recovery and the game's construction period (`loadRecoveryElements`).
    recoveryElements: {
      get: tracked('recoveryElements', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return Object.freeze(await loadRecoveryElements(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: null,
    },
    // The ruins on the bodies the race has surveyed (`loadRuinSites`).
    ruinSites: {
      get: tracked('ruinSites', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return Object.freeze(await loadRuinSites(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: null,
    },
    // The ancient constructs on the bodies the race has a colony on (`loadConstructSites`).
    constructSites: {
      get: tracked('constructSites', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return Object.freeze(await loadConstructSites(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: null,
    },
    // The ships and troop-bay capacity of each class (`loadTroopBays`).
    troopBays: {
      get: tracked('troopBays', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return { troops: null }
        }

        const troops = await loadTroopBays(this.database, { GameID: this.GameID, RaceID: this.RaceID })

        return Object.freeze({ troops })
      }),
      default: { troops: null },
    },
    // The race's ground formations as one model (`loadGroundFormations`).
    formations: {
      get: tracked('formations', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return Object.freeze(await loadGroundFormations(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: null,
    },
    // What the open save holds of the race's ground formations for an observation, read only while the race is observed: { kind, objects: [[id, digest]] } or { kind, failed }.
    observationRead: {
      get: tracked('observationRead', async function () {
        if (!this.observing || !this.database || !this.GameID || !this.RaceID) {
          return null
        }

        const read = await readObservations(this.database, 'formation', { GameID: this.GameID, RaceID: this.RaceID })

        return Object.freeze({ ...read, open: read.objects ? await readOpenSave(this.database, { GameID: this.GameID }) : null })
      }),
      default: null,
    },
    // Naval admin commands with their Survey bonus.
    navalAdmins: {
      get: tracked('navalAdmins', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadNavalAdmins(this.database, { GameID: this.GameID, RaceID: this.RaceID, bonusId: 2, share: 'Survey' })
      }),
      default: {},
    },
  },
}
</script>

<style lang="scss">
.survey-page {
  .survey-queue-picker {
    flex: 1 1 340px;
    max-width: 520px;
    min-width: 0;
  }

  .search-field {
    min-width: 220px;
  }

  td {
    font-variant-numeric: tabular-nums;
  }

  .progress-cell {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .meter {
    flex: 0 0 72px;
    height: 6px;
    border-radius: 3px;
    background: var(--ae-track);
    overflow: hidden;
  }

  .meter-fill {
    height: 100%;
    border-radius: 3px;
  }

  tr.is-selected-row {
    background: var(--ae-row-selected);
  }
}
</style>
