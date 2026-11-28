<template>
  <div class="history-buttons">
    <help-tooltip v-for="direction in directions" :key="direction.key" :prose="directionTooltip(direction)" placement="bottom" :disabled="menu.open">
      <template #activator="{ on, attrs }">
        <v-btn icon :disabled="!direction.entries.length || direction.entries[0].disabled" v-bind="attrs" v-on="on" @click="jump(direction.entries[0].index)" @contextmenu.prevent="openMenu($event, direction.key)">
          <v-icon>{{ direction.icon }}</v-icon>
        </v-btn>
      </template>
    </help-tooltip>

    <v-menu v-model="menu.open" :position-x="menu.x" :position-y="menu.y" absolute offset-y>
      <v-list dense min-width="240">
        <v-subheader>{{ menu.direction === 'back' ? 'Back to' : 'Forward to' }}</v-subheader>
        <v-list-item v-for="entry in menuEntries" :key="entry.index" :disabled="entry.disabled" @click="jump(entry.index)">
          <v-list-item-icon class="mr-3">
            <v-icon small :style="entry.style" class="history-buttons__icon">{{ entry.icon }}</v-icon>
          </v-list-item-icon>
          <v-list-item-title>{{ entry.title }}</v-list-item-title>
        </v-list-item>
      </v-list>
    </v-menu>
  </div>
</template>

<script>
import { mapActions, mapGetters } from 'vuex'

import HelpTooltip from '../help/HelpTooltip.vue'
import { activeAppearance } from '../../utilities/appearance'
import { pageByRoute, sectionById } from '../../utilities/navigation'
import { sectionStyle } from './section-style'

export default {
  components: { HelpTooltip },
  data () {
    return {
      menu: { open: false, x: 0, y: 0, direction: 'back' },
    }
  },
  computed: {
    ...mapGetters('navigation', [
      'backEntries',
      'forwardEntries',
    ]),

    directions () {
      return [
        { key: 'back', label: 'Back', icon: 'mdi-arrow-left', shortcut: 'Alt ←', entries: this.describe(this.backEntries) },
        { key: 'forward', label: 'Forward', icon: 'mdi-arrow-right', shortcut: 'Alt →', entries: this.describe(this.forwardEntries) },
      ]
    },
    menuEntries () {
      return this.directions.find(({ key }) => key === this.menu.direction).entries
    },
  },
  methods: {
    ...mapActions('navigation', [
      'jump',
    ]),

    directionTooltip (direction) {
      const [entry] = direction.entries
      const shortcut = ` · ${direction.shortcut}`

      return entry ? [{ text: `${direction.label} to ` }, { label: entry.pageTitle }, { text: `${entry.label ? ` · ${entry.label}` : ''}${shortcut}` }] : `${direction.label}${shortcut}`
    },

    describe (entries) {
      return entries.map(({ index, path, label, disabled }) => {
        const page = pageByRoute[path.split('?')[0]]

        return { index, disabled, pageTitle: page.title, label, title: label ? `${page.title} · ${label}` : page.title, icon: page.icon, style: sectionStyle(activeAppearance(), sectionById[page.section]) }
      })
    },

    openMenu (event, direction) {
      const [nearest] = this.directions.find(({ key }) => key === direction).entries

      if (!nearest || nearest.disabled) {
        return
      }

      this.menu = { open: false, x: event.clientX, y: event.clientY, direction }
      this.$nextTick(() => {
        this.menu.open = true
      })
    },
  },
}
</script>

<style lang="scss" scoped>
.history-buttons {
  display: flex;
  align-items: center;
  gap: 2px;
}

.history-buttons__icon {
  color: var(--sc) !important;
}
</style>
