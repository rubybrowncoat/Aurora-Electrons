<script>
import ExternalLink from '../ExternalLink.vue'
import { LINE_BREAK, parseLabelRefs } from '../../utilities/label-ref'

const STEP = /^\d+\. /

export default {
  name: 'UiProse',
  functional: true,
  props: {
    // A string is authored prose; explicit runs keep unrestricted text out of the parser.
    text: { type: [String, Array], default: '' },
  },
  render(h, { props: { text } }) {
    if (!text) return []
    if (typeof text === 'string' && !text.includes('[[ui:') && !text.includes('[[link:') && !text.includes(LINE_BREAK)) return [text]

    // A link of authored prose opens in the system browser (ExternalLink); only an https address is drawn as one.
    const nodesOf = (runs) => runs.map((run) => run.label !== undefined ? h('span', { class: 'ae-label-ref' }, run.label) : typeof run.href === 'string' && run.href.startsWith('https://') ? h(ExternalLink, { props: { href: run.href } }, run.text) : run.text)

    if (typeof text !== 'string' || !text.includes(LINE_BREAK)) return nodesOf(typeof text === 'string' ? parseLabelRefs(text) : text)

    // Authored prose with line breaks (LINE_BREAK): each line is a line of its own, and consecutive lines that begin "1. ", "2. " … are one list of steps.
    const groups = []

    for (const line of text.split(LINE_BREAK)) {
      const last = groups[groups.length - 1]

      if (STEP.test(line) && last && last.steps) last.lines.push(line)
      else groups.push({ steps: STEP.test(line), lines: [line] })
    }

    return groups.map(({ steps, lines }) => steps ? h('span', { class: 'ae-prose-steps', attrs: { role: 'list' } }, lines.map((line) => h('span', { class: 'ae-prose-step', attrs: { role: 'listitem' } }, nodesOf(parseLabelRefs(line))))) : h('span', { class: 'ae-prose-line' }, nodesOf(parseLabelRefs(lines[0]))))
  },
}
</script>
