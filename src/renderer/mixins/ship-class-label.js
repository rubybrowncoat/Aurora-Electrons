import { CLASS_LABEL_KEY, classLabelMode, classLabelOf, hullFor } from '../utilities/ship-class-label'

export default {
  computed: {
    classNameMode() {
      return classLabelMode(this.$store.getters.config.get(CLASS_LABEL_KEY))
    },
    classHullCatalog() {
      return this.$store.state.shipClassLabels?.catalog
    },
  },
  methods: {
    shipClassLabel(name, id, knownHull) {
      if (!name || this.classNameMode === 'name') return name

      return classLabelOf(name, this.classNameMode, hullFor(this.classHullCatalog?.own, id, name) || knownHull)
    },
    alienClassLabel(name, id, knownHull) {
      if (!name || this.classNameMode === 'name') return name

      return classLabelOf(name, this.classNameMode, hullFor(this.classHullCatalog?.alien, id, name) || knownHull)
    },
  },
}
