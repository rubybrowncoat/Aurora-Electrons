import { MAPPED_COLOURS } from '../aurora-palette'
import { inkGroups } from './inks'
import { copyAuroraColours } from './library'

const families = [
  { title: 'Interface and text', keys: ['surfaces', 'inks'] },
  { title: 'Space and maps', keys: ['space'] },
  { title: 'Contacts', keys: ['contacts'] },
  { title: 'Survey', keys: ['survey'] },
  { title: 'Alerts', keys: ['severity'] },
  { title: 'Planning', keys: ['plan'] },
]
const byRole = new Map(Object.entries(MAPPED_COLOURS).flatMap(([source, { roles, why }]) => roles.map((path) => [path, { source, why }])))
const destinations = inkGroups.flatMap(({ fields }) => fields).filter(({ path }) => byRole.has(path))

// A source can feed several independent checkboxes, including both the page and the map background.
export function transferPlan (theme, target) {
  const converted = copyAuroraColours(theme, target)
  const groups = families.map(({ title, keys }) => {
    const fields = destinations.filter(({ group }) => keys.includes(group)).map(({ group, key, path, label }) => {
      const { source, why } = byRole.get(path)
      const raw = theme.colors[source]
      const alpha = raw.length === 9 ? parseInt(raw.slice(7), 16) : 255
      return { group, key, path, label, source, why, alpha, raw, before: target.roles[group][key], after: converted.roles[group][key] }
    })
    return { title, fields }
  })
  return Object.freeze({ target, groups, fields: groups.flatMap(({ fields }) => fields) })
}

// Resolve every toggle from the captured pair, preserving explicit repairs on unaffected roles.
export function transferDocument (plan, selected, current = plan.target, previous = null) {
  const roles = { ...current.roles }
  for (const { group, key, path, before, after } of plan.fields) {
    const copy = selected.includes(path)
    if (previous && copy === previous.includes(path)) continue
    if (roles[group] === current.roles[group]) roles[group] = { ...roles[group] }
    roles[group][key] = copy ? after : before
  }
  return { ...current, roles }
}
