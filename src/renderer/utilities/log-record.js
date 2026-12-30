// What the sections of the Game Log that read the race's messages share: the record they read, and the pace they read it at.

import { EVENT_FIELDS, captureOf, openRecord, openStretchesOf } from './event-archive'

const TYPE = EVENT_FIELDS.indexOf('EventType')
const GAME_MASTER = EVENT_FIELDS.indexOf('SMOnly')

// The record a section reads (`openRecord`), with only the messages of its event `types` and none that only the game master sees. `rows` are the save's, `window` its log's window (`readLogWindow`), `archive` the race's record on the branch, or null, and `failed` the error of a read of the save's log that failed. The archive's increments are kept, empty ones too, since their identities say where an observed span opens. Null when nothing was observed.
export const raceRecord = (types, { rows = [], window = null, archive = null, GameTime = 0, failed = null }) => {
  const kept = new Set(types)
  const stored = archive ? { ...archive, increments: archive.increments.map((increment) => [...increment.slice(0, 3), increment[3].filter((group) => kept.has(group[TYPE]) && !group[GAME_MASTER])]) } : null

  return openRecord({ capture: window && !failed ? captureOf(rows.filter((row) => kept.has(Number(row.EventType)) && !row.SMOnly), window, GameTime) : null, failed, archive: stored, GameTime })
}

// The stretches of a record that may lack combat or ground messages, for `coverageOf`: the oldest increment of each observed span, which the save may have cut. The newest one is complete for these messages. The game writes them only while it advances time, and it saves only between two advances, so no save holds a part of them. The one exception is no fight: damage dealt by hand in the Fleet window can log a lost ship or a damage summary in between. What else joins the newest increment later is of other kinds, such as a change of terrain. For the whole log that increment stays open (`openStretchesOf`).
export const headStretchesOf = (record) => openStretchesOf(record).filter(({ kind }) => kind === 'head')

// The longest a page works on the messages before it lets the browser draw, in milliseconds.
const SLICE = 12

// A `pause` for a reading in slices: it gives way once a slice is used up, or at once when it is given true. It throws when `stale()` says the work is no longer wanted, which ends the reading.
export const pacer = (stale) => {
  let since = performance.now()

  return async (now = false) => {
    if (now || performance.now() - since > SLICE) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      since = performance.now()
    }

    if (stale()) {
      throw new Error('The reading was replaced by a newer one.')
    }
  }
}
