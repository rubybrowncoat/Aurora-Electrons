<template>
  <div class="ship-defence" :data-ship-defence="ship.shipId">
    <ul class="ship-defence__findings" aria-label="What limits the point defence">
      <li v-for="finding in findings" :key="finding.code" :data-finding="finding.code" :data-count="finding.count"><v-icon small class="mr-1" :color="finding.color" aria-hidden="true">{{ finding.icon }}</v-icon>{{ finding.text }}</li>
      <li v-for="row in ship.invalid" :key="row.key" :data-invalid="row.reason" :data-numbers="row.numbers.join(' ')" class="text--secondary">{{ row.name }} {{ copiesText(row.numbers) }}: {{ inSentence(row.text) }}</li>
      <li v-if="ship.unresolvedDamaged" :data-unresolved-damaged="ship.unresolvedDamaged" class="text--secondary">{{ count(ship.unresolvedDamaged) }} destroyed {{ ship.unresolvedDamaged === 1 ? 'component is not in the save, so capacity without damage is not known' : 'components are not in the save, so capacity without damage is not known' }}.</li>
      <li v-if="!ship.known" :data-limit="ship.stored.limit" class="text--secondary">{{ ship.stored.limitText }}</li>
    </ul>
    <template v-if="ship.known">
      <wide-table :label="`Point defence shots of ${ship.name} in one pass`" class="ship-defence__figures">
        <table class="ship-defence__table" :aria-label="`Point defence shots of ${ship.name} in one pass`">
          <thead>
            <tr>
              <th scope="col">Shots in one pass</th>
              <th scope="col" class="text-right">Possible</th>
              <th scope="col" class="text-right">Assigned in the save</th>
              <th v-if="assumption" scope="col" class="text-right" data-hypothetical><v-chip x-small outlined color="warning">Hypothetical</v-chip></th>
            </tr>
          </thead>
          <tbody v-for="group in shotGroups" :key="group[0].key" :class="{ 'ship-defence__group': group[0].key === 'loss' }">
            <tr v-for="row in group" :key="row.key" :data-row="row.key" :data-part="row.part ? '' : null">
              <th scope="row" :class="{ 'ship-defence__part': row.part, 'font-weight-medium': !row.part }">{{ row.label }}<div v-if="row.key === 'loss'" class="ship-defence__second" :data-limit="ship.stored.limit">{{ ship.stored.limitText }}</div></th>
              <td class="text-right" data-column="possible"><defence-figure v-if="row.possible" :figure="row.possible" /><div v-if="row.damaged" class="ship-defence__second" data-designed><defence-figure :figure="ship.designed" /> without damage</div><span v-if="!row.possible" class="text--secondary">—</span></td>
              <td class="text-right" data-column="stored"><defence-figure :figure="row.stored" /></td>
              <td v-if="assumption" class="text-right" data-column="assumed"><defence-figure :figure="row.assumed" /></td>
            </tr>
          </tbody>
          <tbody class="ship-defence__group">
            <tr><th scope="rowgroup" :colspan="assumption ? 4 : 3" class="ship-defence__heading">Weapons</th></tr>
            <tr data-row="weapons">
              <th scope="row">On a fire control</th>
              <td class="text-right" data-column="possible"><defence-figure :figure="ship.stored.assignable" /><div v-if="ship.stored.assignable.value !== ship.stored.working.value" class="ship-defence__second" data-working>of <defence-figure inline :figure="ship.stored.working" /> working</div></td>
              <td class="text-right" data-column="stored"><defence-figure :figure="ship.stored.onControl" /></td>
              <td v-if="assumption" class="text-right" data-column="assumed"><defence-figure :figure="assumption.onControl" /></td>
            </tr>
            <tr data-row="unassigned">
              <th scope="row">Without a fire control</th>
              <td class="text-right text--secondary">—</td>
              <td class="text-right" data-column="stored"><defence-figure :figure="ship.stored.unassigned" /></td>
              <td v-if="assumption" class="text-right" data-column="assumed"><defence-figure :figure="assumption.unassigned" /></td>
            </tr>
          </tbody>
        </table>
      </wide-table>
      <div class="caption text--secondary mt-2">Current charge excludes weapons still recharging. Available shots also exclude ship-wide holds, before any check of targets, range or chance to hit. {{ holds[ship.hold] }}</div>
      <template v-if="assumption">
        <div class="caption mt-2" data-assumed-notes>Hypothetical: {{ assumption.notes.length ? assumption.notes.join('; ') : 'no assumed assignment is possible' }}. {{ assumption.possible.value === null ? '' : `${count(assumption.possible.value)} shots are possible then.` }}</div>
        <ul v-if="assumption.refused.length" class="ship-defence__refused" aria-label="Assumed assignments not possible">
          <li v-for="row in assumption.refused" :key="row.key" :data-refused="row.reason" :data-numbers="row.numbers.join(' ')"><v-icon small class="mr-1" color="warning" aria-hidden="true">mdi-alert-outline</v-icon>{{ row.name }} {{ copiesText(row.numbers) }} {{ row.reason === 'restore-occupied' ? 'unassigned' : 'unchanged' }}: {{ row.text }}.</li>
        </ul>
      </template>
      <div v-if="ship.ciwsDesigned" class="caption text--secondary mt-2" data-ciws>CIWS: {{ count(ship.ciwsShots) }}<template v-if="ship.ciwsShots !== ship.ciwsDesigned"> of {{ count(ship.ciwsDesigned) }}</template> shots for this ship alone, separate from beam fire control totals.</div>
      <template v-if="ship.controls.length || ship.missing.length">
        <div class="font-weight-medium mt-4" data-controls-heading>Fire controls in the save</div>
        <wide-table :label="`Beam fire controls of ${ship.name}`">
          <table class="ship-defence__table" :aria-label="`Beam fire controls of ${ship.name}`">
            <thead>
              <tr>
                <th scope="col">Fire control</th>
                <th scope="col">Point defence mode</th>
                <th scope="col" class="text-right">Shots per target</th>
                <th scope="col" class="text-right">Priority</th>
                <th scope="col" class="text-right">Weapons</th>
                <th scope="col" class="text-right">Shots</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="control in ship.controls" :key="control.key" :data-control="control.key" :data-mode="control.mode" :data-weapons="control.weapons.value">
                <td>{{ control.name }} <span class="text--secondary">#{{ control.number }}</span><page-link :to="linkTo.designedTech({ design: control.id })" :name="control.name" class="ml-1" /><div v-if="control.single" class="ship-defence__second">Serves one weapon</div></td>
                <td>{{ control.modeText || 'Not in the save' }}</td>
                <td class="text-right">{{ control.capText || '—' }}</td>
                <td class="text-right">{{ control.priority === null ? '—' : control.priority }}</td>
                <td class="text-right"><defence-figure :figure="control.weapons" /></td>
                <td class="text-right"><defence-figure :figure="control.shots" /></td>
              </tr>
              <tr v-for="control in ship.missing" :key="`missing ${control.id}`" :data-control-missing="control.id" :data-numbers="control.numbers.join(' ')" :data-weapons="control.weapons">
                <td>Design not in the save <span class="text--secondary">{{ copiesText(control.numbers) }}</span></td>
                <td class="text--secondary">Not known</td>
                <td class="text-right">—</td>
                <td class="text-right">—</td>
                <td class="text-right">{{ count(control.weapons) }}</td>
                <td class="text-right text--secondary">Not known</td>
              </tr>
            </tbody>
          </table>
        </wide-table>
      </template>
      <v-btn v-if="ship.weapons.length" small text class="mt-3" :aria-expanded="String(assuming)" data-assume-toggle @click="assuming = !assuming"><v-icon small left>{{ assuming ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon>Assume other assignments</v-btn>
      <assumed-defence v-if="assuming" :ship="ship" :assumed="assumed" :outcome="assumption" @assume="$emit('assume', $event)" />
    </template>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { linkTo } from '../../utilities/deep-links'
import { assumedDefence } from '../../utilities/defence-view'
import { copiesText, inSentence } from '../../utilities/readiness-view'
import PageLink from '../page/PageLink.vue'
import WideTable from '../page/WideTable.vue'
import AssumedDefence from './AssumedDefence.vue'
import DefenceFigure from './DefenceFigure.vue'

const FINDINGS = Object.freeze({
  spare: { icon: 'mdi-information-outline', color: null, text: (count) => `${count} ${count === '1' ? 'weapon has' : 'weapons have'} no fire control, and nothing is lost by it.` },
  'no-mode': { icon: 'mdi-information-outline', color: null, text: (count) => `${count} ${count === '1' ? 'shot is' : 'shots are'} on fire controls in no point defence mode.` },
  incompatible: { icon: 'mdi-alert-outline', color: 'warning', text: (count) => `${count} ${count === '1' ? 'weapon is' : 'weapons are'} assigned to the wrong kind of fire control.` },
  unknown: { icon: 'mdi-help-circle-outline', color: null, text: (count) => `The assignment of ${count} ${count === '1' ? 'weapon' : 'weapons'} is not known, so what is lost is not either.` },
})

// The point defence of one ship (`ship`, one of `fleetDefence` of utilities/defence-view.js): what is possible against what the save assigns, what limits it, its fire controls with their settings, and what `assumed` would give in a column of its own.
export default {
  name: 'ShipDefence',
  components: { AssumedDefence, DefenceFigure, PageLink, WideTable },
  mixins: [countFormat],
  props: {
    ship: { type: Object, required: true },
    assumed: { type: Object, required: true },
  },
  data() {
    return { copiesText, inSentence, linkTo, assuming: false, holds: { docked: 'The ship is in a hangar.', 'sensor-delay': 'Sensor delay currently prevents defensive fire.', 'carrier-unknown': 'The carrier is missing from the save.', morale: 'Crew morale is zero.' } }
  },
  computed: {
    // Worked out here, so that a change of it touches this ship alone.
    assumption() {
      return assumedDefence(this.ship, this.assumed)
    },

    findings() {
      return this.ship.findings.map(({ code, count, atLeast }) => ({ code, count, icon: FINDINGS[code].icon, color: FINDINGS[code].color, text: `${atLeast ? 'At least ' : ''}${FINDINGS[code].text(this.count(count))}` }))
    },

    // The shots assigned with the parts they are made of, then what is lost, which is no part of them.
    shotGroups() {
      const { designed, stored } = this.ship
      const { assumption } = this
      const row = (key, label, pick, possible = null) => ({ key, label, possible, part: false, damaged: false, stored: pick(stored), assumed: assumption && pick(assumption) })

      return [
        [{ ...row('assigned', 'All beam weapons', ({ shots }) => shots.assigned, stored.possible), damaged: designed.value !== stored.possible.value },
          ...[row('arrival', 'As missiles arrive', ({ shots }) => shots.arrival), row('area', 'In area defence', ({ shots }) => shots.area), row('noMode', 'In no point defence mode', ({ shots }) => shots.noMode)].map((part) => ({ ...part, part: true }))],
        [row('loss', 'Lost for want of assignments', ({ loss }) => loss)],
        [row('charged', 'Point defence at current charge', ({ charged }) => charged), row('available', 'Available now', ({ available }) => available)],
      ]
    },
  },
}
</script>

<style lang="scss" scoped>
.ship-defence {
  font-size: calc(13px * var(--ae-font-scale));

  .ship-defence__findings {
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
  }

  .ship-defence__refused {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }

  .ship-defence__table {
    width: 100%;
    min-width: 640px;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;

    th,
    td {
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;

      &.text-right {
        text-align: right;
      }
    }

    thead th {
      font-weight: 500;
      font-size: calc(12px * var(--ae-font-scale));
      color: var(--ae-muted);
    }

    tbody th {
      font-weight: 400;
    }

    tbody th,
    tbody td {
      border-top: 1px solid var(--ae-border);
    }

    .ship-defence__part {
      padding-left: 28px;
    }

    .ship-defence__heading {
      padding-top: 14px;
      font-weight: 500;
    }

    .ship-defence__group tr:first-child > * {
      border-top: 2px solid var(--ae-border);
    }
  }

  // Label and two columns fit a section of half the page's width.
  .ship-defence__figures {
    max-width: 860px;

    .ship-defence__table {
      min-width: 480px;
    }

    thead .text-right {
      width: 150px;
    }
  }

  .ship-defence__second {
    font-size: calc(12px * var(--ae-font-scale));
    color: var(--ae-muted);
  }
}
</style>
