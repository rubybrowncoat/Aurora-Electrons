<template>
  <div class="ship-weapons" :data-ship-weapons="ship.shipId">
    <ul v-if="ship.holds.length" class="ship-weapons__notes" aria-label="Holds on the whole ship">
      <li v-for="hold in holds" :key="hold.code" :data-hold="hold.code" :data-hold-scope="hold.scope"><v-icon small class="mr-1" aria-hidden="true">mdi-timer-sand</v-icon><span class="font-weight-medium">{{ hold.title }}.</span> {{ hold.text }}</li>
    </ul>
    <div v-if="ship.carrierMissing" class="caption text--secondary mb-2" data-carrier-missing>The save names a carrier for this ship but does not hold it. The game takes the ship as not docked, and so does this list.</div>
    <ul v-if="ship.shortages.length" class="ship-weapons__notes">
      <li v-for="row in ship.shortages" :key="row.missileId" :data-shortage="row.missileId">{{ count(row.readyLaunchers) }} ready launchers share {{ count(row.aboard) }} {{ row.name }} aboard.</li>
    </ul>
    <wide-table v-if="ship.groups.length" :label="`Weapons of ${ship.name}`">
      <table class="ship-weapons__table" :class="{ 'ship-weapons__table--missiles': missiles }" :aria-label="`Weapons of ${ship.name}`">
        <thead>
          <tr>
            <th scope="col" class="ship-weapons__state">State</th>
            <th scope="col" class="ship-weapons__weapon">Weapon</th>
            <th scope="col" class="ship-weapons__reason">Reason</th>
            <th scope="col" class="ship-weapons__control">Fire control</th>
            <th v-if="missiles" scope="col" class="ship-weapons__missile">Missile</th>
            <th scope="col">Attack target and order</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="group in ship.groups">
            <tr :key="group.key" data-weapon-group :data-weapon="group.weaponId" :data-state="group.state" :data-count="group.count" :data-reasons="group.reasons.map((reason) => reason.code).join(' ')">
              <td><state-mark :state="group.state" /></td>
              <td>
                <span v-if="group.name === null"><span v-if="group.count > 1" class="text-no-wrap">{{ count(group.count) }} × </span>Component not in the save <span class="text--secondary" :data-numbers="group.members.map((member) => member.number).join(' ')">{{ copiesText(group.members.map((member) => member.number)) }}</span></span>
                <template v-else><span v-if="group.count > 1" class="text-no-wrap">{{ count(group.count) }} × </span>{{ wholeName(group.name) }} <span class="text--secondary" :data-numbers="group.members.map((member) => member.number).join(' ')">{{ numbersOf(group.members).lead }}</span><span class="text-no-wrap"><span class="text--secondary mr-2">{{ numbersOf(group.members).last }}</span><page-link :to="linkTo.designedTech({ design: group.weaponId })" :name="group.name" data-link="weapon" /><v-btn v-if="group.lines.length > 1" class="ml-1" icon x-small :aria-label="`${opened === group.key ? 'Close' : 'Open'} the ${count(group.count)} weapons of this row`" :aria-expanded="String(opened === group.key)" data-group-toggle @click="opened = opened === group.key ? null : group.key"><v-icon small>{{ opened === group.key ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon></v-btn></span></template>
              </td>
              <td>
                <div v-for="reason in group.reasons" :key="reason.code">{{ reason.text }}<template v-if="reason.time">, {{ leftText(reason.time) }}</template></div>
                <span v-if="!group.reasons.length" class="text--secondary">—</span>
              </td>
              <td>
                <div v-for="control in group.controls" :key="control.key"><span :class="{ 'text--secondary': control.designId === null }">{{ control.designId === null ? control.name : wholeName(control.name) }}</span><template v-if="control.numbers.length"><span class="text--secondary">{{ `${tie}${splitCopies(control.numbers).lead}` }}</span><span class="text-no-wrap"><span class="text--secondary" :class="{ 'mr-2': control.designId !== null }">{{ splitCopies(control.numbers).last }}</span><page-link v-if="control.designId !== null" :to="linkTo.designedTech({ design: control.designId })" :name="control.name" data-link="control" /></span></template></div>
              </td>
              <td v-if="missiles">
                <span v-if="!group.missile" class="text--secondary">—</span>
                <span v-else-if="group.missile.id === null">None chosen</span>
                <template v-else>{{ group.missile.name === null ? 'Type not in the save' : wholeName(group.missile.name) }}<div class="ship-weapons__second" :data-aboard="group.missile.aboard">{{ group.missile.aboard === null ? 'Stock not known' : `${count(group.missile.aboard)} aboard` }}</div></template>
              </td>
              <td>
                <div v-for="target in group.targets" :key="target.key" :data-target="target.state" :data-order="target.order"><template v-if="group.targets.length > 1">{{ count(target.count) }} × </template>{{ group.targets.length > 1 ? inSentence(target.text) : target.text }}<template v-if="target.distanceKm !== null">, {{ count(target.distanceKm) }} km away</template><div class="ship-weapons__second">{{ target.orderText }}</div></div>
                <span v-if="!group.targets.length" class="text--secondary">—</span>
              </td>
            </tr>
            <tr v-if="opened === group.key" :key="`${group.key} members`" class="ship-weapons__members">
              <td />
              <td :colspan="missiles ? 5 : 4">
                <ul :aria-label="`Each ${group.name}`">
                  <li v-for="line in group.lines" :key="line.key" :data-members="line.numbers.join(' ')"><span class="font-weight-medium">{{ copiesText(line.numbers) }}</span><template v-if="memberText(line.member)">: {{ memberText(line.member) }}</template></li>
                </ul>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </wide-table>
    <div v-if="ship.unresolved" class="caption mt-2" :data-unresolved="ship.unresolved">{{ count(ship.unresolved) }} {{ ship.unresolved === 1 ? 'component not in the save, which may be a weapon' : 'components not in the save, which may be weapons' }}.</div>
    <div v-if="ship.unresolvedDamaged" class="caption mt-2" :data-unresolved-damaged="ship.unresolvedDamaged">{{ count(ship.unresolvedDamaged) }} destroyed {{ ship.unresolvedDamaged === 1 ? 'component not in the save, which may have been a weapon' : 'components not in the save, which may have been weapons' }}.</div>
    <div v-if="!ship.known" class="caption mt-2" data-ship-partial>The save does not hold the components of this ship, so its weapons are not known.</div>
    <div v-if="ship.stale" class="caption text--secondary mt-2" data-ship-stale>{{ count(ship.stale) }} {{ ship.stale === 1 ? 'assignment names a weapon' : 'assignments name weapons' }} damaged or no longer aboard.</div>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { linkTo } from '../../utilities/deep-links'
import { rangeText } from '../../utilities/math'
import { copiesText, holdText, inSentence, splitCopies, wholeName } from '../../utilities/readiness-view'
import PageLink from '../page/PageLink.vue'
import WideTable from '../page/WideTable.vue'
import StateMark from './StateMark.vue'

// Keeps the number of a fire control beside the last word of its name.
const TIE = '\u00A0'

// The weapons of one ship (`ship`, one of `fleetChecklist` of utilities/readiness-view.js): the holds on the whole ship, then a row for each group of equal weapons in one state, opened to the single weapons where they differ in fire control, target or time.
export default {
  name: 'ShipWeapons',
  components: { PageLink, StateMark, WideTable },
  mixins: [countFormat],
  props: {
    ship: { type: Object, required: true },
    // Whether the table has a column for missiles, as the tables beside it have.
    missiles: { type: Boolean, required: true },
  },
  data() {
    return { linkTo, opened: null, tie: TIE }
  },
  computed: {
    holds() {
      return this.ship.holds.map((hold) => ({ code: hold.code, scope: hold.scope, ...holdText(hold, this.span) }))
    },
  },
  methods: {
    copiesText,
    inSentence,
    splitCopies,
    wholeName,

    numbersOf(members) {
      return splitCopies(members.map(({ number }) => number))
    },

    leftText({ least, most, unknown }) {
      const known = least === null ? '' : `${rangeText(least, most, { format: this.spanFigure })} left`

      return unknown ? `${known ? `${known}, ` : ''}time left not known${known ? ` for ${this.count(unknown)}` : ''}` : known
    },

    memberText({ control, target, timed, secondsLeft }) {
      return [
        control.number === null ? '' : `${control.designId === null ? inSentence(control.name) : control.name} #${control.number}`,
        timed ? (secondsLeft === null ? 'time left not known' : `${this.span(secondsLeft)} left`) : '',
        target ? `${inSentence(target.text)}${target.distanceKm === null ? '' : `, ${this.count(target.distanceKm)} km away`}` : '',
        target ? inSentence(target.orderText) : '',
      ].filter(Boolean).join('; ')
    },
  },
}
</script>

<style lang="scss" scoped>
.ship-weapons {
  font-size: calc(13px * var(--ae-font-scale));

  .ship-weapons__notes {
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
  }

  .ship-weapons__table {
    width: 100%;
    min-width: 760px;
    border-collapse: collapse;
    table-layout: fixed;
    font-variant-numeric: tabular-nums;

    th {
      padding: 8px;
      font-weight: 500;
      font-size: calc(12px * var(--ae-font-scale));
      color: var(--ae-muted);
      text-align: left;
    }

    td {
      padding: 8px;
      border-top: 1px solid var(--ae-border);
      vertical-align: top;
      overflow-wrap: break-word;
    }
  }

  // The widths are fixed, so that the columns stand in one place on every ship of the list.
  .ship-weapons__table--missiles {
    min-width: 1000px;

    .ship-weapons__weapon {
      width: 21%;
    }

    .ship-weapons__reason {
      width: 15%;
    }

    .ship-weapons__control {
      width: 19%;
    }
  }

  .ship-weapons__state {
    width: calc(100px * var(--ae-font-scale));
  }

  .ship-weapons__weapon,
  .ship-weapons__control {
    width: 26%;
  }

  .ship-weapons__reason {
    width: 18%;
  }

  .ship-weapons__missile {
    width: 22%;
  }

  .ship-weapons__second {
    font-size: calc(12px * var(--ae-font-scale));
    color: var(--ae-muted);
  }

  .ship-weapons__members {
    td {
      padding-top: 0;
      border-top: 0;
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
  }
}
</style>
