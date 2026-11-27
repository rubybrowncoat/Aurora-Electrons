<script>
import { parseLabelRefs } from '../../utilities/label-ref'

export default {
  name: 'UiProse',
  functional: true,
  props: {
    // A string is authored prose; explicit runs keep unrestricted text out of the parser.
    text: { type: [String, Array], default: '' },
  },
  render(h, { props: { text } }) {
    if (!text) return []
    if (typeof text === 'string' && !text.includes('[[ui:')) return [text]

    const runs = typeof text === 'string' ? parseLabelRefs(text) : text

    return runs.map((run) => run.label === undefined ? run.text : h('span', { class: 'ae-label-ref' }, run.label))
  },
}
</script>
