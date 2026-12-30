// Why places could not be read, by the read, for a page whose places come from several reads of their own (the places a mission or a route names by key, the bodies, the survey locations). Each read has its problem and its retry, so that one that succeeds or fails takes nothing from another whose places are still missing. The one that has stood longest is told, and Retry runs all of them.
export default {
  data: () => ({
    // { text, retry, keys } by the name of the read.
    placeProblems: {},
  }),
  computed: {
    placeProblem() {
      const [first] = Object.values(this.placeProblems)

      return first ? first.text : ''
    },
  },
  methods: {
    // A read failed. `retry(keys)` reads again; `keys` are the places a read by key was for, and those of an earlier one that failed stay with them.
    placesFailed(name, text, retry, keys = []) {
      const { keys: before = [] } = this.placeProblems[name] || {}

      this.$set(this.placeProblems, name, { text, retry, keys: [...new Set([...before, ...keys])] })
    },

    // A read succeeded, for `keys` when it was by key: its own problem goes once none of its places is missing.
    placesRead(name, keys = []) {
      const problem = this.placeProblems[name]

      if (!problem) return
      const missing = problem.keys.filter((key) => !keys.includes(key))

      if (missing.length) this.$set(this.placeProblems, name, { ...problem, keys: missing })
      else this.$delete(this.placeProblems, name)
    },

    retryPlaceReads() {
      return Promise.all(Object.values(this.placeProblems).map(({ retry, keys }) => retry(keys)))
    },
  },
}
