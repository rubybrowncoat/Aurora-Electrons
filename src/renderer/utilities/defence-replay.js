import { attackOrderRows, prepareAttackPlan } from './attack-plan'
import { SHIP_FIELDS } from './attack-scenario'
import { ADDED_CONTROLS } from './pd-capacity'

export const sameDefenceScope = (offer, scope) => ['GameID', 'RaceID', 'GameTime', 'generation', 'campaignId', 'branchId', 'spy'].every((key) => offer[key] === scope[key])

// Translate physical copy numbers, never table positions. Use the same attacker, motion, contact assumptions and supporting fire for both trials.
export const defencePair = (scenario, orders, offer) => {
  const fit = scenario.target?.basis?.fit
  if (!fit?.ship || !sameDefenceScope(offer, scenario.scope) || fit.ship.ShipID !== offer.ship || fit.ship.FleetID !== offer.fleet) return { problem: 'The selected defender has changed. Open the ship again from Weapon Readiness.' }
  const defender = scenario.target
  if (defender.mounts.length || defender.armourOrigin === 'assumed' || SHIP_FIELDS.some(({ key }) => defender.origins[key] === 'assumed' || (defender.values[key] === null && defender.original[key] !== null))) return { problem: 'The defence comparison requires the saved hull, damage and equipment. Clear the changes to the target.' }
  const { slots, controls } = offer.changes
  const added = new Set(Object.values(ADDED_CONTROLS))
  if (slots.some((slot) => added.has(slot.controlId)) || controls.some((row) => added.has(row.id))) return { problem: 'An added fire control has no range or tracking speed. Choose an installed control in Weapon Readiness to compare these assignments.' }
  const target = { ...orders.target, slots: [], controls: [] }
  const rows = attackOrderRows(scenario.target, 'target', target)
  if (rows.problem) return { problem: rows.problem }
  const a = prepareAttackPlan(scenario, { ...orders, target })
  if (!a.plan) return a
  const byWeapon = new Map(slots.map((slot) => [`${slot.weaponId}:${slot.number}`, slot]))
  const byControl = new Map(controls.map((row) => [`${row.id}:${row.number}`, row.mode]))
  const proposed = { ...target }
  proposed.slots = rows.slots.map(({ key }) => {
    const edit = byWeapon.get(key)
    if (!edit) return {}
    byWeapon.delete(key)
    return { control: edit.controlId === null ? '' : `${edit.controlId}:${edit.controlNumber}` }
  })
  proposed.controls = rows.controls.map(({ key, saved }) => {
    if (!byControl.has(key)) return {}
    const role = byControl.get(key)
    byControl.delete(key)
    if (!role || !saved) return { role }

    return { role, precedence: saved.PointDefencePriority, concentration: saved.PDFireConcentration }
  })
  if (byWeapon.size || byControl.size) return { problem: 'A proposed assignment no longer matches the ship. Check its working weapons and controls in Weapon Readiness.' }
  const b = prepareAttackPlan(scenario, { ...orders, target: proposed })

  return { ...b, baseline: a.plan }
}

// Count resolved rolls, not allocation events. The surviving warheads are those that reached this target's strike test, before accuracy and diversion.
export const defensiveFire = ({ events, ships }) => {
  const target = ships[1].id
  const totals = { shots: 0, misses: 0, decoys: 0, kills: 0, surplus: 0, warheads: 0, landed: 0 }
  for (const event of events) {
    if (event.type === 'impact-salvo' && event.linkedShipId === target) {
      totals.warheads += event.warheads
      totals.landed += event.landed
    }
    if (event.actor !== target) continue
    if (event.type === 'defence-kill') totals.kills++
    if (event.type === 'defence-miss') totals.misses++
    if (event.type === 'defence-decoy') totals.decoys++
    if (event.type === 'defence-overkill') totals.surplus++
  }
  totals.shots = totals.misses + totals.decoys + totals.kills + totals.surplus

  return totals
}
