<template>
  <section class="atm-scene" aria-label="Theme preview">
    <svg class="atm-lens-defs" width="0" height="0" aria-hidden="true">
      <defs>
        <filter v-for="(matrix, name) in filters" :id="`atm-${name}`" :key="name" x="0" y="0" width="100%" height="100%" color-interpolation-filters="linearRGB">
          <feColorMatrix type="matrix" :values="matrix" />
        </filter>
      </defs>
    </svg>
    <div v-for="(family, name) in families" :key="name" class="atm-preview-switch" role="group" :aria-label="name">
      <strong>{{ name }}</strong>
      <button v-for="id in family" :key="id" type="button" :data-scene="id" :aria-pressed="scene === id" @click="setting('scene', id)">{{ scenes[id] }}</button>
      <slot v-if="name === 'Aurora'" />
    </div>
    <div class="atm-lenses">
      <label>Vision
        <select data-vision :value="view.first" @change="setting('first', $event.target.value)">
          <option v-for="lens in lenses" :key="lens" :value="lens">{{ title(lens) }}</option>
        </select>
      </label>
      <label><input type="checkbox" data-compare :checked="view.compare" @change="setting('compare', $event.target.checked)">Compare</label>
      <select v-if="view.compare" aria-label="Comparison lens" data-comparison :value="view.second" @change="setting('second', $event.target.value)">
        <option v-for="lens in lenses" :key="lens" :value="lens">{{ title(lens) }}</option>
      </select>
      <label v-if="!electrons"><input type="checkbox" data-aids :checked="view.aids" @change="setting('aids', $event.target.checked)">Readability aids</label>
      <button ref="pairs" type="button" data-pairs :aria-expanded="String(view.advice)" @click="setting('advice', !view.advice)">Colour pairs</button>
      <button v-if="undo" type="button" data-undo-pair :disabled="disabled" @click="finish('undo')">Undo {{ inkLabel(undo.key) }}</button>
    </div>
    <div v-if="view.advice" class="atm-pairs">
      <template v-if="proposal">
        <div role="status">{{ electrons ? 'Electrons' : 'Aurora' }} sample only · {{ inkLabel(proposal.key) }} <code>{{ proposal.old }}</code> → <code>{{ proposal.value }}</code></div>
        <div>{{ inkLabel(proposal.pair.a.key) }} / {{ inkLabel(proposal.pair.b.key) }} · {{ title(proposal.pair.lens) }} · Δ {{ decimal(proposal.pair.delta) }} → {{ decimal(proposal.delta) }}</div>
        <div>{{ electrons ? 'Electrons contrast' : 'Aurora text against background' }}: {{ proposal.after.checked }} checked · {{ proposal.before.findings.length }} → {{ proposal.after.findings.length }} findings<span v-if="electrons"> · {{ proposal.after.blocking.length }} blocking</span></div>
        <details v-if="proposal.after.findings.length">
          <summary>Remaining contrast findings</summary>
          <div v-for="(row, i) in proposal.after.findings" :key="i">{{ row.label }} · {{ row.surface }} · {{ decimal(row.ratio) }}:1, needs {{ row.minimum }}:1</div>
        </details>
        <div v-if="proposal.tradeoffs" role="status">Some pairs already close become harder to distinguish. Review the smaller distances before accepting.</div>
        <details v-if="proposal.outstanding.length" :open="proposal.tradeoffs > 0">
          <summary>Other close pairs with {{ inkLabel(proposal.key) }} ({{ proposal.outstanding.length }})</summary>
          <div v-for="(row, i) in proposal.outstanding" :key="i">{{ scenes[row.scene] }} · {{ title(row.lens) }} · {{ inkLabel(row.key) }} · Δ {{ decimal(row.before) }} → {{ decimal(row.delta) }}</div>
        </details>
        <div v-else>No other close pairs for this role in the five views.</div>
        <div class="atm-lenses">
          <button type="button" :disabled="disabled" data-accept-pair @click="finish('accept')">Accept in {{ electrons ? 'Electrons' : 'Aurora' }} draft</button>
          <button ref="cancel" type="button" data-reject-pair @click="finish('reject')">Cancel correction</button>
        </div>
      </template>
      <template v-else>
        <div>{{ scenes[scene] }} · Δ is 100 times the Oklab distance. Values below {{ weakBelow }} flag similar colours. This guidance does not certify accessibility or block application.</div>
        <div v-if="view.conflict" role="status">No small change found for {{ inkLabel(view.conflict) }} without a remaining conflict, a worse pair or a contrast loss. Try the other role or edit manually.</div>
        <div class="atm-pair-list">
          <div v-for="(pair, index) in comparisons" :key="index" class="atm-pair-row">
            <span>{{ pair.entry.title }} · {{ title(pair.lens) }} · {{ pair.delta < weakBelow ? 'Close' : 'Distinct' }} · Δ {{ decimal(pair.delta) }} <button type="button" data-show-pair @click="showPair(pair)">Show in sample</button></span>
            <div v-for="sample in [pair.a, pair.b]" :key="sample.key">
              <button type="button" :data-pair-role="sample.key" @click="$emit('edit', sample.key)"><i :style="{ backgroundColor: simulatedHex(sample.color, pair.lens) }" />{{ inkLabel(sample.key) }} · {{ decimal(sample.ratio) }}:1</button>
              <button v-if="pair.delta < weakBelow" type="button" :disabled="disabled" :data-suggest="sample.key" :aria-label="'Preview correction for ' + inkLabel(sample.key)" @click="suggest(pair, sample.key)">Try change</button>
            </div>
          </div>
        </div>
        <small>Swatches show the lens. Ratios use the original colours on the sample background.</small>
      </template>
    </div>
    <div class="atm-preview-readout">
      <span>{{ proposal ? 'Proposed' : 'Sample' }}</span>
      <template v-if="inspected">
        <i :style="swatch(inspected)" />
        <span>{{ inkLabel(inspected) }}</span>
        <code>{{ colors[inspected] }}</code>
        <small>{{ inspected }}</small>
      </template>
      <span v-else>Choose a colour in the sample to edit it.</span>
      <button class="atm-key-link" type="button" @click="showKey">Colour key ({{ legend.length }})</button>
    </div>
    <div :key="scene" class="atm-preview-body" :class="{ 'atm-preview-map': plot && !view.compare }" @mousemove="identify" @mouseleave="ink = null" @focusin="identify" @focusout="ink = null" @click="edit">
      <div class="atm-samples" :class="{ 'atm-comparing': view.compare, 'atm-plots': plot, 'atm-native-plots': plot && !electrons }">
        <div v-for="(lens, index) in views" :key="index" class="atm-view">
          <strong v-if="view.compare">{{ title(lens) }}</strong>
          <preview-scene ref="sample" :theme="theme" :icons="icons" :scene="scene" :inspected="inspected" :aids="view.aids" :colors="colors" :lens="lens" @scroll.native.capture="sync($event.target)" />
        </div>
      </div>
      <div ref="key" class="atm-preview-key" role="group" :aria-label="scenes[scene] + ' colours'">
        <button v-for="key in legend" :key="key" type="button" :data-ink="key" :aria-current="inspected === key">
          <i :style="swatch(key)" />{{ inkLabel(key) }}
        </button>
      </div>
    </div>
  </section>
</template>

<script>
import { plots } from '../../utilities/atm/preview-maps'
import { filters, inkLabel, isElectrons, lenses, pairs, sampleLegends, scenes, simulatedHex, weakBelow } from '../../utilities/atm/preview-vision'
import PreviewScene, { controlKeys } from './PreviewScene.vue'

export default {
  components: { PreviewScene },
  props: {
    theme: { type: Object, required: true },
    icons: { type: Array, required: true },
    scene: { type: String, required: true },
    colors: { type: Object, required: true },
    view: { type: Object, required: true },
    proposal: { type: Object, default: null },
    undo: { type: Object, default: null },
    hasDocument: Boolean,
    disabled: Boolean,
  },
  data () { return { ink: null } },
  computed: {
    lenses: () => lenses,
    filters: () => filters,
    scenes: () => scenes,
    weakBelow: () => weakBelow,
    families () {
      const families = { Aurora: ['windows', 'tactical', 'galactic'] }
      if (this.hasDocument) families.Electrons = ['interface', 'planning', 'sky']
      return families
    },
    views () { return this.view.compare ? [this.view.first, this.view.second] : [this.view.first] },
    comparisons () { return [...new Set(this.views)].flatMap((lens) => pairs(this.colors, this.scene, lens)).sort((a, b) => a.delta - b.delta) },
    electrons () { return isElectrons(this.scene) },
    plot () { return plots[this.scene] },
    legend () {
      if (this.scene === 'sky') return [...this.plot.inks, 'space.labelShadow']
      return this.plot?.inks || sampleLegends[this.scene] || controlKeys
    },
    inspected () {
      const key = this.ink || this.proposal?.key || this.view.selected
      return key && this.colors[key] ? key : null
    },
  },
  watch: {
    scene () { this.ink = null },
    'view.compare' (enabled) {
      if (!enabled) return
      this.$nextTick(() => {
        const pane = this.$refs.sample[0].$el
        const plot = pane.querySelector('.atm-preview-chart, .atm-example-bars')
        if (plot) this.sync(plot)
        this.sync(pane)
      })
    },
  },
  methods: {
    inkLabel,
    simulatedHex,
    decimal (value) { return (Math.floor(value * 100) / 100).toFixed(2) },
    title (lens) { return lens[0].toUpperCase() + lens.slice(1) },
    setting (key, value) { this.$emit('setting', key, value) },
    suggest (pair, key) {
      this.$emit('suggest', pair, key)
      this.$nextTick(() => this.$refs.cancel?.focus())
    },
    finish (action) {
      this.$emit(action)
      this.$refs.pairs.focus()
    },
    showPair (pair) {
      const sample = this.$refs.sample.find((item) => item.lens === pair.lens)
      const mark = (key) => sample.$el.querySelector(`[data-ink="${key}"]`)
      const first = mark(pair.a.key)
      const second = mark(pair.b.key)
      this.setting('advice', false)
      this.setting('selected', pair.a.key)
      this.$nextTick(() => {
        const pane = this.plot ? sample.$el.querySelector('.atm-preview-chart') : sample.$el
        pane.focus({ preventScroll: true })
        first.scrollIntoView({ block: 'center', inline: 'center' })
        first.classList.add('atm-pair-target')
        second.classList.add('atm-pair-target')
        pane.addEventListener('blur', () => {
          first.classList.remove('atm-pair-target')
          second.classList.remove('atm-pair-target')
        }, { once: true })
      })
    },
    showKey () {
      this.$refs.key.firstElementChild.focus({ preventScroll: true })
      this.$refs.key.scrollIntoView({ block: 'nearest' })
    },
    swatch (key) {
      const color = this.colors[key]
      return { backgroundColor: this.colors[this.plot?.background || (this.electrons ? 'surfaces.card' : 'Background')], backgroundImage: `linear-gradient(${color}, ${color})` }
    },
    identify (event) { this.ink = event.target.closest('[data-ink]')?.dataset.ink || null },
    edit (event) {
      this.identify(event)
      if (this.ink) this.$emit('edit', this.ink)
    },
    sync (target) {
      if (!this.view.compare) return
      const pane = target.closest('.atm-preview-sample')
      const peer = this.$refs.sample.find((sample) => sample.$el !== pane).$el
      if (target === pane) peer.scrollTop = target.scrollTop
      else peer.querySelector('.atm-preview-chart, .atm-example-bars').scrollLeft = target.scrollLeft
    },
  },
}
</script>
