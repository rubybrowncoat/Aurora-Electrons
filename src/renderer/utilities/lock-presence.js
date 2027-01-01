// A closed page can still appear in the browser's list of locks. Only a live holder can answer a fresh question. An answer can refuse a write, never authorise one.
const channelOf = (name) => {
  try {
    return new BroadcastChannel(name)
  } catch (error) {
    return null
  }
}

export const lockPresence = (name) => {
  const channel = channelOf(name)
  const waiting = new Map()
  const stopWaiting = () => {
    for (const finish of waiting.values()) finish(false)
  }

  if (channel) {
    channel.onmessage = ({ data }) => waiting.get(data?.holds)?.(true)
  }

  return {
    ask: (grace, isCurrent) => new Promise((resolve) => {
      const question = String(Math.random())
      const finish = (elsewhere) => {
        clearInterval(timer)
        waiting.delete(question)
        resolve(elsewhere)
      }
      const timer = setInterval(() => {
        if (isCurrent && !isCurrent()) finish(false)
        else channel?.postMessage({ asks: question })
      }, grace)

      waiting.set(question, finish)
    }),
    hold () {
      stopWaiting()
      if (channel) {
        channel.onmessage = ({ data }) => {
          if (data?.asks) channel.postMessage({ holds: data.asks })
        }
      }
    },
    close () {
      stopWaiting()
      channel?.close()
    },
  }
}
