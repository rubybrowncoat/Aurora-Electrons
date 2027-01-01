<template>
  <div class="attack-equipment">
    <div class="caption" data-attack-fit>{{ fit.shipClass.ClassName }} · Known weapon designs: {{ view.mounts.length }} · Known fire control designs: {{ view.controls.length }}</div>
    <div v-if="fit.components.some(part => !part.design)" class="caption warning--text">Some component designs are unknown. The weapon and fire control counts may be incomplete.</div>
    <div v-if="!fit.ship" class="caption text--secondary">A class gives the fitted equipment, not its condition, current charge or stock.</div>
    <details v-if="view.mounts.length || view.controls.length" data-attack-weapons>
      <summary>Weapons and fire controls</summary>
      <div class="armour-ledger">
        <table>
          <thead><tr><th>Weapon</th><th>Working / fitted</th><th>Shots</th><th>Damage</th><th>Range (km)</th></tr></thead>
          <tbody>
            <tr v-for="part in view.mounts" :key="part.id">
              <td>{{ part.design.Name }}<div class="caption text--secondary">{{ part.profile.label }} · {{ part.profile.role }}</div><div v-if="part.turretWeapon" class="caption text--secondary">Turret weapon: {{ part.turretWeapon.Name }}</div><div v-if="part.design.ArmourRetardation > 0" class="caption text--secondary">Retardation: {{ part.design.ArmourRetardation }}</div></td>
              <td>{{ number(part.working) }} / {{ number(part.mounted) }}</td><td>{{ number(part.shots) }}</td><td>{{ number(part.design.DamageOutput) }}</td><td>{{ number(part.rangeKm) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="view.controls.length" class="attack-subhead">Fire controls</div>
      <div v-for="part in view.controls" :key="part.id" class="attack-line">{{ part.design.Name }} · {{ number(part.working) }} / {{ number(part.mounted) }} working · Tracking {{ number(part.design.TrackingSpeed) }} km/s · Range {{ number(part.rangeKm) }} km</div>
      <template v-if="fit.ship">
        <div v-if="!fit.assignments.length" class="caption">No weapons assigned to fire controls.</div>
        <div v-else class="armour-ledger">
          <table>
            <thead><tr><th>Mount</th><th>Control</th><th>Open fire</th><th>PD mode</th></tr></thead>
            <tbody><tr v-for="(row, index) in assignmentRows" :key="index"><td>{{ row.mount }}</td><td>{{ row.control }}</td><td>{{ row.order }}</td><td>{{ row.mode }}</td></tr></tbody>
          </table>
        </div>
        <div class="caption">{{ fit.recharges.length ? 'Recharge or reload remaining' : 'No recharge or reload timers recorded.' }}</div>
        <div v-for="(item, index) in fit.recharges" :key="`charge-${index}`" class="body-2">{{ name(item.WeaponID) }} #{{ item.WeaponNumber }}: {{ number(item.RechargeRemaining) }} {{ chargeUnit(item.WeaponID) }}</div>
      </template>
    </details>
    <details v-if="rounds.length || fit.chosen.length || view.payloads.length" data-attack-ordnance>
      <summary>{{ fit.ship ? 'Ammunition aboard' : 'Planned ammunition' }}</summary>
      <div v-if="rounds.length || view.payloads.length" class="armour-ledger">
        <table>
          <thead><tr><th>Missile</th><th>{{ fit.ship ? 'Aboard' : 'Planned' }}</th><th>Speed (km/s)</th><th>Warhead</th></tr></thead>
          <tbody>
            <tr v-for="item in view.payloads" :key="item.row.MissileID">
              <td>{{ item.row.Name }}<div class="caption text--secondary">{{ item.profile.label }} · {{ item.profile.role }}</div><div v-if="item.row.SecondStageID > 0" class="caption text--secondary">Second stage: {{ item.row.NumSS }} × {{ missileName(item.row.SecondStageID) }}</div></td>
              <td>{{ amount(item.row.MissileID) }}</td><td>{{ number(item.row.Speed) }}</td><td>{{ number(item.row.WarheadStrength) }}</td>
            </tr>
            <tr v-for="(item, index) in missingRounds" :key="`unknown-${index}`">
              <td>Unknown missile {{ item.MissileID }}</td><td>{{ number(item.Amount) }}</td><td>Unknown</td><td>Unknown</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="caption">No ammunition aboard.</div>
      <div v-if="fit.chosen.length" class="attack-subhead">Launcher assignments</div>
      <div v-for="(item, index) in fit.chosen" :key="`launcher-${index}`" class="attack-line">{{ name(item.WeaponID) }} #{{ item.WeaponNum }}: {{ missileName(item.MissileID) }}</div>
    </details>
    <div v-else-if="fit.ship" class="caption">No ammunition aboard.</div>
    <details v-if="sensors.length" data-attack-sensors>
      <summary>Active sensors</summary>
      <div v-if="fit.ship" class="body-2">Active switch: {{ fit.ship.ActiveSensorsOn === 1 ? 'On' : fit.ship.ActiveSensorsOn === 0 ? 'Off' : 'Unknown' }} · Maximum resolution: {{ number(fit.ship.MaxActiveResolution) }} · Sensor delay: {{ number(fit.ship.SensorDelay) }} s</div>
      <div class="armour-ledger" tabindex="0" role="region" aria-label="Active sensor designs">
        <table>
          <thead><tr><th>Sensor</th><th>Working / fitted</th><th>Range (km)</th><th>Resolution</th><th>ECCM</th></tr></thead>
          <tbody>
            <tr v-for="part in sensors" :key="part.id">
              <td>{{ name(part.id) }}</td><td>{{ number(part.working) }} / {{ number(part.mounted) }}</td><td>{{ Number.isFinite(part.design.MaxSensorRange) ? count(part.design.MaxSensorRange, 2) : 'Unknown' }}</td><td>{{ number(part.design.Resolution) }}</td><td>{{ number(part.design.ECCM) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
    <details data-attack-condition>
      <summary>Equipment and crew</summary>
      <template v-if="fit.ship">
        <div class="body-2">Crew morale: {{ number(fit.ship.CrewMorale) }} · Fire delay: {{ number(fit.ship.FireDelay) }} s · Sensor delay: {{ number(fit.ship.SensorDelay) }} s</div>
        <div v-for="person in fit.officers" :key="person.CommanderID" class="body-2">{{ posts[person.CommandType] || `Post ${person.CommandType}` }}: {{ person.Name }}{{ bonuses(person) }}</div>
        <div v-if="!fit.officers.length" class="caption">No serving officers recorded.</div>
        <div v-for="(acid, index) in fit.acid" :key="index" class="body-2">Acid: {{ acid.ArmourColumn === 0 ? 'inside' : `column ${acid.ArmourColumn}` }}, {{ number(acid.RemainingDamage) }} points left</div>
      </template>
      <div v-if="!fit.components.length" class="caption">The save gives no equipment list for this class.</div>
      <div v-else class="armour-ledger">
        <table>
          <thead><tr><th>Component</th><th>Fitted</th><th>Working</th><th>HTK</th></tr></thead>
          <tbody><tr v-for="part in fit.components" :key="part.id"><td>{{ name(part.id) }}</td><td>{{ number(part.mounted) }}</td><td>{{ number(part.working) }}</td><td>{{ number(part.design?.HTK) }}</td></tr></tbody>
        </table>
      </div>
    </details>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { attackFit } from '../../utilities/attack-scenario'
import { POSTS } from '../../utilities/commanders'
import { MODE_NAMES } from '../../utilities/defence-view'
import { separatedNumber } from '../../utilities/math'

const BONUS = { 7: 'Carrier operations', 21: 'Tactical', 28: 'Engineering', 39: 'Light tactical' }

export default {
  name: 'AttackEquipment',
  mixins: [countFormat],
  props: { fit: { type: Object, required: true } },
  data: () => ({ posts: POSTS }),
  computed: {
    view() { return attackFit(this.fit) },
    sensors() { return this.fit.components.filter((part) => part.design?.ComponentTypeID === 24) },
    rounds() { return this.fit.ship ? this.fit.stock : this.fit.classLoadout },
    missingRounds() { return this.rounds.filter((item) => !this.fit.missiles.some((row) => row.MissileID === item.MissileID)) },
    assignmentRows() {
      const controls = new Map(this.fit.controls.map((row) => [`${row.FCTypeID}:${row.FCNum}`, row]))

      return this.fit.assignments.map((item) => {
        const link = controls.get(`${item.FCTypeID}:${item.FCNum}`)

        return { mount: `${this.name(item.WeaponID)} #${item.WeaponNum}`, control: `${this.name(item.FCTypeID)} #${item.FCNum}`, order: link?.OpenFire === 1 ? 'Yes' : link?.OpenFire === 0 ? 'No' : 'Unknown', mode: MODE_NAMES[link?.PointDefenceMode] ?? 'Unknown' }
      })
    },
  },
  methods: {
    number(value) { return Number.isFinite(value) ? separatedNumber(value, this.separator) : 'Unknown' },
    name(id) { return this.view.equipment.get(id)?.design?.Name || `Unknown component ${id}` },
    missileName(id) {
      if (id === 0) return 'Unassigned'
      if (id == null) return 'Unknown missile'

      return this.fit.missiles.find((row) => row.MissileID === id)?.Name || `Unknown missile ${id}`
    },
    amount(id) {
      const row = this.rounds.find((item) => item.MissileID === id)

      return row ? this.number(row.Amount) : 0
    },
    chargeUnit(id) {
      const design = this.view.equipment.get(id)?.design

      return design?.BeamWeapon ? 'power' : design ? 's' : '(unit unknown)'
    },
    bonuses(person) {
      return person.bonuses.filter((row) => BONUS[row.BonusID]).map((row) => ` · ${BONUS[row.BonusID]} ${row.BonusValue}`).join('')
    },
  },
}
</script>
