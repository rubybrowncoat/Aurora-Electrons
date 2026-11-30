/*
  Checks the tree of the command structure on the Commanders page (src/renderer/utilities/structure-tree.js): the rows a reader sees for the branches that are open, the counts each head shows of its branch, and the search that shows each match with every entry above it.

  Run: bun scripts/check-structure-tree.js [--no-mutations]

  The rows the tree is given are those the page gives it: the naval command structure and the ground formations of the fixture's race read by their loaders (utilities/naval-hierarchy.js, utilities/ground-formations.js) and listed by utilities/hierarchy-export.js `hierarchyRows`, each with its post's state. What the tree must do with them is worked out from the save through SQL written here, never from the module: the parent of each command, fleet, ship and formation, its name, and the serving commanders of each post.
  - branch-whole: for the tree as first shown, every branch open, every branch folded and every other branch open, no entry shows twice, every shown entry's parent shows before it and is open, the rows between a parent and an entry under it are all of the parent's branch, an open head shows all its children and a folded head none;
  - default-open: the naval tree first shows every admin command and every fleet and no ship, and the ground formations only those at the top;
  - counts-sql: each head's counts of the entries below it by kind and of its posts that are held, vacant, not settled and not read are those of the entries below it in the save, and a row with nothing below it has no counts;
  - search-parents: a search for a ship's name, a holder's name and a short fragment shows exactly the entries whose name or holder holds it and every entry above them, in tree order, with the number of matches, and a match whose branch is open shows its branch too;
  - ancestors: the entries above a ship deep in the tree are its parents in the save, from the top;
  - below-figures: the tree's Below cell (src/renderer/components/commanders/StructureTree.vue) over hand-worked rows draws for each head the number of entries below it of each kind, the vacant posts when every post below is known, at least the vacant posts with the number unknown when some are not settled or not read or are in a state the tree does not know, no vacant figure at all (never a 0) when none is known vacant and some are unknown, and neither when no holder is read;
  - odd-state: a post below a head in a state other than held, several holders, vacant, not settled and not read (a state the rows do not name, or none) is counted unknown, never dropped, and a fleet, which is not a post, is not counted;
  - place-groups: the ground rows grouped by place (`placeRows`, as the page gives them to the tree) hold every formation once, each top-level formation under the colony or the ship the save stores it at, that colony under its system, that ship under its fleet and that fleet under its system (each by SQL written here), every other formation under its parent, and the tree as first shown lists only the groups at the top, folded;
  - place-counts: each group counts the formations below it as the save holds them at that place, its colonies, fleets and ships, and their posts by state;
  - holder-cell: the tree's Holder cell, which holds what the Holder and Vacancy columns held, keeps every state apart over hand-worked rows: a held post draws its holder's name and no mark, several holders their names and a mark, a vacant post a mark in the warning colour and no name, a post not settled, not read or in a state the rows do not name a mark (never empty and never a dash, the last read as not settled), a holder whose name is not stored a mark, and a fleet nothing; the marks of vacant, several holders, not settled, not read and a name not stored are five different marks.
  Planted faults are made in the module and the component and must each fail the check they name by a value: a folded head that hides one row too few, counts that leave out the branches below a child, a search that drops the entries above a match, a vacant post left out of the counts, a parent that is the row before, a post of another state dropped from the counts, a vacant figure of 0 drawn beside unknown posts, an unknown count that leaves out the posts not read, a vacant post that shows no mark, a post not settled that reads as a dash, a formation grouped without the rows below it, a ship grouped under its system with its fleet left out, and the formations' depth left as it was under their group.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const path = require('path')
const sqlite3 = require('sqlite3')
const { loadUtilities } = require('./lib/utilities')
const { loadPage, instantiate, replacing } = require('./lib/page-loader')
const { patched } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { assert, runChecks, judged, caughtBy, subjectModule, through } = require('./lib/fault-credit')
const { HarnessError } = require('./lib/browser-observe')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const SUBJECT_FILE = path.join(root, 'src', 'renderer', 'utilities', 'structure-tree.js')
const IDS = { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
const UTILITIES = ['hierarchy-export', 'naval-hierarchy', 'ground-formations', 'structure-tree']

const requireOf = (specifier) => `createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`

// The packages the utilities import: the commanders module reads dates with dayjs and numerals with romanum.
const STUBS = {
  dayjs: `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs')}`,
  'dayjs/plugin/utc.js': `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs/plugin/utc.js')}`,
  romanum: 'export default { toNumeral: String }',
}

// The post types of an admin command, a ship's captain and a formation's commander (FCT_Commander.CommandType).
const POST_TYPES = { command: 12, ship: 1, formation: 5 }

const databaseOf = (file) => {
  const raw = new sqlite3.Database(path.join(root, file), sqlite3.OPEN_READONLY)
  const all = (sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))

  return { all, close: () => new Promise((resolve) => raw.close(resolve)), query: async (sql) => [await all(sql)] }
}

// The save's own answer for one tree: each entry by its key (`fleet:12`) with its kind, name, parent key (null at the top: no parent, or one that is not an entry of the tree), the state of its post ('none' for a fleet) and the names of its serving holders; and the keys of its children, of the entries below it and of the entries above it (from the top).
const oracleOf = async (database) => {
  const own = `GameID = ${IDS.GameID} and RaceID = ${IDS.RaceID}`
  const commands = await database.all(`select NavalAdminCommandID as id, AdminCommandName as name, ParentAdminCommandID as parent from FCT_NavalAdminCommand where ${own}`)
  const fleets = await database.all(`select FleetID as id, FleetName as name, ParentCommandID as parent, ShippingLine as line from FCT_Fleet where ${own}`)
  const ships = await database.all(`select ShipID as id, ShipName as name, FleetID as parent, ShippingLineID as line from FCT_Ship where ${own}`)
  const formations = await database.all(`select FormationID as id, Name as name, ParentFormationID as parent from FCT_GroundUnitFormation where ${own}`)
  const commanders = await database.all(`select CommanderID as id, Name as name, CommandType as type, CommandID as post, (RetireStatus = 0 and Prisoner = 0) as serving from FCT_Commander where ${own} and CommandType in (12, 1, 5) order by CommanderID`)
  const lineFleets = new Set(fleets.filter((fleet) => fleet.line !== 0).map((fleet) => fleet.id))
  const posts = new Map()

  commanders.filter((row) => row.serving !== 0).forEach((row) => {
    const key = `${row.type}:${row.post}`
    const entry = posts.get(key) || { serving: [], unsettled: 0 }

    if (row.serving === 1) {
      entry.serving.push(row.name ?? '')
    } else {
      entry.unsettled += 1
    }

    posts.set(key, entry)
  })

  const postState = (kind, id) => {
    if (!POST_TYPES[kind]) {
      return { state: 'none', holders: [] }
    }

    const entry = posts.get(`${POST_TYPES[kind]}:${id}`) || { serving: [], unsettled: 0 }

    return { state: entry.serving.length > 1 ? 'shared' : entry.serving.length ? 'held' : entry.unsettled ? 'unknown' : 'vacant', holders: entry.serving }
  }
  const treeOf = (list) => {
    const entries = new Map(list.map((entry) => [entry.key, { ...entry, ...postState(entry.kind, entry.id), children: [] }]))

    entries.forEach((entry) => {
      if (!entries.has(entry.parent)) {
        entry.parent = null
      } else {
        entries.get(entry.parent).children.push(entry.key)
      }
    })

    entries.forEach((entry) => {
      const above = []

      for (let up = entry.parent; up !== null; up = entries.get(up).parent) {
        if (above.includes(up) || up === entry.key) {
          throw new HarnessError(`the save holds a loop of parents at ${entry.key}, which this check does not model`)
        }

        above.unshift(up)
      }

      entry.above = above
    })
    entries.forEach((entry) => {
      entry.below = []
    })
    entries.forEach((entry) => entry.above.forEach((up) => entries.get(up).below.push(entry.key)))

    return entries
  }

  return {
    naval: treeOf([
      ...commands.map((row) => ({ key: `command:${row.id}`, kind: 'command', id: row.id, name: row.name, parent: `command:${row.parent}` })),
      ...fleets.filter((row) => row.line === 0).map((row) => ({ key: `fleet:${row.id}`, kind: 'fleet', id: row.id, name: row.name, parent: `command:${row.parent}` })),
      ...ships.filter((row) => row.line === 0 && !lineFleets.has(row.parent)).map((row) => ({ key: `ship:${row.id}`, kind: 'ship', id: row.id, name: row.name, parent: `fleet:${row.parent}` })),
    ]),
    ground: treeOf(formations.map((row) => ({ key: `formation:${row.id}`, kind: 'formation', id: row.id, name: row.name, parent: `formation:${row.parent}` }))),
  }
}

// The rows the page gives the tree: the rows of `hierarchyRows`, keyed by their path from the top, with their post's state.
const rowsOf = (mods, models) => Object.fromEntries(['naval', 'ground'].map((tree) => {
  const model = models[tree]
  const postOf = (row) => (tree === 'naval' ? model.byKey.get(`${row.Kind}:${row.ID}`) : model.byId.get(row.ID)).post.state

  return [tree, mods['hierarchy-export'].hierarchyRows(model, tree).map((row) => ({ ...row, key: row['Path IDs'], state: postOf(row) }))]
}))

// The place of each formation of the race at the top of its tree as the save stores it, by SQL written here: { [formation key]: ['system:S', 'colony:P'] or ['system:S', 'fleet:F', 'ship:H'] }, the system of a colony being its population's and that of a ship its fleet's (or its mothership's fleet's); the formations stored at neither are under ['place:0'].
const placesOf = async (database) => {
  const own = `f.GameID = ${IDS.GameID} and f.RaceID = ${IDS.RaceID}`
  const rows = await database.all(`select f.FormationID as id, f.PopulationID as pop, p.SystemID as popSystem, f.ShipID as ship, coalesce(sf.FleetID, mf.FleetID) as fleet, coalesce(sf.SystemID, mf.SystemID) as shipSystem from FCT_GroundUnitFormation f left join FCT_Population p on p.PopulationID = f.PopulationID left join FCT_Ship s on s.ShipID = f.ShipID left join FCT_Fleet sf on sf.FleetID = s.FleetID left join FCT_Ship m on m.ShipID = s.MothershipID left join FCT_Fleet mf on mf.FleetID = m.FleetID where ${own}`)

  return new Map(rows.map((row) => [`formation:${row.id}`, row.pop > 0 ? [`system:${row.popSystem > 0 ? row.popSystem : 0}`, `colony:${row.pop}`] : row.ship > 0 ? [`system:${row.shipSystem > 0 ? row.shipSystem : 0}`, ...(row.fleet > 0 ? [`fleet:${row.fleet}`] : []), `ship:${row.ship}`] : ['place:0']]))
}

const entryOf = (row) => `${row.Kind}:${row.ID}`
const sameSet = (a, b) => a.size === b.size && [...a].every((item) => b.has(item))

// The rows of hand-worked heads for the Below cell, each a command over one fleet of ships whose posts are in the states named: what each must draw is worked out here.
const BELOW_CASES = [
  { id: 1, ships: ['vacant', 'unknown', 'held'], draws: { fleet: 1, ship: 3, vacant: 1, unknown: 1 } },
  { id: 2, ships: ['unread', 'unread'], draws: { fleet: 1, ship: 2, unread: true } },
  { id: 3, ships: ['unknown'], draws: { fleet: 1, ship: 1, unknown: 1 } },
  { id: 4, ships: ['vacant', 'vacant', 'held'], draws: { fleet: 1, ship: 3, vacant: 2 } },
  { id: 5, ships: ['unknown', 'unread', 'held'], draws: { fleet: 1, ship: 3, unknown: 2 } },
  { id: 6, ships: ['held', 'held'], draws: { fleet: 1, ship: 2, vacant: 0 } },
  { id: 7, ships: ['vacant', 'stale', null], draws: { fleet: 1, ship: 3, vacant: 1, unknown: 2 } },
]
const BELOW_ROWS = BELOW_CASES.flatMap((item) => [
  { Kind: 'command', ID: item.id, Name: `Command ${item.id}`, Holder: '', Depth: 0, key: `command:${item.id}`, state: 'held' },
  { Kind: 'fleet', ID: item.id * 10, Name: `Fleet ${item.id}`, Holder: '', Depth: 1, key: `command:${item.id}/fleet:${item.id * 10}`, state: 'none' },
  ...item.ships.map((state, at) => ({ Kind: 'ship', ID: item.id * 100 + at, Name: `Ship ${item.id}-${at}`, Holder: '', Depth: 2, key: `command:${item.id}/fleet:${item.id * 10}/ship:${item.id * 100 + at}`, state })),
])

// The figure a part of the Below cell draws (its digits, grouping marks taken out), or null when it draws none.
const figureOf = (text) => {
  const match = /\d[\d']*/.exec(String(text))

  return match ? Number(match[0].replace(/'/g, '')) : null
}

// The checks of a tree module (`subject`, the module behind adapters) and of the tree's component options (`component`) over the rows and the save's answer.
const checksOf = (subject, rows, oracle, component, places = null, models = null) => {
  const indexOf = (tree) => subject.treeIndex(rows[tree])
  const openSets = (tree, index) => {
    const heads = subject.headKeys(index)

    return { first: subject.defaultOpen(index, tree), all: heads, none: [], alternate: heads.filter((_key, at) => at % 2 === 0) }
  }

  // What the shown rows break of the save's tree with the heads `open` open: [] when nothing.
  const wholeProblems = (tree, shown, open) => {
    const entries = oracle[tree]
    const keys = shown.map((at) => entryOf(rows[tree][at]))
    const place = new Map(keys.map((key, at) => [key, at]))
    const openEntries = new Set(rows[tree].filter((row) => open.has(row.key)).map(entryOf))
    const problems = []

    if (place.size !== keys.length) {
      problems.push('an entry shows twice')
    }

    keys.forEach((key, at) => {
      const entry = entries.get(key)

      if (!entry) {
        problems.push(`${key} is not an entry of the save's tree`)
      } else if (entry.parent !== null && (!place.has(entry.parent) || place.get(entry.parent) > at)) {
        problems.push(`${key} shows without its parent ${entry.parent} before it`)
      } else if (entry.parent !== null && !openEntries.has(entry.parent)) {
        problems.push(`${key} shows under the folded ${entry.parent}`)
      } else if (entry.parent !== null && keys.slice(place.get(entry.parent) + 1, at).some((between) => !entries.get(between).above.includes(entry.parent))) {
        problems.push(`a row of another branch shows between ${entry.parent} and ${key}`)
      }
    })
    entries.forEach((entry) => {
      if (entry.parent === null && !place.has(entry.key)) {
        problems.push(`the top-level ${entry.key} does not show`)
      }

      if (place.has(entry.key) && openEntries.has(entry.key) && entry.children.some((child) => !place.has(child))) {
        problems.push(`the open ${entry.key} does not show all its children`)
      }
    })

    return problems
  }

  return [
    {
      id: 'branch-whole',
      name: 'a branch shows whole and in one place, under an open parent, for the tree as first shown and with every, no or every other branch open',
      run: () => {
        const problems = ['naval', 'ground'].flatMap((tree) => {
          const index = indexOf(tree)

          return Object.entries(openSets(tree, index)).flatMap(([label, keys]) => {
            const open = new Set(keys)

            return wholeProblems(tree, subject.visibleRows(index, open), open).slice(0, 3).map((problem) => `${tree}, ${label}: ${problem}`)
          })
        })

        assert.deepEqual(problems, [])
      },
    },
    {
      id: 'default-open',
      name: 'the naval tree first shows every admin command and fleet and no ship, and the ground tree only its top-level formations',
      run: () => {
        const shownOf = (tree) => {
          const index = indexOf(tree)

          return new Set(subject.visibleRows(index, new Set(subject.defaultOpen(index, tree))).map((at) => entryOf(rows[tree][at])))
        }
        const naval = new Set([...oracle.naval.values()].filter((entry) => entry.above.every((up) => up.startsWith('command:'))).map((entry) => entry.key))
        const ground = new Set([...oracle.ground.values()].filter((entry) => entry.parent === null).map((entry) => entry.key))

        assert.ok(sameSet(shownOf('naval'), naval), 'the naval tree as first shown')
        assert.ok(sameSet(shownOf('ground'), ground), 'the ground tree as first shown')
      },
    },
    {
      id: 'place-groups',
      name: 'the ground rows grouped by place hold every formation once, each top-level formation under its colony or ship and that under its fleet and system as the save stores them, and the tree as first shown lists only the groups at the top',
      run: () => {
        const placed = subject.placeRows(rows.ground, (row) => models.ground.byId.get(row.ID).location)
        const index = subject.treeIndex(placed)
        const formations = placed.filter((row) => !row.place)
        const problems = []

        if (formations.length !== rows.ground.length || new Set(formations.map(entryOf)).size !== oracle.ground.size) {
          problems.push(`${formations.length} formation rows for ${oracle.ground.size} formations`)
        }

        placed.forEach((row, at) => {
          if (row.place) {
            return
          }

          const entry = oracle.ground.get(entryOf(row))
          const above = subject.ancestorsOf(index, at).map((up) => placed[up])
          const groups = above.filter((up) => up.place).map(entryOf)
          const parent = above.filter((up) => !up.place).pop()
          const top = entry.above.length ? entry.above[0] : entry.key
          const expected = places.get(top)

          if (JSON.stringify(groups) !== JSON.stringify(expected)) {
            problems.push(`${entry.key} is under ${groups.join(' > ')}, the save places ${top} at ${(expected || []).join(' > ')}`)
          } else if ((parent ? entryOf(parent) : null) !== entry.parent) {
            problems.push(`${entry.key} is under ${parent ? entryOf(parent) : 'no formation'}, its parent is ${entry.parent}`)
          }
        })

        const shown = subject.visibleRows(index, new Set(subject.defaultOpen(index, 'ground'))).map((at) => placed[at])
        const groupsAtTop = new Set(placed.filter((row) => row.Depth === 0).map(entryOf))

        if (!shown.every((row) => row.place && groupsAtTop.has(entryOf(row))) || shown.length !== groupsAtTop.size || shown.length >= oracle.ground.size) {
          problems.push(`the tree as first shown lists ${shown.length} rows, ${shown.filter((row) => !row.place).length} of them formations`)
        }

        assert.deepEqual(problems.slice(0, 3), [])
      },
    },
    {
      id: 'place-counts',
      name: 'each place group counts the formations below it as the save holds them at that place, with its colonies, fleets and ships and their posts by state',
      run: () => {
        const placed = subject.placeRows(rows.ground, (row) => models.ground.byId.get(row.ID).location)
        const index = subject.treeIndex(placed)
        const problems = []

        placed.forEach((row, at) => {
          if (!row.place) {
            return
          }

          const group = entryOf(row)
          const path = subject.ancestorsOf(index, at).map((up) => entryOf(placed[up]))
          const tops = [...places.entries()].filter(([key, steps]) => oracle.ground.get(key).parent === null && JSON.stringify(steps.slice(0, path.length + 1)) === JSON.stringify([...path, group])).map(([key]) => key)
          const inside = tops.flatMap((key) => [key, ...oracle.ground.get(key).below]).map((key) => oracle.ground.get(key))
          const steps = new Set(tops.flatMap((key) => places.get(key).slice(path.length + 1)))
          const kindsOf = (kind) => [...steps].filter((step) => step.startsWith(`${kind}:`)).length
          const counted = (state) => inside.filter((item) => item.state === state).length
          const expected = { formation: inside.length, colony: kindsOf('colony'), fleet: kindsOf('fleet'), ship: kindsOf('ship'), held: counted('held'), shared: counted('shared'), vacant: counted('vacant'), unknown: counted('unknown') }
          const sum = index.below[at]
          const got = sum ? { formation: sum.kinds.formation || 0, colony: sum.kinds.colony || 0, fleet: sum.kinds.fleet || 0, ship: sum.kinds.ship || 0, held: sum.posts.held, shared: sum.posts.shared, vacant: sum.posts.vacant, unknown: sum.posts.unknown } : null

          if (JSON.stringify(got) !== JSON.stringify(expected)) {
            problems.push(`${[...path, group].join(' > ')}: ${JSON.stringify(got)} against ${JSON.stringify(expected)}`)
          }
        })

        assert.deepEqual(problems.slice(0, 3), [])
        assert.ok(placed.some((row) => row.place && row.Kind === 'colony') && placed.some((row) => row.place && row.Kind === 'ship'), 'the fixture groups formations at colonies and aboard ships')
      },
    },
    {
      id: 'counts-sql',
      name: 'each head counts the entries below it by kind and their posts by state as the save holds them',
      run: () => {
        const problems = ['naval', 'ground'].flatMap((tree) => {
          const index = indexOf(tree)

          return rows[tree].flatMap((row, at) => {
            const entry = oracle[tree].get(entryOf(row))
            const below = entry.below.map((key) => oracle[tree].get(key))
            const counted = (test) => below.filter(test).length
            const expected = below.length ? { entries: below.length, kinds: Object.fromEntries(['command', 'fleet', 'ship', 'formation'].map((kind) => [kind, counted((item) => item.kind === kind)])), posts: { held: counted((item) => item.state === 'held'), shared: counted((item) => item.state === 'shared'), vacant: counted((item) => item.state === 'vacant'), unknown: counted((item) => item.state === 'unknown'), unread: 0 } } : null

            return JSON.stringify(index.below[at]) === JSON.stringify(expected) ? [] : [`${tree} ${entryOf(row)}: ${JSON.stringify(index.below[at])} against ${JSON.stringify(expected)}`]
          })
        })

        assert.deepEqual(problems.slice(0, 3), [])
      },
    },
    {
      id: 'search-parents',
      name: 'a search shows each entry whose name or holder holds the text with every entry above it, in tree order, and the branch of an open match',
      run: () => {
        const deepest = (tree, kind) => [...oracle[tree].values()].filter((entry) => entry.kind === kind && entry.name).sort((a, b) => b.above.length - a.above.length || a.id - b.id)[0]
        const ship = deepest('naval', 'ship')
        const holder = [...oracle.ground.values()].filter((entry) => entry.holders.length === 1 && entry.above.length > 0).sort((a, b) => a.id - b.id)[0]

        if (!ship || !holder) {
          throw new HarnessError('the fixture lacks a named ship under a fleet or a formation with one holder under another')
        }

        const queries = [['naval', ship.name], ['ground', holder.holders[0]], ['naval', ship.name.slice(0, 3)]]

        queries.forEach(([tree, query]) => {
          const needle = query.trim().toLowerCase()
          const index = indexOf(tree)
          const result = subject.searchRows(index, query, new Set())
          const matches = [...oracle[tree].values()].filter((entry) => String(entry.name ?? '').toLowerCase().includes(needle) || entry.holders.some((name) => String(name).toLowerCase().includes(needle)))
          const expected = new Set(matches.flatMap((entry) => [entry.key, ...entry.above]))
          const shown = result.shown.map((at) => entryOf(rows[tree][at]))

          assert.equal(result.matches, matches.length, `the matches of "${query}"`)
          assert.ok(sameSet(new Set(shown), expected) && shown.length === expected.size, `the rows of "${query}": ${shown.length} shown against ${expected.size}`)
          assert.ok(result.shown.every((at, place) => place === 0 || at > result.shown[place - 1]), `the rows of "${query}" are in tree order`)
        })

        // A match with no match below it whose branch is open shows its branch as the open heads fold it.
        const index = indexOf('naval')
        const fleetAt = rows.naval.findIndex((row) => row.Kind === 'fleet' && oracle.naval.get(entryOf(row)).children.length > 0 && row.Name && rows.naval.filter((other) => String(other.Name ?? '').toLowerCase().includes(row.Name.toLowerCase())).length === 1)

        if (fleetAt === -1) {
          throw new HarnessError('the fixture lacks a fleet with ships whose name no other entry holds')
        }

        const fleet = oracle.naval.get(entryOf(rows.naval[fleetAt]))
        const opened = subject.searchRows(index, fleet.name, new Set([rows.naval[fleetAt].key])).shown.map((at) => entryOf(rows.naval[at]))

        assert.ok(sameSet(new Set(opened), new Set([...fleet.above, fleet.key, ...fleet.children])), `the open match ${fleet.key} shows its ships`)
      },
    },
    {
      id: 'ancestors',
      name: 'the entries above a ship deep in the tree are its parents in the save, from the top',
      run: () => {
        const ship = [...oracle.naval.values()].filter((entry) => entry.kind === 'ship').sort((a, b) => b.above.length - a.above.length || a.id - b.id)[0]
        const index = indexOf('naval')
        const at = rows.naval.findIndex((row) => entryOf(row) === ship.key)

        assert.deepEqual(subject.ancestorsOf(index, at).map((up) => entryOf(rows.naval[up])), ship.above)
      },
    },
    {
      id: 'below-figures',
      name: 'the Below cell draws the entries of a branch by kind and its vacant posts, at least that many with the unknown count when some are unknown, never a vacant 0 beside unknown posts, and neither when no holder is read',
      run: () => {
        const vm = instantiate(component, { $store: { getters: {}, state: {} }, data: { items: BELOW_ROWS, headers: [], tree: 'naval', open: null, search: '', separator: '\'', label: '' } })

        BELOW_CASES.forEach((item) => {
          const at = BELOW_ROWS.findIndex((row) => row.key === `command:${item.id}`)
          const parts = through('the component belowParts', () => vm.belowParts(at))
          const drawn = Object.fromEntries(parts.map((part) => [part.hook, part.hook === 'unread' ? true : figureOf(part.text)]))

          assert.deepEqual(drawn, item.draws, `command ${item.id}`)
        })
      },
    },
    {
      id: 'odd-state',
      name: 'a post below a head in a state the tree does not know is counted unknown, never dropped, and a fleet is not counted as a post',
      run: () => {
        const index = subject.treeIndex(BELOW_ROWS)
        const at = BELOW_ROWS.findIndex((row) => row.key === 'command:7')

        assert.deepEqual(index.below[at].posts, { held: 0, shared: 0, vacant: 1, unknown: 2, unread: 0 })
      },
    },
    {
      id: 'holder-cell',
      name: 'the Holder cell keeps every state of a post apart: names for held posts, a warning mark for a vacant one, a mark that is never empty or a dash for one not settled, not read or of another state, nothing for a fleet',
      run: () => {
        const states = [['held', 'Ann Holder', 'held'], ['named-not', '', 'held'], ['shared', 'Ann Holder; Bo Holder', 'several holders'], ['vacant', '', 'vacant'], ['unknown', '', 'not settled'], ['unread', '', 'not read'], ['stale', '', undefined], ['none', '', 'not a post']]
        const items = states.map(([state, holder, vacancy], at) => ({ Kind: state === 'none' ? 'fleet' : 'ship', ID: at + 1, Name: `Row ${at}`, Holder: holder, Vacancy: vacancy, Depth: 0, key: `row:${at}`, state: state === 'named-not' ? 'held' : state }))
        const vm = instantiate(component, { $store: { getters: {}, state: {} }, data: { items, headers: [], tree: 'naval', open: null, search: '', separator: '\'', label: '' } })
        const cell = Object.fromEntries(states.map(([label], at) => [label, through('the component holderCell', () => vm.holderCell(at))]))
        const marked = (entry) => typeof entry.mark === 'string' && entry.mark.trim() !== '' && entry.mark.trim() !== '—' && entry.mark.trim() !== '-'

        assert.ok(cell.held.names === 'Ann Holder' && !cell.held.mark, `a held post: ${JSON.stringify(cell.held)}`)
        assert.ok(cell.shared.names === 'Ann Holder; Bo Holder' && marked(cell.shared), `several holders: ${JSON.stringify(cell.shared)}`)
        assert.ok(!cell.vacant.names && marked(cell.vacant) && /warning/.test(cell.vacant.tone), `a vacant post: ${JSON.stringify(cell.vacant)}`)
        assert.ok(['unknown', 'unread', 'stale', 'named-not'].every((label) => marked(cell[label])), `the posts not settled, not read, of another state and with no stored name are marked: ${JSON.stringify([cell.unknown, cell.unread, cell.stale, cell['named-not']])}`)
        assert.equal(cell.stale.mark, cell.unknown.mark, 'a post of another state reads as not settled')
        assert.equal(new Set(['vacant', 'shared', 'unknown', 'unread', 'named-not'].map((label) => cell[label].mark)).size, 5, 'the five marks are different')
        assert.ok(!cell.none.names && !cell.none.mark, `a fleet: ${JSON.stringify(cell.none)}`)
      },
    },
  ]
}

const FAULTS = [
  { name: 'a folded head hides one row too few', from: 'at = isHead(index, at) && !open.has(index.rows[at].key) ? index.end[at] : at + 1', to: 'at = isHead(index, at) && !open.has(index.rows[at].key) ? index.end[at] - 1 : at + 1', fails: ['branch-whole', 'default-open'] },
  { name: 'the counts leave out the branches below a child', from: '      if (mine) {', to: '      if (false) {', fails: ['counts-sql'] },
  { name: 'a search drops the entries above a match', from: '        mark[up] |= 2', to: '        mark[up] |= 0', fails: ['search-parents'] },
  { name: 'a vacant post is left out of the counts', from: 'if (row.state !== \'none\') {', to: 'if (row.state !== \'none\' && row.state !== \'vacant\') {', fails: ['counts-sql'] },
  { name: 'a post of another state is dropped from the counts', from: 'if (row.state !== \'none\') {', to: 'if (row.state !== \'none\' && Object.prototype.hasOwnProperty.call(sum.posts, row.state)) {', fails: ['odd-state'] },
  { name: 'the parent of a row is the row before it', from: 'parent[at] = open.length ? open[open.length - 1] : -1', to: 'parent[at] = at - 1', fails: ['counts-sql', 'ancestors'] },
  { name: 'a formation is grouped without the rows below it', from: '    group.branches.push(rows.slice(at, end))', to: '    group.branches.push(rows.slice(at, at + 1))', fails: ['place-groups'] },
  { name: 'a ship is grouped under its system with its fleet left out', from: 'const fleet = location.fleet ? [{', to: 'const fleet = false ? [{', fails: ['place-groups', 'place-counts'] },
  { name: 'the formations keep their depth under their group', from: 'Depth: row.Depth + depth,', to: 'Depth: row.Depth,', fails: ['place-groups'] },
]

// Faults of the component, made in its script.
const COMPONENT_FAULTS = [
  { name: 'a vacant figure of 0 is drawn beside unknown posts', from: '...(vacant ? [{ hook: \'vacant\'', to: '...(true ? [{ hook: \'vacant\'', fails: ['below-figures'] },
  { name: 'the unknown count leaves out the posts not read', from: 'const unsure = unknown + unread', to: 'const unsure = unknown', fails: ['below-figures'] },
  { name: 'a vacant post shows no mark', from: 'mark: row.Vacancy || \'vacant\', tone: \'warning--text\'', to: 'mark: \'\', tone: \'warning--text\'', fails: ['holder-cell'] },
  { name: 'a post not settled reads as a dash', from: 'mark: (row.state === \'unknown\' && row.Vacancy) || \'not settled\'', to: 'mark: \'—\'', fails: ['holder-cell'] },
]

let checks = 0
let failures = 0

const check = (name, ok, detail = '') => {
  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`)
}

const run = async () => {
  const database = databaseOf(FIXTURE.file)

  try {
    const mods = await loadUtilities(UTILITIES, { stubs: STUBS })
    const component = await loadPage('components/commanders/StructureTree', { stubs: STUBS })
    const models = { naval: await mods['naval-hierarchy'].loadNavalHierarchy(database, IDS), ground: await mods['ground-formations'].loadGroundFormationPosts(database, IDS) }

    if (!models.naval.supported || !models.ground.supported) {
      throw new HarnessError('the fixture lacks what the structure reads')
    }

    const rows = rowsOf(mods, models)
    const oracle = await oracleOf(database)
    const places = await placesOf(database)

    check(`the fixture holds the trees the checks read: ${rows.naval.length} naval entries and ${rows.ground.length} formations, as many as the save`, rows.naval.length === oracle.naval.size && rows.ground.length === oracle.ground.size && rows.naval.length > 100 && rows.ground.length > 100, `${oracle.naval.size} and ${oracle.ground.size} in the save`)

    const baseline = await runChecks(checksOf(subjectModule(mods['structure-tree']), rows, oracle, component, places, models), {})

    judged(baseline, 'the baseline')
    baseline.forEach((result) => check(`${result.id}: ${result.name}`, result.ok, result.ok ? '' : result.detail.split('\n')[0].slice(0, 400)))

    if (mutating()) {
      console.log('\nPlanted faults: each must fail the checks it names')

      const text = fs.readFileSync(SUBJECT_FILE, 'utf8')

      for (const fault of FAULTS) {
        const planted = await loadUtilities(['structure-tree'], { sources: { 'structure-tree': patched('structure-tree.js', text, fault.from, fault.to) } })
        const results = await runChecks(checksOf(subjectModule(planted['structure-tree']), rows, oracle, component, places, models), {})

        check(`fault caught: ${fault.name}`, caughtBy(judged(results, fault.name), fault.fails, fault), `fails ${fault.fails.join(', ')}`)
      }

      for (const fault of COMPONENT_FAULTS) {
        const planted = await loadPage('components/commanders/StructureTree', { stubs: STUBS, mutate: replacing(fault.from, fault.to) })
        const results = await runChecks(checksOf(subjectModule(mods['structure-tree']), rows, oracle, planted, places, models), {})

        check(`fault caught: ${fault.name}`, caughtBy(judged(results, fault.name), fault.fails, fault), `fails ${fault.fails.join(', ')}`)
      }
    }
  } finally {
    await database.close()
  }

  console.log(`\n${checks - failures} of ${checks} checks passed`)
  process.exit(failures ? 1 : 0)
}

run().catch((error) => {
  console.error(error)
  process.exit(2)
})
