/*
  Smoke test for web mode (`bun run web` must be running). Needs Playwright's Chromium: run `bunx playwright install chromium` once locally; cloud containers already provide it through PLAYWRIGHT_BROWSERS_PATH. Selects a game/race, visits every page, and reports console errors, page errors, failed database calls, and a screenshot per page.

  Env: BASE_URL (http://127.0.0.1:9080), AURORA_GAME and AURORA_RACE (the names the Empires page lists, default those of the fixture of scripts/lib/fixtures.js), SMOKE_OUT (screenshot dir, default <tmp>/aurora-smoke), SMOKE_PAGES (comma-separated routes, default every tab plus settings; a hidden page is opt-in).
  SMOKE_VIEWPORTS (comma-separated WIDTHxHEIGHT sizes, for example 1280x720,1920x1080,2560x1440) turns on the layout check: every page is visited at every size, screenshots are named <page>-<size>.png, and each page reports layout problems at each size (see LAYOUT_CHECK below). SMOKE_THEME=dark runs that check in the dark theme, and SMOKE_FULLPAGE=1 saves the whole scrolled page instead of the visible window. Without SMOKE_VIEWPORTS the run is unchanged. External requests the network blocks (fonts, CDNs) are reported as notes, not failures.
 */
const os = require('os')
const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright')

const pageLoading = require('../page-loading')
const { FIXTURE } = require('../lib/fixtures')

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:9080'
const GAME = process.env.AURORA_GAME || FIXTURE.gameName
const RACE = process.env.AURORA_RACE || FIXTURE.raceName
const OUT = process.env.SMOKE_OUT || path.join(os.tmpdir(), 'aurora-smoke')
const PAGES = process.env.SMOKE_PAGES ? process.env.SMOKE_PAGES.split(',') : require('../smoke-pages')

const VIEWPORTS = process.env.SMOKE_VIEWPORTS ? process.env.SMOKE_VIEWPORTS.split(',').map((size) => {
  const [width, height] = size.trim().toLowerCase().split('x').map(Number)

  if (!(width > 0 && height > 0)) {
    throw new Error(`SMOKE_VIEWPORTS: "${size}" is not WIDTHxHEIGHT`)
  }

  return { width, height, label: `${width}x${height}` }
}) : null
const DARK = process.env.SMOKE_THEME === 'dark'
const GUIDE = process.env.SMOKE_GUIDE === '1'

const SETTLE_MS = 1500
const PAGE_TIMEOUT_MS = 90000

/*
  LAYOUT_CHECK runs in the page and returns what it can see of the window-size rule (docs/ARCHITECTURE.md, Layout) and of the section summaries:
  - overflow: the document, the body or .v-main scrolls sideways.
  - wide: an element in the content reaches past the window edge and no ancestor scrolls it.
  - clipped: an element with overflow hidden holds text wider than itself and doesn't ellipsise it.
  - small chart: a canvas under 240 x 120 px. The Galaxy Map's corner minimap (.map-minimap) is small by design and isn't checked.
  - tight: a short label (a header, button, chip, tab or label of at most 24 characters) that wraps onto a second line.
  - island: from 1904 px up, the content stops short of 80% of the width, so the layout isn't filling the window.
  - summary: a section panel (a top-level .panel whose .panel-head has a title, as the section nav reads it) has no data-summary for its card.
  Also lists the containers that scroll sideways on their own, as information, never a problem.
 */
const LAYOUT_CHECK = () => {
  const root = document.documentElement
  const main = document.querySelector('.v-main')
  const container = main ? main.querySelector('.container') || main : document.body
  const width = root.clientWidth
  const problems = []
  const scrolls = new Set()
  const describe = (element) => {
    const text = (element.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 30)

    return `${element.tagName.toLowerCase()}${element.className && typeof element.className === 'string' ? `.${element.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}${text ? ` "${text}"` : ''}`
  }

  if (root.scrollWidth > width) {
    problems.push(`overflow: page scrolls sideways (document ${root.scrollWidth} > ${width})`)
  }

  if (main && main.scrollWidth > main.clientWidth) {
    problems.push(`overflow: .v-main scrolls sideways (${main.scrollWidth} > ${main.clientWidth})`)
  }

  const reported = new Set()
  const clippedBy = (element) => {
    for (let node = element.parentElement; node && node !== document.body && !node.matches('.v-main__wrap'); node = node.parentElement) {
      const { overflowX } = getComputedStyle(node)

      if (overflowX !== 'visible') {
        return node
      }
    }

    return null
  }

  container.querySelectorAll('*').forEach((element) => {
    const style = getComputedStyle(element)

    if (style.display === 'none' || style.visibility === 'hidden' || element.closest('.v-menu__content, .v-overlay, .v-tooltip__content, [aria-hidden="true"]')) {
      return
    }

    const rect = element.getBoundingClientRect()

    if (rect.width === 0 && rect.height === 0) {
      return
    }

    if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
      if (element.scrollWidth > element.clientWidth + 1) {
        const card = element.closest('.v-card')

        scrolls.add(`${describe(element).replace(/ ".*"$/, '')} (${element.scrollWidth} in ${element.clientWidth} px)${card ? ` in "${card.innerText.trim().split('\n')[0].slice(0, 30)}"` : ''}`)
      }
    }

    if ((rect.right > width + 1 || rect.left < -1) && !clippedBy(element) && ![...reported].some((wide) => wide.contains(element))) {
      reported.add(element)
      problems.push(`wide: ${describe(element)} spans ${Math.round(rect.left)} to ${Math.round(rect.right)} of ${width}`)
    }

    if (style.overflowX === 'hidden' && element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0 && style.textOverflow !== 'ellipsis' && !element.closest('.v-tabs, .v-slide-group, .v-data-table__wrapper, canvas') && (element.innerText || '').trim()) {
      problems.push(`clipped: ${describe(element)} holds ${element.scrollWidth} px in ${element.clientWidth}`)
    }

    const text = (element.innerText || '').trim()

    if (text && text.length <= 24 && !text.includes('\n') && element.matches('th, label, .v-btn__content, .v-chip__content, .v-tab, .v-label, .v-list-item__title')) {
      const range = document.createRange()

      range.selectNodeContents(element)

      const tops = [...range.getClientRects()].filter((box) => box.width > 0).map((box) => box.top)

      if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > parseFloat(style.fontSize) * 0.8) {
        problems.push(`tight: "${text}" wraps (${Math.round(rect.width)} px wide)`)
      }
    }

    if (element.tagName === 'CANVAS' && (rect.width < 240 || rect.height < 120) && rect.width > 0 && !element.closest('.map-minimap')) {
      problems.push(`small chart: canvas ${Math.round(rect.width)} x ${Math.round(rect.height)}`)
    }
  })

  container.querySelectorAll('.panel').forEach((panel) => {
    const head = [...panel.querySelectorAll('.panel-head')].find((part) => part.closest('.panel') === panel)
    const holder = head && head.firstElementChild
    const title = holder && !holder.matches('.legend, .v-btn, .v-input') ? (holder.innerText || '').trim().replace(/\s+/g, ' ') : ''

    if (title && !panel.parentElement.closest('.panel') && panel.getClientRects().length && !(panel.dataset.summary || '').trim()) {
      problems.push(`summary: section "${title.slice(0, 40)}" has no data-summary`)
    }
    if (document.documentElement.hasAttribute('data-smoke-guide') && title && !panel.parentElement.closest('.panel') && panel.getClientRects().length) {
      const id = panel.getAttribute('data-guide-anchor')
      const cards = window.$app.$store.state.guide.topics.flatMap(({ cards }) => cards)
      if (!id || !cards.some(({ anchor }) => anchor === id)) problems.push(`guide: section "${title.slice(0, 40)}" has no anchor or card`)
    }
  })

  if (width >= 1904) {
    let right = 0

    container.querySelectorAll('*').forEach((element) => {
      const style = getComputedStyle(element)
      const ownText = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())
      const drawn = ownText || ['canvas', 'svg', 'img'].includes(element.tagName.toLowerCase()) || style.boxShadow !== 'none' || style.borderRightWidth !== '0px' || style.backgroundColor !== 'rgba(0, 0, 0, 0)'
      const rect = element.getBoundingClientRect()

      if (drawn && rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && !element.closest('.v-menu__content, .v-overlay')) {
        right = Math.max(right, rect.right)
      }
    })

    if (right < width * 0.8) {
      problems.push(`island: content ends at ${Math.round(right)} of ${width}`)
    }
  }

  return { problems: [...new Set(problems)], scrolls: [...scrolls] }
}

const run = async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })

  let problems = []
  const notes = new Set()
  let inFlight = 0
  let lastActivity = Date.now()

  const isDatabaseCall = (request) => request.url().includes('/__aurora-db/') && !request.url().endsWith('/stat')
  const isExternal = (request) => !request.url().startsWith(BASE_URL)

  page.on('console', (message) => {
    // Network-level failures are reported from `requestfailed` with their URL.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource: net::')) {
      problems.push(`console: ${message.text()}`)
    }
  })
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.on('request', (request) => {
    if (isDatabaseCall(request)) {
      inFlight += 1
      lastActivity = Date.now()
    }
  })
  page.on('requestfinished', async (request) => {
    if (!isDatabaseCall(request)) {
      return
    }

    inFlight -= 1
    lastActivity = Date.now()

    const response = await request.response()

    if (response && !response.ok()) {
      problems.push(`db ${response.status()}: ${request.url()} ${(await response.text()).slice(0, 200)}`)
    }
  })
  page.on('requestfailed', (request) => {
    if (isDatabaseCall(request)) {
      inFlight -= 1
      problems.push(`db failed: ${request.url()}`)
    } else if (isExternal(request)) {
      notes.add(`external request failed: ${request.url()} (${request.failure().errorText})`)
    } else {
      problems.push(`request failed: ${request.url()} (${request.failure().errorText})`)
    }
  })

  // inFlight/lastActivity are updated by the request listeners above.
  const isBusy = () => inFlight > 0 || Date.now() - lastActivity < SETTLE_MS

  const settle = async () => {
    const started = Date.now()

    while (isBusy() || await page.evaluate(pageLoading)) {
      if (Date.now() - started > PAGE_TIMEOUT_MS) {
        problems.push(inFlight > 0 ? `timeout: ${inFlight} database calls still pending` : 'timeout: the page is still loading')
        break
      }

      await page.waitForTimeout(250)
    }
  }

  fs.mkdirSync(OUT, { recursive: true })

  await page.goto(BASE_URL, { timeout: PAGE_TIMEOUT_MS })
  // The Empires page shows dated game headings and each race's title. A game with one visible race selects that race from its heading.
  const picker = page.locator('.empire-list').first()

  await picker.locator('.empire-list__game').filter({ hasText: `${GAME} ·` }).first().click({ timeout: PAGE_TIMEOUT_MS })

  if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) {
    await picker.getByText(RACE, { exact: true }).last().click()
  }

  // The pages need the race, and each push to one is sent back to the Empires page until it is set.
  await page.waitForFunction(() => Boolean(window.$app.$store.getters.RaceID), null, { timeout: PAGE_TIMEOUT_MS })

  await settle()

  const setupProblems = problems
  const results = []

  // The app bar's lamp, as a player switches: it puts the dark baseline preset in force, which the whole app reads (utilities/appearance.js).
  if (DARK) {
    await page.click('[data-theme-toggle="dark"]')
    await page.waitForSelector('[data-theme-toggle="light"]')
  }

  for (const viewport of VIEWPORTS || [null]) {
    if (viewport) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.waitForTimeout(500)
    }

    for (const route of PAGES) {
      problems = []
      lastActivity = Date.now()

      // The router's push returns no promise and a page loads on its first visit, so the route on screen stays the previous page's, already settled, until the new one commits. Wait for the new one, then for its reads.
      await page.evaluate((target) => window.$app.$router.push(target), route)

      const arrived = await page.waitForFunction(pageLoading.arrived, route, { timeout: PAGE_TIMEOUT_MS }).then(() => true, () => false)

      if (arrived) {
        lastActivity = Date.now()
        await settle()
      }

      // A page that hasn't arrived when the wait gives up fails, even if it turns up a moment later: it was never settled. One that arrived and then left fails too.
      if (!arrived) {
        problems.push(`navigation: ${route} was asked for, but it hadn't arrived after ${PAGE_TIMEOUT_MS / 1000} s (the page on screen is ${await page.evaluate(() => window.$app.$route.path)})`)
      } else if (!(await page.evaluate(pageLoading.arrived, route))) {
        problems.push(`navigation: ${route} arrived, then the page on screen became ${await page.evaluate(() => window.$app.$route.path)}`)
      }

      if (GUIDE) {
        await page.evaluate(() => document.documentElement.setAttribute('data-smoke-guide', ''))
        if (!(await page.locator('.guide-dock').isVisible())) await page.locator('[data-guide-toggle]').click()
        await page.locator('.guide-dock').waitFor()
        const topicCount = await page.locator('.topic-tab').count()
        for (let topic = 0; topic < topicCount; topic++) {
          await page.locator('.topic-tab').nth(topic).click()
          const guideProblems = await page.evaluate(async () => {
            const { readAnchors } = await import('./utilities/guide/anchor-registry.js')
            const anchors = readAnchors()
            const state = window.$app.$store.state.guide
            const current = state.topics.find(({ id }) => id === state.topicId)
            const errors = []
            Object.entries(anchors).forEach(([id, { el }]) => {
              if (!document.contains(el) || el.getAttribute('data-guide-anchor') !== id) errors.push(`guide: registered anchor ${id} lacks its DOM identity or has a wrong target`)
            })
            ;(current ? current.cards : []).forEach((card, index) => {
              if (!card.anchor) return
              const entry = anchors[card.anchor]
              const mounted = entry && document.contains(entry.el) && entry.el.getClientRects().length
              const shown = document.querySelectorAll('.guide-card')[index]
              if (!mounted && (!shown || !shown.querySelector('.guide-unavailable') || shown.querySelector('.guide-unavailable').textContent.trim() !== 'Not on this screen' || (shown.querySelector('.text-button') && shown.querySelector('.text-button').textContent.trim() === 'Locate'))) errors.push(`guide: ${card.anchor} is unavailable without truthful copy`)
              if (mounted && entry.el.getAttribute('data-guide-anchor') !== card.anchor) errors.push(`guide: ${card.anchor} resolves to the wrong target`)
            })
            return errors
          })
          problems.push(...guideProblems)
        }
        if (topicCount) await page.locator('.topic-tab').first().click()
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        const measured = await page.evaluate(() => ({ height: document.querySelector('.guide-dock').offsetHeight, space: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--guide-space')) }))
        if (!(Math.abs(measured.space - measured.height - 24) <= 1)) problems.push(`guide: reservation ${measured.space}px does not track dock ${measured.height}px plus its 24px clearance`)
        console.log(`guide ${route}: dock=${measured.height}px reserved=${measured.space}px topics=${topicCount}`)
      }
      // A route with a query (`/propulsion?class=12`) names its file without the characters Windows refuses (`propulsion_class=12`).
      const name = route === '/' ? 'empires' : route.slice(1).replace(/[<>:"/\\|?*]/g, '_')
      const suffix = viewport ? `-${viewport.label}${DARK ? '-dark' : ''}` : ''
      const screenshot = path.join(OUT, `${name}${suffix}.png`)

      await page.screenshot({ path: screenshot, fullPage: Boolean(viewport && process.env.SMOKE_FULLPAGE) })

      const stats = await page.evaluate(() => ({
        rows: document.querySelectorAll('.v-data-table tbody tr').length,
        text: document.querySelector('.v-main, .v-content') ? document.querySelector('.v-main, .v-content').innerText.length : 0,
      }))
      const layout = viewport ? await page.evaluate(LAYOUT_CHECK) : { problems: [], scrolls: [] }

      results.push({ route, viewport, ...stats, problems, layout, screenshot })
    }
  }

  await browser.close()

  notes.forEach((note) => console.log(`note: ${note}`))

  if (setupProblems.length) {
    console.log('setup:')
    setupProblems.forEach((problem) => console.log(`  ${problem}`))
  }

  results.forEach(({ route, viewport, rows, text, problems: pageProblems, layout, screenshot }) => {
    const status = pageProblems.length ? 'FAIL' : layout.problems.length ? 'LAYOUT' : 'ok'

    console.log(`${status.padEnd(6)} ${route.padEnd(15)} ${viewport ? `${viewport.label.padEnd(10)} ` : ''}rows=${String(rows).padEnd(5)} text=${String(text).padEnd(7)} ${screenshot}`)
    pageProblems.slice(0, 5).forEach((problem) => console.log(`       ${problem.slice(0, 300)}`))
    layout.problems.slice(0, 12).forEach((problem) => console.log(`       layout ${problem.slice(0, 300)}`))
    layout.scrolls.forEach((scroll) => console.log(`       scrolls inside ${scroll.slice(0, 200)}`))
  })

  if (VIEWPORTS) {
    console.log(`
layout problems per page${DARK ? ' (dark)' : ''}:`)
    console.log(`${'route'.padEnd(18)}${VIEWPORTS.map(({ label }) => label.padStart(11)).join('')}`)

    PAGES.forEach((route) => {
      const counts = VIEWPORTS.map((viewport) => results.find((result) => result.route === route && result.viewport === viewport).layout.problems.length)

      console.log(`${route.padEnd(18)}${counts.map((count) => String(count).padStart(11)).join('')}`)
    })
  }

  process.exitCode = setupProblems.length || results.some((result) => result.problems.length || result.layout.problems.length) ? 1 : 0
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
