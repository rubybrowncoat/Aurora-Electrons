import { PAGES, needsRace } from '../src/renderer/utilities/navigation'
import { findPages } from '../src/renderer/utilities/page-finder'
import assert from './lib/bounded-assert'

const openPages = PAGES.filter((page) => !page.hidden && !page.planned)
const noneHidden = () => false
const cases = [
  ['historical graphs', '/history', { chart: 'wealth' }],
  ['mineral deficit', '/mineral-outlook', { find: 'mineral-outlook.runway' }],
  ['civilian orders', '/information', { find: 'information.work-orders' }],
  ['cycling freight', '/hauling', { find: 'hauling.repeating-routes' }],
  ['zero cost worlds', '/habitability', { find: 'habitability.candidates', free: '1' }],
  ['unused mines', '/warnings', { check: 'wasted-mining-capacity' }],
  ['unstabilised points', '/lagrange', { find: 'lagrange.bodies', stabilise: '1' }],
  ['unstabilized jump points', '/lagrange', { find: 'lagrange.jump-point-infrastructure', gates: 'none' }],
  ['grid arrange', '/map', { find: 'map.arrange' }],
  ['refit matrix', '/shipyards', { view: 'refits' }],
  ['short turns', '/log', { find: 'log.checklist' }],
  ['research goals', '/technologies', { view: 'goals' }],
  ['lab allocation', '/technologies', { view: 'allocation' }],
  ['rank preview', '/commanders', { find: 'commanders.profiles' }],
]
let passed = 0
let total = 0
const check = (name, test) => {
  total++
  try {
    test()
    passed++
  } catch (error) {
    console.error(name, error)
  }
}

for (const [term, route, query] of cases) {
  check(`${term} opens the selected task from the keyboard without bypassing a race lock`, () => {
    const [first] = findPages(openPages, term, noneHidden).pages
    const [path, params] = first.route.split('?')
    const keys = new URLSearchParams(params)

    assert.equal(path, route)
    for (const [key, value] of Object.entries(query)) assert.equal(keys.get(key), value)
    assert.ok(!findPages(openPages.filter((page) => !needsRace(page.route)), term, noneHidden).pages.some((hit) => hit.route.split('?')[0] === route))
  })
}

check('the hidden section cannot be reached by an alias or its section title', () => {
  for (const term of ['civilian orders', 'civilian work orders']) {
    const result = findPages(openPages, term, (key) => key === 'information.work-orders')

    assert.ok(result.omitted > 0)
    assert.ok(!result.pages.some((page) => page.route.includes('information.work-orders')))
  }
})
check('a recording lock excludes the history page and individual charts', () => {
  const allowed = openPages.filter((page) => !page.requiresHistory)

  assert.ok(!findPages(allowed, 'history', noneHidden).pages.some((page) => page.route.startsWith('/history')))
})
check('an exact page match still opens the regular page, and a custom page keeps its own route', () => {
  const pages = [...openPages, { route: '/custom?page=abc', title: 'Freight log', tab: 'Freight log', custom: true }]

  assert.equal(findPages(pages, '  GAME LOG ', noneHidden).pages[0].route, '/log')
  assert.equal(findPages(pages, 'freight log', noneHidden).pages[0].route, '/custom?page=abc')
})

console.log(`${passed} of ${total} task finder checks passed`)
if (passed !== total) process.exitCode = 1
