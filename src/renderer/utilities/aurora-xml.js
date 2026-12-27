export const MAX_CONFIG_BYTES = 256 * 1024
const MAX_DEPTH = 16
const MAX_ELEMENTS = 4096
const MAX_ATTRIBUTES = 16
const MAX_NAME = 80

export const shown = (value) => JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}…` : value)

const NAME = /^[A-Za-z_][A-Za-z0-9_.:-]*/
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }

export class Malformed extends Error {}

// The text with its references expanded: the five predefined entities and character references, nothing else.
const decoded = (text, line) => text.replace(/&([^;&\s]{0,12});?/g, (whole, name) => {
  if (!whole.endsWith(';')) {
    throw new Malformed(`line ${line}: an ampersand starts no reference`)
  }

  if (Object.hasOwn(ENTITIES, name)) {
    return ENTITIES[name]
  }

  const number = /^#(?:x([0-9a-f]{1,6})|([0-9]{1,7}))$/i.exec(name)
  const code = number ? (number[1] !== undefined ? parseInt(number[1], 16) : Number(number[2])) : NaN

  if (Number.isInteger(code) && code > 0 && code <= 0x10ffff) {
    return String.fromCodePoint(code)
  }

  throw new Malformed(`line ${line}: the reference &${name.slice(0, 12)}; is not one of the predefined ones`)
})

// The tree of the elements of the text: `{ name, attributes (a Map), children, text, line, parent }`, or a Malformed error that says where it went wrong.
export const readTree = (source) => {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  let index = 0
  let line = 1
  let root = null
  let elements = 0
  const stack = []

  const advance = (to) => {
    for (let at = index; at < to; at++) {
      if (text.charCodeAt(at) === 10) {
        line++
      }
    }

    index = to
  }
  const until = (marker, what) => {
    const end = text.indexOf(marker, index)

    if (end < 0) {
      throw new Malformed(`line ${line}: ${what} is not closed`)
    }

    return end
  }

  while (index < text.length) {
    const open = text.indexOf('<', index)
    const run = open < 0 ? text.slice(index) : text.slice(index, open)

    if (run) {
      if (stack.length) {
        stack[stack.length - 1].text += decoded(run, line)
      } else if (run.trim()) {
        throw new Malformed(`line ${line}: text stands outside the root element`)
      }

      advance(open < 0 ? text.length : open)
    }

    if (open < 0) {
      break
    }

    if (text.startsWith('<!--', index)) {
      advance(until('-->', 'a comment') + 3)
    } else if (text.startsWith('<![CDATA[', index)) {
      const end = until(']]>', 'a CDATA section')

      if (!stack.length) {
        throw new Malformed(`line ${line}: text stands outside the root element`)
      }

      stack[stack.length - 1].text += text.slice(index + 9, end)
      advance(end + 3)
    } else if (text.startsWith('<!', index)) {
      throw new Malformed(`line ${line}: a document type declaration is not read`)
    } else if (text.startsWith('<?', index)) {
      advance(until('?>', 'a processing instruction') + 2)
    } else if (text.startsWith('</', index)) {
      const end = until('>', 'an end tag')
      const name = text.slice(index + 2, end).trim()
      const element = stack.pop()

      if (!element || element.name !== name) {
        throw new Malformed(`line ${line}: the end tag ${shown(name)} closes ${element ? `the element ${shown(element.name)}` : 'no element'}`)
      }

      advance(end + 1)
    } else {
      const startLine = line
      const named = NAME.exec(text.slice(index + 1, index + 1 + MAX_NAME + 1))

      if (!named || named[0].length > MAX_NAME) {
        throw new Malformed(`line ${line}: a tag has no name the format allows`)
      }

      if (root && !stack.length) {
        throw new Malformed(`line ${line}: a second root element ${shown(named[0])} follows the first`)
      }

      if (stack.length >= MAX_DEPTH) {
        throw new Malformed(`line ${line}: the elements nest deeper than ${MAX_DEPTH}`)
      }

      if (++elements > MAX_ELEMENTS) {
        throw new Malformed(`line ${line}: the file holds more than ${MAX_ELEMENTS} elements`)
      }

      const element = { name: named[0], attributes: new Map(), children: [], text: '', line: startLine, parent: stack.length ? stack[stack.length - 1] : null }
      let at = index + 1 + named[0].length
      let closed = false

      for (;;) {
        const space = /^\s*/.exec(text.slice(at, at + 4096))[0].length

        at += space

        if (text.startsWith('/>', at)) {
          closed = true
          at += 2
          break
        }

        if (text[at] === '>') {
          at += 1
          break
        }

        const attribute = /^([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*("([^"<]*)"|'([^'<]*)')/.exec(text.slice(at, at + MAX_NAME + 16 + 4096))

        if (!space || !attribute || attribute[1].length > MAX_NAME) {
          throw new Malformed(`line ${line}: the tag ${shown(element.name)} is not well formed`)
        }

        if (element.attributes.has(attribute[1])) {
          throw new Malformed(`line ${line}: the attribute ${shown(attribute[1])} is given twice`)
        }

        if (element.attributes.size >= MAX_ATTRIBUTES) {
          throw new Malformed(`line ${line}: the tag ${shown(element.name)} has more than ${MAX_ATTRIBUTES} attributes`)
        }

        element.attributes.set(attribute[1], decoded(attribute[3] !== undefined ? attribute[3] : attribute[4], line))
        at += attribute[0].length
      }

      if (element.parent) {
        element.parent.children.push(element)
      } else {
        root = element
      }

      if (!closed) {
        stack.push(element)
      }

      advance(at)
    }
  }

  if (stack.length) {
    throw new Malformed(`line ${line}: the element ${shown(stack[stack.length - 1].name)} is not closed`)
  }

  if (!root) {
    throw new Malformed('holds no element')
  }

  return root
}
