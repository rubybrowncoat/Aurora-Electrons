<template>
  <div>
    <v-container fluid class="minerals-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready" @retry="retryFailedInputs" />

      <template v-if="ready">
        <div data-guide-host="toolbar">
          <div class="toolbar">
            <div v-guide-anchor="'minerals.toolbar.picks'" class="toolbar-picks">
              <div class="tool tool--mineral">
                <div class="tool__label caption text--secondary">Mineral</div>
                <v-select v-model="focusId" :items="mineralItems" item-text="name" item-value="id" aria-label="Mineral" prepend-inner-icon="mdi-diamond-stone" dense outlined hide-details />
              </div>
              <div v-guide-anchor="'minerals.toolbar.require'" class="tool tool--also">
                <div class="tool__label caption text--secondary">Also require</div>
                <v-select v-model="alsoRequire" :items="alsoItems" item-text="name" item-value="id" aria-label="Also require" :placeholder="focus ? 'No other mineral' : 'Pick a mineral first'" :disabled="!focus" multiple small-chips deletable-chips dense outlined hide-details clearable />
              </div>
              <div class="tool tool--reach">
                <div class="tool__label caption text--secondary">Systems</div>
                <v-select v-model="reach" :items="reachItems" item-text="label" item-value="id" aria-label="Systems" :disabled="!!selection" dense outlined hide-details>
                  <template #item="{ item }">
                    <v-list-item-content>
                      <v-list-item-title>{{ item.label }}</v-list-item-title>
                      <v-list-item-subtitle>{{ item.note }}</v-list-item-subtitle>
                    </v-list-item-content>
                  </template>
                </v-select>
              </div>
              <div v-if="selection" class="tool tool--selection">
                <div class="tool__label caption text--secondary">Picked</div>
                <help-tooltip :text="selection.title" :disabled="!selection.title || selection.title === selection.label">
                  <template #activator="{ on, attrs }"><v-chip label close class="selection-chip" close-label="Show every system again" v-bind="attrs" v-on="on" @click:close="clearSelection">{{ selection.label }}</v-chip></template>
                </help-tooltip>
              </div>
              <div class="tool tool--actions">
                <v-menu offset-y left :close-on-content-click="false" max-width="440">
                  <template #activator="{ on, attrs }">
                    <v-btn outlined aria-label="Deposit options" v-bind="attrs" v-on="on"><v-icon small left>mdi-tune-variant</v-icon>Options<span v-if="activeOptionCount">&nbsp;({{ activeOptionCount }})</span></v-btn>
                  </template>
                  <v-card class="pa-4">
                    <div class="subtitle-2">Bodies</div>
                    <v-radio-group v-model="orbital" dense hide-details class="mt-1">
                      <v-radio v-for="option in orbitalOptions" :key="option.value" :value="option.value" :label="option.text" />
                    </v-radio-group>
                    <div class="caption text--secondary mt-1">{{ orbitalLimitNote }}</div>
                    <div class="subtitle-2 mt-4">Deposits</div>
                    <v-row dense class="mt-1">
                      <v-col cols="6">
                        <v-select v-model="minAccessibility" :items="accessibilitySteps" label="Accessibility from" dense outlined hide-details />
                      </v-col>
                      <v-col cols="6">
                        <v-text-field v-model.number="minAmount" type="number" min="0" label="Tonnes from" dense outlined hide-details clearable />
                      </v-col>
                    </v-row>
                    <v-btn v-if="activeOptionCount" text small class="mt-3" @click="resetOptions">Reset options</v-btn>
                  </v-card>
                </v-menu>
              </div>
            </div>
          </div>
          <section-guide topic="minerals.toolbar" />
        </div>

        <stat-tiles class="mt-1" :tiles="tiles" />

        <v-row>
          <v-col cols="12" xl="7">
            <v-card is="page-section" section="minerals.by-mineral" class="panel" data-summary="Compare minerals by deposits, mining, stock and colony shortages." elevation="1">
              <div class="panel-head">
                <span>By mineral<provenance-mark rule="minerals.colonyStock" /></span>
                <router-link v-if="focus" :to="outlookLink" class="body-2">{{ focus.name }} runway in Mineral Outlook</router-link>
              </div>
              <section-guide topic="minerals.by-mineral" />
              <div v-if="coverage.hidden" class="px-4 pb-2 caption text--secondary">Deposits not learnt for {{ count(coverage.hidden) }} of {{ counted(coverage.total, 'body', 'bodies') }}. Mining and site rankings cover surveyed bodies only.</div>
              <v-simple-table dense class="overview-table">
                <thead>
                  <tr>
                    <th>Mineral</th>
                    <th>In the ground</th>
                    <th class="text-right">Deposits</th>
                    <th>Best untapped<provenance-mark rule="minerals.siteOrder" /></th>
                    <th class="text-right">In stock<provenance-mark rule="minerals.colonyStock" /></th>
                    <th class="text-right">Free to move<provenance-mark rule="minerals.colonyStock" /></th>
                    <th>Colonies<provenance-mark rule="minerals.stockState" /></th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in overviewRows" :key="row.id" :class="{ 'is-selected-row': row.id === focusId }" class="overview-row" tabindex="0" @click="setFocus(row.id === focusId ? 0 : row.id)" @keydown.enter="setFocus(row.id === focusId ? 0 : row.id)">
                    <td class="font-weight-medium">{{ row.name }}</td>
                    <td>
                      <div class="band-cell">
                        <provenance-mark v-if="isUnlearnt(row.ground)" :result="row.ground" class="unlearnt" label data-unlearnt />
                        <span v-else-if="!isAvailable(row.ground)">—<provenance-mark :result="row.ground" /></span>
                        <help-tooltip v-else :text="bandTitle(row)" dedicated>
                          <template #activator="{ on, attrs }">
                            <div class="band-meter" v-bind="attrs" v-on="on">
                              <div v-for="band in bands" :key="band.id" class="band-meter__part" :style="{ width: `${row.amount ? (row.bands[band.id] / row.amount) * 100 : 0}%`, background: bandColors[band.id] }" />
                            </div>
                          </template>
                        </help-tooltip>
                        <help-tooltip v-if="isAvailable(row.ground)" :text="`${coverage.hidden ? 'At least ' : ''}${count(row.amount)} t`" dedicated>
                          <template #activator="{ on, attrs }"><span class="text-no-wrap" :class="{ 'text--secondary': !row.amount }" v-bind="attrs" v-on="on">{{ coverage.hidden ? 'at least ' : '' }}{{ compact(row.amount) }}</span></template>
                        </help-tooltip>
                      </div>
                    </td>
                    <td class="text-right">
                      <provenance-mark v-if="isUnlearnt(row.ground)" :result="row.ground" class="unlearnt" label data-unlearnt />
                      <div v-else>{{ coverage.hidden ? 'at least ' : '' }}{{ count(row.deposits) }}</div>
                      <div v-if="!isUnlearnt(row.ground)" class="caption text--secondary text-no-wrap">{{ row.worked === null ? 'Mining not known' : row.worked ? `${count(row.worked)} mined` : 'none mined' }}</div>
                    </td>
                    <td>
                      <provenance-mark v-if="isUnlearnt(row.ground)" :result="row.ground" class="unlearnt" label data-unlearnt />
                      <template v-else-if="row.best">
                        <div class="text-no-wrap">{{ row.best.name }}<provenance-mark :result="row.bestResult" /></div>
                        <div class="caption text--secondary text-no-wrap">{{ compact(row.best.deposit.Amount) }} at {{ row.best.deposit.Accessibility }} · <span v-if="row.best.distance">{{ distanceText(row.best.distance) }}</span><span v-else-if="isUnlearnt(row.best.distanceResult)" class="unlearnt" data-unlearnt>Route not learnt</span><span v-else>Route —</span><provenance-mark v-if="!row.best.distance" :result="row.best.distanceResult" /></div>
                      </template>
                      <template v-else>
                        <span class="text--secondary">—</span><provenance-mark v-if="row.bestResult" :result="row.bestResult" />
                      </template>
                    </td>
                    <td class="text-right text-no-wrap" :class="{ 'text--secondary': !row.stock }"><help-tooltip :text="exactTons(row.stockResult)" :disabled="!isAvailable(row.stockResult)" dedicated><template #activator="{ on, attrs }"><span v-bind="attrs" v-on="on">{{ tons(row.stock) }}</span></template></help-tooltip><provenance-mark v-if="unsure(row.stockResult)" :result="row.stockResult" /></td>
                    <td class="text-right text-no-wrap" :class="{ 'text--secondary': !row.free }"><help-tooltip :text="exactTons(row.freeResult)" :disabled="!isAvailable(row.freeResult)" dedicated><template #activator="{ on, attrs }"><span v-bind="attrs" v-on="on">{{ tons(row.free) }}</span></template></help-tooltip><provenance-mark v-if="unsure(row.freeResult)" :result="row.freeResult" /></td>
                    <td class="text-no-wrap">
                      <span v-if="row.short" class="error--text">{{ row.short }} short</span>
                      <span v-if="row.short && row.below" class="text--secondary"> · </span>
                      <span v-if="row.below" class="warning--text">{{ row.below }} below reserve</span>
                      <span v-if="(row.short || row.below) && row.unknown" class="text--secondary"> · </span>
                      <span v-if="row.unknown" class="text--secondary">{{ row.unknown }} unknown</span><provenance-mark v-if="row.unknown" :result="row.unknownResult" />
                      <span v-if="!row.short && !row.below && !row.unknown" class="text--secondary">—</span>
                    </td>
                  </tr>
                </tbody>
              </v-simple-table>
            </v-card>
          </v-col>
          <v-col cols="12" xl="5">
            <v-card is="page-section" section="minerals.deposits-by-system" class="panel" data-summary="Explore the known-system map, with systems sized by their deposits of the selected mineral." elevation="1">
              <div class="panel-head">
                <span>Deposits by system</span>
                <span class="legend">
                  <span v-for="band in bands" :key="band.id" class="legend-item"><span class="dot" :style="{ background: bandColors[band.id] }" />{{ band.label }}</span>
                  <span class="legend-item"><span class="dot" :style="{ background: mutedColor }" />None surveyed or out of reach</span>
                  <span class="legend-item"><span class="dot dot-ring" :style="{ borderColor: theme.ink }" />Colonies</span>
                </span>
              </div>
              <section-guide topic="minerals.map" />
              <div class="panel-body">
                <system-map :systems="mapNodes" :links="mapLinks" :selected="mapSelected" :height="mapHeight" :aria-label="`Known systems sized by the ${focusName} in their deposits`" @select="selectSystem" />
                <div class="caption text--secondary" data-guide-notice>Positions as on the game's galactic map. Size shows the tonnes of {{ focusName }} in the deposits that pass the options and the deposit view; colour, the best accessibility among them. Click a system to list only its deposits and colonies, and again to show them all.</div>
              </div>
            </v-card>
          </v-col>
        </v-row>

        <v-card is="page-section" section="minerals.bodies" class="panel" data-summary="Compare surveyed bodies by mineral deposits, accessibility and mining potential." elevation="1">
          <div class="panel-head">
            <span>{{ depositTitle }}<provenance-mark rule="minerals.potential" /><span v-if="coverage.hidden" class="ml-2 caption text--secondary">Deposits not learnt for {{ count(coverage.hidden) }} of {{ counted(coverage.total, 'body', 'bodies') }}</span></span>
            <span v-guide-anchor="'minerals.deposits.filters'" class="head-tools">
              <v-btn-toggle v-model="depositView" mandatory dense>
                <v-btn v-for="view in depositViews" :key="view.id" :value="view.id" small>{{ view.label }}&nbsp;<span class="text--secondary">{{ count(viewCounts[view.id]) }}</span></v-btn>
              </v-btn-toggle>
              <v-text-field v-model="search" label="Search" placeholder="Body or system" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable class="search-field" />
            </span>
          </div>
          <section-guide topic="minerals.deposits" />
          <div v-if="selectedRows.length" class="selection-bar">
            <span class="body-2">{{ counted(selectedRows.length, 'body', 'bodies') }} picked</span>
            <v-btn small outlined :to="plannerLink(selectedRows)">Open in Colonization Planner</v-btn>
            <v-btn small text @click="selectedRows = []">Clear</v-btn>
          </div>
          <div v-if="unreadableCount" class="selection-bar caption warning--text">{{ counted(unreadableCount, 'deposit', 'deposits') }} in view {{ unreadableCount === 1 ? 'has' : 'have' }} no recorded amount or accessibility and {{ unreadableCount === 1 ? 'is' : 'are' }} left out of the figures and tables.<provenance-mark :result="unreadableResult" /></div>
          <v-data-table v-model="selectedRows" v-keyboard-rows v-guide-anchor="'minerals.deposits.table'" :headers="depositHeaders" :items="depositRows" :custom-sort="sortNullLast" item-key="SystemBodyID" show-select show-expand single-expand :expanded.sync="depositExpanded" :sort-by.sync="depositTable.sortBy" :sort-desc.sync="depositTable.sortDesc" :items-per-page.sync="depositTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" :no-data-text="bodies.length ? 'No deposits match the systems, options and search.' : 'No surveyed body has deposits yet.'" @click:row="expandRow">
            <template #[`item.nameSort`]="{ item }">
              <div class="py-2 d-flex align-center">
                <div>
                  <div class="font-weight-medium text-no-wrap">{{ item.name }}</div>
                  <div class="caption text--secondary text-no-wrap">{{ item.place }}</div>
                </div>
                <page-link class="ml-2" :to="plannerLink([item])" :name="item.name" />
              </div>
            </template>
            <template #[`item.amount`]="{ item }">
              <help-tooltip v-if="focus" :text="`${count(item.amount)} t`" dedicated>
                <template #activator="{ on, attrs }"><div class="text-no-wrap" v-bind="attrs" v-on="on">{{ compact(item.amount) }}</div></template>
              </help-tooltip>
              <provenance-mark v-else-if="item.amountResult" :result="item.amountResult" class="unlearnt" label data-unlearnt />
              <div v-else-if="item.body.bare" class="py-2 text--secondary">No mineral deposit recorded</div>
              <div v-else class="py-2">
                <div class="mineral-strip">
                  <help-tooltip v-for="cell in item.cells" :key="cell.id" :text="cell.title" dedicated>
                    <template #activator="{ on, attrs }"><span class="mineral-strip__cell" :class="{ 'mineral-strip__cell--empty': !cell.deposit, 'mineral-strip__cell--out': cell.deposit && !cell.passes }" :style="cell.deposit && cell.passes ? { background: withAlpha(bandColors[cell.band], 0.3), borderBottomColor: bandColors[cell.band] } : {}" v-bind="attrs" v-on="on">{{ cell.short }}</span></template>
                  </help-tooltip>
                </div>
                <help-tooltip :text="`${count(item.amount)} t`" dedicated>
                  <template #activator="{ on, attrs }"><div class="caption text--secondary text-no-wrap" v-bind="attrs" v-on="on">{{ compact(item.amount) }} in {{ counted(item.minerals, 'mineral', 'minerals') }}</div></template>
                </help-tooltip>
                <div v-if="item.unreadable" class="caption warning--text text-no-wrap">+ {{ counted(item.unreadable, 'deposit', 'deposits') }} not recorded</div>
              </div>
            </template>
            <template v-for="column in requiredColumns" #[`item.${column.value}`]="{ item }">
              <div :key="column.value" class="py-2 text-right">
                <help-tooltip :text="`${count(item.requiredById[column.id].Amount)} t`" dedicated>
                  <template #activator="{ on, attrs }"><div class="text-no-wrap" v-bind="attrs" v-on="on">{{ compact(item.requiredById[column.id].Amount) }}</div></template>
                </help-tooltip>
                <div class="caption text--secondary text-no-wrap">at {{ item.requiredById[column.id].Accessibility }}</div>
              </div>
            </template>
            <template #[`item.accessibility`]="{ item }">
              <div class="py-2">
                <div class="band-cell">
                  <div class="meter"><div class="meter-fill" :style="{ width: `${item.accessibility * 100}%`, background: bandColors[item.band] }" /></div>
                  <span>{{ item.accessibility }}</span>
                </div>
                <div class="caption text--secondary text-no-wrap">{{ depletionText(item.deposit) }}</div>
              </div>
            </template>
            <template #[`item.perMine`]="{ item }">
              <provenance-mark v-if="isUnlearnt(item.perMineResult)" :result="item.perMineResult" class="unlearnt" label data-unlearnt />
              <template v-else><span class="text-no-wrap">{{ perYear(item.perMineResult) }}</span><provenance-mark v-if="unsure(item.perMineResult)" :result="item.perMineResult" /></template>
            </template>
            <template #[`item.potential`]="{ item }">
              <span v-if="item.potential === null" class="text--secondary">—</span>
              <provenance-mark v-else-if="isUnlearnt(item.potentialResult)" :result="item.potentialResult" class="unlearnt" label data-unlearnt />
              <help-tooltip v-else :text="item.potentialTitle" dedicated>
                <template #activator="{ on, attrs }"><span :class="{ 'success--text font-weight-medium': item.potential >= 7.5, 'text--secondary': item.potential <= 3 }" v-bind="attrs" v-on="on">{{ roundToDecimal(item.potential, 1) }}</span></template>
              </help-tooltip><provenance-mark v-if="!isUnlearnt(item.potentialResult)" :result="item.potentialResult" />
            </template>
            <template #[`header.potential`]="{ header }">
              <span>{{ header.text }}<help-marker subject="Potential" :prose="potentialHint" /><provenance-mark rule="minerals.potential" /></span>
            </template>
            <template #[`header.perMine`]="{ header }"><span>{{ header.text }}<provenance-mark rule="minerals.perMine" /></span></template>
            <template #[`header.accessibility`]="{ header }"><span>{{ header.text }}<provenance-mark rule="minerals.depletion" /></span></template>
            <template #[`header.mining`]="{ header }"><span>{{ header.text }}<provenance-mark rule="minerals.orbitalReach" /><provenance-mark rule="minerals.cmcCandidate" /></span></template>
            <template #[`header.distanceSort`]="{ header }"><span>{{ header.text }}<provenance-mark rule="minerals.distance" /></span></template>
            <template #[`item.mining`]="{ item }">
              <div class="chip-cell">
                <help-tooltip v-if="item.body.orbitalEligible" :text="`${count(item.body.Diameter)} km diameter: orbital miners can work bodies of up to ${count(raceRules.MaximumOrbitalMiningDiameter)} km.`" dedicated>
                  <template #activator="{ on, attrs }"><v-chip x-small label outlined v-bind="attrs" v-on="on">Orbital</v-chip></template>
                </help-tooltip>
                <help-tooltip v-else-if="item.body.orbitalEligible === null" prose="The body's diameter or the race's orbital mining limit is missing, so it is not known whether orbital miners can work the body." dedicated>
                  <template #activator="{ on, attrs }"><v-chip x-small label outlined v-bind="attrs" v-on="on">Orbital —</v-chip></template>
                </help-tooltip>
                <help-tooltip v-if="item.body.complexes" :text="cmcText(item.body)" dedicated>
                  <template #activator="{ on, attrs }"><v-chip x-small label :color="appearance.plan.cmc" dark v-bind="attrs" v-on="on"><v-icon x-small left>mdi-pickaxe</v-icon>CMC ×{{ item.body.complexes }}</v-chip></template>
                </help-tooltip>
                <help-tooltip v-else-if="raceRules.AllowCMC && item.body.cmcCandidate" :prose="cmcCandidateProse(item.body.cmcCandidate)" dedicated>
                  <template #activator="{ on, attrs }"><v-chip x-small label outlined v-bind="attrs" v-on="on">CMC</v-chip></template>
                </help-tooltip>
                <help-tooltip v-if="item.body.GroundMineralSurvey" :prose="groundSurveyProse(groundSurvey[item.body.GroundMineralSurvey])">
                  <template #activator="{ on, attrs }"><v-chip x-small label outlined to="/survey-progress" :aria-label="`Ground: ${groundSurvey[item.body.GroundMineralSurvey]} — open Survey Progress`" v-bind="attrs" v-on="on">Ground: {{ groundSurvey[item.body.GroundMineralSurvey] }}</v-chip></template>
                </help-tooltip>
              </div>
            </template>
            <template #[`item.workedSort`]="{ item }">
              <div class="py-2 worker-cell">
                <div v-for="worker in item.body.workers" :key="worker.key" class="wrap-cell">
                  <span :class="{ 'warning--text': worker.alien }">{{ worker.text }}</span>
                  <span class="caption text--secondary"> · {{ worker.note }}</span>
                </div>
                <span v-if="!item.body.workers.length" class="text--secondary">—</span>
              </div>
            </template>
            <template #[`item.distanceSort`]="{ item }">
              <div v-if="item.body.distance" class="py-2 ml-auto distance-cell">
                <div class="text-no-wrap">{{ distanceText(item.body.distance) }}<provenance-mark :result="item.body.distanceResult" /></div>
                <div class="caption text--secondary text-truncate">from {{ item.body.distance.from.PopName }}</div>
              </div>
              <span v-else-if="isUnlearnt(item.body.distanceResult)" class="unlearnt" data-unlearnt>Not learnt<provenance-mark :result="item.body.distanceResult" /></span>
              <span v-else class="text--secondary text-no-wrap">—<provenance-mark :result="item.body.distanceResult" /></span>
            </template>
            <template #expanded-item="{ headers, item }">
              <td :colspan="headers.length" class="expand-cell">
                <v-simple-table dense class="detail-table">
                  <thead>
                    <tr>
                      <th>Mineral</th>
                      <th class="text-right">In the ground</th>
                      <th>Accessibility</th>
                      <th class="text-right">Per mine</th>
                      <th class="text-right">Potential</th>
                      <th>Depletion</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-if="item.body.bare"><td colspan="6"><provenance-mark v-if="item.amountResult" :result="item.amountResult" class="unlearnt" label data-unlearnt /><template v-else>No mineral deposit recorded</template></td></tr>
                    <tr v-for="deposit in item.body.depositList" :key="deposit.MaterialID" :class="{ 'text--disabled': !passesDeposit(deposit) }">
                      <td class="font-weight-medium">{{ mineralName(deposit.MaterialID) }}</td>
                      <td class="text-right"><help-tooltip :text="tonsTitle(deposit.Amount)" :disabled="!Number.isFinite(deposit.Amount)" dedicated><template #activator="{ on, attrs }"><span v-bind="attrs" v-on="on">{{ tons(deposit.Amount) }}</span></template></help-tooltip></td>
                      <td>{{ plain(deposit.Accessibility) }}<span v-if="deposit.OriginalAcc && deposit.OriginalAcc !== deposit.Accessibility" class="caption text--secondary"> (was {{ deposit.OriginalAcc }})</span></td>
                      <td class="text-right">{{ perYear(perMineOf(deposit)) }}<provenance-mark :result="perMineOf(deposit)" /></td>
                      <td class="text-right">{{ potentialText(potentialOf(deposit)) }}<provenance-mark :result="potentialOf(deposit)" /></td>
                      <td>{{ depletionText(deposit, true) }}</td>
                    </tr>
                  </tbody>
                </v-simple-table>
                <div class="detail-links body-2">
                  <router-link :to="plannerLink([item])">Open in Colonization Planner</router-link>
                </div>
              </td>
            </template>
          </v-data-table>
        </v-card>

        <v-card is="page-section" section="minerals.civilian-candidates" class="panel" data-summary="Compare surveyed bodies that could host civilian mining complexes by deposit reserves and accessibility." elevation="1">
          <div class="panel-head">
            <span>Civilian mining candidates<provenance-mark rule="minerals.cmcCandidate" /></span>
            <span class="head-tools body-2">
              <span class="text--secondary">{{ candidateSummary }}</span>
              <v-btn-toggle v-model="cmcRanking" mandatory dense>
                <v-btn v-for="option in rankings" :key="option.id" :value="option.id" small>{{ option.label }}</v-btn>
              </v-btn-toggle>
            </span>
          </div>
          <section-guide topic="minerals.candidates" />
          <div v-guide-anchor="'minerals.candidates.controls'" class="candidate-tools">
            <v-text-field v-for="field in settingFields" :key="field.key" v-model="cmcPreference[field.key]" :label="field.label" :hint="field.hint" :error-messages="settingError(field)" :maxlength="settingMaxText" persistent-hint dense outlined class="candidate-field" />
            <v-btn text small class="candidate-reset" @click="resetPreference">Reset to defaults</v-btn>
          </div>
          <div v-if="candidates.fellBack" class="selection-bar caption warning--text"><ui-prose text="The [[ui:Longevity preference]] ranking is not available, so the rows keep the [[ui:Headline]] order:" /> {{ candidates.blocking.join('; ') }}.<provenance-mark rule="cmcCandidate.score" /></div>
          <div v-for="note in candidates.notes" :key="note" class="selection-bar caption warning--text">{{ note }}.<provenance-mark rule="cmcCandidate.input" /></div>
          <ul class="candidate-assumptions caption text--secondary">
            <li v-for="line in candidates.lines" :key="line.key"><span>{{ line.label }}: </span><strong>{{ line.value === null ? (line.note ? '' : '—') : `${count(line.value, 2)}${line.unit}` }}</strong><span v-if="line.note"><span v-if="line.value !== null"> · </span>{{ line.note }}</span><provenance-mark :result="line.result" /></li>
          </ul>
          <v-data-table v-keyboard-rows v-guide-anchor="'minerals.candidates.table'" :headers="candidateHeaders" :items="candidates.rows" item-key="key" show-expand single-expand :expanded.sync="candidateExpanded" disable-sort disable-pagination hide-default-footer :no-data-text="candidateEmptyText" @click:row="expandRow">
            <template v-for="(rule, column) in candidateRules" #[`header.${column}`]="{ header }">
              <span :key="column">{{ header.text }}<provenance-mark :rule="rule" /></span>
            </template>
            <template #[`item.rank`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium text-no-wrap">{{ rankText(item.rank) }}<provenance-mark :result="item.rankResult" /></div>
                <div class="caption text--secondary text-no-wrap">Headline {{ rankText(item.headlineRank) }}<provenance-mark :result="item.potentialResult" /></div>
                <div class="caption text--secondary text-no-wrap">Longevity {{ rankText(item.longevityRank) }}<provenance-mark :result="item.score" /></div>
              </div>
            </template>
            <template #[`item.name`]="{ item }">
              <div class="py-2 d-flex align-center">
                <div>
                  <div class="font-weight-medium text-no-wrap">{{ item.name }}</div>
                  <div class="caption text--secondary text-no-wrap">{{ item.place }}</div>
                  <div v-if="item.status === 'possible'" class="caption warning--text text-no-wrap">Possible: {{ item.possibleBecause.join(' and ') }}</div>
                </div>
                <page-link class="ml-2" :to="plannerLink([item])" :name="item.name" />
              </div>
            </template>
            <template #[`item.potential`]="{ item }">
              <span v-if="item.potential === null" class="text--secondary">—</span>
              <span v-else>{{ roundToDecimal(item.potential, 1) }}</span><provenance-mark :result="item.potentialResult" />
            </template>
            <template #[`item.reserve`]="{ item }">
              <div class="py-2">
                <div class="text-no-wrap"><help-tooltip :text="`${count(item.reserve.value)} t`" :disabled="!isAvailable(item.reserve)" dedicated><template #activator="{ on, attrs }"><span v-bind="attrs" v-on="on">{{ isAvailable(item.reserve) ? compact(item.reserve.value) : '—' }}</span></template></help-tooltip><provenance-mark :result="item.reserve" /></div>
                <div class="caption text--secondary text-no-wrap">{{ item.lines.map((line) => line.mineral).join(' and ') }}</div>
              </div>
            </template>
            <template #[`item.accessibility`]="{ item }">
              <span class="text-no-wrap">{{ isAvailable(item.accessibility) ? count(item.accessibility.value, 2) : '—' }}</span><provenance-mark :result="item.accessibility" />
            </template>
            <template #[`item.lifetime`]="{ item }">
              <div class="py-2">
                <div class="text-no-wrap">{{ yearsText(item.lifetime) }}<provenance-mark :result="item.lifetime" /></div>
                <div v-if="item.lines.length > 1" class="caption text--secondary text-no-wrap">longest of {{ item.lines.length }} deposits</div>
              </div>
            </template>
            <template #[`item.score`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium text-no-wrap">{{ isAvailable(item.score) ? count(item.score.value, 2) : '—' }}<provenance-mark :result="item.score" /></div>
                <div v-for="entry in item.terms" :key="entry.key" class="caption text--secondary text-no-wrap">{{ termText(entry) }}<provenance-mark :result="entry.term" /></div>
              </div>
            </template>
            <template #expanded-item="{ headers, item }">
              <td :colspan="headers.length" class="expand-cell">
                <v-simple-table dense class="detail-table">
                  <thead>
                    <tr>
                      <th>Mineral</th>
                      <th class="text-right">In the ground<provenance-mark rule="cmcCandidate.deposit" /></th>
                      <th>Accessibility<provenance-mark rule="cmcCandidate.deposit" /></th>
                      <th class="text-right">Assumed output</th>
                      <th class="text-right">Lifetime</th>
                      <th>Meets the deposit rule</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="line in item.lines" :key="line.MaterialID">
                      <td class="font-weight-medium">{{ line.mineral }}</td>
                      <td class="text-right"><help-tooltip :text="tonsTitle(line.Amount)" :disabled="!Number.isFinite(line.Amount)" dedicated><template #activator="{ on, attrs }"><span v-bind="attrs" v-on="on">{{ tons(line.Amount) }}</span></template></help-tooltip><provenance-mark :result="line.amountResult" /></td>
                      <td>{{ plain(line.Accessibility) }}<provenance-mark :result="line.accessibilityResult" /></td>
                      <td class="text-right">{{ perYear(line.rate) }}<provenance-mark :result="line.rate" /></td>
                      <td class="text-right">{{ yearsText(line.lifetime) }}<provenance-mark :result="line.lifetime" /></td>
                      <td>{{ line.qualifies ? 'Yes' : 'Not known' }}</td>
                    </tr>
                  </tbody>
                </v-simple-table>
              </td>
            </template>
          </v-data-table>
        </v-card>

        <v-card is="page-section" section="minerals.civilian-by-system" class="panel" data-summary="Compare each system's civilian mining potential and the income and expenditure of its complexes." elevation="1">
          <div class="panel-head">
            <span>Civilian mining by system<provenance-mark rule="cmcSummary.system" /></span>
            <span class="head-tools body-2">
              <span class="text--secondary">{{ summaryText }}</span>
            </span>
          </div>
          <section-guide topic="minerals.cmc-systems" />
          <rule-notice v-if="raceRules.AllowCMC === false" text="Civilian mining complexes are switched off for the game: the game founds and expands none, so the figures below show the potential the race's bodies hold, not complexes this game creates." panel data-cmc-off />
          <rule-notice v-else-if="race && raceRules.AllowCMC === null" unknown text="Whether civilian mining complexes are switched on for the game is not stored in the save, so the figures below show the potential the race's bodies hold and no body is ranked as a candidate." panel data-cmc-unknown />
          <v-data-table :headers="summaryHeaders" :items="summary.rows" :custom-sort="sortNullLast" item-key="key" :sort-by.sync="summaryTable.sortBy" :sort-desc.sync="summaryTable.sortDesc" disable-pagination hide-default-footer no-data-text="No known system holds a surveyed body that could host a civilian mining complex of the race.">
            <template v-for="(rule, column) in summaryRules" #[`header.${column}`]="{ header }">
              <span :key="column">{{ header.text }}<provenance-mark :rule="rule" /></span>
            </template>
            <template #[`item.name`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium text-no-wrap">{{ item.name }}</div>
                <div v-if="item.possible" class="caption warning--text text-no-wrap">{{ counted(item.possible, 'body', 'bodies') }} could qualify</div>
              </div>
            </template>
            <template #[`item.controller`]="{ item }">
              <span class="text-no-wrap">{{ item.controller || '—' }}</span>
            </template>
            <template #[`item.population`]="{ item }">
              <div class="py-2 text-no-wrap">
                <div>{{ isAvailable(item.populationResult) ? `${count(item.population, 1)} M` : '—' }}<provenance-mark v-if="!isAvailable(item.populationResult)" :result="item.populationResult" /></div>
                <div v-if="item.founds === false" class="caption text--secondary text-no-wrap">10 M or less</div>
              </div>
            </template>
            <template v-for="column in summaryCounts" #[`item.${column}`]="{ item }">
              <span :key="column" class="text-no-wrap">{{ isAvailable(item.countsResult) ? count(item[column]) : '—' }}<provenance-mark v-if="!isAvailable(item.countsResult)" :result="item.countsResult" /></span>
            </template>
            <template v-for="column in summaryWealth" #[`item.${column}`]="{ item }">
              <span :key="column" class="text-no-wrap">{{ isAvailable(item[`${column}Result`]) ? count(item[column]) : '—' }}<provenance-mark v-if="!isAvailable(item[`${column}Result`])" :result="item[`${column}Result`]" /></span>
            </template>
          </v-data-table>
        </v-card>

        <v-card is="page-section" section="minerals.colonies" class="panel" data-summary="Compare each colony's mineral stocks, reserves and requirements." elevation="1">
          <div class="panel-head">
            <span>{{ focus ? `${focus.name} in the colonies` : 'Minerals in the colonies' }}<provenance-mark rule="minerals.colonyStock" /></span>
            <v-text-field v-model="colonySearch" label="Search" placeholder="Colony or system" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable class="search-field" />
          </div>
          <section-guide topic="minerals.colonies" />
          <v-data-table v-keyboard-rows :headers="colonyHeaders" :items="visibleColonyRows" :custom-sort="sortNullLast" item-key="key" show-expand single-expand :expanded.sync="colonyExpanded" :sort-by.sync="colonyTable.sortBy" :sort-desc.sync="colonyTable.sortDesc" :items-per-page.sync="colonyTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" :no-data-text="colonyRows.length ? 'No colony matches the search.' : `No colony in the chosen systems holds, reserves, needs or expects ${focusName}.`" @click:row="expandRow">
            <template #[`item.name`]="{ item }">
              <div class="py-2">
                <div class="font-weight-medium text-no-wrap">{{ item.name }}</div>
                <div class="caption text--secondary text-no-wrap">{{ item.place }}</div>
              </div>
            </template>
            <template v-for="(rule, column) in headerRules" #[`header.${column}`]="{ header }">
              <span :key="column">{{ header.text }}<provenance-mark :rule="rule" /></span>
            </template>
            <template v-for="column in tonnageColumns" #[`item.${column}`]="{ item }">
              <span :key="column" class="text-no-wrap" :class="{ 'text--secondary': !item[column] }"><help-tooltip :text="exactTons(item.results[column])" :disabled="!isAvailable(item.results[column])" dedicated><template #activator="{ on, attrs }"><span v-bind="attrs" v-on="on">{{ tons(item[column]) }}</span></template></help-tooltip><provenance-mark v-if="unsure(item.results[column])" :result="item.results[column]" /></span>
            </template>
            <template #[`item.driverSort`]="{ item }">
              <div v-if="item.colony.MassDrivers" class="py-2 wrap-cell">
                <div>{{ counted(item.colony.MassDrivers, 'driver', 'drivers') }}<span v-if="item.destination"> → {{ item.destination }}</span></div>
                <div class="caption text--secondary">{{ item.colony.MassDriverDest === null ? 'Destination not known' : item.colony.MassDriverDest > 0 && !item.colony.DestinationExists ? 'Destination gone: sends nothing' : item.destination ? driverCapacity(item.driverResult) : 'no destination: sends nothing' }}<provenance-mark v-if="item.destination" :result="item.driverResult" /></div>
              </div>
              <span v-else class="text--secondary">—</span>
            </template>
            <template #[`item.stateOrder`]="{ item }">
              <div class="py-2">
                <div class="text-no-wrap">
                  <v-icon small :color="stockStates[item.state].color" class="mr-1">{{ stockStates[item.state].icon }}</v-icon>{{ stockStates[item.state].label }}<provenance-mark v-if="unsure(item.stateResult)" :result="item.stateResult" />
                </div>
                <help-tooltip v-if="item.stateNote" :text="item.stateTitle" :disabled="!item.stateTitle || item.stateTitle === item.stateNote" dedicated>
                  <template #activator="{ on, attrs }"><div class="caption text--secondary wrap-cell" v-bind="attrs" v-on="on">{{ item.stateNote }}</div></template>
                </help-tooltip>
              </div>
            </template>
            <template #expanded-item="{ headers }">
              <td :colspan="headers.length" class="expand-cell">
                <v-simple-table v-if="colonyDetail" dense class="detail-table">
                  <thead>
                    <tr>
                      <th>Mineral</th>
                      <th class="text-right">Stock</th>
                      <th class="text-right">Reserve</th>
                      <th class="text-right">Free to move</th>
                      <th class="text-right">Queue needs</th>
                      <th class="text-right">In flight</th>
                      <th>State</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="mineral in colonyDetail" :key="mineral.id">
                      <td class="font-weight-medium">{{ mineral.name }}</td>
                      <td v-for="column in tonnageColumns" :key="column" class="text-right" :class="{ 'text--secondary': !mineral[column] }"><help-tooltip :text="exactTons(mineral.results[column])" :disabled="!isAvailable(mineral.results[column])" dedicated><template #activator="{ on, attrs }"><span v-bind="attrs" v-on="on">{{ tons(mineral[column]) }}</span></template></help-tooltip><provenance-mark v-if="unsure(mineral.results[column])" :result="mineral.results[column]" /></td>
                      <td>
                        <div class="text-no-wrap"><v-icon small :color="stockStates[mineral.state || 'unknown'].color" class="mr-1">{{ stockStates[mineral.state || 'unknown'].icon }}</v-icon>{{ stockStates[mineral.state || 'unknown'].label }}<provenance-mark v-if="unsure(mineral.results.state)" :result="mineral.results.state" /></div>
                        <div v-if="mineral.advice" class="caption text--secondary">{{ mineral.advice }}<provenance-mark v-if="mineral.adviceRoute" rule="minerals.distance" /></div>
                      </td>
                    </tr>
                  </tbody>
                </v-simple-table>
              </td>
            </template>
          </v-data-table>
        </v-card>

        <v-card is="page-section" section="minerals.civilian-policy" class="panel" data-summary="Review purchase or tax policy at each colony with producing civilian mining complexes." elevation="1">
          <div class="panel-head">
            <span>Civilian mining policy<provenance-mark rule="cmcPolicy.choice" /></span>
            <span class="head-tools body-2">
              <span v-if="policySummary" class="text--secondary">{{ policySummary }}</span>
              <router-link v-if="policyHasStockpiling" :to="stockpilingLink">Stockpiling check in Warnings</router-link>
            </span>
          </div>
          <section-guide topic="minerals.cmc-policy" />
          <div v-if="policyAudit.idle" class="selection-bar caption text--secondary" data-guide-notice>{{ counted(policyAudit.idle, 'colony', 'colonies') }} with idle complexes omitted (no charge or payout).</div>
          <v-data-table :headers="policyHeaders" :items="policyRows" :custom-sort="sortNullLast" item-key="key" :sort-by.sync="policyTable.sortBy" :sort-desc.sync="policyTable.sortDesc" disable-pagination hide-default-footer no-data-text="No colony of the race has civilian mining complexes that produce.">
            <template v-for="(rule, column) in policyRules" #[`header.${column}`]="{ header }">
              <span :key="column">{{ header.text }}<provenance-mark :rule="rule" /></span>
            </template>
            <template #[`item.name`]="{ item }">
              <div class="py-2 d-flex align-center">
                <div>
                  <div class="font-weight-medium text-no-wrap">{{ item.name }}</div>
                  <div class="caption text--secondary text-no-wrap">{{ item.place }}</div>
                </div>
                <page-link class="ml-2" :to="colonyLink(item)" :name="item.name" />
              </div>
            </template>
            <template #[`item.outputSort`]="{ item }">
              <div class="py-2">
                <div class="text-no-wrap">{{ item.complexes === null ? '—' : counted(item.complexes, 'complex', 'complexes') }}<provenance-mark v-if="item.production.status === 'unavailable'" :result="item.production" /></div>
                <provenance-mark v-if="isUnlearnt(item.output)" :result="item.output" label class="unlearnt" data-unlearnt />
                <div v-else class="caption text--secondary text-no-wrap"><help-tooltip :text="`${count(item.output.value)} t a year`" :disabled="!isAvailable(item.output)" dedicated><template #activator="{ on, attrs }"><span v-bind="attrs" v-on="on">{{ isAvailable(item.output) ? `${compact(item.output.value)} a year` : '—' }}</span></template></help-tooltip><provenance-mark :result="item.output" /></div>
              </div>
            </template>
            <template #[`item.choiceSort`]="{ item }">
              <div class="py-2">
                <div class="text-no-wrap">{{ choiceLabels[item.choice] || '—' }}<provenance-mark v-if="unsure(item.choiceResult)" :result="item.choiceResult" /></div>
                <provenance-mark v-if="isUnlearnt(item.wealth)" :result="item.wealth" label class="unlearnt" data-unlearnt />
                <div v-else class="caption text--secondary text-no-wrap">{{ wealthText(item.wealth) }}<provenance-mark :result="item.wealth" /></div>
              </div>
            </template>
            <template #[`item.targetSort`]="{ item }">
              <help-tooltip :text="item.destinationName ? `From ${item.name} to ${item.destinationName}` : null" :disabled="!item.destinationName" dedicated>
                <template #activator="{ on, attrs }">
                  <div class="py-2 wrap-cell policy-wrap" v-bind="attrs" v-on="on">
                    <div>→ {{ item.destinationName || (item.target === 'none' ? 'no destination' : '—') }}</div>
                    <div class="caption" :class="targetClass(item)">{{ targetText(item) }}<provenance-mark :result="item.targetResult" /></div>
                  </div>
                </template>
              </help-tooltip>
            </template>
            <template #[`item.drivers`]="{ item }">
              <div class="py-2 text-no-wrap">
                <div><v-icon small :color="driverIcon(item.sourceDrivers).color" class="mr-1">{{ driverIcon(item.sourceDrivers).icon }}</v-icon>{{ driverText(item.sourceDrivers, item.row.Drivers, 'Source') }}<provenance-mark :result="item.sourceDrivers" /></div>
                <div v-if="item.receiverDrivers"><v-icon small :color="driverIcon(item.receiverDrivers).color" class="mr-1">{{ driverIcon(item.receiverDrivers).icon }}</v-icon>{{ driverText(item.receiverDrivers, item.row.DestinationDrivers, 'Destination') }}<provenance-mark :result="item.receiverDrivers" /></div>
                <div v-else-if="item.target" class="caption text--secondary"><v-icon small class="mr-1">mdi-minus</v-icon>No destination to receive</div>
                <div v-else class="caption text--secondary"><v-icon small class="mr-1">mdi-help-circle-outline</v-icon>Destination: —<provenance-mark :result="item.targetResult" /></div>
              </div>
            </template>
            <template #[`item.throughput`]="{ item }">
              <div class="py-2 wrap-cell policy-wrap">
                <provenance-mark v-if="isUnlearnt(item.throughput.result)" :result="item.throughput.result" label class="unlearnt" data-unlearnt />
                <div v-else>{{ throughputText(item) }}<provenance-mark v-if="item.throughput.result" :result="item.throughput.result" /></div>
                <div v-if="throughputNote(item)" class="caption text--secondary">{{ throughputNote(item) }}<provenance-mark v-if="item.throughput.state === 'stays' && unsure(item.held)" :result="item.held" /></div>
              </div>
            </template>
            <template #[`item.switchSort`]="{ item }">
              <div v-if="!item.switch" class="text--secondary text-no-wrap">{{ item.choice === 'npr' ? 'No choice for an NPR' : '—' }}<provenance-mark v-if="!item.choice" :result="item.choiceResult" /></div>
              <provenance-mark v-else-if="isUnlearnt(item.switch)" :result="item.switch" label class="unlearnt" data-unlearnt />
              <div v-else-if="!isAvailable(item.switch)" class="text-no-wrap"><span class="text--secondary">—</span><provenance-mark :result="item.switch" /></div>
              <div v-else class="py-2">
                <div class="text-no-wrap">{{ item.choice === 'buy' ? 'Taxed' : 'Bought' }}: {{ signed(item.switch.value.minerals, compact) }} a year<provenance-mark :result="item.switch" /></div>
                <div class="caption text--secondary text-no-wrap">{{ signed(item.switch.value.wealth, (value) => count(value)) }} wealth a year</div>
              </div>
            </template>
            <template #[`item.stateOrder`]="{ item }">
              <div class="py-2">
                <provenance-mark v-if="isUnlearnt(item.unknownResult)" :result="item.unknownResult" label class="unlearnt" data-unlearnt />
                <div v-else class="text-no-wrap"><v-icon small :color="policyStates[item.state].color" class="mr-1">{{ policyStates[item.state].icon }}</v-icon>{{ policyStates[item.state].label }}<provenance-mark v-if="item.unknownResult" :result="item.unknownResult" /></div>
                <v-btn v-if="item.acknowledgeable" x-small text class="px-1 acknowledge-button" :aria-label="`${item.acknowledged ? 'Withdraw the acknowledgement of' : 'Acknowledge as intended'} the taxation at ${item.name}`" @click="toggleAcknowledged(item)">{{ item.acknowledged ? 'Withdraw' : 'Acknowledge as intended' }}</v-btn>
              </div>
            </template>
          </v-data-table>
        </v-card>
      </template>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import SystemMap from '../components/exploration/SystemMap.vue'
import { chartTheme, withAlpha } from '../components/charts/theme'
import SectionGuide from '../components/guide/SectionGuide.vue'
import HelpMarker from '../components/help/HelpMarker.vue'
import HelpTooltip from '../components/help/HelpTooltip.vue'
import UiProse from '../components/help/UiProse.vue'
import { expandRow } from '../directives/keyboard-rows'
import LoadState from '../components/page/LoadState.vue'
import PageLink from '../components/page/PageLink.vue'
import ProvenanceMark from '../components/page/ProvenanceMark.vue'
import RuleNotice from '../components/page/RuleNotice.vue'
import StatTiles from '../components/page/StatTiles.vue'
import PageSection from '../components/page/PageSection.vue'
import countFormat from '../mixins/count-format'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import { MINERAL_TOPICS } from '../utilities/guide/minerals'
import loadState from '../mixins/load-state'
import persistedView, { oneOf, tableView } from '../mixins/persisted-view'
import { activeAppearance } from '../utilities/appearance'
import { systemBodyName } from '../utilities/aurora'
import { DEFAULT_SETTINGS, MAX_TEXT, RANKINGS, SETTING_FIELDS, candidateRanking, normaliseSettings } from '../utilities/cmc-candidates'
import { parseLabelRefs } from '../utilities/label-ref'
import { CMC_PURCHASE_COST, CMC_TAX_INCOME, NO_CMC_POLICY, POLICY_STATES, TARGET_STATES, cmcPolicyRows, loadCmcPolicy } from '../utilities/cmc-policy'
import { cmcSummary } from '../utilities/cmc-summary'
import { cmcBodyInReach } from '../utilities/colonization'
import { SUPPLY_BASE_MILLIONS, loadCmcBlocks, loadCmcReach, loadRoutes } from '../utilities/colonization-data'
import { CIVILIAN_MINING, loadGameOption } from '../utilities/game-options'
import { linkTo, queryBodies, queryId, queryIds } from '../utilities/deep-links'
import { PRESSING, STOCK_COLUMNS, STOCK_STATES, colonyMineralResults, loadPacketsInFlight, loadQueueNeeds, stockExporting, worstState } from '../utilities/colony-minerals'
import { KM_PER_AU, buildDistanceMap, jumpLinks, searchRoutes } from '../utilities/jump-graph'
import { tracked } from '../utilities/load-tracking'
import { NOT_LEARNT, roundToDecimal } from '../utilities/math'
import { groundTotal, hiddenDeposits, surveyScope } from '../utilities/deposit-survey'
import { capacitySum, capacityTerms } from '../utilities/mining-data'
import { ACCESSIBILITY_FLOOR, CMC_MINERAL_IDS, MASS_DRIVER_TONS, MINERALS, bestSiteResult, betterSite, bodyPotentialResult, compact, compactYears, depositPotential, depositPotentialResult, depositReadable, massDriverRateResult, miningDistanceResult, pastHalf, perMineResult, qualifiesForCmc, withinOrbitalReach } from '../utilities/minerals'
import { normaliseRequired, passesPair, requiredDeposits, requiredIds } from '../utilities/mineral-require'
import { describeResultRuns, isAvailable, isUnlearnt, sumResults, unavailable, valueOrNull } from '../utilities/provenance'
import { STATED_FORMULA_VERSION } from '../utilities/capabilities'

const INPUT_LABELS = {
  race: "the race's mining tech",
  systems: 'the known systems',
  routes: 'the jump routes',
  deposits: 'the mineral deposits',
  surveys: 'the geological surveys',
  colonies: "the colonies' stockpiles",
  needs: 'the build queues',
  packets: 'the mass-driver packets',
  miners: 'the orbital miners',
  aliens: 'the alien colonies',
  cmcBlocks: 'the colonies that keep a civilian mining complex off a body',
  cmcReach: 'the stars in reach of a civilian mining complex',
  policy: 'the civilian mining policy',
}

const SHORT_NAMES = { 1: 'Du', 2: 'Ne', 3: 'Co', 4: 'Tr', 5: 'Bo', 6: 'Me', 7: 'Ve', 8: 'So', 9: 'Ur', 10: 'Cr', 11: 'Ga' }

// Accessibility bands, best first; their colours are the appearance's `accessibility` roles of the same id.
const BANDS = [
  { id: 'good', label: '0.7 and up', min: 0.7 },
  { id: 'fair', label: '0.4 to 0.7', min: 0.4 },
  { id: 'poor', label: 'Under 0.4', min: 0 },
]
const bandOf = (accessibility) => BANDS.find((band) => accessibility >= band.min).id

// FCT_SystemBody.GroundMineralSurvey: what a ground survey can still find (0: nothing left).
const GROUND_SURVEY = { 1: 'Minimal', 2: 'Low', 3: 'Good', 4: 'High', 5: 'Excellent' }

const BODY_CLASSES = { 1: 'Planet', 2: 'Moon', 3: 'Asteroid', 5: 'Comet' }

const REACHES = [
  { id: 'all', label: 'All known systems' },
  { id: 'colonies', label: 'Systems with colonies' },
  { id: 'inhabited', label: 'Systems with people' },
  { id: 'unrestricted', label: 'Unrestricted systems' },
]

const DEPOSIT_VIEWS = [
  { id: 'all', label: 'All' },
  { id: 'untapped', label: 'Untapped' },
  { id: 'worked', label: 'Mined' },
]

const ORBITAL_OPTIONS = [
  { value: 'all', text: 'All bodies' },
  { value: 'eligible', text: 'Only bodies orbital miners can work' },
  { value: 'ineligible', text: 'Only bodies too large for orbital miners' },
]

const passesOrbital = (filter, eligible) => (filter === 'eligible') === eligible

const ACCESSIBILITY_STEPS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]

const PAGE_SIZES = [15, 30, -1]

const sum = (items, key) => items.reduce((total, item) => total + (item[key] || 0), 0)
const miningGap = (colony) => colony.Mines === null || colony.Automines === null || colony.Complexes === null
const byPopulation = (rows) => Object.fromEntries(rows.map((row) => [row.PopulationID, row]))

export default {
  name: 'MineralsPage',
  components: { HelpMarker, HelpTooltip, LoadState, PageLink, PageSection, ProvenanceMark, RuleNotice, SectionGuide, StatTiles, SystemMap, UiProse },
  mixins: [
    countFormat,
    deepLink,
    guideTopics,
    loadState(INPUT_LABELS),
    persistedView({
      focusId: { key: 'mineralsFocus', default: 0, scope: 'race', valid: oneOf(MINERALS.map((mineral) => mineral.id)) },
      alsoRequire: { key: 'mineralsAlsoRequire', default: [], scope: 'race', normalise: normaliseRequired },
      reach: { key: 'mineralsReach', default: 'all', scope: 'race', valid: oneOf(REACHES.map((option) => option.id)) },
      depositView: { key: 'mineralsDepositView', default: 'all', scope: 'race', valid: oneOf(DEPOSIT_VIEWS.map((option) => option.id)) },
      orbital: { key: 'mineralsFilterOrbitalEligibility', default: 'all', valid: oneOf(ORBITAL_OPTIONS.map((option) => option.value)) },
      minAccessibility: { key: 'mineralsMinAccessibility', default: 0, scope: 'race' },
      minAmount: { key: 'mineralsMinAmount', default: null, scope: 'race', normalise: (stored) => (Number(stored) > 0 ? Number(stored) : null) },
      search: { key: 'mineralsSearch', default: '', scope: 'race' },
      colonySearch: { key: 'mineralsColonySearch', default: '', scope: 'race' },
      depositTable: tableView('mineralsDepositsTable', { sortBy: ['potential'], sortDesc: [true], itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }),
      colonyTable: tableView('mineralsColoniesTable', { sortBy: ['stateOrder'], sortDesc: [false], itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }),
      policyTable: tableView('mineralsCmcPolicyTable', { sortBy: ['stateOrder'], sortDesc: [false] }),
      summaryTable: tableView('mineralsCmcSummaryTable', { sortBy: ['name'], sortDesc: [false] }),
      cmcAcknowledged: { key: 'mineralsCmcTaxAcknowledged', default: [], scope: 'race', normalise: (stored) => (Array.isArray(stored) ? stored.filter(Number.isInteger) : undefined) },
      cmcRanking: { key: 'mineralsCmcRanking', default: 'headline', scope: 'race', valid: oneOf(RANKINGS.map((option) => option.id)) },
      cmcPreference: { key: 'mineralsCmcPreference', default: { ...DEFAULT_SETTINGS }, scope: 'race', normalise: normaliseSettings },
    }),
  ],
  data() {
    return {
      // A link followed before the campaign settled, still to be applied over the race's restored settings.
      linkPending: false,
      // Systems the map or a click on this page's map picked, or bodies the Colonization Planner sent.
      selectedSystemIds: [],
      selectedBodies: [],
      selectedRows: [],
      guideTopics: MINERAL_TOPICS,
      depositExpanded: [],
      colonyExpanded: [],
      pageSizes: PAGE_SIZES,
      bands: BANDS,
      depositViews: DEPOSIT_VIEWS,
      orbitalOptions: ORBITAL_OPTIONS,
      accessibilitySteps: ACCESSIBILITY_STEPS,
      groundSurvey: GROUND_SURVEY,
      stockStates: STOCK_STATES,
      policyStates: POLICY_STATES,
      rankings: RANKINGS,
      settingFields: SETTING_FIELDS,
      settingMaxText: MAX_TEXT,
      candidateExpanded: [],
      candidateRules: { rank: 'minerals.siteOrder', potential: 'minerals.bodyPotential', reserve: 'cmcCandidate.reserve', accessibility: 'cmcCandidate.accessibility', lifetime: 'cmcCandidate.lifetime', score: 'cmcCandidate.score' },
      summaryRules: { name: 'cmcSummary.system', controller: 'cmcSummary.control', population: 'cmcSummary.population', active: 'cmcSummary.system', available: 'cmcSummary.system', blocked: 'cmcSummary.system', income: 'cmcSummary.wealth', expenditure: 'cmcSummary.wealth' },
      summaryCounts: ['active', 'available', 'blocked'],
      summaryWealth: ['income', 'expenditure'],
      policyRules: { outputSort: 'cmcPolicy.output', choiceSort: 'cmcPolicy.choice', targetSort: 'cmcPolicy.destination', drivers: 'cmcPolicy.drivers', throughput: 'cmcPolicy.throughput', switchSort: 'cmcPolicy.switch' },
      choiceLabels: { buy: 'Bought', tax: 'Taxed', npr: 'Kept (NPR)' },
      tonnageColumns: ['stock', 'reserve', 'free', 'needs', 'inbound'],
      headerRules: { stock: 'minerals.colonyStock', reserve: 'minerals.colonyStock', free: 'minerals.colonyStock', needs: 'minerals.queueNeeds', inbound: 'minerals.inFlight', driverSort: 'minerals.massDriverRate', stateOrder: 'minerals.stockState' },
      mapHeight: 'clamp(320px, calc(100vh - 460px), 560px)',
      ACCESSIBILITY_FLOOR,
      KM_PER_AU,
      MASS_DRIVER_TONS,
      SUPPLY_BASE_MILLIONS,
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

    bandColors() {
      return Object.fromEntries(BANDS.map((band) => [band.id, this.appearance.accessibility[band.id]]))
    },

    mutedColor() {
      return withAlpha(this.theme.inkMuted, 0.35)
    },

    raceRules() {
      return this.race || { MineProduction: null, MaximumOrbitalMiningDiameter: null, AllowCMC: null }
    },

    // The race's orbital mining reach and mine output as the options and the foot of the deposits read them, or what the save lacks.
    orbitalLimitNote() {
      const limit = this.raceRules.MaximumOrbitalMiningDiameter

      return Number.isFinite(limit) ? `Orbital miners work bodies up to ${this.count(limit)} km across.` : "The save records no size limit for the race's orbital miners."
    },

    mineProductionText() {
      const production = this.raceRules.MineProduction

      return Number.isFinite(production) ? `${this.count(production)} t` : 'an amount the save does not record'
    },

    // Deposits in view (of the required minerals, if a focus mineral is picked) with no recorded amount or accessibility: they are left out of every figure and table, and counted here.
    unreadableCount() {
      return this.scopedBodies.reduce((total, body) => total + body.depositList.filter((deposit) => (!this.focus || this.required.includes(deposit.MaterialID)) && !depositReadable(deposit)).length, 0)
    },

    unreadableResult() {
      return unavailable({ rule: 'minerals.potential', missing: ['the amount or accessibility of a deposit'] })
    },

    focus() {
      return MINERALS.find((mineral) => mineral.id === this.focusId) || null
    },

    focusName() {
      return this.focus ? this.focus.name : 'all minerals'
    },

    mineralItems() {
      return [{ id: 0, name: 'All minerals' }, ...MINERALS]
    },

    // The minerals beside the focus that Also require offers: every one but the focus.
    alsoItems() {
      return MINERALS.filter((mineral) => mineral.id !== this.focusId)
    },

    // The minerals a listed body must hold: the focus first, then the ones Also require adds; none without a focus.
    required() {
      return requiredIds(this.focusId, this.alsoRequire)
    },

    // Two or more minerals required: the deposit table lists only bodies holding all of them, with a column for each.
    requireMany() {
      return this.required.length > 1
    },

    requiredColumns() {
      return this.requireMany ? this.required.map((id) => ({ id, value: `mineral${id}`, text: this.mineralName(id) })) : []
    },

    depositPair() {
      return { minAccessibility: this.minAccessibility, minAmount: this.minAmount }
    },

    depositTitle() {
      if (this.requireMany) {
        const names = this.required.map((id) => this.mineralName(id))

        return `Bodies with ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
      }

      return this.focus ? `${this.focus.name} deposits` : 'Bodies with deposits'
    },

    activeOptionCount() {
      return [this.orbital !== 'all', this.minAccessibility > 0, this.minAmount > 0].filter(Boolean).length
    },

    coloniesById() {
      return byPopulation(this.colonies)
    },

    colonySystemIds() {
      return new Set(this.colonies.map((colony) => colony.SystemID))
    },

    inhabitedSystemIds() {
      return new Set(this.colonies.filter((colony) => colony.Population > 0).map((colony) => colony.SystemID))
    },

    unrestrictedSystemIds() {
      return new Set(this.systems.filter((system) => !system.MilitaryRestrictedSystem).map((system) => system.SystemID))
    },

    reachItems() {
      const sizes = { all: this.systems.length, colonies: this.colonySystemIds.size, inhabited: this.inhabitedSystemIds.size, unrestricted: this.unrestrictedSystemIds.size }

      return REACHES.map((reach) => ({ ...reach, note: this.counted(sizes[reach.id], 'system', 'systems') }))
    },

    // The systems in view: those of the picked bodies, the picked systems, else the preset's (null: every system).
    scopeSystemIds() {
      if (this.selectedBodies.length) {
        return new Set(this.bodies.filter((body) => this.selectedBodyIds.has(body.SystemBodyID)).map((body) => body.SystemID))
      } else if (this.selectedSystemIds.length) {
        return new Set(this.selectedSystemIds)
      }

      return { colonies: this.colonySystemIds, inhabited: this.inhabitedSystemIds, unrestricted: this.unrestrictedSystemIds }[this.reach] || null
    },

    selectedBodyIds() {
      return new Set(this.selectedBodies.map((body) => body.SystemBodyID))
    },

    selection() {
      if (this.selectedBodies.length) {
        return { label: this.counted(this.selectedBodies.length, 'body', 'bodies'), title: this.selectedBodies.map((body) => `${body.SystemName} ${systemBodyName(body)}`).join(', ') }
      } else if (this.selectedSystemIds.length) {
        const names = this.selectedSystemIds.map((id) => (this.systems.find((system) => system.SystemID === id) || { Name: `System #${id}` }).Name)

        return { label: names.length > 2 ? this.counted(names.length, 'system', 'systems') : names.join(', '), title: names.join(', ') }
      }

      return null
    },

    // Whether the recorder has ended its pass on the open copy of the save: a campaign it has not settled by then, it does not settle, and a link held for it is released.
    recorderEnded() {
      const { ended } = this.$store.state.history

      return Boolean(ended) && ended.generation === this.$store.state.freshness.generation
    },

    linkQuery() {
      if (this.linkPending) {
        return null
      }

      const { selectedBodies, selectedSystemIds } = this

      return linkTo.minerals({ mineral: this.focusId || null, systems: selectedBodies.length ? null : selectedSystemIds, bodies: selectedBodies }).query
    },

    linkLabel() {
      return [this.focus && this.focus.name, this.selection && this.selection.label].filter(Boolean).join(' · ')
    },

    outlookLink() {
      return linkTo.mineralOutlook(this.focusId)
    },

    distanceTo() {
      return buildDistanceMap(this.routes.jumpPoints, this.routes.colonies)
    },

    selectedSurveys() {
      const ids = this.selectedBodyIds
      const selected = new Map()

      if (ids.size) {
        for (const body of this.surveys) {
          if (ids.has(body.SystemBodyID)) selected.set(body.SystemBodyID, body)
        }
      }
      return selected
    },

    coverage() {
      const selection = this.selectedBodyIds.size > 0
      const scope = selection ? this.selectedSurveys.values() : this.surveys
      const systems = selection ? null : this.scopeSystemIds
      const limit = this.raceRules.MaximumOrbitalMiningDiameter
      let total = 0
      let hidden = 0

      for (const body of scope) {
        if (systems && !systems.has(body.SystemID)) continue
        if (this.orbital !== 'all' && !passesOrbital(this.orbital, withinOrbitalReach(Number.isFinite(body.Radius) ? body.Radius * 2 : null, limit))) continue
        total++
        if (!body.Surveyed) hidden++
      }
      return { total, hidden }
    },

    // Every surveyed body with deposits: its place, its deposits by mineral, who mines it and how far it is.
    bodies() {
      const { raceRules, distanceTo } = this
      const colonies = {}
      const aliens = {}
      const miners = Object.fromEntries(this.miners.map((row) => [row.SystemBodyID, row]))
      const bodies = {}
      const blocked = new Set(this.cmcBlocks.filter((colony) => colony.BlocksCmc).map((colony) => colony.SystemBodyID))

      this.colonies.forEach((colony) => (colonies[colony.SystemBodyID] = colonies[colony.SystemBodyID] || []).push(colony))
      this.aliens.forEach((alien) => (aliens[alien.SystemBodyID] = aliens[alien.SystemBodyID] || []).push(alien))

      this.deposits.forEach((row) => {
        if (!bodies[row.SystemBodyID]) {
          bodies[row.SystemBodyID] = { ...row, deposits: {} }
        }

        bodies[row.SystemBodyID].deposits[row.MaterialID] = {
          MaterialID: row.MaterialID,
          Amount: row.Amount,
          Accessibility: row.Accessibility,
          HalfOriginalAmount: row.HalfOriginalAmount,
          OriginalAcc: row.OriginalAcc,
        }
      })

      // A body picked by a link stays listed when the save records no deposit on it, so its colonies and miners remain reachable.
      this.selectedBodies.forEach((body) => {
        if (!bodies[body.SystemBodyID]) {
          const survey = this.selectedSurveys.get(body.SystemBodyID)
          if (!survey) return
          const [colony] = colonies[body.SystemBodyID] || []

          bodies[body.SystemBodyID] = { ...body, ...survey, Xcor: colony ? colony.Xcor : null, Ycor: colony ? colony.Ycor : null, deposits: {}, bare: true }
        }
      })

      return Object.values(bodies).map((row) => {
        const own = colonies[row.SystemBodyID] || []
        const alien = aliens[row.SystemBodyID] || []
        const fleet = miners[row.SystemBodyID]
        const mining = sum(own, 'Mines') + sum(own, 'Automines') + sum(own, 'Complexes') * 10 + (fleet ? fleet.Modules : 0)
        const incomplete = own.some(miningGap)
        const worked = mining > 0 ? true : incomplete ? null : false
        const name = row.SystemBodyName || `${row.SystemName} ${systemBodyName(row)}`
        const diameter = Number.isFinite(row.Radius) ? row.Radius * 2 : null
        const depositList = MINERALS.map((mineral) => row.deposits[mineral.id]).filter(Boolean)
        const placed = Number.isFinite(row.Xcor) && Number.isFinite(row.Ycor)
        const route = placed ? distanceTo(row) : null
        const distanceResult = miningDistanceResult(route, { origins: this.routes.colonies.length, placed, missing: route ? null : distanceTo.missing(row) })
        const inReach = cmcBodyInReach(row)
        const cmcMinerals = inReach ? CMC_MINERAL_IDS.filter((id) => qualifiesForCmc(row.deposits[id])).map((id) => this.mineralName(id)) : []
        // The colonies that keep a civilian mining complex off the body: the one rule of colonization.js `cmcBlocks`, which the Colonization Planner's site check reads too.
        const cmcBlocked = blocked.has(row.SystemBodyID)

        return {
          ...row,
          name,
          place: [row.SystemBodyName ? row.SystemName : null, BODY_CLASSES[row.BodyClass], diameter ? `${this.count(diameter)} km` : null].filter(Boolean).join(' · '),
          search: `${name} ${row.SystemName}`.toLowerCase(),
          Diameter: diameter,
          orbitalEligible: withinOrbitalReach(diameter, raceRules.MaximumOrbitalMiningDiameter),
          depositList,
          unreadable: depositList.filter((deposit) => !depositReadable(deposit)).length,
          complexes: sum(own, 'Complexes'),
          complexGaps: sum(own, 'ComplexGaps'),
          complexColonies: own.filter((colony) => colony.Complexes > 0),
          cmcCandidate: cmcBlocked ? '' : cmcMinerals.join(' and '),
          cmcInReach: inReach,
          cmcStarInReach: !!this.cmcReach[row.StarID],
          cmcBlocked,
          banned: !!row.Banned,
          workers: [
            ...own.map((colony) => ({ key: `colony-${colony.PopulationID}`, text: colony.PopName, note: this.minesText(colony) })),
            ...(fleet ? [{ key: 'orbital', text: this.counted(fleet.Ships, 'orbital miner', 'orbital miners'), note: this.counted(fleet.Modules, 'module', 'modules') }] : []),
            ...alien.map((population) => ({ key: `alien-${population.PopulationID}`, text: population.PopulationName || 'Alien colony', note: population.AlienRaceName || 'Alien', alien: true })),
          ],
          mining: incomplete ? null : mining,
          worked,
          tapped: alien.length > 0 || worked,
          untapped: !row.bare && worked === false && alien.length === 0,
          distance: valueOrNull(distanceResult),
          distanceResult,
        }
      })
    },

    bodiesPassingOrbital() {
      return this.orbital === 'all' ? this.bodies : this.bodies.filter((body) => passesOrbital(this.orbital, body.orbitalEligible))
    },

    scopedBodies() {
      const { selectedBodyIds, scopeSystemIds } = this
      const byBody = this.selectedBodies.length > 0

      return this.bodiesPassingOrbital.filter((body) => byBody ? selectedBodyIds.has(body.SystemBodyID) : !scopeSystemIds || scopeSystemIds.has(body.SystemID))
    },

    // Per mineral, over the bodies in view and the deposits the options let through.
    mineralStats() {
      const stats = Object.fromEntries(MINERALS.map((mineral) => [mineral.id, { amount: 0, bands: { good: 0, fair: 0, poor: 0 }, deposits: 0, worked: 0, falling: 0, unknownHalf: 0, unreadable: 0, unranked: 0, best: null, bodyIds: new Set(), systemIds: new Set() }]))

      this.scopedBodies.forEach((body) => {
        body.depositList.forEach((deposit) => {
          const stat = stats[deposit.MaterialID]

          if (!depositReadable(deposit)) {
            stat.unreadable += 1
            stat.unranked += body.tapped ? 0 : 1

            return
          }

          if (!this.passesDeposit(deposit)) {
            return
          }

          stat.amount += deposit.Amount
          stat.bands[bandOf(deposit.Accessibility)] += deposit.Amount
          stat.deposits += 1
          stat.bodyIds.add(body.SystemBodyID)
          stat.systemIds.add(body.SystemID)

          if (body.worked) {
            const past = pastHalf(deposit)

            if (stat.worked !== null) stat.worked += 1
            stat.falling += past ? 1 : 0
            stat.unknownHalf += past === null ? 1 : 0
          } else if (body.worked === null) {
            stat.worked = null
            if (!body.tapped) stat.unranked += 1
          } else if (body.untapped) {
            const site = { name: body.name, SystemName: body.SystemName, distance: body.distance, distanceResult: body.distanceResult, deposit, potential: depositPotential(deposit), accessibility: deposit.Accessibility, amount: deposit.Amount }

            if (!stat.best || betterSite(site, stat.best) > 0) {
              stat.best = site
            }
          }
        })
      })

      Object.values(stats).forEach((stat) => {
        stat.ground = groundTotal(stat.amount, stat.unreadable, this.coverage)
        stat.bestResult = bestSiteResult(stat.best, stat.best && depositPotentialResult(stat.best.deposit), stat.unranked)
      })

      return stats
    },

    // Per colony and mineral: stock, reserve, what moves, what the queue needs and what is on its way.
    colonyStocks() {
      const { needs, packets } = this
      return this.colonies.map((colony) => ({ colony, minerals: colonyMineralResults(colony, needs, packets, stockExporting(colony)) }))
    },

    scopedColonyStocks() {
      return this.colonyStocks.filter(({ colony }) => this.inScope(colony))
    },

    overviewRows() {
      const { scopedColonyStocks, mineralStats } = this
      return MINERALS.map((mineral) => {
        const stocks = scopedColonyStocks.map(({ minerals }) => minerals[mineral.id - 1])
        const stock = sumResults({ rule: 'minerals.colonyStock', results: stocks.map((entry) => entry.results.stock) })
        const free = sumResults({ rule: 'minerals.colonyStock', results: stocks.map((entry) => entry.results.free) })
        const unknown = stocks.filter((entry) => entry.state === null)

        return {
          ...mineral,
          ...mineralStats[mineral.id],
          stock: valueOrNull(stock),
          free: valueOrNull(free),
          stockResult: stock,
          freeResult: free,
          short: stocks.filter((entry) => entry.state === 'short').length,
          below: stocks.filter((entry) => entry.state === 'below').length,
          unknown: unknown.length,
          unknownResult: unknown.length ? unknown[0].results.state : null,
        }
      })
    },

    // The best untapped site for the focus mineral, or the body with the best average potential.
    bestSite() {
      if (this.focus) {
        const stat = this.mineralStats[this.focus.id]

        return { site: stat.best, result: stat.bestResult, unranked: stat.unranked }
      }

      const open = this.allMineralRows.filter((row) => !row.body.bare && !row.body.tapped)
      const ranked = open.filter((row) => row.body.untapped && Number.isFinite(row.potential))
      const site = ranked.reduce((best, row) => (!best || betterSite(row, best) > 0 ? row : best), null)
      const unranked = open.length - ranked.length

      return { site, result: bestSiteResult(site, site && site.potentialResult, unranked), unranked }
    },

    tiles() {
      const rows = this.focus ? this.overviewRows.filter((row) => row.id === this.focus.id) : this.overviewRows
      const bodyIds = new Set(rows.flatMap((row) => [...row.bodyIds]))
      const systemIds = new Set(rows.flatMap((row) => [...row.systemIds]))
      const { site, result: bestResult, unranked } = this.bestSite
      const worked = rows.some((row) => row.worked === null) ? null : sum(rows, 'worked')
      const falling = sum(rows, 'falling')
      const unknownHalf = sum(rows, 'unknownHalf')
      const unreadable = sum(rows, 'unreadable')
      const ground = groundTotal(sum(rows, 'amount'), unreadable, this.coverage)
      const { hidden, total } = this.coverage
      const coverageNote = hidden ? `Not learnt for ${this.count(hidden)} of ${this.counted(total, 'body', 'bodies')}` : ''
      const short = this.colonyRows.filter((row) => row.state === 'short').length
      const below = this.colonyRows.filter((row) => row.minerals.some((mineral) => mineral.state === 'below' && (!this.focus || mineral.id === this.focus.id))).length
      const unknownStates = this.colonyRows.filter((row) => row.state === 'unknown').length
      const free = sumResults({ rule: 'minerals.colonyStock', results: this.colonyRows.map((row) => row.results.free) })
      const bestNote = site && [site.name.startsWith(site.SystemName) ? null : site.SystemName, this.focus ? `${compact(site.deposit.Amount)} at ${site.deposit.Accessibility}` : `potential ${roundToDecimal(site.potential, 1)} of 10`, site.distance ? this.distanceText(site.distance) : isUnlearnt(site.distanceResult) ? 'route not learnt' : 'route unavailable', unranked ? `${this.counted(unranked, 'deposit', 'deposits')} not ranked for want of a recorded amount, accessibility or mining` : null].filter(Boolean).join(' · ')
      const bestMissing = bestResult ? 'No untapped deposit in view has a recorded amount, accessibility and mining to rank' : 'Everything in view is mined, or held by aliens'
      const minedNote = [falling ? `${this.count(falling)} past half and losing accessibility` : unknownHalf ? null : 'None past half yet; accessibility holds', unknownHalf ? `${this.counted(unknownHalf, 'deposit', 'deposits')} with no recorded original amount` : null].filter(Boolean).join(' · ')

      return [
        {
          label: `${this.focus ? this.focus.name : 'Minerals'} in the ground`,
          hook: 'in-ground',
          value: isUnlearnt(ground) ? 'Not learnt' : isAvailable(ground) ? `${hidden ? 'At least ' : ''}${compact(ground.value)}` : '—',
          result: hidden || unreadable ? ground : null,
          title: isAvailable(ground) ? `${hidden ? 'At least ' : ''}${this.count(ground.value)} t` : null,
          note: isUnlearnt(ground) ? coverageNote : `${coverageNote ? `${coverageNote}. ` : ''}${this.counted(sum(rows, 'deposits'), 'deposit', 'deposits')} on ${this.counted(bodyIds.size, 'body', 'bodies')} in ${this.counted(systemIds.size, 'system', 'systems')}${unreadable ? ` · ${this.counted(unreadable, 'deposit', 'deposits')} left out for want of an amount or accessibility` : ''}`,
        },
        {
          label: 'Best untapped site',
          hook: 'best-site',
          value: isUnlearnt(ground) ? 'Not learnt' : site ? site.name : '—',
          result: isUnlearnt(ground) ? ground : null,
          titleProse: bestResult ? describeResultRuns(bestResult) : undefined,
          note: isUnlearnt(ground) ? coverageNote : site ? bestNote : bestMissing,
        },
        {
          label: 'Deposits mined',
          hook: 'deposits-mined',
          value: isUnlearnt(ground) ? 'Not learnt' : worked === null ? '—' : `${hidden ? 'At least ' : ''}${this.count(worked)}`,
          result: isUnlearnt(ground) ? ground : null,
          note: [coverageNote, worked === null ? 'Mining is not known at every deposit' : worked ? minedNote : hidden ? null : 'No colony or orbital miner mines here'].filter(Boolean).join(' · '),
        },
        {
          label: 'Free to move',
          hook: 'free-to-move',
          value: isAvailable(free) ? compact(free.value) : '—',
          titleProse: isAvailable(free) ? [{ text: `${this.count(free.value)} t above the colonies' reserves` }] : describeResultRuns(free),
          note: `${this.counted(below, 'colony', 'colonies')} below reserve · ${this.count(short)} short for their queue${unknownStates ? ` · ${this.counted(unknownStates, 'colony', 'colonies')} unknown` : ''}${isAvailable(free) ? '' : ' · a stock or reserve is not recorded'}`,
        },
      ]
    },

    // One row per body for all minerals: each mineral's cell, and the totals over the deposits that pass.
    allMineralRows() {
      const { raceRules } = this
      return this.scopedBodies.map((body) => {
        const passing = body.depositList.filter((deposit) => this.passesDeposit(deposit))

        if (!passing.length && !body.unreadable && !body.bare) {
          return null
        }

        const hidden = body.bare && !body.Surveyed
        const potentialResult = hidden ? hiddenDeposits('minerals.bodyPotential') : bodyPotentialResult(passing, body.unreadable)
        const perMine = hidden && Number.isFinite(raceRules.MineProduction) ? hiddenDeposits('minerals.perMine') : body.unreadable ? unavailable({ rule: 'minerals.perMine', missing: [`The amount or accessibility of ${this.counted(body.unreadable, 'deposit', 'deposits')}`] }) : perMineResult(raceRules.MineProduction, passing)
        const potential = valueOrNull(potentialResult)

        return {
          SystemBodyID: body.SystemBodyID,
          body,
          name: body.name,
          place: body.place,
          SystemName: body.SystemName,
          distance: body.distance,
          nameSort: `${body.SystemName} ${body.name}`,
          amount: hidden ? NOT_LEARNT : sum(passing, 'Amount'),
          amountResult: hidden ? hiddenDeposits('minerals.surveyedAmount') : null,
          accessibility: passing.length ? Math.max(...passing.map((deposit) => deposit.Accessibility)) : null,
          minerals: hidden ? null : passing.length,
          unreadable: body.unreadable,
          perMine: isUnlearnt(perMine) ? NOT_LEARNT : valueOrNull(perMine),
          perMineResult: perMine,
          potential: hidden ? NOT_LEARNT : potential,
          potentialResult,
          potentialTitle: potential === null ? null : `${roundToDecimal(potential, 1)} of 10, the average over the 11 minerals: ${passing.map((deposit) => `${this.mineralName(deposit.MaterialID)} ${roundToDecimal(depositPotential(deposit), 1)}`).join(', ')}${passing.length < MINERALS.length ? `, ${MINERALS.length - passing.length} at 0` : ''}.`,
          cells: body.bare ? [] : MINERALS.map((mineral) => {
            const deposit = body.deposits[mineral.id]
            const passes = !!deposit && this.passesDeposit(deposit)

            return {
              id: mineral.id,
              short: SHORT_NAMES[mineral.id],
              deposit,
              passes,
              band: deposit && depositReadable(deposit) ? bandOf(deposit.Accessibility) : null,
              title: deposit ? (depositReadable(deposit) ? `${mineral.name}: ${this.count(deposit.Amount)} t at accessibility ${deposit.Accessibility}${passes ? '' : ', outside the options'}` : `${mineral.name}: no recorded amount or accessibility, left out`) : `No ${mineral.name}`,
            }
          }),
          workedSort: body.mining,
          distanceSort: body.distance ? body.distance.km : isUnlearnt(body.distanceResult) ? NOT_LEARNT : null,
        }
      }).filter(Boolean)
    },

    focusRows() {
      const focus = this.focus
      const { raceRules } = this

      return this.scopedBodies.map((body) => {
        const deposit = body.deposits[focus.id]

        if (!deposit || !this.passesDeposit(deposit)) {
          return null
        }

        const potentialResult = depositPotentialResult(deposit)
        const perMine = perMineResult(raceRules.MineProduction, [deposit])
        const potential = valueOrNull(potentialResult)

        return {
          SystemBodyID: body.SystemBodyID,
          body,
          deposit,
          name: body.name,
          place: body.place,
          nameSort: `${body.SystemName} ${body.name}`,
          amount: deposit.Amount,
          accessibility: deposit.Accessibility,
          band: bandOf(deposit.Accessibility),
          perMine: valueOrNull(perMine),
          perMineResult: perMine,
          potential,
          potentialResult,
          potentialTitle: `${roundToDecimal(potential, 1)} of 10 for ${this.count(deposit.Amount)} t at accessibility ${deposit.Accessibility}`,
          workedSort: body.mining,
          distanceSort: body.distance ? body.distance.km : isUnlearnt(body.distanceResult) ? NOT_LEARNT : null,
        }
      }).filter(Boolean)
    },

    // With several minerals required: the focus mineral's rows of the bodies whose deposit of every required mineral is there and passes the options, each with those deposits by mineral and their amounts as the sort keys of their columns.
    requiredRows() {
      const { required, depositPair } = this

      return this.focusRows.map((row) => {
        const deposits = requiredDeposits(row.body.deposits, required, depositPair)

        return deposits && { ...row, requiredById: Object.fromEntries(deposits.map((deposit) => [deposit.MaterialID, deposit])), ...Object.fromEntries(deposits.map((deposit) => [`mineral${deposit.MaterialID}`, deposit.Amount])) }
      }).filter(Boolean)
    },

    viewRows() {
      return this.requireMany ? this.requiredRows : this.focus ? this.focusRows : this.allMineralRows
    },

    viewCounts() {
      return {
        all: this.viewRows.length,
        untapped: this.viewRows.filter((row) => row.body.untapped).length,
        worked: this.viewRows.filter((row) => row.body.worked).length,
      }
    },

    depositRows() {
      const search = (this.search || '').toLowerCase()

      return this.viewRows.filter((row) => (this.depositView === 'all' || (this.depositView === 'untapped' ? row.body.untapped : row.body.worked)) && (!search || row.body.search.includes(search)))
    },

    depositHeaders() {
      return [
        { text: 'Body', value: 'nameSort' },
        ...(this.requireMany ? this.requiredColumns.map(({ text, value }) => ({ text, value, align: 'end' })) : this.focus ? [
          { text: 'In the ground', value: 'amount', align: 'end' },
          { text: 'Accessibility', value: 'accessibility' },
        ] : [{ text: 'Deposits', value: 'amount' }]),
        { text: 'Per mine', value: 'perMine', align: 'end' },
        { text: 'Potential', value: 'potential', align: 'end' },
        { text: 'Mining', value: 'mining', sortable: false },
        { text: 'Worked by', value: 'workedSort' },
        { text: 'Distance', value: 'distanceSort', align: 'end' },
        { text: '', value: 'data-table-expand' },
      ]
    },

    potentialHint() {
      const rule = '0 to 10 deposit score (20,000 t at 1.0 scores 5; 100,000 t at 0.7 scores ~8; green from 7.5).'

      return this.focus ? rule : `Average across all 11 minerals (missing minerals count as 0). ${rule}`
    },

    colonyRows() {
      const noteOf = (names) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', '))

      return this.scopedColonyStocks.map(({ colony, minerals }) => {
        const picked = this.focus ? [minerals[this.focus.id - 1]] : minerals
        const total = (rule, key) => sumResults({ rule, results: picked.map((mineral) => mineral.results[key]) })
        const results = { stock: total('minerals.colonyStock', 'stock'), reserve: total('minerals.colonyStock', 'reserve'), free: total('minerals.colonyStock', 'free'), needs: total('minerals.queueNeeds', 'needs'), inbound: total('minerals.inFlight', 'inbound') }

        if (Object.values(results).every((result) => isAvailable(result) && result.value === 0) && !this.selectedBodyIds.has(colony.SystemBodyID)) {
          return null
        }

        const { state, result: stateResult, unknown } = worstState(picked)
        const flaggedNames = !this.focus && PRESSING.includes(state) ? picked.filter((mineral) => mineral.state === state).map((mineral) => mineral.name) : []
        const unknownNames = unknown.map((mineral) => mineral.name)
        const destination = colony.MassDriverDest > 0 ? (this.coloniesById[colony.MassDriverDest] || { PopName: `Colony #${colony.MassDriverDest}` }).PopName : null
        const people = Number.isFinite(colony.Population) ? (colony.Population > 0 ? `${this.count(colony.Population, colony.Population < 10 ? 1 : 0)} M people` : 'no people') : 'population not recorded'

        return {
          key: colony.PopulationID,
          colony,
          minerals,
          name: colony.PopName,
          place: [colony.SystemName, systemBodyName(colony), people].join(' · '),
          search: `${colony.PopName} ${colony.SystemName}`.toLowerCase(),
          stock: valueOrNull(results.stock),
          reserve: valueOrNull(results.reserve),
          free: valueOrNull(results.free),
          needs: valueOrNull(results.needs),
          inbound: valueOrNull(results.inbound),
          results,
          state,
          stateResult,
          stateOrder: state === 'unknown' ? null : STOCK_STATES[state].order,
          stateNote: this.focus ? '' : [noteOf(state === 'unknown' ? unknownNames : flaggedNames), state !== 'unknown' && unknownNames.length ? `${unknownNames.length} unknown` : null].filter(Boolean).join(' · '),
          stateTitle: (state === 'unknown' ? unknownNames : flaggedNames).join(', '),
          destination,
          driverResult: massDriverRateResult(colony.MassDrivers, colony.InstallationGaps, colony.MassDriverTerms),
          driverSort: colony.MassDrivers,
        }
      }).filter(Boolean)
    },

    visibleColonyRows() {
      const search = (this.colonySearch || '').toLowerCase()

      return search ? this.colonyRows.filter((row) => row.search.includes(search)) : this.colonyRows
    },

    colonyHeaders() {
      return [
        { text: 'Colony', value: 'name' },
        { text: 'Stock', value: 'stock', align: 'end' },
        { text: 'Reserve', value: 'reserve', align: 'end' },
        { text: 'Free to move', value: 'free', align: 'end' },
        { text: 'Queue needs', value: 'needs', align: 'end' },
        { text: 'In flight', value: 'inbound', align: 'end' },
        { text: 'Mass driver', value: 'driverSort' },
        { text: 'State', value: 'stateOrder' },
        { text: '', value: 'data-table-expand' },
      ]
    },

    // The expanded colony's minerals, with what to do about the pressing ones: where the nearest stock free to move is, on the charted route from this colony.
    colonyDetail() {
      const expanded = this.colonyExpanded[0] && this.colonyRows.find((row) => row.key === this.colonyExpanded[0].key)

      if (!expanded) {
        return null
      }

      const { colony, minerals } = expanded
      const routes = searchRoutes(this.routes.jumpPoints, [{ SystemID: colony.SystemID, Xcor: colony.Xcor, Ycor: colony.Ycor }], { order: 'km' })
      const others = this.colonyStocks.filter((other) => other.colony.PopulationID !== colony.PopulationID)

      return minerals.filter((mineral) => [mineral.stock, mineral.reserve, mineral.needs, mineral.inbound].some((value) => value === null || value > 0)).map((mineral) => {
        if (mineral.state === 'exported') {
          return { ...mineral, advice: `The mass driver can ship off ${compact(Math.min(mineral.stock, mineral.needs) - mineral.reserve)} the queue needs; a reserve of ${compact(mineral.needs)} keeps it here.` }
        } else if (mineral.state !== 'short' && mineral.state !== 'below') {
          return mineral
        }

        const missing = mineral.state === 'short' ? mineral.needs - mineral.stock : mineral.reserve - mineral.stock
        const candidates = others.map((other) => ({ other, free: other.minerals[mineral.id - 1].free }))
        const unknownFree = candidates.filter(({ free }) => free === null).length
        const source = candidates.filter(({ free }) => free >= 1).map((candidate) => ({ ...candidate, route: routes.toPlace({ SystemID: candidate.other.colony.SystemID, Xcor: candidate.other.colony.Xcor, Ycor: candidate.other.colony.Ycor }) })).filter(({ route }) => route).reduce((best, candidate) => (!best || candidate.route.km < best.route.km ? candidate : best), null)
        const lack = `${compact(missing)} ${mineral.state === 'short' ? 'more for the queue' : 'under the reserve'}`
        const unknownText = unknownFree ? `, and ${this.counted(unknownFree, 'colony', 'colonies')} ${unknownFree === 1 ? 'has' : 'have'} no recorded stock or reserve` : ''

        return {
          ...mineral,
          advice: source ? `${lack}. Nearest free stock: ${source.other.colony.PopName}, ${compact(source.free)}, ${this.distanceText(source.route)}.${unknownText ? ` Not counted: ${this.counted(unknownFree, 'colony', 'colonies')} with no recorded stock or reserve.` : ''}` : `${lack}. No colony on a charted route has any free to move${unknownText}.`,
          adviceRoute: !!source,
        }
      })
    },

    // The civilian mining policy (utilities/cmc-policy.js) of every colony of the race whose complexes produce, in every system whatever the view.
    policyAudit() {
      return cmcPolicyRows(this.policy, { RaceID: this.RaceID, version: STATED_FORMULA_VERSION, acknowledged: this.cmcAcknowledged })
    },

    // The civilian mining candidates, ranked by the headline order or the longevity preference (utilities/cmc-candidates.js), in every system whatever the view.
    candidates() {
      return candidateRanking({ bodies: this.bodies, race: this.race, allowed: this.raceRules.AllowCMC, settings: this.cmcPreference, ranking: this.cmcRanking })
    },

    // The civilian mining summary by system (utilities/cmc-summary.js): the bodies of each system that could host a complex, split by whether a colony keeps one off, with the race's largest colony and the year's wealth.
    summary() {
      return cmcSummary({ bodies: this.bodies, colonies: this.colonies, systems: this.systems, version: STATED_FORMULA_VERSION })
    },

    summaryHeaders() {
      return [
        { text: 'System', value: 'name' },
        { text: 'Controlling race', value: 'controller' },
        { text: 'Largest colony', value: 'population', align: 'end' },
        { text: 'Active', value: 'active', align: 'end' },
        { text: 'Available', value: 'available', align: 'end' },
        { text: 'Blocked', value: 'blocked', align: 'end' },
        { text: 'Income', value: 'income', align: 'end' },
        { text: 'Expenditure', value: 'expenditure', align: 'end' },
      ]
    },

    // How many systems the summary lists, and how many bodies it leaves uncertain.
    summaryText() {
      const { systems, possible } = this.summary

      return `${this.counted(systems, 'system', 'systems')}${possible ? ` · ${this.counted(possible, 'body', 'bodies')} possible` : ''}`
    },

    candidateHeaders() {
      return [
        { text: 'Rank', value: 'rank' },
        { text: 'Body', value: 'name' },
        { text: 'Potential', value: 'potential', align: 'end' },
        { text: 'Reserve', value: 'reserve', align: 'end' },
        { text: 'Accessibility', value: 'accessibility' },
        { text: 'Lifetime', value: 'lifetime', align: 'end' },
        { text: 'Longevity score', value: 'score' },
        { text: '', value: 'data-table-expand' },
      ]
    },

    candidateSummary() {
      const { rows, shown } = this.candidates
      const possible = rows.filter((row) => row.status === 'possible').length
      const known = rows.length - possible

      return `${this.counted(known, 'candidate', 'candidates')}${possible ? `, ${this.counted(possible, 'possible', 'possible')}` : ''} · ordered by ${shown === 'longevity' ? 'the longevity preference' : 'the headline order'}`
    },

    candidateEmptyText() {
      return this.raceRules.AllowCMC ? 'No surveyed body in reach, without a complex, holds more than 10,000 t of Duranium or Gallicite at accessibility 0.7 or better.' : this.raceRules.AllowCMC === false ? 'Civilian mining complexes are switched off for the game.' : 'Whether civilian mining complexes are switched on for the game is not stored in the save.'
    },

    policyRows() {
      const stocks = Object.fromEntries(this.colonyStocks.map((entry) => [entry.colony.PopulationID, entry]))

      return this.policyAudit.rows.map((row) => {
        const colony = this.coloniesById[row.PopulationID]
        const stock = stocks[row.PopulationID]
        const held = stock ? sumResults({ rule: 'minerals.colonyStock', results: stock.minerals.map((mineral) => mineral.results.stock) }) : unavailable({ rule: 'minerals.colonyStock', missing: ["the colony's stockpile"] })
        const unknownResult = row.state === 'unknown' ? [row.production, row.choiceResult, row.targetResult, row.sourceDrivers, row.receiverDrivers, row.throughput.result].find((result) => result && !isAvailable(result)) || null : null

        return {
          ...row,
          key: row.PopulationID,
          name: colony ? colony.PopName : `Colony #${row.PopulationID}`,
          place: colony ? [colony.SystemName, systemBodyName(colony)].filter(Boolean).join(' · ') : '',
          destinationName: this.destinationName(row),
          held,
          unknownResult,
          outputSort: isUnlearnt(row.output) ? NOT_LEARNT : valueOrNull(row.output),
          choiceSort: row.choice,
          targetSort: row.target ? Object.keys(TARGET_STATES).indexOf(row.target) : null,
          switchSort: isAvailable(row.switch) ? row.switch.value.wealth : isUnlearnt(row.switch) ? NOT_LEARNT : null,
          stateOrder: isUnlearnt(unknownResult) ? NOT_LEARNT : POLICY_STATES[row.state].order,
        }
      })
    },

    // How many colonies are in each state, most pressing first.
    policySummary() {
      const hidden = this.policyRows.filter((row) => isUnlearnt(row.production)).length
      return [...Object.entries(POLICY_STATES).map(([state, { label }]) => [this.policyRows.filter((row) => row.state === state && !isUnlearnt(row.production)).length, label]), [hidden, 'Not learnt']].filter(([count]) => count).map(([count, label]) => `${this.count(count)} ${label.toLowerCase()}`).join(' · ')
    },

    policyHasStockpiling() {
      return this.policyRows.some((row) => row.state === 'stockpiling')
    },

    stockpilingLink() {
      return linkTo.warnings({ check: 'stockpiling-civilian-minerals' })
    },

    policyHeaders() {
      return [
        { text: 'Colony', value: 'name' },
        { text: 'Complexes', value: 'outputSort', align: 'end' },
        { text: 'Choice', value: 'choiceSort' },
        { text: 'Export', value: 'targetSort' },
        { text: 'Mass drivers', value: 'drivers', sortable: false },
        { text: 'Throughput', value: 'throughput', sortable: false },
        { text: 'If switched', value: 'switchSort', align: 'end' },
        { text: 'Verdict', value: 'stateOrder' },
      ]
    },

    // The rates sentence of the policy panel's foot: the game's constants where they hold for the save, or why the wealth figures show a dash.
    policyRatesNote() {
      return `Buying a complex's output costs ${this.count(CMC_PURCHASE_COST)} wealth a year and taxing it brings in ${this.count(CMC_TAX_INCOME)}, the game's rates; the save stores neither.`
    },

    mapLinks() {
      return jumpLinks(this.routes.jumpPoints)
    },

    mapSelected() {
      return this.selectedSystemIds.length === 1 ? this.selectedSystemIds[0] : null
    },

    // Per system, the deposits of the focus mineral that pass the options and the deposit view, whether or not the system is in view.
    systemDeposits() {
      const systems = {}

      this.bodiesPassingOrbital.forEach((body) => {
        if (this.selectedBodyIds.size && !this.selectedBodyIds.has(body.SystemBodyID)) return
        if (this.depositView !== 'all' && (this.depositView === 'untapped' ? !body.untapped : !body.worked)) {
          return
        }

        body.depositList.forEach((deposit) => {
          if ((this.focus && deposit.MaterialID !== this.focus.id) || !this.passesDeposit(deposit)) {
            return
          }

          const system = (systems[body.SystemID] = systems[body.SystemID] || { amount: 0, deposits: 0, best: 0 })

          system.amount += deposit.Amount
          system.deposits += 1
          system.best = Math.max(system.best, deposit.Accessibility)
        })
      })

      return systems
    },

    // Out-of-view and empty systems first, so the ones with deposits in view draw on top.
    mapNodes() {
      const systems = this.systemDeposits
      const { scopeSystemIds, colonySystemIds, bandColors, mutedColor, theme, mapSelected, focusName } = this
      const largest = Math.max(1, ...Object.values(systems).map((system) => system.amount))

      return this.systems.map((system) => {
        const deposits = systems[system.SystemID]
        const shown = !!deposits && (!scopeSystemIds || scopeSystemIds.has(system.SystemID))
        const colonised = colonySystemIds.has(system.SystemID)

        return {
          SystemID: system.SystemID,
          Name: system.Name,
          Xcor: system.Xcor,
          Ycor: system.Ycor,
          size: deposits ? 4 + 10 * Math.sqrt(deposits.amount / largest) : 3,
          color: shown ? bandColors[bandOf(deposits.best)] : mutedColor,
          ring: colonised ? theme.ink : null,
          label: colonised || system.SystemID === mapSelected,
          title: deposits ? `${system.Name}: ${compact(deposits.amount)} of ${focusName} surveyed in ${this.counted(deposits.deposits, 'deposit', 'deposits')}, best accessibility ${deposits.best}${shown ? '' : ' (out of view)'}` : `${system.Name}: no surveyed ${focusName} deposits that pass`,
          order: shown ? deposits.amount : -1,
        }
      }).sort((a, b) => a.order - b.order)
    },
  },
  watch: {
    // The focus mineral is required as the focus, never twice.
    focusId(id) {
      if (this.alsoRequire.includes(id)) {
        this.alsoRequire = this.alsoRequire.filter((other) => other !== id)
      }
    },

    // A picked system or set of bodies belongs to one race's map, so another race starts without them.
    RaceID(_value, previous) {
      if (previous) {
        this.linkPending = false
        this.clearSelection()
      }
    },

    // A link followed before the campaign settled holds the route as it is; the race's settings are restored when the campaign settles, and the link is applied over them.
    persistedViewPrefix(prefix, previous) {
      if (prefix && !previous && this.linkPending) {
        this.linkPending = false
        this.reopenLink()
      }
    },

    recorderEnded(ended) {
      if (ended) {
        this.linkPending = false
      }
    },
  },
  methods: {
    expandRow,
    cmcCandidateProse(mineral) {
      return [{ text: `This body could host a civilian mining complex: more than 10,000 t of ${mineral} at accessibility 0.7 or better, within reach of its star. The ` }, ...parseLabelRefs('[[ui:Colonization Planner]] shows the other founding checks.')]
    },

    groundSurveyProse(potential) {
      return [{ text: `A ground survey can still find deposits here (potential ${potential}). The chip opens ` }, ...parseLabelRefs('[[ui:Survey Progress]].')]
    },

    applyLink(query) {
      const mineral = queryId(query.mineral)
      const bodies = queryBodies(query.bodies)

      this.linkPending = !this.$store.getters.racePrefix && !this.recorderEnded && Object.keys(query).length > 0
      this.setUnsaved('focusId', MINERALS.some((item) => item.id === mineral) ? mineral : 0)
      this.selectedBodies = bodies
      this.selectedSystemIds = bodies.length ? [] : queryIds(query.systems)
    },

    roundToDecimal,
    compact,
    withAlpha,
    isAvailable,
    isUnlearnt,

    setFocus(id) {
      this.focusId = id
    },

    resetOptions() {
      this.orbital = 'all'
      this.minAccessibility = 0
      this.minAmount = null
    },

    clearSelection() {
      this.selectedSystemIds = []
      this.selectedBodies = []
    },

    // A click on the map lists only that system; a second click shows the preset again.
    selectSystem(id) {
      this.selectedBodies = []
      this.selectedSystemIds = this.mapSelected === id ? [] : [id]
    },

    inScope(place) {
      if (this.selectedBodies.length) {
        return this.selectedBodyIds.has(place.SystemBodyID)
      }

      return this.systemInScope(place.SystemID)
    },

    systemInScope(systemId) {
      return !this.scopeSystemIds || this.scopeSystemIds.has(systemId)
    },

    passesDeposit(deposit) {
      return passesPair(deposit, this.depositPair)
    },

    mineralName(id) {
      return MINERALS[id - 1].name
    },

    // A tonnage, or a dash when it is not recorded: a real 0 stays 0.
    tons(value) {
      return Number.isFinite(value) ? compact(value) : '—'
    },

    tonsTitle(value) {
      return Number.isFinite(value) ? `${this.count(value)} t` : 'Not recorded'
    },

    plain(value) {
      return Number.isFinite(value) ? value : '—'
    },

    exactTons(result) {
      return isAvailable(result) ? `${this.count(result.value)} t` : null
    },

    driverCapacity(result) {
      return isAvailable(result) ? `up to ${compact(result.value)} a year` : 'capacity not recorded'
    },

    perYear(result) {
      return isAvailable(result) ? `${this.count(result.value)} t/yr` : '—'
    },

    // Whether a figure carries a mark of its own: anything short of confirmed.
    unsure(result) {
      return !!result && result.status !== 'confirmed'
    },

    potentialOf(deposit) {
      return depositPotentialResult(deposit)
    },

    potentialText(result) {
      return isAvailable(result) ? roundToDecimal(result.value, 1) : '—'
    },

    perMineOf(deposit) {
      return perMineResult(this.raceRules.MineProduction, [deposit])
    },

    // Sorts by the first column; a figure that is not known (null) goes last whichever way the column runs, never as 0.
    sortNullLast(items, sortBy, sortDesc) {
      const [by] = sortBy
      const missing = (value) => value === null || value === undefined || Number.isNaN(value)

      if (!by) {
        return items
      }

      const direction = sortDesc[0] ? -1 : 1

      return [...items].sort((a, b) => {
        const x = a[by]
        const y = b[by]

        if (missing(x) || missing(y)) {
          return missing(x) ? (missing(y) ? 0 : 1) : -1
        }

        if (x === NOT_LEARNT || y === NOT_LEARNT) return x === y ? 0 : x === NOT_LEARNT ? 1 : -1

        return (typeof x === 'string' || typeof y === 'string' ? String(x).toLowerCase().localeCompare(String(y).toLowerCase()) : x - y) * direction
      })
    },

    counted(value, one, many) {
      return `${this.count(value)} ${Math.round(value) === 1 ? one : many}`
    },

    distanceText(route) {
      return `${roundToDecimal(route.km / KM_PER_AU, 1)} AU, ${route.jumps ? this.counted(route.jumps, 'jump', 'jumps') : 'same system'}`
    },

    bandTitle(row) {
      return BANDS.map((band) => `${band.label}: ${this.count(row.bands[band.id])} t`).join(', ')
    },

    // Accessibility holds down to half the original amount, then falls with what is left.
    depletionText(deposit, long = false) {
      const past = pastHalf(deposit)

      if (past === null) {
        return long ? 'Depletion not known: no recorded amount or original amount' : 'depletion not known'
      } else if (!(deposit.HalfOriginalAmount > 0)) {
        return ''
      } else if (!past) {
        return long ? `Holds for ${compact(deposit.Amount - deposit.HalfOriginalAmount)} more, then falls toward ${ACCESSIBILITY_FLOOR}` : `holds for ${compact(deposit.Amount - deposit.HalfOriginalAmount)}`
      }

      return long ? `Past half: falls with what is left, to ${ACCESSIBILITY_FLOOR} when empty` : 'past half, falling'
    },

    minesText(colony) {
      const parts = [
        colony.Mines >= 0.5 && this.counted(colony.Mines, 'mine', 'mines'),
        colony.Automines >= 0.5 && this.counted(colony.Automines, 'automine', 'automines'),
        colony.Complexes > 0 && this.counted(colony.Complexes, 'CMC', 'CMCs'),
      ].filter(Boolean)

      return parts.length ? parts.join(', ') : miningGap(colony) ? 'mines not fully recorded' : 'no mines'
    },

    cmcText(body) {
      const names = body.complexColonies.map((colony) => colony.PopName)
      const purchased = body.complexColonies.some((colony) => colony.PurchaseCivilianMinerals)

      return `${names.join(' and ')} ${names.length > 1 ? 'run' : 'runs'} ${this.counted(body.complexes, 'civilian mining complex', 'civilian mining complexes')} here. ${purchased ? 'The race buys their minerals.' : "The race taxes them; their minerals don't reach its stockpile."}`
    },

    plannerLink(rows) {
      return linkTo.planner({ bodies: rows.map((row) => row.body || row) })
    },

    settingError(field) {
      const read = this.candidates.parsed[field.key]

      return read.state === 'ok' ? [] : [read.state === 'blank' ? 'Blank, so not known' : `Rejected: ${read.reason}`]
    },

    resetPreference() {
      this.cmcPreference = { ...DEFAULT_SETTINGS }
    },

    rankText(rank) {
      return rank === null ? '—' : `#${rank}`
    },

    yearsText(result) {
      return isAvailable(result) ? `${compactYears(result.value, this.separator)} yr` : '—'
    },

    // One term of a longevity score: its value, the weight it carries and what it adds to the score.
    termText(entry) {
      if (!isAvailable(entry.term)) {
        return `${entry.label}: —`
      }

      return `${entry.label}: ${this.count(entry.term.value, 2)} × ${entry.weight === null ? '—' : this.count(entry.weight, 2)} → ${entry.contribution === null ? '—' : this.count(entry.contribution, 2)}`
    },

    colonyLink(row) {
      return linkTo.colonyOutlook(row.PopulationID)
    },

    // The name of a policy row's destination: a colony of the race by its name, one of another race unnamed, one that is gone by its id.
    destinationName(row) {
      if (!row.destination) {
        return null
      } else if (row.target === 'foreign') {
        return TARGET_STATES.foreign
      }

      const colony = this.coloniesById[row.destination.PopulationID]

      return colony ? colony.PopName : row.destination.name || `Colony #${row.destination.PopulationID}`
    },

    // What a row's destination does: for a bought output, whether it ships or stays; otherwise what the destination means for the stock above the reserve.
    targetText(row) {
      if (!row.target) {
        return 'Destination not known'
      } else if (row.target === 'valid') {
        return row.choice === 'buy' ? 'Destination valid' : 'Ships the stock above the reserve'
      } else if (row.target === 'none' || row.target === 'gone') {
        const what = row.target === 'none' ? 'No destination' : 'Destination gone'

        return row.choice === 'buy' ? `${what}: the bought output stays here` : what
      }

      return `Invalid: ${TARGET_STATES[row.target]}, never offered by the game`
    },

    targetClass(row) {
      return ['self', 'foreign', 'elsewhere'].includes(row.target) ? 'error--text' : row.choice === 'buy' && (row.target === 'none' || row.target === 'gone') ? 'warning--text' : 'text--secondary'
    },

    // A mass driver verdict as an icon: present, missing or not known.
    driverIcon(result) {
      if (!isAvailable(result)) {
        return { icon: 'mdi-help-circle-outline', color: undefined }
      }

      return result.value ? { icon: 'mdi-check', color: 'success' } : { icon: 'mdi-close', color: 'error' }
    },

    driverText(result, drivers, where) {
      return isAvailable(result) ? `${where}: ${result.value ? this.counted(drivers, 'driver', 'drivers') : 'no driver'}` : `${where}: —`
    },

    // What of a row's output ships, and against what.
    throughputText(row) {
      const { state, result } = row.throughput

      if (state === 'unbought') {
        return row.choice === 'tax' ? 'The taxed output reaches no stockpile' : 'Kept at the source'
      } else if (state === 'stays') {
        return 'Nothing ships'
      } else if (state === 'invalid') {
        return 'No valid destination to ship to'
      } else if (state === 'unknown') {
        return 'Not known'
      }

      return `${compact(result.value.shipped)} a year ${state === 'within' ? 'within' : 'over'} the drivers' ${compact(result.value.capacity)}`
    },

    throughputNote(row) {
      const { state } = row.throughput

      if (state === 'over') {
        return 'The remainder ships in its own packet after local reserves; the drivers\' capacity limits other stock.'
      } else if (state === 'stays') {
        return isAvailable(row.held) ? `${compact(row.held.value)} held here` : 'Stock here not known'
      } else if (state === 'unbought' && row.target === 'valid' && isAvailable(row.capacity)) {
        return `Drivers ship up to ${compact(row.capacity.value)} a year of the stock above the reserve.`
      }

      return ''
    },

    // A signed figure: a plus for a gain, a minus sign for a loss, 0 as 0.
    signed(value, text) {
      return value > 0 ? `+${text(value)}` : value < 0 ? `\u2212${text(-value)}` : text(0)
    },

    wealthText(result) {
      return isAvailable(result) ? `${this.signed(result.value, (value) => this.count(value))} wealth a year` : '—'
    },

    toggleAcknowledged(row) {
      const ids = new Set(this.cmcAcknowledged)

      if (ids.has(row.PopulationID)) {
        ids.delete(row.PopulationID)
      } else {
        ids.add(row.PopulationID)
      }

      this.cmcAcknowledged = [...ids].sort((a, b) => a - b)
    },
  },
  asyncComputed: {
    race: {
      get: tracked('race', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        const [[[race]], AllowCMC] = await Promise.all([this.database.query(`select FCT_Race.MineProduction, FCT_Race.MaximumOrbitalMiningDiameter, (select max(DIM_PlanetaryInstallation.MiningProductionValue) from DIM_PlanetaryInstallation where DIM_PlanetaryInstallation.CivilianInstallation = 1) as ComplexMining from FCT_Race where FCT_Race.GameID = ${this.GameID} and FCT_Race.RaceID = ${this.RaceID}`), loadGameOption(this.database, { GameID: this.GameID }, CIVILIAN_MINING)])

        return race ? { MineProduction: race.MineProduction, MaximumOrbitalMiningDiameter: race.MaximumOrbitalMiningDiameter, ComplexMining: race.ComplexMining, AllowCMC } : null
      }),
      default: null,
    },

    systems: {
      get: tracked('systems', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [systems] = await this.database.query(`select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.Name, FCT_RaceSysSurvey.Xcor, FCT_RaceSysSurvey.Ycor, FCT_RaceSysSurvey.MilitaryRestrictedSystem, FCT_RaceSysSurvey.ControlRaceID, FCT_AlienRace.AlienRaceName as ControllerName from FCT_RaceSysSurvey left join FCT_AlienRace on FCT_AlienRace.AlienRaceID = FCT_RaceSysSurvey.ControlRaceID and FCT_AlienRace.ViewRaceID = ${this.RaceID} and FCT_AlienRace.GameID = ${this.GameID} where FCT_RaceSysSurvey.GameID = ${this.GameID} and FCT_RaceSysSurvey.RaceID = ${this.RaceID}`)

        return Object.freeze(systems)
      }),
      default: [],
    },

    routes: {
      get: tracked('routes', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return { jumpPoints: [], capital: null, colonies: [] }
        }

        return loadRoutes(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: { jumpPoints: [], capital: null, colonies: [] },
    },

    surveys: {
      get: tracked('surveys', async function () {
        if (!this.database || !this.GameID || !this.RaceID) return []
        const [rows] = await this.database.query(`select body.SystemBodyID, body.SystemID, body.Radius, survey.SystemBodyID is not null as Surveyed ${surveyScope(this)}`)

        return Object.freeze(rows)
      }),
      default: [],
    },

    // The deposits on bodies the race has surveyed, in systems it knows, with each body's place and orbit.
    deposits: {
      get: tracked('deposits', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [deposits] = await this.database.query(`select FCT_MineralDeposit.MaterialID, FCT_MineralDeposit.Amount, FCT_MineralDeposit.Accessibility, FCT_MineralDeposit.HalfOriginalAmount, FCT_MineralDeposit.OriginalAcc, FCT_SystemBody.SystemID, FCT_SystemBody.SystemBodyID, FCT_SystemBody.StarID, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBody.BodyClass, FCT_SystemBody.BodyTypeID, FCT_SystemBody.Radius, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, FCT_SystemBody.GroundMineralSurvey, FCT_SystemBody.OrbitalDistance, FCT_SystemBody.Eccentricity, FCT_SystemBody.RadiationLevel, VIR_Parent.OrbitalDistance as ParentOrbitalDistance, FCT_SystemBodyName.Name as SystemBodyName, FCT_Star.ComponentNumber, FCT_RaceSysSurvey.Name as SystemName, case when FCT_BannedBodies.SystemBodyID is null then 0 else 1 end as Banned from FCT_MineralDeposit inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_MineralDeposit.SystemBodyID and FCT_SystemBody.GameID = FCT_MineralDeposit.GameID inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_SystemBody.SystemID and FCT_RaceSysSurvey.RaceID = ${this.RaceID} and FCT_RaceSysSurvey.GameID = ${this.GameID} left join FCT_SystemBody as VIR_Parent on VIR_Parent.SystemBodyID = FCT_SystemBody.ParentBodyID and FCT_SystemBody.ParentBodyType = 1 left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = ${this.RaceID} left join FCT_BannedBodies on FCT_BannedBodies.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_BannedBodies.RaceID = ${this.RaceID} left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID where FCT_MineralDeposit.GameID = ${this.GameID} and FCT_MineralDeposit.SystemBodyID in (select FCT_SystemBodySurveys.SystemBodyID from FCT_SystemBodySurveys where FCT_SystemBodySurveys.GameID = ${this.GameID} and FCT_SystemBodySurveys.RaceID = ${this.RaceID})`)

        return Object.freeze(deposits)
      }),
      default: [],
    },

    // The race's colonies: stock and reserve of each mineral, mining in mine equivalents (manned, automated) and civilian complexes, mass drivers and where they send.
    colonies: {
      get: tracked('colonies', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [colonies] = await this.database.query(`select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemID, FCT_Population.SystemBodyID, FCT_Population.Population, FCT_Population.Capital, FCT_Population.MassDriverDest, case when FCT_Race.NPR = 1 then 1 else FCT_Population.PurchaseCivilianMinerals end as PurchaseCivilianMinerals, ${STOCK_COLUMNS}, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBodyName.Name as SystemBodyName, FCT_Star.ComponentNumber, FCT_RaceSysSurvey.Name as SystemName, case when VIR_Installations.PopID is null then 0 else VIR_Installations.Mines end as Mines, case when VIR_Installations.PopID is null then 0 else VIR_Installations.Automines end as Automines, case when VIR_Installations.PopID is null then 0 else VIR_Installations.Complexes end as Complexes, VIR_Installations.ComplexesTerms, case when VIR_Installations.PopID is null then 0 else VIR_Installations.MassDrivers end as MassDrivers, VIR_Installations.MassDriverTerms, coalesce(VIR_Installations.Gaps, 0) as InstallationGaps, coalesce(VIR_Installations.ComplexGaps, 0) as ComplexGaps from FCT_Population inner join FCT_Race on FCT_Race.RaceID = FCT_Population.RaceID inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_Population.SystemBodyID and FCT_SystemBodyName.RaceID = FCT_Population.RaceID left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Population.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Population.RaceID and FCT_RaceSysSurvey.GameID = FCT_Population.GameID left join (select FCT_PopulationInstallations.PopID, ${capacitySum('DIM_PlanetaryInstallation.MiningProductionValue', 'DIM_PlanetaryInstallation.CivilianInstallation = 0 and DIM_PlanetaryInstallation.Workers > 0')} as Mines, ${capacitySum('DIM_PlanetaryInstallation.MiningProductionValue', 'DIM_PlanetaryInstallation.CivilianInstallation = 0 and DIM_PlanetaryInstallation.Workers = 0')} as Automines, ${capacitySum('1', 'DIM_PlanetaryInstallation.CivilianInstallation = 1 and DIM_PlanetaryInstallation.MiningProductionValue > 0')} as Complexes, ${capacityTerms('1', 'DIM_PlanetaryInstallation.CivilianInstallation = 1 and DIM_PlanetaryInstallation.MiningProductionValue > 0')} as ComplexesTerms, ${capacityTerms('DIM_PlanetaryInstallation.MassDriverValue', 'DIM_PlanetaryInstallation.MassDriverValue > 0')} as MassDriverTerms, ${capacitySum('DIM_PlanetaryInstallation.MassDriverValue', 'DIM_PlanetaryInstallation.MassDriverValue > 0')} as MassDrivers, sum(case when DIM_PlanetaryInstallation.CivilianInstallation is null or DIM_PlanetaryInstallation.Workers is null or DIM_PlanetaryInstallation.MiningProductionValue is null or DIM_PlanetaryInstallation.MassDriverValue is null then 1 else 0 end) as Gaps, sum(case when FCT_PopulationInstallations.Amount is not 0 and (DIM_PlanetaryInstallation.MiningProductionValue > 0) is not 0 and (DIM_PlanetaryInstallation.CivilianInstallation is null or (DIM_PlanetaryInstallation.CivilianInstallation = 1 and DIM_PlanetaryInstallation.MiningProductionValue is null)) then 1 else 0 end) as ComplexGaps from FCT_PopulationInstallations left join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = ${this.GameID} group by FCT_PopulationInstallations.PopID) as VIR_Installations on VIR_Installations.PopID = FCT_Population.PopulationID where FCT_Population.GameID = ${this.GameID} and FCT_Population.RaceID = ${this.RaceID}`)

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

    // The race's ships with mining modules, by the body their fleet orbits.
    miners: {
      get: tracked('miners', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [miners] = await this.database.query(`select FCT_Fleet.OrbitBodyID as SystemBodyID, count(*) as Ships, sum(FCT_ShipClass.MiningModules) as Modules from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and FCT_ShipClass.MiningModules > 0 inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.GameID = ${this.GameID} and FCT_Ship.RaceID = ${this.RaceID} and FCT_Fleet.OrbitBodyID > 0 group by FCT_Fleet.OrbitBodyID`)

        return Object.freeze(miners)
      }),
      default: [],
    },

    // Alien colonies the race knows of, on their bodies.
    aliens: {
      get: tracked('aliens', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [aliens] = await this.database.query(`select FCT_AlienPopulation.PopulationID, FCT_AlienPopulation.PopulationName, FCT_Population.SystemBodyID, FCT_AlienRace.AlienRaceName from FCT_AlienPopulation inner join FCT_Population on FCT_Population.PopulationID = FCT_AlienPopulation.PopulationID left join FCT_AlienRace on FCT_AlienRace.AlienRaceID = FCT_AlienPopulation.AlienRaceID and FCT_AlienRace.ViewRaceID = ${this.RaceID} and FCT_AlienRace.GameID = ${this.GameID} where FCT_AlienPopulation.GameID = ${this.GameID} and FCT_AlienPopulation.ViewingRaceID = ${this.RaceID}`)

        return Object.freeze(aliens)
      }),
      default: [],
    },

    // The colonies of the race and the alien colonies it knows, each with whether it keeps a civilian mining complex off its body (the rule the Colonization Planner's site check uses too).
    cmcBlocks: {
      get: tracked('cmcBlocks', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return Object.freeze(await loadCmcBlocks(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: [],
    },

    // Whether the race's systems' stars are in reach of a civilian mining complex (utilities/colonization-data.js `loadCmcReach`), by StarID.
    cmcReach: {
      get: tracked('cmcReach', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadCmcReach(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: {},
    },

    // The race's civilian mining complex colonies and their output, for the policy panel.
    policy: {
      get: tracked('policy', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return NO_CMC_POLICY
        }

        return await loadCmcPolicy(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: NO_CMC_POLICY,
    },

  },
}
</script>

<style lang="scss">
.minerals-page {
  .toolbar,
  .toolbar-picks {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px 16px;
  }

  .toolbar-picks {
    flex: 1 1 auto;
    min-width: 0;
  }

  .tool {
    min-width: 0;
  }

  .tool__label {
    height: calc(18px * var(--ae-font-scale));
    line-height: calc(18px * var(--ae-font-scale));
  }

  .tool--mineral {
    flex: 0 1 220px;
    min-width: 180px;
  }

  .tool--also {
    flex: 0 1 320px;
    min-width: 200px;
  }

  .tool--reach {
    flex: 0 1 280px;
    min-width: 200px;
  }

  .tool--actions {
    align-self: flex-end;
    margin-left: auto;
  }

  .toolbar .v-btn-toggle .v-btn,
  .tool--actions .v-btn,
  .selection-chip {
    height: 40px !important;
  }

  .selection-chip {
    max-width: 320px;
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

  .head-tools {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;

    .v-btn-toggle .v-btn {
      height: 40px !important;
    }
  }

  td {
    font-variant-numeric: tabular-nums;
  }

  .selection-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 0 24px 12px;
  }

  .candidate-tools {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px 12px;
    padding: 0 24px 12px;
  }

  .candidate-field {
    flex: 0 0 170px;
    max-width: 170px;
  }

  // Centred on the 40 px input boxes, not on the fields with their hints below.
  .candidate-reset {
    align-self: flex-start;
    margin-top: 6px;
  }

  .candidate-assumptions {
    margin: 0;
    padding: 0 24px 12px;
    list-style: none;
  }

  .overview-row {
    cursor: pointer;
  }

  tr.is-selected-row {
    background: var(--ae-row-selected);
  }

  .band-cell {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .band-meter,
  .meter {
    display: flex;
    flex: 0 0 72px;
    height: 6px;
    border-radius: 3px;
    background: var(--ae-track);
    overflow: hidden;
  }

  .band-meter__part,
  .meter-fill {
    height: 100%;
  }

  .meter-fill {
    border-radius: 3px;
  }

  .mineral-strip {
    display: flex;
    gap: 2px;
  }

  .mineral-strip__cell {
    flex: 0 0 22px;
    height: 20px;
    line-height: calc(17px * var(--ae-font-scale));
    font-size: calc(10px * var(--ae-font-scale));
    text-align: center;
    border-radius: 2px;
    border-bottom: 3px solid transparent;
  }

  .mineral-strip__cell--empty {
    opacity: 0.3;
  }

  .mineral-strip__cell--out {
    border: 1px dashed rgba(127, 127, 127, 0.6);
    line-height: calc(18px * var(--ae-font-scale));
  }

  .chip-cell {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .wrap-cell {
    max-width: 260px;
  }

  .policy-wrap {
    min-width: 180px;
  }

  .worker-cell {
    min-width: 140px;
  }

  .distance-cell {
    max-width: 140px;
  }

  .acknowledge-button {
    margin-top: 2px;
    text-transform: none;
  }

  .expand-cell {
    padding: 8px 24px 16px !important;
  }

  .detail-table {
    background: transparent !important;
  }

  .detail-links {
    margin-top: 8px;
  }
}
</style>
