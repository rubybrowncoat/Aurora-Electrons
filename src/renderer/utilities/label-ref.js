// eslint-disable-next-line no-useless-escape
const LABEL_REF = /\[\[ui:([^\[\]\n]+)\]\]/g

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

export const parseLabelRefs = (text) => {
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

const project = (text, quoted) => {
  if (!text.includes('[[ui:')) return text

  let result = ''
  let end = 0
  eachLabelRef(text, (label, start, next) => {
    result += text.slice(end, start) + (quoted ? `"${label}"` : label)
    end = next
  })
  return end ? result + text.slice(end) : text
}

export const stripLabelRefs = (text) => project(text, false)
export const quoteLabelRefs = (text) => project(text, true)

// Runs as words: a label as its plain words, or in double quotes for a sentence copied out of the app, where the bold is lost.
export const labelRefWords = (runs, quoted = false) => {
  let result = ''

  for (const { text, label } of runs) result += label === undefined ? text : quoted ? `"${label}"` : label

  return result
}
