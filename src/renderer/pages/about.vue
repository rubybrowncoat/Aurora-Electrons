<template>
  <div>
    <v-container fluid class="about-page">
      <v-row class="my-0">
        <v-col cols="12" md="6" class="d-flex flex-column py-0">
          <v-card is="page-section" section="about.app" class="panel flex-grow-1" data-summary="Review the app's purpose, version, supported Aurora saves and author." elevation="1">
            <div class="panel-head">
              <span class="d-flex align-center flex-wrap">
                <span>Aurora Electrons</span>
                <v-chip small class="ml-3">v{{ version }}</v-chip>
                <v-chip v-if="writesSave" small outlined color="warning" class="ml-2" data-positions-write>Writes Save positions to the save</v-chip>
                <v-chip small outlined class="ml-2" data-aurora-line>For Aurora {{ auroraLine }} saves</v-chip>
              </span>
              <external-link v-if="newer" :href="releaseUrl(newer.tag)" class="caption" data-newer-release>Version {{ versionOf(newer) }} is out</external-link><span v-else class="caption text--secondary">Looking Inwards</span>
            </div>
            <div class="panel-body body-2">A desktop companion app for the 4X game Aurora (C#). It opens the game's SQLite save, watches it for changes, and shows its information in new ways, with useful dashboards: plans, forecasts and summaries drawn from the save. It covers production, warnings, minerals, colonies, logistics, finances, empire history, intelligence, the galaxy map and the tech tree.</div>
            <v-list dense>
              <v-list-item>
                <v-list-item-icon><v-icon>mdi-account-outline</v-icon></v-list-item-icon>
                <v-list-item-content>
                  <v-list-item-title>Author</v-list-item-title>
                  <v-list-item-subtitle>Matsor Browncoat (GitHub <external-link :href="authorUrl">rubybrowncoat</external-link>)</v-list-item-subtitle>
                </v-list-item-content>
              </v-list-item>
              <v-list-item>
                <v-list-item-icon><v-icon>mdi-scale-balance</v-icon></v-list-item-icon>
                <v-list-item-content>
                  <v-list-item-title>License</v-list-item-title>
                  <v-list-item-subtitle>MIT. Copyright (c) 2020 rubybrowncoat</v-list-item-subtitle>
                </v-list-item-content>
              </v-list-item>
              <v-list-item>
                <v-list-item-icon><v-icon>mdi-rocket-launch-outline</v-icon></v-list-item-icon>
                <v-list-item-content>
                  <v-list-item-title>Aurora C#</v-list-item-title>
                  <v-list-item-subtitle class="text-wrap">The game is Steve Walmsley's (<external-link :href="auroraForumUrl">Aurora forum</external-link>). This app is an unofficial companion.</v-list-item-subtitle>
                </v-list-item-content>
              </v-list-item>
            </v-list>
          </v-card>
        </v-col>

        <v-col cols="12" md="6" class="d-flex flex-column py-0">
          <v-card is="page-section" section="about.links" class="panel flex-grow-1" data-summary="Open links to report bugs, follow updates and discuss the app." elevation="1">
            <div class="panel-head"><span>Links</span></div>
            <section-guide topic="about.links" />
            <v-list dense>
              <v-list-item>
                <v-list-item-icon><v-icon>mdi-github</v-icon></v-list-item-icon>
                <v-list-item-content>
                  <v-list-item-title>Repository</v-list-item-title>
                  <v-list-item-subtitle><external-link :href="repoUrl" class="repo-link" /></v-list-item-subtitle>
                </v-list-item-content>
              </v-list-item>
              <v-list-item>
                <v-list-item-icon><v-icon>mdi-bug-outline</v-icon></v-list-item-icon>
                <v-list-item-content>
                  <v-list-item-title>Issues</v-list-item-title>
                  <v-list-item-subtitle><external-link :href="issuesUrl" class="issues-link" /></v-list-item-subtitle>
                </v-list-item-content>
              </v-list-item>
              <v-list-item>
                <v-list-item-icon><v-icon>mdi-comment-multiple-outline</v-icon></v-list-item-icon>
                <v-list-item-content>
                  <v-list-item-title>Discussions</v-list-item-title>
                  <v-list-item-subtitle><external-link :href="discussionsUrl" class="discussions-link" /></v-list-item-subtitle>
                </v-list-item-content>
              </v-list-item>
              <v-list-item>
                <v-list-item-icon><v-icon>mdi-forum-outline</v-icon></v-list-item-icon>
                <v-list-item-content>
                  <v-list-item-title>Aurora 4x forums and r/aurora</v-list-item-title>
                  <v-list-item-subtitle class="text-wrap">
                    <template v-if="forumsNoteUrl"><external-link :href="forumsNoteUrl" class="forum-link">Why Aurora Electrons isn't on the Aurora 4x forums</external-link><div class="forum-reddit">The same page explains why Aurora Electrons is not allowed on r/aurora.</div></template>
                    <span v-else class="forum-soon">Coming soon</span>
                  </v-list-item-subtitle>
                </v-list-item-content>
              </v-list-item>
            </v-list>
          </v-card>
        </v-col>

        <v-col cols="12" md="6" class="d-flex flex-column py-0">
          <v-card is="page-section" section="about.data" class="panel flex-grow-1" data-summary="Locate the current save, [[ui:Settings]] and [[ui:Empire History]] files." elevation="1">
            <div class="panel-head">
              <span>Data</span>
              <v-btn v-if="dataFolder" small outlined @click="openDataFolder"><v-icon small left>mdi-folder-open-outline</v-icon>Open folder</v-btn>
            </div>
            <section-guide topic="about.data" />
            <div class="panel-body body-2">
              <div class="font-weight-medium">Save shown</div>
              <div class="path" :class="{ 'path--missing': !savePath }" data-save-path>{{ savePath || 'No save yet' }}</div>
              <div class="font-weight-medium mt-3">Settings</div>
              <div class="path" :class="{ 'path--missing': !settingsPath }">{{ settingsPath || 'Not available in this mode' }}</div>
              <div class="font-weight-medium mt-3">Empire History</div>
              <div class="path" :class="{ 'path--missing': !historyPath }">{{ historyPath || 'Not available in this mode' }}</div>
              <div class="caption text--secondary mt-1">One file per campaign branch, named <code>campaign-&lt;id&gt;-&lt;branch&gt;.json</code>, and <code>campaigns.json</code> for the registry that tells which campaign a save belongs to.</div>
              <template v-if="historyFile">
                <div class="caption text--secondary mt-1">The registry file:</div>
                <div class="path">{{ historyFile }}</div>
              </template>
            </div>
          </v-card>
        </v-col>

        <v-col cols="12" md="6" class="d-flex flex-column py-0">
          <v-card is="page-section" section="about.built-with" class="panel flex-grow-1" data-summary="Review the libraries and tools used to build the app." elevation="1">
            <div class="panel-head"><span>Built with</span></div>
            <div class="panel-body">
              <external-link v-for="item in stack" :key="item.name" :href="item.href" class="stack-link mr-2 mb-2">
                <v-chip small label outlined link>{{ item.name }}</v-chip>
              </external-link>
            </div>
          </v-card>
        </v-col>

        <v-col cols="12" class="py-0">
          <v-card is="page-section" section="about.credits" class="panel" data-summary="Review the fonts, icons and community themes used by the app, with their authors and licenses." elevation="1" data-credits>
            <div class="panel-head"><span><v-btn icon x-small class="mr-1" :aria-label="creditsOpen ? 'Hide the credits' : 'Show the credits'" :aria-expanded="String(creditsOpen)" aria-controls="about-credits" data-about-toggle="credits" @click="creditsOpen = !creditsOpen"><v-icon small>{{ creditsOpen ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon></v-btn>Credits</span></div>
            <section-guide topic="about.credits" />
            <div v-show="creditsOpen" id="about-credits">
              <v-simple-table class="credits-table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Author</th>
                    <th>Source</th>
                    <th>License</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="credit in credits" :key="credit.id" :data-credit="credit.id">
                    <td>
                      <div class="font-weight-medium">{{ credit.name }}</div>
                      <div class="caption text--secondary">{{ credit.covers }}</div>
                    </td>
                    <td>{{ credit.author }}</td>
                    <td class="text-no-wrap"><external-link :href="credit.source.href">{{ credit.source.label }}</external-link></td>
                    <td><external-link v-if="credit.license.href" :href="credit.license.href">{{ credit.license.label }}</external-link><span v-else>{{ credit.license.label }}</span></td>
                    <td>
                      <details>
                        <summary>Details and notices</summary>
                        <div class="caption text--secondary">{{ credit.kind }}</div>
                        <div class="caption"><span class="font-weight-medium">{{ credit.reuse.kind }}.</span> {{ credit.reuse.detail }}</div>
                        <div class="caption">{{ credit.modifications }}</div>
                        <button v-for="item in credit.notices" :key="item.title" type="button" class="credit-notice" :data-notice="item.title" @click="openNotice(credit, item)">{{ item.title }}</button>
                        <div v-if="credit.compatibility" class="caption text-wrap mt-2" data-credit-compatibility><span class="font-weight-medium">{{ credit.compatibility.title }}: {{ credit.compatibility.status }}.</span> {{ credit.compatibility.text }}</div>
                      </details>
                    </td>
                  </tr>
                </tbody>
              </v-simple-table>
            </div>
          </v-card>
        </v-col>

        <v-col cols="12" class="py-0">
          <v-card is="page-section" section="about.contribute" class="panel" data-summary="Follow the steps for contributing pull requests and issues." elevation="1">
            <div class="panel-head"><span><v-btn icon x-small class="mr-1" :aria-label="contributeOpen ? 'Hide the steps' : 'Show the steps'" :aria-expanded="String(contributeOpen)" aria-controls="about-contribute" data-about-toggle="contribute" @click="contributeOpen = !contributeOpen"><v-icon small>{{ contributeOpen ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon></v-btn>Contribute</span></div>
            <div v-show="contributeOpen" id="about-contribute">
              <div class="panel-body body-2 pb-0">Pull requests and issues are welcome. The short version:</div>
              <v-list dense>
                <v-list-item v-for="(step, number) in steps" :key="number">
                  <v-list-item-avatar size="24" color="primary" class="steps__number">{{ number + 1 }}</v-list-item-avatar>
                  <v-list-item-content>
                    <v-list-item-title class="steps__text">
                      <template v-for="(part, position) in step">
                        <code v-if="part.code" :key="position">{{ part.code }}</code>
                        <template v-else>{{ part }}</template>
                      </template>
                    </v-list-item-title>
                  </v-list-item-content>
                </v-list-item>
              </v-list>
            </div>
          </v-card>
        </v-col>
      </v-row>

      <v-dialog v-model="noticeOpen" max-width="760" scrollable>
        <v-card v-if="notice" data-notice-dialog>
          <v-card-title class="subtitle-1">{{ notice.asset }}: {{ notice.title }}</v-card-title>
          <v-card-text>
            <pre class="notice-text">{{ notice.text }}</pre>
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn text @click="noticeOpen = false">Close</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </v-container>
  </div>
</template>

<script>
import { shell } from 'electron'
import { mapActions, mapGetters } from 'vuex'

import ExternalLink from '../components/ExternalLink.vue'
import SectionGuide from '../components/guide/SectionGuide.vue'
import PageSection from '../components/page/PageSection.vue'
import guideTopics from '../mixins/guide-topics'
import { REPO_URL, releaseUrl, versionOf } from '../utilities/app-updates'
import { READ_SAVES } from '../utilities/capabilities'
import { CREDITS } from '../utilities/credits'
import { FEATURES } from '../utilities/features'
import { ABOUT_TOPICS } from '../utilities/guide/about'
import { registryStore } from '../utilities/history'
import { FORUMS_NOTE_URL } from '../utilities/navigation'
import { version } from '../../../package.json'

// The folder part of a file path, with either kind of separator; empty for a path without a folder (web mode's localStorage keys).
const folderOf = (path) => {
  const end = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))

  return end > 0 ? path.slice(0, end) : ''
}

export default {
  name: 'AboutPage',
  components: {
    ExternalLink,
    PageSection,
    SectionGuide,
  },
  mixins: [guideTopics],
  data() {
    return {
      guideTopics: ABOUT_TOPICS,
      version,
      // The build writes Save positions to the save (`bun run build:db-write`, utilities/features.js): marked beside the version.
      writesSave: !FEATURES.positionsAsSqlFile,
      auroraLine: READ_SAVES,
      forumsNoteUrl: FORUMS_NOTE_URL,
      repoUrl: REPO_URL,
      issuesUrl: `${REPO_URL}/issues`,
      discussionsUrl: `${REPO_URL}/discussions`,
      authorUrl: 'https://github.com/rubybrowncoat',
      auroraForumUrl: 'https://aurora4x.com/',

      stack: [
        { name: 'Electron 44', href: 'https://www.electronjs.org/' },
        { name: 'Vite 7', href: 'https://vite.dev/' },
        { name: 'Vue 2', href: 'https://v2.vuejs.org/' },
        { name: 'Vuetify 2', href: 'https://v2.vuetifyjs.com/' },
        { name: 'Vuex 3', href: 'https://v3.vuex.vuejs.org/' },
        { name: 'Sequelize 6', href: 'https://sequelize.org/' },
        { name: 'SQLite', href: 'https://www.sqlite.org/' },
        { name: 'Chart.js 4', href: 'https://www.chartjs.org/' },
        { name: 'Cytoscape.js 3', href: 'https://js.cytoscape.org/' },
        { name: 'PixiJS 6', href: 'https://pixijs.com/' },
      ],

      credits: CREDITS,
      // The notice the dialog shows: { asset, title, text }.
      notice: null,
      noticeOpen: false,

      // The Credits and Contribute panels start folded: their bodies are long, and each heading says what the panel holds. One unfolded by hand stays open for the session (store/sections.js).
      creditsOpen: this.$store.getters['sections/startHand']('about.credits') === false,
      contributeOpen: this.$store.getters['sections/startHand']('about.contribute') === false,

      // Each step is a list of text and `{ code }` parts.
      steps: [
        ['Fork the repository on GitHub and clone the fork.'],
        ['Install with ', { code: 'bun install' }, ' (bun only, other package managers are rejected).'],
        ['Put a save at ', { code: './AuroraDB.db' }, ', or unzip the sample with ', { code: 'unzip fixtures/AuroraDB.zip' }, '.'],
        ['Run ', { code: 'bun run dev' }, ' for the app, or ', { code: 'bun run web' }, ' for the renderer in a browser.'],
        ['With ', { code: 'bun run web' }, ' running, check every page with ', { code: 'bun run web:smoke' }, '.'],
        ['Lint only the files the change touches. The repo-wide baseline is not clean.'],
        ['Commit as ', { code: '<gitmoji> Summary description' }, ', capitalized, with no trailing period.'],
        ['Open a pull request.'],
      ],
    }
  },
  computed: {
    ...mapGetters([
      'config',
      'GameID',
      'savePath',
    ]),
    ...mapGetters('appUpdates', ['newer']),

    // What the Data guide's copy depends on: whether Save positions writes to the save (utilities/features.js).
    guideState() {
      return { positionsAsSqlFile: FEATURES.positionsAsSqlFile }
    },

    settingsPath() {
      return (this.config && this.config.path) || ''
    },
    // The app's data folder, which holds the settings file and the history folder.
    dataFolder() {
      return this.settingsPath ? folderOf(this.settingsPath) : ''
    },
    // The campaign registry's file, which sits in the history folder.
    historyFile() {
      return registryStore().path || ''
    },
    // The folder the history files live in: the registry file locates it, else it sits beside the settings.
    // The fold each of Credits and Contribute opens with (store/sections.js `startHand`).
    creditsHand () { return this.$store.getters['sections/startHand']('about.credits') },
    contributeHand () { return this.$store.getters['sections/startHand']('about.contribute') },
    historyPath() {
      if (this.historyFile) {
        return folderOf(this.historyFile)
      }

      return this.dataFolder ? `${this.dataFolder}/history` : ''
    },
  },
  watch: {
    // A fold by hand is stored for the session; a change of the stored fold (the Sections drawer, a reset) reaches the open panel.
    creditsOpen (open) { if (open !== (this.creditsHand === false)) this.$store.dispatch('sections/fold', { key: 'about.credits', folded: !open }) },
    contributeOpen (open) { if (open !== (this.contributeHand === false)) this.$store.dispatch('sections/fold', { key: 'about.contribute', folded: !open }) },
    creditsHand (hand) { this.creditsOpen = hand === false },
    contributeHand (hand) { this.contributeOpen = hand === false },
  },
  methods: {
    ...mapActions('snackbar', ['activateSnackbar']),
    releaseUrl,
    versionOf,

    openNotice(credit, item) {
      this.notice = { asset: credit.name, title: item.title, text: item.text }
      this.noticeOpen = true
    },

    // The system's file manager opens the folder; it answers with an error message, empty when it opened.
    async openDataFolder() {
      const error = await shell.openPath(this.dataFolder)

      if (error) {
        this.activateSnackbar({ text: `Couldn't open ${this.dataFolder}: ${error}`, color: 'error' })
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.path {
  font-family: var(--ae-mono);
  font-size: calc(12px * var(--ae-font-scale));
  word-break: break-all;
  color: var(--ae-muted);
}

.path--missing {
  font-family: inherit;
  font-style: italic;
}

.stack-link {
  display: inline-block;

  &:hover {
    text-decoration: none;
  }

  .v-chip:hover {
    border-color: var(--ae-primary);
    color: var(--ae-primary);
  }
}

// A list's icons and step numbers line up with the panel's title and text, which sit 24px in (styles/page-chrome.scss).
.panel .v-list-item {
  padding: 0 24px;
}

.steps__text {
  white-space: normal;
}

.steps__number {
  justify-content: center;
  color: var(--ae-on-fill);
  font-size: calc(12px * var(--ae-font-scale));
}

// Every cell starts at the same line and keeps the same space below it; the selector matches Vuetify's own cell rule, which sets the padding, so it wins.
.credits-table.v-data-table > .v-data-table__wrapper > table > tbody > tr > td {
  padding-top: 10px;
  padding-bottom: 10px;
  vertical-align: top;
}

// A notice opens in a dialog; it reads as a link, like the source and license beside it.
.credit-notice {
  display: block;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ae-primary);
  text-decoration-line: var(--ae-link-line, none);
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 2px solid var(--ae-primary);
    outline-offset: 2px;
  }
}

.notice-text {
  font-family: var(--ae-mono);
  font-size: calc(12px * var(--ae-font-scale));
  white-space: pre-wrap;
  color: var(--ae-ink);
}

code {
  padding: 1px 6px;
  border: 1px solid var(--ae-border);
  border-radius: 4px;
  box-shadow: none;
  background: var(--ae-chrome);
  color: var(--ae-ink);
  font-family: var(--ae-mono);
  font-size: calc(12px * var(--ae-font-scale));
}
</style>
