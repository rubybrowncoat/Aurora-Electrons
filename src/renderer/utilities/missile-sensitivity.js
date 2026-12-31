import { ADVANCED_MODEL, ADVANCED_RULES, defensiveSelection, missileRetention, shipDecoyDiversion } from './missile-advanced'
import { entered, hitScenario, jammerCurve, speedCurve } from './missile-hit'

const steps = [0, 1, 2, 3, 4, 5]
const level = (value) => Number.isSafeInteger(value) && value >= 0
const including = (current) => level(current) && current > 5 ? [...steps, current] : steps

const selectionCurve = (selection, field) => including(selection[field]).map((step) => ({
  step,
  current: step === selection[field],
  result: defensiveSelection({ ...selection, [field]: step }),
}))

const diversion = (shipTons, eccm, group) => {
  const result = shipDecoyDiversion({ shipTons, eccm, launched: group.count === 0 ? [] : [group] })
  const shipShare = result.value ? shipTons / (shipTons + result.value.attractionTons) : null

  return { eccm, result, shipShare }
}

export const missileSensitivity = ({ missile, design, scenario, classInput = null, assumptions }) => {
  if (!missile || classInput?.pending) return null

  const target = { targetSpeed: entered(scenario.targetSpeed), jammer: entered(scenario.jammer), modifier: entered(scenario.modifier) }
  const baseline = hitScenario({ missile, ...target })
  const saved = design && missile.kind === 'saved' ? { ecm: entered(design.ECM), decoys: entered(design.NumDecoys), retargeting: entered(design.Retargeting) } : null
  const selection = {
    defence: assumptions.defence,
    eccm: entered(assumptions.defensiveEccm),
    ecm: entered(assumptions.ecm),
    remaining: entered(assumptions.remaining),
  }
  const shipTons = entered(classInput ? classInput.values.tons : assumptions.shipTons)
  const group = { count: entered(assumptions.launched), strengthTons: entered(assumptions.strengthTons), ecm: entered(assumptions.decoyEcm) }
  const report = {
    model: ADVANCED_MODEL,
    missile,
    saved,
    scenario: target,
    classInput,
    assumptions: { selection, shipTons, group },
    sources: {
      targetSpeed: classInput ? 'classInput.fields.speed' : 'assumed',
      jammer: classInput ? 'classInput.fields.jammer' : 'assumed',
      modifier: 'assumed',
      shipTons: classInput ? 'classInput.fields.tons' : 'assumed',
      defence: 'assumed',
      defensiveEccm: 'assumed',
      ecm: saved && saved.ecm !== null && saved.ecm === selection.ecm ? 'saved' : 'assumed',
      remaining: 'assumed',
      group: 'assumed',
    },
    limits: [
      'Defensive selection follows a successful roll. It does not predict missile destruction or salvo survival.',
      'Remaining decoys apply to one missile. No prior shots or decoy losses are inferred.',
      'One group of identical ship decoys is assumed in flight for this pass. Launch demand, stock and readiness are unknown.',
      'Ship share is the fraction of successful hits left on the ship. The capped and whole-number percentages each include that share, without point defence or damage calculations.',
      'Retention needs hit counts per missile before diversion. No later attack is modelled.',
    ],
    baseline,
    retargeting: missileRetention({ target: 'ship', level: saved?.retargeting }),
  }

  if (missile.shipDecoy || missile.secondStageId !== 0) return { ...report, unavailable: baseline.raw.inputs.missing, curves: null }

  const eccm = entered(missile.eccm)
  const actual = diversion(shipTons, eccm, group)
  const advantage = actual.result.value && group.count > 0 ? Math.max(0, eccm - group.ecm) : null
  const shipDecoys = advantage === null ? [] : including(advantage).map((step) => ({
    advantage: step,
    current: step === advantage,
    ...(step === advantage ? actual : diversion(shipTons, group.ecm + step, group)),
  }))

  // Only the selected ECCM shares the hit scenario's jammer penalty. Other rows compare diversion alone.
  const onShip = ({ value }) => actual.shipShare === null || value === null ? null : value * actual.shipShare

  return {
    ...report,
    selection: defensiveSelection(selection),
    ship: { ...actual, advantage, cappedPercentOnShip: onShip(baseline.capped), rollPercentOnShip: onShip(baseline.roll) },
    curves: { missileEcm: selectionCurve(selection, 'ecm'), remaining: selectionCurve(selection, 'remaining'), shipDecoys },
  }
}

// Build the two longer hit curves only for the download. The hit panel already draws them.
export const sensitivityExport = (report) => {
  const input = { missile: report.missile, ...report.scenario }

  return {
    ...report,
    rules: ADVANCED_RULES,
    curves: report.curves && { ...report.curves, jammer: jammerCurve(input), speed: speedCurve(input) },
  }
}
