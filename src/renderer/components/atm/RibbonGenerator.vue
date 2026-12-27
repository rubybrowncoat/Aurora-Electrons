<template>
  <div class="ribbon-editor">
    <v-btn v-if="!value" small outlined @click="start">Generate ribbon</v-btn>
    <template v-else>
      <div class="ribbon-columns">
        <div class="ribbon-preview">
          <div class="ribbon-line">
            <img v-if="picture" :src="picture" :width="value.options.width" :height="height" alt="Ribbon at output size">
            <span>{{ value.options.width }} × {{ height }} px · {{ generated ? 'Rebuildable seed' : 'Flattened picture' }}</span>
          </div>
          <img v-if="picture" class="ribbon-detail" :src="picture" alt="Enlarged ribbon detail">
          <template v-if="!devicesOnly">
            <div class="ribbon-line">
              <v-btn small outlined @click="recolour">Randomize colours</v-btn>
              <v-btn small outlined @click="reroll">Re-roll ribbon</v-btn>
              <v-btn small text :disabled="!history.length" @click="undo">Undo preview</v-btn>
            </div>
            <div v-if="generated" class="ribbon-line ribbon-restore">
              <v-textarea v-model="code" label="Ribbon seed" dense outlined auto-grow rows="1" :hide-details="!seedError" :error-messages="seedError" spellcheck="false" class="ribbon-seed" maxlength="2048" @input="seedError = ''" @focus="$event.target.select()" @keydown.enter.prevent="restore" />
              <v-btn small text :disabled="!code.trim() || code === packed" @click="restore">Rebuild</v-btn>
            </div>
            <div v-else>No seed can rebuild these pixels. Re-rolling replaces the picture with a generated ribbon.</div>
          </template>
        </div>
        <template v-if="!devicesOnly && generated">
          <div class="ribbon-options">
            <label class="ribbon-line">Width <input type="range" min="100" max="120" :value="value.options.width" @input="option('width', Number($event.target.value))"> {{ value.options.width }} px</label>
            <v-checkbox v-for="(label, name) in settings" :key="name" :input-value="value.options[name]" :label="label" dense hide-details class="ma-0" @change="option(name, $event)" />
          </div>
          <div class="ribbon-samples">
            <div class="ribbon-line">
              <span>Layout samples</span>
              <v-btn small text @click="seeds = previewSeeds()">New samples</v-btn>
            </div>
            <div class="ribbon-rack">
              <button v-for="(sample, i) of samples" :key="sample.seed" type="button" :aria-label="`Use ribbon sample ${i + 1}`" :aria-pressed="value.seed === sample.seed" @click="update({ ...sample, devices: value.devices })">
                <img v-if="thumbnails[i]" :src="thumbnails[i]" alt="">
              </button>
            </div>
          </div>
        </template>
      </div>
      <div class="ribbon-line ribbon-tools">
        <v-select v-model="kind" :items="types" :menu-props="{ maxHeight: 388 }" dense outlined hide-details label="Device" class="ribbon-type">
          <template #item="{ item }"><img v-if="icons[item.value]" :src="icons[item.value]" alt="" class="ribbon-icon">{{ item.text }}</template>
          <template #selection="{ item }"><img v-if="icons[item.value]" :src="icons[item.value]" alt="" class="ribbon-icon">{{ item.text }}</template>
        </v-select>
        <v-select v-model="metal" :items="metals" dense outlined hide-details label="Metal" class="ribbon-metal" />
        <v-text-field v-if="typed" v-model="text" dense outlined hide-details :label="kind === 'roman' ? 'Number (1–3999)' : 'Letters, numbers and symbols'" :maxlength="kind === 'roman' ? 4 : 15" class="ribbon-text" @keydown.enter.prevent="add" />
        <v-select v-else-if="kind !== 'frame'" v-model="count" :items="[1, 2, 3, 4]" dense outlined hide-details label="Count" class="ribbon-count" />
        <v-btn small outlined :disabled="!canAdd" @click="add">{{ replacingFrame ? 'Change frame' : 'Add device' }}</v-btn>
        <span v-if="typed && additions.length">{{ additions.map(deviceText).join('') }}</span>
      </div>
      <div v-if="typed && text && !additions.length" role="status">{{ kind === 'roman' ? 'Enter a whole number from 1 to 3999.' : 'Use letters A–Z, digits and keyboard symbols without spaces.' }}</div>
      <div v-else-if="additions.length && !canAdd" role="status">The devices exceed the available width or the limit of four per type.</div>
      <div v-if="value.devices.length" class="ribbon-line">
        <v-btn v-for="(device, i) of value.devices" :key="i" small text :aria-label="`Remove ${description(device)}`" @click="remove(i)">{{ description(device) }} ×</v-btn>
        <v-btn small text @click="update({ ...value, devices: [] })">Clear devices</v-btn>
      </div>
      <div v-if="error" role="alert">{{ error }}</div>
    </template>
  </div>
</template>

<script>
import { generateRibbon, previewSeeds, recolourRibbon, rerollRibbon, restoreRibbon, ribbonFits, ribbonSeed } from '../../utilities/atm/ribbons'
import { renderRibbon } from '../../utilities/atm/ribbons-render'
import { deviceText, drawDevices, textDevices } from '../../utilities/atm/ribbons-devices'

const labels = { star: 'Star', oak: 'Oak leaf cluster', text: 'Text', roman: 'Roman numerals', arrow: 'Arrowhead', hourglass: 'Hourglass', cross: 'Maltese cross', skull: 'Skull and crossbones', frame: 'Frame' }
const types = Object.entries(labels).map(([value, text]) => ({ value, text }))
const metals = ['Gold', 'Silver', 'Bronze'].map((text) => ({ text, value: text.toLowerCase() }))
const settings = { asymmetrical: 'Allow asymmetrical ribbons', diagonal: 'Allow diagonal lines', horizontal: 'Allow horizontal lines', dashed: 'Allow dashed lines', weave: 'Show ribbon weave', bevel: '3D effect' }

async function deviceIcon (kind, metal) {
  const canvas = document.createElement('canvas')
  canvas.width = 120
  canvas.height = 72
  const ctx = canvas.getContext('2d')
  const device = kind === 'text' ? { kind: 'letter', value: 21, metal } : { kind, value: 4, metal }
  await drawDevices(ctx, [device], 120, 72)
  return [kind, canvas.toDataURL()]
}

export default {
  name: 'RibbonGenerator',
  props: {
    value: { type: Object, default: null },
    source: { type: Uint8Array, default: null },
    seed: { type: String, default: undefined },
    devicesOnly: Boolean,
  },
  data () {
    return { settings, types, metals, history: [], code: '', picture: '', error: '', seedError: '', kind: 'star', count: 1, metal: 'gold', text: '', seeds: this.devicesOnly ? [] : previewSeeds(), samples: [], thumbnails: [], icons: {} }
  },
  computed: {
    generated () { return this.value?.base === 'generated' },
    packed () { return this.generated ? ribbonSeed(this.value) : '' },
    height () { return Math.round(this.value.options.width * 3 / 11) },
    sampleOptions () { return this.generated && !this.devicesOnly ? this.value.options : null },
    typed () { return this.kind === 'text' || this.kind === 'roman' },
    replacingFrame () { return this.kind === 'frame' && this.value.devices.some((d) => d.kind === 'frame') },
    additions () {
      if (this.typed) { return textDevices(this.text, this.metal, this.kind === 'roman') }
      return Array.from({ length: this.kind === 'frame' ? 1 : this.count }, () => ({ kind: this.kind, metal: this.metal }))
    },
    devices () {
      const existing = this.replacingFrame ? this.value.devices.filter((d) => d.kind !== 'frame') : this.value.devices
      return [...existing, ...this.additions]
    },
    canAdd () { return this.additions.length && ribbonFits(this.devices) },
  },
  watch: {
    kind () { this.text = '' },
    packed: { immediate: true, handler (code) { this.code = code } },
    sampleOptions: { immediate: true, handler: 'drawSamples' },
    seeds: 'drawSamples',
    metal: {
      immediate: true,
      async handler (metal) {
        try {
          const icons = await Promise.all(types.map((type) => deviceIcon(type.value, metal)))
          if (metal === this.metal) { this.icons = Object.fromEntries(icons) }
        } catch (error) {
          this.error = error.message
        }
      },
    },
    value: { immediate: true, handler: 'draw' },
    source: 'draw',
  },
  methods: {
    deviceText,
    previewSeeds,
    start () { this.update(generateRibbon(this.seed)) },
    update (design) {
      if (this.value && !this.devicesOnly) { this.history.push(this.value) }
      this.seedError = ''
      this.$emit('input', design)
    },
    undo () {
      this.seedError = ''
      this.$emit('input', this.history.pop())
    },
    async drawSamples () {
      if (!this.sampleOptions) { return }
      const samples = this.seeds.map((seed) => generateRibbon(seed, this.value.options))
      this.samples = samples
      const images = await Promise.all(samples.map(async (sample) => (await renderRibbon(sample)).canvas.toDataURL()))
      if (this.samples === samples) { this.thumbnails = images }
    },
    async draw () {
      const { value, source } = this
      if (!value) { return }
      try {
        const { canvas } = await renderRibbon(value, source)
        if (this.value === value && this.source === source) {
          this.picture = canvas.toDataURL()
          this.error = ''
        }
      } catch (error) {
        if (this.value === value && this.source === source) {
          this.picture = ''
          this.error = error.message
        }
      }
    },
    restore () {
      const restored = restoreRibbon(this.code, this.value.options)
      if (restored) { this.update(restored) } else { this.seedError = 'Invalid ribbon seed. Check the complete code.' }
    },
    option (name, value) {
      const options = { ...this.value.options, [name]: value }
      if (!this.value.restored && ['diagonal', 'horizontal', 'asymmetrical', 'dashed'].includes(name)) {
        const changed = generateRibbon(this.value.seed, options)
        if (changed.style !== this.value.style) {
          this.update({ ...changed, devices: this.value.devices })
          return
        }
      }
      this.update({ ...this.value, options })
    },
    recolour () { this.update(recolourRibbon(this.value)) },
    reroll () { this.update(rerollRibbon(this.value)) },
    add () {
      if (this.canAdd) {
        this.update({ ...this.value, devices: this.devices })
        this.text = ''
      }
    },
    remove (index) { this.update({ ...this.value, devices: this.value.devices.filter((_, i) => i !== index) }) },
    description (device) { return `${device.metal} ${deviceText(device) || labels[device.kind]}` },
  },
}
</script>

<style scoped>
.ribbon-editor, .ribbon-preview, .ribbon-samples { display: grid; min-width: 0; gap: 12px; align-content: start; }
.ribbon-columns, .ribbon-line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ribbon-columns { align-items: flex-start; gap: 20px; }
.ribbon-preview .ribbon-line > .v-btn { padding-inline: 8px; }
.ribbon-preview { flex: 1.4 1 312px; min-width: 0; }
.ribbon-preview img { flex-shrink: 0; }
.ribbon-detail { width: min(100%, 360px); image-rendering: pixelated; }
.ribbon-options { display: grid; flex: 1 1 240px; gap: 4px; }
.ribbon-options input { flex: 1; min-width: 80px; }
.ribbon-samples { flex: 1 1 276px; }
.ribbon-samples .ribbon-line { justify-content: space-between; }
.ribbon-rack { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
.ribbon-rack button { display: grid; place-items: center; min-height: 44px; border: 1px solid transparent; }
.ribbon-rack img { max-width: 100%; }
.ribbon-rack button:hover, .ribbon-rack button[aria-pressed=true] { border-color: currentColor; }
.ribbon-rack button:focus-visible, .ribbon-options input:focus-visible { outline: 2px solid currentColor; }
.ribbon-tools { padding-top: 8px; }
.ribbon-icon { width: 36px; margin-right: 4px; }
.ribbon-restore { align-items: flex-start; }
.ribbon-restore .v-btn { margin-top: 4px; }
.ribbon-seed { flex: 1 1 300px; min-width: 0; font-size: calc(13px * var(--ae-font-scale)); }
.ribbon-type { flex: 1 1 260px; max-width: 300px; }
.ribbon-metal { flex: 0 1 136px; }
.ribbon-text { flex: 1 1 248px; max-width: 320px; }
.ribbon-count { flex: 0 1 100px; }
</style>
