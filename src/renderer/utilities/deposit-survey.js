import { ofRule, registerRule, sumLearnt, unavailable, unlearnt } from './provenance'

const AMOUNT = 'minerals.surveyedAmount'

registerRule({
  id: AMOUNT,
  versions: ['3.3.x'],
  verification: 'confirmed',
  units: 't',
  structure: ['FCT_SystemBodySurveys', 'FCT_MineralDeposit.Amount'],
  note: 'Tonnage in surveyed deposits that meet the selected limits. Unsurveyed bodies may hold more.',
})

export const hiddenDeposits = (rule, hidden = 'the deposits of the body') => unlearnt({ rule, hidden, reveal: 'the race completes a geological survey of the body' })

// The visible subtotal and the unsurveyed part each contribute once. Keep the affected body count separate from the number of hidden inputs.
export const groundTotal = (amount, unreadable, { total, hidden }) => {
  if (unreadable) return unavailable({ rule: AMOUNT, missing: ['the amount or accessibility of a deposit'] })
  if (!hidden) return ofRule({ rule: AMOUNT, value: amount })

  const unseen = hiddenDeposits(AMOUNT, 'the deposits on each unsurveyed body')

  return total === hidden ? unseen : sumLearnt({ rule: AMOUNT, results: [ofRule({ rule: AMOUNT, value: amount }), unseen] })
}

// Count bodies, never unseen deposits. A survey belongs to one game and race, and repeated records for a body count once.
export const surveyScope = ({ GameID, RaceID }) => `from FCT_SystemBody as body left join (select distinct SystemBodyID from FCT_SystemBodySurveys where GameID = ${GameID} and RaceID = ${RaceID}) as survey on survey.SystemBodyID = body.SystemBodyID where body.GameID = ${GameID} and body.SystemID in (select SystemID from FCT_RaceSysSurvey where GameID = ${GameID} and RaceID = ${RaceID})`
