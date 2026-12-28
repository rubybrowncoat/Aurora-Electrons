const BONUS_NAMES = {
  1: 'Crew Training',
  10: 'Ground Combat Defence',
  12: 'Ground Combat Training',
  13: 'Reaction',
  21: 'Tactical',
  30: 'Ground Combat Offence',
  31: 'Ground Combat Artillery',
  32: 'Ground Combat Manoeuvre',
}

const terms = (ids) => ids.map((id) => ({ id, name: BONUS_NAMES[id] }))

const groundTerms = terms([30, 10, 32, 12, 31])
const groundProfile = (id, name, weights) => ({ id, name, type: 1, fallback: 0, terms: groundTerms, weights })

// The first two presets follow the public NavalPyramidRefresh and GroundPyramidRefresh proposals. The four role presets are planning choices, not promotion or appointment rules.
export const OFFICER_PROFILES = [
  { id: 'naval', name: 'Naval 3/2/1', type: 0, fallback: 1, terms: terms([13, 21, 1]), weights: [3, 2, 1] },
  groundProfile('ground', 'Ground 5/4/3/2/1', [5, 4, 3, 2, 1]),
  groundProfile('attack', 'Attack', [5, 2, 3, 1, 4]),
  groundProfile('defence', 'Defence', [2, 5, 1, 3, 4]),
  groundProfile('artillery', 'Artillery', [2, 1, 3, 4, 5]),
  groundProfile('training', 'Training', [2, 3, 1, 5, 4]),
]

const profileIssues = (bonusTypes, profile, weights) => {
  const issues = []
  const branch = profile.type === 0 ? 'Naval' : 'Ground'

  for (const { id, name } of profile.terms) {
    const label = name.toLowerCase()
    const matches = (bonusTypes || []).filter((bonus) => bonus.BonusID === id || String(bonus.Description).trim().toLowerCase() === label)
    const [bonus] = matches

    if (matches.length !== 1 || bonus.BonusID !== id || bonus.Description !== name || bonus[branch] !== 1 || bonus.Percentage !== 1) {
      issues.push(`${name} requires a unique ${branch.toLowerCase()} multiplier with bonus ID ${id}.`)
    }
  }

  if (!Array.isArray(weights) || weights.length !== profile.terms.length || !profile.terms.every((_, index) => Number.isInteger(weights[index]) && weights[index] >= 0 && weights[index] <= 100) || !weights.some(Boolean)) {
    issues.push('Use whole weights from 0 to 100 with at least one positive weight.')
  }

  return issues
}

// Work in the thousandths used for commander bonuses so equal scores stay tied regardless of addition order.
const units = (value) => Math.round(value * 1000)

// The roster map keeps the last value for each ID. Only reparse the grouped text when it contains more entries than the map: a duplicate counts once at its maximum for the score but every stored value counts in the tie-break.
const storedBonuses = ({ bonuses, Bonuses }) => {
  let total = 0
  let separator = Bonuses ? 0 : -1

  for (const id in bonuses) {
    total += units(bonuses[id])
    if (separator !== -1) {
      separator = Bonuses.indexOf(',', separator + 1)
    }
  }

  if (separator === -1) {
    return { bonuses, total: total / 1000 }
  }

  const maxima = {}

  total = 0
  for (const pair of Bonuses.split(',')) {
    const [id, value] = pair.split(':').map(Number)

    maxima[id] = Math.max(maxima[id] ?? value, value)
    total += units(value)
  }

  return { bonuses: maxima, total: total / 1000 }
}

const breakTie = (a, b) => b.total - a.total || a.person.CommanderID - b.person.CommanderID

export const officerRanking = (people, bonusTypes, profile, weights, { GameID, RaceID }) => {
  const issues = profileIssues(bonusTypes, profile, weights)
  const rows = []

  if (issues.length) {
    return { rows, issues }
  }

  const adjusted = profile.weights.some((weight, index) => weight !== weights[index])

  for (const person of people) {
    if (person.GameID !== GameID || person.RaceID !== RaceID || person.CommanderType !== profile.type || person.Deceased !== 0 || person.RetireStatus !== 0 || person.Prisoner !== 0) {
      continue
    }

    const { bonuses, total } = storedBonuses(person)
    let preset = 0
    let score = 0
    const contributions = profile.terms.map(({ id }, index) => {
      const stored = bonuses[id]
      const value = stored ?? profile.fallback
      const amount = units(value)
      const points = amount * weights[index]

      score += points
      if (adjusted) {
        preset += amount * profile.weights[index]
      }

      return { value, missing: stored === undefined, points: points / 1000 }
    })

    rows.push({ person, score: score / 1000, total, before: preset, position: 0, contributions })
  }

  if (adjusted) {
    rows.sort((a, b) => b.before - a.before || breakTie(a, b))
    rows.forEach((row, index) => { row.before = index + 1 })
  }

  rows.sort((a, b) => b.score - a.score || breakTie(a, b))
  rows.forEach((row, index) => {
    row.position = index + 1
    if (!adjusted) {
      row.before = row.position
    }
  })

  return { rows, issues }
}
