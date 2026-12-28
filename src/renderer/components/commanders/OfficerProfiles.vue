<template>
  <v-card is="page-section" section="commanders.profiles" class="panel officer-profiles" data-summary="Compare serving officers by weighted bonuses and see how each bonus contributes to the order." elevation="1" data-officer-profiles>
    <div class="panel-head flex-wrap">
      <span>Officer suitability</span>
      <span class="body-2">Preset: {{ profile.name }} · {{ count(people.length) }} serving</span>
    </div>
    <section-guide topic="commanders.profiles" />
    <div v-guide-anchor="'commanders.profiles.weights'" class="panel-body">
      <div class="d-flex align-center flex-wrap profile-controls">
        <v-text-field v-for="(term, index) in profile.terms" :key="term.id" v-model.number="weights[index]" :label="term.name" :aria-label="`${term.name} weight`" type="number" min="0" max="100" step="1" dense outlined hide-details class="profile-weight" />
        <v-btn small text :disabled="!edited" @click="reset">Reset weights</v-btn>
        <v-spacer />
        <v-text-field v-model="search" label="Find officer" prepend-inner-icon="mdi-magnify" clearable dense outlined hide-details class="profile-search" />
      </div>
      <div class="body-2 mt-2">Missing bonuses count as {{ profile.fallback.toFixed(2) }} in this profile. A high score does not establish eligibility for a post or rank.</div>
      <div v-if="ranking.issues.length" class="body-2 mt-2" role="alert"><v-icon small color="warning" class="mr-1">mdi-alert-outline</v-icon>Profile unavailable. {{ ranking.issues.join(' ') }}</div>
    </div>
    <v-data-table v-if="!ranking.issues.length" v-guide-anchor="'commanders.profiles.order'" :headers="headers" :items="filtered" item-key="person.CommanderID" disable-sort :page.sync="page" :items-per-page="10" :footer-props="{ itemsPerPageOptions: [10, 25, 50] }" dense no-data-text="No matching officers" data-profile-table>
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

export default {
  components: { PageSection, SectionGuide },
  mixins: [countFormat],
  props: {
    officers: { type: Object, required: true },
    bonusTypes: { type: Array, required: true },
  },
  data: () => ({ weights: [...OFFICER_PROFILES[0].weights], search: '', page: 1 }),
  computed: {
    ...mapGetters(['GameID', 'RaceID']),
    profile() {
      return OFFICER_PROFILES[0]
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

      return [numeric('Preset', 'before', 72), numeric('Order', 'position', 72), { text: 'Officer', value: 'person' }, ...this.profile.terms.map((term) => numeric(term.name, String(term.id))), numeric('Score', 'score', 80), numeric('All bonuses', 'total', 90)]
    },
    filtered() {
      const query = this.search?.trim().toLowerCase()

      return query ? this.ranking.rows.filter(({ person }) => person.Name.toLowerCase().includes(query) || String(person.CommanderID) === query) : this.ranking.rows
    },
  },
  watch: {
    filtered() {
      this.page = 1
    },
  },
  methods: {
    reset() {
      this.weights = [...this.profile.weights]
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
.profile-weight {
  flex: 1 1 110px;
  max-width: 165px;
}
.profile-search {
  flex: 1 1 180px;
  max-width: 270px;
}
.officer-profiles td {
  font-variant-numeric: tabular-nums;
}
</style>
