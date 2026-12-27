import { baselinePresetId, resolveAppearance } from '../appearance'
import { at, hex, over, parseColor, ratio } from '../appearance-contrast'
import { contrastReport } from '../appearance-file'
import { editInk, inkGroups } from './inks'

const fields = new Map(inkGroups.flatMap(({ fields }) => fields.map((field) => [field.path, field])))
const measure = ({ mode, roles }) => contrastReport({ mode, ...roles }, { baseline: resolveAppearance(baselinePresetId(mode)), includeMeasurements: true })
const useKey = ({ label, surfacePath, state }) => `${label}:${surfacePath}:${state || ''}`

// Move the largest-changing channel a byte at a time toward either endpoint. Mixing with white or black preserves RGB hue until rounding. Keep the ink's opacity, including any additional opacity at the point of use.
const adjust = (document, field, uses) => {
  const original = parseColor(at(document.roles, field.path))
  const targets = uses.map(({ minimum, surface, foreground, color }) => ({ minimum, surface: parseColor(surface), alpha: parseColor(foreground ?? color).a }))
  const { r, g, b } = original
  const endpoints = [{ value: 0, distance: Math.max(r, g, b) }, { value: 255, distance: 255 - Math.min(r, g, b) }]
  for (let step = 1; step <= 255; step++) {
    for (const { value, distance } of endpoints) {
      if (step > distance) continue
      const candidate = parseColor(hex(over({ r: value, g: value, b: value, a: step / distance }, original)))
      if (!targets.every(({ minimum, surface, alpha }) => ratio(over({ ...candidate, a: alpha }, surface), surface) >= minimum)) continue
      const rgb = hex(candidate)
      if (field.kind === 'list' && document.roles[field.group][field.key].some((other) => other.toLowerCase() === rgb)) continue
      return editInk(document, field, 'rgb', rgb)
    }
  }
  return document
}

// A projection against the old backgrounds only selects candidates. The actual result includes all the changed fills, washes, derived inks and baseline exemptions together.
export const proposeRepairs = (document, only = null) => {
  const before = measure(document)
  const paths = new Set(before.findings.map(({ path }) => path).filter((path) => path && (!only || path === only)))
  const edits = []
  const skipped = []
  let next = document
  for (const path of paths) {
    const uses = before.measurements.filter((row) => row.path === path)
    const changed = adjust(next, fields.get(path), uses)
    if (changed === next) {
      skipped.push(path)
      continue
    }
    next = changed
    edits.push({ path, from: at(document.roles, path), to: at(next.roles, path) })
  }
  const result = edits.length ? measure(next) : before
  const prior = new Map(before.measurements.map((row) => [useKey(row), row]))
  const comparisons = []
  let resolved = 0
  let added = 0
  for (const row of result.measurements) {
    const old = prior.get(useKey(row))
    prior.delete(useKey(row))
    if (old?.pass && row.pass && old.ratio === row.ratio) continue
    if (!row.pass && (!old || old.pass)) added++
    if (row.pass && old && !old.pass) resolved++
    comparisons.push({ ...row, previous: old?.ratio, failed: old && !old.pass })
  }
  // Restoring an original named ink or fill can reinstate a baseline exception. It is not a measured pass.
  for (const row of prior.values()) comparisons.push({ ...row, previous: row.ratio, failed: !row.pass, ratio: null, pass: null })
  comparisons.sort((a, b) => Number(a.pass) - Number(b.pass) || Number(b.failed) - Number(a.failed))
  return Object.freeze({ original: document, next, edits, skipped, comparisons, resolved, added, outstanding: result.findings.length, blocking: result.blocking.length })
}

// Electrons documents are replaced, never edited in place. A later manual edit invalidates both accepting a suggestion and undoing over that edit.
export const repairedDocument = (current, proposal, undo = false) => {
  if (!proposal.edits.length || current !== (undo ? proposal.next : proposal.original)) return null
  return undo ? proposal.original : proposal.next
}
