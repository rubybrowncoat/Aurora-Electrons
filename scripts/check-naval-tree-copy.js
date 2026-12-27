/*
  Checks the command structure tree of the Commanders page (src/renderer/pages/commanders.vue, src/renderer/components/commanders/StructureTree.vue, src/renderer/utilities/naval-tree-copy.js) as a browser draws it: the page is served over a copy of the fixture save, rows are opened, selected and moved through by the pointer and the keyboard, Control+C is pressed and the system clipboard is read back.

  Run: bun scripts/check-naval-tree-copy.js [--no-mutations]

  The expected names, parents and counts come from SQL written here over the planted copy of the save, never from the modules. A row out of view is brought in by scrolling the window to it, as a reader does; a row under folded heads is reached by opening each head above it with its chevron.
  - copies-each-kind: the name of an admin command, of a fleet and of a ship, each selected by a click on a cell other than its name, is what the clipboard then holds, equal to the stored column;
  - copies-by-keyboard: a name reached by keyboard focus alone, with no click, copies after the window scrolls by one row;
  - copies-raw-name: a fleet named with leading and trailing spaces and a doubled space copies exactly as stored, with no trimming, decoration or indent;
  - copies-selected-only: after one row is selected and then another, the clipboard holds the second row's name;
  - unnamed-copies-nothing: a fleet whose stored name is empty leaves the clipboard as it was and shows no invented name;
  - keyboard-moves: from a folded fleet, Right opens it, Down moves the focus to the row drawn just below it, which is a ship of that fleet in the save, Left steps back to the fleet, Left folds it, Left again steps to its admin command, and Control+C then copies that command's stored name;
  - below-counts: a top-level admin command draws in its Below cell the number of commands, fleets and ships below it in the save;
  - search-opens-parents: a search for the name of a ship deep in the tree draws exactly that ship and every entry above it in the save, each of those open;
  - branch-picker-reveals: with every branch folded, picking a command deep in the tree under Branch opens every command above it and puts the keyboard focus on its row;
  - expand-bounded: Expand all lists every naval entry of the save while drawing no more rows than fill the window and its margins, at the top and at the bottom of the tree;
  - copies-ground-formation: in the ground view, a formation under another, selected by a click, copies its stored name;
  - tab-reaches-grid: with a ship selected and the window scrolled away from it (its row not drawn), Tab from the control before the grid puts the focus on that ship's row, brought into the window;
  - chevron-selects: after one fleet is selected, a click on the chevron of another fleet selects that one, so Control+C copies the fleet just clicked;
  - holder-marks: the Holder cell marks a vacant captain's post in the warning colour and names the serving captain of a held post.
  Planted faults are served in place of the module, the component or the page and must each fail the check they name by a value: a copy of the trimmed name, of the row's path and of an invented name for an unnamed row, Control+C read in the naval view only, every row drawn, Down moving two rows, a search field that is not wired, a count of one more ship, a picked branch that is not brought into view, a grid that Tab does not reach, a chevron that opens without selecting its row, and a vacant post that shows no mark.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2. It needs Playwright's Chromium.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const { assert, runChecks, judged, caughtBy } = require('./lib/fault-credit')
const { patched } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { openRoute } = require('./lib/app-page')
const { HarnessError } = require('./lib/browser-observe')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const MODULE = 'src/renderer/utilities/naval-tree-copy.js'
const TREE = 'src/renderer/components/commanders/StructureTree.vue'
const PAGE = 'src/renderer/pages/commanders.vue'
const IDS = { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
const SENTINEL = `sentinel text of the naval tree copy check ${process.pid}`
const ODD_NAME = '  Odd  name — kept  '
const VIEWPORT = { width: 1920, height: 1080 }
// The rows the tree may draw: those that fill the window (one row is 32 px high), the margin of rows the list draws past each edge, and one partly shown at each edge.
const DRAWN_BOUND = Math.ceil(VIEWPORT.height / 32) + 2 * 8 + 2

const run = (raw, sql) => new Promise((resolve, reject) => raw.run(sql, (error) => (error ? reject(error) : resolve())))
const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))

// A copy of the fixture with two fleets of the race renamed (one oddly spaced, one empty), and what the checks need of it read back: the stored names of an admin command, two ordinary fleets and two ships, the naval tree's parents, a formation under another and the entries the naval tree lists.
const plantedSave = async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-naval-copy-'))
  const file = path.join(folder, 'save.db')

  fs.copyFileSync(path.join(root, FIXTURE.file), file)

  const raw = await new Promise((resolve, reject) => {
    const database = new sqlite3.Database(file, (error) => (error ? reject(error) : resolve(database)))
  })

  try {
    const own = (table) => `${table}.GameID = ${IDS.GameID} and ${table}.RaceID = ${IDS.RaceID}`
    const fleets = await all(raw, `select FleetID from FCT_Fleet where ${own('FCT_Fleet')} and ShippingLine = 0 order by FleetID limit 4`)

    if (fleets.length < 4) {
      throw new Error('the fixture lacks four fleets of the race to read and rename')
    }

    const [odd, empty] = [fleets[2].FleetID, fleets[3].FleetID]

    await run(raw, `update FCT_Fleet set FleetName = '${ODD_NAME}' where FleetID = ${odd}`)
    await run(raw, `update FCT_Fleet set FleetName = '' where FleetID = ${empty}`)

    const command = await all(raw, `select NavalAdminCommandID as id, AdminCommandName as name from FCT_NavalAdminCommand where ${own('FCT_NavalAdminCommand')} and AdminCommandName <> '' order by NavalAdminCommandID limit 1`)
    const named = await all(raw, `select FleetID as id, FleetName as name from FCT_Fleet where FleetID in (${fleets[0].FleetID}, ${fleets[1].FleetID}) order by FleetID`)
    const ships = await all(raw, `select ShipID as id, ShipName as name from FCT_Ship where ${own('FCT_Ship')} and FleetID in (select FleetID from FCT_Fleet where ${own('FCT_Fleet')} and ShippingLine = 0) and ShipName <> '' order by ShipID limit 2`)
    const formation = await all(raw, `select FormationID as id, Name as name from FCT_GroundUnitFormation where ${own('FCT_GroundUnitFormation')} and Name <> '' and ParentFormationID in (select f.FormationID from FCT_GroundUnitFormation f where ${own('f')}) order by FormationID limit 1`)
    const navalShip = `${own('s')} and s.ShippingLineID = 0 and s.FleetID in (select FleetID from FCT_Fleet where ${own('FCT_Fleet')} and ShippingLine = 0)`
    const captains = (state) => `(select count(*) from FCT_Commander c where ${own('c')} and c.CommandType = 1 and c.CommandID = s.ShipID${state})`
    const vacant = await all(raw, `select s.ShipID as id from FCT_Ship s where ${navalShip} and ${captains('')} = 0 order by s.ShipID desc limit 1`)
    const held = await all(raw, `select s.ShipID as id, c.Name as name from FCT_Ship s inner join FCT_Commander c on c.CommandType = 1 and c.CommandID = s.ShipID and ${own('c')} where ${navalShip} and ${captains('')} = 1 and c.RetireStatus = 0 and c.Prisoner = 0 and trim(c.Name) <> '' order by s.ShipID desc limit 1`)

    if (vacant.length !== 1 || held.length !== 1) {
      throw new Error('the fixture lacks a naval ship with no captain or one with a single serving captain')
    }

    if (command.length !== 1 || ships.length !== 2 || formation.length !== 1) {
      throw new Error('the fixture lacks an admin command, two ships or a formation under another of the race')
    }

    const commands = await all(raw, `select NavalAdminCommandID as id, AdminCommandName as name, ParentAdminCommandID as parent from FCT_NavalAdminCommand where ${own('FCT_NavalAdminCommand')}`)
    const navalFleets = await all(raw, `select FleetID as id, FleetName as name, ParentCommandID as parent from FCT_Fleet where ${own('FCT_Fleet')} and ShippingLine = 0`)
    const navalShips = await all(raw, `select ShipID as id, ShipName as name, FleetID as parent from FCT_Ship where ${own('FCT_Ship')} and ShippingLineID = 0 and FleetID not in (select FleetID from FCT_Fleet where ${own('FCT_Fleet')} and ShippingLine <> 0)`)
    const people = (await all(raw, `select Name as name from FCT_Commander where ${own('FCT_Commander')}`)).map((row) => String(row.name ?? '').toLowerCase())

    return { folder, file, truth: { command: command[0], fleets: named, ships, odd: { id: odd, name: ODD_NAME }, empty: { id: empty }, formation: formation[0], marks: { vacant: `ship:${vacant[0].id}`, held: `ship:${held[0].id}`, captain: held[0].name.trim() }, naval: navalTree(commands, navalFleets, navalShips, people) } }
  } finally {
    await new Promise((resolve) => raw.close(resolve))
  }
}

// The naval tree of the save: each entry by its key with its name, its parent key (null at the top) and the keys above it, and the entries the checks pick from it.
const navalTree = (commands, fleets, ships, people) => {
  const entries = new Map([
    ...commands.map((row) => [`command:${row.id}`, { key: `command:${row.id}`, kind: 'command', id: row.id, name: row.name, parent: `command:${row.parent}` }]),
    ...fleets.map((row) => [`fleet:${row.id}`, { key: `fleet:${row.id}`, kind: 'fleet', id: row.id, name: row.name, parent: `command:${row.parent}` }]),
    ...ships.map((row) => [`ship:${row.id}`, { key: `ship:${row.id}`, kind: 'ship', id: row.id, name: row.name, parent: `fleet:${row.parent}` }]),
  ])

  entries.forEach((entry) => {
    entry.parent = entries.has(entry.parent) ? entry.parent : null
  })
  entries.forEach((entry) => {
    entry.above = []

    for (let up = entry.parent; up !== null; up = entries.get(up).parent) {
      if (entry.above.includes(up)) {
        throw new Error(`the fixture holds a loop of parents at ${entry.key}`)
      }

      entry.above.unshift(up)
    }
  })

  const list = [...entries.values()]
  const lower = (value) => String(value ?? '').toLowerCase()
  // A name no other entry's name and no commander's name holds: a search for it matches that entry alone.
  const alone = (entry) => entry.name && list.every((other) => other === entry || !lower(other.name).includes(lower(entry.name))) && people.every((name) => !name.includes(lower(entry.name)))
  const deepest = (test) => list.filter(test).sort((a, b) => b.above.length - a.above.length || a.id - b.id)[0]
  const top = list.filter((entry) => entry.kind === 'command' && entry.parent === null).map((entry) => ({ entry, below: list.filter((other) => other.above.includes(entry.key)) })).sort((a, b) => b.below.length - a.below.length)[0]
  const fleet = list.find((entry) => entry.kind === 'fleet' && entry.parent !== null && lower(entries.get(entry.parent).name) && list.some((other) => other.parent === entry.key))
  const chevron = list.find((entry) => entry.kind === 'fleet' && entry.name && entry.name.trim() === entry.name && entry.id !== Math.min(...fleets.map((row) => row.id)) && list.some((other) => other.parent === entry.key))
  const picked = { search: deepest((entry) => entry.kind === 'ship' && alone(entry)), branch: deepest((entry) => entry.kind === 'command' && entry.parent !== null && alone(entry) && !list.some((other) => other.kind === 'command' && other.parent === entry.key)), fleet, chevron }

  if (!picked.search || !picked.branch || !picked.fleet || !picked.chevron || !top) {
    throw new Error('the fixture lacks a ship of a unique name, a command under another, a fleet with ships under a named command or a top-level command')
  }

  return { entries, total: entries.size, picked, top: { key: top.entry.key, counts: Object.fromEntries(['command', 'fleet', 'ship'].map((kind) => [kind, top.below.filter((entry) => entry.kind === kind).length])) } }
}

// The key of the row of `entry` (`fleet:2`): rows are keyed by their path of ids from the top (`command:1/fleet:2`).
const rowKey = (page, entry) => page.evaluate((wanted) => {
  const tree = document.querySelector('[data-structure-tree]')
  const row = tree ? tree.__vue__.items.find((item) => item.key === wanted || item.key.endsWith(`/${wanted}`)) : null

  return row ? row.key : null
}, entry)

const rowOf = (page, key) => page.locator(`[data-structure-row="${key}"]`)

// The keys of the rows the tree draws, each with its place on screen and whether it is open.
const drawnRows = (page) => page.evaluate(() => [...document.querySelectorAll('[data-structure-row]')].map((row) => ({ key: row.getAttribute('data-structure-row'), top: row.getBoundingClientRect().top, expanded: row.getAttribute('aria-expanded'), index: Number(row.getAttribute('aria-rowindex')) })))

// Scrolls the window so that the listed row of `key` is drawn near its middle; false when the tree does not list it.
const scrollTo = async (page, key) => {
  const listed = await page.evaluate((wanted) => {
    const tree = document.querySelector('[data-structure-tree]').__vue__
    const place = tree.shown.indexOf(tree.placeOfKey.get(wanted))

    if (place === -1) {
      return false
    }

    window.scrollBy(0, tree.$refs.list.$el.getBoundingClientRect().top + place * 32 - window.innerHeight / 2)

    return true
  }, key)

  if (listed) {
    await rowOf(page, key).waitFor({ state: 'attached', timeout: 10000 }).catch(() => {})
  }

  return listed
}

// Brings the row of `entry` into view, opening each folded head above it with its chevron.
const reveal = async (page, entry) => {
  const key = await rowKey(page, entry)

  if (key === null) {
    throw new HarnessError(`the tree has no row ${entry}`)
  }

  const steps = key.split('/')

  for (let depth = 1; depth < steps.length; depth++) {
    const head = steps.slice(0, depth).join('/')

    if (!await scrollTo(page, head)) {
      throw new HarnessError(`the head ${head} above ${entry} is not listed`)
    }

    if (await rowOf(page, head).getAttribute('aria-expanded') === 'false') {
      await rowOf(page, head).locator('[data-structure-toggle]').click()
      await page.waitForFunction((wanted) => document.querySelector(`[data-structure-row="${wanted}"]`)?.getAttribute('aria-expanded') === 'true', head, { timeout: 10000 }).catch(() => {})
    }
  }

  if (!await scrollTo(page, key)) {
    throw new HarnessError(`the row ${key} is not listed once the heads above it are open`)
  }

  return key
}

// Presses Control+C and waits until the tree has said what it did, or a few seconds have passed.
const pressCopy = async (page) => {
  const before = await page.evaluate(() => document.querySelector('[data-structure-copy]')?.textContent ?? null)

  await page.keyboard.press('Control+C')
  await page.waitForFunction((earlier) => (document.querySelector('[data-structure-copy]')?.textContent ?? null) !== earlier, before, { timeout: 5000 }).catch(() => {})

  return page.evaluate(() => navigator.clipboard.readText())
}

// Selects a row by a click on its holder cell, then presses Control+C.
const copyByClick = async (page, entry) => {
  const key = await reveal(page, entry)

  await page.evaluate((text) => navigator.clipboard.writeText(text), SENTINEL)
  await rowOf(page, key).locator('[data-structure-holder]').click()

  return pressCopy(page)
}

// The key of the row that holds the keyboard focus, or null.
const focusedRow = (page) => page.evaluate(() => document.activeElement?.closest('[data-structure-row]')?.getAttribute('data-structure-row') ?? null)

const lastStep = (key) => (key === null ? null : key.split('/').at(-1))

const prepared = async (context, server) => {
  const { page } = await openRoute(context, server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, ...IDS, route: '/commanders' })

  await page.locator('[data-structure-tree]').waitFor({ state: 'attached', timeout: 60000 })
  // The naval command review below the tree is read after it; its panel drawn, the page's layout is final and no click lands on a row the panel moves.
  await page.locator('[data-naval-review]').waitFor({ state: 'attached', timeout: 60000 })
  await page.evaluate(() => document.querySelector('[data-structure-tree]').scrollIntoView())
  await page.locator('[data-structure-row]').first().waitFor({ state: 'attached', timeout: 60000 })

  return page
}

const checks = (truth) => [
  {
    id: 'copies-each-kind',
    name: 'Ctrl-C copies the stored name of an admin command, a fleet and a ship',
    run: async ({ page }) => {
      assert.equal(await copyByClick(page, `command:${truth.command.id}`), truth.command.name, 'the admin command')
      assert.equal(await copyByClick(page, `fleet:${truth.fleets[0].id}`), truth.fleets[0].name, 'the fleet')
      assert.equal(await copyByClick(page, `ship:${truth.ships[0].id}`), truth.ships[0].name, 'the ship')
    },
  },
  {
    id: 'copies-by-keyboard',
    name: 'a name focused by the keyboard alone is copied',
    run: async ({ page }) => {
      const key = await reveal(page, `ship:${truth.ships[1].id}`)

      await page.evaluate((text) => navigator.clipboard.writeText(text), SENTINEL)
      await rowOf(page, key).focus()
      const first = await page.evaluate(() => {
        const row = document.querySelector('[data-structure-row]')
        window.scrollBy(0, row.getBoundingClientRect().height)
        return row.getAttribute('aria-rowindex')
      })

      await page.waitForFunction((previous) => document.querySelector('[data-structure-row]')?.getAttribute('aria-rowindex') !== previous, first, { timeout: 10000 })
      assert.equal(await focusedRow(page), key, 'scrolling one row keeps the visible ship focused')
      assert.equal(await pressCopy(page), truth.ships[1].name, 'Ctrl-C copies the focused ship after scrolling')
    },
  },
  {
    id: 'copies-raw-name',
    name: 'the name is copied exactly as stored',
    run: async ({ page }) => {
      assert.equal(await copyByClick(page, `fleet:${truth.odd.id}`), truth.odd.name)
    },
  },
  {
    id: 'copies-selected-only',
    name: 'only the selected row is copied',
    run: async ({ page }) => {
      await copyByClick(page, `fleet:${truth.fleets[0].id}`)
      assert.equal(await copyByClick(page, `fleet:${truth.fleets[1].id}`), truth.fleets[1].name)
    },
  },
  {
    id: 'unnamed-copies-nothing',
    name: 'a row without a stored name copies nothing',
    run: async ({ page }) => {
      assert.equal(await copyByClick(page, `fleet:${truth.empty.id}`), SENTINEL)
    },
  },
  {
    id: 'keyboard-moves',
    name: 'Right opens a fleet, Down moves to the row below it (one of its ships), Left steps back and folds it, Left again steps to its command, whose name Ctrl-C copies',
    run: async ({ page }) => {
      const fleet = truth.naval.picked.fleet
      const command = truth.naval.entries.get(fleet.parent)
      const key = await reveal(page, fleet.key)
      const wait = (test, arg) => page.waitForFunction(test, arg, { timeout: 5000 }).catch(() => {})

      if (await rowOf(page, key).getAttribute('aria-expanded') === 'true') {
        await rowOf(page, key).locator('[data-structure-toggle]').click()
        await wait((wanted) => document.querySelector(`[data-structure-row="${wanted}"]`)?.getAttribute('aria-expanded') === 'false', key)
      }

      await rowOf(page, key).locator('[data-structure-holder]').click()
      await page.keyboard.press('ArrowRight')
      await wait((wanted) => document.querySelector(`[data-structure-row="${wanted}"]`)?.getAttribute('aria-expanded') === 'true', key)
      assert.equal(await rowOf(page, key).getAttribute('aria-expanded'), 'true', 'Right opens the fleet')

      const fleetTop = (await drawnRows(page)).find((row) => row.key === key).top

      await page.keyboard.press('ArrowDown')
      await wait((wanted) => document.activeElement?.getAttribute('data-structure-row') !== wanted, key)

      const below = (await drawnRows(page)).find((row) => Math.abs(row.top - (fleetTop + 32)) < 2)
      const down = await focusedRow(page)
      const ship = truth.naval.entries.get(lastStep(down))

      assert.ok(below && down === below.key, `Down moves to the row drawn below the fleet: ${down} against ${below && below.key}`)
      assert.ok(ship && ship.parent === fleet.key, `the row below the open fleet is one of its ships: ${down}`)

      await page.keyboard.press('ArrowLeft')
      await wait((wanted) => document.activeElement?.getAttribute('data-structure-row') === wanted, key)
      assert.equal(await focusedRow(page), key, 'Left steps from the ship to its fleet')
      await page.keyboard.press('ArrowLeft')
      await wait((wanted) => document.querySelector(`[data-structure-row="${wanted}"]`)?.getAttribute('aria-expanded') === 'false', key)
      assert.equal(await rowOf(page, key).getAttribute('aria-expanded'), 'false', 'Left folds the fleet')
      await page.keyboard.press('ArrowLeft')
      await wait((wanted) => document.activeElement?.getAttribute('data-structure-row') !== wanted, key)
      assert.equal(lastStep(await focusedRow(page)), command.key, 'Left steps from the folded fleet to its command')
      await page.evaluate((text) => navigator.clipboard.writeText(text), SENTINEL)
      assert.equal(await pressCopy(page), command.name, 'Ctrl-C copies the command reached by the keyboard')
    },
  },
  {
    id: 'below-counts',
    name: 'a top-level admin command draws the numbers of commands, fleets and ships below it in the save',
    run: async ({ page }) => {
      const key = await reveal(page, truth.naval.top.key)
      const drawn = await rowOf(page, key).evaluate((row) => Object.fromEntries([...row.querySelectorAll('[data-structure-below]')].map((part) => [part.getAttribute('data-structure-below'), part.textContent])))
      const figure = (text) => (text === undefined ? 0 : Number((/\d[\d']*/.exec(text) || ['NaN'])[0].replace(/'/g, '')))

      assert.deepEqual({ command: figure(drawn.command), fleet: figure(drawn.fleet), ship: figure(drawn.ship) }, truth.naval.top.counts)
    },
  },
  {
    id: 'search-opens-parents',
    name: 'a search for a ship deep in the tree draws exactly that ship and every entry above it, each of those open',
    run: async ({ page }) => {
      const ship = truth.naval.picked.search
      const expected = [...ship.above, ship.key]

      await page.locator('[data-structure-search]').fill(ship.name)
      await page.waitForFunction((count) => document.querySelector('[role=treegrid]')?.getAttribute('aria-rowcount') === String(count + 1), expected.length, { timeout: 10000 }).catch(() => {})
      await page.evaluate(() => document.querySelector('[data-structure-tree]').scrollIntoView())
      await page.waitForFunction((count) => document.querySelectorAll('[data-structure-row]').length === count, expected.length, { timeout: 5000 }).catch(() => {})

      const drawn = await drawnRows(page)

      await page.locator('[data-structure-search]').fill('')
      assert.deepEqual(drawn.map((row) => lastStep(row.key)), expected, 'the rows drawn for the search')
      assert.ok(drawn.slice(0, -1).every((row) => row.expanded === 'true'), 'every entry above the ship is open')
    },
  },
  {
    id: 'branch-picker-reveals',
    name: 'with every branch folded, a command picked under Branch is opened down to and focused',
    run: async ({ page }) => {
      const command = truth.naval.picked.branch

      await page.locator('[data-structure-collapse]').click()
      await page.locator('[data-structure-branch]').click()
      await page.locator('[data-structure-branch]').fill(command.name)
      await page.waitForSelector('.menuable__content__active .v-list-item', { timeout: 10000 })
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await page.waitForFunction((wanted) => document.activeElement?.closest('[data-structure-row]')?.getAttribute('data-structure-row')?.endsWith(wanted), command.key, { timeout: 5000 }).catch(() => {})

      const focused = await focusedRow(page)
      const drawn = await drawnRows(page)
      const above = drawn.filter((row) => command.above.includes(lastStep(row.key)))

      assert.equal(lastStep(focused), command.key, 'the focus is on the picked command')
      assert.ok(above.length === command.above.length && above.every((row) => row.expanded === 'true'), `every command above it is drawn open: ${JSON.stringify(above)}`)
    },
  },
  {
    id: 'expand-bounded',
    name: 'Expand all lists every naval entry of the save and draws no more rows than fill the window, at the top and at the bottom',
    run: async ({ page }) => {
      await page.locator('[data-structure-expand]').click()
      await page.waitForFunction((count) => document.querySelector('[role=treegrid]')?.getAttribute('aria-rowcount') === String(count + 1), truth.naval.total, { timeout: 10000 }).catch(() => {})
      await page.evaluate(() => document.querySelector('[data-structure-tree]').scrollIntoView())
      await page.waitForFunction(() => document.querySelectorAll('[data-structure-row]').length > 0, null, { timeout: 5000 }).catch(() => {})

      const listed = Number(await page.locator('[role=treegrid]').getAttribute('aria-rowcount')) - 1
      const atTop = await drawnRows(page)

      // The bottom of the tree, its last row just above the bottom of the window: panels may follow the tree on the page.
      await page.evaluate(() => window.scrollTo(0, window.scrollY + document.querySelector('[data-structure-tree] [role=treegrid]').getBoundingClientRect().bottom - window.innerHeight + 8))
      await page.waitForFunction((last) => [...document.querySelectorAll('[data-structure-row]')].some((row) => row.getAttribute('aria-rowindex') === String(last)), truth.naval.total + 1, { timeout: 5000 }).catch(() => {})

      const atBottom = await drawnRows(page)

      assert.equal(listed, truth.naval.total, 'the entries listed')
      assert.ok(atTop.length > 0 && atTop.length <= DRAWN_BOUND, `rows drawn at the top: ${atTop.length} of at most ${DRAWN_BOUND}`)
      assert.ok(atBottom.length > 0 && atBottom.length <= DRAWN_BOUND && atBottom.some((row) => row.index === truth.naval.total + 1), `rows drawn at the bottom: ${atBottom.length} of at most ${DRAWN_BOUND}, the last among them`)
    },
  },
  {
    id: 'tab-reaches-grid',
    name: 'with the selected row scrolled out of the window, Tab from the control before the grid focuses that row and brings it into view',
    run: async ({ page }) => {
      const key = await reveal(page, `ship:${truth.ships[0].id}`)

      await rowOf(page, key).locator('[data-structure-holder]').click()
      await page.evaluate(() => window.scrollTo(0, 0))
      await rowOf(page, key).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})

      assert.equal(await rowOf(page, key).count(), 0, 'the selected row is not drawn with the window at the top of the page')

      await page.evaluate(() => document.querySelector('[data-structure-collapse]').focus({ preventScroll: true }))
      await page.keyboard.press('Tab')
      await page.waitForFunction((wanted) => document.activeElement?.getAttribute('data-structure-row') === wanted, key, { timeout: 5000 }).catch(() => {})

      const box = await page.evaluate(() => { const rect = document.activeElement.getBoundingClientRect(); return { top: rect.top, bottom: rect.bottom } })

      assert.equal(await focusedRow(page), key, 'Tab reaches the selected row')
      assert.ok(box.top >= 0 && box.bottom <= VIEWPORT.height, `the focused row is in the window: ${JSON.stringify(box)}`)
    },
  },
  {
    id: 'chevron-selects',
    name: 'a click on the chevron of a fleet selects it, so Ctrl-C copies the fleet just clicked and not the one selected before',
    run: async ({ page }) => {
      const before = await reveal(page, `fleet:${truth.fleets[0].id}`)

      await rowOf(page, before).locator('[data-structure-holder]').click()

      const key = await reveal(page, truth.naval.picked.chevron.key)

      await page.evaluate((text) => navigator.clipboard.writeText(text), SENTINEL)
      await rowOf(page, key).locator('[data-structure-toggle]').click()
      assert.equal(await pressCopy(page), truth.naval.picked.chevron.name)
    },
  },
  {
    id: 'holder-marks',
    name: 'the Holder cell marks a vacant captain post and names the captain of a held post',
    run: async ({ page }) => {
      const cellOf = async (entry) => {
        const key = await reveal(page, entry)

        return rowOf(page, key).locator('[data-structure-holder]').evaluate((cell) => {
          const mark = cell.querySelector('[data-structure-holder-mark]')

          return { state: cell.getAttribute('data-structure-holder-state'), text: cell.textContent.trim(), mark: mark ? mark.textContent.trim() : '', warning: Boolean(mark && /warning/.test(mark.className)) }
        })
      }
      const vacant = await cellOf(truth.marks.vacant)
      const held = await cellOf(truth.marks.held)
      const marked = (cell) => cell.mark !== '' && cell.mark !== '—' && cell.mark !== '-'

      assert.ok(vacant.state === 'vacant' && marked(vacant) && vacant.warning, `the ship without a captain: ${JSON.stringify(vacant)}`)
      assert.deepEqual([held.state, held.text, held.warning], ['held', truth.marks.captain, false])
    },
  },
  {
    id: 'copies-ground-formation',
    name: 'Ctrl-C copies the stored name of a ground formation',
    run: async ({ page }) => {
      await page.locator('[data-structure-view="ground"]').click()
      await page.waitForFunction(() => document.querySelector('[data-structure-tree]')?.__vue__.tree === 'ground', null, { timeout: 60000 })
      await page.evaluate(() => document.querySelector('[data-structure-tree]').scrollIntoView())
      assert.equal(await copyByClick(page, `formation:${truth.formation.id}`), truth.formation.name)
    },
  },
]

const FAULTS = [
  { name: 'trimmed name', file: MODULE, from: 'text: row.Name }', to: 'text: row.Name.trim() }', fails: ['copies-raw-name'] },
  { name: 'path instead of name', file: MODULE, from: 'text: row.Name }', to: 'text: row.Path }', fails: ['copies-each-kind'] },
  { name: 'invented name for an unnamed row', file: MODULE, from: "{ state: 'unnamed', text: null }", to: "{ state: 'ready', text: '—' }", fails: ['unnamed-copies-nothing'] },
  { name: 'Ctrl-C read in the naval view only', file: TREE, from: 'if (!isCopyShortcut(event) ||', to: 'if (this.tree !== \'naval\' || !isCopyShortcut(event) ||', fails: ['copies-ground-formation'] },
  { name: 'every row drawn', file: TREE, from: ':item-height="rowHeight" :bench="8"', to: ':item-height="rowHeight" :bench="100000"', fails: ['expand-bounded'] },
  { name: 'Down moves two rows', file: TREE, from: 'ArrowDown: () => this.moveTo(place + 1)', to: 'ArrowDown: () => this.moveTo(place + 2)', fails: ['keyboard-moves'] },
  { name: 'the search field is not wired', file: TREE, from: '@input="$emit(\'update:search\', $event || \'\')"', to: '@input="() => {}"', fails: ['search-opens-parents'] },
  { name: 'a branch counts one ship more', file: TREE, from: 'text: this.count(sum.kinds[kind], NOUNS[kind])', to: 'text: this.count(sum.kinds[kind] + (kind === \'ship\' ? 1 : 0), NOUNS[kind])', fails: ['below-counts'] },
  { name: 'a picked branch is not brought into view', file: PAGE, from: 'this.$refs.structureTree.reveal(key)', to: 'void key', fails: ['branch-picker-reveals'] },
  { name: 'a grid that Tab does not reach', file: TREE, from: 'role="treegrid" aria-readonly="true" tabindex="0"', to: 'role="treegrid" aria-readonly="true" tabindex="-1"', fails: ['tab-reaches-grid'] },
  { name: 'a chevron that opens without selecting its row', file: TREE, from: '@click.stop="toggle(at); choose(at)"', to: '@click.stop="toggle(at)"', fails: ['chevron-selects'] },
  { name: 'a vacant post shows no mark', file: TREE, from: 'mark: row.Vacancy || \'vacant\', tone: \'warning--text\'', to: 'mark: \'\', tone: \'warning--text\'', fails: ['holder-marks'] },
]

const main = async () => {
  const { startPageServer } = require('./lib/page-server')
  const copy = await plantedSave()
  const server = await startPageServer({ save: copy.file })
  const chrome = await require('playwright').chromium.launch()
  const originals = Object.fromEntries([MODULE, TREE, PAGE].map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')]))
  let total = 0
  let failed = 0

  const observe = async () => {
    const context = await chrome.newContext({ viewport: VIEWPORT, permissions: ['clipboard-read', 'clipboard-write'] })

    try {
      const page = await prepared(context, server)

      return await runChecks(checks(copy.truth), { page })
    } finally {
      await context.close()
    }
  }
  const report = (ok, line) => {
    total += 1
    failed += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${line}`)
  }

  try {
    await server.warm(chrome, { routes: ['/commanders'] })

    const head = await observe()

    head.forEach((result) => report(result.ok, `${result.id}: ${result.name}${result.ok ? '' : ` (${result.detail})`}`))

    if (mutating()) {
      for (const fault of FAULTS) {
        server.replace(fault.file, patched(fault.file, originals[fault.file], fault.from, fault.to))

        const results = await observe()

        report(caughtBy(judged(results, fault.name), fault.fails, fault), `fault caught: ${fault.name}`)
        server.replace(fault.file, null)
        await server.reset()
      }
    }
  } finally {
    await chrome.close()
    await server.stop()
    fs.rmSync(copy.folder, { recursive: true, force: true })
  }

  console.log(`${total - failed} of ${total} checks passed`)
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
