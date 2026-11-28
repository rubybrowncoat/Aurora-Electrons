import { clearAnchors } from '../utilities/guide/anchor-registry'
import { publishTopics } from '../utilities/guide/registration'

// A route page owns its guide topics and publishes them under its own owner, so topics of pages mounted together never replace each other. Selectors choose literal copy from values already held by the page; anchor availability comes from the registry, not from selecting or removing cards.
export default {
  data () {
    // The id of this instance as a guide owner; anchors and topics registered under it, and it alone, can clear them.
    // Kept in data (not underscore-prefixed) so `provide` finds it: `provide` runs after data, before `created`.
    return { guideOwner: `guide-${Math.random().toString(36).slice(2, 10)}` }
  },
  created () {
    this.registerGuideTopics()
  },
  provide () {
    return { guideOwner: this.guideOwner }
  },
  watch: {
    guideTopics: 'registerGuideTopics',
    guideState: { handler: 'registerGuideTopics', deep: true },
  },
  beforeDestroy () {
    this.$store.commit('guide/clearTopics', this.guideOwner)
    const revision = clearAnchors(this.guideOwner)

    if (revision !== null) this.$store.commit('guide/bumpRevision', revision)
  },
  methods: {
    registerGuideTopics () {
      if (!this.guideTopics) return

      publishTopics(this.$store, { source: this.guideTopics, state: this.guideState, owner: this.guideOwner })
    },
  },
}
