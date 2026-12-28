import { COMPONENT_TYPES, MINERALS, componentTotals, manualComponent } from './design-data'
import { MSP_PER_HS, TONS_PER_HS } from './design-rules'
import { parseNumber, readField } from './sweep-domain'

export { MINERALS as MANUAL_MINERALS }

const FIGURES = ['size', 'count', 'cost', 'crew', 'powerDemand']
const ROW_KEYS = ['id', 'name', 'typeId', 'unit', ...FIGURES, 'military', 'minerals']
const text = (value) => typeof value === 'string' && value.trim().length > 0
const exactKeys = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))

export const blankManualRow = (id) => ({ id, name: '', typeId: null, unit: 'hs', size: '', count: 1, cost: null, crew: null, powerDemand: null, military: null, minerals: Object.fromEntries(MINERALS.map((name) => [name, null])) })

// Only the editor accepts text for figures. Stored rows must already have numbers or explicit nulls.
const typedFigure = (raw, key, errors) => {
  if (typeof raw !== 'string') {
    return raw
  }

  if (!raw.trim()) {
    return null
  }

  const parsed = key === 'count' || key === 'crew' || key === 'typeId' ? readField(raw, { kind: 'count' }) : parseNumber(raw)

  if (parsed.error) {
    errors[key] = parsed.error
  } else if (parsed.value === 0 && parsed.decimal && parsed.decimal.digits !== 0n) {
    errors[key] = 'Enter a larger figure.'
  }

  return parsed.value
}

// Check the products and running sums before calling the shared totals. A missing figure in another row must not hide an overflow.
const validateRow = (row, errors, sums) => {
  const { id, name, typeId, unit, count, military, minerals } = row

  if (!text(id)) {
    errors.id = 'Enter a component ID.'
  }

  if (!text(name)) {
    errors.name = 'Enter a component name.'
  }

  if (typeId !== null && !(Number.isInteger(typeId) && Object.hasOwn(COMPONENT_TYPES, typeId))) {
    errors.typeId = 'Select a known component type.'
  } else {
    const family = typeId === null ? 'hs' : COMPONENT_TYPES[typeId].sizeFamily

    if (unit !== family) {
      errors.unit = `Use ${family.toUpperCase()} for this component.`
    }
  }

  if (military !== null && typeof military !== 'boolean') {
    errors.military = 'Select a classification or leave it unknown.'
  }

  const validCount = Number.isSafeInteger(count) && count > 0

  if (!validCount) {
    errors.count = 'Enter a positive whole number.'
  } else {
    sums.count += count

    if (!Number.isSafeInteger(sums.count)) {
      errors.count = 'Reduce the total number of components.'
    }
  }

  const checkFigure = (key, value) => {
    if (errors[key] || (value === null && key !== 'size')) {
      return
    }

    if (key === 'size' && !(Number.isFinite(value) && value > 0)) {
      errors.size = 'Enter a size above 0.'
    } else if (key === 'crew' && !(Number.isSafeInteger(value) && value >= 0)) {
      errors.crew = 'Enter a whole number of 0 or more.'
    } else if (!Number.isFinite(value) || value < 0) {
      errors[key] = 'Enter a finite number of 0 or more.'
    } else if (validCount) {
      const figure = key === 'size' ? (unit === 'msp' ? value / MSP_PER_HS : value) * TONS_PER_HS : value
      const total = (sums[key] || 0) + figure * count

      if (key === 'size' && figure === 0) {
        errors.size = 'Enter a larger size.'
      } else if (!Number.isFinite(total) || (key === 'crew' && !Number.isSafeInteger(total))) {
        errors[key] = 'Reduce the figure or the count.'
      }

      sums[key] = total
    }
  }

  checkFigure('size', row.size)
  checkFigure('cost', row.cost)
  checkFigure('crew', row.crew)
  checkFigure('powerDemand', row.powerDemand)

  for (const mineral of MINERALS) {
    checkFigure(mineral, minerals[mineral])
  }
}

export const readManualRow = (draft) => {
  const errors = {}
  const row = { ...draft, minerals: { ...draft.minerals } }

  if (text(row.name)) {
    row.name = row.name.trim()
  }

  row.typeId = typedFigure(row.typeId, 'typeId', errors)

  for (const key of FIGURES) {
    row[key] = typedFigure(row[key], key, errors)
  }

  for (const mineral of MINERALS) {
    row.minerals[mineral] = typedFigure(row.minerals[mineral], mineral, errors)
  }

  if (!exactKeys(row, ROW_KEYS) || !exactKeys(row.minerals, MINERALS)) {
    errors.name = 'Check the component fields.'
  }

  validateRow(row, errors, { count: 0 })

  return { row: Object.keys(errors).length ? null : row, errors }
}

const rowProblems = (rows) => {
  if (!Array.isArray(rows)) {
    return ['Provide a list of components.']
  }

  const ids = new Set()
  const sums = { count: 0 }
  const problems = []

  for (const [index, row] of rows.entries()) {
    const label = `Component ${index + 1}`

    if (!exactKeys(row, ROW_KEYS) || !exactKeys(row.minerals, MINERALS)) {
      problems.push(`${label}: Check the component and mineral fields.`)
      continue
    }

    const errors = {}

    validateRow(row, errors, sums)

    if (ids.has(row.id)) {
      errors.id = 'Use a distinct component ID.'
    }

    ids.add(row.id)

    for (const [field, message] of Object.entries(errors)) {
      problems.push(`${label}, ${field}: ${message}`)
    }
  }

  return problems
}

export const manualProblems = (payload) => {
  if (!exactKeys(payload, ['name', 'rows'])) {
    return ['Provide a scenario name and components only.']
  }

  const problems = rowProblems(payload.rows)

  if (!text(payload.name)) {
    problems.push('Enter a scenario name.')
  }

  if (Array.isArray(payload.rows) && !payload.rows.length) {
    problems.push('Add a component.')
  }

  return problems
}

export const manualEntries = (rows) => {
  const problems = rowProblems(rows)

  if (problems.length) {
    throw new Error(problems.join(' '))
  }

  return rows.map(({ id, name, typeId, unit, size, count, cost, crew, powerDemand, military, minerals }) => ({
    component: manualComponent({ id, name, typeId, [unit === 'msp' ? 'sizeMSP' : 'sizeHS']: size, cost, crew, powerDemand, minerals, flags: { military } }),
    count,
  }))
}

export const manualTotals = (rows) => componentTotals(manualEntries(rows))
