const fs = require('fs')
const path = require('path')
const assert = require('./lib/bounded-assert')
const { startPageServer } = require('./lib/page-server')
const { runE2e } = require('./lib/e2e-runner')
const { installScreen } = require('./lib/browser-observe')
const { mutating, refusePlanting } = require('./lib/no-mutations')
const { FIXTURE } = require('./lib/fixtures')
const pageLoading = require('./page-loading')
const root = path.resolve(__dirname, '..')
const out = path.join(root, '.omp', 'w1a-evidence')
const read = (file) => fs.readFileSync(path.join(root, 'src/renderer', file), 'utf8')
// Every capture is named after the run that took it, so a mutant's bubble can never be read as the real surface, and the log line names the file it wrote.
let runTag = 'unrun'
const shot = async (page, name) => { const file = `${name}--${runTag}.png`; fs.mkdirSync(out, { recursive: true }); await page.screenshot({ path: path.join(out, file) }); console.log('SHOT ' + file) }
const clearCaptures = () => { fs.mkdirSync(out, { recursive: true }); for (const file of fs.readdirSync(out)) if (file.endsWith('.png')) fs.unlinkSync(path.join(out, file)) }
const arrive = async (page, route) => { await page.evaluate((route) => window.$app.$router.push(route, () => {}, () => {}), route); await page.waitForFunction(pageLoading.arrived, route, { timeout: 90000 }); await page.waitForFunction(() => !document.querySelector('.v-progress-linear--active'), null, { timeout: 90000 }); await page.waitForTimeout(500) }
const prepare = async (page, base, route, size = { width: 1280, height: 720 }) => {
  await installScreen(page)
  await page.setViewportSize(size)
  await page.goto(base, { timeout: 90000 })
  const picker = page.locator('.empire-list').first()
  await picker.locator('.empire-list__game').filter({ hasText: `${FIXTURE.gameName} ·` }).first().click({ timeout: 90000 })
  if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) await picker.getByText(FIXTURE.raceName, { exact: true }).last().click()
  await arrive(page, route)
  await page.waitForSelector('.section-guide', { timeout: 90000 })
  await page.waitForTimeout(400)
}
const visible = async (page, selector) => await page.locator(`${selector}:visible`).count() > 0
const tabStops = (scope) => scope.locator('a[href],button,input,select,textarea,[tabindex]').evaluateAll((elements) => elements.filter((el) => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length).length)
const markerGeometry = (marker) => marker.evaluate((el) => {
  const trigger = el.matches('button') ? el : el.querySelector('button')
  const box = trigger.getBoundingClientRect()
  const marker = el.closest('.ae-help-marker')
  const row = marker.closest('tr')
  const height = row.offsetHeight
  const display = marker.style.display
  marker.style.display = 'none'
  const base = row.offsetHeight
  marker.style.display = display
  return { width: box.width, height: box.height, row: height, base }
})
const state = (page) => page.evaluate(() => ({ GameID: window.$app.$store.getters.GameID, RaceID: window.$app.$store.getters.RaceID, config: window.$app.$store.getters.config.store }))

// A section guide is addressed by its topic: the host is the panel (or container) that holds the guide tag as a direct child.
const hostOf = (page, topic) => page.locator(`.panel:has(> [data-guide-topic="${topic}"]), [data-guide-host]:has(> [data-guide-topic="${topic}"])`)
const control = (page, topic) => page.locator(`[data-guide-topic="${topic}"] .section-guide__activator`)
const regionOf = (page, topic) => page.locator(`[data-guide-topic="${topic}"] .section-guide__region`)
const openGuide = async (page, topic) => { if (!(await regionOf(page, topic).count())) await control(page, topic).click(); await regionOf(page, topic).waitFor() }
const closeGuide = async (page, topic) => { if (await regionOf(page, topic).count()) await regionOf(page, topic).getByRole('button', { name: 'Close guide', exact: true }).click() }
// The page index is the one place that opens or closes every guide at once.
const pageIndex = (page) => page.getByRole('button', { name: /^About / })
const everyGuide = async (page, label) => {
  await pageIndex(page).click()
  await page.getByRole('button', { name: label, exact: true }).click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(350)
}
const metrics = (page) => page.evaluate(() => ({ width: document.documentElement.scrollWidth, client: document.documentElement.clientWidth, height: document.documentElement.scrollHeight }))
// Paint order over the app bar and the section tabs, sampled on an 8 px grid: with every guide element made hit-testable for the moment, no guide element may stand above the chrome in the stack.
const chromeSurface = (page) => page.evaluate(() => {
  const probe = document.createElement('style')
  probe.textContent = '.section-guide, .section-guide * { pointer-events: auto !important }'
  document.head.appendChild(probe)
  const bar = document.querySelector('.v-app-bar')
  const box = bar.getBoundingClientRect()
  const stray = []
  let samples = 0
  for (let y = Math.max(1, Math.ceil(box.top)); y < box.bottom - 1; y += 8) {
    for (let x = 1; x < box.right - 1; x += 8) {
      samples++
      const stack = document.elementsFromPoint(x, y)
      const guide = stack.findIndex((el) => el.closest('.section-guide'))
      const chrome = stack.findIndex((el) => el.closest('.v-app-bar, .v-navigation-drawer'))
      if (guide !== -1 && (chrome === -1 || guide < chrome)) stray.push(`${Math.round(x)},${Math.round(y)} ${stack[guide].className}`)
    }
  }
  probe.remove()
  return { samples, stray: stray.slice(0, 5), count: stray.length }
})

// A numbered mark and the text of its target: the bubble must not cover a word the target draws, and must lie inside its section; while the target's corner is in the window the bubble must lie inside the window too. The text is the union of the target's rendered runs, each clipped by the scrollers above it and by the section, so text scrolled out of a table does not count.
const markClearance = (page) => page.evaluate(() => {
  const round = (value) => Math.round(value * 10) / 10
  const box = (rect) => ({ left: round(rect.left), top: round(rect.top), right: round(rect.right), bottom: round(rect.bottom) })
  const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  const clipOf = (el, host) => {
    const hostBox = host.getBoundingClientRect()
    const clip = { left: hostBox.left + host.clientLeft, top: hostBox.top + host.clientTop, right: hostBox.left + host.clientLeft + host.clientWidth, bottom: hostBox.top + host.clientTop + host.clientHeight }
    for (let parent = el; parent && parent !== host; parent = parent.parentElement) {
      const style = getComputedStyle(parent)
      if (!/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) continue
      const bounds = parent.getBoundingClientRect()
      clip.left = Math.max(clip.left, bounds.left)
      clip.top = Math.max(clip.top, bounds.top)
      clip.right = Math.min(clip.right, bounds.right)
      clip.bottom = Math.min(clip.bottom, bounds.bottom)
    }
    return clip
  }
  const textOf = (el, host) => {
    const range = document.createRange()
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let union = null
    while (walker.nextNode()) {
      const node = walker.currentNode
      const style = node.parentElement ? getComputedStyle(node.parentElement) : null
      if (!style || style.visibility !== 'visible' || style.display === 'none' || !node.nodeValue || !node.nodeValue.trim()) continue
      const clip = clipOf(node.parentElement, host)
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) {
        const left = Math.max(rect.left, clip.left)
        const top = Math.max(rect.top, clip.top)
        const right = Math.min(rect.right, clip.right)
        const bottom = Math.min(rect.bottom, clip.bottom)
        if (right - left < 1 || bottom - top < 1) continue
        union = union ? { left: Math.min(union.left, left), top: Math.min(union.top, top), right: Math.max(union.right, right), bottom: Math.max(union.bottom, bottom) } : { left, top, right, bottom }
      }
    }
    return union && box(union)
  }
  return [...document.querySelectorAll('.section-guide')].flatMap((guide, guideIndex) => {
    const host = guide.parentElement
    const hostBox = host.getBoundingClientRect()
    const inside = { left: hostBox.left + host.clientLeft, top: hostBox.top + host.clientTop, right: hostBox.left + host.clientLeft + host.clientWidth, bottom: hostBox.top + host.clientTop + host.clientHeight }
    return [...guide.querySelectorAll('.section-guide__mark')].map((mark, markIndex) => {
      const anchor = mark.dataset.guideMark
      const target = anchor ? [...host.querySelectorAll('[data-guide-anchor]')].find((el) => el.dataset.guideAnchor === anchor) : null
      const rect = mark.getBoundingClientRect()
      const text = target ? textOf(target, host) : null
      const targetBox = target && target.getBoundingClientRect()
      return {
        guideIndex,
        markIndex,
        topic: guide.dataset.guideTopic,
        anchor,
        mark: box(rect),
        text,
        covers: Boolean(text) && overlap(rect, text),
        inHost: rect.left >= inside.left - 0.5 && rect.top >= inside.top - 0.5 && rect.right <= inside.right + 0.5 && rect.bottom <= inside.bottom + 0.5,
        inWindow: rect.left >= 0 && rect.top >= 0 && rect.right <= window.innerWidth && rect.bottom <= window.innerHeight,
        cornerInWindow: Boolean(targetBox) && targetBox.left >= 0 && targetBox.left < window.innerWidth && targetBox.top >= 0 && targetBox.top < window.innerHeight,
      }
    })
  })
})
// Each mark measured with its own target's corner on screen: the target's top is scrolled just under the app bar, so the bubble (which sits on or above that corner) belongs in the window too. A mark is addressed by its anchor, because re-measuring drops the marks whose corner the chrome covers and so shifts any index.
const clearanceOfMarks = async (page) => {
  const marks = await page.evaluate(() => [...document.querySelectorAll('.section-guide')].flatMap((guide, guideIndex) => [...guide.querySelectorAll('.section-guide__mark[data-guide-mark]')].map((mark) => ({ guideIndex, anchor: mark.dataset.guideMark }))))
  const rows = []
  const absent = []
  for (const { guideIndex, anchor } of marks) {
    const placed = await page.evaluate(({ guideIndex, anchor }) => {
      const guide = [...document.querySelectorAll('.section-guide')][guideIndex]
      const target = guide && [...guide.parentElement.querySelectorAll('[data-guide-anchor]')].find((el) => el.dataset.guideAnchor === anchor)
      if (!target) return null
      const bar = document.querySelector('.v-app-bar')
      const top = target.getBoundingClientRect().top + window.scrollY - (bar ? bar.getBoundingClientRect().bottom : 0) - 24
      window.scrollTo(0, Math.max(0, top))
      return anchor
    }, { guideIndex, anchor })
    if (!placed) continue
    await page.waitForTimeout(100)
    const row = (await markClearance(page)).find((item) => item.guideIndex === guideIndex && item.anchor === anchor)
    if (row) rows.push(row)
    else absent.push(anchor)
  }
  return { rows, absent }
}
const clearanceAdded = (add, label, { rows, absent }) => {
  const covers = rows.filter((row) => row.covers).map((row) => row.anchor)
  const outsideHost = rows.filter((row) => !row.inHost).map((row) => row.anchor)
  const outsideWindow = rows.filter((row) => row.cornerInWindow && !row.inWindow).map((row) => row.anchor)
  console.log('MARK-CLEARANCE ' + JSON.stringify({ viewport: label, marks: rows.length, absent, covers, outsideHost, outsideWindow }))
  add('every numbered mark clears the text it points at and stays inside its section and the window', rows.length > 0 && covers.length === 0 && outsideHost.length === 0 && outsideWindow.length === 0)
  // A mark can legitimately go missing here: scrolling to one anchor's target can carry another anchor's corner behind the app bar, and that corner gets no mark.
}

const finance = (key = 'finance', only = null) => ({
  key,
  name: 'section guides, finance table and shared explanations',
  route: '/finances',
  run: async ({ page, base, step, check }) => {
    step('opening finance')
    await prepare(page, base, '/finances')
    const checks = []
    const add = (name, value) => { checks.push([name, value]); check(name, value) }
    add('off by default', !(await visible(page, '.section-guide__region')))
    if (only === 'off') return checks
    const before = await state(page)
    // Retired with the dock: topic tabs, minimize and restore, the app-bar toggle and its close, the bottom reservation. Each is replaced below by a check on the section guides.
    add('no page-level guide surface exists', await page.locator('[data-guide-toggle], .guide-dock, .guide-restore, .guide-marker').count() === 0)
    const topics = ['finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.payouts', 'finances.shipping']
    for (const topic of topics) add(`${topic} has its own guide control`, await control(page, topic).count() === 1 && await control(page, topic).getAttribute('aria-expanded') === 'false')
    await pageIndex(page).click()
    await page.getByRole('button', { name: 'Open every guide', exact: true }).waitFor()
    add('the page index opens with the overview and the guide actions', await visible(page, '.page-index__overview') && await page.getByRole('button', { name: 'Open every guide', exact: true }).isVisible())
    await page.keyboard.press('Escape')
    await control(page, 'finances.shipping').click()
    await regionOf(page, 'finances.shipping').waitFor()
    if (key === 'finance') await shot(page, 'guide')
    const locate = regionOf(page, 'finances.shipping').locator('.section-guide__item').filter({ hasText: 'Compare scenarios' }).getByRole('button', { name: 'Locate', exact: true })
    await locate.click()
    add('Locate outlines only its target', await page.locator('[data-guide-anchor="finances.shipping.scenarios"]').evaluate((el) => el.classList.contains('guide-located')) && await page.locator('.guide-located').count() === 1)
    add('guidance never changes race or stored selections', JSON.stringify(await state(page)) === JSON.stringify(before))
    await closeGuide(page, 'finances.shipping')
    add('closing a guide removes its region and returns the control to collapsed', await regionOf(page, 'finances.shipping').count() === 0 && await control(page, 'finances.shipping').getAttribute('aria-expanded') === 'false')
    await control(page, 'finances.cycles').click()
    await arrive(page, '/settings')
    add('guides start closed on every arrival', !(await visible(page, '.section-guide__region')))
    add('route has no stale finance topics or anchors', await page.evaluate(async () => {
      const { readAnchors } = await import('./utilities/guide/anchor-registry.js')
      const lists = window.$app.$store.state.guide.lists
      return !Object.keys(readAnchors()).some((id) => id.startsWith('finances.')) && !Object.values(lists).some((list) => list.some(({ id }) => id.startsWith('finances.')))
    }))
    await arrive(page, '/finances')
    add('the finance guides are closed again after coming back', await page.locator('.section-guide__region').count() === 0)
    const panel = hostOf(page, 'finances.cycles')
    await panel.locator('.v-btn').filter({ has: page.locator('.mdi-table') }).click()
    const header = panel.locator('th').filter({ hasText: 'Net' }).last()
    const marker = header.locator('.ae-help-marker')
    await marker.scrollIntoViewIfNeeded()
    const shortGeometry = await markerGeometry(marker)
    add('tooltip marker has a 24x24 hit area without row growth', shortGeometry.width === 24 && shortGeometry.height === 24 && shortGeometry.row === shortGeometry.base)
    console.log('MARKER-GEOMETRY ' + JSON.stringify({ kind: 'tooltip', ...shortGeometry }))
    const sortBefore = await header.getAttribute('aria-sort')
    await marker.click()
    await page.waitForTimeout(100)
    add('header marker does not sort', await header.getAttribute('aria-sort') === sortBefore)
    await marker.hover()
    await page.locator('.ae-help-tooltip.v-tooltip__content:visible').waitFor()
    add('pointer tooltip', await visible(page, '.ae-help-tooltip.v-tooltip__content'))
    const tipBox = await page.locator('.ae-help-tooltip.v-tooltip__content:visible').boundingBox()
    const headerBox = await header.boundingBox()
    add('header tooltip stays above its populated numeric column', tipBox.y + tipBox.height <= headerBox.y)
    if (key === 'finance') await shot(page, 'short-tooltip')
    await page.mouse.move(0, 0)
    await page.keyboard.press('Escape')
    await marker.evaluate((el) => el.blur())
    await marker.focus()
    await page.locator('.ae-help-tooltip.menuable__content__active:visible').waitFor()
    const description = await marker.getAttribute('aria-describedby')
    add('keyboard tooltip is described', await marker.evaluate((el) => document.activeElement === el) && Boolean(description && await page.locator(`[id="${description.split(/\s+/).pop()}"]`).count()))
    add('shared Net rule is keyboard-reachable from its header marker', Boolean(description) && await page.locator('.ae-help-tooltip.menuable__content__active:visible').getByText('Income less spending.', { exact: true }).count() === 1)
    await header.evaluate((el) => { el.style.maxWidth = '48px'; el.style.overflow = 'hidden'; el.style.textOverflow = 'ellipsis' })
    await marker.hover()
    add('shared trigger has no native or truncation popup', await marker.getAttribute('title') === null && await page.locator('.truncated-text-tip').count() === 0)
    if (key === 'finance') await shot(page, 'dense-sortable-header')
    await page.mouse.move(0, 0)
    await page.keyboard.press('Escape')
    const provenance = hostOf(page, 'finances.reconciliation').locator('.ae-help-popover__trigger').first()
    await provenance.click()
    await page.locator('.ae-help-popover.v-menu__content:visible').waitFor()
    const popoverCheck = await page.evaluate(async () => {
      const { STATUS_MARKS } = await import('./utilities/provenance.js')
      const el = document.querySelector('.ae-help-popover.v-menu__content.menuable__content__active')
      const title = el && el.querySelector('.ae-help-popover__title')
      const style = el ? getComputedStyle(el) : null
      const background = style ? style.backgroundColor : 'transparent'
      const alpha = background === 'transparent' ? 0 : background.startsWith('rgba(') ? parseFloat(background.split(',').pop()) : background.includes('/') ? parseFloat(background.split('/').pop()) : 1
      const labels = Object.values(STATUS_MARKS).map((entry) => entry.label)
      return { opaque: alpha === 1 && Number(style && style.opacity) === 1, titleOk: Boolean(title) && labels.includes(title.textContent.trim()), background, alpha, opacity: Number(style && style.opacity) }
    })
    add('provenance popover is fully opaque', popoverCheck.opaque && popoverCheck.titleOk)
    console.log('POPOVER-OPACITY ' + JSON.stringify(popoverCheck))
    if (key === 'finance') await shot(page, 'provenance-popover')
    await page.keyboard.press('Escape')
    add('popover returns focus', await provenance.evaluate((el) => document.activeElement === el))
    const scenario = page.locator('.shipping-table').filter({ has: page.locator('[data-exhaustion]') }).first()
    const row = scenario.locator('tbody tr').first()
    const marks = await row.locator('.provenance-mark').count()
    const stops = await tabStops(row)
    add('dense result/rule row has five marks and zero extra tab stops (base 0)', marks === 5 && stops === 0)
    console.log('DENSE-TAB-STOPS ' + JSON.stringify({ route: '/finances', marks, base: 0, now: stops }))
    const ruleMarker = scenario.getByRole('button', { name: 'Explain Reserves exhausted', exact: true })
    const structuredGeometry = await markerGeometry(ruleMarker)
    add('popover marker has a 24x24 hit area without row growth', structuredGeometry.width === 24 && structuredGeometry.height === 24 && structuredGeometry.row === structuredGeometry.base)
    console.log('MARKER-GEOMETRY ' + JSON.stringify({ kind: 'popover', ...structuredGeometry }))
    await ruleMarker.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('dialog', { name: 'Explain Reserves exhausted', exact: true }).waitFor()
    add('shared scenario rule is keyboard-reachable from its column header', await page.evaluate(async () => {
      const { describeRule } = await import('./utilities/provenance.js')
      const title = document.querySelector('.ae-help-popover.v-menu__content.menuable__content__active .ae-help-popover__title')
      const content = document.querySelector('.ae-help-popover.v-menu__content.menuable__content__active .ae-help-popover__content')
      return Boolean(title && content) && title.textContent.trim() === 'Reserves exhausted' && content.textContent.trim() === describeRule('shippingRunway.exhaustion')
    }))
    await page.keyboard.press('Escape')
    // A page whose owner loses its topics draws no guide control at all, never an empty one.
    await page.evaluate(() => {
      const vm = window.$app.$router.currentRoute.matched.map((record) => record.instances.default).find((vm) => vm && vm.guideOwner)
      window.$app.$store.commit('guide/clearTopics', vm.guideOwner)
    })
    await page.waitForTimeout(200)
    add('a section without a topic draws no guide control', await page.locator('.section-guide').count() === 0 && await page.locator('.section-guide__activator').count() === 0)
    return checks
  },
})

// Geometry, marks, reasons, the narrow section, the chrome and the keyboard, on the real finance page at one viewport.
const sections = (key = 'sections', size = { width: 1280, height: 720 }) => ({
  key,
  name: `section guide geometry, marks, reasons and keyboard at ${size.width}x${size.height}`,
  route: '/finances',
  run: async ({ page, base, step, check }) => {
    step(`opening finance at ${size.width}x${size.height}`)
    await prepare(page, base, '/finances', size)
    const label = `${size.width}x${size.height}`
    const checks = []
    const add = (name, value) => { checks.push([`${name} (${label})`, value]); check(`${name} (${label})`, value) }
    const topics = ['finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.payouts', 'finances.shipping']
    const controls = await page.evaluate(() => [...document.querySelectorAll('.section-guide')].map((root) => {
      const box = root.querySelector('.section-guide__activator').getBoundingClientRect()
      const host = root.parentElement.getBoundingClientRect()
      return { width: box.width, height: box.height, inside: box.left >= host.left - 0.5 && box.right <= host.right + 0.5 && box.top >= host.top - 0.5 && box.bottom <= host.bottom + 0.5 }
    }))
    add('every Explain control is 28x28 and inside its section', controls.length === topics.length && controls.every((item) => item.width === 28 && item.height === 28 && item.inside))
    const closed = await metrics(page)
    add('no horizontal scroll while every guide is closed', closed.width <= closed.client)
    await everyGuide(page, 'Open every guide')
    add('Open every guide opens one region per section', await page.locator('.section-guide__region').count() === topics.length)
    const opened = await metrics(page)
    add('opening every guide adds no horizontal scroll', opened.width <= opened.client)
    const regions = await page.evaluate(() => [...document.querySelectorAll('.section-guide__region')].map((el) => {
      const host = el.closest('.section-guide').parentElement.getBoundingClientRect()
      const box = el.getBoundingClientRect()
      return { height: Math.round(box.height), inside: box.left >= host.left - 1 && box.right <= host.right + 1, overflow: el.scrollWidth > el.clientWidth + 1, compact: el.classList.contains('section-guide__region--compact') }
    }))
    console.log('REGION-GEOMETRY ' + JSON.stringify({ viewport: label, regions }))
    add('every open region stays inside its section without sideways overflow', regions.every((item) => item.inside && !item.overflow))
    if (size.height <= 560) add('the compact presentation is used at low height and stays short', regions.every((item) => item.compact && item.height <= size.height * 0.5))
    else add('the full presentation is used at ordinary height', regions.every((item) => !item.compact))
    await page.evaluate(() => window.scrollTo(0, 0))
    await hostOf(page, 'finances.shipping').scrollIntoViewIfNeeded()
    await shot(page, `guide-open-${label}`)
    // Marks are paint only: no hit test lands on one, none is fixed, every one lies inside its own section, every section isolates its stacking.
    const paint = await page.evaluate(() => {
      const marks = [...document.querySelectorAll('.section-guide__mark')]
      const outside = marks.filter((mark) => {
        const host = mark.closest('.section-guide').parentElement.getBoundingClientRect()
        const box = mark.getBoundingClientRect()
        return box.left < host.left - 1 || box.right > host.right + 1 || box.top < host.top - 1 || box.bottom > host.bottom + 1
      }).length
      const hit = marks.filter((mark) => {
        const box = mark.getBoundingClientRect()
        return document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2).some((el) => el.closest('.section-guide__marks'))
      }).length
      const floating = [...document.querySelectorAll('.section-guide, .section-guide *')].filter((el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position)).length
      const loose = [...document.querySelectorAll('.section-guide')].filter((root) => getComputedStyle(root.parentElement).isolation !== 'isolate').length
      return { marks: marks.length, outside, hit, floating, loose }
    })
    add('every mark is drawn inside its own section', paint.marks > 0 && paint.outside === 0)
    add('no hit test lands on a mark', paint.hit === 0)
    add('no guide element is fixed or sticky', paint.floating === 0)
    add('every section hosting a guide isolates its stacking context', paint.loose === 0)
    clearanceAdded(add, label, await clearanceOfMarks(page))
    // Each marked target at 10 px above and below the bar bottom and mid view: nothing of the guide sits over the app bar or the tabs, and the bar and the active tab take real clicks.
    const targets = ['finances.cycles.view', 'finances.payouts.estimate', 'finances.shipping.scenarios']
    let stray = 0
    let samples = 0
    for (const anchor of targets) {
      for (const offset of [-10, 10, 'mid']) {
        await page.evaluate(({ anchor, offset }) => {
          const el = document.querySelector(`[data-guide-anchor="${anchor}"]`)
          const bar = document.querySelector('.v-app-bar').getBoundingClientRect().bottom
          const top = el.getBoundingClientRect().top + window.scrollY
          window.scrollTo(0, offset === 'mid' ? top - window.innerHeight / 2 : top - bar - offset)
        }, { anchor, offset })
        await page.waitForTimeout(120)
        const surface = await chromeSurface(page)
        stray += surface.count
        samples += surface.samples
      }
    }
    console.log('CHROME-SURFACE ' + JSON.stringify({ viewport: label, samples, stray }))
    add('nothing of a guide overlays the app bar or the section tabs at any scroll position', samples > 0 && stray === 0)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.evaluate(() => { const tab = document.querySelector('.v-app-bar .v-tab--active'); window.__chromeClicks = 0; if (tab) tab.addEventListener('click', () => { window.__chromeClicks++ }, true) })
    const tabBox = await page.locator('.v-app-bar .v-tab--active').first().boundingBox()
    await page.mouse.click(tabBox.x + tabBox.width / 2, tabBox.y + tabBox.height / 2)
    add('the active section tab takes a real click while every guide is open', await page.evaluate(() => window.__chromeClicks === 1))
    const barControls = await page.evaluate(() => [...document.querySelectorAll('.v-app-bar button:not([disabled]), .v-app-bar a, .v-app-bar [role="tab"]')].filter((el) => el.getClientRects().length).map((el) => { const box = el.getBoundingClientRect(); const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2); return top === el || el.contains(top) }))
    add('every app-bar control is the topmost element at its centre', barControls.length > 0 && barControls.every(Boolean))
    // The folded and absent reasons: the target is hidden, the section is marked folded, and the unavailable group names why.
    await everyGuide(page, 'Close every guide')
    add('Close every guide closes every region and restores the document height', await page.locator('.section-guide__region').count() === 0 && Math.abs((await metrics(page)).height - closed.height) <= 1)
    await hostOf(page, 'finances.payouts').evaluate((el) => { el.setAttribute('data-section-folded', ''); el.querySelector('.panel-body').style.display = 'none' })
    await hostOf(page, 'finances.shipping').evaluate((el) => { el.querySelector('[data-guide-anchor="finances.shipping.scenarios"]').style.display = 'none' })
    for (const topic of ['finances.payouts', 'finances.shipping']) {
      await control(page, topic).click()
      await regionOf(page, topic).getByRole('button', { name: /^Not shown in this state/ }).click()
    }
    add('a part of a folded section reads as inside the folded section', await regionOf(page, 'finances.payouts').getByText('Inside the folded section', { exact: true }).count() === 1)
    add('a part that is not drawn in this state reads as not shown in this state', await regionOf(page, 'finances.shipping').locator('.section-guide__unavailable-list').getByText('Not shown in this state', { exact: true }).count() === 1)
    await closeGuide(page, 'finances.payouts')
    await closeGuide(page, 'finances.shipping')
    // A section forced to a third of the width keeps its guide inside it.
    const narrow = hostOf(page, 'finances.shipping')
    await narrow.evaluate((el, width) => { el.style.width = `${width}px`; el.style.maxWidth = `${width}px` }, Math.floor(size.width / 3))
    await narrow.scrollIntoViewIfNeeded()
    await openGuide(page, 'finances.shipping')
    const squeezed = await narrow.evaluate((el) => {
      const region = el.querySelector('.section-guide__region')
      const host = el.getBoundingClientRect()
      const box = region.getBoundingClientRect()
      const items = [...region.querySelectorAll('.section-guide__item, .section-guide__body')].every((item) => item.getBoundingClientRect().right <= box.right + 1)
      const control = el.querySelector('.section-guide__activator').getBoundingClientRect()
      return { width: Math.round(host.width), inside: box.left >= host.left - 1 && box.right <= host.right + 1, overflow: region.scrollWidth > region.clientWidth + 1, items, control: control.right <= host.right + 0.5 && control.left >= host.left - 0.5 }
    })
    console.log('NARROW-SECTION ' + JSON.stringify({ viewport: label, ...squeezed }))
    add('a section forced to a third of the width keeps its guide inside it', squeezed.inside && !squeezed.overflow && squeezed.items && squeezed.control && (await metrics(page)).width <= (await metrics(page)).client)
    await shot(page, `guide-narrow-${label}`)
    await closeGuide(page, 'finances.shipping')
    await narrow.evaluate((el) => { el.style.width = ''; el.style.maxWidth = '' })
    if (key !== 'sections') return checks
    // Keyboard: Tab reaches each control, Escape closes only the focused guide and returns focus to its control, and nothing traps the focus.
    await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement && document.activeElement.blur() })
    const reached = new Set()
    for (let press = 0; press < 600 && reached.size < topics.length; press++) {
      await page.keyboard.press('Tab')
      const focused = await page.evaluate(() => { const el = document.activeElement; return el && el.classList.contains('section-guide__activator') ? el.closest('.section-guide').dataset.guideTopic : null })
      if (focused) reached.add(focused)
    }
    add('Tab reaches every Explain control', reached.size === topics.length)
    await control(page, 'finances.cycles').focus()
    await page.keyboard.press('Enter')
    await regionOf(page, 'finances.cycles').waitFor()
    await control(page, 'finances.sources').click()
    await regionOf(page, 'finances.sources').waitFor()
    await control(page, 'finances.cycles').focus()
    await page.keyboard.press('Tab')
    add('Tab from the control moves into its own region', await page.evaluate(() => Boolean(document.activeElement.closest('.section-guide__region'))))
    await page.keyboard.press('Escape')
    add('Escape closes only the guide that holds focus', await regionOf(page, 'finances.cycles').count() === 0 && await regionOf(page, 'finances.sources').count() === 1)
    add('Escape returns focus to the control of the closed guide', await control(page, 'finances.cycles').evaluate((el) => document.activeElement === el))
    await page.locator('.v-app-bar button').first().focus()
    await page.keyboard.press('Escape')
    add('Escape with focus outside every guide leaves the open guide alone', await regionOf(page, 'finances.sources').count() === 1)
    await control(page, 'finances.sources').focus()
    let presses = 0
    while (presses < 40 && await page.evaluate(() => Boolean(document.activeElement.closest('[data-guide-topic="finances.sources"]')))) { await page.keyboard.press('Tab'); presses++ }
    add('focus leaves an open guide by Tab alone, with no trap', presses < 40)
    await closeGuide(page, 'finances.sources')
    return checks
  },
})

// The marks over a table header: a click at a mark reaches the table under it.
const marksOverTable = (key = 'marks') => ({
  key,
  name: 'a mark over a sortable table takes no click',
  route: '/minerals',
  run: async ({ page, base, step, check }) => {
    step('opening minerals')
    await prepare(page, base, '/minerals')
    const checks = []
    const add = (name, value) => { checks.push([name, value]); check(name, value) }
    await hostOf(page, 'minerals.deposits').evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -170))
    await openGuide(page, 'minerals.deposits')
    await page.waitForTimeout(400)
    await shot(page, 'mark-over-table')
    const mark = page.locator('[data-guide-topic="minerals.deposits"] .section-guide__mark[data-guide-mark="minerals.deposits.table"]').first()
    add('the deposits guide draws a numbered mark over its table', await mark.count() === 1 && (await mark.textContent()).trim() === '2')
    const point = await mark.evaluate((el) => { const box = el.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 } })
    const under = await page.evaluate(({ x, y }) => {
      const stack = document.elementsFromPoint(x, y)
      const head = stack.find((el) => el.matches('th'))
      window.__headClicked = 0
      if (head) head.addEventListener('click', () => { window.__headClicked += 1 }, { once: true })
      return { guide: stack.some((el) => el.closest('.section-guide__marks')), inHead: Boolean(head) }
    }, point)
    add('the table header, not the mark, is under the mark centre', !under.guide && under.inHead)
    await page.mouse.click(point.x, point.y)
    await page.waitForTimeout(200)
    const clicked = await page.evaluate(() => window.__headClicked)
    add('a click at the mark reaches the table header under it', clicked === 1)
    console.log('MARK-CLICK ' + JSON.stringify({ ...under, clicked }))
    await shot(page, 'mark-over-table-after-click')
    return checks
  },
})

// Every mark on the minerals page at one viewport: each bubble keeps the words of the part it points at readable. The `Mineral` selector is the case a reviewer rejected, the crowded deposits table shows a dense section, and the forced-narrow toolbar shows the bubble still inside its section.
const marksClearText = (key = 'clearance', size = { width: 1280, height: 720 }) => ({
  key,
  name: `numbered marks keep their target's text readable at ${size.width}x${size.height}`,
  route: '/minerals',
  run: async ({ page, base, step, check }) => {
    step(`opening minerals at ${size.width}x${size.height}`)
    await prepare(page, base, '/minerals', size)
    const label = `${size.width}x${size.height}`
    const checks = []
    const add = (name, value) => { checks.push([`${name} (${label})`, value]); check(`${name} (${label})`, value) }
    await everyGuide(page, 'Open every guide')
    add('every minerals guide draws its mark', await page.locator('.section-guide__mark').count() >= 3)
    add('every mark names the anchor it points at', await page.locator('.section-guide__mark[data-guide-mark]').count() === await page.locator('.section-guide__mark').count())
    clearanceAdded(add, label, await clearanceOfMarks(page))
    await hostOf(page, 'minerals.toolbar').scrollIntoViewIfNeeded()
    await page.waitForTimeout(200)
    await shot(page, `minerals-guide-${label}`)
    const mineral = await page.evaluate(() => {
      const guide = document.querySelector('[data-guide-topic="minerals.toolbar"]')
      const mark = guide && guide.querySelector('.section-guide__mark')
      const anchor = guide && guide.parentElement.querySelector('[data-guide-anchor="minerals.toolbar.picks"]')
      const labelEl = anchor && [...anchor.querySelectorAll('.tool__label')].find((el) => el.textContent.trim() === 'Mineral')
      if (!mark || !labelEl) return null
      const range = document.createRange()
      range.selectNodeContents(labelEl)
      const text = [...range.getClientRects()].reduce((union, rect) => ({ left: Math.min(union.left, rect.left), top: Math.min(union.top, rect.top), right: Math.max(union.right, rect.right), bottom: Math.max(union.bottom, rect.bottom) }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity })
      const bubble = mark.getBoundingClientRect()
      return { text, bubble: { left: bubble.left, top: bubble.top, right: bubble.right, bottom: bubble.bottom }, visible: Boolean(labelEl.getClientRects().length), clear: bubble.left >= text.right || text.left >= bubble.right || bubble.top >= text.bottom || text.top >= bubble.bottom }
    })
    console.log('MINERAL-LABEL ' + JSON.stringify({ viewport: label, ...mineral }))
    add('the Mineral selector label stays readable beside the numbered bubble', Boolean(mineral && mineral.visible && mineral.clear))
    await hostOf(page, 'minerals.deposits').evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -70))
    await page.waitForTimeout(200)
    await shot(page, `minerals-crowded-${label}`)
    const toolbar = hostOf(page, 'minerals.toolbar')
    await toolbar.evaluate((el, width) => { el.style.width = `${width}px`; el.style.maxWidth = `${width}px` }, Math.floor(size.width / 3))
    await toolbar.scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    const squeezed = await page.evaluate(() => {
      const guide = document.querySelector('[data-guide-topic="minerals.toolbar"]')
      const mark = guide && guide.querySelector('.section-guide__mark')
      if (!mark) return null
      const host = guide.parentElement.getBoundingClientRect()
      const box = mark.getBoundingClientRect()
      return { width: Math.round(host.width), inside: box.left >= host.left - 0.5 && box.right <= host.right + 0.5 && box.top >= host.top - 0.5 && box.bottom <= host.bottom + 0.5, window: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight }
    })
    console.log('NARROW-MARK ' + JSON.stringify({ viewport: label, ...squeezed }))
    add('a section forced to a third of the width keeps its mark inside the section and the window', Boolean(squeezed && squeezed.inside && squeezed.window))
    await shot(page, `minerals-narrow-${label}`)
    return checks
  },
})

// A real window scroll moves every mark's place in the window while it keeps its place in the section, so the placement measured at page top is stale: scrolling so the toolbar target's corner lands just under the app bar would put a frozen page-top bubble above the window and behind the bar. The marks are re-measured, so every drawn mark stays inside the window while its corner is in it, nothing sits under the bar, and a corner the bar covers gets no mark at all.
const scrollBounds = (key = 'scroll', size = { width: 1280, height: 720 }) => ({
  key,
  name: `marks follow a real window scroll at ${size.width}x${size.height}`,
  route: '/minerals',
  run: async ({ page, base, step, check }) => {
    step(`opening minerals at ${size.width}x${size.height}`)
    await prepare(page, base, '/minerals', size)
    const label = `${size.width}x${size.height}`
    const checks = []
    const add = (name, value) => { checks.push([`${name} (${label})`, value]); check(`${name} (${label})`, value) }
    await everyGuide(page, 'Open every guide')
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(300)
    const before = await markClearance(page)
    const targetScroll = await page.evaluate(() => {
      const corner = document.querySelector('[data-guide-anchor="minerals.toolbar.picks"]').getBoundingClientRect()
      const bar = document.querySelector('.v-app-bar').getBoundingClientRect()
      const delta = Math.round(corner.top - bar.top - 6)
      window.scrollBy(0, delta)
      return delta
    })
    await page.waitForTimeout(350)
    const scrolled = await page.evaluate(() => Math.round(window.scrollY))
    const bar = await page.evaluate(() => { const box = document.querySelector('.v-app-bar').getBoundingClientRect(); return { left: Math.round(box.left), top: Math.round(box.top), right: Math.round(box.right), bottom: Math.round(box.bottom) } })
    const toolbar = await page.evaluate(() => {
      const corner = document.querySelector('[data-guide-anchor="minerals.toolbar.picks"]').getBoundingClientRect()
      const mark = document.querySelector('.section-guide__mark[data-guide-mark="minerals.toolbar.picks"]')
      const box = mark && mark.getBoundingClientRect()
      return { top: Math.round(corner.top), mark: box && { left: Math.round(box.left), top: Math.round(box.top), right: Math.round(box.right), bottom: Math.round(box.bottom) }, window: { width: innerWidth, height: innerHeight } }
    })
    const rows = await markClearance(page)
    const under = rows.filter((row) => row.mark.left < bar.right && bar.left < row.mark.right && row.mark.top < bar.bottom && bar.top < row.mark.bottom).map((row) => row.anchor)
    const escaped = rows.filter((row) => row.cornerInWindow && !row.inWindow).map((row) => row.anchor)
    const covered = rows.filter((row) => row.covers).map((row) => row.anchor)
    const outside = rows.filter((row) => !row.inHost).map((row) => row.anchor)
    console.log('WINDOW-SCROLL ' + JSON.stringify({ viewport: label, marksBefore: before.length, scrollY: scrolled, bar, toolbar, marks: rows.length, escaped, under, covered, outside }))
    add('the page scrolled the target corner under the app bar', targetScroll > 100 && scrolled >= targetScroll - 2)
    add('a target corner ends under the app bar', toolbar.top > bar.top && toolbar.top < bar.bottom)
    add('a corner the app bar covers gets no mark', toolbar.mark === null)
    add('every mark is still inside the window while its corner is in the window', escaped.length === 0)
    add('no mark sits under the app bar', under.length === 0)
    add('every mark still clears the text it points at and stays inside its section', rows.length > 0 && covered.length === 0 && outside.length === 0)
    await shot(page, `minerals-scrolled-${label}`)
    return checks
  },
})

// A scroll inside the section: the shipping table moves its rows sideways under a mark that sits one pixel beside their text, so the placement has to be recomputed from the moved text. At its end the table's text has moved left under the place the mark took when the table was at its start, and a placement frozen there covers it.
const nestedScroll = (key = 'nested', size = { width: 853, height: 480 }) => ({
  key,
  name: `a scroll inside the section re-measures its mark at ${size.width}x${size.height}`,
  route: '/finances',
  run: async ({ page, base, step, check }) => {
    step(`opening finances at ${size.width}x${size.height}`)
    await prepare(page, base, '/finances', size)
    const label = `${size.width}x${size.height}`
    const checks = []
    const add = (name, value) => { checks.push([`${name} (${label})`, value]); check(`${name} (${label})`, value) }
    await everyGuide(page, 'Open every guide')
    await page.evaluate(() => { const anchor = document.querySelector('[data-guide-anchor="finances.shipping.scenarios"]'); window.scrollTo(0, anchor.getBoundingClientRect().top + window.scrollY - 200) })
    await page.waitForTimeout(300)
    const before = (await markClearance(page)).filter((row) => row.topic === 'finances.shipping')
    const scrollable = await page.evaluate(() => {
      const host = document.querySelector('[data-guide-topic="finances.shipping"]').parentElement
      const wrapper = [...host.querySelectorAll('.v-data-table__wrapper')].find((el) => el.scrollWidth - el.clientWidth > 1)
      return wrapper ? wrapper.scrollWidth - wrapper.clientWidth : 0
    })
    await page.evaluate(() => {
      const host = document.querySelector('[data-guide-topic="finances.shipping"]').parentElement
      for (const wrapper of host.querySelectorAll('.v-data-table__wrapper')) wrapper.scrollLeft = wrapper.scrollWidth
    })
    await page.waitForTimeout(350)
    const after = (await markClearance(page)).filter((row) => row.topic === 'finances.shipping')
    const covered = after.filter((row) => row.covers).map((row) => row.anchor)
    const outside = after.filter((row) => !row.inHost).map((row) => row.anchor)
    const escaped = after.filter((row) => row.cornerInWindow && !row.inWindow).map((row) => row.anchor)
    console.log('NESTED-SCROLL ' + JSON.stringify({ viewport: label, scrollable, before: before.map((row) => ({ anchor: row.anchor, mark: row.mark, text: row.text })), after: after.map((row) => ({ anchor: row.anchor, mark: row.mark, text: row.text, covers: row.covers })), covered, outside, escaped }))
    add('the shipping table scrolls sideways', scrollable > 100)
    add('a scroll inside the section leaves every mark clear of its text', before.length > 0 && after.length > 0 && covered.length === 0 && outside.length === 0 && escaped.length === 0)
    await shot(page, `finances-nested-${label}`)
    return checks
  },
})

// A page scroll and a scroll inside the section can land in one burst: the page scroll alone only re-places the boxes measured before it, so the single frame of that burst must also re-measure the text the table moved. The two scrolls are made in one task, so their events share that frame, and every mark must still clear the text it points at.
const burstScroll = (key = 'burst', size = { width: 853, height: 480 }) => ({
  key,
  name: `a page scroll and a table scroll in one burst keep every mark clear at ${size.width}x${size.height}`,
  route: '/finances',
  run: async ({ page, base, step, check }) => {
    step(`opening finances at ${size.width}x${size.height}`)
    await prepare(page, base, '/finances', size)
    const label = `${size.width}x${size.height}`
    const checks = []
    const add = (name, value) => { checks.push([`${name} (${label})`, value]); check(`${name} (${label})`, value) }
    await everyGuide(page, 'Open every guide')
    // The shipping table is in view with its rows at their start, the state in which its mark sits one pixel beside their text.
    await page.evaluate(() => { const anchor = document.querySelector('[data-guide-anchor="finances.shipping.scenarios"]'); window.scrollTo(0, anchor.getBoundingClientRect().top + window.scrollY - 240) })
    await page.waitForTimeout(350)
    const before = await markClearance(page)
    // Both scrolls in one task, so the page's scroll and the table's own scroll are dispatched in the same frame.
    const moved = await page.evaluate(() => {
      const host = document.querySelector('[data-guide-topic="finances.shipping"]').parentElement
      const wrapper = [...host.querySelectorAll('.v-data-table__wrapper')].find((el) => el.scrollWidth - el.clientWidth > 1)
      const start = Math.round(window.scrollY)
      window.scrollBy(0, 120)
      wrapper.scrollLeft = wrapper.scrollWidth
      return { start, page: Math.round(window.scrollY), table: wrapper.scrollLeft, room: wrapper.scrollWidth - wrapper.clientWidth }
    })
    await page.waitForTimeout(350)
    const rows = await markClearance(page)
    const shipping = rows.filter((row) => row.topic === 'finances.shipping')
    const covered = rows.filter((row) => row.covers).map((row) => row.anchor)
    const outside = rows.filter((row) => !row.inHost).map((row) => row.anchor)
    const escaped = rows.filter((row) => row.cornerInWindow && !row.inWindow).map((row) => row.anchor)
    console.log('BURST-SCROLL ' + JSON.stringify({ viewport: label, moved, marksBefore: before.length, marks: rows.length, shipping: shipping.map((row) => ({ anchor: row.anchor, mark: row.mark, text: row.text, covers: row.covers })), covered, outside, escaped }))
    add('the page and the shipping table both moved in the one burst', moved.page - moved.start >= 100 && moved.room > 100 && moved.table === moved.room)
    add('a page scroll and a scroll inside the section leave every mark clear of its text', rows.length > 0 && covered.length === 0 && outside.length === 0 && escaped.length === 0)
    await shot(page, `finances-burst-${label}`)
    return checks
  },
})

// Seven sections from one template: each keeps its own guide, and the anchor of one never lands in another.
const warnings = (key = 'warnings', size = { width: 1280, height: 720 }) => ({
  key,
  name: `generated sections each keep their own guide at ${size.width}x${size.height}`,
  route: '/warnings',
  run: async ({ page, base, step, check }) => {
    step(`opening warnings at ${size.width}x${size.height}`)
    await prepare(page, base, '/warnings', size)
    const checks = []
    const clearance = []
    const absent = []
    const add = (name, value) => { checks.push([name, value]); check(name, value) }
    const sectionsCount = await page.locator('[data-guide-topic="warnings.group"]').count()
    console.log('WARNING-SECTIONS ' + JSON.stringify({ sections: sectionsCount }))
    add('the warnings page draws one guide per group, from one template', sectionsCount >= 3)
    const panels = page.locator('.panel:has(> [data-guide-topic="warnings.group"])')
    for (let index = 0; index < sectionsCount; index++) {
      const panel = panels.nth(index)
      await panel.scrollIntoViewIfNeeded()
      await panel.locator('.section-guide__activator').click()
      // The compact presentation shows one item's body at a time and names the item only in its chip, so the Checks chip selects it and the lone item carries the Locate.
      const chip = panel.locator('.section-guide__chip').filter({ hasText: 'Checks' })
      const compact = await chip.count() > 0
      if (compact) { await chip.first().click(); await page.waitForTimeout(150) }
      const item = compact ? panel.locator('.section-guide__item--lone') : panel.locator('.section-guide__item').filter({ hasText: 'Checks' })
      const button = item.getByRole('button', { name: 'Locate', exact: true })
      let inside = false
      if (await button.count()) {
        await button.click()
        inside = await panel.evaluate((el) => { const located = [...document.querySelectorAll('.guide-located')]; return located.length === 1 && el.contains(located[0]) && located[0].classList.contains('check-head') })
      }
      add(`generated section ${index + 1} locates its own check heading`, inside)
      if (index === 2) await shot(page, 'warnings-third-section')
      const markBox = await panel.evaluate((el) => { const mark = el.querySelector('.section-guide__mark'); if (!mark) return false; const host = el.getBoundingClientRect(); const box = mark.getBoundingClientRect(); return box.left >= host.left - 1 && box.right <= host.right + 1 && box.top >= host.top - 1 && box.bottom <= host.bottom + 1 })
      add(`generated section ${index + 1} draws its mark inside itself`, markBox)
      const measured = await clearanceOfMarks(page)

      clearance.push(...measured.rows)
      absent.push(...measured.absent)
      if (await panel.locator('.section-guide__region').count()) await panel.locator('.section-guide__region').getByRole('button', { name: 'Close guide', exact: true }).click()
    }
    clearanceAdded(add, `${size.width}x${size.height}`, { rows: clearance, absent })
    return checks
  },
})

// The dialog fixture uses the production components and Vuetify, through the normal page server; no fake overlay or alternate help implementation. It sits in the settings page, in a container marked as a guide host, and publishes one fixture topic in place of the page's own.
const fixtureHost = () => {
  const template = `<v-container fluid class="settings-page">
    <div class="fixture-host" data-guide-host>
      <section-guide topic="finances.fixture" />
      <div data-help-select><v-select v-model="helpTestChoice" :items="['One', 'Two']" label="Help menu case" dense outlined hide-details /></div>
      <table data-help-status-table><tbody><tr><td><provenance-mark status="confirmed" /></td><td><provenance-mark status="confirmed" /></td><td><provenance-mark status="confirmed" /></td></tr></tbody></table>
      <v-dialog v-model="helpTestDialog" max-width="500">
        <template #activator="{ on, attrs }"><button data-help-dialog-open v-bind="attrs" v-on="on">Open help test dialog</button></template>
        <v-card data-help-dialog>
          <div data-dialog-select><v-select v-model="helpTestChoice" :items="['One', 'Two']" label="Dialog menu case" dense outlined hide-details /></div>
          <help-marker subject="Dialog status" text="Status of the dialog." />
          <help-popover label="Explain dialog provenance" title="Dialog provenance"><template #activator>Provenance</template><help-tooltip text="Short nested explanation" placement="bottom"><template #activator="{ on, attrs }"><button data-nested-tip v-bind="attrs" v-on="on">Nested explanation</button></template></help-tooltip></help-popover>
        </v-card>
      </v-dialog>
      <button data-help-mount @click="helpTestTarget = !helpTestTarget">Mount or unmount nested target</button>
      <button data-truncation-test style="width:48px;overflow:hidden"><span style="display:block;width:48px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Ordinary complete cut value</span></button>
      <div data-nested-scroll style="height:80px;overflow:auto"><div style="height:200px"></div><div v-if="helpTestTarget" v-guide-anchor="'finances.fixture.target'" data-nested-target>Nested target</div></div>
      <div v-guide-anchor="'finances.elsewhere'" style="display:none">Shown on its own page</div>
    </div>`
  const topics = "admitTopics('finances', [{ id: 'finances.fixture', title: 'Fixture', subtitle: 'The layered surfaces.', cards: [{ title: 'Target', body: 'Nested scroll target.', anchor: 'finances.fixture.target' }, { title: 'Absent', body: 'Unavailable target.', anchor: 'finances.fixture.absent' }, { title: 'Elsewhere', body: 'Shown on its own page.', anchor: 'finances.elsewhere' }] }])"
  return read('pages/settings.vue')
    .replace('<v-container fluid class="settings-page">', template)
    .replace("import { SETTINGS_TOPICS } from '../utilities/guide/settings'", `import HelpPopover from '../components/help/HelpPopover.vue'\nimport HelpTooltip from '../components/help/HelpTooltip.vue'\nimport HelpMarker from '../components/help/HelpMarker.vue'\nimport ProvenanceMark from '../components/page/ProvenanceMark.vue'\nimport { admitTopics } from '../utilities/guide/registration'\nconst FIXTURE_TOPICS = ${topics}`)
    .replace('components: { AppearanceFile, FontChoice, PresetCard, PresetReference, SectionGuide },', 'components: { AppearanceFile, FontChoice, PresetCard, PresetReference, SectionGuide, HelpPopover, HelpTooltip, HelpMarker, ProvenanceMark },')
    .replace('guideTopics: SETTINGS_TOPICS,', "guideTopics: FIXTURE_TOPICS,\n      helpTestDialog: false,\n      helpTestTarget: false,\n      helpTestChoice: 'One',")
}
const overlays = (key = 'overlays', onlyLayers = false) => ({
  key,
  name: 'one-layer Escape, nested Locate and the unavailable reasons in the dialog context',
  route: '/settings',
  run: async ({ page, base, step, check }) => {
    step('opening the dialog context')
    await prepare(page, base, '/settings')
    const checks = []
    const add = (name, value) => { checks.push([name, value]); check(name, value) }
    const topic = 'finances.fixture'
    const region = `[data-guide-topic="${topic}"] .section-guide__region`
    const guideOpen = () => visible(page, region)
    const inGuide = () => page.locator(region)
    await control(page, topic).click()
    await inGuide().waitFor()
    await inGuide().getByRole('button', { name: /^Not shown in this state \(3\)/ }).click()
    const unavailable = inGuide().locator('.section-guide__unavailable-list')
    add('unmounted target starts unavailable', await unavailable.getByText('Target', { exact: true }).isVisible() && await unavailable.getByText('Absent', { exact: true }).isVisible())
    add('a target registered but not drawn on this page reads as shown on its own page', await unavailable.locator('li').filter({ hasText: 'Elsewhere' }).getByText('Shown on Finances', { exact: true }).count() === 1)
    const statusRow = page.locator('[data-help-status-table] tbody tr')
    add('dense status-only row has zero extra tab stops (base 0)', await statusRow.locator('.provenance-mark').count() === 3 && await tabStops(statusRow) === 0)
    await page.locator('[data-help-mount]').click()
    await inGuide().getByRole('button', { name: 'Locate', exact: true }).waitFor()
    add('mount refreshes open guide availability without a second guide click', await inGuide().getByRole('button', { name: 'Locate', exact: true }).isVisible())
    await inGuide().getByRole('button', { name: 'Locate', exact: true }).click()
    await page.waitForTimeout(600)
    add('Locate scrolls nested container', await page.locator('[data-nested-scroll]').evaluate((el) => el.scrollTop > 0))
    add('absent target is honest and has no Locate', await inGuide().locator('.section-guide__unavailable-list').getByText('Absent', { exact: true }).isVisible() && await inGuide().getByRole('button', { name: 'Locate', exact: true }).count() === 1)
    if (onlyLayers !== true) {
      await page.locator('[data-help-select] .v-input__slot').click()
      await page.locator('.v-menu__content:visible').waitFor()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(350)
      add('Escape closes a select menu without closing the guide', !(await visible(page, '.v-menu__content')) && await guideOpen())
    }
    await page.locator('[data-help-dialog-open]').click()
    await page.locator('[data-help-dialog]').getByRole('button', { name: 'Explain dialog provenance', exact: true }).click()
    await page.locator('.ae-help-popover.v-menu__content:visible').waitFor()
    const trigger = page.locator('[data-nested-tip]')
    await trigger.focus()
    await page.locator('.ae-help-tooltip.v-tooltip__content:visible').waitFor({ timeout: 5000 }).catch(async (error) => { await shot(page, 'nested-tooltip-failure'); console.log('NESTED-FOCUS ' + JSON.stringify(await page.evaluate(() => ({ active: document.activeElement.outerHTML, tooltips: [...document.querySelectorAll('.v-tooltip__content')].map((el) => ({ text: el.textContent, style: el.getAttribute('style') })) })))); throw error })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape 1 closes only tooltip', !(await visible(page, '.ae-help-tooltip.v-tooltip__content')) && await visible(page, '.ae-help-popover.v-menu__content') && await visible(page, '.v-dialog--active') && await guideOpen())
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape 2 closes only popover', !(await visible(page, '.ae-help-popover.v-menu__content')) && await visible(page, '.v-dialog--active') && await guideOpen())
    const returnedTrigger = page.locator('[data-help-dialog]').getByRole('button', { name: 'Explain dialog provenance', exact: true })
    add('popover Escape returns focus to its dialog trigger', await returnedTrigger.evaluate((el) => document.activeElement === el))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape 3 closes only dialog', !(await visible(page, '.v-dialog--active')) && await guideOpen())
    add('one Escape on the returned closed-popover trigger closes only the dialog', !(await visible(page, '.v-dialog--active')) && await guideOpen())
    add('dialog Escape restores its activator focus', await page.locator('[data-help-dialog-open]').evaluate((el) => document.activeElement === el))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape with focus outside the guide leaves it open', await guideOpen())
    await control(page, topic).focus()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape 4 closes the focused guide and returns focus to its control', !(await guideOpen()) && await control(page, topic).evaluate((el) => document.activeElement === el))
    // The surface that is open before the dialog is the page index popover: a help surface beneath a dialog, which the Escape of the dialog must leave alone.
    await pageIndex(page).click()
    await page.locator('.page-index').waitFor()
    await page.evaluate(() => { window.$app.$router.currentRoute.matched.map((record) => record.instances.default).find((vm) => vm && 'helpTestDialog' in vm).helpTestDialog = true })
    await page.locator('.v-dialog--active').waitFor()
    await page.locator('.v-dialog--active').focus()
    await page.waitForTimeout(350)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('a help surface beneath a dialog survives the dialog Escape', !(await visible(page, '.v-dialog--active')) && await visible(page, '.page-index'))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('the next Escape closes the page index popover', !(await visible(page, '.page-index')))
    if (onlyLayers === true) return checks
    await control(page, topic).click()
    await page.locator('[data-help-dialog-open]').click()
    await page.locator('[data-dialog-select] .v-input__slot').click()
    await page.locator('.v-menu__content:visible').waitFor()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('dependent select Escape closes only its list', !(await visible(page, '.v-menu__content')) && await visible(page, '.v-dialog--active') && await guideOpen())
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('next Escape closes dialog and restores its activator', !(await visible(page, '.v-dialog--active')) && await guideOpen() && await page.locator('[data-help-dialog-open]').evaluate((el) => document.activeElement === el))
    await control(page, topic).focus()
    await page.keyboard.press('Escape')
    add('next Escape closes the remaining guide', !(await guideOpen()))
    await control(page, topic).click()
    await page.locator('[data-help-dialog-open]').click()
    await page.getByRole('button', { name: 'Explain Dialog status', exact: true }).focus()
    await page.locator('.ae-help-tooltip.v-tooltip__content:visible').waitFor()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape closes the marker tooltip without closing its dialog', !(await visible(page, '.ae-help-tooltip.v-tooltip__content')) && await visible(page, '.v-dialog--active') && await guideOpen())
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('closed marker trigger lets one Escape close only its dialog', !(await visible(page, '.v-dialog--active')) && await guideOpen())
    if (onlyLayers === 'marker') return checks
    await control(page, topic).focus()
    await page.keyboard.press('Escape')
    add('Escape after the marker dialog closes only the guide', !(await guideOpen()))
    await control(page, topic).click()
    await page.locator('[data-truncation-test]').focus()
    await page.locator('.truncated-text-tip').waitFor()
    await page.keyboard.press('Escape')
    add('Escape closes ordinary cut-text popup but not the guide', !(await visible(page, '.truncated-text-tip')) && await guideOpen())
    await control(page, topic).focus()
    await page.keyboard.press('Escape')
    add('absent cut-text popup does not swallow the guide Escape', !(await guideOpen()))
    return checks
  },
})

const persistent = (key = 'persistent') => ({
  key,
  name: 'actual map save dialog preserves its saving state',
  route: '/map',
  run: async ({ page, base }) => {
    await installScreen(page)
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto(base, { timeout: 90000 })
    const picker = page.locator('.empire-list').first()
    await picker.locator('.empire-list__game').filter({ hasText: `${FIXTURE.gameName} ·` }).first().click({ timeout: 90000 })
    if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) await picker.getByText(FIXTURE.raceName, { exact: true }).last().click()
    await arrive(page, '/map')
    // A help surface beneath the dialog, as the open guide dock once was: the page index popover.
    await pageIndex(page).click()
    await page.locator('.page-index').waitFor()
    // Enter the real page's protected UI state without calling savePositions or writing any save.
    await page.evaluate(() => {
      const vm = window.$app.$router.currentRoute.matched.map((record) => record.instances.default).find((vm) => vm && 'saveDialog' in vm && 'saving' in vm)
      if (!vm) throw new Error('Map page instance not found')
      vm.saving = true
      vm.saveDialog = true
    })
    await page.locator('.v-dialog--active').waitFor()
    await page.mouse.move(0, 0)
    await page.locator('.v-dialog--active').focus()
    await page.waitForTimeout(450)
    const before = await visible(page, '.v-dialog--active')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    return [
      ['map saving dialog is visible before Escape', before],
      ['persistent Escape leaves the dialog and the page index open', before && await visible(page, '.v-dialog--active') && await visible(page, '.page-index')],
    ]
  },
})

const main = async () => {
  const server = await startPageServer({ save: FIXTURE.file, root })
  const chrome = await require('playwright').chromium.launch()
  let checks = 0
  let failures = 0
  const report = (name, ok, detail = '') => { checks++; if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ': ' + detail : ''}`) }
  const run = async (spec, announce = false) => {
    runTag = spec.key
    const observed = []
    const result = (await runE2e([{ ...spec, run: (context) => spec.run({ ...context, check: (name, ok) => { observed.push([name, ok]); if (announce) report(name, ok); else console.log(`OBSERVE ${ok ? 'PASS' : 'FAIL'} [${spec.key}] ${name}`) } }) }], { server, chrome, workers: 1, limit: 240000 }))[0]
    return { ...result, observed }
  }
  const settings = 'src/renderer/pages/settings.vue'
  try {
    clearCaptures()
    console.log(`CAPTURES cleared and tagged per run in ${out}`)
    await server.warm(chrome, { routes: ['/finances', '/settings', '/warnings', '/minerals'] })
    for (const spec of [finance(), sections('sections'), sections('sections-low', { width: 853, height: 480 }), warnings(), warnings('warnings-low', { width: 853, height: 480 }), marksOverTable(), marksClearText(), marksClearText('clearance-low', { width: 853, height: 480 }), scrollBounds(), nestedScroll(), burstScroll()]) {
      const result = await run(spec, true)
      if (!result.ok) report(result.name, false, result.detail)
    }
    server.replace(settings, fixtureHost())
    const layered = await run(overlays(), true)
    if (!layered.ok) report(layered.name, false, layered.detail)
    server.replace(settings, null)
    const protectedDialog = await run(persistent())
    if (!protectedDialog.ok) report(protectedDialog.name, false, protectedDialog.detail)
    else protectedDialog.value.forEach(([name, ok]) => report(name, ok))
    if (mutating()) {
      const faults = [
        { name: 'Vuetify overlay loses its registered ownership', file: 'main.js', from: "if (!['v-menu', 'v-dialog'].includes(this.$options.name) || /ae-help-/.test(this.contentClass || '')) return", to: 'if (true) return', spec: () => overlays('fault-overlay', true), fails: 'a help surface beneath a dialog survives the dialog Escape', fixture: true },
        { name: 'arbiter consumes overlay-owned Escape', file: 'utilities/help-surfaces.js', from: 'if (overlay.containsHelpInteraction &&', to: 'if (false && overlay.containsHelpInteraction &&', spec: () => persistent('fault-containment'), fails: 'persistent Escape leaves the dialog and the page index open' },
        { name: 'guide auto-opens', file: 'components/guide/SectionGuide.vue', from: 'return { open: false, compact: false,', to: 'return { open: true, compact: false,', spec: () => finance('fault-off', 'off'), fails: 'off by default' },
        { name: 'marker sorts its header', file: 'components/help/HelpMarker.vue', from: '@click.stop.prevent', to: '@click', spec: () => finance('fault-sort'), fails: 'header marker does not sort' },
        { name: 'Locate does not scroll', file: 'components/guide/SectionGuide.vue', from: "el.scrollIntoView({ behavior: this.reducedMotion() ? 'auto' : 'smooth', block: 'center' })", to: 'el.getBoundingClientRect()', spec: () => overlays('fault-locate'), fails: 'Locate scrolls nested container', fixture: true },
        { name: 'tooltip loses its description', file: 'components/help/HelpTooltip.vue', from: "if (this.open) result['aria-describedby'] = [this.originalDescription, this.tooltipId].filter(Boolean).join(' ')", to: "if (this.open) result['aria-describedby'] = this.originalDescription || null", spec: () => finance('fault-description'), fails: 'keyboard tooltip is described' },
        { name: 'closed popover trigger swallows dialog Escape', file: 'components/help/HelpPopover.vue', from: '@keydown="open && $event.stopPropagation()"', to: '@keydown.stop', spec: () => overlays('fault-popover-key', true), fails: 'one Escape on the returned closed-popover trigger closes only the dialog', fixture: true },
        { name: 'closed marker trigger swallows dialog Escape', file: 'components/help/HelpMarker.vue', from: '@keydown="$refs.surface.open && $event.stopPropagation()"', to: '@keydown.stop', spec: () => overlays('fault-marker-key', 'marker'), fails: 'closed marker trigger lets one Escape close only its dialog', fixture: true },
        { name: 'registry takes the last element of an anchor id', file: 'utilities/guide/anchor-registry.js', from: 'Object.freeze([...current.filter((item) => item.el !== el), entry])', to: 'Object.freeze([entry])', spec: () => warnings('fault-registry'), fails: 'generated section 1 locates its own check heading' },
        { name: 'marks take pointer events', file: 'components/guide/SectionGuide.vue', from: ['.section-guide__marks { position: absolute; inset: 0; z-index: 3; overflow: hidden; pointer-events: none; }', '.section-guide__mark { position: absolute; pointer-events: none;'], to: ['.section-guide__marks { position: absolute; inset: 0; z-index: 3; overflow: hidden; pointer-events: auto; }', '.section-guide__mark { position: absolute; pointer-events: auto;'], spec: () => marksOverTable('fault-mark-events'), fails: 'a click at the mark reaches the table header under it' },
        { name: 'marks are layered over the page as a fixed layer', file: 'components/guide/SectionGuide.vue', from: '.section-guide__marks { position: absolute; inset: 0; z-index: 3;', to: '.section-guide__marks { position: fixed; inset: 0; z-index: 6;', spec: () => sections('fault-mark-layer'), fails: 'no guide element is fixed or sticky (1280x720)' },
        { name: 'mark re-centres on its target corner', file: 'components/guide/SectionGuide.vue', from: 'return candidates.find(room) ||', to: 'return candidates[0] ||', spec: () => marksClearText('fault-mark-corner'), fails: 'every numbered mark clears the text it points at and stays inside its section and the window (1280x720)' },
        { name: 'mark is clamped to the window instead of its section', file: 'components/guide/SectionGuide.vue', from: 'bounds: { left: 0, top: 0, right: host.clientWidth, bottom: host.clientHeight }', to: 'bounds: { left: -origin.left, top: -origin.top, right: window.innerWidth - origin.left, bottom: window.innerHeight - origin.top }', spec: () => marksClearText('fault-mark-bounds'), fails: 'every numbered mark clears the text it points at and stays inside its section and the window (1280x720)' },
        { name: 'placement frozen across a window scroll', file: 'components/guide/SectionGuide.vue', from: "window.addEventListener('scroll', this.onScroll, { capture: true, passive: true })", to: "window.addEventListener('scroll', (event) => { if (!this.hostElement().contains(event.target)) return; this.schedule() }, { capture: true, passive: true })", spec: () => scrollBounds('fault-scroll-freeze'), fails: 'every mark is still inside the window while its corner is in the window (1280x720)' },
        { name: 'placement frozen across a scroll inside the section', file: 'components/guide/SectionGuide.vue', from: '{ capture: true, passive: true })', to: '{ passive: true })', spec: () => nestedScroll('fault-nested-freeze'), fails: 'a scroll inside the section leaves every mark clear of its text (853x480)' },
        { name: 'a pending placement frame drops a later measurement request', file: 'components/guide/SectionGuide.vue', from: "if (measure) this.pending = 'measure'", to: "if (measure && !this.pending) this.pending = 'measure'", spec: () => burstScroll('fault-burst-drop'), fails: 'a page scroll and a scroll inside the section leave every mark clear of its text (853x480)' },
      ]
      for (const fault of faults) {
        refusePlanting(fault.name)
        if (fault.fixture) server.replace(settings, fixtureHost())
        const source = read(fault.file)
        const pairs = Array.isArray(fault.from) ? fault.from.map((from, index) => [from, fault.to[index]]) : [[fault.from, fault.to]]
        let changed = source
        for (const [from, to] of pairs) {
          assert.equal(changed.split(from).length, 2, `fault anchor not unique: ${fault.name}`)
          changed = changed.replace(from, () => to)
        }
        server.replace('src/renderer/' + fault.file, changed)
        const result = await run(fault.spec())
        report('fault caught: ' + fault.name, result.ok && result.value.some(([name, ok]) => name === fault.fails && !ok), result.ok ? '' : result.detail)
        server.replace('src/renderer/' + fault.file, null)
        if (fault.fixture) server.replace(settings, null)
      }
    }
  } finally { await chrome.close(); await server.stop() }
  console.log(`${checks - failures} of ${checks} checks passed`)
  process.exitCode = failures ? 1 : 0
}
if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 2 })
