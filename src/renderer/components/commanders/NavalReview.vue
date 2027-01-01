<template>
  <div data-naval-review>
    <div class="panel-body caption text--secondary" :data-review-commands="review.summary.commands" :data-review-depth="review.summary.depth" data-review-summary>{{ summaryText }}</div>
    <div v-guide-anchor="'commanders.review.views'" class="panel-body d-flex align-center flex-wrap pt-0 review-tools">
      <v-btn-toggle v-model="view" mandatory dense class="mr-3">
        <v-btn v-for="item in views" :key="item.value" :value="item.value" small :data-review-view="item.value">{{ item.text }}</v-btn>
      </v-btn-toggle>
      <v-select v-if="view === 'findings'" v-model="kind" :items="kindItems" label="Finding" placeholder="Every kind" dense outlined hide-details clearable class="review-kind" aria-label="Show one kind of finding" data-review-kind />
    </div>

    <naval-scenario v-if="view === 'scenario'" :review="review" />
    <div v-else-if="view === 'findings'" v-guide-anchor="'commanders.review.findings'" class="panel-body pt-0">
      <v-data-table :headers="findingHeaders" :items="shownFindings" item-key="rowKey" dense :items-per-page="25" :footer-props="{ itemsPerPageOptions: [25, 100, -1] }" no-data-text="No finding: every command and fleet the save settles meets the rules." data-review-findings>
        <template #[`item.label`]="{ item }">
          <span :class="item.kind === 'vacant' || item.kind === 'junior' ? 'warning--text' : ''" :data-review-finding="item.kind">{{ item.label }}</span>
          <v-chip v-if="item.estimated" x-small label class="ml-1" data-review-estimated>estimated</v-chip>
        </template>
        <template #[`item.command`]="{ item }">
          <a v-if="item.commandId !== null" href="#" class="review-link" :data-review-command="item.commandId" @click.prevent="$emit('reveal', item.commandId)">{{ item.command }}</a>
        </template>
        <template #[`item.fleet`]="{ item }">
          <span v-if="item.fleetId !== null" :data-review-fleet="item.fleetId">{{ item.fleet }}<page-link :to="fleetLink(item.fleetId)" :name="item.fleet" class="ml-1" /></span>
        </template>
      </v-data-table>
      <template v-if="review.notEvaluated.length">
        <div class="subtitle-2 pt-3">Not evaluated</div>
        <v-data-table :headers="unsettledHeaders" :items="unsettledRows" item-key="rowKey" dense :items-per-page="15" :footer-props="{ itemsPerPageOptions: [15, 50, -1] }" data-review-unsettled>
          <template #[`item.name`]="{ item }">
            <a v-if="item.subject === 'command'" href="#" class="review-link" :data-review-command="item.id" @click.prevent="$emit('reveal', item.id)">{{ item.name }}</a>
            <span v-else>{{ item.name }}<page-link :to="fleetLink(item.id)" :name="item.name" class="ml-1" /></span>
          </template>
        </v-data-table>
      </template>
    </div>

    <div v-else-if="view === 'fleets'" class="panel-body pt-0">
      <v-data-table :headers="fleetHeaders" :items="fleetRows" item-key="id" dense :items-per-page="15" :footer-props="{ itemsPerPageOptions: [15, 50, -1] }" :search="fleetSearch" :custom-sort="sortNullLast" no-data-text="The race has no fleet under a naval admin command." data-review-fleets>
        <template #top>
          <v-text-field v-model="fleetSearch" label="Search" placeholder="Fleet or command" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable class="review-search mb-2" aria-label="Search the fleet chains" />
        </template>
        <template #[`item.name`]="{ item }">
          <span :data-review-chain="item.id">{{ item.name }}<page-link :to="fleetLink(item.id)" :name="item.name" class="ml-1" /></span>
        </template>
        <template #[`item.command`]="{ item }">
          <a href="#" class="review-link" @click.prevent="$emit('reveal', item.commandId)">{{ item.command }}</a>
        </template>
        <template #[`item.passedLinks`]="{ item }">
          {{ item.passed }}
        </template>
        <template #[`item.stop`]="{ item }">
          <span :class="item.stopTone" :data-review-stop="item.stopKind">{{ item.stop }}</span>
        </template>
      </v-data-table>
    </div>

    <div v-else class="panel-body pt-0">
      <v-simple-table dense data-review-ranks>
        <thead>
          <tr>
            <th>Rank</th>
            <th class="text-right">Commands requiring it</th>
            <th class="text-right">Serving officers</th>
            <th class="text-right">Of them without a command</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="rank in review.summary.byRank" :key="rank.priority" :data-review-rank="rank.priority">
            <td>{{ rank.name }}</td>
            <td class="text-right" :class="rank.posts > rank.officers ? 'warning--text' : ''" data-review-posts>{{ count(rank.posts) }}</td>
            <td class="text-right" data-review-officers>{{ count(rank.officers) }}</td>
            <td class="text-right" data-review-unassigned>{{ count(rank.unassigned) }}</td>
          </tr>
        </tbody>
      </v-simple-table>
      <div v-if="review.summary.unknownRequired" class="caption text--secondary pt-2">{{ count(review.summary.unknownRequired) }} {{ review.summary.unknownRequired === 1 ? 'command has' : 'commands have' }} a required rank the save cannot settle and {{ review.summary.unknownRequired === 1 ? 'is' : 'are' }} in no row.</div>
    </div>
  </div>
</template>

<script>
import PageLink from '../page/PageLink.vue'
import { linkTo, place } from '../../utilities/deep-links'
import { countText } from '../../utilities/math'
import { FINDING_KINDS, REVIEW_BONUSES, reviewSummaryText } from '../../utilities/naval-review'
import { sortNullLast } from '../../utilities/production'
import NavalScenario from './NavalScenario.vue'

const VIEWS = [
  { value: 'findings', text: 'Findings' },
  { value: 'fleets', text: 'Fleet chains' },
  { value: 'ranks', text: 'Ranks' },
  { value: 'scenario', text: 'What if' },
]

const STOPS = {
  vacant: 'vacant',
  junior: 'holder junior to the required rank',
  'out-of-range': 'out of reach',
  'no-location': 'no headquarters',
}

// The panel of the naval command review (utilities/naval-review.js): the findings with the action in the game that fixes each and the rows the save cannot settle, each fleet's chain of commands with where it stops and the bonus factors that reach it, and the commands requiring each rank against the officers of that rank. A command's name emits `reveal` with its id, so the page can open the structure tree at it.
export default {
  name: 'NavalReview',
  components: { NavalScenario, PageLink },
  props: {
    review: {
      type: Object,
      required: true,
    },
    separator: {
      type: String,
      default: '\'',
    },
  },
  data() {
    return {
      views: VIEWS,
      view: 'findings',
      kind: null,
      fleetSearch: '',
      findingHeaders: [
        { text: 'Finding', value: 'label', width: 200 },
        { text: 'Command', value: 'command', width: 180 },
        { text: 'Fleet', value: 'fleet', width: 160 },
        { text: 'Figures', value: 'figures', sortable: false },
        { text: 'Action in the game', value: 'action', sortable: false, width: 280 },
      ],
      unsettledHeaders: [
        { text: 'Kind', value: 'subject', width: 100 },
        { text: 'Name', value: 'name' },
        { text: 'Check', value: 'check', width: 180 },
        { text: 'Missing input', value: 'missing', sortable: false },
      ],
      fleetHeaders: [
        { text: 'Fleet', value: 'name' },
        { text: 'Command', value: 'command' },
        { text: 'System', value: 'system' },
        { text: 'Commands passed', value: 'passedLinks', align: 'end' },
        { text: 'Stops at', value: 'stop', sortable: false },
        { text: 'Factors that reach it', value: 'factors', sortable: false },
      ],
    }
  },
  computed: {
    summaryText() {
      return `${reviewSummaryText(this.review)}.`
    },
    kindItems() {
      return FINDING_KINDS.filter((item) => this.review.summary.counts[item.kind]).map((item) => ({ value: item.kind, text: `${item.label} (${this.count(this.review.summary.counts[item.kind])})` }))
    },
    shownFindings() {
      return this.review.findings.filter((finding) => this.kind === null || finding.kind === this.kind).map((finding, at) => ({ ...finding, rowKey: `${finding.kind}:${finding.commandId}:${finding.fleetId}:${at}` }))
    },
    unsettledRows() {
      return this.review.notEvaluated.map((item, at) => ({ ...item, rowKey: `${item.subject}:${item.id}:${at}` }))
    },
    fleetRows() {
      const { commands } = this.review

      return this.review.fleets.map((fleet) => {
        const chain = fleet.chain
        const total = this.chainLength(fleet.commandId)
        const stopCommand = chain.stop ? commands.get(chain.stop.commandId) : null
        const factors = chain.missing ? 'not evaluated' : REVIEW_BONUSES.filter((bonus) => chain.multipliers[bonus.key] === null || chain.multipliers[bonus.key] !== 1).map((bonus) => `${bonus.label} ${chain.multipliers[bonus.key] === null ? 'unknown' : `×${chain.multipliers[bonus.key].toFixed(3)}`}`).join(', ') || 'none'

        return {
          id: fleet.id,
          name: fleet.name,
          commandId: fleet.commandId,
          command: `${commands.get(fleet.commandId).name}${fleet.viaRoot ? ' (no command: the top command)' : ''}`,
          system: this.review.systemName(fleet.systemId),
          passed: chain.missing ? 'not evaluated' : `${chain.links.length} of ${total}`,
          // The sort key of the passed column: the number of commands passed, not its text; a chain not evaluated (null) sorts after every count in either direction.
          passedLinks: chain.missing ? null : chain.links.length,
          stop: chain.missing ? `not evaluated: the save lacks ${chain.missing}` : stopCommand ? `${stopCommand.name}, ${STOPS[chain.stop.reason]}` : 'reaches the top',
          stopKind: chain.missing ? 'unknown' : chain.stop ? chain.stop.reason : 'none',
          stopTone: chain.missing ? 'text--secondary' : chain.stop ? 'warning--text' : '',
          factors,
        }
      })
    },
  },
  watch: {
    // A kind no finding has any more (a new review) shows every kind again.
    kindItems(items) {
      if (this.kind !== null && !items.some((item) => item.value === this.kind)) {
        this.kind = null
      }
    },
  },
  methods: {
    sortNullLast,
    count(value) {
      return countText(value, 0, this.separator)
    },
    fleetLink(fleetId) {
      return linkTo.routes({ from: place.fleet(fleetId), fleet: fleetId })
    },
    // The commands from a fleet's command to the top.
    chainLength(commandId) {
      let length = 0

      for (let at = commandId, seen = new Set(); at !== null && !seen.has(at); at = this.review.commands.get(at).parentId) {
        seen.add(at)
        length++
      }

      return length
    },
  },
}
</script>

<style lang="scss" scoped>
.review-kind {
  flex: 1 1 220px;
  min-width: 0;
  max-width: 360px;
}

.review-search {
  max-width: 320px;
}

.review-link {
  text-decoration: none;
}
</style>
