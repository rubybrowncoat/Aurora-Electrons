<template>
  <v-card is="page-section" section="class-planner.bays" class="panel plan-bays" data-summary="Check a roster of craft against the hangar bays of the fit, and compare bays that would take it." elevation="1">
    <div class="panel-head">
      <span>Hangar bays</span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.bays" />
    <template v-if="open">
      <div class="panel-body plan-bays__top">
        <dl v-guide-anchor="'class-planner.bays.fit'" class="plan-bays__figures" data-plan="bays">
          <div v-for="line in lines" :key="line.key" :data-bays="line.key">
            <dt class="caption text--secondary">{{ line.label }}</dt>
            <dd><plan-figure :value="line.value" :digits="line.digits" /></dd>
          </div>
        </dl>
        <div class="plan-bays__fitted"><span class="text--secondary">Fitted:</span> {{ fittedText }}</div>
        <div role="status" class="plan-bays__verdict" :class="{ 'warning--text': verdict.warn }" :data-verdict="packing.status"><v-icon v-if="verdict.icon" small :color="verdict.warn ? 'warning' : undefined" class="mr-1">{{ verdict.icon }}</v-icon>{{ verdict.text }}<provenance-mark v-if="isPlanned(packing)" :result="packing.fit" label class="ml-2" /></div>
        <div class="text--secondary" data-plan="docking"><strong>Launch, landing and recovery: unknown</strong><provenance-mark :result="packing.docking" /> Fitting the bays does not mean that a craft can launch, land or recover.</div>
      </div>
      <div class="plan-bays__grid">
        <div>
          <div class="panel-body pb-2">
            <v-autocomplete ref="add" v-guide-anchor="'class-planner.bays.roster'" :items="items" :disabled="full" label="Add craft" aria-label="Add craft to the roster" prepend-inner-icon="mdi-plus" dense outlined hide-details class="plan-bays__add" data-plan-field="craft" @change="add" />
            <div v-if="full" class="caption text--secondary mt-1">The roster holds {{ count(most) }} kinds of craft at most.</div>
          </div>
          <v-simple-table v-if="packing.rows.length" dense class="plan-bays__table" data-plan="roster">
            <thead>
              <tr>
                <th scope="col">Craft</th>
                <th scope="col" class="text-right">Each (t)</th>
                <th scope="col" class="plan-bays__count">Count</th>
                <th scope="col" class="text-right">Space (t)</th>
                <th scope="col">Fits</th>
                <th scope="col"><span class="d-sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in packing.rows" :key="row.key" :data-craft="row.key">
                <th scope="row" class="plan-bays__name">{{ row.name }}</th>
                <td class="text-right">{{ padded(inTons(row.sizeHS), rowDigits) }}</td>
                <td class="plan-bays__count"><plan-number :value="row.count" :name="`Count of ${row.name}`" :min="1" :max="mostCraft" whole right @change="(value) => setCount(index, value)" /></td>
                <td class="text-right">{{ padded(inTons(row.spaceHS), rowDigits) }}</td>
                <td class="plan-bays__fits" :class="{ 'warning--text': row.reason }" :data-taken="String(row.taken)" :data-reason="row.reason"><div>{{ row.taken === null ? 'Unknown' : `${count(row.taken)} of ${count(row.count)}` }}<provenance-mark v-if="isPlanned(row)" :result="row.fit" label class="ml-2" /></div><div v-for="note in notesOf(row, index)" :key="note" class="caption">{{ note }}</div></td>
                <td class="text-right"><v-btn icon small :aria-label="`Remove ${row.name} from the roster`" data-plan-action="remove-craft" @click="remove(index)"><v-icon small>mdi-close</v-icon></v-btn></td>
              </tr>
            </tbody>
          </v-simple-table>
        </div>
        <div v-if="packing.rows.length" v-guide-anchor="'class-planner.bays.packages'">
          <div class="panel-body plan-bays__title"><strong>Bays that take the whole roster</strong></div>
          <div v-if="tables.packages.error" class="panel-body pt-0 error--text" role="alert">The bays could not be worked out: {{ tables.packages.error }}</div>
          <div v-else-if="!tables.packages.rows" class="panel-body pt-0 text--secondary">Working out the bays…</div>
          <template v-else>
            <v-simple-table v-if="offers.length" dense class="plan-bays__table" :class="{ 'is-stale': tables.packages.stale }" :aria-busy="String(tables.packages.stale)" data-plan="bay-packages">
              <thead>
                <tr>
                  <th scope="col">Bays</th>
                  <th v-for="column in columns" :key="`${column.label}-${column.unit}`" scope="col" class="text-right">{{ column.label }}<span v-if="column.unit" class="text--secondary"> ({{ column.unit }})</span></th>
                  <th scope="col">Type</th>
                  <th v-if="editable" scope="col"><span class="d-sr-only">Apply</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in offerRows" :key="row.key" :class="{ 'is-selected-row': row.current }" :data-package="row.key">
                  <th scope="row" class="plan-bays__name"><div v-bind="row.current ? { tabindex: -1, 'data-current': true } : {}">{{ row.label }}</div><div class="caption text--secondary">{{ row.text }}</div></th>
                  <td v-for="(column, index) in columns" :key="`${column.label}-${column.unit}`" class="text-right"><span v-if="column.space && row.values[index] < 0" class="warning--text">−{{ padded(-row.values[index], digits[index]) }}</span><plan-figure v-else :value="row.values[index]" :from="column.key && !row.current ? offerRows[0].values[index] : null" :digits="digits[index]" /></td>
                  <td>{{ row.type }}</td>
                  <td v-if="editable" class="text-right"><span v-if="row.fitted" class="caption text--secondary">In the fit</span><v-btn v-else-if="!row.current" x-small outlined :disabled="tables.packages.stale" :aria-label="`Use ${row.text}`" data-plan-action="apply-row" @click="applyRow({ parts: row.parts })">Use</v-btn></td>
                </tr>
              </tbody>
            </v-simple-table>
            <div v-if="refusals.length" class="panel-body text--secondary" :class="{ 'pt-0': !offers.length }" data-plan="bay-refusals"><div v-for="text in refusals" :key="text">{{ text }}</div></div>
          </template>
        </div>
      </div>
    </template>
  </v-card>
</template>

<script>
import { BAY_KINDS, LISTED_HS, MAX_CRAFT, MAX_ROSTER, bayPackages, packRoster } from '../../../utilities/bay-packing'
import { FIGURES, SWEEP_COLUMNS, TYPE_WORDS, countedNames, decimalsOf, shownFigure } from '../../../utilities/class-plan-view'
import { TONS_PER_HS } from '../../../utilities/design-rules'
import { STATUS, isAvailable, valueOrNull } from '../../../utilities/provenance'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import PlanFigure from './PlanFigure.vue'
import PlanNumber from './PlanNumber.vue'
import planSection from './plan-section'

const inTons = (sizeHS) => (sizeHS === null ? null : sizeHS * TONS_PER_HS)
// Whole tons, unless that would show a small space, or a small lack of it, as none.
const tonDigits = (sizeHS) => (sizeHS && Math.abs(inTons(sizeHS)) < 1 ? 2 : 0)

// A column with a `key` is a figure of the whole ship, the others read the bays.
const COLUMNS = Object.freeze([
  { label: 'Holds', unit: 't', digits: 0, read: ({ capacityHS }) => inTons(capacityHS) },
  { label: 'Spare', unit: 't', space: true, read: ({ spareHS }) => inTons(spareHS) },
  { label: 'Bays', unit: 'HS', digits: 2, read: ({ bays }) => valueOrNull(bays.sizeHS) },
  { label: 'Bays', unit: 'BP', digits: 1, read: ({ bays }) => valueOrNull(bays.cost) },
  ...[{ ...SWEEP_COLUMNS.tons, label: 'Ship' }, { ...SWEEP_COLUMNS.costBP, label: 'Ship' }, SWEEP_COLUMNS.armourHS, SWEEP_COLUMNS.speedKmS, SWEEP_COLUMNS.crew],
])

const GOALS = Object.freeze({ lightest: 'Lightest bays', cheapest: 'Cheapest bays' })
const ROW_DECIMALS = Object.freeze([0, 2, 3, 4])
const REFUSALS = Object.freeze({
  self: 'none. The fit itself is on the roster, and a ship cannot carry itself.',
  research: 'none researched, or only obsolete designs.',
  shell: 'none. A hull without armour carries no military components.',
  nothing: 'no set of bays was found that takes the roster.',
})

export default {
  name: 'PlanBays',
  components: { PageSection, PlanFigure, PlanNumber, ProvenanceMark, SectionGuide },
  mixins: [planSection('class-planner.bays', {
    packages() {
      const { plan, context, craft } = this

      return craft.length ? Object.keys(BAY_KINDS).map((kind) => () => bayPackages(plan, context, craft, kind)) : []
    },
  })],
  props: {
    // The roster as `craftOf` (utilities/bay-packing.js) reads it for this fit.
    craft: { type: Array, required: true },
    // What can be added, with `type:id` as the value.
    items: { type: Array, required: true },
  },
  data: () => ({ columns: COLUMNS, most: MAX_ROSTER, mostCraft: MAX_CRAFT }),
  computed: {
    tableInputs() {
      return [JSON.stringify(this.craft.map(({ sizeHS, size, count, missing, self }) => [sizeHS, size && [size.status, size.assumptions], count, missing, self]))]
    },
    packing() {
      return packRoster(this.evaluation, this.craft)
    },
    full() {
      return this.craft.length >= MAX_ROSTER
    },
    // The decimals of a craft and of its row's space: those of the space left, and more where count times size would miss the row's space by a ton.
    rowDigits() {
      const { rows, freeHS, spareHS } = this.packing
      const least = Math.max(tonDigits(freeHS), tonDigits(spareHS))
      const explains = ({ sizeHS, spaceHS, count }, digits) => sizeHS === null || Math.round(Number(inTons(sizeHS).toFixed(digits)) * count) === Math.round(inTons(spaceHS))

      return ROW_DECIMALS.find((digits) => digits >= least && rows.every((row) => explains(row, digits))) ?? ROW_DECIMALS.at(-1)
    },
    lines() {
      const { bays, capacityHS, neededHS, usedHS, freeHS, spareHS } = this.packing
      // What is loaded or needed shows the decimals of the space it leaves.
      const space = (key, label, value, left = value) => ({ key, label: `${label} (t)`, value: inTons(value), digits: Math.max(tonDigits(value), tonDigits(left)) })
      const [sizeHS, cost] = [bays.sizeHS, bays.cost].map(valueOrNull)

      return [
        space('capacity', 'Bays hold', capacityHS),
        space('needed', 'Roster needs', neededHS, spareHS),
        space('used', 'Loaded', usedHS, freeHS),
        space('free', 'Space left', freeHS),
        { key: 'size', label: 'Size of the bays (HS)', value: sizeHS, digits: decimalsOf([sizeHS], FIGURES.sizeHS.digits) },
        { key: 'cost', label: 'Cost of the bays (BP)', value: cost, digits: decimalsOf([cost], FIGURES.costBP.digits) },
      ]
    },
    fittedText() {
      const { entries, kind } = this.packing.bays

      return entries.length ? `${countedNames(entries, this.count)}${kind === 'mixed' ? '' : ` (${kind})`}` : this.evaluation.status === 'resolved' ? 'no hangar bays' : 'unknown'
    },
    verdict() {
      const { status, capacityHS, spareHS, missing, bays } = this.packing
      const good = (text) => ({ icon: 'mdi-check', warn: false, text })
      const bad = (text, icon = 'mdi-alert-outline') => ({ icon, warn: true, text })

      if (status === 'empty') return { icon: null, warn: false, text: 'The roster is empty. Add craft to check them against the bays.' }
      if (status === 'exact') return good('The whole roster fits exactly, with no space left. An instant build lists a mothership only when it has space to spare.')
      if (status === 'fits') return good('The whole roster fits.')
      if (status === 'none') return bad('The fit has no hangar bays.')
      if (status === 'oversized') return bad(`The roster has a craft larger than all bays together (${this.tons(capacityHS)} t).`)
      if (status === 'over-capacity') return bad(spareHS === null ? 'The roster needs more space than the bays hold.' : `The roster needs ${this.tons(-spareHS)} t more than the bays hold.`)
      if (status === 'unsupported') return bad('The fit has military and commercial bays. The game refuses both on one class, so the roster is not judged.')

      return bad(`Whether the roster fits is unknown${bays.missing.length ? ', because the bays are not known' : ''}. Missing: ${[...new Set(missing)].join('; ')}.`, 'mdi-help-circle-outline')
    },
    offers() {
      return this.tables.packages.rows.flatMap(({ kind, packages }) => packages.map((item) => ({ ...item, kind })))
    },
    offerRows() {
      const { evaluation, packing, plan } = this
      const fitted = new Map(plan.parts.map(({ id, count }) => [id, count]))
      const isFitted = ({ picks }) => picks.length === packing.bays.entries.length && picks.every(({ component, count }) => fitted.get(component.id) === count)
      const row = (given, packed, whole) => ({ ...given, type: TYPE_WORDS[whole.classification ? whole.classification.status : 'unavailable'], values: COLUMNS.map((column) => (column.key ? shownFigure(whole, column) : column.read(packed))) })

      return [
        row({ key: 'fitted', label: 'As fitted', text: packing.bays.entries.length ? countedNames(packing.bays.entries, this.count) : 'No hangar bays', current: true }, packing, evaluation),
        ...this.offers.map((item) => row({ key: `${item.kind}-${item.goals.join('-')}`, label: this.goalText(item), text: countedNames(item.picks, this.count), parts: item.plan.parts, fitted: isFitted(item) }, item.packing, item.evaluation)),
      ]
    },
    digits() {
      return COLUMNS.map((column, index) => {
        const values = this.offerRows.map((row) => row.values[index])

        return column.space ? Math.max(...values.map((value) => tonDigits(value === null ? null : value / TONS_PER_HS))) : decimalsOf(values, column.digits)
      })
    },
    refusals() {
      const kinds = new Map()

      for (const { kind, reason, missing } of this.tables.packages.rows) {
        if (!reason) continue
        const text = reason === 'unknown' ? `not worked out. Missing: ${[...new Set(missing)].join('; ')}.` : REFUSALS[reason]

        kinds.set(text, [...(kinds.get(text) || []), kind])
      }

      return [...kinds].map(([text, [kind, other]]) => `${TYPE_WORDS[kind]}${other ? ` and ${other}` : ''} bays: ${text}`)
    },
  },
  methods: {
    inTons,
    // Whether a fit rests on the size of a craft that is itself only planned.
    isPlanned({ fit }) {
      return isAvailable(fit) && fit.status !== STATUS.CONFIRMED
    },
    tons(sizeHS) {
      return this.padded(inTons(sizeHS), tonDigits(sizeHS))
    },
    goalText({ goals, kind, proved }) {
      const text = goals.length > 1 ? 'Lightest and cheapest bays' : GOALS[goals[0]]

      return `${proved ? text : 'Bays not proved the lightest or cheapest'}, ${kind}`
    },
    // Why a row reads as it does, and for a planned one whose size it rests on.
    notesOf(row, index) {
      const planned = ({ size }) => Boolean(size) && size.status !== STATUS.CONFIRMED
      const before = this.packing.rows.slice(0, index).filter(planned).map(({ name }) => name)
      const basis = !this.isPlanned(row) ? '' : planned(row) ? 'Size taken from the plan, not from a saved class' : `Depends on the planned size of ${before.join(', ')}`

      return [this.noteOf(row), basis].filter(Boolean)
    },
    noteOf({ reason, taken, leftHS, sizeHS, self, missing }) {
      if (reason === 'none') return 'No hangar bays'
      if (reason === 'unsupported') return 'Mixed bays are not judged'
      if (reason === 'bays') return 'The bays are not known'
      if (reason === 'size') return `Missing: ${missing.join('; ')}`
      if (reason === 'space') return 'The space left depends on a craft of unknown size'
      if (reason === 'oversized') return self ? 'A ship cannot carry itself' : 'Larger than all bays together'
      if (reason === 'full') return `${taken ? 'No space for the rest' : 'Not enough space'}${leftHS === null ? '' : `, ${this.tons(leftHS)} t left`}`

      return sizeHS > LISTED_HS ? `Above ${this.count(LISTED_HS * TONS_PER_HS)} t, so the game lists it only with larger parasites allowed` : ''
    },
    setRoster(craft) {
      this.$emit('roster', craft.map(({ type, id, count }) => ({ type, id, count })))
    },
    // A craft already on the roster gains one more.
    add(value) {
      this.$refs.add.resetPick()
      if (!value) return
      const at = this.craft.findIndex(({ key }) => key === value)
      const [type, id] = value.split(':')

      if (at < 0) this.setRoster([...this.craft, { type, id: type === 'class' ? Number(id) : id, count: 1 }])
      else this.setCount(at, Math.min(MAX_CRAFT, this.craft[at].count + 1))
    },
    setCount(at, count) {
      this.setRoster(this.craft.map((row, index) => (index === at ? { ...row, count } : row)))
    },
    // The button leaves with its row, so the focus goes to the picker.
    remove(at) {
      this.setRoster(this.craft.filter((_row, index) => index !== at))
      this.$nextTick(() => this.$refs.add.focus())
    },
  },
}
</script>

<style lang="scss">
.plan-bays {
  .plan-bays__top > * + * {
    margin-top: 8px;
  }

  .plan-bays__figures {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 40px;

    dd {
      margin: 0;
      font-size: calc(18px * var(--ae-font-scale));
      line-height: 1.5;
    }
  }

  .plan-bays__verdict {
    font-weight: 500;
  }

  .plan-bays__grid {
    display: grid;
    gap: 0 16px;
    padding-bottom: 8px;

    > * {
      min-width: 0;
    }
  }

  .plan-bays__add {
    max-width: 420px;
  }

  .plan-bays__title {
    padding-top: 20px;
    padding-bottom: 8px;
  }

  .plan-bays__table {
    th,
    td {
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    tbody th {
      font-weight: 400;
    }

    tr.is-selected-row {
      background: var(--ae-row-selected);
    }

    &.is-stale tbody {
      opacity: 0.55;
    }

    .plan-bays__name,
    .plan-bays__count,
    .plan-bays__fits {
      padding-top: 4px;
      padding-bottom: 4px;
      white-space: normal;
    }

    .plan-bays__name {
      min-width: 180px;
      overflow-wrap: anywhere;
    }

    .plan-bays__fits {
      min-width: 190px;
    }
  }

  .plan-bays__count {
    width: 108px;

    .v-input__slot {
      min-height: 30px !important;
    }

    .v-text-field__details {
      padding: 0;
    }

    input {
      padding: 4px 0;
    }
  }
}

@media (min-width: 2200px) {
  .plan-bays .plan-bays__grid {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  }

  .plan-bays .plan-bays__title {
    padding-top: 8px;
  }
}
</style>
