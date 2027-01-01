<template>
  <div class="plan-shipyards" data-plan="shipyards">
    <span class="body-2 text--secondary">{{ name }} on other pages</span>
    <template v-if="links.length">
      <v-btn v-for="{ key, icon, text, to } in links" :key="key" text class="plan-shipyards__button" :to="to" :data-shipyards-link="key"><v-icon small left>{{ icon }}</v-icon>{{ text }}</v-btn>
    </template>
    <span v-else-if="ahead" class="body-2" data-plan="shipyards-ahead">This plan was saved at a later game time than this save. Use it on this save to compare its refits, yards and deployment.<v-btn small text class="ml-2" data-plan-action="move" @click="$emit('move')">Use on this save</v-btn></span>
    <span v-else-if="changed" class="body-2" data-plan="shipyards-changed">The plan was changed elsewhere since it was opened here. Open it again to compare its refits, yards and deployment.<v-btn small text class="ml-2" data-plan-action="reopen" @click="$emit('reopen')">Open again</v-btn></span>
    <span v-else class="body-2" data-plan="shipyards-unsaved">Save the plan to compare this alternative's refit, yards and deployment.</span>
  </div>
</template>

<script>
import { linkTo } from '../../../utilities/deep-links'
import { pageByRoute } from '../../../utilities/navigation'

// The refit of a link, opened on its own panel, which the page has after the refit matrix.
const refitLink = (ends) => {
  const { path, query } = linkTo.shipyards(ends)

  return { path, query: { ...query, find: 'shipyards.selected-refit' } }
}

// The ways from the selected fit to the yards and to a deployment. The saved class goes by its ID and an alternative by the record it is saved in, so an alternative with unsaved changes has no link until the plan is saved.
export default {
  name: 'PlanShipyards',
  props: {
    name: { type: String, required: true },
    // The saved class, null for a blank hull, with the name to show.
    baseId: { type: Number, default: null },
    baseName: { type: String, default: '' },
    saved: { type: Boolean, required: true },
    // { plan, alternative, name } of the alternative as it was last saved, null while it is not.
    kept: { type: Object, default: null },
    // Whether the record holds another revision than the one on the page.
    changed: { type: Boolean, required: true },
    // Whether the record was saved at a later game time than the open save.
    ahead: { type: Boolean, default: false },
    // The fit in the Deployment Planner, null while it has no link.
    deployment: { type: Object, default: null },
  },
  computed: {
    links() {
      const { baseId, baseName, saved, kept } = this
      const deployment = this.deployment ? [{ key: 'deployment', icon: pageByRoute['/deployment'].icon, text: 'Deployment', to: this.deployment }] : []
      const from = { key: 'refit-from', icon: 'mdi-arrow-right', text: saved ? 'Refits from it' : `Refit from ${baseName}` }
      const to = { key: 'refit-to', icon: 'mdi-arrow-left', text: saved ? 'Refits to it' : `Refit back to ${baseName}` }
      const readiness = { key: 'readiness', icon: pageByRoute['/shipyards'].icon, text: 'Yard readiness' }

      if (saved) return [{ ...from, to: refitLink({ from: baseId }) }, { ...to, to: refitLink({ to: baseId }) }, { ...readiness, to: linkTo.shipyards({ view: 'readiness', to: baseId }) }, ...deployment]
      if (!kept) return []
      const refits = baseId === null ? [] : [{ ...from, to: refitLink({ from: baseId, ...kept }) }, { ...to, to: refitLink({ to: baseId, ...kept }) }]

      return [...refits, { ...readiness, to: linkTo.shipyards({ view: 'readiness', ...kept }) }, ...deployment]
    },
  },
}
</script>

<style lang="scss">
.plan-shipyards {
  display: flex;
  flex: 1 1 100%;
  flex-wrap: wrap;
  align-items: center;
  min-height: 36px;
  gap: 4px 12px;
}

.plan-shipyards__button.v-btn {
  letter-spacing: normal;
  text-transform: none;
}
</style>
