// Inspect the compiled actions, including scoped slots and alternate branches. Pointer-only actions in a closed panel are otherwise invisible to a page smoke run.
const fs = require('fs')
const path = require('path')
const { parseComponent, compileTemplate } = require('vue/compiler-sfc')
const assert = require('./lib/bounded-assert')

const problems = (source, filename) => {
  const { ast, errors } = compileTemplate({ source, filename })
  assert.deepEqual(errors, [], filename)
  const found = []
  const visit = (node) => {
    if (node.type !== 1) return

    const events = node.events || {}
    if (node.tag === 'a' && events.click) {
      const attrs = node.attrs || []
      const href = attrs.some((attr) => attr.name === 'href')
      const focusable = node.attrsMap.tabindex === '0'
      const enter = [].concat(events.keydown || [], events.keyup || []).some((handler) => handler.modifiers?.enter)

      if (!href && !(focusable && enter)) found.push(`${filename}: anchor without keyboard activation`)
    }
    const rowAction = events['click:row'] || (node.tag === 'v-data-table' && node.attrsMap['v-on']?.includes('click:row'))

    if (rowAction && !node.directives?.some((directive) => directive.name === 'keyboard-rows')) found.push(`${filename}: clickable row without keyboard activation`)

    node.children.forEach(visit)
    for (const branch of node.ifConditions || []) if (branch.block !== node) visit(branch.block)
    Object.values(node.scopedSlots || {}).forEach(visit)
  }
  visit(ast)
  return found
}

const scan = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(directory, entry.name)
  if (entry.isDirectory()) return scan(file)
  if (!file.endsWith('.vue')) return []
  const { template } = parseComponent(fs.readFileSync(file, 'utf8'))

  return template ? problems(template.content, file) : []
})

const checks = [
  ['a pointer-only link in a scoped slot', () => assert.equal(problems('<v-data-table><template #item><a @click="choose">A</a></template></v-data-table>', 'anchor').length, 1)],
  ['a pointer-only row', () => assert.equal(problems('<v-data-table @click:row="choose" />', 'row').length, 1)],
  ['a conditional row action', () => assert.equal(problems('<v-data-table v-on="held ? {} : { \'click:row\': expand }" />', 'conditional').length, 1)],
  ['actions unreachable from the keyboard', () => assert.deepEqual(scan(path.resolve(__dirname, '../src/renderer')), [])],
]

let passed = 0

for (const [name, run] of checks) {
  try {
    run()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`)
    process.exitCode = 1
  }
}

console.log(`${passed} of ${checks.length} keyboard reach checks passed`)
