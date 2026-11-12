export const resolveGuideTopics = (topics, guideState) => topics.map((topic) => ({
  ...topic,
  cards: topic.cards.map((card) => {
    if (!card.state) return { ...card }

    const { state, ...metadata } = card
    const copy = state(guideState)
    delete metadata.body
    delete metadata.detail

    return { ...metadata, body: copy.body, ...(copy.detail === undefined ? {} : { detail: copy.detail }) }
  }),
}))
