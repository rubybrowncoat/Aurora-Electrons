import { ATTACK_MOUNTS } from './attack-mounts'
import { ATTACK_PAYLOADS } from './attack-payloads'
import { editableFields } from './attack-scenario'

const stops = {
  cancelled: 'The run was cancelled.',
  pending: 'The last increment ended with unresolved salvos, burns or hits.',
  'work-limit': 'The encounter reached its work limit. Try fewer increments or fewer rounds.',
  'missing-roll': 'The supplied rolls ran out.',
  'invalid-roll': 'The next supplied roll falls outside the required range.',
  'invalid-die': 'The inputs give an invalid roll range.',
  'invalid-scenario': 'The attack inputs are incomplete or invalid.',
  'no-increments': 'There are no firing opportunities in the schedule.',
  'participant-scope': 'A ship or class does not belong to this game and race.',
  'participant-id': 'Each ship needs a distinct positive number.',
  'support-system': 'A supporting ship is in a different system.',
  'ship-already-destroyed': 'A participating ship was already destroyed.',
  'unconfirmed-loadout': 'The equipment list is not confirmed as complete.',
  'working-copies': 'The number working must be known and cannot exceed the number fitted.',
  'missing-bearing': 'A range alone cannot establish the bearing for this encounter.',
  'missing-position': 'The starting positions do not establish the specified range.',
  'acid-order': 'The order of existing burns on different ships is unknown or ambiguous.',
  'unknown-damage-chart': 'The damage chart is unknown. Internal damage remains unresolved.',
  'unknown-chart-maximum': 'The damage chart has no known maximum roll.',
  'unknown-chart-threshold': 'A component has no known damage chart threshold.',
  'unknown-electronic-threshold': 'A component has no known electronic damage threshold.',
  'incomplete-damage-chart': 'No component covers this damage roll. The chart is incomplete.',
  'empty-crewed-ship': 'There is no crew aboard a ship that needs crew.',
  'armour-pattern': 'The hit is too large to resolve its armour pattern.',
  'mount-profile': 'The weapon flags do not match the selected mount.',
  'payload-profile': 'The warhead and flight figures do not match the selected payload.',
  'mount-range': 'The specified range does not match the weapon design.',
  'repair-undamaged': 'The repair queue includes an undamaged component.',
  'stage-cycle': 'The missile stages form a loop.',
  'invalid-stage': 'The next missile stage has no valid design or count.',
  'duplicate-slot': 'A weapon slot has more than one assignment.',
  'duplicate-control': 'A fire control has more than one order.',
  'duplicate-component': 'The same component design occurs twice in the fit.',
  'conflicting-order': 'Two mounts give the same fire control different orders.',
  'conflicting-payload': 'The same missile design has conflicting specifications.',
  'conflicting-stock': 'The launchers disagree on how many rounds are aboard.',
  'incompatible-control': 'The assigned fire control cannot direct this weapon.',
  'invalid-control': 'The assigned fire control is missing or unavailable.',
}

export const attackReason = (reason) => {
  if (!reason) return ''
  if (Object.hasOwn(stops, reason)) return stops[reason]
  const field = reason.replace(/^(unknown|missing|invalid)-/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('-', ' ').toLowerCase().replace(/\b(htk|sto|msp|ecm|eccm|em|ciws|npr|pd|id)\b/g, (word) => word.toUpperCase())

  return `Missing or invalid input: ${field}.`
}

const fixedTests = {
  'direct-maintenance': ['=', 5],
  'defence-discrimination': ['≤', 5],
  'internal-station': ['=', 1],
  'recovery-officer': ['=', 1],
}

export const attackRollTest = (draw) => {
  if (fixedTests[draw.tag]) return fixedTests[draw.tag]
  if (draw.tag === 'defence-decoy-index') return null
  if (draw.tag === 'hull-intensity' || draw.tag === 'hull-retardation') return ['<', draw.threshold]
  if (draw.tag === 'impact-diversion' || draw.tag === 'internal-resistance') return ['>', draw.threshold]
  if (draw.tag === 'recovery-armour-roll' || draw.tag === 'recovery-component-roll') return ['≤', Math.floor(draw.threshold)]
  const threshold = draw.threshold ?? draw.chance

  return threshold == null ? null : ['≤', threshold]
}

const mountLabels = new Map(ATTACK_MOUNTS.map(({ value, text }) => [value, text]))
const payloadLabels = new Map(ATTACK_PAYLOADS.map(({ value, text }) => [value, text]))
export const assumedArmament = (actors) => {
  const rows = []
  for (const { label, side } of actors) {
    for (const [index, mount] of side.mounts.entries()) {
      const fields = editableFields(mount).map(({ label, key }) => ({ label, value: mount[key] }))
      rows.push({ ship: label, number: index + 1, weapon: mountLabels.get(mount.kind), payload: payloadLabels.get(mount.payload), fields })
    }
  }

  return rows
}

const roles = ['Firing ship', 'Target ship', 'Supporting ship']
const actorsFor = (plan, replay) => {
  const actors = new Map()
  const sides = [plan.scenario.attacker, plan.scenario.target, ...(plan.options.support ?? []).map(({ side }) => side)]
  const settings = [plan.options.attacker, plan.options.target, ...(plan.options.support ?? []).map(({ inputs }) => inputs)]
  for (const [index, side] of sides.entries()) {
    const inputs = settings[index] ?? {}
    const state = replay.ships[index]
    const fit = side.basis?.fit
    const id = state?.id ?? inputs.ship?.ShipID ?? fit?.ship?.ShipID ?? index + 1
    const role = roles[index] ?? `Support ${index - 1}`
    const name = state?.ship.ShipName || fit?.ship?.ShipName || fit?.shipClass?.ClassName
    const label = name ? `${role}: ${name}` : role
    const parts = new Map()
    const lines = new Map()
    const types = new Map()
    const missiles = new Map()
    const stock = new Map()
    for (const part of state?.components ?? []) {
      parts.set(part.id, part.design?.Name)
      types.set(part.id, part.design?.ComponentTypeID)
    }
    for (const line of inputs.components ?? fit?.components ?? []) lines.set(line.id, line)
    for (const design of inputs.missiles ?? fit?.missiles ?? []) missiles.set(design.MissileID, design.Name)
    for (const row of inputs.stock ?? fit?.stock ?? []) stock.set(row.MissileID, 0)
    for (const [i, mount] of side.mounts.entries()) {
      const spec = inputs.mounts?.[i]
      const weapon = spec?.weapon?.SDComponentID ?? -(2 * i + 1)
      const control = spec?.control?.SDComponentID ?? -(2 * i + 2)
      if (mount.kind !== 'sto') {
        if (!parts.get(weapon)) parts.set(weapon, mountLabels.get(mount.kind))
        if (spec?.line) lines.set(weapon, spec.line)
        if (!parts.get(control)) parts.set(control, 'Fire control')
        if (spec?.controlLine && !lines.has(control)) lines.set(control, spec.controlLine)
      }
      if (spec?.missile) {
        const payload = payloadLabels.get(mount.payload)
        missiles.set(spec.missile.MissileID, spec.missile.Name || (payload && `${payload} · mount ${i + 1}`))
        if (spec.missile.SecondStageID && !missiles.get(spec.missile.SecondStageID)) missiles.set(spec.missile.SecondStageID, `Second stage · mount ${i + 1}`)
        stock.set(spec.missile.MissileID, 0)
      }
    }
    for (const row of state?.stock ?? []) stock.set(row.MissileID, row.Amount)
    const damage = Object.hasOwn(inputs, 'damage') ? inputs.damage : side.values.damage
    const shields = Object.hasOwn(inputs.ship ?? {}, 'CurrentShieldStrength') ? inputs.ship.CurrentShieldStrength : side.values.shields
    const spending = { assigned: 0, power: 0, ciws: 0, rounds: 0, interceptors: 0, decoys: 0, kills: 0 }
    actors.set(id, { id, label, side, state, parts, missiles, types, lines, stock: Array.from(stock), damage, shields, spending })
  }

  return actors
}

// Draw counts are cursors, not links to a single roll. Several warheads can roll before one result, and a stopped decision can leave a tail of rolls.
export const attackChronology = (plan, replay) => {
  const actors = actorsFor(plan, replay)
  const salvos = new Map()
  for (const s of plan.options.salvos ?? []) salvos.set(s.id, { origin: s.origin, design: s.design.MissileID, name: s.design.Name, targetType: s.targetType })
  const sequence = []
  const hits = []
  const burns = new Map()
  const totals = { direct: 0, warheads: 0, resolved: 0, burns: 0 }
  let draw = 0
  let first = -1
  let visits = []
  const append = (entry) => {
    const key = entry.type ?? entry.tag
    if (first < 0 && key.startsWith('hull-') && key !== 'hull-acid-tick') first = sequence.length
    sequence.push(entry)
  }
  const closeHit = (event, partial) => {
    const { actor, time } = sequence[first]
    const hit = { first, last: sequence.length - 1, actor, time, shields: actors.get(actor).shields, event, visits, partial }
    // Acid changes the grid before collected fire. Only its combined internal damage goes through the later hit record.
    if (event && event.weapon == null && event.missileType == null) {
      const burn = burns.get(actor)
      if (burn?.time === time) {
        hit.gridStart = burn.first
        hit.shields = burn.shields
        hit.visits = burn.visits
        hit.event = { ...event, damage: burn.absorbed + event.damage, absorbed: burn.absorbed, newBreaches: burn.newBreaches, throughBreach: burn.throughBreach, alreadyInside: burn.alreadyInside }
        sequence[hit.last] = hit.event
        burns.delete(actor)
      }
    }
    hits.push(hit)
    visits = []
    first = -1
  }
  for (const event of replay.events) {
    while (draw < event.draws) append(replay.draws[draw++])
    append(event)
    const spent = actors.get(event.actor)?.spending
    if (spent) {
      if (event.type === 'defence-assigned') spent.assigned++
      if (event.type === 'defence-spent') spent.power += event.power
      if (event.type === 'defence-ciws-spent') spent.ciws++
      if (event.type === 'launch-spent') spent.rounds++
      if (event.type === 'launch-fired' && event.path === 'amm') spent.interceptors++
      if (event.type === 'launch-decoy') spent.decoys++
      if (event.type === 'defence-kill' || (event.type === 'impact-interception' && event.killed)) spent.kills++
    }
    switch (event.type) {
      case 'direct-hit':
        if (event.targetType === 1 || event.ground != null) totals.direct++
        break
      case 'impact-landed':
        totals.warheads++
        break
      case 'launch-fired':
        salvos.set(event.salvo, { origin: event.actor, design: event.design, targetType: event.targetType })
        break
      case 'flight-deploy':
        salvos.set(event.child, { origin: salvos.get(event.salvo)?.origin, design: event.design, targetType: salvos.get(event.salvo)?.targetType })
        break
      case 'hull-shields':
        actors.get(event.actor).shields = event.remaining
        break
      case 'recovery-shields':
        actors.get(event.actor).shields = event.strength
        break
      case 'recovery-capacity':
        if (event.field === 'CurrentShieldStrength') actors.get(event.actor).shields = event.limit
        break
      case 'hull-acid-tick': {
        const { actor, time, column, before, after, inward } = event
        const ship = actors.get(actor)
        let burn = burns.get(actor)
        if (burn?.time !== time) {
          burn = { time, first: sequence.length - 1, shields: ship.shields, visits: [], absorbed: 0, newBreaches: 0, throughBreach: 0, alreadyInside: 0 }
          burns.set(actor, burn)
        }
        if (!column) burn.alreadyInside++
        else if (inward) burn.throughBreach++
        else {
          burn.visits.push(event)
          burn.absorbed += after - before
          if (before < after && after === ship.state.shipClass.ArmourThickness) burn.newBreaches++
        }
        break
      }
      case 'hull-visit':
        visits.push(event)
        break
      case 'hull-hit':
        if (event.weapon != null || event.missileType != null) totals.resolved++
        else totals.burns++
        closeHit(event, false)
        break
    }
  }
  while (draw < replay.draws.length) append(replay.draws[draw++])
  if (first >= 0) closeHit(null, true)

  return { actors, salvos, sequence, hits, totals, start: plan.scenario.scope.GameTime }
}

// Rebuild only the selected hull up to the start of this hit. ArmourGrid then applies its visits in order, including repeated columns.
export const attackImpact = ({ actors, sequence, hits }, index) => {
  const hit = hits[index]
  if (!hit) return null
  const { damage, state } = actors.get(hit.actor)
  const { ArmourWidth: width, ArmourThickness: thickness, NoArmour: none } = state.shipClass
  if (none || !width || !thickness || !damage) return { hit, none: none === 1, initial: null }
  const depths = Array(width).fill(0)
  for (const { column, depth } of damage) depths[column - 1] = depth
  const start = hit.gridStart ?? hit.first
  for (let i = 0; i < start; i++) {
    const row = sequence[i]
    if (row.actor !== hit.actor || !row.column) continue
    if (row.type === 'hull-visit' || row.type === 'hull-acid-tick') depths[row.column - 1] = row.after
    else if (row.type === 'recovery-armour' || row.type === 'recovery-regeneration') depths[row.column - 1] = row.depth
  }

  return { hit, initial: { width, thickness, depths }, rows: [hit] }
}

export const attackEquipment = (ship, start, size) => {
  const { state, parts, types, missiles, stock } = ship
  const rows = []
  const { components, recharges, acid } = state
  const total = components.length + stock.length + recharges.length + acid.length
  for (let i = start; i < Math.min(total, start + size); i++) {
    const j = i - components.length
    const k = j - stock.length
    const l = k - recharges.length
    if (j < 0) {
      const { id, working, mounted } = components[i]
      rows.push({ name: parts.get(id) || `Component ${id}`, fitted: mounted, value: working, unit: 'working' })
    } else if (k < 0) {
      const [id, value] = stock[j]
      rows.push({ name: missiles.get(id) || `Missile design ${id}`, value, unit: 'rounds aboard' })
    } else if (l < 0) {
      const { WeaponID: id, WeaponNumber: slot, RechargeRemaining: value } = recharges[k]
      const type = types.get(id)
      const unit = type == null ? 'unit unknown' : type === 22 || type === 71 ? 's to reload' : 'power needed'
      rows.push({ name: `${parts.get(id) || `Component ${id}`} #${slot}`, value, unit })
    } else {
      const { ArmourColumn: column, RemainingDamage: value } = acid[l]
      rows.push({ name: column === 0 ? 'Acid inside hull' : `Acid in column ${column ?? 'unknown'}`, value, unit: 'points left' })
    }
  }

  return { rows, total }
}
