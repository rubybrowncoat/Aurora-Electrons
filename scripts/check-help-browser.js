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
// Whether a help surface comes up within a bound; the shared open delay is 350 ms.
const shown = (locator, timeout = 3000) => locator.first().waitFor({ timeout }).then(() => true, () => false)
const gone = (locator, timeout = 3000) => locator.first().waitFor({ state: 'hidden', timeout }).then(() => true, () => false)
const openPopover = (page) => page.locator('.ae-help-popover.menuable__content__active:visible')
// Only scan authored bindings. Generic help, names and titles can carry literal data with the same spelling as a label reference.
const labelMarkup = (page) => page.evaluate(() => {
  const leaks = []
  const authoredText = '.ae-label-ref, .section-nav__summary, .section-guide__body, .section-guide__detail, .page-index, .help-terms'
  const authoredTriggers = '.section-nav__help [data-help-trigger], .section-guide__activator[data-help-trigger], .section-guide__foot [data-help-trigger], [data-help-status] [data-help-trigger]'
  const scan = (value, source) => { if (value && value.includes('[[ui:')) leaks.push(`${source}: ${value.slice(0, 80)}`) }
  for (const el of document.querySelectorAll(authoredText)) scan(el.textContent, 'text')
  for (const el of document.querySelectorAll(authoredTriggers)) {
    for (const name of ['aria-label', 'title', 'aria-describedby']) scan(el.getAttribute(name), name)
    for (const id of (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)) {
      const description = document.getElementById(id)
      if (description?.matches('[role="tooltip"]')) scan(description.textContent, 'tooltip')
    }
  }
  return leaks
})
const noLabelMarkup = async (add, page, route) => {
  const leaks = await labelMarkup(page)
  console.log('LABEL-MARKUP ' + JSON.stringify({ route, leaks: leaks.slice(0, 5), count: leaks.length }))
  add(`no authored label markup reaches the text, accessible names or titles of ${route}`, leaks.length === 0)
}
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
const closeGuide = async (page, topic) => { if (await regionOf(page, topic).count()) await control(page, topic).click() }
// Toggle every section guide on the page via its own activator.
const pageIndex = (page) => page.getByRole('button', { name: /^About / })
const everyGuide = async (page, open) => {
  const want = open ? 'false' : 'true'

  await page.evaluate((expanded) => { document.querySelectorAll(`.section-guide__activator[aria-expanded="${expanded}"]`).forEach((el) => el.click()) }, want)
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
    await pageIndex(page).hover()
    await page.locator('.page-index__overview').waitFor()
    add('the page index opens with the overview and no bulk guide actions', await visible(page, '.page-index__overview') && await page.getByRole('button', { name: 'Open every guide', exact: true }).count() === 0 && await page.getByRole('button', { name: 'Close every guide', exact: true }).count() === 0)
    await page.keyboard.press('Escape')
    await control(page, 'finances.shipping').click()
    await regionOf(page, 'finances.shipping').waitFor()
    if (key === 'finance') await shot(page, 'guide')
    add('no separate Locate buttons are rendered', await regionOf(page, 'finances.shipping').getByRole('button', { name: 'Locate', exact: true }).count() === 0)
    add('no Close guide buttons are rendered', await regionOf(page, 'finances.shipping').getByRole('button', { name: 'Close guide', exact: true }).count() === 0)
    // A dotted term of the guide: the pointer and keyboard focus open its definition; a click toggles nothing and leaves the guide open; Escape closes only the definition.
    const term = regionOf(page, 'finances.shipping').locator('.section-guide__foot .ae-help-popover__trigger').first()
    await term.hover()
    const termHovered = await shown(openPopover(page))
    await term.click()
    await page.waitForTimeout(200)
    add('a guide term opens its definition on hover, and a click on it neither closes the definition nor folds the guide', termHovered && await openPopover(page).count() === 1 && await regionOf(page, 'finances.shipping').count() === 1)
    await page.mouse.move(0, 0)
    const termLeft = await gone(openPopover(page))
    await term.evaluate((el) => el.blur())
    await term.focus()
    const termFocused = await shown(openPopover(page))
    add('a guide term closes once the pointer leaves it and opens again on keyboard focus', termLeft && termFocused)
    await page.keyboard.press('Escape')
    add('Escape closes only the definition and leaves focus on the term and the guide open', await openPopover(page).count() === 0 && await term.evaluate((el) => document.activeElement === el) && await regionOf(page, 'finances.shipping').count() === 1)
    const item = regionOf(page, 'finances.shipping').locator('.section-guide__item').filter({ hasText: 'Compare scenarios' }).locator('.section-guide__item-trigger')
    await item.click()
    add('clicking the numbered block outlines only its target without a second border', await page.locator('[data-guide-anchor="finances.shipping.scenarios"]').evaluate((el) => el.classList.contains('guide-located') && getComputedStyle(el).outlineStyle === 'none') && await page.locator('.guide-located').count() === 1 && await page.locator('[data-guide-topic="finances.shipping"] .section-guide__frame--located').count() === 1)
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
    await header.evaluate((el) => { el.style.maxWidth = '48px'; el.style.overflow = 'hidden'; el.style.textOverflow = 'ellipsis' })
    await marker.hover()
    add('shared trigger has no native or truncation popup', await marker.getAttribute('title') === null && await page.locator('.truncated-text-tip').count() === 0)
    if (key === 'finance') await shot(page, 'dense-sortable-header')
    await page.mouse.move(0, 0)
    await page.keyboard.press('Escape')
    // A provenance mark outside a table: keyboard focus opens it and focus stays on the mark; Enter moves focus into it; Escape closes it and returns focus to the mark, and that returned focus does not open it again.
    const provenance = hostOf(page, 'finances.reconciliation').locator('.ae-help-popover__trigger').first()
    await provenance.focus()
    const focusOpened = await shown(openPopover(page))
    add('keyboard focus opens a provenance popover and leaves focus on its mark', focusOpened && await provenance.evaluate((el) => document.activeElement === el))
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
    await page.keyboard.press('Enter')
    const entered = await page.waitForFunction(() => Boolean(document.activeElement && document.activeElement.closest('.ae-help-popover.menuable__content__active')), null, { timeout: 3000 }).then(() => true, () => false)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
    add('Enter moves focus into the popover, and Escape closes it and returns focus to its mark without reopening it', entered && await openPopover(page).count() === 0 && await provenance.evaluate((el) => document.activeElement === el))
    const scenario = page.locator('.shipping-table').filter({ has: page.locator('[data-exhaustion]') }).first()
    const row = scenario.locator('tbody tr').first()
    // A provenance mark in a table cell: the pointer opens it after the delay and takes no focus, the content holds it past the grace period, and leaving both closes it.
    await page.evaluate(() => document.activeElement && document.activeElement.blur())
    await row.locator('.ae-help-popover__trigger').first().hover()
    const cellOpened = await shown(openPopover(page))
    add('the pointer opens a table-cell provenance popover without taking focus', cellOpened && await page.evaluate(() => document.activeElement === document.body))
    await openPopover(page).locator('.ae-help-popover__body').hover()
    await page.waitForTimeout(400)
    const held = await openPopover(page).count() === 1
    await page.mouse.move(0, 0)
    add('the popover content holds it past the grace period, and leaving both closes it', held && await gone(openPopover(page)))
    const ruleMarker = scenario.getByRole('button', { name: 'Explain Reserves exhausted', exact: true })
    const structuredGeometry = await markerGeometry(ruleMarker)
    add('popover marker has a 24x24 hit area without row growth', structuredGeometry.width === 24 && structuredGeometry.height === 24 && structuredGeometry.row === structuredGeometry.base)
    console.log('MARKER-GEOMETRY ' + JSON.stringify({ kind: 'popover', ...structuredGeometry }))
    await ruleMarker.focus()
    await page.keyboard.press('Enter')
    const ruleDialog = page.getByRole('dialog', { name: 'Explain Reserves exhausted', exact: true })
    add('shared scenario rule is keyboard-reachable from its column header', await shown(ruleDialog) && await ruleMarker.getAttribute('aria-expanded') === 'true')
    await noLabelMarkup(add, page, '/finances')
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
    await everyGuide(page, true)
    add('opening every section guide opens one region per section', await page.locator('.section-guide__region').count() === topics.length)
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
    await everyGuide(page, false)
    add('closing every section guide closes every region and restores the document height', await page.locator('.section-guide__region').count() === 0 && Math.abs((await metrics(page)).height - closed.height) <= 1)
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
    await page.mouse.move(point.x, point.y)
    await page.waitForTimeout(80)
    add('hovering a numbered badge highlights its description block', await page.locator('[data-guide-topic="minerals.deposits"] .section-guide__item--active .section-guide__number').textContent().then((text) => text.trim() === '2', () => false))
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
    // A provenance mark inside a sortable header: the pointer opens it, and neither a click nor Enter on it sorts the column or closes it.
    const sortable = hostOf(page, 'minerals.deposits').locator('th.sortable').filter({ has: page.locator('.provenance-mark .ae-help-popover__trigger') }).first()
    const headMark = sortable.locator('.provenance-mark .ae-help-popover__trigger').first()
    const sortBefore = await sortable.getAttribute('aria-sort')
    // Bounded, so a layer that takes the pointer (a planted fault) fails the steps below instead of ending the spec.
    await headMark.hover({ timeout: 5000 }).catch(() => {})
    const headOpened = await shown(openPopover(page))
    await headMark.click({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(200)
    const afterClick = { sort: await sortable.getAttribute('aria-sort'), open: await openPopover(page).count() === 1 }
    await headMark.focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(200)
    const afterKey = await sortable.getAttribute('aria-sort')
    await page.keyboard.press('Escape')
    console.log('HEADER-MARK ' + JSON.stringify({ sortBefore, headOpened, afterClick, afterKey }))
    add('a provenance mark in a sortable header opens on hover, and neither a click nor Enter on it sorts the column or closes it', headOpened && afterClick.open && afterClick.sort === sortBefore && afterKey === sortBefore)
    await noLabelMarkup(add, page, '/minerals')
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
    await everyGuide(page, true)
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
    await page.evaluate(() => window.scrollTo(0, 0))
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
    await everyGuide(page, true)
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
    await everyGuide(page, true)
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
    await everyGuide(page, true)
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

const tileHelp = (key = 'tile-help', onlyKeyboard = false) => ({
  key,
  name: 'help marks and touch actions inside selectable warning tiles',
  route: '/warnings',
  run: async ({ page, base, check }) => {
    await prepare(page, base, '/warnings')
    const tile = page.locator('.stat-tile--selectable').first()
    const mark = tile.locator('.provenance-mark .ae-help-popover__trigger')
    await tile.scrollIntoViewIfNeeded()
    const pressed = await tile.getAttribute('aria-pressed')
    // Keep the focus-open timer pending until the browser has delivered the key.
    const now = await page.evaluate(() => Date.now())
    await page.clock.install({ time: now })
    await page.clock.pauseAt(now + 5000)
    for (const activation of ['Enter', 'Space']) {
      await mark.evaluate((el) => el.blur())
      await mark.focus()
      const closed = await mark.getAttribute('aria-expanded') === 'false'
      await page.keyboard.press(activation)
      check(`${activation} on a closed rule mark does not select its tile`, closed && await tile.getAttribute('aria-pressed') === pressed)
      await page.clock.runFor(100)
      check(`${activation} on a closed rule mark opens its popover and moves focus inside`, await openPopover(page).locator('.ae-help-popover__body').evaluateAll((elements) => elements.includes(document.activeElement)))
      await page.keyboard.press('Escape')
    }
    // A press on the focused mark that ends outside it is over: the next keyboard focus on the mark still opens its help.
    const at = await mark.boundingBox()
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
    await page.mouse.down()
    await page.mouse.move(5, 5)
    await page.mouse.up()
    await page.clock.runFor(200)
    await mark.evaluate((el) => el.blur())
    await mark.focus()
    await page.clock.runFor(500)
    check('after a press released outside the rule mark, keyboard focus on it opens its help', await mark.getAttribute('aria-expanded') === 'true')
    await page.keyboard.press('Escape')
    if (onlyKeyboard) return

    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    const tap = async ({ x, y }) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.clock.runFor(500)
    }
    const box = await mark.boundingBox()
    await tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
    check('tapping the rule mark opens only its popover without selecting the tile', await mark.getAttribute('aria-expanded') === 'true' && await tile.getAttribute('aria-pressed') === pressed && !(await visible(page, '.ae-help-tooltip.menuable__content__active')))
    const card = await tile.boundingBox()
    await tap({ x: card.x + card.width / 2, y: card.y + 12 })
    check('one tap selects the tile without opening its action tooltip', await tile.getAttribute('aria-pressed') === String(pressed !== 'true') && !(await visible(page, '.ae-help-tooltip.menuable__content__active')))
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
      // The compact presentation locates on its chip and hides the Locate button; full presentation locates directly on its numbered block trigger.
      const chip = panel.locator('.section-guide__chip').filter({ hasText: 'Checks' })
      const compact = await chip.count() > 0
      let inside = false
      if (compact) {
        if (await chip.count()) {
          await chip.first().click()
          await page.waitForTimeout(150)
          inside = await panel.evaluate((el) => { const located = [...document.querySelectorAll('.guide-located')]; return located.length === 1 && el.contains(located[0]) && located[0].classList.contains('check-head') })
        }
      } else {
        const trigger = panel.locator('.section-guide__item').filter({ hasText: 'Checks' }).locator('.section-guide__item-trigger')
        if (await trigger.count()) {
          await trigger.click()
          inside = await panel.evaluate((el) => { const located = [...document.querySelectorAll('.guide-located')]; return located.length === 1 && el.contains(located[0]) && located[0].classList.contains('check-head') })
        }
      }
      add(`generated section ${index + 1} locates its own check heading`, inside)
      if (index === 2) await shot(page, 'warnings-third-section')
      const markBox = await panel.evaluate((el) => { const mark = el.querySelector('.section-guide__mark'); if (!mark) return false; const host = el.getBoundingClientRect(); const box = mark.getBoundingClientRect(); return box.left >= host.left - 1 && box.right <= host.right + 1 && box.top >= host.top - 1 && box.bottom <= host.bottom + 1 })
      add(`generated section ${index + 1} draws its mark inside itself`, markBox)
      const measured = await clearanceOfMarks(page)

      clearance.push(...measured.rows)
      absent.push(...measured.absent)
      if (await panel.locator('.section-guide__region').count()) await panel.locator('.section-guide__activator').click()
    }
    clearanceAdded(add, `${size.width}x${size.height}`, { rows: clearance, absent })
    await noLabelMarkup(add, page, '/warnings')
    return checks
  },
})

const literalClass = 'Class [[ui:x]] <&>'

// Help-only hits inside a clickable host, as the pages draw them: text whose help holds a nested value with help of its own, a disabled nested help, and a help-only mismatch button. A tap is help for the innermost enabled trigger and never the host's click; the rest of the host stays clickable.
const tapHelp = (key = 'tap-help') => ({
  key,
  name: 'taps on help-only hits inside a clickable host',
  route: '/settings',
  run: async ({ page, base, check }) => {
    await prepare(page, base, '/settings')
    const host = page.locator('[data-help-host-tap]')
    await host.scrollIntoViewIfNeeded()
    const clicks = async () => Number(await host.getAttribute('data-clicks'))
    const open = (text) => visible(page, `.ae-help-tooltip.menuable__content__active:has-text("${text}")`)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    const tap = async (selector) => {
      const box = await page.locator(selector).boundingBox()
      const point = { x: box.x + 4, y: box.y + box.height / 2 }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(500)
    }
    const close = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(200) }
    const before = await clicks()
    await tap('[data-help-inner]')
    check('a tap on a nested help value opens only its own help and not the host', await open('Inner passive help') && !(await open('Outer passive help')) && await clicks() === before)
    await close()
    await tap('[data-help-inner-off]')
    check('a tap on a value whose help is disabled opens the help around it and not the host', await open('Outer passive help') && await clicks() === before)
    await close()
    await tap('[data-help-mismatch]')
    check('a tap on a help-only mismatch button opens its help and not the host', await open('Mismatch help') && await clicks() === before)
    await close()
    await tap('[data-help-icon]')
    check('a tap on a help-only icon opens its help and not the host', await open('Icon help') && await clicks() === before)
    await close()
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
    check('a help-only icon stays an icon and a help-only chip is not a clickable chip', await page.locator('[data-help-icon]').evaluate((el) => el.tagName === 'I') && !(await page.locator('[data-help-chip]').evaluate((el) => el.classList.contains('v-chip--clickable'))))
    await page.locator('[data-help-mismatch]').click()
    check('a mouse click on a help-only button does not reach the host', await clicks() === before)
    await page.locator('[data-help-host-label]').click()
    check('a click on the rest of the host still reaches it', await clicks() === before + 1)
  },
})

// The dialog fixture uses the production components and Vuetify, through the normal page server; no fake overlay or alternate help implementation. It sits in the settings page, in a container marked as a guide host, and publishes one fixture topic in place of the page's own.
const fixtureHost = () => {
  const template = `<v-container fluid class="settings-page">
    <div class="fixture-host" data-guide-host>
      <section-guide topic="finances.fixture" />
      <div data-help-select><v-select v-model="helpTestChoice" :items="['One', 'Two']" label="Help menu case" dense outlined hide-details /></div>
      <button type="button" data-help-before-status>Before status help</button>
      <div data-help-status :data-clicks="helpTestStatusClicks" @click="helpTestStatusClicks++"><provenance-mark status="confirmed" label /></div>
      <table data-help-provenance-table>
        <thead><tr><th><provenance-mark :rule="helpTestRule" /></th></tr></thead>
        <tbody>
          <tr data-help-standing><td><provenance-mark :result="helpTestStanding" /></td></tr>
          <tr data-help-rule-only><td><provenance-mark :rule="helpTestRule" /></td></tr>
          <tr data-help-runtime><td><span data-help-class-name :title="helpTestClass">{{ helpTestClass }}</span><provenance-mark :result="helpTestRuntime" /></td></tr>
          <tr data-help-missing><td><provenance-mark :result="helpTestMissing" /></td></tr>
          <tr v-for="n in 3" :key="n" data-help-repeat-status><td><provenance-mark status="confirmed" /></td></tr>
        </tbody>
      </table>
      <v-dialog v-model="helpTestDialog" max-width="500">
        <template #activator="{ on, attrs }"><button data-help-dialog-open v-bind="attrs" v-on="on">Open help test dialog</button></template>
        <v-card data-help-dialog>
          <div data-dialog-select><v-select v-model="helpTestChoice" :items="['One', 'Two']" label="Dialog menu case" dense outlined hide-details /></div>
          <help-marker subject="Dialog status" text="Status of the dialog." />
          <help-popover label="Explain dialog provenance" title="Dialog provenance"><template #activator>Provenance</template><help-tooltip text="Short nested explanation" placement="bottom"><template #activator="{ on, attrs }"><button data-nested-tip v-bind="attrs" v-on="on">Nested explanation</button></template></help-tooltip></help-popover>
        </v-card>
      </v-dialog>
      <button data-help-mount @click="helpTestTarget = !helpTestTarget">Mount or unmount nested target</button>
      <div data-help-host-tap :data-clicks="helpTestHostClicks" style="padding:8px" @click="helpTestHostClicks++"><span data-help-host-label>Host row</span> <help-tooltip text="Outer passive help" dedicated><template #activator="{ on, attrs }"><span data-help-outer v-bind="attrs" v-on="on">Outer reason <help-tooltip text="Inner passive help" dedicated><template #activator="{ on: innerOn, attrs: innerAttrs }"><span data-help-inner v-bind="innerAttrs" v-on="innerOn">inner value</span></template></help-tooltip> <help-tooltip text="Disabled inner help" dedicated disabled><template #activator="{ on: offOn, attrs: offAttrs }"><span data-help-inner-off v-bind="offAttrs" v-on="offOn">off value</span></template></help-tooltip></span></template></help-tooltip> <help-tooltip text="Mismatch help" dedicated><template #activator="{ on, attrs }"><button type="button" class="ae-help-marker" data-help-mismatch aria-label="Stored speed mismatch" v-bind="attrs" v-on="on">!</button></template></help-tooltip></div>
      <div data-help-host-icons style="padding:8px" @click="helpTestHostClicks++"><help-tooltip text="Icon help" dedicated><template #activator="{ on, attrs }"><v-icon data-help-icon v-bind="attrs" v-on="on">mdi-alert</v-icon></template></help-tooltip> <help-tooltip text="Chip help" dedicated><template #activator="{ on, attrs }"><v-chip data-help-chip small v-bind="attrs" v-on="on">Chip verdict</v-chip></template></help-tooltip></div>
      <button data-truncation-test style="width:48px;overflow:hidden"><span style="display:block;width:48px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Ordinary complete cut value</span></button>
      <div data-nested-scroll style="height:80px;overflow:auto"><div style="height:200px"></div><div v-if="helpTestTarget" v-guide-anchor="'finances.fixture.target'" data-nested-target>Nested target</div></div>
      <div v-guide-anchor="'finances.elsewhere'" style="display:none">Shown on its own page</div>
    </div>`
  const topics = "admitTopics('finances', [{ id: 'finances.fixture', title: 'Fixture', subtitle: 'The layered surfaces.', cards: [{ title: 'Target', body: 'Nested scroll target.', anchor: 'finances.fixture.target' }, { title: 'Absent', body: 'Unavailable target.', anchor: 'finances.fixture.absent' }, { title: 'Elsewhere', body: 'Shown on its own page.', anchor: 'finances.elsewhere' }] }])"
  return read('pages/settings.vue')
    .replace('<v-container fluid class="settings-page">', template)
    .replace("import { SETTINGS_TOPICS } from '../utilities/guide/settings'", `import HelpPopover from '../components/help/HelpPopover.vue'\nimport HelpTooltip from '../components/help/HelpTooltip.vue'\nimport HelpMarker from '../components/help/HelpMarker.vue'\nimport ProvenanceMark from '../components/page/ProvenanceMark.vue'\nimport { admitTopics } from '../utilities/guide/registration'\nimport { ofRule, registerRule, unavailable } from '../utilities/provenance'\nconst FIXTURE_TOPICS = ${topics}\nconst HELP_RULE = registerRule({ id: 'helpFixture.speed', versions: ['3.3.x'], note: '[[ui:Fixture column]]', verification: 'confirmed', assumptions: ['[[ui:Fixture setting]]'] }).id`)
    .replace(/\bcomponents: \{/, 'components: { HelpPopover, HelpTooltip, HelpMarker, ProvenanceMark,')
    .replace('guideTopics: SETTINGS_TOPICS,', `guideTopics: FIXTURE_TOPICS,\n      helpTestDialog: false,\n      helpTestTarget: false,\n      helpTestChoice: 'One',\n      helpTestStatusClicks: 0,\n      helpTestHostClicks: 0,\n      helpTestClass: ${JSON.stringify(literalClass)},\n      helpTestRule: HELP_RULE,\n      helpTestStanding: ofRule({ rule: HELP_RULE, value: 1 }),\n      helpTestRuntime: ofRule({ rule: HELP_RULE, value: 2, assumptions: [${JSON.stringify(literalClass)}] }),\n      helpTestMissing: unavailable({ rule: HELP_RULE, missing: ['FCT_ShipClass.MaxSpeed'] }),`)
}
const provenanceHelp = (key = 'provenance-help') => ({
  key,
  name: 'keyboard access to status and table-cell provenance',
  route: '/settings',
  run: async ({ page, base, check }) => {
    await prepare(page, base, '/settings')
    const checks = []
    const add = (name, value) => { checks.push([name, value]); check(name, value) }
    const focused = (locator) => locator.evaluate((el) => document.activeElement === el)
    const statusHost = page.locator('[data-help-status]')
    const status = statusHost.locator('[data-help-trigger]')
    const tooltip = page.locator('.ae-help-tooltip.menuable__content__active [role="tooltip"]')
    const beforeStatus = page.locator('[data-help-before-status]')
    await beforeStatus.focus()
    await page.keyboard.press('Tab')
    const statusFocused = await focused(status)
    const statusOpened = statusFocused && await shown(tooltip)
    const description = await status.getAttribute('aria-describedby')
    add('Tab reaches the named status-only mark and opens its described tooltip', statusOpened && await statusHost.getByRole('img', { name: /\S/ }).count() === 1 && Boolean(description?.split(/\s+/).includes(await tooltip.getAttribute('id'))))
    await page.keyboard.press('Escape')
    add('Escape closes status help without moving focus', statusOpened && await gone(tooltip) && await focused(status))
    await status.click()
    add('clicking status help does not activate its host', await statusHost.getAttribute('data-clicks') === '0')
    await page.mouse.move(0, 0)

    const table = page.locator('[data-help-provenance-table]')
    const header = table.locator('th [data-help-trigger]')
    const runtime = table.locator('[data-help-runtime] [data-help-trigger]')
    const missing = table.locator('[data-help-missing] [data-help-trigger]')
    const repeated = table.locator('[data-help-standing], [data-help-rule-only], [data-help-repeat-status]')
    add('standing-only results, rule-only cells and repeated statuses add no tab stops', await repeated.locator('.provenance-mark').count() === 5 && await tabStops(repeated) === 0)
    await beforeStatus.focus()
    await header.focus()
    const popover = openPopover(page)
    add('the shared table header mark is a tab stop with rule help', await header.getAttribute('tabindex') === '0' && await shown(popover) && await popover.locator('.ae-label-ref').count() === 2)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Tab')
    const runtimeFocused = await focused(runtime)
    const runtimeOpened = runtimeFocused && await shown(popover)
    add('Tab reaches the result with a run-time assumption and opens its help', runtimeOpened && await runtime.getAttribute('aria-expanded') === 'true')
    const className = table.locator('[data-help-class-name]')
    add('save-like label tokens stay literal in text, title and run-time help', await className.textContent() === literalClass && await className.getAttribute('title') === literalClass && runtimeOpened && (await runtime.getAttribute('aria-label') || '').includes(literalClass) && (await popover.locator('.provenance-mark__meta').textContent()).includes(literalClass))
    await noLabelMarkup(add, page, 'provenance fixture')
    await page.keyboard.press('Escape')
    if (runtimeFocused) await page.keyboard.press('Tab')
    add('the table mark naming a missing input is also reachable by Tab', await focused(missing))
    return checks
  },
})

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
    await noLabelMarkup(add, page, '/settings')
    await page.locator('[data-help-mount]').click()
    const targetTrigger = inGuide().locator('.section-guide__item-trigger')
    await targetTrigger.waitFor()
    add('mount refreshes open guide availability without a second guide click', await targetTrigger.isVisible())
    await targetTrigger.click()
    await page.waitForTimeout(600)
    add('Locate scrolls nested container', await page.locator('[data-nested-scroll]').evaluate((el) => el.scrollTop > 0))
    add('absent target is honest and has no clickable locate trigger', await inGuide().locator('.section-guide__unavailable-list').getByText('Absent', { exact: true }).isVisible() && await targetTrigger.count() === 1)
    if (onlyLayers !== true) {
      await page.locator('[data-help-select] .v-input__slot').click()
      await page.locator('.v-menu__content:visible').waitFor()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(350)
      add('Escape closes a select menu without closing the guide', !(await visible(page, '.v-menu__content')) && await guideOpen())
    }
    await page.locator('[data-help-dialog-open]').click()
    // The structured fixture with a passive tooltip in its slot: the pointer opens the popover, then the nested tooltip, and crossing into the tooltip, which is drawn outside the popover, keeps the popover open.
    await page.locator('[data-help-dialog]').getByRole('button', { name: 'Explain dialog provenance', exact: true }).hover()
    const popoverHovered = await shown(page.locator('.ae-help-popover.v-menu__content:visible'))
    const trigger = page.locator('[data-nested-tip]')
    await trigger.hover()
    const tipHovered = await shown(page.locator('.ae-help-tooltip.v-tooltip__content:visible'))
    if (tipHovered) await page.locator('.ae-help-tooltip.v-tooltip__content:visible').hover()
    await page.waitForTimeout(400)
    add('the pointer opens the popover and its nested tooltip, and crossing into the tooltip keeps the popover open', popoverHovered && tipHovered && await visible(page, '.ae-help-tooltip.v-tooltip__content') && await visible(page, '.ae-help-popover.v-menu__content'))
    await trigger.focus()
    await page.mouse.move(0, 0)
    const focusTip = await shown(page.locator('.ae-help-tooltip.v-tooltip__content:visible'), 5000)
    if (!focusTip) { await shot(page, 'nested-tooltip-failure'); console.log('NESTED-FOCUS ' + JSON.stringify(await page.evaluate(() => ({ active: document.activeElement.outerHTML, tooltips: [...document.querySelectorAll('.v-tooltip__content')].map((el) => ({ text: el.textContent, style: el.getAttribute('style') })) })))) }
    add('focus on the nested trigger opens its tooltip', focusTip)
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
    await pageIndex(page).focus()
    await page.keyboard.press('Enter')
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
    await page.mouse.move(0, 0)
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
    await pageIndex(page).focus()
    await page.keyboard.press('Enter')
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
    const tile = await run(tileHelp(), true)
    if (!tile.ok) report(tile.name, false, tile.detail)
    server.replace(settings, fixtureHost())
    const provenance = await run(provenanceHelp(), true)
    if (!provenance.ok) report(provenance.name, false, provenance.detail)
    const layered = await run(overlays(), true)
    if (!layered.ok) report(layered.name, false, layered.detail)
    const taps = await run(tapHelp(), true)
    if (!taps.ok) report(taps.name, false, taps.detail)
    server.replace(settings, null)
    const protectedDialog = await run(persistent())
    if (!protectedDialog.ok) report(protectedDialog.name, false, protectedDialog.detail)
    else protectedDialog.value.forEach(([name, ok]) => report(name, ok))
    if (mutating()) {
      const faults = [
        { name: 'Vuetify overlay loses its registered ownership', file: 'main.js', from: "if (!['v-menu', 'v-dialog'].includes(this.$options.name) || /ae-help-/.test(this.contentClass || '')) return", to: 'if (true) return', spec: () => overlays('fault-overlay', true), fails: 'a help surface beneath a dialog survives the dialog Escape', fixture: true },
        { name: 'arbiter consumes overlay-owned Escape', file: 'utilities/help-surfaces.js', from: 'if (overlay.containsHelpInteraction &&', to: 'if (false && overlay.containsHelpInteraction &&', spec: () => persistent('fault-containment'), fails: 'persistent Escape leaves the dialog and the page index open' },
        { name: 'guide auto-opens', file: 'components/guide/SectionGuide.vue', from: 'return { open: false, compact: false,', to: 'return { open: true, compact: false,', spec: () => finance('fault-off', 'off'), fails: 'off by default' },
        { name: 'marker sorts its header', file: 'utilities/help-surfaces.js', from: "if (tapped || event.currentTarget.matches('button, .v-icon')) event.stopPropagation()", to: 'if (tapped) event.stopPropagation()', spec: () => finance('fault-sort'), fails: 'header marker does not sort' },
        { name: 'Locate does not scroll', file: 'components/guide/SectionGuide.vue', from: "el.scrollIntoView({ behavior: this.reducedMotion() ? 'auto' : 'smooth', block: 'center' })", to: 'el.getBoundingClientRect()', spec: () => overlays('fault-locate'), fails: 'Locate scrolls nested container', fixture: true },
        { name: 'tooltip loses its description', file: 'components/help/HelpTooltip.vue', from: "if (this.open) result['aria-describedby'] = [this.originalDescription, this.tooltipId].filter(Boolean).join(' ')", to: "if (this.open) result['aria-describedby'] = this.originalDescription || null", spec: () => finance('fault-description'), fails: 'keyboard tooltip is described' },
        { name: 'closed rule mark lets an activation key select its tile', file: 'utilities/help-surfaces.js', from: "if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()", to: "if (this.open && (event.key === 'Enter' || event.key === ' ')) event.stopPropagation()", spec: () => tileHelp('fault-tile-key', true), fails: 'Enter on a closed rule mark does not select its tile' },
        { name: 'a press released outside its activator is never over', file: 'utilities/help-surfaces.js', from: "window.addEventListener('pointerup', release, true)", to: 'void release', spec: () => tileHelp('fault-tile-press', true), fails: 'after a press released outside the rule mark, keyboard focus on it opens its help' },
        { name: 'an outer help takes the tap its nested help already took', file: 'utilities/help-surfaces.js', from: '|| takenTaps.has(event)) return', to: ') return', spec: () => tapHelp('fault-tap-nested'), fails: 'a tap on a nested help value opens only its own help and not the host', fixture: true },
        { name: 'the click of a help tap reaches the host', file: 'utilities/help-surfaces.js', from: 'if (tapped || event.currentTarget', to: 'if (event.currentTarget', spec: () => tapHelp('fault-tap-click'), fails: 'a tap on a nested help value opens only its own help and not the host', fixture: true },
        { name: 'a help-only icon and chip take the click listener of their help', file: 'utilities/help-surfaces.js', from: 'listeners.keydown = (event) => {', to: 'listeners.click = this.helpClick\n        listeners.keydown = (event) => {', spec: () => tapHelp('fault-icon-button'), fails: 'a help-only icon stays an icon and a help-only chip is not a clickable chip', fixture: true },
        { name: 'closed popover trigger swallows dialog Escape', file: 'components/help/HelpPopover.vue', from: 'v-on="helpListeners(true)"', to: 'v-on="helpListeners(true)" @keydown.stop', spec: () => overlays('fault-popover-key', true), fails: 'one Escape on the returned closed-popover trigger closes only the dialog', fixture: true },
        { name: 'closed marker trigger swallows dialog Escape', file: 'components/help/HelpMarker.vue', from: 'v-on="on" @click.prevent', to: 'v-on="on" @keydown.stop @click.prevent', spec: () => overlays('fault-marker-key', 'marker'), fails: 'closed marker trigger lets one Escape close only its dialog', fixture: true },
        { name: 'a nested tooltip does not hold the popover it was opened from', file: 'utilities/help-surfaces.js', from: 'state.inside || stack.some((other) => other.helpHeld && this.helpOwns(other) && other.helpHeld())', to: 'state.inside', spec: () => overlays('fault-nested-hold', true), fails: 'the pointer opens the popover and its nested tooltip, and crossing into the tooltip keeps the popover open', fixture: true },
        { name: 'a mouse click toggles a popover', file: 'components/help/HelpPopover.vue', from: 'if (event.detail !== 0) return', to: 'if (event.detail !== 0) { if (this.open) this.helpDismiss(false); else this.helpPin(); return }', spec: () => marksOverTable('fault-click-toggle'), fails: 'a provenance mark in a sortable header opens on hover, and neither a click nor Enter on it sorts the column or closes it' },
        { name: 'status-only provenance cannot receive keyboard focus', file: 'components/page/ProvenanceMark.vue', from: 'class="provenance-mark__status" :tabindex="tabIndex"', to: 'class="provenance-mark__status"', spec: () => provenanceHelp('fault-status-focus'), fails: 'Tab reaches the named status-only mark and opens its described tooltip', fixture: true },
        { name: 'table provenance skips results with only run-time assumptions', file: 'components/page/ProvenanceMark.vue', from: 'return this.result.assumptions.some((assumption) => !standing?.includes(assumption)) ? 0 : -1', to: 'return -1', spec: () => provenanceHelp('fault-runtime-assumption'), fails: 'Tab reaches the result with a run-time assumption and opens its help', fixture: true },
        { name: 'registry takes the last element of an anchor id', file: 'utilities/guide/anchor-registry.js', from: 'Object.freeze([...current.filter((item) => item.el !== el), entry])', to: 'Object.freeze([entry])', spec: () => warnings('fault-registry'), fails: 'generated section 1 locates its own check heading' },
        { name: 'marks take pointer events', file: 'components/guide/SectionGuide.vue', from: ['.section-guide__marks { position: absolute; inset: 0; z-index: 3; overflow: hidden; pointer-events: none; }', '.section-guide__mark { position: absolute; pointer-events: none;'], to: ['.section-guide__marks { position: absolute; inset: 0; z-index: 3; overflow: hidden; pointer-events: auto; }', '.section-guide__mark { position: absolute; pointer-events: auto;'], spec: () => marksOverTable('fault-mark-events'), fails: 'a click at the mark reaches the table header under it' },
        { name: 'marks are layered over the page as a fixed layer', file: 'components/guide/SectionGuide.vue', from: '.section-guide__marks { position: absolute; inset: 0; z-index: 3;', to: '.section-guide__marks { position: fixed; inset: 0; z-index: 6;', spec: () => sections('fault-mark-layer'), fails: 'no guide element is fixed or sticky (1280x720)' },
        { name: 'mark re-centres on its target corner', file: 'components/guide/SectionGuide.vue', from: 'return candidates.find(room) ||', to: 'return candidates[0] ||', spec: () => marksClearText('fault-mark-corner'), fails: 'every numbered mark clears the text it points at and stays inside its section and the window (1280x720)' },
        { name: 'mark is clamped to the window instead of its section', file: 'components/guide/SectionGuide.vue', from: 'bounds: { left: 0, top: 0, right: host.clientWidth, bottom: host.clientHeight }', to: 'bounds: { left: -origin.left, top: -origin.top, right: window.innerWidth - origin.left, bottom: window.innerHeight - origin.top }', spec: () => marksClearText('fault-mark-bounds'), fails: 'every numbered mark clears the text it points at and stays inside its section and the window (1280x720)' },
        { name: 'placement frozen across a window scroll', file: 'components/guide/SectionGuide.vue', from: "window.addEventListener('scroll', this.onScroll, { capture: true, passive: true })", to: "window.addEventListener('scroll', (event) => { if (!this.hostElement().contains(event.target)) return; this.schedule() }, { capture: true, passive: true })", spec: () => scrollBounds('fault-scroll-freeze'), fails: 'no mark sits under the app bar (1280x720)' },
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
        // Caught when the spec saw its named step fail, through `check` or in the steps it returns, even if the planted fault then broke a later step of the same spec.
        const steps = [...result.observed, ...(result.ok && Array.isArray(result.value) ? result.value : [])]
        report('fault caught: ' + fault.name, steps.some(([name, ok]) => name === fault.fails && !ok), result.ok ? '' : result.detail)
        server.replace('src/renderer/' + fault.file, null)
        if (fault.fixture) server.replace(settings, null)
      }
    }
  } finally { await chrome.close(); await server.stop() }
  console.log(`${checks - failures} of ${checks} checks passed`)
  process.exitCode = failures ? 1 : 0
}
if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 2 })
