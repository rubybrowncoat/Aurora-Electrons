import { categoryTitleOf } from './navigation'
import { pageOfRoute, sectionsOf } from './sections'

// A task only names a place to look. It never invokes a command on the destination page.
const TASKS = [
  { path: '/history', key: 'history.chart.wealth', title: 'Historical graphs', keywords: 'history graphs history charts wealth over time treasury trends', query: { chart: 'wealth' } },
  { path: '/mineral-outlook', key: 'mineral-outlook.runway', title: 'Mineral deficit', keywords: 'mineral shortages minerals running out stockpile depletion' },
  { path: '/information', key: 'information.work-orders', title: 'Civilian orders', keywords: 'civilian work orders shipping lines freighter requests installations' },
  { path: '/hauling', key: 'hauling.repeating-routes', title: 'Cycling freight', keywords: 'cycling freighters cycling orders freight cycles repeating orders cargo deliveries' },
  { path: '/habitability', key: 'habitability.candidates', title: 'Zero cost worlds', keywords: 'zero colony cost cost 0 free colony planets habitable worlds', query: { free: '1' } },
  { path: '/warnings', key: 'warnings.group.colonies', title: 'Unused mines', keywords: 'idle mines wasted mining capacity inactive mines', query: { check: 'wasted-mining-capacity' } },
  { path: '/warnings', key: 'warnings.group.colonies', title: 'Mining assets to redeploy', keywords: 'exhausted mines unused orbital miners', query: { check: 'mining-redeployment' } },
  { path: '/lagrange', key: 'lagrange.bodies', title: 'Unstabilised points', keywords: 'unstabilized points unstabilised lagrange points to stabilise', query: { stabilise: '1' } },
  { path: '/lagrange', key: 'lagrange.jump-point-infrastructure', title: 'Unstabilised jump points', keywords: 'unstabilized jump points no gate ungated', query: { gates: 'none' } },
  { path: '/map', key: 'map.arrange', title: 'Arrange on a grid', keywords: 'grid arrange grid layout align systems' },
  { path: '/log', key: 'log.checklist', title: 'Short turns', keywords: 'short intervals 5 second turns stuck increments open fire boarding' },
  { path: '/technologies', key: 'technologies.goals', title: 'Research goals', keywords: 'shared research prerequisites technology goals', query: { view: 'goals' } },
  { path: '/technologies', key: 'technologies.allocation', title: 'Lab allocation', keywords: 'assign research labs allocate laboratories', query: { view: 'allocation' } },
  { path: '/commanders', key: 'commanders.profiles', title: 'Rank preview', keywords: 'preview promotions officer ranks' },
]

const normal = (text) => text.toLowerCase().replace(/[-\s]+/g, ' ').trim()
const catalogue = new Map()

// Expand families and translate the registry's view into the same route as the page switch. The list has no saved-game data or custom page state.
const destinations = (path) => {
  if (catalogue.has(path)) return catalogue.get(path)
  const sections = sectionsOf(pageOfRoute(path))
  const tasks = TASKS.filter((task) => task.path === path)
  const results = tasks.map((task) => ({ ...task, section: sections.find(({ key }) => key === task.key)?.title }))

  for (const { key, title, view, family } of sections) {
    if (tasks.some((task) => task.key === key && !task.query)) continue
    if (family === 'history.chart' && tasks.some((task) => task.key === key)) continue
    const query = family === 'history.chart' ? { chart: key.split('.')[2] } : view ? { [view.field]: view.value } : {}

    results.push({ key, title: family === 'history.chart' ? `${title} history` : title, query })
  }
  catalogue.set(path, results)
  return results
}

const score = (page, query) => {
  const title = normal(page.title)
  const at = normal([page.title, page.tab, categoryTitleOf(page), page.keywords || ''].join(' ')).indexOf(query)

  if (title === query) return 3000
  if (at >= 0) return 1000 - at
  let matched = 0

  for (const letter of title) {
    if (letter === query[matched]) matched++
  }
  return matched === query.length ? 10 : -1
}

// Only the already accessible pages are passed in. In particular a task cannot bypass the race or recording lock.
export const findPages = (pages, input, hidden) => {
  const query = normal(input)
  const hits = []
  let omitted = 0

  for (const page of pages) {
    const rank = score(page, query)

    if (rank >= 0) hits.push({ page, rank })
    if (query.length < 2 || page.custom || page.route.startsWith('/custom')) continue
    for (const target of destinations(page.route)) {
      const at = normal([target.title, target.section, target.keywords].join(' ')).indexOf(query)

      if (at < 0) continue
      if (hidden(target.key)) {
        omitted++
        continue
      }
      const queryKeys = target.query?.chart ? target.query : { find: target.key, ...target.query }
      const route = `${page.route}?${new URLSearchParams(queryKeys)}`
      const blurb = target.section ? `${page.title} · ${target.section}` : page.title

      hits.push({ page: { ...page, route, title: target.title, blurb, destination: target.key }, rank: normal(target.title) === query ? 2500 : at === 0 ? 980 : 800 - at })
    }
  }
  return { pages: hits.sort((a, b) => b.rank - a.rank).map(({ page }) => page), omitted }
}
