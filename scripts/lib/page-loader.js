/*
  Loads a page of the renderer (a .vue file) into a Node check script, and runs its component options against a pseudo instance.

  The page's <script> is read with vue/compiler-sfc and loaded the way scripts/lib/utilities.js loads a utility: from its source as a file of the process (scripts/lib/module-files.js), its relative imports of utilities and mixins replaced by the URLs of those modules (loaded from source in turn), so the page runs the real utilities and mixins. Each call owns independent instances of its whole graph, package and component stubs included; repeated imports within that graph share one instance. What a page imports only to render stands in as a small stub module: every .vue component is `export default {}`, `vuex` reads the store the instance is given, and the mixins and helpers that need the app around them (persisted-view, deep-link, load-state, the chart theme, the appearance) are stubbed in MODULE_STUBS. `options.stubs` is { [package specifier]: module source } for the packages the utilities import, as for `loadUtilities`; `options.modules` is { [module name]: module source } and replaces a module by name ('mixins/persisted-view'), a real one with null.

  `options.mutate(text)` rewrites the page's script text before it loads: a check of the checks cuts one gate out of the page and expects a page check to fail (`replacing`).

  `instantiate(options, { $store, database, GameID, RaceID, data })` is not Vue: the options of the page and of its mixins are merged, `computed` is evaluated on each read with `this` as the instance, methods are bound to it, and the async reads (`asyncComputed.<name>.get`) run on request, `await vm.runAsync('researches')`, with the value they return kept as the property. `data` sets properties (the value an async read would have, or a data field). The store's getters are `$store.getters`, the getters `database`, `GameID` and `RaceID` are the arguments of the same name unless the store has them, and `$store.state` and `$store.dispatch` are as given.
*/
const fs = require('fs')
const path = require('path')

const rendererDirectory = path.resolve(__dirname, '..', '..', 'src', 'renderer')

const { moduleTree } = require('./module-files')

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// A component a page imports is a stub: an empty one, or with `namedComponents` one that carries the name of its file, so a check can tell which component a page registered under a tag.
const VUE_STUB = (specifier, named) => (named ? `export default { name: '${path.posix.basename(specifier, '.vue')}' }` : 'export default {}')

// What a page imports from the packages, besides what the utilities need (the caller's `stubs`).
const PACKAGE_STUBS = {
  vuex: `
    const pairs = (list) => (Array.isArray(list) ? list.map((name) => [name, name]) : Object.entries(list))
    const space = (state, namespace) => (namespace ? state[namespace] : state)
    export const mapGetters = (list) => Object.fromEntries(pairs(list).map(([key, name]) => [key, function () { return this.$store.getters[name] }]))
    export const mapState = (namespace, list) => (typeof namespace === 'string' ? Object.fromEntries(pairs(list).map(([key, name]) => [key, function () { return space(this.$store.state, namespace)[name] }])) : Object.fromEntries(pairs(namespace).map(([key, name]) => [key, function () { return this.$store.state[name] }])))
    export const mapActions = (list) => Object.fromEntries(pairs(list).map(([key, name]) => [key, function (...args) { return this.$store.dispatch(name, ...args) }]))
  `,
  electron: 'export const ipcRenderer = { invoke: () => Promise.resolve(null) }',
}

// Modules that need the app around them, by name from the renderer folder. The persisted view declares each field as data with its default; the helpers it takes describe a field and need nothing else.
const MODULE_STUBS = {
  'mixins/persisted-view': `
    export const oneOf = (values) => (value) => values.includes(value)
    export const tableView = (key, defaults) => ({ key, default: defaults })
    export default (fields) => ({ data: () => Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.default])) })
  `,
  'mixins/deep-link': 'export default {}',
  'mixins/load-state': 'export default () => ({})',
  'components/charts/theme': 'export const chartTheme = () => ({ categorical: [], ink: \'\', inkMuted: \'\' }); export const withAlpha = (color) => color; export const chartFont = () => ({ family: \'Test\', size: (px) => px, font: (px, weight = 400) => weight + \' \' + px + \'px Test\' }); export const seriesIdentity = () => ({ dash: [] })',
  'utilities/appearance': 'export const activeAppearance = () => ({})',
  'utilities/appearance-font': 'export const whenFontsReady = () => Promise.resolve()',
}

const pageScript = (text) => require('vue/compiler-sfc').parse({ source: text }).script.content

const moduleUrl = (name, context) => {
  const { urls, directory, stubs, modules, mutate, sources, texts, namedComponents, dynamicImports, urlOfSource } = context

  if (!urls.has(name)) {
    if (modules[name] !== undefined && modules[name] !== null) {
      urls.set(name, urlOfSource(modules[name], `module:${name}`))

      return urls.get(name)
    }

    const isPage = name.startsWith('pages/') || name.startsWith('components/')
    const file = path.join(directory, `${name}${isPage ? '.vue' : '.js'}`)

    if (sources[name] === undefined && !texts.has(file)) {
      texts.set(file, fs.readFileSync(file, 'utf8'))
    }

    const text = sources[name] !== undefined ? sources[name] : texts.get(file)
    const source = isPage ? pageScript(text) : text
    const mutated = isPage && mutate ? mutate(source) : source
    const components = mutated.replace(/from '([^']+\.vue)'/g, (_match, specifier) => `from '${urlOfSource(VUE_STUB(specifier, namedComponents), `component:${path.posix.join(path.posix.dirname(name), specifier)}`)}'`)
    const relative = components.replace(dynamicImports ? /(from |import\()'(\.\.?\/[\w\-/.]+)'/g : /(from )'(\.\.?\/[\w\-/.]+)'/g, (_match, lead, specifier) => `${lead}'${moduleUrl(path.posix.join(path.posix.dirname(name), specifier), context)}'`)
    const stubbed = Object.entries({ ...PACKAGE_STUBS, ...stubs }).reduce((result, [specifier, stub]) => result.replace(new RegExp(`from '${escaped(specifier)}'`, 'g'), () => `from '${urlOfSource(stub, `package:${specifier}`)}'`), relative)

    urls.set(name, urlOfSource(stubbed, `module:${name}`))
  }

  return urls.get(name)
}

// The named modules of the renderer folder, with their exports, in one isolated graph. Request a page and its utilities together when a check compares their object identities; separate calls deliberately own separate instances. `sources` holds replacement source texts, and `texts` caches reads only while the files stay unchanged.
const loadModules = async (names, { directory = rendererDirectory, stubs = {}, modules = {}, mutate = null, sources = {}, texts = new Map(), namedComponents = false, dynamicImports = false } = {}) => {
  const context = { urls: new Map(), urlOfSource: moduleTree(), directory, stubs, modules: { ...MODULE_STUBS, ...modules }, mutate, sources, texts, namedComponents, dynamicImports }

  const loaded = {}

  for (const name of names) {
    loaded[name] = await import(moduleUrl(path.posix.normalize(name), context))
  }

  return loaded
}

// One module, 'pages/lagrange' or any other module of the renderer folder, with its named exports.
const loadModule = async (name, options) => (await loadModules([name], options))[name]

// The component options of a page: the default export of its module.
const loadPage = async (name, options) => (await loadModule(name, options)).default

// A `mutate` that replaces `from` by `to` in the script text, and fails when `from` is not there: a mutation that does not apply is an error.
const replacing = (from, to) => (text) => {
  if (!text.includes(from)) {
    throw new Error(`The mutation of the page does not apply: ${from}`)
  }

  return text.replace(from, () => to)
}

const flatten = (options) => [...(options.mixins || []).flatMap(flatten), options]

const merged = (parts, key) => Object.assign({}, ...parts.map((part) => part[key] || {}))

// `boundary` says where the page's own code runs and where the harness's does: `subject(label, call)` runs a piece of the page (a computed value, a method, an async read, the data and hooks of the instance) and returns what it returns, and `harness(call)` runs a piece of the instance that is not the page (the store's getters and its dispatch). The default runs both as they are; a check that must tell a failure of the page from a failure of the harness gives its own.
const DIRECT = { subject: (_label, call) => call(), harness: (call) => call() }

// The getters of the sections module (store/sections.js) with nothing chosen, for a check whose store leaves them out: every section shown, none folded, a section's own fold left to its rule.
const SECTION_GETTERS = { 'sections/isHidden': () => false, 'sections/isFolded': () => false, 'sections/startHand': () => null, 'sections/hiddenCount': () => 0, 'sections/choicesOf': () => ({ order: null, hidden: [], startsFolded: [] }) }

const instantiate = (options, { $store, database = null, GameID = null, RaceID = null, data = {}, nested = false, boundary = DIRECT, emit = () => {} }) => {
  const parts = flatten(options)
  const computed = merged(parts, 'computed')
  const methods = merged(parts, 'methods')
  const asyncComputed = merged(parts, 'asyncComputed')
  const state = {}
  const held = new Map()
  let depth = 0
  const getters = new Proxy({}, { get: (_target, key) => boundary.harness(() => (key in $store.getters ? $store.getters[key] : ({ database, GameID, RaceID, config: { get: (_name, fallback) => fallback }, ...SECTION_GETTERS })[key])), has: (_target, key) => boundary.harness(() => key in $store.getters) })
  const store = { getters, state: $store.state || {}, dispatch: (...args) => boundary.harness(() => $store.dispatch(...args)), ...($store.commit ? { commit: (...args) => boundary.harness(() => $store.commit(...args)) } : {}) }
  const own = {
    $store: store,
    $set: (target, key, value) => { target[key] = value; held.clear() },
    $nextTick: (callback) => callback && callback(),
    $emit: emit,
    runAsync: async (name) => {
      const { get } = asyncComputed[name]

      state[name] = await boundary.subject(`the read ${name}`, () => get.call(vm))
      held.clear()

      return state[name]
    },
  }

  // With `nested`, a computed read while another computed is being evaluated keeps its value until the outermost one returns (as Vue's cached computed does within one render); any assignment drops what is kept. A read from outside is always evaluated.
  const evaluate = (key) => {
    if (!nested) {
      return boundary.subject(`the computed value ${key}`, () => computed[key].call(vm))
    }

    if (depth > 0 && held.has(key)) {
      return held.get(key)
    }

    depth++

    try {
      const value = boundary.subject(`the computed value ${key}`, () => computed[key].call(vm))

      if (depth > 1) {
        held.set(key, value)
      }

      return value
    } finally {
      if (--depth === 0) {
        held.clear()
      }
    }
  }

  const vm = new Proxy({}, {
    get: (_target, key) => (typeof key === 'symbol' ? undefined : key in own ? own[key] : key in state ? state[key] : key in computed ? evaluate(key) : key in methods ? (...args) => boundary.subject(`the method ${key}`, () => methods[key].apply(vm, args)) : undefined),
    set: (_target, key, value) => { state[key] = value; held.clear(); return true },
    has: (_target, key) => key in own || key in state || key in computed || key in methods,
  })

  Object.entries(asyncComputed).forEach(([name, read]) => { state[name] = typeof read.default === 'function' ? boundary.subject(`the default of ${name}`, () => read.default.call(vm)) : read.default })
  parts.forEach((part) => part.beforeCreate && boundary.subject('beforeCreate', () => part.beforeCreate.call(vm)))
  parts.forEach((part) => part.data && Object.assign(state, boundary.subject('the data of the page', () => part.data.call(vm))))
  Object.assign(state, data)

  return vm
}

module.exports = { loadPage, loadModule, loadModules, replacing, instantiate }
