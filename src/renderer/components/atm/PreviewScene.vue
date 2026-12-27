<template>
  <section class="atm-scene" aria-label="Theme preview">
    <div class="atm-preview-switch">
      <button v-for="(title, id) in scenes" :key="id" type="button" :data-scene="id" :aria-pressed="scene === id" @click="scene = id; ink = null">{{ title }}</button>
      <slot />
    </div>
    <div class="atm-preview-readout">
      <span>Sample</span>
      <template v-if="inspected">
        <i :style="swatch(inspected)" />
        <span>{{ colorLabel(inspected) }}</span>
        <code>{{ colors[inspected] }}</code>
        <small>{{ inspected }}</small>
      </template>
      <span v-else>Choose a colour in the sample to edit it.</span>
      <button v-if="plot" class="atm-key-link" type="button" @click="showKey">Colour key ({{ plot.inks.length }})</button>
    </div>
    <div :key="scene" class="atm-preview-body" :class="{ 'atm-preview-map': plot }" @mousemove="identify" @mouseleave="ink = null" @focusin="identify" @click="edit">
      <div v-if="plot" class="atm-preview-chart" data-ink="Background" :style="surface">
        <svg viewBox="0 0 900 530" :style="{ fontFamily: mapFont }" role="img" :aria-label="scenes[scene] + ' sample'">
          <g v-for="(mark, i) in plot.marks" :key="i" :data-ink="mark.ink" :class="{ 'atm-marked': inspected === mark.ink }" :style="{ color: colors[mark.ink] }">
            <text v-if="mark.text" :x="mark.x" :y="mark.y" :text-anchor="mark.anchor" fill="currentColor" :stroke="lowContrast[mark.ink] ? opposite : colors.Background" :stroke-width="lowContrast[mark.ink] ? 2 : 4" paint-order="stroke" stroke-linejoin="round">{{ mark.text }}</text>
            <template v-else-if="mark.d">
              <path :d="mark.d" stroke="transparent" stroke-width="10" fill="none" />
              <path :d="mark.d" stroke="currentColor" :stroke-width="mark.width" fill="none" />
            </template>
            <template v-else>
              <circle v-if="mark.width" :cx="mark.x" :cy="mark.y" :r="mark.radius" stroke="transparent" stroke-width="6" fill="none" />
              <circle :cx="mark.x" :cy="mark.y" :r="mark.radius" :fill="mark.width ? 'none' : 'currentColor'" stroke="currentColor" :stroke-width="mark.width" :stroke-dasharray="mark.dash" />
            </template>
          </g>
        </svg>
      </div>
      <div v-else data-ink="Background" class="atm-preview-windows" :style="surface">
        <div class="atm-preview-strip">
          <span v-for="(drawing, index) in toolbar" :key="drawing" data-ink="ToolbarButtonColour" :style="toolbarStyle">
            <i v-if="icons[index]" data-ink="IconColour" :style="{ mask: `url(&quot;${icons[index]}&quot;) center / contain no-repeat`, backgroundColor: colors.IconColour.slice(0, 7) }" />
            <svg v-else data-ink="IconColour" viewBox="0 0 24 24" :stroke="colors.IconColour.slice(0, 7)" stroke-width="2" stroke-linejoin="round" fill="none"><path :d="drawing" /></svg>
          </span>
          <span v-for="(action, index) in actions" :key="action" data-ink="ButtonColour" :style="buttonStyle">
            <span data-ink="StandardTextColour" :style="{ color: caption }"><span v-if="!index && caption !== colors.StandardTextColour" class="atm-preview-ink" :style="{ color: colors.StandardTextColour, '--mark-ink': caption }">Aa</span>{{ action }}</span>
          </span>
          <span class="atm-preview-input" data-ink="TextEditColour" :style="{ color: lowContrast.TextEditColour ? readable : colors.TextEditColour }"><span v-if="lowContrast.TextEditColour" class="atm-preview-ink" :style="{ color: colors.TextEditColour }">Aa</span>Vanguard</span>
        </div>
        <strong data-ink="StandardTextColour">Order of battle</strong>
        <div class="atm-preview-boxes">
          <div v-for="(symbol, key, index) in units" :key="key">
            <span :data-ink="index ? key : 'TextHighlightColour'" :style="{ borderColor: index ? 'transparent' : colors.TextHighlightColour }">
              <svg :data-ink="key" viewBox="0 0 42 26" :style="{ backgroundColor: colors[key] }">
                <rect v-if="symbol" data-ink="OrgChartIconColour" x="14" y="6" width="14" height="14" fill="transparent" />
                <path v-if="symbol" data-ink="OrgChartIconColour" :d="symbol" :stroke="colors.OrgChartIconColour" stroke-width="2" fill="none" />
              </svg>
            </span>
            <span data-ink="StandardTextColour">{{ colorLabel(key) }}{{ index ? '' : ' (selected)' }}</span>
          </div>
        </div>
        <div class="atm-preview-samples">
          <div v-for="group in groups" :key="group.title">
            <strong data-ink="StandardTextColour">{{ group.title }}</strong>
            <button v-for="key in group.keys" :key="key" :data-ink="key" type="button" :aria-current="inspected === key" :style="{ color: lowContrast[key] ? readable : colors[key] }">
              <span v-if="lowContrast[key]" aria-hidden="true" class="atm-preview-ink" :style="{ color: colors[key] }">Aa</span>{{ colorLabel(key) }}
            </button>
          </div>
        </div>
      </div>
      <div ref="key" class="atm-preview-key" role="group" :aria-label="scenes[scene] + ' colours'">
        <button v-for="key in plot ? plot.inks : controlKeys" :key="key" type="button" :data-ink="key" :aria-current="inspected === key">
          <i :style="swatch(key)" />{{ colorLabel(key) }}
        </button>
      </div>
    </div>
  </section>
</template>

<script>
import { over, parseColor, ratio, TEXT } from '../../utilities/appearance-contrast'
import { colorGroups, colorLabel } from '../../utilities/atm/config'
import { plots } from '../../utilities/atm/preview-maps'

const units = {
  OrgChartInfantryColour: 'M1 1L41 25M1 25L41 1',
  OrgChartMechanisedColour: 'M1 1L41 25M1 25L41 1M13 6H29A7 7 0 0 1 29 20H13A7 7 0 0 1 13 6Z',
  OrgChartArmourColour: 'M13 6H29A7 7 0 0 1 29 20H13A7 7 0 0 1 13 6Z',
  OrgChartReconnaissanceColour: 'M1 25L41 1',
  OrgChartArtilleryColour: 'M21 8A5 5 0 1 0 21 18A5 5 0 1 0 21 8Z',
  OrgChartAirDefenceColour: 'M3 25Q21 -12 39 25',
  OrgChartOrbitalColour: 'M5 20Q21 -10 37 6Q21 36 5 20ZM16 13H26M21 8V18',
  OrgChartEngineerColour: 'M7 21V7H35V21M21 7V21',
  OrgChartSpecialistColour: 'M21 4L32 13L21 22L10 13Z',
  OrgChartSupportColour: 'M7 9H35M7 17H35',
  OrgChartSupplyColour: 'M1 13H41',
  OrgChartGenericColour: '',
  NavalAdminCommandColour: '',
  NavalFleetBoxColour: '',
  NavalSubFleetBoxColour: '',
}
const toolbar = [
  'M12 2L22 21L12 17L2 21ZM12 17V8',
  'M3 21V10L12 3L21 10V21ZM9 21V14H15V21',
  'M7 3H17M10 3V10L3 21H21L14 10V3M7 15H17',
  'M2 12L9 6H19L22 12L19 18H9ZM9 6V18M13 9H18M13 15H18',
  'M12 2A5 5 0 1 1 12 12A5 5 0 1 1 12 2M3 22Q3 14 12 14T21 22Z',
  'M2 5H8V11H2ZM16 14H22V20H16ZM8 8L16 17M16 3H20V7H16ZM8 8L16 5',
]
const controlKeys = ['Background', 'ToolbarButtonColour', 'IconColour', 'ButtonColour', 'OrgChartIconColour', ...Object.keys(units).filter((key) => key !== 'NavalAdminCommandColour')]
const groups = colorGroups.flat().map(({ title, keys }) => ({ title, keys: keys.filter((key) => !controlKeys.includes(key)) }))
const knownRoles = new Set(colorGroups.flat().flatMap(({ keys }) => keys))
const contrastingInk = (background) => ratio(parseColor('#fff'), background) >= TEXT ? '#fff' : '#000'

export default {
  props: {
    theme: { type: Object, required: true },
    icons: { type: Array, required: true },
    initial: { type: String, default: 'windows' },
    selected: { type: String, default: null },
  },
  data () {
    return { scene: this.initial, ink: null }
  },
  computed: {
    scenes: () => ({ windows: 'Game windows', tactical: 'Tactical map', galactic: 'Galactic map' }),
    plot () { return plots[this.scene] },
    groups () {
      const keys = Object.keys(this.colors).filter((key) => !knownRoles.has(key))

      return keys.length ? [...groups, { title: 'Additional colours', keys }] : groups
    },
    units: () => units,
    controlKeys: () => controlKeys,
    toolbar: () => toolbar,
    actions: () => ['New class', 'Rename', 'Lock design', '5 seconds'],
    colors () { return this.theme.colors },
    inspected () { return this.ink || this.selected },
    lowContrast () {
      const background = parseColor(this.colors.Background)
      const low = {}
      for (const [key, color] of Object.entries(this.colors)) {
        if (ratio(over(parseColor(color), background), background) < TEXT) low[key] = true
      }
      return low
    },
    opposite () { return contrastingInk(parseColor(this.colors.Background)) },
    readable () { return this.lowContrast.StandardTextColour ? this.opposite : this.colors.StandardTextColour },
    caption () {
      const face = over(parseColor(this.colors.ButtonColour), parseColor(this.colors.Background))
      const text = this.colors.StandardTextColour

      return ratio(over(parseColor(text), face), face) >= TEXT ? text : contrastingInk(face)
    },
    surface () { return { backgroundColor: this.colors.Background, color: this.readable, '--mark-ink': this.readable } },
    mapFont () { return `"${CSS.escape(this.theme.font)}", sans-serif` },
    buttonStyle () { return this.face('ButtonStyle', this.colors.ButtonColour) },
    toolbarStyle () { return this.face('ToolbarButtonStyle', this.colors.ToolbarButtonColour) },
  },
  methods: {
    colorLabel,
    showKey () {
      this.$refs.key.firstElementChild.focus({ preventScroll: true })
      this.$refs.key.scrollIntoView({ block: 'nearest' })
    },
    swatch (key) {
      const color = this.colors[key]

      return { backgroundColor: this.colors.Background, backgroundImage: `linear-gradient(${color}, ${color})` }
    },
    face (key, backgroundColor) {
      const { style, border } = this.theme.buttons[key]

      if (style === 'Flat') return { backgroundColor, boxShadow: `inset 0 0 0 ${Math.min(border, 18)}px ${this.colors.Background}` }
      if (style === 'Popup') return { backgroundColor, border: '1px solid currentColor' }

      return { backgroundColor, border: '2px outset #aaa', borderRadius: style === 'System' ? '4px' : '0' }
    },
    identify (event) {
      this.ink = event.target.closest('[data-ink]')?.dataset.ink || null
    },
    edit (event) {
      this.identify(event)
      if (this.ink) this.$emit('edit', this.ink)
    },
  },
}
</script>
