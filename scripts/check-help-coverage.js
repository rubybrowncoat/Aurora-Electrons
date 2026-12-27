const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { runInNewContext } = require('vm')
const acorn = require('acorn')
const assert = require('./lib/bounded-assert')
const { renderOf } = require('./lib/vue-render')
const { loadModules } = require('./lib/page-loader')
const { loadUtilities } = require('./lib/utilities')
const { mutating } = require('./lib/no-mutations')
const { chunksOf, spread } = require('./lib/mutant-chunks')
const { jobs, inParallel, runChild, lastJson } = require('./lib/check-pool')
const sha1 = (text) => crypto.createHash('sha1').update(text).digest('hex')
const acqCache = new Map()
const vueScanCache = new Map()
const contentCache = new Map()
const FAULT_CHUNK_PREFIX = 'FAULT_CHUNK_RESULT '
const root = path.resolve(__dirname, '..', 'src', 'renderer')
const debtDirectory = path.join(root, 'utilities', 'guide', 'legacy-debt')
const SHARDS = ['A.json', 'B.json', 'C.json', 'D.json', 'E.json', 'I.json']
const loadDebt = (overrides = {}) => {
  const files = fs.readdirSync(debtDirectory).filter((file) => file.endsWith('.json')).sort()
  assert.deepEqual(files, SHARDS, 'help debt shards must be exactly A–E and I, in slice order')
  return files.flatMap((file) => {
    const entries = JSON.parse(Object.prototype.hasOwnProperty.call(overrides, file) ? overrides[file] : fs.readFileSync(path.join(debtDirectory, file), 'utf8'))
    assert.ok(Array.isArray(entries), `${file}: a debt shard must be an array`)
    assert.ok(entries.every(({ owner }) => `${owner === 'integration' ? 'I' : owner}.json` === file), `${file}: every entry belongs to its owning slice`)
    return entries
  })
}
const debt = loadDebt()
const walk = (base) => fs.readdirSync(base, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(path.join(base, entry.name)) : [path.join(base, entry.name)])
const relative = (file) => path.relative(root, file).replace(/\\/g, '/')
const originals = () => Object.fromEntries(walk(root).filter((file) => /\.(?:vue|js)$/.test(file)).map((file) => [relative(file), fs.readFileSync(file, 'utf8')]))
const patterns = {
  footer: /\bpanel-foot\b|data-[\w-]+-(?:foot|limits)\b/g,
  tooltip: /<v-tooltip\b/g,
  title: /(?:\s|:|v-bind:)title\s*=/g,
}
// These props render component headings; Vue consumes them rather than emitting a native title.
const TITLE_PROPS = [
  { file: 'layouts/default.vue', tags: ['flyout-panel', 'wip-notice'], reason: 'Heading of the flyout or work-in-progress notice.' },
  { file: 'components/help/HelpMarker.vue', tags: ['help-popover'], reason: 'Heading inside the deliberately opened shared popover.' },
  { file: 'components/page/ProvenanceMark.vue', tags: ['help-popover'], reason: 'Heading inside the provenance popover.' },
  { file: 'components/guide/SectionGuide.vue', tags: ['help-popover'], reason: 'Heading inside the definition popover of a section guide.' },
  { file: 'components/page/SectionNav.vue', tags: ['help-popover'], reason: 'Heading inside the page index popover.' },
  { file: 'components/navigation/SectionFlyout.vue', tags: ['flyout-panel'], reason: 'Heading of the section flyout.' },
  { file: 'components/production/ComponentCalculator.vue', tags: ['wip-notice'], reason: 'Heading of the visible work-in-progress notice.' },
  { file: 'pages/hauling.vue', tags: ['wip-notice'], reason: 'Heading of the visible work-in-progress notice.' },
]
const visit = (node, each, parent = null) => {
  if (!node || typeof node.type !== 'string') return
  each(node, parent)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => visit(child, each, node))
    else if (value && typeof value.type === 'string') visit(value, each, node)
  }
}
const keyOf = (property) => property && property.type === 'Property' && !property.computed ? property.key.name || property.key.value : null
const propertyOf = (object, name) => object && object.type === 'ObjectExpression' && object.properties.find((property) => keyOf(property) === name)
const valueOf = (object, name) => (propertyOf(object, name) || {}).value
const literal = (node) => node && (node.type === 'Literal' && typeof node.value === 'string' ? node.value : node.type === 'TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : undefined)
const parse = (code) => acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' })
const expression = (code) => parse(`(${code})`).body[0].expression
const shape = (node) => JSON.stringify(node, (key, value) => ['start', 'end', 'raw'].includes(key) ? undefined : value)
const same = (node, code) => shape(node) === shape(expression(code))
const unwrap = (node) => node && node.type === 'CallExpression' && same(node.callee, 'Object.freeze') && node.arguments.length === 1 ? node.arguments[0] : node
const pageKey = (file) => path.posix.basename(file, '.vue') === 'index' ? 'empires' : path.posix.basename(file, '.vue')
const parsed = new Map()
const scriptOf = (file, source) => {
  const cacheKey = `${file}:${source}`
  if (parsed.has(cacheKey)) return parsed.get(cacheKey)
  const match = file.endsWith('.vue') ? /<script[^>]*>([\s\S]*?)<\/script>/.exec(source) : null
  const code = file.endsWith('.vue') ? (match ? match[1] : '') : source
  const offset = match ? match.index + match[0].indexOf('>') + 1 : 0
  const ast = parse(code)
  const bindings = new Map()
  const imports = new Map()
  const exports = new Map()
  for (const statement of ast.body) {
    if (statement.type === 'ImportDeclaration') {
      for (const specifier of statement.specifiers) imports.set(specifier.local.name, { from: statement.source.value, name: specifier.imported ? specifier.imported.name : 'default' })
    }
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if (declaration && declaration.type === 'VariableDeclaration') {
      for (const item of declaration.declarations) if (item.id.type === 'Identifier') bindings.set(item.id.name, { node: item.init, constant: declaration.kind === 'const' })
    }
    if (statement.type === 'ExportNamedDeclaration') {
      if (declaration && declaration.type === 'VariableDeclaration') for (const item of declaration.declarations) exports.set(item.id.name, item.id.name)
      if (declaration && declaration.type === 'FunctionDeclaration') exports.set(declaration.id.name, declaration)
      for (const specifier of statement.specifiers) exports.set(specifier.exported.name, specifier.local.name)
    }
    if (statement.type === 'ExportDefaultDeclaration') exports.set('default', statement.declaration.type === 'Identifier' ? statement.declaration.name : statement.declaration)
  }
  const options = (ast.body.find((node) => node.type === 'ExportDefaultDeclaration') || {}).declaration
  const result = { file, source, code, offset, ast, bindings, imports, exports, options }
  parsed.set(cacheKey, result)
  return result
}
const location = (record, node) => {
  const offset = record.offset + node.start
  const before = record.source.slice(0, offset).split('\n')
  return `${record.file}:${before.length}:${before[before.length - 1].length + 1}`
}
const textOf = (record, node) => record.code.slice(node.start, node.end)
const returnRoot = (fn) => fn && fn.type === 'FunctionExpression' && fn.body.body.length === 1 && fn.body.body[0].type === 'ReturnStatement' ? fn.body.body[0].argument : null
const dataObjects = (fn) => {
  if (!fn || !['FunctionExpression', 'ArrowFunctionExpression'].includes(fn.type)) return []
  const objects = []
  const read = (node) => {
    if (!node || ['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration'].includes(node.type)) return
    if (node.type === 'ReturnStatement') { objects.push(node.argument); return }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(read)
      else if (value && typeof value.type === 'string') read(value)
    }
  }
  if (fn.body.type === 'ObjectExpression') objects.push(fn.body)
  else read(fn.body)
  return objects.filter((object) => object && object.type === 'ObjectExpression')
}
const dataOwns = (fn, property) => dataObjects(fn).some((object) => propertyOf(object, 'guideTopics') === property)

const admitSelector = (node) => {
  const names = new Set()
  const bind = (pattern) => {
    if (pattern.type === 'Identifier') { names.add(pattern.name); return true }
    if (pattern.type === 'ObjectPattern') return pattern.properties.every((property) => property.type === 'Property' && !property.computed && bind(property.value))
    if (pattern.type === 'ArrayPattern') return pattern.elements.every((item) => !item || bind(item))
    return false
  }
  const failure = (bad, reason) => ({ bad, reason })
  if (!['ArrowFunctionExpression', 'FunctionExpression'].includes(node.type) || node.async || node.generator || node.params.length !== 1 || !bind(node.params[0])) return failure(node, 'state must be an inline function of one state parameter')
  const guard = (value) => {
    if (value.type === 'Identifier') return names.has(value.name) ? null : value
    if (value.type === 'Literal' && (value.value === null || ['string', 'boolean', 'number'].includes(typeof value.value))) return null
    if (value.type === 'MemberExpression' && !value.computed && !value.optional) return guard(value.object)
    if (value.type === 'UnaryExpression' && value.operator === '!') return guard(value.argument)
    if (['BinaryExpression', 'LogicalExpression'].includes(value.type) && ['===', '!==', '<', '<=', '>', '>=', '&&', '||'].includes(value.operator)) return guard(value.left) || guard(value.right)
    return value
  }
  let bad = null
  const reject = (value, reason) => { if (!bad) bad = failure(value, reason) }
  const returned = (value) => {
    if (!value) { reject(node, 'empty return'); return }
    if (value.type === 'ConditionalExpression') {
      const invalid = guard(value.test)
      if (invalid) reject(invalid, `selector guard rejects ${invalid.type}`)
      returned(value.consequent)
      returned(value.alternate)
      return
    }
    if (value.type !== 'ObjectExpression') { reject(value, 'selector return must be an object literal'); return }
    const keys = value.properties.map(keyOf)
    if (keys.some((key) => !['body', 'detail'].includes(key)) || new Set(keys).size !== keys.length || (keys.includes('detail') && !keys.includes('body'))) { reject(value, 'selector return permits only body and detail, with detail only beside body'); return }
    for (const property of value.properties) {
      if (property.method || literal(property.value) === undefined) reject(property.value, `selector ${keyOf(property)} must be a copy literal`)
    }
  }
  const statement = (value) => {
    if (value.type === 'ReturnStatement') { returned(value.argument); return true }
    if (value.type === 'BlockStatement') return sequence(value.body)
    if (value.type === 'IfStatement') {
      const invalid = guard(value.test)
      if (invalid) reject(invalid, `selector guard rejects ${invalid.type}`)
      const yes = statement(value.consequent)
      const no = value.alternate ? statement(value.alternate) : false
      return yes && no
    }
    reject(value, `selector rejects ${value.type}`)
    return false
  }
  const sequence = (statements) => {
    let complete = false
    for (const item of statements) complete = statement(item)
    return complete
  }
  if (node.body.type === 'BlockStatement') {
    if (!sequence(node.body.body)) reject(node, 'selector has a fallthrough path')
  } else returned(node.body)
  return bad
}

const usageMapping = (node) => {
  if (node.type !== 'CallExpression' || !same(node.callee, 'help.usage.map') || node.arguments.length !== 1) return false
  const fn = node.arguments[0]
  if (fn.type !== 'ArrowFunctionExpression' || fn.async || fn.params.length !== 2 || fn.params[0].name !== 'body' || fn.params[1].name !== 'index' || fn.body.type !== 'ObjectExpression') return false
  const title = valueOf(fn.body, 'title')
  return fn.body.properties.length === 2 && fn.body.properties.every((property) => keyOf(property) && !property.method) && same(valueOf(fn.body, 'body'), 'body') && title && title.type === 'TemplateLiteral' && title.expressions.length === 1 && same(title.expressions[0], 'index + 1')
}

// Admission is bounded to these two existing mappers, not to arbitrary helper functions.
const overviewAdmission = (record) => {
  const problems = new Map()
  const calls = {
    overviewTopicsFor: ['PAGES.find((item) => item.route === route)', 'helpFor(route)', 'route.slice(1)', 'help.terms.map(({ id }) => id)'],
    helpFor: ['PAGES.find((item) => item.route === route)', 'entry.terms.map((id) => termById[id])'],
  }
  const members = {
    overviewTopicsFor: ['PAGES.find', 'item.route', 'page.planned', 'page.title', 'page.blurb', 'help.overview', 'help.usage', 'help.usage.map', 'help.terms', 'help.terms.map', 'route.slice'],
    helpFor: ['PAGE_HELP[route]', 'PAGES.find', 'item.route', 'entry.overview', 'entry.usage', 'entry.terms', 'entry.terms.map', 'termById[id]', 'page.title'],
  }
  for (const name of ['overviewTopicsFor', 'helpFor']) {
    const binding = record.bindings.get(name)
    const fn = binding && binding.node
    if (!fn || fn.type !== 'ArrowFunctionExpression' || fn.async || fn.params.length !== 1 || fn.params[0].name !== 'route') { problems.set(name, `${record.file}: ${name} function: unreadable function shape`); continue }
    const allowedNames = new Set(name === 'overviewTopicsFor' ? ['route', 'page', 'help', 'item', 'body', 'index', 'id', 'PAGES', 'helpFor'] : ['route', 'entry', 'page', 'item', 'id', 'PAGE_HELP', 'PAGES', 'termById'])
    const inspect = (node, field = 'function', value = node, parent = null) => {
      if (!node || typeof node.type !== 'string') return
      if (node.type === 'Property') { inspect(node.value, keyOf(node) || field, node.value, node); return }
      let reason = null
      if (node.type === 'Identifier' && !(parent && parent.type === 'MemberExpression' && parent.property === node && !parent.computed) && !allowedNames.has(node.name)) reason = node.name
      if (node.type === 'MemberExpression' && !members[name].some((code) => same(node, code))) reason = textOf(record, node)
      if (node.type === 'CallExpression' && !calls[name].some((code) => same(node, code)) && !(name === 'overviewTopicsFor' && usageMapping(node))) reason = textOf(record, node.callee)
      if (node.type === 'IfStatement' && !same(node.test, name === 'helpFor' ? '!entry || !page' : '!page || page.planned')) reason = textOf(record, node.test)
      if (node.type === 'ConditionalExpression' && !same(node.test, 'help') && !(name === 'overviewTopicsFor' && same(node.test, "route === '/'"))) reason = textOf(record, node.test)
      if (node.type === 'BinaryExpression' && !same(node, 'item.route === route') && !same(node, "route === '/'") && !same(node, 'index + 1')) reason = textOf(record, node)
      if (!['Identifier', 'Literal', 'MemberExpression', 'CallExpression', 'IfStatement', 'ConditionalExpression', 'BinaryExpression', 'LogicalExpression', 'UnaryExpression', 'BlockStatement', 'VariableDeclaration', 'VariableDeclarator', 'ReturnStatement', 'ArrayExpression', 'ObjectExpression', 'SpreadElement', 'ArrowFunctionExpression', 'ObjectPattern', 'TemplateLiteral', 'TemplateElement'].includes(node.type)) reason = node.type
      if (node.type === 'VariableDeclaration' && node.kind !== 'const') reason = node.kind
      if (node.type === 'LogicalExpression' && !same(node, '!page || page.planned') && !same(node, '!entry || !page')) reason = textOf(record, node)
      if (node.type === 'UnaryExpression' && !['!page', '!entry'].some((code) => same(node, code))) reason = textOf(record, node)
      if (reason) {
        problems.set(value.start, `${location(record, value)} ${name} ${field}: identifier/node ${reason}`)
        return
      }
      for (const child of Object.values(node)) {
        if (Array.isArray(child)) child.forEach((item) => inspect(item, field, value, node))
        else if (child && typeof child.type === 'string') inspect(child, field, value, node)
      }
    }
    inspect(fn.body)
  }
  return [...problems.values()]
}

const OVERVIEW_OWNER = 'page-overview'
const runtimeContext = async () => {
  const Vue = require('vue')
  const Vuex = require('vuex')
  Vue.use(Vuex)
  const registration = await import('../src/renderer/utilities/guide/registration.js')
  const guide = await import('../src/renderer/store/guide.js')
  const mixin = (await import('../src/renderer/mixins/guide-topics.js')).default
  const finances = await import('../src/renderer/utilities/guide/finances.js')
  const minerals = await import('../src/renderer/utilities/guide/minerals.js')
  const settings = await import('../src/renderer/utilities/guide/settings.js')
  const warnings = await import('../src/renderer/utilities/guide/warnings.js')
  const store = new Vuex.Store({ modules: { guide: { namespaced: true, ...guide } } })
  const vm = { $store: store, $root: { $store: store }, guideTopics: finances.FINANCE_TOPICS, guideState: {}, guideOwner: 'runtime-fixture', $route: { path: '/finances' } }
  return { Vue, registration, mixin, finances, minerals, settings, warnings, store, vm }
}
// What a reader of one owner gets: the list and one topic of it, both through the stored-list read gate.
const readOwner = (store, owner, id = '') => ({ topics: store.getters['guide/topicsOf'](owner), topic: store.getters['guide/topicOf'](owner, id) })
const EMPTY = { topics: [], topic: null }
const snapshot = (store) => JSON.stringify({ state: store.state.guide, owners: Object.fromEntries(Object.keys(store.state.guide.lists).map((owner) => [owner, store.getters['guide/topicsOf'](owner)])) })
const runtimeLine = (value) => console.log('RUNTIME_CASE ' + JSON.stringify(value))
const runRuntimeCase = async ({ row = 'probe', origin = 'reviewer', expression, expected = 'refusal', context = null }) => {
  const ctx = context || await runtimeContext()
  const { registration, mixin, store, vm } = ctx
  vm.guideTopics = ctx.finances.FINANCE_TOPICS
  vm.$route.path = '/finances'
  mixin.methods.registerGuideTopics.call(vm)
  const before = snapshot(store)
  const lists = store.state.guide.lists
  const list = lists[vm.guideOwner]
  const diagnostics = []
  const error = console.error
  let thrown = null
  console.error = (...args) => diagnostics.push(args)
  try {
    try { runInNewContext(`(function (payload) { "use strict"; ${expression} }).call(vm, vm.payload)`, { vm }) } catch (failure) { thrown = failure }
  } finally { console.error = error }
  const unchanged = before === snapshot(store) && lists === store.state.guide.lists && list === store.state.guide.lists[vm.guideOwner]
  const codes = diagnostics.map((args) => args[0])
  const observed = { codes, threw: thrown ? `${thrown.name}: ${thrown.message}` : null, committing: store._committing }
  runtimeLine({ row, origin, expression, expected, observed, unchanged })
  assert.ok(unchanged, `${row}: state, revision, request and getter copy stay unchanged`)
  assert.equal(store._committing, false, `${row}: Vuex commit bookkeeping is restored`)
  if (expected === 'refusal') {
    assert.equal(thrown, null, `${row}: refusal must not throw`)
    assert.deepEqual(codes, [registration.GUIDE_UNAUTHORIZED_PUBLICATION], `${row}: one refusal diagnostic`)
  } else if (expected === 'registrar error') {
    assert.ok(thrown && thrown.message.includes(registration.GUIDE_UNAUTHORIZED_PUBLICATION), `${row}: registrar rejects before committing`)
    assert.equal(diagnostics.length, 0)
  } else if (expected === 'immutable input') {
    assert.ok(thrown && thrown.name === 'TypeError', `${row}: input write fails loudly before publication`)
    assert.equal(diagnostics.length, 0)
  } else {
    assert.equal(diagnostics.length, 0)
  }
  store.commit('guide/clearTopics', vm.guideOwner)
  assert.equal(store.getters['guide/topicsOf'](vm.guideOwner), registration.NONE, `${row}: current owner still clears after the attempt`)
  return { ...ctx, observed, unchanged }
}
const runOverviewCases = async (context = null) => {
  const ctx = context || await runtimeContext()
  const { registration, mixin, store, vm, finances } = ctx
  const glossary = await import('../src/renderer/utilities/glossary.js')
  const { PAGES } = await import('../src/renderer/utilities/navigation.js')
  vm.help = glossary.PAGE_HELP
  vm.pages = PAGES
  vm.register = mixin.methods.registerGuideTopics
  const pristine = new Map(['/finances', '/'].map((route) => [route, JSON.stringify(glossary.overviewTopicsFor(route))]))
  for (const [row, expression] of [
    ['R11', "this.help['/finances'].overview = 'VIR_SECRET'; this.register()"],
    ['R12', "this.help['/finances'].usage[0] = 'VIR_SECRET'; this.register()"],
    ['R13', "this.pages.find((page) => page.route === '/finances').title = 'VIR_SECRET'; this.register()"],
    ['R14', "this.pages.find((page) => page.route === '/').blurb = 'VIR_SECRET'; this.register()"],
  ]) {
    await runRuntimeCase({ row, origin: 'S0-R6; Sol overview-input fault', expression, expected: 'immutable input', context: ctx })
  }
  assert.ok(Object.isFrozen(glossary.PAGE_HELP))
  for (const entry of Object.values(glossary.PAGE_HELP)) {
    assert.ok(Object.isFrozen(entry) && Object.isFrozen(entry.usage) && Object.isFrozen(entry.terms))
  }
  assert.ok(Object.isFrozen(PAGES) && PAGES.every(Object.isFrozen))
  const diagnostics = []
  const error = console.error
  console.error = (...args) => diagnostics.push(args)
  try {
    for (const key of pristine.keys()) {
      // The page feed carries only the page's own topics; the overview is an owner of its own and is never merged into it.
      registration.publishTopics(store, { source: finances.FINANCE_TOPICS, state: {}, owner: vm.guideOwner })
      assert.deepEqual(store.getters['guide/topicsOf'](vm.guideOwner), finances.FINANCE_TOPICS, `${key}: mixin path publishes only the page's own topics`)
      registration.publishOverview(store, { owner: OVERVIEW_OWNER, key, topics: [{ body: 'VIR_SECRET' }] })
      const admitted = store.getters['guide/topicsOf'](OVERVIEW_OWNER)
      assert.equal(JSON.stringify(admitted), pristine.get(key), `${key}: page overview owner retains admitted overview copy`)
      registration.publishOverview(store, { owner: OVERVIEW_OWNER, key })
      assert.equal(store.getters['guide/topicsOf'](OVERVIEW_OWNER), admitted, `${key}: page overview reuses the load-time definition`)
      assert.deepEqual(store.getters['guide/topicsOf'](vm.guideOwner), finances.FINANCE_TOPICS, `${key}: the overview owner never replaces the page's list`)
      store.commit('guide/clearTopics', OVERVIEW_OWNER)
    }
    assert.equal(diagnostics.length, 0, 'failed writes do not poison legitimate publication')
    const forged = glossary.overviewTopicsFor('/finances')
    forged[0].cards[0].body = 'VIR_SECRET'
    store.state.guide.lists = { ...store.state.guide.lists, [OVERVIEW_OWNER]: forged }
    for (let i = 0; i < 2; i++) assert.deepEqual(readOwner(store, OVERVIEW_OWNER, 'finances.overview'), EMPTY)
    assert.deepEqual(diagnostics.map((args) => args[0]), [registration.GUIDE_UNAUTHORIZED_PUBLICATION])
    runtimeLine({ row: 'R15', origin: 'S0-R6', expression: 'forged overview list assigned to state; both owner getters read twice', expected: 'no forged copy; one read refusal', observed: { codes: diagnostics.map((args) => args[0]), reads: 4, committing: store._committing }, unchanged: 'admitted getter copy protected' })
    registration.publishOverview(store, { owner: OVERVIEW_OWNER, key: '/finances' })
    assert.equal(JSON.stringify(store.getters['guide/topicsOf'](OVERVIEW_OWNER)), pristine.get('/finances'))
    store.commit('guide/clearTopics', OVERVIEW_OWNER)
    assert.equal(store.getters['guide/topicsOf'](OVERVIEW_OWNER), registration.NONE)
    assert.equal(diagnostics.length, 1)
  } finally { console.error = error }
  vm.generatedOverview = glossary.overviewTopicsFor('/finances')
  await runRuntimeCase({ row: 'R16', origin: 'S0-R6', expression: 'this.guideTopics = this.generatedOverview; this.register()', expected: 'registrar error', context: ctx })
  return ctx
}
const wiringProblems = async () => {
  try {
    const ctx = await runtimeContext()
    const { Vue, registration, mixin, store, vm, finances, minerals, settings, warnings } = ctx
    const diagnostics = []
    const error = console.error
    console.error = (...args) => diagnostics.push(args)
    try {
      assert.deepEqual(readOwner(store, vm.guideOwner, 'finances.cycles'), EMPTY)
      for (const [key, source] of [['finances', finances.FINANCE_TOPICS], ['minerals', minerals.MINERAL_TOPICS], ['settings', settings.SETTINGS_TOPICS], ['warnings', warnings.WARNING_TOPICS]]) {
        vm.guideTopics = source
        vm.$route.path = `/${key}`
        mixin.methods.registerGuideTopics.call(vm)
        for (const topic of source) assert.deepEqual(store.getters['guide/topicOf'](vm.guideOwner, topic.id), topic, `${key}: ${topic.id} is delivered as declared`)
        assert.deepEqual(store.getters['guide/topicsOf'](vm.guideOwner), source, `${key}: the list is exactly the declared topics, with no overview in front`)
        assert.ok(Object.isFrozen(store.getters['guide/topicsOf'](vm.guideOwner)))
      }
      store.commit('guide/clearTopics', vm.guideOwner)
      assert.equal(store.getters['guide/topicsOf'](vm.guideOwner), registration.NONE)
      readOwner(store, vm.guideOwner)
      assert.equal(diagnostics.length, 0, 'initial, legitimate and cleared lists are readable without refusal')
    } finally { console.error = error }

    const payload = '{ topics: [], owner: this.guideOwner }'
    for (const [row, origin, expression] of [
      ['R1', 'terra-s0r3-bypass.cjs:11', `this.$store.commit('guide/' + 'setTopics', ${payload})`],
      ['R2', 'terra-s0r3-admission.cjs:10', `this.$store['commit']('guide/setTopics', ${payload})`],
      ['R3', 'terra-s0r4-extra.cjs:9; Sol', `this.$store['com' + 'mit']('guide/setTopics', ${payload})`],
      ['R4', 'terra-s0r4-extra.cjs:10', `this['$sto' + 're'].commit('guide/setTopics', ${payload})`],
      ['R5', 'Sol', `const target = this.$store; target.commit('guide/setTopics', ${payload})`],
      ['R6', 'council', "this.$store._mutations['guide/setTopics'][0](payload)"],
    ]) {
      vm.payload = { topics: [], owner: vm.guideOwner }
      await runRuntimeCase({ row, origin, expression, context: ctx })
    }
    const unsubscribe = store.subscribe(({ type, payload }) => { if (type === 'guide/setTopics') vm.payload = payload })
    vm.guideTopics = finances.FINANCE_TOPICS
    vm.$route.path = '/finances'
    mixin.methods.registerGuideTopics.call(vm)
    unsubscribe()
    await runRuntimeCase({ row: 'R7', origin: 'council', expression: "this.$store.commit('guide/setTopics', payload)", context: ctx })
    vm.invented = registration.freezeContent([{ id: 'finances.invented', title: 'Invented', cards: [{ title: 'Invented', body: 'VIR_SECRET' }] }])
    vm.register = mixin.methods.registerGuideTopics
    await runRuntimeCase({ row: 'R8', origin: 'council', expression: 'this.guideTopics = this.invented; this.register()', expected: 'registrar error', context: ctx })

    const fixtureId = 'runtime-fixture.topic'
    const fixtureBody = 'Fixture body'
    const fixtureTopics = registration.admitTopics('runtime-fixture', [{ id: fixtureId, cards: [{ body: fixtureBody }] }])
    const storedCard = () => store.getters['guide/topicOf'](vm.guideOwner, fixtureId).cards[0]
    vm.guideTopics = fixtureTopics
    mixin.methods.registerGuideTopics.call(vm)
    const before = snapshot(store)
    const typeErrors = []
    for (const expression of ["this.guideTopics[0].cards[0].body = 'VIR_SECRET'", "storedCard().body = 'VIR_SECRET'"]) {
      try { runInNewContext(`(function () { "use strict"; ${expression} }).call(vm)`, { vm, storedCard }) } catch (failure) { typeErrors.push(failure.name) }
    }
    mixin.methods.registerGuideTopics.call(vm)
    const unchanged = before === snapshot(store) && fixtureTopics[0].cards[0].body === fixtureBody && storedCard().body === fixtureBody
    runtimeLine({ row: 'R9', origin: 'terra-s0r4-extra.cjs:11; council', expression: "this.guideTopics[0].cards[0].body = 'VIR_SECRET'; stored card body write; republish", expected: 'admitted literals unchanged', observed: { typeErrors, definition: fixtureTopics[0].cards[0].body, stored: storedCard().body }, unchanged })
    assert.ok(unchanged, 'R9: both frozen copy surfaces retain the admitted literal')
    assert.deepEqual(typeErrors, ['TypeError', 'TypeError'], 'R9: both writes fail loudly')

    const readDiagnostics = []
    console.error = (...args) => readDiagnostics.push(args)
    try {
      store.state.guide.lists = { ...store.state.guide.lists, [vm.guideOwner]: [{ id: 'minerals.forged', title: 'VIR_SECRET', cards: [{ title: 'Forged', body: 'VIR_SECRET' }] }] }
      for (let i = 0; i < 2; i++) assert.deepEqual(readOwner(store, vm.guideOwner, 'minerals.forged'), EMPTY)
      assert.deepEqual(readDiagnostics.map((args) => args[0]), [registration.GUIDE_UNAUTHORIZED_PUBLICATION])
      mixin.methods.registerGuideTopics.call(vm)
      assert.equal(storedCard().body, fixtureBody)
      store.commit('guide/clearTopics', vm.guideOwner)
      readOwner(store, vm.guideOwner)
      assert.equal(readDiagnostics.length, 1)
    } finally { console.error = error }
    runtimeLine({ row: 'R10', origin: 'council', expression: 'this.$store.state.guide.lists[owner] = [<forged topic with VIR_SECRET>]; both owner getters read twice', expected: 'no forged copy; one read refusal; legitimate publication and clear readable', observed: { codes: readDiagnostics.map((args) => args[0]), reads: 4, committing: store._committing }, unchanged: 'admitted getter copy protected' })
    await runOverviewCases(ctx)

    let calls = 0
    const selector = (s) => { calls++; return s.nested.ready ? { body: 'Ready copy.', detail: 'Ready detail.' } : { body: 'Waiting copy.' } }
    const source = registration.admitTopics('finances', [{ id: 'finances.fixture', title: 'Fixture', subtitle: 'State fixture.', cards: [{ title: 'State card', anchor: 'finances.fixture.part', state: selector }, { title: 'Static card', body: 'Static copy.', detail: 'Static detail.' }] }])
    assert.equal(mixin.watch.guideTopics, 'registerGuideTopics')
    // Retired with the route key: a page no longer republishes when the route changes, because its list is owned by the instance and cleared with it.
    assert.ok(!Object.prototype.hasOwnProperty.call(mixin.watch, '$route.path'), 'publication no longer depends on the route key')
    assert.deepEqual(mixin.watch.guideState, { handler: 'registerGuideTopics', deep: true })
    assert.ok(!mixin.computed || !Object.prototype.hasOwnProperty.call(mixin.computed, 'resolvedGuideTopics'))
    const reactive = new Vue({ mixins: [mixin], store, data: () => ({ guideTopics: source, guideState: { nested: { ready: true } } }), beforeCreate () { this.$route = { path: '/finances' } } })
    for (const ready of [true, false]) {
      const before = calls
      if (ready) reactive.registerGuideTopics()
      else { reactive.guideState.nested.ready = false; await Vue.nextTick() }
      assert.equal(calls, before + 1, 'one resolution per nested state change')
      const card = store.getters['guide/topicOf'](reactive.guideOwner, 'finances.fixture').cards[0]
      assert.deepEqual(card, ready ? { title: 'State card', anchor: 'finances.fixture.part', body: 'Ready copy.', detail: 'Ready detail.' } : { title: 'State card', anchor: 'finances.fixture.part', body: 'Waiting copy.' })
      assert.ok(!Object.prototype.hasOwnProperty.call(card, 'state'))
      assert.equal(source[0].cards[0].state, selector)
      assert.ok(!Object.prototype.hasOwnProperty.call(source[0].cards[0], 'body'))
    }
    reactive.$destroy()
    assert.equal(store.getters['guide/topicsOf'](reactive.guideOwner), registration.NONE, 'a destroyed instance clears its own list')

    // Two mixin instances on one route each keep a list of their own, and destroying one leaves the other readable.
    const instance = (guideTopics) => new Vue({ mixins: [mixin], store, data: () => ({ guideTopics, guideState: {} }), beforeCreate () { this.$route = { path: '/finances' } } })
    const first = instance(finances.FINANCE_TOPICS)
    const second = instance(fixtureTopics)
    assert.notEqual(first.guideOwner, second.guideOwner, 'two instances never share an owner')
    assert.deepEqual(store.getters['guide/topicsOf'](first.guideOwner), finances.FINANCE_TOPICS, 'the first instance is readable beside the second')
    assert.deepEqual(store.getters['guide/topicsOf'](second.guideOwner), fixtureTopics, 'the second instance is readable beside the first')
    first.$destroy()
    assert.equal(store.getters['guide/topicsOf'](first.guideOwner), registration.NONE, 'destroying one instance clears its list')
    assert.deepEqual(store.getters['guide/topicOf'](second.guideOwner, fixtureId), fixtureTopics[0], 'destroying one instance leaves the other readable')
    second.$destroy()
    assert.ok(![first.guideOwner, second.guideOwner].some((owner) => Object.prototype.hasOwnProperty.call(store.state.guide.lists, owner)), 'no list outlives its instance')

    // The page overview is an owner of its own: publication under it never touches a page list, and the read gate covers it.
    registration.publishOverview(store, { owner: OVERVIEW_OWNER, key: '/finances', topics: [{ body: 'VIR_SECRET' }] })
    assert.deepEqual(store.getters['guide/topicsOf'](OVERVIEW_OWNER).map(({ id }) => id), ['finances.overview'])
    store.commit('guide/clearTopics', OVERVIEW_OWNER)
    assert.equal(store.getters['guide/topicsOf'](OVERVIEW_OWNER), registration.NONE)
    vm.guideTopics = finances.FINANCE_TOPICS
    vm.$route.path = '/finances'
    mixin.methods.registerGuideTopics.call(vm)
    assert.deepEqual(store.getters['guide/topicsOf'](vm.guideOwner), finances.FINANCE_TOPICS)
    store.commit('guide/clearTopics', vm.guideOwner)
    assert.equal(store._committing, false)
    return []
  } catch (error) { return [`registration/mixin/store: ${error.message}`] }
}
let wiring
const coverageReport = async (sources, allowances) => {
  const results = []
  const add = (name, problems) => results.push([name, problems.length ? problems.join('\n') : true])
  const readable = new Map()
  const records = new Map(Object.entries(sources).filter(([file]) => /\.(?:vue|js)$/.test(file)).map(([file, source]) => [file, scriptOf(file, source)]))
  const diagnosticOf = (record, node, field, reason) => ({ file: record.file, location: location(record, node), field, source: textOf(record, node), reason })
  const fail = (record, node, field, reason) => readable.set(`${record.file}:${node.start}`, diagnosticOf(record, node, field, reason))
  const copy = (record, node, field) => {
    if (literal(node) === undefined) fail(record, node, field, `unreadable ${node.type}; expected a copy literal`)
  }
  const fields = (record, node, field, allowed, required = []) => {
    if (!node || node.type !== 'ObjectExpression') { fail(record, node, field, 'expected an object literal'); return null }
    const found = new Map()
    for (const property of node.properties) {
      const key = keyOf(property)
      if (!allowed.includes(key) || property.method || property.kind !== 'init') { fail(record, property, field, 'unknown key, spread or computed property'); continue }
      if (found.has(key)) fail(record, property, `${field}.${key}`, 'duplicate key')
      found.set(key, property.value)
    }
    for (const key of required) if (!found.has(key)) fail(record, node, `${field}.${key}`, 'missing required field')
    return found
  }
  const arrays = new Set()
  const topicArray = (record, node, field) => {
    const cacheKey = `${record.file}:${node.start}`
    if (arrays.has(cacheKey)) return
    arrays.add(cacheKey)
    for (const [index, item] of node.elements.entries()) {
      const at = `${field}[${index}]`
      if (!item) { fail(record, node, at, 'array hole'); continue }
      const topic = fields(record, item, at, ['id', 'title', 'subtitle', 'cards', 'terms'], ['id', 'cards'])
      if (!topic) continue
      if (topic.has('id') && !literal(topic.get('id'))) fail(record, topic.get('id'), `${at}.id`, 'expected a nonempty literal topic id')
      for (const key of ['title', 'subtitle']) if (topic.has(key)) copy(record, topic.get(key), `${at}.${key}`)
      if (topic.has('terms')) {
        const terms = topic.get('terms')
        if (terms.type !== 'ArrayExpression' || terms.elements.some((term) => !literal(term))) fail(record, terms, `${at}.terms`, 'expected literal term ids')
      }
      const cards = topic.get('cards')
      if (!cards) continue
      if (cards.type !== 'ArrayExpression') { fail(record, cards, `${at}.cards`, 'expected an array literal'); continue }
      for (const [cardIndex, item] of cards.elements.entries()) {
        const atCard = `${at}.cards[${cardIndex}]`
        if (!item) { fail(record, cards, atCard, 'array hole'); continue }
        const card = fields(record, item, atCard, ['title', 'body', 'detail', 'anchor', 'state'])
        if (!card) continue
        if (card.has('title')) copy(record, card.get('title'), `${atCard}.title`)
        if (card.has('anchor') && !literal(card.get('anchor'))) fail(record, card.get('anchor'), `${atCard}.anchor`, 'expected a nonempty literal anchor id')
        if ((card.has('body') && card.has('state')) || (card.has('detail') && !card.has('body'))) { fail(record, item, atCard, 'body and state are mutually exclusive; detail only beside body'); continue }
        if (card.has('state')) {
          const state = card.get('state')
          const rejected = admitSelector(state)
          if (rejected) fail(record, state, atCard, `${rejected.reason}: ${rejected.bad.type} ${textOf(record, rejected.bad)}`)
        } else {
          for (const key of ['body', 'detail']) if (card.has(key)) copy(record, card.get(key), `${atCard}.${key}`)
        }
      }
    }
  }
  const registrationFile = 'utilities/guide/registration.js'
  const runtimeFiles = new Set([registrationFile, 'utilities/guide/resolve-topics.js', 'utilities/guide/anchor-registry.js'])
  const contentFile = (file) => file.startsWith('utilities/guide/') && file.endsWith('.js') && !file.startsWith('utilities/guide/legacy-debt/') && !runtimeFiles.has(file)
  const targetOf = (file, specifier) => {
    const value = specifier.replace(/[?#].*$/, '')
    const target = value.startsWith('.') ? path.posix.join(path.posix.dirname(file), value) : value.replace(/^(?:~\/|@\/|\/)/, '')
    return path.posix.normalize(target).replace(/\.js$/, '')
  }
  const construction = (record, node, name) => {
    if (!node || node.type !== 'CallExpression' || node.callee.type !== 'Identifier') return false
    const imported = record.imports.get(node.callee.name)
    return imported && imported.name === name && targetOf(record.file, imported.from) === registrationFile.slice(0, -3)
  }
  const topicRoot = (record, node) => {
    if (construction(record, node, 'admitTopics')) return node.arguments[1]
    return unwrap(node)
  }
  const resolve = (record, node, owner) => {
    if (!node || node.type !== 'Identifier') return null
    const dependency = record.imports.get(node.name)
    if (!dependency || targetOf(record.file, dependency.from) !== `utilities/guide/${owner}`) return null
    const next = records.get(`utilities/guide/${owner}.js`)
    const exported = next && next.exports.get(dependency.name)
    const binding = typeof exported === 'string' && next.bindings.get(exported)
    const array = binding && topicRoot(next, binding.node)
    return array && array.type === 'ArrayExpression' ? { record: next, node: array } : null
  }
  const content = []
  for (const [file, record] of records) {
    if (!contentFile(file)) continue
    const before = readable.size
    const admittedExports = []
    let topicCount = 0
    for (const statement of record.ast.body) {
      if (statement.type === 'ImportDeclaration') {
        if (targetOf(file, statement.source.value) !== registrationFile.slice(0, -3) || !statement.specifiers.length || statement.specifiers.some((item) => item.type !== 'ImportSpecifier' || !['admitTopics', 'freezeContent'].includes(item.imported.name))) fail(record, statement, 'content.import', 'only named admitTopics/freezeContent imports from the registration module are admitted')
        continue
      }
      const declaration = statement.type === 'ExportNamedDeclaration' && !statement.source && statement.declaration
      if (!declaration || declaration.type !== 'VariableDeclaration' || declaration.kind !== 'const') {
        fail(record, statement, 'content.body', 'content module body permits only construction imports and exported const declarations')
        continue
      }
      for (const item of declaration.declarations) {
        const name = item.id.name || 'export'
        const init = item.init
        const topics = construction(record, init, 'admitTopics')
        const node = topics ? init.arguments[1] : construction(record, init, 'freezeContent') ? init.arguments[0] : topicRoot(record, init)
        if (node && node.type === 'ArrayExpression') {
          topicCount++
          topicArray(record, node, name)
          if (!topics || init.arguments.length !== 2 || init.arguments[0].type !== 'Literal' || typeof literal(init.arguments[0]) !== 'string') fail(record, init, name, 'topic export requires admitTopics with a literal sourceKey and array literal')
        } else if (node && node.type === 'ObjectExpression' && construction(record, init, 'freezeContent') && init.arguments.length === 1) {
          const noticeMap = !name.endsWith('_ANCHORS')
          for (const property of node.properties) {
            const key = keyOf(property)
            if (!key) { fail(record, property, name, 'map keys must be literal'); continue }
            if (noticeMap) copy(record, property.value, `${name}.${key}`)
            else {
              const entry = fields(record, property.value, `${name}.${key}`, ['component', 'reason'])
              if (entry) for (const [field, value] of entry) copy(record, value, `${name}.${key}.${field}`)
            }
          }
        } else {
          fail(record, init || item, name, 'content export requires admitTopics(array literal) or freezeContent(object literal); exported functions are forbidden')
        }
        admittedExports.push([name, node])
      }
    }
    if (!topicCount) fail(record, record.ast, 'content.module', 'every content module must export at least one admitted topic array')
    if (readable.size === before) content.push({ record, exports: admittedExports })
  }
  const allow = (file) => contentFile(file) ? ['admitTopics', 'freezeContent'] : ({
    'mixins/guide-topics.js': ['publishTopics'],
    'components/page/SectionNav.vue': ['publishOverview'],
    'store/guide.js': ['consume', 'refuse', 'listOf', 'NONE'],
  }[file] || [])
  const protectedModules = [registrationFile.slice(0, -3), 'utilities/guide/resolve-topics']
  for (const [file, record] of records) {
    const acqKey = `${file}\0${record.source}`
    if (!acqCache.has(acqKey)) {
      const entries = []
      const acqFail = (targetRecord, node, field, reason) => entries.push([`${targetRecord.file}:${node.start}`, diagnosticOf(targetRecord, node, field, reason)])
      visit(record.ast, (node) => {
        if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type) && node.source) {
          const target = targetOf(file, node.source.value)
          if (target === protectedModules[0] && !contentFile(file)) {
            if (node.type !== 'ImportDeclaration' || !node.specifiers.length || node.specifiers.some((item) => item.type !== 'ImportSpecifier' || !allow(file).includes(item.imported.name))) acqFail(record, node.source, 'module.acquisition', 'registration imports are confined by export name to content modules and trusted adapters; re-exports are forbidden')
          }
          if (target === protectedModules[1] && file !== registrationFile) acqFail(record, node.source, 'module.acquisition', 'only the registration module imports the guide resolver')
          if (target === 'utilities/glossary' && node.specifiers && node.specifiers.some((item) => item.type !== 'ImportSpecifier' || ['overviewTopicsFor', 'helpFor'].includes(item.imported.name)) && file !== registrationFile) acqFail(record, node.source, 'module.acquisition', 'overview/help generators are imported only by the registration module')
        }
        if (node.type === 'ImportExpression') {
          if (node.source.type !== 'Literal' || typeof node.source.value !== 'string') acqFail(record, node.source, 'module.acquisition', 'non-literal import() cannot prove registration confinement')
          else if (protectedModules.includes(targetOf(file, node.source.value))) acqFail(record, node.source, 'module.acquisition', 'protected guide modules require confined named declaration imports')
        }
        if (node.type === 'CallExpression' && same(node.callee, 'import.meta.glob')) {
          const input = node.arguments[0]
          const globs = input && input.type === 'ArrayExpression' ? input.elements : [input]
          if (globs.some((value) => !value || value.type !== 'Literal' || typeof value.value !== 'string')) { acqFail(record, input || node, 'module.acquisition', 'import.meta.glob requires literal patterns proving guide module confinement'); return }
          const patterns = globs.map((value) => ({ exclude: value.value.startsWith('!'), pattern: targetOf(file, value.value.replace(/^!/, '')) }))
          for (const target of protectedModules) {
            const matches = ({ pattern }) => new (require('bun').Glob)(pattern).match(target) || new (require('bun').Glob)(pattern).match(`${target}.js`)
            if (patterns.some((item) => !item.exclude && matches(item)) && !patterns.some((item) => item.exclude && matches(item))) { acqFail(record, input, 'module.acquisition', 'import.meta.glob reaches a protected guide module'); break }
          }
        }
      })
      acqCache.set(acqKey, entries)
    }
    for (const [key, message] of acqCache.get(acqKey)) readable.set(key, message)
  }
  for (const [file, record] of records) {
    const data = valueOf(record.options, 'data')
    const computed = valueOf(record.options, 'computed')
    const declarationObjects = [record.options, computed, valueOf(record.options, 'methods'), ...dataObjects(data)]
    visit(record.ast, (node, parent) => {
      if (node.type === 'Literal' && node.value === 'guide/setTopics' && file !== registrationFile) fail(record, node, 'guide/setTopics', 'the guide topic mutation is committed only by the registration service')
      if (file.endsWith('.vue') && node.type === 'Property' && node.computed && declarationObjects.includes(parent)) {
        fail(record, node.key, 'component.declaration.key', 'unreadable computed declaration key; expected a noncomputed key')
        return
      }
      if (keyOf(node) !== 'guideTopics' || !declarationObjects.includes(parent)) return
      if (!/^pages\/[^/]+\.vue$/.test(file)) { fail(record, node, 'guideTopics', 'topics may be declared only by a route page'); return }
      let rootNode = null
      if (dataOwns(data, node)) rootNode = node.value
      else if (propertyOf(computed, 'guideTopics') === node) rootNode = returnRoot(node.value)
      if (!rootNode) { fail(record, node.value, 'guideTopics', `unreadable ${node.value.type}; expected data property or computed body exactly return <root>`); return }
      const result = resolve(record, rootNode, pageKey(file))
      if (!result) { fail(record, rootNode, 'guideTopics', `topics are declared only in an admitted content-module constant; unreadable root ${rootNode.type}`); return }
      topicArray(result.record, result.node, 'guideTopics')
    })
  }
  const utilitySources = Object.fromEntries(Object.entries(sources).filter(([file]) => file.startsWith('utilities/') && file.endsWith('.js')).map(([file, source]) => [file.slice('utilities/'.length, -3), source]))
  const otherUtilitiesHash = sha1(Object.entries(utilitySources).filter(([key]) => !contentFile(`utilities/${key}.js`)).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}:${sha1(value)}`).join('\n'))
  const uncachedContent = content.filter(({ record }) => !contentCache.has(`${record.file}:${sha1(record.source)}:${otherUtilitiesHash}`))
  const batchedDelivered = uncachedContent.length ? await loadUtilities(uncachedContent.map(({ record }) => record.file.slice('utilities/'.length, -3)), { sources: utilitySources }).catch(() => null) : null
  for (const { record, exports } of content) {
    const cacheKey = `${record.file}:${sha1(record.source)}:${otherUtilitiesHash}`
    if (!contentCache.has(cacheKey)) {
      const entries = []
      const recordFail = (targetRecord, node, field, reason) => entries.push([`${targetRecord.file}:${node.start}`, diagnosticOf(targetRecord, node, field, reason)])
      const modName = record.file.slice('utilities/'.length, -3)
      let delivered
      try {
        delivered = batchedDelivered ? batchedDelivered[modName] : (await loadUtilities([modName], { sources: utilitySources }))[modName]
      } catch (error) {
        recordFail(record, record.ast, 'exports', `content import failed; no delivered value: ${error.message}`)
        contentCache.set(cacheKey, entries)
        for (const [key, message] of entries) readable.set(key, message)
        continue
      }
      const display = (value) => {
        try { return typeof value === 'function' ? Function.prototype.toString.call(value) : JSON.stringify(value) ?? String(value) } catch (_) { return `<${typeof value}>` }
      }
      const compare = (node, value, field) => {
        node = unwrap(node)
        const mismatch = (reason) => recordFail(record, node, field, `${reason}; delivered ${display(value)}`)
        if (['ArrowFunctionExpression', 'FunctionExpression'].includes(node.type)) {
          // Bun normalizes quote spelling; compare with the same Acorn AST used for admission.
          let matches = false
          if (typeof value === 'function') {
            try { matches = same(node, Function.prototype.toString.call(value)) } catch (_) {}
          }
          if (!matches) mismatch('delivered selector differs from admitted source')
          return
        }
        if (node.type === 'Literal' || node.type === 'TemplateLiteral') {
          if (!Object.is(value, literal(node))) mismatch('delivered copy or metadata differs from source literal')
          return
        }
        const array = node.type === 'ArrayExpression'
        if (!value || typeof value !== 'object' || Array.isArray(value) !== array || (!array && Object.getPrototypeOf(value) !== Object.prototype)) { mismatch('delivered value differs from literal projection'); return }
        const entries = array ? node.elements.map((item, index) => [String(index), item]) : node.properties.map((property) => [keyOf(property), property.value])
        const keys = Reflect.ownKeys(value).filter((key) => !(array && key === 'length'))
        if (keys.length !== entries.length || keys.some((key) => !entries.some(([expected]) => expected === key)) || (array && value.length !== entries.length)) { mismatch('delivered fields differ from literal projection'); return }
        if (!Object.isFrozen(value)) mismatch('delivered array or object must be immutable (deep-frozen)')
        for (const [key, child] of entries) {
          const descriptor = Object.getOwnPropertyDescriptor(value, key)
          const at = array ? `${field}[${key}]` : `${field}.${key}`
          if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) recordFail(record, child, at, 'delivered accessor is not an immutable literal value')
          else compare(child, descriptor.value, at)
        }
      }
      for (const [name, node] of exports) compare(node, delivered[name], name)
      contentCache.set(cacheKey, entries)
    }
    for (const [key, message] of contentCache.get(cacheKey)) readable.set(key, message)
  }
  const fallback = records.get('components/page/SectionNav.vue')
  if (fallback) {
    // The page overview is an owner of its own, read through the stored-list getter by the page index; no computed page guide merges it into a page list.
    const computed = valueOf(fallback.options, 'computed')
    const index = returnRoot(valueOf(computed, 'pageIndex'))
    if (!index || !same(index, "this.$store.getters['guide/topicsOf'](OVERVIEW_OWNER)[0] || null")) fail(fallback, index || fallback.options, 'pageIndex', 'the page index reads only the overview owner through the topicsOf getter')
    if (propertyOf(computed, 'pageGuide')) fail(fallback, propertyOf(computed, 'pageGuide'), 'pageGuide', 'the overview is not merged into a page guide; pageGuide is retired')
    const owner = fallback.bindings.get('OVERVIEW_OWNER')
    if (!owner || literal(owner.node) !== 'page-overview') fail(fallback, owner ? owner.node : fallback.options, 'OVERVIEW_OWNER', 'the overview owner is the literal page-overview')
    const method = valueOf(valueOf(fallback.options, 'methods'), 'registerFallbackGuide')
    const expected = expression('function () { publishOverview(this.$store, { owner: OVERVIEW_OWNER, key: this.$route.path }) }')
    if (!method || shape(method.body) !== shape(expected.body)) fail(fallback, method || fallback.options, 'registerFallbackGuide', 'the page overview publishes only through publishOverview under its own owner')
  }
  const sink = records.get('store/guide.js')
  if (sink) {
    const mutations = (sink.bindings.get('mutations') || {}).node
    const setTopics = valueOf(mutations, 'setTopics')
    const guard = expression('function (state, payload) { if (!consume(payload)) { refuse(payload); return } }')
    if (!setTopics || setTopics.params.length !== 2 || setTopics.params[0].name !== 'state' || setTopics.params[1].name !== 'payload' || shape(setTopics.body.body[0]) !== shape(guard.body.body[0])) fail(sink, setTopics || sink.ast, 'setTopics', 'raw payload and first-statement consume/refuse guard are required')
    for (const mutation of mutations ? mutations.properties : []) {
      const name = keyOf(mutation)
      visit(mutation.value.body, (node) => {
        if (node.type === 'AssignmentExpression' && same(node.left, 'state.lists')) {
          if (!(name === 'setTopics' && same(node.right, '{ ...state.lists, [owner]: topics }')) && !(name === 'clearTopics' && same(node.right, 'rest'))) fail(sink, node, name, 'only setTopics writes admitted topic copy; clearTopics writes only a copy without its owner')
        }
        if (name !== 'setTopics' && node.type === 'MemberExpression' && same(node, 'payload.topics')) fail(sink, node, name, 'only setTopics may read payload.topics')
        if (name !== 'setTopics' && node.type === 'VariableDeclarator' && node.id.type === 'ObjectPattern' && node.init && node.init.type === 'Identifier' && node.init.name === 'payload') fail(sink, node, name, 'only setTopics may read payload.topics')
      })
    }
    const getters = (sink.bindings.get('getters') || {}).node
    if (!getters || /state\.lists/.test(textOf(sink, getters)) || !textOf(sink, getters).includes('read(state')) fail(sink, getters || sink.ast, 'getters', 'every getter reads lists through the stored-list read gate and never state.lists directly')
  }
  const legacy = []
  const remaining = new Map()
  for (const [file, source] of Object.entries(sources).filter(([file]) => file.endsWith('.vue'))) {
    const vueKey = `${file}\0${source}`
    if (!vueScanCache.has(vueKey)) {
      const match = /<template[^>]*>([\s\S]*?)<\/template>\s*(?:<script|<style|$)/.exec(source)
      const template = match ? match[1] : source.split('<script')[0]
      const patternCounts = Object.entries(patterns).filter(([pattern]) => !(pattern === 'tooltip' && file === 'components/help/HelpTooltip.vue')).map(([pattern, expression]) => {
        const headingTags = (TITLE_PROPS.find((entry) => entry.file === file) || { tags: [] }).tags
        const counted = pattern === 'title' ? template.replace(/<([\w-]+)\b[^>]*>/g, (tag, name) => headingTags.includes(name) ? '' : tag) : template
        return [pattern, [...counted.matchAll(expression)].length]
      })
      vueScanCache.set(vueKey, { patternCounts })
    }
    const cached = vueScanCache.get(vueKey)
    for (const [pattern, count] of cached.patternCounts) {
      const allowed = allowances.find((item) => item.file === file && item.pattern === pattern)
      remaining.set(`${file}:${pattern}`, count)
      if (count > (allowed ? allowed.count : 0)) legacy.push(`${file}: ${pattern} ${count}, allowed ${allowed ? allowed.count : 0}`)
    }
  }
  for (const entry of [...allowances, ...TITLE_PROPS]) {
    if (entry.pattern && !remaining.get(`${entry.file}:${entry.pattern}`)) legacy.push(`${entry.file}: drained ${entry.pattern} allowance must be removed`)
  }
  const overview = overviewAdmission(records.get('utilities/glossary.js'))
  add('legacy help patterns have only explicit staged debt', legacy)
  add('the page overview generators read only the page registry and the page help', overview)
  if (!wiring) wiring = wiringProblems()
  add('guide registration publishes only admitted topics, refuses forged and unauthorized writes, and clears with its owner', await wiring)
  const diagnostics = [...readable.values()]

  add('guide copy and bindings are statically readable', diagnostics.map(({ location, field, source, reason }) => `${location} ${field}: ${JSON.stringify(source)}: ${reason}`))
  return { results, diagnostics, overview }
}

const coverageChecks = async (sources = originals(), allowances = debt) => (await coverageReport(sources, allowances)).results

const FAULTS = [
  ['a footer returns', 'pages/finances.vue', '<template>', '<template><div class="panel-foot">Legacy instructions</div>', 'legacy help patterns'],
  ['a raw tooltip returns', 'pages/finances.vue', '<template>', '<template><v-tooltip>Legacy explanation</v-tooltip>', 'legacy help patterns'],
]
const buildFaultTasks = (sources) => {
  const replace = (base, file, from, to) => {
    assert.equal(base[file].split(from).length, 2, `fault anchor is unique: ${file} ${from}`)
    return { ...base, [file]: base[file].replace(from, to) }
  }
  const evalFault = async (name, changed, expected, matches = () => true, allowances = debt) => {
    const report = await coverageReport(changed, allowances)
    const failed = report.results.filter(([, result]) => result !== true)
    const log = 'FAULT_FAILURE ' + JSON.stringify({ name, failed })
    const result = failed.length === 1 && failed[0][0].includes(expected) && matches(report) ? true : `did not independently fail only ${expected} with required diagnostics`
    return { checkName: `fault caught: ${name}`, result, log }
  }
  const tasks = []
  const queue = (run) => tasks.push(run)
  const at = (...sites) => ({ diagnostics }) => diagnostics.length === sites.length && sites.every(([file, field, source]) => diagnostics.some((found) => found.file === file && found.field === field && (source === undefined || found.source === source)))
  for (const [name, file, from, to, expected] of FAULTS) queue(() => evalFault(name, replace(sources, file, from, to), expected))
  const seededDebt = debt.length ? debt : [
    { file: 'pages/finances.vue', route: '/finances', pattern: 'footer', count: 1, owner: 'A', reason: 'Synthetic staged debt for zero-debt coverage checks.' },
    { file: 'pages/finances.vue', route: '/finances', pattern: 'tooltip', count: 1, owner: 'A', reason: 'Synthetic staged debt for zero-debt coverage checks.' },
    { file: 'pages/finances.vue', route: '/finances', pattern: 'title', count: 1, owner: 'A', reason: 'Synthetic staged debt for zero-debt coverage checks.' },
  ]
  const seededSources = debt.length ? sources : { ...sources, 'pages/finances.vue': sources['pages/finances.vue'].replace('<template>', '<template><div class="panel-foot">Synthetic</div><v-tooltip>Synthetic</v-tooltip><button title="Synthetic">Synthetic</button>') }
  const entry = seededDebt.find(({ file }) => file.startsWith('pages/'))
  const shard = `${entry.owner === 'integration' ? 'I' : entry.owner}.json`
  const originalShard = debt.length ? JSON.parse(fs.readFileSync(path.join(debtDirectory, shard), 'utf8')) : seededDebt
  const changedShard = originalShard.filter((item) => item.file !== entry.file || item.pattern !== entry.pattern)
  const withoutAllowance = debt.length ? loadDebt({ [shard]: JSON.stringify(changedShard) }) : changedShard
  queue(() => evalFault('deleting an allowance does not hide a remaining route pattern', seededSources, 'legacy help patterns', undefined, withoutAllowance))
  for (const [pattern, added] of [['footer', '<div class="panel-foot">Regressed help</div>'], ['tooltip', '<v-tooltip>Regressed help</v-tooltip>'], ['title', '<button title="Regressed explanation">Action</button>']]) {
    const target = seededDebt.find((item) => item.pattern === pattern)
    queue(() => evalFault(`excess ${pattern} in a shard-loaded file`, replace(seededSources, target.file, '<template>', `<template>${added}`), 'legacy help patterns', undefined, seededDebt))
  }
  const drained = seededDebt.find(({ pattern }) => pattern === 'footer')
  queue(() => evalFault('a drained pattern cannot retain its allowance', { ...seededSources, [drained.file]: seededSources[drained.file].replace(patterns.footer, '') }, 'legacy help patterns', undefined, seededDebt))
  const topicFile = 'utilities/guide/coverage-fixture.js'
  const pageFile = 'pages/coverage-fixture.vue'
  const withTopic = ({ title = "'Fixture title'", fields = "body: 'Fixture body'", admit = "admitTopics('coverage-fixture', [", after = '' } = {}) => ({
    ...sources,
    [topicFile]: `import { admitTopics } from './registration'
export const FIXTURE_TOPICS = ${admit}
  { id: 'coverage-fixture.topic', cards: [{ title: ${title}, ${fields} }] },
])
${after}`,
  })
  const withPage = (root) => ({
    ...withTopic(),
    [pageFile]: `<script>
import { FIXTURE_TOPICS } from '../utilities/guide/coverage-fixture'
export default { data () { return { guideTopics: ${root} } } }
</script>`,
  })
  queue(() => evalFault('5 computed forbidden title', withTopic({ title: "'Fixture' + ' title'" }), 'statically readable', at([topicFile, 'FIXTURE_TOPICS[0].cards[0].title', "'Fixture' + ' title'"])))
  queue(() => evalFault('7 call as topic root', withPage('fixtureTopics()'), 'statically readable', at([pageFile, 'guideTopics', 'fixtureTopics()'])))
  const componentTopics = replace(sources, 'components/finances/ShippingRunway.vue', 'export default {', "export default { computed: { guideTopics () { this.$store.commit('guide/setTopics', { topics: [] }); return [] } },")
  queue(() => evalFault('8 component declaration and direct commit', componentTopics, 'statically readable', at(['components/finances/ShippingRunway.vue', 'guideTopics'], ['components/finances/ShippingRunway.vue', 'guide/setTopics', "'guide/setTopics'"])))
  queue(() => evalFault('9 overview global branch', replace(sources, 'utilities/glossary.js', 'body: help.overview', "body: globalThis.flag ? 'VIR_SECRET' : help.overview"), 'page overview generators', ({ overview }) => overview.length === 1 && ['overviewTopicsFor', 'body', 'globalThis'].every((key) => overview[0].includes(key))))
  const selector = (fields) => withTopic({ fields })
  queue(() => evalFault('11 selector guard call', selector("state: (s) => Date.now() > 0 ? { body: 'Fixture ready' } : { body: 'Fixture waiting' }"), 'statically readable', at([topicFile, 'FIXTURE_TOPICS[0].cards[0]', "(s) => Date.now() > 0 ? { body: 'Fixture ready' } : { body: 'Fixture waiting' }"])))
  // Retired: 13 interpolated commit selector, 14 identifier commit selector, 15 computed store commit member. R1–R5 exercise the sink instead.
  // Retired with the dock: the overview-merge assertions (the mixin no longer prepends the overview), the getters.cards, getters.topics, topicIndex and currentTopic reads, the setTopicId commit, the route-key watcher assertion and the pageGuide fallback shape. Each is retargeted to the per-owner topicsOf and topicOf getters above.
  queue(() => evalFault('16 computed component declaration key', replace(sources, 'components/finances/ShippingRunway.vue', 'computed: {', 'computed: {\n    [topicKey]() { return [] },'), 'statically readable', at(['components/finances/ShippingRunway.vue', 'component.declaration.key', 'topicKey'])))
  queue(() => evalFault('17 post-declaration copy mutation', withTopic({ after: "FIXTURE_TOPICS[0].cards[0].body = 'Replacement fixture'" }), 'statically readable', at([topicFile, 'content.body', "FIXTURE_TOPICS[0].cards[0].body = 'Replacement fixture'"])))
  queue(() => evalFault('18 exported card remains mutable', withTopic({ admit: 'Object.freeze([' }), 'statically readable', at([topicFile, 'FIXTURE_TOPICS'])))
  queue(() => evalFault('19 re-inlined page topic root', withPage('[]'), 'statically readable', at([pageFile, 'guideTopics', '[]'])))
  let confined = replace(sources, 'pages/settings.vue', '<script>', `<script>
import { admitTopics } from '../utilities/guide/registration'
const registrationGlob = import.meta.glob('../utilities/guide/*.js', { eager: true })
const registrationDynamic = import('../utilities/guide/regis' + 'tration')`)
  confined = { ...confined, 'utilities/registration-leak.js': "export { admitTopics } from './guide/registration'\n" }
  queue(() => evalFault('20 registration import confinement', confined, 'statically readable', at(
    ['pages/settings.vue', 'module.acquisition', "'../utilities/guide/registration'"],
    ['pages/settings.vue', 'module.acquisition', "'../utilities/guide/*.js'"],
    ['pages/settings.vue', 'module.acquisition', "'../utilities/guide/regis' + 'tration'"],
    ['utilities/registration-leak.js', 'module.acquisition', "'./guide/registration'"]
  )))
  queue(async () => {
    const failed = (await coverageChecks(selector("state: (s) => s.ready ? { body: 'Clean wording.', detail: 'More detail.' } : {}"))).filter(([, result]) => result !== true)
    return { checkName: 'positive: an admitted state selector permits a branch without copy', result: failed.length === 0 ? true : JSON.stringify(failed), log: 'FAULT_FAILURE ' + JSON.stringify({ name: 'P selector', failed }) }
  })

  for (const [file, from, to, expected] of [
    ['utilities/label-ref.js', 'if (!depth && label.trim())', 'if (label.trim())', 'malformed and bare refs'],
    ['components/help/UiProse.vue', "h('span', { class: 'ae-label-ref' }, run.label)", 'run.label', 'real tooltip renders'],
    ['components/help/HelpTooltip.vue', '<template v-else-if="text">{{ text }}</template>', '<ui-prose v-else-if="text" :text="text" />', 'real tooltip renders'],
    ['components/log/DiagnosticPanel.vue', '<ui-prose :text="entry.definition" />', '<ui-prose :text="pointers[0].definition" />', 'real diagnostic definitions'],
    ['utilities/provenance.js', 'return words\n  })', 'return source\n  })', 'authored assumptions keep'],
    ['utilities/provenance.js', 'return merged\n}', 'return new Map([...merged].filter(([, source]) => source !== null))\n}', 'conflicted assumptions stay literal'],
    ['utilities/route-position.js', 'const assumptions = joinAssumptions(result.assumptions, positions.assumptions)', 'const assumptions = [...result.assumptions, ...positions.assumptions]', 'authored assumptions keep'],
    ['utilities/mission-briefs.js', 'assumptions: speed.assumptions }', 'assumptions: [...speed.assumptions] }', 'a real intermediate keeps'],
    ['utilities/history-export.js', 'const { note, assumptions } = ruleDescription(entry.rule)', "const note = [{ text: entry.ruleNote }]\n  const assumptions = entry.assumptions.length ? [{ text: entry.assumptions.join('; ') }] : []", 'the history export quotes'],
  ]) {
    queue(async () => {
      const failed = (await labelRefChecks(replace(sources, file, from, to))).filter(([, result]) => result !== true)
      const credited = failed.filter(([name]) => name.startsWith(expected)).length === 1

      return { checkName: `label ref fault caught: ${file} (${expected})`, result: credited ? true : JSON.stringify(failed), log: 'FAULT_FAILURE ' + JSON.stringify({ file, expected, failed }) }
    })
  }
  return tasks
}
const labelRefChecks = async (sources) => {
  const Vue = require('vue')
  const prose = 'components/help/UiProse'
  const tooltip = 'components/help/HelpTooltip'
  const provenanceMark = 'components/page/ProvenanceMark'
  const diagnostics = 'components/log/DiagnosticPanel'
  const routePosition = 'utilities/route-position'
  const historyExport = 'utilities/history-export'
  const missionBriefs = 'utilities/mission-briefs'
  const names = ['utilities/label-ref', 'utilities/provenance', routePosition, historyExport, missionBriefs, prose, tooltip, provenanceMark, diagnostics]
  const input = Object.fromEntries(names.map((name) => [name, sources[`${name}.${name.startsWith('components/') ? 'vue' : 'js'}`]]))
  const modules = await loadModules(names, { sources: input })
  const { parseLabelRefs, stripLabelRefs, quoteLabelRefs } = modules['utilities/label-ref']
  const { strictRecords } = require('./lib/csv-records')
  const provenance = modules['utilities/provenance']
  const checks = []
  const check = (name, test) => {
    try { test(); checks.push([name, true]) } catch (error) {
      if (!(error instanceof assert.AssertionError)) throw error
      checks.push([name, error.message])
    }
  }
  const label = 'Unit, kg < &'
  const raw = 'Save [[ui:x]] <b>&</b>'
  const marked = `\t[[ui:${label}]][[ui:B]].\n[[ui:C]]!`
  const words = `\t${label}B.\nC!`
  const standing = 'Standing [[ui:Setting]]'
  const note = `Note [[ui:${label}]].`
  const id = 'fixture.mark'

  provenance.registerRule({ id, versions: ['3.x'], verification: 'estimated', note, assumptions: [standing] })
  provenance.registerRule({ id: 'fixture.combined', versions: ['3.x'], verification: 'estimated', note: 'Synthetic' })

  const result = provenance.unavailable({ rule: id, assumptions: [raw], missing: [raw] })
  const available = provenance.ofRule({ rule: id, value: 1 })

  check('label refs retain exact runs, spacing and punctuation in both projections', () => {
    assert.deepEqual(parseLabelRefs(marked), [{ text: '\t' }, { label }, { label: 'B' }, { text: '.\n' }, { label: 'C' }, { text: '!' }])
    assert.equal(stripLabelRefs(marked), words)
    assert.equal(quoteLabelRefs(marked), `\t"${label}""B".\n"C"!`)
    assert.deepEqual(parseLabelRefs(''), [])
  })
  check('malformed and bare refs remain literal', () => {
    const malformed = ['[[B]]', '[[ui:]]', '[[ui: \t]]', '[[ui:B\nC]]', '[[ui:open', '[[ui:[B]]]', '[[ui:A [[ui:B]]]]', '[[[ui:B]]]']

    for (const text of malformed) {
      assert.deepEqual(parseLabelRefs(text), [{ text }])
      assert.equal(stripLabelRefs(text), text)
      assert.equal(quoteLabelRefs(text), text)
    }
    assert.equal(stripLabelRefs('[[ui:A [[ui:B]]]] [[ui:C]]'), '[[ui:A [[ui:B]]]] C')
    assert.equal(stripLabelRefs('[[ui:open\n[[ui:C]]'), '[[ui:open\nC')
  })
  const standingWords = stripLabelRefs(standing)
  const labels = (figure) => provenance.resultDescription(figure).assumptions.filter((run) => run.label !== undefined).map((run) => run.label)
  const noAuthoredMarkup = (text) => assert.ok(!text.split(raw).join('').includes('[[ui:'), 'authored marker syntax leaked')

  check('provenance projects authored and literal fields without changing their origin', () => {
    assert.deepEqual(provenance.describeResultRuns(result).filter((run) => run.label), [{ label }, { label: 'Setting' }])
    for (const text of [provenance.describeResult(result), provenance.describeRule(id), provenance.describeResults([available, result, result, available])]) {
      assert.ok(text.includes(label) && text.includes(standingWords), 'authored labels were not projected')
      noAuthoredMarkup(text)
    }
    assert.ok(provenance.describeResult(result).includes(raw))
    assert.ok(provenance.describeResults([available, result, result, available]).includes(raw))
    assert.deepEqual(provenance.getRule(id).assumptions, [standingWords])
    assert.equal(provenance.getRule(id).note, stripLabelRefs(note))
    const exported = provenance.exportFields(result)
    assert.deepEqual([exported.value, exported.status, exported.rule, exported.missing], ['', 'unavailable', id, raw])
    assert.ok(exported.assumptions.includes(standingWords) && exported.assumptions.includes(raw))
    noAuthoredMarkup(exported.assumptions)
  })
  check('authored assumptions keep their label through combine and withPositions, and data stays literal', () => {
    const { withPositions } = modules[routePosition]
    const positions = { caveat: true, assumptions: ['positions held'], missing: ['a later position'] }
    const combined = (parts) => provenance.combine({ rule: 'fixture.combined', parts, compute: () => 2 })
    const literalRun = (figure, text) => provenance.resultDescription(figure).assumptions.some((run) => run.label === undefined && run.text === text)
    const authored = provenance.ofRule({ rule: id, value: 1 })
    const other = provenance.ofRule({ rule: 'fixture.combined', value: 1, assumptions: ['Other'] })
    const data = provenance.ofRule({ rule: 'fixture.combined', value: 1, assumptions: [standingWords, raw] })
    const token = provenance.ofRule({ rule: 'fixture.combined', value: 1, assumptions: [standing] })

    for (const moved of [withPositions(combined({ authored, other }), positions), withPositions(combined({ lacking: provenance.unavailable({ rule: id, missing: ['m'] }) }), positions)]) {
      assert.deepEqual(labels(moved), ['Setting'])
      assert.deepEqual(moved.assumptions.slice(0, 1), [standingWords])
      assert.equal(JSON.stringify(moved).includes('[[ui:'), false)
      assert.equal(provenance.describeResult(moved).includes('[[ui:'), false)
      assert.ok(provenance.exportFields(moved).assumptions.includes(standingWords))
    }
    for (const parts of [{ data, other }, { other, data }]) {
      const moved = withPositions(combined(parts), positions)

      assert.deepEqual(labels(moved), [])
      assert.ok(literalRun(moved, standingWords) && literalRun(moved, raw))
      assert.ok(provenance.exportFields(moved).assumptions.includes(raw))
    }
    for (const parts of [{ authored, data }, { data, authored }, { authored, token }, { token, authored }]) {
      const merged = withPositions(combined(parts), positions)

      assert.equal(merged.assumptions.filter((text) => text === standingWords).length, 1)
      assert.deepEqual(labels(merged), ['Setting'])
      assert.ok(literalRun(merged, parts.data ? raw : standing))
    }
  })
  check('conflicted assumptions stay literal across joins, envelope rebuilds and registration', () => {
    const { assumptionRuns, joinAssumptions, ofRule, registerRule, ruleDescription } = provenance
    const whole = '[[ui:AB]]'
    const part = '[[ui:A]]B'
    const register = (id, assumptions) => registerRule({ id, versions: ['3.x'], verification: 'estimated', note: 'Synthetic', assumptions })
    const first = register('fixture.whole', [whole]).assumptions
    const second = register('fixture.part', [part]).assumptions
    const rebuild = (assumptions, rule = 'fixture.combined') => ofRule({ rule, value: 1, assumptions })
    const literal = [{ text: 'AB' }]
    const assertLiteral = (figure) => {
      assert.deepEqual(figure.assumptions, ['AB'])
      assert.deepEqual(assumptionRuns(figure), [literal])
    }

    assert.deepEqual(ruleDescription('fixture.whole').assumptions, [{ label: 'AB' }])
    assert.deepEqual(ruleDescription('fixture.part').assumptions, [{ label: 'A' }, { text: 'B' }])

    for (const [left, right] of [[first, second], [second, first]]) {
      const conflict = joinAssumptions(left, right)
      const rebuilt = rebuild(conflict)
      const inherited = register('fixture.inherited', conflict)

      assertLiteral(rebuilt)
      assert.deepEqual(ruleDescription(inherited.id).assumptions, literal)
      assert.deepEqual(assumptionRuns(rebuild(joinAssumptions([...conflict], left))), assumptionRuns(rebuild(left)))
      for (const source of [first, second]) {
        for (const list of [conflict, rebuilt.assumptions, inherited.assumptions]) {
          assertLiteral(rebuild(joinAssumptions(list, source)))
          assertLiteral(rebuild(joinAssumptions(source, list)))
        }
      }
    }

    const registered = register('fixture.conflicting', [whole, part])
    assertLiteral(rebuild(joinAssumptions(registered.assumptions, first)))
    const envelope = rebuild(second, 'fixture.whole')
    assertLiteral(envelope)
    assertLiteral(rebuild(joinAssumptions(envelope.assumptions, second)))
  })
  check('a real intermediate keeps the labels of the assumptions it carries', () => {
    const speed = provenance.ofRule({ rule: id, value: 1 })
    const row = { key: 'k', name: 'Set', pinned: false, totalHS: 10, propulsionHS: 4, power: 1, fuelPerEph: 1, litres: 1, type: 'Commercial', provenance: { speed, burn: null, rangeBn: null, enduranceDays: null, cost: null } }
    const { figures } = modules[missionBriefs].propulsionAlternative(row)

    assert.deepEqual([labels(figures.sizeHS), labels(figures.payloadHS)], [['Setting'], ['Setting']])
    provenance.registerRule({ id: 'fixture.inherits', versions: ['3.x'], verification: 'estimated', note: 'Inherits', assumptions: provenance.getRule(id).assumptions })
    assert.deepEqual(provenance.getRule('fixture.inherits').assumptions, [standingWords])
    assert.deepEqual(provenance.ruleDescription('fixture.inherits').assumptions.filter((run) => run.label !== undefined), [{ label: 'Setting' }])
  })
  check('the history export quotes registered labels in its rule sentence and keeps data literal', () => {
    const { exportModel, exportCsv } = modules[historyExport]
    const series = { label: raw, unit: 't', rule: id, samples: [{ t: 1, value: 1, missing: [] }] }
    const model = exportModel({ chart: { key: 'k', title: 'Chart', notes: [] }, series: [series], scope: { race: 'Race', RaceID: 1, GameID: 1, campaignId: 'c', branchId: 'b', spy: false }, window: { span: 0, count: 1, retained: 1, from: 1, to: 1 }, retention: '', date: String, dateTime: String })
    const csv = exportCsv(model)
    const [header, ...rows] = strictRecords(csv)
    const context = rows.find((cells) => cells[header.indexOf('Record')] === 'context' && cells[header.indexOf('Series')] === raw)

    assert.deepEqual([model.series[0].ruleNote, model.series[0].assumptions], [stripLabelRefs(note), [standingWords]])
    const exportedNote = context?.[header.indexOf('Note')] || ''
    assert.ok(exportedNote.includes(`"${label}"`) && exportedNote.includes('"Setting"'), 'the registered labels were not quoted')
    noAuthoredMarkup(csv)
  })

  const render = (name, propsData, computed) => new Vue({ ...modules[name].default, components: { ...modules[name].default.components, UiProse: modules[prose].default }, propsData, computed: { ...modules[name].default.computed, ...computed }, ...renderOf(input[name]) })._render()
  const children = (node) => node.children || node.componentOptions?.children || []
  const find = (node, predicate) => predicate(node) ? node : children(node).map((child) => find(child, predicate)).find(Boolean)
  const content = (node) => node.text ?? children(node).map(content).join('')
  const shapeOf = (node) => children(node).reduce((shape, child) => {
    if (child.tag) shape.push([child.tag, child.data?.class, content(child)])
    else if (typeof shape[shape.length - 1] === 'string') shape[shape.length - 1] += child.text
    else shape.push(child.text)

    return shape
  }, [])
  const tooltipNodes = (props) => find(render(tooltip, props), (node) => node.data?.attrs?.role === 'tooltip')

  check('real tooltip renders exact label spans and leaves mixed data in text nodes', () => {
    const authored = `Before [[ui:${label}]], after.`

    assert.deepEqual(shapeOf(tooltipNodes({ prose: authored })), ['Before ', ['span', 'ae-label-ref', label], ', after.'])
    assert.deepEqual(shapeOf(tooltipNodes({ prose: [...parseLabelRefs(authored), { text: raw }] })), ['Before ', ['span', 'ae-label-ref', label], `, after.${raw}`])
    assert.deepEqual(shapeOf(tooltipNodes({ text: raw })), [raw])
  })
  check('real provenance mark projects accessible names and binds notes, assumptions, missing and hidden data', () => {
    const reveal = 'Survey [[ui:y]]'
    const hidden = provenance.unlearnt({ rule: id, hidden: raw, reveal })
    const mixed = provenance.combine({ rule: id, parts: { result, hidden } })
    const tree = render(provenanceMark, { result: mixed })
    const elements = (node) => children(node).filter((child) => child.tag)
    const popover = elements(tree)[0]
    const [noteNode, assumptionsNode, missingNode, hiddenNode] = elements(elements(popover)[0])
    const description = provenance.describeResult(mixed)

    assert.notEqual(tree.data?.attrs?.role, 'img', 'the wrapper must not hide the interactive activator from assistive technology')
    assert.equal(popover.data.attrs.label, description)
    assert.deepEqual(shapeOf(noteNode), ['Note ', ['span', 'ae-label-ref', label], '.'])
    const assumptionShape = shapeOf(assumptionsNode)
    assert.ok(assumptionShape.some((part) => Array.isArray(part) && part[0] === 'span' && part[1] === 'ae-label-ref' && part[2] === 'Setting'), 'missing Setting label binding')
    assert.ok(assumptionShape.some((part) => typeof part === 'string' && part.includes(raw)), 'missing synthetic assumption value')
    assert.ok(shapeOf(missingNode).some((part) => typeof part === 'string' && part.includes(raw)), 'the missing input stays literal')
    assert.ok(hiddenNode && shapeOf(hiddenNode).some((part) => typeof part === 'string' && part.includes(raw) && part.includes(reveal)), 'the hidden input and its reveal stay literal')
    assert.ok(popover.data.attrs.label.includes(reveal), 'the accessible name includes the reveal')
  })
  check('real diagnostic definitions bind to the term of each row', () => {
    const pointers = () => [{ id: 'a', term: 'A', definition: '[[ui:One]]' }, { id: 'b', term: 'B', definition: '[[ui:Two]]' }]
    const tree = render(diagnostics, { seconds: 5, startYear: 2000 }, { pointers })
    const rows = children(find(tree, (node) => node.data?.attrs?.['data-pointers'] === '')).find((node) => node.tag === 'ul')

    assert.deepEqual(children(rows).map((row) => [row.data.attrs['data-pointer'], shapeOf(find(row, (node) => node.data?.attrs?.['data-pointer-definition'] === ''))]), [['a', [['span', 'ae-label-ref', 'One']]], ['b', [['span', 'ae-label-ref', 'Two']]]])
  })
  return checks
}

const runCoverage = async (report) => {
  const sources = originals()
  const baselinePromise = coverageChecks(sources)
  const runFaults = mutating() && process.env.CHECK_SKIP_COVERAGE_MUTATIONS !== '1'
  const tasks = runFaults ? buildFaultTasks(sources) : null
  const width = jobs()
  const faultsPromise = !tasks ? null : width > 1 ? (() => {
    const chunks = chunksOf(tasks.length, Math.min(tasks.length, width))
    return inParallel(chunks, async (chunk) => lastJson(await runChild(__filename, [`--fault-chunk=${chunk.join(',')}`]), FAULT_CHUNK_PREFIX), chunks.length).then((chunkOutcomes) => spread(chunks, chunkOutcomes))
  })() : (async () => {
    const outcomes = []
    for (const task of tasks) outcomes.push(await task())
    return outcomes
  })()
  for (const [name, result] of await baselinePromise) report(name, result)
  for (const [name, result] of await labelRefChecks(sources)) report(name, result)
  if (faultsPromise) {
    for (const outcome of await faultsPromise) {
      if (outcome instanceof Error) throw outcome
      if (outcome.log) console.log(outcome.log)
      report(outcome.checkName, outcome.result)
    }
  }
  console.log(`INFO staged help debt: ${debt.length} entries`)
}
if (require.main === module) {
  const chunkArg = process.argv.find((argument) => argument.startsWith('--fault-chunk='))
  if (chunkArg) {
    wiring = Promise.resolve([])
    const indices = chunkArg.slice('--fault-chunk='.length).split(',').filter(Boolean).map(Number)
    const tasks = buildFaultTasks(originals())
    ;(async () => {
      const outcomes = []
      for (const index of indices) outcomes.push(await tasks[index]())
      console.log(FAULT_CHUNK_PREFIX + JSON.stringify(outcomes))
    })().catch((error) => { console.error(error); process.exitCode = 2 })
  } else {
    let checks = 0
    let failures = 0
    runCoverage((name, result) => { checks++; if (result !== true) failures++; console.log(`${result === true ? 'PASS' : 'FAIL'}  ${name}${result === true ? '' : ': ' + result}`) }).then(() => { console.log(`${checks - failures} of ${checks} checks passed`); process.exitCode = failures ? 1 : 0 }).catch((error) => { console.error(error); process.exitCode = 2 })
  }
}
module.exports = { coverageChecks, runCoverage, runRuntimeCase, runOverviewCases }
