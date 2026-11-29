import { MINERALS, depositReadable } from './minerals'

const MINERAL_IDS = MINERALS.map((mineral) => mineral.id)

// Whether a deposit passes the Minerals page's Accessibility from / Tonnes from pair: it has a recorded amount and accessibility, its accessibility is `minAccessibility` or more and, when `minAmount` is above 0, its amount is that or more. A deposit without a recorded figure never passes.
export const passesPair = (deposit, { minAccessibility, minAmount }) => depositReadable(deposit) && deposit.Accessibility >= minAccessibility && (!(minAmount > 0) || deposit.Amount >= minAmount)

// The stored minerals required beside the focus mineral: the known mineral ids, each once, in the order of MINERALS; anything else is dropped, and what is not a list is none.
export const normaliseRequired = (stored) => (Array.isArray(stored) ? MINERAL_IDS.filter((id) => stored.includes(id)) : [])

// The minerals a body must hold: the focus mineral first, then the other required ones, each once. Without a focus mineral, none.
export const requiredIds = (focusId, also) => (MINERAL_IDS.includes(focusId) ? [focusId, ...normaliseRequired(also).filter((id) => id !== focusId)] : [])

// A body's deposits (by mineral id) of every mineral of `ids`, in that order, when each is there and passes the pair; null when any is missing, has no recorded figure or falls short of the pair.
export const requiredDeposits = (deposits, ids, pair) => {
  const passing = ids.map((id) => deposits[id]).filter((deposit) => !!deposit && passesPair(deposit, pair))

  return passing.length === ids.length ? passing : null
}
