const fs = require('fs')
const path = require('path')
const { runInNewContext } = require('vm')
const acorn = require('acorn')
const assert = require('./lib/bounded-assert')
const { compiledTemplate } = require('./lib/vue-render')
const { loadUtilities } = require('./lib/utilities')
const { mutating } = require('./lib/no-mutations')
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
  footer: /\bpanel-foot\b|data-[\w-]*(?:foot|limits)\b/g,
  tooltip: /<v-tooltip\b/g,
  title: /(?:\s|:|v-bind:)title\s*=/g,
}
// These props render component headings; Vue consumes them rather than emitting a native title.
const TITLE_PROPS = [
  { file: 'layouts/default.vue', tags: ['flyout-panel', 'capability-state', 'wip-notice'], reason: 'Heading of the flyout or visible capability notice.' },
  { file: 'components/help/HelpMarker.vue', tags: ['help-popover'], reason: 'Heading inside the deliberately opened shared popover.' },
  { file: 'components/page/ProvenanceMark.vue', tags: ['help-popover'], reason: 'Heading inside the provenance popover.' },
]
const FIRST_OR_SECOND_PERSON = /\b(?:me|my|myself|we|our|ours|ourselves|us|you|your|yours|yourself|yourselves)\b|\bmine\b(?=\s*(?:[.,;:!?)]|$))/i
const FIRST_PERSON_I = /\bI(?:['’](?:m|ll|ve|d))?\b/
const CODE = /\b(?:FCT|DIM|VIR)_\w+|`[^`]*`|\b(?:2\.[67]|3\.[0-2])(?:\.\d+|\.x)?\b|\b[a-z]+[A-Za-z]*\.[a-z][A-Za-z]+\b|\b[A-Z][a-z]+[A-Z][A-Za-z]+\b|\b[A-Z]{2,}_[A-Z_]+\b|[A-Za-z-]+\.js\b/
const proseProblem = (text) => (FIRST_OR_SECOND_PERSON.exec(text) || FIRST_PERSON_I.exec(text) || CODE.exec(text) || [])[0]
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
const routeFor = (key) => key === 'empires' ? '/' : `/${key}`
const pageFor = (key) => `pages/${key === 'empires' ? 'index' : key}.vue`
const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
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
  const leaves = []
  const names = new Set()
  const bind = (pattern) => {
    if (pattern.type === 'Identifier') { names.add(pattern.name); return true }
    if (pattern.type === 'ObjectPattern') return pattern.properties.every((property) => property.type === 'Property' && !property.computed && bind(property.value))
    if (pattern.type === 'ArrayPattern') return pattern.elements.every((item) => !item || bind(item))
    return false
  }
  const failure = (bad, reason) => ({ bad, reason, leaves: [] })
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
    if (!keys.includes('body') || keys.some((key) => !['body', 'detail'].includes(key)) || new Set(keys).size !== keys.length) { reject(value, 'selector return requires body and optional detail only'); return }
    for (const property of value.properties) {
      if (property.method || literal(property.value) === undefined) reject(property.value, `selector ${keyOf(property)} must be a copy literal`)
      else leaves.push({ node: property.value, field: keyOf(property) })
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
  return bad || { leaves }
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
  const store = new Vuex.Store({ modules: { guide: { namespaced: true, ...guide } } })
  const vm = { $store: store, $root: { $store: store }, guideTopics: finances.FINANCE_TOPICS, guideState: {}, guideOwner: 'runtime-fixture', $route: { path: '/finances' } }
  return { Vue, registration, mixin, finances, minerals, settings, store, vm }
}
const readTopics = (store) => ({
  topics: store.getters['guide/topics'],
  topicIndex: store.getters['guide/topicIndex'],
  currentTopic: store.getters['guide/currentTopic'],
  cards: store.getters['guide/cards'],
})
const snapshot = (store) => JSON.stringify({ state: store.state.guide, getters: readTopics(store) })
const runtimeLine = (value) => console.log('RUNTIME_CASE ' + JSON.stringify(value))
const runRuntimeCase = async ({ row = 'probe', origin = 'reviewer', expression, expected = 'refusal', context = null }) => {
  const ctx = context || await runtimeContext()
  const { registration, mixin, store, vm } = ctx
  vm.guideTopics = ctx.finances.FINANCE_TOPICS
  vm.$route.path = '/finances'
  mixin.methods.registerGuideTopics.call(vm)
  const before = snapshot(store)
  const list = store.state.guide.topics
  const memory = store.state.guide.memory
  const diagnostics = []
  const error = console.error
  let thrown = null
  console.error = (...args) => diagnostics.push(args)
  try {
    try { runInNewContext(`(function (payload) { "use strict"; ${expression} }).call(vm, vm.payload)`, { vm }) } catch (failure) { thrown = failure }
  } finally { console.error = error }
  const unchanged = before === snapshot(store) && list === store.state.guide.topics && memory === store.state.guide.memory
  const codes = diagnostics.map((args) => args[0])
  const observed = { codes, threw: thrown ? `${thrown.name}: ${thrown.message}` : null, committing: store._committing }
  runtimeLine({ row, origin, expression, expected, observed, unchanged })
  assert.ok(unchanged, `${row}: state, memory, revision, selection and getter copy stay unchanged`)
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
  assert.equal(store.state.guide.topics, registration.NONE, `${row}: current owner still clears after the attempt`)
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
      registration.publishTopics(store, { source: finances.FINANCE_TOPICS, state: {}, owner: vm.guideOwner, key })
      assert.equal(JSON.stringify(store.getters['guide/topics'].slice(0, 1)), pristine.get(key), `${key}: mixin path retains admitted overview copy`)
      registration.publishOverview(store, { owner: vm.guideOwner, key, topics: [{ body: 'VIR_SECRET' }] })
      const admitted = store.getters['guide/topics']
      assert.equal(JSON.stringify(admitted), pristine.get(key), `${key}: fallback path retains admitted overview copy`)
      registration.publishOverview(store, { owner: vm.guideOwner, key })
      assert.equal(store.getters['guide/topics'], admitted, `${key}: fallback reuses the load-time definition`)
    }
    assert.equal(diagnostics.length, 0, 'failed writes do not poison legitimate publication')
    const forged = glossary.overviewTopicsFor('/finances')
    forged[0].cards[0].body = 'VIR_SECRET'
    store.state.guide.topics = forged
    for (let i = 0; i < 2; i++) assert.deepEqual(readTopics(store), { topics: [], topicIndex: 0, currentTopic: null, cards: [] })
    assert.deepEqual(diagnostics.map((args) => args[0]), [registration.GUIDE_UNAUTHORIZED_PUBLICATION])
    runtimeLine({ row: 'R15', origin: 'S0-R6', expression: 'forged overview list assigned to state; all four topic getters read twice', expected: 'no forged copy; one read refusal', observed: { codes: diagnostics.map((args) => args[0]), reads: 8, committing: store._committing }, unchanged: 'admitted getter copy protected' })
    registration.publishOverview(store, { owner: vm.guideOwner, key: '/finances' })
    assert.equal(JSON.stringify(store.getters['guide/topics']), pristine.get('/finances'))
    store.commit('guide/clearTopics', vm.guideOwner)
    assert.equal(store.getters['guide/topics'], registration.NONE)
    assert.equal(diagnostics.length, 1)
  } finally { console.error = error }
  vm.generatedOverview = glossary.overviewTopicsFor('/finances')
  await runRuntimeCase({ row: 'R16', origin: 'S0-R6', expression: 'this.guideTopics = this.generatedOverview; this.register()', expected: 'registrar error', context: ctx })
  return ctx
}
const wiringProblems = async () => {
  try {
    const ctx = await runtimeContext()
    const { Vue, registration, mixin, store, vm, finances, minerals, settings } = ctx
    const diagnostics = []
    const error = console.error
    console.error = (...args) => diagnostics.push(args)
    try {
      assert.deepEqual(readTopics(store), { topics: [], topicIndex: 0, currentTopic: null, cards: [] })
      for (const [key, source] of [['finances', finances.FINANCE_TOPICS], ['minerals', minerals.MINERAL_TOPICS], ['settings', settings.SETTINGS_TOPICS]]) {
        vm.guideTopics = source
        vm.$route.path = `/${key}`
        mixin.methods.registerGuideTopics.call(vm)
        for (const topic of source) {
          const delivered = store.getters['guide/topics'].find(({ id }) => id === topic.id)
          if (topic.id === `${key}.overview`) continue
          assert.deepEqual(delivered, topic)
          store.commit('guide/setTopicId', topic.id)
          assert.deepEqual(store.getters['guide/cards'], topic.cards)
        }
        assert.ok(Object.isFrozen(store.state.guide.topics))
      }
      store.commit('guide/clearTopics', vm.guideOwner)
      assert.equal(store.state.guide.topics, registration.NONE)
      readTopics(store)
      assert.equal(diagnostics.length, 0, 'initial, legitimate and cleared lists are readable without refusal')
    } finally { console.error = error }

    const payload = "{ topics: [], owner: this, key: '/finances' }"
    for (const [row, origin, expression] of [
      ['R1', 'terra-s0r3-bypass.cjs:11', `this.$store.commit('guide/' + 'setTopics', ${payload})`],
      ['R2', 'terra-s0r3-admission.cjs:10', `this.$store['commit']('guide/setTopics', ${payload})`],
      ['R3', 'terra-s0r4-extra.cjs:9; Sol', `this.$store['com' + 'mit']('guide/setTopics', ${payload})`],
      ['R4', 'terra-s0r4-extra.cjs:10', `this['$sto' + 're'].commit('guide/setTopics', ${payload})`],
      ['R5', 'Sol', `const target = this.$store; target.commit('guide/setTopics', ${payload})`],
      ['R6', 'council', "this.$store._mutations['guide/setTopics'][0](payload)"],
    ]) {
      vm.payload = { topics: [], owner: vm, key: '/finances' }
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

    vm.guideTopics = minerals.MINERAL_TOPICS
    vm.$route.path = '/minerals'
    mixin.methods.registerGuideTopics.call(vm)
    store.commit('guide/setTopicId', 'minerals.cmc')
    const admitted = vm.guideTopics[0].cards[0].body
    const storedLiteral = vm.guideTopics[1].cards[0].body
    const before = snapshot(store)
    const typeErrors = []
    for (const expression of ["this.guideTopics[0].cards[0].body = 'VIR_SECRET'", "this.$store.getters['guide/cards'][0].body = 'VIR_SECRET'"]) {
      try { runInNewContext(`(function () { "use strict"; ${expression} }).call(vm)`, { vm }) } catch (failure) { typeErrors.push(failure.name) }
    }
    mixin.methods.registerGuideTopics.call(vm)
    const unchanged = before === snapshot(store) && vm.guideTopics[0].cards[0].body === admitted && store.getters['guide/cards'][0].body === storedLiteral
    runtimeLine({ row: 'R9', origin: 'terra-s0r4-extra.cjs:11; council', expression: "this.guideTopics[0].cards[0].body = 'VIR_SECRET'; stored card body write; republish", expected: 'admitted literals unchanged', observed: { typeErrors, definition: vm.guideTopics[0].cards[0].body, stored: store.getters['guide/cards'][0].body }, unchanged })
    assert.ok(unchanged, 'R9: both frozen copy surfaces retain the admitted literal')

    const readDiagnostics = []
    console.error = (...args) => readDiagnostics.push(args)
    try {
      store.state.guide.topics = [{ id: 'minerals.forged', title: 'VIR_SECRET', cards: [{ title: 'Forged', body: 'VIR_SECRET' }] }]
      for (let i = 0; i < 2; i++) assert.deepEqual(readTopics(store), { topics: [], topicIndex: 0, currentTopic: null, cards: [] })
      assert.deepEqual(readDiagnostics.map((args) => args[0]), [registration.GUIDE_UNAUTHORIZED_PUBLICATION])
      mixin.methods.registerGuideTopics.call(vm)
      assert.equal(store.getters['guide/cards'][0].body, storedLiteral)
      store.commit('guide/clearTopics', vm.guideOwner)
      readTopics(store)
      assert.equal(readDiagnostics.length, 1)
    } finally { console.error = error }
    runtimeLine({ row: 'R10', origin: 'council', expression: 'this.$store.state.guide.topics = [<forged topic with VIR_SECRET>]; all four topic getters read twice', expected: 'no forged copy; one read refusal; legitimate publication and clear readable', observed: { codes: readDiagnostics.map((args) => args[0]), reads: 8, committing: store._committing }, unchanged: 'admitted getter copy protected' })
    await runOverviewCases(ctx)

    let calls = 0
    const selector = (s) => { calls++; return s.nested.ready ? { body: 'Ready copy.', detail: 'Ready detail.' } : { body: 'Waiting copy.' } }
    const source = registration.admitTopics('finances', [{ id: 'finances.fixture', title: 'Fixture', subtitle: 'State fixture.', cards: [{ title: 'State card', anchor: 'finances.fixture', state: selector }, { title: 'Static card', body: 'Static copy.', detail: 'Static detail.' }] }])
    assert.equal(mixin.watch.guideTopics, 'registerGuideTopics')
    assert.equal(mixin.watch['$route.path'], 'registerGuideTopics')
    assert.deepEqual(mixin.watch.guideState, { handler: 'registerGuideTopics', deep: true })
    assert.ok(!mixin.computed || !Object.prototype.hasOwnProperty.call(mixin.computed, 'resolvedGuideTopics'))
    const reactive = new Vue({ mixins: [mixin], store, data: () => ({ guideTopics: source, guideState: { nested: { ready: true } } }), beforeCreate () { this.$route = { path: '/finances' } } })
    for (const ready of [true, false]) {
      const before = calls
      if (ready) reactive.registerGuideTopics()
      else { reactive.guideState.nested.ready = false; await Vue.nextTick() }
      assert.equal(calls, before + 1, 'one resolution per nested state change')
      const card = store.getters['guide/topics'].find(({ id }) => id === 'finances.fixture').cards[0]
      assert.deepEqual(card, ready ? { title: 'State card', anchor: 'finances.fixture', body: 'Ready copy.', detail: 'Ready detail.' } : { title: 'State card', anchor: 'finances.fixture', body: 'Waiting copy.' })
      assert.ok(!Object.prototype.hasOwnProperty.call(card, 'state'))
      assert.equal(source[0].cards[0].state, selector)
      assert.ok(!Object.prototype.hasOwnProperty.call(source[0].cards[0], 'body'))
    }
    reactive.$destroy()
    registration.publishOverview(store, { owner: 'overview', key: '/finances', topics: [{ body: 'VIR_SECRET' }] })
    assert.deepEqual(store.getters['guide/topics'].map(({ id }) => id), ['finances.overview'])
    store.commit('guide/clearTopics', 'overview')
    assert.equal(store.getters['guide/topics'], registration.NONE)
    vm.guideTopics = finances.FINANCE_TOPICS
    vm.$route.path = '/finances'
    mixin.methods.registerGuideTopics.call(vm)
    assert.deepEqual(store.getters['guide/topics'].slice(1), finances.FINANCE_TOPICS)
    assert.equal(store._committing, false)
    return []
  } catch (error) { return [`registration/mixin/store: ${error.message}`] }
}
let wiring
const coverageChecks = async (sources = originals(), allowances = debt) => {
  const results = []
  const add = (name, problems) => results.push([name, problems.length ? problems.join('\n') : true])
  const readable = new Map()
  const prose = new Map()
  const anchors = new Map()
  const bodies = new Map()
  const leaves = new Map()
  const records = new Map(Object.entries(sources).filter(([file]) => /\.(?:vue|js)$/.test(file)).map(([file, source]) => [file, scriptOf(file, source)]))
  const fail = (record, node, field, reason) => readable.set(`${record.file}:${node.start}`, `${location(record, node)} ${field}: ${JSON.stringify(textOf(record, node))}: ${reason}`)
  const copy = (record, node, field) => {
    const text = literal(node)
    if (text === undefined) { fail(record, node, field, `unreadable ${node.type}; expected a copy literal`); return }
    leaves.set(`${record.file}:${node.start}`, { record, node, field, text })
    if (field.endsWith('.body') && !text.trim()) bodies.set(`${record.file}:${node.start}`, `${location(record, node)} ${field}: body is empty`)
  }
  const fields = (record, node, field, allowed, required) => {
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
  const arrays = new Map()
  const topicArray = (record, node, field) => {
    const cacheKey = `${record.file}:${node.start}`
    if (arrays.has(cacheKey)) return arrays.get(cacheKey)
    const topics = []
    arrays.set(cacheKey, topics)
    for (const [index, item] of node.elements.entries()) {
      const at = `${field}[${index}]`
      if (!item) { fail(record, node, at, 'array hole'); continue }
      const topic = fields(record, item, at, ['id', 'title', 'subtitle', 'cards', 'terms'], ['id', 'title', 'subtitle', 'cards'])
      if (!topic) continue
      const descriptor = { record, node: item, id: literal(topic.get('id')), idNode: topic.get('id'), cards: [] }
      topics.push(descriptor)
      if (!descriptor.id) fail(record, topic.get('id') || item, `${at}.id`, 'expected a nonempty literal topic id')
      for (const key of ['title', 'subtitle']) if (topic.has(key)) copy(record, topic.get(key), `${at}.${key}`)
      if (topic.has('terms')) {
        const terms = topic.get('terms')
        if (terms.type !== 'ArrayExpression' || terms.elements.some((term) => !literal(term))) fail(record, terms, `${at}.terms`, 'expected literal term ids')
      }
      const cards = topic.get('cards')
      if (!cards) continue
      if (cards.type !== 'ArrayExpression' || !cards.elements.length) { fail(record, cards, `${at}.cards`, 'expected a nonempty array literal'); continue }
      for (const [cardIndex, item] of cards.elements.entries()) {
        const atCard = `${at}.cards[${cardIndex}]`
        if (!item) { fail(record, cards, atCard, 'array hole'); continue }
        const card = fields(record, item, atCard, ['title', 'body', 'detail', 'anchor', 'state'], ['title'])
        if (!card) continue
        const entry = { record, node: item, title: literal(card.get('title')), anchor: literal(card.get('anchor')), anchorNode: card.get('anchor') }
        descriptor.cards.push(entry)
        if (card.has('title')) copy(record, card.get('title'), `${atCard}.title`)
        if (card.has('anchor') && !entry.anchor) fail(record, card.get('anchor'), `${atCard}.anchor`, 'expected a nonempty literal anchor id')
        if (card.has('body') === card.has('state') || (card.has('detail') && !card.has('body'))) { fail(record, item, atCard, 'exactly one of body or state; detail only beside body'); continue }
        if (card.has('state')) {
          const state = card.get('state')
          const admitted = admitSelector(state)
          if (admitted.bad) fail(record, state, atCard, `${admitted.reason}: ${admitted.bad.type} ${textOf(record, admitted.bad)}`)
          else for (const [branch, leaf] of admitted.leaves.entries()) copy(record, leaf.node, `${atCard}.state.branch[${branch}].${leaf.field}`)
        } else {
          for (const key of ['body', 'detail']) if (card.has(key)) copy(record, card.get(key), `${atCard}.${key}`)
        }
      }
    }
    return topics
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
  const declarations = new Map()
  const notices = []
  const content = []
  for (const [file, record] of records) {
    if (!contentFile(file)) continue
    const before = readable.size
    const admittedExports = []
    const declared = new Map()
    declarations.set(file, declared)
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
          else if (literal(init.arguments[0]) !== path.posix.basename(file, '.js')) anchors.set(`${file}:sourceKey`, `${location(record, init.arguments[0])} ${name}: sourceKey must equal page key ${path.posix.basename(file, '.js')}`)
        } else if (node && node.type === 'ObjectExpression' && construction(record, init, 'freezeContent') && init.arguments.length === 1) {
          const noticeMap = node.properties.every((property) => keyOf(property) && !property.method && literal(property.value) !== undefined)
          for (const property of node.properties) {
            const key = keyOf(property)
            if (!key) { fail(record, property, name, 'map keys must be literal'); continue }
            if (noticeMap) {
              copy(record, property.value, `${name}.${key}`)
              notices.push(literal(property.value))
            } else {
              const entry = fields(record, property.value, `${name}.${key}`, ['component', 'reason'], ['component', 'reason'])
              if (entry) declared.set(key, { component: literal(entry.get('component')), reason: literal(entry.get('reason')), node: property })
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
    visit(record.ast, (node) => {
      if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type) && node.source) {
        const target = targetOf(file, node.source.value)
        if (target === protectedModules[0] && !contentFile(file)) {
          if (node.type !== 'ImportDeclaration' || !node.specifiers.length || node.specifiers.some((item) => item.type !== 'ImportSpecifier' || !allow(file).includes(item.imported.name))) fail(record, node.source, 'module.acquisition', 'registration imports are confined by export name to content modules and trusted adapters; re-exports are forbidden')
        }
        if (target === protectedModules[1] && file !== registrationFile) fail(record, node.source, 'module.acquisition', 'only the registration module imports the guide resolver')
        if (target === 'utilities/glossary' && node.specifiers && node.specifiers.some((item) => item.type !== 'ImportSpecifier' || ['overviewTopicsFor', 'helpFor'].includes(item.imported.name)) && ![registrationFile, 'components/page/SectionNav.vue'].includes(file)) fail(record, node.source, 'module.acquisition', 'overview/help generators are imported only by registration and the display-only SectionNav')
      }
      if (node.type === 'ImportExpression') {
        if (node.source.type !== 'Literal' || typeof node.source.value !== 'string') fail(record, node.source, 'module.acquisition', 'non-literal import() cannot prove registration confinement')
        else if (protectedModules.includes(targetOf(file, node.source.value))) fail(record, node.source, 'module.acquisition', 'protected guide modules require confined named declaration imports')
      }
      if (node.type === 'CallExpression' && same(node.callee, 'import.meta.glob')) {
        const input = node.arguments[0]
        const globs = input && input.type === 'ArrayExpression' ? input.elements : [input]
        if (globs.some((value) => !value || value.type !== 'Literal' || typeof value.value !== 'string')) { fail(record, input || node, 'module.acquisition', 'import.meta.glob requires literal patterns proving guide module confinement'); return }
        const patterns = globs.map((value) => ({ exclude: value.value.startsWith('!'), pattern: targetOf(file, value.value.replace(/^!/, '')) }))
        for (const target of protectedModules) {
          const matches = ({ pattern }) => new (require('bun').Glob)(pattern).match(target) || new (require('bun').Glob)(pattern).match(`${target}.js`)
          if (patterns.some((item) => !item.exclude && matches(item)) && !patterns.some((item) => item.exclude && matches(item))) { fail(record, input, 'module.acquisition', 'import.meta.glob reaches a protected guide module'); break }
        }
      }
    })
  }
  const registered = new Map()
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
      const topics = topicArray(result.record, result.node, 'guideTopics')
      registered.set(file, [...(registered.get(file) || []), ...topics])
    })
  }
  const utilitySources = Object.fromEntries(Object.entries(sources).filter(([file]) => file.startsWith('utilities/') && file.endsWith('.js')).map(([file, source]) => [file.slice('utilities/'.length, -3), source]))
  for (const { record, exports } of content) {
    let delivered
    try {
      delivered = (await loadUtilities([record.file.slice('utilities/'.length, -3)], { sources: utilitySources }))[record.file.slice('utilities/'.length, -3)]
    } catch (error) {
      fail(record, record.ast, 'exports', `content import failed; no delivered value: ${error.message}`)
      continue
    }
    const display = (value) => {
      try { return typeof value === 'function' ? Function.prototype.toString.call(value) : JSON.stringify(value) ?? String(value) } catch (_) { return `<${typeof value}>` }
    }
    const compare = (node, value, field) => {
      node = unwrap(node)
      const mismatch = (reason) => fail(record, node, field, `${reason}; delivered ${display(value)}`)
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
        if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) fail(record, child, at, 'delivered accessor is not an immutable literal value')
        else compare(child, descriptor.value, at)
      }
    }
    for (const [name, node] of exports) compare(node, delivered[name], name)
  }
  const fallback = records.get('components/page/SectionNav.vue')
  if (fallback) {
    const rootNode = returnRoot(valueOf(valueOf(fallback.options, 'computed'), 'pageGuide'))
    if (!rootNode || !same(rootNode, 'overviewTopicsFor(this.$route.path)')) fail(fallback, rootNode || fallback.options, 'pageGuide', 'fallback topics must be overviewTopicsFor output')
    const method = valueOf(valueOf(fallback.options, 'methods'), 'registerFallbackGuide')
    const expected = expression("function () { if (this.$store.state.guide.key !== this.$route.path) publishOverview(this.$store, { owner: 'page-overview', key: this.$route.path }) }")
    if (!method || shape(method.body) !== shape(expected.body)) fail(fallback, method || fallback.options, 'registerFallbackGuide', 'fallback publishes only through publishOverview')
  }
  const sink = records.get('store/guide.js')
  if (sink) {
    const mutations = (sink.bindings.get('mutations') || {}).node
    const setTopics = valueOf(mutations, 'setTopics')
    const guard = expression('function (state, payload) { if (!consume(payload)) { refuse(payload); return } }')
    if (!setTopics || setTopics.params.length !== 2 || setTopics.params[0].name !== 'state' || setTopics.params[1].name !== 'payload' || shape(setTopics.body.body[0]) !== shape(guard.body.body[0])) fail(sink, setTopics || sink.ast, 'setTopics', 'raw payload and first-statement consume/refuse guard are required')
    for (const mutation of mutations ? mutations.properties : []) {
      visit(mutation.value.body, (node) => {
        if (node.type === 'AssignmentExpression' && same(node.left, 'state.topics')) {
          const name = keyOf(mutation)
          if (!(name === 'setTopics' && same(node.right, 'topics')) && !(name === 'clearTopics' && same(node.right, 'NONE'))) fail(sink, node, name, 'only setTopics writes admitted topic copy; clearTopics assigns only NONE')
        }
        if (keyOf(mutation) !== 'setTopics' && node.type === 'MemberExpression' && same(node, 'payload.topics')) fail(sink, node, keyOf(mutation), 'only setTopics may read payload.topics')
      })
    }
  }
  const legacy = []
  const remaining = new Map()
  const sites = new Map()
  const graphs = new Map()
  const templates = new Map()
  for (const [file, source] of Object.entries(sources).filter(([file]) => file.endsWith('.vue'))) {
    const match = /<template[^>]*>([\s\S]*?)<\/template>\s*(?:<script|<style|$)/.exec(source)
    const template = match ? match[1] : source.split('<script')[0]
    templates.set(file, template)
    for (const [tag] of template.matchAll(/<help-tooltip\b[^>]*>/g)) {
      if (/(?:open|close)-delay\s*=/.test(tag)) legacy.push(`${file}: per-caller tooltip delay overrides the shared policy`)
      const literal = /\btext="([^"]*)"/.exec(tag)
      if (literal && literal[1].length > 240) legacy.push(`${file}: review long tooltip text (${literal[1].length} characters); use the popover rather than truncating it`)
    }
    for (const [pattern, expression] of Object.entries(patterns)) {
      if (pattern === 'tooltip' && file === 'components/help/HelpTooltip.vue') continue
      const headingTags = (TITLE_PROPS.find((entry) => entry.file === file) || { tags: [] }).tags
      const counted = pattern === 'title' ? template.replace(/<([\w-]+)\b[^>]*>/g, (tag, name) => headingTags.includes(name) ? '' : tag) : template
      const count = [...counted.matchAll(expression)].length
      const allowed = allowances.find((item) => item.file === file && item.pattern === pattern)
      remaining.set(`${file}:${pattern}`, count)
      if (count > (allowed ? allowed.count : 0)) legacy.push(`${file}: ${pattern} ${count}, allowed ${allowed ? allowed.count : 0}`)
    }
    const record = records.get(file)
    const rawRecord = { file, source, code: source, offset: 0 }
    for (const token of template.matchAll(/data-guide-anchor/g)) {
      const start = source.indexOf(template) + token.index
      fail(rawRecord, { start, end: start + token[0].length }, 'binding', 'data-guide-anchor is forbidden in authored templates')
    }
    const offsets = new Map()
    for (const tag of template.matchAll(/<[A-Za-z][\w-]*\b(?:"[^"]*"|'[^']*'|[^'">])*>/g)) {
      for (const attribute of tag[0].matchAll(/([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        const key = `${attribute[1]}:${attribute[2] ?? attribute[3] ?? attribute[4] ?? ''}`
        const start = source.indexOf(template) + tag.index + attribute.index
        offsets.set(key, [...(offsets.get(key) || []), { start, end: start + attribute[0].length }])
      }
    }
    const all = new Map()
    const components = valueOf(record.options, 'components')
    for (const property of components && components.type === 'ObjectExpression' ? components.properties : []) {
      const local = property.value && property.value.type === 'Identifier' ? record.imports.get(property.value.name) : null
      const target = local && local.from.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(file), local.from)) : null
      if (keyOf(property)) all.set(kebab(keyOf(property)), target)
    }
    const used = new Set()
    const dynamicEdges = []
    const seen = new Set()
    const nodes = (node) => {
      if (!node || seen.has(node)) return
      seen.add(node)
      if (node.tag === 'component' && Object.keys(node.attrsMap || {}).some((name) => name === ':is' || name === 'v-bind:is')) dynamicEdges.push(`${file}: unresolved dynamic render edge <component :is>`)
      if (node.tag) used.add(kebab(node.tag))
      for (const [name, value] of Object.entries(node.attrsMap || {})) {
        if (!/v-guide-anchor/.test(name)) continue
        const at = (offsets.get(`${name}:${value}`) || []).shift() || { start: source.indexOf(template), end: source.indexOf(template) }
        let id
        try {
          const ast = parse(`(${value})`)
          const expression = ast.body[0].expression
          if (name === 'v-guide-anchor' && expression.type === 'Literal' && typeof expression.value === 'string' && expression.value) id = expression.value
        } catch (_) {}
        if (!id) { fail(rawRecord, at, 'binding', `unreadable binding ${name}=${JSON.stringify(value)}; expected one string Literal with no argument or modifier`); continue }
        sites.set(id, [...(sites.get(id) || []), { file, at, location: location(rawRecord, at) }])
      }
      for (const child of node.children || []) nodes(child)
      for (const condition of node.ifConditions || []) nodes(condition.block)
      for (const slot of Object.values(node.scopedSlots || {})) nodes(slot)
    }
    // The inert wrapper keeps every authored root visible in mutation fixtures too.
    nodes(compiledTemplate(`<template><div>${template}</div></template>`).ast)
    graphs.set(file, { all, used, dynamicEdges })
  }
  for (const entry of [...allowances, ...TITLE_PROPS]) {
    if (typeof entry.reason !== 'string' || !entry.reason.trim()) legacy.push(`${entry.file}: every allowance requires a nonempty reason`)
    if (entry.pattern && !remaining.get(`${entry.file}:${entry.pattern}`)) legacy.push(`${entry.file}: drained ${entry.pattern} allowance must be removed`)
  }
  const reach = (page) => {
    const found = new Set()
    const unresolved = []
    const visit = (file) => {
      if (found.has(file)) return
      found.add(file)
      const graph = graphs.get(file)
      if (!graph) return
      unresolved.push(...graph.dynamicEdges)
      for (const tag of graph.used) {
        if (!graph.all.has(tag)) continue
        const target = graph.all.get(tag)
        if (!target || !graphs.has(target)) unresolved.push(`${file}: unresolved render edge <${tag}>`)
        else visit(target)
      }
    }
    visit(page)
    return { found, unresolved }
  }
  const missingEdge = (page, target, seen = new Set()) => {
    if (seen.has(page)) return null
    seen.add(page)
    const graph = graphs.get(page)
    if (!graph) return null
    for (const [tag, file] of graph.all) {
      const suffix = file === target ? target : file && missingEdge(file, target, seen)
      if (suffix) return !graph.used.has(tag) ? `${page} missing tag edge <${tag}> -> ${file}` : suffix
    }
    return null
  }
  const references = new Map()
  for (const [page, topics] of registered) {
    const key = pageKey(page)
    const ids = new Set()
    for (const topic of topics) {
      if (topic.id && (!topic.id.startsWith(`${key}.`) || topic.id.length === key.length + 1 || ids.has(topic.id))) anchors.set(`${page}:${topic.idNode.start}`, `${page}: topic ${topic.id}: page key ${key} for route ${routeFor(key)}${ids.has(topic.id) ? ', duplicate topic id' : ', prefix mismatch'}`)
      ids.add(topic.id)
      for (const card of topic.cards) {
        if (!card.anchor) continue
        const at = `${card.record.file}:${card.anchorNode.start}:${page}`
        const label = `${card.record.file}: card ${JSON.stringify(card.title)} ${card.anchor}`
        if (!card.anchor.startsWith(`${key}.`) || card.anchor.length === key.length + 1) { anchors.set(at, `${label}: prefix mismatch for ${page}, route ${routeFor(key)}, page key ${key}`); continue }
        references.set(card.anchor, [...(references.get(card.anchor) || []), page])
        const declared = declarations.get(card.record.file)
        if (declared) {
          const declaration = declared.get(card.anchor)
          if (!declaration || !declaration.component || !declaration.reason || !declaration.reason.trim()) { anchors.set(at, `${label}: missing component declaration or nonempty conditional reason`); continue }
          const owners = sites.get(card.anchor) || []
          if (owners.length === 1 && owners[0].file !== declaration.component) { anchors.set(at, `${label}: site ${owners[0].file}, wrong declaration ${declaration.component}`); continue }
        }
        const owners = sites.get(card.anchor) || []
        if (!owners.length) anchors.set(at, `${label}: ${page}: card names a missing element`)
        else if (owners.length === 1 && !reach(page).found.has(owners[0].file)) anchors.set(at, `${label}: ${page}: component ${owners[0].file}: ${missingEdge(page, owners[0].file) || `${page} missing registered tag edge to ${owners[0].file}`}`)
      }
    }
  }
  for (const [id, owners] of sites) {
    const key = id.split('.')[0]
    const page = pageFor(key)
    const reached = reach(page)
    const mismatches = owners.filter(({ file }) => /^pages\//.test(file) && file !== page).map(({ file }) => `${file}: route ${routeFor(pageKey(file))}/key ${key} mismatch (owner ${routeFor(key)})`)
    if (owners.length !== 1) anchors.set(`site:${id}`, `${id}: duplicate sites ${owners.map(({ location }) => location).join(', ')}${mismatches.length ? ': ' + mismatches.join(', ') : ''}`)
    else if (!sources[page] || !id.includes('.') || mismatches.length) anchors.set(`site:${id}`, `${owners[0].location}: ${id}: ${mismatches.join(', ') || `unknown page key ${key}`}`)
    else if (!reached.found.has(owners[0].file) && !references.has(id)) anchors.set(`site:${id}`, `${id}: ${page}: component ${owners[0].file}: ${missingEdge(page, owners[0].file) || `${page} missing registered tag edge to ${owners[0].file}`}`)
    else if (!(references.get(id) || []).includes(page)) anchors.set(`site:${id}`, `${owners[0].location}: ${id}: element has no guide card on ${page}`)
    for (const problem of reached.unresolved) anchors.set(`edge:${problem}`, problem)
  }
  const duplicate = []
  const footerTexts = [...templates.values()].flatMap((source) => [...source.matchAll(/<div[^>]*class="[^"]*\bpanel-foot\b[^"]*"[^>]*>([\s\S]*?)<\/div>/g)].map(([, text]) => text.replace(/<[^>]*>/g, '').trim()))
  for (const [key, leaf] of leaves) {
    const { record, node, field, text } = leaf
    const problem = proseProblem(text)
    if (problem) prose.set(key, `${location(record, node)} ${field}: ${JSON.stringify(problem)} in ${JSON.stringify(text)}`)
    if (/\.(?:body|detail)$/.test(field) && [...footerTexts, ...notices].includes(text)) duplicate.push(`${location(record, node)} ${field}: duplicated footer or visible notice`)
  }
  const modules = await loadUtilities(['glossary', 'navigation'], { sources: utilitySources })
  const overview = overviewAdmission(records.get('utilities/glossary.js'))
  if (!overview.length) {
    for (const { route, planned } of modules.navigation.PAGES) {
      const topics = modules.glossary.overviewTopicsFor(route)
      if (!planned && (!topics.length || topics.some(({ cards }) => !cards.length || cards.some(({ body }) => typeof body !== 'string' || !body.trim())))) overview.push(route)
      for (const [index, topic] of topics.entries()) {
        const entries = [['title', topic.title], ['subtitle', topic.subtitle], ...topic.cards.flatMap((card, cardIndex) => ['title', 'body', 'detail'].filter((key) => card[key] !== undefined).map((key) => [`cards[${cardIndex}].${key}`, card[key]]))]
        for (const [field, text] of entries) {
          const problem = proseProblem(text)
          if (problem) overview.push(`utilities/glossary.js overviewTopicsFor ${route}[${index}].${field}: ${JSON.stringify(problem)} in ${JSON.stringify(text)}`)
        }
      }
    }
  }
  add('legacy help patterns have only explicit staged debt', legacy)
  const tooltip = sources['components/help/HelpTooltip.vue']
  add('tooltip policy is centralized at 350 ms open 120 ms close and 320 px with top placement', /openDelay:\s*\{[^}]*default:\s*350\b/.test(tooltip) && /closeDelay:\s*\{[^}]*default:\s*120\b/.test(tooltip) && /maxWidth:\s*\{[^}]*default:\s*320\b/.test(tooltip) && /placement:\s*\{[^}]*default:\s*'top'/.test(tooltip) ? [] : ['shared tooltip defaults differ from the frozen contract'])
  add('every navigation page has a guide topic', overview)
  add('topic anchors resolve in their owning component with conditional reasons', [...anchors.values()])
  add('guide prose retains the footer content policy', [...prose.values()])
  if (!wiring) wiring = wiringProblems()
  add('state-dependent guide factories cover populated empty filtered-empty insufficient-data unavailable', [...bodies.values(), ...await wiring])
  add('guide explanations are not duplicated footer or visible-limit sentences', duplicate)
  add('guide copy and bindings are statically readable', [...readable.values()])
  return results
}

const FAULTS = [
  ['a footer returns', 'pages/finances.vue', '<template>', '<template><div class="panel-foot">Legacy instructions</div>', 'legacy help patterns'],
  ['a raw tooltip returns', 'pages/finances.vue', '<template>', '<template><v-tooltip>Legacy explanation</v-tooltip>', 'legacy help patterns'],
  ['an anchor dangles', 'pages/finances.vue', 'v-guide-anchor="\'finances.sources\'"', '', 'topic anchors'],
  ['a page loses its topic', 'utilities/glossary.js', 'if (!page || page.planned) return []', "if (!page || page.planned || route === '/finances') return []", 'every navigation page'],
  ['guide prose names game code', 'utilities/guide/finances.js', 'Compare each scenario', 'Specimen.ForbiddenCall() Compare each scenario', 'guide prose'],
  ['an element has no guide card', 'pages/finances.vue', '<template>', '<template><div v-guide-anchor="\'finances.unused\'"></div>', 'topic anchors'],
  ['guide prose names a virtual table', 'utilities/guide/finances.js', 'Compare each scenario', 'VIR_SECRET Compare each scenario', 'guide prose'],
  ['guide prose contains a code span', 'utilities/guide/finances.js', 'Compare each scenario', '`secret` Compare each scenario', 'guide prose'],
]
const runCoverage = async (report) => {
  const sources = originals()
  const baseline = await coverageChecks(sources)
  for (const [name, result] of baseline) report(name, result)
  const checkFault = async (name, changed, expected, includes = [], count = null, allowances = debt) => {
    const failed = (await coverageChecks(changed, allowances)).filter(([, result]) => result !== true)
    console.log('FAULT_FAILURE ' + JSON.stringify({ name, failed }))
    const diagnostic = failed.map(([, result]) => result).join('\n')
    report(`fault caught: ${name}`, failed.length === 1 && failed[0][0].includes(expected) && includes.every((text) => diagnostic.includes(text)) && (count === null || diagnostic.split('\n').length === count) ? true : `did not independently fail only ${expected} with required diagnostics`)
  }
  const replace = (sources, file, from, to) => {
    assert.equal(sources[file].split(from).length, 2, `fault anchor is unique: ${file} ${from}`)
    return { ...sources, [file]: sources[file].replace(from, to) }
  }
  if (mutating()) {
    for (const [name, file, from, to, expected] of FAULTS) await checkFault(name, replace(sources, file, from, to), expected)
    const badTitle = replace(sources, 'utilities/guide/finances.js', "title: 'Compare scenarios'", "title: 'Your hidden identifier'")
    await checkFault('one bad title produces exactly one prose diagnostic', badTitle, 'guide prose', ['Your hidden identifier'], 1)
    const missingReason = debt.map((entry, index) => index ? entry : { ...entry, reason: undefined })
    await checkFault('one missing allowance reason produces exactly one diagnostic', sources, 'legacy help patterns', ['requires a nonempty reason'], 1, missingReason)
    for (const reason of [undefined, '', '   ']) await checkFault(`every allowance requires a nonempty reason (${JSON.stringify(reason)})`, sources, 'legacy help patterns', ['requires a nonempty reason'], debt.length, debt.map((entry) => ({ ...entry, reason })))
    const entry = debt.find(({ file }) => file.startsWith('pages/'))
    const shard = `${entry.owner === 'integration' ? 'I' : entry.owner}.json`
    const originalShard = JSON.parse(fs.readFileSync(path.join(debtDirectory, shard), 'utf8'))
    const changedShard = originalShard.filter((item) => item.file !== entry.file || item.pattern !== entry.pattern)
    await checkFault('deleting an allowance does not hide a remaining route pattern', sources, 'legacy help patterns', [], null, loadDebt({ [shard]: JSON.stringify(changedShard) }))
    for (const [pattern, added] of [['footer', '<div class="panel-foot">Regressed help</div>'], ['tooltip', '<v-tooltip>Regressed help</v-tooltip>'], ['title', '<button title="Regressed explanation">Action</button>']]) {
      const entry = debt.find((item) => item.pattern === pattern)
      await checkFault(`excess ${pattern} in a shard-loaded file`, replace(sources, entry.file, '<template>', `<template>${added}`), 'legacy help patterns')
    }
    const drained = debt.find(({ pattern }) => pattern === 'footer')
    await checkFault('a drained pattern cannot retain its allowance', { ...sources, [drained.file]: sources[drained.file].replace(patterns.footer, '') }, 'legacy help patterns')
    await checkFault('1 foreign duplicate anchor', replace(sources, 'pages/finances.vue', '<template>', '<template><div v-guide-anchor="\'minerals.toolbar\'"></div>'), 'topic anchors', ['pages/finances.vue', 'pages/minerals.vue', 'minerals.toolbar', '/finances', 'key minerals', 'duplicate sites'], 1)
    await checkFault('2 duplicate anchor across files', replace(sources, 'components/finances/ShippingRunway.vue', '<template>', '<template><div v-guide-anchor="\'finances.cycles\'"></div>'), 'topic anchors', ['pages/finances.vue', 'components/finances/ShippingRunway.vue', 'duplicate sites'], 1)
    await checkFault('3 card names another route anchor', replace(sources, 'utilities/guide/finances.js', "anchor: 'finances.cycles'", "anchor: 'minerals.toolbar'"), 'topic anchors', ['utilities/guide/finances.js', 'Income and spending', 'prefix mismatch'])
    const shippingTag = sources['pages/finances.vue'].match(/<shipping-runway\b[^>]*\/>/)[0]
    await checkFault('4 import without rendered tag', replace(sources, 'pages/finances.vue', shippingTag, ''), 'topic anchors', ['finances.shipping', 'finances.assumptions', 'pages/finances.vue', 'components/finances/ShippingRunway.vue', 'missing tag edge'])
    await checkFault('5 computed forbidden title', replace(sources, 'utilities/guide/minerals.js', "title: 'Mining locations'", "title: 'VIR' + '_SECRET'"), 'statically readable', ['utilities/guide/minerals.js', 'MINERAL_TOPICS[0].cards[2].title', "'VIR' + '_SECRET'"], 1)
    await checkFault('6 computed directive binding', replace(sources, 'pages/finances.vue', '<template>', '<template><div v-guide-anchor="\'finances.\' + \'unused\'"></div>'), 'statically readable', ['pages/finances.vue', 'binding', "'finances.' + 'unused'"], 1)
    const calledRoot = replace(sources, 'pages/settings.vue', 'guideTopics: SETTINGS_TOPICS', 'guideTopics: settingsTopics()')
    await checkFault('7 call as topic root', calledRoot, 'statically readable', ['pages/settings.vue', 'guideTopics', 'CallExpression'], 1)
    const componentTopics = replace(sources, 'components/finances/ShippingRunway.vue', 'export default {', "export default { computed: { guideTopics () { this.$store.commit('guide/setTopics', { topics: [] }); return [] } },")
    await checkFault('8 component declaration and direct commit', componentTopics, 'statically readable', ['components/finances/ShippingRunway.vue', 'guideTopics', 'guide/setTopics'], 2)
    await checkFault('9 overview global branch', replace(sources, 'utilities/glossary.js', "title: 'About this page', body: help.overview", "title: 'About this page', body: globalThis.flag ? 'VIR_SECRET' : help.overview"), 'every navigation page', ['overviewTopicsFor', 'body', 'globalThis'], 1)
    const selector = (body) => replace(sources, 'utilities/guide/finances.js', "body: 'Switch between the cycle chart and the sortable table.'", body)
    await checkFault('10 unreachable selector leaf', selector("state: (s) => s.ready ? { body: 'Clean wording.' } : { body: 'VIR_SECRET' }"), 'guide prose', ['utilities/guide/finances.js', 'cards[0]', 'state.branch', 'VIR_SECRET'], 1)
    await checkFault('11 selector guard call', selector("state: (s) => Date.now() > 0 ? { body: 'Clean wording.' } : { body: 'Waiting wording.' }"), 'statically readable', ['utilities/guide/finances.js', 'cards[0]', 'CallExpression'], 1)
    await checkFault('12 foreign topic id', replace(sources, 'utilities/guide/settings.js', "id: 'settings.preferences'", "id: 'finances.preferences'"), 'topic anchors', ['pages/settings.vue', 'finances.preferences', 'page key settings'], 1)
    // Retired: 13 interpolated commit selector, 14 identifier commit selector, 15 computed store commit member. R1–R5 exercise the sink instead.
    await checkFault('16 computed component declaration key', replace(sources, 'components/finances/ShippingRunway.vue', 'computed: {', 'computed: {\n    [topicKey]() { return [] },'), 'statically readable', ['components/finances/ShippingRunway.vue', 'component.declaration.key', 'topicKey', 'computed declaration key'], 1)
    await checkFault('17 post-declaration copy mutation', replace(sources, 'utilities/guide/finances.js', 'export const FINANCE_ANCHORS', "FINANCE_TOPICS[0].cards[0].body = 'Replacement wording.'\n\nexport const FINANCE_ANCHORS"), 'statically readable', ['utilities/guide/finances.js', 'FINANCE_TOPICS[0].cards[0].body', 'exported const declarations'], 1)
    const mutable = replace(sources, 'utilities/guide/finances.js', "admitTopics('finances', [", 'Object.freeze([')
    await checkFault('18 exported card remains mutable', mutable, 'statically readable', ['utilities/guide/finances.js', 'FINANCE_TOPICS', 'requires admitTopics'], 1)
    await checkFault('19 re-inlined page topic root', replace(sources, 'pages/settings.vue', 'guideTopics: SETTINGS_TOPICS', 'guideTopics: []'), 'statically readable', ['pages/settings.vue', 'guideTopics', '[]', 'admitted content-module constant'], 1)
    let confined = replace(sources, 'pages/settings.vue', '<script>', `<script>
import { admitTopics } from '../utilities/guide/registration'
const registrationGlob = import.meta.glob('../utilities/guide/*.js', { eager: true })
const registrationDynamic = import('../utilities/guide/regis' + 'tration')`)
    confined = { ...confined, 'utilities/registration-leak.js': "export { admitTopics } from './guide/registration'\n" }
    await checkFault('20 registration import confinement', confined, 'statically readable', ['pages/settings.vue', 'utilities/registration-leak.js', 'module.acquisition', '../utilities/guide/registration', '../utilities/guide/*.js', "'../utilities/guide/regis' + 'tration'", 're-exports are forbidden', 'non-literal import()'], 4)
    let positive = selector("state: (s) => s.ready ? { body: 'Clean wording.', detail: 'More detail.' } : { body: 'Waiting wording.' }")
    positive = replace(positive, 'pages/settings.vue', '<script>', "<script>\nimport ShippingRunway from '../components/finances/ShippingRunway.vue'")
    positive = replace(positive, 'pages/settings.vue', 'components: {', 'components: { ShippingRunway,')
    positive = replace(positive, 'pages/settings.vue', '<template>', '<template><shipping-runway />')
    const failed = (await coverageChecks(positive)).filter(([, result]) => result !== true)
    console.log('FAULT_FAILURE ' + JSON.stringify({ name: 'P selector and shared render', failed }))
    report('positive: selector and a second route rendering the shared component', failed.length === 0 ? true : JSON.stringify(failed))
  }
  console.log(`INFO staged help debt: ${debt.length} entries`)
}
if (require.main === module) {
  let checks = 0
  let failures = 0
  runCoverage((name, result) => { checks++; if (result !== true) failures++; console.log(`${result === true ? 'PASS' : 'FAIL'}  ${name}${result === true ? '' : ': ' + result}`) }).then(() => { console.log(`${checks - failures} of ${checks} checks passed`); process.exitCode = failures ? 1 : 0 }).catch((error) => { console.error(error); process.exitCode = 2 })
}
module.exports = { coverageChecks, runCoverage, runRuntimeCase, runOverviewCases }
