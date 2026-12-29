<template>
  <v-card is="page-section" section="shipyards.readiness" class="panel class-readiness" data-summary="Find when each shipyard can start building a class, as it stands and after each kind of yard work." elevation="1">
    <div class="panel-head">
      <span>Class readiness<provenance-mark rule="shipyardReadiness.start" label /></span>
      <span v-guide-anchor="'shipyards.readiness.controls'" class="d-flex align-center flex-wrap controls">
        <v-switch v-model="hideBlocked" label="Hide yards that cannot take it" dense hide-details class="mt-0" />
        <v-text-field v-model="slipwayText" label="Extra slipways" type="number" min="1" :max="maxSlipways" step="1" dense outlined hide-details :error="extraSlipways === null" class="slipway-field" />
        <v-autocomplete ref="picker" :value="classId" :items="classes" item-text="name" item-value="id" :label="awaited ? 'Class · hypothetical' : 'Class'" :prepend-inner-icon="awaited ? 'mdi-flask-outline' : undefined" dense outlined hide-details clearable class="class-picker" @change="$emit('update:classId', $event || null)" />
      </span>
    </div>
    <section-guide topic="shipyards.readiness" />
    <div v-if="!yards.length" class="panel-body caption text--secondary">The race has no shipyard.</div>
    <div v-else-if="!shipClass" class="panel-body caption text--secondary">{{ classId ? missingText : 'Pick a class to see when each shipyard can start building it.' }}</div>
    <template v-else>
      <div class="panel-body verdict" role="status">
        <div class="verdict-line">{{ verdict }}</div>
        <div class="caption text--secondary">{{ tally }}</div>
        <div class="caption text--secondary d-flex align-center flex-wrap" data-readiness="class">{{ shipClass.name }}: {{ facts }}<provenance-mark v-if="awaited" :result="shipClass.basis" /><page-link :to="planner" :name="shipClass.name" /></div>
      </div>
      <v-data-table v-guide-anchor="'shipyards.readiness.table'" :headers="headers" :items="rows" item-key="id" :expanded.sync="expanded" show-expand disable-sort disable-pagination hide-default-footer no-data-text="No shipyard can take the class.">
        <template #[`item.yard`]="{ item }">
          <div class="py-2">
            <div class="font-weight-medium">{{ leadOf(item.yard.name) }}<span class="text-no-wrap">{{ item.yard.name.slice(leadOf(item.yard.name).length) }}<page-link :to="item.links.yard.to" :name="item.yard.name" /></span></div>
            <div class="caption text--secondary">{{ item.yard.colony || '—' }}<page-link v-if="item.yard.populationId" :to="item.links.colony.to" :name="item.yard.colony || ''" /></div>
          </div>
        </template>
        <template #[`item.capacity`]="{ item }"><span class="text-no-wrap">{{ count(item.yard.capacity) }}</span></template>
        <template #[`item.slipways`]="{ item }">
          <span class="text-no-wrap">{{ count(Math.max(0, item.yard.slipways - item.yard.tasks)) }} of {{ count(item.yard.slipways) }}</span>
        </template>
        <template #[`item.standing`]="{ item }">
          <readiness-start class="py-2" :alternative="item.alternatives[0]" :design-first="designFirst" :date="dateOf(item.alternatives[0].start)" :links="item.links" :reason-text="reasonText" />
        </template>
        <template #[`item.best`]="{ item }">
          <div v-if="item.best" class="py-2">
            <div class="font-weight-medium">{{ labelOf(item.best) }}</div>
            <div class="caption text--secondary">{{ bestNote(item.best) }}</div>
          </div>
          <readiness-start v-else-if="item.undated" class="py-2" :alternative="item.undated" :links="item.links" :reason-text="reasonText" />
          <span v-else class="text--secondary">None</span>
        </template>
        <template #[`item.perYear`]="{ item }">
          <template v-if="item.best && item.best.perYear"><span class="text-no-wrap">{{ yearly(item.best) }}<provenance-mark :result="item.best.perYear" /></span><div v-for="line in heldOf(item.best)" :key="line" class="caption warning--text">{{ line }}</div></template>
          <span v-else class="text--secondary">—</span>
        </template>
        <template #expanded-item="{ headers: columns, item }">
          <td :colspan="columns.length" class="readiness-detail">
            <v-simple-table dense class="alternatives">
              <thead>
                <tr>
                  <th class="alternative-head">Alternative</th>
                  <th class="start-head">Start building</th>
                  <th class="first-head">First ship</th>
                  <th class="text-right yearly-head">Ships a year</th>
                  <th class="text-right work-head">Yard work</th>
                  <th class="text-right">Extra cost</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="alternative in shownOf(item)" :key="alternative.key" :class="{ 'is-best': alternative === item.best }">
                  <td class="py-2">
                    <div class="font-weight-medium">{{ labelOf(alternative) }}<page-link v-if="alternative.key === 'continual' && alternative.steps.length" :to="linkTo.shipyards({ view: 'growth', yard: item.id, capacity: item.need })" :name="`Growth of ${item.yard.name} to ${count(item.need)} t`" /></div>
                    <div v-for="group in groupsOf(alternative.legs)" :key="group.key" class="caption text--secondary">{{ group.text }}</div>
                    <div v-for="note in notesOf(alternative)" :key="note" class="caption warning--text">{{ note }}</div>
                  </td>
                  <td v-if="alternative.state === 'unneeded'" colspan="5" class="text--secondary">{{ unneededText(alternative, item) }}</td>
                  <template v-else>
                    <td class="py-2"><readiness-start :alternative="alternative" :design-first="designFirst" :date="dateOf(alternative.start)" :links="item.links" :reason-text="reasonText" /></td>
                    <td class="text-no-wrap">{{ dateOf(alternative.first) || '—' }}<provenance-mark v-if="alternative.first" :result="alternative.first" /><div v-if="designFirst && dateOf(alternative.first)" class="caption text--secondary">if designed today</div></td>
                    <td class="text-right"><span class="text-no-wrap">{{ alternative.perYear ? yearly(alternative) : '—' }}<provenance-mark v-if="alternative.perYear" :result="alternative.perYear" /></span><template v-if="alternative.perYear"><div class="caption text--secondary">{{ slipwayCount(alternative.slipways) }}</div><div v-for="line in heldOf(alternative)" :key="line" class="caption warning--text">{{ line }}</div></template></td>
                    <td class="text-right text-no-wrap">
                      <template v-if="alternative.steps.length">{{ workTime(alternative) }}<provenance-mark :result="alternative.work.days" /></template>
                      <span v-else class="text--secondary">{{ alternative.state === 'blocked' && alternative.key !== 'standing' ? '—' : 'None' }}</span>
                    </td>
                    <td class="text-right">
                      <template v-if="alternative.steps.length">
                        <div class="text-no-wrap">{{ bp(alternative.work.price) }}<provenance-mark :result="alternative.work.price" /></div>
                        <div v-if="alternative.work.price.value" class="caption text--secondary"><span v-for="(part, index) in drawOf(alternative.work)" :key="part"><span class="text-no-wrap">{{ part }}<template v-if="index < 2">,</template><provenance-mark v-else :result="alternative.work.wealth" /></span>{{ ' ' }}</span></div>
                      </template>
                      <span v-else class="text--secondary">{{ alternative.state === 'blocked' && alternative.key !== 'standing' ? '—' : 'None' }}</span>
                    </td>
                  </template>
                </tr>
              </tbody>
            </v-simple-table>
            <div class="timeline">
              <div class="font-weight-medium">Slipways and yard activity</div>
              <div v-if="item.yard.slipways > item.yard.tasks" class="caption">{{ slipwayCount(item.yard.slipways - item.yard.tasks) }} free now</div>
              <div v-for="line in linesOf(item.yard)" :key="line.key" class="timeline-row">
                <span class="caption">{{ line.text }}</span>
                <span class="timeline-track" aria-hidden="true"><span :class="{ 'is-activity': line.activity }" :style="{ width: `${line.width}%` }" /></span>
                <span class="caption text-no-wrap text-right">{{ line.time }}<provenance-mark :result="line.result" /></span>
              </div>
              <div v-if="!item.yard.tasks && !item.yard.taskType" class="caption text--secondary">No task or activity at the yard.</div>
            </div>
          </td>
        </template>
      </v-data-table>
    </template>
    <div class="panel-body pt-2 caption text--secondary" data-guide-notice>Slipway tasks run on, and new ones can start, while the yard grows or retools. New yard work waits for the activity in progress. Dates assume that the minerals last and the rates hold.</div>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'
import SectionGuide from '../guide/SectionGuide.vue'
import PageLink from '../page/PageLink.vue'
import PageSection from '../page/PageSection.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import countFormat from '../../mixins/count-format'
import persistedView from '../../mixins/persisted-view'
import { gameTime } from '../../utilities/aurora'
import { classPlannerLink } from '../../utilities/class-links'
import { linkTo } from '../../utilities/deep-links'
import { valueOrNull } from '../../utilities/provenance'
import { awaitedOf } from '../../utilities/refits'
import { MAX_EXTRA_SLIPWAYS, classReadiness } from '../../utilities/shipyard-readiness'
import ReadinessStart from './ReadinessStart.vue'

const SECONDS_PER_DAY = 86400
const LABELS = { standing: 'As it stands', steps: 'Fixed capacity steps', continual: 'Continual growth', growth: 'Capacity growth', retool: 'Retool', any: 'Any yard work' }
// Who holds a slipway with no known release: one, several.
const HELD = { paused: ['a paused task', 'paused tasks'], automatic: ['an automatic refit', 'automatic refits'], unknown: ['a task with no known end', 'tasks with no known end'] }
const HEADERS = [
  { text: 'Yard', value: 'yard' },
  { text: 'Capacity (t)', value: 'capacity', align: 'end' },
  { text: 'Free slipways', value: 'slipways', align: 'end' },
  { text: 'As it stands', value: 'standing' },
  { text: 'Earliest start', value: 'best' },
  { text: 'Ships a year', value: 'perYear', align: 'end' },
]

// Keeps a number and its unit on one line.
const joined = (text) => text.replace(/ /g, '\u00A0')
const canStart = (row) => row.best !== null
const isBlocked = (row) => !canStart(row) && row.alternatives.every(({ state }) => state === 'blocked' || state === 'unneeded')

// When each shipyard can lay down a class, as it stands and after each kind of yard work, over the chains of utilities/shipyard-readiness.js.
export default {
  name: 'ClassReadiness',
  components: { PageLink, PageSection, ProvenanceMark, ReadinessStart, SectionGuide },
  mixins: [
    countFormat,
    persistedView({
      slipwayText: { key: 'shipyardsReadinessSlipways', default: '1', valid: (value) => typeof value === 'string' && value.length <= 2 },
      hideBlocked: { key: 'shipyardsReadinessHideBlocked', default: false },
    }),
  ],
  props: {
    // The class picked on the page, null for none: a ShipClassID, or the ID of a hypothetical class of `context`.
    classId: { type: [Number, String], default: null },
    // Why a class that is picked is not in `context`.
    missingText: { type: String, default: '' },
    // The size, cost and crew of the class picked, in words.
    facts: { type: String, default: '' },
    classes: { type: Array, required: true },
    components: { type: Object, required: true },
    // The shipyards, as loadYards reads them.
    yards: { type: Array, required: true },
    // The ships that carry ship-based yards, as loadYardParents reads them.
    parents: { type: Map, required: true },
    // The colonies' component and mineral stock by PopulationID, as loadPlatformSources reads it.
    colonies: { type: Object, required: true },
    researched: { type: Object, default: null },
    // The production modifiers of the colonies by PopulationID.
    modifiers: { type: Object, required: true },
    operations: { type: Object, required: true },
    context: { type: Object, required: true },
    // A yard's tasks and activity as the Yards view writes them: (yard) => [{ key, text, days, time, result, activity }].
    linesFor: { type: Function, required: true },
  },
  data() {
    return { headers: HEADERS, maxSlipways: MAX_EXTRA_SLIPWAYS, expanded: [], opened: { classId: null, done: false }, linkTo }
  },
  computed: {
    ...mapGetters(['StartYear', 'GameTime']),

    shipClass() {
      return this.context.classesById[this.classId] || null
    },
    // What must happen to a hypothetical class first, null for a saved one.
    awaited() {
      return this.shipClass && awaitedOf('build', this.shipClass)
    },
    // Whether the days hold only if the class is designed today. A class with a part that is not designed yet has no day.
    designFirst() {
      return Boolean(this.awaited) && !this.shipClass.undesigned.length
    },
    planner() {
      return classPlannerLink(this.shipClass)
    },
    extraSlipways() {
      const number = Number(this.slipwayText)

      return Number.isInteger(number) && number >= 1 && number <= MAX_EXTRA_SLIPWAYS ? number : null
    },
    chains() {
      const { shipClass } = this

      if (!shipClass) {
        return []
      }

      return classReadiness({ yards: this.yards, parents: this.parents, shipClass, extraSlipways: this.extraSlipways ?? 1, colonies: this.colonies, modifiersOf: this.modifiers, operations: this.operations, components: this.components, researched: this.researched, context: this.context }).map((chain) => ({ ...chain, id: chain.yard.id, undated: chain.best ? null : chain.alternatives.find(({ state }) => state === 'undated') || null, links: this.linksOf(chain.yard) }))
    },
    rows() {
      return this.hideBlocked ? this.chains.filter((row) => !isBlocked(row)) : this.chains
    },
    verdict() {
      const [first] = this.chains

      if (!canStart(first)) {
        return `No yard has a known day to start building ${this.shipClass.name}${this.awaited && !this.designFirst ? ': it must first be designed and researched in the game' : ''}`
      }

      const { best, yard } = first
      const day = `can start on ${this.dateOf(best.start)}`
      const when = best.state === 'now' ? 'can start now' : best.state === 'design' ? 'can start' : day
      const condition = best.state === 'design' ? 'Once the class is designed in the game, ' : this.designFirst ? 'If the class is designed in the game today, ' : ''

      return `${condition}${yard.name} ${when}${best.key === 'standing' ? ' as it stands' : `: ${this.labelOf(best).toLowerCase()}`}${this.waitText(best)}`
    },
    tally() {
      const { chains } = this
      const now = chains.filter((row) => row.best && ['now', 'design'].includes(row.best.state)).length
      const later = chains.filter((row) => row.best && row.best.state === 'dated').length
      const blocked = chains.filter(isBlocked).length
      const undated = chains.length - now - later - blocked

      // The yards that wait for research alone have no day, and are the ones that can take the class.
      if (this.awaited && !this.designFirst) {
        return [`${this.count(undated)} of ${this.count(chains.length)} yards can take the class once it is ${this.awaited.words}, on no known day`, blocked ? `${this.count(blocked)} cannot take the class` : ''].filter(Boolean).join(' · ')
      }

      return [`${this.count(now)} of ${this.count(chains.length)} yards can start ${this.awaited ? `once the class is ${this.awaited.words}` : 'now'}`, later ? `${this.count(later)} later` : '', undated ? `${this.count(undated)} with no known day` : '', blocked ? `${this.count(blocked)} cannot take the class` : ''].filter(Boolean).join(' · ')
    },
  },
  watch: {
    // The field measures the icon and the label that mark a hypothetical class only when it is resized.
    awaited() {
      this.$nextTick(() => this.$refs.picker.onResize())
    },
    // The yard that can start first is opened with its alternatives once for each class picked, when the reads have given it a start.
    rows: {
      immediate: true,
      handler([first]) {
        if (this.opened.classId !== this.classId) {
          this.opened = { classId: this.classId, done: false }
          this.expanded = []
        }

        if (!this.opened.done && first && canStart(first)) {
          this.opened.done = true
          this.expanded = [first]
        }
      },
    },
  },
  methods: {
    linksOf(yard) {
      return {
        yard: { to: linkTo.shipyards({ yard: yard.id }), name: yard.name },
        class: { to: classPlannerLink(this.shipClass), name: this.shipClass.name },
        colony: { to: linkTo.production(yard.populationId), name: yard.colony || '' },
      }
    },
    // The game date of a result in days from now, '' while it has none.
    dateOf(result) {
      const days = valueOrNull(result)

      return days === null ? '' : gameTime(this.StartYear, this.GameTime + days * SECONDS_PER_DAY).format('YYYY-MM-DD')
    },
    // What the start waits for beside its own steps: the activity in progress, a slipway or both.
    waitText({ legs }) {
      const before = legs.filter(({ later }) => !later)
      const activity = before.find(({ kind }) => kind === 'activity')
      const waits = [activity ? this.activityText(activity) : '', before.some(({ kind }) => kind === 'wait') ? 'a slipway frees' : ''].filter(Boolean)

      return waits.length ? `, once ${waits.join(' and ')}` : ''
    },
    activityText({ label, capacity }) {
      return capacity === null ? `the activity in progress (${label.toLowerCase()}) is done` : `the upgrade in progress reaches ${this.tons(capacity)}`
    },
    tons(value) {
      return joined(`${this.count(value)} t`)
    },
    // The name of a fixed capacity step with its tons written as the tables write them.
    withTons(text) {
      return text.replace(/([\d,]+) ton capacity/, (_match, number) => `${this.tons(Number(number.replace(/,/g, '')))} capacity`)
    },
    slipwayCount(count) {
      return `${this.count(count)} ${count === 1 ? 'slipway' : 'slipways'}`
    },
    // The slipways the yearly figure leaves out, a line for each reason.
    heldOf({ held }) {
      return Object.keys(HELD).flatMap((why) => {
        const count = held.filter((reason) => reason === why).length

        return count ? [`${this.count(count)} more ${count === 1 ? 'slipway' : 'slipways'} held by ${HELD[why][count === 1 ? 0 : 1]}`] : []
      })
    },
    // A yard's name up to its last word, which stays on one line with the link's icon.
    leadOf(name) {
      return name.slice(0, name.lastIndexOf(' ') + 1)
    },
    // The upgrade that is raising a yard's capacity: when it passes the class's size, where that is before its end, how far it goes and when it is done.
    upgradeText({ capacity, paused, passes, end }, need) {
      const date = this.dateOf(end)
      const passed = this.dateOf(passes)

      return `the upgrade in progress ${passed ? `passes ${this.tons(need)} on ${passed} and ` : ''}${paused ? `to ${this.tons(capacity)} is paused` : `reaches ${this.tons(capacity)}${date ? ` on ${date}` : ', with no known day'}`}`
    },
    reasonText({ text, kind, need, capacity, upgrade }) {
      return kind === 'capacity' ? `The class (${this.tons(need)}) is larger than the yard's capacity (${this.tons(capacity)})${upgrade ? `; ${this.upgradeText(upgrade, need)}` : ''}` : this.withTons(text)
    },
    unneededText({ key, upgrade }, { need, yard }) {
      const once = this.awaited ? ` once it is ${this.awaited.words}` : ''

      if (key === 'retool') {
        return `Not needed: the yard takes the class without one${once}`
      } else if (!upgrade) {
        return need > yard.capacity ? `Not needed: the yard ${once ? 'takes' : 'already takes'} the class${once}` : 'Not needed: the class fits the capacity'
      } else if (upgrade.paused) {
        return `Depends on the upgrade to ${this.tons(upgrade.capacity)}, which is paused`
      }

      const passed = this.dateOf(upgrade.passes)
      const date = passed || this.dateOf(upgrade.end)

      return `Covered by the upgrade in progress: ${this.tons(passed ? need : upgrade.capacity)}${date ? ` on ${date}` : ', no known day'}`
    },
    labelOf(alternative) {
      if (alternative.key === 'slipways') {
        const added = this.extraSlipways ?? 1

        return `${this.count(added)} extra ${added === 1 ? 'slipway' : 'slipways'}`
      }

      return alternative.key === 'retool' && alternative.steps.length && alternative.steps.every(({ kind }) => kind === 'assign') ? 'Assign the class' : LABELS[alternative.key]
    },
    // The alternatives as rows: the two ways to grow as one while neither is needed, and one row for every kind of work while the same blocker stops them all.
    shownOf({ alternatives: [standing, ...work] }) {
      const [first] = work
      const reasons = (alternative) => alternative.reasons.map(this.reasonText).join()

      if (work.every((alternative) => alternative.state === 'blocked' && reasons(alternative) === reasons(first))) {
        return [standing, { ...first, key: 'any' }]
      }

      return [standing, ...work.filter(({ key, state }) => !(key === 'continual' && state === 'unneeded')).map((alternative) => (alternative.key === 'steps' && alternative.state === 'unneeded' ? { ...alternative, key: 'growth' } : alternative))]
    },
    bp(result) {
      const value = valueOrNull(result)

      return value === null ? '—' : joined(`${this.count(value, 1)} BP`)
    },
    bestNote(best) {
      const when = best.state === 'now' ? 'now' : best.state === 'design' ? 'once designed' : `${this.dateOf(best.start)}, ${joined(`in ${best.approx ? '~' : ''}${this.duration(best.start.value)}`)}${this.designFirst ? ' if designed today' : ''}`

      return best.steps.length ? `${when} · ${this.bp(best.work.price)}` : when
    },
    yearly(alternative) {
      const value = valueOrNull(alternative.perYear)

      return this.count(value, value < 1 ? 3 : value < 10 ? 2 : 1)
    },
    workTime(alternative) {
      const days = valueOrNull(alternative.work.days)

      return days === null ? '—' : days === 0 ? 'At once' : `${alternative.steps.some(({ approx }) => approx) ? '~' : ''}${this.duration(days)}`
    },
    // What an alternative takes in order, equal steps that follow each other on one line. The times of the lines before the start add up to its day; the others are marked as later.
    groupsOf(legs) {
      const groups = []

      legs.forEach((step) => {
        const last = groups[groups.length - 1]

        if (last && last.kind === step.kind && last.label === step.label && last.later === step.later) {
          last.steps.push(step)
        } else {
          groups.push({ kind: step.kind, label: step.label, later: step.later, steps: [step] })
        }
      })

      return groups.map(({ label, later, steps: [first, ...others] }, index) => {
        const all = [first, ...others]
        const sum = (pick) => (all.some((step) => valueOrNull(pick(step)) === null) ? null : all.reduce((total, step) => total + pick(step).value, 0))
        const days = sum((step) => step.time)
        const time = days === null ? 'no known end' : joined(`${first.approx ? '~' : ''}${this.duration(days)}`)
        const words = this.withTons(label)
        const name = { activity: `${words} (in progress)${first.kind === 'activity' && first.capacity !== null ? `, to ${this.tons(first.capacity)}` : ''}`, wait: `Slipway wait (${words})`, continual: `${words}, ${this.tons(first.tons)}` }[first.kind] || words
        const figures = first.kind === 'assign' ? 'free, at once' : first.price ? `${this.bp({ status: 'estimated', value: sum((step) => step.price) })}, ${time}` : time

        return { key: index, text: `${later ? 'Later: ' : ''}${others.length ? `${this.count(all.length)} × ` : ''}${name}: ${figures}` }
      })
    },
    drawOf(work) {
      const minerals = valueOrNull(work.minerals)

      return [`${this.count(work.wealth.value, 1)} wealth`, `${this.count(minerals.Duranium, 1)} Duranium`, `${this.count(minerals.Neutronium, 1)} Neutronium`]
    },
    notesOf({ cuts, limited, work }) {
      const notes = cuts.map(({ task, ships }) => `The retool ends the ${task.className || 'ship'} batch early${ships ? `: ${this.count(ships)} ${ships === 1 ? 'ship' : 'ships'} unbuilt` : ''}`)
      const short = Object.entries(work.short || {}).map(([name, amount]) => `${name} ${this.count(amount, 1)}`)

      if (limited) {
        notes.push('Only until the activity in progress completes')
      }

      if (short.length) {
        notes.push(`Short at the colony: ${short.join(', ')}`)
      }

      return notes
    },
    // The yard's lines with their bars against the longest, equal tasks on one line.
    linesOf(yard) {
      const lines = this.linesFor(yard)
      const longest = Math.max(0, ...lines.map(({ days }) => days || 0))
      const grouped = new Map()

      lines.forEach((line) => {
        const key = `${line.activity}>${line.text}>${line.time}`

        grouped.set(key, { ...line, key, copies: grouped.has(key) ? grouped.get(key).copies + 1 : 1 })
      })

      return [...grouped.values()].map((line) => ({ ...line, text: `${line.copies > 1 ? `${this.count(line.copies)} × ` : ''}${this.withTons(line.text)}`, width: line.days && longest ? Math.max(2, (line.days / longest) * 100) : 0 }))
    },
  },
}
</script>

<style lang="scss">
.class-readiness {
  .slipway-field {
    flex: 0 0 140px;
  }

  .verdict-line {
    font-size: calc(18px * var(--ae-font-scale));
    font-weight: 500;
    line-height: 1.4;
  }

  .readiness-detail {
    padding: 8px 16px 16px !important;
  }

  .alternatives {
    table {
      table-layout: fixed;
    }

    tr td {
      height: auto;
      vertical-align: top;
      padding-top: 8px !important;
      padding-bottom: 8px !important;
    }

    .alternative-head {
      width: 27%;
    }

    .start-head {
      width: 25%;
    }

    .first-head,
    .yearly-head {
      width: 12%;
    }

    .work-head {
      width: 9%;
    }

    .is-best {
      background: var(--ae-row-selected);
    }
  }

  .timeline {
    max-width: 960px;
    margin-top: 16px;
    padding: 0 16px;
  }

  .timeline-row {
    display: grid;
    grid-template-columns: minmax(200px, 2fr) minmax(120px, 3fr) 96px;
    align-items: center;
    gap: 12px;
    padding: 2px 0;
  }

  .timeline-track {
    height: 8px;
    border-radius: 4px;
    background: var(--ae-track-soft);
    overflow: hidden;

    span {
      display: block;
      height: 100%;
      background: var(--ae-primary);
    }

    .is-activity {
      background: var(--ae-muted);
    }
  }
}
</style>
