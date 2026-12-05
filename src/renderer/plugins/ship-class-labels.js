import { loadClassHulls } from '../utilities/ship-class-label'

export default ({ store }) => {
  let revision = 0

  return store.watch(({ database, GameID, RaceID }) => [database, GameID, RaceID], async ([database, GameID, RaceID]) => {
    const request = ++revision

    store.commit('shipClassLabels/setCatalog', null)
    if (!database || !GameID || !RaceID) return

    try {
      const catalog = await loadClassHulls(database, GameID, RaceID)

      if (request === revision) store.commit('shipClassLabels/setCatalog', catalog)
    } catch (error) {
      if (request === revision) console.warn("Couldn't read the ship class hull designations", error)
    }
  }, { immediate: true, sync: true })
}
