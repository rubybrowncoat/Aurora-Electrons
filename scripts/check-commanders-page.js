/*
  Checks the Commanders page (src/renderer/pages/commanders.vue) as a browser draws it: the page is served by scripts/lib/page-server.js over a copy of a save, opened in Chromium, and what a player sees and can do is read back: the Post, Rank and age controls of the roster, the roster rows each of them leaves, and the command structure with its holder column, its Shipping lines switch and its two downloads.

  Run: bun scripts/check-commanders-page.js [--no-mutations] [--no-lacking] [--detail] [--resume] [--only=<text>[|<text>...]] [--variants=<key>[,<key>...]]

  The data behind the page (the model, the exports, the filters against SQL) is checked by scripts/check-hierarchy-export.js; this script proves that the page puts them on the screen. It reads the screen through the shared readers of scripts/lib/browser-observe.js (`installScreen`): hooks the template carries (data attributes) say what an element is, an element counts when it is on screen with its opacity and its ancestors', its text is the text it draws, a control takes input when the browser's own element of it is enabled, and never a heading or other wording is read as a decision. The choices of a select are the words its menu draws, read back to the post each stands for through the module's own table of posts (utilities/commanders.js `POSTS`, `labelKey`), and each line of the roster is set against the officers SQL gives by the CommanderID its hook carries (`pairedBy`), never by place or by name, and must draw that officer's name. The save is served as a copy in which two serving officers share one name (`NAMESAKES`), so that the checks meet two lines of one name on every roster they compare; a control says that they did:
  - the roster's Post control is visible and offers the posts the save's serving naval officers hold, and choosing one leaves exactly the officers of that post (compared with SQL written here); the Rank control offers choices and narrows the roster; the two age controls bound it by the age worked out in SQL here; each choice can be cleared again;
  - the command structure panel is visible, its tree (scrolled into view, as only the rows in the window are drawn) draws rows each with a name and a holder cell naming commanders of the save, and its CSV download holds one record for each entry with every record as wide as its header;
  - the Shipping lines switch adds the shipping lines' fleets and ships to the tree and to the download, marked in a column of their own, and taking it off removes them: the rows drawn again are set against the first ones by the key of each row (the hook of its name) and draw the same name and holder, their order checked on its own;
  - while the structure is read again (the answer held back) the tree shows no row of the earlier model and both downloads are off, and the rows of the new read come when it is answered;
  - the naval command review panel draws one Vacant command row for each command of the save with no serving admin commander and one Empty command row for each command with no fleet and no command under it (compared with SQL written here), its summary carries the number of commands and the depth of the tree in levels the save gives, and the name of a command in a finding opens the structure tree at that command's row and focuses it;
  - a save without the species or the ranks the age and rank filters rest on, with a bound of each stored, still lists the roster of the save as it is, with the age controls off, the note on screen read back through the module's own words (utilities/commanders.js `AGE_NOTES`) as the note that the ages cannot be worked out, and the rank control not on screen (the same page server serves a copy of the save with FCT_Species and FCT_Ranks dropped, `useSave`, until the reset after the variant).
  Every planted fault is served in place of the page's file, or of the structure tree's (src/renderer/components/commanders/StructureTree.vue), and the page is read again: each must fail the checks it names (a hidden Post control, a Post control without choices, a Post control whose choices draw the words of another post, hidden age fields, a hidden Rank control, a roster line of one of two officers of one name that carries the other's identity, a Post control and the name and holder of each structure row drawn at opacity 0, a Holder cell that throws, a Holder column drawn without its cell, a structure panel that is not displayed, a structure shown from the model of an earlier read, a structure read without the shipping lines, the age filter applied and the age controls left on for a save that lacks its columns, a note on the ages that draws other words); one fault stands for each way the page can be wrong, each named check has one, and the rank filter applied to a save without ranks is planted in scripts/check-hierarchy-export.js (`page-rank-gate`). A fault is credited only when every check named for it fails by an assertion of its own, its verdict on what the page showed (scripts/lib/fault-credit.js); a page that could not be driven (an observation that failed in itself, a context that did not close included where a screen was kept), or a check that throws, stops the run (HarnessError, exit status 2) and credits nothing. Variants that say the same thing in another way (a control bound by an explicit value and event, the longhand of an event, a native click listener, a control registered under an alias of the page, the words of a choice drawn through a function, a control drawn at opacity 1, the note on the ages drawn through v-text) are served the same way and must pass every check, those of the save with all its tables with the screen they draw equal to the page's.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2. It needs Playwright's Chromium (`bunx playwright install chromium` once). The heads (`head`, `lacking`) and every fault and rewrite (`fault:N`, `benign:N`, `lacking-fault:N`, `lacking-benign:N`) run through scripts/lib/suite-runner.js: one after another in a worker that copies the save, starts one page server and one browser and warms them first, each with a deadline, with a record that --resume continues and the control `control:warm-reset`, which runs a planted fault and then the head on the same server. --only=<text> runs the heads and the variants whose names hold the text (a focused run while working; the run that counts has none).
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const { runSuite } = require('./lib/suite-runner')
const { observe, validate, failedObservation, failureLine, describe, HarnessError, settled, installScreen, pairedBy } = require('./lib/browser-observe')
const { caughtAll, notCaught, unobserved } = require('./lib/fault-credit')
const { strictRecords } = require('./lib/csv-records')
const { mutating: mutationsEnabled, refusePlanting } = require('./lib/no-mutations')
const pageLoading = require('./page-loading')
const { FIXTURE, fixtureRows } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const PAGE_FILE = 'src/renderer/pages/commanders.vue'
const TREE_FILE = 'src/renderer/components/commanders/StructureTree.vue'
const REVIEW_FILE = 'src/renderer/components/commanders/NavalReview.vue'
const SAVE = FIXTURE.file
const IDS = { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
const NAMES = { game: FIXTURE.gameName, race: FIXTURE.raceName }
const TIMEOUT = 120000
const YEAR = 31536000
const ROSTER_ROWS = 25
const STORED = { commandersAgeMin: 30, commandersAgeMax: 90, commandersRank: 2 }
// Two serving naval officers made the namesakes of the control. The fixture holds no two serving officers of one name, so the first two serving naval officers (by CommanderID, the order the roster opens in) that hold another post are planted in the post the checks choose (the post held by the most serving officers, from two to 23, so that two more stay within the roster's 25 rows), made the oldest of the race (so that the age bound leaves both), and the second takes the name of the first. Every copy of the save served is planted so.
const plantedNamesakes = () => {
  const serving = fixtureRows('select CommanderID as id, CommandType as post from FCT_Commander where GameID = ? and RaceID = ? and CommanderType = 0 and RetireStatus = 0 and Prisoner = 0 order by CommanderID', IDS.GameID, IDS.RaceID)
  const counts = new Map()

  serving.forEach((row) => counts.set(row.post, (counts.get(row.post) || 0) + 1))

  const [post] = [...counts.entries()].filter(([, count]) => count >= 2 && count <= ROSTER_ROWS - 2).sort((a, b) => b[1] - a[1])[0] || []
  const pair = serving.filter((row) => row.post !== post).slice(0, 2).map((row) => row.id)

  if (post === undefined || pair.length !== 2) {
    throw new Error(`the save has no post held by two to ${ROSTER_ROWS - 2} serving naval officers and two officers of another post to plant`)
  }

  return { post, ids: pair }
}
const NAMESAKE_PLAN = plantedNamesakes()
const NAMESAKES = NAMESAKE_PLAN.ids
const PLANTED = [
  `update FCT_Commander set CommandType = ${NAMESAKE_PLAN.post}, CareerStart = (select min(CareerStart) from FCT_Commander where GameID = ${IDS.GameID} and RaceID = ${IDS.RaceID} and CommanderType = 0) - ${2 * YEAR} where CommanderID in (${NAMESAKES.join(', ')})`,
  `update FCT_Commander set Name = (select Name from FCT_Commander where CommanderID = ${NAMESAKES[0]}) where CommanderID = ${NAMESAKES[1]}`,
  // The fixture holds no shipping line (every fleet of the race is a naval one): the first four fleets of the race that hold a ship become shipping lines, so the Shipping lines switch has rows to add and take off.
  `update FCT_Fleet set ShippingLine = 1 where FleetID in (select f.FleetID from FCT_Fleet f where f.GameID = ${IDS.GameID} and f.RaceID = ${IDS.RaceID} and exists (select 1 from FCT_Ship s where s.FleetID = f.FleetID) order by f.FleetID limit 4)`,
  // A reference to nothing: the captain of the first ship of a fleet under a command below the top is given a rank no row holds, so the rank that command requires is not known and the chains through it are not evaluated, beside chains that are.
  `update FCT_Commander set RankID = -1 where CommanderID = (select min(c.CommanderID) from FCT_Commander c join FCT_Ship s on s.ShipID = c.CommandID join FCT_Fleet f on f.FleetID = s.FleetID join FCT_NavalAdminCommand n on n.NavalAdminCommandID = f.ParentCommandID where c.CommandType = 1 and c.GameID = ${IDS.GameID} and c.RaceID = ${IDS.RaceID} and f.RaceID = ${IDS.RaceID} and n.ParentAdminCommandID > 0)`,
]
// The write that makes the app's query cache forget what it kept of the admin commands; it changes no row.
const CACHE_DROP = 'update FCT_NavalAdminCommand set AdminCommandName = AdminCommandName where 1 = 0'
// `--detail` prints what each check named for a fault said.
const DETAIL = process.argv.includes('--detail')

const short = (value) => {
  const text = JSON.stringify(value)

  return text === undefined ? 'undefined' : text.length > 300 ? `${text.slice(0, 300)}…` : text
}

// ---------- what the save holds, in SQL written here ----------

const openRaw = (file) => new Promise((resolve, reject) => {
  const raw = new sqlite3.Database(file, sqlite3.OPEN_READONLY, (error) => (error ? reject(error) : resolve(raw)))
})

// A copy of the save in a folder of its own, with `statements` run on it (the names of the namesakes made one, tables dropped): the copy a page server serves and the SQL here reads.
const saveCopy = async (prefix, statements) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  const file = path.join(folder, 'save.db')

  fs.copyFileSync(path.join(root, SAVE), file)

  const raw = await new Promise((resolve, reject) => {
    const database = new sqlite3.Database(file, (error) => (error ? reject(error) : resolve(database)))
  })

  try {
    for (const statement of statements) {
      await new Promise((resolve, reject) => raw.run(statement, (error) => (error ? reject(error) : resolve())))
    }
  } finally {
    await new Promise((resolve) => raw.close(resolve))
  }

  return { folder, file }
}

const pageText = () => fs.readFileSync(path.join(root, PAGE_FILE), 'utf8')

const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))

// The serving naval officers of the race with their post and age, and the names of every commander of the race.
const truthOf = async (file) => {
  const raw = await openRaw(file)

  try {
    const serving = await all(raw, `select c.CommanderID as id, c.Name as name, c.CommandType as post, s.GraduationAge + floor((g.GameTime - c.CareerStart) / ${YEAR}.0) as age from FCT_Commander c inner join FCT_Game g on g.GameID = c.GameID left join FCT_Species s on s.SpeciesID = c.SpeciesID where c.GameID = ${IDS.GameID} and c.RaceID = ${IDS.RaceID} and c.CommanderType = 0 and c.RetireStatus = 0 and c.Prisoner = 0`)
    const everyone = await all(raw, `select CommanderID as id, Name as name from FCT_Commander where GameID = ${IDS.GameID} and RaceID = ${IDS.RaceID}`)
    const own = `GameID = ${IDS.GameID} and RaceID = ${IDS.RaceID}`
    // The review's truth: the commands with no serving admin commander, those with no fleet and no command under them (the top command, the first with no parent among the race's, also holds the fleets whose command is none of the race's), and the depth of the tree in levels.
    const commands = await all(raw, `select NavalAdminCommandID as id, ParentAdminCommandID as parent from FCT_NavalAdminCommand where ${own}`)
    const vacant = await all(raw, `select n.NavalAdminCommandID as id from FCT_NavalAdminCommand n where n.GameID = ${IDS.GameID} and n.RaceID = ${IDS.RaceID} and not exists (select 1 from FCT_Commander c where c.CommandType = 12 and c.CommandID = n.NavalAdminCommandID and c.GameID = n.GameID and c.RaceID = n.RaceID and c.RetireStatus = 0 and c.Prisoner = 0)`)
    const fleets = await all(raw, `select ParentCommandID as parent from FCT_Fleet where ${own} and (ShippingLine = 0 or ParentCommandID in (select NavalAdminCommandID from FCT_NavalAdminCommand where ${own}))`)
    const ids = new Set(commands.map((row) => row.id))
    const parentOf = new Map(commands.map((row) => [row.id, ids.has(row.parent) ? row.parent : null]))
    const top = Math.min(...commands.filter((row) => parentOf.get(row.id) === null).map((row) => row.id))
    const levels = (id) => (parentOf.get(id) === null ? 1 : 1 + levels(parentOf.get(id)))
    const empty = commands.filter((row) => !commands.some((other) => other.parent === row.id) && !fleets.some((fleet) => fleet.parent === row.id || (row.id === top && !ids.has(fleet.parent)))).map((row) => row.id)

    return { serving, names: new Map(everyone.map(({ id, name }) => [id, name])), review: { vacant: vacant.map((row) => row.id).sort((a, b) => a - b), deepestVacant: vacant.map((row) => row.id).sort((a, b) => levels(b) - levels(a) || a - b)[0], empty: empty.sort((a, b) => a - b), commands: commands.length, depth: Math.max(...commands.map((row) => levels(row.id))) } }
  } finally {
    raw.close()
  }
}

// The lines of a roster on screen (`rosterOn`) set against the officers of `rows` ({ id, name }) by the CommanderID each line's hook carries, never by place or by name (scripts/lib/browser-observe.js `pairedBy`), and each line paired with an officer checked to draw that officer's name: [] when each officer has exactly one line, no line is of an identity no officer has, and every line draws its officer's name.
const sameRoster = (lines, rows) => {
  const { pairs, problems } = pairedBy('the roster', lines, rows, (line) => line.id, (row) => row.id)

  return [...problems, ...pairs.filter(([row, line]) => line.name !== row.name).map(([row, line]) => ['the roster', row.id, `draws ${JSON.stringify(line.name)}`, row.name])]
}
// The lines of a roster on screen, each with the CommanderID its hook carries and the name it draws.
const rosterOn = (entries) => entries.filter((entry) => entry.on).map((entry) => ({ id: entry.role, name: entry.text }))
// An officer of the SQL written here, with the identity a line of the roster carries.
const officer = (row) => ({ id: String(row.id), name: row.name })

// The post to pick (the choice of the control whose post a few serving officers hold; its words are the ones the menu draws) and the age bound to type (one that leaves a few officers; never at a rounding tie), with the officers SQL says each leaves.
const picksOf = (truth, postItems) => {
  const counts = new Map()

  truth.serving.forEach((row) => counts.set(row.post, (counts.get(row.post) || 0) + 1))

  const choice = postItems.map((item) => ({ text: item.text, value: item.value, count: counts.get(item.value) || 0 })).filter((item) => item.count >= 2 && item.count <= ROSTER_ROWS).sort((a, b) => b.count - a.count)[0]
  const aged = truth.serving.filter((row) => row.age !== null).sort((a, b) => b.age - a.age)
  const bound = Math.floor(aged[Math.min(9, aged.length - 1)].age) + 0.55
  const left = aged.filter((row) => Math.abs(row.age - bound) > 0.001 && row.age >= bound)

  return {
    post: choice ? { text: choice.text, rows: truth.serving.filter((row) => row.post === choice.value).map(officer) } : null,
    age: { bound, rows: left.map(officer) },
  }
}

const postChoices = (texts) => texts.map((text) => {
  const found = /\[post:(\d+)\]/.exec(text)

  return { text, value: found ? Number(found[1]) : null }
})

// ---------- the page in a browser ----------

// Browser observations use the template's hooks for control state, roster identity and the command structure. Match structure rows to their typed posts by key without reading a vacancy glyph or splitting displayed names.
const readScreen = () => {
  const { visible, hooked } = window.__screen
  // A hook on a Vuetify field lands on its input: the control is the field that holds it.
  const control = (selector) => {
    const element = document.querySelector(selector)
    const box = element ? element.closest('.v-input') : null

    return box ? { visible: visible(box), disabled: element.matches(':disabled') } : { visible: false, disabled: false }
  }
  const button = (selector) => {
    const element = document.querySelector(selector)

    return element ? { visible: visible(element), disabled: element.matches(':disabled') } : { visible: false, disabled: true }
  }
  const panel = document.querySelector('[data-structure]')
  const tree = document.querySelector('[data-structure-tree]')
  const view = window.$app.$route.matched[0]?.instances.default
  const byKey = view?.structureModel?.byKey
  const rows = tree ? [...tree.querySelectorAll('[data-structure-row]')].map((row) => {
    const name = hooked(row, 'data-structure-name')
    const entry = byKey?.get(name[0]?.role?.split('/').at(-1))

    return { on: visible(row), name, holder: hooked(row, 'data-structure-holder'), post: entry ? { state: entry.post.state, ids: entry.post.holders.map((holder) => holder.id) } : null }
  }) : []

  return {
    post: control('[data-roster-post]'),
    rank: control('[data-roster-rank]'),
    ageMin: control('[data-roster-age-min]'),
    ageMax: control('[data-roster-age-max]'),
    roster: hooked(document.body, 'data-roster-name'),
    structurePanel: panel ? visible(panel) : false,
    switch: control('[data-structure-shipping-lines]'),
    csv: button('[data-structure-csv]'),
    markdown: button('[data-structure-markdown]'),
    structure: rows,
    review: {
      panel: document.querySelector('[data-review]') ? visible(document.querySelector('[data-review]')) : false,
      summary: [...document.querySelectorAll('[data-review-summary]')].filter(visible).map((element) => ({ commands: Number(element.getAttribute('data-review-commands')), depth: Number(element.getAttribute('data-review-depth')) })),
      rows: [...document.querySelectorAll('[data-review-findings] tbody tr')].filter(visible).map((row) => {
        const kind = row.querySelector('[data-review-finding]')
        const command = row.querySelector('[data-review-command]')

        return { kind: kind && visible(kind) ? kind.getAttribute('data-review-finding') : null, command: command && visible(command) ? Number(command.getAttribute('data-review-command')) : null }
      }),
    },
  }
}

// The page that `observe` (scripts/lib/browser-observe.js) opens, made ready: what the app's settings hold before it starts (`seed`, the stored view of the page), the shared readers of the screen installed, the race picked on the Empires page, the Commanders page opened and settled, each step named through `step` and bounded by TIMEOUT. `holding` makes the reads of the naval structure wait in `held` until they are let go, and `onHeld`, when set, is called as one is held. The page and console errors are the helper's.
const prepare = async (page, url, seed, step) => {
  const state = { held: [], holding: false, onHeld: null }

  await page.context().addInitScript((stored) => {
    const key = 'aurora-electrons:config'

    if (Object.keys(stored).length && !sessionStorage.getItem('aurora-check-seeded')) {
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || '{}'), ...stored }))
      sessionStorage.setItem('aurora-check-seeded', '1')
    }
  }, seed)
  await page.route('**/__aurora-db/query', async (route) => {
    if (state.holding && state.held.length === 0 && /FCT_NavalAdminCommand/.test(route.request().postData() || '')) {
      const entry = { route, ids: [] }

      state.held.push(entry)

      const label = `/query ${String(route.request().postDataJSON().sql).replace(/\s+/g, ' ')}`.slice(0, 120)
      const ids = await page.evaluate((wanted) => {
        const operation = window.__commandersRead

        operation.held = [...window.__auroraReads.pending].filter(([id, text]) => id > operation.started && text === wanted)

        return operation.held.map(([id]) => id)
      }, label)

      entry.ids = ids

      if (state.onHeld) {
        state.onHeld()
      }
    } else if (route.request().postDataJSON()?.sql === CACHE_DROP) {
      // The write that drops the cache's reads of the table is answered by a read of nothing, so a save opened read-only never refuses it: the cache forgets the table as the write is sent, whatever the answer.
      await route.continue({ postData: JSON.stringify({ ...route.request().postDataJSON(), sql: 'select 1 from FCT_NavalAdminCommand where 1 = 0' }) })
    } else {
      await route.continue()
    }
  })

  step('opening the app')
  await page.goto(url, { timeout: TIMEOUT })
  await installScreen(page)

  const picker = page.locator('.empire-list').first()

  step('picking the game')
  await picker.locator('.empire-list__game').filter({ hasText: NAMES.game }).click({ timeout: TIMEOUT })

  if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) {
    step('picking the race')
    await picker.getByText(NAMES.race, { exact: true }).last().click({ timeout: TIMEOUT })
  }

  step('waiting for the save of the race')
  await page.waitForFunction(({ GameID, RaceID }) => window.$app.$store.getters.GameID === GameID && window.$app.$store.getters.RaceID === RaceID && Boolean(window.$app.$store.getters.racePrefix), IDS, { timeout: TIMEOUT })
  step('waiting for the reads that the picking of the race starts')

  // The page the race opens is not the one under test, and on a save without species it may never report itself as loaded: only its database calls are waited for.
  await settled(page, { limit: TIMEOUT })

  step('opening /commanders')
  await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), '/commanders')
  await page.waitForFunction(pageLoading.arrived, '/commanders', { timeout: TIMEOUT })
  step('waiting for the page to settle')
  await settled(page, { limit: TIMEOUT, loading: pageLoading })

  return { state }
}

// Runs in the page.
const read = (page) => page.evaluate(readScreen)

// Scope validation and the screen read run synchronously in one page evaluation. A renewal before or during the read invalidates both the held screen and the completed one.
const readStructureInPage = (screen, { ids, generation, held }) => {
  const operation = window.__commandersRead
  const valid = () => {
    const store = window.$app.$store

    return operation === window.__commandersRead && operation.reads === window.__auroraReads && operation.view === window.$app.$route.matched[0].instances.default && operation.database === store.state.database && operation.saveGeneration === store.state.freshness.generation && operation.game === store.getters.GameID && operation.race === store.getters.RaceID && operation.view.loadRequests.navalTree === generation && (!ids.length || generation > operation.before) && ids.length === operation.held.length && operation.held.every(([id, label]) => ids.includes(id) && (held ? operation.reads.pending.has(id) && operation.reads.pending.get(id) === label : !operation.reads.pending.has(id)))
  }

  if (!operation || !valid()) {
    return { valid: false }
  }

  const value = screen()

  return valid() ? { valid: true, value } : { valid: false }
}

const readStructure = async (page, scope) => {
  const result = await page.evaluate(`(${readStructureInPage})(${readScreen}, ${JSON.stringify(scope)})`)

  if (!result.valid) {
    throw new HarnessError('the structure screen belongs to another page, save, tracker or read generation, or its exact held calls changed')
  }

  return result.value
}

// The render that follows a change the check made: the change is committed by the event the click or the typing dispatched, and Vue's next tick is the flush of every update and watcher it queued.
const rendered = (page) => page.evaluate(async () => { await window.$app.$nextTick() })

// What `reader` reads with the structure tree scrolled into view, its head just below the app bar: the tree draws only the rows in or near the window, so the window is put at one place before every read of it and the read waits until the rows drawn are those of that place (the first and the last row drawn are the window's edges and the list's margin of 8 rows, as the list measures them), and the page is scrolled back to its top afterwards.
const atTree = async (page, reader) => {
  await page.evaluate(() => {
    const tree = document.querySelector('[data-structure-tree]')

    if (tree) {
      window.scrollTo(0, window.scrollY + tree.getBoundingClientRect().top - 160)
    }
  })
  await page.waitForFunction(() => {
    const list = document.querySelector('[data-structure-tree] .window-virtual-scroll')

    if (!list) {
      return true
    }

    const listed = Number(document.querySelector('[data-structure-tree] [role=treegrid]').getAttribute('aria-rowcount')) - 1
    const { top } = list.getBoundingClientRect()
    const first = Math.max(0, Math.floor(-top / 32) - 8)
    const last = Math.min(listed - 1, Math.ceil((window.innerHeight - top) / 32) + 8)
    const drawn = [...list.querySelectorAll('[data-structure-row]')].map((row) => Number(row.getAttribute('aria-rowindex')) - 2)

    return last < first ? drawn.length === 0 : drawn.length === last - first + 1 && Math.min(...drawn) === first && Math.max(...drawn) === last
  }, null, { timeout: 10000 }).catch(() => {})

  try {
    return await reader()
  } finally {
    await page.evaluate(() => window.scrollTo(0, 0))
  }
}

const downloadOf = async (page, selector) => {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator(selector).click({ timeout: 30000 })])
  const records = strictRecords(fs.readFileSync(await file.path(), 'utf8'))

  return { count: records.length - 1, wide: records.every((record) => record.length === records[0].length), header: records[0], rows: records.slice(1) }
}

// The menu of a select opened, and what its items draw once each is on screen (the wait is bounded and resolves either way: an item that never comes on screen is read as it is).
const openMenu = async (page, selector) => {
  await page.locator(`.v-input:has(${selector}) .v-select__slot`).click({ timeout: 30000 })
  await page.waitForSelector('.menuable__content__active .v-list-item', { timeout: 30000 })
  await page.waitForFunction(() => [...document.querySelectorAll('.menuable__content__active .v-list-item')].every((item) => window.__screen.visible(item)), null, { timeout: 5000 }).catch(() => {})

  return page.evaluate(() => [...document.querySelectorAll('.menuable__content__active .v-list-item')].map((item) => ({ text: window.__screen.visibleText(item), on: window.__screen.visible(item) })))
}

// The words of the choices a select offers, as its menu draws them on screen; the menu is closed again.
const menuOf = async (page, selector) => {
  const items = await openMenu(page, selector)

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.menuable__content__active'), null, { timeout: 30000 })

  return items.filter((item) => item.on).map((item) => item.text)
}

// The choice of a select whose words are `text`, picked by the player from its menu.
const chooseItem = async (page, selector, text) => {
  const at = (await openMenu(page, selector)).findIndex((item) => item.on && item.text === text)

  if (at === -1) {
    throw new Error(`the menu of ${selector} draws no choice "${text}"`)
  }

  await page.locator('.menuable__content__active .v-list-item').nth(at).click({ timeout: 30000 })
  await rendered(page)
}

const clearItem = async (page, selector) => {
  await page.locator(`.v-input:has(${selector}) .v-input__icon--clear button`).click({ timeout: 30000 })
  await rendered(page)
}

// Resolves true once `promise` does, or false when `ms` have passed first.
const within = (promise, ms) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve(false), ms)

  promise.then(() => {
    clearTimeout(timer)
    resolve(true)
  })
})

// The reads of the page done: none of its async-computed reads is updating and no progress bar of it runs (scripts/page-loading.js), waited for after a change that started one of them.
const readsDone = (page) => settled(page, { limit: TIMEOUT, loading: pageLoading })

// The observation keeps control states, selected values, structure rows and downloads; Post menu entries carry the synthetic post IDs.
const observePage = (browser, url, truth) => observe(browser, async ({ page, step }) => {
  const began = Date.now()
  const at = (name) => {
    step(name)

    if (process.env.CHECK_TRACE) {
      console.error(`[${Math.round((Date.now() - began) / 1000)} s] ${name}`)
    }
  }

  const { state } = await prepare(page, url, {}, at)
  const screen = await read(page)

  at('the structure tree is scrolled into view and read')
  screen.structure = (await atTree(page, () => read(page))).structure

  at('the choices of the Post and Rank controls are read from their menus')

  const postTexts = screen.post.visible && !screen.post.disabled ? await menuOf(page, '[data-roster-post]') : []
  const rankTexts = screen.rank.visible && !screen.rank.disabled ? await menuOf(page, '[data-roster-rank]') : []
  const seen = { initial: { ...screen, postItems: postChoices(postTexts), rankItems: rankTexts } }
  const first = seen.initial
  const picks = picksOf(truth, first.postItems)

  if (first.structurePanel && first.csv.visible && !first.csv.disabled) {
    at('the structure is downloaded')
    seen.csvOff = await downloadOf(page, '[data-structure-csv]')
  }

  if (picks.post && first.post.visible && !first.post.disabled) {
    at('a post is chosen')
    await chooseItem(page, '[data-roster-post]', picks.post.text)
    seen.post = (await read(page)).roster
    at('the post is cleared')
    await clearItem(page, '[data-roster-post]')
    seen.postCleared = (await read(page)).roster
  }

  if (first.ageMin.visible && !first.ageMin.disabled) {
    at('an age is typed')
    await page.locator('[data-roster-age-min]').fill(String(picks.age.bound), { timeout: 30000 })
    await rendered(page)
    seen.age = (await read(page)).roster
    await page.locator('[data-roster-age-min]').fill('', { timeout: 30000 })
    await rendered(page)
    seen.ageCleared = (await read(page)).roster
  }

  if (first.rank.visible && first.rankItems.length) {
    at('a rank is chosen')
    await chooseItem(page, '[data-roster-rank]', first.rankItems[0])
    seen.rank = (await read(page)).roster
    at('the rank is cleared')
    await clearItem(page, '[data-roster-rank]')
    seen.rankCleared = (await read(page)).roster
  }

  if (first.switch.visible) {
    // A write through the app's connection drops what the cache kept of the table as it is sent (the request is answered by a read of nothing in `prepare`, so a save opened read-only never refuses it). Vue's flush completes the switch event and starts its dependent getter: an advanced generation must reach the held query; an unchanged one (a fault removed the dependency) is judged after the page's reads complete, without an absence timer.
    at('the shipping lines are turned on while the structure read is held')
    await page.evaluate((sql) => window.$app.$store.state.database.query(sql), CACHE_DROP)
    await settled(page, { limit: TIMEOUT, loading: pageLoading })
    await page.evaluate(() => {
      const view = window.$app.$route.matched[0].instances.default
      const store = window.$app.$store

      window.__commandersRead = { reads: window.__auroraReads, started: window.__auroraReads.started, view, before: view.loadRequests.navalTree, held: [], database: store.state.database, saveGeneration: store.state.freshness.generation, game: store.getters.GameID, race: store.getters.RaceID }
    })
    state.held.length = 0
    state.holding = true

    const held = new Promise((resolve) => { state.onHeld = resolve })

    await page.locator('.v-input--selection-controls__input:has([data-structure-shipping-lines])').click({ timeout: 30000 })
    await rendered(page)

    const operation = await page.evaluate(() => {
      const read = window.__commandersRead

      return { before: read.before, generation: read.view.loadRequests.navalTree }
    })

    if (operation.generation > operation.before && !await within(held, TIMEOUT)) {
      throw new HarnessError('the structure read started but its exact database query was not held')
    }

    const heldIds = state.held.flatMap((entry) => entry.ids)

    if (heldIds.length !== state.held.length || new Set(heldIds).size !== heldIds.length) {
      throw new HarnessError('a held structure query does not identify exactly one new pending database call')
    }

    const { generation } = operation

    at('waiting for the other reads while the exact structure read is held')
    await settled(page, { limit: TIMEOUT, held: heldIds })

    const during = await atTree(page, () => readStructure(page, { ids: heldIds, generation, held: true }))

    seen.reread = { held: state.held.length, structure: during.structure, csv: during.csv, markdown: during.markdown }
    state.holding = false
    state.onHeld = null

    for (const { route } of state.held.splice(0)) {
      await route.continue()
    }

    at('the read is answered')
    await readsDone(page)

    seen.linesOn = await atTree(page, () => readStructure(page, { ids: heldIds, generation, held: false }))

    if (seen.linesOn.csv.visible && !seen.linesOn.csv.disabled) {
      at('the structure with the shipping lines is downloaded')
      seen.csvOn = await downloadOf(page, '[data-structure-csv]')
    }

    at('the shipping lines are turned off')
    await page.locator('.v-input--selection-controls__input:has([data-structure-shipping-lines])').click({ timeout: 30000 })
    await rendered(page)
    await readsDone(page)
    seen.linesOff = await atTree(page, () => read(page))
  }

  // The command of a finding clicked with the tree folded: its row must be drawn, every command above it opened, and focused.
  const target = truth.review.deepestVacant

  if (target !== undefined && first.review.panel) {
    at('the tree is folded and the name of a command in a finding is clicked')
    await page.locator('[data-structure-collapse]').click({ timeout: 30000 })
    await rendered(page)

    const link = page.locator(`[data-review-findings] [data-review-command="${target}"]`).first()

    if (await link.count() && await link.isVisible()) {
      await link.click({ timeout: 30000 })
      await page.waitForFunction((id) => (document.activeElement?.getAttribute('data-structure-row') || '').split('/').at(-1) === `command:${id}`, target, { timeout: 10000 }).catch(() => {})
    }

    seen.reveal = { target, focused: await page.evaluate(() => document.activeElement?.getAttribute('data-structure-row') || null) }
  }

  // The fleet chains sorted by the commands they pass, rising then falling, every row shown: the Commands passed cell of each row in the order drawn.
  if (first.review.panel) {
    at('the fleet chains are shown, every row, and sorted by the commands passed')
    await page.locator('[data-review-view="fleets"]').click({ timeout: 30000 })
    await page.locator('[data-review-fleets] .v-data-footer__select .v-select__slot').click({ timeout: 30000 })
    await page.locator('.v-menu__content.menuable__content__active .v-list-item:has-text("All")').click({ timeout: 30000 })

    const passedCells = () => page.evaluate(() => {
      const table = document.querySelector('[data-review-fleets]')
      const at = [...table.querySelectorAll('thead th')].findIndex((cell) => cell.textContent.includes('Commands passed'))

      return [...table.querySelectorAll('tbody tr')].map((row) => row.children[at]?.textContent.trim() ?? '')
    })
    const header = page.locator('[data-review-fleets] thead th:has-text("Commands passed")')

    await header.click({ timeout: 30000 })
    const rising = await passedCells()

    await header.click({ timeout: 30000 })
    seen.chainSort = { rising, falling: await passedCells() }
  }

  return seen
})

// ---------- the checks of one observation ----------

const markedColumn = (table) => table.header.findIndex((_name, at) => table.rows.some((row) => row[at] === 'yes') && table.rows.every((row) => row[at] === 'yes' || row[at] === ''))

// A check's answer: true, or the evidence of what was seen.
const verdict = (ok, evidence) => (ok ? true : short(evidence))

// The one element of a part that is on screen, or null when none is or several are.
const oneOf = (entries) => {
  const on = entries.filter((entry) => entry.on)

  return on.length === 1 ? on[0] : null
}

// The text of the one element of a part that is on screen, or null.
const oneOn = (entries) => {
  const entry = oneOf(entries)

  return entry ? entry.text : null
}

// The rows of the structure table a player sees (each row on screen itself), in the order of the table: the key its name hook gives (the row's identity), the name and the holder it draws (null for a part it does not draw on screen).
const structureLines = (rows) => rows.filter((row) => row.on).map((row) => {
  const name = oneOf(row.name)

  return { key: name ? name.role : null, name: name ? name.text : null, holder: oneOn(row.holder), post: row.post }
})

// What the structure drawn again (`after`) shows otherwise than the structure drawn first (`before`): its rows set against the first ones by key, each drawing the same name and holder, and then the order of the keys on its own; [] when it is the same structure.
const restoredProblems = (before, after) => {
  const { pairs, problems } = pairedBy('the structure drawn again', after, before, (line) => line.key, (line) => line.key)
  const order = JSON.stringify(after.map((line) => line.key)) === JSON.stringify(before.map((line) => line.key)) ? [] : [['the structure drawn again', 'the rows are in another order']]

  return [...problems, ...pairs.filter(([first, again]) => first.name !== again.name || JSON.stringify(first.post) !== JSON.stringify(again.post)).map(([first, again]) => ['the structure drawn again', first.key, again, first]), ...order]
}

const CHECKS = [
  ['panels', 'the roster and the command structure are on screen', (o) => verdict(o.initial.structurePanel && rosterOn(o.initial.roster).length > 0, [o.initial.structurePanel, rosterOn(o.initial.roster).length])],
  ['post-control', 'the Post control of the roster is visible and can be used', (o) => verdict(o.initial.post.visible && !o.initial.post.disabled, o.initial.post)],
  ['post-choices', 'the Post control offers posts held by serving naval officers', (o, t) => verdict(o.initial.postItems.length >= 2 && o.initial.postItems.every((item) => item.value !== null && t.serving.some((row) => row.post === item.value)), o.initial.postItems)],
  ['post-filter', 'choosing a post by the words its menu draws leaves the officers of that post and clearing the choice brings the roster back', (o, t) => {
    const { post } = picksOf(t, o.initial.postItems)
    const chosen = post && o.post !== undefined ? sameRoster(rosterOn(o.post), post.rows) : null
    const cleared = o.postCleared !== undefined ? sameRoster(rosterOn(o.postCleared), rosterOn(o.initial.roster)) : null

    return verdict(chosen !== null && chosen.length === 0 && cleared !== null && cleared.length === 0, { chosen: post && post.text, after: chosen, cleared })
  }],
  ['age-controls', 'the two age controls are visible and can be used', (o) => verdict(o.initial.ageMin.visible && !o.initial.ageMin.disabled && o.initial.ageMax.visible && !o.initial.ageMax.disabled, [o.initial.ageMin, o.initial.ageMax])],
  ['age-filter', 'an age to bound the roster from below leaves the officers of that age or more, and clearing it brings the roster back', (o, t) => {
    const { age } = picksOf(t, o.initial.postItems)
    const bounded = o.age !== undefined ? sameRoster(rosterOn(o.age), age.rows) : null
    const cleared = o.ageCleared !== undefined ? sameRoster(rosterOn(o.ageCleared), rosterOn(o.initial.roster)) : null

    return verdict(bounded !== null && bounded.length === 0 && cleared !== null && cleared.length === 0, { after: bounded, cleared })
  }],
  ['rank-control', 'the Rank control of the roster is visible, offers ranks and narrows the roster', (o) => verdict(o.initial.rank.visible && !o.initial.rank.disabled && o.initial.rankItems.length > 0 && o.rank !== undefined && rosterOn(o.rank).length > 0 && sameRoster(rosterOn(o.rank), rosterOn(o.initial.roster)).length > 0 && sameRoster(rosterOn(o.rankCleared), rosterOn(o.initial.roster)).length === 0, { control: o.initial.rank, items: o.initial.rankItems.length, rows: o.rank && rosterOn(o.rank).length })],
  ['structure-rows', 'visible structure rows carry their identities and any names of their saved holders', (o, t) => {
    const rows = structureLines(o.initial.structure)
    const drawsHolders = (row) => row.post !== null && row.post.ids.every((id) => t.names.has(id) && row.holder?.includes(t.names.get(id)))

    return verdict(rows.some((row) => row.post?.ids.length > 0) && rows.every((row) => row.name !== null && drawsHolders(row)), rows.slice(0, 3))
  }],
  ['structure-csv', 'the download of the structure holds one record for each entry, every record as wide as its header, and no shipping line while the switch is off', (o) => {
    const table = o.csvOff

    return verdict(Boolean(table) && table.count >= structureLines(o.initial.structure).length && table.wide && markedColumn(table) === -1, table && { count: table.count, wide: table.wide })
  }],
  ['shipping-lines', 'the Shipping lines switch adds the shipping lines to the tree and to the download, marked in a column of their own, and taking it off removes them', (o) => {
    const { csvOff, csvOn } = o

    if (!o.initial.switch.visible || o.initial.switch.disabled || !csvOff || !csvOn || !o.linesOn || !o.linesOff) {
      return short({ switch: o.initial.switch, off: Boolean(csvOff), on: Boolean(csvOn) })
    }

    const column = markedColumn(csvOn)
    const marked = column === -1 ? 0 : csvOn.rows.filter((row) => row[column] === 'yes').length

    const restored = restoredProblems(structureLines(o.initial.structure), structureLines(o.linesOff.structure))

    return verdict(column !== -1 && csvOn.wide && csvOn.count > csvOff.count && marked === csvOn.count - csvOff.count && structureLines(o.linesOn.structure).length > 0 && restored.length === 0, { off: csvOff.count, on: csvOn.count, column, restored })
  }],
  ['structure-reread', 'while the structure is read again for the shipping lines the tree shows no row of the earlier read and both downloads are off, and the rows of the shipping lines come when the read is answered', (o) => {
    const { reread } = o

    return verdict(Boolean(reread) && reread.held > 0 && structureLines(reread.structure).length === 0 && reread.csv.disabled && reread.markdown.disabled && structureLines(o.linesOn.structure).length > 0 && !o.linesOn.csv.disabled, reread && { held: reread.held, rows: structureLines(reread.structure).length, csv: reread.csv, markdown: reread.markdown })
  }],
  ['review-rows', 'the naval command review draws a Vacant command row for each command with no serving admin commander and an Empty command row for each command with nothing under it, and no other', (o, t) => {
    const rows = o.initial.review.rows
    const of = (kind) => rows.filter((row) => row.kind === kind).map((row) => row.command).sort((a, b) => a - b)

    return verdict(o.initial.review.panel && JSON.stringify(of('vacant')) === JSON.stringify(t.review.vacant) && JSON.stringify(of('empty')) === JSON.stringify(t.review.empty), { panel: o.initial.review.panel, vacant: of('vacant'), empty: of('empty'), expected: { vacant: t.review.vacant, empty: t.review.empty } })
  }],
  ['review-summary', 'the summary of the naval command review carries the number of commands and the depth of the tree the save gives', (o, t) => verdict(o.initial.review.summary.length === 1 && o.initial.review.summary[0].commands === t.review.commands && o.initial.review.summary[0].depth === t.review.depth, { summary: o.initial.review.summary, expected: { commands: t.review.commands, depth: t.review.depth } })],
  ['review-reveal', 'the name of a command in a finding, clicked with the tree folded, opens the tree down to that command and focuses its row', (o, t) => verdict(Boolean(o.reveal) && o.reveal.target === t.review.deepestVacant && typeof o.reveal.focused === 'string' && o.reveal.focused.split('/').at(-1) === `command:${t.review.deepestVacant}`, o.reveal)],
  ['review-chain-sort', 'the fleet chains sorted by the commands they pass list the counts in order, rising and then falling, and the chains not evaluated after every count in both directions', (o) => {
    const ordered = (cells, falling) => {
      const counts = cells.map((cell) => (/^(\d+) of \d+$/.exec(cell) || [])[1]).map((value) => (value === undefined ? null : Number(value)))
      const known = counts.filter((value) => value !== null)
      const firstUnknown = counts.indexOf(null)

      return firstUnknown !== -1 && counts.slice(firstUnknown).every((value) => value === null) && new Set(known).size > 1 && known.every((value, at) => at === 0 || (falling ? value <= known[at - 1] : value >= known[at - 1]))
    }

    return verdict(Boolean(o.chainSort) && ordered(o.chainSort.rising, false) && ordered(o.chainSort.falling, true), o.chainSort && { rising: o.chainSort.rising.slice(0, 5), risingEnd: o.chainSort.rising.slice(-3), falling: o.chainSort.falling.slice(0, 5), fallingEnd: o.chainSort.falling.slice(-3) })
  }],
  ['no-errors', 'the page raises no error', (o) => verdict(o.unexpected.length === 0, o.unexpected.slice(0, 3))],
]

// The results of the checks over the record of an observation: { id, name, result, kind }. A check fails by an assertion of its own, its verdict on what the page showed (`kind` is 'assertion'); only such a failure credits a fault. A record with no screen to judge (the work gave no value, or the observation failed in itself, the context not closing included, where a value was kept) has nothing the checks may trust: in the baseline it fails every check, naming where it stopped (`kind` is 'unobserved', which credits nothing), and `strict` (a fault, a variant, a save without species) stops the run with a HarnessError, so that a page that could not be driven is never credited with a fault. An error the page raised that no check named is not such a failure: it is the page's behaviour, judged by the checks. A check that throws is a defect of the harness and stops the run the same way (scripts/lib/fault-credit.js).
const resultsOf = (seen, truth, { ids = null, strict = true, label = 'the observation', list = CHECKS } = {}) => {
  validate(seen, label)

  const chosen = list.filter(([id]) => !ids || ids.includes(id))

  if (unobserved(seen)) {
    if (strict) {
      throw new HarnessError(`${label} did not get through: ${failureLine(seen)}`)
    }

    return chosen.map(([id, name]) => ({ id, name, result: failureLine(seen), kind: 'unobserved' }))
  }

  const o = { ...seen.value, unexpected: seen.unexpected }

  return chosen.map(([id, name, test]) => {
    let result = null

    try {
      result = test(o, truth)
    } catch (error) {
      throw new HarnessError(`the check ${id} threw on ${label}: ${error && error.message ? error.message : error}`)
    }

    return { id, name, result, kind: result === true ? null : 'assertion' }
  })
}

// ---------- the variants of the page ----------

const swap = (from, to) => (text) => {
  if (text.split(from).length !== 2) {
    throw new Error(`The variant must apply exactly once to the page: ${from}`)
  }

  return text.replace(from, () => to)
}

const NAVAL_GATE = " || this.loadErrors[this.structureView === 'naval' ? 'navalTree' : 'groundTree'] !== null"

/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  { name: 'the Post control is not displayed', change: swap('<v-select v-model="postFilter" ', '<v-select v-show="false" v-model="postFilter" '), fails: ['post-control', 'post-filter'] },
  { name: 'the Post control has no choices', change: swap(':items="postItems"', ':items="[]"'), fails: ['post-choices', 'post-filter'] },
  { name: 'the Holder cell reads a property that is not there', file: TREE_FILE, change: swap('{{ cell.names }}</span>', '{{ cell.names.missing.deeper }}</span>'), fails: ['structure-rows', 'no-errors'] },
  { name: 'the Holder column is drawn without its cell', file: TREE_FILE, change: swap('<template v-else-if="header.value === \'Holder\'">', '<template v-else-if="header.value === \'Holders\'">'), fails: ['structure-rows'] },
  { name: 'the command structure panel is not displayed', change: swap('elevation="1" data-structure>', 'elevation="1" data-structure style="display: none">'), fails: ['panels', 'structure-rows', 'structure-csv'] },
  { name: 'the structure is shown from the model of the earlier read', change: swap(NAVAL_GATE, ''), fails: ['structure-reread'] },
  { name: 'the age fields are not displayed', change: swap('<v-text-field :value="ageMin" ', '<v-text-field v-show="false" :value="ageMin" '), fails: ['age-controls', 'age-filter'] },
  { name: 'the Rank control is not displayed', change: swap('<v-select v-model="rankFilter" ', '<v-select v-show="false" v-model="rankFilter" '), fails: ['rank-control'] },
  { name: 'the roster line of one of two officers of one name carries the identity of the other, its name left as it is', change: swap(':data-roster-name="item.CommanderID"', `:data-roster-name="item.CommanderID === ${NAMESAKES[0]} ? ${NAMESAKES[1]} : item.CommanderID"`), fails: ['post-filter', 'age-filter'] },
  { name: 'the structure is read without the shipping lines whatever the switch says', change: swap('RaceID: this.RaceID, shippingLines: this.shippingLines }', 'RaceID: this.RaceID, shippingLines: false }'), fails: ['shipping-lines', 'structure-reread'] },
  { name: 'the Post control draws the words of the next post on each choice, its values left as they are', change: swap(':items="postItems" item-text="text"', ':items="postItems" :item-text="(item) => postItems[(postItems.indexOf(item) + 1) % postItems.length].text"'), fails: ['post-filter'] },
  { name: 'the Post control is drawn at opacity 0', change: swap('<v-select v-model="postFilter" ', '<v-select v-model="postFilter" style="opacity: 0" '), fails: ['post-control', 'post-filter'] },
  { name: 'the name and the holder of each structure row are drawn at opacity 0, the rows left as they are', file: TREE_FILE, change: (text) => swap('data-structure-holder :data-structure-holder-state="cell.state">', 'data-structure-holder :data-structure-holder-state="cell.state" style="opacity: 0">')(swap(':data-structure-name="items[at].key" v-on="on">', ':data-structure-name="items[at].key" v-on="on" style="opacity: 0">')(text)), fails: ['structure-rows'] },
  { name: 'the naval command review panel is not displayed', change: swap('elevation="1" data-review>', 'elevation="1" data-review style="display: none">'), fails: ['review-rows', 'review-summary', 'review-reveal'] },
  { name: 'a review finding opens the tree at the command after it', change: swap('reveal(`command:${commandId}`)', 'reveal(`command:${commandId + 1}`)'), fails: ['review-reveal'] },
  { name: 'the review leaves the vacant commands out of its findings', file: REVIEW_FILE, change: swap('finding.kind === this.kind)', 'finding.kind === this.kind) && finding.kind !== \'vacant\''), fails: ['review-rows', 'review-reveal'] },
  { name: 'a chain not evaluated sorts as no command passed', file: REVIEW_FILE, change: swap(':custom-sort="sortNullLast" ', ''), fails: ['review-chain-sort'] },
]

const BENIGN = [
  { name: 'the Post control bound by an explicit value and event', change: swap('<v-select v-model="postFilter" ', '<v-select :value="postFilter" @input="postFilter = $event" ') },
  { name: 'the CSV button listening by the longhand of the event', change: swap('@click="downloadStructure(\'csv\')"', 'v-on:click="downloadStructure(\'csv\')"') },
  { name: 'the Markdown button listening natively', change: swap('@click="downloadStructure(\'markdown\')"', '@click.native="downloadStructure(\'markdown\')"') },
  { name: 'the Post control registered under an alias of the page', change: (text) => swap('<v-select v-model="postFilter" ', '<post-choice v-model="postFilter" ')(swap('components: { ', "components: { PostChoice: Vue.component('VSelect'), ")(swap("import { mapGetters, mapState } from 'vuex'", "import Vue from 'vue'\nimport { mapGetters, mapState } from 'vuex'")(text))) },
  { name: 'the Post control drawing the words of each choice through a function', change: swap(':items="postItems" item-text="text"', ':items="postItems" :item-text="(item) => item.text"') },
  { name: 'the Post control drawn at opacity 1', change: swap('<v-select v-model="postFilter" ', '<v-select v-model="postFilter" style="opacity: 1" ') },
]

// The age filters must be inactive when the save lacks species; the rank gate is planted in check-hierarchy-export.js.
const LACKING_FAULTS = [
  { name: 'the age bounds are applied to a save without species', change: swap('ageMin: this.ageAvailable ? this.ageMin : null, ageMax: this.ageAvailable ? this.ageMax : null', 'ageMin: this.ageMin, ageMax: this.ageMax'), fails: ['lacking-roster'] },
  { name: 'the age controls stay on for a save without species', change: swap(':disabled="!!focusCommanderId || !ageAvailable" data-roster-age-min', ':disabled="!!focusCommanderId" data-roster-age-min'), fails: ['lacking-controls'] },
]
/* eslint-enable no-template-curly-in-string */

// ---------- the save without species and ranks ----------

// The roster of the lacking save with the bounds stored, against the roster of the same save with nothing stored (`known`, the screen of an earlier read, when the caller has it): one record of `observe` for each page, joined into one whose value holds both screens. A record that did not get through is returned as it is.
const observeLacking = async (browser, url, known) => {
  const read1 = (seed) => observe(browser, async ({ page, step }) => {
    await prepare(page, url, seed, step)

    return read(page)
  })
  const [stored, plain] = await Promise.all([read1(STORED), known ? null : read1({})])

  validate(stored, 'the save without species, bounds stored')

  if (plain) {
    validate(plain, 'the save without species, nothing stored')
  }

  if (unobserved(stored)) {
    return stored
  }

  if (plain && unobserved(plain)) {
    return plain
  }

  return { ...stored, value: { withBounds: stored.value, without: plain ? plain.value : known } }
}

const LACKING_CHECKS = [
  ['lacking-roster', 'a save without species and ranks with an age range and a rank stored still lists its roster as it lists it with nothing stored', (o) => {
    const stored = rosterOn(o.withBounds.roster)
    const plain = rosterOn(o.without.roster)
    const problems = sameRoster(stored, plain)

    return (stored.length > 0 && problems.length === 0) || short({ stored: stored.length, plain: plain.length, problems })
  }],
  ['lacking-controls', 'a save without species has its age controls off and a save without ranks offers no Rank control', (o) => {
    return (o.withBounds.ageMin.disabled && o.withBounds.ageMax.disabled && !o.withBounds.rank.visible) || short({ min: o.withBounds.ageMin, max: o.withBounds.ageMax, rank: o.withBounds.rank })
  }],
]

// Start one page server and browser per worker. A variant for missing columns switches to a separate fixture copy; reset restores the first copy.
let ENV = null
const cleanups = []

const setUp = async () => {
  const { startPageServer } = require('./lib/page-server')
  const copy = await saveCopy('ae-commanders-', PLANTED)

  cleanups.push(async () => fs.rmSync(copy.folder, { recursive: true, force: true }))

  const env = { original: pageText(), tree: fs.readFileSync(path.join(root, TREE_FILE), 'utf8'), truth: await truthOf(copy.file), lackingFile: null, baseline: null, known: null }

  env.server = await startPageServer({ save: copy.file })
  cleanups.push(() => env.server.stop())
  env.chrome = await require('playwright').chromium.launch()
  cleanups.push(() => env.chrome.close())

  const warmed = await env.server.warm(env.chrome, { routes: ['/commanders'] })

  console.log(`INFO  the page server warmed in ${warmed.seconds.toFixed(1)} s, ${warmed.attempts} attempt${warmed.attempts === 1 ? '' : 's'}`)

  return env
}

// A page that did not get through is told whole where it is met, in the output of its variant: the step, the message with Playwright's call log, and what the page showed then. Its checks say it in one line.
const told = (label, seen) => {
  if (seen.error !== null) {
    console.error(describe(label, seen))
  }

  return seen
}

// The page with `change` made to it, or to the component that `file` names (null for the page as it is), read as a player uses it.
const view = async (change, file = PAGE_FILE) => {
  if (change) {
    refusePlanting('a Commanders page fault or rewrite')
  }

  const inComponent = Boolean(change) && file !== PAGE_FILE
  // eslint-disable-next-line no-template-curly-in-string
  const taggedPosts = swap('return this.filterChoices.posts', 'return this.filterChoices.posts.map((item) => ({ ...item, text: `[post:${item.value}]` }))')
  ENV.server.replace(PAGE_FILE, taggedPosts(change && !inComponent ? change(ENV.original) : ENV.original))

  if (inComponent) {
    ENV.server.replace(file, change(file === TREE_FILE ? ENV.tree : fs.readFileSync(path.join(root, file), 'utf8')))
  }

  try {
    return told(change ? 'a variant of the page' : 'the page', await observePage(ENV.chrome, ENV.server.url, ENV.truth))
  } finally {
    ENV.server.replace(PAGE_FILE, null)

    if (inComponent) {
      ENV.server.replace(file, null)
    }
  }
}

// The save without species and ranks, served from now until the reset after the variant: the results of LACKING_CHECKS over the page with `variant` made to it (null for the page as it is). The roster with nothing stored is read once by the head of that save and kept for the variants after it (`known`); a variant in a worker the head has not run in reads it too.
const lackingResults = async (variant) => {
  if (variant) {
    refusePlanting(`the Commanders page without species: ${variant.name}`)
  }

  if (!ENV.lackingFile) {
    const lacking = await saveCopy('ae-commanders-lacking-', [...PLANTED, 'drop table FCT_Species', 'drop table FCT_Ranks'])

    cleanups.push(async () => fs.rmSync(lacking.folder, { recursive: true, force: true }))
    ENV.lackingFile = lacking.file
  }

  await ENV.server.useSave(ENV.lackingFile)
  ENV.server.replace(PAGE_FILE, variant ? variant.change(ENV.original) : null)

  try {
    const seen = told(variant ? `the save without species with "${variant.name}"` : 'the save without species', await observeLacking(ENV.chrome, ENV.server.url, variant ? ENV.known : null))

    if (!variant && !unobserved(seen)) {
      ENV.known = seen.value.without
    }

    return resultsOf(seen, null, { ids: variant ? variant.fails : null, strict: variant !== null, label: variant ? `the save without species with "${variant.name}"` : 'the save without species', list: LACKING_CHECKS })
  } finally {
    ENV.server.replace(PAGE_FILE, null)
  }
}

// ---------- the run ----------

let checks = 0
let failures = 0

const report = (name, result, detail = '') => {
  const ok = result === true

  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? (detail ? `  [${detail}]` : '') : `\n         ${typeof result === 'string' ? result : 'false'}`}`)
}

// A fault's results reported as caught or not, with what each check named for it said under `--detail`.
const reportFault = (fault, results) => {
  report(`fault caught: ${fault.name}`, caughtAll(results, { name: fault.name }) ? true : notCaught(results), `fails ${fault.fails.join(', ')}`)

  if (DETAIL) {
    results.forEach(({ id, result }) => console.log(`         ${id}: ${result === true ? 'holds' : result}`))
  }
}

// Controls of the harness, with no browser but a stand-in of one for the record of `observe`: each paired with the case that is as it should be. They show that the judgement of a record is what the rule above says it is.
const controls = async (truth) => {
  const whole = (value, unexpected = []) => ({ value, error: unexpected.length ? `the page raised ${unexpected.length} unexpected error${unexpected.length === 1 ? '' : 's'}, the first: ${unexpected[0]}` : null, phase: 'finished', errors: [], console: [], failed: [], unexpected })
  const stopped = (call) => {
    try {
      call()
    } catch (error) {
      return error
    }

    return null
  }
  const broken = failedObservation('the page did not open')
  const baselineOfBroken = resultsOf(broken, truth, { strict: false, ids: ['panels'] })
  const throwing = [['boom', 'a check that throws', () => { throw new Error('the check broke') }]]
  const closeFailed = { ...whole({}), error: 'the context did not close: planted' }
  const closeFailedRaising = { ...whole({}, ['console error: planted']), error: 'the context did not close: planted' }
  const unobservedAtBaseline = [closeFailed, closeFailedRaising].map((seen) => resultsOf(seen, truth, { strict: false, ids: ['panels'] }))
  const raised = resultsOf(whole({}, ['console error: the render threw']), truth, { ids: ['no-errors'] })
  const seenWith = async (close, raise = null) => {
    const listeners = []
    const page = { on: (event, listener) => listeners.push([event, listener]), waitForTimeout: async () => {} }

    return observe({ newContext: async () => ({ newPage: async () => page, close }) }, async () => {
      if (raise) {
        listeners.forEach(([event, listener]) => event === 'pageerror' && listener(new Error(raise)))
      }

      return {}
    })
  }
  const real = { closed: await seenWith(async () => {}), failed: await seenWith(async () => { throw new Error('planted') }), raised: await seenWith(async () => {}, 'planted'), failedRaising: await seenWith(async () => { throw new Error('planted') }, 'planted') }

  report('control: an observation that did not get through fails the checks of the baseline, naming where it stopped, and stops the run when a fault, a rewrite or another save is judged', baselineOfBroken.length === 1 && baselineOfBroken[0].result !== true && stopped(() => resultsOf(broken, truth, { ids: ['panels'] })) instanceof HarnessError ? true : short(baselineOfBroken))
  report('control: a check that throws stops the run as a defect of the harness, and one that returns passes', stopped(() => resultsOf(whole({}), truth, { list: throwing })) instanceof HarnessError && resultsOf(whole({}), truth, { list: [['fine', 'a check that holds', () => true]] })[0].result === true ? true : 'a throwing check was judged as a failed check, or a passing one failed')
  report('control: a record that is not whole stops the run as a defect of the harness', stopped(() => resultsOf({ value: {} }, truth)) instanceof HarnessError ? true : 'a record of another shape was judged')
  report('control: an error the page raised that no check named fails no-errors by an assertion, and a page that raised none passes it', raised[0].result !== true && raised[0].kind === 'assertion' && resultsOf(whole({}), truth, { ids: ['no-errors'] })[0].result === true ? true : 'the verdict of no-errors does not follow the errors of the record')
  report('control: a check that fails by its own verdict credits a fault named for it, and neither a check that holds nor a check of a page that was never observed credits one', caughtAll(resultsOf(whole({}), truth, { list: [['fails', 'a check that fails', () => 'what was seen']] })) && !caughtAll(resultsOf(whole({}), truth, { list: [['holds', 'a check that holds', () => true]] })) && !caughtAll(baselineOfBroken) && !caughtAll([]) ? true : 'the credit of a fault does not follow the kind of the result')
  report('control: a context that did not close, where the screen was kept, fails the checks of the baseline as an observation that did not get through, with or without an error the page raised, and credits no fault', unobservedAtBaseline.every((results) => results.length === 1 && results[0].kind === 'unobserved' && results[0].result !== true && !caughtAll(results)) ? true : short(unobservedAtBaseline))
  report('control: a context that did not close, where the screen was kept, stops the run when a fault, a rewrite or another save is judged, with or without an error the page raised, and one that closed does not', stopped(() => resultsOf(closeFailed, truth, { ids: ['no-errors'] })) instanceof HarnessError && stopped(() => resultsOf(closeFailedRaising, truth, { ids: ['no-errors'] })) instanceof HarnessError && stopped(() => resultsOf(whole({}), truth, { ids: ['no-errors'] })) === null ? true : 'a record whose context did not close was judged')
  report('control: the record of the observation tells a context that did not close, and the work that threw, from a page that raised an error no check named, as the helper makes it', unobserved(real.failed) && unobserved(real.failedRaising) && !unobserved(real.closed) && !unobserved(real.raised) && real.raised.unexpected.length === 1 && real.raised.error !== null ? true : short({ closed: real.closed.error, failed: real.failed.error, raised: real.raised.error, failedRaising: real.failedRaising.error }))
}

// The head: the controls of the harness, then the page as it is, read afresh on the worker's server every time the head runs (the control of the warm page server runs it after a fault), and the valid case of two officers of one name.
const checkHead = async () => {
  const { truth } = ENV

  await controls(truth)

  const baseline = await view(null)

  resultsOf(baseline, truth, { strict: false, label: 'the page' }).forEach(({ name, result }) => report(name, result))

  // The valid case of two officers of one name: the copy gives the namesakes one name, and each roster the checks compare draws both, under that name and each by its own identity.
  const namesakes = truth.serving.filter((row) => NAMESAKES.includes(row.id)).map(officer)
  const rosters = unobserved(baseline) ? [] : [baseline.value.initial.roster, baseline.value.post, baseline.value.age]
  const drawsBoth = (entries) => Boolean(entries) && NAMESAKES.every((id) => rosterOn(entries).filter((line) => line.id === String(id) && line.name === namesakes[0].name).length === 1)

  report('control: two serving officers of the save share one name, and the roster as it opens, the roster the chosen post leaves and the roster the age bound leaves each draw both under that name, each by its own identity', namesakes.length === 2 && namesakes[0].name === namesakes[1].name && rosters.length === 3 && rosters.every(drawsBoth) ? true : short({ namesakes, drawn: rosters.map((entries) => entries && rosterOn(entries).filter((line) => NAMESAKES.map(String).includes(line.id))) }))
}

const checkFault = async (fault) => {
  reportFault(fault, resultsOf(await view(fault.change, fault.file), ENV.truth, { ids: fault.fails, label: `the page with the fault "${fault.name}"` }))
}

// A rewrite must pass every check and draw the screen of the page as it is, read by the setup of its worker before the first variant (`baseline`), whichever that is, so that a rewrite reads only its own page.
const checkBenign = async (variant) => {
  if (unobserved(ENV.baseline)) {
    throw new HarnessError(`the page as it is was not observed, so the rewrite has no screen to be set against: ${failureLine(ENV.baseline)}`)
  }

  const seen = await view(variant.change)
  const wrong = resultsOf(seen, ENV.truth, { label: `the page rewritten as "${variant.name}"` }).filter(({ result }) => result !== true).map(({ id }) => id)
  const same = JSON.stringify(seen.value) === JSON.stringify(ENV.baseline.value)

  report(`variant passes: ${variant.name}`, wrong.length === 0 && same ? true : wrong.length ? `fails ${wrong.join(', ')}` : 'the screen it draws is not the page\'s')
}

const checkLackingHead = async () => {
  (await lackingResults(null)).forEach(({ name, result }) => report(name, result))
}

// The deadlines, in seconds: five times the slowest time measured (the head 9 s, a variant 19 s), at least two minutes, and at least a minute past the longest step a variant takes (TIMEOUT, 120 s for a click or a wait of the page), so that a step that does not end fails by its own timeout, named, before the deadline runs out. The head reads the page through every control and both downloads; a variant reads it once more; the setup copies the save and starts and warms the page server, the one cold start of the run (900 s), and reads the page as it is when a rewrite of its queue is set against it (a variant's 180 s).
const DEADLINES = { head: 180, view: 180, setup: 900 + 180 }
// The planted fault the control runs before the head: one the head's reading of the page catches.
const CONTROL_FAULT = 'the Post control has no choices'
const LACKING_HEADING = '\nA save without species and ranks (a copy of the save with FCT_Species and FCT_Ranks dropped)'

const variantsOf = (mutating, lacking) => [
  { key: 'head', name: 'the head: the Commanders page as it is, and the controls of the harness', head: true, heading: 'The Commanders page in a browser (scripts/lib/page-server.js over a copy of a save)', pool: 'suite', deadline: DEADLINES.head, run: checkHead },
  ...(mutating ? FAULTS.map((fault, index) => ({ key: `fault:${index}`, name: `fault caught: ${fault.name}`, heading: '\nplanted faults', pool: 'suite', deadline: DEADLINES.view, run: () => checkFault(fault) })) : []),
  ...(mutating ? BENIGN.map((variant, index) => ({ key: `benign:${index}`, name: `variant passes: ${variant.name}`, heading: '\nvariants that say the same thing', pool: 'suite', deadline: DEADLINES.view, baseline: true, run: () => checkBenign(variant) })) : []),
  ...(lacking ? [{ key: 'lacking', name: 'the head: a save without species and ranks', head: true, heading: LACKING_HEADING, pool: 'suite', deadline: DEADLINES.view, run: checkLackingHead }] : []),
  ...(lacking && mutating ? LACKING_FAULTS.map((fault, index) => ({ key: `lacking-fault:${index}`, name: `fault caught: ${fault.name}`, heading: LACKING_HEADING, pool: 'suite', deadline: DEADLINES.view, run: async () => reportFault(fault, await lackingResults(fault)) })) : []),
]

const main = async () => {
  const mutating = mutationsEnabled()
  const totals = await runSuite({
    script: __filename,
    workers: 4,
    inputs: [SAVE],
    variants: variantsOf(mutating, !process.argv.includes('--no-lacking')),
    counts: () => ({ checks, failures }),
    prepare: async (queue) => {
      ENV = await setUp()

      if (queue.some((variant) => variant.baseline)) {
        ENV.baseline = await view(null)
      }
    },
    afterEach: async () => {
      if (ENV && ENV.server) {
        await ENV.server.reset()
      }
    },
    close: async () => {
      const problems = []

      for (const cleanup of cleanups.splice(0).reverse()) {
        await cleanup().catch((error) => problems.push(String(error && error.message ? error.message : error).split('\n')[0]))
      }

      if (problems.length) {
        throw new Error(`cleanups failed: ${problems.join(' | ')}`)
      }
    },
    control: mutating ? { fault: `fault:${FAULTS.findIndex((fault) => fault.name === CONTROL_FAULT)}`, head: 'head', heading: '\nthe control of the warm page server' } : null,
    setup: DEADLINES.setup,
  })

  console.log(`\n${totals.checks - totals.failures} of ${totals.checks} checks passed`)
  process.exit(totals.harness.length ? 2 : totals.failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
