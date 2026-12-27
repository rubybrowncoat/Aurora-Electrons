<template>
  <div class="event-pairs" tabindex="0" aria-label="Event colour comparison">
    <table>
      <thead>
        <tr><th>Event</th><th>{{ from }}</th><th>{{ against }}</th><th>Differences</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <td>
            <label v-if="chosen && row.different"><input type="checkbox" :checked="chosen.has(row.id)" @change="$emit('toggle', row.id)"> {{ row.name }} ({{ row.id }})</label>
            <span v-else>{{ row.name }} ({{ row.id }})</span>
          </td>
          <td v-for="side in ['source', 'target']" :key="side">
            <span class="event-ink" aria-hidden="true" :style="{ color: row[side].foreground, backgroundColor: row[side].background }">Aa</span>
            <span class="event-hex" :class="{ changed: row.foreground }">{{ row[side].foreground }}</span> on <span class="event-hex" :class="{ changed: row.background }">{{ row[side].background }}</span>
            <span class="caption">{{ row[side + 'Default'] ? 'Theme default' : side === 'source' ? sourceKind : targetKind }}</span>
          </td>
          <td>{{ row.foreground && row.background ? 'Both channels' : row.foreground ? 'Foreground' : row.background ? 'Background' : 'None' }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script>
export default {
  props: {
    rows: { type: Array, required: true },
    from: { type: String, required: true },
    against: { type: String, required: true },
    sourceKind: { type: String, required: true },
    targetKind: { type: String, required: true },
    chosen: { type: Set, default: null },
  },
}
</script>

<style scoped>
.event-pairs { overflow: auto; max-height: max(280px, 45vh); }
table { width: 100%; text-align: left; border-collapse: collapse; }
th, td { padding: 4px 8px; overflow-wrap: anywhere; }
th { font-weight: 500; }
td { min-width: 10em; }
td:first-child { width: 26%; }
td:last-child { width: 14%; }
label, input { cursor: pointer; }
input { width: 16px; height: 16px; vertical-align: middle; }
label { display: block; padding-block: 4px; }
.event-ink { display: inline-block; width: 3em; padding: 4px; margin-right: 8px; text-align: center; outline: 1px solid #868686; }
.event-hex { font-family: monospace; white-space: nowrap; }
.changed { text-decoration: underline; text-underline-offset: 3px; }
.caption { display: inline-block; margin-inline-start: 8px; }
input:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
</style>
