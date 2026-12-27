<template>
  <medal-board :key="$store.state.savePath" ref="board" :workspace="workspace" :active="active" />
</template>

<script>
import MedalBoard from './MedalBoard.vue'

export default {
  components: { MedalBoard },
  props: {
    workspace: { type: Object, default: null },
    theme: { type: Object, required: true },
    active: Boolean,
  },
  methods: {
    async portableMedals (options) {
      return await this.$refs.board.portableMedals(options)
    },
    async importPortableMedals (sections) {
      return await this.$refs.board.importPortableMedals(sections)
    },
    async canLeave () {
      return this.$refs.board.canLeave()
    },
  },
}
</script>
