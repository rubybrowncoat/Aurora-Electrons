import { fitsDouble, floorRatio, fromDouble, multiply, toNumber } from './decimal'
import { HIT_CAP } from './missile-hit'
import { ofRule, registerRule, unavailable } from './provenance'

export const ADVANCED_MODEL = Object.freeze({ id: 'validated-advanced', version: '3.3.1', supportedOptions: Object.freeze(['retargeting', 'onboardDecoys', 'missileEcm', 'shipDecoy', 'multipleWarheads']) })

// The cases check one step with supplied inputs. No saved battle established its outcome.
const register = (name, units, structure, note) => registerRule({ id: `missileAdvanced.${name}`, versions: [ADVANCED_MODEL.version], verification: 'estimated', units, structure, note, assumptions: ['One pass with the stated inputs. No later attack or salvo survival is assumed.'] }).id

export const ADVANCED_RULES = Object.freeze({
  retargeting: register('retargeting', 'missiles', ['target kind', 'retargeting level', 'hits per missile or interceptors expended'], 'At level 1 a missile that missed a ship with every warhead stays in the salvo. Even a diverted hit spends the missile. Only unspent interceptors remain after an interception. Neither can attack again this increment. A population strike consumes the salvo.'),
  onboardDecoys: register('onboardDecoys', 'decoys', ['remaining decoys on one missile', 'shot outcomes in order'], 'Allocated ship and ground fire remove each decoy struck once at the end of the batch. Interceptors form a separate batch. CIWS removes each decoy as it hits, so the next shot faces fewer decoys.'),
  missileEcm: register('missileEcm', 'fraction of successful defensive rolls', ['defence kind', 'defensive ECCM', 'missile ECM', 'remaining decoys'], 'After a successful roll, the missile has a weight of 5 and each decoy has a weight of 5 less the ECCM advantage, down to zero. Only CIWS uses a negative advantage. Selecting the missile does not establish that an interceptor destroys it.'),
  shipDecoyRequest: register('shipDecoyRequest', 'launches requested', ['incoming MSP after interception', 'threshold in MSP', 'remaining armour fraction'], 'Before CIWS fires, each full threshold of incoming missiles calls for one launch. The threshold falls with the remaining share of armour, to a minimum of 1 MSP. Actual launches depend on assignments, stock and ready launchers.'),
  shipDecoy: register('shipDecoy', 'tons, fraction of successful hits', ['ship tonnage', 'striking ECCM', 'decoys launched for this ship in this pass'], 'Each point of ECCM above a decoy\'s ECM removes a fifth of its attraction, down to zero. The remaining attraction competes with the ship\'s tonnage for each successful hit. A diversion leaves the decoy in play until the pass ends.'),
  multipleWarheads: register('multipleWarheads', 'rolls, hits, strength per hit', ['conventional single-stage ship strike', 'surviving missiles', 'warheads and total strength per missile', 'capped hit chance'], 'Each warhead rolls independently against the whole percent chance, even after another warhead hits. Each carries an equal share of the total strength. Hits count before ship decoys divert them and before shields or armour absorb damage.'),
})

const count = (n) => Number.isSafeInteger(n) && n >= 0
const amount = (n) => Number.isFinite(n) && n >= 0
const positive = (n) => Number.isFinite(n) && n > 0
const record = (input) => input !== null && typeof input === 'object' && !Array.isArray(input)
const result = (envelope) => Object.freeze({ ...envelope, model: ADVANCED_MODEL })
const missing = (rule, reason) => result(unavailable({ rule, missing: [reason] }))
const known = (rule, input, value) => result(ofRule({ rule, value, inputs: { present: Object.keys(input) } }))

// Reject extra requests such as a kill probability or a later attack rather than returning a partial answer under that name.
const evaluate = (rule, fields, compute) => (input) => {
  if (!record(input)) return missing(rule, 'the inputs for this calculation')
  if (Object.keys(input).some((field) => !fields.includes(field))) return missing(rule, `only the supported inputs: ${fields.join(', ')}`)

  return compute(rule, input)
}

export const missileRetention = evaluate(ADVANCED_RULES.retargeting, ['target', 'level', 'hitsBeforeDiversion', 'arrivals', 'expended'], (rule, input) => {
  const { target, level, hitsBeforeDiversion, arrivals, expended } = input

  if (level !== 0 && level !== 1) return missing(rule, 'retargeting level 0 or 1')

  let eligible = 0

  if (target === 'ship') {
    if (!Array.isArray(hitsBeforeDiversion) || arrivals !== undefined || expended !== undefined) return missing(rule, 'only the hit counts per missile before ship decoys')
    for (const hits of hitsBeforeDiversion) {
      if (!count(hits)) return missing(rule, 'a whole number of hits per missile before diversion')
      if (hits === 0) eligible++
    }
  } else if (target === 'missile' || target === 'population') {
    if (!count(arrivals) || hitsBeforeDiversion !== undefined) return missing(rule, 'the arriving missile count rather than ship hit counts')
    if (target === 'missile') {
      if (!count(expended) || expended > arrivals) return missing(rule, 'the number of arriving interceptors expended')
      eligible = arrivals - expended
    } else if (expended !== undefined) return missing(rule, 'a population strike without interceptor expenditure')
  } else return missing(rule, 'a ship, missile or population target')

  return known(rule, input, { retained: level === 1 ? eligible : 0, canAttackThisIncrement: false })
})

// One allocated batch, ship shots before ground shots. An AMM batch admits known decoy strikes, never a kill inferred from a real selection.
export const onboardDecoys = evaluate(ADVANCED_RULES.onboardDecoys, ['defence', 'remaining', 'shots'], (rule, input) => {
  const { defence, remaining, shots } = input

  if (!['allocated', 'amm', 'ciws'].includes(defence)) return missing(rule, 'allocated fire, an interceptor batch or CIWS')
  if (!count(remaining)) return missing(rule, 'the remaining decoy count on one missile')
  if (!Array.isArray(shots)) return missing(rule, 'the ordered shots against that missile')

  const struck = defence === 'ciws' ? null : new Set()
  let left = remaining
  let destroyed = false

  for (const shot of shots) {
    if (destroyed) return missing(rule, 'no more shots after the missile was destroyed')
    if (shot === 'miss') continue
    if (shot === 'real') {
      if (defence === 'amm') return missing(rule, 'the separate interceptor destruction tests')
      destroyed = true
    } else if (!count(shot) || shot < 1 || shot > left) return missing(rule, 'a valid decoy index starting at 1, a real hit or a miss')
    else if (struck) struck.add(shot)
    else left--
  }

  return known(rule, input, { destroyed, remaining: destroyed ? 0 : left - (struck ? struck.size : 0) })
})

export const defensiveSelection = evaluate(ADVANCED_RULES.missileEcm, ['defence', 'eccm', 'ecm', 'remaining', 'roll'], (rule, input) => {
  const { defence, eccm, ecm, remaining, roll } = input

  if (!['ship', 'ground', 'amm', 'ciws'].includes(defence)) return missing(rule, 'allocated ship or ground fire, an interceptor or CIWS')
  if (!count(remaining)) return missing(rule, 'the remaining decoy count on one missile')
  if (!count(ecm)) return missing(rule, 'the missile ECM level')
  if (!count(eccm)) return missing(rule, 'the defensive ECCM level after truncation')

  const difference = eccm - ecm
  const advantage = defence === 'ciws' ? difference : Math.max(0, difference)
  const decoyWeight = Math.max(0, 5 - advantage) * remaining
  const total = 5 + decoyWeight

  if (!count(total)) return missing(rule, 'a selection range within whole-number precision')
  if (roll !== undefined && (!decoyWeight || !count(roll) || roll < 1 || roll > total)) return missing(rule, 'a roll in the selection range only when a decoy can be chosen')

  return known(rule, input, { advantage, realShare: 5 / total, decoyShare: decoyWeight / total, selected: !decoyWeight || roll <= 5 ? 'real' : roll === undefined ? null : 'decoy' })
})

export const shipDecoyRequest = evaluate(ADVANCED_RULES.shipDecoyRequest, ['incomingMsp', 'thresholdMsp', 'armourFraction'], (rule, input) => {
  const { incomingMsp, thresholdMsp, armourFraction } = input

  if (!amount(incomingMsp) || !fitsDouble(incomingMsp)) return missing(rule, 'incoming MSP after interception and before CIWS')
  if (!amount(thresholdMsp) || !fitsDouble(thresholdMsp)) return missing(rule, 'the assigned decoy threshold in MSP')
  if (!amount(armourFraction) || armourFraction > 1) return missing(rule, 'the remaining armour fraction from 0 to 1')

  // At 55% armour a 200 MSP threshold must admit exactly 110 MSP.
  const scaled = multiply(fromDouble(thresholdMsp), fromDouble(armourFraction))
  const effectiveMsp = Math.max(1, toNumber(scaled))
  const requested = floorRatio(fromDouble(incomingMsp), effectiveMsp === 1 ? fromDouble(1) : scaled)

  return count(requested) ? known(rule, input, { effectiveMsp, requested }) : missing(rule, 'a launch count within whole-number precision')
})

export const shipDecoyDiversion = evaluate(ADVANCED_RULES.shipDecoy, ['shipTons', 'eccm', 'launched', 'rolls'], (rule, input) => {
  const { shipTons, eccm, launched, rolls } = input

  if (!positive(shipTons)) return missing(rule, 'the positive ship class tonnage')
  if (!count(eccm)) return missing(rule, 'the striking missile ECCM level')
  if (!Array.isArray(launched)) return missing(rule, 'the decoys launched for this ship in this pass')

  let attractionTons = 0

  for (const group of launched) {
    if (!record(group) || !count(group.count) || !amount(group.strengthTons) || !count(group.ecm) || Object.keys(group).length !== 3) return missing(rule, 'the count, signature in tons and ECM of each group launched this pass')
    const fifths = Math.max(0, 5 - Math.max(0, eccm - group.ecm))

    attractionTons += group.count * group.strengthTons * (fifths / 5)
  }

  const total = shipTons + attractionTons

  if (!positive(total)) return missing(rule, 'a finite combined tonnage')
  const value = { attractionTons, diversionShare: attractionTons / total, remainingAfterPass: 0 }

  if (rolls !== undefined) {
    if (!Array.isArray(rolls)) return missing(rule, 'one diversion roll per successful hit')
    value.diverted = 0
    const shipShare = shipTons / total
    for (const roll of rolls) {
      if (!amount(roll) || roll >= 1) return missing(rule, 'a diversion roll from 0 up to but excluding 1')
      if (roll > shipShare) value.diverted++
    }
    value.shipHits = rolls.length - value.diverted
  }

  return known(rule, input, value)
})

export const conventionalWarheads = evaluate(ADVANCED_RULES.multipleWarheads, ['target', 'payload', 'stages', 'survivors', 'warheads', 'strength', 'radiation', 'cappedPercent', 'rolls'], (rule, input) => {
  const { target, payload, stages, survivors, warheads, strength, radiation, cappedPercent, rolls } = input

  if (target !== 'ship' || payload !== 'conventional' || stages !== 0) return missing(rule, 'a conventional ship strike with no second stage')
  if (!count(survivors)) return missing(rule, 'the surviving missile count')
  if (!count(warheads) || !warheads || !count(survivors * warheads)) return missing(rule, 'a positive whole warhead count and an exact roll count')
  if (!amount(strength)) return missing(rule, 'total conventional strength per missile')
  if (radiation !== undefined && !amount(radiation)) return missing(rule, 'ordinary radiation strength per missile')
  if (!amount(cappedPercent) || cappedPercent > HIT_CAP) return missing(rule, 'a capped ship hit chance from 0 to 100 percent')

  const percent = Math.floor(cappedPercent)
  const attempts = survivors * warheads
  const value = { attempts, strengthPerHit: strength / warheads, expectedHits: attempts * percent / 100, allMissShare: (1 - percent / 100) ** warheads }

  if (radiation !== undefined) value.radiationPerHit = radiation / warheads
  if (rolls !== undefined) {
    if (!Array.isArray(rolls) || rolls.length !== survivors) return missing(rule, 'a set of rolls for each surviving missile')
    value.hitsBeforeDiversion = []
    for (const row of rolls) {
      if (!Array.isArray(row) || row.length !== warheads) return missing(rule, 'one roll per warhead on each missile')
      let hits = 0

      for (const roll of row) {
        if (!count(roll) || roll < 1 || roll > HIT_CAP) return missing(rule, 'whole warhead rolls from 1 to 100')
        if (roll <= percent) hits++
      }
      value.hitsBeforeDiversion.push(hits)
    }
  }

  return known(rule, input, value)
})
