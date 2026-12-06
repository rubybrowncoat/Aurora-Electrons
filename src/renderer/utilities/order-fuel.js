// Saved condition IDs, not percentages parsed from the save's labels.
export const FUEL_PERCENT = Object.freeze({ 1: 100, 2: 20, 3: 10, 10: 30, 11: 40, 12: 50 })

// The full-tank condition is equality, not a threshold. A zero-capacity class is not a fuel candidate.
export const fuelMatches = (id, fuel, capacity) => capacity > 0 && (id === 1 ? fuel === capacity : fuel <= capacity * FUEL_PERCENT[id] / 100)
