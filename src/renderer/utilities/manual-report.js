import { makeReport, stat } from './design-export'
import { MANUAL_MINERALS, manualProblems, manualTotals } from './manual-components'
import { STATUS, valueOrNull } from './provenance'

export const MANUAL_COLUMNS = Object.freeze([
  { key: 'sizeHS', label: 'Size', unit: 'HS' },
  { key: 'tons', label: 'Mass', unit: 'tons' },
  { key: 'cost', label: 'Cost', unit: 'BP' },
  { key: 'crew', label: 'Crew', unit: '' },
  { key: 'powerDemand', label: 'Power per shot', unit: '' },
  ...MANUAL_MINERALS.map((key) => ({ key, label: key, unit: 'units' })),
])

// A blank mineral only invalidates that mineral's total. The shared vector status applies to the complete recipe.
export const manualMinerals = (rows) => MANUAL_MINERALS.map((name) => {
  let amount = 0

  for (const row of rows) {
    if (row.minerals[name] === null) return { name, amount: null }
    amount += row.minerals[name] * row.count
  }
  return { name, amount }
})

const fitting = (id, inputs, origin) => {
  const { results } = manualTotals(inputs.rows)
  const fields = {}

  for (const key of ['sizeHS', 'tons', 'cost', 'crew', 'powerDemand']) fields[key] = stat(valueOrNull(results[key]), results[key])
  for (const { name, amount } of manualMinerals(inputs.rows)) {
    const missing = amount === null ? inputs.rows.filter((row) => row.minerals[name] === null).map((row) => `${row.name}: ${name}`) : []

    fields[name] = stat(amount, { rule: results.minerals.rule, status: missing.length ? STATUS.UNAVAILABLE : STATUS.ASSUMED, missing })
  }
  return { id, name: inputs.name, origin, inputs, fields }
}

export const manualReport = ({ entry, entries, rows, name, dirty, destination }) => {
  const baseline = entry && !entry.ahead ? fitting(`manual:${entry.uuid}:${entry.revision}`, entry.payload, 'Saved manual fit') : null
  const alternatives = entries.filter((item) => !item.ahead && item.uuid !== entry?.uuid).map((item) => fitting(`manual:${item.uuid}:${item.revision}`, item.payload, 'Saved manual fit'))

  if (rows.length && dirty && !entry?.ahead) alternatives.unshift(fitting('manual:draft', { name: name.trim() || 'Unsaved fittings', rows }, 'Manual draft'))
  if (!baseline && !alternatives.length) return null
  return makeReport({ kind: 'manual', scenario: destination, columns: MANUAL_COLUMNS, baseline, rows: alternatives, assumptions: ['Manual fittings only. Weapon performance, sensor coverage and reactor output are unknown.'] })
}

export const checkManualFit = (row) => {
  const [problem] = manualProblems(row.inputs)

  if (problem) throw new Error(problem)
  const expected = fitting(row.id, row.inputs, row.origin)

  if (row.name !== expected.name || MANUAL_COLUMNS.some(({ key }) => row.fields[key].value !== expected.fields[key].value || row.fields[key].status !== expected.fields[key].status)) throw new Error('The saved totals do not match the manual components.')
}

export const manualSummaryLines = ({ fields, inputs }, format) => [
  MANUAL_COLUMNS.slice(0, 5).filter(({ key }) => fields[key].value !== null).map(({ key, label, unit }) => `${label} ${format(fields[key].value)}${unit ? ` ${unit}` : ''}`).join('    '),
  ...inputs.rows.map((row) => `${format(row.count)} × ${row.name} (${format(row.size)} ${row.unit.toUpperCase()} each)`),
]
