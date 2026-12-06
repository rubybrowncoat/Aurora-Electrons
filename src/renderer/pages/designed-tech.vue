<template>
  <div>
    <v-container fluid class="designed-tech-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready" @retry="retryFailedInputs" />

      <template v-if="ready">
        <div data-guide-host="toolbar">
          <div v-guide-anchor="'designed-tech.toolbar.controls'">
            <div class="toolbar">
              <div class="tool tool--category">
                <div class="tool__label caption text--secondary">Category</div>
                <v-autocomplete v-model="categoryModel" :items="categoryOptions" item-text="Name" item-value="CategoryID" aria-label="Category" prepend-inner-icon="mdi-shape-outline" auto-select-first dense outlined hide-details>
                  <template #item="{ item }">
                    <v-list-item-content>
                      <v-list-item-title>{{ item.Name }}</v-list-item-title>
                    </v-list-item-content>
                    <v-list-item-action class="category-count caption text--secondary">{{ count(item.count) }}</v-list-item-action>
                  </template>
                </v-autocomplete>
              </div>
              <div class="tool tool--search">
                <div class="tool__label caption text--secondary">Search</div>
                <v-text-field v-model="search" aria-label="Search components" placeholder="Name or type" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable />
              </div>
              <div class="tool tool--actions">
                <v-menu offset-y left :close-on-content-click="false" max-width="360">
                  <template #activator="{ on, attrs }">
                    <v-btn outlined aria-label="Filters" v-bind="attrs" v-on="on"><v-icon small left>mdi-tune-variant</v-icon>Filters<span v-if="activeFilterCount">&nbsp;({{ activeFilterCount }})</span></v-btn>
                  </template>
                  <v-card class="pa-4">
                    <div class="subtitle-2">Show</div>
                    <v-checkbox v-model="hideObsolete" label="Hide obsolete" dense hide-details class="mt-1" />
                    <v-checkbox v-model="hideCommercial" label="Hide commercial" dense hide-details class="mt-1" />
                    <v-checkbox v-model="hideCivilian" label="Hide civilian" dense hide-details class="mt-1" />
                    <v-checkbox v-model="unusedOnly" label="Unused only" dense hide-details class="mt-1" />
                    <div class="caption text--secondary mt-1">Unused means on no class of the race. Missiles and species are never mounted, so this leaves them all.</div>
                    <div class="subtitle-2 mt-4">Columns</div>
                    <v-checkbox v-model="perHullSpace" label="Per hull space figures" dense hide-details class="mt-1" />
                    <div class="caption text--secondary mt-1">Adds figures per hull space to the table: damage, strength, sensitivity, capacity and power. For missiles and missile engines it is per MSP. Compare always shows them, and the per build point ones too.</div>
                    <v-btn v-if="activeFilterCount" text small class="mt-3" @click="resetFilters">Reset filters</v-btn>
                  </v-card>
                </v-menu>
              </div>
            </div>
          </div>
          <section-guide topic="designed-tech.toolbar" />
        </div>

        <v-alert v-if="focusNotice" type="warning" outlined dense dismissible class="mt-2" data-planner-link="design" @input="dismissFocusNotice">{{ focusNotice }}</v-alert>

        <stat-tiles class="mt-1" :tiles="tiles" />

        <v-card is="page-section" section="designed-tech.category" class="panel" data-summary="Review known component designs in the selected category and their figures." elevation="1">
          <div class="panel-head">
            <span>{{ categoryName }}<provenance-mark rule="designedTech.stored" /></span>
            <span class="text--secondary body-2">{{ count(rows.length) }} of {{ count(categoryRows.length) }} shown<provenance-mark rule="designedTech.count" /></span>
          </div>
          <section-guide topic="designed-tech.table" />
          <div v-if="selected.length" v-guide-anchor="'designed-tech.table.selection'" class="selection-bar">
            <span class="body-2">{{ selected.length }} picked<span v-if="selected.length < 2" class="text--secondary"> · pick one or two more to compare them</span></span>
            <v-btn small text @click="clearSelection">Clear</v-btn>
          </div>
          <v-data-table v-model="selected" v-guide-anchor="'designed-tech.table.rows'" class="components-table" :class="{ 'is-expandable': mountable }" :headers="headers" :items="rows" item-key="SDComponentID" show-select :show-expand="mountable" single-expand :expanded.sync="expanded" :custom-sort="sortRows" :sort-by.sync="componentsTable.sortBy" :sort-desc.sync="componentsTable.sortDesc" :items-per-page.sync="componentsTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" no-data-text="No design matches the category, filters and search." @click:row="onRowClick">
            <template #[`header.data-table-select`]><span /></template>
            <template #[`item.data-table-select`]="{ item, isSelected, select }">
              <v-simple-checkbox :value="isSelected" :disabled="!isSelected && selected.length >= maxCompare" :ripple="false" :aria-label="`Compare ${item.Name}`" @input="select" />
            </template>
            <template v-for="column in markedColumns" #[`header.${column.value}`]="{ header }">
              <span :key="column.value">
                {{ header.text }}<help-marker v-if="column.hint" :subject="header.text" :prose="column.hint" /><provenance-mark v-if="ruleOf(column)" :rule="ruleOf(column)" />
              </span>
            </template>
            <template #[`item.Name`]="{ item }">
              <div class="py-2 d-flex align-center">
                <v-icon small class="mr-2">{{ iconOf(item) }}</v-icon>
                <div class="name-cell">
                  <div class="font-weight-medium text-no-wrap">{{ item.Name }}<page-link v-if="sensorLink(item)" :to="sensorLink(item)" :name="item.Name" class="ml-1" /><page-link v-if="missileLink(item)" :to="missileLink(item)" :name="item.Name" class="ml-1" /></div>
                  <div class="caption text--secondary text-no-wrap">{{ typeLine(item) }}<design-marks v-if="designMarksOf(item).length" :marks="designMarksOf(item)" class="ml-2" data-row-marks /></div>
                </div>
              </div>
            </template>
            <template v-for="column in cellColumns" #[`item.${column.value}`]="{ item }">
              <help-tooltip v-for="(cell, at) in [cellOf(column, item)]" :key="at" :text="cell.title" :disabled="!cell.title" dedicated>
                <template #activator="{ on, attrs }">
                  <div class="py-2" :class="{ 'text-right': column.numeric }" v-bind="attrs" v-on="on">
                    <div v-if="cell.none" class="text--disabled">—<provenance-mark v-if="cell.unknown" :result="cell.result" /></div>
                    <template v-else>
                      <div class="text-no-wrap">{{ cell.text }}</div>
                      <div v-if="cell.note" class="caption text--secondary text-no-wrap">{{ cell.note }}</div>
                    </template>
                  </div>
                </template>
              </help-tooltip>
            </template>
            <template #expanded-item="{ headers: columns, item }">
              <td :colspan="columns.length" class="expand-cell">
                <v-simple-table v-if="item.classes.length" dense class="detail-table">
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th class="text-right">Mounted per ship<provenance-mark rule="designedTech.usage" /></th>
                      <th class="text-right">Ships in service</th>
                      <th v-if="isOrdnanceModule(item)" class="text-right">Modules in the class<provenance-mark rule="ordnance.classModules" /></th>
                      <th v-if="isOrdnanceModule(item)" class="text-right">Ordnance a year<provenance-mark rule="ordnance.classProduction" /></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="shipClass in item.classes" :key="shipClass.id">
                      <td>
                        <span class="font-weight-medium">{{ shipClassLabel(shipClass.name, shipClass.id) }}</span><v-btn icon x-small class="ml-1" :aria-label="`Show the class ${shipClassLabel(shipClass.name, shipClass.id)}`" data-pick-class :data-class-id="shipClass.id" @click.stop="pickClass(shipClass.id)"><v-icon x-small>mdi-arrow-down-circle-outline</v-icon></v-btn>
                        <span v-if="shipClass.obsolete" class="warning--text caption"> · Obsolete class</span>
                        <span v-else-if="shipClass.obsolete === null" class="text--secondary caption"> · Obsolete flag not stored</span>
                        <design-marks v-if="crewMarksOf(item, shipClass).length" :marks="crewMarksOf(item, shipClass)" class="ml-2 caption" data-usage-marks :data-class-id="shipClass.id" />
                      </td>
                      <td class="text-right text-no-wrap">{{ count(shipClass.perShip, 2) }}</td>
                      <td class="text-right text-no-wrap">{{ count(shipClass.ships) }}</td>
                      <td v-if="isOrdnanceModule(item)" class="text-right text-no-wrap">
                        {{ ordnanceText(shipClass, 'modules') }}
                        <span v-if="ordnanceOf(shipClass).agrees === false" class="warning--text caption"> · its components add up to {{ count(ordnanceOf(shipClass).mounted) }}</span>
                        <provenance-mark :result="ordnanceOf(shipClass).modules" />
                      </td>
                      <td v-if="isOrdnanceModule(item)" class="text-right text-no-wrap">{{ ordnanceText(shipClass, 'production') }}<provenance-mark :result="ordnanceOf(shipClass).production" /></td>
                    </tr>
                  </tbody>
                </v-simple-table>
                <div v-else-if="item.classCount === 0" class="body-2 text--secondary">No class of the race mounts it.</div>
                <div v-else class="body-2 text--secondary">Usage unknown: {{ item.usageGaps.join(', ') }}.<provenance-mark :result="cellOf(usageColumn, item).result" /></div>
              </td>
            </template>
          </v-data-table>
          <div v-if="categoryNoteText" class="px-4 py-2 caption text--secondary" data-guide-notice><ui-prose :text="categoryNoteText" /></div>
        </v-card>

        <v-card is="page-section" v-if="selected.length > 1" section="designed-tech.compare" class="panel" data-summary="Compare selected designs side by side, with differences tinted and the best and worst values marked." elevation="1">
          <div class="panel-head">
            <span>Compare {{ selected.length }} designs</span>
            <span v-guide-anchor="'designed-tech.compare.legend'" class="head-tools">
              <span class="legend">
                <span class="legend-item"><span class="dot differs-dot" />Differs</span>
                <span class="legend-item"><v-icon x-small :class="verdictClass('best')">mdi-swap-vertical</v-icon>Best</span>
                <span class="legend-item"><v-icon x-small :class="verdictClass('worst')">mdi-swap-vertical</v-icon>Worst</span>
                <span class="legend-item"><v-icon x-small>mdi-arrow-up</v-icon>Highest</span>
                <span class="legend-item"><v-icon x-small>mdi-arrow-down</v-icon>Lowest</span>
              </span>
              <v-btn small text @click="clearSelection">Clear</v-btn>
            </span>
          </div>
          <section-guide topic="designed-tech.compare" />
          <v-simple-table v-guide-anchor="'designed-tech.compare.table'" class="compare-table">
            <thead>
              <tr>
                <th>Attribute</th>
                <th v-for="row in selected" :key="row.SDComponentID" class="text-right">
                  <div class="d-flex align-center justify-end">
                    <span class="text-no-wrap">{{ row.Name }}</span>
                    <v-btn icon x-small class="ml-1" :aria-label="`Remove ${row.Name} from the comparison`" @click="deselect(row.SDComponentID)"><v-icon x-small>mdi-close</v-icon></v-btn>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="attribute in compareAttributes" :key="attribute.key" :class="attribute.differs ? 'compare-differs' : 'compare-same'">
                <td>
                  <span class="text-no-wrap">{{ attribute.label }}</span><help-marker v-if="attribute.title" :subject="attribute.label" :prose="attribute.title" /><provenance-mark v-if="attribute.rule" :rule="attribute.rule" /><provenance-mark v-if="attribute.ranking" :result="attribute.ranking" />
                  <div v-if="attribute.rankingNote" class="caption text--secondary">{{ attribute.rankingNote }}</div>
                </td>
                <td v-for="(cell, index) in attribute.cells" :key="index" class="text-right">
                  <help-tooltip :text="cell.markTitle" :disabled="!cell.markTitle" dedicated>
                    <template #activator="{ on, attrs }">
                      <div class="text-no-wrap" v-bind="attrs" v-on="on">
                        <v-icon v-if="cell.mark" x-small class="mr-1" :class="verdictClass(cell.verdict)">{{ cell.mark === 'high' ? 'mdi-arrow-up' : 'mdi-arrow-down' }}</v-icon>
                        <span :class="{ 'text--disabled': cell.none }">{{ cell.text }}</span><provenance-mark v-if="cell.unknown" :result="cell.result" />
                        <span v-if="cell.verdict" class="caption ml-1" :class="verdictClass(cell.verdict)">{{ cell.verdict }}</span>
                      </div>
                    </template>
                  </help-tooltip>
                  <div v-if="cell.note && !cell.none" class="caption text--secondary text-no-wrap">{{ cell.note }}</div>
                </td>
              </tr>
            </tbody>
          </v-simple-table>
        </v-card>

        <v-card is="page-section" ref="classPanel" section="designed-tech.class" class="panel" data-summary="Review a class of the race: its components with the marks the class design gives them, and its ships in service." elevation="1" data-class-panel>
          <div class="panel-head">
            <span>{{ activeClass ? activeClass.label : 'Class' }}<provenance-mark rule="designedTech.classMarks" /></span>
            <span v-if="activeClass" class="text--secondary body-2">{{ count(activeClass.Ships) }} ships in service<provenance-mark rule="designedTech.shipCount" /></span>
          </div>
          <section-guide topic="designed-tech.class" />
          <div class="class-body">
            <div v-guide-anchor="'designed-tech.class.picker'" class="tool tool--class">
              <div class="tool__label caption text--secondary">Class</div>
              <v-autocomplete v-model="classModel" :items="classOptions" item-text="label" item-value="ShipClassID" aria-label="Class" placeholder="A class of the race" prepend-inner-icon="mdi-ferry" data-class-picker auto-select-first dense outlined hide-details clearable>
                <template #item="{ item }">
                  <v-list-item-content>
                    <v-list-item-title>{{ item.label }}<span v-if="item.Obsolete" class="caption text--secondary"> · Obsolete class</span></v-list-item-title>
                  </v-list-item-content>
                  <v-list-item-action class="category-count caption text--secondary">{{ count(item.Ships) }}</v-list-item-action>
                </template>
              </v-autocomplete>
            </div>
            <load-state class="mt-3" :failed="classFailedText" :error="classError" :loading="classLoading" @retry="retryClassInputs" />
            <template v-if="activeClass && classReady">
              <class-components v-guide-anchor="'designed-tech.class.components'" class="mt-3" :groups="classTree" />
              <class-summary v-guide-anchor="'designed-tech.class.summary'" class="mt-4" :class-id="activeClass.ShipClassID" />
              <class-ships v-if="shipsReady" v-guide-anchor="'designed-tech.class.ships'" class="mt-4" :ships="classShipRows" />
            </template>
            <div v-else-if="loadErrors.shipClasses === null && !activeClass" class="body-2 text--secondary mt-3">{{ classOptions.length ? 'Pick a class to list its components.' : 'The race has no class.' }}</div>
          </div>
        </v-card>

        <missile-hit-scenarios v-if="isMissileCategory" :missiles="rows" :version="formulaVersion" />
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
import ClassComponents from '../components/designed-tech/ClassComponents.vue'
import ClassShips from '../components/designed-tech/ClassShips.vue'
import ClassSummary from '../components/designed-tech/ClassSummary.vue'
import DesignMarks from '../components/designed-tech/DesignMarks.vue'
import LoadState from '../components/page/LoadState.vue'
import MissileHitScenarios from '../components/missiles/MissileHitScenarios.vue'
import PageLink from '../components/page/PageLink.vue'
import ProvenanceMark from '../components/page/ProvenanceMark.vue'
import StatTiles from '../components/page/StatTiles.vue'
import PageSection from '../components/page/PageSection.vue'
import countFormat from '../mixins/count-format'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import loadState from '../mixins/load-state'
import persistedView, { tableView } from '../mixins/persisted-view'
import classLabels from '../mixins/ship-class-label'
import { activeAppearance } from '../utilities/appearance'
import { loadFormulaVersion } from '../utilities/capabilities'
import { cutText, linkTo, queryId } from '../utilities/deep-links'
import { DESIGNED_TECH_TOPICS } from '../utilities/guide/designed-tech'
import { STANDING, beginRead, isCurrentRead, loadComponentStanding, loadMissileStanding } from '../utilities/planner-links'
import { CREW_DESIGN_TECH_TYPE, CREW_QUARTERS_TYPE, HIGH, LOW, MISSILE_CATEGORY_ID, PROTOTYPE_KINDS, SPECIES_CATEGORY_ID, USAGE_COLUMNS, augmentComponent, augmentMissile, augmentSpecies, categoryNote, cellOf as designCell, classComponentState, classComponentTree, classShip, mothershipSortKey, classUsageByComponent, columnRule, columnsFor, compareMarks, designTiles, isUnused, marksOf, obsoleteResult, racialCrewFactor, sortRows, tagsOf, withUsage } from '../utilities/designed-tech'
import { allLoaded, joinLabels, tracked } from '../utilities/load-tracking'
import { MINERALS } from '../utilities/minerals'
import { ORDNANCE_FACTORY_MODULE, classOrdnance } from '../utilities/ordnance-modules'
import { isAvailable } from '../utilities/provenance'
import { sensorModeOf } from '../utilities/sensor-view'

const INPUT_LABELS = {
  categories: 'the research categories',
  components: 'the component designs',
  missiles: 'the missile designs',
  species: 'the species',
  classUsage: 'the classes that mount them',
  formulaVersion: 'the save\'s schema',
  shipClasses: 'the classes of the race',
  crewDesignTechs: 'the race\'s crew quarters technology',
  classLines: 'the components of the class',
  classShips: 'the ships of the class',
}
// The reads of the class panel: the page never waits for them, and the panel shows their state itself. The class's components wait for the first three; the ships read gates the ships list alone.
const CLASS_INPUTS = ['shipClasses', 'crewDesignTechs', 'classLines', 'classShips']
const CLASS_TREE_INPUTS = ['shipClasses', 'crewDesignTechs', 'classLines']
const CORE_INPUTS = Object.keys(INPUT_LABELS).filter((key) => !CLASS_INPUTS.includes(key))

const PAGE_SIZES = [15, 30, -1]
const MAX_COMPARE = 3

// The stored picks are a list of design ids per category; whatever else was stored is dropped, and a category keeps at most as many as can be compared.
const normaliseCompare = (stored) => {
  if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) {
    return undefined
  }

  const picks = {}

  Object.keys(stored).forEach((categoryId) => {
    const ids = Array.isArray(stored[categoryId]) ? stored[categoryId].filter((id) => typeof id === 'number' || typeof id === 'string').slice(0, MAX_COMPARE) : []

    if (ids.length) {
      picks[categoryId] = ids
    }
  })

  return Object.keys(picks).length ? picks : undefined
}

const MINERAL_COLUMNS = MINERALS.map((mineral) => `FCT_ShipDesignComponents.${mineral.name}`).join(', ')

export default {
  name: 'DesignedTechPage',
  components: { ClassComponents, ClassShips, ClassSummary, DesignMarks, HelpMarker, HelpTooltip, LoadState, MissileHitScenarios, PageLink, PageSection, ProvenanceMark, SectionGuide, StatTiles, UiProse },
  mixins: [
    countFormat,
    classLabels,
    deepLink,
    guideTopics,
    loadState(INPUT_LABELS),
    persistedView({
      selectedCategoryId: { key: 'designedTechCategoryId', default: null },
      hideObsolete: { key: 'designedTechFilterObsolete', default: true },
      hideCommercial: { key: 'designedTechFilterCommercial', default: false },
      hideCivilian: { key: 'designedTechFilterCivilian', default: true },
      unusedOnly: { key: 'designedTechUnusedOnly', default: false },
      perHullSpace: { key: 'designedTechPerHullSpace', default: false },
      search: { key: 'designedTechSearch', default: '', scope: 'race', normalise: (stored) => (typeof stored === 'string' ? stored : '') },
      compareByCategory: { key: 'designedTechCompare', default: {}, scope: 'race', normalise: normaliseCompare },
      selectedClassId: { key: 'designedTechClassId', default: null, scope: 'race', normalise: (stored) => (Number.isInteger(stored) ? stored : undefined) },
      componentsTable: tableView('designedTechComponentsTable', { sortBy: ['Name'], sortDesc: [false], itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }),
    }),
  ],
  data() {
    return {
      guideTopics: DESIGNED_TECH_TOPICS,
      expanded: [],
      focusDesignId: null,
      // The missile a link names (Designed Tech's own key: its rows have no component ID), what the save says of the design or missile a link names that no row holds, and the words for a link's ID that is not one.
      focusMissileId: null,
      focusStanding: null,
      focusInvalid: '',
      pageSizes: PAGE_SIZES,
      maxCompare: MAX_COMPARE,
      sortRows,
      usageColumn: USAGE_COLUMNS[0],
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),

    fmt() {
      return { count: this.count }
    },

    // The page waits for its own reads alone; the class panel shows the state of its reads itself.
    failedInputs() {
      return CORE_INPUTS.filter((key) => this.loadErrors[key])
    },

    inputsLoaded() {
      return allLoaded(this.loadErrors, CORE_INPUTS)
    },

    classFailed() {
      return CLASS_INPUTS.filter((key) => this.loadErrors[key])
    },

    classFailedText() {
      return joinLabels(this.classFailed.map((key) => INPUT_LABELS[key]))
    },

    classError() {
      return this.classFailed.length ? this.loadErrors[this.classFailed[0]] : ''
    },

    classReady() {
      return allLoaded(this.loadErrors, CLASS_TREE_INPUTS)
    },

    shipsReady() {
      return allLoaded(this.loadErrors, ['classShips'])
    },

    classLoading() {
      return !allLoaded(this.loadErrors, CLASS_INPUTS) && !this.classFailed.length
    },

    // Keep the stored name and ID; the label is only for the picker and its panel heading.
    classOptions() {
      const { shipClasses, GameID, RaceID } = this

      if (!shipClasses || shipClasses.GameID !== GameID || shipClasses.RaceID !== RaceID) return []

      return shipClasses.items.map((shipClass) => ({ ...shipClass, label: this.shipClassLabel(shipClass.ClassName, shipClass.ShipClassID, { abbreviation: shipClass.HullAbbr }) }))
    },

    // The class the panel shows: the one picked, while the race still has it.
    activeClass() {
      return this.classOptions.find((shipClass) => shipClass.ShipClassID === this.selectedClassId) || null
    },

    classModel: {
      get() {
        return this.activeClass ? this.activeClass.ShipClassID : null
      },
      set(id) {
        this.selectedClassId = id == null ? null : id
      },
    },

    // The crew design factor of the race's most advanced Crew Quarter Design tech: what a class's own factor is held against.
    raceCrewFactor() {
      return racialCrewFactor(this.crewDesignTechs)
    },

    // The class's components, grouped and marked as the class design lists them.
    classTree() {
      return this.activeClass ? classComponentTree(this.classLines, { classFactor: this.activeClass.CrewDesignEfficiency == null ? null : Number(this.activeClass.CrewDesignEfficiency), raceFactor: this.raceCrewFactor }) : []
    },

    // The ships of the class as the panel lists them, each with the Galaxy Map link of its fleet's system and the key its assigned mothership sorts by (`mothershipSortKey`).
    classShipRows() {
      return this.classShips.map((row) => {
        const ship = classShip(row)

        return { ...ship, name: ship.display.text, hullNumber: ship.HullNumber, mothership: mothershipSortKey(ship.Assigned), mapLink: ship.SystemID > 0 ? linkTo.map(ship.SystemID) : null }
      })
    },

    allItems() {
      return [...this.components, ...this.missiles, ...this.species]
    },

    // The categories the race has a design in, and always the missile one: its hit chance panel takes a missile typed in, so it is useful with no saved design.
    categoryOptions() {
      const counts = new Map()

      this.allItems.forEach((item) => counts.set(item.CategoryID, (counts.get(item.CategoryID) || 0) + 1))

      return this.categories.filter((category) => counts.has(category.CategoryID) || category.CategoryID === MISSILE_CATEGORY_ID).map((category) => ({ CategoryID: category.CategoryID, Name: category.Name, count: counts.get(category.CategoryID) || 0 }))
    },

    activeCategoryId() {
      const stored = this.categoryOptions.find((category) => category.CategoryID === this.selectedCategoryId)

      return stored ? stored.CategoryID : this.categoryOptions.length ? this.categoryOptions[0].CategoryID : null
    },

    categoryModel: {
      get() {
        return this.activeCategoryId
      },
      set(id) {
        if (id != null) {
          this.selectedCategoryId = id
        }
      },
    },

    categoryName() {
      const category = this.categoryOptions.find((option) => option.CategoryID === this.activeCategoryId)

      return category ? category.Name : 'Designs'
    },

    mountable() {
      return this.activeCategoryId !== MISSILE_CATEGORY_ID && this.activeCategoryId !== SPECIES_CATEGORY_ID
    },

    isMissileCategory() {
      return this.activeCategoryId === MISSILE_CATEGORY_ID
    },

    categoryNoteText() {
      return categoryNote(this.activeCategoryId)
    },

    // Per component: the classes of this race that mount it, each with how many it mounts per ship and the ships in service.
    usageById() {
      return classUsageByComponent(this.classUsage)
    },

    // Every design of the category with its usage, before the filters.
    categoryRows() {
      return this.allItems
        .filter((item) => item.CategoryID === this.activeCategoryId)
        .map((item) => withUsage(item, this.usageById))
        .sort((a, b) => a.Name.localeCompare(b.Name))
    },

    rows() {
      const needle = (this.search || '').trim().toLowerCase()

      return this.categoryRows.filter((row) => {
        if ((this.hideObsolete && row.Obsolete) || (this.hideCommercial && row.Commercial) || (this.hideCivilian && row.Civilian)) {
          return false
        } else if (this.unusedOnly && this.mountable && !isUnused(row)) {
          return false
        }

        return !needle || `${row.Name} ${row.TypeDescription || ''}`.toLowerCase().includes(needle)
      })
    },

    activeFilterCount() {
      return [this.hideObsolete !== true, this.hideCommercial !== false, this.hideCivilian !== true, this.unusedOnly !== false, this.perHullSpace !== false].filter(Boolean).length
    },

    tiles() {
      const tile = ({ label, hook, result, note }) => ({ label, hook, value: isAvailable(result) ? this.count(result.value) : '—', note, result })

      return designTiles({ rows: this.categoryRows, shown: this.rows.length, mountable: this.mountable, f: this.fmt }).map(tile)
    },

    // The columns the category shows, name first; the usage ones follow for a component a class can mount.
    usageColumns() {
      return this.mountable ? USAGE_COLUMNS : []
    },

    columnSpecs() {
      const [name, ...rest] = columnsFor(this.activeCategoryId)

      return [name, ...this.usageColumns, ...rest.filter((column) => !column.compareOnly && (this.perHullSpace || !column.perHS))]
    },

    cellColumns() {
      return this.columnSpecs.filter((column) => column.value !== 'Name')
    },

    // Compare shows every figure of the category, the per hull space and per build point ones included, whatever the table shows.
    compareColumns() {
      return [...this.usageColumns, ...columnsFor(this.activeCategoryId).slice(1)]
    },

    markedColumns() {
      return this.cellColumns.filter((column) => column.hint || this.ruleOf(column))
    },

    headers() {
      return this.columnSpecs.map((column) => ({ text: column.text, value: column.value, align: column.numeric ? 'end' : 'start' }))
    },

    // The picks of the active category, as the designs the race has today. A pick whose design is gone is left out.
    selected: {
      get() {
        const byId = new Map(this.categoryRows.map((row) => [row.SDComponentID, row]))

        return (this.compareByCategory[this.activeCategoryId] || []).map((id) => byId.get(id)).filter(Boolean)
      },
      set(items) {
        this.setCompare(items)
      },
    },

    compareAttributes() {
      const rows = this.selected

      const attributes = this.compareColumns.map((column) => {
        const cells = rows.map((row) => this.cellOf(column, row))
        const differs = new Set(cells.map((cell) => `${cell.text}|${cell.note}`)).size > 1
        const ranked = compareMarks(column, rows, cells, differs)

        return {
          key: column.value,
          label: column.text,
          rule: this.ruleOf(column),
          title: [column.compareHint || column.hint, this.sideOf(column)].filter(Boolean).join(' '),
          differs,
          ranking: ranked.verdict,
          rankingNote: ranked.note,
          cells: cells.map((cell, index) => ({ ...cell, ...ranked.marks[index] })),
        }
      })

      const textRow = (key, label, text) => {
        const texts = rows.map(text)

        return { key, label, rule: '', title: '', differs: new Set(texts).size > 1, ranking: null, rankingNote: '', cells: texts.map((value) => ({ text: value, note: '', none: false, unknown: false, result: null, mark: null, verdict: null, markTitle: '' })) }
      }

      // The race's obsolete flag of a design: a design without one stored reads a dash and its mark.
      const statusRow = {
        key: 'status',
        label: 'Status',
        rule: '',
        title: '',
        differs: new Set(rows.map((row) => (row.ObsoleteKnown ? row.Obsolete : null))).size > 1,
        ranking: null,
        rankingNote: '',
        cells: rows.map((row) => ({ text: row.ObsoleteKnown ? (row.Obsolete ? 'Obsolete' : 'Current') : '—', note: '', none: !row.ObsoleteKnown, unknown: !row.ObsoleteKnown, result: row.ObsoleteKnown ? null : obsoleteResult(row), mark: null, verdict: null, markTitle: '' })),
      }

      // A missile or a species has no marks, so only a ship component's compare shows them, its role always among them.
      const marks = this.mountable ? [textRow('marks', 'Marked as', (row) => [...tagsOf(row, { role: true }), PROTOTYPE_KINDS[row.Prototype]].filter(Boolean).join(', '))] : []

      return [...attributes, statusRow, ...marks]
    },

    // Whether the table is sorted on a column it doesn't show: another category's, or a per hull space one turned off.
    sortOnHiddenColumn() {
      const values = new Set(this.headers.map((header) => header.value))

      return this.ready && ![].concat(this.componentsTable.sortBy).every((value) => values.has(value))
    },

    // The design a link names, once the designs are read.
    focusRow() {
      const id = this.focusDesignId !== null ? this.focusDesignId : this.focusMissileId !== null ? `missile-${this.focusMissileId}` : null

      return id === null ? null : this.allItems.find((item) => item.SDComponentID === id) || null
    },

    // Why the design or missile a link names is not the focus: an ID that is not one, or one no row holds, with what the save says of it.
    focusNotice() {
      const kind = this.focusDesignId !== null ? 'design' : 'missile'
      const id = this.focusDesignId !== null ? this.focusDesignId : this.focusMissileId

      if (id === null) {
        return this.focusInvalid
      } else if (this.focusRow) {
        return ''
      } else if (!this.focusStanding || this.focusStanding.id !== id || this.focusStanding.kind !== kind) {
        return `The ${kind} ${id} named by the link is being checked against the save.`
      } else if (this.focusStanding.state === STANDING.HELD) {
        return `The ${kind} ${id}${this.focusStanding.name ? ` (${this.focusStanding.name})` : ''} is a design of the race, and no row of this page holds it. Nothing is focused.`
      }

      return `${this.focusStanding.text} Nothing is focused.`
    },

    // A link names the component design or the missile the page is on.
    linkQuery() {
      return this.ready ? linkTo.designedTech(this.focusRow && this.focusRow.CategoryID === MISSILE_CATEGORY_ID ? { missile: this.focusRow.MissileID } : { design: this.focusRow ? this.focusRow.SDComponentID : null }).query : null
    },

    linkLabel() {
      return this.focusRow ? this.focusRow.Name : ''
    },
  },
  watch: {
    database() {
      this.readFocusStanding()
    },

    GameID() {
      this.readFocusStanding()
    },

    RaceID() {
      this.readFocusStanding()
    },

    // A design a link names opens its category with the design picked and found by its name, the obsolete ones shown when it is one.
    focusRow(row) {
      if (row) {
        this.selectedCategoryId = row.CategoryID

        if (row.Obsolete) {
          this.hideObsolete = false
        }

        this.search = row.Name
        this.setCompare([row])
      }
    },

    activeCategoryId() {
      this.expanded = []
    },

    sortOnHiddenColumn(hidden) {
      if (hidden) {
        this.componentsTable.sortBy = ['Name']
        this.componentsTable.sortDesc = [false]
      }
    },

    categoryRows(rows) {
      const ids = new Set(rows.map((row) => row.SDComponentID))

      this.expanded = this.expanded.filter((item) => ids.has(item.SDComponentID))
    },
  },
  methods: {
    // Whether a design is an Ordnance Factory Module, whose classes show the module count and the ordnance they make a year.
    isOrdnanceModule(item) {
      return item.ComponentTypeID === ORDNANCE_FACTORY_MODULE
    },

    // A class's Ordnance Factory totals as the stored class and the race's ordnance production give them (`classOrdnance`).
    ordnanceOf(shipClass) {
      return classOrdnance(shipClass.ordnance || { stored: null, rate: null })
    },

    // The class's module count or its ordnance in build points a year, a dash where it is not known.
    ordnanceText(shipClass, key) {
      const result = this.ordnanceOf(shipClass)[key]

      return isAvailable(result) ? (key === 'production' ? `${this.count(result.value, result.value > 0 && result.value < 10 ? 1 : 0)} BP` : this.count(result.value)) : '—'
    },

    // The Missile Designer's page of a saved missile, as a link to it; null for a row that is not a missile.
    missileLink(item) {
      return item.CategoryID === MISSILE_CATEGORY_ID ? linkTo.missileDesigner({ missile: item.MissileID, name: item.Name }) : null
    },

    // The Sensor Planner mode that shows a component design, as a link to the design; null for a design it does not show.
    sensorLink(item) {
      const mode = sensorModeOf(item.ComponentTypeID)

      return mode ? linkTo.sensors({ mode, sensor: item.SDComponentID }) : null
    },

    applyLink(query) {
      this.focusDesignId = queryId(query.design)
      this.focusMissileId = queryId(query.missile)

      const first = (value) => (Array.isArray(value) ? value[0] : value)
      const unreadable = [['design', query.design, this.focusDesignId], ['missile', query.missile, this.focusMissileId]].find(([, raw, id]) => first(raw) !== undefined && first(raw) !== '' && id === null)

      this.focusInvalid = unreadable ? `The link names the ${unreadable[0]} "${cutText(first(unreadable[1]))}", which is not an ID (a whole number above 0). Nothing is focused.` : ''
      this.readFocusStanding()
    },

    // What the save says of the design or missile a link names, the latest read only counting.
    async readFocusStanding() {
      const kind = this.focusDesignId !== null ? 'design' : 'missile'
      const id = this.focusDesignId !== null ? this.focusDesignId : this.focusMissileId
      const stamp = beginRead(this, 'focus')

      this.focusStanding = null

      if (id === null || !this.database || !this.GameID || !this.RaceID) {
        return
      }

      const context = { GameID: this.GameID, RaceID: this.RaceID }
      const standing = kind === 'design' ? await loadComponentStanding(this.database, context, id) : await loadMissileStanding(this.database, context, id)

      if (isCurrentRead(this, stamp) && id === (kind === 'design' ? this.focusDesignId : this.focusMissileId)) {
        this.focusStanding = { ...standing, kind }
      }
    },

    dismissFocusNotice() {
      this.focusDesignId = null
      this.focusMissileId = null
      this.focusInvalid = ''
    },

    cellOf(column, item) {
      return designCell(column, item, this.fmt)
    },

    iconOf(item) {
      if (item.CategoryID === MISSILE_CATEGORY_ID) {
        return 'mdi-rocket-launch-outline'
      } else if (item.CategoryID === SPECIES_CATEGORY_ID) {
        return 'mdi-dna'
      }

      return item.Commercial ? 'mdi-truck' : 'mdi-shield-star'
    },

    // The marks of a design in the table: a prototype by kind and the race's obsolete flag, one not stored included.
    designMarksOf(item) {
      return marksOf({ prototype: item.Prototype === undefined ? undefined : item.Prototype == null ? null : Number(item.Prototype), obsolete: item.ObsoleteKnown ? item.Obsolete : null })
    },

    // The Crew Quarters warning of a Crew Quarters design on one of the classes that mount it, as that class's design marks it; none for any other design.
    crewMarksOf(item, shipClass) {
      if (item.ComponentTypeID !== CREW_QUARTERS_TYPE) {
        return []
      }

      const state = classComponentState({ Researched: true, Prototype: item.Prototype, Obsolete: item.ObsoleteKnown ? Number(item.Obsolete) : null, ComponentTypeID: item.ComponentTypeID }, { classFactor: shipClass.crewFactor, raceFactor: this.raceCrewFactor })

      return marksOf(state).filter((mark) => mark.key === 'crewQuarters')
    },

    // Opens a class in the class panel and brings the panel into view.
    pickClass(id) {
      this.selectedClassId = id

      const panel = this.$refs && this.$refs.classPanel

      if (panel) {
        this.$nextTick(() => {
          // The section as drawn: in place, in the section grid, or nowhere while it is hidden (components/page/PageSection.vue).
          const element = panel.element()

          if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' })
        })
      }
    },

    retryClassInputs() {
      this.classFailed.forEach((key) => this.$asyncComputed[key].update())
    },

    typeLine(item) {
      const type = item.CategoryID === MISSILE_CATEGORY_ID ? 'Missile' : item.CategoryID === SPECIES_CATEGORY_ID ? 'Species' : item.TypeDescription || this.categoryName

      return [type, ...tagsOf(item)].join(' · ')
    },

    onRowClick(_item, { expand, isExpanded }) {
      if (this.mountable) {
        expand(!isExpanded)
      }
    },

    deselect(id) {
      this.selected = this.selected.filter((item) => item.SDComponentID !== id)
    },

    clearSelection() {
      this.selected = []
    },

    // Stores the active category's picks, and forgets every pick whose design is gone once the designs are loaded.
    setCompare(items) {
      const stored = { ...this.compareByCategory, [this.activeCategoryId]: items.map((item) => item.SDComponentID) }

      if (this.ready) {
        const present = new Set(this.allItems.map((item) => item.SDComponentID))

        Object.keys(stored).forEach((key) => {
          stored[key] = stored[key].filter((id) => present.has(id))
        })
      }

      Object.keys(stored).forEach((key) => {
        if (!stored[key].length) {
          delete stored[key]
        }
      })

      this.compareByCategory = stored
    },

    sideOf(column) {
      return column.better === HIGH ? 'Higher is better' : column.better === LOW ? 'Lower is better' : 'No better side'
    },

    ruleOf(column) {
      return columnRule(column) || ''
    },

    verdictClass(verdict) {
      return verdict === 'best' ? ['success--text', activeAppearance().mode === 'dark' ? '' : 'text--darken-2'] : verdict === 'worst' ? 'error--text' : ''
    },

    resetFilters() {
      this.hideObsolete = true
      this.hideCommercial = false
      this.hideCivilian = true
      this.unusedOnly = false
      this.perHullSpace = false
    },
  },
  asyncComputed: {
    categories: {
      get: tracked('categories', async function () {
        if (!this.database) {
          return []
        }

        const [items] = await this.database.query('select CategoryID, Name from DIM_ResearchCategories order by Name')

        return Object.freeze(items)
      }),
      default: [],
    },
    // Every component design the race knows: the researched ones and the base components, each once, as the race's tech list holds them.
    components: {
      get: tracked('components', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [items] = await this.database.query(`select FCT_ShipDesignComponents.SDComponentID, (FCT_ShipDesignComponents.GameID = 0) as Baseline, FCT_RaceTech.Obsolete, FCT_ShipDesignComponents.Name, FCT_TechSystem.CategoryID, DIM_ComponentType.TypeDescription, FCT_ShipDesignComponents.ComponentTypeID, FCT_ShipDesignComponents.MilitarySystem, FCT_ShipDesignComponents.ShippingLineSystem, FCT_ShipDesignComponents.SpecialFunction, FCT_ShipDesignComponents.Prototype, FCT_ShipDesignComponents.TurretWeaponID, FCT_ShipDesignComponents.SpinalWeapon, FCT_ShipDesignComponents.Size, FCT_ShipDesignComponents.Cost, FCT_ShipDesignComponents.Crew, FCT_ShipDesignComponents.HTK, FCT_ShipDesignComponents.ComponentValue, FCT_ShipDesignComponents.PowerRequirement, FCT_ShipDesignComponents.RechargeRate, FCT_ShipDesignComponents.TrackingSpeed, FCT_ShipDesignComponents.MaxSensorRange, FCT_ShipDesignComponents.Resolution, FCT_ShipDesignComponents.ECCM, FCT_ShipDesignComponents.HangarReloadOnly, FCT_ShipDesignComponents.ExplosionChance, FCT_ShipDesignComponents.MaxExplosionSize, FCT_ShipDesignComponents.DamageOutput, FCT_ShipDesignComponents.NumberOfShots, FCT_ShipDesignComponents.RangeModifier, FCT_ShipDesignComponents.MaxWeaponRange, FCT_ShipDesignComponents.JumpDistance, FCT_ShipDesignComponents.JumpRating, FCT_ShipDesignComponents.RateOfFire, FCT_ShipDesignComponents.FuelEfficiency, FCT_ShipDesignComponents.CloakRating, ${MINERAL_COLUMNS} from FCT_RaceTech inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_RaceTech.TechID and (FCT_ShipDesignComponents.GameID = FCT_RaceTech.GameID or FCT_ShipDesignComponents.GameID = 0) inner join FCT_TechSystem on FCT_TechSystem.TechSystemID = FCT_RaceTech.TechID and (FCT_TechSystem.RaceID = FCT_RaceTech.RaceID or FCT_TechSystem.RaceID = 0) left join DIM_ComponentType on DIM_ComponentType.ComponentTypeID = FCT_ShipDesignComponents.ComponentTypeID where FCT_RaceTech.GameID = ${this.GameID} and FCT_RaceTech.RaceID = ${this.RaceID}`)

        return Object.freeze(items.map(augmentComponent))
      }),
      default: [],
    },
    missiles: {
      get: tracked('missiles', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [items] = await this.database.query(`select FCT_MissileType.MissileID, FCT_MissileType.Name, FCT_RaceTech.Obsolete, FCT_MissileType.Size, FCT_MissileType.Speed, FCT_MissileType.MaxRange, FCT_MissileType.Endurance, FCT_MissileType.FuelRequired, FCT_MissileType.WarheadStrength, FCT_MissileType.MultipleWarheads, FCT_MissileType.RadDamage, FCT_MissileType.SensorStrength, FCT_MissileType.SensorResolution, FCT_MissileType.SensorRange, FCT_MissileType.ThermalStrength, FCT_MissileType.EMStrength, FCT_MissileType.Geostrength, FCT_MissileType.NumDecoys, FCT_MissileType.ShipDecoy, FCT_MissileType.ECCM, FCT_MissileType.ATG, FCT_MissileType.Retargeting, FCT_MissileType.Cost, FCT_MissileType.Corbomite, FCT_MissileType.Tritanium, FCT_MissileType.Boronide, FCT_MissileType.Uridium, FCT_MissileType.Gallicite, FCT_MissileType.SecondStageID, FCT_MissileType.NumSS, FCT_MissileType.SeparationRange, SecondStage.Name as SecondStageName, SecondStage.MaxRange as SecondStageMaxRange from FCT_RaceTech inner join FCT_MissileType on FCT_MissileType.MissileID = FCT_RaceTech.TechID and FCT_MissileType.GameID = FCT_RaceTech.GameID inner join FCT_TechSystem on FCT_TechSystem.TechSystemID = FCT_RaceTech.TechID and FCT_TechSystem.RaceID = FCT_RaceTech.RaceID left join FCT_MissileType as SecondStage on SecondStage.MissileID = FCT_MissileType.SecondStageID and SecondStage.GameID = FCT_MissileType.GameID where FCT_RaceTech.GameID = ${this.GameID} and FCT_RaceTech.RaceID = ${this.RaceID}`)

        return Object.freeze(items.map(augmentMissile))
      }),
      default: [],
    },
    // The species of the race's populations, and those it has the tech to design.
    species: {
      get: tracked('species', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [items] = await this.database.query(`select FCT_Species.SpeciesID, FCT_Species.SpeciesName as Name, FCT_Species.Oxygen, FCT_Species.OxyDev, FCT_Species.PressMax, FCT_Species.Temperature, FCT_Species.TempDev, FCT_Species.Gravity, FCT_Species.GravDev, FCT_RaceTech.Obsolete, DIM_Gases.Name as GasName from FCT_Species left join FCT_RaceTech on FCT_RaceTech.TechID = FCT_Species.TechSystemID and FCT_RaceTech.GameID = ${this.GameID} and FCT_RaceTech.RaceID = ${this.RaceID} left join DIM_Gases on DIM_Gases.GasID = FCT_Species.BreatheID where FCT_Species.GameID = ${this.GameID} and (FCT_Species.SpeciesID in (select FCT_Population.SpeciesID from FCT_Population where FCT_Population.GameID = ${this.GameID} and FCT_Population.RaceID = ${this.RaceID} and FCT_Population.Population > 0) or FCT_RaceTech.TechID = FCT_Species.TechSystemID)`)

        return Object.freeze(items.map(augmentSpecies))
      }),
      default: [],
    },
    // One row per class and component it mounts, with the ships of the class still in service, the class's stored Ordnance Factory Module count, the component's type and the race's ordnance production. The class table scopes it: a class component row's own game id isn't reliable.
    classUsage: {
      get: tracked('classUsage', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [items] = await this.database.query(`select FCT_ClassComponent.ComponentID, FCT_ClassComponent.ClassID, FCT_ClassComponent.NumComponent, FCT_ShipClass.ClassName, FCT_ShipClass.Obsolete, FCT_ShipClass.CrewDesignEfficiency, FCT_ShipClass.OrdnanceModules, FCT_ShipDesignComponents.ComponentTypeID, FCT_Race.OrdnanceProduction, coalesce(Fleet.Ships, 0) as Ships from FCT_ClassComponent inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_ClassComponent.ClassID left join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID left join FCT_Race on FCT_Race.RaceID = FCT_ShipClass.RaceID and FCT_Race.GameID = FCT_ShipClass.GameID left join (select ShipClassID, count(*) as Ships from FCT_Ship where GameID = ${this.GameID} and RaceID = ${this.RaceID} and Destroyed = 0 group by ShipClassID) as Fleet on Fleet.ShipClassID = FCT_ShipClass.ShipClassID where FCT_ShipClass.GameID = ${this.GameID} and FCT_ShipClass.RaceID = ${this.RaceID}`)

        return Object.freeze(items)
      }),
      default: [],
    },
    // The async read can hold the preceding race's result while the new picker loads.
    shipClasses: {
      get: tracked('shipClasses', async function () {
        const { database, GameID, RaceID } = this

        if (!database || !GameID || !RaceID) {
          return null
        }

        const [items] = await this.database.query(`select FCT_ShipClass.ShipClassID, FCT_ShipClass.ClassName, FCT_ShipClass.Size, FCT_ShipClass.Obsolete, FCT_ShipClass.CrewDesignEfficiency, FCT_HullDescription.HullAbbr, coalesce(Fleet.Ships, 0) as Ships from FCT_ShipClass left join FCT_HullDescription on FCT_HullDescription.HullDescriptionID = FCT_ShipClass.HullDescriptionID left join (select ShipClassID, count(*) as Ships from FCT_Ship where GameID = ${this.GameID} and RaceID = ${this.RaceID} and Destroyed = 0 group by ShipClassID) as Fleet on Fleet.ShipClassID = FCT_ShipClass.ShipClassID where FCT_ShipClass.GameID = ${this.GameID} and FCT_ShipClass.RaceID = ${this.RaceID} order by FCT_ShipClass.ClassName`)

        return Object.freeze({ GameID, RaceID, items })
      }),
      default: null,
    },
    // The Crew Quarter Design techs the race holds, with the development cost that ranks them and the crew design factor each gives.
    crewDesignTechs: {
      get: tracked('crewDesignTechs', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        const [items] = await this.database.query(`select FCT_TechSystem.TechSystemID, FCT_TechSystem.DevelopCost, FCT_TechSystem.AdditionalInfo from FCT_RaceTech inner join FCT_TechSystem on FCT_TechSystem.TechSystemID = FCT_RaceTech.TechID where FCT_RaceTech.GameID = ${this.GameID} and FCT_RaceTech.RaceID = ${this.RaceID} and FCT_TechSystem.TechTypeID = ${CREW_DESIGN_TECH_TYPE}`)

        return Object.freeze(items)
      }),
      default: [],
    },
    // The components of the picked class: the count it mounts, the design's name, prototype kind and type with the type's summary group, and whether the race holds the design's tech and has marked it obsolete. The class table scopes it, as for the usage read.
    classLines: {
      get: tracked('classLines', async function () {
        if (!this.database || !this.GameID || !this.RaceID || !Number.isInteger(this.selectedClassId)) {
          return []
        }

        const [items] = await this.database.query(`select FCT_ClassComponent.ComponentID, FCT_ClassComponent.NumComponent, FCT_ShipDesignComponents.Name, FCT_ShipDesignComponents.Prototype, FCT_ShipDesignComponents.ComponentTypeID, DIM_ComponentType.TypeDescription, DIM_ClassSummaryType.Description as SummaryType, (FCT_RaceTech.TechID is not null) as Researched, FCT_RaceTech.Obsolete from FCT_ClassComponent inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_ClassComponent.ClassID left join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID left join DIM_ComponentType on DIM_ComponentType.ComponentTypeID = FCT_ShipDesignComponents.ComponentTypeID left join DIM_ClassSummaryType on DIM_ClassSummaryType.ClassSummaryTypeID = DIM_ComponentType.ClassSummaryTypeID left join FCT_RaceTech on FCT_RaceTech.TechID = FCT_ClassComponent.ComponentID and FCT_RaceTech.GameID = FCT_ShipClass.GameID and FCT_RaceTech.RaceID = FCT_ShipClass.RaceID where FCT_ShipClass.ShipClassID = ${this.selectedClassId} and FCT_ShipClass.GameID = ${this.GameID} and FCT_ShipClass.RaceID = ${this.RaceID}`)

        return Object.freeze(items)
      }),
      default: [],
    },
    // The formula version the save's schema stands for (`loadFormulaVersion`, utilities/capabilities.js): the stated one for a save that has the formula columns, null for a save without them. The missile hit chance rules are read for that version.
    formulaVersion: {
      get: tracked('formulaVersion', async function () {
        if (!this.database) {
          return null
        }

        return await loadFormulaVersion(this.database)
      }),
      default: null,
    },
    // The ships of the picked class still in service, with what their displayed name takes (hull abbreviation, hull number, the race's and the class's hull number settings, a shipping line), their fleet and its system, whether they are docked, and their assigned mothership with what its name takes and its fleet. `AssignedStored` is 0 where the save has no assigned mothership column; `AssignedMSID` is the stored id and `AssignedDestroyed` the matched ship's flag, so an id that matches no ship of the race, or a destroyed one, reads as unknown, not none (`assignedMothership`). A ship's links resolve within its game, as the game resolves them on load.
    classShips: {
      get: tracked('classShips', async function () {
        if (!this.database || !this.GameID || !this.RaceID || !Number.isInteger(this.selectedClassId)) {
          return []
        }

        const [assignedColumn] = await this.database.query('select name from pragma_table_info(\'FCT_Ship\') where name = \'AssignedMSID\'')
        const assigned = assignedColumn.length > 0 ? 'FCT_Ship.AssignedMSID' : 'null'
        const [items] = await this.database.query(`select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.HullNumber, FCT_Ship.ShipClassID, FCT_Ship.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_RaceSysSurvey.Name as SystemName, FCT_ShipClass.ClassHullNumbers, FCT_HullDescription.HullAbbr, FCT_Race.chkUseHullNumbers as UseHullNumbers, (FCT_ShippingLines.ShippingLineID is not null) as ShippingLine, (Mothership.ShipID is not null) as Docked, ${assignedColumn.length > 0 ? 1 : 0} as AssignedStored, ${assigned} as AssignedMSID, Assigned.ShipID as AssignedID, Assigned.Destroyed as AssignedDestroyed, Assigned.ShipName as AssignedName, Assigned.HullNumber as AssignedHullNumber, AssignedClass.ClassHullNumbers as AssignedClassHullNumbers, AssignedHull.HullAbbr as AssignedHullAbbr, AssignedRace.chkUseHullNumbers as AssignedUseHullNumbers, (AssignedLine.ShippingLineID is not null) as AssignedShippingLine, AssignedFleet.FleetName as AssignedFleetName from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID left join FCT_HullDescription on FCT_HullDescription.HullDescriptionID = FCT_ShipClass.HullDescriptionID left join FCT_Race on FCT_Race.RaceID = FCT_Ship.RaceID and FCT_Race.GameID = FCT_Ship.GameID left join FCT_ShippingLines on FCT_ShippingLines.ShippingLineID = FCT_Ship.ShippingLineID and FCT_ShippingLines.GameID = FCT_Ship.GameID left join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID and FCT_Fleet.GameID = FCT_Ship.GameID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Ship.RaceID and FCT_RaceSysSurvey.GameID = FCT_Ship.GameID left join FCT_Ship as Mothership on Mothership.ShipID = FCT_Ship.MothershipID and Mothership.GameID = FCT_Ship.GameID left join FCT_Ship as Assigned on Assigned.ShipID = ${assigned} and Assigned.GameID = FCT_Ship.GameID and Assigned.RaceID = FCT_Ship.RaceID left join FCT_ShipClass as AssignedClass on AssignedClass.ShipClassID = Assigned.ShipClassID left join FCT_HullDescription as AssignedHull on AssignedHull.HullDescriptionID = AssignedClass.HullDescriptionID left join FCT_Race as AssignedRace on AssignedRace.RaceID = Assigned.RaceID and AssignedRace.GameID = Assigned.GameID left join FCT_ShippingLines as AssignedLine on AssignedLine.ShippingLineID = Assigned.ShippingLineID and AssignedLine.GameID = Assigned.GameID left join FCT_Fleet as AssignedFleet on AssignedFleet.FleetID = Assigned.FleetID and AssignedFleet.GameID = Assigned.GameID where FCT_Ship.GameID = ${this.GameID} and FCT_Ship.RaceID = ${this.RaceID} and FCT_Ship.ShipClassID = ${this.selectedClassId} and FCT_Ship.Destroyed = 0`)

        return Object.freeze(items)
      }),
      default: [],
    },
  },
}
</script>

<style lang="scss">
.designed-tech-page {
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

  .tool--category {
    flex: 0 1 320px;
    min-width: 220px;
  }

  .tool--search {
    flex: 0 1 260px;
    min-width: 200px;
  }

  .tool--actions {
    align-self: flex-end;
    margin-left: auto;
  }

  .tool--actions .v-btn {
    height: 40px !important;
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
  }

  td,
  th {
    font-variant-numeric: tabular-nums;
  }

  .selection-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 0 24px 12px;
  }

  .category-count {
    min-width: 0;
    margin-left: 16px;
  }

  .name-cell {
    max-width: 360px;
  }

  .name-cell .text-no-wrap {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .components-table.is-expandable tbody tr {
    cursor: pointer;
  }

  .components-table td,
  .components-table th {
    white-space: nowrap;
  }

  .expand-cell {
    padding: 8px 24px 16px !important;
  }

  .detail-table {
    max-width: 720px;
    background: transparent !important;
  }

  .class-body {
    padding: 0 24px 16px;
  }

  .tool--class {
    max-width: 420px;
  }

  .compare-table th:first-child {
    width: 200px;
  }

  .compare-differs td {
    background: var(--ae-row-differs);
  }

  .compare-differs td:first-child {
    box-shadow: inset 3px 0 0 var(--ae-row-differs-mark);
    font-weight: 500;
  }

  .compare-same td {
    opacity: 0.6;
  }

  .differs-dot {
    background: var(--ae-row-differs-dot);
  }
}
</style>
