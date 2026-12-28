import { ZERO, add, fromDouble, greater, multiply, negative, subtract, toNumber } from './decimal'

// One carrier, in hull spaces. Supply installed hangars only (type 43 or 58), with damage zero for a design, and the complete direct roster, not reservations. Selection filters, movement orders and readiness are separate from physical fit.
export const bayFit = (hangars, roster) => {
  let capacity = ZERO
  let used = ZERO
  let largest = ZERO

  for (const { typeId, count, damaged, capacityHS } of hangars) {
    if ((typeId !== 43 && typeId !== 58) || typeId !== hangars[0].typeId) {
      return { status: 'unsupported' }
    }

    if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(damaged) || damaged < 0 || damaged > count || !Number.isFinite(capacityHS) || capacityHS <= 0) {
      return { status: 'unknown' }
    }

    capacity = add(capacity, multiply(fromDouble(count - damaged), fromDouble(capacityHS)))
  }

  for (const { sizeHS, count } of roster) {
    if (!Number.isFinite(sizeHS) || sizeHS <= 0 || !Number.isSafeInteger(count) || count < 1) {
      return { status: 'unknown' }
    }

    const size = fromDouble(sizeHS)

    if (greater(size, largest)) {
      largest = size
    }

    used = add(used, multiply(size, fromDouble(count)))
  }

  const free = subtract(capacity, used)
  const status = greater(largest, capacity) ? 'oversized' : negative(free) ? 'over-capacity' : 'fits'

  return { status, capacityHS: toNumber(capacity), usedHS: toNumber(used), freeHS: toNumber(free) }
}
