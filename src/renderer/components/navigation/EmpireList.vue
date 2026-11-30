<template>
  <div class="empire-list">
    <template v-for="game in games">
      <div :key="`game-${game.GameID}`" class="empire-list__game" :class="{ 'empire-list__game--pick': game.Races.length === 1 }" @click="game.Races.length === 1 ? pick(game) : null">
        {{ game.GameName }} · {{ game.date }}
      </div>
      <div v-if="showRules && game.rules && game.rules.length" :key="`rules-${game.GameID}`" class="empire-list__rules" data-game-rules>
        <span v-for="rule in game.rules" :key="rule.key" class="empire-list__rule" :data-rule="rule.key">{{ rule.text }}</span>
      </div>
      <div :key="`races-${game.GameID}`" class="empire-list__races">
        <div v-for="race in game.Races" :key="`race-${race.RaceID}`" class="empire-list__race" :class="{ 'empire-list__race--active': game.GameID === GameID && race.RaceID === RaceID }" role="link" tabindex="0" @click="pick(game, race)" @keydown.enter="pick(game, race)">
          <empire-avatar :race="race" :size="36" class="empire-list__avatar" />
          <div class="empire-list__title">{{ race.RaceTitle }}</div>
          <div>
            <v-chip v-if="race.kind.type === 'player'" x-small label outlined color="primary" data-kind="player">{{ race.kind.label }}</v-chip>
            <v-chip v-else-if="race.kind.type === 'npr'" x-small label data-kind="npr">{{ race.kind.label }}</v-chip>
            <v-chip v-else x-small label dark color="error" data-kind="special"><v-icon x-small left>mdi-skull-outline</v-icon>{{ race.kind.label }}</v-chip>
          </div>
          <div class="empire-list__details">{{ details(race) }}<template v-if="showRules && race.noResearch === true"> · <span data-no-research>{{ noResearchRule }}</span></template></div>
        </div>
      </div>
    </template>
  </div>
</template>

<script>
import { mapActions, mapGetters } from 'vuex'

import { empireDetails } from '../../utilities/empires'
import { thousandsSeparator } from '../../utilities/math'
import { NO_RESEARCH_RULE } from '../../utilities/game-rules'
import EmpireAvatar from './EmpireAvatar.vue'

// Every game with its races: the flyout from the rail's Empires entry and the Empires page. Picking a race selects it (a game with one race can be picked from its header). A game's races take as many columns as fit, one in the flyout. Coloured by `--sc` / `--sc-soft` of whoever styles it. With `showRules` each game lists the rules it runs under that differ from the game's defaults, and each race whose No Research Projects setting is on says so.
export default {
  components: {
    EmpireAvatar,
  },
  props: {
    // The shape `loadEmpires` returns.
    games: {
      type: Array,
      required: true,
    },
    // List each game's non-default rules and each race's no-research setting (the Empires page).
    showRules: {
      type: Boolean,
      default: false,
    },
  },
  computed: {
    ...mapGetters([
      'config',
      'GameID',
      'RaceID',
    ]),

    noResearchRule () {
      return NO_RESEARCH_RULE
    },

    separator () {
      return thousandsSeparator(this.config.get('selectedSeparator', 'Tick'))
    },
  },
  methods: {
    ...mapActions([
      'changeGame',
    ]),

    details (race) {
      return empireDetails(race, this.separator)
    },
    pick (game, race) {
      this.changeGame({ game, race })
      this.$emit('pick')
    },
  },
}
</script>

<style lang="scss" scoped>
.empire-list__game {
  padding: 12px 10px 6px;
  font-size: calc(12px * var(--ae-font-scale));
  font-weight: 500;
  letter-spacing: .04em;
  color: var(--ae-muted);
}

.empire-list__rules {
  padding: 0 10px 6px;
  font-size: calc(12px * var(--ae-font-scale));
  line-height: 1.4;
  color: var(--ae-muted);
}

.empire-list__rule + .empire-list__rule::before {
  content: ' · ';
}

.empire-list__game--pick {
  cursor: pointer;
}

.empire-list__races {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  column-gap: 8px;
}

.empire-list__race {
  display: grid;
  grid-template-columns: 36px 1fr auto;
  gap: 2px 12px;
  align-items: center;
  padding: 10px;
  border-radius: 8px;
  cursor: pointer;
  color: var(--ae-ink);

  &:hover {
    background: var(--ae-hover);
  }
}

.empire-list__race--active,
.empire-list__race--active:hover {
  background: var(--sc-soft);
}

// The kind chip of the player's race is outlined in the focus colour, whose text is under 4.5:1 on the wash of the active race in Light and in Dark (the neutral accent over the surface): its text takes the ink and its outline stays in the focus colour.
.empire-list__race .v-chip--outlined {
  color: var(--ae-ink) !important;
  border-color: var(--ae-primary) !important;
}

.empire-list__avatar {
  grid-row: span 2;
  align-self: start;
}

.empire-list__title {
  min-width: 0;
  font-size: calc(14px * var(--ae-font-scale));
  font-weight: 500;
}

.empire-list__details {
  grid-column: 2 / 4;
  font-size: calc(12px * var(--ae-font-scale));
  line-height: 1.4;
  color: var(--ae-muted);
}
</style>
