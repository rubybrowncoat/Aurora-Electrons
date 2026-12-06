const MINE = 12
const DRIVER = 24
const STATION = 46

const count = (value) => Number.isSafeInteger(Number(value)) ? value : null
export const outpostEntries = ({ mines, drivers, station }) => [{ kind: 'installation', id: MINE, quantity: count(mines) }, { kind: 'installation', id: DRIVER, quantity: count(drivers) }, ...(station ? [{ kind: 'installation', id: STATION, quantity: 1 }] : [])]

export const loadOutpostStock = async (database, { GameID, RaceID, origin, destination }) => {
  const [rows] = await database.query(`select FCT_PopulationInstallations.PopID, FCT_PopulationInstallations.PlanetaryInstallationID as id, FCT_PopulationInstallations.Amount as amount, DIM_PlanetaryInstallation.CargoShuttleValue as shuttle from FCT_PopulationInstallations inner join FCT_Population on FCT_Population.PopulationID = FCT_PopulationInstallations.PopID and FCT_Population.GameID = FCT_PopulationInstallations.GameID left join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} and FCT_PopulationInstallations.PopID in (${origin || 0}, ${destination || 0})`)
  const [[station]] = await database.query(`select DIM_PlanetaryInstallation.CargoShuttleValue as shuttle from DIM_PlanetaryInstallation where DIM_PlanetaryInstallation.PlanetaryInstallationID = ${STATION}`)

  return { origin: rows.filter((row) => row.PopID === origin), destination: rows.filter((row) => row.PopID === destination), shuttle: station?.shuttle ?? null }
}

const decimal = (n) => {
  const [mantissa, exponent = '0'] = String(n).split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const digits = BigInt(whole + fraction)
  const scale = Number(exponent) - fraction.length

  return scale < 0 ? [digits, 10n ** BigInt(-scale)] : [digits * 10n ** BigInt(scale), 1n]
}
const add = ([a, b], [c, d]) => b === d ? [a + c, b] : [a * d + c * b, b * d]
const multiply = ([a, b], [c, d]) => [a * c, b * d]

// A missing row is zero; a saved row without an amount is unknown.
export const outpostInventory = (manifest, rows) => manifest.lines.map(({ id, quantity }) => {
  const row = rows?.find((row) => row.id === id)
  const available = rows ? row ? row.amount : 0 : null

  return { available, short: Number.isFinite(quantity) && Number.isFinite(available) ? Math.max(0, quantity - available) : null }
})

const balance = (rows) => {
  if (!rows) return null

  let total = [0n, 1n]
  for (const { amount, shuttle } of rows) {
    if (shuttle === 0 || amount === 0) continue
    if (!Number.isFinite(amount) || !Number.isFinite(shuttle)) return null
    total = add(total, multiply(decimal(amount), decimal(shuttle)))
  }
  return total
}

const service = (fraction) => fraction ? fraction[0] >= fraction[1] : null

// Service for each trip comes from the two balances before loading. The station is loaded last and unloaded with the other installations, so its transfer can only change a later trip. Keep points and the threshold exact across compressed repeats.
export const outpostStages = (plan, stock) => {
  let origin = balance(stock?.origin)
  let destination = balance(stock?.destination)
  const station = plan.lines.find(({ id }) => id === STATION)
  const value = Number.isFinite(stock?.shuttle) ? decimal(stock.shuttle) : null
  const stages = []

  for (const group of plan.groups) {
    const load = group.loads.find(({ id }) => id === STATION)
    if (load && !value) {
      stages.push({ ...group, origin: service(origin), destination: service(destination), count: 1 })
      origin = null
      destination = null
      if (group.count > 1) stages.push({ count: group.count - 1, loads: group.loads, origin: null, destination: null })
      continue
    }

    const unit = load && decimal(station.unitPoints)
    const increment = load ? multiply(multiply(decimal(load.points), value), [unit[1], unit[0]]) : [0n, 1n]
    const [n, d] = increment
    let remaining = BigInt(group.count)
    while (remaining > 0) {
      const loading = service(origin)
      const unloading = service(destination)
      let count = remaining

      if (n > 0n && loading) {
        const [p, q] = origin
        const firstBelow = (p - q) * d / (q * n) + 1n
        if (firstBelow < count) count = firstBelow
      }
      if (n > 0n && unloading === false) {
        const [p, q] = destination
        const steps = (q - p) * d
        const divisor = q * n
        const firstMet = (steps + divisor - 1n) / divisor
        if (firstMet < count) count = firstMet
      }

      stages.push({ count: Number(count), loads: group.loads, origin: loading, destination: unloading })
      if (n !== 0n) {
        if (origin) origin = add(origin, [-n * count, d])
        if (destination) destination = add(destination, [n * count, d])
      }
      remaining -= count
    }
  }

  return stages
}
