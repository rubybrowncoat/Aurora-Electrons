// Install before the app starts. Hold the recorder's answer until both the page and the pass are ready, in either order. Dropping just the answers queued when the page arrives would let a later resolution through.
const holdRecorder = (page) => page.addInitScript(() => {
  let app

  Object.defineProperty(window, '$app', {
    configurable: true,
    get: () => app,
    set: (value) => {
      app = value
      const { $store } = app
      const commit = $store.commit
      const held = []

      window.recorder = {
        hold () {
          held.length = 0
          $store.commit = (type, ...rest) => (['history/resolved', 'history/ended'].includes(type) ? held.push([type, ...rest]) : commit(type, ...rest))
        },
        get complete () {
          return held.some(([type, end]) => type === 'history/ended' && end.generation === $store.state.freshness.generation)
        },
        release (drop, settings = {}) {
          const { generation } = $store.state.freshness
          const found = held.find(([type, answer]) => type === 'history/resolved' && answer.generation === generation && answer.GameID === $store.getters.GameID)

          if (!this.complete || !found) throw new Error('No complete recording pass for the selected game')
          const prefix = `campaign.${found[1].resolution.campaignId}.race.${$store.getters.RaceID}`

          for (const [key, value] of Object.entries(settings)) $store.getters.config.set(`${prefix}.${key}`, value)
          $store.commit = commit
          for (const call of held) {
            if (!drop || call[0] !== 'history/resolved') commit(...call)
          }
        },
      }
      window.recorder.hold()
    },
  })
})

module.exports = { holdRecorder }
