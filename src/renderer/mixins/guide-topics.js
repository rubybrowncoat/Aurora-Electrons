// Composes a page's or panel's guide context: the topics it owns, registered under this instance so a departing
// component can never clear a replacement's registration. The definitions are plain data — title, a stable `id`,
// a subtitle and cards (`title`, `body`, optional `detail`, optional `anchor`) — and never read the database or
// recalculate anything; existing state supplies what is available.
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
    '$route.path': 'registerGuideTopics',
  },
  beforeDestroy () {
    this.$store.commit('guide/clearTopics', this.guideOwner)
    this.$store.commit('guide/clearAnchors', this.guideOwner)
  },
  methods: {
    registerGuideTopics () {
      const topics = this.guideTopics

      if (!topics) return

      if (process.env.NODE_ENV !== 'production' && topics.some(({ id }) => !id)) {
        console.warn('guide-topics: every topic needs a stable id', this.$options.name, topics.map(({ title }) => title))
      }

      this.$store.commit('guide/setTopics', { topics, owner: this.guideOwner, key: this.$route.path })
    },
  },
}
