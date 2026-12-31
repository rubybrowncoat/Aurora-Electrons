<template>
  <div>
    <v-container fluid class="settings-page">
      <preview-guard v-if="outerPreview" outer :compact="!filePreview || editingTheme || $store.getters['sections/isHidden']('settings.display')" :report="filePreview && filePreview.report" @cancel="dismissPreview" @escape="dismissPreview" @jump="$refs.appearanceDetails.reveal()" />
      <v-alert v-if="settingsError" type="warning" outlined dense class="mt-5 mb-0" data-settings-error>
        <div class="text--primary">{{ settingsError }}</div>
        <div class="text--primary">Defaults are shown. Changes cannot be saved until the file is repaired.</div>
      </v-alert>
      <v-row class="my-0" :inert="settingsError ? '' : null">
        <v-col cols="12" md="6" class="d-flex flex-column py-0">
          <v-card is="page-section" section="settings.display-numbers" class="panel flex-grow-1" data-summary="Set number and ship class formats and choose which empires appear." elevation="1">
            <div class="panel-head"><span>Formats and computer-run empires</span></div>
            <section-guide topic="settings.format" />
            <div class="panel-body">
              <div class="setting">
                <div class="setting__text">
                  <div class="body-2">Thousands separator</div>
                  <div class="caption text--secondary">How every page writes large numbers.</div>
                </div>
                <v-select :value="separatorName" :items="separatorOptions" aria-label="Thousands separator" class="setting__control" dense outlined hide-details @change="setSeparator" />
              </div>
              <div class="setting" data-ship-class-format>
                <div class="setting__text">
                  <div class="body-2">Ship class names</div>
                  <div class="caption text--secondary">Choose how a class's hull designation appears beside its name.</div>
                </div>
                <v-select :value="classNameMode" :items="classNameOptions" aria-label="Ship class names" class="setting__control" dense outlined hide-details @change="setClassNameMode" />
              </div>
              <div class="setting">
                <div class="setting__text">
                  <div class="body-2">Computer-run empires</div>
                  <div class="caption text--secondary"><ui-prose text="Lists the NPR empires on the [[ui:Empires]] page beside the players' ones, so their data can be opened, and adds the [[ui:Rivals]] chart to [[ui:Empire History]]." /></div>
                </div>
                <v-switch :input-value="spyNPR" aria-label="Computer-run empires" class="setting__switch" inset dense hide-details @change="setSpyNPR" />
              </div>
            </div>
          </v-card>
        </v-col>

        <v-col cols="12" md="6" class="d-flex flex-column py-0">
          <v-card is="page-section" section="settings.remembered-views" class="panel flex-grow-1" data-summary="Reset the options, filters and table layouts that the pages remember." elevation="1">
            <div class="panel-head">
              <span>Remembered views</span>
              <v-chip small>{{ count(totalCount) }} {{ totalCount === 1 ? 'value' : 'values' }}</v-chip>
            </div>
            <section-guide topic="settings.views" />
            <div class="panel-body">
              <div class="setting">
                <div class="setting__text">
                  <div class="body-2">{{ empireName || 'The race' }}</div>
                  <div class="caption text--secondary" :data-history-unmatched="Boolean(RaceID) && !campaignId">{{ empireNote }}</div>
                </div>
                <v-btn outlined :disabled="!empireCount" @click="ask('empire')">Reset</v-btn>
              </div>
              <div class="setting">
                <div class="setting__text">
                  <div class="body-2">Every empire and the app-wide views</div>
                  <div class="caption text--secondary">{{ allNote }}</div>
                </div>
                <v-btn outlined color="error" :disabled="!totalCount" @click="ask('all')">Reset all</v-btn>
              </div>
            </div>
          </v-card>
        </v-col>
      </v-row>

      <v-row class="my-0" :inert="settingsError ? '' : null">
        <v-col cols="12" class="d-flex flex-column py-0">
          <v-card is="page-section" section="settings.buoy-history" class="panel flex-grow-1" data-summary="Choose whether to record deployed buoys for the selected empire." elevation="1">
            <div class="panel-head"><span>Buoy history</span></div>
            <section-guide topic="settings.buoy-history" />
            <div class="panel-body">
              <div class="setting">
                <div class="setting__text">
                  <div class="body-2">Record buoy changes</div>
                  <div v-if="canRecordBuoys" class="caption text--secondary">Keep deployed buoys for {{ empireName }} from the next save read. Review changes on <router-link to="/lagrange">Lagrange Points</router-link>. Switching off keeps past observations.</div>
                  <div v-else class="caption text--secondary">Select a player empire in a recognised campaign to record its buoys.</div>
                </div>
                <v-switch :input-value="canRecordBuoys && !!buoyRun(stored, campaignId, RaceID)" aria-label="Record buoy changes" :disabled="!canRecordBuoys" class="setting__switch" inset dense hide-details @change="save(`${racePrefix}.historyBuoys`, $event ? Date.now() : false)" />
              </div>
            </div>
          </v-card>
        </v-col>
      </v-row>

      <v-row class="my-0" :inert="settingsError ? '' : null">
        <v-col cols="12" class="d-flex flex-column py-0">
          <v-card is="page-section" section="settings.display" class="panel flex-grow-1" data-summary="Choose separate themes for Electrons and Aurora, edit colours and manage game artwork." elevation="1">
            <div class="panel-head">
              <span>Theme Manager</span>
              <v-spacer />
              <v-btn v-if="!editingTheme" small outlined data-theme-manager @click="openManager"><v-icon left small>mdi-palette-outline</v-icon>Edit themes</v-btn>
              <v-btn v-else small outlined data-theme-close @click="closeManager">Close editor</v-btn>
            </div>
            <section-guide topic="settings.display" />
            <theme-manager v-if="editingTheme" ref="manager" class="panel-body" :config="config" :initial="shown" :source-xml="sourceXML" @saved="reinstantiateConfig" />
            <div v-show="!editingTheme" class="panel-body">
              <div class="setting" data-theme-policy>
                <div class="setting__text">
                  <div class="body-2">Electrons mode</div>
                  <div class="caption text--secondary"><ui-prose :text="themeNote" /></div>
                </div>
                <div class="setting__buttons" role="group" aria-label="Theme">
                  <v-btn v-for="option in policies" :key="option.id" small :depressed="option.id === shownPolicy" :outlined="option.id !== shownPolicy" :color="option.id === shownPolicy ? 'primary' : undefined" :aria-pressed="String(option.id === shownPolicy)" :data-policy="option.id" @click="setPolicy(option.id)">{{ option.label }}</v-btn>
                </div>
              </div>
              <div class="setting" data-accent-modes>
                <div class="setting__text">
                  <div class="body-2">Section accents</div>
                  <div class="caption text--secondary">{{ accentNote }}</div>
                </div>
                <div class="setting__buttons" role="group" aria-label="Section accents">
                  <v-btn v-for="option in accentOptions" :key="option.id" small :depressed="option.id === accents" :outlined="option.id !== accents" :color="option.id === accents ? 'primary' : undefined" :aria-pressed="String(option.id === accents)" :data-accent-mode="option.id" @click="setAccents(option.id)">{{ option.label }}</v-btn>
                </div>
              </div>
              <div class="setting setting--block">
                <div class="setting__text">
                  <div class="body-2">Electrons theme</div>
                  <div class="caption text--secondary"><ui-prose :text="presetNote" /></div>
                </div>
                <div class="presets" role="group" aria-label="Colour presets">
                  <preset-card v-for="preset in presets" :key="preset.id" :appearance="preset" :active="preset.id === activeId" :applied="preset.id === appliedId" @select="preview" />
                </div>
                <div class="presets__actions">
                  <v-btn v-if="!filePreview" small depressed color="primary" data-preset-action="apply" :disabled="applyBlocked" @click="applyDraft">Apply</v-btn>
                  <v-btn v-if="!outerPreview" small outlined :disabled="!previewing" data-preset-action="cancel" @click="cancelDraft">Cancel</v-btn>
                  <v-btn small text :disabled="activeId === defaultId" data-preset-action="reset" @click="resetDraft">Reset to {{ defaultName }}</v-btn>
                </div>
                <preset-reference v-if="shown.reference" :appearance="shown" />
              </div>
              <div class="setting setting--block" data-appearance-file>
                <div class="setting__text">
                  <div class="body-2">Appearance file</div>
                  <div class="caption text--secondary"><ui-prose :text="fileNote" /></div>
                </div>
                <div class="presets__actions">
                  <v-btn small outlined data-appearance-action="export" @click="exportAppearance">Export {{ shown.name }}</v-btn>
                  <v-btn small outlined data-appearance-action="choose" @click="chooseAppearance">Choose file</v-btn>
                  <input ref="appearanceFile" type="file" accept=".json,application/json" hidden aria-label="Appearance file to import" data-appearance-input @change="readAppearance">
                  <v-btn v-if="removable" small text color="error" data-appearance-action="remove" @click="removeImported">Remove imported appearance</v-btn>
                </div>

                <v-alert v-if="fileProblem && fileProblem.source === 'file'" type="error" text dense class="mb-0" data-appearance-errors>
                  <div class="body-2">{{ fileProblem.fileName }} is rejected, and nothing is changed.</div>
                  <ul class="transfer__list">
                    <li v-for="(error, index) in shownFileErrors" :key="index" data-appearance-error><strong>{{ kindLabel(error.kind) }}.</strong> <span class="transfer__field">{{ error.field }}</span> {{ error.message }}</li>
                  </ul>
                  <div v-if="hiddenFileErrors" class="caption">and {{ count(hiddenFileErrors) }} more</div>
                </v-alert>

                <v-alert v-if="imported.problem" type="warning" text dense class="mb-0" data-appearance-stored-problem>
                  <div class="body-2">The kept appearance file cannot be read, so it is not offered. It stays in the settings as it is until it is removed or another file is applied.</div>
                  <ul class="transfer__list">
                    <li v-for="(error, index) in storedErrors" :key="index"><strong>{{ kindLabel(error.kind) }}.</strong> <span class="transfer__field">{{ error.field }}</span> {{ error.message }}</li>
                  </ul>
                </v-alert>

                <appearance-file v-if="detail && !editingTheme" ref="appearanceDetails" :entry="detail" :kept="detailKept" @use-font="useFont">
                  <template v-if="filePreview">
                    <label v-if="needsAcknowledgement"><input v-model="acknowledged" type="checkbox" data-appearance-confirm>{{ acknowledgementLabel }}</label>
                    <button type="button" :disabled="applyBlocked" data-preset-action="apply" @click="applyDraft">Apply</button>
                  </template>
                </appearance-file>
              </div>
              <div class="setting setting--block" data-aurora-palette>
                <div class="setting__text">
                  <div class="body-2">Aurora palette</div>
                  <div class="caption text--secondary"><ui-prose :text="auroraNote" /></div>
                </div>
                <div class="presets__actions">
                  <v-btn small outlined data-aurora-action="choose" @click="chooseAuroraConfig">Choose {{ configName }}</v-btn>
                  <input ref="auroraConfig" type="file" accept=".xml,text/xml,application/xml" hidden aria-label="Aurora palette file to import" data-aurora-input @change="readAppearance">
                </div>

                <v-alert v-if="fileProblem && fileProblem.source === 'aurora'" type="error" text dense class="mb-0" data-aurora-errors>
                  <div class="body-2">{{ fileProblem.fileName }} is rejected, and nothing is changed.</div>
                  <ul class="transfer__list">
                    <li v-for="(error, index) in shownFileErrors" :key="index" data-aurora-error :data-aurora-error-kind="error.kind"><strong>{{ kindLabel(error.kind) }}.</strong> <span class="transfer__field">{{ error.field }}</span> {{ error.message }}</li>
                  </ul>
                </v-alert>

                <aurora-palette v-if="auroraReport" :report="auroraReport" />
              </div>
              <font-choice class="setting setting--block" :config="config" @changed="reinstantiateConfig" />
            </div>
          </v-card>
        </v-col>
      </v-row>

      <v-row class="my-0" :inert="settingsError ? '' : null">
        <v-col cols="12" class="d-flex flex-column py-0">
          <v-card is="page-section" section="settings.preferences-io" class="panel flex-grow-1" data-summary="Export preferences for backup or transfer, and preview changes before importing them." elevation="1">
            <div class="panel-head">
              <span>Export and import preferences</span>
              <v-chip v-if="backup" small>Undo kept</v-chip>
            </div>
            <section-guide topic="settings.transfer" />
            <div class="panel-body">
              <div class="setting setting--block">
                <div class="setting__text">
                  <div class="body-2">Export</div>
                  <div class="caption text--secondary">{{ exportNote }}</div>
                </div>
                <div class="transfer__choices" role="group" aria-label="Categories to export">
                  <v-checkbox v-for="category in categories" :key="category.id" v-model="exportCategories" :value="category.id" class="transfer__choice" dense hide-details :data-export-category="category.id">
                    <template #label>
                      <span>{{ category.title }}<span class="caption text--secondary d-block">{{ category.note }}</span></span>
                    </template>
                  </v-checkbox>
                </div>
                <div class="presets__actions">
                  <v-btn small depressed color="primary" :disabled="!exportCategories.length || busy" data-transfer-action="export" @click="exportFile">Export file</v-btn>
                </div>
              </div>

              <div class="setting setting--block">
                <div class="setting__text">
                  <div class="body-2">Import</div>
                  <div class="caption text--secondary">{{ importNote }}</div>
                </div>
                <div class="presets__actions">
                  <v-btn small outlined :loading="busy" data-transfer-action="choose" @click="chooseFile">Choose file</v-btn>
                  <input ref="file" type="file" accept=".json,application/json" hidden aria-label="Preferences file to import" data-transfer-file @change="readFile">
                </div>

                <v-alert v-if="parsed && parsed.errors" type="error" text dense class="mb-0" data-transfer-errors>
                  <div class="body-2">{{ parsed.fileName }} is rejected, and nothing is changed.</div>
                  <ul class="transfer__list">
                    <li v-for="error in shownErrors" :key="error.field"><span class="transfer__field">{{ error.field }}</span> {{ error.message }}</li>
                  </ul>
                  <div v-if="hiddenErrors" class="caption">and {{ count(hiddenErrors) }} more</div>
                </v-alert>

                <template v-else-if="plan">
                  <div>
                    <div class="body-2">{{ parsed.fileName }}</div>
                    <div class="caption text--secondary" data-transfer-mapping>From {{ sourceText }} to {{ targetText }}.</div>
                  </div>
                  <v-alert :type="plan.identity.confirm ? 'warning' : 'info'" text dense class="mb-0" data-transfer-identity>{{ plan.identity.text }}</v-alert>
                  <div class="transfer__choices" role="group" aria-label="Categories to import">
                    <v-checkbox v-for="category in bundleCategories" :key="category.id" v-model="importCategories" :value="category.id" class="transfer__choice" dense hide-details :data-import-category="category.id">
                      <template #label>
                        <span>{{ category.title }}<span class="caption text--secondary d-block">{{ count(category.count) }} {{ valuesOf(category.count) }} in the file</span></span>
                      </template>
                    </v-checkbox>
                  </div>
                  <v-alert v-for="problem in plan.problems" :key="problem" type="error" text dense class="mb-0" data-transfer-problem>{{ problem }}</v-alert>
                  <div v-if="plan.changes.length" class="transfer__table" data-transfer-changes>
                    <v-simple-table dense>
                      <thead>
                        <tr>
                          <th>Setting</th>
                          <th>Applies to</th>
                          <th>Now</th>
                          <th>After the import</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="change in plan.changes" :key="change.fullKey">
                          <td><span class="transfer__field">{{ change.key }}</span></td>
                          <td>{{ change.scope === 'race' ? 'The race' : 'App-wide' }}</td>
                          <td><span class="transfer__field">{{ change.category === 'sections' ? recordText(change.key, change.old) : shorten(change.old) }}</span></td>
                          <td><span class="transfer__field">{{ change.category === 'sections' ? recordText(change.key, change.value) : shorten(change.value) }}</span></td>
                        </tr>
                      </tbody>
                    </v-simple-table>
                  </div>
                  <div v-else-if="!plan.problems.length" class="caption text--secondary" data-transfer-nothing>{{ nothingNote }}</div>
                  <ul v-if="sectionsPreview" class="transfer__list caption" data-transfer-sections>
                    <li v-if="sectionsPreview.pages.length" data-transfer-section-pages>Section choices change on {{ count(sectionsPreview.pages.length) }} {{ sectionsPreview.pages.length === 1 ? 'page' : 'pages' }}: {{ sectionsPreview.pages.join(', ') }}.</li>
                    <li v-if="sectionsPreview.added.length" data-transfer-custom-added>Custom {{ sectionsPreview.added.length === 1 ? 'page' : 'pages' }} added: {{ sectionsPreview.added.map(({ name }) => name).join(', ') }}.</li>
                    <li v-if="sectionsPreview.categories.length" data-transfer-custom-categories>Custom {{ sectionsPreview.categories.length === 1 ? 'category' : 'categories' }} added or changed: {{ sectionsPreview.categories.map(({ name }) => name).join(', ') }}.</li>
                    <li v-if="sectionsPreview.replaced.length" data-transfer-custom-replaced>Custom {{ sectionsPreview.replaced.length === 1 ? 'page' : 'pages' }} replaced: {{ sectionsPreview.replaced.map(({ name }) => name).join(', ') }}.</li>
                  </ul>
                  <div class="caption text--secondary">{{ unchangedNote }}</div>
                  <div>
                    <div class="caption text--secondary">Not imported:</div>
                    <ul class="transfer__list caption text--secondary" data-transfer-excluded>
                      <li v-for="item in plan.excluded" :key="item.id"><strong>{{ item.title }}.</strong> {{ item.reason }}</li>
                    </ul>
                  </div>
                  <v-checkbox v-if="plan.needsConfirmation" v-model="confirmed" label="Import it into the race anyway" dense hide-details class="mt-0" data-transfer-confirm />
                  <div class="presets__actions">
                    <v-btn small depressed color="primary" :disabled="!canImport" data-transfer-action="import" @click="runImport">Import {{ count(plan.changes.length) }} {{ valuesOf(plan.changes.length) }}</v-btn>
                    <v-btn small outlined data-transfer-action="cancel-import" @click="cancelImport">Cancel</v-btn>
                  </div>
                </template>
              </div>

              <div class="setting setting--block" data-custom-page-file>
                <div class="setting__text">
                  <div class="body-2">One custom page</div>
                  <div class="caption text--secondary">Saves one custom page to a JSON file of its own, or adds the page of such a file as a new custom page. A name already in use gets a number; a section this version lacks is listed and left out.</div>
                </div>
                <div class="presets__actions transfer__page-actions">
                  <v-select v-model="pageToExport" :items="customPageChoices" label="Custom page" dense outlined hide-details class="transfer__page" no-data-text="No custom page yet" data-custom-page-choice />
                  <v-btn small depressed color="primary" :disabled="!pageToExport" data-custom-page-action="export" @click="exportCustomPage">Export page</v-btn>
                  <v-btn small outlined data-custom-page-action="choose" @click="choosePageFile">Import page</v-btn>
                  <input ref="pageFile" type="file" accept=".json,application/json" hidden aria-label="Custom page file to import" data-custom-page-file-input @change="readPageFile">
                </div>

                <v-alert v-if="pageImport && pageImport.errors" type="error" text dense class="mb-0" data-custom-page-errors>
                  <div class="body-2">{{ pageImport.fileName }} is rejected, and nothing is changed.</div>
                  <ul class="transfer__list">
                    <li v-for="(error, index) in shownPageErrors" :key="index"><span class="transfer__field">{{ error.field }}</span> {{ error.message }}</li>
                  </ul>
                  <div v-if="hiddenPageErrors" class="caption">and {{ count(hiddenPageErrors) }} more</div>
                </v-alert>

                <v-alert v-else-if="pageImport" :type="pageImport.dropped.length || pageImport.missingCategory ? 'warning' : 'success'" text dense class="mb-0" data-custom-page-imported :data-custom-page-id="pageImport.id">
                  <div class="body-2">{{ pageImport.fileName }} is added as the custom page {{ pageImport.name }}.</div>
                  <div v-if="pageImport.missingCategory" class="caption" data-custom-page-category-missing :data-fallback="pageImport.missingCategory.fallback">The custom category {{ pageImport.missingCategory.name }} does not exist here, so the page is placed under {{ pageImport.missingCategory.fallbackTitle }}.</div>
                  <template v-if="pageImport.dropped.length">
                    <div class="caption">Left out, because this version has no such section to draw:</div>
                    <ul class="transfer__list">
                      <li v-for="(entry, index) in pageImport.dropped" :key="index" data-custom-page-dropped><span class="transfer__field">{{ entry.key }}</span> {{ entry.title }}</li>
                    </ul>
                  </template>
                  <v-btn small text color="primary" class="px-0" data-custom-page-action="open" @click="openImportedPage">Open the page</v-btn>
                </v-alert>
              </div>

              <div v-if="!backup && backupUnavailable" class="setting" data-transfer-undo-unavailable>
                <div class="setting__text">
                  <div class="body-2">Undo the last import</div>
                  <div class="caption text--secondary">{{ backupUnavailable }}</div>
                </div>
              </div>

              <div v-if="backup" class="setting" data-transfer-undo>
                <div class="setting__text">
                  <div class="body-2">Undo the last import</div>
                  <div class="caption text--secondary"><ui-prose :text="backupNote" /></div>
                </div>
                <v-btn outlined data-transfer-action="undo" @click="undo">Undo</v-btn>
              </div>
            </div>
          </v-card>
        </v-col>
      </v-row>

      <v-row class="my-0" :inert="settingsError ? '' : null">
        <v-col cols="12" class="d-flex flex-column py-0">
          <v-card is="page-section" section="settings.updates" class="panel flex-grow-1" data-summary="Choose whether the app asks GitHub for newer releases, or check for one now." elevation="1">
            <div class="panel-head"><span>New versions</span></div>
            <section-guide topic="settings.updates" />
            <div class="panel-body">
              <div class="setting">
                <div class="setting__text">
                  <div class="body-2">Check automatically</div>
                  <div class="caption text--secondary">Asks GitHub for releases when the app starts and once a day while it stays open. No save, race or system details are sent.<template v-if="!updates.automatic"> This build does not check by itself.</template></div>
                </div>
                <v-switch :input-value="checkForUpdates" aria-label="Check automatically" class="setting__switch" inset dense hide-details data-updates-automatic @change="setCheckForUpdates" />
              </div>
              <div class="setting">
                <div class="setting__text">
                  <div class="body-2">Version {{ version }}</div>
                  <div class="caption text--secondary" data-updates-result>{{ `${updatesNote} ` }}<external-link v-if="newer" :href="releaseUrl(newer.tag)" data-updates-link>Open the release page</external-link></div>
                  <div v-if="updates.system" class="caption text--secondary" role="status" data-updates-asked>{{ updatesAsked }}</div>
                  <div v-if="updates.fault" class="caption text--primary" :data-updates-fault="updates.fault">{{ updates.fault === 'read' ? 'The record of the last request, app-updates.json beside the settings file, cannot be read. It is left as it is, and no automatic check runs until it can be read or is deleted.' : 'The record of the last request, app-updates.json beside the settings file, cannot be written. No automatic check runs until it can be, as each one is recorded before it is sent.' }}</div>
                </div>
                <v-btn outlined :disabled="!updates.system" :loading="updates.checking" data-updates-check @click="checkNow">Check now</v-btn>
              </div>
            </div>
          </v-card>
        </v-col>
      </v-row>

      <v-row class="my-0" :inert="settingsError ? '' : null">
        <v-col cols="12" class="d-flex flex-column py-0">
          <v-card is="page-section" section="settings.sections" class="panel flex-grow-1" data-summary="Show, hide, fold and order the sections of every page, page by page, as each page's Sections drawer does." elevation="1">
            <div class="panel-head"><span>Sections</span></div>
            <section-guide topic="settings.sections" />
            <div class="panel-body">
              <sections-settings />
            </div>
          </v-card>
        </v-col>
      </v-row>

      <v-dialog :value="Boolean(pending)" max-width="460" @input="(open) => !open && (pending = null)">
        <v-card v-if="pending">
          <v-card-title class="subtitle-1">{{ pending.title }}</v-card-title>
          <v-card-text><ui-prose :text="pending.text" /></v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn text @click="pending = null">Cancel</v-btn>
            <v-btn text color="error" @click="reset">Reset</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </v-container>
  </div>
</template>

<script>
import { mapActions, mapGetters, mapState } from 'vuex'
import Config from 'electron-store'

import ExternalLink from '../components/ExternalLink.vue'
import SectionGuide from '../components/guide/SectionGuide.vue'
import UiProse from '../components/help/UiProse.vue'
import AppearanceFile from '../components/settings/AppearanceFile.vue'
import PreviewGuard from '../components/settings/PreviewGuard.vue'
import AuroraPalette from '../components/settings/AuroraPalette.vue'
import FontChoice from '../components/settings/FontChoice.vue'
import PresetCard from '../components/settings/PresetCard.vue'
import PresetReference from '../components/settings/PresetReference.vue'
import { LIBRARY_KEY } from '../utilities/atm/library'
import SectionsSettings from '../components/settings/SectionsSettings.vue'
import PageSection from '../components/page/PageSection.vue'
import countFormat from '../mixins/count-format'
import guideTopics from '../mixins/guide-topics'
import { outcomeText, releaseUrl, versionOf } from '../utilities/app-updates'
import { SETTINGS_TOPICS } from '../utilities/guide/settings'
import { parseLabelRefs } from '../utilities/label-ref'
import { ACCENTS_KEY, ACCENT_MODES, APPEARANCE_KEY, APPEARANCE_SETTINGS, BASELINE_POLICIES, CUSTOM_ID, DEFAULT_PRESET_ID, DRAFT_ID, NO_OVERRIDE, POLICIES, POLICY_KEY, accentMode, activeAppearance, adoptAppearance, appearanceOverride, appearancePolicy, appliedPresetId, applyAccents, applyPolicy, applyPreset, cancelPreview, exportAppearanceFile, importAppearanceFile, importedAppearances, isPreviewing, isReviewing, listAppearances, previewPreset, removeCustom, resolveAppearance, systemMode, unsupportedPresetId } from '../utilities/appearance'
import { KIND_LABELS, MAX_BYTES as FILE_BYTES, appearanceFileName } from '../utilities/appearance-file'
import { CONFIG_NAME, convertAuroraConfig } from '../utilities/aurora-palette'
import { MAX_CONFIG_BYTES } from '../utilities/aurora-xml'
import { ACKNOWLEDGEMENT_WORDS } from '../utilities/appearance-contrast'
import { FONT_KEY, loadFont, previewFont, readFont } from '../utilities/appearance-font'
import { separatedNumber, thousandsSeparator } from '../utilities/math'
import { declaredViews } from '../mixins/persisted-view'
import { legacyCampaignOf } from '../utilities/campaign'
import { buoyRun } from '../utilities/buoy-history'
import { campaignStorage, unmatchedText } from '../utilities/history'
import { appViews as appViewsOf, empireViews, withoutViews as withoutViewsOf } from '../utilities/remembered-views'
import { CATEGORIES, MAX_BYTES, adoptBackup, buildExport, buildSchema, commitImport, exportName, parseBundle, planImport, sameValue, shorten, undoImport } from '../utilities/preferences'
import { CUSTOM_KEY, PAGE_MAX_BYTES, STORE_KEY as CHOICES_KEY, choicesChanged, choicesRecordOf, customPageFile, customPageFileName, customPagesChanged, customRecordIn, customRecordOf, importedCustomPage, mergeCustomPages, missingCategoryOf, pageTitleOf, parseCustomPageFile } from '../utilities/sections'
import { downloadText as download } from '../utilities/download'
import { CLASS_LABEL_KEY, classLabelMode } from '../utilities/ship-class-label'
import { version } from '../../../package.json'

const SEPARATORS = ['Tick', 'Comma', 'Dash', 'Space', 'None']

const CLASS_NAME_OPTIONS = [
  { value: 'name', text: 'Class name only' },
  { value: 'short', text: 'Short designation' },
  { value: 'full', text: 'Full designation' },
]

// App settings and the Game Log's saved presets are not remembered views. A reset keeps them. `darkMode` is no longer written but kept where present.
const APP_SETTINGS = [...APPEARANCE_SETTINGS, LIBRARY_KEY, 'toolbarIconFavourites', 'atmAutomaticRepairs', 'darkMode', 'spyNPR', 'checkForUpdates', 'selectedSeparator', CLASS_LABEL_KEY, 'logPresets']

// The theme policies as the Theme control offers them.
const THEMES = POLICIES.map((id) => ({ id, label: id.charAt(0).toUpperCase() + id.slice(1) }))

// The accent modes as the Section accents control offers them, with what each does.
const ACCENTS = ACCENT_MODES.map((id) => ({ id, label: id.charAt(0).toUpperCase() + id.slice(1), note: { on: 'Each section is drawn in its own accent: the icon in the rail, the tab, the breadcrumb and the washes.', restrained: 'Each accent is mixed halfway toward the neutral one, so the sections are told apart gently.', off: 'Every section is drawn in the neutral accent and is told by its label, icon and place.' }[id] }))
const appViews = (store) => appViewsOf(store, APP_SETTINGS)
const withoutViews = (store, only) => withoutViewsOf(store, APP_SETTINGS, only)

const values = (number) => (number === 1 ? 'value' : 'values')

// Every page and component module declares its remembered fields as it is loaded, which is on its first visit, so the allowlist of what can be exported and imported is complete only once all of them are. They load together the first time a file is exported or chosen, and the declarations are kept.
// The Settings components are left out: this page imports them already, and they declare nothing.
const declaringModules = import.meta.glob(['../pages/*.vue', '../components/**/*.vue', '!../components/settings/*.vue'])
let declarations = null

const loadDeclarations = () => {
  if (!declarations) {
    declarations = Promise.all(Object.values(declaringModules).map((load) => load())).then(() => declaredViews())
    declarations.catch(() => { declarations = null })
  }

  return declarations
}

const SHOWN_ERRORS = 12

export default {
  name: 'SettingsPage',
  components: { AppearanceFile, AuroraPalette, ExternalLink, FontChoice, PageSection, PresetCard, PresetReference, PreviewGuard, SectionGuide, SectionsSettings, ThemeManager: () => import('../components/atm/ThemeManager.vue'), UiProse },
  mixins: [countFormat, guideTopics],
  async beforeRouteLeave(_to, _from, next) {
    if (this.editingTheme && !await this.closeManager()) return next(false)
    next()
  },
  data() {
    return {
      // The settings file as last read; the counts come from it.
      stored: {},
      guideTopics: SETTINGS_TOPICS,
      editingTheme: false,
      spyNPR: false,
      checkForUpdates: true,
      version,
      settingsError: null,
      // The reset waiting for its confirmation: { scope, title, text }.
      pending: null,
      // The preferences panel: the categories to export; the file chosen to import (`errors` when it was rejected, else `bundle` and `entries`) with the categories to import from it and the confirmation of a source that can't be matched to this empire; whether a file is being read; and the undo kept from the last import.
      exportCategories: CATEGORIES.map(({ id }) => id),
      importCategories: [],
      parsed: null,
      confirmed: false,
      busy: false,
      backup: null,
      // Why a kept undo is not offered, or '' (see `adoptBackup`).
      backupUnavailable: '',
      // The appearance file: what a file that failed said (`source`, `file` for an appearance file or `aurora` for an AuroraConfig.xml, `fileName`, `errors`, `omitted`), and whether the contrast findings of the draft are accepted.
      fileProblem: null,
      acknowledged: false,
      // The AuroraConfig.xml read last: the `key` of the appearance made of it (the draft, then the kept one once applied) and what the import made of its fields (`report`).
      aurora: null,
      // One custom page to a file and back: the page chosen to export, and what the last page file read made (`fileName`, then `errors`, or the `id` and `name` of the page added and the entries `dropped`).
      pageToExport: null,
      pageImport: null,
    }
  },
  computed: {
    ...mapGetters(['config', 'GameID', 'RaceID', 'campaignId', 'racePrefix']),
    canRecordBuoys() {
      return !!this.racePrefix && !this.$store.state.RaceNPR
    },
    ...mapState('empires', ['games']),
    ...mapState({ updates: 'appUpdates' }),
    ...mapGetters('appUpdates', ['newer']),

    // What the last answer says of newer releases.
    updatesNote() {
      if (!this.updates.system) {
        return 'Checking for a new version needs the desktop app.'
      } else if (this.newer) {
        return `Version ${versionOf(this.newer)} is out${this.newer.title ? `: ${this.newer.title}` : ''}.`
      }

      const { answeredAt, asked } = this.updates

      if (!answeredAt) {
        return 'Newer releases are unknown until GitHub answers.'
      }

      return `No newer release with a file for this system reads the open save${asked?.result?.ok ? '' : `, as of ${new Date(answeredAt).toLocaleString()}`}.`
    },

    // When GitHub was last asked, by whom, and what came of it, a failure included.
    updatesAsked() {
      const { asked, checking, fault, wait } = this.updates

      if (checking) {
        return 'Asking GitHub now.'
      }

      const last = asked ? `Last asked ${new Date(asked.at).toLocaleString()}, ${asked.byPlayer ? 'by hand' : 'automatically'}: ${outcomeText(asked.result)}` : fault === 'read' ? 'When GitHub was last asked is unknown.' : 'GitHub has not been asked yet.'
      const again = wait ?? asked?.result?.retryAt

      return again ? `${last} It can be asked again after ${new Date(again).toLocaleString()}.` : last
    },

    separatorName() {
      return this.config.get('selectedSeparator', 'Tick')
    },

    separatorOptions() {
      return SEPARATORS.map((name) => ({ value: name, text: `${name} · ${separatedNumber(1234567, thousandsSeparator(name))}` }))
    },

    classNameMode() {
      return classLabelMode(this.config.get(CLASS_LABEL_KEY))
    },

    classNameOptions() {
      return CLASS_NAME_OPTIONS
    },

    policies() {
      return THEMES
    },

    // The kept theme policy, and the one the control shows as pressed: none while a named appearance replaces the theme.
    policy() {
      return appearancePolicy()
    },

    shownPolicy() {
      return appearanceOverride() ? null : appearancePolicy()
    },

    accentOptions() {
      return ACCENTS
    },

    accents() {
      return accentMode()
    },

    accentNote() {
      return `${ACCENTS.find(({ id }) => id === this.accents).note} The labels, icons and places of the nine sections stay as they are.`
    },

    themeNote() {
      const policy = THEMES.find(({ id }) => id === this.policy).label
      const replacing = appearanceOverride()

      if (replacing) {
        return [{ text: `${resolveAppearance(replacing).name} replaces the theme. A choice here ends it. The theme kept under it is ` }, { label: policy }, { text: '.' }]
      }

      return this.policy === 'system' ? `[[ui:System]] follows the operating system, which is ${systemMode() === 'dark' ? 'dark' : 'light'} now, and changes with it.` : [{ label: policy }, { text: ' stays as it is when the operating system changes.' }]
    },

    // The imported appearances (the kept one, the draft of a file just read, what kept the stored one from loading), reactive.
    imported() {
      return importedAppearances()
    },

    // The presets, then the kept imported appearance and the draft.
    presets() {
      return [...listAppearances(), ...[this.imported.custom, this.imported.draft].filter(Boolean).map(({ appearance }) => appearance)]
    },

    // The entry of the imported appearance whose details are shown: the one in force when it is one, else the draft, else the kept one.
    detail() {
      const { custom, draft } = this.imported

      return this.activeId === CUSTOM_ID ? custom : this.activeId === DRAFT_ID ? draft : draft || custom
    },

    detailKept() {
      return this.detail !== null && this.detail === this.imported.custom
    },

    outerPreview() {
      return this.previewing && !isReviewing()
    },

    // A previously kept file needs the same review as a new one when selected again.
    filePreview() {
      return this.outerPreview && (this.activeId === CUSTOM_ID || this.activeId === DRAFT_ID) ? this.detail : null
    },

    // Apply waits for a preview, and for a draft that can be read: not one that blocks, and one with contrast findings only once they are accepted.
    applyBlocked() {
      const draft = this.filePreview

      return !this.previewing || Boolean(draft && (draft.report.blocking.length || (draft.report.findings.length && !this.acknowledged)))
    },

    needsAcknowledgement() {
      const draft = this.filePreview

      return Boolean(draft && draft.report.findings.length && !draft.report.blocking.length)
    },

    acknowledgementLabel() {
      const findings = this.filePreview.report.findings.length

      return `${ACKNOWLEDGEMENT_WORDS.before} ${this.count(findings)} ${findings === 1 ? ACKNOWLEDGEMENT_WORDS.one : ACKNOWLEDGEMENT_WORDS.many}`
    },

    removable() {
      return Boolean(this.imported.custom || this.imported.problem)
    },

    shownFileErrors() {
      return this.fileProblem ? this.fileProblem.errors.slice(0, SHOWN_ERRORS) : []
    },

    hiddenFileErrors() {
      return this.fileProblem ? this.fileProblem.errors.length - this.shownFileErrors.length + (this.fileProblem.omitted || 0) : 0
    },

    storedErrors() {
      return this.imported.problem ? this.imported.problem.errors.slice(0, SHOWN_ERRORS) : []
    },

    fileNote() {
      return 'Saves the appearance shown, or reads one back, in the app\'s own JSON format for Electrons appearances. It is not an Aurora game file and no game reads it. A file is checked whole and shown as a draft: nothing is kept until [[ui:Apply]], and a file that fails changes nothing.'
    },

    configName() {
      return CONFIG_NAME
    },

    auroraNote() {
      return `Reads the colours the game loads from its ${CONFIG_NAME} (beside the game's executable) and previews them on the maps, the contact and survey marks, the warnings and the planner's tones, as a draft beside the presets. The file is only read, never written. Every field is listed with how it is taken; a file that is not well formed or declares another version changes nothing. [[ui:Apply]] keeps the draft.`
    },

    // What the import made of the AuroraConfig.xml read last, while the appearance made of it is the draft or the kept one.
    auroraReport() {
      const { custom, draft } = this.imported
      const keys = [custom, draft].filter(Boolean).map(({ appearance }) => appearance.key)

      return this.aurora && keys.includes(this.aurora.key) ? this.aurora.report : null
    },

    // The preset in force (the previewed one while a preview is open), resolved: the explanation of its reference is shown for it.
    shown() {
      return activeAppearance()
    },
    sourceXML() {
      return this.aurora && this.aurora.key === this.shown.key ? this.aurora.xml : null
    },

    // The preset in force (the previewed one while a preview is open) and the kept one.
    activeId() {
      return activeAppearance().id
    },

    appliedId() {
      return appliedPresetId()
    },

    previewing() {
      return isPreviewing()
    },

    defaultId() {
      return DEFAULT_PRESET_ID
    },

    defaultName() {
      return resolveAppearance(DEFAULT_PRESET_ID).name
    },

    // A saved id this version has no preset for: it stays in the file until a preset is applied.
    unsupportedId() {
      return this.appliedId && unsupportedPresetId(this.config)
    },

    presetNote() {
      const applied = resolveAppearance(this.appliedId).name

      if (this.previewing) {
        return [{ text: `Previewing ${activeAppearance().name} on every page. ` }, ...parseLabelRefs('[[ui:Apply]] keeps it; [[ui:Cancel]] returns to '), { text: `${applied}.` }]
      }

      if (this.unsupportedId) {
        return [{ text: this.unsupportedId === CUSTOM_ID ? `The kept appearance file cannot be read (see below), so ${applied} is shown. Applying a preset replaces the saved choice.` : `The saved preset "${this.unsupportedId}" isn't available in this version, so ${applied} is shown. Applying a preset replaces it.` }]
      }

      return [{ text: `${applied} is applied. Choose a preset to preview it on every page before keeping it.` }]
    },

    empireName() {
      const game = this.games.find((entry) => entry.GameID === this.GameID)
      const race = game && game.Races.find((entry) => entry.RaceID === this.RaceID)

      return race ? race.RaceTitle : ''
    },

    empires() {
      return empireViews(this.stored)
    },

    empireCount() {
      const own = this.campaignId ? this.empires.find(({ campaignId, RaceID }) => campaignId === this.campaignId && RaceID === String(this.RaceID)) : null

      return this.RaceID && own ? own.keys.length : 0
    },

    appCount() {
      return appViews(this.stored).length
    },

    totalCount() {
      return this.appCount + this.empires.reduce((total, { keys }) => total + keys.length, 0)
    },

    empireNote() {
      if (!this.RaceID) {
        return 'Pick an empire to reset what its pages remember.'
      }

      if (!this.campaignId) {
        return unmatchedText('what its pages remember')
      }

      return this.empireCount ? `${this.count(this.empireCount)} remembered ${values(this.empireCount)} about its systems, colonies, fleets and searches.` : 'Its pages remember nothing of their own yet.'
    },

    allNote() {
      const empires = this.empires.length

      return `${this.count(this.appCount)} app-wide ${values(this.appCount)}, and ${this.count(this.totalCount - this.appCount)} over ${this.count(empires)} ${empires === 1 ? 'empire' : 'empires'}.`
    },

    categories() {
      return CATEGORIES
    },

    // The empire picked, as the export and the import's target know it.
    target() {
      const game = this.games.find((entry) => entry.GameID === this.GameID)

      return { gameId: this.GameID, raceId: this.RaceID, campaignId: this.campaignId, gameName: game ? game.GameName : null, raceName: this.empireName || null }
    },

    exportNote() {
      return this.RaceID ? `Saves the selected categories, as stored for ${this.empireName || 'the race'}, to a JSON file.` : 'No empire is picked, so only the app-wide values are saved to the JSON file.'
    },

    importNote() {
      return this.RaceID ? `Reads a file and shows every change before anything is written. Empire values go to ${this.empireName || 'the race'}.` : 'Reads a file and shows every change before anything is written. Pick an empire to import its empire values.'
    },

    shownErrors() {
      return this.parsed && this.parsed.errors ? this.parsed.errors.slice(0, SHOWN_ERRORS) : []
    },

    hiddenErrors() {
      return this.parsed && this.parsed.errors ? Math.max(0, this.parsed.errors.length - SHOWN_ERRORS) : 0
    },

    // The categories the chosen file holds, each with its number of values.
    bundleCategories() {
      const entries = this.parsed && this.parsed.entries ? this.parsed.entries : []

      return CATEGORIES.map((category) => ({ ...category, count: entries.filter((entry) => entry.category === category.id).length })).filter(({ count }) => count)
    },

    // The preview of the chosen file over the settings as they stand: what an import would write, and nothing else.
    plan() {
      if (!this.parsed || !this.parsed.entries) {
        return null
      }

      return planImport({ store: this.stored, entries: this.parsed.entries, source: this.parsed.bundle.source, target: this.target, categories: this.importCategories })
    },

    // The section choices and custom pages the preview changes: the pages whose choices change, by title, and the custom pages added or replaced. Null when it changes neither.
    sectionsPreview() {
      const choices = this.plan ? this.plan.changes.find((change) => change.category === 'sections' && change.key === CHOICES_KEY) : null
      const custom = this.plan ? this.plan.changes.find((change) => change.category === 'sections' && change.key === CUSTOM_KEY) : null

      if (!choices && !custom) {
        return null
      }

      return { pages: choices ? choicesChanged(choices.old, choices.value).map(pageTitleOf) : [], ...(custom ? customPagesChanged(custom.old, custom.value) : { added: [], replaced: [], categories: [] }) }
    },

    customPageChoices() {
      return this.$store.state.sections.custom.pages.map((one) => ({ value: one.id, text: one.name }))
    },

    shownPageErrors() {
      return this.pageImport && this.pageImport.errors ? this.pageImport.errors.slice(0, SHOWN_ERRORS) : []
    },

    hiddenPageErrors() {
      return this.pageImport && this.pageImport.errors ? Math.max(0, this.pageImport.errors.length - SHOWN_ERRORS) : 0
    },

    sourceText() {
      const source = this.parsed.bundle.source

      return source && source.gameId !== null && source.gameId !== undefined && source.raceId !== null && source.raceId !== undefined ? `${source.raceName || 'an empire'} (empire ${source.raceId}) of ${source.gameName || 'a campaign'} (game ${source.gameId})` : 'an unknown empire'
    },

    targetText() {
      return this.RaceID ? `${this.empireName || 'the race'} (empire ${this.RaceID}) of ${this.target.gameName || 'a campaign'} (game ${this.GameID})` : 'no empire picked'
    },

    nothingNote() {
      return this.importCategories.length ? 'Everything selected is already as the file has it.' : 'Select a category to preview its changes.'
    },

    unchangedNote() {
      return this.plan.unchanged ? `${this.count(this.plan.unchanged)} selected ${values(this.plan.unchanged)} already as the file has ${this.plan.unchanged === 1 ? 'it' : 'them'}, and stay untouched.` : 'Every setting not listed stays untouched.'
    },

    canImport() {
      return Boolean(this.plan && this.plan.changes.length && !this.plan.problems.length && (!this.plan.needsConfirmation || this.confirmed))
    },

    backupNote() {
      const { entries, at, target } = this.backup

      return [{ text: `${this.count(entries.length)} ${values(entries.length)} written to ${target.raceName || 'an empire'} on ${new Date(at).toLocaleString()}. ` }, ...parseLabelRefs('[[ui:Undo]] puts back what they replaced, and removes the ones that were not set.')]
    },
  },
  watch: {
    // A game from before campaigns settles to a campaign after the page opened: an undo kept for it is offered then.
    campaignId() {
      this.loadBackup()
    },
    // The page chosen to export is cleared when it is deleted.
    customPageChoices(choices) {
      if (this.pageToExport && !choices.some((one) => one.value === this.pageToExport)) this.pageToExport = null
    },
    config: {
      immediate: true,
      handler(config) {
        this.stored = config.store
        this.spyNPR = this.stored.spyNPR ?? false
        this.checkForUpdates = this.stored.checkForUpdates ?? true
        this.settingsError = config.readError
      },
    },
  },
  created() {
    // Beside config.json, not in a `preferences` folder: on a disk that ignores case that name is taken by the Chromium `Preferences` file in the same user-data folder.
    this.backupStore = new Config({ name: 'preference-import-undo' })
    // The number of the latest appearance file read; a read whose number is no longer the latest, or that finishes after the page is gone, is dropped.
    this.appearanceRead = 0

    this.loadBackup()
  },
  beforeDestroy() {
    this.appearanceRead++
    cancelPreview()
  },
  methods: {
    ...mapActions(['reinstantiateConfig']),
    buoyRun,
    ...mapActions('snackbar', ['activateSnackbar']),

    // Every reader of the settings (number formats, the empire list, the layout) takes the change from a new settings instance.
    save(key, value) {
      this.config.set(key, value)
      this.reinstantiateConfig()
    },

    setSeparator(name) {
      this.save('selectedSeparator', name)
    },

    setClassNameMode(mode) {
      this.save(CLASS_LABEL_KEY, mode)
    },

    // A theme at once, ending the named appearance that replaced the previous one.
    setPolicy(policy) {
      try {
        applyPolicy(this.config, policy)
      } catch (error) {
        console.error("Couldn't write the theme", error)
        this.activateSnackbar({ text: "Couldn't write the settings, so the theme was not applied", color: 'error' })

        return
      }

      this.acknowledged = false
      this.reinstantiateConfig()
    },

    // The accent mode at once.
    setAccents(mode) {
      try {
        applyAccents(this.config, mode)
      } catch (error) {
        console.error("Couldn't write the section accents", error)
        this.activateSnackbar({ text: "Couldn't write the settings, so the section accents were not changed", color: 'error' })

        return
      }

      this.reinstantiateConfig()
    },

    preview(id) {
      this.acknowledged = false
      this.previewTrigger = this.$el.querySelector(`[data-preset="${id}"]`)
      previewPreset(id)
    },
    openManager() {
      this.appearanceRead++
      this.editingTheme = true
      this.$nextTick(() => this.$el.querySelector('[data-section="settings.display"]')?.scrollIntoView({ block: 'start' }))
    },
    async closeManager() {
      if (this.$refs.manager && !await this.$refs.manager.canLeave()) return false
      this.editingTheme = false
      this.acknowledged = false
      return true
    },

    applyDraft() {
      if (this.applyBlocked || isReviewing()) return
      const { draft } = this.imported
      const fromAurora = Boolean(this.aurora && draft && this.activeId === DRAFT_ID && draft.appearance.key === this.aurora.key)

      try {
        applyPreset(this.config, this.activeId)
      } catch (error) {
        console.error("Couldn't write the colour preset", error)
        this.activateSnackbar({ text: "Couldn't write the settings, so the appearance was not applied", color: 'error' })

        return
      }

      // The kept appearance is the draft registered anew: its report goes with it.
      if (fromAurora) {
        this.aurora = { ...this.aurora, key: this.imported.custom.appearance.key }
      }

      this.acknowledged = false
      this.reinstantiateConfig()
    },

    dismissPreview() {
      const trigger = this.editingTheme ? this.$el.querySelector('[data-theme-close]') : this.previewTrigger
      this.cancelDraft()
      this.$nextTick(() => {
        const target = trigger?.getClientRects().length ? trigger : this.$el.querySelector('[data-theme-manager]')
        target?.focus()
      })
    },
    cancelDraft() {
      this.appearanceRead++
      this.acknowledged = false
      cancelPreview()
    },

    // The typeface an appearance file names, previewed through the same choice as the typeface list; Apply there keeps it.
    useFont(id) {
      previewFont({ family: id })
    },

    // The label of a kind of failure of an appearance file.
    kindLabel(kind) {
      return KIND_LABELS[kind]
    },

    // The appearance in force, preset or imported, as a file.
    exportAppearance() {
      const file = exportAppearanceFile(this.activeId)

      download(JSON.stringify(file, null, 2), appearanceFileName(file.name))
      this.activateSnackbar({ text: `${file.name} exported as an appearance file`, color: 'success' })
    },

    chooseAppearance() {
      this.$refs.appearanceFile.click()
    },

    chooseAuroraConfig() {
      this.$refs.auroraConfig.click()
    },

    // Reads and checks a file, an appearance file or (from the Aurora palette input) an AuroraConfig.xml, which is converted first: a valid one becomes the draft and is previewed, and one that fails changes nothing, the draft and the kept file included. The file is only read. Only the latest read counts: a read that is superseded by a newer one, or that finishes after the page was left, publishes nothing and starts no preview.
    async readAppearance(event) {
      const [file] = event.target.files
      const aurora = event.target === this.$refs.auroraConfig
      const limit = aurora ? MAX_CONFIG_BYTES : FILE_BYTES

      event.target.value = ''

      if (!file) {
        return
      }

      const read = ++this.appearanceRead
      let text = null
      let unreadable = false

      if (file.size <= limit) {
        try {
          text = await file.text()
        } catch (error) {
          unreadable = true
        }
      }

      if (read !== this.appearanceRead) {
        return
      }

      let result
      let converted = null

      if (file.size > limit) {
        result = { ok: false, errors: [{ kind: 'field', field: 'file', message: `is ${file.size} bytes; the limit is ${limit}` }], omitted: 0 }
      } else if (unreadable) {
        result = { ok: false, errors: [{ kind: 'field', field: 'file', message: 'could not be read' }], omitted: 0 }
      } else if (aurora) {
        converted = convertAuroraConfig(text, { fileName: file.name })
        result = converted.ok ? importAppearanceFile(JSON.stringify(converted.document)) : converted
      } else {
        result = importAppearanceFile(text)
      }

      if (result.ok) {
        this.fileProblem = null
        this.acknowledged = false
        this.previewTrigger = this.$el.querySelector(aurora ? '[data-aurora-action="choose"]' : '[data-appearance-action="choose"]')
        this.aurora = converted ? { key: result.entry.appearance.key, report: converted.report, xml: text } : null
        this.activateSnackbar({ prose: [{ text: `${result.entry.appearance.name} is previewed from ${file.name}. ` }, ...parseLabelRefs('[[ui:Apply]] keeps it.')], color: 'info' })
      } else {
        this.fileProblem = { source: aurora ? 'aurora' : 'file', fileName: file.name, errors: result.errors, omitted: result.omitted }
      }
    },

    removeImported() {
      try {
        removeCustom(this.config)
      } catch (error) {
        console.error("Couldn't remove the imported appearance", error)
        this.activateSnackbar({ text: "Couldn't write the settings, so the imported appearance was not removed", color: 'error' })

        return
      }

      this.reinstantiateConfig()
      this.activateSnackbar({ text: 'The imported appearance is removed', color: 'success' })
    },

    // The bundled default as a draft: Apply keeps it, and nothing but the `appearance` key is ever written.
    resetDraft() {
      this.previewTrigger = this.$el.querySelector('[data-preset-action="reset"]')
      previewPreset(DEFAULT_PRESET_ID)
    },

    setSpyNPR(value) {
      this.save('spyNPR', Boolean(value))
    },

    // The main process reads the switch before each request it would make by itself (src/main/app-updates.js).
    setCheckForUpdates(value) {
      this.save('checkForUpdates', Boolean(value))
    },

    ...mapActions('appUpdates', { checkNow: 'check' }),
    releaseUrl,

    ask(scope) {
      this.pending = scope === 'empire' ? { scope, title: `Reset what ${this.empireName || 'the race'}'s pages remember?`, text: `${this.count(this.empireCount)} ${values(this.empireCount)} go back to each page's defaults. The app-wide views and the other empires' stay.` } : { scope, title: 'Reset every remembered view?', text: `${this.count(this.totalCount)} ${values(this.totalCount)} go back to each page's defaults, for every empire and app-wide. Themes, the number format and [[ui:Computer-run empires]], mutes, pinned systems and clusters stay.` }
    },

    reset() {
      const { scope } = this.pending
      const cleared = scope === 'empire' ? this.empireCount : this.totalCount

      // Over the settings as they are when written: a page of another window may have written one since this page read them.
      this.config.update((store) => withoutViews(store, scope === 'empire' ? { campaignId: this.campaignId, RaceID: this.RaceID } : null))
      this.pending = null
      this.reinstantiateConfig()
      this.activateSnackbar({ text: `${this.count(cleared)} remembered ${values(cleared)} reset`, color: 'success' })
    },

    valuesOf(number) {
      return values(number)
    },

    shorten,

    // The allowlist of what can be exported and imported, from every declared field; null, with a message, when the modules couldn't be loaded.
    async loadSchema() {
      this.busy = true

      try {
        return buildSchema({ declarations: await loadDeclarations(), appearance: { key: APPEARANCE_KEY, ids: [...listAppearances().map(({ id }) => id), NO_OVERRIDE], none: NO_OVERRIDE, baselines: BASELINE_POLICIES }, policy: { key: POLICY_KEY, values: POLICIES }, accents: { key: ACCENTS_KEY, values: ACCENT_MODES }, font: { key: FONT_KEY, read: readFont }, separators: SEPARATORS, sections: { choices: { key: CHOICES_KEY, read: choicesRecordOf }, custom: { key: CUSTOM_KEY, read: customRecordOf, merge: mergeCustomPages } } })
      } catch (error) {
        console.error("Couldn't load the pages' declared preferences", error)
        this.activateSnackbar({ text: "Couldn't load the list of preferences that can be exported", color: 'error' })

        return null
      } finally {
        this.busy = false
      }
    },

    async exportFile() {
      const schema = await this.loadSchema()

      if (!schema) {
        return
      }

      const { bundle, keys, skipped } = buildExport(schema, this.config.store, this.target, this.exportCategories)

      if (!keys.length) {
        this.activateSnackbar({ text: 'Nothing is stored in the selected categories, so there is nothing to export', color: 'warning' })

        return
      }

      download(JSON.stringify(bundle, null, 2), exportName(this.target))
      this.activateSnackbar({ text: `${this.count(keys.length)} ${values(keys.length)} exported${skipped.length ? `; ${this.count(skipped.length)} left out because their pages would not accept them` : ''}`, color: skipped.length ? 'warning' : 'success' })
    },

    chooseFile() {
      this.$refs.file.click()
    },

    // Reads and checks the file, changing nothing.
    async readFile(event) {
      const [file] = event.target.files

      event.target.value = ''

      if (!file) {
        return
      }

      this.cancelImport()

      const text = file.size > MAX_BYTES ? null : await file.text()
      const schema = await this.loadSchema()

      if (!schema) {
        return
      }

      const result = text === null ? { errors: [{ field: 'file', message: `is larger than ${MAX_BYTES / 1024} KiB` }] } : parseBundle(text, schema)

      this.parsed = { fileName: file.name, ...result }
      this.importCategories = ['views', 'mapGroups', 'sections'].filter((id) => this.bundleCategories.some((category) => category.id === id))
    },

    cancelImport() {
      this.parsed = null
      this.importCategories = []
      this.confirmed = false
    },

    // A record of the sections category as a cell of the preview names it: how many pages it holds choices for, or how many custom pages.
    recordText(key, record) {
      if (record === undefined) {
        return 'none'
      }

      const pages = key === CUSTOM_KEY ? customRecordIn(record).pages.length : Object.keys((choicesRecordOf(record) || { pages: {} }).pages).length

      return key === CUSTOM_KEY ? `${this.count(pages)} custom ${pages === 1 ? 'page' : 'pages'}` : `choices on ${this.count(pages)} ${pages === 1 ? 'page' : 'pages'}`
    },

    exportCustomPage() {
      const one = this.$store.getters['sections/customPage'](this.pageToExport)

      if (one) {
        download(JSON.stringify(customPageFile(one, new Date(), this.$store.state.sections.custom.categories), null, 2), customPageFileName(one))
      }
    },

    choosePageFile() {
      this.$refs.pageFile.click()
    },

    // Reads a page file and adds its page as a new custom page, with a fresh id and a free name; a file that fails changes nothing.
    async readPageFile(event) {
      const [file] = event.target.files

      event.target.value = ''

      if (!file) {
        return
      }

      const result = file.size > PAGE_MAX_BYTES ? { errors: [{ field: 'file', message: `is larger than ${PAGE_MAX_BYTES / 1024} KiB` }] } : parseCustomPageFile(await file.text())

      if (result.errors) {
        this.pageImport = { fileName: file.name, errors: result.errors }

        return
      }

      const missing = missingCategoryOf(this.$store.state.sections.custom, result.page)
      const page = importedCustomPage(this.$store.state.sections.custom, result.page)

      await this.$store.dispatch('sections/putCustomPage', page)
      this.pageImport = { fileName: file.name, id: page.id, name: page.name, dropped: result.dropped, missingCategory: missing }
      this.activateSnackbar({ text: `${page.name} is added to the custom pages`, color: result.dropped.length || missing ? 'warning' : 'success' })
    },

    openImportedPage() {
      this.$router.push({ path: '/custom', query: { page: this.pageImport.id } }, () => {}, () => {})
    },

    // The undo kept in its file, as `adoptBackup` offers it: an import made before campaigns were recorded is moved to the campaign that holds that game's settings now, or not offered, with the reason.
    loadBackup() {
      const { backup, reason } = adoptBackup(this.backupStore.get('backup'), (GameID) => {
        try {
          return legacyCampaignOf(campaignStorage(this.config), Number(GameID))
        } catch (error) {
          return null
        }
      })

      this.backup = backup
      this.backupUnavailable = reason || ''
    },

    // The settings file changes in one write, and the undo of that write goes to the undo file in the same step (the store host writes both or neither, and the undo of a change that was kept, never one of an attempt that lost to another window). The preview is made again over the settings as they are when the write is made (another window may have written since), and a difference from the one on screen stops the import.
    runImport() {
      const { plan } = this
      const settings = { target: this.target, source: this.parsed.bundle.source }
      let committed = null

      try {
        this.config.update((store) => {
          const current = planImport({ store, entries: this.parsed.entries, source: settings.source, target: this.target, categories: this.importCategories })

          if (!this.canImport || !sameValue(current.changes, plan.changes)) {
            throw Object.assign(new Error('The settings changed since the preview'), { changed: true })
          }

          committed = commitImport(store, current, settings)

          return committed.store
        }, () => ({ store: this.backupStore, key: 'backup', value: committed.backup }))
      } catch (error) {
        if (error.changed) {
          this.stored = this.config.store
          this.activateSnackbar({ text: 'The settings changed since the preview, so nothing was imported. The preview is refreshed.', color: 'warning' })

          return
        }

        console.error("Couldn't write the imported preferences", error)
        this.activateSnackbar({ text: "Couldn't write the settings, so nothing was imported", color: 'error' })

        return
      }

      const { backup } = committed

      this.backup = backup
      this.afterWrite(backup.entries.map(({ key }) => key))
      this.cancelImport()
      this.activateSnackbar({ prose: `${this.count(backup.entries.length)} ${values(backup.entries.length)} imported. [[ui:Undo]] is kept in [[ui:Settings]].`, color: 'success' })
    },

    undo() {
      let result

      try {
        this.config.update((store) => {
          result = undoImport(store, this.backup)

          return result.store
        })
      } catch (error) {
        console.error("Couldn't undo the import", error)
        this.activateSnackbar({ text: "Couldn't undo the import", color: 'error' })

        return
      }

      const keys = this.backup.entries.map(({ key }) => key)

      this.backupStore.delete('backup')
      this.backup = null
      this.afterWrite(keys)
      this.activateSnackbar({ text: `${this.count(result.restored)} ${values(result.restored)} put back`, color: 'success' })
    },

    // The theme, the section accents, the colour preset and the typeface in force follow the settings once they changed under them, and every reader takes a new settings instance.
    afterWrite(keys) {
      if (keys.includes(FONT_KEY)) {
        loadFont(this.config)
      }

      if (keys.includes(APPEARANCE_KEY) || keys.includes(POLICY_KEY) || keys.includes(ACCENTS_KEY)) {
        adoptAppearance(this.config)
      }

      this.reinstantiateConfig()
    },
  },
}
</script>

<style lang="scss" scoped>
[data-section="settings.display"] {
  scroll-margin-top: 76px;
}
.setting {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 0;

  & + & {
    border-top: 1px solid var(--ae-border);
  }
}

.setting--block {
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
}

.presets {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}

.presets__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.setting__text {
  flex: 1 1 auto;
  min-width: 0;
}

.setting__control {
  flex: 0 0 220px;
}

.setting__switch {
  flex: none;
  margin-top: 0;
  padding-top: 0;
}

.setting__buttons {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 8px;
}

// The categories to export and to import, one per line, each with its note under its title.
.transfer__choices {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.transfer__choice {
  margin-top: 0;
  padding-top: 0;
}

.transfer__list {
  margin: 4px 0 0;
  padding-left: 20px;
}

.transfer__field {
  font-family: monospace;
  word-break: break-all;
}

.transfer__table {
  max-height: 320px;
  overflow: auto;
  border: 1px solid var(--ae-border);
}

.transfer__page-actions {
  align-items: center;
}

.transfer__page {
  flex: 0 1 280px;
}
</style>
