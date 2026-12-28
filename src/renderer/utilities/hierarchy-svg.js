// The command structure's diagram as the text of a standalone SVG file, from plain data: no DOM, no font measured and nothing fetched, so the file needs nothing else to open. The caller chooses the units and words them (utilities/hierarchy-export.js); this module places and writes them.
//
// The tree runs left to right, one column per depth. A unit's top is level with its first child's, so the file opens on the roots with their first line of command beside them, and the roots are stacked. Every pass walks the units in the order given, never by recursion, so neither a deep chain nor a wide command is a limit; the length of one string is (`isTooLarge`).

// The fonts are the reader's, so a width is an estimate that has to hold for the widest of them: Verdana and DejaVu Sans (what `sans-serif` is on many Linux systems) are about a fifth wider than the ones named first.
const FONTS = "'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', 'Liberation Sans', sans-serif"

// The text styles: `size`, `line` and the space `above` in pixels, `bold` for the estimate of a width, and `look`, the attributes the document does not already set.
const TITLE = { size: 20, line: 28, above: 0, bold: true, look: ' font-size="20" font-weight="600"' }
const NOTE = { size: 13, line: 19, above: 6, bold: false, look: ' fill="#45525e"' }
const NAME = { size: 14, line: 20, above: 0, bold: true, look: ' font-size="14" font-weight="600"' }
const SERVING = { size: 13, line: 18, above: 0, bold: false, look: '' }
const MARKED = { ...SERVING, look: ' fill="#8a4600"' }

const OUTLINE = 'stroke="#45525e"'
const VACANT_OUTLINE = 'stroke="#8a4600" stroke-dasharray="5 3"'

// The half pixel puts every outline and connector on whole pixels at natural size.
const MARGIN = 32.5
const HEAD_WIDTH = 720
const TEXT_WIDTH = 280
const PAD_X = 12
const PAD_Y = 8
const GUTTER = 48
// The space under a unit before the next one beside it: a unit that heads others is set further apart than one that does not.
const UNIT_GAP = 10
const BRANCH_GAP = 24
const ROOT_GAP = 36
// Where a connector meets a box: the middle of the first line of the name.
const PORT = PAD_Y + NAME.line / 2

// The widest advance of each ASCII character among Verdana, DejaVu Sans, Segoe UI, Arial and Tahoma, in ems rounded up.
const widthsOf = (groups) => {
  const widths = new Float32Array(128).fill(1)

  Object.entries(groups).forEach(([width, characters]) => Array.from(characters).forEach((character) => {
    widths[character.charCodeAt(0)] = Number(width)
  }))

  return widths
}
const REGULAR = widthsOf({ 0.3: "'il", 0.35: 'j', 0.42: ' !,.ft', 0.5: 'Ir"()-/:;J[\\]|', 0.55: 'csz', 0.63: '?Lekvxy', 0.65: '$*0123456789FT_`abdghnopqu{}', 0.72: 'ABEKPSVXYZ', 0.78: 'CNRU', 0.82: '&DGHOQ', 0.86: '#+<=>^w~', 0.92: 'M', 1: 'Wm', 1.05: '@', 1.1: '%' })
const BOLD = widthsOf({ 0.38: "'il ,.", 0.48: '!:;fj', 0.55: 'I-rt()[]|', 0.6: '"Jcsz', 0.72: '?FLTv/E\\abdegkopqxyhnu', 0.76: '$*0123456789CPSYZ_`{}', 0.86: 'ABKRVXDGHNOQU', 0.94: '#&+<=>^~', 1.05: '@Mw', 1.1: 'm', 1.15: 'W', 1.3: '%' })

const ASCII = /^[ -~]*$/
// The first letter of a text gives its base direction, so the brackets, figures and stops of a right-to-left name fall on the side its reader expects, on every line.
const STRONG = /[\p{L}\u200E\u200F]/u
const RIGHT_TO_LEFT = /[\u0590-\u08FF\u200F\uFB1D-\uFDFF\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u

// The widest advance of a character outside ASCII in the same fonts and the ones they fall back to, in ems rounded up: the first that matches holds. A mark sits on the letter before it, except the keycap, which makes a digit an emoji.
const SCRIPTS = [
  [/\u20E3/u, 1],
  [/[\u2000-\u200A\u3000-\u303F\uFF01-\uFF60\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u, 1],
  [/[\p{Mn}\p{Me}\p{Cf}]/u, 0],
  [/[\u0391-\u03C9\u0410-\u045F\u05D0-\u05EA](?<![ЖМФШЩЪЫЮжфшщыюљњћΜΦΨφψ])/u, 0.94],
  [/[\u0620-\u06FF]/, 1.45],
  [/[\p{Script=Tamil}\p{Script=Malayalam}\p{Script=Myanmar}\p{Script=Sinhala}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Khmer}]/u, 2.6],
  [/[\u2031\u2E3A\u2E3B\p{Script=Balinese}\p{Script=Cuneiform}]/u, 3.3],
]
// The accented letters those fonts have: the plain letter, and room for a mark set beside it (ď, ľ, ơ).
const ACCENTED = /[\u00C0-\u017F\u1EA0-\u1EF9]/
// Emoji, every script not listed, and a letter so rare that another font draws it.
const OTHER = 1.85

// Made for the first word that has to be broken: it takes milliseconds, and most drawings never need it.
let segmenter = null

const graphemesOf = (word) => {
  segmenter = segmenter || new Intl.Segmenter(undefined, { granularity: 'grapheme' })

  return segmenter.segment(word)
}

// The estimated width in ems of a character. A ligature is at least the letters it decomposes into.
const characterWidth = (character, widths) => {
  if (character < '\u0080') {
    return widths[character.charCodeAt(0)]
  }

  const listed = SCRIPTS.find(([script]) => script.test(character))

  if (listed) {
    return listed[1]
  }

  const letters = character.normalize('NFKD')
  const spelled = letters === character ? OTHER : Array.from(letters).reduce((sum, letter) => sum + characterWidth(letter, widths), 0)

  return ACCENTED.test(character) ? spelled + 0.16 : Math.max(OTHER, spelled)
}

// The estimated width of a text in pixels.
const textWidth = (text, style) => {
  const widths = style.bold ? BOLD : REGULAR
  let ems = 0

  if (ASCII.test(text)) {
    for (let index = 0; index < text.length; index++) {
      ems += widths[text.charCodeAt(index)]
    }
  } else {
    for (const character of text) {
      ems += characterWidth(character, widths)
    }
  }

  return ems * style.size
}

// A value as text an XML 1.0 file can hold, on one line: a character XML forbids (a control character, half of a surrogate pair) is the replacement character, and a line break or a run of spaces is one space, as a viewer would draw it.
const plain = (value) => String(value ?? '').replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '\uFFFD').replace(/[ \t\r\n]+/g, ' ').trim()

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }
const escaped = (text) => text.replace(/[&<>"']/g, (character) => ENTITIES[character])

// A text laid out in lines no wider than `limit`: { style, rtl (whether it reads right to left), lines, width, height }. It breaks at spaces, and a word too long for a line of its own breaks between graphemes. A line that ends at a space keeps it, so the lines joined are the text whole.
const block = (value, style, limit) => {
  const text = plain(value)
  const whole = textWidth(text, style)
  const rtl = !ASCII.test(text) && RIGHT_TO_LEFT.test((STRONG.exec(text) || [''])[0])

  if (whole <= limit) {
    return { style, rtl, lines: [text], width: whole, height: style.above + style.line }
  }

  const lines = []
  const space = textWidth(' ', style)
  let widest = 0
  let line = ''
  let width = 0
  const end = () => {
    lines.push(line)
    widest = Math.max(widest, width)
    line = ''
    width = 0
  }

  text.split(' ').forEach((word, index) => {
    const size = textWidth(word, style)

    if (index) {
      line += ' '
      width += space

      if (width + size > limit) {
        end()
      }
    }

    if (size <= limit) {
      line += word
      width += size

      return
    }

    for (const { segment } of graphemesOf(word)) {
      const step = textWidth(segment, style)

      if (line && width + step > limit) {
        end()
      }

      line += segment
      width += step
    }
  })
  end()

  return { style, rtl, lines, width: widest, height: style.above + lines.length * style.line }
}

const stacked = (blocks) => blocks.reduce((sum, item) => sum + item.height, 0)

// The blocks as text elements under one another from (x, y), the top left of the first.
const written = (blocks, x, y) => {
  let top = y
  let text = ''

  blocks.forEach(({ style, rtl, lines, height }) => {
    // The baseline that centres the letters of a line in its height.
    const base = top + style.above + Math.round(style.line / 2 + style.size * 0.35)
    // The end of a right-to-left line is its left edge, so the space a line ends with starts the next one instead, where it moves nothing.
    const drawn = rtl ? lines.map((line, index) => `${index && lines[index - 1].endsWith(' ') ? ' ' : ''}${line.replace(/ $/, '')}`) : lines
    const look = rtl ? `${style.look} direction="rtl" text-anchor="end"` : style.look

    text += lines.length === 1 ? `<text x="${x}" y="${base}"${look}>${escaped(lines[0])}</text>` : `<text${look}>${drawn.map((line, index) => `<tspan x="${x}" y="${base + index * style.line}">${escaped(line)}</tspan>`).join('')}</text>`
    top += height
  })

  return text
}

// Places the units: { boxes, across, down }, the size the diagram takes. Each box is { unit, parent (its index, -1 for a root), blocks, x, y, width, height }.
const placed = (units) => {
  const index = new Map(units.map((unit, at) => [unit.key, at]))
  const depths = new Int32Array(units.length)
  const columns = []
  const boxes = units.map((unit, at) => {
    const parent = unit.parent === null ? -1 : index.get(unit.parent)
    const blocks = [block(unit.name, NAME, TEXT_WIDTH), block(unit.serving, unit.state === 'vacant' ? MARKED : SERVING, TEXT_WIDTH)]

    if (unit.reason) {
      blocks.push(block(unit.reason, MARKED, TEXT_WIDTH))
    }

    depths[at] = parent === -1 ? 0 : depths[parent] + 1
    columns[depths[at]] = blocks.reduce((widest, item) => Math.max(widest, item.width), columns[depths[at]] || 0)

    return { unit, parent, blocks, x: 0, y: 0, width: 0, height: stacked(blocks) + 2 * PAD_Y }
  })
  // Last unit first, so a child is done before its parent: the height of each unit's branch, which is its own or its children's with the gaps between them.
  const inner = new Float64Array(units.length)
  const spans = new Float64Array(units.length)
  const gapUnder = (at) => (inner[at] ? BRANCH_GAP : UNIT_GAP)

  for (let at = boxes.length - 1; at >= 0; at--) {
    const { parent, height } = boxes[at]

    spans[at] = Math.max(height, inner[at])

    if (parent !== -1) {
      inner[parent] += spans[at] + (inner[parent] ? gapUnder(at) : 0)
    }
  }

  // Where the next child of each unit goes.
  const next = new Float64Array(units.length)
  const lefts = []
  let across = 0
  let down = 0

  columns.forEach((width, depth) => {
    lefts[depth] = across + (depth ? GUTTER : 0)
    across = lefts[depth] + Math.ceil(width) + 2 * PAD_X
  })

  boxes.forEach((box, at) => {
    const { parent } = box

    box.x = lefts[depths[at]]
    box.width = Math.ceil(columns[depths[at]]) + 2 * PAD_X

    if (parent === -1) {
      box.y = down ? down + ROOT_GAP : 0
      down = box.y + spans[at]
    } else {
      box.y = next[parent]
      next[parent] += spans[at] + gapUnder(at)
    }

    next[at] = box.y
  })

  return { boxes, across, down }
}

// The SVG file of a diagram: `title`, `summary` and `legend` head it, and `units` are its boxes, each { key, name, serving (who serves in the post, or what is known of it), state (of the post; a `vacant` one is dashed), parent (the key of the unit it is drawn under, null for a root), reason (why it is a root, null when there is nothing to say) }, every unit after its parent and the units of a branch together. Throws the engine's RangeError when the file is longer than one string can be.
export const hierarchySvg = ({ title, summary, legend, units }) => {
  const head = [block(title, TITLE, HEAD_WIDTH), block(summary, NOTE, HEAD_WIDTH), block(legend, NOTE, HEAD_WIDTH)]
  const { boxes, across, down } = placed(units)
  const top = MARGIN + stacked(head) + 24
  const width = Math.max(across, Math.ceil(Math.max(...head.map((item) => item.width)))) + 2 * MARGIN
  const height = top + down + MARGIN
  let text = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONTS}" font-size="13" fill="#17212b">\n<title>${escaped(plain(title))}</title>\n<desc>${escaped(plain(`${summary} ${legend}`))}</desc>\n<rect width="${width}" height="${height}" fill="#f4f6f8"/>\n<g>${written(head, MARGIN, MARGIN)}</g>\n<g fill="none" stroke="#6b7a88">\n`

  boxes.forEach(({ unit, parent, x, y }) => {
    if (parent !== -1) {
      const from = boxes[parent]
      const start = MARGIN + from.x + from.width
      const bend = y === from.y ? '' : `H${start + GUTTER / 2}V${top + y + PORT}`

      text += `<path data-from="${escaped(from.unit.key)}" data-to="${escaped(unit.key)}" d="M${start} ${top + from.y + PORT}${bend}H${MARGIN + x}"/>\n`
    }
  })
  text += '</g>\n'
  boxes.forEach((box) => {
    const { unit } = box
    const x = MARGIN + box.x
    const y = top + box.y

    text += `<g data-key="${escaped(unit.key)}" data-post="${escaped(unit.state)}"><rect x="${x}" y="${y}" width="${box.width}" height="${box.height}" rx="3" fill="#fff" ${unit.state === 'vacant' ? VACANT_OUTLINE : OUTLINE}/>${written(box.blocks, x + PAD_X, y + PAD_Y)}</g>\n`
  })

  return `${text}</svg>\n`
}

// Whether an error is the engine's refusal of a string longer than it can hold (536,870,888 characters in V8), and no other RangeError.
export const isTooLarge = (error) => error instanceof RangeError && error.message === 'Invalid string length'
