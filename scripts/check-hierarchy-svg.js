/*
  Checks the SVG drawing of the command structure (src/renderer/utilities/hierarchy-svg.js, exported by utilities/hierarchy-export.js `hierarchyExport` as 'svg'): which units and links it draws, what each box says, where the boxes stand and what the file may hold.

  Run: bun scripts/check-hierarchy-svg.js [--no-mutations]

  The file is read back by the strict XML reader below, which refuses whatever is not well formed, every element and attribute not on its list, a document type, a processing instruction and an address other than the SVG namespace. The expected units, links, names and post states never come from the module: the constructed trees are worked out by hand or known from the parent list they are made from, and those of the saves are read with SQL written here. Whether a text stays inside its box depends on the fonts of the reader and is not checked here.
*/
const fs = require('fs')
const path = require('path')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')
const { FIXTURE, PLAYED } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const requireOf = (specifier) => `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`
const STUBS = { dayjs: requireOf('dayjs'), 'dayjs/plugin/utc.js': requireOf('dayjs/plugin/utc.js'), romanum: 'export default { toNumeral: String }' }
const EMPIRE = 'Test Empire'
const IDS = { GameID: 1, RaceID: 7 }

// ---------- reading a file back ----------

const ALLOWED = {
  svg: ['xmlns', 'width', 'height', 'viewBox', 'font-family', 'font-size', 'fill'],
  title: [],
  desc: [],
  g: ['fill', 'stroke', 'data-key', 'data-post'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'fill', 'stroke', 'stroke-dasharray'],
  path: ['d', 'data-from', 'data-to'],
  text: ['x', 'y', 'fill', 'font-size', 'font-weight', 'direction', 'text-anchor'],
  tspan: ['x', 'y'],
}
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

// A text of the file with its entities read; a bare markup character, an entity XML does not predefine and a character it forbids are refused.
const literal = (text) => {
  assert.ok(!/[<>]/.test(text) && !/&(?!(?:amp|lt|gt|quot|apos);)/.test(text), `an unescaped character in ${JSON.stringify(text.slice(0, 80))}`)
  assert.ok(!/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(text), `a character XML 1.0 forbids in ${JSON.stringify(text.slice(0, 80))}`)

  return text.replace(/&(\w+);/g, (_match, name) => ENTITIES[name])
}

// The root element as { name, attributes, children, text }.
const parsed = (file) => {
  const declaration = '<?xml version="1.0" encoding="UTF-8"?>\n'

  assert.ok(file.startsWith(declaration), 'the file starts with the XML declaration')

  const document = { name: null, children: [], text: '' }
  const open = [document]
  const markup = /<(\/?)([a-z]+)((?: [\w:-]+="[^"<]*")*)(\/?)>/y
  let at = declaration.length

  while (at < file.length) {
    const next = file.indexOf('<', at)
    const text = file.slice(at, next === -1 ? file.length : next)
    const parent = open[open.length - 1]

    if (text) {
      parent.text += literal(text)
      assert.ok(parent !== document || !text.trim(), 'text outside the root element')
    }

    if (next === -1) {
      break
    }

    markup.lastIndex = next

    const tag = markup.exec(file)

    assert.ok(tag, `markup that is no plain element at ${JSON.stringify(file.slice(next, next + 80))}`)

    const [whole, closing, name, list, single] = tag

    at = next + whole.length

    if (closing) {
      assert.ok(!list && !single && parent.name === name, `</${name}> closes <${parent.name}>`)
      open.pop()
      continue
    }

    assert.ok(Object.hasOwn(ALLOWED, name), `an element <${name}>`)

    const attributes = {}

    for (const [, key, value] of list.matchAll(/ ([\w:-]+)="([^"]*)"/g)) {
      assert.ok(ALLOWED[name].includes(key), `an attribute ${key} on <${name}>`)
      assert.ok(!Object.hasOwn(attributes, key), `${key} twice on <${name}>`)
      attributes[key] = literal(value)
      assert.ok(!/url\(|:\/\//.test(value) || (key === 'xmlns' && value === 'http://www.w3.org/2000/svg'), `an address in ${key} of <${name}>`)
    }

    const element = { name, attributes, children: [], text: '' }

    parent.children.push(element)

    if (!single) {
      open.push(element)
    }
  }

  assert.equal(open.length, 1, 'elements left open')
  assert.equal(document.children.length, 1, 'root elements')
  assert.equal(document.children[0].name, 'svg')
  assert.equal(document.children[0].attributes.xmlns, 'http://www.w3.org/2000/svg')

  return document.children[0]
}

const numbers = (attributes, ...keys) => keys.map((key) => {
  assert.ok(/^\d+(\.\d+)?$/.test(attributes[key]), `${key} is ${JSON.stringify(attributes[key])}`)

  return Number(attributes[key])
})
// The words of a text element, its lines joined as the file gives them.
const wordsOf = (element) => element.text + element.children.map((line) => line.text).join('')

// What a file draws: { title, description, head (the texts above the diagram), units (Map of key to { post, texts, box }), links ('from>to') }, after the checks that hold for every file: each box on the sheet and over no other, and each connector running from the right edge of the box it names to the left edge of the other.
const drawingOf = (file) => {
  const svg = parsed(file)
  const [width, height] = numbers(svg.attributes, 'width', 'height')
  const [title, description, sheet, head, wires, ...groups] = svg.children
  const units = new Map()
  const columns = new Map()

  assert.equal(svg.attributes.viewBox, `0 0 ${width} ${height}`)
  assert.deepEqual([title.name, description.name, sheet.name, head.name, wires.name], ['title', 'desc', 'rect', 'g', 'g'])
  assert.deepEqual(numbers(sheet.attributes, 'width', 'height'), [width, height], 'the background covers the sheet')

  groups.forEach((group) => {
    const { 'data-key': key, 'data-post': post } = group.attributes
    const [outline, ...texts] = group.children
    const [x, y, across, down] = numbers(outline.attributes, 'x', 'y', 'width', 'height')

    assert.ok(key && !units.has(key), `the unit ${key} is drawn twice`)
    assert.equal(outline.name, 'rect')
    assert.ok(texts.every((text) => text.name === 'text'), `${key} holds texts`)
    assert.ok(x + across <= width && y + down <= height, `${key} is off the sheet`)
    units.set(key, { post, texts: texts.map(wordsOf), box: { x, y, right: x + across, bottom: y + down } })

    if (!columns.has(x)) {
      columns.set(x, [])
    }

    columns.get(x).push(units.get(key).box)
  })

  const lefts = [...columns.keys()].sort((a, b) => a - b)

  lefts.forEach((left, index) => {
    const boxes = columns.get(left).sort((a, b) => a.y - b.y)

    assert.ok(boxes.every((box, place) => (!place || box.y > boxes[place - 1].bottom) && (index + 1 === lefts.length || box.right < lefts[index + 1])), `two boxes overlap in or beside the column at ${left}`)
  })

  const links = wires.children.map(({ name, attributes: { 'data-from': from, 'data-to': to, d } }) => {
    assert.equal(name, 'path')
    assert.ok(units.has(from) && units.has(to), `a link between units that are not drawn: ${from}>${to}`)

    const [a, b] = [units.get(from).box, units.get(to).box]
    const route = /^M([\d.]+) ([\d.]+)(?:H([\d.]+)V([\d.]+))?H([\d.]+)$/.exec(d)

    assert.ok(route, `the route of ${from}>${to} is ${d}`)

    const [startX, startY, bend = null, endY = startY, endX] = route.slice(1).map((value) => (value === undefined ? undefined : Number(value)))

    assert.ok(startX === a.right && startY > a.y && startY < a.bottom && endX === b.x && endY > b.y && endY < b.bottom && (bend === null || (bend > a.right && bend < b.x)), `the connector ${from}>${to} does not run between their boxes: ${d}`)

    return `${from}>${to}`
  })

  return { title: title.text, description: description.text, head: head.children.map(wordsOf), units, links }
}

// ---------- the constructed rows ----------

const cmd = (id, name, parent, over = {}) => ({ NavalAdminCommandID: id, AdminCommandName: name, ParentAdminCommandID: parent, ...IDS, ...over })
const formation = (id, name, parent) => ({ FormationID: id, Name: name, ParentFormationID: parent, Abbreviation: '', OriginalTemplateID: 0, ReplacementTemplateID: 0, PopulationID: 0, ShipID: 0, ...IDS })
const holder = (id, name, post, on) => ({ CommanderID: id, Name: name, CommandType: post, CommandID: on })

// Commands 1 to 13. 2, 3 and 11 are under 1, and 4 and 12 under 2; 5 has a parent that is not in the save, 6 one of another race, 10 stores none; 7 and 8 are each the other's parent and 9 its own; 3 and 4 share a name, 11 and 13 have none.
const navalRows = () => ({
  commands: [cmd(1, 'High Command', 0), cmd(2, 'Second & "Third" <b>', 1), cmd(3, 'Same Name', 1), cmd(4, 'Same Name', 2), cmd(5, 'Orphan', 99), cmd(6, 'Foreign', 300), cmd(7, 'Loop Seven', 8), cmd(8, 'Loop Eight', 7), cmd(9, 'Self', 9), cmd(10, 'Unstored', null), cmd(11, null, 1), cmd(12, 'Under\r\nTwo', 2), cmd(13, '', 0)],
  outsideCommands: [{ NavalAdminCommandID: 300, GameID: 1, RaceID: 8 }],
  fleets: [{ FleetID: 20, FleetName: 'A Fleet', ParentCommandID: 1, ShippingLine: 0, ...IDS }],
  ships: [{ ShipID: 40, ShipName: 'A Ship', FleetID: 20, ShippingLineID: 0, ShipSeniorCO: 0, ...IDS }],
  commanders: [holder(100, 'Admiral One', 12, 1), holder(101, 'Shared A', 12, 3), holder(102, 'Shared B', 12, 3), holder(103, null, 12, 5), holder(104, 'Captain', 1, 40)],
})
// Each drawn command in tree order: [id, the command it is drawn under, name, who serves (null where nobody does), post, the figure its reason holds (null where it says none)].
const NAVAL = [[1, 0, 'High Command', 'Admiral One', 'held', null], [2, 1, 'Second & "Third" <b>', null, 'vacant', null], [4, 2, 'Same Name', null, 'vacant', null], [12, 2, 'Under Two', null, 'vacant', null], [3, 1, 'Same Name', 'Shared A, Shared B', 'shared', null], [11, 1, 'command 11', null, 'vacant', null], [13, 0, 'command 13', null, 'vacant', null], [5, 0, 'Orphan', '103', 'held', 99], [6, 0, 'Foreign', null, 'vacant', 300], [7, 0, 'Loop Seven', null, 'vacant', 8], [8, 7, 'Loop Eight', null, 'vacant', null], [9, 0, 'Self', null, 'vacant', 9], [10, 0, 'Unstored', null, 'vacant', '']]

// Formations 1 to 12: 2 and 3 are under 1 and 4 under 2; 6 is under 5, whose parent is not in the save, and 8 under 7, whose parent is another race's; 9 and 10 are each the other's parent, and 13 is under 10; 12 is under 11, which stores no parent. 3, 4, 6, 8, 12 and 13 head nothing, so they are not drawn.
const groundRows = () => ({
  formations: [formation(1, 'Division', 0), formation(2, 'Brigade', 1), formation(3, 'Leaf', 1), formation(4, 'Leaf', 2), formation(5, 'Orphan', 99), formation(6, 'Leaf', 5), formation(7, 'Foreign', 300), formation(8, 'Leaf', 7), formation(9, 'Loop Nine', 10), formation(10, 'Loop Ten', 9), formation(11, null, null), formation(12, 'Leaf', 11), formation(13, 'Leaf', 10)],
  outsideParents: [{ FormationID: 300, GameID: 1, RaceID: 8 }],
  commanders: [holder(200, 'Colonel One', 5, 1), holder(201, 'Shared A', 5, 9), holder(202, 'Shared B', 5, 9), holder(203, 'Admiral', 12, 2)],
})
const GROUND = [[1, 0, 'Division', 'Colonel One', 'held', null], [2, 1, 'Brigade', null, 'vacant', null], [5, 0, 'Orphan', null, 'vacant', 99], [7, 0, 'Foreign', null, 'vacant', 300], [9, 0, 'Loop Nine', 'Shared A, Shared B', 'shared', 10], [10, 9, 'Loop Ten', null, 'vacant', null], [11, 0, 'formation 11', null, 'vacant', '']]

// A drawing against a hand-worked table (`kind` the units' kind).
const matches = (drawing, table, kind) => {
  assert.deepEqual([...drawing.units.keys()], table.map(([id]) => `${kind}:${id}`), 'the units drawn, in tree order')
  assert.deepEqual([...drawing.links].sort(), table.filter(([, under]) => under).map(([id, under]) => `${kind}:${under}>${kind}:${id}`).sort(), 'the links drawn')
  table.forEach(([id, , name, serving, post, figure]) => {
    const unit = drawing.units.get(`${kind}:${id}`)

    assert.deepEqual([unit.post, unit.texts[0]], [post, name], `the box of ${kind} ${id}`)
    assert.ok(serving === null || unit.texts[1] === serving, `the holders of ${kind} ${id}`)
    assert.equal(unit.texts.length, figure === null ? 2 : 3, `the lines of ${kind} ${id}`)
    assert.ok(!figure || unit.texts[2].split(/\D+/).includes(String(figure)), `the reason of ${kind} ${id} names ${figure}`)
  })
}

// A naval tree from a list of parents: command n is under parents[n - 1], a command of a lower number (0 for none).
const treeOf = (parents) => ({ commands: parents.map((parent, index) => cmd(index + 1, `Unit ${index + 1}`, parent)), commanders: [] })
const flat = (count) => Array.from({ length: count }, (_item, index) => (index ? 1 : 0))
const chain = (count) => Array.from({ length: count }, (_item, index) => index)
const spread = (count) => Array.from({ length: count }, (_item, index) => Math.floor((index + 2) / 4))

const main = async () => {
  const { 'naval-hierarchy': { buildNavalHierarchy, loadNavalHierarchy }, 'ground-formations': { buildGroundFormations, loadGroundFormationPosts }, 'hierarchy-export': { DIAGRAM_LIMIT, hierarchyExport } } = await loadUtilities(['naval-hierarchy', 'ground-formations', 'hierarchy-export'], { stubs: STUBS })
  const naval = (rows) => buildNavalHierarchy(rows, IDS)
  const ground = (rows) => buildGroundFormations(rows, IDS)
  const drawn = (model, tree, branch = null) => {
    const file = hierarchyExport(model, tree, 'svg', EMPIRE, branch)

    assert.ok(file, 'there is a file')
    assert.equal(file.type, 'image/svg+xml')

    return { ...drawingOf(file.text), fileName: file.fileName }
  }
  const named = (name, serving = null) => [...drawn(naval({ commands: [cmd(1, name, 0)], commanders: serving === null ? [] : [holder(1, serving, 12, 1)] }), 'naval').units.values()][0].texts
  let passed = 0
  let total = 0
  const check = async (name, run) => {
    total++

    try {
      await run()
      passed++
      console.log(`PASS  ${name}`)
    } catch (error) {
      console.log(`FAIL  ${name}: ${error.message}`)
    }
  }

  await check('the naval drawing holds each command once, in tree order, linked as reported, with its name, its holders, its post and why it is at the top', () => matches(drawn(naval(navalRows()), 'naval'), NAVAL, 'command'))
  await check('the ground drawing holds the formations that head others the same way', () => matches(drawn(ground(groundRows()), 'ground'), GROUND, 'formation'))
  await check('a branch is drawn from its head down, the head at the top whatever is above it, and named as the Markdown is', () => {
    const drawing = drawn(naval(navalRows()), 'naval', 'command:2')
    const markdown = hierarchyExport(naval(navalRows()), 'naval', 'markdown', EMPIRE, 'command:4')

    matches(drawing, NAVAL.filter(([id]) => [2, 4, 12].includes(id)).map(([id, under, ...rest]) => [id, id === 2 ? 0 : under, ...rest]), 'command')
    assert.equal(drawing.fileName, 'test-empire-naval-structure-command-2.svg')
    assert.ok(drawing.title.includes(EMPIRE) && drawing.title.includes('Second & "Third" <b>') && drawing.head.some((text) => text.includes('High Command')), 'the head names the empire, the branch and what is above it')
    assert.equal(markdown.text.split('\n')[0], `# ${drawn(naval(navalRows()), 'naval', 'command:4').title}`)
    matches(drawn(naval(navalRows()), 'naval', 'command:5'), NAVAL.filter(([id]) => id === 5), 'command')
    matches(drawn(ground(groundRows()), 'ground', 'formation:9'), GROUND.filter(([id]) => id > 7 && id < 11), 'formation')
  })
  await check('a post is not vacant when the commanders were not read', () => {
    const drawing = drawn(naval({ ...navalRows(), commanders: undefined }), 'naval')
    const words = new Set([...drawing.units.values()].map((unit) => unit.texts[1]))

    assert.ok([...drawing.units.values()].every((unit) => unit.post === 'unread'))
    assert.ok(words.size === 1 && !words.has(drawn(naval(navalRows()), 'naval').units.get('command:2').texts[1]), 'one wording, and not that of a vacant post')
  })
  await check('there is no file for a branch the model lacks or a structure with no unit, and the files are named for the empire, or the game and the race', () => {
    const lone = ground({ formations: [formation(1, 'Alone', 0)], commanders: [] })

    assert.equal(hierarchyExport(naval(navalRows()), 'naval', 'svg', EMPIRE, 'command:999'), null)
    assert.equal(hierarchyExport(naval(navalRows()), 'naval', 'svg', EMPIRE, 'fleet:999'), null)
    assert.equal(hierarchyExport(lone, 'ground', 'svg', EMPIRE), null)
    assert.equal(hierarchyExport(naval({}), 'naval', 'svg', EMPIRE), null)
    assert.equal(hierarchyExport(ground(groundRows()), 'ground', 'svg', EMPIRE).fileName, 'test-empire-ground-structure.svg')
    assert.equal(hierarchyExport(naval(navalRows()), 'naval', 'svg', '').fileName, 'naval-structure-g1-r7.svg')
  })
  await check('markup, scripts of every kind and characters XML forbids are drawn as text, and a forbidden character is replaced', () => {
    const kept = ['& < > " \' %% ]]>', '<script>alert(1)</script>', '&amp; &#0; <!DOCTYPE x>', '🚀 👨‍👩‍👧‍👦 🇯🇵', '連合艦隊 제1함대', 'قيادة الأسطول קידוד', 'e\u0301\u0302 Ærø']

    kept.forEach((name) => assert.deepEqual(named(name, name), [name, name]))
    assert.equal(named('a\u0000b\u0008c\u001Fd\uFFFEe\uFFFFf')[0], 'a\uFFFDb\uFFFDc\uFFFDd\uFFFDe\uFFFDf')
    assert.equal(named('x\uD800y\uDC00z')[0], 'x\uFFFDy\uFFFDz')
    assert.equal(named(' a \t b\r\n\n c ')[0], 'a b c')
    kept.forEach((name) => assert.ok(drawingOf(hierarchyExport(naval(navalRows()), 'naval', 'svg', name).text).title.includes(name), `the title holds ${name}`))
  })
  await check('a long name is broken over lines and loses nothing, and no line cuts a grapheme', () => {
    const family = '👨‍👩‍👧‍👦'
    const texts = [`${'The Most Serene and Everlasting Imperial Commonwealth '.repeat(8)}Empire`, 'W'.repeat(400), '艦'.repeat(200), family.repeat(60), `Short ${'x'.repeat(200)} end`]

    texts.forEach((name) => {
      const svg = parsed(hierarchyExport(naval({ commands: [cmd(1, name, 0)], commanders: [holder(1, name, 12, 1)] }), 'naval', 'svg', EMPIRE).text)

      svg.children.at(-1).children.slice(1).forEach((text) => {
        assert.equal(wordsOf(text), name)
        assert.ok(text.children.length > 1 && text.children.every((line) => line.text.length < name.length / 2), `lines of ${JSON.stringify(name.slice(0, 20))}`)
        assert.ok(!name.includes(family) || text.children.every((line) => line.text.split(family).join('') === ''), 'a family is drawn whole')
      })
    })
  })

  const shapes = [['one command over the rest', flat], ['a tree of three below each', spread]]
  const sizes = [70, DIAGRAM_LIMIT, DIAGRAM_LIMIT + 1, 500, 20000]

  for (const [words, shape] of shapes) {
    await check(`${words}: every unit and link of ${sizes.join(', ')} units is drawn`, () => sizes.forEach((count) => {
      const parents = shape(count)
      const drawing = drawn(naval(treeOf(parents)), 'naval')

      assert.equal(drawing.units.size, count)
      assert.ok(parents.every((_parent, index) => drawing.units.get(`command:${index + 1}`)?.texts[0] === `Unit ${index + 1}`), `each of ${count} units has its name`)
      assert.deepEqual([...drawing.links].sort(), parents.flatMap((parent, index) => (parent ? [`command:${parent}>command:${index + 1}`] : [])).sort())
    }))
  }

  await check('a chain 20,000 commands deep and 500 roots are drawn whole', () => {
    const deep = drawn(naval(treeOf(chain(20000))), 'naval')
    const roots = drawn(naval(treeOf(Array(500).fill(0))), 'naval')

    assert.equal(deep.units.size, 20000)
    assert.ok(deep.links.length === 19999 && deep.links.every((link, index) => link === `command:${index + 1}>command:${index + 2}`), 'each link of the chain, in order')
    assert.equal(roots.units.size, 500)
    assert.equal(roots.links.length, 0)
  })
  await check('a text that begins right to left keeps the order of its letters and has that direction on all its lines, and no other text has', () => {
    const names = [['קידוד הצי הראשון של האימפריה המאוחדת והמושבות (7)', true], ['قيادة الأسطول الأول للإمبراطورية المتحدة (القطاع 7)', true], ['7. הצי (3)', true], ['Fleet הצי', false], ['第一艦隊 (7)', false]]

    names.forEach(([name, rightToLeft], index) => {
      const svg = parsed(hierarchyExport(naval({ commands: [cmd(1, name, 0)], commanders: [holder(1, name, 12, 1)] }), 'naval', 'svg', EMPIRE).text)

      // The first two are long enough for several lines, where a line's last space moves to the next.
      assert.ok(index > 1 || svg.children.at(-1).children[1].children.length > 1, `${name} wraps`)
      svg.children.at(-1).children.slice(1).forEach((text) => {
        assert.equal(wordsOf(text), name)
        assert.deepEqual([text.attributes.direction, text.attributes['text-anchor']], rightToLeft ? ['rtl', 'end'] : [undefined, undefined], name)
      })
    })
  })

  // The saves, each race's units, links and posts read with SQL written here.
  for (const [file, GameID, RaceID] of [[FIXTURE.file, FIXTURE.gameId, FIXTURE.raceId], [PLAYED.file, PLAYED.gameId, PLAYED.raceId], ['saves/AuroraDB-330-thexruler-terraforming.db', 161, 910]]) {
    const name = `${path.basename(file)} game ${GameID} race ${RaceID}`

    if (!fs.existsSync(path.join(root, file))) {
      console.log(`SKIP  ${name}: the save is not in saves/`)
      continue
    }

    const { Database } = require('bun:sqlite')
    const save = new Database(path.join(root, file), { readonly: true })
    const database = { query: (sql) => Promise.resolve([save.query(sql).all()]) }
    const own = `GameID = ${GameID} and RaceID = ${RaceID}`
    const holders = (post) => new Map(save.query(`select CommandID as id, count(*) as held, group_concat(Name, ', ') as names from (select * from FCT_Commander where ${own} and CommandType = ${post} and RetireStatus = 0 and Prisoner = 0 order by CommanderID) group by CommandID`).all().map((row) => [row.id, row]))
    const against = (drawing, kind, rows, serving) => {
      const ids = new Set(rows.map((row) => row.id))

      assert.deepEqual([...drawing.units.keys()].sort(), rows.map((row) => `${kind}:${row.id}`).sort(), 'units')
      assert.deepEqual([...drawing.links].sort(), rows.filter((row) => ids.has(row.parent)).map((row) => `${kind}:${row.parent}>${kind}:${row.id}`).sort(), 'links')
      rows.forEach((row) => {
        const unit = drawing.units.get(`${kind}:${row.id}`)
        const post = serving.get(row.id)

        assert.equal(unit.texts[0], row.name, `the name of ${kind} ${row.id}`)
        assert.equal(unit.post, !post ? 'vacant' : post.held > 1 ? 'shared' : 'held', `the post of ${kind} ${row.id}`)
        assert.ok(!post || unit.texts[1] === post.names, `the holders of ${kind} ${row.id}`)
      })
    }

    await check(`${name}: the naval drawing holds the commands the save lists`, async () => against(drawn(await loadNavalHierarchy(database, { GameID, RaceID }), 'naval'), 'command', save.query(`select NavalAdminCommandID as id, ParentAdminCommandID as parent, trim(AdminCommandName) as name from FCT_NavalAdminCommand where ${own}`).all(), holders(12)))

    const heads = save.query(`select FormationID as id, ParentFormationID as parent, trim(Name) as name from FCT_GroundUnitFormation where ${own} and FormationID in (select ParentFormationID from FCT_GroundUnitFormation where ${own})`).all()

    if (heads.length) {
      await check(`${name}: the ground drawing holds the ${heads.length} formations that head others`, async () => against(drawn(await loadGroundFormationPosts(database, { GameID, RaceID }), 'ground'), 'formation', heads, holders(5)))
    } else {
      console.log(`SKIP  ${name}: no formation of the race heads another`)
    }

    save.close()
  }

  console.log(`\n${passed} of ${total} checks passed`)
  process.exit(passed === total ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
