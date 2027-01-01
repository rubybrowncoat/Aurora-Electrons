import { findCycles } from './ground-formations'
import { finishNavalHierarchy } from './naval-hierarchy'
import { notAPost } from './post-holders'

const unread = 'not read'
const validId = (id) => Number.isInteger(id) && id > 0
const label = (name) => (typeof name === 'string' && name.trim()) || unread
const parentOf = (kind, id) => ({ kind, id, key: `${kind}:${id}`, state: 'resolved' })
const entry = (node) => ({ ...node, children: [], problems: [...node.problems], shipSummary: '', parasites: '', system: '' })
const missingSubFleet = { kind: 'sub-fleet-unknown', message: 'Sub-fleet not read' }

const addSubFleets = (nodes, { subFleets }) => {
  if (!subFleets) {
    return null
  }

  const parents = new Map()
  let count = 0

  subFleets.forEach(({ SubFleetID: id, ParentFleetID: fleetId, ParentSubFleetID: parentId, SubFleetName }) => {
    const fleet = nodes.get(`fleet:${fleetId}`)

    if (!fleet || !validId(id)) {
      return
    }

    const node = entry({ key: `sub-fleet:${id}`, kind: 'sub-fleet', id, name: label(SubFleetName), shippingLine: fleet.shippingLine, seniorCO: null, post: notAPost(), parent: parentOf('fleet', fleetId), problems: [] })

    if (validId(parentId) && subFleets.get(parentId)?.ParentFleetID === fleetId) {
      node.parent = parentOf('sub-fleet', parentId)
      parents.set(id, parentId)
    } else if (parentId !== 0) {
      node.problems.push(missingSubFleet)
    }

    nodes.set(node.key, node)
    count++
  })

  findCycles(parents).forEach((members) => {
    const cut = nodes.get(`sub-fleet:${members[0]}`)

    cut.parent = parentOf('fleet', subFleets.get(cut.id).ParentFleetID)
    members.forEach((id) => nodes.get(`sub-fleet:${id}`).problems.push({ kind: 'sub-fleet-cycle', members, message: 'The sub-fleets form a loop' }))
  })

  return count
}

const shipInfo = (node, row, { classes, hulls, useHullNumbers }) => {
  const design = validId(row.ShipClassID) ? classes?.get(row.ShipClassID) : null
  const hull = validId(design?.HullDescriptionID) ? hulls?.get(design.HullDescriptionID) : null
  const abbreviation = hull?.HullAbbr?.trim()
  const className = design?.ClassName?.trim()
  const hullName = hull?.Description?.trim()
  const size = Number.isFinite(design?.Size) ? design.Size : null
  const numbered = useHullNumbers === 1 && design?.ClassHullNumbers === 1
  const numberKnown = Number.isInteger(row.HullNumber) && row.HullNumber >= 0
  const number = numbered && numberKnown && abbreviation ? `-${String(row.HullNumber).padStart(2, '0')}` : ''
  const missingNumber = useHullNumbers !== 0 && design?.ClassHullNumbers !== 0 && (!numbered || !numberKnown)
  const display = `${abbreviation || unread}${number} ${label(node.name)}`

  node.shipSummary = className || hullName ? `${className || unread} (${hullName || unread})` : unread

  if (missingNumber && abbreviation) {
    node.shipSummary += '; hull number not read'
  }

  return { node, classId: row.ShipClassID, className, hullId: design?.HullDescriptionID, hullName, abbreviation: abbreviation || unread, size, display, motherName: node.shippingLine && number ? `${abbreviation} ${label(node.name)}` : display }
}

const bySize = (a, b) => (b.size ?? -1) - (a.size ?? -1)
const byShip = (a, b) => bySize(a, b) || a.abbreviation.localeCompare(b.abbreviation) || label(a.node.name).localeCompare(label(b.node.name)) || a.node.id - b.node.id

const shipList = (ships, mode) => {
  if (mode === 'individual') {
    return ships.sort(byShip).map((ship) => ship.display).join('; ')
  }

  const groups = new Map()
  let missing = false

  ships.forEach((ship) => {
    const id = mode === 'hull' ? ship.hullId : ship.classId
    const name = mode === 'hull' ? ship.hullName : ship.className

    if (!validId(id) || !name) {
      missing = true
      return
    }

    if (!groups.has(id)) {
      groups.set(id, { id, name, size: 0, count: 0 })
    }

    const group = groups.get(id)

    group.count++
    group.size = group.size === null || ship.size === null ? null : group.size + ship.size
  })

  const lines = Array.from(groups.values()).sort((a, b) => bySize(a, b) || a.name.localeCompare(b.name) || a.id - b.id).map(({ count, name }) => `${count} ${name}`)

  if (missing) {
    lines.push(unread)
  }

  return lines.join('; ')
}

// A ship keeps its fleet link as a fallback if the mothership is missing or the ships form a loop.
const placeShips = (nodes, details, includeParasites) => {
  const { ships, subFleets } = details
  const mothers = new Map()
  const info = new Map()

  ships.forEach((row, id) => {
    const node = nodes.get(`ship:${id}`)

    if (!node) {
      return
    }

    const ship = shipInfo(node, row, details)

    info.set(id, ship)
    if (validId(row.SubFleetID) && nodes.has(`sub-fleet:${row.SubFleetID}`) && subFleets.get(row.SubFleetID).ParentFleetID === row.FleetID) {
      node.parent = parentOf('sub-fleet', row.SubFleetID)
    } else if (row.SubFleetID !== 0) {
      node.problems.push(missingSubFleet)
    }

    if (includeParasites && validId(row.MothershipID) && nodes.has(`ship:${row.MothershipID}`)) {
      mothers.set(id, row.MothershipID)
    } else if (row.MothershipID !== 0) {
      node.parasites = validId(row.MothershipID) ? `Aboard: ${unread}` : unread
    }
  })

  findCycles(mothers).forEach((members) => {
    members.forEach((id) => {
      mothers.delete(id)
      info.get(id).node.parasites = 'Mothership loop'
    })
  })

  mothers.forEach((motherId, id) => {
    const mother = info.get(motherId)
    const ship = info.get(id)

    ship.node.parent = parentOf('ship', motherId)
    ship.node.parasites = `Aboard: ${mother.motherName}`
    ship.display += ` (${mother.motherName})`
  })

  return info
}

// Count carried ships in the same branch as their mothership, even if a stored fleet link disagrees. Parents precede children, including for a carrier aboard another ship.
const describeShips = (model, info, mode) => {
  const units = new Map()

  model.nodes.forEach((node) => {
    if (node.kind !== 'ship') {
      return
    }

    const ship = info.get(node.id)

    if (node.parent.state === 'resolved') {
      ship.unit = node.parent.kind === 'ship' ? info.get(node.parent.id).unit : node.parent.key
    }

    if (ship.unit) {
      if (!units.has(ship.unit)) {
        units.set(ship.unit, [])
      }
      units.get(ship.unit).push(ship)
    }

    if (node.children.length) {
      const carried = node.children.map((key) => info.get(model.byKey.get(key).id).display)

      node.parasites = [node.parasites, `Carries: ${carried.join('; ')}`].filter(Boolean).join('; ')
    }

    if (mode === 'individual') {
      node.shipSummary = `${ship.display}: ${node.shipSummary}`
    }
  })

  units.forEach((ships, key) => {
    model.byKey.get(key).shipSummary = shipList(ships, mode)
  })
}

export const navalOrderOfBattle = (model, { shipDetail = 'class', includeParasites = true, includeSystem = true } = {}) => {
  const details = model.orderOfBattle
  const { ships, fleets, systems, subFleetLinks } = details
  const { excluded, duplicateRows, strayHolders, civilian } = model.summary
  const nodes = new Map()
  let civilianShips = 0

  if (!model.shippingLines && shipDetail !== 'none') {
    civilianShips = civilian.ships - (includeParasites ? 0 : details.omittedParasites)
  }

  model.nodes.forEach((base) => {
    if (base.kind === 'ship' && (shipDetail === 'none' || (!includeParasites && validId(ships.get(base.id).MothershipID)))) {
      return
    }

    const node = entry(base)

    if (node.kind === 'fleet') {
      if (includeSystem) {
        const systemId = fleets.get(node.id).SystemID

        node.system = validId(systemId) ? label(systems?.get(systemId)?.Name) : unread
      }
      if (!subFleetLinks) {
        node.problems.push(missingSubFleet)
      }
    } else if (node.kind === 'ship' && node.shippingLine) {
      civilianShips++
    }
    nodes.set(node.key, node)
  })

  const count = addSubFleets(nodes, details)
  const info = shipDetail === 'none' ? null : placeShips(nodes, details, includeParasites)
  const counts = { subFleets: count, shipsOmitted: shipDetail === 'none', excluded, duplicateRows, strayHolders, civilian: { fleets: civilian.fleets, ships: civilianShips } }
  const result = finishNavalHierarchy(model, nodes, counts)

  if (info) {
    describeShips(result, info, shipDetail)
  }

  return result
}
