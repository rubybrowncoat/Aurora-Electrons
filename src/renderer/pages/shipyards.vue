<template>
  <div>
    <v-container fluid class="shipyards-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready" @retry="retryFailedInputs" />

      <template v-if="ready">
        <v-row dense align="center" class="mb-1">
          <v-col cols="auto" class="d-flex align-center mr-4">
            <span class="caption text--secondary mr-2">View</span>
            <v-btn-toggle v-model="view" mandatory dense>
              <v-btn v-for="option in viewOptions" :key="option.value" :value="option.value" small>{{ option.label }}</v-btn>
            </v-btn-toggle>
          </v-col>
        </v-row>

        <variant-notice v-if="shownLink" :link="shownLink" @close="dropVariant" />

        <stat-tiles v-if="view !== 'bridging' && view !== 'readiness' && view !== 'batches'" :tiles="tiles" />

        <v-card is="page-section" v-if="view === 'yards'" section="shipyards.yards" class="panel" data-summary="Review each shipyard's tasks, upgrade or retool and price for adding a slipway." elevation="1">
          <div class="panel-head">
            <span>Shipyards<provenance-mark rule="production.shipyardUpgradeFinish" label /><provenance-mark rule="shipyardGrowth.slipwayPrice" /></span>
            <span v-guide-anchor="'shipyards.yards.controls'" class="d-flex align-center flex-wrap controls">
              <v-chip v-if="colonyId" small close @click:close="colonyId = null">{{ colonyName }}</v-chip>
              <v-switch v-model="idleOnly" label="Free slipway only" dense hide-details class="mt-0" />
              <v-text-field v-model="yardSearch" label="Search" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable class="search-field" />
            </span>
          </div>
          <section-guide topic="shipyards.yards" />
          <div v-guide-anchor="'shipyards.yards.table'">
            <div v-if="!inventoryRows.length" class="panel-body caption text--secondary">{{ inventoryHint }}</div>
            <v-data-table v-else :headers="inventoryHeaders" :items="inventoryRows" item-key="id" :custom-sort="sortNullLast" :sort-by.sync="yardsList.sortBy" :sort-desc.sync="yardsList.sortDesc" :expanded.sync="expanded" :item-class="yardRowClass" show-expand disable-pagination hide-default-footer>
              <template #[`item.name`]="{ item }">
                <div class="py-2 d-flex align-center">
                  <div class="flex-grow-1">
                    <div class="font-weight-medium">{{ item.name }}</div>
                    <div class="caption text--secondary">{{ item.colony || '—' }}<v-chip v-if="item.shipBased === true" x-small class="ml-1">Ship-based</v-chip><help-marker v-if="item.shipBased === true" subject="Ship-based yard" prose="The yard belongs to a ship and cannot be modified." /></div>
                  </div>
                  <page-link v-if="item.populationId" :to="linkTo.production(item.populationId)" :name="item.colony || ''" />
                </div>
              </template>
              <template #[`item.freeSlipways`]="{ item }">
                <span class="text-no-wrap">{{ item.slipwaysText }}</span>
                <div v-if="item.retooling" class="caption text--secondary">A retool holds no slipway</div>
              </template>
              <template #[`item.capacity`]="{ item }">{{ count(item.capacity) }}</template>
              <template #[`item.tooledName`]="{ item }">
                <template v-if="item.untooled"><span class="text--secondary">Not needed</span><help-marker subject="Light yard tooling" prose="A light yard needs no tooling: it takes the classes that fit its capacity." /></template>
                <span v-else-if="item.tooled === undefined" class="text-no-wrap">—<provenance-mark :result="item.tooledGap" /></span>
                <span v-else-if="item.tooled === null" class="text--secondary">None</span>
                <span v-else class="d-flex align-center flex-wrap">
                  {{ item.tooledName }}
                  <v-chip v-if="item.tooled.obsolete === true" x-small class="ml-1">Obsolete</v-chip><help-marker v-if="item.tooled.obsolete === true" subject="Obsolete class" prose="The class the yard is tooled for is marked [[ui:Obsolete]]." />
                  <page-link :to="linkTo.propulsion({ class: item.tooled.id })" :name="item.tooledName" /><page-link :to="linkTo.classPlanner({ class: item.tooled.id })" :name="item.tooledName" />
                </span>
              </template>
              <template #[`item.taskCount`]="{ item }">
                <span v-if="!item.taskCount" class="text--secondary">None</span>
                <div v-else class="py-1">
                  <div class="font-weight-medium">{{ count(item.taskCount) }}</div>
                  <div v-for="line in item.taskLines.slice(0, 3)" :key="line.id" class="caption text--secondary">{{ line.label }}<span v-if="line.hullsText"> ({{ line.hullsText }})<help-marker subject="Remaining ships" :prose="line.hullsNote" /></span> · {{ line.subject }} · <span class="text-no-wrap">{{ taskTime(line) }}<provenance-mark :result="line.result" /></span></div>
                  <div v-if="item.taskLines.length > 3" class="caption text--secondary">and {{ count(item.taskLines.length - 3) }} more</div>
                </div>
              </template>
              <template #[`item.activitySort`]="{ item }">
                <span v-if="!item.activity" class="text--secondary">None</span>
                <div v-else class="py-1">
                  <div class="font-weight-medium">{{ item.activity.label }}<v-chip v-if="item.activity.paused" x-small class="ml-1">Paused</v-chip></div>
                  <div v-if="item.activity.detail" class="caption text--secondary">{{ item.activity.detail }}</div>
                  <div class="caption text--secondary text-no-wrap">{{ activityTime(item.activity) }}<provenance-mark :result="item.activity.result" /></div>
                </div>
              </template>
              <template #[`item.slipwayBP`]="{ item }">
                <span v-if="item.slipwayBP !== null" class="text-no-wrap">{{ count(item.slipwayBP, 1) }} BP<provenance-mark :result="item.slipwayResult" /></span>
                <span v-else class="text-no-wrap">—<provenance-mark :result="item.slipwayResult" /></span>
              </template>
              <template #expanded-item="{ headers, item }">
                <td :colspan="headers.length" class="yard-detail">
                  <v-row dense>
                    <v-col cols="12" md="6">
                      <div class="font-weight-medium mb-1">Tasks</div>
                      <div v-if="!item.taskLines.length" class="caption text--secondary">No task at the yard.</div>
                      <v-simple-table v-else dense>
                        <thead>
                          <tr>
                            <th>Task</th>
                            <th>Subject</th>
                            <th class="text-right">Left (BP)</th>
                            <th class="text-right">Rate (BP/yr)</th>
                            <th class="text-right">Time left</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="line in item.taskLines" :key="line.id">
                            <td>{{ line.label }}<div v-if="line.hullsText" class="caption text--secondary">{{ line.hullsText }}<help-marker subject="Remaining ships" :prose="line.hullsNote" /></div></td>
                            <td>{{ line.subject }}</td>
                            <td class="text-right">{{ count(line.remaining, 1) }}</td>
                            <td class="text-right text-no-wrap">{{ line.rate === null ? '—' : count(line.rate, 1) }}<provenance-mark :result="line.rateResult" /></td>
                            <td class="text-right text-no-wrap">{{ taskTime(line) }}<provenance-mark :result="line.result" /></td>
                          </tr>
                        </tbody>
                      </v-simple-table>
                    </v-col>
                    <v-col cols="12" md="6">
                      <div class="d-flex align-center mb-1">
                        <span class="font-weight-medium">Upgrade prices</span>
                        <v-spacer />
                        <v-btn x-small text color="primary" @click="openGrowth(item.id)">Growth view</v-btn>
                      </div>
                      <div v-if="item.shipBased === true" class="caption text--secondary mb-1">The yard belongs to a ship, which the game does not let be modified: no upgrade is priced.</div>
                      <v-simple-table dense>
                        <thead>
                          <tr>
                            <th>Upgrade</th>
                            <th class="text-right">Price (BP)</th>
                            <th class="text-right">Time</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="step in growthOf(item.yard).rows" :key="step.key">
                            <td>{{ step.label }}</td>
                            <td class="text-right text-no-wrap">{{ count(figureOf(step.price), 1) }}<provenance-mark :result="step.price" /></td>
                            <td class="text-right text-no-wrap">{{ growthTime(step) }}<provenance-mark :result="step.time" /></td>
                          </tr>
                        </tbody>
                      </v-simple-table>
                    </v-col>
                  </v-row>
                </td>
              </template>
            </v-data-table>
          </div>
          <div class="panel-body pt-2 caption text--secondary" data-guide-notice>Continual upgrade times (~) are approximate; a retool holds no slipway.</div>
        </v-card>

        <v-card is="page-section" v-if="view === 'growth'" section="shipyards.growth" class="panel" data-summary="Compare build-point costs and time to add a slipway or capacity to a shipyard." elevation="1">
          <div class="panel-head">
            <span>Yard growth<provenance-mark rule="shipyardGrowth.capacityStep" label /><provenance-mark rule="shipyardGrowth.operations" /></span>
            <span v-guide-anchor="'shipyards.growth.controls'" class="d-flex align-center flex-wrap controls">
              <v-autocomplete :value="growthYard ? growthYard.id : null" :items="yardOptions" item-text="name" item-value="id" label="Shipyard" dense outlined hide-details clearable class="yard-picker" @change="yardId = $event || null" />
              <v-text-field :value="activeTarget === null ? '' : String(activeTarget)" label="Continual target (t)" :placeholder="targetPlaceholder" persistent-placeholder type="number" min="0" dense outlined hide-details clearable :disabled="growthLight" class="target-field" @input="setTarget" />
            </span>
          </div>
          <section-guide topic="shipyards.growth" />
          <div v-guide-anchor="'shipyards.growth.table'">
            <div v-if="!growth" class="panel-body caption text--secondary">{{ growthHint }}</div>
            <div v-else class="panel-body">
              <div class="d-flex align-center flex-wrap pair-title">
                <span class="font-weight-medium">{{ growthYard.name }}</span>
                <page-link v-if="growthYard.populationId" :to="linkTo.production(growthYard.populationId)" :name="growthYard.colony || ''" />
                <span class="caption text--secondary">{{ growthSummary }}</span>
              </div>
              <div class="caption text--secondary mb-2">
                Modification rate {{ count(figureOf(growth.rate), 1) }} BP a year<provenance-mark :result="growth.rate" /> · Shipyard operations {{ count(figureOf(operations), 2) }}<provenance-mark :result="operations" />
              </div>
              <div v-if="growthYard.shipBased === true" class="caption text--secondary mb-2">The yard belongs to a ship, which the game does not let be modified: no upgrade is priced.</div>
              <div v-if="growthLight" class="caption text--secondary mb-2">A light yard is offered the slipway alone: its capacity cannot grow, so no capacity step or continual target is priced.</div>
              <v-simple-table dense class="growth-table">
                <thead>
                  <tr>
                    <th>Upgrade</th>
                    <th class="text-right">Adds</th>
                    <th class="text-right">Price (BP)</th>
                    <th class="text-right">Time</th>
                    <th class="bar-head">Time against the longest</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="step in growth.rows" :key="step.key">
                    <td>{{ step.label }}</td>
                    <td class="text-right text-no-wrap">{{ addsText(step) }}</td>
                    <td class="text-right text-no-wrap">{{ count(figureOf(step.price), 2) }}<provenance-mark :result="step.price" /></td>
                    <td class="text-right text-no-wrap">{{ growthTime(step) }}<provenance-mark :result="step.time" /></td>
                    <td class="bar-cell"><span class="days-bar" aria-hidden="true"><span :style="{ width: `${barWidth(step.days, growth.longest)}%` }" /></span></td>
                  </tr>
                </tbody>
              </v-simple-table>
              <div class="caption text--secondary mt-2" data-guide-notice>The 500 t and 2,000 t steps are estimated from the pattern of the other steps; continual upgrade times (~) are approximate.</div>
            </div>
          </div>
        </v-card>

        <v-card is="page-section" v-if="view === 'refits'" section="shipyards.refit-matrix" class="panel" data-summary="Compare refits between ship classes in each direction." elevation="1">
          <div class="panel-head">
            <span>Refit matrix<provenance-mark rule="refit.cost" label /></span>
            <span v-guide-anchor="'shipyards.refit-matrix.controls'" class="d-flex align-center flex-wrap controls">
              <v-switch v-model="sizeWindow" label="Within 20% of the size" dense hide-details class="mt-0" />
              <v-switch v-model="shipsOnly" label="Classes with ships" dense hide-details class="mt-0" />
              <v-switch v-model="hideObsolete" label="Hide obsolete" dense hide-details class="mt-0" />
              <v-text-field v-model="search" label="Search" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable class="search-field" />
            </span>
          </div>
          <section-guide topic="shipyards.refit-matrix" />
          <div class="panel-body">
            <div v-guide-anchor="'shipyards.refit-matrix.table'">
              <div v-if="matrix.tooLarge" class="caption text--secondary">The filters leave {{ count(matrix.pairs) }} pairs, more than the matrix draws at once ({{ count(matrixLimit) }}). <ui-prose :text="narrowHint" /></div>
              <div v-else-if="!matrix.rows.length || !matrix.columns.length" class="caption text--secondary">No class matches the filters.</div>
              <div v-else class="matrix-scroll">
                <table class="refit-matrix" aria-label="Refit time and cost from each class (rows) to each class (columns)">
                  <thead>
                    <tr>
                      <th class="corner" scope="col">From ↓ · To →</th>
                      <th v-for="target in matrix.columns" :key="target.id" scope="col" class="column-head" :class="{ 'is-selected': target.id === toId }">
                        <span class="class-name">{{ target.name }}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in matrix.rows" :key="row.source.id">
                      <th scope="row" class="row-head" :class="{ 'is-selected': row.source.id === fromId }">
                        <span class="d-flex align-center">
                          <span class="flex-grow-1 class-name">{{ row.source.name }}<span class="caption text--secondary d-block">{{ shipsText(row.source.id) }}</span></span>
                          <page-link :to="linkTo.propulsion({ class: row.source.id })" :name="row.source.name" /><page-link :to="linkTo.classPlanner({ class: row.source.id })" :name="row.source.name" />
                        </span>
                      </th>
                      <td v-for="cell in row.cells" :key="cell.target.id" class="matrix-cell" :class="{ 'is-same': cell.state === 'same', 'is-selected': row.source.id === fromId && cell.target.id === toId }">
                        <help-tooltip v-if="cell.state === 'outside'" prose="Outside the size window: clear the filter to price it, or pick the two classes directly." dedicated>
                          <template #activator="{ on, attrs }"><span tabindex="0" class="text--secondary" v-bind="attrs" v-on="on">·</span></template>
                        </help-tooltip>
                        <help-tooltip v-else-if="cell.state === 'priced'" :text="cellTitle(row.source, cell)" :max-width="360">
                          <template #activator="{ on, attrs }">
                            <button type="button" class="cell-button" :aria-label="cellTitle(row.source, cell)" v-bind="attrs" v-on="on" @click="selectPair(row.source, cell.target)">
                              <span class="cell-time">
                                <template v-if="cell.days !== null">{{ duration(cell.days) }}</template>
                                <template v-else-if="cell.info.none">No yard</template>
                                <template v-else-if="cell.info.retoolFirst">Retool first</template>
                                <template v-else>—<provenance-mark :result="cell.time" /></template>
                              </span>
                              <span class="cell-share">S {{ percent(cell.shareSource) }} · T {{ percent(cell.shareTarget) }}</span>
                              <span class="cell-yards">
                                <v-icon x-small>mdi-wrench-outline</v-icon>{{ yardsText(cell.info.refitYards, cell.info.unknownYards) }}
                                <v-icon x-small>mdi-tools</v-icon>{{ yardsText(cell.info.retoolYards, cell.info.unknownYards) }}
                              </span>
                            </button>
                          </template>
                        </help-tooltip>
                        <span v-else-if="cell.state === 'unpriced'" class="cell-button cell-unpriced">—<provenance-mark :result="cell.refit.total" /></span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div class="caption text--secondary mt-2" data-guide-notice>Times assume one slipway working at the quickest eligible yard. Wrench: yards taking the class now or when a slipway frees; tools: yards needing a retool; ≥ marks counts with unknown yards; — means eligibility or rate is not known.</div>
          </div>
        </v-card>

        <v-card is="page-section" v-if="view === 'refits' && !readingLink" section="shipyards.selected-refit" class="panel" data-summary="Review the selected refit's costs by part, minerals, component changes and ships that could take it." elevation="1">
          <div class="panel-head">
            <span>Selected refit<provenance-mark v-if="awaited" status="assumed" label /><template v-else><provenance-mark rule="refit.minerals" label /><provenance-mark rule="refit.cost" /></template></span>
            <span v-guide-anchor="'shipyards.selected-refit.pickers'" class="d-flex align-center flex-wrap controls">
              <v-autocomplete ref="fromPicker" :value="fromId" :items="classOptions" item-text="name" item-value="id" v-bind="pickerOf('From class', fromId)" dense outlined hide-details clearable class="class-picker" @input="(id) => pickClass('fromId', id)" />
              <help-tooltip prose="Swap the two classes"><template #activator="{ on, attrs }"><v-btn icon small aria-label="Swap the two classes" :disabled="!fromId && !toId" v-bind="attrs" v-on="on" @click="swapPair"><v-icon small>mdi-swap-horizontal</v-icon></v-btn></template></help-tooltip>
              <v-autocomplete ref="toPicker" :value="toId" :items="classOptions" item-text="name" item-value="id" v-bind="pickerOf('To class', toId)" dense outlined hide-details clearable class="class-picker" @input="(id) => pickClass('toId', id)" />
            </span>
          </div>
          <section-guide topic="shipyards.selected-refit" />
          <div v-if="!detail" class="panel-body caption text--secondary">{{ pairHint }}</div>
          <div v-else class="panel-body">
            <div class="d-flex align-center flex-wrap pair-title">
              <span class="font-weight-medium">{{ pair.from.name }}</span>
              <page-link v-if="!pair.from.hypothetical" :to="linkTo.propulsion({ class: pair.from.id })" :name="pair.from.name" /><page-link :to="classPlannerLink(pair.from)" :name="pair.from.name" />
              <v-icon small class="mx-1">mdi-arrow-right</v-icon>
              <span class="font-weight-medium">{{ pair.to.name }}</span>
              <page-link v-if="!pair.to.hypothetical" :to="linkTo.propulsion({ class: pair.to.id })" :name="pair.to.name" /><page-link :to="classPlannerLink(pair.to)" :name="pair.to.name" />
            </div>
            <div class="caption text--secondary mb-2" data-refit="classes">
              <div v-for="shipClass in [pair.from, pair.to]" :key="shipClass.id">{{ shipClass.name }}: {{ factsOf(shipClass) }}<provenance-mark v-if="shipClass.hypothetical" :result="shipClass.basis" /></div>
            </div>
            <v-row dense>
              <v-col v-guide-anchor="'shipyards.selected-refit.breakdown'" cols="12" md="5">
                <v-simple-table dense class="breakdown">
                  <tbody>
                    <tr v-for="line in detail.lines" :key="line.label" :class="{ 'font-weight-medium': line.strong }">
                      <td>{{ line.label }}</td>
                      <td class="text-right">{{ count(figureOf(line.result), 1) }} BP<provenance-mark :result="line.result" /></td>
                    </tr>
                    <tr>
                      <td>Share of the source class's cost ({{ pair.from.name }}, {{ count(pair.from.cost, 1) }} BP)</td>
                      <td class="text-right">{{ percent(detail.shareSource) }}<provenance-mark :result="detail.shareSource" /></td>
                    </tr>
                    <tr>
                      <td>Share of the target class's cost ({{ pair.to.name }}, {{ count(pair.to.cost, 1) }} BP)</td>
                      <td class="text-right">{{ percent(detail.shareTarget) }}<provenance-mark :result="detail.shareTarget" /></td>
                    </tr>
                    <tr>
                      <td data-refit="yard">Time<template v-if="detail.yard"> at {{ detail.yard.name }}, the quickest yard{{ awaited ? `, once the ${awaited.source ? 'source ' : ''}class is ${awaited.words} in the game` : '' }}<page-link :to="linkTo.shipyards({ yard: detail.yard.id })" :name="detail.yard.name" /><page-link v-if="detail.yard.populationId" :to="linkTo.production(detail.yard.populationId)" :name="detail.yard.colony || ''" /></template></td>
                      <td class="text-right">
                        <template v-if="detail.days !== null">{{ duration(detail.days) }}</template>
                        <template v-else-if="detail.info.none">No yard takes the target class</template>
                        <template v-else-if="detail.info.retoolFirst">Only after a yard is retooled</template>
                        <template v-else>—</template>
                        <provenance-mark v-if="!detail.info.untimed" :result="detail.time" />
                      </td>
                    </tr>
                    <tr>
                      <td>The reverse refit ({{ pair.to.name }} to {{ pair.from.name }})</td>
                      <td class="text-right">{{ count(figureOf(detail.reverse.total), 1) }} BP<provenance-mark :result="detail.reverse.total" /></td>
                    </tr>
                    <tr>
                      <td>Ships of the source class · of the target class</td>
                      <td class="text-right">{{ count(shipCountOf(pair.from.id)) }} · {{ count(shipCountOf(pair.to.id)) }}</td>
                    </tr>
                    <tr>
                      <td>Running refits of this pair</td>
                      <td class="text-right">{{ count(runningOfPair) }}</td>
                    </tr>
                  </tbody>
                </v-simple-table>
                <div class="mt-3">
                  <div class="caption text--secondary">Minerals<provenance-mark :result="detail.minerals" /></div>
                  <div v-if="mineralChips.length" class="d-flex flex-wrap chips">
                    <v-chip v-for="chip in mineralChips" :key="chip.name" small label>{{ chip.name }} {{ count(chip.amount, 1) }}</v-chip>
                  </div>
                  <div v-else-if="isAvailable(detail.minerals)" class="caption text--secondary">No minerals: nothing is added.</div>
                  <div v-else class="caption text--secondary">—</div>
                </div>
              </v-col>
              <v-col v-guide-anchor="'shipyards.selected-refit.components'" cols="12" md="7">
                <v-simple-table dense class="refit-components">
                  <thead>
                    <tr>
                      <th>Component</th>
                      <th v-for="shipClass in [pair.from, pair.to]" :key="shipClass.id" class="text-right">In {{ shipClass.hypothetical ? shipClass.plan.name : shipClass.name }}<div v-if="shipClass.hypothetical" class="caption">hypothetical, from {{ shipClass.baseName || 'a blank hull' }}</div></th>
                      <th class="text-right">Change</th>
                      <th class="text-right">Cost each (BP)</th>
                      <th class="text-right">Added (BP)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="change in detail.changes" :key="change.id" :class="{ 'text--secondary': change.added === 0 }">
                      <td>{{ change.name }}</td>
                      <td class="text-right">{{ count(change.from, 2) }}</td>
                      <td class="text-right">{{ count(change.to, 2) }}</td>
                      <td class="text-right">{{ change.unknown.length ? '—' : change.added > 0 ? `+${count(change.added, 2)}` : `−${count(change.removed, 2)} (no credit)` }}</td>
                      <td class="text-right">{{ count(change.cost, 1) }}</td>
                      <td class="text-right">
                        <template v-if="change.addedBP === null">—<provenance-mark :result="detail.total" /></template>
                        <template v-else>{{ count(change.addedBP, 1) }}</template>
                      </td>
                    </tr>
                    <tr v-if="!detail.changes.length">
                      <td colspan="6" class="text--secondary">The two classes mount the same components.</td>
                    </tr>
                  </tbody>
                </v-simple-table>
              </v-col>
            </v-row>
            <div class="caption text--secondary mt-2" data-guide-notice>Removed components give no credit; minerals count added parts only, each count at one decimal.</div>
          </div>
        </v-card>

        <v-card is="page-section" v-if="view === 'refits' || view === 'classes'" section="shipyards.class-yards" class="panel" :data-summary="yardsSummary" elevation="1">
          <div class="panel-head">
            <span>{{ yardsTitle }}<provenance-mark rule="refit.yardEligibility" label /></span>
            <span v-if="view === 'classes'" v-guide-anchor="'shipyards.class-yards.controls'" class="d-flex align-center flex-wrap controls">
              <v-btn-toggle v-model="operation" mandatory dense>
                <v-btn v-for="option in operationOptions" :key="option.value" :value="option.value" small>{{ option.label }}</v-btn>
              </v-btn-toggle>
              <v-autocomplete v-if="operation === 'refit'" ref="fromPicker" :value="fromId" :items="classOptions" item-text="name" item-value="id" v-bind="pickerOf('From class', fromId)" dense outlined hide-details clearable class="class-picker" @input="(id) => pickClass('fromId', id)" />
              <v-autocomplete ref="toPicker" :value="toId" :items="classOptions" item-text="name" item-value="id" v-bind="pickerOf(operation === 'refit' ? 'To class' : 'Class', toId)" dense outlined hide-details clearable class="class-picker" @input="(id) => pickClass('toId', id)" />
            </span>
          </div>
          <section-guide topic="shipyards.class-yards" />
          <div v-guide-anchor="'shipyards.class-yards.table'">
            <div v-if="!yardScope" class="panel-body caption text--secondary">{{ yardsHint }}</div>
            <template v-else>
              <div v-if="scopeNote" class="panel-body caption text--secondary" data-guide-notice>{{ scopeNote }}</div>
              <v-data-table :headers="yardHeaders" :items="yardRows" item-key="id" :custom-sort="sortNullLast" :sort-by.sync="yardsTable.sortBy" :sort-desc.sync="yardsTable.sortDesc" disable-pagination hide-default-footer>
                <template #[`item.name`]="{ item }">
                  <div class="py-2 d-flex align-center">
                    <div class="flex-grow-1">
                      <div class="font-weight-medium">{{ item.name }}</div>
                      <div class="caption text--secondary">{{ item.colony || '—' }}</div>
                    </div>
                    <page-link v-if="item.populationId" :to="linkTo.production(item.populationId)" :name="item.colony || ''" />
                  </div>
                </template>
                <template #[`item.freeSlipways`]="{ item }">
                  <span v-if="item.slipwaysText" class="text-no-wrap">{{ item.slipwaysText }}</span>
                  <span v-else class="text-no-wrap">—<provenance-mark :result="item.slipwaysGap" /></span>
                </template>
                <template #[`item.capacity`]="{ item }">{{ count(item.capacity) }}</template>
                <template #[`item.tooledName`]="{ item }">
                  <template v-if="item.untooled"><span class="text--secondary">Not needed</span><help-marker subject="Light yard tooling" prose="A light yard needs no tooling: it takes the classes that fit its capacity." /></template>
                  <span v-else-if="item.tooled === undefined" class="text-no-wrap">—<provenance-mark :result="item.tooledGap" /></span>
                  <span v-else-if="item.tooled === null" class="text--secondary">None</span>
                  <span v-else>{{ item.tooledName }}</span>
                </template>
                <template #[`item.statusSort`]="{ item }">
                  <span class="text-no-wrap">
                    <v-icon small :color="item.status.color">{{ item.status.icon }}</v-icon>
                    {{ item.status.label }}<provenance-mark :result="item.result" />
                  </span>
                  <div v-if="item.status.reasons" class="caption text--secondary">{{ item.status.reasons }}</div>
                  <div v-if="item.status.notes" class="caption text--secondary">{{ item.status.notes }}</div>
                </template>
                <template #[`item.refitDays`]="{ item }">
                  <span v-if="item.timed" class="text-no-wrap">{{ item.refitDays === null ? '—' : duration(item.refitDays) }}<provenance-mark :result="item.refitTime" /></span>
                  <span v-else-if="item.state === 'unknown'" class="text-no-wrap">—<provenance-mark :result="item.result" /></span>
                  <span v-else class="text--secondary">—</span>
                </template>
                <template #[`item.retoolCost`]="{ item }">
                  <span v-if="item.retool.state === 'priced'" class="text-no-wrap">{{ count(item.retool.cost, 1) }} BP · {{ item.retool.days === null ? '—' : duration(item.retool.days) }}<provenance-mark :result="item.retool.costResult" /><provenance-mark :result="item.retool.timeResult" /></span>
                  <span v-else-if="item.retool.state === 'unknown'" class="text-no-wrap">—<provenance-mark :result="item.retool.gap" /></span>
                  <span v-else>{{ item.retool.label }}</span>
                  <div v-if="item.retool.note" class="caption text--secondary">{{ item.retool.note }}</div>
                </template>
              </v-data-table>
            </template>
          </div>
          <div class="panel-body pt-2 caption text--secondary" data-guide-notice>Not checked: whether ships of the source class are at the yard's colony, or whether a damaged ship is there to repair.</div>
        </v-card>

        <platform-paths v-if="view === 'classes'" :classes="classes" :extras="platformSources.extras" :components="components" :yards="yards" :colonies="platformColonies" :context="eligibilityContext" :researched="platformSources.researched" />

        <v-card is="page-section" v-if="(view === 'refits' || view === 'classes') && runningRows.length" section="shipyards.running" class="panel" data-summary="Compare stored and rule-calculated costs for refits and retools currently under way." elevation="1">
          <div class="panel-head">
            <span>Running refits and retools<provenance-mark rule="production.shipFinish" label /><provenance-mark rule="refit.retool" /></span>
          </div>
          <section-guide topic="shipyards.running" />
          <v-data-table v-guide-anchor="'shipyards.running.table'" :headers="runningHeaders" :items="runningRows" item-key="key" :custom-sort="sortNullLast" :sort-by.sync="runningTable.sortBy" :sort-desc.sync="runningTable.sortDesc" disable-pagination hide-default-footer>
            <template #[`item.name`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium">{{ item.name }}</div>
                <div class="caption text--secondary">{{ item.kind }}{{ item.yardName ? ` · ${item.yardName}` : '' }}</div>
              </div>
            </template>
            <template #[`item.sourceName`]="{ item }">
              <span class="d-flex align-center">
                {{ item.sourceName }}
                <page-link v-if="item.sourceId" :to="linkTo.propulsion({ class: item.sourceId })" :name="item.sourceName" /><page-link v-if="item.sourceId" :to="linkTo.classPlanner({ class: item.sourceId })" :name="item.sourceName" />
              </span>
            </template>
            <template #[`item.targetName`]="{ item }">
              <span class="d-flex align-center">
                {{ item.targetName }}
                <page-link v-if="item.targetId" :to="linkTo.propulsion({ class: item.targetId })" :name="item.targetName" /><page-link v-if="item.targetId" :to="linkTo.classPlanner({ class: item.targetId })" :name="item.targetName" />
                <help-tooltip v-if="item.sourceId && item.targetId" prose="Show this refit above"><template #activator="{ on, attrs }"><v-btn icon x-small aria-label="Show this refit above" v-bind="attrs" v-on="on" @click="selectPairById(item.sourceId, item.targetId)"><v-icon small>mdi-eye-outline</v-icon></v-btn></template></help-tooltip>
              </span>
            </template>
            <template #[`item.stored`]="{ item }">{{ count(item.stored, 1) }}</template>
            <template #[`item.expected`]="{ item }">
              <span v-if="item.expected !== null">{{ count(item.expected, 1) }}</span>
              <span v-else class="text-no-wrap">—<provenance-mark :result="item.expectedResult" /></span>
            </template>
            <template #[`item.agree`]="{ item }">
              <span v-if="item.matches === true" class="text-no-wrap"><v-icon small color="success">mdi-check-circle</v-icon> Agrees</span>
              <span v-else-if="item.matches === false" class="text-no-wrap"><v-icon small color="warning">mdi-alert-circle-outline</v-icon> Differs by {{ count(Math.abs(item.expected - item.stored), 2) }}</span>
              <span v-else class="text--secondary">—</span>
            </template>
            <template #[`item.done`]="{ item }">{{ item.done === null ? '—' : `${count(item.done, 0)}%` }}</template>
            <template #[`item.daysSort`]="{ item }">
              <span v-if="item.statusLabel" class="text--secondary">{{ item.statusLabel }}</span>
              <span v-else-if="item.days !== null" class="text-no-wrap">{{ duration(item.days) }}<provenance-mark :result="item.finish" /></span>
              <span v-else class="text--secondary text-no-wrap">—<provenance-mark :result="item.finish" /></span>
            </template>
          </v-data-table>
        </v-card>

        <class-readiness v-if="view === 'readiness'" :class-id="toId" :missing-text="missingClassText" :facts="classById[toId] ? factsOf(classById[toId]) : ''" :classes="classOptions" :components="components" :yards="yards" :parents="yardParents" :colonies="platformSources.colonies" :researched="researched" :modifiers="modifiersOf" :operations="operations" :context="eligibilityContext" :lines-for="timelineOf" @update:classId="(id) => pickClass('toId', id)" />

        <release-batches v-if="view === 'batches'" :draft="batchDrafts[batchDraftKey] || null" :classes="classes" :saved-classes="refitData.classes" :ship-counts="shipCounts" :components="components" :yards="yards" :parents="yardParents" :colonies="platformSources.colonies" :researched="platformSources.researched" :modifiers="modifiersOf" :operations="operations" :context="eligibilityContext" @update:draft="keepBatchDraft" />

        <shipyard-bridging v-if="view === 'bridging'" :classes="classes" :yards="yards" :context="eligibilityContext" :operations="operations" />
      </template>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import SectionGuide from '../components/guide/SectionGuide.vue'
import HelpMarker from '../components/help/HelpMarker.vue'
import HelpTooltip from '../components/help/HelpTooltip.vue'
import UiProse from '../components/help/UiProse.vue'
import LoadState from '../components/page/LoadState.vue'
import PageLink from '../components/page/PageLink.vue'
import ProvenanceMark from '../components/page/ProvenanceMark.vue'
import StatTiles from '../components/page/StatTiles.vue'
import ClassReadiness from '../components/shipyards/ClassReadiness.vue'
import PlatformPaths from '../components/shipyards/PlatformPaths.vue'
import ReleaseBatches from '../components/shipyards/ReleaseBatches.vue'
import ShipyardBridging from '../components/shipyards/ShipyardBridging.vue'
import VariantNotice from '../components/shipyards/VariantNotice.vue'
import PageSection from '../components/page/PageSection.vue'
import countFormat from '../mixins/count-format'
import classLabels from '../mixins/ship-class-label'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import loadState from '../mixins/load-state'
import persistedView, { oneOf, tableView } from '../mixins/persisted-view'
import productionModifiers from '../mixins/production-modifiers'
import { PLAN_LINK, classPlannerLink, isVariantId, loadClassStanding, loadVariant, planLinkState, variantIdOf } from '../utilities/class-links'
import { loadPlanContext } from '../utilities/class-plan'
import { readClassPlans, registerClassPlans } from '../utilities/class-plans'
import { linkTo, queryClassPlan, queryId } from '../utilities/deep-links'
import { TONS_PER_HS } from '../utilities/design-rules'
import { loadYardParents } from '../utilities/forward-repair'
import { SHIPYARDS_TOPICS } from '../utilities/guide/shipyards'
import { tracked } from '../utilities/load-tracking'
import { UNKNOWN_TEXT } from '../utilities/math'
import { MINERALS } from '../utilities/minerals'
import { plural } from '../utilities/mine-bootstrap'
import { beginRead, isCurrentRead } from '../utilities/planner-links'
import { loadPlatformSources } from '../utilities/platform-paths'
import { shipRate, shipTaskFinish, shipyardFinish, shipyardUpgradeRate, sortNullLast } from '../utilities/production'
import { failureWords, isAvailable, unavailable, valueOrNull } from '../utilities/provenance'
import { REFIT_TASK_TYPES, YARD_OPERATIONS, awaitedOf, checkRefitTask, checkRetoolTask, costShare, inBand, loadRefitClasses, loadRefitTasks, loadRetoolTasks, loadShipCounts, loadYards, refitCost, refitRate, refitTime, refitTotal, retoolCost, retoolTime, takesClass, tooledClassOf, yardEligibility } from '../utilities/refits'
import { batchScopeKey, readBatchDrafts } from '../utilities/release-batches'
import { CONTINUAL_ACTIVITY, RETOOL_ACTIVITY, SHIPYARD_TASK_TYPES, SHIPYARD_UPGRADE_TYPES, activityFinish, continualPrice, continualTime, loadShipyardOperations, modificationRate, shipyardOperations, slipwayPrice, taskFinish, upgradePrices, upgradeTime } from '../utilities/shipyard-growth'
import { SHIPYARD_TYPE, growsInCapacity } from '../utilities/shipyard-types'
import { scopeOf } from '../utilities/tech-scenarios'

const INPUT_LABELS = {
  refitData: 'the ship classes and their components',
  platformSources: 'the colonies\' component stock, industrial projects and installations',
  shipCounts: 'the ships',
  yards: 'the shipyards',
  yardParents: 'the ships that carry shipyards',
  refitTasks: 'the running refits',
  retoolTasks: 'the running retools',
  populationProductionModifiers: 'the colonies\' production rates',
  shipyardOperationsHeld: 'the race\'s Shipyard Operations levels',
}
const VIEW_OPTIONS = [{ value: 'yards', label: 'Yards' }, { value: 'growth', label: 'Growth' }, { value: 'refits', label: 'Refits' }, { value: 'classes', label: 'Class to yards' }, { value: 'readiness', label: 'Readiness' }, { value: 'batches', label: 'Batches' }, { value: 'bridging', label: 'Bridging' }]
// The tons the Growth view's continual target starts above the yard's capacity until a target is typed.
const DEFAULT_GROWTH_TONS = 10000
const INVENTORY_HEADERS = [
  { text: 'Yard', value: 'name' },
  { text: 'Type', value: 'type' },
  { text: 'Free slipways', value: 'freeSlipways', align: 'end' },
  { text: 'Capacity (t)', value: 'capacity', align: 'end' },
  { text: 'Tooled for', value: 'tooledName' },
  { text: 'Tasks', value: 'taskCount' },
  { text: 'Activity', value: 'activitySort' },
  { text: 'Add slipway', value: 'slipwayBP', align: 'end' },
]
const OPERATION_OPTIONS = [{ value: 'build', label: 'Build' }, { value: 'refit', label: 'Refit to' }, { value: 'repair', label: 'Repair' }]
const OPERATION_VERBS = { build: 'build', refit: 'refit to', repair: 'repair' }
// What each eligibility state reads as: a label, an icon and a colour, and `rank` for sorting (the yards that can do the work first, those not known last).
const STATE_VIEW = {
  capable: { label: 'Can take it', icon: 'mdi-check-circle', color: 'success', rank: 0 },
  // Its label is what the class waits for (`awaitedOf`).
  design: { icon: 'mdi-pencil-ruler', color: 'info', rank: 0 },
  busy: { label: 'Busy: every slipway working', icon: 'mdi-progress-clock', color: 'info', rank: 1 },
  retool: { label: 'Retool first', icon: 'mdi-wrench-outline', color: 'warning', rank: 2 },
  ineligible: { label: 'Cannot', icon: 'mdi-close-circle-outline', color: '', rank: 3 },
  unsupported: { label: 'Not covered', icon: 'mdi-minus-circle-outline', color: '', rank: 4 },
  unknown: { label: 'Not known', icon: 'mdi-help-circle-outline', color: 'warning', rank: null },
}
// The most cells the matrix prices and draws at once: a page of thousands of priced cells is slow to read and to scroll.
const MATRIX_PAIR_LIMIT = 4000

// The yards table's sort is kept under the key it always had; a column that was renamed is carried over to its new name.
const YARD_SORT_RENAMES = { takesSort: 'statusSort', slipways: 'freeSlipways' }
const yardsTableView = tableView('shipyardsYardsTable', { sortBy: ['statusSort'], sortDesc: false })
const yardsTableSort = {
  ...yardsTableView,
  normalise(stored) {
    const sort = yardsTableView.normalise(stored)

    return sort && { ...sort, sortBy: Array.isArray(sort.sortBy) ? sort.sortBy.map((column) => YARD_SORT_RENAMES[column] || column) : sort.sortBy }
  },
}

const YARD_TYPES = { [SHIPYARD_TYPE.NAVAL]: 'Naval', [SHIPYARD_TYPE.COMMERCIAL]: 'Commercial', [SHIPYARD_TYPE.REPAIR]: 'Repair', [SHIPYARD_TYPE.LIGHT]: 'Light' }

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

export default {
  name: 'ShipyardsPage',
  components: { ClassReadiness, HelpMarker, HelpTooltip, LoadState, PageLink, PageSection, PlatformPaths, ProvenanceMark, ReleaseBatches, SectionGuide, ShipyardBridging, StatTiles, UiProse, VariantNotice },
  deferRaceLink: true,
  mixins: [
    classLabels,
    countFormat,
    deepLink,
    guideTopics,
    loadState(INPUT_LABELS),
    productionModifiers,
    persistedView({
      view: { key: 'shipyardsView', default: 'yards', valid: oneOf(VIEW_OPTIONS.map((option) => option.value)) },
      operation: { key: 'shipyardsOperation', default: 'build', valid: oneOf(YARD_OPERATIONS) },
      sizeWindow: { key: 'shipyardsSizeWindow', default: true },
      shipsOnly: { key: 'shipyardsShipsOnly', default: true },
      hideObsolete: { key: 'shipyardsHideObsolete', default: true },
      search: { key: 'shipyardsSearch', default: '', scope: 'race' },
      yardId: { key: 'shipyardsYard', default: null, scope: 'race', valid: (value) => value === null || (Number.isInteger(value) && value > 0) },
      fromId: { key: 'shipyardsFromClass', default: null, scope: 'race', valid: (value) => value === null || (Number.isInteger(value) && value > 0) },
      toId: { key: 'shipyardsToClass', default: null, scope: 'race', valid: (value) => value === null || (Number.isInteger(value) && value > 0) },
      growthTarget: { key: 'shipyardsGrowthTarget', default: null, scope: 'race', valid: (value) => value === null || (isNumber(value) && value > 0) },
      yardSearch: { key: 'shipyardsYardSearch', default: '', scope: 'race' },
      idleOnly: { key: 'shipyardsIdleOnly', default: false },
      yardsList: tableView('shipyardsYardsList', { sortBy: ['name'], sortDesc: false }),
      yardsTable: yardsTableSort,
      runningTable: tableView('shipyardsRunningTable', { sortBy: ['daysSort'], sortDesc: false }),
      // The unfinished form of the Batches view on each branch, kept while the page is left.
      batchDrafts: { key: 'shipyardsBatchDrafts', default: {}, scope: 'race', normalise: readBatchDrafts },
    }),
  ],
  data() {
    return {
      guideTopics: SHIPYARDS_TOPICS,
      colonyId: null,
      linkedYardId: null,
      linkedCapacity: null,
      expanded: [],
      inventoryHeaders: INVENTORY_HEADERS,
      linkedClassIds: [],
      // The alternative of a class plan the link names in place of a class, as `queryClassPlan` reads it.
      linkedPlan: null,
      // A link that is not applied: { query, view, text }.
      refused: null,
      recordRevision: 0,
      viewOptions: VIEW_OPTIONS,
      operationOptions: OPERATION_OPTIONS,
      matrixLimit: MATRIX_PAIR_LIMIT,
      linkTo,
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'GameTime']),

    // The saved classes of the race alone.
    classes() {
      return this.refitData.classes.map((cls) => {
        const name = this.shipClassLabel(cls.name, cls.id)

        return name === cls.name ? cls : { ...cls, name }
      })
    },

    guideState() {
      return { view: this.view }
    },

    batchDraftKey() {
      return batchScopeKey(this.scope)
    },

    scope() {
      return scopeOf({ campaign: this.$store.getters['history/campaign'], RaceID: this.RaceID, gameTime: this.GameTime })
    },

    // What the linked alternative is, or why it is not opened: null without one. An answer for another link, save or race is not taken.
    linkState() {
      const { linkedPlan, variantRead } = this

      if (!linkedPlan) return null

      return variantRead && variantRead.link === linkedPlan && isCurrentRead(this, variantRead.stamp) ? variantRead.state : { state: PLAN_LINK.PENDING, text: '' }
    },

    // The linked alternative as a class of the yards, null for none.
    variant() {
      return (this.linkState && this.linkState.variant) || null
    },

    // Whether the view is about the linked alternative.
    variantUsed() {
      return this.usedIds.some(isVariantId)
    },

    // The refit of a link is drawn once its alternative is read, so that the page is scrolled to the whole of it.
    readingLink() {
      return this.variantUsed && this.linkState !== null && this.linkState.state === PLAN_LINK.PENDING
    },

    // The picks the view is about: a refit has two ends, any other work one class.
    usedIds() {
      const { view, fromId, toId, activeOperation } = this

      return !['refits', 'classes', 'readiness'].includes(view) ? [] : view !== 'readiness' && activeOperation === 'refit' ? [fromId, toId] : [toId]
    },

    // Which ends are the linked alternative, as one text.
    hypotheticalPicks() {
      return [this.fromId, this.toId].map((id) => Boolean(this.classById[id] && this.classById[id].hypothetical)).join()
    },

    // The link that was not applied, until a class is picked or another view is opened.
    refusal() {
      const { refused, view, fromId, toId } = this

      return refused && refused.view === view && !fromId && !toId ? refused : null
    },

    // What the notice of the page is about: null for a view of saved classes alone.
    shownLink() {
      return this.refusal ? { state: PLAN_LINK.REFUSED, text: this.refusal.text } : this.variantUsed ? this.linkState : null
    },

    // What must happen in the game before the work in scope, null for saved classes.
    awaited() {
      const { yardScope } = this

      return yardScope && awaitedOf(yardScope.operation, yardScope.target, yardScope.source)
    },

    components() {
      return this.variant ? { ...this.refitData.components, ...this.linkState.components } : this.refitData.components
    },

    // Whether the race has researched each part, those of the linked alternative included.
    researched() {
      return this.variant ? { ...this.platformSources.researched, ...this.linkState.researched } : this.platformSources.researched
    },

    // The saved classes, and the linked alternative beside them.
    classById() {
      return Object.fromEntries([...this.classes, ...(this.variant ? [this.variant] : [])].map((shipClass) => [shipClass.id, shipClass]))
    },

    classOptions() {
      return [...(this.variant ? [this.variant] : []), ...this.classes].map((shipClass) => ({ id: shipClass.id, name: shipClass.name }))
    },

    // The picks of the view that name no class: IDs the save does not hold for the race, or the linked alternative while it is not opened.
    missingIds() {
      return this.usedIds.filter((id) => id && !this.classById[id])
    },

    missingClassText() {
      const { missingIds, classStandings, linkState } = this
      const texts = missingIds.map((id) => (isVariantId(id) ? (linkState && linkState.state === PLAN_LINK.PENDING ? 'Reading the class plan of the link.' : 'The alternative named by the link is not opened.') : classStandings[id] || `The ship class ${id} is not one of the race's classes.`))

      return [...new Set(texts)].join(' ')
    },

    pair() {
      const from = this.classById[this.fromId]
      const to = this.classById[this.toId]

      return from && to && from.id !== to.id ? { from, to } : null
    },

    pairHint() {
      if (this.fromId && this.toId && this.fromId === this.toId) {
        return 'Pick two different classes: a refit of a class into itself changes nothing.'
      } else if (this.missingIds.length) {
        return this.missingClassText
      }

      return 'Select a cell of the matrix, or pick the two classes, to see the refit in full.'
    },

    modifiersOf() {
      return this.populationProductionModifiers
    },

    // What the platform comparison reads of each colony: the page's reads of its stock, projects and installations with its production modifiers and its construction capacity as a result.
    platformColonies() {
      const { platformSources, modifiersOf } = this

      return Object.fromEntries(Object.entries(platformSources.colonies).map(([id, colony]) => [id, { ...colony, modifiers: modifiersOf[id], capacity: this.populationCapacityResult(id, 'construction') }]))
    },

    // What the yards take, for the shared eligibility: the classes by id and the components, with a cache for the refits between classes.
    eligibilityContext() {
      return { classesById: this.classById, components: this.components, cache: new Map() }
    },

    // The operation the yards table is about: a refit on the Refits view, the picked one on the Class to yards view.
    activeOperation() {
      return this.view === 'refits' ? 'refit' : this.operation
    },

    // What the yards table is judged against, { operation, source, target }, or null until a class is picked. The source is the class refitted from, null when none is picked (the ship side is then not checked).
    yardScope() {
      const { view, pair, classById, toId, fromId, activeOperation } = this

      if (view === 'refits') {
        return pair ? { operation: 'refit', source: pair.from, target: pair.to } : null
      }

      const target = classById[toId]

      return target ? { operation: activeOperation, source: activeOperation === 'refit' ? classById[fromId] || null : null, target } : null
    },

    yardsTitle() {
      return this.view === 'refits' ? 'Yards for the selected refit' : 'Yards for a class'
    },

    yardsSummary() {
      return this.view === 'refits' ? 'Compare shipyards for the selected refit by time and retooling cost.' : 'Compare shipyards for the selected class and work type, with the reasons each can or cannot take it.'
    },

    yardsHint() {
      if (this.view === 'refits') {
        return this.pairHint
      } else if (this.toId && !this.classById[this.toId]) {
        return this.missingClassText
      }

      return `Pick the class to see which yards can ${OPERATION_VERBS[this.activeOperation]} it.`
    },

    scopeNote() {
      const { yardScope } = this

      return yardScope && this.view === 'classes' && yardScope.operation === 'refit' && !yardScope.source ? 'No source class is picked: only the class refitted to is checked. Pick the class to refit from to check the ship side too and to see the refit time.' : ''
    },

    // The refit rate of a yard for a target class, kept for each yard and class record: `refitRate` over the colony's production modifiers.
    rateOf() {
      const { modifiersOf } = this
      const kept = new Map()

      return (yard, target) => {
        if (!kept.has(target)) {
          kept.set(target, new Map())
        }

        const rates = kept.get(target)

        if (!rates.has(yard.id)) {
          rates.set(yard.id, refitRate(modifiersOf[yard.populationId], target))
        }

        return rates.get(yard.id)
      }
    },

    // The yards against one refit from `source` into `target`, as { refitYards, unknownYards, retoolYards, best, gap, none, retoolFirst, untimed }: the yards that take it now or when a slipway frees (`refitYards`), the yards that would take it after a retool (`retoolYards`), the yards not known either way (`unknownYards`) and the quickest yard's rate. The source matters (a source over a yard's capacity, or outside the size band of the class tooled when the refit is made, leaves the yard out), so this is per pair, kept for the pair. `none` is that no yard can take it at all, which is a fact, and `retoolFirst` that only a retool would make one able. `gap` says what leaves the quickest yard unknown: a yard that might take it with an input missing, or a rate that is missing. While a gap stands there is no `best`, as the quickest of the yards known would not be the quickest of them all. `untimed` is that there is no yard whose time a cell could show.
    yardSummaryOf() {
      const { yards, rateOf, eligibilityContext } = this
      const kept = new Map()

      return (source, target) => {
        const key = `${source.id}>${target.id}`

        if (kept.has(key)) {
          return kept.get(key)
        }

        let refitYards = 0
        let unknownYards = 0
        let retoolYards = 0
        let best = null
        const missing = []

        yards.forEach((yard) => {
          const eligibility = yardEligibility(yard, target, 'refit', eligibilityContext, source)
          const { state, missing: gaps } = eligibility

          if (takesClass(eligibility)) {
            refitYards++

            const rate = rateOf(yard, target)

            if (!isAvailable(rate)) {
              missing.push(...rate.inputs.missing.map((input) => `${input} (${yard.name})`))
            } else if (!best || rate.value > best.rate.value) {
              best = { rate, yard }
            }
          } else if (state === 'retool') {
            retoolYards++
          } else if (state === 'unknown') {
            unknownYards++
            missing.push(...gaps.map((input) => `${input} (${yard.name})`))
          }
        })

        const gap = missing.length ? unavailable({ rule: 'refit.time', missing: [...new Set(missing)], units: 'days' }) : null
        const none = refitYards === 0 && retoolYards === 0 && unknownYards === 0
        const retoolFirst = refitYards === 0 && retoolYards > 0 && !gap
        const summary = Object.freeze({ refitYards, unknownYards, retoolYards, best: gap ? null : best, gap, none, retoolFirst, untimed: none || retoolFirst })

        kept.set(key, summary)

        return summary
      }
    },

    searchText() {
      return (this.search || '').toLowerCase()
    },

    // Which filters would narrow a matrix that is too big to draw.
    narrowHint() {
      const off = [!this.sizeWindow ? 'turn on [[ui:Within 20% of the size]]' : '', !this.shipsOnly ? 'turn on [[ui:Classes with ships]]' : '', !this.hideObsolete ? 'turn on [[ui:Hide obsolete]]' : ''].filter(Boolean)

      return off.length ? `Narrow them: ${off.join(', ')} or search for a class.` : 'Narrow them: search for a class.'
    },

    // The matrix: the rows are the classes ships can be refitted from, the columns the classes they can become, each cell priced once. `rows[].cells[]` are { target, state ('same'; 'outside' the size window, both sizes known; 'priced'; or 'unpriced' when a figure is missing), refit, days, time, shareSource, shareTarget, info }. With the size window on, a row or column with no pair in the window is left out, which keeps a save with many classes to the pairs worth reading. `tooLarge` is set, with `pairs` the cells to price, when the matrix would be too big to draw.
    matrix() {
      const { classes, components, shipCounts, yardSummaryOf, sizeWindow, shipsOnly, hideObsolete, searchText, fromId, toId } = this
      const matches = (shipClass) => !searchText || shipClass.name.toLowerCase().includes(searchText)
      const priceable = (source, target) => source.id !== target.id && !(sizeWindow && inBand(source, target) === false)
      const candidateRows = classes.filter((shipClass) => shipClass.id === fromId || (matches(shipClass) && (!shipsOnly || shipCounts[shipClass.id] > 0) && (!hideObsolete || shipClass.obsolete !== true || shipCounts[shipClass.id] > 0)))
      const candidateColumns = classes.filter((shipClass) => shipClass.id === toId || (matches(shipClass) && (!hideObsolete || shipClass.obsolete !== true)))
      const columns = sizeWindow ? candidateColumns.filter((target) => target.id === toId || candidateRows.some((source) => priceable(source, target))) : candidateColumns
      const rowClasses = sizeWindow ? candidateRows.filter((source) => source.id === fromId || columns.some((target) => priceable(source, target))) : candidateRows
      const pairs = rowClasses.reduce((total, source) => total + columns.filter((target) => priceable(source, target)).length, 0)

      if (pairs > MATRIX_PAIR_LIMIT) {
        return { rows: [], columns: [], pairs, tooLarge: true, priced: 0, unpriced: 0 }
      }

      const rows = []
      let priced = 0
      let unpriced = 0

      rowClasses.forEach((source) => {
        const cells = columns.map((target) => {
          if (target.id === source.id) {
            return { target, state: 'same' }
          } else if (!priceable(source, target)) {
            return { target, state: 'outside' }
          }

          const refit = refitTotal(source, target, components)

          if (!isAvailable(refit.total)) {
            unpriced++

            return { target, state: 'unpriced', refit }
          }

          priced++

          const info = yardSummaryOf(source, target)
          const time = info.untimed ? null : refitTime(refit.total, info.gap || info.best.rate)

          return { target, state: 'priced', refit, time, days: valueOrNull(time), shareSource: costShare(refit.total, { name: source.name, cost: source.cost }), shareTarget: costShare(refit.total, { name: target.name, cost: target.cost }), info }
        })

        rows.push({ source, cells })
      })

      return { rows, columns, pairs, priced, unpriced }
    },

    detail() {
      const { pair } = this

      if (!pair) {
        return null
      }

      const { components, yardSummaryOf } = this
      const refit = refitCost(pair.from, pair.to, components)
      const info = yardSummaryOf(pair.from, pair.to)
      const time = info.untimed ? null : refitTime(refit.total, info.gap || info.best.rate)

      return {
        ...refit,
        lines: [
          { label: 'Added components', result: refit.added },
          { label: 'Yard overhead (20% of the added cost)', result: refit.overhead },
          { label: 'Size change (share of the added cost)', result: refit.surcharge },
          { label: 'Refit cost', result: refit.total, strong: true },
        ],
        shareSource: costShare(refit.total, { name: pair.from.name, cost: pair.from.cost }),
        shareTarget: costShare(refit.total, { name: pair.to.name, cost: pair.to.cost }),
        reverse: refitTotal(pair.to, pair.from, components),
        info,
        yard: info.best ? info.best.yard : null,
        time,
        days: valueOrNull(time),
      }
    },

    mineralChips() {
      const amounts = this.detail ? valueOrNull(this.detail.minerals) : null

      return amounts ? MINERALS.filter(({ name }) => amounts[name] > 0).map(({ name }) => ({ name, amount: amounts[name] })) : []
    },

    runningOfPair() {
      const { pair } = this

      return pair ? this.refitTasks.filter((task) => task.SourceClassID === pair.from.id && task.TargetClassID === pair.to.id).length : 0
    },

    // One row for each shipyard against the class and work in scope: the shared eligibility, the refit time and the retool costed from the yard's own tooled class.
    yardRows() {
      const { yardScope, yards, classById, components, modifiersOf, eligibilityContext } = this

      if (!yardScope) {
        return []
      }

      const { operation, source, target } = yardScope
      const refit = source && source.id !== target.id ? refitTotal(source, target, components).total : null

      return yards.map((yard) => {
        const modifiers = modifiersOf[yard.populationId]
        const result = yardEligibility(yard, target, operation, eligibilityContext, source)
        const status = this.statusOf(result)
        const timed = operation === 'refit' && refit !== null && (takesClass(result) || result.state === 'retool')
        const rate = timed ? refitRate(modifiers, target) : null
        const refitTimeResult = rate ? refitTime(refit, rate) : null
        const { free, total } = result.slipways
        const retool = operation === 'repair' ? null : this.retoolOf(yard, result, target, modifiers)
        const tooled = tooledClassOf(yard, classById)

        return {
          id: yard.id,
          name: yard.name,
          populationId: yard.populationId,
          colony: yard.colony,
          type: this.typeLabel(yard),
          capacity: yard.capacity,
          tooled,
          untooled: yard.type === SHIPYARD_TYPE.LIGHT,
          tooledName: tooled ? tooled.name : null,
          tooledGap: unavailable({ rule: 'refit.yardEligibility', missing: ['the class the yard is tooled for'], units: '' }),
          state: result.state,
          status,
          statusSort: status.rank,
          result: result.result,
          freeSlipways: free,
          slipwaysText: free === null ? '' : `${this.count(free)} of ${this.count(total)}`,
          slipwaysGap: unavailable({ rule: 'refit.yardEligibility', missing: ['the yard\'s slipways'], units: '' }),
          timed,
          refitDays: valueOrNull(refitTimeResult),
          refitTime: refitTimeResult,
          retool,
          retoolCost: retool && retool.state === 'priced' ? retool.cost : null,
        }
      })
    },

    // The refit tasks and retool activities the yards are working on, each checked against the rules; the time left is the Production Recap's.
    runningRows() {
      const { classById, components, modifiersOf } = this
      const name = (id) => (classById[id] ? classById[id].name : `class #${id}`)
      const refits = this.refitTasks.map((task) => {
        const check = checkRefitTask(task, classById, components)
        const modifiers = modifiersOf[task.PopulationID]
        const paused = Boolean(task.Paused)
        const finish = shipTaskFinish({ rate: shipRate(modifiers, task), task: { remaining: task.RemainingProduction, totalBP: task.TotalBP, hulls: task.Hulls }, paused })

        return this.runningRow({ key: `refit-${task.ID}`, kind: task.ShipyardTaskType === REFIT_TASK_TYPES[1] ? 'Automatic refit' : 'Refit', name: task.Name || `Refit #${task.ID}`, yardName: task.ShipyardName, sourceId: task.SourceClassID, targetId: task.TargetClassID, sourceName: name(task.SourceClassID), targetName: name(task.TargetClassID), stored: task.TotalBP, completed: task.CompletedBP, check, paused, finish: finish.result, idle: finish.idle })
      })
      const retools = this.retoolTasks.map((task) => {
        const check = checkRetoolTask(task, classById, components, modifiersOf[task.PopulationID] ? modifiersOf[task.PopulationID].ShipyardOperations : null)
        const modifiers = modifiersOf[task.PopulationID]
        const shipyard = task
        const paused = Boolean(task.Paused)
        const finish = shipyardFinish(modifiers, shipyard, shipyardUpgradeRate(modifiers, shipyard))

        return this.runningRow({ key: `retool-${task.ID}`, kind: 'Retool', name: task.ShipyardName, yardName: '', sourceId: task.SourceClassID, targetId: task.TargetClassID, sourceName: task.SourceClassID ? name(task.SourceClassID) : 'No class', targetName: name(task.TargetClassID), stored: task.RequiredBP, completed: task.CompletedBP, check, paused, finish: finish.result, idle: finish.idle })
      })

      return [...refits, ...retools]
    },

    yardOptions() {
      return this.yards.map((yard) => ({ id: yard.id, name: yard.colony ? `${yard.name} · ${yard.colony}` : yard.name }))
    },

    // The yard the page is open on, null for none or one the race does not have.
    pickedYard() {
      const { yards, yardId } = this

      return yards.find((yard) => yard.id === yardId) || null
    },

    // The yard the Growth view prices: the one picked, or the first yard while none is picked.
    growthYard() {
      const { pickedYard, yardId, yards } = this

      return pickedYard || (yardId === null && yards.length ? yards[0] : null)
    },

    // The race's shipyard operations as a result of its held levels.
    operations() {
      return shipyardOperations(this.shipyardOperationsHeld)
    },

    colonyName() {
      const { colonyId, yards } = this
      const yard = yards.find((candidate) => candidate.populationId === colonyId)

      return yard && yard.colony ? yard.colony : `Colony #${colonyId}`
    },

    // The upgrades of a yard priced and timed, kept for each yard and target: { rate, rows, longest }, `rows` being { key, taskType, label, tons, price, time, days, idle, approx } with a continual upgrade to `target` tons last when a target is given.
    growthOf() {
      const { modifiersOf, operations } = this
      const kept = new Map()

      return (yard, target = null) => {
        const key = `${yard.id}>${target}`

        if (!kept.has(key)) {
          const modifiers = modifiersOf[yard.populationId]
          const rows = upgradePrices({ yard, operations }).map((step) => {
            const time = upgradeTime(modifiers, yard, step.taskType, step.price)

            return { ...step, time: time.result, days: valueOrNull(time.result), idle: time.idle, approx: false }
          })

          if (target !== null && growsInCapacity(yard.type)) {
            const price = continualPrice({ yard, target, operations })
            const time = continualTime(modifiers, yard, target, price)

            rows.push({ key: 'continual', taskType: CONTINUAL_ACTIVITY, label: `Continual to ${this.count(target)} t`, tons: isNumber(yard.capacity) ? target - yard.capacity : null, price, time: time.result, days: valueOrNull(time.result), idle: time.idle, approx: true })
          }

          kept.set(key, Object.freeze({ rate: modificationRate(modifiers, yard), rows, longest: Math.max(0, ...rows.map((row) => row.days).filter(isNumber)) }))
        }

        return kept.get(key)
      }
    },

    growth() {
      const { growthYard } = this

      return growthYard ? this.growthOf(growthYard, this.growthTargetFor(growthYard)) : null
    },

    growthHint() {
      if (!this.yards.length) {
        return 'The race has no shipyard.'
      } else if (this.yardId !== null && !this.pickedYard) {
        return 'The yard named by the link is not one of the race\'s yards.'
      }

      return 'Pick a shipyard to price its growth.'
    },

    growthSummary() {
      const yard = this.growthYard

      return yard ? `${this.typeLabel(yard)} yard · ${this.count(yard.capacity)} t · ${this.count(yard.slipways)} slipways` : ''
    },

    // Whether the yard the Growth view prices is a light yard, which is offered no continual upgrade and so has no target to set.
    growthLight() {
      return this.growthYard !== null && !growsInCapacity(this.growthYard.type)
    },

    activeTarget() {
      return this.linkedCapacity ?? this.growthTarget
    },

    targetPlaceholder() {
      const yard = this.growthYard
      const target = yard ? this.growthTargetFor(yard) : null

      return target === null ? '' : this.count(target)
    },

    // One row for each shipyard of the race: its slipways, tooling, tasks (each timed as the Production Recap times a task), its own activity, and the price to add a slipway. The colony, search and free-slipway filters leave a yard out, except the yard a link named on this visit, which the saved filters never hide; a yard with no task stays in.
    inventoryRows() {
      const { yards, classById, modifiersOf, colonyId, idleOnly, linkedYardId, operations } = this
      const search = (this.yardSearch || '').trim().toLowerCase()
      const matches = (yard) => (colonyId === null || yard.populationId === colonyId) && (yard.id === linkedYardId || !search || yard.name.toLowerCase().includes(search) || (yard.colony || '').toLowerCase().includes(search))
      const full = (yard) => yard.slipways - yard.tasks <= 0

      return yards.filter((yard) => matches(yard) && !(idleOnly && yard.id !== linkedYardId && full(yard))).map((yard) => {
        const modifiers = modifiersOf[yard.populationId]
        const slipwayResult = slipwayPrice({ yard, operations })
        const tooled = tooledClassOf(yard, classById)
        const taskLines = yard.taskRows.map((task) => this.taskLineOf(task, modifiers))
        const free = yard.slipways - yard.tasks
        const activity = isNumber(yard.taskType) && yard.taskType > 0 ? this.activityOf(yard, modifiers) : null

        return {
          id: yard.id,
          yard,
          shipBased: yard.shipBased,
          name: yard.name,
          colony: yard.colony,
          populationId: yard.populationId,
          type: this.typeLabel(yard),
          capacity: yard.capacity,
          freeSlipways: free,
          slipwaysText: `${this.count(free)} of ${this.count(yard.slipways)}`,
          retooling: yard.taskType === RETOOL_ACTIVITY,
          tooled,
          untooled: yard.type === SHIPYARD_TYPE.LIGHT,
          tooledName: tooled ? tooled.name : null,
          tooledGap: unavailable({ rule: 'refit.yardEligibility', missing: ['the class the yard is tooled for'], units: '' }),
          taskCount: yard.tasks,
          taskLines,
          activity,
          activitySort: activity ? activity.days : null,
          slipwayResult,
          slipwayBP: valueOrNull(slipwayResult),
        }
      })
    },

    inventoryHint() {
      const { yards, colonyId } = this

      if (!yards.length) {
        return 'The race has no shipyard.'
      } else if (colonyId !== null && !yards.some((yard) => yard.populationId === colonyId)) {
        return 'The colony named by the link has no shipyard of the race.'
      }

      return 'No shipyard matches the filters.'
    },

    // The Yards and Growth views' tiles: the yards by type, the slipways free of all, the work running and the race's shipyard operations.
    yardTiles() {
      const { yards, operations } = this
      const typed = (type) => yards.filter((yard) => yard.type === type).length
      const others = yards.filter((yard) => ![SHIPYARD_TYPE.NAVAL, SHIPYARD_TYPE.COMMERCIAL, SHIPYARD_TYPE.REPAIR, SHIPYARD_TYPE.LIGHT].includes(yard.type)).length
      const slipways = yards.reduce((total, yard) => total + yard.slipways, 0)
      const free = yards.reduce((total, yard) => total + yard.slipways - yard.tasks, 0)
      const tasks = yards.reduce((total, yard) => total + yard.tasks, 0)
      const activities = yards.filter((yard) => isNumber(yard.taskType) && yard.taskType > 0).length
      const operationsValue = valueOrNull(operations)

      return [
        { label: 'Shipyards', hook: 'shipyards', value: this.count(yards.length), title: 'The number of the race\'s shipyards in the save. The note splits them by their stored type.', note: `${this.count(typed(SHIPYARD_TYPE.NAVAL))} naval, ${this.count(typed(SHIPYARD_TYPE.LIGHT))} light, ${this.count(typed(SHIPYARD_TYPE.COMMERCIAL))} commercial, ${this.count(typed(SHIPYARD_TYPE.REPAIR))} repair${others ? `, ${this.count(others)} of no type the rules cover` : ''}` },
        { label: 'Free slipways', hook: 'free-slipways', value: `${this.count(free)} of ${this.count(slipways)}`, title: 'The slipways of the race\'s yards less the tasks at them.', note: 'Slipways with no task working' },
        { label: 'Work running', hook: 'work-running', value: `${this.count(tasks)} ${tasks === 1 ? 'task' : 'tasks'}`, title: 'The number of tasks at the race\'s shipyards. The note counts the yards with an upgrade or a retool under way.', note: `${this.count(activities)} yard ${activities === 1 ? 'activity' : 'activities'} (upgrades and retools)` },
        { label: 'Shipyard operations', hook: 'operations', value: operationsValue === null ? UNKNOWN_TEXT : this.count(operationsValue, 2), rule: 'shipyardGrowth.operations', result: operations, note: 'Multiplier on the price of every upgrade and retool' },
      ]
    },

    tiles() {
      if (this.view === 'yards' || this.view === 'growth') {
        return this.yardTiles
      } else if (this.view === 'classes') {
        return this.classTiles
      }

      const { matrix, yards, runningRows } = this
      const covered = yards.filter((yard) => yard.type === SHIPYARD_TYPE.NAVAL || yard.type === SHIPYARD_TYPE.COMMERCIAL)
      const light = yards.filter((yard) => yard.type === SHIPYARD_TYPE.LIGHT)
      const repair = yards.filter((yard) => yard.type === SHIPYARD_TYPE.REPAIR)
      const others = yards.length - covered.length - light.length - repair.length
      const refits = runningRows.filter((row) => row.kind !== 'Retool')
      const retools = runningRows.filter((row) => row.kind === 'Retool')
      const balance = (rows, rule, none) => {
        if (!rows.length) {
          return { note: none }
        }

        const unknown = rows.filter((row) => row.remaining === null)

        if (unknown.length) {
          return { note: `The balance is not known for ${unknown.length} of ${rows.length}`, result: unavailable({ rule, missing: [`the balance of ${unknown.length} of ${rows.length} tasks`], units: 'BP' }) }
        }

        return { note: `${this.count(rows.reduce((total, row) => total + row.remaining, 0), 0)} BP left` }
      }
      const refitBalance = balance(refits, 'refit.cost', 'No yard is refitting a ship')
      const retoolBalance = balance(retools, 'refit.retool', 'No yard is being retooled')
      const notCovered = [repair.length ? `${this.count(repair.length)} repair yards, which neither build nor refit` : '', others ? `${this.count(others)} of a type the rules do not cover` : ''].filter(Boolean).join('; ')
      const lead = light.length ? `Naval and commercial yards, and ${this.count(light.length)} light ${light.length === 1 ? 'yard' : 'yards'} that need no retool` : 'Naval and commercial yards'

      return [
        { label: 'Refits priced', hook: 'refits-priced', value: matrix.tooLarge ? UNKNOWN_TEXT : this.count(matrix.priced), rule: 'refit.cost', noteProse: matrix.tooLarge ? this.narrowHint : '', note: matrix.tooLarge ? '' : `${this.count(matrix.rows.length)} source classes into ${this.count(matrix.columns.length)} target classes${matrix.unpriced ? `; ${this.count(matrix.unpriced)} with no price, a figure missing` : ''}` },
        { label: 'Yards that refit and retool', hook: 'refit-yards', value: this.count(covered.length + light.length), rule: 'refit.yardEligibility', note: notCovered ? `${lead}; ${notCovered}` : lead },
        { label: 'Refits running', hook: 'refits-running', value: this.count(refits.length), rule: 'refit.cost', result: refitBalance.result, note: refitBalance.note },
        { label: 'Retools running', hook: 'retools-running', value: this.count(retools.length), rule: 'refit.retool', result: retoolBalance.result, note: retoolBalance.note },
      ]
    },

    // The Class to yards view's tiles: the yards by what they can do for the class picked; a yard not known either way is not counted.
    classTiles() {
      const { yardScope, yardRows } = this
      const rule = 'refit.yardEligibility'

      if (!yardScope) {
        return [['can-take', 'Can take it now'], ['busy', 'Busy'], ['after-retool', 'After a retool'], ['cannot-take', 'Cannot take it']].map(([hook, label]) => ({ label, hook, value: UNKNOWN_TEXT, rule, note: 'Pick a class' }))
      }

      const tally = (...states) => yardRows.filter((row) => states.includes(row.state)).length
      const unknown = tally('unknown')
      const unsupported = tally('unsupported')

      return [
        { label: this.awaited ? `Once ${this.awaited.words}` : 'Can take it now', hook: 'can-take', value: this.count(tally('capable', 'design')), rule, note: `Of ${this.count(yardRows.length)} yards${unknown ? `; ${this.count(unknown)} not known, not counted` : ''}` },
        { label: 'Busy', hook: 'busy', value: this.count(tally('busy')), rule, note: 'Compatible, every slipway working' },
        { label: 'After a retool', hook: 'after-retool', value: this.count(tally('retool')), rule, note: yardScope.operation === 'repair' ? 'A repair needs no tooling' : 'A retool, or a class assigned to a yard with none' },
        { label: 'Cannot take it', hook: 'cannot-take', value: this.count(tally('ineligible', 'unsupported')), rule, note: unsupported ? `${this.count(unsupported)} of a type the rules do not cover` : 'By capacity, type or the class\'s flags' },
      ]
    },

    yardHeaders() {
      const operation = this.activeOperation

      return [
        { text: 'Yard', value: 'name' },
        { text: 'Type', value: 'type' },
        { text: 'Free slipways', value: 'freeSlipways', align: 'end' },
        { text: 'Capacity (t)', value: 'capacity', align: 'end' },
        { text: 'Tooled for', value: 'tooledName' },
        { text: 'Status', value: 'statusSort' },
        ...(operation === 'refit' ? [{ text: 'Refit time here', value: 'refitDays', align: 'end' }] : []),
        ...(operation === 'repair' ? [] : [{ text: 'Retool to the class', value: 'retoolCost' }]),
      ]
    },

    runningHeaders() {
      return [
        { text: 'Work', value: 'name' },
        { text: 'From', value: 'sourceName' },
        { text: 'To', value: 'targetName' },
        { text: 'Stored cost (BP)', value: 'stored', align: 'end' },
        { text: 'Rule cost (BP)', value: 'expected', align: 'end' },
        { text: 'Rule', value: 'agree', sortable: false },
        { text: 'Done', value: 'done', align: 'end' },
        { text: 'Time left', value: 'daysSort', align: 'end' },
      ]
    },

    // The Refits view's focus is its pair, as a link to the page writes it. The Class to yards view writes `view=classes` beside its work and class, so a history entry left in that view is not mistaken for a link to a refit; the Yards and Growth views write their own `view` beside the yard (and the colony the yards are limited to).
    linkQuery() {
      if (this.refusal) {
        return this.refusal.query
      } else if (this.view === 'bridging' || this.view === 'batches') {
        return { view: this.view }
      } else if (this.view === 'yards') {
        return { view: 'yards', yard: this.yardId, colony: this.colonyId }
      } else if (this.view === 'growth') {
        return { view: 'growth', yard: this.growthYard ? this.growthYard.id : this.yardId, capacity: this.linkedCapacity }
      } else if (this.view === 'classes') {
        return { view: 'classes', operation: this.operation, ...this.linkedEnds(this.operation === 'refit' ? this.fromId : null, this.toId) }
      } else if (this.view === 'readiness') {
        return { view: 'readiness', ...this.linkedEnds(null, this.toId) }
      }

      return linkTo.shipyards(this.linkedEnds(this.fromId, this.toId)).query
    },

    linkLabel() {
      if (this.view === 'bridging') {
        return 'Bridging'
      } else if (this.view === 'batches') {
        return 'Batches'
      } else if (this.view === 'yards' || this.view === 'growth') {
        const yard = this.view === 'growth' ? this.growthYard : this.pickedYard

        return yard ? (this.view === 'growth' ? `Growth of ${yard.name}` : yard.name) : null
      } else if (this.view === 'classes') {
        const target = this.classById[this.toId]

        return target ? `${OPERATION_VERBS[this.operation]} ${target.name}` : null
      } else if (this.view === 'readiness') {
        const target = this.classById[this.toId]

        return target ? `Readiness for ${target.name}` : 'Readiness'
      }

      return this.pair ? `${this.pair.from.name} to ${this.pair.to.name}` : null
    },
  },
  watch: {
    // The picks and the colony belong to the race that was showing; the picks of the race now showing are restored with its other settings.
    RaceID() {
      this.colonyId = null
      this.linkedYardId = null
      this.linkedCapacity = null
      this.linkedClassIds = []
      this.dropVariant()
      this.expanded = []
    },
    view(value) {
      if (value !== 'growth') {
        this.linkedCapacity = null
      }

      if (this.refused && this.refused.view !== value) {
        this.refused = null
      }
    },
    // A class picker measures the icon and the label that mark a hypothetical class only when it is resized.
    hypotheticalPicks() {
      this.$nextTick(() => [this.$refs.fromPicker, this.$refs.toPicker].filter(Boolean).forEach((picker) => picker.onResize()))
    },
    yardId(value) {
      if (value !== this.linkedYardId) {
        this.linkedCapacity = null
      }
    },
    // A pick that is no longer one of the race's classes (a class deleted since, or one the race never had) is dropped once the classes are known, unless a link named it: the page then says so.
    classes(list) {
      if (list.length) {
        for (const name of ['fromId', 'toId']) {
          const id = this[name]

          if (id && !isVariantId(id) && !this.classById[id] && !this.linkedClassIds.includes(id)) {
            this[name] = null
          }
        }
      }
    },
    // The yard opened last in the Yards view is the one the page is open on.
    expanded(rows) {
      if (rows.length) {
        this.yardId = rows[rows.length - 1].id
      }
    },
  },
  mounted() {
    window.addEventListener('focus', this.refreshRecords)
    window.addEventListener('storage', this.refreshRecords)
    document.addEventListener('visibilitychange', this.refreshRecords)
  },
  beforeDestroy() {
    window.removeEventListener('focus', this.refreshRecords)
    window.removeEventListener('storage', this.refreshRecords)
    document.removeEventListener('visibilitychange', this.refreshRecords)
  },
  methods: {
    sortNullLast,
    isAvailable,
    classPlannerLink,

    refreshRecords() {
      if (document.visibilityState === 'hidden') return
      this.recordRevision += 1
    },

    keepBatchDraft(draft) {
      const others = Object.entries(this.batchDrafts).filter(([key]) => key !== this.batchDraftKey)

      this.batchDrafts = Object.freeze(Object.fromEntries(draft ? [...others, [draft.scopeKey, draft]] : others))
    },

    // The size, cost and crew of a class, as the Class Planner shows them.
    factsOf({ sizeHS, cost, crew }) {
      return `${this.count(sizeHS === null ? null : sizeHS * TONS_PER_HS)} t, ${this.count(cost, 1)} BP, ${this.count(crew)} crew`
    },

    // The two ends of a link: a class by its ID, and the linked alternative by the keys of its plan, as it is named now where it was found.
    linkedEnds(fromId, toId) {
      const { linkedPlan, variant } = this
      const idOf = (id) => (isVariantId(id) ? null : id)
      const named = linkedPlan && [fromId, toId].some(isVariantId)
      const { uuid, alternative, name } = linkedPlan || {}

      return { from: idOf(fromId), to: idOf(toId), ...(named ? (variant ? variant.plan : { plan: uuid, alternative, name }) : {}) }
    },

    // A pick by hand. An alternative is the visit's, so the saved class stored for the field stays.
    pickClass(field, id) {
      this.refused = null

      if (isVariantId(id)) {
        this.setUnsaved(field, id)
      } else {
        this[field] = id || null
      }
    },

    // The label of a class picker, with a mark that stays in view when the name of an alternative is cut.
    pickerOf(label, id) {
      const hypothetical = Boolean(this.classById[id] && this.classById[id].hypothetical)

      return { label: hypothetical ? `${label} · hypothetical` : label, prependInnerIcon: hypothetical ? 'mdi-flask-outline' : undefined }
    },

    dropVariant() {
      for (const field of ['fromId', 'toId']) {
        if (isVariantId(this[field])) this.setUnsaved(field, null)
      }

      this.linkedPlan = null
      this.refused = null
    },

    // An explicit view wins. Otherwise a yard or colony opens Yards and a class pair opens Refits.
    applyLink(query) {
      const single = (value) => (Array.isArray(value) ? value[0] : value)
      const yardId = queryId(query.yard)
      const view = VIEW_OPTIONS.some((option) => option.value === single(query.view)) ? single(query.view) : yardId || queryId(query.colony) ? 'yards' : 'refits'
      const operation = YARD_OPERATIONS.includes(single(query.operation)) ? single(query.operation) : 'build'
      const classView = ['refits', 'classes', 'readiness'].includes(view)
      const refit = view === 'refits' || (view === 'classes' && operation === 'refit')
      const plan = classView ? queryClassPlan(query) : null
      const given = { fromId: refit ? queryId(query.from) : null, toId: queryId(query.to) }
      const focus = (field, value) => {
        if (query.find) {
          this.setUnsaved(field, value)
        } else {
          this[field] = value
        }
      }

      this.refused = null

      if (plan) {
        const problems = [...plan.problems]

        if (plan.uuid && !problems.length && plan.alternative === null) {
          problems.push('it names a class plan without one of its alternatives')
        }

        // An alternative stands for the class to build or refit to, or for the one refitted from beside a `to`.
        if (given.toId && (!refit || given.fromId)) {
          problems.push('it names an alternative of a class plan beside the classes it already has')
        }

        if (problems.length) {
          this.linkedPlan = null
          this.linkedClassIds = []
          this.setUnsaved('view', view)
          this.setUnsaved('fromId', null)
          this.setUnsaved('toId', null)

          if (view === 'classes') {
            this.setUnsaved('operation', operation)
          }

          this.refused = { query: { ...query }, view, text: `The link is not applied: ${problems.join('; ')}.` }

          return
        }
      }

      this.colonyId = queryId(query.colony)
      this.linkedYardId = yardId
      this.linkedCapacity = view === 'growth' && yardId ? queryId(query.capacity) : null
      this.expanded = yardId ? [{ id: yardId }] : []

      focus('view', view)

      if (view === 'classes') {
        focus('operation', operation)
      }

      // The classes of a link are the visit's: the stored picks are left as they were, and a link to the Yards or Growth view does not touch them.
      if (classView) {
        this.linkedClassIds = [given.fromId, given.toId].filter((id) => id)
        this.linkedPlan = plan

        if (plan) {
          given[given.toId ? 'fromId' : 'toId'] = variantIdOf(plan)
        }

        // Readiness has no source, so the stored one stays, but not an alternative of the link before.
        if (view !== 'readiness' || isVariantId(this.fromId)) {
          this.setUnsaved('fromId', given.fromId)
        }

        this.setUnsaved('toId', given.toId)
      } else {
        this.linkedClassIds = []
      }

      if (yardId || this.view === 'yards') {
        this.setUnsaved('yardId', yardId)
      }
    },

    typeLabel(yard) {
      return YARD_TYPES[yard.type] || `Type ${yard.type}`
    },

    // The tons the Growth view's continual upgrade of a yard aims at: the one typed, else the yard's capacity and DEFAULT_GROWTH_TONS; null while the capacity is not known.
    growthTargetFor(yard) {
      return this.activeTarget !== null ? this.activeTarget : isNumber(yard.capacity) ? yard.capacity + DEFAULT_GROWTH_TONS : null
    },

    openGrowth(yardId) {
      this.yardId = yardId
      this.view = 'growth'
    },

    // The continual target typed: the tons, or none (the default) for a blank or a value that is not a number above 0.
    setTarget(text) {
      const number = Number(text)
      this.linkedCapacity = null

      this.growthTarget = text !== null && text !== undefined && String(text).trim() !== '' && Number.isFinite(number) && number > 0 ? number : null
    },

    yardRowClass(item) {
      return item.id === this.yardId ? 'is-picked' : ''
    },

    // A shipyard task as a line: what it is, what it is for, and its time left as the Production Recap times it, which for a task that repeats (a count of ships above 1) covers every ship it still builds. `hullsText` is "1 of n" for such a task: the ship in hand of the n the task still builds, the stored count being the ships left with the current one counted.
    taskLineOf(task, modifiers) {
      const { classById } = this
      const finish = taskFinish(modifiers, task)
      const target = task.refitId && classById[task.refitId] ? ` to ${classById[task.refitId].name}` : ''
      const repeats = isNumber(task.hulls) && task.hulls > 1

      return { id: task.id, label: SHIPYARD_TASK_TYPES[task.taskType] || `Task ${task.taskType}`, subject: `${this.shipClassLabel(task.className, task.classId) || task.name || '—'}${target}`, remaining: task.remaining, hulls: task.hulls, hullsText: repeats ? `1 of ${this.count(task.hulls)} left` : '', hullsNote: repeats ? `The count is the ${this.count(task.hulls)} ships the task still builds, this one included: the save does not store the total the task was given. The [[ui:Time left]] covers them all; [[ui:Left (BP)]] is this ship's.` : '', paused: task.paused === true, rate: valueOrNull(finish.rate), rateResult: finish.rate, days: valueOrNull(finish.result), result: finish.result, idle: finish.idle }
    },

    // A yard's own activity as { label, detail, paused, approx, days, result, idle }: an upgrade or a retool, timed as the Production Recap times it.
    activityOf(yard, modifiers) {
      const finish = activityFinish(modifiers, yard)
      const parts = []

      if (yard.taskType === RETOOL_ACTIVITY) {
        parts.push(`to ${yard.retoolId && this.classById[yard.retoolId] ? this.classById[yard.retoolId].name : 'no class'}`)
      } else if (yard.taskType === CONTINUAL_ACTIVITY) {
        parts.push(`to ${this.count(yard.capacityTarget)} t`)
      }

      if (isNumber(yard.requiredBP) && yard.requiredBP > 0 && isNumber(yard.completedBP)) {
        parts.push(`${this.count((yard.completedBP / yard.requiredBP) * 100)}% done`)
      }

      return { label: SHIPYARD_UPGRADE_TYPES[yard.taskType] || `Activity ${yard.taskType}`, detail: parts.join(' · '), paused: yard.paused === true, approx: yard.taskType === CONTINUAL_ACTIVITY, days: valueOrNull(finish.result), result: finish.result, idle: finish.idle }
    },

    // What holds a yard's slipways and the yard itself, for the Readiness view: the task lines and the activity of the Yards view, one line each.
    timelineOf(yard) {
      const modifiers = this.modifiersOf[yard.populationId]
      const lines = yard.taskRows.map((task) => this.taskLineOf(task, modifiers)).map((line) => ({ key: line.id, activity: false, text: `${line.label} · ${line.subject}${line.hullsText ? ` (${line.hullsText})` : ''}`, days: line.days, time: this.taskTime(line), result: line.result }))

      if (!yard.taskType) {
        return lines
      }

      const activity = this.activityOf(yard, modifiers)

      return [...lines, { key: 'activity', activity: true, text: [activity.label, activity.detail].filter(Boolean).join(' · '), days: activity.days, time: this.activityTime(activity), result: activity.result }]
    },

    daysText(days, approx = false) {
      return days === null ? '—' : `${approx ? '~' : ''}${this.duration(days)}`
    },

    taskTime(line) {
      return line.paused ? 'Paused' : line.idle ? 'No capacity' : this.daysText(line.days)
    },

    activityTime(activity) {
      return activity.paused ? 'Paused' : activity.idle ? 'No capacity' : this.daysText(activity.days, activity.approx)
    },

    growthTime(step) {
      return step.idle ? 'No capacity' : this.daysText(step.days, step.approx)
    },

    addsText(step) {
      return step.tons === null ? '1 slipway' : isNumber(step.tons) ? `${step.tons > 0 ? '+' : ''}${this.count(step.tons)} t` : '—'
    },

    barWidth(days, longest) {
      return days === null || !(longest > 0) ? 0 : Math.max(2, Math.round((days / longest) * 100))
    },

    selectPair(source, target) {
      this.pickClass('fromId', source.id)
      this.pickClass('toId', target.id)
    },

    // Shows a running refit in the Refits view, whichever view the page was in.
    selectPairById(fromId, toId) {
      this.view = 'refits'
      this.pickClass('fromId', fromId)
      this.pickClass('toId', toId)
    },

    swapPair() {
      const { fromId, toId } = this

      this.pickClass('fromId', toId)
      this.pickClass('toId', fromId)
    },

    figureOf(result) {
      return valueOrNull(result)
    },

    shipCountOf(classId) {
      return this.shipCounts[classId] || 0
    },

    shipsText(classId) {
      const ships = this.shipCountOf(classId)

      return `${this.count(ships)} ${ships === 1 ? 'ship' : 'ships'}`
    },

    percent(result) {
      const value = valueOrNull(result)

      return value === null ? UNKNOWN_TEXT : `${this.count(value, value < 10 ? 1 : 0)}%`
    },

    yardsText(known, unknown) {
      return unknown ? `≥${this.count(known)}` : this.count(known)
    },

    cellTitle(source, cell) {
      const total = valueOrNull(cell.refit.total)
      const { info } = cell
      const takes = `${info.unknownYards ? 'at least ' : ''}${info.refitYards} ${plural(info.refitYards, 'yard takes', 'yards take')} the target class now or when a slipway frees`
      const retools = info.unknownYards ? `at least ${info.retoolYards} would take it after a retool, and ${info.unknownYards} more are not known either way` : `${info.retoolYards} would take it after a retool`

      return `${source.name} to ${cell.target.name}: ${this.count(total, 1)} BP, ${this.percent(cell.shareSource)} of ${source.name}'s cost, ${this.percent(cell.shareTarget)} of ${cell.target.name}'s cost; ${takes}, ${retools}`
    },

    // What an eligibility result reads as: its state's label, icon, colour and rank, the reasons and the notes.
    statusOf(result) {
      return { ...STATE_VIEW[result.state], ...(result.state === 'design' ? { label: `Once ${this.awaited.words}` } : {}), reasons: result.reasons.join('; '), notes: result.notes.join('; ') }
    },

    // A yard's retool to `target` from its eligibility `result`, costed from its own tooled class: { state, label, note, cost, days, costResult, timeResult, gap }.
    retoolOf(yard, result, target, modifiers) {
      const none = (state, label, note = '') => ({ state, label, note, cost: null, days: null, costResult: null, timeResult: null, gap: null })
      const { tooling } = result

      if (result.state === 'unsupported') {
        return none('unsupported', 'Not covered')
      } else if (result.state === 'ineligible') {
        return none('blocked', 'Cannot')
      } else if (result.state === 'unknown') {
        return { ...none('unknown', ''), gap: unavailable({ rule: 'refit.retool', missing: result.missing, units: 'BP' }) }
      } else if (!tooling) {
        return none('none', '')
      } else if (tooling.kind === 'tooled') {
        return none('tooled', 'Tooled for the class')
      } else if (tooling.kind === 'compatible') {
        return none('compatible', 'No retool needed', `Compatible with ${tooling.tooled.name}`)
      } else if (tooling.kind === 'listed') {
        return none('listed', 'No retool needed', 'A light yard lists the class, so it needs no tooling')
      } else if (tooling.kind === 'unassigned') {
        return none('immediate', 'At once', 'The yard has no tooled class')
      }

      const operations = modifiers && isNumber(modifiers.ShipyardOperations) ? modifiers.ShipyardOperations : null
      const priced = retoolCost({ tooling: tooling.tooled, target, refit: tooling.refit, slipways: yard.slipways, operations })

      if (priced.kind === 'immediate') {
        return none('immediate', 'At once', 'The refit from the tooled class costs nothing')
      }

      const timeResult = retoolTime(modifiers, yard, priced.cost)

      return { state: 'priced', label: '', note: `From ${tooling.tooled.name}`, cost: valueOrNull(priced.cost), days: valueOrNull(timeResult), costResult: priced.cost, timeResult, gap: null }
    },

    // A running task as a table row: the stored cost against the rule's, the share done and the time left (null with `statusLabel` while paused or stalled).
    runningRow({ key, kind, name, yardName, sourceId, targetId, sourceName, targetName, stored, completed, check, paused, finish, idle = false }) {
      const days = valueOrNull(finish)
      const known = isNumber(stored) && isNumber(completed)

      return {
        key,
        kind,
        name,
        yardName,
        sourceId,
        targetId,
        sourceName,
        targetName,
        stored: isNumber(stored) ? stored : null,
        expected: check.expected,
        expectedResult: check.priced ? check.priced.cost : check.refit ? check.refit.total : unavailable({ rule: kind === 'Retool' ? 'refit.retool' : 'refit.cost', missing: ['a class that is one of the race\'s classes'], units: 'BP' }),
        matches: check.matches,
        done: known && stored > 0 ? (completed / stored) * 100 : null,
        remaining: known ? stored - completed : null,
        days,
        daysSort: days,
        finish,
        statusLabel: paused === true ? 'Paused' : idle ? 'No capacity' : '',
      }
    },
  },
  asyncComputed: {
    refitData: {
      get: tracked('refitData', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return { classes: [], components: {} }
        }

        return await loadRefitClasses(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: { classes: [], components: {} },
    },
    // What the platform comparison reads beside the classes and the yards: each class's armour and mining modules, whether the race has researched each component of its classes, and each colony's component stock, projects, spaceports and construction workers.
    platformSources: {
      get: tracked('platformSources', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return { extras: {}, colonies: {}, researched: null }
        }

        return await loadPlatformSources(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: { extras: {}, colonies: {}, researched: null },
    },
    // The alternative of a class plan the link names, read against the open save once its campaign and branch are known. Not one of the page's inputs: the yards and the saved classes do not wait for it.
    variantRead: {
      async get() {
        const { linkedPlan: link, database, GameID, RaceID, scope, recordRevision } = this

        if (!link || !database || !GameID || !RaceID || recordRevision < 0) {
          return null
        }

        const stamp = beginRead(this, 'variantRead')
        const answer = (state) => Object.freeze({ link, stamp, state: Object.freeze(state) })
        const unreadable = (reason) => answer({ state: PLAN_LINK.UNREADABLE, text: `The saved class plans cannot be read (${reason}), so the link is not opened.` })

        if (!scope) {
          return this.$store.state.history.failures.some((failure) => failure.GameID === null || failure.GameID === GameID) ? unreadable('the campaign is not known') : null
        }

        try {
          const [records, context] = await Promise.all([import('../utilities/scenario-records'), loadPlanContext(database, { GameID, RaceID })])

          registerClassPlans(records.registerAdapter)

          const state = planLinkState(link, readClassPlans(records.openScenarioRecords(), scope, context))

          return answer(state.applies ? await loadVariant(database, { GameID, RaceID }, state, context, ({ name, id }) => this.shipClassLabel(name, id)) : state)
        } catch (error) {
          return unreadable(failureWords(error))
        }
      },
      default: null,
    },
    // What the save says of the picked class IDs that are not classes of the race, by ID.
    classStandings: {
      async get() {
        const { database, GameID, RaceID, missingIds, ready } = this
        const ids = missingIds.filter((id) => !isVariantId(id))

        if (!ids.length || !database || !ready) {
          return {}
        }

        const standings = await Promise.all(ids.map((id) => loadClassStanding(database, { GameID, RaceID }, id)))

        return Object.fromEntries(standings.map(({ id, text }) => [id, text]))
      },
      default: () => ({}),
    },
    // The race's ships, not destroyed, by class: the own-ship count the other pages use.
    shipCounts: {
      get: tracked('shipCounts', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadShipCounts(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: {},
    },
    yards: {
      get: tracked('yards', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadYards(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    // The ships that carry the ship-based yards, with the colony their fleet is assigned to.
    yardParents: {
      get: tracked('yardParents', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return new Map()
        }

        return await loadYardParents(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: () => new Map(),
    },
    // The Shipyard Operations levels the race holds: the multiplier on the price of every yard upgrade.
    shipyardOperationsHeld: {
      get: tracked('shipyardOperationsHeld', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadShipyardOperations(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    refitTasks: {
      get: tracked('refitTasks', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadRefitTasks(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    retoolTasks: {
      get: tracked('retoolTasks', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadRetoolTasks(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
  },
}
</script>

<style lang="scss">
.shipyards-page {
  .controls {
    gap: 12px;
  }

  .search-field {
    min-width: 180px;
    max-width: 240px;
  }

  .class-picker {
    min-width: 200px;
    max-width: 280px;

    input {
      text-overflow: ellipsis;
    }
  }

  td,
  .v-data-table.refit-components th {
    white-space: normal;
  }

  // A value keeps its mark beside it, and the label takes the wrap.
  .breakdown td.text-right {
    white-space: nowrap;
  }

  .breakdown td {
    font-variant-numeric: tabular-nums;
  }

  .pair-title {
    gap: 4px;
    margin-bottom: 12px;
  }

  .chips {
    gap: 6px;
    margin-top: 4px;
  }

  .matrix-scroll {
    max-height: 70vh;
    overflow: auto;
  }

  .yard-picker {
    min-width: 240px;
    max-width: 360px;
  }

  .target-field {
    min-width: 180px;
    max-width: 220px;
  }

  .yard-detail {
    padding: 8px 16px 14px !important;
  }

  tr.is-picked {
    background: var(--ae-row-selected);
  }

  .growth-table {
    .bar-head,
    .bar-cell {
      min-width: 160px;
      width: 30%;
    }
  }

  .days-bar {
    display: block;
    height: 8px;
    border-radius: 4px;
    background: var(--ae-track-soft);
    overflow: hidden;

    span {
      display: block;
      height: 100%;
      background: var(--ae-primary);
    }
  }

  .refit-matrix {
    border-collapse: separate;
    border-spacing: 0;

    th,
    td {
      border-bottom: 1px solid var(--ae-border);
      border-right: 1px solid var(--ae-border);
    }

    thead th {
      position: sticky;
      top: 0;
      z-index: 2;
      min-width: 112px;
      max-width: 112px;
      padding: 6px 6px;
      background: var(--ae-card);
      text-align: center;
      font-weight: 500;
      font-size: calc(12px * var(--ae-font-scale));
    }

    thead th.corner {
      left: 0;
      z-index: 4;
      min-width: 200px;
      max-width: 220px;
      text-align: left;
    }

    .row-head {
      position: sticky;
      left: 0;
      z-index: 1;
      min-width: 200px;
      max-width: 220px;
      padding: 4px 8px;
      background: var(--ae-card);
      text-align: left;
      font-weight: 500;
      font-size: calc(13px * var(--ae-font-scale));
    }

    .class-name {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .is-selected {
      background: var(--ae-row-selected);
    }

    .matrix-cell {
      min-width: 112px;
      max-width: 112px;
      padding: 0;
      text-align: center;
      font-size: calc(12px * var(--ae-font-scale));
      line-height: 1.3;
    }

    .matrix-cell.is-same {
      background: var(--ae-track-soft);
    }

    .cell-button {
      display: block;
      width: 100%;
      padding: 4px 6px;
      background: transparent;
      border: 0;
      color: inherit;
      font: inherit;
      cursor: pointer;

      &:hover {
        background: var(--ae-hover);
      }

      &:focus-visible {
        outline: 2px solid var(--ae-primary);
        outline-offset: -2px;
      }
    }

    .cell-unpriced {
      cursor: default;
    }

    .cell-time {
      display: block;
      font-weight: 500;
      white-space: nowrap;
    }

    .cell-share,
    .cell-yards {
      display: block;
      color: var(--ae-muted);
      font-size: calc(11px * var(--ae-font-scale));
      white-space: nowrap;
    }
  }
}
</style>
