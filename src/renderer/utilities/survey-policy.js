import { flightInSystem } from './jump-graph'
import { FUEL_PERCENT } from './order-fuel'
import { avoidance } from './route-plan'

const known = Number.isFinite
const fuelThreshold = (id) => id === 1 ? null : FUEL_PERCENT[id] || null
const supplyThreshold = (id) => ({ 7: 20, 8: 10, 14: 30 }[id] || null)
const fuelActions = new Set([33, 51, 53, 55, 56])
const overhaulActions = new Set([41, 51])
const serviceActions = new Set([...fuelActions, 41, 43])
export const surveyStanding = new Set([1, 2, 3, 4, 5, 6, 9, 10, 13, 14, 49, 52])
const review = (reason) => ({ status: 'review', reason })
const point = (p) => p && known(p.Xcor) && known(p.Ycor)
const distance = (a, b) => Math.hypot(a.Xcor - b.Xcor, a.Ycor - b.Ycor)
const all = (...terms) => terms.includes(false) ? false : terms.includes(null) ? null : true
const any = (terms) => terms.includes(true) ? true : terms.includes(null) ? null : false
const positive = (n) => known(n) ? n > 0 : null
const flag = (n) => n === 1 ? true : n === 0 ? false : null

// Whether a stored rule of the fleet, standing or conditional, orders an overhaul.
export const ordersOverhaul = ({ standing, conditional }) => standing.some((row) => overhaulActions.has(row.StandingOrderID)) || conditional.some((row) => overhaulActions.has(row.ConditionalOrderID))

export const distanceLimit = (raw) => known(raw) && raw >= 0 ? raw || 10000000000 : null

// A wider earlier threshold always wins when the narrower one is true, even if its own search finds no site.
export const surveyDecision = (decoded) => {
  const { conditional: rows, conditionalGate, ambiguous } = decoded
  const shadows = []
  if (!ambiguous) {
    rows.forEach((row, i) => {
      if (row.state === 'unsupported') { return }
      const threshold = fuelThreshold(row.ConditionID) ? fuelThreshold : supplyThreshold
      const pct = threshold(row.ConditionID)
      const earlier = pct && rows.find((r, j) => j < i && r.state !== 'unsupported' && threshold(r.ConditionID) >= pct)
      if (earlier) { shadows.push({ row, earlier }) }
    })
  }
  const refuel = rows.some((r) => r.ConditionID !== 0 && fuelActions.has(r.ConditionalOrderID) && r.state !== 'unsupported') ? 'stored' : rows.some((r) => r.state === 'unsupported') ? 'unknown' : 'absent'
  const base = { shadows, refuel, gate: conditionalGate.state === 'closed' ? 'closed' : 'unknown', action: null, future: false }
  if (conditionalGate.state !== 'open' || ambiguous) { return base }
  if (decoded.firstTrue) {
    return { ...base, action: decoded.firstTrue.path === 'ends-scan' ? decoded.firstTrue : null }
  }
  // The next falling fuel threshold, with the other saved predicates held fixed. No inference past an unknown earlier condition.
  const candidate = rows.reduce((best, row) => row.state === 'false' && fuelThreshold(row.ConditionID) > (best ? fuelThreshold(best.ConditionID) : 0) ? row : best, null)
  if (!candidate || rows.slice(0, rows.indexOf(candidate)).some((r) => r.state !== 'false')) { return base }
  return { ...base, action: candidate, future: true }
}

export const colonyEligible = (site, action, hullTons) => {
  const fuel = all(positive(site.FuelStockpile), flag(site.AutoRefuel), positive(site.Refuel))
  const msp = all(positive(site.MaintenanceStockpile), any([positive(site.Shuttles), positive(site.Maintenance)]))
  if (action === 33) { return fuel }
  if (action === 43) { return msp }
  if (action === 53) { return all(fuel, msp) }
  return all(positive(site.FuelStockpile), action === 41 || flag(site.AutoRefuel), known(site.OverhaulCapacity) && known(hullTons) ? site.OverhaulCapacity > hullTons : null)
}

export const mobileEligible = (site, action, requester, future) => {
  const self = site.FleetID === requester
  if (!self && site.OrderCount > 0) { return false }
  const ships = site.members
  const tanker = any(ships.map((s) => {
    const threshold = known(s.MinimumFuel) ? 2 * s.MinimumFuel : null
    const stock = self && future ? known(s.DesignFuel) && known(threshold) && s.DesignFuel <= threshold ? false : null : known(s.Fuel) && known(threshold) ? s.Fuel > threshold : null
    return all(flag(s.FuelTanker), self && future ? s.DesignedRefuel === 0 ? false : null : positive(s.RefuelParts), stock)
  }))
  const supplier = action === 55 || any(ships.map((s) => all(flag(s.SupplyShip), self && future ? s.DesignedShuttle === 0 ? false : null : positive(s.ShuttleParts), self && future ? null : positive(s.CurrentMaintSupplies))))
  return all(self || (known(site.OrderCount) ? site.OrderCount === 0 : null), tanker, supplier)
}

export const transitCoverage = (ships, drives) => {
  if (ships.some((s) => !known(s.MothershipID))) { return null }
  const hulls = ships.filter((s) => !s.MothershipID)
  if (hulls.some((s) => flag(s.MilitaryEngines) === null || !known(s.Size))) { return null }
  return all(hulls.length > 0, ...[0, 1].map((military) => {
    const group = hulls.filter((s) => s.MilitaryEngines === military)
    if (!group.length) { return true }
    const max = Math.max(...group.map((s) => s.Size))
    return any(group.map((s) => {
      if (s.SensorDelay > 0) { return false }
      const options = drives.filter((d) => d.ShipID === s.ShipID && (!military || d.SpecialFunction === 0 || !known(d.SpecialFunction)) && d.Remaining !== 0)
      if (!options.length) { return false }
      if (!known(s.SensorDelay) || options.some((d) => !known(d.Remaining) || !known(d.ComponentValue) || (military && !known(d.SpecialFunction)))) { return null }
      // Where class iteration order is not known, every usable first drive must give the same answer.
      const results = options.map((d) => d.ComponentValue >= max)
      return results.every(Boolean) ? true : results.some(Boolean) ? null : false
    }))
  }))
}

export const groupBy = (rows, key) => {
  const groups = new Map()
  for (const row of rows) {
    if (!groups.has(row[key])) { groups.set(row[key], []) }
    groups.get(row[key]).push(row)
  }
  return groups
}

// Search by layers. Equal-depth systems and multiple shortest paths are not resolved by substituting a shortest-distance tie-break.
export const serviceRoute = ({ fleet, action, sites, eligible, systems, jumps, lagrange, transit, classGaps = null }) => {
  if (!serviceActions.has(action)) { return review('The order does not select a supported servicing site.') }
  if (!point(fleet) || !known(fleet.SystemID)) { return review('The fleet’s saved system or position is unknown.') }
  const siteGroups = groupBy(sites, 'SystemID')
  if (siteGroups.has(null)) { return review('A possible servicing site has no known system.') }
  const byId = new Map(jumps.map((jp) => [jp.WarpPointID, jp]))
  const edges = groupBy(jumps, 'SystemID')
  const sys = new Map(systems.map((s) => [s.SystemID, s]))
  const systemName = (id) => sys.get(id)?.Name || `System #${id}`
  const visited = new Set([fleet.SystemID])
  let frontier = [{ id: fleet.SystemID, at: fleet, parent: null, ambiguous: false }]
  while (frontier.length) {
    const found = []
    for (const node of frontier) {
      if (action >= 55 && classGaps?.has(node.id)) { return review(`A ship in ${systemName(node.id)} has no known class; its service capability is unknown.`) }
      const candidates = []
      for (const site of siteGroups.get(node.id) || []) {
        const valid = eligible(site)
        if (valid === null) {
          if (action >= 55) { return review(`Service fleet eligibility in ${systemName(node.id)} is unresolved: the queue, equipment or stock at the trigger is unknown.`) }
          if ([33, 51, 53].includes(action) && flag(site.AutoRefuel) === null) { return review(`A colony’s AutoRefuel setting in ${systemName(node.id)} is unknown.`) }
          return review(`Colony eligibility in ${systemName(node.id)} is unresolved: the required stock, installations or overhaul comparison is unknown.`)
        }
        if (valid) { candidates.push(site) }
      }
      if (candidates.length) { found.push({ node, candidates }) }
    }
    if (found.length) {
      if (found.length !== 1 || found[0].node.ambiguous) { return review(`Equal-depth routes to ${found.map(({ node }) => systemName(node.id)).join(', ')} cannot be distinguished from the saved search order.`) }
      const { node, candidates } = found[0]
      if (!point(node.at) || candidates.some((s) => !point(s))) { return review('A route endpoint has no saved position.') }
      let site = candidates[0]
      if (candidates.length > 1) {
        const lp = lagrange.filter((p) => p.SystemID === node.id)
        if (lp.some((p) => !point(p))) { return review('A Lagrange point used to rank the sites has no saved position.') }
        const ranks = candidates.map((s) => ({ site: s, km: flightInSystem(node.at, s, lp).km })).sort((a, b) => a.km - b.km)
        if (ranks[0].km === ranks[1].km) { return review(`Two servicing sites in ${systemName(node.id)} are equally near; their priority is unknown.`) }
        site = ranks[0].site
      }
      const path = []
      let needsDrive = false
      let km = distance(node.at, site)
      for (let step = node; step; step = step.parent) {
        path.push(systemName(step.id))
        if (!step.parent) { break }
        if (!point(step.parent.at) || !point(step.entry)) { return review('A jump leg has no saved endpoint position.') }
        needsDrive ||= !(step.entry.JumpGateStrength > 0)
        km += distance(step.parent.at, step.entry)
      }
      return { status: 'found', site, jumps: path.length - 1, km, systems: path.reverse(), needsDrive }
    }
    if (fleet.NPR !== 0) { return review('The non-player fleet destination restrictions are not resolved.') }
    if (flag(fleet.AvoidDanger) === null || flag(fleet.AvoidAlienSystems) === null || !known(fleet.ShippingLine)) { return review('The fleet’s route restrictions are unknown.') }
    const next = new Map()
    for (const node of frontier) {
      for (const jp of edges.get(node.id) || []) {
        if (jp.Explored === 0) { continue }
        const far = byId.get(jp.WPLink)
        if (far && visited.has(far.SystemID)) { continue }
        if (!far || jp.Explored !== 1) { return review('An explored jump link or exploration state is unknown.') }
        if (!positive(jp.JumpGateStrength) && transit !== true) {
          if (transit === null || !known(jp.JumpGateStrength)) { return review('Jump gate strength or usable jump-drive coverage is unknown.') }
          continue
        }
        const s = sys.get(far.SystemID)
        if (!s) { return review('The destination system’s survey record is unknown.') }
        if (fleet.ShippingLine && (!known(jp.MilitaryRestricted) || !known(s.MilitaryRestrictedSystem))) { return review('The civilian transit restrictions are unknown.') }
        if (fleet.ShippingLine && (jp.MilitaryRestricted || s.MilitaryRestrictedSystem)) { continue }
        if (fleet.AvoidDanger && classGaps?.has(s.SystemID)) { return review(`Ship protection in ${systemName(s.SystemID)} is unknown: a ship’s class is missing.`) }
        if (fleet.AvoidDanger && (!known(s.ProtectionShips) || s.ProtectionKnown !== s.ProtectionShips || (s.ProtectionShips > 0 && !known(s.Protection)))) { return review('The protection of ships in a searched system is unknown.') }
        const blocked = avoidance(s, { avoidDanger: fleet.AvoidDanger, avoidAlien: fleet.AvoidAlienSystems })
        if (blocked?.assumed) { return review(blocked.reason) }
        if (blocked) { continue }
        if (next.has(s.SystemID)) {
          next.get(s.SystemID).ambiguous = true
        } else {
          next.set(s.SystemID, { id: s.SystemID, at: far, parent: node, entry: jp, ambiguous: node.ambiguous })
        }
      }
    }
    frontier = [...next.values()]
    frontier.forEach((n) => visited.add(n.id))
  }
  return review('No qualifying site is reachable over the explored, permitted jumps. The scan stops at this rule even without a site.')
}

// At unchanged burn the first independent burner to cross the trigger sets the time for every hull. Fuel is never shared between participants.
export const endurance = (km, profile, orderShips, pct = null) => {
  if (!known(km) || profile?.status !== 'ok' || !known(profile.cruise) || profile.cruise <= 0) { return review('Distance or sailing speed is unknown.') }
  const hours = km / profile.cruise / 3600
  let triggerHours = pct === null ? 0 : Infinity
  const burners = []
  for (const p of profile.participants) {
    if (p.role !== 'independent' || p.burn === 0) { continue }
    const s = orderShips.find((s) => s.ShipID === p.ship.ShipID)
    if (!s || !known(s.Fuel) || !known(s.FuelCapacity) || !known(p.burn)) { return review('An independently moving ship lacks a saved fuel amount, design fuel capacity or known hourly burn rate.') }
    if (pct !== null && s.FuelCapacity > 0) { triggerHours = Math.min(triggerHours, Math.max(0, (s.Fuel - s.FuelCapacity * pct / 100) / p.burn)) }
    burners.push({ ship: s, name: p.name, burn: p.burn })
  }
  if (!known(triggerHours) || !burners.length) { return review('No ship with a known fuel burn can provide a range estimate or a time to the fuel threshold.') }
  const rows = burners.map(({ ship, name, burn }) => {
    const required = hours * burn
    const atTrigger = ship.Fuel - triggerHours * burn
    return { name, required, atTrigger, margin: atTrigger - required, currentMargin: ship.Fuel - required, hoursLeft: atTrigger / burn - hours }
  })
  const limiting = rows.reduce((a, b) => a.hoursLeft <= b.hoursLeft ? a : b)
  return { status: limiting.margin < 0 ? 'may-fall-short' : 'within-estimate', hours, limiting, totalFuel: rows.reduce((sum, r) => sum + r.required, 0) }
}
