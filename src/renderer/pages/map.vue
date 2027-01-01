<template>
  <v-container fluid class="map-page">
    <load-state class="mb-0" :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!loaded" @retry="retryFailedInputs" />

    <template v-if="loaded">
      <div data-guide-host="toolbar">
        <div class="toolbar">
          <div v-guide-anchor="'map.toolbar.layers'" class="toolbar__layers">
            <div class="tool tool--find">
              <div class="tool__label caption text--secondary">Find</div>
              <v-autocomplete ref="find" v-model="foundId" :items="searchItems" :search-input.sync="findText" placeholder="A system" prepend-inner-icon="mdi-magnify" aria-label="Find a system" data-map-find dense outlined hide-details clearable auto-select-first @change="(id) => id && focusSystem(id)" />
            </div>
            <div class="tool tool--layer">
              <div class="tool__label caption text--secondary">Colour by</div>
              <v-select v-model="layer" :items="layers" aria-label="Colour systems by" dense outlined hide-details />
            </div>
            <div class="tool tool--borders">
              <div class="tool__label caption text--secondary">Borders</div>
              <v-select v-model="borders" :items="borderOptions" aria-label="Draw borders round" dense outlined hide-details />
            </div>
            <div class="tool tool--tags">
              <div class="tool__label caption text--secondary">Tag</div>
              <v-autocomplete :value="tagFilterValue" :items="tagItems" aria-label="Show the systems that hold a body with a tag" dense outlined hide-details @change="chooseTag" />
            </div>
          </div>
          <div v-guide-anchor="'map.toolbar.actions'" class="tool tool--actions">
            <v-menu v-model="arrangeMenu" offset-y left :close-on-content-click="false" max-width="400">
              <template #activator="{ on, attrs }">
                <v-btn color="primary" depressed :disabled="!!busy || !systemRows.length" v-bind="attrs" v-on="on"><v-icon small left>mdi-grid</v-icon>Arrange</v-btn>
              </template>
              <v-card class="pa-4">
                <div ref="arrangeTitle" class="subtitle-2 arrange-title" tabindex="-1" @keydown.esc.stop="arrangeMenu = false">Arrange on a grid</div>
                <div class="caption text--secondary mb-3">As players lay out the galactic map: one system to a cell, links straight or at 45°, dead ends beside their system, and no link crossing another or running over a system wherever the jump network allows.</div>
                <v-btn-toggle v-model="arrange.mode" mandatory dense>
                  <v-btn v-for="option in arrangeModes" :key="option.value" :value="option.value" small>{{ option.text }}</v-btn>
                </v-btn-toggle>
                <div class="caption text--secondary mt-1 mb-4">{{ arrangeModeHint }}</div>
                <div class="arrange-fields">
                  <v-select v-model="arrange.spacing" :items="spacings" label="Spacing" dense outlined hide-details />
                  <v-select v-model="arrange.keepTogether" :items="keepTogetherOptions" label="Keep together" placeholder="Nothing" persistent-placeholder multiple dense outlined hide-details>
                    <!-- One line for what's chosen, where the select would wrap each choice onto its own. -->
                    <template #selection="{ index }">
                      <span v-if="index === 0" class="v-select__selection v-select__selection--comma">{{ keepTogetherLabel }}</span>
                    </template>
                  </v-select>
                </div>
                <v-checkbox v-model="arrange.diagonals" label="Allow links at 45°" dense hide-details />
                <v-checkbox v-model="arrange.nexuses" label="Centre nexuses" dense hide-details />
                <div v-if="arrange.nexuses" class="caption text--secondary mt-2">{{ nexusHint }}</div>
                <div v-if="arrange.keepTogether.includes('stabilised')" class="caption text--secondary mt-2">Only jumps stabilised at both ends join a network.</div>
                <div v-if="arrange.keepTogether.length > 1" class="caption text--secondary mt-2">With several choices, systems stay with those that share all of them.</div>
                <div v-if="groupList.length" class="mt-4">
                  <div class="caption text--secondary">Clusters, which stay together ahead of the choices above</div>
                  <div v-for="group in groupList" :key="group.index" class="group-row">
                    <help-tooltip :text="group.title" :disabled="!group.title" dedicated><template #activator="{ on, attrs }"><span class="body-2 text-truncate" v-bind="attrs" v-on="on"><v-icon x-small :color="group.color" class="mr-1">mdi-circle</v-icon>{{ group.name }} ({{ group.systems }})</span></template></help-tooltip>
                    <help-tooltip :text="`Delete the ${group.name}`"><template #activator="{ on, attrs }"><v-btn icon x-small :aria-label="`Delete the ${group.name}`" v-bind="attrs" v-on="on" @click="dropGroup(group.index)"><v-icon x-small>mdi-close</v-icon></v-btn></template></help-tooltip>
                  </div>
                </div>
                <div class="caption text--secondary mt-4">
                  <template v-if="pinnedCount">{{ pinnedCount }} pinned {{ pinnedCount === 1 ? 'system stays' : 'systems stay' }} where {{ pinnedCount === 1 ? 'it is' : 'they are' }} (<a role="button" tabindex="0" @click="unpinAll" @keydown.enter.space.prevent="unpinAll">unpin all</a>).</template>
                  <template v-else>Pin a system from its panel to keep it where it is.</template>
                  Select several systems to make a cluster.
                </div>
                <v-btn color="primary" depressed block class="mt-4" @click="arrangeMap">Arrange</v-btn>
              </v-card>
            </v-menu>
            <v-menu offset-y left :close-on-content-click="false" max-width="340">
              <template #activator="{ on, attrs }">
                <v-btn outlined :disabled="!!busy || !links.list.length" v-bind="attrs" v-on="on"><v-icon small left>mdi-vector-polyline</v-icon>Free layout</v-btn>
              </template>
              <v-card class="pa-4">
                <div class="subtitle-2">Link length</div>
                <v-radio-group v-model="linkLength" dense hide-details class="mt-2">
                  <v-radio v-for="option in linkLengths" :key="option.value" :value="option.value" :label="option.text" />
                </v-radio-group>
                <div class="caption text--secondary mt-2">{{ linkLengthHint }}<provenance-mark v-if="linkLengthRule" :rule="linkLengthRule" /></div>
                <div v-if="linkLengthGaps" class="caption text--secondary mt-2">{{ linkLengthGaps }}</div>
                <div class="free-actions">
                  <help-tooltip prose="A force-directed layout that keeps linked systems close"><template #activator="{ on, attrs }"><v-btn outlined small :disabled="linkLength === 'galactic'" v-bind="attrs" v-on="on" @click="applyForces">Forces</v-btn></template></help-tooltip>
                  <help-tooltip prose="Shakes the map loose and separates the systems"><template #activator="{ on, attrs }"><v-btn outlined small v-bind="attrs" v-on="on" @click="scramble">Scramble</v-btn></template></help-tooltip>
                </div>
                <div class="caption text--secondary mt-2"><ui-prose text="[[ui:Forces]] don't take [[ui:Galactic distance]]." /></div>
              </v-card>
            </v-menu>
            <help-tooltip prose="Put every system back where the save has it"><template #activator="{ on, attrs }"><v-btn outlined :disabled="!!busy || !movedIds.length" v-bind="attrs" v-on="on" @click="revertPositions"><v-icon small left>mdi-undo</v-icon>Revert</v-btn></template></help-tooltip>
            <help-tooltip prose="The life pods and wrecks in the known systems, with a status for each"><template #activator="{ on, attrs }"><v-btn outlined :disabled="!!busy || !systemRows.length" data-recovery-open v-bind="attrs" v-on="on" @click="openRecovery"><v-icon small left>mdi-lifebuoy</v-icon>Recovery</v-btn></template></help-tooltip>
            <v-btn outlined color="primary" :disabled="!!busy || !movedIds.length" @click="saveDialog = true"><v-icon small left>mdi-content-save-outline</v-icon>Save positions<span v-if="movedIds.length">&nbsp;({{ movedIds.length }})</span></v-btn>
          </div>
        </div>
        <section-guide topic="map.toolbar" />
      </div>

      <v-card class="panel map-card" data-summary="Explore known systems and jump links, coloured by the selected measure with the markers chosen for the map." elevation="1">
        <div class="panel-head">
          <span v-guide-anchor="'map.galaxy.legend'" class="legend">
            <span v-for="(row, index) in legendRows" :key="index" class="legend-row">
              <help-tooltip v-for="(item, position) in row" :key="`${position}-${item.kind}-${item.label}`" :text="item.title" :disabled="!item.title" dedicated>
                <template #activator="{ on, attrs }">
                  <span class="legend-item" :class="{ 'legend-item--heading': item.kind === 'heading', 'text--secondary': item.kind === 'note' }" v-bind="attrs" v-on="on">
                    <span v-if="item.kind === 'ring'" class="dot dot-ring" :style="{ borderColor: item.color, borderStyle: item.style || 'solid', borderWidth: item.width && `${item.width}px` }" />
                    <span v-else-if="item.kind === 'spot'" class="spot" :style="{ background: item.color }" />
                    <span v-else-if="item.kind === 'line'" class="line" :class="{ 'line--dashed': item.dashed }" :style="item.dashed ? { borderColor: item.color } : { background: item.color, height: item.thickness && `${item.thickness}px` }" />
                    <v-icon v-else-if="item.kind === 'icon'" x-small class="mr-1">{{ item.icon }}</v-icon>
                    <map-glyph v-else-if="item.kind === 'glyph'" :path="item.path" :text="item.text" :color="item.color" :hollow="item.hollow" :offset="item.offset" :surface="colors.surface" />
                    <span v-else-if="item.kind === 'sample'" class="sample">{{ item.sample }}</span>
                    <template v-else-if="item.kind === 'slider'">
                      <v-slider class="discovery-slider" :value="discoveryAsOf.year" :min="discoveryAsOf.min" :max="discoveryAsOf.max" step="1" dense hide-details thumb-label aria-label="The map as the race knew it at the end of a year" @input="setDiscoveryYear" />
                      <span class="discovery-text">
                        <span>{{ discoveryAsOf.text }}</span>
                        <span class="discovery-text__widest" aria-hidden="true">{{ discoveryAsOf.widest }}</span>
                      </span>
                      <provenance-mark :result="discoveryEra" />
                    </template>
                    <span v-else-if="item.kind === 'area'" class="area" :style="{ borderColor: item.color, background: item.tint }"><span v-if="item.dot" class="dot" :style="{ background: item.color, clipPath: item.clip, borderRadius: item.clip && '0' }" /></span>
                    <span v-else-if="item.kind !== 'heading' && item.kind !== 'note'" class="dot" :style="{ background: item.color, clipPath: item.clip, borderRadius: item.clip && '0' }" />
                    <template v-if="item.contactLabel">{{ item.contactLabel }}<span class="unlearnt" data-unlearnt><provenance-mark :result="item.result" label /></span></template>
                    <template v-else>{{ item.label }}<provenance-mark v-if="item.rule || item.result" :rule="item.rule || ''" :result="item.result || null" /></template>
                  </span>
                </template>
              </help-tooltip>
            </span>
          </span>
        </div>
        <section-guide topic="map.galaxy" />
        <div class="map-body">
          <div ref="stage" class="map-stage" :style="stageStyle" v-guide-anchor="'map.galaxy.canvas'" @wheel.capture="shiftWheel">
            <img v-if="showBackdrop" src="../assets/horsehead.jpg" alt="" class="map-backdrop" :style="{ opacity: backdropLayer ? backdropLayer.opacity : 0 }" @load="backdropImage = $event.target" @error="backdropMissing = true">
            <canvas ref="borders" class="map-borders" />
            <div ref="canvas" class="map-canvas" aria-label="Galactic map of the known systems and their jump links" />
            <div ref="minimap" class="map-minimap" @pointerdown="fitted = false" />
            <div class="map-controls">
              <help-tooltip :text="centreLabel"><template #activator="{ on, attrs }"><v-btn icon small :aria-label="centreLabel" :disabled="!systemRows.length" v-bind="attrs" v-on="on" @click="focusOrigin"><v-icon small>{{ panelSystem ? 'mdi-crosshairs' : 'mdi-crosshairs-gps' }}</v-icon></v-btn></template></help-tooltip>
              <help-tooltip prose="Fit the map"><template #activator="{ on, attrs }"><v-btn icon small aria-label="Fit the map" :disabled="!systemRows.length" v-bind="attrs" v-on="on" @click="fitView"><v-icon small>mdi-fit-to-screen</v-icon></v-btn></template></help-tooltip>
              <help-tooltip :prose="lockLabel"><template #activator="{ on, attrs }"><v-btn icon small :color="locked ? 'primary' : undefined" :aria-pressed="String(locked)" :aria-label="lockLabel" v-bind="attrs" v-on="on" @click="toggleLock"><v-icon small>{{ locked ? 'mdi-lock' : 'mdi-lock-open-variant-outline' }}</v-icon></v-btn></template></help-tooltip>
              <help-tooltip prose="Export as PNG"><template #activator="{ on, attrs }"><v-btn icon small aria-label="Export as PNG" :disabled="!!busy || !systemRows.length" v-bind="attrs" v-on="on" @click="exportPng"><v-icon small>mdi-camera</v-icon></v-btn></template></help-tooltip>
            </div>
            <div v-if="busy || quality" class="map-status caption">
              <template v-if="busy">
                <span>{{ busyLabel }}</span>
                <v-progress-linear class="busy-bar" :value="progress * 100" :indeterminate="busy !== 'arrange'" height="4" rounded />
                <v-btn x-small text color="primary" @click="stopBusy">Stop</v-btn>
              </template>
              <span v-else>{{ qualityText }}<provenance-mark :result="straightResult" /></span>
            </div>
            <div v-if="!systemRows.length" class="map-empty text--secondary">The race knows no systems yet.</div>
          </div>
          <aside v-if="panelSystem || selectedRows.length > 1" v-guide-anchor="'map.galaxy.side'" class="map-side">
            <template v-if="panelSystem">
              <div class="side-head">
                <div class="min-width-0">
                  <div class="subtitle-1 font-weight-medium text-truncate" data-map-system-name>{{ panelSystem.Name }}</div>
                  <div class="caption text--secondary">{{ panelSubtitle }}</div>
                </div>
                <v-btn icon small aria-label="Close" @click="clearSelection"><v-icon small>mdi-close</v-icon></v-btn>
              </div>
              <dl class="facts">
                <template v-for="fact in panelFacts">
                  <dt :key="`${fact.label}-label`" class="text--secondary" :class="{ 'construct-row': fact.constructs }">{{ fact.label }}</dt>
                  <dd :key="`${fact.label}-value`" :class="{ 'construct-row': fact.constructs }">
                    <help-tooltip v-if="fact.action" :prose="fact.prose" :disabled="!fact.prose"><template #activator="{ on, attrs }"><a v-bind="attrs" role="link" tabindex="0" v-on="on" @click="fact.action" @keydown.enter.prevent="$event.currentTarget.click()">{{ fact.value }}</a></template></help-tooltip>
                    <template v-else-if="fact.contacts">
                      <div v-for="(contact, index) in fact.contacts" :key="index">
                        <template v-if="isUnlearnt(contact.identity)">{{ count(contact.count) }} · Race:<span class="unlearnt" data-unlearnt><provenance-mark :result="contact.identity" label /></span></template>
                        <template v-else>{{ count(contact.count) }} {{ contact.status }}<provenance-mark v-if="contact.identity" :result="contact.identity" /></template>
                      </div>
                    </template>
                    <template v-else-if="fact.constructs">
                      <div v-for="{ site, bonus } in fact.constructs" :key="site.id" class="construct-site" :data-map-construct="site.id">
                        <div class="font-weight-medium">
                          {{ site.body }} · {{ site.active === null ? 'Activation unknown' : site.active ? 'Active' : 'Dormant' }}
                        </div>
                        <div v-if="site.active === false" class="primary--text">Xenoarchaeological survey required</div>
                        <div v-if="isUnlearnt(bonus)" class="unlearnt" data-unlearnt>Field and bonus not learnt<provenance-mark :result="bonus" /></div>
                        <template v-else>
                          <div>{{ site.field || 'Unknown field' }}</div>
                          <div>Local bonus {{ bonus.value === null ? 'unknown' : `${bonus.value > 0 ? '+' : ''}${bonus.value}%` }}<provenance-mark :result="bonus" /></div>
                        </template>
                        <div class="text--secondary">Racial bonus · 1 m people per colony</div>
                        <template v-if="!site.colonies.length">
                          <div>Population 0 m · Gap 1 m</div>
                          <div class="primary--text">No colony</div>
                        </template>
                        <div v-for="colony in site.colonies" :key="colony.id">
                          <div v-if="site.colonies.length > 1">{{ colony.name || `Colony #${colony.id}` }}</div>
                          <span class="text-no-wrap">Population {{ constructPopulation(colony.population) }}<provenance-mark :result="colony.result" /></span>
                          ·
                          <span class="text-no-wrap">Gap {{ constructPopulation(colony.gap) }}</span>
                          <div v-if="colony.eligible === null">Eligibility unknown</div>
                          <div v-else-if="!colony.eligible" class="primary--text">Below threshold</div>
                          <div v-else-if="site.field && site.racialPercent !== null">Field-wide {{ site.racialPercent > 0 ? '+' : '' }}{{ site.racialPercent }}%</div>
                          <div v-else>Population threshold met</div>
                        </div>
                      </div>
                    </template>
                    <template v-else-if="fact.ruins">
                      <div v-for="site in fact.ruins" :key="site.id">
                        {{ site.name }} · Installations left:
                        <span v-if="isUnlearnt(site.left)" class="unlearnt" data-unlearnt>Not learnt<provenance-mark :result="site.left" /></span>
                        <span v-else class="text-no-wrap">{{ site.left.value === null ? 'Unknown' : count(site.left.value) }}<provenance-mark :result="site.left" /></span>
                      </div>
                    </template>
                    <span v-else-if="isUnlearnt(fact.result)" class="unlearnt" data-unlearnt>Not learnt</span>
                    <template v-else>{{ fact.value }}</template>
                    <provenance-mark v-if="fact.result" :result="fact.result" />
                  </dd>
                </template>
              </dl>
              <div v-if="selectedPoint" class="selected-point" data-map-point>
                <div class="caption text--secondary mt-3 mb-1">Selected jump point</div>
                <div class="body-2 font-weight-medium" data-map-point-name><span data-map-point-label>{{ selectedPoint.label }}</span>: <span data-map-point-far :class="{ unlearnt: isUnlearnt(selectedPoint.farResult) }" :data-unlearnt="isUnlearnt(selectedPoint.farResult) || null">{{ selectedPoint.far }}</span><provenance-mark v-if="selectedPoint.farResult" :result="selectedPoint.farResult" /><span data-map-point-mark>{{ selectedPoint.mark }}</span></div>
                <div class="caption text--secondary" data-map-point-detail>{{ selectedPoint.subtitle }}</div>
                <div v-if="pointBuoyText" class="caption text--secondary" data-map-point-buoy>{{ pointBuoyText }}</div>
                <div class="side-actions">
                  <v-btn small outlined @click="openSystemView(panelSystem.id)">Show in System view</v-btn>
                  <v-btn small outlined :to="linkTo.lagrange(panelSystem.SystemID)">Jump point infrastructure</v-btn>
                  <v-btn small text data-map-point-clear @click="pointId = null">Clear</v-btn>
                </div>
              </div>
              <template v-if="panelNeighbours.length">
                <div class="caption text--secondary mt-3 mb-1">Linked systems</div>
                <div class="chips">
                  <v-chip v-for="neighbour in panelNeighbours" :key="neighbour.id" small outlined @click="focusSystem(neighbour.id)">{{ neighbour.Name }}</v-chip>
                </div>
              </template>
              <div class="caption text--secondary mt-3 mb-1">Body tags</div>
              <world-tags compact :entries="panelTags" :choices="tagChoices" :suggestions="tagSuggestions" :hint="tagHint" :problem="tagProblem" :message="tagMessage" :message-type="tagMessageType" :busy="tagBusy" :scope-key="tagScopeKey" :start-year="StartYear" empty="No body of this system is tagged." :expect="tagExpect" :save="tagSave" :retag="tagRetag" :clear="tagClear" />
              <div class="side-actions">
                <v-btn small outlined :to="mineralsLink([panelSystem.id])">Minerals</v-btn>
                <v-btn small outlined :to="plannerLink([panelSystem.id])">Colonization Planner</v-btn>
                <v-btn small outlined :to="linkTo.survey(panelSystem.SystemID)">Survey progress</v-btn>
                <v-btn v-if="remoteBySystem[panelSystem.id]" small outlined :to="linkTo.formations(panelSystem.SystemID)">Ground formations</v-btn>
                <v-btn small outlined :to="linkTo.lagrange(panelSystem.SystemID)">Lagrange points</v-btn>
                <v-btn small outlined :to="linkTo.routes({ to: place.system(panelSystem.SystemID) })">Route here</v-btn>
                <v-btn small outlined :to="linkTo.log({ system: panelSystem.SystemID })">Game log</v-btn>
                <v-btn small outlined @click="openSystemView(panelSystem.id)">System view</v-btn>
                <v-btn small outlined @click="togglePins([panelSystem.id])"><v-icon x-small left>{{ pinnedSet.has(panelSystem.id) ? 'mdi-lock-open-variant-outline' : 'mdi-lock-outline' }}</v-icon>{{ pinnedSet.has(panelSystem.id) ? 'Unpin' : 'Pin in place' }}</v-btn>
                <v-btn v-if="groupOf[panelSystem.id] !== undefined" small text @click="leaveGroups([panelSystem.id])">Remove from cluster</v-btn>
              </div>
            </template>
            <template v-else>
              <div class="side-head">
                <div class="subtitle-1 font-weight-medium">{{ selectedRows.length }} systems selected</div>
                <v-btn icon small aria-label="Close" @click="clearSelection"><v-icon small>mdi-close</v-icon></v-btn>
              </div>
              <help-tooltip :text="selectedNames.title" :disabled="!selectedNames.title || selectedNames.title === selectedNames.text" dedicated><template #activator="{ on, attrs }"><div class="body-2" v-bind="attrs" v-on="on">{{ selectedNames.text }}</div></template></help-tooltip>
              <div v-if="selectedClusters" class="caption text--secondary mt-1">{{ selectedClusters }}</div>
              <div class="side-actions">
                <v-btn small outlined :to="mineralsLink(selectedIds)">Minerals</v-btn>
                <v-btn small outlined :to="plannerLink(selectedIds)">Colonization Planner</v-btn>
                <v-btn small outlined @click="togglePins(selectedIds)"><v-icon x-small left>{{ allSelectedPinned ? 'mdi-lock-open-variant-outline' : 'mdi-lock-outline' }}</v-icon>{{ allSelectedPinned ? 'Unpin' : 'Pin in place' }}</v-btn>
                <v-btn small outlined @click="keepTogether(selectedIds)"><v-icon x-small left>mdi-group</v-icon>Make a cluster</v-btn>
                <v-btn v-if="selectedInGroups" small text @click="leaveGroups(selectedIds)">{{ selectedInGroups === selectedIds.length ? 'Remove from clusters' : `Remove ${selectedInGroups} from clusters` }}</v-btn>
              </div>
              <div class="caption text--secondary mt-2"><ui-prose text="[[ui:Arrange]] keeps a cluster's systems side by side, and other systems from between them as far as their links allow. [[ui:Colour by]] and [[ui:Borders]] can show clusters. A system joins one cluster at a time, and a cluster left with one system ends." /></div>
            </template>
          </aside>
        </div>
        <div class="map-foot caption text--secondary">
          <span class="map-foot__text">
            <provenance-mark rule="map.markerSize" /> Marker size <provenance-mark rule="map.legendCount" /> Legend counts<template v-if="unplacedIds.length"> · {{ unplacedIds.length }} {{ unplacedIds.length === 1 ? 'system has' : 'systems have' }} no place on the save's map (the game left {{ unplacedIds.length === 1 ? 'it' : 'them' }} at its centre), so {{ unplacedIds.length === 1 ? 'it sits' : 'they sit' }} beside a linked system until the map is saved.</template>
          </span>
          <!-- What the map marks, as a game's minimap tracking button: a disc for each mark that is on, and a list to turn them on and off. -->
          <span v-guide-anchor="'map.galaxy.tracker'" class="d-inline-flex">
            <v-menu top left offset-y nudge-top="6" max-height="calc(100vh - 32px)" :close-on-content-click="false" content-class="tracker-menu">
              <template #activator="{ on: menuOn, attrs: menuAttrs }">
                <help-tooltip :text="trackerLabel">
                  <template #activator="{ on: tipOn, attrs: tipAttrs }">
                    <v-btn small outlined class="map-tracker" :aria-label="trackerLabel" v-bind="{ ...menuAttrs, ...tipAttrs }" v-on="mergeListeners(menuOn, tipOn)">
                      <v-icon small>mdi-binoculars</v-icon>
                      <map-glyph v-for="mark in trackedMarks" :key="mark.value" v-bind="mark.disc" :surface="colors.surface" />
                    </v-btn>
                  </template>
                </help-tooltip>
              </template>
              <v-card>
                <v-list dense>
                  <template v-for="group in markGroups">
                    <v-subheader :key="group.place">{{ group.header }}</v-subheader>
                    <v-list-item v-for="mark in group.marks" :key="mark.value" role="menuitemcheckbox" :aria-checked="String(marksSet.has(mark.value))" @click="toggleMark(mark.value)">
                      <v-icon class="mr-3" :color="marksSet.has(mark.value) ? 'primary' : undefined">{{ marksSet.has(mark.value) ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline' }}</v-icon>
                      <v-list-item-title>{{ mark.text }}</v-list-item-title>
                      <map-glyph class="ml-3" v-bind="markDiscs[mark.value]" :surface="colors.surface" />
                    </v-list-item>
                  </template>
                  <template v-if="remoteModel">
                    <v-subheader>Remote ground formations by role</v-subheader>
                    <v-list-item v-for="option in remoteRoleOptions" :key="option.value" role="menuitemcheckbox" :aria-checked="String(remoteRoles.includes(option.value))" @click="toggleRole(option.value)">
                      <v-icon class="mr-3" :color="remoteRoles.includes(option.value) ? 'primary' : undefined">{{ remoteRoles.includes(option.value) ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline' }}</v-icon>
                      <v-list-item-title>{{ option.text }} ({{ count(remoteTotals[option.value]) }})</v-list-item-title>
                    </v-list-item>
                  </template>
                  <v-divider />
                  <v-list-item role="menuitemcheckbox" :aria-checked="String(dimUnmarked)" :disabled="!marks.length" @click="toggleDim">
                    <v-icon class="mr-3" :color="dimUnmarked ? 'primary' : undefined">{{ dimUnmarked ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline' }}</v-icon>
                    <v-list-item-title>Dim systems with none of these</v-list-item-title>
                  </v-list-item>
                  <v-divider />
                  <v-subheader>Hierarchy</v-subheader>
                  <v-list-item v-for="level in hierarchyLevels" :key="level.value" role="menuitemradio" :aria-checked="String(hierarchy === level.value)" @click="hierarchy = level.value">
                    <v-icon class="mr-3" :color="hierarchy === level.value ? 'primary' : undefined">{{ hierarchy === level.value ? 'mdi-radiobox-marked' : 'mdi-radiobox-blank' }}</v-icon>
                    <help-tooltip :prose="level.hint" placement="left"><template #activator="{ on, attrs }"><v-list-item-title v-bind="attrs" v-on="on">{{ level.text }}</v-list-item-title></template></help-tooltip>
                  </v-list-item>
                  <v-divider />
                  <v-subheader>Map background</v-subheader>
                  <v-list-item data-map-backdrop role="menuitemcheckbox" :aria-checked="String(backdrop === 'horsehead')" :disabled="!backdropLimit && backdrop !== 'horsehead'" @click="backdrop = backdrop === 'horsehead' ? 'solid' : 'horsehead'">
                    <v-icon class="mr-3" :color="backdrop === 'horsehead' ? 'primary' : undefined">{{ backdrop === 'horsehead' ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline' }}</v-icon>
                    <v-list-item-content>
                      <v-list-item-title>Horsehead and Flame Nebula</v-list-item-title>
                      <v-list-item-subtitle v-if="!backdropLimit">Solid only at this contrast</v-list-item-subtitle>
                      <v-list-item-subtitle v-else-if="backdropMissing" role="status">Image unavailable. Showing solid.</v-list-item-subtitle>
                    </v-list-item-content>
                  </v-list-item>
                </v-list>
              </v-card>
            </v-menu>
          </span>
        </div>
      </v-card>
    </template>

    <v-dialog v-model="saveDialog" max-width="440" :persistent="saving">
      <v-card v-if="positionsAsSqlFile" data-positions-file>
        <v-card-title class="text-h6">Save positions</v-card-title>
        <v-card-text>
          <ui-prose :text="positionsFileProse" />
        </v-card-text>
        <v-progress-linear v-if="saving" indeterminate />
        <v-card-actions>
          <v-spacer />
          <v-btn text :disabled="saving" @click="saveDialog = false">Cancel</v-btn>
          <v-btn color="primary" depressed :loading="saving" @click="savePositionsFile">Save file</v-btn>
        </v-card-actions>
      </v-card>
      <v-card v-else>
        <v-card-title class="text-h6">Save positions</v-card-title>
        <v-card-text>
          Write the positions of {{ movedIds.length }} {{ movedIds.length === 1 ? 'system' : 'systems' }} to the save? Only systems that moved are written, rounded to whole units. The game reads the map when it loads a save and writes its own copy back when it saves, so do this with the game closed, or load the save again in the game before playing on.
        </v-card-text>
        <v-progress-linear v-if="saving" indeterminate />
        <v-card-actions>
          <v-spacer />
          <v-btn text :disabled="saving" @click="saveDialog = false">Cancel</v-btn>
          <v-btn color="primary" depressed :loading="saving" @click="savePositions">Save</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="systemDialog" fullscreen hide-overlay transition="dialog-bottom-transition">
      <v-card data-guide-host>
        <v-toolbar dark color="primary">
          <v-btn icon dark aria-label="Close" @click="systemDialog = false">
            <v-icon>mdi-close</v-icon>
          </v-btn>
          <v-toolbar-title data-system-title style="--ae-muted: currentColor"><span data-system-name>{{ systemDialogName }}</span><template v-if="viewedPoint"> · <span data-system-point-label>{{ viewedPoint.label }}</span>: <span data-system-point-far :class="{ unlearnt: isUnlearnt(viewedPoint.farResult) }" :data-unlearnt="isUnlearnt(viewedPoint.farResult) || null">{{ viewedPoint.far }}</span><provenance-mark v-if="viewedPoint.farResult" :result="viewedPoint.farResult" /><span data-system-point-mark>{{ viewedPoint.mark }}</span></template></v-toolbar-title>
        </v-toolbar>
        <section-guide topic="map.system-view" />
        <v-card-text v-if="systemDialog">
          <div v-guide-anchor="'map.system-view.canvas'">
            <system-view v-if="systemViewId" :system-id="systemViewId" :hierarchy="hierarchy" :jump-point-id="viewedPoint ? viewedPoint.jumpPoint.WarpPointID : null" @jump="(id) => (systemViewId = String(id))" />
          </div>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="recoveryDialog" fullscreen hide-overlay transition="dialog-bottom-transition">
      <v-card>
        <v-toolbar dark color="primary">
          <v-btn icon dark aria-label="Close" data-recovery-close @click="recoveryDialog = false">
            <v-icon>mdi-close</v-icon>
          </v-btn>
          <v-toolbar-title data-recovery-title>Recovery ledger</v-toolbar-title>
        </v-toolbar>
        <v-card-text v-if="recoveryDialog">
          <recovery-ledger :state="recoveryState" :view="recoveryView" :repository="recoveryRepository" :repository-error="recoveryRepositoryError" :scope="recoveryScope" :context="recoveryContext" :game-time="GameTime" :start-year="StartYear" :place.sync="recoveryPlace" :owner.sync="recoveryOwner" :status-filter.sync="recoveryStatusFilter" :observable="recoveryObservable" :observe-choice="recoveryObserveChoice" :observe-message="recoveryObserveMessage" :observation-note="recoveryObservationNote" :purpose="recoveryPurpose" :observation-rule="recoveryRule" @retry="retryRecovery" @changed="recoveryChanged" @observe="setRecoveryObserve" @show-system="showRecoverySystem" />
        </v-card-text>
      </v-card>
    </v-dialog>
  </v-container>
</template>

<script>
import { ipcRenderer } from 'electron'
import { mapActions, mapGetters, mapState } from 'vuex'
import cytoscape from 'cytoscape'
import cxtmenu from 'cytoscape-cxtmenu'
import fcose from 'cytoscape-fcose'
import cola from 'cytoscape-cola'

import { chartTheme, mapFont, markerPoints, seriesIdentity } from '../components/charts/theme'
import SectionGuide from '../components/guide/SectionGuide.vue'
import HelpTooltip from '../components/help/HelpTooltip.vue'
import UiProse from '../components/help/UiProse.vue'
import MapGlyph from '../components/MapGlyph.vue'
import LoadState from '../components/page/LoadState.vue'
import ProvenanceMark from '../components/page/ProvenanceMark.vue'
import SystemView from '../components/SystemView.vue'
import RecoveryLedger from '../components/map/RecoveryLedger.vue'
import WorldTags from '../components/notebook/WorldTags.vue'
import countFormat from '../mixins/count-format'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import loadState from '../mixins/load-state'
import persistedView, { oneOf } from '../mixins/persisted-view'
import recoveryLedger, { RECOVERY_INPUTS, RECOVERY_LABELS } from '../mixins/recovery-ledger'
import worldTags, { tagFilterView } from '../mixins/world-tags'
import { MAP_TOPICS } from '../utilities/guide/map'
import { activeAppearance, MAP_MENU } from '../utilities/appearance'
import { fontRoles, whenFontsReady } from '../utilities/appearance-font'
import { glyphFace } from '../utilities/glyph-faces'
import { linkTo, place, queryId } from '../utilities/deep-links'
import { FEATURES } from '../utilities/features'
import { gridLayout, GRID_LAYOUT_DEFAULTS, layoutQuality } from '../utilities/grid-layout'
import { brokenBoundary, loadJumpPoints } from '../utilities/jump-graph'
import { buoyCoverage, loadOwnBuoys } from '../utilities/jump-infrastructure'
import { allLoaded, tracked } from '../utilities/load-tracking'
import { bordersBox, borderTint, drawBorders, groupBorders, placeLabels, showsLabels } from '../utilities/map-borders'
import { drawBackdrop, drawGrid, drawLegend, exportComposition, imageLimit, legendLayout, LEGEND_MIN_WIDTH } from '../utilities/map-export'
import { allBandCounts, bandBasisNote, bestBandIndex, bodiesByCost, COLONY_COST_BANDS, constructBonus, CONTACT_ORDER, contactIdentity, dangerFlag, legendCounts, loadHabitability, loadMapFeatures, NO_FEATURES, protectionText, ruinInstallations, ruinState } from '../utilities/map-features'
import { loadGroundFormations, roleTotals } from '../utilities/ground-formations'
import { COLONY_FULL_MILLIONS, colonyFillPercent, colonyPopulation, discoveredAtStart, discoveredDate, discoveryAsOf, discoveryRange, discoveryShade, discoveryYearText, farthestOf, galacticDistance, galacticPosition, jumpsFromOrigin, jumpsTo, kmFromOrigin, linkDistance, markerSize, populationText, straightShare, surveyPercent, surveyShare, travelLength } from '../utilities/map-figures'
import { gridDotColor, hierarchyView, HIERARCHY_LEVELS, labelInk, labelMinPx, linkStyle } from '../utilities/map-hierarchy'
import { createMinimap, wheelZoom } from '../utilities/map-minimap'
import { placeUnplaced } from '../utilities/map-placement'
import { positionsSql, savePositions } from '../utilities/map-positions'
import { jumpPointPlaces } from '../utilities/places'
import { failureWords, isAvailable, isUnlearnt, valueOrNull } from '../utilities/provenance'
import { OBSERVATION_PURPOSE, OBSERVATION_RULE } from '../utilities/recovery-ledger'
import { REMOTE_LEGEND, remoteSystems, ROLE_OPTIONS, rolesView, systemText } from '../utilities/remote-formations'
import { ALL_TAGS } from '../utilities/world-tags'

cytoscape.use(cxtmenu)
cytoscape.use(cola)
cytoscape.use(fcose)

const INPUT_LABELS = {
  systems: 'the known systems',
  jumpPoints: 'the jump points',
  sectors: 'the sectors',
  aliens: 'the known alien races',
  features: 'what the map can mark',
  groundFormations: 'the ground formations',
  buoys: 'the jump point buoys',
  ...RECOVERY_LABELS,
}
// The reads behind the recovery ledger feed the ledger alone.
const CORE_INPUTS = Object.keys(INPUT_LABELS).filter((key) => !RECOVERY_INPUTS.includes(key))

const LAYERS = [
  { value: 'geological', text: 'Geological survey' },
  { value: 'gravitational', text: 'Gravitational survey' },
  { value: 'colonies', text: 'Colonies' },
  { value: 'habitability', text: 'Habitability' },
  { value: 'stars', text: 'Star type' },
  { value: 'sectors', text: 'Sectors' },
  { value: 'control', text: 'Alien control' },
  { value: 'groups', text: 'Clusters' },
  { value: 'jumps', text: 'Jumps from a system' },
  { value: 'travel', text: 'Travel from a system' },
  { value: 'discovery', text: 'Discovery era' },
]

// The Star type layer's groups for a system's primary star, the first that fits it: by its size for the giants, else by its spectral class. A group's colour is its entry in the page's `colors.stars`.
const GIANT_SIZES = new Set(['III', 'II', 'Ib', 'Ia'])
const STAR_GROUPS = [
  { value: 'hole', text: 'Black hole', fits: (spectral) => spectral === 'BH' },
  { value: 'giant', text: 'Giant (Wolf-Rayet, carbon and S stars too)', fits: (spectral, size) => GIANT_SIZES.has(size) || ['WR', 'C', 'S'].includes(spectral) },
  { value: 'hot', text: 'O, B or A', fits: (spectral) => ['O', 'B', 'A'].includes(spectral) },
  { value: 'yellow', text: 'F or G', fits: (spectral) => ['F', 'G'].includes(spectral) },
  { value: 'orange', text: 'K', fits: (spectral) => spectral === 'K' },
  { value: 'red', text: 'M', fits: (spectral) => spectral === 'M' },
  { value: 'white', text: 'White dwarf', fits: (spectral) => spectral === 'D' },
  { value: 'brown', text: 'Brown dwarf (L, T or Y)', fits: (spectral) => ['L', 'T', 'Y'].includes(spectral) },
]

const starGroup = (spectral, size) => (STAR_GROUPS.find((group) => group.fits(spectral, size)) || {}).value || null

// A system's primary star by its type as the game writes it, with how many others it has.
const starText = ({ SpectralClass, SpectralNumber, SizeText, Stars }) => {
  if (!SpectralClass) {
    return null
  }

  const primary = SpectralClass === 'BH' ? 'Black hole' : `${SpectralClass}${SpectralNumber}-${SizeText}`

  return Stars > 1 ? `${primary} and ${Stars - 1} more` : primary
}

// What the borders go round: sectors, alien control, colonies, danger, stabilised networks, or the player's clusters.
const BORDER_OPTIONS = [
  { value: 'none', text: 'None' },
  { value: 'sectors', text: 'Sectors', empty: 'no sector has a system' },
  { value: 'control', text: 'Alien control', empty: 'no alien race holds a system' },
  { value: 'colonies', text: 'Colonies', empty: 'no colonies' },
  { value: 'danger', text: 'Danger', empty: 'no system has a danger rating' },
  { value: 'stabilised', text: 'Stabilised networks', empty: 'no jumps are stabilised at both ends' },
  { value: 'groups', text: 'Clusters', empty: 'no clusters (select several systems to make one)' },
]

// How long the free layouts want each link.
const LINK_LENGTHS = [
  { value: 'travel', text: 'Travel distance', hint: 'Longer where the jump points lie far out from their stars.' },
  { value: 'galactic', text: 'Galactic distance', hint: 'As far apart as the stars are in the galaxy.' },
  { value: 'auto', text: 'Automatic', hint: 'Whatever the layout settles on.' },
  { value: 'short', text: 'Short', length: 100, hint: 'Every link 100 units.' },
  { value: 'standard', text: 'Standard', length: 200, hint: 'Every link 200 units.' },
  { value: 'long', text: 'Long', length: 300, hint: 'Every link 300 units.' },
]

const ARRANGE_MODES = [
  { value: 'rebuild', text: 'Rebuild', hint: 'Lays the map out afresh from its links, turned to face the way the current map does.' },
  { value: 'tidy', text: 'Tidy', hint: 'Straightens the current map, moving each system as little as it can.' },
]

const SPACINGS = [
  { value: 100, text: '100' },
  { value: 120, text: '120' },
  { value: 140, text: '140, as the game places' },
  { value: 160, text: '160' },
]

// Arrange combines the chosen kinds: systems stay with those sharing all of them. `short` names each kind in the field when several are chosen.
const KEEP_TOGETHER = [
  { value: 'sectors', text: 'Sectors', short: 'sectors' },
  { value: 'control', text: 'Alien control', short: 'aliens' },
  { value: 'stabilised', text: 'Stabilised networks', short: 'networks' },
]

// Arrange can centre the systems with more jump points than this, the nexuses.
const NEXUS_JUMP_POINTS = 6

const LOCK_PATH = 'M12,17A2,2 0 0,0 14,15C14,13.89 13.1,13 12,13A2,2 0 0,0 10,15A2,2 0 0,0 12,17M18,8A2,2 0 0,1 20,10V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V10C4,8.89 4.9,8 6,8H7V6A5,5 0 0,1 12,1A5,5 0 0,1 17,6V8H18M12,3A3,3 0 0,0 9,6V8H15V6A3,3 0 0,0 12,3Z'
const PILLAR_PATH = 'M6,5H18A1,1 0 0,1 19,6A1,1 0 0,1 18,7H6A1,1 0 0,1 5,6A1,1 0 0,1 6,5M21,2V4H3V2H21M15,8H17V22H15V8M7,8H9V22H7V8M11,8H13V22H11V8Z'
const PYRAMID_PATH = 'M21.85 16.96H21.85L12.85 2.47C12.65 2.16 12.33 2 12 2S11.35 2.16 11.15 2.47L2.15 16.96H2.15C1.84 17.45 2 18.18 2.64 18.43L11.64 21.93C11.75 22 11.88 22 12 22S12.25 22 12.36 21.93L21.36 18.43C22 18.18 22.16 17.45 21.85 16.96M11 6.5V13.32L5.42 15.5L11 6.5M12 19.93L5.76 17.5L12 15.07L18.24 17.5L12 19.93M13 13.32V6.5L18.58 15.5L13 13.32Z'
const HURRICANE_PATH = 'M15,6.79C16.86,7.86 18,9.85 18,12C18,22 6,22 6,22C7.25,21.06 8.38,19.95 9.34,18.71C9.38,18.66 9.41,18.61 9.44,18.55C9.69,18.06 9.5,17.46 9,17.21C7.14,16.14 6,14.15 6,12C6,2 18,2 18,2C16.75,2.94 15.62,4.05 14.66,5.29C14.62,5.34 14.59,5.39 14.56,5.45C14.31,5.94 14.5,6.54 15,6.79M12,14A2,2 0 0,0 14,12A2,2 0 0,0 12,10A2,2 0 0,0 10,12A2,2 0 0,0 12,14Z'
const SKULL_CROSSBONES_PATH = 'M15.8,18.5L21.8,20.1L21.4,22L12,19.5L2.6,22L2.1,20.1L8.1,18.5L2,16.9L2.5,15L11.9,17.5L21.3,15L21.8,16.9L15.8,18.5M18,8C18,9.8 17.2,11.3 16,12.4V15H14V13.7L14,13H13V15H11V13H10V13.7L10,15H8V12.4C6.8,11.3 6,9.8 6,8A6,6 0 0,1 12,2A6,6 0 0,1 18,8M11,7.5C11,6.7 10.3,6 9.5,6C8.7,6 8,6.7 8,7.5C8,8.3 8.7,9 9.5,9C10.3,9 11,8.3 11,7.5M13,11L12,9L11,11H13M16,7.5C16,6.7 15.3,6 14.5,6C13.7,6 13,6.7 13,7.5C13,8.3 13.7,9 14.5,9C15.3,9 16,8.3 16,7.5Z'
const ALERT_PATH = 'M12,2L1,21H23M12,6L19.53,19H4.47M11,10V14H13V10M11,16V18H13V16'
const CALENDAR_PATH = 'M12 12H17V17H12V12M19 3H18V1H16V3H8V1H6V3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3M19 5V7H5V5H19M5 19V9H19V19H5Z'
const EARTH_PATH = 'M17.9,17.39C17.64,16.59 16.89,16 16,16H15V13A1,1 0 0,0 14,12H8V10H10A1,1 0 0,0 11,9V7H13A2,2 0 0,0 15,5V4.59C17.93,5.77 20,8.64 20,12C20,14.08 19.2,15.97 17.9,17.39M11,19.93C7.05,19.44 4,16.08 4,12C4,11.38 4.08,10.78 4.21,10.21L9,15V16A2,2 0 0,0 11,18M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2Z'
const SHIELD_PATH = 'M12,1L3,5V11C3,16.55 6.84,21.74 12,23C17.16,21.74 21,16.55 21,11V5L12,1Z'
const ROCKET_PATH = 'M20 22L16.14 20.45C16.84 18.92 17.34 17.34 17.65 15.73L20 22M7.86 20.45L4 22L6.35 15.73C6.66 17.34 7.16 18.92 7.86 20.45M12 2C12 2 17 4 17 12C17 15.1 16.25 17.75 15.33 19.83C15 20.55 14.29 21 13.5 21H10.5C9.71 21 9 20.55 8.67 19.83C7.76 17.75 7 15.1 7 12C7 4 12 2 12 2M12 12C13.1 12 14 11.1 14 10C14 8.9 13.1 8 12 8C10.9 8 10 8.9 10 10C10 11.1 10.9 12 12 12Z'
const CRANE_PATH = 'M20,6V5A1,1 0 0,0 19,4H9V3H6V4H5V6H6V15H5V13H3V15H2V17H3V21H5V17H10V21H12V19.92L12,17H13V15H12V13H10V15H9V6H17V10.62C16.53,10.79 16.19,11.23 16.19,11.76C16.19,12.2 16.43,12.6 16.8,12.82V14H17.42C17.76,14 18.03,14.28 18.03,14.62C18.03,14.96 17.76,15.24 17.42,15.24C17.2,15.24 17,15.12 16.89,14.93C16.71,14.64 16.34,14.54 16.05,14.71C15.75,14.87 15.65,15.25 15.82,15.55C16.15,16.11 16.76,16.47 17.42,16.47C18.43,16.47 19.26,15.64 19.26,14.62C19.26,13.84 18.76,13.14 18.03,12.88V12.82C18.41,12.6 18.65,12.2 18.65,11.76C18.65,11.3 18.38,10.91 18,10.7V6H20M8,13.66L7,14.66V13.24L8,12.24V13.66M8,10.71L7,11.71V10.29L8,9.29V10.71M7,8.71V7.29L8,6.29V7.71L7,8.71Z'
const MAP_MARKER_PATH = 'M12,11.5A2.5,2.5 0 0,1 9.5,9A2.5,2.5 0 0,1 12,6.5A2.5,2.5 0 0,1 14.5,9A2.5,2.5 0 0,1 12,11.5M12,2A7,7 0 0,0 5,9C5,14.25 12,22 12,22C12,22 19,14.25 19,9A7,7 0 0,0 12,2Z'
const RADAR_PATH = 'M19.07,4.93L17.66,6.34C19.1,7.79 20,9.79 20,12A8,8 0 0,1 12,20A8,8 0 0,1 4,12C4,7.92 7.05,4.56 11,4.07V6.09C8.16,6.57 6,9.03 6,12A6,6 0 0,0 12,18A6,6 0 0,0 18,12C18,10.34 17.33,8.84 16.24,7.76L14.83,9.17C15.55,9.9 16,10.9 16,12A4,4 0 0,1 12,16A4,4 0 0,1 8,12C8,10.14 9.28,8.59 11,8.14V10.28C10.4,10.63 10,11.26 10,12A2,2 0 0,0 12,14A2,2 0 0,0 14,12C14,11.26 13.6,10.62 13,10.28V2H12A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12C22,9.24 20.88,6.74 19.07,4.93Z'
const FLAG_PATH = 'M14.4,6L14,4H5V21H7V14H12.6L13,16H20V6H14.4Z'
const TAG_PATH = 'M3,3H11L21,13L13,21L3,11ZM7.5,6A1.5,1.5 0 1,0 7.5,9A1.5,1.5 0 1,0 7.5,6Z'
const BUOY_PATH = 'M12,2A10,10 0 1,1 12,22A10,10 0 1,1 12,2ZM12,7A5,5 0 1,0 12,17A5,5 0 1,0 12,7ZM12,10.5A1.5,1.5 0 1,1 12,13.5A1.5,1.5 0 1,1 12,10.5Z'
// MDI draws these two off the middle of their square, the crane to the left and the flag to the lower right.
const CRANE_OFFSET = [1, 0]
const FLAG_OFFSET = [-0.5, -0.5]

// How the race regards an alien contact, as a shape inside the contact's disc besides its colour: a cross for hostile, a question mark for a race not yet identified, a bar for neutral, a tick for friendly, a star for allied, a dot for civilian. They are drawn on the map and in its legend, so the relationships tell apart without colour.
const CONTACT_PATHS = {
  hostile: 'M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z',
  unknown: 'M10,19H13V22H10V19M12,2C17.35,2.22 19.68,7.62 16.5,11.67C15.67,12.67 14.33,13.33 13.67,14.17C13,15 13,16 13,17H10C10,15.33 10,13.92 10.67,12.92C11.33,11.92 12.67,11.33 13.5,10.67C15.92,8.43 15.32,5.26 12,5A3,3 0 0,0 9,8H6A6,6 0 0,1 12,2Z',
  neutral: 'M19,13H5V11H19V13Z',
  friendly: 'M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z',
  allied: 'M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.63L12,2L9.19,8.63L2,9.24L7.45,13.97L5.82,21L12,17.27Z',
  civilian: 'M12,8A4,4 0 0,1 16,12A4,4 0 0,1 12,16A4,4 0 0,1 8,12A4,4 0 0,1 12,8Z',
}

// What Show adds to the map: glyphs round a system's marker, or lines under its name. `short` names each mark in the tracker's title when several are on. In the tracker a mark is a disc with its icon `path`, filled in the `colors` entry its glyphs take, or hollow for the lines under the name; `offset` centres an icon MDI draws off the middle of its square (see MapGlyph).
const MARKS = [
  { value: 'habitable', text: 'Habitable worlds', short: 'habitable worlds', place: 'glyph', path: EARTH_PATH, color: 'colony' },
  { value: 'ruins', text: 'Ruins', short: 'ruins', place: 'glyph', path: PILLAR_PATH, color: 'ruins' },
  { value: 'constructs', text: 'Ancient constructs', short: 'constructs', place: 'glyph', path: PYRAMID_PATH, color: 'construct' },
  { value: 'rifts', text: 'Aether rifts', short: 'rifts', place: 'glyph', path: HURRICANE_PATH, color: 'rift' },
  { value: 'wrecks', text: 'Wrecks', short: 'wrecks', place: 'glyph', path: SKULL_CROSSBONES_PATH, color: 'ring' },
  { value: 'ships', text: 'Ships', short: 'ships', place: 'glyph', path: ROCKET_PATH, color: 'yours' },
  { value: 'shipyards', text: 'Shipyards', short: 'shipyards', place: 'glyph', path: CRANE_PATH, color: 'yours', offset: CRANE_OFFSET },
  { value: 'waypoints', text: 'Waypoints', short: 'waypoints', place: 'glyph', path: MAP_MARKER_PATH, color: 'yours' },
  { value: 'remote', text: 'Remote ground formations', short: 'remote formations', place: 'glyph', path: SHIELD_PATH, color: 'yours' },
  { value: 'contacts', text: 'Alien contacts now', short: 'contacts', place: 'glyph', path: RADAR_PATH, color: 'danger' },
  { value: 'flags', text: 'System flags', short: 'flags', place: 'glyph', path: FLAG_PATH, color: 'ring', offset: FLAG_OFFSET },
  { value: 'tags', text: 'Tagged bodies', short: 'tagged bodies', place: 'glyph', path: TAG_PATH, color: 'yours' },
  { value: 'buoys', text: 'Buoyed jump points', short: 'buoyed points', place: 'glyph', path: BUOY_PATH, color: 'yours' },
  { value: 'danger', text: 'Danger and protection', short: 'danger', place: 'line', path: ALERT_PATH, offset: [0, 0.5] },
  { value: 'discovered', text: 'Discovery date', short: 'discovery', place: 'line', path: CALENDAR_PATH, offset: [0, 1] },
]

const MARK_HEADERS = { glyph: 'Round the marker', line: 'Under the name' }

const MARK_GROUPS = Object.keys(MARK_HEADERS).map((place) => ({ place, header: MARK_HEADERS[place], marks: MARKS.filter((mark) => mark.place === place) }))

// The rule behind what a mark shows, for the marks that work a figure out (utilities/map-figures.js, map-features.js); the others show stored rows as they are.
const MARK_RULES = { habitable: 'map.bodiesByCost', ruins: 'map.ruinState', danger: 'map.dangerFlag', discovered: 'map.discoveredDate' }

const PHASES = {
  stress: 'Spreading the systems out',
  place: 'Putting them on the grid',
  improve: 'Untangling the links',
}

// Arrange works in slices this long, handing the browser a turn between them to draw.
const SLICE_MS = 12

// Glyphs sit on a ring just outside the marker's rim, 16 units across with a 12 unit icon, so a marker with any has this much more room on every side.
const GLYPH_RADIUS = 8
const GLYPH_RING = 10
const MARK_ROOM = 20
// Where the glyphs go round the marker, a place for each kind, in degrees clockwise from the top: the left first, then over the top and down the right, clear of the name below; only a system with every kind takes the last, at the lower left. The count of habitable worlds has its own place at the top right, BADGE_ANGLE, which the others leave free.
const GLYPH_ANGLES = [300, 330, 270, 0, 240, 60, 90, 120, 210, 150, 180]
const BADGE_ANGLE = 30
// The name sits 5 units under the marker, where the last place of GLYPH_ANGLES (180 degrees, straight down) puts a glyph: a system that uses that place moves its name below the glyph.
const LABEL_GAP = 5
const labelGapOf = (glyphs, unit) => (glyphs.filter((glyph) => glyph.angle === undefined).length >= GLYPH_ANGLES.length ? LABEL_GAP + Math.ceil((GLYPH_RING + GLYPH_RADIUS) * unit) - 3 : LABEL_GAP)

// A new task as soon as the browser has had its turn. Unlike an animation frame, it still comes in a hidden or minimised window, so an Arrange carries on there.
const nextTask = () => new Promise((resolve) => {
  const channel = new MessageChannel()

  channel.port1.onmessage = () => resolve()
  channel.port2.postMessage(null)
})

// The map as the player left it, per campaign and race: places with any unsaved moves, the view and the selection. Coming back to the page, by the back arrow, the trail or a link, picks it up again.
const keptMaps = new Map()

const samePlace = (a, b) => Math.round(a.x) === Math.round(b.x) && Math.round(a.y) === Math.round(b.y)

// `hex` laid over `background` at `alpha`, as an opaque colour: cytoscape takes no alpha in a colour.
const blend = (hex, background, alpha) => {
  const channels = (value) => [1, 3, 5].map((start) => parseInt(value.slice(start, start + 2), 16))
  const top = channels(hex)
  const bottom = channels(background)

  return `#${top.map((channel, i) => Math.round(channel * alpha + bottom[i] * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`
}

const rgba = (hex, alpha) => `rgba(${[1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(', ')}, ${alpha})`

// The broken rings round empty systems (dots), and comets-only ones or those whose state the layer can't tell (dashes). Cytoscape's own dotted border puts dots one unit apart, which blur into a plain ring as soon as the map is zoomed out. These are drawn as dash patterns instead, `dash` long with `gap` between at zoom 1, and at least `least` of them round a system.
const RING_DOTS = { dash: 0, gap: 6, least: 8 }
const RING_DASHES = { dash: 7, gap: 4, least: 6 }

// Below RING_ZOOM the rings grow thicker and their gaps wider so they still show on screen. They grow in these steps, rather than smoothly, so zooming restyles the map only now and then.
const RING_ZOOM = 0.6
const RING_SCALES = [1, 1.25, 1.5, 2, 2.5, 3, 4]

const ringScaleAt = (zoom) => RING_SCALES.find((scale) => scale >= RING_ZOOM / zoom) || RING_SCALES[RING_SCALES.length - 1]

// A wheel or pinch zoom restyles the markers once it has paused this long, the pause after which cytoscape too counts a wheel zoom as over.
const ZOOM_PAUSE_MS = 150
// Cytoscape keeps a picture of the whole map to pan and zoom with. It makes that picture only while drawing, and not within a quarter second of the systems changing, so the map draws one more frame once it has been quiet this long.
const SETTLE_MS = 300

const ringPatterns = new Map()

// A whole number of dashes round the ring, so none is cut short where the ring starts and ends.
const ringPattern = (size, scale, { dash, gap, least }) => {
  const key = `${size}|${scale}|${dash}|${gap}|${least}`

  // Cytoscape skips a function-mapped property when its value has the same identity. Reusing the pattern also avoids reparsing unchanged rings when another marker property changes.
  if (!ringPatterns.has(key)) {
    const around = Math.PI * size
    const period = around / Math.max(least, Math.round(around / ((dash + gap) * scale)))

    ringPatterns.set(key, [(period * dash) / (dash + gap), (period * gap) / (dash + gap)])
  }

  return ringPatterns.get(key)
}

const markerImages = new Map()
// The text size, family and face the images in `markerImages` were drawn for. Each image with a count carries the whole face, so the images of a typeface or size no longer in force are dropped when another is drawn.
let markerKind = null

// A clear pixel, for a marker with nothing over its fill. Cytoscape restyles a node without an image each time it draws it, which throws away the picture of the whole map it keeps for panning and zooming, so every frame would draw each system and link again.
const CLEAR_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

// What a marker carries over its fill: `spots` small dots round the rim (unexplored jump points, or bodies with ground survey potential), a lock on a pinned system, and `glyphs` round the outside (`{ key, path, offset, color, hollow }`, or a count as `text` at its own `angle`), which the image then has MARK_ROOM for on every side.
// `type` is `{ family, scale, face }`: the CSS family list the glyphs' counts are written in (the `svg` role of utilities/appearance-font.js), the text size, which scales a glyph with its disc, ring and room, and the data URI of the bold face a bundled family brings (null for a system family, which the image finds by its name).
const markerImage = (size, spots, color, pinned, glyphs, surface, type) => {
  if (!spots && !pinned && !glyphs.length) {
    return CLEAR_IMAGE
  }

  const kind = `${type.scale}|${type.family}|${type.face ? 'face' : ''}`

  if (kind !== markerKind) {
    markerImages.clear()
    markerKind = kind
  }

  const key = `${size}|${spots}|${color}|${pinned}|${glyphs.map((glyph) => glyph.key).join(',')}|${surface}|${glyphs.length ? `${type.scale}|${glyphs.some((glyph) => glyph.text) ? `${type.family}|${type.face ? 'face' : ''}` : ''}` : ''}`

  if (!markerImages.has(key)) {
    const unit = type.scale
    const room = glyphs.length ? MARK_ROOM * unit : 0
    const radius = GLYPH_RADIUS * unit
    const centre = size / 2 + room
    const width = size + 2 * room
    let content = ''

    for (let i = 0; i < spots; i += 1) {
      const radius = size / 2 - 4 + 3 * Math.floor(i / 11)
      const angle = (32 * i * Math.PI) / 180

      content += `<circle cx="${centre + radius * Math.sin(angle)}" cy="${centre - radius * Math.cos(angle)}" r="3" fill="${color}" />`
    }

    if (pinned) {
      const lock = size / 3

      content += `<g transform="translate(${centre - lock / 2}, ${centre - lock / 2}) scale(${lock / 24})"><path fill="black" stroke="black" stroke-width="3" d="${LOCK_PATH}" /><path fill="white" d="${LOCK_PATH}" /></g>`
    }

    const stack = (type.face ? `ae-glyph, ${type.family}` : type.family).replace(/"/g, "'")
    let next = 0

    glyphs.forEach((glyph) => {
      const degrees = glyph.angle === undefined ? GLYPH_ANGLES[next++] : glyph.angle

      if (degrees === undefined) {
        return
      }

      const angle = (degrees * Math.PI) / 180
      const x = centre + (size / 2 + GLYPH_RING * unit) * Math.sin(angle)
      const y = centre - (size / 2 + GLYPH_RING * unit) * Math.cos(angle)
      const icon = radius - 2 * unit
      const scale = (2 * icon) / 24
      const [dx, dy] = glyph.offset || [0, 0]
      const ink = glyph.hollow ? glyph.color : surface

      content += `<circle cx="${x}" cy="${y}" r="${radius}" fill="${glyph.hollow ? surface : glyph.color}" stroke="${glyph.hollow ? glyph.color : surface}" stroke-width="${1.5 * unit}" />`
      content += glyph.text ? `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="${stack}" font-weight="700" font-size="${[11, 9, 7][Math.min(glyph.text.length, 3) - 1] * unit}" fill="${ink}">${glyph.text}</text>` : `<path transform="translate(${x - icon + dx * scale}, ${y - icon + dy * scale}) scale(${scale})" fill="${ink}" d="${glyph.path}" />`
    })

    markerImages.set(key, `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}" viewBox="0 0 ${width} ${width}">${type.face && glyphs.some((glyph) => glyph.text) ? `<style>@font-face{font-family:ae-glyph;font-weight:700;src:url(${type.face}) format('woff2')}</style>` : ''}${content}</svg>`)}`)
  }

  return markerImages.get(key)
}

// How far along a whole Arrange is, from the phase the layout reports.
const overallProgress = (mode, { phase, progress }) => {
  if (mode === 'tidy') {
    return phase === 'place' ? 0.1 * progress : 0.1 + 0.9 * progress
  }

  return phase === 'stress' ? 0.15 * progress : phase === 'place' ? 0.15 + 0.1 * progress : 0.25 + 0.75 * progress
}

// What Arrange starts from: the grid layout's defaults, nothing kept together and no nexus centring.
const ARRANGE_DEFAULTS = { mode: GRID_LAYOUT_DEFAULTS.mode, spacing: GRID_LAYOUT_DEFAULTS.spacing, diagonals: GRID_LAYOUT_DEFAULTS.diagonals, keepTogether: [], nexuses: false }

export default {
  name: 'MapPage',
  components: { HelpTooltip, LoadState, MapGlyph, ProvenanceMark, RecoveryLedger, SectionGuide, SystemView, UiProse, WorldTags },
  deferRaceLink: true,
  mixins: [
    countFormat,
    deepLink,
    guideTopics,
    loadState(INPUT_LABELS),
    persistedView({
      layer: { key: 'mapLayer', default: 'geological', scope: 'race' },
      // A saved choice the map no longer offers falls back to none.
      borders: { key: 'mapBorders', default: 'none', scope: 'race', valid: oneOf(BORDER_OPTIONS.map((option) => option.value)) },
      linkLength: { key: 'mapLinkLength', default: 'travel', scope: 'race' },
      // Keep together holds a list of what to keep together; an older single choice is dropped.
      arrange: {
        key: 'mapArrange',
        default: ARRANGE_DEFAULTS,
        scope: 'race',
        normalise: (stored) => (stored !== null && typeof stored === 'object' ? { ...ARRANGE_DEFAULTS, ...stored, keepTogether: Array.isArray(stored.keepTogether) ? stored.keepTogether : [] } : undefined),
      },
      pinned: { key: 'mapPinned', default: [], scope: 'race' },
      // The player's clusters, each a list of SystemIDs: systems Arrange keeps together. The code and the stored settings (mapGroups, and `groups` in mapLayer and mapBorders) call them groups.
      groups: { key: 'mapGroups', default: [], scope: 'race' },
      locked: { key: 'mapLocked', default: false, scope: 'race' },
      // Marks the map no longer offered are dropped.
      marks: { key: 'mapMarks', default: [], scope: 'race', normalise: (stored) => (Array.isArray(stored) ? stored.filter((value) => MARKS.some((mark) => mark.value === value)) : undefined) },
      // Show can leave the systems it marks nothing at faint.
      dimUnmarked: { key: 'mapDim', default: false, scope: 'race' },
      // How strongly the secondary marks are drawn (utilities/map-hierarchy.js), shared with the system view and the charts.
      hierarchy: hierarchyView,
      backdrop: { key: 'mapBackdrop', default: 'solid', valid: oneOf(['solid', 'horsehead']) },
      // The roles of the remote ground formations the map marks (utilities/remote-formations.js), shared with Survey Progress.
      remoteRoles: rolesView,
      // The tag the map is filtered to (mixins/world-tags.js), shared with the Notebook's tags but kept under a key of its own.
      tagFilter: tagFilterView('mapTagFilter'),
      // The choices of the recovery ledger's lists.
      recoveryPlace: { key: 'mapRecoveryPlace', default: 'all', scope: 'race', valid: oneOf(['all', 'lifepod', 'wreck']) },
      recoveryOwner: { key: 'mapRecoveryOwner', default: 'all', scope: 'race', valid: oneOf(['all', 'own', 'foreign']) },
      recoveryStatusFilter: { key: 'mapRecoveryStatus', default: 'all', scope: 'race', valid: oneOf(['all', 'pending', 'acknowledged', 'personal']) },
    }),
    worldTags,
    recoveryLedger,
  ],
  data() {
    return {
      guideTopics: MAP_TOPICS,
      // The node and zoom of a centring that is running, else null; frozen, so Vue does not walk the graph element it holds.
      centring: null,
      // Set once the first reads are in, so the map stays up while the page reads a changed save.
      loaded: false,

      // The Discovery era's As of: the last year it shows the race's finds through, or null for all of them.
      discoveryYear: null,

      foundId: null,
      findText: null,
      selectedIds: [],
      // The SystemID, as a string, of the system a link names, selected once the map has built it.
      pendingFocus: null,
      // The WarpPointID of the jump point a link selected in the system of the panel, or null; it counts only once the panel's system has that point charted (`selectedPoint`).
      pointId: null,
      arrangeMenu: false,

      busy: null,
      phase: null,
      progress: 0,
      quality: null,
      before: null,
      movedIds: [],

      saveDialog: false,
      saving: false,
      // Save positions makes an SQL file to apply by hand instead of writing to the save (utilities/features.js).
      positionsAsSqlFile: FEATURES.positionsAsSqlFile,
      systemDialog: false,
      systemViewId: null,

      // The bold face of the bundled family in force as a data URI, for the counts drawn in marker images: `{ family, uri }`, or null for a family the images find by its name.
      glyphFace: null,

      layers: LAYERS,
      borderOptions: BORDER_OPTIONS,
      linkLengths: LINK_LENGTHS,
      arrangeModes: ARRANGE_MODES,
      spacings: SPACINGS,
      keepTogetherOptions: KEEP_TOGETHER,
      markGroups: MARK_GROUPS,
      hierarchyLevels: HIERARCHY_LEVELS,
      backdropImage: null,
      backdropMissing: false,

      recoveryDialog: false,
      recoveryPurpose: OBSERVATION_PURPOSE,
      recoveryRule: OBSERVATION_RULE,

      linkTo,
      place,
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'StartYear', 'GameTime']),
    ...mapState('empires', ['games']),
    arrangeRequested() {
      return this.$route.query.find === 'map.arrange' && this.loaded && this.systemRows.length > 0 && !this.busy
    },

    // The reads behind the ledger feed the ledger alone: the page never waits for them, and a failure of one is shown in the ledger.
    failedInputs() {
      return CORE_INPUTS.filter((key) => this.loadErrors[key])
    },

    inputsLoaded() {
      return allLoaded(this.loadErrors, CORE_INPUTS)
    },

    // The selected race's title, from the empire list the rail and Settings read it from.
    raceTitle() {
      const game = this.games.find((entry) => entry.GameID === this.GameID)
      const race = game && game.Races.find((entry) => entry.RaceID === this.RaceID)

      return race ? race.RaceTitle : ''
    },

    // The file dialog's copy, with DB Browser for SQLite linked.
    positionsFileProse() {
      return `Aurora Electrons does not change the save. The file holds the positions of the ${this.movedIds.length} moved ${this.movedIds.length === 1 ? 'system' : 'systems'}, rounded to whole units. Apply it with Aurora closed, using [[link:https://sqlitebrowser.org/|DB Browser for SQLite]]; the guide of the map's toolbar lists the steps.`
    },

    // What the guide's copy depends on: Save positions writes to the save, or makes an SQL file.
    guideState() {
      return { positionsAsSqlFile: this.positionsAsSqlFile }
    },

    // The appearance in force: a switch of preset, light to dark or between two darks, restyles the graph (the `appearance.key` watcher).
    appearance() {
      return activeAppearance()
    },

    theme() {
      return chartTheme(this.appearance)
    },

    // The typeface and text size in force (utilities/appearance-font.js): the labels of the graph, the names beside the borders and the counts in the glyphs follow them.
    roles() {
      return fontRoles()
    },

    typeface() {
      return mapFont(this.roles)
    },

    // The links' colour and width at the level of the hierarchy.
    linkLook() {
      return linkStyle(this.hierarchy, this.theme)
    },

    backdropLimit() {
      return imageLimit(this.appearance, this.hierarchy)
    },

    showBackdrop() {
      return this.backdrop === 'horsehead' && this.backdropLimit > 0
    },

    // Use the very element the stage loaded. Pending and failed loads keep the solid scene, including the grid.
    backdropLayer() {
      return this.showBackdrop && this.backdropImage ? { element: this.backdropImage, opacity: this.backdropLimit } : null
    },

    borderTint() {
      return borderTint(this.appearance, this.backdropLayer)
    },

    stageStyle() {
      if (this.backdropLayer) {
        return { backgroundImage: 'none' }
      }

      return { '--map-grid': gridDotColor(this.hierarchy, { border: this.appearance.surfaces.border, background: this.appearance.surfaces.background }) }
    },

    // What the PNG takes from the screen's state besides the picture of the graph: the hierarchy, background, grid, names and legend (utilities/map-export.js).
    composition() {
      return exportComposition({ hierarchy: this.hierarchy, appearance: this.appearance, theme: this.theme, image: this.backdropLayer, legendRows: this.legendRows, asOf: this.discoveryAsOf && this.discoveryAsOf.text, iconPaths: { 'mdi-lock': LOCK_PATH } })
    },

    colors() {
      const { categorical, inkMuted, surface, ink, primary } = this.theme
      const { contacts, survey, habitability } = this.appearance
      const [blue, orange, green, amber, pink, , violet, red] = categorical
      const outpost = blend(blue, surface, 0.35)

      return {
        done: this.layer === 'colonies' ? blue : survey.done,
        left: this.layer === 'colonies' ? outpost : survey.left,
        ground: survey.ground,
        unexplored: survey.unexplored,
        colony: blue,
        outpost,
        none: blend(inkMuted, surface, 0.3),
        ring: inkMuted,
        ink,
        surface,
        primary,
        link: this.linkLook.color,
        gate: violet,
        danger: red,
        ruins: amber,
        construct: green,
        rift: pink,
        discovery: orange,
        yours: violet,
        // Alien contacts by how the race regards their race.
        contacts,
        // Habitability's shades, the best band first.
        bands: [habitability.band, blend(habitability.band, surface, 0.55), blend(habitability.band, surface, 0.25)],
        stars: { hole: violet, giant: green, hot: blue, yellow: amber, orange, red, white: blend(blue, '#ffffff', 0.35), brown: blend(orange, '#000000', 0.6) },
      }
    },

    // The key of the race's own values and of the kept map: the campaign the open save belongs to and the race. Null until the recorder has settled the save to a campaign (and again while the next copy of the save is read), so nothing is kept or restored then.
    settingsPrefix() {
      return this.$store.getters.racePrefix
    },

    systemRows() {
      return this.systems.map((system) => ({
        id: String(system.SystemID),
        SystemID: system.SystemID,
        Name: system.Name,
        Xcor: system.Xcor,
        Ycor: system.Ycor,
        SectorID: system.SectorID || null,
        ControlRaceID: system.ControlRaceID || null,
        DiscoveredTime: system.DiscoveredTime,
        galactic: galacticPosition(system),
        bodies: system.Bodies || 0,
        surveyedBodies: system.SurveyedBodies || 0,
        cometsOnly: system.Bodies > 0 && !system.Planets && system.Comets === system.Bodies,
        groundSurveys: system.GroundSurveys || 0,
        locations: system.Locations || 0,
        surveyedLocations: system.SurveyedLocations || 0,
        colonies: system.Colonies || 0,
        // Millions of people, null where a colony there has no stored population.
        population: colonyPopulation(system),
        capital: Boolean(system.Capital),
        danger: system.DangerRating,
        stars: system.Stars || 0,
        starGroup: starGroup(system.SpectralClass, system.SizeText),
        star: starText(system),
        flags: [system.NoAutoRoute && 'Auto-routing blocked', system.MilitaryRestrictedSystem && 'Military restricted', system.MineralSearchFlag && 'Mineral search flagged'].filter(Boolean),
        size: markerSize(system.Colonies || 0, colonyPopulation(system)),
      }))
    },

    rowById() {
      return Object.fromEntries(this.systemRows.map((row) => [row.id, row]))
    },

    capitalId() {
      const capital = this.systemRows.find((row) => row.capital) || this.systemRows[0]

      return capital ? capital.id : null
    },

    // One link per pair of systems joined by a jump point the race has explored from either side, stabilised at either end; and per system, the charted jump points still unexplored.
    links() {
      // Read the computed inputs once: every this.rowById read inside the loops collects its dependencies again.
      const { jumpPoints, rowById } = this
      const byId = Object.fromEntries(jumpPoints.map((jumpPoint) => [jumpPoint.WarpPointID, jumpPoint]))
      const links = new Map()
      const unexplored = {}

      jumpPoints.forEach((jumpPoint) => {
        const from = String(jumpPoint.SystemID)
        const partner = byId[jumpPoint.WPLink]

        if (!partner || !(jumpPoint.Explored || partner.Explored)) {
          if (jumpPoint.Explored === 0) unexplored[from] = (unexplored[from] || 0) + 1

          return
        }

        const to = String(partner.SystemID)

        if (from === to || !rowById[from] || !rowById[to]) {
          return
        }

        const key = from < to ? `${from}-${to}` : `${to}-${from}`

        if (!links.has(key)) {
          links.set(key, { id: `link-${key}`, source: from, target: to, gateSource: false, gateTarget: false, points: [] })
        }

        const link = links.get(key)

        if (jumpPoint.JumpGateStrength > 0) {
          link[link.source === from ? 'gateSource' : 'gateTarget'] = true
        }

        link.points.push(jumpPoint)
      })

      const list = [...links.values()].map(({ points, ...link }) => {
        const distance = linkDistance(points)
        const galactic = galacticDistance(rowById[link.source].galactic, rowById[link.target].galactic)

        return {
          ...link,
          gate: link.gateSource && link.gateTarget ? 'both' : link.gateSource ? 'source' : link.gateTarget ? 'target' : 'none',
          distance,
          // From star to star through the jump point, in billions of km, as the free layouts want it.
          travel: travelLength(distance),
          galactic: valueOrNull(galactic),
        }
      })

      return { list, unexplored }
    },

    linkPairs() {
      return this.links.list.map((link) => [link.source, link.target])
    },

    neighbours() {
      const neighbours = {}

      const add = (from, to) => {
        neighbours[from] = neighbours[from] || []
        neighbours[from].push(to)
      }

      this.links.list.forEach(({ source, target }) => {
        add(source, target)
        add(target, source)
      })

      return neighbours
    },

    hops() {
      return this.capitalId ? jumpsFromOrigin(this.capitalId, this.neighbours) : {}
    },

    // The one system selected, else the capital: where Jumps and Travel measure from, and what the centre button centres on.
    originId() {
      return this.panelSystem ? this.panelSystem.id : this.capitalId
    },

    centreLabel() {
      return this.panelSystem ? `Centre on ${this.panelSystem.Name}` : 'Centre on the capital'
    },

    originHops() {
      const { originId } = this

      if (!originId) {
        return {}
      }

      return originId === this.capitalId ? this.hops : jumpsFromOrigin(originId, this.neighbours)
    },

    // The most jumps to a system from the origin, or null when no other system is reached.
    farthestHop() {
      return farthestOf(this.originHops)
    },

    // Distance from the origin and the number of charted jump points without usable coordinates.
    originDistances() {
      return kmFromOrigin(this.jumpPoints, this.systemRows, this.originId)
    },

    originKm() {
      return this.originDistances.km
    },

    farthestKm() {
      return farthestOf(this.originKm)
    },

    // Colony costs are worked out only while the map shows them: every body of a large galaxy takes a while.
    needsHabitability() {
      return this.layer === 'habitability' || this.marksSet.has('habitable')
    },

    // The race's habitability once it has loaded: until then the plugin keeps the last race's.
    currentHabitability() {
      const { habitability } = this

      return habitability && habitability.key === `${this.GameID}:${this.RaceID}` ? habitability : null
    },

    // What stands in for habitability while there is none to show, or null when there is.
    habitabilityNote() {
      if (!this.needsHabitability) {
        return null
      }

      if (this.loadErrors.habitability) {
        return 'Colony costs couldn\'t be worked out'
      }

      if (!this.currentHabitability) {
        return 'Working out colony costs…'
      }

      return this.currentHabitability.species ? null : 'No species of the race to work out colony costs for'
    },

    // What the colony costs lack, as a missing input names it, or null once they are worked out.
    habitabilityGap() {
      if (this.currentHabitability) {
        return this.currentHabitability.species ? null : 'a species of the race to work out colony costs for'
      }

      return this.loadErrors.habitability ? 'the colony costs, which couldn\'t be worked out' : 'the colony costs, not worked out yet'
    },

    // How many systems have each colony cost band as their best: unavailable until the costs are worked out, when every system's band is unknown rather than none.
    habitabilityCounts() {
      return legendCounts(this.currentHabitability, this.systemRows, { reason: this.habitabilityGap })
    },

    // Each system's count of bodies per band of COLONY_COST_BANDS as the race's Galaxy Map options choose it, for systems with any.
    habitableBands() {
      return this.currentHabitability ? allBandCounts(this.currentHabitability) : {}
    },

    savedPositions() {
      return Object.fromEntries(this.systemRows.map((row) => [row.id, { x: row.Xcor || 0, y: row.Ycor || 0 }]))
    },

    placement() {
      return placeUnplaced(this.systemRows, this.savedPositions, this.neighbours, this.capitalId)
    },

    // Where each system starts: as saved, with the ones the game never placed given a place.
    startPositions() {
      return this.placement.positions
    },

    unplacedIds() {
      return this.placement.unplaced
    },

    sectorById() {
      return Object.fromEntries(this.sectors.map((sector, index) => [sector.SectorCommandID, { name: sector.SectorName, color: this.theme.categorical[index % this.theme.categorical.length] }]))
    },

    // The alien races holding systems on the map, most systems first, each with a colour.
    controllers() {
      const counts = {}

      this.systemRows.forEach((row) => {
        if (this.alienControl(row)) {
          counts[row.ControlRaceID] = (counts[row.ControlRaceID] || 0) + 1
        }
      })

      const names = Object.fromEntries(this.aliens.map((alien) => [alien.AlienRaceID, alien.AlienRaceName]))

      return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([id, systems], index) => ({
        id: Number(id),
        name: names[id] || 'An unknown race',
        systems,
        color: this.theme.categorical[index % this.theme.categorical.length],
      }))
    },

    controllerById() {
      return Object.fromEntries(this.controllers.map((controller) => [controller.id, controller]))
    },

    // The parts of the map joined by jumps stabilised at both ends, each with at least one link. Sorted by size and lowest system ID so a network's name and colour don't depend on the order the save returned its systems or jump points.
    stabilisedNetworks() {
      const owner = {}
      const { categorical } = this.theme
      const parts = groupBorders(this.systemRows, this.links.list.filter((link) => link.gate === 'both'), () => owner).filter((part) => part.links.length)

      parts.forEach((part) => part.ids.sort((a, b) => Number(a) - Number(b)))
      parts.sort((a, b) => b.ids.length - a.ids.length || Number(a.ids[0]) - Number(b.ids[0]))
      parts.forEach((part, index) => {
        part.owner = { id: part.ids[0], name: `Stabilised network ${index + 1}`, color: categorical[index % categorical.length] }
      })

      return parts
    },

    stabilisedNetworkById() {
      return Object.fromEntries(this.stabilisedNetworks.flatMap((part) => part.ids.map((id) => [id, part.owner.id])))
    },

    // The groups the borders go round, in the legend's order (each `{ name, color }`, with `legend` where the legend says more than the name, and no `name` where the shapes go unnamed). Stabilised networks provide their parts too, so unstabilised shortcuts aren't drawn inside their borders.
    borderGroups() {
      if (this.borders === 'stabilised') {
        const parts = this.stabilisedNetworks

        return { owners: parts.map((part) => part.owner), parts }
      }

      if (this.borders === 'sectors') {
        return { owners: this.sectors.map((sector) => this.sectorById[sector.SectorCommandID]), ownerOf: (row) => this.sectorById[row.SectorID] }
      }

      if (this.borders === 'control') {
        return { owners: this.controllers, ownerOf: (row) => this.controllerById[row.ControlRaceID] }
      }

      if (this.borders === 'groups') {
        return { owners: this.groupOwners, ownerOf: (row) => this.groupOwners[this.groupOf[row.id]] }
      }

      if (this.borders === 'colonies') {
        const owner = { name: null, legend: 'Systems with colonies', color: this.colors.colony }

        return { owners: [owner], ownerOf: (row) => (row.colonies ? owner : null) }
      }

      if (this.borders === 'danger') {
        const owner = { name: 'Danger', legend: 'Systems with a danger rating', color: this.colors.danger }

        return { owners: [owner], ownerOf: (row) => (row.danger > 0 ? owner : null) }
      }

      return { owners: [], ownerOf: () => null }
    },

    // The shapes the borders draw: each group's systems, split where its own links don't join them.
    borderParts() {
      if (this.borders === 'none') {
        return []
      }

      return this.borderGroups.parts || groupBorders(this.systemRows, this.links.list, this.borderGroups.ownerOf)
    },

    // The legend's entries for the borders: each group with a shape on the map, and its systems.
    borderLegend() {
      const systems = new Map()

      this.borderParts.forEach((part) => systems.set(part.owner, (systems.get(part.owner) || 0) + part.ids.length))

      return this.borderGroups.owners.filter((owner) => systems.has(owner)).map((owner) => ({ owner, systems: systems.get(owner) }))
    },

    pinnedSet() {
      return new Set(this.pinned)
    },

    pinnedCount() {
      return this.pinned.filter((id) => this.rowById[id]).length
    },

    marksSet() {
      return new Set(this.marks)
    },

    marksLabel() {
      const chosen = MARKS.filter((mark) => this.marksSet.has(mark.value))

      if (chosen.length === 1) {
        return chosen[0].text
      }

      const label = chosen.map((mark) => mark.short).join(', ')

      return label.charAt(0).toUpperCase() + label.slice(1)
    },

    // Each mark's disc in the tracker.
    markDiscs() {
      return Object.fromEntries(MARKS.map((mark) => [mark.value, { path: mark.path, offset: mark.offset, ...(mark.color ? { color: this.colors[mark.color] } : { color: this.colors.ink, hollow: true }) }]))
    },

    trackedMarks() {
      return MARKS.filter((mark) => this.marksSet.has(mark.value)).map((mark) => ({ value: mark.value, disc: this.markDiscs[mark.value] }))
    },

    trackerLabel() {
      return this.trackedMarks.length ? `Show on the map: ${this.marksLabel}` : 'Show on the map'
    },

    // How each glyph looks, by what it marks: filled, or hollow for the lesser state. The habitable worlds' badge carries their count, which `text` gives an example of for the legend.
    glyphStyles() {
      const { colors } = this
      const species = this.currentHabitability && this.currentHabitability.species

      return {
        habitable: { path: EARTH_PATH, text: '2', color: colors.colony, label: `Habitable worlds, colony cost under ${COLONY_COST_BANDS[0]}${species ? ` for the ${species}` : ''}` },
        'ruins-identified': { path: PILLAR_PATH, color: colors.ruins, label: 'Ruins, their builders identified' },
        'ruins-found': { path: PILLAR_PATH, color: colors.ruins, hollow: true, label: 'Ruins, builders not identified' },
        'ruins-used': { path: PILLAR_PATH, color: colors.ring, hollow: true, label: 'Ruins with nothing left to recover' },
        'constructs-active': { path: PYRAMID_PATH, color: colors.construct, label: 'Active ancient construct' },
        'constructs-dormant': { path: PYRAMID_PATH, color: colors.construct, hollow: true, label: 'Dormant ancient construct' },
        'constructs-unknown': { path: PYRAMID_PATH, color: colors.ring, hollow: true, label: 'Ancient construct, activation unknown' },
        rifts: { path: HURRICANE_PATH, color: colors.rift, label: 'Aether rift' },
        wrecks: { path: SKULL_CROSSBONES_PATH, color: colors.ring, label: 'Wrecks' },
        'ships-military': { path: ROCKET_PATH, color: colors.yours, label: 'Military ships' },
        'ships-commercial': { path: ROCKET_PATH, color: colors.yours, hollow: true, label: 'Commercial ships only' },
        shipyards: { path: CRANE_PATH, offset: CRANE_OFFSET, color: colors.yours, label: 'Shipyards' },
        waypoints: { path: MAP_MARKER_PATH, color: colors.yours, label: 'Waypoints' },
        remote: { path: SHIELD_PATH, color: colors.yours, label: 'Systems with remote ground formations' },
        // The most threatening contacts there decide the glyph; a race not yet identified is drawn hollow.
        ...Object.fromEntries(CONTACT_ORDER.map((status) => [`contacts-${status}`, {
          path: CONTACT_PATHS[status],
          color: colors.contacts[status],
          hollow: status === 'unknown',
          label: status === 'unknown' ? 'Alien contacts now' : `${status.charAt(0).toUpperCase()}${status.slice(1)} alien contacts now`,
          result: status === 'unknown' ? contactIdentity : null,
        }])),
        'contacts-missing': { path: CONTACT_PATHS.unknown, color: colors.contacts.unknown, hollow: true, label: 'Alien contacts now, race unknown' },
        flags: { path: FLAG_PATH, offset: FLAG_OFFSET, color: colors.ring, label: 'Flagged system' },
        tags: { path: TAG_PATH, color: colors.yours, label: 'Systems with tagged bodies' },
        'tags-stale': { path: TAG_PATH, color: colors.yours, hollow: true, label: 'Systems whose tagged bodies are all gone' },
        buoys: { path: BUOY_PATH, color: colors.yours, label: 'Systems with a jump point a buoy covers' },
      }
    },

    // Show formations only after the current read succeeds.
    remoteModel() {
      return this.loadErrors.groundFormations === null ? this.groundFormations : null
    },

    // The systems that hold remote formations of the selected roles, and the ones with no known system (`remoteSystems`).
    remoteGrouping() {
      return this.remoteModel ? remoteSystems(this.remoteModel, this.remoteRoles) : null
    },

    remoteBySystem() {
      return this.remoteGrouping ? this.remoteGrouping.systems : {}
    },

    // Each charted jump point with whether a buoy of the race covers it, by the game's rule, while the map marks them (`buoyCoverage`); null before the read.
    buoyCover() {
      return this.buoys ? buoyCoverage(this.jumpPoints, this.buoys.salvos) : null
    },

    // The systems with a covered jump point, which the game marks only while the race's option for it is on.
    buoyedSystems() {
      const cover = this.buoyCover

      if (!cover || this.buoys.shown !== true) {
        return new Set()
      }

      return new Set(this.jumpPoints.filter((point) => valueOrNull(cover[point.WarpPointID]) > 0).map((point) => `${point.SystemID}`))
    },

    // What the panel says of the selected jump point's buoy: covered, not, or unknown while the salvos cannot place it.
    pointBuoyText() {
      const result = this.selectedPoint && this.buoyCover ? this.buoyCover[this.selectedPoint.jumpPoint.WarpPointID] : null

      if (!result) {
        return ''
      }

      const value = valueOrNull(result)

      return value === null ? 'Buoy coverage unknown' : value > 0 ? 'Covered by a buoy' : 'No buoy covers it'
    },

    // The remote formations of the race by role, whatever roles are selected.
    remoteTotals() {
      return this.remoteModel ? roleTotals(this.remoteModel, (_node, place) => place.remote === true) : null
    },

    remoteRoleOptions() {
      return ROLE_OPTIONS.filter((option) => option.value !== 'unknown' || this.remoteTotals.unknown > 0)
    },

    // The first and last time the race found a system after the game began, in seconds of game time.
    discoveryRange() {
      return discoveryRange(this.systemRows)
    },

    // The game's start date as a result: unavailable while the start year is not read, when no date the map shows can be known.
    gameStart() {
      return discoveredDate(this.StartYear, 0)
    },

    // The Discovery era's As of as a result (null when the race found no system after the game began), unavailable without the game's start year.
    discoveryEra() {
      return discoveryAsOf(this.systemRows, this.discoveryRange, this.StartYear, this.discoveryYear)
    },

    // The Discovery era's As of slider, from the game's start to the year the last system was found: the year chosen and the game time its end comes at, which the systems found from then on fade behind.
    discoveryAsOf() {
      const era = this.discoveryEra

      if (!isAvailable(era)) {
        return null
      }

      const { min, max, year, cutoff, known, dated } = era.value
      const text = (shown, systems) => `As of ${discoveryYearText(this.StartYear, shown)}: ${this.count(systems)} of ${this.count(dated)} systems known`

      return { min, max, year, cutoff, text: text(year, known), widest: text(max, dated) }
    },

    discoveryCutoff() {
      return this.discoveryAsOf ? this.discoveryAsOf.cutoff : null
    },

    // The legend's entries for Show: each glyph, mark or line it draws, with how many systems have it.
    marksLegend() {
      const items = []
      const counts = {}

      this.systemRows.forEach((row) => this.glyphsOf(row).forEach((glyph) => {
        counts[glyph.name] = (counts[glyph.name] || 0) + 1
      }))

      MARKS.filter((mark) => this.marksSet.has(mark.value)).forEach((mark) => {
        const rule = MARK_RULES[mark.value]

        if (mark.value === 'habitable' && this.habitabilityNote) {
          items.push({ kind: 'note', label: `${mark.text}: ${this.habitabilityNote.charAt(0).toLowerCase()}${this.habitabilityNote.slice(1)}`, result: this.habitabilityCounts })
        } else if (mark.value === 'discovered' && !isAvailable(this.gameStart)) {
          items.push({ kind: 'note', label: `${mark.text}: unknown, the game's start year is not read`, result: this.gameStart })
        } else if (mark.value === 'remote' && !this.remoteModel) {
          if (!this.loadErrors.groundFormations) {
            items.push({ kind: 'note', label: `${mark.text}: reading the ground formations` })
          }
        } else if (mark.value === 'buoys' && (!this.buoys || this.buoys.shown !== true)) {
          items.push({ kind: 'note', label: !this.buoys ? `${mark.text}: reading the buoys` : this.buoys.shown === null ? `${mark.text}: unknown, the save lacks the game's option for them` : `${mark.text}: none shown, the game's map option for them is off` })
        } else if (mark.place === 'glyph') {
          const names = Object.keys(this.glyphStyles).filter((name) => name === mark.value || name.startsWith(`${mark.value}-`))
          const shown = names.filter((name) => counts[name])

          shown.forEach((name) => {
            const glyph = this.glyphStyles[name]
            const label = `${glyph.label} (${counts[name]})`
            const contactLabel = glyph.result === contactIdentity ? `${label}, race:` : ''

            items.push({ kind: 'glyph', ...glyph, label: contactLabel ? `${contactLabel} Not learnt` : label, contactLabel, rule })
          })

          if (!shown.length) {
            items.push({ kind: 'note', label: `${mark.text}: none known` })
          }

          if (mark.value === 'remote') {
            const { unplaced } = this.remoteGrouping

            items.push({ kind: 'note', label: `${REMOTE_LEGEND}${unplaced.length ? `; ${this.count(unplaced.length)} remote ${unplaced.length === 1 ? 'formation has' : 'formations have'} no known system and no mark` : ''}` })
          }
        } else {
          const systems = this.systemRows.filter((row) => this.markText(mark.value, row)).length
          const sample = { danger: '40 / 25', discovered: 'Date' }[mark.value]
          const label = { danger: 'Danger / protection, ⚠ where it falls short', discovered: 'Date found after the game began' }[mark.value]

          items.push(systems ? { kind: 'sample', sample, label: `${label} (${systems})`, rule } : { kind: 'note', label: `${mark.text}: none known` })
        }
      })

      return items
    },

    // The index in `groups` of each system's cluster.
    groupOf() {
      const groupOf = {}

      this.groups.forEach((group, index) => group.forEach((id) => {
        groupOf[id] = index
      }))

      return groupOf
    },

    // A name, a colour and the systems of each cluster, by its index in `groups`. A cluster is named after its most populous system, the first of them where none has people.
    groupOwners() {
      const { categorical } = this.theme

      return this.groups.map((group, index) => {
        const rows = group.map((id) => this.rowById[id]).filter(Boolean)
        const lead = rows.reduce((best, row) => (!best || row.population > best.population ? row : best), null)

        return {
          name: lead ? `${lead.Name} cluster` : `Cluster ${index + 1}`,
          title: rows.map((row) => row.Name).join(', '),
          systems: rows.length,
          color: categorical[index % categorical.length],
        }
      })
    },

    // The clusters with systems the race knows, for Arrange's list.
    groupList() {
      return this.groupOwners.map((owner, index) => ({ index, ...owner })).filter((owner) => owner.systems)
    },

    keepTogetherLabel() {
      const chosen = KEEP_TOGETHER.filter((option) => this.arrange.keepTogether.includes(option.value))

      if (chosen.length === 1) {
        return chosen[0].text
      }

      const label = chosen.map((option) => option.short).join(', ')

      return label.charAt(0).toUpperCase() + label.slice(1)
    },

    // What Arrange keeps together for each system: its cluster first, else the setting.
    keepTogetherKeys() {
      const keys = {}

      this.systemRows.forEach((row) => {
        if (this.groupOf[row.id] !== undefined) {
          keys[row.id] = `group-${this.groupOf[row.id]}`
        } else {
          // Several choices keep together the systems that share all of them.
          const by = []

          if (this.arrange.keepTogether.includes('sectors') && row.SectorID) {
            by.push(`sector-${row.SectorID}`)
          }

          if (this.arrange.keepTogether.includes('control') && this.alienControl(row)) {
            by.push(`control-${row.ControlRaceID}`)
          }

          if (this.arrange.keepTogether.includes('stabilised') && this.stabilisedNetworkById[row.id]) {
            by.push(`stabilised-${this.stabilisedNetworkById[row.id]}`)
          }

          if (by.length) {
            keys[row.id] = by.join(' ')
          }
        }
      })

      return keys
    },

    // The systems with more jump points charted than NEXUS_JUMP_POINTS, explored or not.
    nexusIds() {
      const counts = {}

      this.jumpPoints.forEach((jumpPoint) => {
        const id = String(jumpPoint.SystemID)
        counts[id] = (counts[id] || 0) + 1
      })

      return new Set(Object.keys(counts).filter((id) => counts[id] > NEXUS_JUMP_POINTS && this.rowById[id]))
    },

    nexusHint() {
      const count = this.nexusIds.size

      if (!count) {
        return `No system has more than ${NEXUS_JUMP_POINTS} jump points.`
      }

      return `${count} ${count === 1 ? 'system has' : 'systems have'} more than ${NEXUS_JUMP_POINTS} jump points. Each sits in the middle of its links, which fan out round it at any angle, with more room the more links it has.`
    },

    // Everything the map's elements are built from; a change rebuilds them.
    graphSource() {
      return [this.systemRows, this.links, this.sectorById, this.controllerById]
    },

    // The known systems by name, those starting with what's typed first.
    searchItems() {
      const typed = (this.findText || '').toLowerCase()
      const rank = (item) => (typed && item.text.toLowerCase().startsWith(typed) ? 0 : 1)

      return this.systemRows.map((row) => ({ text: row.Name, value: row.id })).sort((a, b) => rank(a) - rank(b) || a.text.localeCompare(b.text))
    },

    selectedRows() {
      return this.selectedIds.map((id) => this.rowById[id]).filter(Boolean)
    },

    // The selected systems' names, only the first few where there are many; its title has them all.
    selectedNames() {
      const names = this.selectedRows.map((row) => row.Name)

      return { text: names.length > 5 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', '), title: names.join(', ') }
    },

    // The clusters the selected systems are in, with how many of them each has.
    selectedClusters() {
      const counts = new Map()

      this.selectedIds.forEach((id) => {
        const group = this.groupOf[id]

        if (group !== undefined) {
          counts.set(group, (counts.get(group) || 0) + 1)
        }
      })

      return [...counts].map(([group, systems]) => `${systems} in the ${this.groupOwners[group].name}`).join(', ')
    },

    allSelectedPinned() {
      return this.selectedIds.every((id) => this.pinnedSet.has(id))
    },

    // How many of the selected systems are in a cluster.
    selectedInGroups() {
      return this.selectedIds.filter((id) => this.groupOf[id] !== undefined).length
    },

    panelSystem() {
      return this.selectedRows.length === 1 ? this.selectedRows[0] : null
    },

    // The system whose bodies the tag form offers: the one in the panel.
    tagSystemId() {
      return this.panelSystem ? this.panelSystem.SystemID : null
    },

    // The tags of the body in the panel's system, whatever the filter says.
    panelTags() {
      const there = this.panelSystem ? this.tagAllSystems[this.panelSystem.id] : null

      return there ? there.entries : []
    },

    // The tag filter's choices with the number of bodies each holds.
    tagItems() {
      return this.tagOptions.map((option) => ({ text: `${option.text} (${option.count})`, value: option.value }))
    },

    // What the markers show of the tags: the systems the filter lets through and whether each holds only stale tags, which is all the map redraws for.
    tagSignature() {
      return JSON.stringify([this.tagFilterValue, Object.entries(this.tagSystems).map(([id, there]) => [id, there.stale])])
    },

    linkQuery() {
      return this.pendingFocus ? null : linkTo.map(this.panelSystem ? this.panelSystem.SystemID : null, this.ready ? (this.selectedPoint ? this.selectedPoint.jumpPoint.WarpPointID : null) : this.pointId).query
    },

    // The race's charted jump points as the game names them (JP2: Alpha), for the one a link selects.
    pointPlaces() {
      return jumpPointPlaces(this.jumpPoints, (id) => (this.rowById[id] || {}).Name || `System #${id}`)
    },

    // The jump point the link selected: one of the panel's system that the race has charted, as a place of utilities/places.js, or null.
    selectedPoint() {
      const system = this.panelSystem

      return system && this.pointId !== null ? this.pointPlaces.find((entry) => entry.jumpPoint.WarpPointID === this.pointId && entry.jumpPoint.SystemID === system.SystemID) || null : null
    },

    // The selected point while the System view shows its system, so it is drawn there.
    viewedPoint() {
      return this.selectedPoint && this.systemDialog && String(this.systemViewId) === String(this.selectedPoint.jumpPoint.SystemID) ? this.selectedPoint : null
    },

    // A point a link named that the settled map cannot show: the map has applied the link's system (`pendingFocus` is done) and has its jump points, and the panel's system, if any, does not have that point charted.
    pointRejected() {
      return this.ready && !this.pendingFocus && this.pointId !== null && !this.selectedPoint
    },

    linkLabel() {
      return this.panelSystem && this.panelSystem.Name
    },

    panelSubtitle() {
      const system = this.panelSystem
      const parts = []

      if (system.capital) {
        parts.push('Capital')
      }

      if (system.SectorID && this.sectorById[system.SectorID]) {
        parts.push(this.sectorById[system.SectorID].name)
      }

      if (this.pinnedSet.has(system.id)) {
        parts.push('Pinned')
      }

      return parts.join(' · ') || 'System'
    },

    panelFacts() {
      const system = this.panelSystem
      const hops = this.hops[system.id]
      const group = this.groupOf[system.id]
      const features = this.features[system.id] || NO_FEATURES
      const people = system.colonies ? populationText(system.population, this.count) : null
      const geological = system.bodies ? surveyShare(system.surveyedBodies, system.bodies) : null
      const gravitational = system.locations ? surveyShare(system.surveyedLocations, system.locations) : null
      const discovered = discoveredDate(this.StartYear, system.DiscoveredTime)
      const costs = bodiesByCost(this.currentHabitability, system.id, { reason: this.habitabilityGap })
      const ruins = features.ruins.map((ruin, id) => ({ id, name: `${ruin.body}: ${ruin.ruin}${ruin.race ? ` built by ${ruin.race}` : ''}`, left: ruinInstallations(ruin) }))
      const constructs = features.constructs.map((site) => ({ site, bonus: constructBonus(site) }))
      const danger = system.danger === 0 ? null : this.dangerOf(system)
      const facts = [
        { label: 'From the capital', value: hops === undefined ? '—' : hops === 0 ? 'Capital' : `${hops} ${hops === 1 ? 'jump' : 'jumps'}`, result: jumpsTo(this.hops, system.id, hops === undefined && brokenBoundary(this.jumpPoints, (id) => this.hops[id] !== undefined)) },
        { label: 'Held by', value: this.controllerName(system) },
        { label: 'Colonies', value: people ? `${system.colonies}, ${isAvailable(people) ? people.value : 'population not stored'}` : 'None', result: people },
        { label: 'Geological', value: system.bodies ? `${this.count(system.surveyedBodies)} of ${this.count(system.bodies)} bodies surveyed (${geological.value}%)${system.groundSurveys ? `, ${system.groundSurveys} with ground survey potential` : ''}` : 'No bodies', result: geological },
        { label: 'Gravitational', value: system.locations ? `${system.surveyedLocations} of ${system.locations} survey locations (${gravitational.value}%)` : 'No survey locations', result: gravitational },
        { label: 'Jump points', value: this.jumpPointSummary(system) },
        { label: 'Discovered', value: isAvailable(discovered) ? discovered.value : '—', result: discovered },
        // What Show can mark, wherever the system has any, shown or not.
        system.star && { label: system.stars > 1 ? 'Stars' : 'Star', value: system.star },
        // Each band counts the bodies not already in a lower one. Unknown while the costs are not worked out, which the map does only while it shows them.
        (isAvailable(costs) || this.needsHabitability) && { label: 'Bodies by colony cost', value: isAvailable(costs) ? costs.value || `None under ${COLONY_COST_BANDS[COLONY_COST_BANDS.length - 1]}` : '—', result: costs },
        ruins.length && { label: 'Ruins', ruins },
        constructs.length && { label: 'Ancient constructs', constructs },
        features.ownWrecks && { label: 'Own wrecks', value: this.count(features.ownWrecks) },
        features.wrecks - (features.ownWrecks || 0) > 0 && { label: 'Foreign wrecks', value: this.count(features.wrecks - (features.ownWrecks || 0)) },
        features.rifts && { label: 'Aether rifts', value: this.count(features.rifts) },
        danger && { label: 'Danger', value: `${this.count(system.danger)}, protection ${protectionText(features.protection, this.separator)}${danger.value ? ' ⚠' : ''}`, result: danger },
        features.ships && { label: 'Ships', value: `${this.count(features.ships)}${features.military ? `, ${this.count(features.military)} of them military` : ''}` },
        features.shipyards && { label: 'Shipyards', value: this.count(features.shipyards) },
        features.waypoints && { label: 'Waypoints', value: this.count(features.waypoints) },
        this.remoteBySystem[system.id] && { label: 'Remote ground formations', value: systemText(this.remoteBySystem[system.id], this.count), prose: 'Open them in [[ui:Survey Progress]]', action: () => this.$router.push(linkTo.formations(system.SystemID)) },
        features.contacts.length && { label: 'Alien contacts now', contacts: features.contacts },
        system.flags.length && { label: 'Flags', value: system.flags.join(', ') },
      ].filter(Boolean)

      if (group !== undefined) {
        const owner = this.groupOwners[group]

        facts.push({ label: 'Cluster', value: `${owner.name}, ${owner.systems} systems`, title: `Select them: ${owner.title}`, action: () => this.selectGroup(group) })
      }

      return facts
    },

    panelNeighbours() {
      return (this.neighbours[this.panelSystem.id] || []).map((id) => this.rowById[id]).sort((a, b) => a.Name.localeCompare(b.Name))
    },

    legend() {
      const { colors } = this
      const items = []
      // Borders round the groups the layer colours by: those entries show the border's swatch too.
      const merged = this.borders === this.layer && (this.layer === 'sectors' || this.layer === 'control' || this.layer === 'groups')
      const shaped = new Set(this.borderLegend.map((entry) => entry.owner))
      const group = (owner, label) => (merged && shaped.has(owner) ? { kind: 'area', dot: true, color: owner.color, clip: this.clipOf(owner.color), tint: rgba(owner.color, this.borderTint), label } : { kind: 'dot', color: owner.color, clip: this.clipOf(owner.color), label })
      const systemsWhere = (test) => this.systemRows.filter(test).length
      const systemsText = (systems) => `${systems} ${systems === 1 ? 'system' : 'systems'}`
      // A system whose state the layer can't tell is drawn hollow with a dashed ring.
      const unknown = (label, extra = {}) => ({ kind: 'ring', color: colors.ring, style: 'dashed', label, ...extra })

      if (this.layer === 'geological' || this.layer === 'gravitational') {
        const geological = this.layer === 'geological'

        items.push(
          { kind: 'dot', color: colors.done, label: geological ? 'Bodies surveyed' : 'Locations surveyed', rule: 'map.surveyShare' },
          { kind: 'dot', color: colors.left, label: 'Left to survey' },
          { kind: 'ring', color: colors.ring, style: 'dotted', label: `${geological ? 'No bodies' : 'No survey locations'} (${systemsWhere((row) => !(geological ? row.bodies : row.locations))})` }
        )

        if (geological) {
          items.push(
            { kind: 'ring', color: colors.ring, style: 'dashed', label: `Comets only (${systemsWhere((row) => row.cometsOnly)})` },
            { kind: 'spot', color: colors.ground, label: `Body with ground survey potential (in ${systemsText(systemsWhere((row) => row.groundSurveys > 0))})` }
          )
        } else {
          items.push({ kind: 'spot', color: colors.unexplored, label: `Unexplored jump point (in ${systemsText(systemsWhere((row) => this.links.unexplored[row.id]))})` })
        }
      } else if (this.layer === 'colonies') {
        const unstored = systemsWhere((row) => row.colonies && row.population === null)

        items.push(
          { kind: 'ring', color: colors.ink, label: 'Capital' },
          { kind: 'dot', color: colors.colony, label: `People, full at ${COLONY_FULL_MILLIONS} M (${systemsWhere((row) => row.colonies && row.population > 0)})`, rule: 'map.colonyFill' },
          { kind: 'dot', color: colors.outpost, label: `Zero people (${systemsWhere((row) => row.colonies && row.population !== null && !(row.population > 0))}) / unfilled` },
          { kind: 'dot', color: colors.none, label: `No colony (${systemsWhere((row) => !row.colonies)})` }
        )

        if (unstored) {
          items.push(unknown(`Population not stored (${unstored})`, { color: colors.colony }))
        }
      } else if (this.layer === 'sectors') {
        this.sectors.forEach((sector) => items.push(group(this.sectorById[sector.SectorCommandID], `${sector.SectorName} (${systemsWhere((row) => row.SectorID === sector.SectorCommandID)})`)))
        items.push({ kind: 'dot', color: colors.none, label: `In no sector (${systemsWhere((row) => !this.sectorById[row.SectorID])})` })
      } else if (this.layer === 'control') {
        this.controllers.forEach((controller) => items.push(group(controller, `${controller.name} (${controller.systems})`)))
        items.push({ kind: 'dot', color: colors.none, label: 'Held by no alien race' })
      } else if (this.layer === 'groups') {
        this.groupOwners.filter((owner) => owner.systems).forEach((owner) => items.push({ ...group(owner, `${owner.name} (${owner.systems})`), title: owner.title }))
        items.push({ kind: 'dot', color: colors.none, label: `In no cluster (${systemsWhere((row) => this.groupOf[row.id] === undefined)})` })
      } else if (this.layer === 'discovery') {
        const range = this.discoveryRange
        const year = (time) => {
          const date = discoveredDate(this.StartYear, time)

          return isAvailable(date) ? date.value.slice(0, 4) : 'year unknown'
        }

        items.push({ kind: 'ring', color: colors.ink, label: 'Capital' }, { kind: 'dot', color: this.discoveryColor(0), label: `Known from the start (${systemsWhere((row) => discoveredAtStart(row.DiscoveredTime))})` })

        if (range) {
          items.push({ kind: 'dot', color: this.discoveryColor(range.first), label: `Found first (${year(range.first)})` }, { kind: 'dot', color: this.discoveryColor(range.last), label: `Found last (${year(range.last)})`, rule: 'map.discoveryShade' })

          if (this.discoveryAsOf && this.discoveryAsOf.max > this.discoveryAsOf.min) {
            items.push({ kind: 'slider', label: '' })
          }
        }

        if (!isAvailable(this.gameStart)) {
          items.push({ kind: 'note', label: 'Dates unknown: the game\'s start year is not read', result: this.gameStart })
        }
      } else if (this.layer === 'habitability') {
        const counts = this.habitabilityCounts

        if (this.habitabilityNote || !isAvailable(counts)) {
          items.push({ kind: 'note', label: this.habitabilityNote || 'Colony costs unknown' }, unknown(`Colony costs unknown (${this.systemRows.length})`, { result: counts }))
        } else {
          const last = COLONY_COST_BANDS[COLONY_COST_BANDS.length - 1]

          items.push(
            ...COLONY_COST_BANDS.map((limit, band) => ({ kind: 'dot', color: colors.bands[band], label: `${band ? 'Best' : 'A habitable world,'} colony cost under ${limit} (${counts.value.bands[band]})`, rule: band ? '' : 'map.bestBand' })),
            { kind: 'dot', color: colors.none, label: `None under ${last} (${counts.value.none})` },
            ...(counts.value.unknown ? [unknown(`Colony costs unknown, an atmospheric gas is not identified (${counts.value.unknown})`, { result: counts })] : []),
            { kind: 'note', label: `The ${this.currentHabitability.species}'s colony costs now, before colonisation tech, as the game counts habitable worlds`, result: counts },
            { kind: 'note', label: bandBasisNote(this.currentHabitability.options), result: counts }
          )
        }
      } else if (this.layer === 'stars') {
        const systems = {}
        const multiple = this.systemRows.filter((row) => row.stars > 1).length

        this.systemRows.forEach((row) => {
          systems[row.starGroup] = (systems[row.starGroup] || 0) + 1
        })
        STAR_GROUPS.filter((group) => systems[group.value]).forEach((group) => items.push({ kind: 'dot', color: colors.stars[group.value], label: `${group.text} (${systems[group.value]})` }))

        if (multiple) {
          items.push({ kind: 'ring', color: colors.ring, style: 'double', width: 4, label: `Two or more stars (${multiple})` })
        }
      } else {
        const origin = this.rowById[this.originId]
        const travel = this.layer === 'travel'
        const farthest = travel ? this.farthestKm : this.farthestHop
        const far = farthest === null ? 'no other system reached' : travel ? `${this.count(farthest / 1e9, 1)} billion km` : `${farthest} ${farthest === 1 ? 'jump' : 'jumps'}`
        const distances = travel ? this.originKm : this.originHops
        const gaps = origin ? systemsWhere((row) => distances[row.id] === undefined) : 0
        const excluded = !gaps ? 0 : travel ? this.originDistances.excluded.size : brokenBoundary(this.jumpPoints, (id) => distances[id] !== undefined) ? gaps : 0
        const hidden = gaps - excluded

        items.push(
          { kind: 'ring', color: colors.ink, label: origin ? `From ${origin.Name}${origin.id === this.capitalId ? ', the capital' : ''}` : 'From the capital' },
          { kind: 'dot', color: colors.colony, label: 'Near' },
          { kind: 'dot', color: blend(colors.colony, colors.surface, 0.25), label: `Far (${far})`, rule: travel ? 'map.kmFromOrigin' : 'map.jumpsFromOrigin' },
          { kind: 'dot', color: colors.none, label: origin ? `Route not learnt (${hidden})${excluded ? `, unavailable (${excluded})` : ''}` : 'No origin' },
          { kind: 'note', label: this.panelSystem ? 'Clear the selection to measure from the capital' : 'Select a system to measure from it' }
        )

        if (travel && this.originDistances.left) {
          const { left } = this.originDistances

          items.push({ kind: 'note', label: `${left} charted jump ${left === 1 ? 'point has' : 'points have'} no usable position; routes leave ${left === 1 ? 'it' : 'them'} out` })
        }
      }

      const both = this.links.list.filter((link) => link.gate === 'both').length
      const oneEnd = this.links.list.filter((link) => link.gate === 'source' || link.gate === 'target').length

      if (this.links.list.length > both + oneEnd) {
        items.push({ kind: 'line', color: colors.link, thickness: this.linkLook.width, label: 'Jump link' })
      }

      if (both) {
        items.push({ kind: 'line', color: colors.gate, label: `Stabilised at both ends (${both})` })
      }

      if (oneEnd) {
        items.push({ kind: 'line', color: colors.gate, dashed: true, label: `Stabilised at one end (${oneEnd}), the arrow the way it lets ships through` })
      }

      if (this.pinnedCount) {
        items.push({ kind: 'icon', icon: 'mdi-lock', label: 'Pinned' })
      }

      if (this.borders !== 'none' && !merged) {
        if (this.borderLegend.length) {
          items.push({ kind: 'heading', label: 'Borders:' })
          this.borderLegend.forEach(({ owner, systems }) => items.push({ kind: 'area', color: owner.color, tint: rgba(owner.color, this.borderTint), label: `${owner.legend || owner.name} (${systems})`, title: owner.title }))
        } else {
          items.push({ kind: 'heading', label: `Borders: ${BORDER_OPTIONS.find((option) => option.value === this.borders).empty}` })
        }
      }

      return items
    },

    legendRows() {
      const layer = []
      const borders = []

      this.legend.forEach((item) => {
        (item.kind === 'area' || item.kind === 'heading' ? borders : layer).push(item)
      })

      if (borders.length && borders[0].kind !== 'heading') {
        borders.unshift({ kind: 'heading', label: 'Borders:' })
      }

      const marks = this.marksLegend.length ? [{ kind: 'heading', label: 'Show:' }, ...this.marksLegend] : []

      return [layer, borders, marks].filter((row) => row.length)
    },

    arrangeModeHint() {
      return ARRANGE_MODES.find((option) => option.value === this.arrange.mode).hint
    },

    linkLengthHint() {
      return LINK_LENGTHS.find((option) => option.value === this.linkLength).hint
    },

    // The rule behind the link lengths the free layouts take from the save, or '' for a fixed length.
    linkLengthRule() {
      return { travel: 'map.linkDistance', galactic: 'map.galacticDistance' }[this.linkLength] || ''
    },

    // The links whose length the save can't give for the chosen measure: they take the standard length.
    linkLengthGaps() {
      const key = { travel: 'travel', galactic: 'galactic' }[this.linkLength]
      const missing = key ? this.links.list.filter((link) => link[key] === null).length : 0
      const why = key === 'travel' ? 'a jump point with no usable position' : 'a star with no stored place in the galaxy'

      return missing ? `${missing} ${missing === 1 ? 'link has' : 'links have'} ${why}, so its length is unknown and the layout gives it ${LINK_LENGTHS.find((option) => option.value === 'standard').length} units.` : ''
    },

    busyLabel() {
      if (this.busy === 'arrange') {
        return `${PHASES[this.phase] || 'Arranging'}, ${Math.round(this.progress * 100)}%`
      }

      return 'Moving the systems'
    },

    // The share of links straight or at 45° on the current layout, unavailable with no links rather than a full score.
    straightResult() {
      return straightShare(this.quality)
    },

    qualityText() {
      const straight = (quality) => {
        const share = straightShare(quality)

        return isAvailable(share) ? `${share.value}%` : '—'
      }
      const part = (label, value) => (this.before ? `${label} ${value(this.before)} → ${value(this.quality)}` : `${label} ${value(this.quality)}`)

      return [
        part('Crossings', (quality) => quality.crossings),
        part('Links over systems', (quality) => quality.overSystems),
        part('Straight or 45°', straight),
      ].join(' · ')
    },

    systemDialogName() {
      return (this.rowById[this.systemViewId] || {}).Name || 'System'
    },

    lockLabel() {
      return this.locked ? 'Unlock the map, so systems can be dragged' : 'Lock the map: dragging a system then moves the view, not the system'
    },
  },
  watch: {
    arrangeRequested: {
      immediate: true,
      handler(ready) {
        if (!ready) return

        this.arrangeMenu = true
        // The menu mounts lazily and positions its content on the next frame.
        this.$nextTick(() => requestAnimationFrame(() => requestAnimationFrame(() => this.$refs.arrangeTitle?.focus())))
      },
    },
    arrangeMenu(open) {
      if (!open && this.$route.path === '/map' && this.$route.query.find === 'map.arrange') {
        this.$router.replace({ path: '/map', query: this.linkQuery || {} })
      }
    },
    // The map's settings are kept per campaign and race; another race starts a fresh map.
    RaceID: {
      immediate: true,
      handler() {
        this.keepMap()
        this.discoveryYear = null
        this.resetGraph()
      },
    },

    // A campaign that settles after the race is picked (a new save, or a campaign answered on the History page) moves the map to its key. The prefix going null while the same save is read again changes nothing, and the same prefix settling again is the map already shown.
    settingsPrefix(prefix) {
      if (prefix !== null && prefix !== this.mapKey) {
        this.retargetKept()
      }
    },

    // A point stays selected only while the panel shows its system: once the link has settled and the panel's system does not hold it charted, the point goes, so it cannot reappear when that system is selected later.
    pointRejected(rejected) {
      if (rejected) {
        this.pointId = null
      }
    },

    ready(value) {
      if (value) {
        this.loaded = true
        this.scheduleSync()
      }
    },

    graphSource() {
      this.scheduleSync()
    },

    // The borders and the overview draw outside cytoscape, which doesn't know when they change.
    borderParts() {
      this.labelPlaces = null
      this.paintBorders()

      if (this.minimap) {
        this.minimap.refresh()
      }
    },

    layer() {
      this.restyle()
    },

    pinned() {
      this.restyle()
    },

    groups() {
      if (this.layer === 'groups') {
        this.restyle()
      }
    },

    marks() {
      this.restyle()
    },

    tagSignature() {
      this.restyle()
    },

    // Dim and As of change only what is faint, so they skip rebuilding the markers: As of follows its slider as it moves.
    dimUnmarked() {
      this.refade()
    },

    discoveryCutoff() {
      if (this.layer === 'discovery') {
        this.refade()
      }
    },

    features() {
      this.restyle()
    },

    remoteRoles() {
      this.restyle()
    },

    groundFormations() {
      this.restyle()
    },

    buoys() {
      this.restyle()
    },

    habitableBands() {
      this.restyle()
    },

    // Selecting one system measures Jumps and Travel from it.
    originId() {
      if (this.layer === 'jumps' || this.layer === 'travel') {
        this.restyle()
      }
    },

    // A locked map's systems can't be grabbed; pressing on one pans the view as the background does.
    locked(value) {
      if (this.graph) {
        this.graph.autoungrabify(value)
        this.graph.nodes()[value ? 'panify' : 'unpanify']()
      }
    },

    // The counts in the marker images are drawn in the bundled face of the family in force, which the image carries.
    'roles.family'(family) {
      this.glyphFace = null
      this.glyphReady = this.loadGlyphFace(family)
    },

    glyphFace() {
      this.restyle()
    },

    // A change of typeface or text size restyles the graph and measures the names again. Cytoscape keeps the size of a label under a key made of the font's name and size, which a face that loads afterwards leaves as it was, so the keys are dropped first.
    typeface() {
      if (this.graph) {
        this.labelPlaces = null
        this.graph.elements().forEach((element) => {
          element._private.rscratch.prefixedLabelDimsKey = null
        })
        this.graph.style(this.stylesheet())
        this.restyle()
        this.paintBorders()

        if (this.minimap) {
          this.minimap.refresh()
        }
      }
    },

    showBackdrop(show) {
      if (!show) {
        this.backdropImage = null
        this.backdropMissing = false
      }
    },

    borderTint() {
      if (this.graph && this.borderParts.length) {
        this.paintBorders()
        this.minimap?.refresh()
      }
    },

    'appearance.key'() {
      if (this.graph) {
        this.graph.style(this.stylesheet())
        this.createMenu()
        this.restyle()
        this.paintBorders()

        if (this.minimap) {
          this.minimap.refresh()
        }
      }
    },

    // A level of the hierarchy restyles the links and the names, redraws the borders' names and the minimap.
    hierarchy() {
      if (this.graph) {
        this.graph.style(this.stylesheet())
        this.restyle()
        this.paintBorders()

        if (this.minimap) {
          this.minimap.refresh()
        }
      }
    },
  },
  // The map's own state (its places, view and selection) is set by `resetGraph`, which the RaceID watcher has run by now.
  created() {
    this.graph = null
    this.menu = null
    this.minimap = null
    this.layoutInstance = null
    this.run = null
    this.syncQueued = false
    this.syncPending = false
    this.selectionQueued = false
    this.resizeObserver = null
    // Where the borders' names go, worked out again when the systems or the borders change.
    this.labelPlaces = null
    this.ringScale = 1
    this.zoomedByHand = false
    this.zoomStyleTimer = null
    this.settleTimer = null
    this.settling = false
    // The graph measures the names of the systems when it is built, so it is built once the faces are ready.
    this.facesReady = false
    whenFontsReady().then(() => {
      this.facesReady = true
      this.scheduleSync()
    })
    // Settles when the face of the family in force has been looked up, which a capture of the map waits for.
    this.glyphReady = this.loadGlyphFace(this.roles.family)
  },
  // Ctrl-F belongs to the map while it is open.
  mounted() {
    window.addEventListener('keydown', this.findKey)
  },
  beforeDestroy() {
    window.removeEventListener('keydown', this.findKey)
    this.keepMap()
    this.run = null
    clearTimeout(this.zoomStyleTimer)
    clearTimeout(this.settleTimer)

    if (this.layoutInstance) {
      this.layoutInstance.stop()
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect()
    }

    if (this.minimap) {
      this.minimap.destroy()
    }

    if (this.menu) {
      this.menu.destroy()
    }

    if (this.graph) {
      this.graph.destroy()
    }
  },
  methods: {
    ...mapActions('snackbar', ['activateSnackbar']),
    isAvailable,
    isUnlearnt,
    constructPopulation(value) {
      if (value === null) return 'Unknown'
      if (value > 0 && value < 0.000001) return '<0.000001 m'
      if (value > 0.999999 && value < 1) return '>0.999999 m'
      if (value > 1 && value < 1.000001) return '<1.000001 m'
      const decimals = value < 0.01 || Math.abs(value - 1) < 0.01 ? 6 : value < 10 ? 2 : 1

      return `${this.count(value, decimals)} m`
    },

    mergeListeners(a, b) {
      const merged = { ...a }

      Object.entries(b || {}).forEach(([event, handler]) => {
        if (!merged[event]) {
          merged[event] = handler
        } else {
          const prev = merged[event]
          const list = Array.isArray(prev) ? prev : [prev]

          merged[event] = [...list, ...(Array.isArray(handler) ? handler : [handler])]
        }
      })

      return merged
    },

    // The recovery ledger opens over the map; the reads behind it start when it does.
    openRecovery() {
      this.recoveryDialog = true
    },

    // A system picked in the ledger is shown on the map, which the ledger leaves.
    showRecoverySystem(systemId) {
      this.recoveryDialog = false
      this.applyLink(linkTo.map(systemId).query)
    },

    toggleMark(value) {
      this.marks = this.marksSet.has(value) ? this.marks.filter((mark) => mark !== value) : [...this.marks, value]
    },

    // The tag filter: a tag picked also turns the tagged bodies' mark on, so the systems it finds show.
    chooseTag(value) {
      this.tagFilter = value

      if (value !== ALL_TAGS && !this.marksSet.has('tags')) {
        this.toggleMark('tags')
      }
    },

    toggleRole(value) {
      this.remoteRoles = this.remoteRoles.includes(value) ? this.remoteRoles.filter((role) => role !== value) : [...this.remoteRoles, value]
    },

    toggleDim() {
      this.dimUnmarked = !this.dimUnmarked
    },

    setDiscoveryYear(year) {
      this.discoveryYear = year >= this.discoveryAsOf.max ? null : year
    },

    toggleLock() {
      this.locked = !this.locked
    },

    alienControl(row) {
      return Boolean(row.ControlRaceID && row.ControlRaceID !== this.RaceID)
    },

    controllerName(row) {
      if (!row.ControlRaceID) {
        return 'No one'
      }

      if (row.ControlRaceID === this.RaceID) {
        return this.raceTitle || 'The race'
      }

      return (this.controllerById[row.ControlRaceID] || {}).name || 'An unknown race'
    },

    jumpPointSummary(row) {
      const linked = (this.neighbours[row.id] || []).length
      const unexplored = this.links.unexplored[row.id] || 0
      const stabilised = this.links.list.filter((link) => (link.source === row.id && link.gateSource) || (link.target === row.id && link.gateTarget)).length
      const parts = [`${linked} explored`]

      if (unexplored) {
        parts.push(`${unexplored} unexplored`)
      }

      if (stabilised) {
        parts.push(`${stabilised} stabilised`)
      }

      return parts.join(', ')
    },

    mineralsLink(ids) {
      return linkTo.minerals({ systems: ids })
    },

    plannerLink(ids) {
      return linkTo.planner({ systems: ids })
    },

    // The cytoscape style; the per-system colours are in each node's data, set by `markerData`.
    stylesheet() {
      const { colors, theme } = this

      return [
        {
          selector: 'node',
          style: {
            width: 'data(size)',
            height: 'data(size)',
            'background-color': 'data(fill)',
            shape: (node) => node.data('shape'),
            'shape-polygon-points': (node) => node.data('polygon'),
            'border-color': 'data(border)',
            'border-width': 'data(borderWidth)',
            'border-style': 'data(borderStyle)',
            'pie-size': '78%',
            'pie-1-background-color': 'data(pieDoneColor)',
            'pie-1-background-size': (node) => `${node.data('pieDone') || 0}%`,
            'pie-2-background-color': 'data(pieLeftColor)',
            'pie-2-background-size': (node) => `${node.data('pieLeft') || 0}%`,
            'background-image': 'data(image)',
            // A marker with glyphs has a larger image, centred on it, with room for them round the rim.
            'background-width': (node) => `${100 * node.data('imageScale')}%`,
            'background-height': (node) => `${100 * node.data('imageScale')}%`,
            'background-clip': 'none',
            'background-image-containment': 'over',
            'bounds-expansion': (node) => Math.max(8, Math.ceil((node.data('size') * (node.data('imageScale') - 1)) / 2)),
            label: 'data(label)',
            'text-wrap': 'wrap',
            color: 'data(labelInk)',
            'font-family': this.typeface.family,
            'font-size': this.typeface.size(14),
            'text-valign': 'bottom',
            'text-margin-y': (node) => node.data('labelGap'),
            'text-background-color': theme.surface,
            'text-background-opacity': 0.8,
            'text-background-padding': 2,
            'text-background-shape': 'round-rectangle',
            'min-zoomed-font-size': 'data(labelMinPx)',
          },
        },
        // Rings follow the zoom; `setZoomStyle` restyles them.
        {
          selector: 'node[borderStyle = "dotted"]',
          style: {
            'border-style': 'dashed',
            'border-cap': 'round',
            'border-width': (node) => node.data('borderWidth') * this.ringScale,
            'border-dash-pattern': (node) => ringPattern(node.data('size'), this.ringScale, RING_DOTS),
          },
        },
        {
          selector: 'node[borderStyle = "dashed"]',
          style: {
            'border-width': (node) => node.data('borderWidth') * this.ringScale,
            'border-dash-pattern': (node) => ringPattern(node.data('size'), this.ringScale, RING_DASHES),
          },
        },
        // Faint: a system Show marks nothing at while Dim is on, or one found after the Discovery era's As of, and its links.
        {
          selector: 'node[?dim]',
          style: {
            opacity: 0.25,
          },
        },
        {
          selector: 'node:selected',
          style: {
            'border-color': colors.primary,
            'border-width': 5,
            'border-style': 'solid',
            'font-weight': 'bold',
            color: theme.ink,
            'min-zoomed-font-size': 9,
          },
        },
        {
          selector: 'edge',
          style: {
            width: this.linkLook.width,
            'line-color': colors.link,
            'curve-style': 'straight',
          },
        },
        {
          selector: 'edge[gate = "both"]',
          style: {
            width: 5,
            'line-color': colors.gate,
          },
        },
        {
          selector: 'edge[gate = "source"]',
          style: {
            width: 3,
            'line-color': colors.gate,
            'line-style': 'dashed',
            'target-arrow-shape': 'triangle',
            'target-arrow-color': colors.gate,
            'arrow-scale': 1.6,
          },
        },
        {
          selector: 'edge[gate = "target"]',
          style: {
            width: 3,
            'line-color': colors.gate,
            'line-style': 'dashed',
            'source-arrow-shape': 'triangle',
            'source-arrow-color': colors.gate,
            'arrow-scale': 1.6,
          },
        },
        {
          selector: 'edge[?dim]',
          style: {
            opacity: 0.25,
          },
        },
        {
          selector: 'edge.hover, edge:selected',
          style: {
            width: (edge) => (edge.data('gate') === 'both' ? 5 : 3),
            'line-color': colors.primary,
            'source-arrow-color': colors.primary,
            'target-arrow-color': colors.primary,
            'z-index': 10,
          },
        },
      ]
    },

    // What a categorical colour is drawn as besides its fill, a node's `shape` and `polygon` (the slot's marker, as in the charts; a circle for any other colour).
    shapeOf(color) {
      const identity = color ? seriesIdentity(this.appearance, color) : null
      const polygon = identity ? markerPoints(identity.marker) : null

      return polygon ? { shape: 'polygon', polygon } : { shape: 'ellipse', polygon: '-1 -1 1 -1 1 1 -1 1' }
    },

    // The same marker as a CSS `clip-path` for a legend dot; undefined for a circle.
    clipOf(color) {
      const { shape, polygon } = this.shapeOf(color)
      const percent = (value) => `${+(((Number(value) + 1) / 2) * 100).toFixed(1)}%`

      return shape === 'polygon' ? `polygon(${polygon.match(/\S+ \S+/g).map((pair) => pair.split(' ').map(percent).join(' ')).join(', ')})` : undefined
    },

    // A system's fill, border, pie and overlay for the layer shown. A system whose state the layer can't tell is hollow, with a dashed ring.
    markerData(row) {
      const { colors } = this
      let marker = { fill: colors.none, border: colors.ring, borderWidth: 2, borderStyle: 'solid', pieDone: 0, pieLeft: 0, pieDoneColor: colors.done, pieLeftColor: colors.left, spots: 0, spotColor: null, ...this.shapeOf(null) }
      const unknown = { fill: colors.surface, borderStyle: 'dashed', pieDone: 0, pieLeft: 0 }

      if (this.layer === 'geological' || this.layer === 'gravitational') {
        const geological = this.layer === 'geological'
        const total = geological ? row.bodies : row.locations
        const done = geological ? row.surveyedBodies : row.surveyedLocations
        // No share where there is nothing to survey: the dotted ring says so, not an empty pie.
        const share = surveyPercent(done, total)

        marker = {
          ...marker,
          fill: total ? colors.surface : colors.none,
          border: total && share === 100 ? colors.done : colors.ring,
          borderStyle: !total ? 'dotted' : geological && row.cometsOnly ? 'dashed' : 'solid',
          pieDone: share || 0,
          pieLeft: share === null ? 0 : 100 - share,
          spots: geological ? row.groundSurveys : this.links.unexplored[row.id] || 0,
          spotColor: geological ? colors.ground : colors.unexplored,
        }
      } else if (this.layer === 'colonies') {
        const share = colonyFillPercent(row.colonies, row.population)

        marker = {
          ...marker,
          fill: row.colonies ? colors.outpost : colors.none,
          border: row.capital ? colors.ink : row.colonies ? colors.colony : colors.ring,
          borderWidth: row.capital ? 4 : 2,
          pieDone: share,
          pieLeft: row.colonies ? 100 - share : 0,
          // Colonies with no stored population: not an empty pie.
          ...(share === null ? unknown : {}),
        }
      } else if (this.layer === 'sectors') {
        marker = { ...marker, ...this.shapeOf((this.sectorById[row.SectorID] || {}).color), fill: (this.sectorById[row.SectorID] || {}).color || colors.none }
      } else if (this.layer === 'control') {
        marker = row.ControlRaceID === this.RaceID ? { ...marker, fill: colors.primary } : { ...marker, ...this.shapeOf((this.controllerById[row.ControlRaceID] || {}).color), fill: (this.controllerById[row.ControlRaceID] || {}).color || colors.none }
      } else if (this.layer === 'groups') {
        marker = { ...marker, ...this.shapeOf((this.groupOwners[this.groupOf[row.id]] || {}).color), fill: (this.groupOwners[this.groupOf[row.id]] || {}).color || colors.none }
      } else if (this.layer === 'discovery') {
        const shade = discoveryShade(row.DiscoveredTime, this.discoveryRange)

        marker = {
          ...marker,
          fill: blend(colors.discovery, colors.surface, shade),
          border: row.capital ? colors.ink : colors.ring,
          borderWidth: row.capital ? 4 : 2,
        }
      } else if (this.layer === 'habitability') {
        const band = isAvailable(this.habitabilityCounts) ? bestBandIndex(this.currentHabitability, row.id) : null

        marker = band === null ? { ...marker, ...unknown } : { ...marker, fill: band < 0 ? colors.none : colors.bands[band] }
      } else if (this.layer === 'stars') {
        marker = {
          ...marker,
          fill: colors.stars[row.starGroup] || colors.none,
          ...(row.stars > 1 ? { borderStyle: 'double', borderWidth: 6 } : {}),
        }
      } else {
        const travel = this.layer === 'travel'
        const distance = travel ? this.originKm[row.id] : this.originHops[row.id]
        const farthest = travel ? this.farthestKm : this.farthestHop
        const origin = row.id === this.originId

        marker = {
          ...marker,
          fill: distance === undefined ? colors.none : blend(colors.colony, colors.surface, 1 - (farthest ? (0.75 * distance) / farthest : 0)),
          border: origin ? colors.ink : colors.ring,
          borderWidth: origin ? 4 : 2,
        }
      }

      const { spots, spotColor, ...data } = marker
      const glyphs = this.glyphsOf(row)
      const label = this.labelOf(row)
      // Show marks the system where it has a glyph or a line under its name.
      const marked = glyphs.length > 0 || label !== row.Name

      // A system Show marks keeps its name at full strength at either level of the hierarchy: only the names of systems with nothing to report recede.
      return {
        ...data,
        label,
        labelInk: labelInk(this.hierarchy, this.theme, marked),
        labelMinPx: labelMinPx(this.hierarchy, marked),
        labelGap: labelGapOf(glyphs, this.roles.scale),
        imageScale: glyphs.length ? (row.size + 2 * MARK_ROOM * this.roles.scale) / row.size : 1,
        image: markerImage(row.size, spots, spotColor, this.pinnedSet.has(row.id), glyphs, colors.surface, { family: this.roles.svg, scale: this.roles.scale, face: this.glyphFace && this.glyphFace.family === this.roles.family ? this.glyphFace.uri : null }),
        marked,
        dim: this.fades(row, marked),
      }
    },

    // Whether a system is faint: Dim is on and Show marks nothing there, or the Discovery era's As of is set to a year before the race found it.
    fades(row, marked) {
      return (this.dimUnmarked && this.marks.length > 0 && !marked) || (this.tagFilterValue !== ALL_TAGS && !this.tagSystems[row.id]) || (this.layer === 'discovery' && this.discoveryCutoff !== null && row.DiscoveredTime >= this.discoveryCutoff)
    },

    // The fill for a system found at `time` (not null): palest for those known from the start, then from the first found after it to the last, the strongest.
    discoveryColor(time) {
      return blend(this.colors.discovery, this.colors.surface, discoveryShade(time, this.discoveryRange))
    },

    // The race's ships against a system's danger, a result of 'map.dangerFlag'.
    dangerOf(row) {
      return dangerFlag(row.danger, (this.features[row.id] || NO_FEATURES).protection)
    },

    // The glyphs Show puts round a system's marker, in the order they take their places: each `{ name, key, path, color, hollow }`, with `name` the glyph's entry in `glyphStyles`; the habitable worlds' badge has their count as `text`, at its own `angle`.
    glyphsOf(row) {
      const features = this.features[row.id] || NO_FEATURES
      const marks = this.marksSet
      const names = []

      if (marks.has('ruins') && features.ruins.length) {
        const states = new Set(features.ruins.map((ruin) => ruinState(ruin).value))

        names.push(`ruins-${['identified', 'found', 'used'].find((state) => states.has(state))}`)
      }

      if (marks.has('constructs') && features.constructs.length) {
        names.push(features.constructs.some((site) => site.active) ? 'constructs-active' : features.constructs.some((site) => site.active === null) ? 'constructs-unknown' : 'constructs-dormant')
      }

      if (marks.has('rifts') && features.rifts) {
        names.push('rifts')
      }

      if (marks.has('wrecks') && features.wrecks) {
        names.push('wrecks')
      }

      if (marks.has('ships') && features.ships) {
        names.push(features.military ? 'ships-military' : 'ships-commercial')
      }

      if (marks.has('shipyards') && features.shipyards) {
        names.push('shipyards')
      }

      if (marks.has('waypoints') && features.waypoints) {
        names.push('waypoints')
      }

      if (marks.has('remote') && this.remoteBySystem[row.id]) {
        names.push('remote')
      }

      if (marks.has('contacts') && features.contacts.length) {
        const contact = features.contacts[0]

        names.push(contact.identity && !isUnlearnt(contact.identity) ? 'contacts-missing' : `contacts-${contact.status}`)
      }

      if (marks.has('flags') && row.flags.length) {
        names.push('flags')
      }

      if (marks.has('tags') && this.tagSystems[row.id]) {
        names.push(this.tagSystems[row.id].stale ? 'tags-stale' : 'tags')
      }

      if (marks.has('buoys') && this.buoyedSystems.has(`${row.id}`)) {
        names.push('buoys')
      }

      const glyphs = names.map((name) => {
        const style = this.glyphStyles[name]

        return { name, key: `${name}:${style.color}`, path: style.path, offset: style.offset, color: style.color, hollow: Boolean(style.hollow) }
      })
      const habitable = marks.has('habitable') && this.habitableBands[row.id] ? this.habitableBands[row.id][0] : 0

      if (habitable) {
        const { color } = this.glyphStyles.habitable

        glyphs.push({ name: 'habitable', key: `habitable:${color}:${habitable}`, text: String(habitable), angle: BADGE_ANGLE, color, hollow: false })
      }

      return glyphs
    },

    // What a line under the name says for a system, or '' where it has nothing to say.
    markText(mark, row) {
      const features = this.features[row.id] || NO_FEATURES

      if (mark === 'danger') {
        // Flag a shortfall and print the summed protection as an exact decimal.
        const flag = this.dangerOf(row)
        const protection = features.protection

        return row.danger > 0 ? `${flag.value ? '⚠ ' : ''}${this.count(row.danger)} / ${protectionText(protection, this.separator)}` : ''
      }

      if (mark === 'discovered') {
        return row.DiscoveredTime > 0 ? valueOrNull(discoveredDate(this.StartYear, row.DiscoveredTime)) || '' : ''
      }

      return ''
    },

    // A system's name with what Show adds under it: a line for each of danger and the date it was found.
    labelOf(row) {
      const lines = MARKS.filter((mark) => mark.place === 'line' && this.marksSet.has(mark.value)).map((mark) => this.markText(mark.value, row)).filter(Boolean)

      return [row.Name, ...lines].join('\n')
    },

    createGraph() {
      const graph = cytoscape({
        container: this.$refs.canvas,
        style: this.stylesheet(),
        layout: { name: 'preset' },
        minZoom: 0.05,
        maxZoom: 4,
        autoungrabify: this.locked,
      })

      graph.on('mouseover', 'edge', (event) => event.target.addClass('hover'))
      graph.on('mouseout', 'edge', (event) => event.target.removeClass('hover'))
      graph.on('select unselect', 'node', () => this.queueSelection())
      graph.on('dragfree', 'node', () => {
        if (!this.busy) {
          this.refreshLayoutState()
        }
      })
      graph.on('scrollzoom pinchzoom dragpan', () => {
        this.fitted = false
        this.endCentring()
      })
      graph.on('scrollzoom pinchzoom', () => {
        this.zoomedByHand = true
      })
      // Cytoscape tells of a wheel or pinch zoom just after the zoom itself.
      graph.on('zoom', () => queueMicrotask(() => this.zoomChanged()))
      // The borders' names are placed again once the systems settle, not on each frame of a drag or of an animated layout: `dragfree` and `finishBusy` place them when those end.
      graph.on('add remove data dragfree', () => {
        this.labelPlaces = null
      })
      graph.on('position', 'node', (event) => {
        if (this.busy !== 'layout' && !event.target.grabbed()) {
          this.labelPlaces = null
        }
      })
      // The borders lie on a canvas under cytoscape's, drawn again after each frame it draws.
      graph.on('render', () => {
        this.paintBorders()
        this.settle()
      })

      this.graph = graph
      this.sizeBorders()
      this.minimap = createMinimap(graph, this.$refs.minimap, (context, scale) => this.paintMinimap(context, scale))
      this.createMenu()

      // The side panel opening narrows the map; cytoscape only notices the window resizing. A map the user hasn't moved is fitted again, so a larger window isn't left with it in a corner.
      this.resizeObserver = new ResizeObserver(() => {
        this.sizeBorders()

        // A view the user or a link has placed keeps its middle through the resize: the stage settles its size after the map opens and when the side panel opens, and a pan kept as it was would carry a centred system off the middle.
        const zoom = graph.zoom()
        const pan = graph.pan()
        const middle = { x: (graph.width() / 2 - pan.x) / zoom, y: (graph.height() / 2 - pan.y) / zoom }

        graph.resize()

        if (this.centring) {
          graph.stop()
          this.centreOn(this.centring.node, this.centring.zoom)
        } else if (this.fitted && !this.busy) {
          graph.fit(undefined, 40)
        } else if (!this.fitted) {
          graph.pan({ x: graph.width() / 2 - middle.x * zoom, y: graph.height() / 2 - middle.y * zoom })
        }

        this.paintBorders()
        this.minimap.refresh()
      })
      this.resizeObserver.observe(this.$refs.stage)
    },

    // A zoom by hand restyles the rings once it pauses, not at each step on the way: on a large map each restyle takes the better part of a second. Any other zoom restyles them at once.
    zoomChanged() {
      clearTimeout(this.zoomStyleTimer)

      if (!this.zoomedByHand) {
        this.setZoomStyle(this.graph.zoom())
        return
      }

      this.zoomedByHand = false
      this.zoomStyleTimer = setTimeout(() => this.setZoomStyle(this.graph.zoom()), ZOOM_PAUSE_MS)
    },

    // One more frame once the map is quiet, for cytoscape to make its picture of the map (see SETTLE_MS). That frame doesn't ask for another.
    settle() {
      clearTimeout(this.settleTimer)

      if (this.settling) {
        this.settling = false
        return
      }

      this.settleTimer = setTimeout(() => {
        this.settling = true
        this.graph.forceRender()
      }, SETTLE_MS)
    },

    // Zoomed out, the broken rings grow thicker and their gaps wider, in the steps of RING_SCALES. Markers keep their size: growing them to stay visible means restyling every one at each step, seconds of zooming on a large map.
    setZoomStyle(zoom) {
      const scale = ringScaleAt(zoom)

      if (scale !== this.ringScale) {
        this.ringScale = scale
        this.graph.nodes('[borderStyle != "solid"]').updateStyle()
      }
    },

    sizeBorders() {
      const canvas = this.$refs.borders
      const ratio = window.devicePixelRatio || 1

      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round(canvas.clientHeight * ratio)
    },

    // Where the borders find a system: its place on the map now, or nothing before it is added, and its marker's size.
    borderGeometry() {
      return {
        tint: this.borderTint,
        positionOf: (id) => {
          const node = this.graph.getElementById(id)

          return node.nonempty() ? node.position() : null
        },
        sizeOf: (id) => this.rowById[id].size,
      }
    },

    borderLabels() {
      if (!this.labelPlaces) {
        this.labelPlaces = placeLabels(this.$refs.borders.getContext('2d'), this.borderParts, {
          ...this.borderGeometry(),
          type: this.typeface,
          systems: this.systemRows.map((row) => row.id),
          links: this.links.list,
          nameOf: (id) => this.labelOf(this.rowById[id]),
        })
      }

      return this.labelPlaces
    },

    // Shift and the wheel zoom faster than cytoscape's own wheel zoom, round the pointer. This runs before cytoscape sees the wheel, which it then doesn't.
    shiftWheel(event) {
      if (!event.shiftKey || !this.graph || !this.$refs.canvas.contains(event.target)) {
        return
      }

      const box = this.$refs.canvas.getBoundingClientRect()

      event.preventDefault()
      event.stopPropagation()
      this.fitted = false
      this.zoomedByHand = true
      this.graph.zoom({ level: this.graph.zoom() * wheelZoom(event), renderedPosition: { x: event.clientX - box.left, y: event.clientY - box.top } })
    },

    paintBorders() {
      const canvas = this.$refs.borders

      if (!this.graph || !canvas) {
        return
      }

      const context = canvas.getContext('2d')
      const ratio = window.devicePixelRatio || 1
      const zoom = this.graph.zoom()
      const pan = this.graph.pan()

      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * pan.x, ratio * pan.y)
      drawBorders(context, this.borderParts, { ...this.borderGeometry(), zoom, ink: this.composition.names.ink, halo: this.composition.names.halo, places: showsLabels(zoom, this.typeface) ? this.borderLabels() : null, type: this.typeface })
    },

    // The overview: the borders, links and systems, without names. A system is a dot in the colour it shows most: the larger share of its pie, else its fill.
    paintMinimap(context, scale) {
      const { colors } = this

      drawBorders(context, this.borderParts, { ...this.borderGeometry(), zoom: scale })
      context.lineWidth = 1 / scale
      context.strokeStyle = colors.link
      context.beginPath()
      this.graph.edges().forEach((edge) => {
        const a = edge.source().position()
        const b = edge.target().position()

        context.moveTo(a.x, a.y)
        context.lineTo(b.x, b.y)
      })
      context.stroke()
      this.graph.nodes().forEach((node) => {
        const { x, y } = node.position()
        const done = node.data('pieDone')
        const left = node.data('pieLeft')

        context.beginPath()
        context.arc(x, y, Math.max(node.data('size') / 2, 1.5 / scale), 0, 2 * Math.PI)
        context.fillStyle = done || left ? (done >= left ? colors.done : colors.left) : node.data('fill')
        context.fill()
      })
    },

    // The right-click menu: Minerals and the Colonization Planner for the selection, pin or unpin, and the System View for a single system. Its icons take the ink the preset sets for a surface filled with a named colour (`inks.onColor`), as the wedge is the primary colour and the active one a categorical slot; the menu's own white is under 3:1 on a light primary.
    createMenu() {
      if (this.menu) {
        this.menu.destroy()
      }

      const icon = (name) => `<span><i class="v-icon mdi ${name}"></i></span>`

      this.menu = this.graph.cxtmenu({
        menuRadius: 100,
        selector: 'node',
        fillColor: rgba(this.theme.primary, MAP_MENU.fillAlpha),
        activeFillColor: rgba(this.theme.categorical[MAP_MENU.activeSlot], MAP_MENU.activeAlpha),
        itemColor: this.appearance.inks.onColor,
        indicatorSize: 36,
        maxSpotlightRadius: 100,
        commands: (node) => {
          let selected = this.graph.nodes(':selected')

          if (!selected.contains(node)) {
            selected.unselect()
            selected = node
            node.select()
          }

          const ids = selected.map((element) => element.id())
          const commands = [
            { content: icon('mdi-diamond-stone'), select: () => this.$router.push(this.mineralsLink(ids)) },
            { content: icon('mdi-earth'), select: () => this.$router.push(this.plannerLink(ids)) },
            { content: icon(ids.every((id) => this.pinnedSet.has(id)) ? 'mdi-lock-open-variant' : 'mdi-lock'), select: () => this.togglePins(ids) },
          ]

          if (ids.length === 1) {
            commands.push({ content: icon('mdi-orbit'), select: () => this.openSystemView(ids[0]) })
          }

          return commands
        },
      })
    },

    // Starts the map afresh for the game and race shown, as the player left it if they have been here. The previous race's reads no longer count as loaded: every read depends on the race and runs again, and until it settles `ready` keeps a sync from drawing the old rows in the new view.
    resetGraph() {
      this.loadErrors = {}
      this.endCentring()

      if (this.graph) {
        this.graph.elements().remove()
      }

      this.mapKey = this.settingsPrefix
      this.kept = this.mapKey ? keptMaps.get(this.mapKey) || null : null
      this.syncedStart = null
      this.fitPending = true
      // The view shows the whole map and the user hasn't moved it since, so a resize fits it again.
      this.fitted = this.kept ? this.kept.fitted : true
      this.before = this.kept ? this.kept.before : null
      this.selectedIds = this.kept ? [...this.kept.selectedIds] : []
      this.movedIds = []
      this.quality = null
    },

    // The map moves to another key of what the player left (a campaign settled after the race was picked, or another one): the race's own data is the same, so no read is run again and the graph is not cleared. What was kept under the new key (places, view, selection) is picked up and the graph is drawn again; with nothing kept under it after another campaign, the selection and the places moved belonged to that campaign and go.
    retargetKept() {
      const left = this.mapKey

      this.keepMap()
      this.mapKey = this.settingsPrefix
      this.kept = keptMaps.get(this.mapKey) || null

      if (this.kept) {
        this.fitted = this.kept.fitted
        this.before = this.kept.before
        this.selectedIds = [...this.kept.selectedIds]
      } else if (left) {
        this.fitted = true
        this.before = null
        this.selectedIds = []
      }

      this.movedIds = []
      this.syncedStart = null
      this.fitPending = true
      this.scheduleSync()
    },

    // Loads the bold face of a bundled family for the marker images; a system family has none, and a face that fails to load leaves the images with the family's name alone.
    async loadGlyphFace(family) {
      const uri = await glyphFace(family)

      if (uri && this.roles.family === family) {
        this.glyphFace = { family, uri }
      }
    },

    // Remembers the map as it is, for `resetGraph` to pick up when the player comes back to it.
    keepMap() {
      if (this.mapKey && this.graph && this.syncedStart) {
        keptMaps.set(this.mapKey, {
          positions: this.graphPositions(),
          syncedStart: this.syncedStart,
          zoom: this.graph.zoom(),
          pan: { ...this.graph.pan() },
          fitted: this.fitted,
          selectedIds: [...this.selectedIds],
          before: this.before,
        })
      }
    },

    scheduleSync() {
      if (this.syncQueued) {
        return
      }

      this.syncQueued = true
      this.$nextTick(() => {
        this.syncQueued = false
        this.syncGraph()
      })
    },

    // Brings the map in line with the save. A system the player has moved since the last sync stays where it is; the rest go where the save now has them. Back on a map the player left, the places they left it with stand in for the graph's.
    syncGraph() {
      if (!this.ready || !this.$refs.canvas) {
        return
      }

      if (this.busy) {
        this.syncPending = true

        return
      }

      if (!this.graph) {
        if (!this.facesReady) {
          return
        }

        this.createGraph()
      }

      const kept = this.kept
      const current = kept ? kept.positions : this.graphPositions()
      const previous = (kept ? kept.syncedStart : this.syncedStart) || {}
      const positions = {}

      this.systemRows.forEach(({ id }) => {
        const now = current[id]
        const was = previous[id]

        positions[id] = now && was && !samePlace(now, was) ? now : this.startPositions[id]
      })

      this.syncedStart = this.startPositions
      this.buildElements(positions)

      this.kept = null

      if (this.fitPending) {
        this.fitPending = false

        if (kept && !kept.fitted) {
          this.graph.viewport({ zoom: kept.zoom, pan: kept.pan })
        } else {
          this.graph.fit(undefined, 40)
        }
      }

      this.refreshLayoutState()

      this.focusPending()
    },

    buildElements(positions) {
      const graph = this.graph
      const { systemRows: rows, links: { list: links }, pinnedSet } = this
      const nodes = graph.nodes()
      const edges = graph.edges()
      const selected = new Set(this.selectedIds)
      const nodeData = (row) => ({ size: row.size, ...this.markerData(row) })
      const linkData = ({ gate, travel, galactic }, dim) => ({ gate, travel, galactic, dim })
      // Reusing a live graph avoids a full repaint, but restoring a campaign's view must also discard transient state such as highlighted edges.
      const sameTopology = !this.fitPending && nodes.length === rows.length && edges.length === links.length && rows.every((row, index) => nodes[index].id() === row.id) && links.every(({ id, source, target }, index) => {
        const data = edges[index].data()

        return data.id === id && data.source === source && data.target === target
      })

      graph.batch(() => {
        if (sameTopology) {
          rows.forEach((row, index) => {
            const node = nodes[index]
            const data = nodeData(row)
            const current = node.data()

            if (Object.keys(data).some((key) => data[key] !== current[key])) {
              node.data(data)
            }

            const position = positions[row.id]
            const previous = node.position()
            const moved = position.x !== previous.x || position.y !== previous.y
            const locked = node.locked()
            const pinned = pinnedSet.has(row.id)

            // A saved position can move even if its marker is pinned; the setter ignores locked nodes.
            if (locked && (moved || !pinned)) node.unlock()
            if (moved) node.position(position)
            if (pinned && (!locked || moved)) node.lock()

            const picked = selected.has(row.id)

            if (node.selected() !== picked) node[picked ? 'select' : 'unselect']()
          })
          links.forEach((link, index) => {
            const edge = edges[index]
            const data = linkData(link, edge.source().data('dim') || edge.target().data('dim'))
            const current = edge.data()

            if (data.gate !== current.gate || data.travel !== current.travel || data.galactic !== current.galactic || data.dim !== current.dim) {
              edge.data(data)
            }
          })
        } else {
          const markers = Object.fromEntries(rows.map((row) => [row.id, nodeData(row)]))

          graph.elements().remove()
          graph.add([
            ...rows.map((row) => ({
              group: 'nodes',
              data: { id: row.id, ...markers[row.id] },
              position: { ...positions[row.id] },
              locked: pinnedSet.has(row.id),
              selected: selected.has(row.id),
              pannable: this.locked,
            })),
            ...links.map((link) => ({
              group: 'edges',
              data: { id: link.id, source: link.source, target: link.target, ...linkData(link, markers[link.source].dim || markers[link.target].dim) },
            })),
          ])
        }
      })

      this.queueSelection()
    },

    restyle() {
      if (!this.graph) {
        return
      }

      this.graph.batch(() => {
        this.graph.nodes().forEach((node) => {
          const row = this.rowById[node.id()]

          if (row) {
            const data = this.markerData(row)
            const current = node.data()

            if (Object.keys(data).some((key) => current[key] !== data[key])) {
              node.data(data)
            }

            const pinned = this.pinnedSet.has(row.id)

            if (node.locked() !== pinned) {
              node[pinned ? 'lock' : 'unlock']()
            }
          }
        })
        this.fadeLinks()
      })
    },

    // Settles when the marker images carry the face of the family in force and the graph has loaded every one of them, so a capture shows the counts as the screen does.
    async markersReady() {
      let ready

      do {
        ready = this.glyphReady
        await ready
      } while (ready !== this.glyphReady)

      await this.$nextTick()

      if (!this.graph) {
        return
      }

      this.restyle()
      const renderer = this.graph.renderer()
      const images = new Set(this.graph.nodes().map((node) => node.data('image')).filter(Boolean))

      await Promise.all([...images].map((url) => renderer.getCachedImage(url, null, () => undefined).decode().catch(() => undefined)))
    },

    // Sets only which systems and links are faint, from the marks each marker already has.
    refade() {
      if (!this.graph) {
        return
      }

      this.graph.batch(() => {
        this.graph.nodes().forEach((node) => {
          const row = this.rowById[node.id()]
          const dim = Boolean(row) && this.fades(row, node.data('marked'))

          if (node.data('dim') !== dim) {
            node.data('dim', dim)
          }
        })
        this.fadeLinks()
      })
    },

    // A link fades with either of its systems.
    fadeLinks() {
      this.graph.edges().forEach((edge) => {
        const dim = Boolean(edge.source().data('dim') || edge.target().data('dim'))

        if (edge.data('dim') !== dim) {
          edge.data('dim', dim)
        }
      })
    },

    graphPositions() {
      const positions = {}

      if (this.graph) {
        this.graph.nodes().forEach((node) => {
          const { x, y } = node.position()

          positions[node.id()] = { x, y }
        })
      }

      return positions
    },

    // Which systems sit away from their saved place, and how tidy the map is.
    refreshLayoutState() {
      const positions = this.graphPositions()

      this.movedIds = Object.keys(positions).filter((id) => !this.savedPositions[id] || !samePlace(positions[id], this.savedPositions[id]))
      this.quality = this.systemRows.length ? layoutQuality({ edges: this.linkPairs, positions }) : null
    },

    queueSelection() {
      if (this.selectionQueued) {
        return
      }

      this.selectionQueued = true
      Promise.resolve().then(() => {
        this.selectionQueued = false
        this.selectedIds = this.graph ? this.graph.nodes(':selected').map((node) => node.id()) : []
      })
    },

    clearSelection() {
      if (this.graph) {
        this.graph.nodes(':selected').unselect()
      }

      this.selectedIds = []
      this.pointId = null
      this.foundId = null
    },

    // Ctrl-F (Cmd-F) moves to the find field with its text selected and its list open, in place of the browser's own find, while the field is on the page.
    findKey(event) {
      const field = this.$refs.find

      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || typeof event.key !== 'string' || event.key.toLowerCase() !== 'f' || !field) {
        return
      }

      event.preventDefault()
      field.focus()

      if (field.$refs.input) {
        field.$refs.input.select()
      }

      field.activateMenu()
    },

    focusSystem(id) {
      const node = this.graph && this.graph.getElementById(String(id))

      if (!node || node.empty()) {
        return
      }

      this.graph.nodes(':selected').unselect()
      node.select()
      this.selectedIds = [node.id()]
      this.fitted = false
      this.centreOn(node, Math.max(this.graph.zoom(), 1))
    },

    // Ends a running centring: the player's own pan or zoom, or a map reset, takes the view over, so a resize does not carry it back to the node.
    endCentring() {
      if (this.centring) {
        this.centring = null
        this.graph?.stop()
      }
    },

    // Animates the view to `zoom` with `node` at the middle of the map. The pan is worked out for the target zoom, as an animation given a centre and a zoom together ends off the middle wherever the zoom changes; a resize while it runs starts it again for the new size.
    centreOn(node, zoom) {
      const position = node.position()

      this.centring = Object.freeze({ node, zoom })
      this.graph.animate({ zoom, pan: { x: this.graph.width() / 2 - position.x * zoom, y: this.graph.height() / 2 - position.y * zoom } }, { duration: 400, complete: () => { this.centring = null } })
    },

    leaveTask(previous) {
      if (previous.find === 'map.arrange') this.arrangeMenu = false
    },

    // The map shows the system the link names, or none, and selects the jump point it names in that system.
    applyLink(query) {
      const id = queryId(query.system)

      this.pointId = id === null ? null : queryId(query.point)

      if (id === null) {
        this.pendingFocus = null
        this.clearSelection()
      } else {
        this.pendingFocus = String(id)
        this.focusPending()
      }
    },

    // Selects and centres the system a link named once the map has it.
    focusPending() {
      if (this.pendingFocus && this.graph && this.syncedStart) {
        const id = this.pendingFocus

        this.focusSystem(id)
        this.pendingFocus = null
      }
    },

    focusOrigin() {
      const node = this.graph && this.originId && this.graph.getElementById(this.originId)

      if (node && node.nonempty()) {
        this.fitted = false
        this.centreOn(node, 1)
      }
    },

    fitView() {
      if (this.graph) {
        this.fitted = true
        this.graph.animate({ fit: { eles: this.graph.elements(), padding: 40 } }, { duration: 400 })
      }
    },

    togglePins(ids) {
      const pinned = new Set(this.pinned)
      const unpin = ids.every((id) => pinned.has(id))

      ids.forEach((id) => (unpin ? pinned.delete(id) : pinned.add(id)))
      this.pinned = [...pinned]
    },

    unpinAll() {
      this.pinned = []
    },

    // Makes `ids` one cluster, taking them out of any they were in.
    keepTogether(ids) {
      const taken = new Set(ids)
      const groups = this.groups.map((group) => group.filter((id) => !taken.has(id))).filter((group) => group.length > 1)

      this.groups = [...groups, [...ids]]
    },

    // Takes `ids` out of their clusters; a cluster left with one system ends.
    leaveGroups(ids) {
      const leaving = new Set(ids)

      this.groups = this.groups.map((group) => group.filter((member) => !leaving.has(member))).filter((group) => group.length > 1)
    },

    dropGroup(index) {
      this.groups = this.groups.filter((_group, i) => i !== index)
    },

    // Selects the systems of the cluster at `index` and centres the view on them.
    selectGroup(index) {
      const members = new Set(this.groups[index])
      const nodes = this.graph.nodes().filter((node) => members.has(node.id()))

      this.graph.nodes(':selected').unselect()
      nodes.select()
      this.fitted = false
      this.graph.animate({ center: { eles: nodes } }, { duration: 400 })
    },

    openSystemView(id) {
      this.systemViewId = String(id)
      this.systemDialog = true
    },

    // Runs a cytoscape layout; the toolbar waits for it to stop.
    runLayout(options) {
      if (this.layoutInstance) {
        const running = this.layoutInstance

        this.layoutInstance = null
        running.stop()
      }

      const layout = this.graph.layout(options)

      this.layoutInstance = layout
      this.busy = 'layout'
      layout.one('layoutstop', () => {
        if (this.layoutInstance === layout) {
          this.layoutInstance = null
          this.finishBusy()
        }
      })
      layout.run()
    },

    animateTo(positions, fit = false) {
      this.fitted = this.fitted || fit
      this.runLayout({
        name: 'preset',
        positions: (node) => positions[node.id()],
        fit,
        padding: 40,
        animate: true,
        animationDuration: 700,
        animationEasing: 'ease-in-out-cubic',
      })
    },

    stopBusy() {
      this.run = null

      if (this.layoutInstance) {
        const running = this.layoutInstance

        this.layoutInstance = null
        running.stop()
      }

      this.finishBusy()
    },

    finishBusy() {
      this.busy = null
      this.phase = null
      this.progress = 0
      this.labelPlaces = null
      this.refreshLayoutState()

      if (this.syncPending) {
        this.syncPending = false
        this.syncGraph()
      }
    },

    // Lays the map on a grid with `gridLayout`, a slice at a time, then moves the systems there.
    async arrangeMap() {
      if (!this.graph || this.busy) {
        return
      }

      this.arrangeMenu = false

      const positions = this.graphPositions()
      const before = layoutQuality({ edges: this.linkPairs, positions })
      const iterator = gridLayout({
        nodes: this.systemRows.map((row) => ({ id: row.id, group: this.keepTogetherKeys[row.id] || null, pinned: this.pinnedSet.has(row.id), nexus: this.arrange.nexuses && this.nexusIds.has(row.id) })),
        edges: this.linkPairs,
        capitalId: this.capitalId,
        positions,
        options: { mode: this.arrange.mode, spacing: this.arrange.spacing, diagonals: this.arrange.diagonals },
      })
      const run = {}
      let step

      this.run = run
      this.busy = 'arrange'
      this.phase = null
      this.progress = 0

      try {
        do {
          const end = performance.now() + SLICE_MS

          do {
            step = iterator.next()
          } while (!step.done && performance.now() < end)

          if (!step.done) {
            this.phase = step.value.phase
            this.progress = Math.max(this.progress, overallProgress(this.arrange.mode, step.value))
            await nextTask()
          }

          if (this.run !== run) {
            return
          }
        } while (!step.done)
      } catch (error) {
        if (this.run === run) {
          this.run = null
          this.finishBusy()
        }

        this.activateSnackbar({ color: 'error', prose: [{ label: 'Arrange' }, { text: ` failed: ${error.message}` }] })

        return
      }

      this.run = null
      this.before = before
      this.animateTo(step.value.positions, true)
    },

    edgeLength(edge) {
      if (this.linkLength === 'galactic') {
        return edge.data('galactic') ?? 200
      }

      if (this.linkLength === 'travel') {
        return edge.data('travel') ?? 200
      }

      return LINK_LENGTHS.find((option) => option.value === this.linkLength).length
    },

    applyForces() {
      this.before = null
      this.runLayout({
        name: 'fcose',
        randomize: false,
        fit: false,
        avoidOverlap: true,
        nodeDimensionsIncludeLabels: false,
        quality: 'proof',
        numIter: 16000,
        animate: true,
        animationDuration: 1600,
        animationEasing: 'ease-out',
        ...(this.linkLength === 'auto' ? {} : { idealEdgeLength: (edge) => this.edgeLength(edge) }),
        nodeRepulsion: 15000,
        edgeElasticity: 1,
        gravity: 0.1,
      })
    },

    scramble() {
      this.before = null
      this.runLayout({
        name: 'cola',
        randomize: false,
        fit: false,
        avoidOverlap: false,
        handleDisconnected: true,
        centerGraph: false,
        animate: true,
        refresh: 10,
        animationEasing: 'ease-out',
        ...(this.linkLength === 'auto' ? {} : { edgeLength: (edge) => this.edgeLength(edge) }),
        nodeSpacing: 0,
        maxIterations: 5000,
        maxSimulationTime: 25000,
      })
    },

    revertPositions() {
      this.before = null
      this.animateTo(this.startPositions, true)
    },

    // Writes the systems that moved, in one transaction, as the whole numbers the game reads.
    async savePositions() {
      const positions = this.graphPositions()
      const ids = this.movedIds.filter((id) => positions[id])

      this.saving = true

      try {
        // The database is taken once: a reload or a switch while the map is open replaces `this.database`.
        await savePositions(this.database, { GameID: this.GameID, RaceID: this.RaceID, ids, positions })

        this.saveDialog = false
        this.before = null
        this.activateSnackbar({ color: 'success', text: `Saved the positions of ${ids.length} ${ids.length === 1 ? 'system' : 'systems'}` })
        this.$asyncComputed.systems.update()
      } catch (error) {
        console.error("Couldn't save the positions", error)
        this.activateSnackbar({ color: 'error', text: `Couldn't save the positions: ${failureWords(error)}` })
      } finally {
        this.saving = false
      }
    },

    // The systems that moved as an SQL file to apply to the save by hand, with the whole numbers the write would use: nothing is written to the save, so the moved systems keep their places on the map (and Revert keeps working) until the file is applied and the save read again.
    async savePositionsFile() {
      const positions = this.graphPositions()
      const ids = this.movedIds.filter((id) => positions[id])
      const game = this.games.find((entry) => entry.GameID === this.GameID)
      const names = Object.fromEntries(this.systemRows.map((row) => [row.id, row.Name]))
      const text = positionsSql({ GameID: this.GameID, RaceID: this.RaceID, ids, positions, names, game: game ? game.GameName : '', race: this.raceTitle, date: game ? game.date : '' })

      this.saving = true

      try {
        const result = await ipcRenderer.invoke('save-text', text, `map-positions-${this.GameID}-${this.RaceID}-${this.GameTime}.sql`, 'Save positions as an SQL file', { name: 'SQL script', extensions: ['sql'] })

        if (result && !result.canceled) {
          this.saveDialog = false
          this.activateSnackbar({ color: 'success', text: `Saved the positions of ${ids.length} ${ids.length === 1 ? 'system' : 'systems'} as an SQL file: ${result.filePath}` })
        }
      } catch (error) {
        console.error("Couldn't save the positions file", error)
        this.activateSnackbar({ color: 'error', text: `Couldn't save the positions file: ${failureWords(error)}` })
      } finally {
        this.saving = false
      }
    },

    // The whole map with its borders. Keep both canvases within a bounded size;
    // oversized canvases produce an empty data URL that Image.decode() rejects.
    async exportPng() {
      // Names are measured and drawn in the typeface in force, and the counts in the markers in its bundled face, so both are ready first.
      await whenFontsReady()
      await this.markersReady()

      const graph = this.graph
      const requestedScale = 2 * (window.devicePixelRatio || 1)
      const geometry = this.borderGeometry()
      const composition = this.composition
      const type = this.typeface
      const filename = `map-${this.GameID}-${this.RaceID}-${this.GameTime}.png`

      try {
        const image = new Image()
        let systems
        let places
        let x1
        let y1
        let width
        let height
        let scale
        let legend

        // Export with the rings as zoom 1 draws them, and put the screen's back before the next frame.
        this.setZoomStyle(1)

        try {
          systems = graph.elements().boundingBox({ useCache: false })
          places = this.borderLabels()
          const borders = bordersBox(this.borderParts, geometry, places) || systems

          x1 = Math.min(systems.x1, borders.x1) - 20
          y1 = Math.min(systems.y1, borders.y1) - 20
          width = Math.ceil(Math.max(systems.x2, borders.x2) + 20 - x1)
          height = Math.ceil(Math.max(systems.y2, borders.y2) + 20 - y1)
          // The picture is at least as wide as the legend needs, with the map centred, and the legend's band is under it.
          const wide = Math.max(width, LEGEND_MIN_WIDTH)

          x1 -= (wide - width) / 2
          width = wide
          legend = legendLayout(document.createElement('canvas').getContext('2d'), composition.legend.rows, { width, type })
          scale = Math.min(requestedScale, 8192 / width, 8192 / (height + legend.height), Math.sqrt((32 * 1024 * 1024) / (width * (height + legend.height))))
          // max dimensions use output pixels, independently of display DPI. They also keep the graph raster at the same scale as the border canvas.
          image.src = graph.png({ full: true, maxWidth: Math.ceil(systems.w) * scale, maxHeight: Math.ceil(systems.h) * scale })
        } finally {
          this.setZoomStyle(graph.zoom())
        }

        const canvas = document.createElement('canvas')

        canvas.width = Math.max(1, Math.floor(width * scale))
        canvas.height = Math.max(1, Math.floor((height + legend.height) * scale))
        const context = canvas.getContext('2d')

        // Geometry reads live node positions. Finish the border and background before decoding yields to another map or palette.
        context.setTransform(scale, 0, 0, scale, -x1 * scale, -y1 * scale)
        drawBorders(context, this.borderParts, { ...geometry, zoom: 1, ink: composition.names.ink, halo: composition.names.halo, places, type })
        context.setTransform(scale, 0, 0, scale, 0, 0)
        // Border painting cuts out its interiors. Paint behind the finished shapes, with the page colour under the dots or photograph just as on the stage.
        context.globalCompositeOperation = 'destination-over'

        if (composition.image) {
          drawBackdrop(context, { width, height }, composition.image)
        } else {
          drawGrid(context, { width, height }, composition.grid)
        }

        context.fillStyle = composition.background
        context.fillRect(0, 0, width, height)
        context.globalCompositeOperation = 'source-over'
        await image.decode()
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.drawImage(image, Math.round((systems.x1 - x1) * scale), Math.round((systems.y1 - y1) * scale))
        context.setTransform(scale, 0, 0, scale, 0, 0)
        drawLegend(context, legend, composition.legend, { top: height, width, type })

        const result = await ipcRenderer.invoke('save-png', canvas.toDataURL('image/png').split(',')[1], filename)

        if (!result?.canceled) {
          this.activateSnackbar({ color: 'success', text: `Map exported as PNG (${canvas.width} × ${canvas.height})` })
        }
      } catch (error) {
        this.activateSnackbar({ color: 'error', text: `Couldn't export the map: ${error.message}` })
      }
    },
  },
  asyncComputed: {
    // The known systems with where the race has them on its map, their survey state, the race's colonies there, and the star's place in the galaxy for the free layouts.
    systems: {
      get: tracked('systems', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.Name, FCT_RaceSysSurvey.Xcor, FCT_RaceSysSurvey.Ycor, FCT_RaceSysSurvey.SectorID, FCT_RaceSysSurvey.ControlRaceID, FCT_RaceSysSurvey.DangerRating, FCT_RaceSysSurvey.DiscoveredTime, FCT_RaceSysSurvey.NoAutoRoute, FCT_RaceSysSurvey.MilitaryRestrictedSystem, FCT_RaceSysSurvey.MineralSearchFlag, DIM_KnownSystems.X, DIM_KnownSystems.Y, DIM_KnownSystems.Z, Bodies.Bodies, Bodies.Planets, Bodies.Comets, Bodies.Surveyed as SurveyedBodies, Bodies.GroundSurveys, Locations.Locations, Locations.Surveyed as SurveyedLocations, Colonies.Colonies, Colonies.Population, Colonies.PopulationReported, Colonies.Capital, Stars.Stars, DIM_StellarType.SpectralClass, DIM_StellarType.SpectralNumber, DIM_StellarType.SizeText from FCT_RaceSysSurvey left join FCT_System on FCT_System.SystemID = FCT_RaceSysSurvey.SystemID left join DIM_KnownSystems on DIM_KnownSystems.KnownSystemID = FCT_System.SystemNumber left join (select FCT_SystemBody.SystemID, count(*) as Bodies, sum(FCT_SystemBody.BodyClass in (1, 2)) as Planets, sum(FCT_SystemBody.BodyClass = 5) as Comets, count(FCT_SystemBodySurveys.SystemBodyID) as Surveyed, sum(FCT_SystemBodySurveys.SystemBodyID is not null and FCT_SystemBody.GroundMineralSurvey > 0) as GroundSurveys from FCT_SystemBody inner join FCT_RaceSysSurvey as Known on Known.SystemID = FCT_SystemBody.SystemID and Known.RaceID = ${this.RaceID} and Known.GameID = ${this.GameID} left join FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodySurveys.RaceID = ${this.RaceID} where FCT_SystemBody.GameID = ${this.GameID} group by FCT_SystemBody.SystemID) as Bodies on Bodies.SystemID = FCT_RaceSysSurvey.SystemID left join (select FCT_SurveyLocation.SystemID, count(*) as Locations, count(FCT_RaceSurveyLocation.SystemID) as Surveyed from FCT_SurveyLocation inner join FCT_RaceSysSurvey as Known on Known.SystemID = FCT_SurveyLocation.SystemID and Known.RaceID = ${this.RaceID} and Known.GameID = ${this.GameID} left join FCT_RaceSurveyLocation on FCT_RaceSurveyLocation.SystemID = FCT_SurveyLocation.SystemID and FCT_RaceSurveyLocation.LocationNumber = FCT_SurveyLocation.LocationNumber and FCT_RaceSurveyLocation.RaceID = ${this.RaceID} where FCT_SurveyLocation.GameID = ${this.GameID} group by FCT_SurveyLocation.SystemID) as Locations on Locations.SystemID = FCT_RaceSysSurvey.SystemID left join (select FCT_Population.SystemID, count(*) as Colonies, sum(FCT_Population.Population) as Population, count(FCT_Population.Population) as PopulationReported, max(FCT_Population.Capital) as Capital from FCT_Population where FCT_Population.GameID = ${this.GameID} and FCT_Population.RaceID = ${this.RaceID} group by FCT_Population.SystemID) as Colonies on Colonies.SystemID = FCT_RaceSysSurvey.SystemID left join (select FCT_Star.SystemID, count(*) as Stars, max(case when FCT_Star.ComponentNumber = 1 then FCT_Star.StarTypeID end) as PrimaryType from FCT_Star where FCT_Star.GameID = ${this.GameID} group by FCT_Star.SystemID) as Stars on Stars.SystemID = FCT_RaceSysSurvey.SystemID left join DIM_StellarType on DIM_StellarType.StellarTypeID = Stars.PrimaryType where FCT_RaceSysSurvey.GameID = ${this.GameID} and FCT_RaceSysSurvey.RaceID = ${this.RaceID}`).then(([rows]) => Object.freeze(rows))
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
    sectors: {
      get: tracked('sectors', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_SectorCommand.SectorCommandID, FCT_SectorCommand.SectorName from FCT_SectorCommand where FCT_SectorCommand.GameID = ${this.GameID} and FCT_SectorCommand.RaceID = ${this.RaceID} order by FCT_SectorCommand.SectorCommandID`).then(([rows]) => rows)
      }),
      default: [],
    },
    aliens: {
      get: tracked('aliens', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await this.database.query(`select FCT_AlienRace.AlienRaceID, FCT_AlienRace.AlienRaceName from FCT_AlienRace where FCT_AlienRace.GameID = ${this.GameID} and FCT_AlienRace.ViewRaceID = ${this.RaceID}`).then(([rows]) => rows)
      }),
      default: [],
    },
    features: {
      get: tracked('features', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        return await loadMapFeatures(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: {},
    },
    // Read the race's formations only while the map marks remote formations.
    groundFormations: {
      get: tracked('groundFormations', async function () {
        if (!this.database || !this.GameID || !this.RaceID || !this.marksSet.has('remote')) {
          return null
        }

        return Object.freeze(await loadGroundFormations(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: null,
    },
    // The race's own stationary salvos and the game's option for marking buoyed jump points, read while the map marks them or a jump point is selected (`loadOwnBuoys`).
    buoys: {
      get: tracked('buoys', async function () {
        if (!this.database || !this.GameID || !this.RaceID || !(this.marksSet.has('buoys') || this.pointId !== null)) {
          return null
        }

        return Object.freeze(await loadOwnBuoys(this.database, { GameID: this.GameID, RaceID: this.RaceID }))
      }),
      default: null,
    },
    // Loaded the first time the map shows habitability for the race, and kept for it until the save changes.
    habitability: {
      get: tracked('habitability', async function () {
        const { database } = this

        if (!database || !this.GameID || !this.RaceID) {
          return null
        }

        const key = `${this.GameID}:${this.RaceID}`

        if (this.habitabilityKept && this.habitabilityKept.key === key && this.habitabilityKeptFrom === database) {
          return this.habitabilityKept
        }

        if (!this.needsHabitability) {
          return null
        }

        const habitability = await loadHabitability(database, { GameID: this.GameID, RaceID: this.RaceID })

        this.habitabilityKept = Object.freeze({ key, ...habitability })
        this.habitabilityKeptFrom = database

        return this.habitabilityKept
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.arrange-title:focus-visible { outline-offset: 3px; }
.map-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  // The window less the app bar with its tabs (108), the footer (36) and the layout's padding (24).
  min-height: calc(100vh - 168px);

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px 16px;
  }

  .tool {
    min-width: 0;
  }

  .tool__label {
    height: calc(18px * var(--ae-font-scale));
    line-height: calc(18px * var(--ae-font-scale));
  }

  .tool--find {
    flex: 1 1 120px;
    min-width: 110px;
    max-width: 300px;
  }

  .tool--layer {
    flex: 0 1 200px;
    min-width: 170px;
  }

  .tool--borders {
    flex: 0 1 140px;
    min-width: 120px;
  }

  .tool--tags {
    // The chooser's own value, "All tags (0)", is wider than the field at the monospace face and the largest text size, so the field takes the width it needs there.
    flex: 0 1 200px;
    min-width: 190px;
  }

  .toolbar__layers {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px 16px;
    flex: 1 1 520px;
    min-width: 0;
  }

  .tool--actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }

  .tool--actions .v-btn:not(.v-btn--icon) {
    height: 40px !important;
  }

  .map-card {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .panel {
    margin-top: 0;
  }

  .panel-head {
    gap: 8px 24px;
    padding: 10px 16px;
    font-size: inherit;
    line-height: inherit;
  }

  .map-foot {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 8px 16px 12px;
    border-top: 1px solid var(--ae-border);
  }

  .map-foot__text {
    flex: 1 1 auto;
    min-width: 0;
  }

  // The tracker: the binoculars, then a disc for each mark that is on.
  .map-tracker {
    flex: none;
    padding: 0 8px !important;

    .v-btn__content {
      gap: 4px;
    }
  }

  .legend {
    flex-direction: column;
    flex-wrap: nowrap;
    width: 100%;
    gap: 4px;
  }

  .legend-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
  }

  .legend-item--heading {
    font-weight: 500;
  }

  // A border's swatch: its line and tint, with the layer's dot inside where both show one group.
  .area {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 18px;
    height: 14px;
    border: 2px solid;
    border-radius: 6px;
    margin-right: 6px;

    .dot {
      width: 8px;
      height: 8px;
      margin: 0;
    }
  }

  .dot {
    flex: 0 1 auto;
  }

  .spot {
    display: inline-block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    margin-right: 6px;
  }

  .line {
    display: inline-block;
    width: 18px;
    height: 4px;
    border-radius: 2px;
    margin-right: 6px;
  }

  .line--dashed {
    height: 0;
    border-radius: 0;
    border-top: 3px dashed;
  }

  .legend-item > .map-glyph {
    margin-right: 6px;
  }

  // What a mark by the name reads, as the map's labels show it.
  .sample {
    padding: 0 4px;
    margin-right: 6px;
    border: 1px solid var(--ae-border);
    border-radius: 3px;
    font-variant-numeric: tabular-nums;
  }

  // The Discovery era's As of, in the legend's row: the slider comes first so that it stays put as the year moves, and the text after it keeps the width of its longest reading (every system known, in the last year, with tabular figures) so the row never rewraps.
  .discovery-slider {
    flex: none;
    width: 160px;
    margin: 0 8px 0 0;
    padding: 0;

    .v-input__slot {
      margin: 0;
    }
  }

  .discovery-text {
    display: inline-grid;
    font-variant-numeric: tabular-nums;

    > span {
      grid-area: 1 / 1;
    }
  }

  .discovery-text__widest {
    visibility: hidden;
  }

  .map-controls,
  .map-status {
    position: absolute;
    z-index: 5;
    display: flex;
    align-items: center;
    border: 1px solid var(--ae-border);
    border-radius: 4px;
    background: var(--ae-bg);
  }

  .map-controls {
    top: 8px;
    right: 8px;
    padding: 2px;
  }

  .map-status {
    left: 8px;
    bottom: 8px;
    max-width: calc(100% - 16px);
    gap: 8px;
    padding: 2px 8px;
    font-variant-numeric: tabular-nums;
  }

  .busy-bar {
    width: 120px;
  }

  .map-body {
    // Sized by the room the page leaves, not by its content: a long side panel scrolls inside it rather than stretching the map past the window.
    flex: 1 1 0;
    min-height: 360px;
    display: flex;
    border-top: 1px solid var(--ae-border);
  }

  .map-stage {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    background-color: var(--ae-bg);
    background-image: radial-gradient(var(--map-grid, var(--ae-border)) 1px, transparent 0);
    background-size: 20px 20px;
  }

  .map-backdrop {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  .map-borders {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .map-canvas {
    position: absolute;
    inset: 0;
  }

  .map-empty {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .map-minimap {
    position: absolute;
    right: 12px;
    bottom: 12px;
    width: clamp(120px, 18%, 220px);
    height: clamp(80px, 24%, 150px);
    z-index: 5;
    overflow: hidden;
    border: 1px solid var(--ae-border);
    border-radius: 4px;
    background: var(--ae-chrome);
    cursor: pointer;
    touch-action: none;

    > canvas {
      position: absolute;
      top: 0;
      left: 0;
    }
  }

  .map-minimap__frame {
    position: absolute;
    box-sizing: border-box;
    pointer-events: none;
    background: var(--ae-hover);
    border: 2px solid var(--ae-primary);
  }

  .map-side {
    flex: 0 0 300px;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    padding: 12px 16px 16px;
    border-left: 1px solid var(--ae-border);
  }

  .side-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
  }

  .min-width-0 {
    min-width: 0;
  }

  .facts {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 12px;
    font-size: calc(13px * var(--ae-font-scale));

    dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
    }

    .construct-row {
      grid-column: 1 / -1;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    dt.construct-row {
      margin-top: 8px;
    }

    dd.construct-row {
      margin-bottom: 8px;
    }

    .construct-site + .construct-site {
      margin-top: 12px;
    }
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .side-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;
  }
}

.arrange-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.group-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.free-actions {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}

// The tracker's menu: a short row per mark under its heading.
.tracker-menu {
  .v-subheader {
    height: 28px;
  }

  .v-list-item {
    min-height: 32px;
  }
}
</style>
