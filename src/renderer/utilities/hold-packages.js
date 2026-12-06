import { loadOwnComponents } from './design-data'
import { CARGO_POINTS } from './hauling'
import { MINERALS } from './minerals'

// Installation cargo sizes belong to the save; hold designs belong to the race through its research.
export const loadCargoManifestInputs = async (database, context) => {
  const [[installations], components] = await Promise.all([
    database.query('select DIM_PlanetaryInstallation.PlanetaryInstallationID as id, DIM_PlanetaryInstallation.Name as name, DIM_PlanetaryInstallation.CargoPoints as points from DIM_PlanetaryInstallation where DIM_PlanetaryInstallation.CargoPoints > 0 order by DIM_PlanetaryInstallation.Name, DIM_PlanetaryInstallation.PlanetaryInstallationID'),
    loadOwnComponents(database, context, { types: [4], identify: false }),
  ])
  const holds = components.map((component) => ({ id: component.id, name: component.name, points: component.quantities.cargoPoints, sizeHS: component.size.value, cost: component.cost }))

  return { installations, holds }
}

const MAX_AVAILABLE = 2147483647n
const MAX_COUNT = BigInt(Number.MAX_SAFE_INTEGER)
const mineralNames = new Set(MINERALS.map(({ name }) => name))
const nonNegative = (n) => Number.isFinite(n) && n >= 0
const decimalKey = (text) => {
  const parsed = /^(\+?|-)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text)
  if (!parsed) return null

  const [, sign, whole, fraction = '', exponent = '0'] = parsed
  if (!whole && !fraction) return null

  const digits = (whole + fraction).replace(/^0+/, '')
  if (!digits) return '0'

  const significant = digits.replace(/0+$/, '')
  const scale = fraction.length - (digits.length - significant.length) - Number(exponent)

  return Number.isSafeInteger(scale) ? `${sign === '-' ? '-' : ''}${significant}e${-scale}` : null
}

// Keep the editor's exact decimal intent at the boundary. If the public number would change it, neither policy may silently ship a different amount.
const numericQuantity = (value) => {
  if (typeof value !== 'string') return value

  const text = value.trim()
  const number = Number(text)
  const entered = decimalKey(text)

  return nonNegative(number) && entered !== null && entered === decimalKey(String(number)) ? number : null
}
const min = (a, b) => a < b ? a : b
const max = (a, b) => a > b ? a : b
const ceilDiv = (a, b) => (a + b - 1n) / b

// Keep cargo in integer ticks on a common decimal scale. In particular a full trip carrying 1/3 of an installation consumes its points exactly; the displayed quotient never feeds the next trip's balance.
const decimal = (n) => {
  const [digits, exponent = 0] = String(n).split('e')
  const [whole, fraction = ''] = digits.split('.')

  return { m: BigInt(whole + fraction), s: fraction.length - Number(exponent) }
}
const product = (a, b) => ({ m: a.m * b.m, s: a.s + b.s })
const ticks = (d, scale) => d.m * 10n ** BigInt(scale - d.s)
const numberAt = (m, scale) => Number(`${m}e${-scale}`)
const finite = (n) => Number.isFinite(n) ? n : null
const numberOf = (d) => finite(numberAt(d.m, d.s))
const totalOf = (terms) => {
  const scale = terms.reduce((s, d) => Math.max(s, d.s), 0)

  return numberAt(terms.reduce((acc, d) => acc + ticks(d, scale), 0n), scale)
}

// Convert a ratio only for display. Scaling before division retains sub-unit quantities even when the point integers are too large to convert to doubles directly.
const quantityOf = (points, unit) => {
  if (points % unit === 0n) {
    return Number(points / unit)
  }

  const places = Math.max(0, 20 + unit.toString().length - points.toString().length)

  return numberAt(points * 10n ** BigInt(places) / unit, places)
}

export const cargoManifest = (entries, installations) => {
  const terms = []
  const lines = entries.map((entry) => {
    const { kind, id } = entry || {}
    const value = numericQuantity(entry && entry.quantity)
    const quantity = nonNegative(value) ? value : null
    const installation = kind === 'installation' && Number.isInteger(id) && installations.find((row) => row.id === id)
    const mineral = kind === 'mineral' && mineralNames.has(id)
    const unitPoints = mineral ? CARGO_POINTS.minerals : installation && nonNegative(installation.points) && installation.points > 0 ? installation.points : null
    const term = quantity !== null && unitPoints !== null ? product(decimal(quantity), decimal(unitPoints)) : null
    const points = term && numberOf(term)
    const whole = kind === 'installation' && quantity !== null ? Math.floor(quantity) : null
    const amount = whole !== null ? decimal(quantity) : null
    const fraction = amount && amount.s > 0 ? numberAt(amount.m % 10n ** BigInt(amount.s), amount.s) : whole !== null ? 0 : null

    if (term && points !== null && (points > 0 || !term.m)) {
      terms.push(term)
    }

    return { kind, id, name: installation ? installation.name : id, quantity, unitPoints, points, whole, fraction }
  })
  const points = terms.length === lines.length ? finite(totalOf(terms)) : null

  return { status: points === null ? 'unknown' : points === 0 ? 'empty' : 'ok', points, lines }
}

const pointLedger = (lines, capacity) => {
  const bay = decimal(capacity)
  const rows = lines.map((line) => {
    const unit = decimal(line.unitPoints)

    return { line, unit, request: product(unit, decimal(line.quantity)) }
  })
  const scale = rows.reduce((s, row) => Math.max(s, row.unit.s, row.request.s), Math.max(0, bay.s))

  return { scale, one: 10n ** BigInt(scale), bay: ticks(bay, scale), rows: rows.map(({ line, unit, request }) => ({ line, unit: ticks(unit, scale), request: ticks(request, scale), left: ticks(request, scale) })) }
}

const totalField = (n, count) => nonNegative(n) ? numberOf(product(decimal(n), { m: count, s: 0 })) : null

export const holdPackages = (manifest, holds) => holds.map((hold) => {
  const row = { ...hold, count: null, capacity: null, unused: null, totalHS: null, totalBP: null, status: 'unknown' }

  if (manifest.status === 'empty') {
    return { ...row, count: 0, capacity: 0, unused: 0, totalHS: 0, totalBP: 0, status: 'empty' }
  }

  if (manifest.status !== 'ok' || !nonNegative(hold.points) || hold.points === 0) {
    return row
  }

  const { rows, bay, one, scale } = pointLedger(manifest.lines, hold.points)
  let requested = 0n
  let needed = 0n

  for (const { request } of rows) {
    needed = max(needed, requested + ceilDiv(request, one) * one)
    requested += request
  }

  // Verify the minimum count against the exposed bay as well: rounding that capacity to a number must not turn it into a bay that fails an order when passed to the trip planner.
  for (let count = ceilDiv(needed, bay); count <= MAX_COUNT; count++) {
    const fitted = count * bay
    const capacity = numberAt(fitted, scale)

    if (fitted / one > MAX_AVAILABLE || Math.floor(capacity) > Number(MAX_AVAILABLE)) {
      break
    }

    const visible = decimal(capacity)
    const comparisonScale = Math.max(visible.s, scale)

    if (ticks(visible, comparisonScale) >= ticks({ m: needed, s: scale }, comparisonScale)) {
      return { ...row, count: Number(count), capacity, unused: numberAt(fitted - requested, scale), totalHS: totalField(hold.sizeHS, count), totalBP: totalField(hold.cost, count), status: 'ok' }
    }
  }

  return { ...row, status: 'blocked' }
})

export const planManifestTrips = (manifest, capacity, policy) => {
  const blank = (status) => ({ status, trips: status === 'unknown' ? null : 0, groups: [], lines: manifest.lines.map((line) => ({ ...line, carried: status === 'unknown' ? null : 0, left: status === 'unknown' ? null : line.quantity })), points: status === 'unknown' ? null : 0, unused: status === 'unknown' ? null : 0 })

  if (manifest.status === 'empty') {
    return blank('empty')
  }

  if (manifest.status !== 'ok' || !nonNegative(capacity) || Math.floor(capacity) > Number(MAX_AVAILABLE) || !['whole', 'fractional'].includes(policy)) {
    return blank('unknown')
  }

  const { scale, one, bay, rows } = pointLedger(manifest.lines, capacity)
  const groups = []
  let trips = 0n
  let carried = 0n

  while (true) {
    let free = bay
    let count = null
    const orders = []

    for (const row of rows) {
      const available = free / one
      let points = min(row.left, available * one)

      if (policy === 'whole' && row.line.kind === 'installation') {
        points -= points % row.unit
      }

      if (points > 0n) {
        orders.push({ row, points, available })
        count = count === null ? row.left / points : min(count, row.left / points)
        free -= points
      }
    }

    if (count === null) {
      break
    }

    trips += count
    if (trips > MAX_COUNT) {
      return blank('unknown')
    }

    // Until one order runs short, the same rows consume the same points with the same free space. Blocked rows consume nothing and do not limit the repeat count.
    const loads = orders.map(({ row, points, available }) => {
      row.left -= points * count

      return { kind: row.line.kind, id: row.line.id, quantity: quantityOf(points, row.unit), points: numberAt(points, scale), freeBefore: Number(available) }
    })
    const used = bay - free
    groups.push({ count: Number(count), points: numberAt(used, scale), unused: numberAt(free, scale), loads })
    carried += used * count
  }

  const lines = rows.map(({ line, unit, request, left }) => ({ ...line, carried: quantityOf(request - left, unit), left: quantityOf(left, unit) }))
  const status = trips === 0n ? 'blocked' : rows.some(({ left }) => left > 0n) ? 'partial' : 'ok'

  return { status, trips: Number(trips), groups, lines, points: numberAt(carried, scale), unused: numberAt(trips * bay - carried, scale) }
}
