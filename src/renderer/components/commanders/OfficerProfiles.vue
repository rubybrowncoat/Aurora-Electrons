<template>
  <v-card is="page-section" section="commanders.profiles" class="panel officer-profiles" data-summary="Compare serving officers by weighted bonuses and see how each bonus contributes to the order." elevation="1" data-officer-profiles>
    <div class="panel-head flex-wrap">
      <span>Officer suitability</span>
      <v-btn-toggle v-model="view" v-guide-anchor="'commanders.profiles.views'" dense mandatory>
        <v-btn value="scores" small>Scores</v-btn>
        <v-btn value="ranks" small>Rank preview</v-btn>
      </v-btn-toggle>
      <span class="body-2">{{ profile.type === 0 ? 'Naval' : 'Ground' }} · {{ count(people.length) }} serving · Preset weights: {{ profile.weights.join('/') }}</span>
    </div>
    <section-guide topic="commanders.profiles" />
    <div v-guide-anchor="'commanders.profiles.weights'" class="panel-body">
      <div class="d-flex align-center flex-wrap profile-controls">
        <v-select v-model="profileId" :items="profiles" item-text="name" item-value="id" label="Profile" dense outlined hide-details class="profile-pick" @change="search = ''" />
        <v-text-field v-for="(term, index) in profile.terms" :key="term.id" v-model.number="weights[index]" :label="termLabel(term)" :aria-label="`${termLabel(term)} weight`" :error="!validWeight(weights[index])" type="number" min="0" max="100" step="1" dense outlined hide-details class="profile-weight" />
        <v-btn small text :disabled="!edited" @click="reset">Reset weights</v-btn>
        <v-spacer />
        <v-text-field v-model="search" label="Find officer" prepend-inner-icon="mdi-magnify" clearable dense outlined hide-details class="profile-search" />
      </div>
      <div class="body-2 mt-2">Missing bonuses count as {{ profile.fallback.toFixed(2) }} in this profile. A high score does not establish eligibility for a post or rank.</div>
      <div v-if="view === 'scores' && ranking.issues.length" class="body-2 mt-2" role="alert"><v-icon small color="warning" class="mr-1">mdi-alert-outline</v-icon>Profile unavailable. {{ ranking.issues.join(' ') }}</div>
    </div>
    <rank-preview v-if="opened" v-show="view === 'ranks'" :key="profile.type" :service="profile.type" :ranking="ranking" :profile="profile" :weights="weights" :search="search" @restore="restore" />
    <v-data-table v-if="view === 'scores' && !ranking.issues.length" v-guide-anchor="'commanders.profiles.order'" :headers="headers" :items="filtered" item-key="person.CommanderID" disable-sort :page.sync="page" :items-per-page="10" :footer-props="{ itemsPerPageOptions: [10, 25, 50] }" dense no-data-text="No matching officers" data-profile-table>
      <template #item="{ item }">
        <tr :data-profile-officer="item.person.CommanderID">
          <td class="text-right">{{ count(item.before) }}</td>
          <td class="text-right font-weight-medium">{{ count(item.position) }}</td>
          <td class="py-1">
            <div class="font-weight-medium">{{ item.person.Name }} <span class="caption text--secondary">#{{ item.person.CommanderID }}</span></div>
            <div class="caption text--secondary">{{ item.person.RankAbbrev || 'Rank unknown' }} · {{ post(item.person) }}</div>
          </td>
          <td v-for="(entry, index) in item.contributions" :key="profile.terms[index].id" class="text-right py-1">
            <div>{{ count(entry.points, 3) }}</div>
            <div class="caption text--secondary">{{ entry.missing ? 'Missing' : count(entry.value, 3) }} × {{ weights[index] }}</div>
          </td>
          <td class="text-right font-weight-medium">{{ count(item.score, 3) }}</td>
          <td class="text-right">{{ count(item.total, 3) }}</td>
        </tr>
      </template>
    </v-data-table>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'
import countFormat from '../../mixins/count-format'
import { POSTS } from '../../utilities/commanders'
import { OFFICER_PROFILES, officerRanking } from '../../utilities/officer-profiles'
import SectionGuide from '../guide/SectionGuide.vue'
import PageSection from '../page/PageSection.vue'
import RankPreview from './RankPreview.vue'

export default {
  components: { PageSection, RankPreview, SectionGuide },
  mixins: [countFormat],
  props: {
    officers: { type: Object, required: true },
    bonusTypes: { type: Array, required: true },
  },
  data: () => ({ profiles: OFFICER_PROFILES, profileId: 'naval', edits: Object.fromEntries(OFFICER_PROFILES.map(({ id, weights }) => [id, [...weights]])), search: '', page: 1, view: 'scores', opened: false }),
  computed: {
    ...mapGetters(['GameID', 'RaceID']),
    profile() {
      return this.profiles.find((item) => item.id === this.profileId)
    },
    weights() {
      return this.edits[this.profileId]
    },
    people() {
      return this.officers[this.profile.type]
    },
    edited() {
      return this.weights.some((weight, i) => weight !== this.profile.weights[i])
    },
    ranking() {
      return officerRanking(this.people, this.bonusTypes, this.profile, this.weights, { GameID: this.GameID, RaceID: this.RaceID })
    },
    headers() {
      const numeric = (text, value, width = 112) => ({ text, value, align: 'end', width })

      return [numeric('Preset', 'before', 72), numeric('Order', 'position', 72), { text: 'Officer', value: 'person' }, ...this.profile.terms.map((term) => numeric(this.termLabel(term), String(term.id))), numeric('Score', 'score', 80), numeric('All bonuses', 'total', 90)]
    },
    filtered() {
      const query = this.search?.trim().toLowerCase()

      return query ? this.ranking.rows.filter(({ person }) => person.Name.toLowerCase().includes(query) || String(person.CommanderID) === query) : this.ranking.rows
    },
  },
  watch: {
    '$route.query.find': {
      immediate: true,
      handler(key, previous) {
        if (key === 'commanders.profiles') {
          this.view = 'ranks'
          this.opened = true
        } else if (previous === 'commanders.profiles') {
          this.view = 'scores'
        }
      },
    },
    view(value) {
      if (value === 'ranks') this.opened = true
      else if (this.$route.path === '/commanders' && this.$route.query.find === 'commanders.profiles') this.$router.push('/commanders')
    },
    filtered() {
      this.page = 1
    },
  },
  methods: {
    restore(plan) {
      this.profileId = plan.profileId
      this.edits[plan.profileId] = [...plan.weights]
      this.search = ''
    },
    reset() {
      this.edits[this.profileId] = [...this.profile.weights]
    },
    termLabel(term) {
      return term.name.replace(/^Ground Combat /, '')
    },
    validWeight(value) {
      return Number.isInteger(value) && value >= 0 && value <= 100
    },
    post(person) {
      return [POSTS[person.CommandType] || `Post ${person.CommandType}`, person.AssignmentName].filter(Boolean).join(' · ')
    },
  },
}
</script>

<style scoped>
.profile-controls {
  gap: 8px;
}
.profile-pick {
  flex: 1 1 205px;
  max-width: 225px;
}
.profile-weight {
  flex: 1 1 112px;
  max-width: 143px;
}
.profile-search {
  flex: 1 1 180px;
  max-width: 270px;
}
.officer-profiles td {
  font-variant-numeric: tabular-nums;
}
</style>
