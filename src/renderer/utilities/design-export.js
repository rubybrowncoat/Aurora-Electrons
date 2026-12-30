import { csvLine } from './csv-cell'
import { quoteLabelRefs } from './label-ref'
import { separatedNumber } from './math'
import { STATUS, STATUSES } from './provenance'
import { RUN_STATUS, TERMINATION } from './search-run'

const FORMAT = 'aurora-design-comparison'
const SCHEMA = 1
const RUN_KINDS = { propulsion: 'engine-search', missile: 'missile-search' }
// The comparisons that come from no search, with what they say in place of a search status.
const WITHOUT_SEARCH = { manual: 'Manual fittings', class: 'Class alternatives' }
const REASONS = {
  [RUN_STATUS.COMPLETE]: [TERMINATION.EXHAUSTED],
  [RUN_STATUS.CANCELLED]: [TERMINATION.CANCELLED],
  [RUN_STATUS.TRUNCATED]: [TERMINATION.CANDIDATE_BUDGET, TERMINATION.TIME_BUDGET, TERMINATION.SIZING_BUDGET],
}
const text = (value) => typeof value === 'string' && value.trim() !== ''
const texts = (value) => Array.isArray(value) && value.every(text)
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value)
const distinct = (values) => [...new Set(values)]
const count = (value) => Number.isSafeInteger(value) && value >= 0
const unknown = (status) => status === STATUS.UNAVAILABLE || status === STATUS.UNLEARNT

export const stat = (value, basis) => ({
  value,
  status: basis.status,
  rule: basis.rule.id || basis.rule,
  versions: basis.rule.versions || basis.versions,
  assumptions: (basis.assumptions || []).map(quoteLabelRefs),
  missing: basis.inputs ? [...basis.inputs.missing, ...basis.inputs.hidden] : basis.missing || [],
})

const check = (condition, field) => {
  if (!condition) throw new Error(`Invalid design comparison: ${field}.`)
}

const validateRun = (kind, run) => {
  if (Object.hasOwn(WITHOUT_SEARCH, kind)) {
    check(run === null, 'unexpected search details')
    return
  }
  check(object(run) && object(run.descriptor) && object(run.counts), 'missing search details')
  const { descriptor, status, termination, incomplete, counts } = run

  check(descriptor.kind === RUN_KINDS[kind] && text(descriptor.id) && text(descriptor.inputKey) && object(descriptor.input) && object(descriptor.domain) && object(descriptor.budget), 'search inputs')
  check(Object.hasOwn(REASONS, status) && REASONS[status].includes(termination) && incomplete === (status !== RUN_STATUS.COMPLETE), 'search outcome')
  if (termination === TERMINATION.SIZING_BUDGET) check(kind === 'propulsion' && !counts.unexplored, 'fuel sizing outcome')
  check(['evaluated', 'feasible', 'retained'].every((key) => count(counts[key])) && ['total', 'pruned', 'unexplored'].every((key) => counts[key] === null || count(counts[key])), 'candidate counts')
  check(counts.total === descriptor.domain.total && (counts.total === null || counts.evaluated + counts.pruned + counts.unexplored === counts.total) && (incomplete || !counts.unexplored), 'search coverage')
}

// A report is an observation of the retained results, not instructions to start a search. Re-running a timed or stopped search could produce a different set of candidates.
const validate = (report, kind, columns) => {
  check(object(report) && report.format === FORMAT && report.version === SCHEMA, 'unrecognised file or version')
  check(report.kind === kind, 'the file belongs to a different planner')
  validateRun(kind, report.run)
  check(object(report.scenario) && (report.brief === null || object(report.brief)) && texts(report.assumptions), 'scenario or assumptions')
  check(Array.isArray(report.columns) && report.columns.length === columns.length && columns.every(({ key, unit, label }, i) => {
    const column = report.columns[i]

    return object(column) && column.key === key && column.unit === unit && column.label === label
  }), 'figures or units')
  check(Array.isArray(report.rows), 'candidate list')
  if (report.run) {
    // The frontiers can retain candidates outside the ranked list, but every listed candidate must have been retained and feasible.
    const { evaluated, feasible, retained } = report.run.counts

    check(report.rows.length <= retained && retained <= feasible && feasible <= evaluated, 'listed and retained candidates')
  }
  const ids = new Set()
  const validateRow = (row) => {
    check(object(row) && text(row.id) && !ids.has(row.id) && text(row.name) && text(row.origin) && object(row.inputs), 'candidate identity or inputs')
    ids.add(row.id)
    check(object(row.fields) && Object.keys(row.fields).length === columns.length, 'candidate figures')
    for (const { key } of columns) {
      const field = row.fields[key]

      check(object(field) && STATUSES.includes(field.status) && text(field.rule) && texts(field.versions) && field.versions.length && texts(field.assumptions) && texts(field.missing), `basis of ${key}`)
      check(unknown(field.status) ? field.value === null && field.missing.length : Number.isFinite(field.value), `value or missing inputs of ${key}`)
    }
  }

  if (report.baseline !== null) validateRow(report.baseline)
  report.rows.forEach(validateRow)
  return Object.freeze(report)
}

const jsonValue = (key, value) => {
  check(key !== '__proto__' && (typeof value !== 'number' || Number.isFinite(value)), 'unreadable input')
  return value
}

export const makeReport = ({ kind, outcome = null, scenario, brief = null, columns, baseline = null, rows, assumptions = [] }) => {
  const run = outcome && { descriptor: outcome.descriptor, status: outcome.status, termination: outcome.termination, incomplete: outcome.incomplete, counts: outcome.counts }
  const report = { format: FORMAT, version: SCHEMA, kind, run, scenario, brief, columns, baseline, rows, assumptions: assumptions.map(quoteLabelRefs) }

  // The runner retains references to the caller's inputs. Detach once, when opening the comparison, before another edit can change the file or its assumptions.
  return validate(JSON.parse(JSON.stringify(report, jsonValue)), kind, columns)
}

export const readReport = (source, kind, columns) => {
  let report

  try {
    report = JSON.parse(source, jsonValue)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    throw new Error('The file does not contain valid JSON.')
  }
  return validate(report, kind, columns)
}

// The saved baseline is separate from the page of alternatives. Neither the filter nor the page count includes it.
export const comparisonPage = (rows, { query = '', origin = null, page = 1, size = 10 } = {}) => {
  const needle = query.trim().toLowerCase()
  const matches = needle || origin ? rows.filter((row) => (!origin || row.origin === origin) && (!needle || [row.name, row.origin, row.id].some((value) => value.toLowerCase().includes(needle)))) : rows
  const pages = Math.ceil(matches.length / size)
  const current = pages ? Math.max(1, Math.min(page, pages)) : 0
  const start = pages ? (current - 1) * size : 0

  return { matches, page: current, pages, start, rows: matches.slice(start, start + size) }
}

export const difference = (row, baseline, key) => {
  if (!baseline || row === baseline) return null
  const before = baseline.fields[key].value
  const after = row.fields[key].value

  return before === null || after === null ? null : after - before
}

export const searchStatus = (report, format = String) => {
  if (!report.run) return WITHOUT_SEARCH[report.kind]
  const { incomplete, termination, counts } = report.run
  const progress = counts.total === null ? `${format(counts.evaluated)} evaluated` : `${format(counts.evaluated)} of ${format(counts.total)} evaluated`
  const pruned = counts.pruned ? ` · ${format(counts.pruned)} ruled out` : ''

  const reason = termination === TERMINATION.CANCELLED ? 'cancelled' : termination === TERMINATION.CANDIDATE_BUDGET ? 'candidate limit reached' : termination === TERMINATION.SIZING_BUDGET ? 'fuel sizing unresolved' : 'time limit reached'

  return `${incomplete ? `Incomplete: ${reason}` : 'Complete'} · ${progress}${pruned} · ${format(counts.feasible)} ${counts.feasible === 1 ? 'meets' : 'meet'} the targets`
}

export const comparisonCsv = (report, rows) => {
  const { run, columns, baseline } = report
  const headings = columns.map(({ label, unit }) => unit ? `${label} (${unit})` : label)
  const header = ['Candidate ID', 'Name', 'Origin', 'Baseline', 'Search', 'Termination', 'Run ID', 'Assumptions', 'Inputs', ...headings.flatMap((heading) => [heading, `${heading} change`, `${heading} status`, `${heading} rule`, `${heading} versions`, `${heading} missing`])]
  const status = searchStatus(report)
  const line = (row) => {
    const figures = columns.flatMap(({ key }) => {
      const field = row?.fields[key]

      return field ? [field.value, difference(row, baseline, key), field.status, field.rule, field.versions.join('; '), field.missing.join('; ')] : [null, null, null, null, null, null]
    })
    const assumptions = distinct([...report.assumptions, ...Object.values(row?.fields || {}).flatMap((field) => field.assumptions)])

    return csvLine([row?.id, row?.name, row?.origin, row ? row === baseline : null, status, run?.termination, run?.descriptor.id, assumptions.join('; '), row && JSON.stringify(row.inputs), ...figures])
  }
  const lines = [csvLine(header)]

  if (baseline) lines.push(line(baseline))
  for (const row of rows) lines.push(line(row))
  if (lines.length === 1) lines.push(line(null))
  return lines.join('\n')
}

export const comparisonSummary = (report, row, summaryLines, format = separatedNumber) => {
  const notes = report.assumptions
  const estimates = report.columns.filter(({ key }) => row.fields[key].status === STATUS.ESTIMATED).map(({ label }) => label)

  return [`${row.name} · ${row.origin}`, ...summaryLines(row, format), ...(report.run ? [searchStatus(report, format)] : []), ...(estimates.length ? [`Estimated: ${estimates.join(', ')}`] : []), ...notes].join('\n')
}
