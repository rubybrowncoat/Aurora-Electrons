<template>
  <div class="atm-electrons" data-ink="surfaces.background" :style="{ backgroundColor: colors['surfaces.background'], color: colors['inks.body'], '--sample-rule': colors['surfaces.rule'], '--sample-outline': colors['focus.primary'] }">
    <template v-if="scene === 'interface'">
      <div class="atm-sample-line" data-ink="surfaces.chrome" :style="{ backgroundColor: colors['surfaces.chrome'] }">
        <button type="button" data-ink="inks.text" :style="ink('inks.text')">Galaxy</button>
        <button type="button" data-ink="focus.primary" class="atm-example-link" :style="ink('focus.primary')">Contacts</button>
        <button type="button" data-ink="inks.textMuted" :style="ink('inks.textMuted')">History</button>
      </div>
      <div class="atm-sample-table" data-ink="surfaces.card" :style="{ backgroundColor: colors['surfaces.card'] }">
        <div class="atm-sample-row" data-ink="surfaces.rule">
          <button type="button" data-ink="inks.body">Ship</button>
          <button type="button" data-ink="inks.muted" :style="ink('inks.muted')">Contact</button>
          <button type="button" data-ink="inks.body">Row state</button>
        </div>
        <div v-for="row in contacts" :key="row.key" class="atm-sample-row" :data-ink="row.wash || 'surfaces.card'" :style="{ backgroundColor: colors[row.wash] }">
          <button type="button" data-ink="focus.primary" :style="{ ...ink('focus.primary'), textDecoration: colors['focus.linkLine'] }">{{ row.ship }}</button>
          <button type="button" :data-ink="row.key" :aria-current="inspected === row.key" :style="ink(row.key)">{{ inkLabel(row.key) }}</button>
          <button v-if="row.wash" type="button" :data-ink="row.wash">{{ row.state }}</button>
          <span v-else data-ink="inks.muted" :style="ink('inks.muted')">Plain</span>
        </div>
      </div>
      <div class="atm-sample-line" data-ink="surfaces.card" :style="{ backgroundColor: colors['surfaces.card'] }">
        <button v-for="key in alerts" :key="key" type="button" class="atm-example-alert" :data-ink="key" :aria-current="inspected === key" :style="{ backgroundColor: colors[key], color: colors['inks.onFill'] }">{{ inkLabel(key) }}</button>
      </div>
    </template>
    <template v-else>
      <div class="atm-sample-table" data-ink="surfaces.card" :style="{ backgroundColor: colors['surfaces.card'] }">
        <strong data-ink="inks.body">Survey progress by fleet</strong>
        <div class="atm-example-bars" data-ink="charts.axis" :style="{ borderColor: colors['charts.axis'] }">
          <button v-for="(height, i) in heights" :key="i" type="button" :data-ink="series[i]" :aria-label="inkLabel(series[i])" :aria-current="inspected === series[i]">
            {{ height }}%<i :style="{ height: height + '%', backgroundColor: colors[series[i]] }" />{{ i + 1 }}
          </button>
        </div>
        <div class="atm-sample-line" data-ink="charts.tooltip" :style="{ backgroundColor: colors['charts.tooltip'] }"><button type="button" data-ink="inks.onTooltip" :style="ink('inks.onTooltip')">Fleet 3 · 84% surveyed</button></div>
        <div class="atm-sample-line">
          <button v-for="key in survey" :key="key" type="button" :data-ink="key" :aria-current="inspected === key" :style="ink(key)">{{ inkLabel(key) }}</button>
        </div>
      </div>
      <div class="atm-sample-table" data-ink="surfaces.card" :style="{ backgroundColor: colors['surfaces.card'] }">
        <strong data-ink="inks.body">Colonization Planner</strong>
        <div v-for="(band, i) in bands" :key="band" class="atm-sample-row">
          <button type="button" data-ink="inks.body">{{ sites[i] }}</button>
          <button type="button" :data-ink="band" :aria-current="inspected === band" :style="ink(band)">{{ inkLabel(band) }}</button>
          <button type="button" :data-ink="plans[i]" :aria-current="inspected === plans[i]" :style="ink(plans[i])">{{ inkLabel(plans[i]) }}</button>
        </div>
      </div>
    </template>
  </div>
</template>

<script>
import { contactRows, inkLabel, sampleKeys } from '../../utilities/atm/preview-vision'

export default {
  props: {
    scene: { type: String, required: true },
    colors: { type: Object, required: true },
    inspected: { type: String, default: null },
  },
  computed: {
    contacts: () => contactRows,
    alerts: () => sampleKeys.severity,
    series: () => sampleKeys.series,
    survey: () => sampleKeys.survey,
    sites: () => ['Mars', 'Callisto', 'Titan', 'Mercury'],
    bands: () => sampleKeys.cost,
    plans: () => [...sampleKeys.terraform, 'plan.mining'],
    heights: () => [43, 62, 84, 55, 30, 45, 70, 38, 51],
  },
  methods: {
    inkLabel,
    ink (key) { return { color: this.colors[key] } },
  },
}
</script>
