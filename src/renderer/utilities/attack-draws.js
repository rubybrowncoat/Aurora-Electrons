// The seed and trial choose a stream. Each decision addresses its own draw within that stream.
const mix = (x) => {
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b)
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)

  return (x ^ (x >>> 16)) >>> 0
}

const fraction = (seed, trial, key, occurrence) => {
  let a = mix(seed ^ 0x9e3779b9) ^ mix(trial)
  let b = mix(trial ^ 0x243f6a88) ^ mix(seed)
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = Math.imul(b ^ c, 0x5bd1e995)
  }
  const hi = mix(a ^ mix(b + occurrence))
  const lo = mix(b ^ mix(a + occurrence)) >>> 11

  return (hi * 2097152 + lo) / 9007199254740992
}

const ordinal = (map, key) => {
  const n = map.get(key) ?? 0
  map.set(key, n + 1)

  return n
}

// Synthetic component IDs follow editor order. Inserting a different weapon must not renumber the shot stream.
const mountKeys = (side, inputs) => {
  const keys = new Map()
  const counts = new Map()
  side.mounts.forEach(({ kind }, index) => {
    const settings = inputs?.mounts?.[index]
    const key = `${kind}:${ordinal(counts, kind)}`
    if (settings?.weapon?.SDComponentID == null) keys.set(-(2 * index + 1), key)
    if (settings?.control?.SDComponentID == null) keys.set(-(2 * index + 2), `control:${key}`)
  })

  return keys
}

export const attackDraws = ({ scenario, options }, seed) => {
  const roles = new Map()
  const mounts = new Map()
  const participants = [{ side: scenario.attacker, inputs: options.attacker }, { side: scenario.target, inputs: options.target }, ...(options.support ?? [])]
  participants.forEach(({ side, inputs }, index) => {
    const id = inputs?.ship?.ShipID ?? side.basis?.fit?.ship?.ShipID ?? index + 1
    roles.set(id, index < 2 ? index : `support:${id}`)
    mounts.set(id, mountKeys(side, inputs))
  })
  const actor = (id) => roles.get(id) ?? (id == null ? null : `other:${id}`)
  const part = (id, design) => mounts.get(id)?.get(design) ?? design

  return (trial) => {
    const salvos = new Map()
    const rounds = new Map()
    const groups = new Map()
    const occurrences = new Map()
    // The global salvo and round counters are lookup keys only. Keep the original local number after losses and retargeting.
    const registerRounds = (salvo, count, initial = false, parent) => {
      let group = salvos.get(salvo.id)
      if (!group) {
        const { origin, design, control, targetType, targetId, launched, ancestry } = salvo
        const destination = targetType === 3 ? salvos.get(targetId)?.key : actor(targetId)
        const identity = [initial, actor(origin), design.MissileID, part(origin, control?.FCTypeID), control?.FCNum, targetType, destination, launched, ancestry]
        if (parent) identity.push(salvos.get(parent.id).key)
        const key = JSON.stringify(identity)
        // Keep a fixed-size address when a salvo is itself the target of an interceptor.
        group = { key: fraction(0, 0, key, ordinal(groups, key)), next: 0 }
        salvos.set(salvo.id, group)
      }
      const children = parent?.design.NumSS
      for (let i = salvo.rounds.length - count; i < salvo.rounds.length; i++) {
        // Each surviving carrier releases its own children. Losing a carrier does not renumber the next one's payload.
        const address = parent ? `${rounds.get(parent.rounds[Math.floor(i / children)].id)}:${i % children}` : group.next++
        rounds.set(salvo.rounds[i].id, address)
      }
    }
    // Register the targets before their interceptors, regardless of input order.
    for (const salvo of options.salvos ?? []) {
      if (salvo.targetType !== 3) registerRounds(salvo, salvo.rounds.length, true)
    }
    for (const salvo of options.salvos ?? []) {
      if (salvo.targetType === 3) registerRounds(salvo, salvo.rounds.length, true)
    }
    const shot = (d) => [actor(d.actor), d.ground, part(d.actor, d.control), d.controlSlot, part(d.actor, d.weapon), d.slot, d.mount, d.shot, d.design, salvos.get(d.salvo)?.key, rounds.get(d.missile), d.warhead, d.targetType === 3 || d.targetMissile != null ? salvos.get(d.targetId)?.key : actor(d.targetId), rounds.get(d.targetMissile)]
    const draw = (sides, tag, d, _index, ctx) => {
      const key = JSON.stringify([ctx.now - scenario.scope.GameTime, tag, shot(d), ctx.hitOrigin && shot(ctx.hitOrigin), part(d.actor, d.component), d.electronic, d.attempt, d.column, d.gate, d.formation, d.commander, d.post, d.method, actor(d.mother)])
      const value = fraction(seed, trial, key, ordinal(occurrences, key))

      return sides === null ? value : Math.floor(value * sides) + 1
    }
    draw.registerRounds = registerRounds

    return draw
  }
}
