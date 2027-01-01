<template>
  <v-card is="page-section" section="deployment.timeline" class="panel" data-summary="Follow fuel, supplies, clock and deployment from departure to the end of the mission." elevation="1">
    <div class="panel-head">
      <span>Timeline<provenance-mark status="estimated" label /></span>
    </div>
    <section-guide topic="deployment.timeline" />
    <template v-if="open">
      <div v-if="!timeline" class="panel-body text--secondary" data-mission="no-timeline">{{ evaluation.blind ? 'Nothing of the mission is known past the departure.' : pending ? 'The timeline needs a destination or a duration.' : 'The mission has no known length, so there is nothing to draw.' }}</div>
      <template v-else>
        <mission-time v-if="times" :times="times" />
        <div v-guide-anchor="'deployment.timeline.charts'" class="deployment-timeline__charts">
          <figure v-for="chart in charts" :key="chart.key" class="deployment-timeline__chart" :data-timeline="chart.key">
            <figcaption>
              <span class="subtitle-2">{{ chart.title }}</span> <span class="caption text--secondary">{{ chart.unit }}</span>
              <span v-if="chart.lines.length" class="legend"><span v-for="line in chart.lines" :key="line.key" class="legend-item"><series-key :color="colors[line.slot]" kind="line" :dash="line.dash" />{{ line.name }}</span></span>
              <span v-if="chart.lines.length && chart.mostFrom !== null" class="caption" data-most-from>At most from day {{ count(chart.mostFrom, 1) }}</span>
              <span v-if="chart.key === 'clock' && timeline.clockHolder" class="caption">Highest: {{ timeline.clockShip }}<page-link v-if="clockLinks.class" :to="clockLinks.class" :name="planName || shipClassLabel(timeline.clockHolder.className, timeline.clockHolder.ShipClassID)" class="ml-1" data-clock-link="class" /><page-link v-if="clockLinks.support" :to="clockLinks.support" :name="`support of ${subjectName}`" data-clock-link="support" /></span>
            </figcaption>
            <chart-canvas v-if="chart.lines.length" type="line" :data="chart.data" :options="chart.options" :height="190" :label="chart.label" />
            <p v-else class="body-2 text--secondary mt-2 mb-0" data-no-line>{{ chart.reason }}</p>
          </figure>
        </div>
        <div v-if="evaluation.cycleNote" class="panel-body pt-0 caption text--secondary" data-cycle-note>Clocks, months and recovery are {{ evaluation.cycleNote }}.</div>
        <v-simple-table v-guide-anchor="'deployment.timeline.moments'" dense class="deployment-timeline__moments">
          <thead>
            <tr>
              <th scope="col">Moment</th>
              <th scope="col" class="text-right">Day</th>
              <th scope="col" class="text-right">{{ whose }} fuel (L)</th>
              <th scope="col" class="text-right">{{ whose }} supplies (MSP)</th>
              <th scope="col" class="text-right">Clock{{ single || !timeline.clockShip ? '' : ` of ${timeline.clockShip}` }} (years)</th>
              <th scope="col" class="text-right">Deployment{{ single || !timeline.deploymentShip ? '' : ` of ${timeline.deploymentShip}` }} (%)</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="moment in timeline.moments" :key="moment.id" :data-moment="moment.key" :data-moment-leg="moment.leg">
              <th scope="row">{{ moment.text }}</th>
              <td class="text-right" data-cell="day">{{ padded(moment.days, 1) }}</td>
              <td class="text-right" data-cell="fuel">{{ told(moment.fuel, 0, moment.mostFuel) }}</td>
              <td class="text-right" data-cell="supplies">{{ told(moment.supplies, 1, moment.mostSupplies) }}</td>
              <td class="text-right" data-cell="clock">{{ told(moment.clock, 2) }}</td>
              <td class="text-right" data-cell="share">{{ timeline.free ? 'Not limited' : told(moment.share, 1) }}</td>
            </tr>
          </tbody>
        </v-simple-table>
      </template>
    </template>
  </v-card>
</template>

<script>
import classLabels from '../../../mixins/ship-class-label'
import { activeAppearance } from '../../../utilities/appearance'
import { shipClassLink, supportLink } from '../../../utilities/deployment-links'
import { missionTimes } from '../../../utilities/deployment-stop-view'
import { isPending, timelineOf, toldSeries } from '../../../utilities/deployment-view'
import ChartCanvas from '../../charts/ChartCanvas.vue'
import SeriesKey from '../../charts/SeriesKey.vue'
import { chartTheme } from '../../charts/theme'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageLink from '../../page/PageLink.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import planFormat from '../class/plan-format'
import { openSection } from '../class/plan-section'
import MissionTime from './MissionTime.vue'

// The width of a letter and the height of a line of a label, as shares of a chart of the usual size, and the places a label can have in the order they are tried.
const LETTER = 0.0165
const ROW = 0.14
const SPOTS = Object.freeze([{ low: false, row: 0 }, { low: true, row: 0 }, { low: false, row: 1 }, { low: true, row: 1 }])

// The four budgets through the mission on one time axis, drawn for the fleet and the ships that limit it, and the same lines read as a table at every moment that matters.
export default {
  name: 'DeploymentTimeline',
  components: { ChartCanvas, MissionTime, PageLink, PageSection, ProvenanceMark, SectionGuide, SeriesKey },
  mixins: [planFormat, classLabels, openSection('deployment.timeline')],
  props: {
    evaluation: { type: Object, required: true },
    subject: { type: Object, required: true },
    subjectName: { type: String, required: true },
    // The alternative of a class plan that is flown, empty for a fleet or a class.
    planName: { type: String, default: '' },
  },
  computed: {
    pending() {
      return isPending(this.evaluation)
    },
    timeline() {
      return this.open ? timelineOf(this.evaluation, toldSeries(this.evaluation)) : null
    },
    times() {
      return missionTimes(this.evaluation)
    },
    clockLinks() {
      return { class: shipClassLink(this.subject, this.timeline.clockHolder, this.planName || null), support: supportLink(this.subject, 'clock') }
    },
    single() {
      return this.evaluation.ships.length === 1
    },
    whose() {
      return this.single ? 'Ship' : 'Fleet'
    },
    colors() {
      return chartTheme(activeAppearance()).categorical
    },
    // The vertical lines of the charts. What happens on one day shares a line.
    markers() {
      const { moments, marks, days: end } = this.timeline
      const visits = marks.filter(({ key }) => key === 'visit').map(({ leg }) => leg).sort((a, b) => a - b)
      const labels = { stop: () => 'Out of fuel', doubt: () => 'In doubt', destination: () => (visits.length ? 'Destination' : moments.find(({ key }) => key === 'destination').text), visit: ({ leg }) => `Stop ${visits.indexOf(leg) + 1}` }
      const shown = marks.filter(({ key, days }) => ['stop', 'doubt'].includes(key) || (['destination', 'visit'].includes(key) && days < end)).sort((a, b) => a.days - b.days || (a.leg ?? 0) - (b.leg ?? 0))

      return shown.reduce((list, mark) => {
        const last = list[list.length - 1]
        const label = labels[mark.key](mark)

        return last && mark.days - last.x < 1e-6 * end ? [...list.slice(0, -1), { x: last.x, label: `${last.label}, ${label.toLowerCase()}` }] : [...list, { x: mark.days, label }]
      }, [])
    },
    charts() {
      const { charts, days: end } = this.timeline
      const { markers } = this
      const yTick = (value, _index, ticks) => {
        const step = ticks.length > 1 ? ticks[1].value - ticks[0].value : 0

        return this.count(value, step > 0 && step < 0.01 ? Math.ceil(-Math.log10(step)) : 2)
      }

      return charts.map((chart) => ({
        ...chart,
        label: `${chart.title} in ${chart.unit} by day of the mission. The table under the charts gives the figures.`,
        data: { datasets: chart.lines.map(({ name, slot, dash, points }) => ({ label: name, data: points, borderColor: this.colors[slot], borderWidth: 2, ...(dash ? { borderDash: dash } : {}) })) },
        options: {
          scales: { x: { type: 'linear', min: 0, max: end, title: { display: true, text: 'Days since departure' }, ticks: { maxTicksLimit: 8, callback: (value) => this.count(value, 1) } }, y: { min: 0, ...(chart.max ? { suggestedMax: chart.max } : {}), ticks: { maxTicksLimit: 6, callback: yTick } } },
          plugins: { guides: { backing: chartTheme(activeAppearance()).surface, markers: this.placed(chart, markers, end), levels: chart.level ? [chart.level] : [] }, tooltip: { callbacks: { title: ([point]) => `Day ${this.count(point.parsed.x, 1)}`, label: ({ dataset, parsed }) => `${dataset.label}: ${this.count(parsed.y, chart.digits)}${chart.suffix}` } } },
        },
      }))
    },
  },
  methods: {
    // The markers with their labels where neither a line nor a label before runs: at the head of the rule, at its foot, or one line further in.
    placed({ max, lines, level }, markers, end) {
      const top = max || Math.max(...lines.flatMap(({ points }) => points.map(({ y }) => y || 0))) * 1.1
      const taken = level ? [{ from: 0, to: end * (level.label.length + 2) * LETTER, low: false, row: 0 }] : []

      return markers.map((marker) => {
        const width = end * (marker.label.length + 2) * LETTER
        const from = marker.x + width > end ? marker.x - width : marker.x
        const to = from + width
        const cost = ({ low, row }) => {
          const [foot, head] = low ? [row * ROW, (row + 1) * ROW] : [1 - (row + 1) * ROW, 1 - row * ROW]
          const runs = lines.some(({ points }) => points.some(({ x, y }, index) => {
            const next = points[index + 1]

            if (y === null || !next || next.y === null || next.x < from || x > to) return false
            const at = (day) => (y + (next.y - y) * (day - x) / (next.x - x || 1)) / top
            const ends = [at(Math.max(from, x)), at(Math.min(to, next.x))]

            return Math.max(...ends) >= foot && Math.min(...ends) <= head
          }))

          return (runs ? 1 : 0) + (taken.some((label) => label.low === low && label.row === row && label.from < to && from < label.to) ? 2 : 0)
        }
        const spot = SPOTS.reduce((best, one) => (cost(one) < cost(best) ? one : best))

        taken.push({ from, to, ...spot })

        return { ...marker, ...spot }
      })
    },
    told(value, digits, most = false) {
      return value === null || value === undefined ? 'Unknown' : `${most ? 'at most ' : ''}${this.padded(value, digits)}`
    },
  },
}
</script>

<style lang="scss">
.deployment-timeline__charts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, max(380px, 40%)), 1fr));
  gap: 16px 32px;
  padding: 0 24px 16px;
}

.deployment-timeline__chart {
  min-width: 0;
}

.deployment-timeline__moments {
  thead th {
    white-space: normal !important;
  }

  tbody th {
    font-weight: 400;
  }

  td {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  th:first-child,
  td:first-child {
    padding-left: 24px !important;
  }

  th:last-child,
  td:last-child {
    padding-right: 24px !important;
  }
}
</style>
