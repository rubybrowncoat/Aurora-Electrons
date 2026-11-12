import { overviewTopicsFor } from '../glossary'
import { PAGES } from '../navigation'
import { resolveGuideTopics } from './resolve-topics'

export const GUIDE_UNAUTHORIZED_PUBLICATION = 'GUIDE_UNAUTHORIZED_PUBLICATION'
export const NONE = Object.freeze([])
const definitions = new WeakMap()
const pending = new WeakSet()
const labels = new WeakMap()
const stored = new WeakSet([NONE])
const reported = new WeakSet()
let nextLabel = 1
const weakKey = (value) => value !== null && (typeof value === 'object' || typeof value === 'function')

export const freezeContent = (value) => {
  if (weakKey(value)) {
    Object.values(value).forEach(freezeContent)
    Object.freeze(value)
  }
  return value
}

export const admitTopics = (sourceKey, topics) => {
  freezeContent(topics)
  definitions.set(topics, sourceKey)
  return topics
}
// The source-admitted mapper runs only during construction, never while publishing.
const overviews = new Map(PAGES.map(({ route }) => [route, admitTopics(route === '/' ? 'empires' : route.slice(1), overviewTopicsFor(route))]))
admitTopics('', NONE)

export const consume = (payload) => {
  if (!pending.delete(payload)) return false
  stored.add(payload.topics)
  return true
}

export const refuse = (payload) => {
  let label = 0
  if (weakKey(payload)) {
    if (!labels.has(payload)) labels.set(payload, nextLabel++)
    label = labels.get(payload)
  }
  // Never expose the rejected object to a formatter that might invoke its getters.
  console.error(GUIDE_UNAUTHORIZED_PUBLICATION, label)
}

export const listOf = (list) => {
  if (stored.has(list)) return list
  if (!weakKey(list) || !reported.has(list)) {
    if (weakKey(list)) reported.add(list)
    refuse(list)
  }
  return NONE
}

const publish = (store, topics, owner, key) => {
  const envelope = Object.freeze({ topics: freezeContent(topics), owner, key })
  pending.add(envelope)
  try {
    store.commit('guide/setTopics', envelope)
  } finally {
    pending.delete(envelope)
  }
}

const definitionOf = (source) => {
  if (!definitions.has(source)) throw new Error(GUIDE_UNAUTHORIZED_PUBLICATION)
  const sourceKey = definitions.get(source)
  const prefix = `${sourceKey}.`
  for (const topic of source) {
    for (const id of [topic.id, ...topic.cards.map(({ anchor }) => anchor).filter((anchor) => anchor !== undefined)]) {
      if (typeof id !== 'string' || !id.startsWith(prefix) || id.length === prefix.length) throw new Error(`${GUIDE_UNAUTHORIZED_PUBLICATION}: ${id} must carry source key ${sourceKey}`)
    }
  }
  return source
}

const overviewFor = (key) => definitionOf(overviews.get(key) || NONE)

export const publishTopics = (store, { source, state, owner, key }) => {
  const topics = resolveGuideTopics(definitionOf(source), state)
  const overview = overviewFor(key)
  publish(store, [...overview, ...topics.filter(({ id }) => !overview.some((item) => item.id === id))], owner, key)
}

export const publishOverview = (store, { owner, key }) => {
  publish(store, overviewFor(key), owner, key)
}
