// eslint-disable-next-line no-useless-escape
const LABEL_REF = /\[\[ui:([^\[\]\n]+)\]\]/g
// An external link in authored prose: `[[link:https://…|text]]`, an https address and the words shown for it. UiProse draws it as an ExternalLink, which opens it in the system browser; plain text keeps only its words.
// eslint-disable-next-line no-useless-escape
const LINK = /\[\[link:(https:\/\/[^\s|\[\]]+)\|([^\[\]\n]+)\]\]/g

const eachLabelRef = (text, visit) => {
  let at = 0
  let depth = 0

  for (const { 0: token, 1: label, index } of text.matchAll(LABEL_REF)) {
    // A match inside doubled brackets belongs to the malformed outer reference, not to the prose around it.
    while (at < index) {
      if (text.startsWith('[[', at)) {
        depth++
        at += 2
      } else if (text.startsWith(']]', at)) {
        depth = Math.max(0, depth - 1)
        at += 2
      } else {
        if (text[at] === '\n') depth = 0
        at++
      }
    }
    if (at > index) continue

    at = index + token.length
    if (!depth && label.trim()) visit(label, index, at)
  }
}

// The text cut at its links: strings of prose, and a `{ text, href }` for each link.
const splitLinks = (text) => {
  const parts = []
  let end = 0

  for (const { 0: token, 1: href, 2: words, index } of text.matchAll(LINK)) {
    if (!words.trim()) continue
    parts.push(text.slice(end, index), { text: words, href })
    end = index + token.length
  }
  parts.push(text.slice(end))

  return parts
}

const parseUi = (text) => {
  const runs = []
  let end = 0

  if (text.includes('[[ui:')) {
    eachLabelRef(text, (label, start, next) => {
      if (start > end) runs.push({ text: text.slice(end, start) })
      runs.push({ label })
      end = next
    })
  }
  if (end < text.length) runs.push({ text: text.slice(end) })

  return runs
}

// Runs of `{ text }`, `{ label }` and, for a link, `{ text, href }`: a reader that knows no links shows its words as text.
export const parseLabelRefs = (text) => (text.includes('[[link:') ? splitLinks(text).flatMap((part) => (typeof part === 'string' ? parseUi(part) : [part])) : parseUi(text))

const projectUi = (text, quoted) => {
  if (!text.includes('[[ui:')) return text

  let result = ''
  let end = 0
  eachLabelRef(text, (label, start, next) => {
    result += text.slice(end, start) + (quoted ? `"${label}"` : label)
    end = next
  })
  return end ? result + text.slice(end) : text
}

const projectLinks = (text, quoted) => (text.includes('[[link:') ? splitLinks(text).map((part) => (typeof part === 'string' ? projectUi(part, quoted) : part.text)).join('') : projectUi(text, quoted))

// A line break in authored prose: `[[br]]` starts a new line, and lines that begin "1. ", "2. " … form a list of steps (UiProse). A plain newline cannot be used: copy literals of the guide's state selectors must keep their source form. Plain text reads it as a space.
export const LINE_BREAK = '[[br]]'

const project = (text, quoted) => projectLinks(text.split(LINE_BREAK).join(' '), quoted)

export const stripLabelRefs = (text) => project(text, false)
export const quoteLabelRefs = (text) => project(text, true)

// Runs as words: a label as its plain words, or in double quotes for a sentence copied out of the app, where the bold is lost.
export const labelRefWords = (runs, quoted = false) => {
  let result = ''

  for (const { text, label } of runs) result += label === undefined ? text : quoted ? `"${label}"` : label

  return result
}
