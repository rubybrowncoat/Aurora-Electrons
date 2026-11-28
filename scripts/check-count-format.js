/*
  Checks the spans of time that the count-format mixin (src/renderer/mixins/count-format.js) writes for the pages (`duration` in days, `span` in seconds): a figure of a thousand or more is written in the grouping of the "Thousands Separator" setting, as a count is, so that a span of a million years reads `910'038'079.5 y` and not `910038079.5 y` (the Empty in column of the deficit sites of Mineral Outlook), and the shorter spans read as they did.

  bun scripts/check-count-format.js [--no-mutations] [mutant:<N> ...]

  The mixin's structured figures keep the selected grouping, a decimal where needed, and the unit at its thresholds. Compound spans keep their component numbers; their units are not structured. Unknown input contributes no figure.

  Each planted fault rewrites one line of a copy of the mixin's source and must make a check fail; `mutant:<N>` runs only the fault of that number. Exit code 1 when a check fails.
*/
const fs = require('fs')
const path = require('path')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')
const { patched } = require('./lib/mutant-source')

const FILE = path.resolve(__dirname, '..', 'src', 'renderer', 'mixins', 'count-format.js')
const DAY = 86400
const YEAR_DAYS = 365
// What each name of the setting puts between groups of three digits, written out here and never read from the app.
const GROUPINGS = { Tick: '\'', Comma: ',', Dash: '-', Space: ' ', None: '' }

// The mixin built from its source text: its imports given by the caller, its methods and computed properties as the component would have them.
const built = (text, math) => {
  const body = text.replace(/^import .*$/gm, '').replace('export default {', 'return {')

  // eslint-disable-next-line no-new-func
  return new Function('mapGetters', 'countText', 'figureText', 'isKnownNumber', 'rangeFigure', 'thousandsSeparator', body)(() => ({}), math.countText, math.figureText, math.isKnownNumber, math.rangeFigure, math.thousandsSeparator)
}

// A component of the mixin with the setting set to `name`.
const mounted = (mixin, name) => {
  const view = { config: { get: (key, fallback) => (key === 'selectedSeparator' ? name : fallback) }, ...mixin.methods }

  Object.defineProperty(view, 'separator', { get: () => mixin.computed.separator.call(view) })

  return view
}

const figuresOf = (text) => text.match(/\d+(?:\.\d+)?/g) || []
const assertFigure = (view, kind, value, number, unit) => {
  const figure = view[`${kind}Figure`](value)
  const escaped = number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  assert.equal(figure.number, number)
  assert.equal(figure.unit.trim(), unit)
  assert.match(view[kind](value), new RegExp(`(?<![\\d.])${escaped}(?!\\d|\\.\\d)`))
}

const CHECKS = [
  ['a long span of years is grouped in the character of each setting, its decimal kept', (view, group) => {
    assertFigure(view, 'duration', 910038079.5 * YEAR_DAYS, `910${group}038${group}079.5`, 'y')
    assertFigure(view, 'duration', 12345678.9 * YEAR_DAYS, `12${group}345${group}678.9`, 'y')
    assertFigure(view, 'duration', 1234 * YEAR_DAYS, `1${group}234`, 'y')
    assertFigure(view, 'duration', 1000 * YEAR_DAYS, `1${group}000`, 'y')
  }],
  ['a figure under a thousand years is written whole, as it was', (view) => {
    assertFigure(view, 'duration', 999.9 * YEAR_DAYS, '999.9', 'y')
    assertFigure(view, 'duration', 2.3 * YEAR_DAYS, '2.3', 'y')
    assertFigure(view, 'duration', 730, '2', 'y')
  }],
  ['the unit is the one that reads best: hours, days, months, then years', (view) => {
    for (const [days, number, unit] of [[0.125, '3', 'h'], [0.01, '1', 'h'], [12.5, '12.5', 'd'], [59.94, '59.9', 'd'], [60, '2', 'mo'], [4.1 * 30.4, '4.1', 'mo'], [400, '13.2', 'mo']]) {
      assertFigure(view, 'duration', days, number, unit)
    }
  }],
  ['a span of seconds runs on into days and into grouped years', (view, group) => {
    assertFigure(view, 'span', 45, '45', 's')
    for (const [seconds, numbers] of [[200, ['3', '20']], [7530, ['2', '5']]]) {
      const shown = view.spanFigure(seconds)

      assert.equal(shown.compound, true)
      assert.ok(numbers.every((number) => figuresOf(shown.number).includes(number)), shown.number)
      assert.ok(numbers.every((number) => figuresOf(view.span(seconds)).includes(number)), view.span(seconds))
    }
    assertFigure(view, 'span', 12.5 * DAY, '12.5', 'd')
    assertFigure(view, 'span', 1234.5 * YEAR_DAYS * DAY, `1${group}234.5`, 'y')
  }],
  ['an unknown value produces no number, unlike a real zero', (view) => {
    for (const unknown of [null, undefined, NaN, Infinity, '']) {
      assert.deepEqual(figuresOf(view.durationFigure(unknown).number), [], String(unknown))
      assert.deepEqual(figuresOf(view.spanFigure(unknown).number), [], String(unknown))
      assert.deepEqual(figuresOf(view.duration(unknown)), [], String(unknown))
      assert.deepEqual(figuresOf(view.span(unknown)), [], String(unknown))
    }
    assertFigure(view, 'span', 0, '0', 's')
  }],
]

// The planted faults: the text of the mixin to find (exactly once) and what replaces it. Each must make a check fail.
/* eslint-disable no-template-curly-in-string */
const MUTATIONS = [
  ['the years are written with no grouping', 'this.count(days / 365, 1)', '`${Math.round(days / 365 * 10) / 10}`'],
  ['the years are grouped with the apostrophe whatever the setting', 'this.count(days / 365, 1)', 'countText(days / 365, 1)'],
  ['the years are written to a whole number', 'this.count(days / 365, 1)', 'this.count(days / 365)'],
  ['a year is 360 days', 'days / 365', 'days / 360'],
  ['a month is 30 days', 'days / 30.4', 'days / 30'],
  ['months run to a year', '} else if (days < 730) {', '} else if (days < 365) {'],
  ['a value that is not known is taken for a number', 'if (!isKnownNumber(days)) {', 'if (false) {'],
  ['a span of seconds counts its days in hours', 'return this.durationFigure(seconds / 86400)', 'return this.durationFigure(seconds / 3600)'],
]
/* eslint-enable no-template-curly-in-string */

const failures = (mixin) => CHECKS.flatMap(([name, test]) => Object.entries(GROUPINGS).flatMap(([setting, group]) => {
  try {
    test(mounted(mixin, setting), group)

    return []
  } catch (error) {
    return [`${name} (${setting})`]
  }
}))

const main = async () => {
  const { math } = await loadUtilities(['math']).then((loaded) => ({ math: loaded.math }))
  const text = fs.readFileSync(FILE, 'utf8')
  const wanted = process.argv.filter((argument) => /^mutant:\d+$/.test(argument)).map((argument) => Number(argument.slice('mutant:'.length)))
  const mutating = !process.argv.includes('--no-mutations')
  let checks = 0
  let failed = 0
  const report = (ok, name, detail = '') => {
    checks++
    failed += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`)
  }

  if (!wanted.length) {
    const mixin = built(text, math)

    for (const [name, test] of CHECKS) {
      const wrong = Object.entries(GROUPINGS).filter(([setting, group]) => {
        try {
          test(mounted(mixin, setting), group)

          return false
        } catch (error) {
          console.log(`      ${setting}: ${error.message.split('\n').slice(0, 3).join(' | ')}`)

          return true
        }
      }).map(([setting]) => setting)

      report(!wrong.length, name, wrong.join(', '))
    }
  }

  if (mutating || wanted.length) {
    console.log('\nMutations: each must fail at least one check')

    for (const [index, [name, from, to]] of MUTATIONS.entries()) {
      if (wanted.length && !wanted.includes(index)) {
        continue
      }

      try {
        const broken = failures(built(patched(FILE, text, from, to), math))

        report(broken.length > 0, `mutant:${index} caught: ${name}`, broken.length ? `${broken.length} checks fail` : 'every check still passes')
      } catch (error) {
        report(false, `mutant:${index} caught: ${name}`, error.message)
      }
    }
  }

  console.log(`\n${checks - failed} of ${checks} checks passed`)
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
