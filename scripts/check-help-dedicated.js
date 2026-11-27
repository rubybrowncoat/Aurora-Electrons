/*
  Checks the authored templates for help-only hits that are not dedicated help triggers. A `<help-tooltip>` whose activator is only a help icon or a help-marker button, or that sits inside the activator of a dedicated help, takes `dedicated`: a touch tap opens it, and its click never acts on the host it sits in (utilities/help-surfaces.js). Without it a touch user cannot read that help at all.

  bun scripts/check-help-dedicated.js [--no-mutations]

  Every fault drops `dedicated` from one production binding in memory and runs the named check on the changed text; only that check failing by assertion credits it.
*/
const fs = require('fs')
const path = require('path')
const compiler = require('vue/compiler-sfc')
const { assert, runChecks, judged, caughtBy } = require('./lib/fault-credit')
const { mutating } = require('./lib/no-mutations')

const ROOT = path.resolve(__dirname, '..')
const RENDERER = path.join(ROOT, 'src', 'renderer')

const vueFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? vueFiles(path.join(dir, entry.name)) : entry.name.endsWith('.vue') ? [path.join(dir, entry.name)] : []))
const SOURCES = new Map(vueFiles(RENDERER).map((file) => [path.relative(ROOT, file).split(path.sep).join('/'), fs.readFileSync(file, 'utf8')]))

// The element an activator slot draws: its first element child.
const activatorRoot = (node) => {
  const slot = Object.entries(node.scopedSlots || {}).find(([key]) => key.replace(/"/g, '') === 'activator')

  return slot ? { slot: slot[1], root: (slot[1].children || []).find((child) => child.type === 1) || null } : { slot: null, root: null }
}

// A help icon or a help-marker button that does nothing else.
const helpOnly = (root) => Boolean(root) && !Object.keys(root.attrsMap || {}).some((name) => /^(@|v-on:)click\b/.test(name)) && (root.tag === 'v-icon' || (root.tag === 'button' && /\bae-help-marker\b/.test((root.attrsMap || {}).class || '')))

// Every `<help-tooltip>` of one component: where it is, its `v-if` binding and that of the dedicated help whose activator holds it, whether it is dedicated (and where that attribute sits in the file), whether its activator is help-only, and whether it sits in the activator of a dedicated help.
const tooltipsOf = (file, source) => {
  // Kept as written (no deindent), so the template's offsets are the file's.
  const parsed = compiler.parse({ source, compilerParseOptions: { deindent: false } })
  const descriptor = parsed.descriptor || parsed

  if (!descriptor.template) {
    return []
  }

  const { ast } = compiler.compileTemplate({ source: descriptor.template.content, filename: file, id: 'component', compilerOptions: { outputSourceRange: true } })
  // The template compiler reads the content without its leading whitespace.
  const offset = descriptor.template.start + descriptor.template.content.length - descriptor.template.content.trimStart().length
  const found = []
  const seen = new Set()
  const walk = (node, inside, outerIf) => {
    if (!node || node.type !== 1 || seen.has(node)) {
      return
    }

    seen.add(node)

    let activatorInside = inside
    let activatorIf = outerIf

    if (node.tag === 'help-tooltip') {
      const attrs = node.attrsMap || {}
      const dedicated = 'dedicated' in attrs
      const raw = (node.rawAttrsMap || {}).dedicated
      const { root } = activatorRoot(node)

      found.push({ at: `${file}:${source.slice(0, offset + (node.start || 0)).split('\n').length}`, vIf: attrs['v-if'] || '', outerIf, dedicated, range: raw ? [offset + raw.start, offset + raw.end] : null, helpOnly: helpOnly(root), inside })
      activatorInside = inside || dedicated
      activatorIf = dedicated ? attrs['v-if'] || '' : outerIf
    }

    for (const child of node.children || []) walk(child, inside, outerIf)
    for (const condition of node.ifConditions || []) walk(condition.block, inside, outerIf)
    for (const [key, slot] of Object.entries(node.scopedSlots || {})) {
      const activator = node.tag === 'help-tooltip' && key.replace(/"/g, '') === 'activator'

      walk(slot, activator ? activatorInside : inside, activator ? activatorIf : outerIf)
    }
  }

  walk(ast, false, null)

  return found
}

const tooltips = (sources) => [...sources].flatMap(([file, source]) => tooltipsOf(file, source))

const CHECKS = [
  {
    id: 'help-only',
    name: 'a help tooltip whose activator is only a help icon or a help-marker button is a dedicated help trigger',
    run: (sources = SOURCES) => {
      const found = tooltips(sources).filter((tooltip) => tooltip.helpOnly)

      assert.ok(found.length > 0, 'no help-only activator was found to judge')
      assert.deepEqual(found.filter((tooltip) => !tooltip.dedicated).map((tooltip) => tooltip.at), [], 'help-only activators whose tooltip is not dedicated')
    },
  },
  {
    id: 'nested',
    name: 'a help tooltip inside the activator of a dedicated help is a dedicated help trigger too',
    run: (sources = SOURCES) => {
      const found = tooltips(sources).filter((tooltip) => tooltip.inside)

      assert.ok(found.length > 0, 'no nested help was found to judge')
      assert.deepEqual(found.filter((tooltip) => !tooltip.dedicated).map((tooltip) => tooltip.at), [], 'nested help tooltips that are not dedicated')
    },
  },
]

// Each fault drops `dedicated` from one production help, picked by its bindings (never by its wording): the pick must name exactly one help of the file.
const FAULTS = [
  { key: 'sensors-mismatch', name: 'the cross-section mismatch button of Sensors is not a dedicated help', file: 'src/renderer/pages/sensors.vue', pick: (tooltip) => tooltip.helpOnly && tooltip.vIf.includes('crossSection.agrees === false'), fails: ['help-only'] },
  { key: 'propulsion-mismatch', name: 'the speed mismatch button of Propulsion is not a dedicated help', file: 'src/renderer/pages/propulsion.vue', pick: (tooltip) => tooltip.helpOnly && tooltip.vIf === 'item.check && !item.check.matches', fails: ['help-only'] },
  { key: 'information-nested', name: 'the propagation help inside a trip time of the fleets table of Information is not a dedicated help', file: 'src/renderer/pages/information.vue', pick: (tooltip) => tooltip.inside && tooltip.vIf === 'item.propagation' && (tooltip.outerIf || '').includes('item.timingKnown'), fails: ['nested'] },
]

const faulted = ({ file, pick, key }) => {
  const source = SOURCES.get(file)
  const picked = source ? tooltipsOf(file, source).filter(pick) : []

  if (picked.length !== 1 || !picked[0].range) {
    throw new Error(`${key}: the pick names ${picked.length} dedicated helps of ${file}, not one`)
  }

  const [start, end] = picked[0].range
  const from = /\s$/.test(source.slice(0, start)) ? start - 1 : start

  return new Map([...SOURCES, [file, `${source.slice(0, from)}${source.slice(end)}`]])
}

const main = async () => {
  const results = await runChecks(CHECKS, SOURCES)
  let total = results.length
  let failures = results.filter(({ ok }) => !ok).length

  results.forEach(({ id, name, ok, detail }) => console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${name}${detail ? `: ${detail}` : ''}`))

  if (mutating()) {
    for (const fault of FAULTS) {
      const observed = await runChecks(CHECKS.filter(({ id }) => fault.fails.includes(id)), faulted(fault))
      const failed = judged(observed, fault.name)
      const credited = caughtBy(failed, fault.fails, { name: fault.name })

      total++
      failures += credited ? 0 : 1
      console.log(`${credited ? 'PASS' : 'FAIL'} fault ${fault.key}: ${fault.name}`)
    }
  }

  console.log(`${total - failures} of ${total} checks passed`)
  process.exitCode = failures ? 1 : 0
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
