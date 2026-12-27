<template>
  <div class="installation-audit body-2" data-installation-audit>
    <div class="line">
      <h3>Installation audit</h3>
      <span v-if="report">Scan started {{ when(report.date) }}</span>
      <v-spacer />
      <v-btn v-if="workspace" small outlined :disabled="!!progress" data-audit-refresh @click="refresh">Refresh audit</v-btn>
      <v-btn small text :disabled="recovering" @click="$emit('close')">Close audit</v-btn>
    </div>
    <div v-if="!workspace">Connect an Aurora folder to inspect the installed files.</div>
    <template v-else>
      <div class="name">{{ workspace.path }}</div>
      <div v-if="progress || notice" role="status" class="mt-2">{{ progress || notice }}</div>
      <div v-if="error" role="alert" class="mt-2">{{ error }} Check access, free space and support for hard links. Refresh before retrying.</div>
      <div v-if="failedCapture" role="alert">
        <div v-for="field in outcomes" :key="field">{{ field }} ({{ failedCapture[field].length }}): {{ failedCapture[field].join(', ') || 'None' }}</div>
        <div v-if="failedCapture.recovery" class="name">Recovery location: {{ path(failedCapture.recovery) }}</div>
      </div>
      <div v-if="stale" role="alert" class="mt-2">The save or installation changed. Refresh the audit before continuing.</div>
      <template v-if="report">
        <div v-if="report.errors.length || unavailable.length" role="alert" class="mt-2">
          <strong>Incomplete scan.</strong> Check the affected files and refresh the audit to retry.
          <div v-if="unavailable.length">Unavailable saves: {{ unavailable.join(', ') }}</div>
          <div v-for="(failure, i) in report.errors" :key="i">{{ failure.area }}: {{ failure.message }}</div>
        </div>
        <div class="line mt-3">
          <h4>Picture archive · {{ report.archive.status }}</h4>
          <span>{{ metadata(report.archive) }}</span>
          <v-btn v-if="canRecover" small outlined :disabled="!workspace.writable || recovering" data-audit-recover @click="confirm = true">Capture current pictures</v-btn>
          <v-btn v-else-if="report.archive.status === 'valid'" small text @click="inspect({ tool: 'images', filter: 'all' })">Open images for restore</v-btn>
        </div>
        <div class="name">{{ archivePath }}</div>
        <div v-if="report.archive.status === 'absent'">No snapshot. Picture changes require a baseline first. The current files may already contain replacements. Configuration and toolbar backups are independent.</div>
        <div v-else-if="report.archive.status !== 'valid'">Protected picture changes are blocked. Configuration and toolbar backups are independent.</div>
        <div v-else-if="!report.archive.complete">The archive lacks complete folder records. It covers only the files listed.</div>
        <div v-if="canRecover && !workspace.writable">Enable changes for this folder before capturing a baseline.</div>
        <div class="coverage mt-2">
          <div v-for="group in pictures" :key="group.area" class="folder">
            <div><strong>{{ group.area }}</strong> · {{ group.counts.installed }} installed</div>
            <div>Snapshot: {{ report.archive.coverage[group.area] ?? 'Unknown' }} · Backup: {{ group.backup.status }}<span v-if="group.backup.status === 'valid'"> ({{ group.backup.coverage[group.area] }})</span><div>{{ metadata(group.backup) }}</div></div>
            <div>Missing: {{ group.counts.missing }} · Repaired: {{ group.counts.repaired }} · Placeholders: {{ group.counts.placeholder }} · Duplicate files: {{ group.counts.duplicate }}</div>
            <div v-if="report.archive.status === 'valid'">{{ group.counts.modified }} changed · {{ group.counts.removed }} removed<span v-if="report.archive.complete"> · {{ group.counts.added }} added</span></div>
            <div v-else>Changes unknown</div>
            <div v-if="group.counts.unavailable">{{ group.counts.unavailable }} unavailable</div>
            <v-btn small text @click="inspect({ tool: 'images', area: group.area, filter: group.counts.missing ? 'missing' : 'all' })">Review {{ group.area }}</v-btn>
          </div>
        </div>
        <div class="mt-1">Folder backups show total size and the latest file date. Restore one folder from its backup or all five from the archive. New files in use may remain.</div>
        <details>
          <summary>Save coverage · {{ scanned.length }} scanned · {{ unavailable.length }} unavailable</summary>
          <div v-for="group in pictures" :key="group.area" class="mt-1">
            <strong>{{ group.area }}</strong> · {{ group.usage.scanned.join(', ') || 'No saves scanned' }}
            <span v-if="group.usage.unavailable.length"> · Unavailable: {{ group.usage.unavailable.join(', ') }}</span>
            <div>{{ group.counts.used }} names in use · {{ completeUsage(group.usage) ? `${group.counts.unreferenced} unreferenced` : 'Unreferenced count unknown' }}</div>
          </div>
        </details>
        <details>
          <summary>Artwork and toolbar icons · {{ toolbar.counts.modified }} icons modified · {{ toolbar.counts.missing }} missing · {{ toolbar.counts.unverified }} without backups · {{ toolbar.counts.unavailable }} unavailable</summary>
          <audit-artwork :workspace="workspace" :groups="groups" :archive="report.archive" @inspect="inspect" />
        </details>
        <details>
          <summary>AuroraConfig.xml · {{ configStatus }} · Backup {{ report.xml.backup.status }}</summary>
          <div class="name">{{ path('AuroraConfig.xml') }}</div>
          <div class="line">
            <span>AuroraConfig.xml.bak · {{ report.xml.backup.status }} {{ metadata(report.xml.backup) }}</span>
            <v-btn v-if="comparison.backup" small outlined data-audit-xml @click="inspect({ tool: 'theme', filter: 'backup', hash: report.xml.backupHash })">Load backup into draft</v-btn>
            <v-btn small text @click="inspect({ tool: 'theme' })">Open theme</v-btn>
          </div>
          <div v-if="comparison.backup">Applying the draft to Aurora is a separate step.</div>
          <div v-for="issue in comparison.errors" :key="issue" role="alert">{{ issue }}</div>
          <div v-if="comparison.disk && comparison.backup">Backup and disk bytes {{ report.xml.hash === report.xml.backupHash ? 'match' : 'differ' }}. Settings that differ: {{ comparison.changes.length }}.</div>
          <template v-for="source in comparisons">
            <table v-if="source.rows.length" :key="source.label">
              <thead><tr><th>Setting</th><th>{{ source.label }}</th><th>Disk</th></tr></thead>
              <tbody><tr v-for="row in source.rows" :key="row.id"><td>{{ row.label }}</td><td>{{ row.draft ?? 'Absent' }}</td><td>{{ row.disk ?? 'Absent' }}</td></tr></tbody>
            </table>
          </template>
        </details>
        <details :open="!!report.recoveries.length || interrupted">
          <summary>Recovery files ({{ report.recoveries.length }}) and operation history ({{ report.history.length }})</summary>
          <div v-if="report.recoveries.length" class="mb-2">Check recovery copies before retrying. Restore recovery files contain displaced live pictures. Backup recovery files contain the previous folder backups. Damaged archives need independent verification.</div>
          <div v-for="file in report.recoveries" :key="file.name" class="name">{{ path(`ATM/Backups/${file.name}`) }} · {{ metadata(file) }}</div>
          <div class="line mt-2">
            <span>{{ report.history.length ? 'Newest first. Earlier or external changes may be missing.' : 'No local history available. Earlier operations are unknown.' }}</span>
            <template v-if="pages > 1">
              <v-btn small text :disabled="page === 1" @click="page--">Newer</v-btn>
              {{ page }} / {{ pages }}
              <v-btn small text :disabled="page === pages" @click="page++">Older</v-btn>
            </template>
          </div>
          <details v-for="(entry, i) in history" :key="`${page}-${i}`" :open="entry.outcome !== 'success'">
            <summary>{{ when(entry.date) }} · {{ entry.operation }} · {{ entry.area }} / {{ entry.name }} · {{ entry.outcome }}</summary>
            <div v-if="entry.origin">{{ originLabel(entry.origin) }} · {{ when(entry.origin.date) }}</div>
            <div v-if="entry.path" class="name">{{ path(entry.path) }}</div>
            <div v-if="entry.previousHash" class="name">Previous SHA-256: {{ entry.previousHash }}</div>
            <div v-if="entry.hash" class="name">{{ entry.outcome === 'failed' ? 'Attempted' : 'Published' }} SHA-256: {{ entry.hash }}</div>
            <template v-if="entry.details">
              <div v-for="field in outcomes" :key="field">{{ field }} ({{ entry.details[field].length }}): {{ entry.details[field].join(', ') || 'None' }}</div>
              <div v-if="entry.details.recovery" class="name">Recovery location: {{ path(entry.details.recovery) }}</div>
            </template>
            <div v-if="entry.outcome !== 'success'">Check the affected files against the backups before retrying. Close other editors and check free space and folder permissions.</div>
          </details>
        </details>
        <v-dialog :value="confirm" max-width="520" aria-labelledby="capture-title" @input="confirm = false">
          <v-card v-if="confirm">
            <v-card-title id="capture-title">Capture the five picture folders?</v-card-title>
            <v-card-text class="capture">
              <div v-if="report.archive.status === 'corrupt'">A uniquely named copy of the damaged archive will be kept beside the new file.</div>
              <div>The new baseline will contain the pictures currently installed, including any replacements. It cannot recover earlier artwork.</div>
              <div class="name mt-2">{{ archivePath }}</div>
            </v-card-text>
            <v-card-actions><v-spacer /><v-btn text small @click="confirm = false">Cancel</v-btn><v-btn outlined small :disabled="!workspace.writable" data-audit-confirm @click="recover">Capture pictures</v-btn></v-card-actions>
          </v-card>
        </v-dialog>
      </template>
    </template>
  </div>
</template>

<script>
import { compareConfig } from '../../utilities/atm/config'
import { completeUsage } from '../../utilities/atm/images'
import { auditConfig, destination, inventory, metadata, originLabel, when } from '../../utilities/atm/installation-audit'
import AuditArtwork from './AuditArtwork.vue'

const pageSize = 12
const areas = (groups, field) => [...new Set(groups.flatMap(({ usage }) => usage[field]))]

export default {
  name: 'InstallationAudit',
  components: { AuditArtwork },
  props: {
    workspace: { type: Object, default: null },
    theme: { type: Object, required: true },
    config: { type: Object, required: true },
    files: { type: Object, default: null },
  },
  data () {
    return { progress: '', notice: '', error: '', failedCapture: null, stale: false, report: null, comparison: null, groups: [], confirm: false, recovering: false, request: 0, page: 1, outcomes: ['completed', 'failed', 'reversed', 'retained'] }
  },
  computed: {
    database () { return this.$store.state.database },
    savePath () { return this.$store.state.savePath },
    archivePath () { return this.path('ATM/Backups/Originals.zip') },
    pictures () { return this.groups.filter(({ area }) => area !== 'Icons') },
    toolbar () { return this.groups.find(({ area }) => area === 'Icons') },
    scanned () { return areas(this.pictures, 'scanned') },
    unavailable () { return areas(this.pictures, 'unavailable') },
    canRecover () { return ['absent', 'corrupt'].includes(this.report.archive.status) },
    configStatus () {
      if (this.report.xml.unavailable) return 'Unavailable'
      if (!this.report.xml.hash) return 'Missing'
      return this.comparison.disk ? `${this.comparisons[0].rows.length} differences from draft` : 'Unreadable'
    },
    comparisons () { return [{ label: 'Draft', rows: this.comparison.disk ? compareConfig(this.theme, this.comparison.disk) : [] }, { label: 'Backup', rows: this.comparison.changes }] },
    pages () { return Math.ceil(this.report.history.length / pageSize) },
    history () {
      const end = this.report.history.length - (this.page - 1) * pageSize
      return this.report.history.slice(Math.max(0, end - pageSize), end).reverse()
    },
    interrupted () { return this.report.history.at(-1)?.outcome !== 'success' && this.report.history.length > 0 },
  },
  watch: {
    workspace: 'attach',
    'workspace.writable' () {
      if (this.report) this.invalidate()
    },
    database: 'invalidate',
    savePath: 'invalidate',
  },
  mounted () { this.attach() },
  beforeDestroy () {
    this.detach?.()
    this.request++
    this.activity('')
  },
  methods: {
    completeUsage,
    metadata,
    originLabel,
    when,
    path (name) { return destination(this.workspace.path, name) },
    activity (text) {
      if (this.progress === text) return
      this.progress = text
      this.$emit('progress', text)
    },
    attach () {
      this.detach?.()
      this.invalidate()
      this.stale = false
      if (!this.workspace) return
      this.detach = this.workspace.onChange(() => {
        if (!this.recovering) this.invalidate()
      })
      this.refresh()
    },
    invalidate () {
      this.request++
      this.confirm = this.recovering = false
      this.report = this.comparison = null
      this.groups = []
      this.stale = true
      this.error = this.notice = ''
      this.failedCapture = null
      this.activity('')
    },
    inspect (target) {
      if (this.report && !this.progress) this.$emit('inspect', target)
    },
    async refresh () {
      this.invalidate()
      this.stale = false
      this.page = 1
      const { workspace, request } = this
      this.activity('Checking artwork, save references, configuration and backups…')
      try {
        const report = await workspace.audit()
        if (request !== this.request) return
        const comparison = await auditConfig(workspace, report.xml)
        if (request !== this.request) return
        this.groups = Object.freeze(inventory(report))
        this.comparison = Object.freeze(comparison)
        this.report = Object.freeze(report)
      } catch (error) {
        if (request === this.request) this.error = error.message
      } finally {
        if (request === this.request) this.activity('')
      }
    },
    async recover () {
      if (!this.confirm || this.recovering || !this.report || !this.canRecover || !this.workspace.writable) return
      const { workspace, request } = this
      const { revision } = this.report.archive
      this.confirm = false
      this.report = null
      this.recovering = true
      this.activity('Capturing current pictures…')
      let notice = ''
      let failure = null
      try {
        const { recovery } = await workspace.recoverArchive(revision)
        if (request !== this.request) return
        notice = recovery ? `Current pictures captured. Damaged archive preserved at ${this.path(recovery)}.` : 'Current pictures captured.'
      } catch (error) {
        failure = error
      }
      if (request !== this.request) return
      this.recovering = false
      const scan = this.refresh()
      this.notice = notice
      if (failure) {
        this.error = failure.message
        this.failedCapture = failure.details || null
      }
      await scan
    },
  },
}
</script>

<style scoped>
.installation-audit { border-block: 1px solid var(--v-divider-base, rgba(128, 128, 128, .35)); margin-block: 12px; padding-block: 12px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
h3, h4 { font-weight: 500; }
h3 { font-size: 1.15em; }
h4 { font-size: 1.05em; }
.name { font-family: monospace; overflow-wrap: anywhere; }
.coverage { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14em), 1fr)); gap: 12px; }
.folder { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.folder .v-btn { margin-top: auto; }
details { margin-top: 8px; border-top: 1px solid var(--v-divider-base, rgba(128, 128, 128, .35)); }
summary { padding: 8px 0; cursor: pointer; font-weight: 500; }
summary:hover { text-decoration: underline; }
summary:focus-visible { outline: 2px dashed currentColor; }
table { table-layout: fixed; width: 100%; margin-top: 12px; border-collapse: collapse; }
th, td { padding: 4px 8px; border-bottom: 1px solid var(--v-divider-base, rgba(128, 128, 128, .35)); text-align: left; }
.capture { overflow-wrap: anywhere; }
</style>
