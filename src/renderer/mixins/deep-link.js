import { userActed } from '../plugins/navigation'
import { cleanQuery, sameQuery } from '../utilities/deep-links'

// Finding a section alone must not clear the page's restored selections. A page may also need a specific view or filter to show the section.
const sectionOnly = (query) => query.find && Object.keys(query).length === 1

// Keeps a page's focus, the one thing it is open on, and its route's query (utilities/deep-links.js) in step.
//
// The page provides:
// - `applyLink(query)`, a method that sets the focus to what the query names; a key the query leaves out means no focus there, or the page's default. It runs when the page opens with a query, after the page's own `created`, so a link wins over anything the page restores; and again when Back, Forward or a link changes the query while the page stays open. A page opened without a query keeps whatever focus it restores itself. Each time, the route then takes the focus the page settled on, so a query that left the focus as it was, or named one the page corrected, still leaves its entry with the page's focus.
// - `linkQuery`, a computed: the focus as a query, `{}` for none, or null while the page can't tell yet. When it differs from the route's, the route follows it. A focus the user moved is a new history entry, so Back returns to the focus before it; while the page settles on what it opened on or what the route asked for (no key or pointer press since the route changed, or a focus it couldn't tell before), the current entry is updated instead.
// - `linkLabel`, an optional computed naming the focus, such as a system's name, for the history menus and trail.
//
// While the router leaves the page, the route already belongs to the next one; the page then neither applies that route's query nor follows its own focus onto it.
//
// A page a custom page hosts (pages/custom.vue, `sectionHost`) is never on its link path: it neither reads nor writes the custom page's route, and takes its focus from the custom page's entry (`sectionHost.pins`, a link query), applied once as it mounts.
export default {
  inject: { sectionHost: { default: null } },
  computed: {
    linkStep () {
      return { path: this.$route.fullPath, label: this.linkLabel || null }
    },
  },
  watch: {
    '$route.query' (query, previous) {
      if (!this.onLinkPath()) return

      if (previous.find && previous.find !== query.find) this.leaveTask?.(previous)
      if (!sectionOnly(query) && (this.linkQuery === null || !sameQuery(query, this.linkQuery))) {
        this.applyLink(query)
        this.followFocus(this.linkQuery, false)
      }
    },
    linkQuery (query, previous) {
      if (this.$route.query.find && query && previous && sameQuery(query, previous)) return

      this.followFocus(query, previous !== null && userActed())
    },
    linkStep: {
      immediate: true,
      handler (step) {
        if (this.onLinkPath()) {
          this.$store.commit('navigation/label', step)
        }
      },
    },
  },
  beforeCreate () {
    this.linkPath = this.$route.path
  },
  beforeMount () {
    const query = this.linkedQuery()

    if (Object.keys(query).length && !sectionOnly(query)) {
      this.applyLink(query)
    }

    this.followFocus(this.linkQuery, false)
  },
  methods: {
    onLinkPath () {
      return !this.sectionHost && this.$route.path === this.linkPath
    },
    // The query the page's focus comes from: its route's, or the custom page entry's for a hosted page.
    linkedQuery () {
      return this.sectionHost ? this.sectionHost.pins : this.$route.query
    },
    // Picking the current URL again does not trigger a route watcher. Reapply the explicit task, not a bare section jump.
    reopenLink () {
      const query = this.linkedQuery()

      if (!sectionOnly(query)) this.applyLink(query)
    },
    followFocus (query, step) {
      // Keep the task and its transient controls on Back and Forward. A later choice by hand starts a normal focus entry.
      if (query && this.onLinkPath() && (step || !this.$route.query.find) && !sameQuery(query, this.$route.query)) {
        const location = { path: this.linkPath, query: cleanQuery(query) }

        if (step) {
          this.$router.push(location)
        } else {
          this.$router.replace(location)
        }
      }
    },
  },
}
