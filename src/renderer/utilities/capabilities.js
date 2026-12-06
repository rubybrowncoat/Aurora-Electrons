import { fieldWords, ofRule, registerRule, unavailable, valueOrNull } from './provenance'

export const STATED_FORMULA_VERSION = '3.3.x'

// The seven columns added in Aurora 3.0 identify the save line. The Aurora 3.0–3.3 saves share a schema and carry no version stamp that tells those releases apart.
const SIGNATURE_COLUMNS = Object.freeze({
  FCT_Game: Object.freeze(['LostColonies', 'GenerateNonOxygenRaces', 'NoShieldTechnology', 'OrbitalMovementInSubPulse']),
  FCT_Ship: Object.freeze(['ShipSeniorCO']),
  FCT_Race: Object.freeze(['NoResearchProjects']),
  FCT_Population: Object.freeze(['AlienArtifacts']),
})

export const LINE_SIGNATURE = Object.freeze(Object.entries(SIGNATURE_COLUMNS).flatMap(([table, columns]) => columns.map((column) => [table, column].join('.'))))

// The columns the formula version rests on: the same seven, since a save has all of them only when it is of the line, and a save that is not is not known to be played under the rules the app states.
const FORMULA_COLUMNS = LINE_SIGNATURE

const FORMULA = 'capability.formulaVersion'

registerRule({
  id: FORMULA,
  versions: [STATED_FORMULA_VERSION],
  verification: 'assumed',
  structure: FORMULA_COLUMNS,
  note: 'A save carries no explicit game version stamp. A save that has all seven signature fields is taken to use the supported rule set; any missing signature field leaves the rule set unconfirmed.',
})

// The saves the app says it reads, as About, the refusal notice, the release title and the first line of the release notes word them ('3.x'): every minor of the stated major, since a 3.0, 3.1, 3.2 and 3.3 save is read as one line (owner decision 2026-11-07). It is the stated version's major, so a move of the line moves it, while `STATED_FORMULA_VERSION` stays what the formula and the package line are checked against.
export const READ_SAVES = `${STATED_FORMULA_VERSION.split('.')[0]}.x`

// The words of a refusal, by the reason of `lineResult`: `notice` is the sentence the Unsupported save panel opens with, `status` the line the save status says.
export const REFUSALS = Object.freeze({
  'not-aurora': Object.freeze({ notice: 'The file has no game table, so it is not an Aurora save.', status: 'refused: no game table' }),
  'pre-3.0': Object.freeze({ notice: `The save is not shaped like an Aurora ${READ_SAVES} save: none of the ${LINE_SIGNATURE.length} columns Aurora 3.0 added is in it. A save of Aurora 2.7 is read by the Aurora Electrons 2.7.x line, releases 2.7.N from the release/2.7 branch (2.7.11 as of this release); a save from before Aurora 2.7 is read by Aurora Electrons 0.11.0.`, status: `refused: not a ${READ_SAVES} save (none of the ${LINE_SIGNATURE.length} columns Aurora 3.0 added)` }),
})

const signatureSql = Object.keys(SIGNATURE_COLUMNS).map((table) => `select '${table}' as tbl, name from pragma_table_xinfo('${table}')`).join(' union all ')

// Column names by table from the line check's schema read.
const schemaOf = (rows) => {
  const schema = new Map()

  rows.forEach(({ tbl, name }) => {
    const key = tbl.toLowerCase()

    if (!schema.has(key)) {
      schema.set(key, new Set())
    }

    schema.get(key).add(String(name).toLowerCase())
  })

  return schema
}

const hasTable = (schema, table) => schema.has(table.toLowerCase())

const hasColumn = (schema, table, column) => hasTable(schema, table) && schema.get(table.toLowerCase()).has(column.toLowerCase())

// The formula version of the save as a result of 'capability.formulaVersion': the stated one, assumed, when the save has every column of the line's signature, unavailable (naming the absent columns in words) otherwise, so a save from before 3.0 and a damaged 3.x save state no formula version. Separate from the structure checks: a save can have every column a report reads and still be of another game version.
export const formulaResult = (schema) => {
  const missing = FORMULA_COLUMNS.filter((field) => {
    const [table, column] = field.split('.')

    return !hasColumn(schema, table, column)
  })

  if (missing.length) {
    return unavailable({ rule: FORMULA, missing: missing.map(fieldWords), present: FORMULA_COLUMNS.filter((field) => !missing.includes(field)) })
  }

  return ofRule({ rule: FORMULA, value: STATED_FORMULA_VERSION, inputs: { present: FORMULA_COLUMNS } })
}

// A game table and any signature column establish the line. An incomplete save of that line can still fail when a page reads it.
const lineResult = (schema) => {
  if (!hasTable(schema, 'FCT_Game')) {
    return Object.freeze({ status: 'refused', reason: 'not-aurora', line: null, missing: Object.freeze([]) })
  }

  if (!Object.entries(SIGNATURE_COLUMNS).some(([table, columns]) => columns.some((column) => hasColumn(schema, table, column)))) {
    return Object.freeze({ status: 'refused', reason: 'pre-3.0', line: null, missing: LINE_SIGNATURE })
  }

  return Object.freeze({ status: 'accepted', reason: null, line: STATED_FORMULA_VERSION })
}

// The formula version the save's schema stands for: the stated one ('3.3.x') for a save with every column of the line's signature, null for any other shape, and the loading rules are then not settled (`loadingRulesHold`). The signature spans four tables, so all of them are read here.
export const loadFormulaResult = async (database) => {
  const [rows] = await database.query(signatureSql)

  return formulaResult(schemaOf(rows))
}

// The same read as the version alone, null when the save states none, for the reports that need only the string.
export const loadFormulaVersion = async (database) => valueOrNull(await loadFormulaResult(database))

// Only inspect the save-line markers; what a page can read is determined by the page's actual reads.
export const preflight = async (database) => {
  const [rows] = await database.query(signatureSql, { raw: true })

  return lineResult(schemaOf(rows))
}
