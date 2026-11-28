/*
  Characterizes the grid layout of the galactic map (src/renderer/utilities/grid-layout.js): `runGridLayout`, which runs to its end the generator `gridLayout` that the Arrange button of pages/map.vue (`arrangeMap`) drives a slice at a time, on small maps written here.

  Run: bun scripts/check-grid-layout.js [--no-mutations]

  What the checks hold:
  - transform: a rebuild puts the capital on its own position snapped to the 20-unit grid and every other system a whole number of spacings from it, a chain in one straight line, and draws the same cells 200 units apart at a spacing of 200; a tidy-up reads the map on its own grid (300 units here) and redraws a straight plus cell for cell at 140;
  - pinned: a pinned system keeps its position to the unit, off the grid included; every other system sits on the grid of the capital's snapped position at the chosen spacing, and none takes the cell the pinned system falls in;
  - overlap: systems a tidy-up starts on one cell (no position, or two on one spot) end on cells of their own, a crossing in the map a tidy-up starts from is undone, and no layout of the galaxy has two systems on a cell, a crossing or a link over a system's marker;
  - bounds: no systems give no positions at cost 0, one system keeps its position as it is (the origin without one), links to systems not on the map, a link from a system to itself and a link given twice change nothing, and in each galaxy layout no link runs more than one cell past its reach (the ring for a nexus's links, one cell otherwise) and no system sits inside the nexus's ring;
  - order: the positions are listed in the order the systems are given, the first system is the capital when none is named, a capital elsewhere keeps its place, the same map gives the same layout, `runGridLayout` returns what the generator returns, and the generator's steps come phase by phase (stress, place, improve, never back) with their progress within 0 to 1;
  - golden: the three galaxy layouts as recorded from the module at cf998a54 (AE-HEALTH-02, H2-7), before its passes were split: every position to the unit, the cost within a relative 1e-9 of it (an absolute 1e-9 below a cost of 1), and the generator's steps (how many of each phase, and a digest of every phase and progress in order). A change of the search that moves a system, changes the cost or changes the steps fails it; record the new figures only when that change is meant.

  The galaxy is 18 systems: a capital on a loop of six, a chain off the loop, a nexus with seven links (two of its systems linked to each other as well), a pair cut off from the rest, and two groups to keep together. It is laid out three ways: a rebuild, a tidy-up, and a rebuild at a spacing of 160 without diagonals and with one system pinned off the grid.

  Every planted fault must fail the checks it names by a wrong value, never because a call threw. --no-mutations runs the checks of the real source alone.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { assert, kindOf, isSubjectThrow, through } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { inParallel } = require('./lib/check-pool')

const root = path.resolve(__dirname, '..')
const FILE = path.join(root, 'src', 'renderer', 'utilities', 'grid-layout.js')
const ORIGINAL = fs.readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n')

const PHASES = ['stress', 'place', 'improve']
// The radius of a system's marker on the game's map, in game units (`layoutQuality`).
const MARKER = 25

const memo = (make) => {
  let made = null

  return () => made || (made = make())
}

// ---- The maps ----------------------------------------------------------------------------------------------------
const named = (text) => text.split(' ').map((id) => ({ id }))

// Five systems in a chain; only the capital has a position, off the 20-unit grid.
const CHAIN = (extra = {}) => ({ nodes: named('sol a b c d'), edges: [['sol', 'a'], ['a', 'b'], ['b', 'c'], ['c', 'd']], capitalId: 'sol', positions: { sol: { x: 1013, y: -487 } }, ...extra })

// A plus with straight arms on a 300-unit grid round a capital a few units off it.
const PLUS = () => ({
  nodes: named('sol e e2 w n s s2 s3'),
  edges: [['sol', 'e'], ['e', 'e2'], ['sol', 'w'], ['sol', 'n'], ['sol', 's'], ['s', 's2'], ['s2', 's3']],
  capitalId: 'sol',
  positions: { sol: { x: -207, y: 296 }, e: { x: 100, y: 300 }, e2: { x: 400, y: 300 }, w: { x: -500, y: 300 }, n: { x: -200, y: 0 }, s: { x: -200, y: 600 }, s2: { x: -200, y: 900 }, s3: { x: -200, y: 1200 } },
  options: { mode: 'tidy' },
})
const PLUS_GRID = 300

// A tidy-up where four systems have no position (they start on the capital's cell) and two share one spot.
const CROWD = () => ({ nodes: named('sol a b c d e f'), edges: [['sol', 'a'], ['sol', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'e'], ['e', 'f']], capitalId: 'sol', positions: { sol: { x: 0, y: 0 }, c: { x: 140, y: 0 }, d: { x: 140, y: 0 } }, options: { mode: 'tidy' } })

// A tidy-up of a ladder drawn with one crossing (sol–a over b–c).
const CROSSED = () => ({
  nodes: named('sol a b c d e f h'),
  edges: [['sol', 'a'], ['b', 'c'], ['sol', 'b'], ['a', 'd'], ['c', 'e'], ['d', 'f'], ['e', 'h'], ['f', 'h']],
  capitalId: 'sol',
  positions: { sol: { x: 0, y: 0 }, a: { x: 200, y: 200 }, b: { x: 0, y: 200 }, c: { x: 200, y: 0 }, d: { x: 300, y: 300 }, e: { x: 300, y: 0 }, f: { x: 400, y: 300 }, h: { x: 400, y: 0 } },
  options: { mode: 'tidy' },
})

const GALAXY_NODES = [
  { id: 'sol', group: 'core' },
  { id: 'alpha', group: 'core' },
  { id: 'beta', group: 'core' },
  { id: 'gamma' },
  { id: 'delta' },
  { id: 'eps' },
  { id: 'zeta' },
  { id: 'eta' },
  { id: 'theta' },
  { id: 'hub', nexus: true },
  { id: 'h1' },
  { id: 'h2' },
  { id: 'h3' },
  { id: 'h4' },
  { id: 'h5' },
  { id: 'h6' },
  { id: 'far1', group: 'rim' },
  { id: 'far2', group: 'rim' },
]
const GALAXY_EDGES = [['sol', 'alpha'], ['alpha', 'beta'], ['beta', 'gamma'], ['gamma', 'delta'], ['delta', 'eps'], ['eps', 'sol'], ['delta', 'zeta'], ['zeta', 'eta'], ['eta', 'theta'], ['sol', 'hub'], ['hub', 'h1'], ['hub', 'h2'], ['hub', 'h3'], ['hub', 'h4'], ['hub', 'h5'], ['hub', 'h6'], ['h1', 'h2'], ['far1', 'far2']]
const GALAXY_POSITIONS = { sol: { x: 507, y: 293 }, alpha: { x: 600, y: 300 }, beta: { x: 700, y: 400 }, gamma: { x: 600, y: 500 }, delta: { x: 500, y: 500 }, eps: { x: 400, y: 400 }, zeta: { x: 500, y: 600 }, eta: { x: 433, y: 717 }, hub: { x: 300, y: 200 } }
const galaxy = (options, pinned = []) => () => ({
  nodes: GALAXY_NODES.map((node) => (pinned.includes(node.id) ? { ...node, pinned: true } : { ...node })),
  edges: GALAXY_EDGES.map((edge) => [...edge]),
  capitalId: 'sol',
  positions: JSON.parse(JSON.stringify(GALAXY_POSITIONS)),
  options,
})
const GALAXIES = {
  rebuild: galaxy({ mode: 'rebuild' }),
  tidy: galaxy({ mode: 'tidy' }),
  pinned: galaxy({ mode: 'rebuild', spacing: 160, diagonals: false }, ['eta']),
}
const SPACING = { rebuild: 140, tidy: 140, pinned: 160 }

// The layouts as the module gave them at cf998a54: positions as [x, y], the cost, and the generator's steps.
const GOLDEN = {
  rebuild: {
    positions: { sol: [500, 300], alpha: [500, 440], beta: [500, 580], gamma: [780, 580], delta: [920, 440], eps: [780, 300], zeta: [1060, 440], eta: [1200, 440], theta: [1340, 440], hub: [220, 160], h1: [500, 20], h2: [360, -120], h3: [-60, 440], h4: [220, 440], h5: [-60, 160], h6: [80, -120], far1: [360, 860], far2: [500, 860] },
    cost: 27.021735195051715,
    steps: { place: 1644, improve: 4384 },
    digest: '3756e8b15f8b204e',
  },
  tidy: {
    positions: { sol: [500, 300], alpha: [640, 300], beta: [780, 300], gamma: [780, 580], delta: [640, 580], eps: [500, 580], zeta: [640, 720], eta: [500, 720], theta: [360, 720], hub: [220, 160], h1: [-60, 300], h2: [-60, 160], h3: [500, 20], h4: [80, -120], h5: [220, 440], h6: [360, -120], far1: [780, -120], far2: [780, 20] },
    cost: 67.2417829296048,
    steps: { place: 294, improve: 2507 },
    digest: 'a9dbdb7842db579c',
  },
  pinned: {
    positions: { sol: [500, 300], alpha: [660, 300], beta: [820, 300], gamma: [820, 620], delta: [660, 620], eps: [500, 620], zeta: [660, 780], eta: [433, 717], theta: [340, 780], hub: [180, 140], h1: [-140, -20], h2: [-140, 140], h3: [180, -180], h4: [500, -20], h5: [340, 620], h6: [20, 460], far1: [-300, 460], far2: [-300, 620] },
    cost: 32.194810604656425,
    steps: { place: 1516, improve: 2432 },
    digest: 'ea4cb88c612487ef',
  },
}

// ---- The module, as shipped or with a fault planted --------------------------------------------------------------
const run = (m, input) => through('the utility runGridLayout', () => m.runGridLayout(input))

// The generator run to its end a step at a time, as the page runs it: what it returned and every step it yielded.
const drain = (m, input) => through('the utility gridLayout', () => {
  const iterator = m.gridLayout(input)
  const steps = []
  for (let step = iterator.next(); ; step = iterator.next()) {
    if (step.done) {
      return { value: step.value, steps }
    }

    steps.push(step.value)
  }
})

// The module loaded from `text`, and each galaxy layout drained once.
const worldOf = (text = ORIGINAL) => {
  const module = memo(() => loadUtilities(['grid-layout'], { sources: { 'grid-layout': text } }).then((loaded) => loaded['grid-layout']))
  const drained = {}
  const layout = async (name) => {
    const m = await module()

    drained[name] = drained[name] || drain(m, GALAXIES[name]())

    return drained[name]
  }

  return { module, layout }
}

// ---- What the checks read off a layout ---------------------------------------------------------------------------
const orientation = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))

// The pairs of links with no system in common that cross.
const crossings = (edges, positions) => edges.flatMap(([a, b], i) => edges.slice(i + 1).filter(([c, d]) => ![c, d].includes(a) && ![c, d].includes(b)).filter(([c, d]) => {
  const [pa, pb, pc, pd] = [a, b, c, d].map((id) => positions[id])

  return orientation(pa, pb, pc) * orientation(pa, pb, pd) < 0 && orientation(pc, pd, pa) * orientation(pc, pd, pb) < 0
}).map(([c, d]) => `${a}–${b} × ${c}–${d}`))

// The links that pass over the marker of a system they do not join.
const overSystems = (edges, positions) => edges.filter(([a, b]) => Object.keys(positions).some((id) => {
  if (id === a || id === b) {
    return false
  }

  const [pa, pb, p] = [positions[a], positions[b], positions[id]]
  const dx = pb.x - pa.x
  const dy = pb.y - pa.y
  const lengthSquared = dx * dx + dy * dy
  const along = ((p.x - pa.x) * dx + (p.y - pa.y) * dy) / lengthSquared
  const cross = dx * (p.y - pa.y) - dy * (p.x - pa.x)

  return along > 0 && along < 1 && (cross * cross) / lengthSquared < MARKER * MARKER
})).map(([a, b]) => `${a}–${b}`)

// The systems that share a position with another, as `id id` groups.
const shared = (positions) => Object.values(Object.entries(positions).reduce((spots, [id, p]) => ({ ...spots, [`${p.x},${p.y}`]: [...(spots[`${p.x},${p.y}`] || []), id] }), {})).filter((ids) => ids.length > 1).map((ids) => ids.join(' '))

const linkCount = (edges, id) => edges.filter((edge) => edge.includes(id)).length

// A nexus's ring in cells: two, one more for every six links past twelve.
const ringOf = (nodes, edges, id) => (nodes.find((node) => node.id === id).nexus ? Math.max(2, Math.ceil(linkCount(edges, id) / 6)) : 0)

const cellsApart = (p, q, spacing) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) / spacing

const digest = (steps) => crypto.createHash('sha256').update(steps.map(({ phase, progress }) => `${phase} ${progress}`).join('\n')).digest('hex').slice(0, 16)

const phaseCounts = (steps) => steps.reduce((counts, { phase }) => ({ ...counts, [phase]: (counts[phase] || 0) + 1 }), {})

// ---- The checks -------------------------------------------------------------------------------------------------
const CHECKS = []
const check = (name, description, body) => CHECKS.push({ name, description, run: body })

check('transform', 'a rebuild puts the capital on its own position snapped to the 20-unit grid and every other system a whole number of spacings from it, a chain in one straight line, the same cells 200 units apart at a spacing of 200; a tidy-up reads the map on its own 300-unit grid and redraws a straight plus cell for cell at 140', async (w) => {
  const m = await w.module()
  const at140 = run(m, CHAIN())
  const at200 = run(m, CHAIN({ options: { spacing: 200 } }))
  const cells = (result, spacing) => Object.fromEntries(Object.entries(result.positions).map(([id, p]) => [id, [(p.x - 1020) / spacing, (p.y + 480) / spacing]]))
  const chain = cells(at140, 140)

  assert.deepEqual(at140.positions.sol, { x: 1020, y: -480 }, 'the capital at (1013, -487) sits on its own position snapped to the 20-unit grid')
  assert.ok(Object.values(chain).every((cell) => cell.every(Number.isInteger)), `every system is a whole number of spacings from the capital: ${JSON.stringify(chain)}`)
  assert.ok(Object.values(chain).every(([x]) => x === 0) || Object.values(chain).every(([, y]) => y === 0), `the chain runs in one straight line: ${JSON.stringify(chain)}`)
  assert.ok(CHAIN().edges.every(([a, b]) => Math.max(Math.abs(chain[a][0] - chain[b][0]), Math.abs(chain[a][1] - chain[b][1])) === 1), `each link of the chain spans one cell: ${JSON.stringify(chain)}`)
  assert.deepEqual(cells(at200, 200), chain, 'a spacing of 200 draws the same cells 200 units apart')

  const tidy = run(m, PLUS())
  const redrawn = Object.fromEntries(Object.entries(PLUS().positions).map(([id, p]) => [id, { x: -200 + Math.round((p.x + 200) / PLUS_GRID) * 140, y: 300 + Math.round((p.y - 300) / PLUS_GRID) * 140 }]))

  assert.deepEqual(tidy.positions, redrawn, 'a tidy-up of a straight plus on a 300-unit grid redraws it cell for cell at 140 round the snapped capital')
})

check('pinned', 'a pinned system keeps its position to the unit, off the grid included, every other system sits on the grid of the capital\'s snapped position at the chosen spacing, and none takes the cell the pinned system falls in', async (w) => {
  const { value } = await w.layout('pinned')
  const others = Object.entries(value.positions).filter(([id]) => id !== 'eta')
  const offGrid = others.filter(([, p]) => !Number.isInteger((p.x - 500) / 160) || !Number.isInteger((p.y - 300) / 160)).map(([id]) => id)
  const home = { x: 500 + Math.round((433 - 500) / 160) * 160, y: 300 + Math.round((717 - 300) / 160) * 160 }
  const onHome = others.filter(([, p]) => p.x === home.x && p.y === home.y).map(([id]) => id)

  assert.deepEqual(value.positions.eta, { x: 433, y: 717 }, 'the pinned system keeps its own position')
  assert.deepEqual(offGrid, [], 'every other system sits on the 160-unit grid of the capital\'s snapped position (500, 300)')
  assert.deepEqual(onHome, [], `no other system takes the pinned system's cell (${home.x}, ${home.y})`)
})

check('overlap', 'systems a tidy-up starts on one cell end on cells of their own, a crossing in the map a tidy-up starts from is undone, and no layout of the galaxy has two systems on a cell, a crossing or a link over a system\'s marker', async (w) => {
  const m = await w.module()
  const crowd = run(m, CROWD())
  const crossed = CROSSED()
  const untangled = run(m, crossed)

  assert.deepEqual(shared(crowd.positions), [], 'the systems that start on one cell end on cells of their own')
  assert.equal(crossings(crossed.edges, crossed.positions).length, 1, 'the ladder starts with one crossing')
  assert.deepEqual(crossings(crossed.edges, untangled.positions), [], 'the tidy-up undoes the crossing')
  assert.deepEqual(overSystems(crossed.edges, untangled.positions), [], 'no link of the tidied ladder passes over a system')

  for (const name of Object.keys(GALAXIES)) {
    const { value } = await w.layout(name)

    assert.deepEqual(shared(value.positions), [], `${name}: one system to a cell`)
    assert.deepEqual(crossings(GALAXY_EDGES, value.positions), [], `${name}: no links cross`)
    assert.deepEqual(overSystems(GALAXY_EDGES, value.positions), [], `${name}: no link passes over a system`)
  }
})

check('bounds', 'no systems give no positions at cost 0, one system keeps its position as it is (the origin without one), links to systems not on the map, a link from a system to itself and a link given twice change nothing, and in each galaxy layout no link runs more than one cell past its reach and no system sits inside the nexus\'s ring', async (w) => {
  const m = await w.module()
  const clean = run(m, CHAIN())
  const noisy = run(m, CHAIN({ edges: [...CHAIN().edges, ['a', 'sol'], ['sol', 'a'], ['b', 'b'], ['c', 'nowhere'], ['nowhere', 'sol']] }))

  assert.deepEqual(run(m, { nodes: [], edges: [] }), { positions: {}, cost: 0 }, 'no systems give no positions')
  assert.deepEqual(run(m, { nodes: named('solo'), edges: [], positions: { solo: { x: 13, y: -7 } } }), { positions: { solo: { x: 13, y: -7 } }, cost: 0 }, 'one system keeps its position as it is')
  assert.deepEqual(run(m, { nodes: named('solo'), edges: [] }), { positions: { solo: { x: 0, y: 0 } }, cost: 0 }, 'one system without a position sits at the origin')
  assert.deepEqual(noisy, clean, 'links to unknown systems, a self-link and repeated links change nothing')

  for (const name of Object.keys(GALAXIES)) {
    const { value } = await w.layout(name)
    const at = value.positions
    const stretched = GALAXY_EDGES.filter(([a, b]) => cellsApart(at[a], at[b], SPACING[name]) > Math.max(1, ringOf(GALAXY_NODES, GALAXY_EDGES, a), ringOf(GALAXY_NODES, GALAXY_EDGES, b)) + 1).map(([a, b]) => `${a}–${b}`)
    const inside = GALAXY_NODES.filter(({ id }) => id !== 'hub' && cellsApart(at[id], at.hub, SPACING[name]) < ringOf(GALAXY_NODES, GALAXY_EDGES, 'hub')).map(({ id }) => id)

    assert.deepEqual(stretched, [], `${name}: no link runs more than one cell past its reach`)
    assert.deepEqual(inside, [], `${name}: no system sits inside the nexus's ring`)
  }
})

check('order', 'the positions are listed in the order the systems are given, the first system is the capital when none is named, a capital elsewhere keeps its place, the same map gives the same layout, runGridLayout returns what the generator returns, and the steps come phase by phase with their progress within 0 to 1', async (w) => {
  const m = await w.module()
  const listed = GALAXY_NODES.map(({ id }) => id)
  const elsewhere = run(m, CHAIN({ capitalId: 'c', positions: { c: { x: 1013, y: -487 } } }))

  assert.deepEqual(run(m, CHAIN({ capitalId: undefined })), run(m, CHAIN()), 'the first system is the capital when none is named')
  assert.deepEqual(elsewhere.positions.c, { x: 1020, y: -480 }, 'a capital in the middle of the chain keeps its snapped place')
  assert.deepEqual(run(m, CHAIN()), run(m, CHAIN()), 'the same map gives the same layout')

  for (const name of Object.keys(GALAXIES)) {
    const { value, steps } = await w.layout(name)
    const backwards = steps.filter((step, i) => i && PHASES.indexOf(step.phase) < PHASES.indexOf(steps[i - 1].phase)).length
    const outside = steps.filter(({ phase, progress }) => !PHASES.includes(phase) || !(progress >= 0 && progress <= 1)).length

    assert.deepEqual(Object.keys(value.positions), listed, `${name}: the positions are listed in the order of the systems`)
    assert.equal(backwards, 0, `${name}: the steps never go back to an earlier phase`)
    assert.equal(outside, 0, `${name}: every step names a phase and its progress is within 0 to 1`)
  }

  assert.deepEqual(run(m, GALAXIES.tidy()), (await w.layout('tidy')).value, 'runGridLayout returns what the generator returns')
})

check('golden', 'the three galaxy layouts as recorded at cf998a54: every position to the unit, the cost within a relative 1e-9 of it, and the generator\'s steps (how many of each phase, and a digest of every phase and progress in order)', async (w) => {
  for (const [name, recorded] of Object.entries(GOLDEN)) {
    const { value, steps } = await w.layout(name)
    const positions = Object.fromEntries(Object.entries(value.positions).map(([id, p]) => [id, [p.x, p.y]]))

    assert.deepEqual(positions, recorded.positions, `${name}: the positions`)
    assert.ok(Math.abs(value.cost - recorded.cost) <= 1e-9 * Math.max(1, Math.abs(recorded.cost)), `${name}: the cost is ${value.cost}, recorded ${recorded.cost}`)
    assert.deepEqual(phaseCounts(steps), recorded.steps, `${name}: the steps of each phase`)
    assert.equal(digest(steps), recorded.digest, `${name}: the digest of the steps`)
  }
})

// ---- The faults --------------------------------------------------------------------------------------------------
const FAULTS = [
  { name: 'the capital snapped to a 10-unit grid instead of 20', from: 'x: Math.round(capitalPosition.x / 20) * 20,', to: 'x: Math.round(capitalPosition.x / 10) * 10,', fails: ['transform'] },
  { name: 'a tidy-up reads the map at the chosen spacing instead of the grid it is drawn on', from: 'const sourceSpacing = detectSpacing(positions, edges, settings.spacing)', to: 'const sourceSpacing = settings.spacing', fails: ['transform'] },
  { name: 'a pinned system snapped to the grid instead of keeping its position', from: 'state.pinned[v] && original ? { x: original.x, y: original.y }', to: 'false ? { x: original.x, y: original.y }', fails: ['pinned'] },
  { name: 'a move ignores the systems already on its cells', from: 'if (holder !== undefined && !state.mark[holder]) {', to: 'if (false) {', fails: ['overlap'] },
  { name: 'a crossing costs nothing', from: 'crossing: 200,', to: 'crossing: 0,', fails: ['overlap'] },
  { name: 'a link costs nothing however long it runs', from: 'const extra = Math.max(0, Math.max(dx, dy) - reach)', to: 'const extra = 0', fails: ['bounds'] },
  { name: 'a link given twice is kept twice', from: 'if (!seen.has(key)) {', to: 'if (true) {', fails: ['bounds'] },
  { name: 'the positions listed from the last system to the first', from: 'for (let v = 0; v < state.n; v += 1) {\n    const original = positions[state.ids[v]]', to: 'for (let v = state.n - 1; v >= 0; v -= 1) {\n    const original = positions[state.ids[v]]', fails: ['order'] },
]

// ---- Run ---------------------------------------------------------------------------------------------------------
const runAll = async (checks, world) => {
  const failures = []

  for (const { name, run: body } of checks) {
    try {
      await body(world)
    } catch (error) {
      failures.push({ name, error })
    }
  }

  return failures
}

const describeFailure = ({ name, error }) => `${name}: ${(error && error.message ? error.message : String(error)).split('\n').slice(0, 6).join('\n  ')}`

const main = async () => {
  const failures = await runAll(CHECKS, worldOf())
  let passed = CHECKS.length - failures.length
  let total = CHECKS.length

  failures.forEach((failure) => console.log(`FAIL ${describeFailure(failure)}`))

  if (mutating()) {
    const known = new Set(CHECKS.map(({ name }) => name))

    FAULTS.forEach(({ name, fails }) => fails.forEach((id) => assert.ok(known.has(id), `${name}: no check named ${id}`)))

    const outcomes = await inParallel(FAULTS, async (fault) => {
      const world = worldOf(plantedPatch(FILE, ORIGINAL, fault.from, fault.to))
      const missed = []

      for (const id of fault.fails) {
        const [failed] = await runAll(CHECKS.filter((one) => one.name === id), world)

        if (!failed || kindOf(failed.error) !== 'assertion' || isSubjectThrow(failed.error)) {
          missed.push(id)
        }
      }

      return { name: fault.name, missed }
    })

    outcomes.forEach((outcome) => {
      total += 1

      if (outcome instanceof Error) {
        console.log(`FAIL planted fault: ${outcome.message}`)
      } else if (outcome.missed.length) {
        console.log(`FAIL planted fault ${outcome.name}: still passes ${outcome.missed.join(', ')}`)
      } else {
        passed += 1
      }
    })
  }

  console.log(`${passed} of ${total} checks passed`)

  return passed === total
}

main()
  .then((green) => process.exit(green ? 0 : 1))
  .catch((error) => {
    console.error(error)
    process.exit(2)
  })
