<template>
  <v-card v-if="refusal" class="unsupported-save" outlined data-unsupported-save>
    <v-card-title class="unsupported-save__title"><v-icon left color="error">mdi-file-alert-outline</v-icon>Unsupported save</v-card-title>
    <v-card-text class="unsupported-save__body">
      <p class="body-1" :data-unsupported-reason="line.reason">{{ refusal.notice }}</p>
      <p>Aurora Electrons <span data-unsupported-version>{{ version }}</span> reads Aurora <span data-unsupported-line>{{ readSaves }}</span> saves only: a save of any other Aurora line is not read, and no figure on any page is for it. Open an Aurora {{ readSaves }} <ui-prose text="save from the [[ui:Empires]] page." /> A save of Aurora 2.7 is read by the Aurora Electrons 2.7.x line, whose latest release is <external-link :href="releaseUrl" data-unsupported-release>{{ releaseVersion }}</external-link><span v-if="noFile" data-unsupported-no-file> (without a file for this system)</span>; a save from before Aurora 2.7 is read by Aurora Electrons 0.11.0.</p>
      <template v-if="line.missing.length">
        <p class="mb-1">Columns Aurora 3.0 added, absent from the save:</p>
        <ul class="unsupported-save__list">
          <li v-for="words in missingWords" :key="words" data-unsupported-column>{{ words }}</li>
        </ul>
      </template>
    </v-card-text>
    <v-card-actions>
      <v-btn small outlined :loading="checking" data-unsupported-retry @click="retry">Check again</v-btn>
    </v-card-actions>
  </v-card>
</template>

<script>
import { mapActions, mapGetters, mapState } from 'vuex'

import ExternalLink from '../ExternalLink.vue'
import UiProse from '../help/UiProse.vue'
import { releaseUrl, versionOf } from '../../utilities/app-updates'
import { READ_SAVES, REFUSALS } from '../../utilities/capabilities'
import { fieldWords } from '../../utilities/provenance'
import { version } from '../../../../package.json'

// What the app shows in place of a page, or of the empire list, when the save now open is not of the Aurora line the app reads (store/capabilities.js `line`, utilities/capabilities.js `lineResult`): one notice saying so, the columns of the line the save lacks, the releases of the older lines that read such saves, and a button to check the save again. It is no section panel: it stands where the page would, and the Save panel of the Empires page is left under it for opening another save.
export default {
  name: 'UnsupportedSave',
  components: { ExternalLink, UiProse },
  data () {
    return {
      version,
      readSaves: READ_SAVES,
    }
  },
  computed: {
    ...mapState('appUpdates', ['system']),
    // The newest known release that reads Aurora 2.7 saves (utilities/app-updates.js `olderLineRelease`).
    ...mapGetters('appUpdates', ['older']),
    releaseVersion () {
      return versionOf(this.older)
    },
    releaseUrl () {
      return releaseUrl(this.older.tag)
    },
    noFile () {
      return this.system !== null && !this.older.files.includes(this.system)
    },
    ...mapGetters('capabilities', [
      'line',
      'status',
    ]),
    checking () {
      return this.status === 'checking'
    },
    missingWords () {
      return this.line.missing.map(fieldWords)
    },
    refusal () {
      return this.line ? REFUSALS[this.line.reason] : undefined
    },
  },
  methods: {
    ...mapActions('capabilities', {
      retry: 'retry',
    }),
  },
}
</script>

<style lang="scss" scoped>
.unsupported-save {
  margin-bottom: 16px;
}

.unsupported-save__list {
  margin: 0 0 8px;
  padding-inline-start: 20px;
  font-size: calc(13px * var(--ae-font-scale));
  line-height: 1.6;
}
</style>
