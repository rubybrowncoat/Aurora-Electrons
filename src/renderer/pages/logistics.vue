<template>
  <div>
    <v-container fluid class="logistics-page">
      <v-row dense align="center" class="mb-1">
        <v-col cols="auto" class="d-flex align-center mr-4">
          <v-btn-toggle v-model="view" mandatory dense class="flex-wrap">
            <v-btn value="fuel" small><v-icon small left>mdi-gas-station</v-icon>Fuel</v-btn>
            <v-btn value="maintenance" small><v-icon small left>mdi-wrench</v-icon>Maintenance supplies</v-btn>
            <v-btn value="reserves" small><v-icon small left>mdi-shield-lock-outline</v-icon>Reserves</v-btn>
            <v-btn value="ordnance" small><v-icon small left>mdi-rocket-outline</v-icon>Ordnance</v-btn>
            <v-btn value="summary" small><v-icon small left>mdi-table-large</v-icon>Empire summary</v-btn>
            <v-btn value="stations" small><v-icon small left>mdi-flag-variant</v-icon>Fleet stations</v-btn>
            <v-btn value="replenish" small><v-icon small left>mdi-map-marker-path</v-icon>Replenishment</v-btn>
          </v-btn-toggle>
        </v-col>
      </v-row>

      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready" class="mt-3" @retry="retryFailedInputs" />

      <template v-if="ready">
        <stat-tiles v-if="view !== 'ordnance'" :tiles="tiles" class="mt-2" />

        <template v-if="view === 'fuel'">
          <v-row>
            <v-col cols="12" lg="5">
              <v-card is="page-section" section="logistics.fuel-balance" class="panel" data-summary="Compare yearly fuel production from refineries and harvesters with ship fuel use." elevation="1">
                <div class="panel-head"><span>Fuel balance per year</span></div>
                <section-guide topic="logistics.fuel-balance" />
                <div class="panel-body">
                  <div v-for="group in fuelBalance" :key="group.label" class="balance-group">
                    <div class="balance-head">
                      <span>{{ group.label }}</span>
                      <provenance-mark v-if="isUnlearnt(group.result)" :result="group.result" class="unlearnt" label data-unlearnt />
                      <span v-else class="text-no-wrap">{{ group.total }}</span>
                    </div>
                    <div v-for="line in group.lines" :key="line.label" class="balance-row" :data-balance-line="line.key">
                      <span>{{ line.label }}</span>
                      <span class="balance-meter"><span class="balance-meter-fill" :class="line.color" :style="{ width: `${line.width}%` }" /></span>
                      <provenance-mark v-if="isUnlearnt(line.result)" :result="line.result" class="unlearnt" label data-unlearnt />
                      <span v-else class="text-no-wrap balance-value">{{ line.atLeast ? 'at least ' : '' }}{{ litres(line.value) }}<provenance-mark v-if="line.result && line.result.inputs.hidden.length" :result="line.result" /></span>
                    </div>
                  </div>
                  <div class="caption text--secondary mt-3" data-guide-notice>
                    Burn is estimated two ways: each ship's lifetime average (distance travelled against time at full speed), and every ship that moved in the last increment running at full power all year.
                  </div>
                </div>
              </v-card>
            </v-col>
            <v-col cols="12" lg="7">
              <v-card is="page-section" section="logistics.burn-by-class" class="panel" data-summary="Compare estimated yearly fuel burn by class using lifetime averages and full-power burn for ships moving now." elevation="1">
                <div class="panel-head">
                  <span>Burn by class<provenance-mark rule="logistics.fullPowerBurn" label /></span>
                  <span v-guide-anchor="'logistics.burn.legend'" class="legend">
                    <span class="legend-item"><series-key :color="theme.categorical[0]" />Lifetime average</span>
                    <span class="legend-item"><series-key :color="theme.categorical[1]" />Moving now, full power</span>
                  </span>
                </div>
                <section-guide topic="logistics.burn" />
                <div class="panel-body">
                  <chart-canvas v-if="burnRows.length" type="bar" :data="burnChart" :options="burnOptions" :height="Math.max(160, burnChart.labels.length * 26 + 40)" label="Estimated fuel burn per year by ship class" />
                  <div v-else class="caption text--secondary">No ships with engines and fuel tanks.</div>
                </div>
              </v-card>
            </v-col>
          </v-row>

          <v-card is="page-section" section="logistics.colony-fuel" class="panel" data-summary="Review each colony's fuel stock, refineries and Sorium stock." elevation="1">
            <div class="panel-head">
              <span>Colony fuel and refineries<provenance-mark rule="logistics.refineryOutput" label /></span>
              <v-chip small>{{ refineryRows.filter((row) => row.output > 0).length }} refining<template v-if="refineryTotals.unknown"> · {{ refineryTotals.unknown }} not known</template></v-chip>
            </div>
            <section-guide topic="logistics.refineries" />
            <v-data-table v-guide-anchor="'logistics.refineries.table'" :headers="refineryHeaders" :items="refineryRows" item-key="PopulationID" :custom-sort="sortNullLast" :sort-by.sync="refineriesTable.sortBy" :sort-desc.sync="refineriesTable.sortDesc" :items-per-page.sync="refineriesTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }">
              <template #[`item.name`]="{ item }">
                <div class="py-2">
                  <div class="font-weight-medium">{{ item.PopName }}<page-link :to="colonyLink(item.PopulationID)" :name="item.PopName" class="ml-1" /></div>
                  <div class="caption text--secondary">{{ item.place }}</div>
                </div>
              </template>
              <template #[`item.FuelStockpile`]="{ item }">
                <span class="text-no-wrap">
                  <help-tooltip v-if="item.belowWarning" :text="`Below the colony's warning level of ${litres(item.WarningFuel)}`" dedicated><template #activator="{ on, attrs }"><v-icon small color="warning" v-bind="attrs" v-on="on">mdi-alert</v-icon></template></help-tooltip>
                  {{ litres(item.FuelStockpile) }}
                </span>
              </template>
              <template #[`item.Refineries`]="{ item }">{{ item.Refineries ? count(item.Refineries) : '—' }}</template>
              <template #[`item.output`]="{ item }">
                <span v-if="item.output === null" class="text--secondary text-no-wrap">—<provenance-mark :result="item.outputResult" /></span>
                <span v-else-if="item.output > 0" class="text-no-wrap">{{ litres(item.output) }}<provenance-mark :result="item.outputResult" /></span>
                <span v-else-if="item.idleReason" class="text-no-wrap" :class="item.idleReason === 'Turned off' ? 'text--secondary' : 'warning--text'">{{ item.idleReason }}</span>
                <span v-else class="text--secondary">—</span>
              </template>
              <template #[`item.Sorium`]="{ item }">{{ item.Sorium > 0 ? tons(item.Sorium) : '—' }}</template>
              <template #[`item.soriumSort`]="{ item }">
                <span v-if="item.soriumYears !== null" class="text-no-wrap" :class="{ 'warning--text': item.soriumYears < 5 }">{{ years(item.soriumYears) }}<provenance-mark :result="item.soriumResult" /></span>
                <span v-else class="text--secondary">—<provenance-mark v-if="item.output === null" :result="item.soriumResult" /></span>
              </template>
              <template #[`item.services`]="{ item }">
                <help-tooltip v-if="item.CanRefuel" prose="Has a spaceport or refuelling station" dedicated><template #activator="{ on, attrs }"><v-chip x-small class="mr-1" v-bind="attrs" v-on="on">Refuel</v-chip></template></help-tooltip>
                <help-tooltip v-if="item.CanResupply" prose="Has a spaceport, cargo shuttle station or maintenance facility" dedicated><template #activator="{ on, attrs }"><v-chip x-small v-bind="attrs" v-on="on">Resupply</v-chip></template></help-tooltip>
              </template>
            </v-data-table>
            <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice>The annualised rate applies while Sorium remains, including stocks below one tonne; a colony makes less in an increment when its Sorium runs out during it.</div>
          </v-card>

          <v-card is="page-section" section="logistics.tankers" class="panel" data-summary="Review each tanker's stored fuel, transferable surplus and any reason it cannot serve." elevation="1" data-donor-panel>
            <div class="panel-head">
              <span>Tankers and fuel service<provenance-mark rule="fuelService.eligibleSurplus" label /></span>
              <v-chip v-if="donorReport" small data-donor-chip><span data-donor-value="ships">{{ donorReport.totals.ships }}</span> {{ donorReport.totals.ships === 1 ? 'tanker' : 'tankers' }} · <span data-donor-value="chip">{{ litres(donorReport.totals.stored.value) }}</span> stored</v-chip>
            </div>
            <section-guide topic="logistics.tankers" />
            <load-state v-if="!donorReport" :failed="donorState.failed" :error="donorState.error" :loading="donorState.loading" class="ma-3" @retry="retryDonors" />
            <template v-else>
              <div v-guide-anchor="'logistics.tankers.totals'" class="panel-body caption" data-donor-totals>
                <span data-donor-total="stored">Stored fuel <span data-donor-value="stored">{{ exactLitres(donorReport.totals.stored.value) }}</span><provenance-mark :result="donorReport.totals.stored.result" /></span>
                <span data-donor-total="surplus"> · Eligible surplus <span data-donor-value="eligible">{{ exactLitres(donorReport.totals.eligible) }}</span><template v-if="donorReport.totals.eligibleUnknown"> ({{ donorReport.totals.eligibleUnknown }} not known)</template></span>
                <span data-donor-total="permissions"> · <span data-donor-value="allowed">{{ donorReport.totals.permissions.allowed }}</span> can serve, <span data-donor-value="blocked">{{ donorReport.totals.permissions.blocked }}</span> cannot, <span data-donor-value="unknown">{{ donorReport.totals.permissions.unknown }}</span> not known</span>
                <span data-donor-total="empty"> · <span data-donor-value="empty">{{ donorReport.totals.empty }}</span> empty</span>
              </div>
              <v-data-table v-guide-anchor="'logistics.tankers.table'" :headers="tankerHeaders" :items="tankerRows" item-key="ShipID" :custom-sort="sortNullLast" :sort-by.sync="tankersTable.sortBy" :sort-desc.sync="tankersTable.sortDesc" :items-per-page.sync="tankersTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" no-data-text="No tanker ships.">
                <template #[`item.ShipName`]="{ item }">
                  <div class="py-2" :data-donor-ship="item.ShipID">
                    <div class="font-weight-medium"><span data-donor-cell="name">{{ item.ShipName }}</span><page-link :to="linkTo.deployment({ fleet: item.FleetID, ship: item.ShipID })" :name="`${item.FleetName}, for ${item.ShipName}`" class="ml-1" data-link="deployment" /></div>
                    <div class="caption text--secondary">{{ item.FleetName }}<template v-if="item.SystemName"> · {{ item.SystemName }}</template></div>
                  </div>
                </template>
                <template #[`item.role`]="{ item }">
                  <div :data-service-site="item.site ? 'yes' : 'no'" data-donor-cell="role">{{ item.role }}</div>
                  <div class="caption text--secondary"><span data-donor-cell="class">{{ shipClassLabel(item.ClassName, item.ShipClassID) }}</span><template v-if="!item.counted"> · <span data-donor-cell="uncounted">not in the tanker stock</span></template></div>
                </template>
                <template #[`item.Fuel`]="{ item }">
                  <span v-if="item.Fuel === null" class="text--secondary">—</span>
                  <template v-else>
                    <div class="text-no-wrap" data-donor-cell="stored">{{ donorText(item).stored }}</div>
                    <div v-if="item.Fuel === 0" class="caption text--secondary" data-donor-cell="empty">Empty</div>
                  </template>
                </template>
                <template #[`item.MinimumFuel`]="{ item }"><span class="text-no-wrap" data-donor-cell="minimum">{{ donorText(item).minimum }}</span></template>
                <template #[`item.reserve`]="{ item }">
                  <div class="text-no-wrap text--secondary" data-donor-cell="reserve">{{ donorText(item).reserve }}</div>
                  <div v-if="reserveSourceText(item)" class="caption text--secondary" data-donor-cell="reserve-source">{{ reserveSourceText(item) }}</div>
                </template>
                <template #[`item.eligibleSurplus`]="{ item }">
                  <span class="text-no-wrap" :class="item.donor.permission === 'allowed' ? '' : 'text--secondary'" data-donor-cell="surplus">{{ donorText(item).surplus }}<provenance-mark :result="item.donor.results.eligibleSurplus" /></span>
                </template>
                <template #[`item.service`]="{ item }">
                  <div :class="item.donor.permission === 'allowed' ? 'success--text' : item.donor.permission === 'blocked' ? 'warning--text' : 'text--secondary'" data-donor-cell="permission">{{ donorText(item).permission }}<provenance-mark :result="item.donor.results.permission" /></div>
                  <div v-if="donorText(item).reason" class="caption text--secondary" data-donor-cell="reason">{{ donorText(item).reason }}</div>
                  <div v-if="donorText(item).limit" class="caption text--secondary" data-donor-cell="limit">{{ donorText(item).limit }}</div>
                </template>
              </v-data-table>
              <fuel-reserves :key="`${GameID}-${RaceID}`" v-guide-anchor="'logistics.tankers.reserves'" @reserves="fuelReserves = $event" />
              <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice>Damaged systems are read from the ship, and the ship's refuel mode is not read.</div>
            </template>
          </v-card>

          <v-card is="page-section" v-if="harvesterRows.length" section="logistics.harvesters" class="panel" data-summary="Compare harvester output, free tank capacity and deposits, including when tanks fill or Sorium runs out." elevation="1">
            <div class="panel-head">
              <span>Sorium harvesters<provenance-mark rule="logistics.harvesterOutput" label /><provenance-mark rule="logistics.harvesterObtainable" /></span>
              <span class="d-flex align-center">
                <v-chip small class="mr-3">Rates follow the game's rules</v-chip>
                <span class="caption text--secondary mr-2">Fits over</span>
                <v-btn-toggle v-model="harvesterHorizon" v-guide-anchor="'logistics.harvesters.horizon'" mandatory dense>
                  <v-btn v-for="option in horizonOptions" :key="option.years" :value="option.years" small>{{ option.label }}</v-btn>
                </v-btn-toggle>
              </span>
            </div>
            <section-guide topic="logistics.harvesters" />
            <load-state v-if="drainFleetState.failed" :failed="drainFleetState.failed" :error="drainFleetState.error" :loading="false" class="ma-3" @retry="retryDrains" />
            <v-data-table v-guide-anchor="'logistics.harvesters.table'" :headers="harvesterHeaders" :custom-sort="sortNullLast" :items="harvesterRows" item-key="ShipID" :sort-by.sync="harvestersTable.sortBy" :sort-desc.sync="harvestersTable.sortDesc" :items-per-page.sync="harvestersTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }">
              <template #[`item.ShipName`]="{ item }">
                <div class="py-2" :data-harvester-ship="item.ShipID">
                  <div class="font-weight-medium" data-harvester-name>{{ item.ShipName }}</div>
                  <div class="caption text--secondary">{{ item.FleetName }}</div>
                  <div v-if="item.fuelRole" class="caption text--secondary" data-harvester-role>{{ item.fuelRole }}</div>
                </div>
              </template>
              <template #[`item.modules`]="{ item }">
                <span v-if="item.modules === null" class="text--secondary">—<provenance-mark :result="item.rate" /></span>
                <span v-else class="text-no-wrap">{{ item.modules === item.classModules ? item.modules : `${item.modules} of ${item.classModules}` }}</span>
              </template>
              <template #[`item.perYearSort`]="{ item }">
                <provenance-mark v-if="isUnlearnt(item.rate)" :result="item.rate" class="unlearnt" label data-unlearnt />
                <span v-else-if="item.perYear === null" class="text--secondary text-no-wrap">—<provenance-mark :result="item.rate" /></span>
                <span v-else class="text-no-wrap">{{ litres(item.perYear) }}</span>
              </template>
              <template #[`item.obtainableLitresSort`]="{ item }">
                <provenance-mark v-if="isUnlearnt(item.obtainable)" :result="item.obtainable" class="unlearnt" label data-unlearnt />
                <template v-else-if="item.obtainableLitres === null">
                  <span class="text--secondary text-no-wrap">—<provenance-mark :result="item.obtainable" /></span>
                  <div class="caption text--secondary">{{ item.idle }}</div>
                </template>
                <span v-else-if="item.idle === 'Tanks full' && !item.drained" class="warning--text text-no-wrap">Tanks full</span>
                <span v-else-if="item.idle && !item.drained" class="text--secondary text-no-wrap">{{ item.idle }}</span>
                <template v-else>
                  <div class="text-no-wrap">{{ litres(item.obtainableLitres) }}</div>
                  <div class="caption text--secondary">{{ limitText(item) }}</div>
                </template>
              </template>
              <template #[`item.drainOrder`]="{ item }">
                <div class="py-2" :data-harvester-drain="item.drain ? item.drain.state : 'unread'">
                  <template v-if="item.drain">
                    <div class="text-no-wrap" :class="item.drain.state === 'drained' ? 'success--text' : 'text--secondary'">{{ drainText(item.drain).state }}<provenance-mark :result="item.drain.result" /></div>
                    <div v-if="item.drain.state === 'drained'" class="caption text--secondary" data-harvester-drain-into>{{ drainIntoText(item.drain) }}</div>
                    <div v-else class="caption text--secondary">{{ drainText(item.drain).reason }}</div>
                  </template>
                  <span v-else class="text--secondary text-no-wrap">{{ drainFleetState.loading ? 'Reading' : 'Not known' }}</span>
                </div>
              </template>
              <template #[`item.room`]="{ item }">
                <span v-if="item.room === null" class="text--secondary text-no-wrap">—<provenance-mark :result="item.obtainable" /></span>
                <template v-else>
                  <div class="text-no-wrap">{{ litres(item.room) }}</div>
                  <div class="caption text--secondary">{{ percent(item.tanks) }} full</div>
                </template>
              </template>
              <template #[`item.fillYearsSort`]="{ item }"><provenance-mark v-if="item.fillYearsSort === notLearnt" :result="item.hiddenDeposit" class="unlearnt" label data-unlearnt /><template v-else>{{ item.fillYears === null ? '—' : item.fillYears === 0 ? 'Full' : years(item.fillYears) }}</template></template>
              <template #[`item.SoriumAmountSort`]="{ item }"><provenance-mark v-if="item.SoriumAmountSort === notLearnt" :result="item.hiddenDeposit" class="unlearnt" label data-unlearnt /><template v-else>{{ item.SoriumAmount === null ? '—' : tons(item.SoriumAmount) }}</template></template>
              <template #[`item.depositYearsSort`]="{ item }"><provenance-mark v-if="item.depositYearsSort === notLearnt" :result="item.hiddenDeposit" class="unlearnt" label data-unlearnt /><template v-else>{{ item.depositYears === null ? '—' : years(item.depositYears) }}</template></template>
              <template #[`item.service`]="{ item }">
                <fuel-figures v-if="item.fuelDonor" :donor="item.fuelDonor" />
                <span v-else class="text--secondary">—</span>
              </template>
            </v-data-table>
            <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice>A geological survey reveals how much Sorium remains and the rate at which it can be harvested. Ships over one deposit share it, and the fall in accessibility once less than half remains is not applied.</div>
          </v-card>

          <harvester-sizing :key="`${GameID}-${RaceID}`" class="mt-3" :harvesters="harvesterYear.rows" :totals="fuelTotals" :horizon="harvesterHorizon" />
        </template>

        <template v-else-if="view === 'maintenance'">
          <v-card is="page-section" section="logistics.maintenance-locations" class="panel" data-summary="Review colonies and ships that provide maintenance, with their supply stocks, production and upkeep." elevation="1">
            <div class="panel-head">
              <span>Maintenance locations<provenance-mark rule="logistics.maintenanceLocation" label /></span>
              <v-switch v-model="showIdleLocations" v-guide-anchor="'logistics.maintenance.idle'" label="Show colonies without ships" dense hide-details class="mt-0" />
            </div>
            <section-guide topic="logistics.maintenance" />
            <div v-if="noOverhauls === true" class="selection-bar caption warning--text" data-no-overhauls>Overhauls are switched off in this game: each production cycle sets every ship's last overhaul to now, so no ship ages, draws upkeep or is tested for failures. Damage repairs still draw MSP.</div>
            <div v-if="skippedShips.length" v-guide-anchor="'logistics.maintenance.skipped'" class="px-4 pb-3 caption" :data-maintenance-skipped="skippedShips.length"><strong>{{ exemptLead }}: {{ skippedNames }}.</strong> {{ skippedReason }}</div>
            <v-data-table v-keyboard-rows v-guide-anchor="'logistics.maintenance.table'" class="maintenance-location-table" :headers="locationHeaders" :items="visibleLocations" item-key="key" show-expand single-expand :expanded.sync="expandedLocations" :custom-sort="sortNullLast" :sort-by.sync="locationsTable.sortBy" :sort-desc.sync="locationsTable.sortDesc" :items-per-page.sync="locationsTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" @click:row="(item, { expand, isExpanded }) => expand(!isExpanded)">
              <template #[`item.name`]="{ item }">
                <div class="py-2" :data-location="item.key">
                  <div class="font-weight-medium"><span data-location-name>{{ item.name }}</span><page-link v-if="item.PopulationID" :to="colonyLink(item.PopulationID)" :name="item.name" class="ml-1" /></div>
                  <div class="caption text--secondary" data-location-place>{{ item.place }}</div>
                </div>
              </template>
              <template #[`item.stock`]="{ item }">
                <span class="text-no-wrap">
                  <help-tooltip v-if="item.belowWarning" :text="`Below the warning level of ${count(item.warningLevel)}`" dedicated><template #activator="{ on, attrs }"><v-icon small color="warning" v-bind="attrs" v-on="on">mdi-alert</v-icon></template></help-tooltip>
                  {{ count(item.stock) }}<provenance-mark v-if="item.stockUnknown" :result="item.stockResult" />
                </span>
                <help-tooltip v-if="item.supply || item.supplyUnknown" :text="item.supplyAbove === null ? '' : `${count(item.supplyAbove)} above the class minimums`" :disabled="item.supplyAbove === null" dedicated><template #activator="{ on, attrs }"><div class="caption text--secondary text-no-wrap" data-location-supply v-bind="attrs" v-on="on">{{ item.supply === null ? 'Supply ships not known' : `+${count(item.supply)} ${locationWords.supply}` }}<provenance-mark v-if="item.supplyUnknown" :result="item.supplyResult" /></div></template></help-tooltip>
              </template>
              <template #[`item.production`]="{ item }">
                <span v-if="item.production === null" class="text--secondary text-no-wrap">—<provenance-mark :result="item.productionResult" /></span>
                <template v-else-if="item.production > 0">
                  <span class="text-no-wrap">{{ count(item.production) }}<provenance-mark :result="item.productionResult" /></span>
                  <help-tooltip v-if="item.blocked > 0" :text="`The ${item.missing.join(', ')} in stock won't last a year at full production`" dedicated><template #activator="{ on, attrs }"><div class="caption error--text text-no-wrap" v-bind="attrs" v-on="on">Short of {{ item.missing.join(', ') }} (−{{ count(item.blocked) }})</div></template></help-tooltip>
                </template>
                <help-tooltip v-else-if="item.blocked > 0" :text="`Facilities are on but the colony has too little ${item.missing.join(', ')} in stock to make any MSP`" dedicated><template #activator="{ on, attrs }"><span class="text-no-wrap error--text" v-bind="attrs" v-on="on">No {{ item.missing.join(', ') }} ({{ count(item.blocked) }})</span></template></help-tooltip>
                <span v-else-if="item.potential > 0" class="text-no-wrap" :class="item.net < 0 ? 'error--text' : 'text--secondary'">Off ({{ count(item.potential) }})</span>
                <span v-else class="text--secondary">—</span>
                <div v-if="item.uncounted && item.production !== null" class="caption text--secondary text-no-wrap">{{ item.uncounted }} {{ item.uncounted === 1 ? 'colony' : 'colonies' }} not counted</div>
              </template>
              <template #[`item.loadSort`]="{ item }">
                <help-tooltip v-if="item.tons === null || item.capacity === null" :text="`${tons(item.tons)} maintained, capacity ${tons(item.capacity)}`" dedicated><template #activator="{ on, attrs }"><span class="caption text-no-wrap" v-bind="attrs" v-on="on">{{ tons(item.tons) }} / {{ tons(item.capacity) }}<provenance-mark :result="item.tons === null ? item.tonsResult : item.capacityResult" /></span></template></help-tooltip>
                <help-tooltip v-else-if="item.tons > 0 || item.capacity > 0" :text="`${tons(item.tons)} maintained, capacity ${tons(item.capacity)}`" dedicated>
                  <template #activator="{ on, attrs }">
                    <div class="load-cell" v-bind="attrs" v-on="on">
                      <div class="meter">
                        <div class="meter-fill" :class="{ warning: item.tons > item.capacity }" :style="{ width: `${item.capacity > 0 ? Math.min(100, (item.tons / item.capacity) * 100) : 100}%` }" />
                      </div>
                      <span class="caption text-no-wrap" :class="{ 'warning--text': item.tons > item.capacity }">{{ tons(item.tons) }} / {{ tons(item.capacity) }}</span>
                    </div>
                  </template>
                </help-tooltip>
                <span v-else class="text--secondary">—</span>
              </template>
              <template #[`item.upkeep`]="{ item }">
                <help-tooltip v-if="item.unmaintained && !item.noOverhauls" prose="No maintenance facilities or modules here: the ships' maintenance clocks are running" dedicated><template #activator="{ on, attrs }"><span class="error--text text-no-wrap" data-location-unmaintained v-bind="attrs" v-on="on">{{ locationWords.unmaintained }}</span></template></help-tooltip>
                <span v-else-if="item.upkeep === null" class="text--secondary text-no-wrap">—<provenance-mark :result="item.upkeepResult" /></span>
                <span v-else-if="item.upkeep > 0" class="text-no-wrap">{{ count(item.upkeep) }}<span v-if="item.rate !== null && item.rate < 1" class="caption warning--text"> at {{ percent(item.rate) }}</span></span>
                <span v-else class="text--secondary">—</span>
              </template>
              <template #[`item.net`]="{ item }">
                <span v-if="item.net === null" class="text--secondary text-no-wrap">—<provenance-mark :result="item.netResult" /></span>
                <span v-else class="text-no-wrap" :class="{ 'error--text': item.net < 0 }">{{ signed(item.net) }}<provenance-mark :result="item.netResult" /></span>
              </template>
              <template #[`item.runwaySort`]="{ item }">
                <span v-if="item.net === null" class="text--secondary">—<provenance-mark :result="item.netResult" /></span>
                <span v-else-if="item.runway !== null" class="text-no-wrap" :class="{ 'error--text': item.runway < 1, 'warning--text': item.runway >= 1 && item.runway < 5 }">{{ years(item.runway) }}<provenance-mark :result="item.netResult" /></span>
                <span v-else-if="item.runwayResult" class="text--secondary">—<provenance-mark :result="item.runwayResult" /></span>
                <span v-else-if="item.upkeep > 0" class="text--secondary">Covered</span>
                <span v-else class="text--secondary">—</span>
              </template>
              <template #expanded-item="{ headers: columns, item }">
                <td :colspan="columns.length" class="pa-3">
                  <maintenance-pool :location="item" :days="poolDays" :period="poolPeriod" />
                  <forward-repair-sites :key="`repair-${GameID}-${RaceID}-${item.key}`" class="maintenance-location-repair" :location="item" :colonies="colonies" />
                </td>
              </template>
            </v-data-table>
            <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice><ui-prose text="The supply caption shows the whole stock of the supply ships, while their class minimums appear in the open row. Production here counts stocked minerals alone; for incoming minerals, see [[ui:Maintenance supplies with incoming minerals]]." /></div>
          </v-card>

          <msp-supply :key="`${GameID}-${RaceID}`" :rows="mspSupplyTable" :state="mspSupplyState" :problems="mspSupply ? mspSupply.problems : []" :years="mspHorizon" :horizons="mspHorizonOptions" @years="mspHorizon = $event" @retry="retryMspSupply" />

          <base-checklist :key="`checklist-${GameID}-${RaceID}`" class="mt-3" :colonies="colonies" :locations="locations" :ships="maintenanceShips" :no-overhauls="noOverhauls" :supplied="mspSupplyTable" :years="mspHorizon" />

          <v-card is="page-section" v-if="supplyFleets.length" section="logistics.supply-ships" class="panel" data-summary="Review the fleets with supply ships and the supplies they have above their class minimums." elevation="1">
            <div class="panel-head">
              <span>Supply ships</span>
              <v-chip small>{{ count(supplyTotal.value) }} MSP above their minimums<template v-if="supplyTotal.unknown"> · {{ supplyTotal.unknown }} not known<provenance-mark :result="supplyTotal.result" /></template></v-chip>
            </div>
            <section-guide topic="logistics.supply-ships" />
            <v-data-table v-guide-anchor="'logistics.supply-ships.table'" :headers="supplyHeaders" :items="supplyFleets" item-key="FleetID" :custom-sort="sortNullLast" :sort-by.sync="supplyTable.sortBy" :sort-desc.sync="supplyTable.sortDesc" disable-pagination hide-default-footer dense>
              <template #[`item.FleetName`]="{ item }">
                <span>{{ item.FleetName }}</span><page-link :to="fleetRoutesLink(item.FleetID)" :name="item.FleetName" class="ml-1" /><page-link :to="linkTo.deployment({ fleet: item.FleetID })" :name="item.FleetName" data-link="deployment" />
              </template>
              <template #[`item.SupplyMSP`]="{ item }">{{ count(item.SupplyMSP) }}<provenance-mark v-if="item.SupplyMSP === null" rule="logistics.maintenanceStock" /></template>
            </v-data-table>
          </v-card>
        </template>

        <template v-else-if="view === 'reserves'">
          <resource-reserves :key="`${GameID}-${RaceID}`" data-guide-host kind="supplies" :colonies="colonies" :place="place" :modifier-of="modifierOf"><section-guide topic="logistics.reserves" /></resource-reserves>
        </template>

        <template v-else-if="view === 'ordnance'">
          <ordnance-stock :key="`${GameID}-${RaceID}`" />
        </template>

        <template v-else-if="view === 'summary'">
          <empire-summary :key="`${GameID}-${RaceID}`" :rows="summaryTable" :state="summaryState" :order="summaryOrder" @order="summaryOrder = $event" @retry="retrySummary" />
        </template>

        <template v-else-if="view === 'replenish'">
          <v-alert v-if="refused" type="warning" outlined dense dismissible class="mt-5 mb-0" data-link="notice" @input="refused = null">{{ refused.text }}</v-alert>
          <replenishment-sources :key="`${GameID}-${RaceID}`" :linked="replenishLinked" @picked="keepReplenish" />
        </template>

        <template v-else>
          <fleet-stations :key="`${GameID}-${RaceID}`" :state="stationState" :view="stationView" :repository="stationRepository" :repository-error="stationRepositoryError" :scope="stationScope" :context="stationContext" :database="database" :game-id="GameID" :race-id="RaceID" @retry="retryStations" @changed="stationsChanged" />
        </template>
      </template>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import classLabels from '../mixins/ship-class-label'

import ChartCanvas from '../components/charts/ChartCanvas.vue'
import SeriesKey from '../components/charts/SeriesKey.vue'
import { chartTheme } from '../components/charts/theme'
import BaseChecklist from '../components/logistics/BaseChecklist.vue'
import ForwardRepairSites from '../components/logistics/ForwardRepairSites.vue'
import MaintenancePool from '../components/logistics/MaintenancePool.vue'
import EmpireSummary from '../components/logistics/EmpireSummary.vue'
import MspSupply from '../components/logistics/MspSupply.vue'
import OrdnanceStock from '../components/logistics/OrdnanceStock.vue'
import FleetStations from '../components/fleets/FleetStations.vue'
import ResourceReserves from '../components/logistics/ResourceReserves.vue'
import FuelFigures from '../components/logistics/FuelFigures.vue'
import FuelReserves from '../components/logistics/FuelReserves.vue'
import HarvesterSizing from '../components/logistics/HarvesterSizing.vue'
import ReplenishmentSources from '../components/logistics/ReplenishmentSources.vue'
import SectionGuide from '../components/guide/SectionGuide.vue'
import HelpTooltip from '../components/help/HelpTooltip.vue'
import UiProse from '../components/help/UiProse.vue'
import LoadState from '../components/page/LoadState.vue'
import PageLink from '../components/page/PageLink.vue'
import ProvenanceMark from '../components/page/ProvenanceMark.vue'
import StatTiles from '../components/page/StatTiles.vue'
import PageSection from '../components/page/PageSection.vue'
import countFormat from '../mixins/count-format'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import loadState from '../mixins/load-state'
import fleetStations, { STATION_INPUTS, STATION_LABELS } from '../mixins/fleet-stations'
import persistedView, { oneOf, tableView } from '../mixins/persisted-view'
import productionModifiers from '../mixins/production-modifiers'
import { activeAppearance } from '../utilities/appearance'
import { populationName, systemBodyName } from '../utilities/aurora'
import { linkTo, place as placeKey, queryReplenish } from '../utilities/deep-links'
import { EXEMPT_NAMES_SHOWN, nameList, sentence } from '../utilities/deployment-view'
import { LOGISTICS_TOPICS } from '../utilities/guide/logistics'
import { allLoaded, joinLabels, tracked } from '../utilities/load-tracking'
import { NO_OVERHAULS, loadGameOption } from '../utilities/game-options'
import { CAPACITY_MODIFIER, MSP_MINERALS, columnTotal, compact, compactFigure, fullPowerBurn, harvesterReport, loadMspFacilities, loadMspPopulation, maintenanceLocations, maintenanceSupplyTotals, refineryYield, soriumLasts } from '../utilities/logistics'
import { EXEMPT, POOL_WORDS, SETTLED_POINTS, SKIPPED_REASON, loadMaintenanceShips, periodDays, shipFigures } from '../utilities/maintenance-pools'
import { donorTexts, drainTexts, harvesterDrains, loadFuelDonors, loadHarvesterFleets, tankerReport } from '../utilities/fuel-donors'
import { fuelReserveOf } from '../utilities/resource-reserves'
import { NOT_LEARNT, UNKNOWN_TEXT, isKnownNumber, rangeText, roundToDecimal, separatedNumber } from '../utilities/math'
import { wholeCapacity } from '../utilities/minerals'
import { loadNavalAdmins } from '../utilities/naval-admins'
import { sortNullLast, totalOf } from '../utilities/production'
import { hiddenDeposits } from '../utilities/deposit-survey'
import { describeResultRuns, isUnlearnt, sumLearnt, valueOrNull } from '../utilities/provenance'
import { MSP_HORIZONS, loadMspSupply, mspSupplyRows } from '../utilities/msp-supply'
import { SUMMARY_COLUMNS, loadSummarySources, summaryRows } from '../utilities/empire-logistics'
import { capacitySum, capacityTerms } from '../utilities/mining-data'

const INPUT_LABELS = {
  colonies: 'the colonies',
  maintenanceShips: 'the ships and their maintenance',
  noOverhauls: 'the game\'s No Overhauls option',
  harvesters: 'harvesters',
  burn: 'fuel burn by class',
  shipFuel: 'fuel on ships',
  navalAdmins: 'naval admin commands',
  populationProductionModifiers: 'production modifiers',
  mspSupply: 'the incoming minerals',
  fuelDonors: 'the fuel service of the ships',
  harvesterFleets: 'the fleets of the harvesters',
  summarySources: 'the ships, modules and services of the colony summary',
  ...STATION_LABELS,
}
// The read of the incoming minerals feeds the supplied-output panel alone, the read of the ships' fuel service the tanker panel and the fuel service column of the harvesters, and the read of the ships, modules and services of the colony summary that panel alone: the rest of the page never waits for them, and a failure of one is shown on its own panel.
const MSP_INPUTS = ['mspSupply']
const DONOR_INPUTS = ['fuelDonors']
const SUMMARY_INPUTS = ['summarySources']
const OPTIONAL_INPUTS = [...MSP_INPUTS, ...DONOR_INPUTS, ...SUMMARY_INPUTS]
// The read of the fleets of the harvesters feeds whether each harvester is drained into its fleet alone: until it is in, or when it fails, every harvester keeps the figure held to its own tanks and its drain reads as not known.
const DRAIN_INPUTS = ['harvesterFleets']
// The reads behind the fleet stations panel feed that panel alone, each with its own loading, failure and Retry there.
const CORE_INPUTS = Object.keys(INPUT_LABELS).filter((key) => !OPTIONAL_INPUTS.includes(key) && !DRAIN_INPUTS.includes(key) && !STATION_INPUTS.includes(key))
// Classes shown in the burn chart; the rest are folded into "Other classes".
const BURN_CLASSES = 12
const VIEW_NAMES = { fuel: 'Fuel', maintenance: 'Maintenance supplies', reserves: 'Reserves', ordnance: 'Ordnance', summary: 'Empire summary', stations: 'Fleet stations', replenish: 'Replenishment' }
const PAGE_SIZES = [15, 30, -1]
// How far ahead the harvesters' obtainable fuel looks, in years.
const HARVESTER_HORIZONS = [
  { years: 0.25, label: '3 mo' },
  { years: 0.5, label: '6 mo' },
  { years: 1, label: '1 y' },
  { years: 2, label: '2 y' },
  { years: 5, label: '5 y' },
]

const stripHtml = (text) => text.replace(/&mdash;/g, '—')

export default {
  name: 'LogisticsPage',
  components: { BaseChecklist, ChartCanvas, EmpireSummary, FleetStations, ForwardRepairSites, FuelFigures, FuelReserves, HarvesterSizing, HelpTooltip, LoadState, MaintenancePool, MspSupply, OrdnanceStock, PageLink, PageSection, ProvenanceMark, ReplenishmentSources, ResourceReserves, SectionGuide, SeriesKey, StatTiles, UiProse },
  mixins: [
    classLabels,
    countFormat,
    deepLink,
    fleetStations,
    guideTopics,
    loadState(INPUT_LABELS),
    productionModifiers,
    persistedView({
      view: { key: 'logisticsView', default: 'fuel', valid: oneOf(Object.keys(VIEW_NAMES)) },
      showIdleLocations: { key: 'logisticsShowIdleLocations', default: false },
      harvesterHorizon: { key: 'logisticsHarvesterHorizon', default: 1, valid: oneOf(HARVESTER_HORIZONS.map((option) => option.years)) },
      mspHorizon: { key: 'logisticsMspHorizon', default: 1, valid: oneOf(MSP_HORIZONS.map((option) => option.years)) },
      refineriesTable: tableView('logisticsRefineriesTable', { sortBy: ['FuelStockpile'], sortDesc: [true], itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }),
      harvestersTable: tableView('logisticsHarvestersTable', { itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }),
      tankersTable: tableView('logisticsTankersTable', { sortBy: ['Fuel'], sortDesc: [true], itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }),
      locationsTable: tableView('logisticsLocationsTable', { sortBy: ['runwaySort'], sortDesc: [false], itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }),
      supplyTable: tableView('logisticsSupplyTable', {}),
      summaryOrder: { key: 'logisticsSummaryOrder', default: 'capacity', valid: oneOf(SUMMARY_COLUMNS.map((column) => column.key)) },
    }),
  ],
  data() {
    return {
      guideTopics: LOGISTICS_TOPICS,
      linkTo,
      // The fleet and service a link names for the Replenishment view, until that view has taken them, and what it has picked since: { fleet, service }, or null.
      replenishLinked: null,
      replenishPicked: null,
      // A link to that view that cannot be read, kept in the address until another fleet or service is picked: { query, text }.
      refused: null,
      pageSizes: PAGE_SIZES,
      // The maintenance location whose pool is open (one at a time, not kept between visits).
      expandedLocations: [],
      horizonOptions: HARVESTER_HORIZONS,
      mspHorizonOptions: MSP_HORIZONS,
      sortNullLast,
      notLearnt: NOT_LEARNT,
      // The fuel reserves of ships and ship classes as the Fuel panel's records give them ({ ready, table }), null until the panel has read them.
      fuelReserves: null,
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),

    appearance() {
      return activeAppearance()
    },

    theme() {
      return chartTheme(this.appearance)
    },

    raceFuelProduction() {
      return this.colonies.length ? this.colonies[0].FuelProduction : 0
    },

    raceMspProduction() {
      return this.colonies.length ? this.colonies[0].MSPProduction : 0
    },

    mspMineralsText() {
      return MSP_MINERALS.map((mineral) => `${mineral.perMsp} t of ${mineral.name}`).join(', ').replace(/, ([^,]*)$/, ' and $1') + ' per MSP'
    },

    // The reads behind the page's own panels that failed: the read of the incoming minerals is its own (`mspSupplyState`).
    failedInputs() {
      return CORE_INPUTS.filter((key) => this.loadErrors[key])
    },

    inputsLoaded() {
      return allLoaded(this.loadErrors, CORE_INPUTS)
    },

    // The read of the incoming minerals: loading until it has settled, else the words naming it with its message. The panel shows no figures from a read that is in flight or failed.
    mspSupplyState() {
      return this.optionalState(MSP_INPUTS)
    },

    // The read of the ships' fuel service, in the same way: the tanker panel and the fuel service of the harvesters show no figure from a read that is in flight or failed.
    donorState() {
      return this.optionalState(DONOR_INPUTS)
    },

    // The read of the ships, modules and services of the colony summary, in the same way: the summary shows no figure from a read that is in flight or failed.
    summaryState() {
      return this.optionalState(SUMMARY_INPUTS)
    },

    // The read of the fleets of the harvesters, in the same way: no harvester counts as drained from a read that is in flight or failed.
    drainFleetState() {
      return this.optionalState(DRAIN_INPUTS)
    },

    // Whether the game empties each harvester's tanks into its fleet, by ShipID; null until the read of the fleets is in.
    harvesterDrainMap() {
      if (!this.harvesterFleets || this.drainFleetState.loading || this.drainFleetState.failed) {
        return null
      }

      return harvesterDrains(this.harvesterFleets)
    },

    // The player's fuel reserve that holds for each ship by its ID (its own, else its class's), null for a ship with none.
    reserveByShip() {
      const table = this.fuelReserves && this.fuelReserves.ready ? this.fuelReserves.table : null

      return new Map((this.fuelDonors || []).map((ship) => [ship.ShipID, table ? fuelReserveOf(table, ship) : null]))
    },

    // The ships that can serve fuel with their donor results and totals, null until the read is in. The surplus of a ship that may serve and the total are worked out only once the reserve records are read: until then they read as not read, and the stored fuel and the game's permission stay.
    donorReport() {
      if (!this.fuelDonors || this.donorState.loading || this.donorState.failed) {
        return null
      }

      return tankerReport(this.fuelDonors, { reserveRead: Boolean(this.fuelReserves && this.fuelReserves.ready), reserveOf: (ship) => (this.reserveByShip.get(ship.ShipID) || { amount: null }).amount })
    },

    // The tanker table lists every ship that is designated a tanker, has a refuelling rate or mounts a transfer system.
    tankerRows() {
      return this.donorReport ? this.donorReport.rows.filter((row) => row.listed) : []
    },

    // The donor result of each ship by its ID, for the harvesters.
    donorByShip() {
      return new Map((this.donorReport ? this.donorReport.rows : []).map((row) => [row.ShipID, row]))
    },

    // The supplied maintenance output of each colony over the chosen period, null until the read is in.
    mspSupplyTable() {
      if (!this.mspSupply || this.mspSupplyState.loading || this.mspSupplyState.failed) {
        return null
      }

      return mspSupplyRows({ colonies: this.colonies, sources: this.mspSupply, modifierOf: this.modifierOf, navalAdmins: this.navalAdmins, RaceID: this.RaceID, years: this.mspHorizon }).map((row) => ({ ...row, name: row.colony.PopName, place: this.place(row.colony) }))
    },

    // The colony summary, null until the read is in: the rows of the game's Empire Logistics list in the chosen order.
    summaryTable() {
      if (!this.summarySources || this.summaryState.loading || this.summaryState.failed) {
        return null
      }

      return summaryRows({ colonies: this.colonies, sources: this.summarySources, modifierOf: this.modifierOf, order: this.summaryOrder }).map((row) => ({ ...row, name: row.colony.PopName, place: this.place(row.colony) }))
    },

    // FUEL

    refineryRows() {
      return this.colonies.filter((colony) => colony.FuelStockpile >= 1 || wholeCapacity(colony.Refineries, colony.RefineriesTerms) !== 0).map((colony) => {
        const outputResult = refineryYield(colony, this.modifierOf(colony.PopulationID))
        const output = valueOrNull(outputResult)
        const soriumResult = soriumLasts(colony, outputResult)
        const soriumYears = valueOrNull(soriumResult)

        return {
          ...colony,
          name: colony.PopName,
          place: this.place(colony),
          output,
          outputResult,
          idleReason: wholeCapacity(colony.Refineries, colony.RefineriesTerms) < 1 || output === null || output > 0 ? null : !colony.FuelProdStatus ? 'Turned off' : colony.Sorium <= 0 ? 'No Sorium' : 'No workers',
          soriumYears,
          soriumResult,
          soriumSort: soriumYears,
          belowWarning: colony.WarningFuel > 0 && colony.FuelStockpile < colony.WarningFuel,
        }
      })
    },

    // The refineries' output summed over the colonies that have a figure, with how many do not.
    refineryTotals() {
      const { result, unknown } = totalOf('logistics.refineryOutput', this.refineryRows.map((row) => row.outputResult), ['colony', 'colonies'])

      return { result, unknown, litres: valueOrNull(result) }
    },

    harvesterRows() {
      return harvesterReport(this.harvesters, { admins: this.navalAdmins, horizon: this.harvesterHorizon, drains: this.harvesterDrainMap }).rows.map((row) => ({
        ...row,
        body: row.SystemBodyID ? (row.SystemBodyName ? `${row.SystemName} · ${row.SystemBodyName}` : systemBodyName(row, { Name: row.SystemName })) : `${row.SystemName}, deep space`,
        perYearSort: isUnlearnt(row.rate) ? NOT_LEARNT : row.perYear,
        obtainableLitresSort: isUnlearnt(row.obtainable) ? NOT_LEARNT : row.obtainableLitres,
        fillYearsSort: row.fillRoom > 0 && isUnlearnt(row.rate) ? NOT_LEARNT : row.fillYears,
        SoriumAmountSort: row.hiddenDeposit ? NOT_LEARNT : row.SoriumAmount,
        depositYearsSort: row.hiddenDeposit && row.obtainable.status !== 'unavailable' ? NOT_LEARNT : row.depositYears,
        tanks: row.capacity > 0 ? row.Fuel / row.capacity : 0,
        fuelDonor: this.donorByShip.has(row.ShipID) ? this.donorByShip.get(row.ShipID).donor : null,
        fuelRole: this.donorByShip.has(row.ShipID) ? this.donorByShip.get(row.ShipID).role : null,
        drainOrder: row.drain ? ['drained', 'unknown', 'not'].indexOf(row.drain.state) : 3,
      }))
    },

    // What the harvesters add within a year, for the fuel balance: the stock is made per year, so each is held to the room it can fill, its own tanks or, for one drained into its fleet, the tanks it feeds; and the full rate, held to the deposits alone.
    harvesterYear() {
      return harvesterReport(this.harvesters, { admins: this.navalAdmins, horizon: 1, drains: this.harvesterDrainMap })
    },

    horizonLabel() {
      return HARVESTER_HORIZONS.find((option) => option.years === this.harvesterHorizon).label
    },

    burnRows() {
      return this.burn.map((row) => {
        const full = fullPowerBurn(row)

        return { ...row, lifetime: row.DutyShips * full, moving: row.ShipsMoving * full }
      }).sort((a, b) => Math.max(b.lifetime, b.moving) - Math.max(a.lifetime, a.moving))
    },

    fuelTotals() {
      const colonyStock = columnTotal('logistics.fuelStock', this.colonies, 'FuelStockpile', 'the colony\'s fuel stockpile', ['colony', 'colonies'])
      const tankerStock = columnTotal('logistics.fuelStock', this.shipFuel.filter((row) => row.FuelTanker), 'Fuel', 'the fuel aboard', ['tanker', 'tankers'])
      const shipStock = columnTotal('logistics.fuelStock', this.shipFuel.filter((row) => !row.FuelTanker), 'Fuel', 'the fuel aboard', ['ship', 'ships'])
      const stockResult = totalOf('logistics.fuelStock', [colonyStock.result, tankerStock.result, shipStock.result], ['stock', 'stocks']).result
      const colonies = colonyStock.value
      const tankers = tankerStock.value
      const ships = shipStock.value
      const refineries = this.refineryTotals.litres
      const harvesters = this.harvesterYear.litres
      const harvestersKnown = this.harvesterYear.knownLitres
      const lifetime = this.burnRows.reduce((sum, row) => sum + row.lifetime, 0)
      const moving = this.burnRows.reduce((sum, row) => sum + row.moving, 0)

      const high = Math.max(lifetime, moving)
      const production = refineries === null || harvesters === null ? null : refineries + harvesters
      const productionAtLeast = this.harvesterYear.drainUnknown > 0
      const net = productionAtLeast || production === null || this.refineryTotals.unknown ? null : production - high
      const stock = valueOrNull(stockResult)
      const stockUnknown = colonyStock.unknown + tankerStock.unknown + shipStock.unknown
      const stockYears = net !== null && net < 0 && stock > 0 && !stockUnknown ? stock / -net : null

      return { colonies, tankers, ships, stock, stockResult, stockUnknown, refineries, refineriesUnknown: this.refineryTotals.unknown, harvesters, harvestersKnown, harvestersUnknown: this.harvesterYear.unknown, harvestersGaps: this.harvesterYear.gaps, harvestersDrainUnknown: this.harvesterYear.drainUnknown, productionAtLeast, harvestersFull: this.harvesterYear.fullRate.litres, harvestersFullKnown: this.harvesterYear.fullRate.knownLitres, harvestersFullUnknown: this.harvesterYear.fullRate.unknown, production, net, stockYears, low: Math.min(lifetime, moving), high, lifetime, moving }
    },

    // Only the obtainable fuel contributes to production. A lower bound cannot determine a signed balance or a stock lifetime.
    madeResult() {
      if (!this.refineryRows.length) return this.harvesterYear.result
      if (!this.harvesterYear.rows.length) return this.refineryTotals.result
      return sumLearnt({ rule: 'logistics.harvesterObtainable', results: [this.refineryTotals.result, this.harvesterYear.result] })
    },
    fuelBalance() {
      const totals = this.fuelTotals
      const largest = Math.max(this.madeResult.value ?? 0, this.harvesterYear.fullRate.result.value ?? 0, totals.high) || 1
      const line = (key, label, value, color) => ({ key, label, value, color, width: value ? (value / largest) * 100 : 0 })
      const harvestLine = (key, label, result, color, drain = 0) => {
        const hidden = result.inputs.hidden.length
        const notes = [hidden ? `not learnt for ${hidden} of ${this.harvesterYear.rows.length}` : '', result.inputs.missing.length ? 'missing inputs' : '', drain ? `drain not known for ${drain}` : ''].filter(Boolean)

        return { ...line(key, notes.length ? `${label} (${notes.join('; ')})` : label, result.value, color), result, atLeast: (hidden > 0 || drain > 0) && result.value !== null }
      }
      const harvesterLines = this.harvesterYear.rows.length ? [harvestLine('harvesters', 'Harvesters, fit in tanks', this.harvesterYear.result, 'success', totals.harvestersDrainUnknown), harvestLine('harvesters-full', 'Harvesters, full rate', this.harvesterYear.fullRate.result, 'grey')] : []

      return [
        {
          label: 'Made',
          result: this.madeResult,
          // A harvester whose drain is not known is held to its own tanks, so the total is a minimum while any is.
          total: `${(totals.productionAtLeast || this.madeResult.inputs.hidden.length) && this.madeResult.value !== null ? 'at least ' : ''}${this.litres(this.madeResult.value)}`,
          atLeast: (totals.productionAtLeast || this.madeResult.inputs.hidden.length > 0) && this.madeResult.value !== null,
          lines: [line('refineries', `Refineries${totals.refineriesUnknown ? ` (${totals.refineriesUnknown} unknown)` : ''}`, totals.refineries, 'success'), ...harvesterLines],
        },
        {
          label: 'Burned (estimate)',
          total: this.litresRange(totals.low, totals.high),
          lines: [line('lifetime', 'Lifetime average', totals.lifetime, 'primary'), line('moving', 'Moving now, full power', totals.moving, 'primary')],
        },
      ]
    },

    burnChart() {
      const shown = this.burnRows.slice(0, BURN_CLASSES)
      const rest = this.burnRows.slice(BURN_CLASSES)
      const rows = rest.length ? [...shown, { ClassName: `Other classes (${rest.length})`, lifetime: rest.reduce((sum, row) => sum + row.lifetime, 0), moving: rest.reduce((sum, row) => sum + row.moving, 0) }] : shown
      const [first, second] = this.theme.categorical

      return {
        labels: rows.map((row) => this.shipClassLabel(row.ClassName, row.ShipClassID)),
        datasets: [
          { label: 'Lifetime average', data: rows.map((row) => row.lifetime), backgroundColor: first, maxBarThickness: 10 },
          { label: 'Moving now, full power', data: rows.map((row) => row.moving), backgroundColor: second, maxBarThickness: 10 },
        ],
      }
    },

    burnOptions() {
      return {
        indexAxis: 'y',
        scales: {
          x: { beginAtZero: true, ticks: { callback: (value) => `${compact(value)} L` } },
          y: { grid: { display: false } },
        },
        plugins: {
          tooltip: {
            callbacks: {
              label: (item) => `${item.dataset.label}: ${this.litres(item.raw)} a year`,
            },
          },
        },
      }
    },

    // MAINTENANCE

    locations() {
      const economicModifier = this.colonies.length ? this.colonies[0].EconomicProdModifier : 1
      const maintenanceCapacity = this.colonies.length ? this.colonies[0].MaintenanceCapacity : 0

      return maintenanceLocations({ colonies: this.colonies, ships: this.maintenanceShips, modifierOf: this.modifierOf, maintenanceCapacity, economicModifier, noOverhauls: this.noOverhauls }).map((location) => {
        const pool = location.pool
        // A pool is named and placed from its anchor: the anchor colony, or for a module ship the most populous colony in the anchor's system. Sources of other systems within the grouping distance are sources and nothing more.
        const here = pool ? location.located.filter((colony) => colony.SystemID === pool.SystemID) : location.located
        const anchor = pool && pool.anchor.kind === 'colony' ? here.find((colony) => colony.PopulationID === pool.anchor.id) : null
        const main = anchor || here.slice().sort((a, b) => b.Population - a.Population || b.MaintenanceStockpile - a.MaintenanceStockpile)[0]
        const local = pool ? location.shipRows.filter((ship) => ship.SystemID === pool.SystemID) : location.shipRows
        const shipsHere = local.length ? local : location.shipRows
        const named = shipsHere.filter((ship) => shipFigures(ship).MaintainedShips > 0 || shipFigures(ship).SupplyMSP > 0 || Number(ship.Modules) > 0)
        const fleetNames = [...new Set((named.length ? named : shipsHere).map((ship) => ship.FleetName))]
        const unmaintained = location.tons > 0 && location.capacity !== null && location.capacity <= 0

        return {
          ...location,
          PopulationID: main ? main.PopulationID : null,
          name: main ? main.PopName : fleetNames.slice(0, 2).join(', '),
          place: main ? this.place(main) : `${shipsHere[0].SystemName || 'Unknown system'}, deep space`,
          unmaintained,
          belowWarning: location.warningLevel > 0 && location.stock !== null && location.stock < location.warningLevel,
          // The load unknown (null) sorts last: a tonnage or a capacity the save does not give is no load of 0.
          loadSort: location.tons === null || (location.capacity === null && location.tons > 0) ? null : location.capacity > 0 ? location.tons / location.capacity : location.tons > 0 ? Infinity : 0,
          // Ships with no maintenance at all first, then the stock that runs out soonest, then the locations whose runway is unknown.
          runwaySort: unmaintained ? -1 : location.net === null || (location.runway === null && location.net < 0) ? null : location.runway ?? Infinity,
        }
      }).filter((location) => location.tons > 0 || location.tons === null || location.stock >= 1 || location.stockUnknown > 0 || location.potential > 0 || location.potential === null || location.supply > 0 || location.supplyUnknown > 0)
    },

    visibleLocations() {
      return this.showIdleLocations ? this.locations : this.locations.filter((location) => location.tons > 0 || location.tons === null || location.supply > 0 || location.supplyUnknown > 0)
    },

    // The ships the game leaves out of maintenance, which join no location. With overhauls off no ship is maintained, and the line above the table says so.
    skippedShips() {
      return this.noOverhauls === true ? [] : this.maintenanceShips.filter((ship) => shipFigures(ship).skipped)
    },

    skippedNames() {
      return nameList(this.skippedShips.map(({ ShipName, FleetName }) => `${ShipName} (${FleetName})`), EXEMPT_NAMES_SHOWN)
    },

    exemptLead() {
      return EXEMPT
    },

    skippedReason() {
      return `${sentence(SKIPPED_REASON)}.`
    },

    // Spare supplies aboard the supply ships, grouped by fleet.
    supplyFleets() {
      const fleets = new Map()

      this.maintenanceShips.forEach((ship) => {
        const figures = shipFigures(ship)
        const fleet = fleets.get(ship.FleetID) || { FleetID: ship.FleetID, FleetName: ship.FleetName, SystemName: ship.SystemName, SupplyShips: 0, SupplyMSP: 0 }

        fleet.SupplyShips += figures.designated === true ? 1 : 0
        fleet.SupplyMSP += figures.SupplyAboveMinimum
        fleets.set(ship.FleetID, fleet)
      })

      return [...fleets.values()].filter((fleet) => fleet.SupplyMSP >= 1).map((fleet) => ({ ...fleet, place: fleet.SystemName || 'Unknown system' })).sort((a, b) => b.SupplyMSP - a.SupplyMSP)
    },

    supplyTotal() {
      return columnTotal('logistics.maintenanceStock', this.supplyFleets, 'SupplyMSP', 'the spare MSP of the supply ships', ['fleet', 'fleets'])
    },

    // The period the open pool is worked out over: the horizon the incoming-minerals panel below is set to.
    poolDays() {
      return periodDays(this.mspHorizon)
    },

    poolPeriod() {
      return MSP_HORIZONS.find((option) => option.years === this.mspHorizon).label
    },

    groupingText() {
      return SETTLED_POINTS.find((point) => point.key === 'grouping').text
    },

    locationWords() {
      return POOL_WORDS.location
    },

    mspTotals() {
      const sum = (key) => this.locations.reduce((total, location) => total + (location[key] ?? 0), 0)
      const unmaintained = this.locations.filter((location) => location.unmaintained)

      return {
        ...maintenanceSupplyTotals(this.locations, this.modifierOf),
        upkeep: sum('upkeep'),
        upkeepUnknown: this.locations.filter((location) => location.upkeep === null).length,
        overloaded: this.locations.filter((location) => location.rate !== null && location.rate < 1 && location.capacity > 0).length,
        short: this.locations.filter((location) => location.runway !== null && location.runway < 5).length,
        unmaintainedShips: unmaintained.reduce((total, location) => total + (location.ships ?? 0), 0),
        unmaintainedTons: unmaintained.reduce((total, location) => total + location.tons, 0),
      }
    },

    tiles() {
      const fuel = this.fuelTotals
      const msp = this.mspTotals
      const fuelNet = fuel.net
      const hidden = this.madeResult.inputs.hidden.length
      const netHidden = hidden && !this.madeResult.inputs.missing.length && !fuel.refineriesUnknown
      const coverage = `not learnt for ${hidden} of ${this.harvesterYear.rows.length} harvesters`
      const mspNet = msp.production === null || msp.upkeepUnknown ? null : msp.production - msp.upkeep
      const mspStock = valueOrNull(msp.stockResult)
      const fuelDown = fuelNet !== null && fuelNet < 0
      const mspDown = mspNet !== null && mspNet < 0

      return [
        {
          label: 'Fuel stock',
          hook: 'fuelStock',
          value: this.litres(valueOrNull(fuel.stockResult)),
          note: `Colonies ${this.litres(fuel.colonies)}, tankers ${this.litres(fuel.tankers)}, other ships ${this.litres(fuel.ships)}${fuel.stockUnknown ? `; ${fuel.stockUnknown} stocks not counted` : ''}`,
          titleProse: describeResultRuns(fuel.stockResult),
        },
        {
          label: 'Fuel per year',
          hook: 'fuelPerYear',
          value: netHidden ? 'Not learnt' : this.signedLitres(fuelNet),
          result: netHidden ? hiddenDeposits('logistics.harvesterObtainable', 'the Sorium available to each harvester') : null,
          note: netHidden ? `Made${this.madeResult.value === null ? '' : ` at least ${this.litres(this.madeResult.value)};`} ${coverage}. Burned about ${this.litresRange(fuel.low, fuel.high)}.` : `Made ${fuel.productionAtLeast && fuel.production !== null ? 'at least ' : ''}${this.litres(fuel.production)}${fuel.harvestersDrainUnknown ? ` (the drain of ${fuel.harvestersDrainUnknown} ${fuel.harvestersDrainUnknown === 1 ? 'harvester is not known, so it is held to its' : 'harvesters is not known, so they are held to their'} own tanks)` : ''}${fuel.refineriesUnknown ? ` (${fuel.refineriesUnknown} ${fuel.refineriesUnknown === 1 ? 'colony' : 'colonies'} not counted)` : ''}${fuel.harvestersUnknown ? ` (${fuel.harvestersUnknown} harvesters have no figure, so the total and the balance are not given: ${fuel.harvestersGaps.join('; ')}; the known output of the rest is ${this.litres(fuel.refineries === null ? null : fuel.refineries + fuel.harvestersKnown)})` : ''}, burned about ${this.litresRange(fuel.low, fuel.high)}${fuel.stockYears !== null ? `: stock lasts ${this.years(fuel.stockYears)}` : ''}`,
          titleProse: [{ text: 'Refineries: ' }, ...describeResultRuns(this.refineryTotals.result), { text: `.${this.harvesterYear.rows.length ? ` Harvesters, fit in tanks: ${fuel.harvestersUnknown ? `${fuel.harvestersUnknown} of ${this.harvesterYear.rows.length} have no figure, so the fuel made and the balance are not given.` : 'every harvester has a figure.'} Harvesters at their full rate would make ${this.litres(fuel.harvestersFull)} if every tank were emptied between harvests; that figure is not counted in the fuel made.` : ''} The balance takes the higher of the two burn estimates.` }],
          icon: fuelNet === null ? null : fuelDown ? 'mdi-trending-down' : 'mdi-trending-up',
          iconColor: fuelDown ? 'error' : 'success',
        },
        {
          label: 'Maintenance supplies',
          hook: 'mspStock',
          value: mspStock === null ? UNKNOWN_TEXT : `${this.count(mspStock)} MSP`,
          note: `${msp.unmaintainedShips ? `${this.count(msp.unmaintainedShips)} ships (${this.tons(msp.unmaintainedTons)}) are away from any maintenance` : `${this.count(msp.supply)} on supply ships; every ship is at a maintenance location`}${msp.stockUnknown ? `; ${msp.stockUnknown} stocks not counted` : ''}`,
          titleProse: describeResultRuns(msp.stockResult),
          icon: msp.unmaintainedShips ? 'mdi-alert' : null,
          iconColor: 'warning',
        },
        {
          label: 'Supplies per year',
          hook: 'mspPerYear',
          value: this.signed(mspNet),
          note: `Made ${this.count(msp.production)}${msp.uncounted ? ` (${msp.uncounted} ${msp.uncounted === 1 ? 'colony' : 'colonies'} not counted)` : ''}${msp.potential > msp.production ? ` (${this.count(msp.potential)} with all on and supplied)` : ''}, used ${msp.upkeepUnknown ? `${this.count(msp.upkeep)} at the ${this.locations.length - msp.upkeepUnknown} locations that have a figure (${msp.upkeepUnknown} unknown)` : this.count(msp.upkeep)}${msp.short ? `; ${msp.short} running low` : ''}`,
          titleProse: [...describeResultRuns(msp.productionResult), ...(msp.upkeepUnknown ? [{ text: `. The upkeep of ${msp.upkeepUnknown} locations is not known, so the net is not given.` }] : [])],
          icon: mspNet === null ? null : mspDown ? 'mdi-trending-down' : 'mdi-trending-up',
          iconColor: mspDown ? 'error' : 'success',
        },
      ]
    },

    refineryHeaders() {
      return [
        { text: 'Colony', value: 'name' },
        { text: 'Fuel', value: 'FuelStockpile', align: 'end' },
        { text: 'Refineries', value: 'Refineries', align: 'end' },
        { text: 'Made / yr', value: 'output', align: 'end' },
        { text: 'Sorium (t)', value: 'Sorium', align: 'end' },
        { text: 'Sorium lasts', value: 'soriumSort', align: 'end' },
        { text: 'Services', value: 'services', sortable: false },
      ]
    },

    harvesterHeaders() {
      return [
        { text: 'Ship', value: 'ShipName' },
        { text: 'At', value: 'body' },
        { text: 'Modules', value: 'modules', align: 'end' },
        { text: 'Rate / yr (uncapped)', value: 'perYearSort', align: 'end' },
        { text: `Fits in ${this.horizonLabel}`, value: 'obtainableLitresSort', align: 'end' },
        { text: 'Drained into fleet', value: 'drainOrder' },
        { text: 'Tank room', value: 'room', align: 'end' },
        { text: 'Tanks fill in', value: 'fillYearsSort', align: 'end' },
        { text: 'Sorium left (t)', value: 'SoriumAmountSort', align: 'end' },
        { text: 'Deposit lasts', value: 'depositYearsSort', align: 'end' },
        { text: 'Fuel service', value: 'service', sortable: false },
      ]
    },

    tankerHeaders() {
      return [
        { text: 'Ship', value: 'ShipName' },
        { text: 'Role', value: 'role' },
        { text: 'Stored fuel', value: 'Fuel', align: 'end' },
        { text: 'Class minimum', value: 'MinimumFuel', align: 'end' },
        { text: 'Local reserve', value: 'reserve', align: 'end', sortable: false },
        { text: 'Eligible surplus', value: 'eligibleSurplus', align: 'end' },
        { text: 'Service', value: 'service', sortable: false },
      ]
    },

    locationHeaders() {
      return [
        { text: 'Location', value: 'name' },
        { text: 'MSP stock', value: 'stock', align: 'end' },
        { text: 'Made / yr', value: 'production', align: 'end' },
        { text: 'Maintained / capacity', value: 'loadSort' },
        { text: 'Used / yr', value: 'upkeep', align: 'end' },
        { text: 'Net / yr', value: 'net', align: 'end' },
        { text: 'Lasts', value: 'runwaySort', align: 'end' },
      ]
    },

    supplyHeaders() {
      return [
        { text: 'Fleet', value: 'FleetName' },
        { text: 'System', value: 'place' },
        { text: 'Supply ships', value: 'SupplyShips', align: 'end' },
        { text: 'MSP above minimum', value: 'SupplyMSP', align: 'end' },
      ]
    },

    linkQuery() {
      return this.refused ? this.refused.query : linkTo.logistics(this.view, this.replenishPicked || this.replenishLinked || {}).query
    },

    linkLabel() {
      return VIEW_NAMES[this.view]
    },
  },
  watch: {
    // The fleets of a link or a pick are those of the race it was made for.
    RaceID() {
      this.replenishLinked = null
      this.replenishPicked = null
      this.refused = null
    },
    view(value) {
      if (value !== 'replenish') this.refused = null
    },
  },
  methods: {
    isUnlearnt,
    applyLink(query) {
      const view = [].concat(query.view)[0]

      this.setUnsaved('view', Object.keys(VIEW_NAMES).includes(view) ? view : 'fuel')
      const { problems, ...named } = this.view === 'replenish' ? queryReplenish(query) : { problems: [] }

      // A refused link leaves the picks as they are.
      if (!problems.length) this.replenishPicked = null
      this.replenishLinked = this.view === 'replenish' && !problems.length ? Object.freeze(named) : null
      this.refused = problems.length ? { query: { ...query }, text: `The link is not applied: ${problems.join('; ')}.` } : null
    },

    // `changed`: a fleet or a service was picked, and the view did not only open on those it keeps.
    keepReplenish(picked, changed) {
      this.replenishPicked = picked
      if (this.refused && !changed) return
      this.refused = null
      this.replenishLinked = null
    },

    colonyLink(populationId) {
      return linkTo.colonyOutlook(populationId)
    },

    limitText(row) {
      const text = { tanks: 'Limited by tank room', 'fleet tanks': 'Limited by the tanks it feeds', 'transfer rate': 'Limited by its transfer rate', deposit: 'Limited by the deposit', rate: 'At the full rate' }[row.limit]
      const fleet = row.overFleet ? '; the drained harvesters of its fleet share tanks that cannot take them all' : ''

      return row.overDeposit ? `${text}; the ${row.ships} ships on it share a deposit that cannot cover them all${fleet}` : `${text}${fleet}`
    },

    fleetRoutesLink(fleetId) {
      return linkTo.routes({ from: placeKey.fleet(fleetId) })
    },

    // The words of a harvester's drain.
    drainText(drain) {
      return drainTexts(drain)
    },

    // The ships a drained harvester empties into, the first two by name and the rest counted, with its fleet.
    drainIntoText(drain) {
      const names = drainTexts(drain).into

      return `${names.slice(0, 2).join(', ')}${names.length > 2 ? ` and ${names.length - 2} more` : ''} · ${drain.FleetName}`
    },

    // The colony's overall production modifier, null while the save does not give it.
    modifierOf(populationId) {
      const modifiers = this.populationProductionModifiers[populationId]

      return modifiers && isKnownNumber(modifiers.OverallProductionModifier) ? modifiers.OverallProductionModifier : null
    },

    place(colony) {
      return stripHtml(populationName(colony)).replace(` — ${colony.PopName}`, '')
    },

    signed(value) {
      return isKnownNumber(value) ? `${value < 0 ? '−' : '+'}${this.count(Math.abs(value))}` : UNKNOWN_TEXT
    },
    tons(value) {
      return isKnownNumber(value) ? `${compact(value)} t` : UNKNOWN_TEXT
    },
    litres(value) {
      return isKnownNumber(value) ? `${compact(value)} L` : UNKNOWN_TEXT
    },
    // A range of litres with the unit once, after the second figure: `5–9 L`, `5.3 M to 9.2 M L`.
    litresRange(low, high) {
      return rangeText(low, high, { format: (value) => compactFigure(value, ' L') })
    },
    signedLitres(value) {
      return isKnownNumber(value) ? `${value < 0 ? '−' : '+'}${this.litres(Math.abs(value))}` : UNKNOWN_TEXT
    },
    percent(fraction) {
      return isKnownNumber(fraction) ? `${roundToDecimal(fraction * 100, 0)}%` : UNKNOWN_TEXT
    },
    years(value) {
      if (!isKnownNumber(value)) {
        return UNKNOWN_TEXT
      } else if (value > 10000) {
        return '> 10,000 y'
      } else if (value < 1) {
        return `${Math.max(1, Math.round(value * 12))} mo`
      }

      return `${separatedNumber(roundToDecimal(value, value < 100 ? 1 : 0), this.separator)} y`
    },

    // The words of the failed reads among `keys`, or the loading state until they have all settled.
    optionalState(keys) {
      const failed = keys.filter((key) => this.loadErrors[key])

      return { loading: failed.length === 0 && !allLoaded(this.loadErrors, keys), failed: joinLabels(failed.map((key) => INPUT_LABELS[key])), error: failed.length ? this.loadErrors[failed[0]] : '' }
    },

    // A figure of litres written whole, a dash when it is not known.
    exactLitres(value) {
      return isKnownNumber(value) ? `${this.count(value)} L` : UNKNOWN_TEXT
    },

    // The words of a ship's donor result.
    donorText(row) {
      return donorTexts(row.donor, (value) => this.exactLitres(value))
    },

    // Where a ship's reserve is set, on the ship or on its class, with the scenarios it comes from; empty when none is set.
    reserveSourceText(row) {
      const reserve = this.reserveByShip.get(row.ShipID)

      return reserve ? `Set on the ${reserve.source === 'ship' ? 'ship' : 'class'}${reserve.scenarios.length ? ` · ${reserve.scenarios.join(', ')}` : ''}` : ''
    },

    // Reads again the read of the incoming minerals, whether it failed whole or settled with sources it could not read.
    retryMspSupply() {
      MSP_INPUTS.forEach((key) => this.$asyncComputed[key].update())
    },

    retryDonors() {
      DONOR_INPUTS.forEach((key) => this.$asyncComputed[key].update())
    },

    retryDrains() {
      DRAIN_INPUTS.forEach((key) => this.$asyncComputed[key].update())
    },

    retrySummary() {
      SUMMARY_INPUTS.forEach((key) => this.$asyncComputed[key].update())
    },
  },
  asyncComputed: {
    // Every colony, with what both fuel and maintenance need. Services: refuel needs a spaceport or refuelling station; resupply a spaceport, cargo shuttle station or maintenance facility.
    colonies: {
      get: tracked('colonies', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const colonies = await this.database.query(`select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.Population, FCT_Race.NPR, FCT_Population.Efficiency, FCT_Population.SystemBodyID, FCT_Population.SystemID, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, FCT_Population.MaintenanceStockpile, FCT_Population.MaintProdStatus, FCT_Population.WarningMSP, FCT_Population.FuelStockpile, FCT_Population.FuelProdStatus, FCT_Population.WarningFuel, FCT_Population.Sorium, FCT_RaceSysSurvey.Name as SystemName, FCT_Star.ComponentNumber, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBody.BodyClass, FCT_SystemBodyName.Name as SystemBodyName, FCT_Race.MSPProduction, FCT_Race.MaintenanceCapacity, FCT_Race.FuelProduction, FCT_Race.EconomicProdModifier, ${CAPACITY_MODIFIER} as CapacityModifier, FCT_Population.Duranium, FCT_Population.Uridium, FCT_Population.Gallicite,
          case when VIR_Installations.PopID is null then 0 else VIR_Installations.Mines end as Mines, case when VIR_Installations.PopID is null then 0 else VIR_Installations.Refineries end as Refineries, VIR_Installations.RefineriesTerms, coalesce(VIR_Installations.Refuel, 0) as CanRefuel, coalesce(VIR_Installations.Resupply, 0) as CanResupply from FCT_Population inner join FCT_Race on FCT_Race.RaceID = FCT_Population.RaceID left join DIM_PopPoliticalStatus on DIM_PopPoliticalStatus.StatusID = FCT_Population.PoliticalStatus left join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_Population.SystemBodyID and FCT_SystemBodyName.RaceID = FCT_Population.RaceID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Population.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Population.RaceID left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID
          left join (select FCT_PopulationInstallations.PopID, ${capacitySum('DIM_PlanetaryInstallation.RefineryProductionValue', 'DIM_PlanetaryInstallation.RefineryProductionValue > 0')} as Refineries, ${capacityTerms('DIM_PlanetaryInstallation.RefineryProductionValue', 'DIM_PlanetaryInstallation.RefineryProductionValue > 0')} as RefineriesTerms, ${capacitySum('DIM_PlanetaryInstallation.MiningProductionValue', 'DIM_PlanetaryInstallation.MiningProductionValue > 0')} as Mines, max(case when DIM_PlanetaryInstallation.MassRefuelling > 0 then 1 else 0 end) as Refuel, max(case when DIM_PlanetaryInstallation.MaintenanceValue > 0 or DIM_PlanetaryInstallation.CargoShuttleValue > 0 then 1 else 0 end) as Resupply from FCT_PopulationInstallations left join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = ${this.GameID} and (FCT_PopulationInstallations.Amount > 0 or FCT_PopulationInstallations.Amount is null) group by FCT_PopulationInstallations.PopID) as VIR_Installations on VIR_Installations.PopID = FCT_Population.PopulationID where FCT_Population.GameID = ${this.GameID} and FCT_Population.RaceID = ${this.RaceID}`).then(([items]) => items)

        const facilities = await loadMspFacilities(this.database, { GameID: this.GameID, RaceID: this.RaceID, colonies })
        return await loadMspPopulation(this.database, { GameID: this.GameID, RaceID: this.RaceID, colonies: facilities })
      }),
      default: [],
    },
    // The game's No Overhauls option (utilities/game-options.js): true, false, or null where the save does not hold it.
    noOverhauls: {
      get: tracked('noOverhauls', async function () {
        if (!this.database || !this.GameID) {
          return null
        }

        return await loadGameOption(this.database, { GameID: this.GameID }, NO_OVERHAULS)
      }),
      default: null,
    },
    // Every ship of the race with what its maintenance step reads (utilities/maintenance-pools.js): the fleet's place and assigned colony, the class's size, cost and designations, the ship's state and own stock, and the undamaged maintenance modules and cargo shuttle bays.
    maintenanceShips: {
      get: tracked('maintenanceShips', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadMaintenanceShips(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    // The race's harvesters: the undamaged modules and tank capacity (class components less the first damage row of each component), the gas giant or super-Jovian at the fleet's coordinates (the first body within 1 unit on both axes), and its deposit only where the race has surveyed the body. A class whose component rows are missing gives unknown modules or capacity (null).
    harvesters: {
      get: tracked('harvesters', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.ParentCommandID as NavalAdminCommandID, FCT_Fleet.SystemID, FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.Fuel, FCT_Ship.CurrentCrew, FCT_ShipClass.Crew as ClassCrew, case when VIR_Parts.HarvesterRows > 0 then VIR_Parts.Harvesters end as Harvesters, case when VIR_Parts.HarvesterRows > 0 then VIR_Parts.ClassHarvesters end as ClassHarvesters, case when VIR_Parts.TankRows > 0 then VIR_Parts.FuelCapacity when FCT_ShipClass.FuelCapacity > 0 then null else 0 end as FuelCapacity, FCT_Race.FuelProduction, FCT_RaceSysSurvey.Name as SystemName, FCT_Star.ComponentNumber, FCT_SystemBody.SystemBodyID, FCT_SystemBody.BodyTypeID, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBody.BodyClass, FCT_SystemBodyName.Name as SystemBodyName, case when FCT_SystemBodySurveys.SystemBodyID is null then 0 else 1 end as Surveyed, case when FCT_SystemBodySurveys.SystemBodyID is null then null when FCT_MineralDeposit.SystemBodyID is null then 0 else FCT_MineralDeposit.Amount end as SoriumAmount, case when FCT_SystemBodySurveys.SystemBodyID is null then null when FCT_MineralDeposit.SystemBodyID is null then 0 else FCT_MineralDeposit.Accessibility end as SoriumAccessibility, coalesce(VIR_Commander.BonusValue, 1) as MiningBonus from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID inner join FCT_Race on FCT_Race.RaceID = FCT_Ship.RaceID left join (select VIR_Ship.ShipID, sum(case when FCT_ShipDesignComponents.ComponentTypeID = 32 then 1 else 0 end) as HarvesterRows, sum(case when FCT_ShipDesignComponents.ComponentTypeID = 32 then FCT_ClassComponent.NumComponent else 0 end) as ClassHarvesters, sum(case when FCT_ShipDesignComponents.ComponentTypeID = 32 then FCT_ClassComponent.NumComponent - coalesce(VIR_Damage.Number, 0) else 0 end) as Harvesters, sum(case when FCT_ShipDesignComponents.ComponentTypeID = 3 then 1 else 0 end) as TankRows, sum(case when FCT_ShipDesignComponents.ComponentTypeID = 3 then (FCT_ClassComponent.NumComponent - coalesce(VIR_Damage.Number, 0)) * FCT_ShipDesignComponents.ComponentValue else 0 end) as FuelCapacity from FCT_Ship as VIR_Ship inner join FCT_ClassComponent on FCT_ClassComponent.ClassID = VIR_Ship.ShipClassID and FCT_ClassComponent.GameID = VIR_Ship.GameID inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID and FCT_ShipDesignComponents.ComponentTypeID in (3, 32) left join (select FCT_DamagedComponent.ShipID, FCT_DamagedComponent.ComponentID, FCT_DamagedComponent.Number from FCT_DamagedComponent where FCT_DamagedComponent.rowid in (select min(VIR_First.rowid) from FCT_DamagedComponent as VIR_First where VIR_First.GameID = ${this.GameID} group by VIR_First.ShipID, VIR_First.ComponentID)) as VIR_Damage on VIR_Damage.ShipID = VIR_Ship.ShipID and VIR_Damage.ComponentID = FCT_ClassComponent.ComponentID where VIR_Ship.GameID = ${this.GameID} and VIR_Ship.RaceID = ${this.RaceID} and VIR_Ship.ShippingLineID = 0 and VIR_Ship.ShipClassID in (select VIR_Harvester.ClassID from FCT_ClassComponent as VIR_Harvester inner join FCT_ShipDesignComponents as VIR_Type on VIR_Type.SDComponentID = VIR_Harvester.ComponentID and VIR_Type.ComponentTypeID = 32 where VIR_Harvester.GameID = ${this.GameID}) group by VIR_Ship.ShipID) as VIR_Parts on VIR_Parts.ShipID = FCT_Ship.ShipID left join FCT_SystemBody on FCT_SystemBody.SystemBodyID = (select VIR_Body.SystemBodyID from FCT_SystemBody as VIR_Body where VIR_Body.GameID = FCT_Ship.GameID and VIR_Body.BodyTypeID in (4, 5) and abs(VIR_Body.Xcor - FCT_Fleet.Xcor) < 1 and abs(VIR_Body.Ycor - FCT_Fleet.Ycor) < 1 order by VIR_Body.SystemBodyID limit 1) left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = FCT_Ship.RaceID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Ship.RaceID and FCT_RaceSysSurvey.GameID = FCT_Ship.GameID left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID left join (select distinct SystemBodyID from FCT_SystemBodySurveys where GameID = ${this.GameID} and RaceID = ${this.RaceID}) as FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID left join FCT_MineralDeposit on FCT_MineralDeposit.SystemBodyID = FCT_SystemBodySurveys.SystemBodyID and FCT_MineralDeposit.MaterialID = 8 and FCT_MineralDeposit.GameID = FCT_Ship.GameID left join (select FCT_Commander.CommandID, FCT_CommanderBonuses.BonusValue from FCT_Commander inner join FCT_CommanderBonuses on FCT_CommanderBonuses.CommanderID = FCT_Commander.CommanderID and FCT_CommanderBonuses.BonusID = 6 where FCT_Commander.RaceID = ${this.RaceID} and FCT_Commander.CommandType = 1) as VIR_Commander on VIR_Commander.CommandID = FCT_Ship.ShipID where FCT_Ship.GameID = ${this.GameID} and FCT_Ship.RaceID = ${this.RaceID} and FCT_Ship.ShippingLineID = 0 and (FCT_ShipClass.Harvesters > 0 or VIR_Parts.HarvesterRows > 0) order by FCT_Fleet.FleetName, FCT_Ship.ShipName`).then(([items]) => items)
      }),
      default: [],
    },
    // Per class with engines and tanks (docked craft aside): ships moving in the last increment, and the sum of each ship's lifetime duty cycle (distance / (age x top speed), age at least a quarter year).
    burn: {
      get: tracked('burn', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_ShipClass.ShipClassID, FCT_ShipClass.ClassName, FCT_ShipClass.EnginePower, FCT_ShipClass.FuelEfficiency, count(*) as Ships, sum(case when FCT_Fleet.Xcor <> FCT_Fleet.LastXcor or FCT_Fleet.Ycor <> FCT_Fleet.LastYcor then 1 else 0 end) as ShipsMoving, sum(min(1.0, FCT_Ship.DistanceTravelled / (max(FCT_Game.GameTime - FCT_Ship.Constructed, 7884000.0) * FCT_ShipClass.MaxSpeed))) as DutyShips from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID inner join FCT_Game on FCT_Game.GameID = FCT_Ship.GameID where FCT_Ship.GameID = ${this.GameID} and FCT_Ship.RaceID = ${this.RaceID} and FCT_Ship.ShippingLineID = 0 and FCT_Ship.MothershipID = 0 and FCT_ShipClass.EnginePower > 0 and FCT_ShipClass.MaxSpeed > 0 and FCT_ShipClass.FuelCapacity > 0 group by FCT_ShipClass.ShipClassID`).then(([items]) => items)
      }),
      default: [],
    },
    shipFuel: {
      get: tracked('shipFuel', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_ShipClass.FuelTanker, count(*) as Ships, sum(FCT_Ship.Fuel) as Fuel from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_Ship.GameID = ${this.GameID} and FCT_Ship.RaceID = ${this.RaceID} and FCT_Ship.ShippingLineID = 0 and FCT_ShipClass.FuelCapacity > 0 group by FCT_ShipClass.FuelTanker`).then(([items]) => items)
      }),
      default: [],
    },
    // The ships that can serve fuel (tankers, ships with a refuelling rate or a transfer system, harvesters) with their class minimum, rate and designation and the transfer systems they have left after damage; read for the tanker panel and the harvesters' fuel service alone.
    fuelDonors: {
      get: tracked('fuelDonors', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadFuelDonors(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    // Every ship of the fleets that hold a harvester, with its refuel status, class designation, rate, minimum and size, transfer systems and undamaged tanks: read for whether each harvester is drained into its fleet alone.
    harvesterFleets: {
      get: tracked('harvesterFleets', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadHarvesterFleets(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    // Naval admin commands with their Mining bonus, for harvesters.
    navalAdmins: {
      get: tracked('navalAdmins', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadNavalAdmins(this.database, { GameID: this.GameID, RaceID: this.RaceID, bonusId: 6, share: 'Industrial' })
      }),
      default: {},
    },
    // The incoming minerals of the maintenance colonies (mining, packets in flight, feasible hauls), read for the supplied-output panel alone.
    mspSupply: {
      get: tracked('mspSupply', async function () {
        const { database, GameID, RaceID } = this

        if (!database || !GameID || !RaceID) {
          return null
        }

        return await loadMspSupply(database, { GameID, RaceID })
      }),
      default: null,
    },
    // What the colony summary reads beside the colony rows: the ships that count against each colony's maintenance, the maintenance modules near them, the installation services and the order the save stores the colonies in, read for the summary alone.
    summarySources: {
      get: tracked('summarySources', async function () {
        const { database, GameID, RaceID } = this

        if (!database || !GameID || !RaceID) {
          return null
        }

        return await loadSummarySources(database, { GameID, RaceID })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.logistics-page {
  td {
    font-variant-numeric: tabular-nums;
  }

  .maintenance-location-table {
    container-type: inline-size;
  }

  // Keep the detail controls in view while the parent table scrolls under them.
  .maintenance-location-repair {
    position: sticky;
    inset-inline-start: 12px;
    max-inline-size: calc(100cqi - 24px);
  }

  .balance-group + .balance-group {
    margin-top: 16px;
  }

  .balance-head {
    display: flex;
    justify-content: space-between;
    font-weight: 500;
    padding-bottom: 4px;
    margin-bottom: 4px;
    border-bottom: 1px solid var(--ae-rule);
    font-variant-numeric: tabular-nums;
  }

  .balance-row {
    display: grid;
    grid-template-columns: minmax(160px, 1fr) minmax(16px, 2fr) minmax(84px, max-content);
    align-items: center;
    gap: 12px;
    padding: 4px 0;
    font-size: calc(14px * var(--ae-font-scale));
    font-variant-numeric: tabular-nums;
  }

  .balance-meter {
    height: 8px;
    border-radius: 4px;
    background: var(--ae-track-soft);
    overflow: hidden;
  }

  .balance-meter-fill {
    display: block;
    height: 100%;
    border-radius: 4px;
  }

  .balance-value {
    text-align: right;
  }

  .load-cell {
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
    background-color: var(--ae-muted);
  }
}
</style>
