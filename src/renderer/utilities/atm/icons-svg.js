// Both sides of the workspace boundary accept the same small, static SVG language. Match every byte of markup, not just suspicious substrings. Backups must round-trip without serialising XML.
export const ICON_LIMIT = 256 * 1024

const shapes = {
  svg: ['xmlns', 'xmlns:xlink', 'viewBox', 'width', 'height', 'version', 'preserveAspectRatio'],
  g: [],
  path: ['d'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  polygon: ['points'],
  polyline: ['points'],
  title: [],
  desc: [],
}
const paint = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'fill-rule', 'opacity', 'fill-opacity', 'stroke-opacity', 'width', 'height']
const number = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y
const args = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }
const transformArgs = { translate: [1, 2], scale: [1, 2], rotate: [1, 3], matrix: [6], skewX: [1], skewY: [1] }

function check (allowed) {
  if (!allowed) {
    throw new Error('Use a static SVG with paths or basic shapes and solid colours. Remove scripts, links, fonts and effects.')
  }
}

function numbers (value) {
  const parts = value.trim().split(/[\s,]+/)

  check(parts.every((part) => {
    number.lastIndex = 0

    return number.test(part) && number.lastIndex === part.length && Math.abs(Number(part)) <= 1000000
  }))

  return parts
}

// Arc flags can be adjacent to each other and to the next coordinate.
function pathData (value) {
  check(/^[Mm]/.test(value))
  let command = ''
  let count = 0
  let index = 0

  while (index < value.length) {
    const char = value[index].toLowerCase()

    if (Object.hasOwn(args, char)) {
      check(!command || command === 'z' || (count && count % args[command] === 0))
      command = char
      count = 0
      index++
    } else if (/\s/.test(char)) {
      index++
    } else if (char === ',') {
      check(count && /^[\s]*[.\d+-]/.test(value.slice(index + 1)))
      index++
    } else {
      check(command && command !== 'z')
      if (command === 'a' && [3, 4].includes(count % 7)) {
        check(char === '0' || char === '1')
        index++
      } else {
        number.lastIndex = index
        const part = number.exec(value)

        check(part && Math.abs(Number(part[0])) <= 1000000)
        index = number.lastIndex
      }
      count++
    }
  }
  check(command === 'z' || (count && count % args[command] === 0))
}

function attribute (name, value) {
  switch (name) {
    case 'xmlns': return value === 'http://www.w3.org/2000/svg'
    case 'xmlns:xlink': return value === 'http://www.w3.org/1999/xlink'
    case 'version': return /^1\.[01]$/.test(value)
    case 'preserveAspectRatio': return /^(none|x(Min|Mid|Max)Y(Min|Mid|Max)( meet| slice)?)$/.test(value)
    case 'class': case 'id': return /^[\w .-]*$/.test(value)
    case 'd':
      pathData(value)

      return true
    case 'points': {
      const count = numbers(value).length

      return count >= 4 && count % 2 === 0
    }
    case 'viewBox': {
      const box = numbers(value)

      return box.length === 4 && box[2] > 0 && box[3] > 0
    }
    case 'transform': {
      const transform = /[\s,]*(\w+)\(([^()]*)\)/y
      let index = 0

      while (index < value.length) {
        const part = transform.exec(value)

        check(part && Object.hasOwn(transformArgs, part[1]) && transformArgs[part[1]].includes(numbers(part[2]).length))
        index = transform.lastIndex
      }

      return true
    }
    case 'style': return value.split(';').every((item) => {
      if (!item.trim()) {
        return true
      }
      const [key, val, ...extra] = item.split(':').map((part) => part.trim())

      return !extra.length && val && paint.includes(key) && attribute(key, val)
    })
    case 'fill': case 'stroke': return /^(?:#[a-f\d]{3}(?:[a-f\d]{3})?|[a-z]+|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i.test(value)
    case 'stroke-linecap': return /^(butt|square|round)$/.test(value)
    case 'stroke-linejoin': return /^(bevel|miter|round)$/.test(value)
    case 'fill-rule': return /^(nonzero|evenodd)$/.test(value)
    default: return numbers(value.replace(/(?:px|%)$/, '')).length === 1
  }
}

export function validateIcon (bytes) {
  if (bytes.byteLength > ICON_LIMIT) {
    throw new Error('The SVG exceeds 256 KiB.')
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const token = /[ \n\t\r]+|<!--(?:[^-]|-(?!-))*-->|<\/?[A-Za-z]+[^<>]*>|[^<]+/y
  const attr = /\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y
  const stack = []
  let root = false
  let drawing = false
  let elements = 0
  let index = /^<\?xml version=(["'])1\.0\1(?: encoding=(["'])[Uu][Tt][Ff]-8\2)?(?: standalone=(["'])(?:yes|no)\3)?\?>/.exec(text)?.[0].length || 0

  check(!/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD]/.test(text))
  while (index < text.length) {
    token.lastIndex = index
    const part = token.exec(text)?.[0]

    check(part)
    index = token.lastIndex
    if (part.startsWith('<!--') || !part.trim()) {
      continue
    }
    const parent = stack[stack.length - 1]

    if (part.startsWith('</')) {
      check(parent && part.slice(2, -1).trimEnd() === stack.pop())
    } else if (part[0] !== '<') {
      check((parent === 'title' || parent === 'desc') && !part.includes('&') && !part.includes(']]>'))
    } else {
      const tag = /^<([A-Za-z]+)/.exec(part)[1]
      const seen = new Set()

      check(Object.hasOwn(shapes, tag) && ++elements <= 1024 && stack.length < 24)
      check(tag === 'svg' ? !root : parent === 'svg' || parent === 'g')
      root = true
      attr.lastIndex = tag.length + 1
      let end = attr.lastIndex
      let pair

      while ((pair = attr.exec(part))) {
        end = attr.lastIndex
        const name = pair[1]
        const value = pair[2] ?? pair[3]

        check(!seen.has(name) && (shapes[tag].includes(name) || (paint.includes(name) && name !== 'width' && name !== 'height') || ['id', 'class', 'style', 'transform'].includes(name)))
        check(!value.includes('&') && attribute(name, value.trim()))
        seen.add(name)
      }
      check(/^\s*\/?>$/.test(part.slice(end)))
      if (tag === 'path') {
        check(seen.has('d'))
      }
      if (!['svg', 'g', 'title', 'desc'].includes(tag)) {
        drawing = true
      }
      if (!part.endsWith('/>')) {
        stack.push(tag)
      }
    }
  }
  check(drawing && !stack.length)

  return text
}

export function iconUrl (bytes) {
  // SVG fragments exported for inline use may lack the namespace required by an image decoder.
  const text = validateIcon(bytes)
  const image = text.includes('xmlns=') ? text : text.replace(/<!--[\s\S]*?-->/g, '').replace(/<svg(?=[\s>])(?![^>]*\sxmlns\s*=)/, '<svg xmlns="http://www.w3.org/2000/svg"')

  return `data:image/svg+xml,${encodeURIComponent(image)}`
}
