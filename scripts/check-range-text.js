/*
  Checks the figures returned by the shared range formatter: displayed endpoints, sign, magnitude, units, equal ends and a caller's unknown value.

  bun scripts/check-range-text.js [--no-mutations] [mutant:<N> ...]

  The utilities are loaded as the pages load them (scripts/lib/utilities.js) and the texts are written out here by hand. Each planted fault rewrites one line of a copy of the formatter's source and must make a check fail; `mutant:<N>` runs only the fault of that number. Exit code 1 when a check fails.
*/
const fs = require('fs')
const path = require('path')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')
const { mutating, refusePlanting } = require('./lib/no-mutations')
const { patched } = require('./lib/mutant-source')

const FILE = path.resolve(__dirname, '..', 'src', 'renderer', 'utilities', 'math.js')

const plainUnit = (unit) => unit
const unitMark = (role, unit) => `⟦unit:${role}:${unit}⟧`
const magnitudeMark = (number, magnitude) => `⟦magnitude:${number}:${magnitude}⟧`

// Use the formats the pages pass for litres, Celsius and durations.
const formats = (m) => ({
  litres: (value, unit = plainUnit) => m.logistics.compactFigure(value, unit(' L')),
  tenths: (value, unit = plainUnit) => m.math.rangeFigure(m.math.roundToDecimal(value, 1), { unit: unit(' L') }),
  celsius: (value, unit = plainUnit) => m.math.rangeFigure(m.math.roundToDecimal(value, 1), { unit: unit(' °C'), negative: value < 0 }),
  days: (value, unit = plainUnit) => (value < 1 ? m.math.rangeFigure(m.math.roundToDecimal(value * 24, 1), { unit: unit(' hours') }) : m.math.rangeFigure(m.math.roundToDecimal(value, 1), { unit: unit(' days') })),
  seconds: (value, unit = plainUnit) => m.math.rangeFigure(`${Math.round(value)}`, { unit: unit(' s') }),
  hours: (value, unit = plainUnit) => m.math.rangeFigure(`${Math.round(value)}`, { unit: unit(' h') }),
  spans: (value, unit = plainUnit) => (value < 60 ? m.math.rangeFigure(`${value}`, { unit: unit(' s') }) : value % 60 ? m.math.rangeFigure(`${Math.floor(value / 60)}${unit(' min')} ${value % 60}${unit(' s')}`, { compound: true }) : m.math.rangeFigure(`${Math.floor(value / 60)}`, { unit: unit(' min') })),
  mixed: (value, unit = plainUnit) => (value < 86400 ? m.math.rangeFigure(`${Math.round(value / 3600)}`, { unit: unit(' h') }) : m.math.rangeFigure(`${Math.round(value / 86400)}`, { unit: unit(' d') })),
})

const expectFigures = (text, figures) => {
  const tokens = [...text.matchAll(/(?:−|(?<!\d)-)?(?:\d{1,3}(?:['’,\s]\d{3})+(?!\d)|\d+)(?:\.\d+)?/g)].map(([value]) => Number(value.replace(/['’,\s]/g, '').replace('−', '-')))

  for (const figure of figures) {
    const [number, magnitude] = Array.isArray(figure) ? figure : [figure]

    assert.ok(tokens.includes(number), `${text}: missing figure ${number}`)
    if (magnitude) {
      assert.ok(text.split(/[^\p{L}]+/u).includes(magnitude), `${text}: missing magnitude ${magnitude}`)
    }
  }
}

// Shared units use one identity; mixed and compound units carry their endpoint identity in the caller's marker.
const expectRange = (rangeText, low, high, format, figures, units, endpointCount = 2) => {
  const plain = rangeText(low, high, { format })
  const distinct = Array.isArray(units)
  const taggedFormat = (value) => {
    const figure = format(value, (unit) => ` ${unitMark(distinct ? value : 'shared', unit.trim())}`)

    // Mark the number, not the unit, so a shared unit does not affect the count.
    return { ...figure, number: `${figure.number}⟦endpoint⟧`, magnitude: figure.magnitude ? magnitudeMark(figure.number, figure.magnitude) : '' }
  }
  const tagged = rangeText(low, high, { format: taggedFormat })
  const wanted = distinct ? units.flatMap((group, index) => group.map((unit) => unitMark(index === 0 ? low : high, unit))) : [unitMark('shared', units)]

  expectFigures(plain, figures)
  assert.equal((tagged.match(/⟦endpoint⟧/g) || []).length, endpointCount, `${tagged}: displayed endpoints`)
  const seen = [...new Set(tagged.match(/⟦unit:[^⟧]+⟧/g) || [])].sort()

  assert.deepEqual(seen, [...new Set(wanted)].sort(), `${tagged}: caller's unit bindings`)
  for (const figure of figures.filter(Array.isArray)) {
    assert.ok(tagged.includes(magnitudeMark(...figure)), `${tagged}: the magnitude follows its formatted value`)
  }
}

const CHECKS = [
  ['plain ends show both figures', (m, f) => {
    expectRange(m.math.rangeText, 5, 9, f.litres, [5, 9], 'L')
    expectFigures(m.math.rangeText(5, 9), [5, 9])
    expectFigures(m.math.rangeText(1234, 5678), [1234, 5678])
    const spaced = m.math.rangeText(5678, 1234, { format: (value) => m.math.rangeFigure(m.math.separatedNumber(value, ' ')) })

    expectFigures(spaced, [1234, 5678])
    expectFigures('2060 comparison: 9 L, then 5 L', [5, 9])
    const wrongUnit = (value, unit = plainUnit) => m.logistics.compactFigure(value, unit(value === 5 ? ' mL' : ' L'))

    assert.throws(() => expectRange(m.math.rangeText, 5, 9, wrongUnit, [5, 9], 'L'), { code: 'ERR_ASSERTION' })
  }],
  ['shortened ends show the magnitude of each figure', (m, f) => {
    expectRange(m.math.rangeText, 5300000, 9200000, f.litres, [[5.3, 'M'], [9.2, 'M']], 'L')
    expectRange(m.math.rangeText, 2500000000, 3400000000, f.litres, [[2.5, 'bn'], [3.4, 'bn']], 'L')
  }],
  ['plain and shortened ends retain their own magnitudes', (m, f) => {
    expectRange(m.math.rangeText, 900, 1200000, f.litres, [900, [1.2, 'M']], 'L')
    expectRange(m.math.rangeText, 900000, 1200000, f.litres, [[900, 'k'], [1.2, 'M']], 'L')
  }],
  ['signed ends keep the sign of each figure', (m, f) => {
    expectRange(m.math.rangeText, -20, 15, f.celsius, [-20, 15], '°C')
    expectRange(m.math.rangeText, 10, -5, f.celsius, [10, -5], '°C')
    expectRange(m.math.rangeText, 12.3, 15.4, f.celsius, [12.3, 15.4], '°C')
  }],
  ['equal ends show one endpoint with the displayed figure and unit', (m, f) => {
    expectRange(m.math.rangeText, 5, 5, f.litres, [5], 'L', 1)
    expectRange(m.math.rangeText, 5310000, 5320000, f.litres, [[5.3, 'M']], 'L', 1)
    expectRange(m.math.rangeText, 5.31, 5.34, f.tenths, [5.3], 'L', 1)
    expectRange(m.math.rangeText, 0, 0, f.litres, [0], 'L', 1)
  }],
  ['an unknown end returns the caller’s sentinel instead of a figure', (m, f) => {
    const unknown = '[missing endpoint]'

    for (const input of [null, undefined, NaN, Infinity, '']) {
      assert.equal(m.math.rangeText(input, 5, { format: f.litres, unknown }), unknown, String(input))
      assert.equal(m.math.rangeText(5, input, { format: f.litres, unknown }), unknown, String(input))
    }
  }],
  ['figures in different units retain their unit identities', (m, f) => {
    expectRange(m.math.rangeText, 0.5, 2, f.days, [12, 2], [['hours'], ['days']])
    expectRange(m.math.rangeText, 1.5, 2, f.days, [1.5, 2], 'days')
    assert.throws(() => expectRange(m.math.rangeText, 0.5, 2, f.days, [12, 2], [['days'], ['hours']]), { code: 'ERR_ASSERTION' })
  }],
  ['single-unit durations show their figures in that unit', (m, f) => {
    expectRange(m.math.rangeText, 5, 9, f.seconds, [5, 9], 's')
    expectRange(m.math.rangeText, 36, 48, f.hours, [36, 48], 'h')
    expectRange(m.math.rangeText, 5.2, 5.4, f.seconds, [5], 's', 1)
  }],
  ['compound and mixed-unit durations show their figures and units', (m, f) => {
    expectRange(m.math.rangeText, 200, 250, f.spans, [3, 20, 4, 10], [['min', 's'], ['min', 's']])
    expectRange(m.math.rangeText, 5, 65, f.spans, [5, 1, 5], [['s'], ['min', 's']])
    expectRange(m.math.rangeText, 5 * 3600, 6 * 86400, f.mixed, [5, 6], [['h'], ['d']])
  }],
  ['the litres formatter keeps the value and magnitude when used on its own', (m) => {
    expectFigures(m.logistics.compact(5300000), [[5.3, 'M']])
    expectFigures(m.logistics.compact(1200000), [[1.2, 'M']])
    expectFigures(m.logistics.compact(900), [900])
    expectFigures(m.logistics.compact(2500000000), [[2.5, 'bn']])
  }],
]

// Each fault must fail its named figure assertion, not throw from the formatter.
const MUTATIONS = [
  ['an unknown end taken for a figure', 'if (!isKnownNumber(low) || !isKnownNumber(high)) {', 'if (false) {', 'an unknown end returns the caller’s sentinel instead of a figure'],
  ['the low figure drawn in place of the high figure', 'const last = format(high)', 'const last = format(low)', 'plain ends show both figures'],
  ['the last compound duration shows its seconds as minutes', 'if (first.compound || last.compound) {', "if (first.compound || last.compound) {\n    last.number = last.number.replace(/(?<=\\s|:)s(?=\\s|⟧|$)/, 'min')", 'compound and mixed-unit durations show their figures and units'],
  ['the low endpoint is measured in kilograms instead of litres', 'const first = format(low)', "const first = { ...format(low), unit: format(low).unit.replace(/L(?=⟧|$)/, 'kg') }", 'plain ends show both figures'],
  ['equal ends drawn as a range', 'if (figureText(first) === figureText(last)) {', 'if (false) {', 'equal ends show one endpoint with the displayed figure and unit'],
]

const failures = (m, only = null) => {
  const f = formats(m)

  return CHECKS.filter(([name]) => only === null || name === only).flatMap(([name, run]) => {
    try {
      run(m, f)

      return []
    } catch (error) {
      if (error.code !== 'ERR_ASSERTION') {
        throw error
      }

      return [`${name}: ${error.message.split('\n').slice(0, 4).join(' | ')}`]
    }
  })
}

const main = async () => {
  const text = fs.readFileSync(FILE, 'utf8')
  const wanted = process.argv.filter((argument) => /^mutant:\d+$/.test(argument)).map((argument) => Number(argument.slice('mutant:'.length)))
  let checks = 0
  let failed = 0
  const report = (ok, name, detail = '') => {
    checks++
    failed += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`)
  }

  if (!wanted.length) {
    const head = failures(await loadUtilities(['math', 'logistics']))

    CHECKS.forEach(([name]) => report(!head.some((entry) => entry.startsWith(`${name}:`)), name))
    head.forEach((entry) => console.log(`      ${entry}`))
  }

  if (mutating() || wanted.length) {
    console.log('\nMutations: each must fail its named check')

    for (const [index, [name, from, to, expected]] of MUTATIONS.entries()) {
      if (wanted.length && !wanted.includes(index)) {
        continue
      }

      refusePlanting(name)

      try {
        assert.equal(CHECKS.filter(([check]) => check === expected).length, 1, 'the fault names one check')
        const broken = failures(await loadUtilities(['math', 'logistics'], { sources: { math: patched(FILE, text, from, to) } }), expected)

        report(broken.length === 1, `mutant:${index} caught: ${name}`, broken[0] || `the named check still passes: ${expected}`)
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
