<template>
  <div class="body-2" role="status" data-history-unmatched>
    <div v-if="failure && failure.stage === 'readonly'" data-history-readonly>
      <div class="font-weight-medium">Another window or tab records history for this database.</div>
      Open this page there, or close the recording window or tab to continue here.
    </div>
    <div v-else-if="failure">The save could not be matched to a campaign, so the race's settings are unavailable.</div>
    <template v-else>
      <v-progress-linear indeterminate class="mb-2" />
      Matching the save to a campaign.
    </template>
  </div>
</template>

<script>
export default {
  name: 'CampaignWait',
  computed: {
    failure() {
      const game = Number(this.$store.getters.GameID)

      return this.$store.state.history.failures.find(({ GameID }) => GameID === null || GameID === game)
    },
  },
}
</script>
