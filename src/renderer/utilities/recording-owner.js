// One window or tab records a database. The registry and the history files are read, changed and written whole, so two writers of one database would drop each other's campaigns or settle a save against a stale tip. The app is one process with a window per database (src/main/launch.js), and the web build's tabs share one browser storage; in both a window asks the browser for a Web Lock named for its database and holds it for as long as it is open. The window granted it owns the recording of that database (the recorder, the player's answers about campaigns, clearing a history, the migration); any other window or tab of the same database only reads and takes over when the owner closes. Windows of different databases record at the same time, their steps taken one at a time under one shared registry lock (`withRegistry`), because the registry and the campaigns are shared by every database. Where the browser has no Web Locks every window owns, and the registry's compare before every write (utilities/campaign.js `RegistryChanged`) is the only guard.

const OWNER_PREFIX = 'aurora-electrons:recording-owner:'
const REGISTRY_LOCK = 'aurora-electrons:registry'
const GRACE = 2000

let state = 'owner'
let granted = null
let claim = null

// A write was asked for by a window that is not the recording owner of its database. Nothing was written. `elsewhere` is whether another window has said that it is the owner; without that the window still waits for its turn, and no other one is blamed.
export class ReadOnly extends Error {
  constructor ({ elsewhere }) {
    super(elsewhere ? 'Another window or tab of this app records this database, so this one only reads the history and the campaigns' : 'This window still waits for its turn to record this database, so nothing was written. Try again in a moment')
    this.name = 'ReadOnly'
    this.readOnly = true
  }
}

// The channel the windows of `database` talk over, or null where there is none or the browser refuses it: the recording goes by the lock alone, and nobody is blamed.
const channelOf = (database) => {
  try {
    return new BroadcastChannel(`${OWNER_PREFIX}${database}`)
  } catch (error) {
    return null
  }
}

const hasLocks = () => typeof navigator !== 'undefined' && !!navigator.locks

// Asks for the recording lock of `database`, once per database, when the window starts recording. `onOwner()` is called when it is granted, which for a window that had to wait is after the previous owner closed. Claiming another database releases the lock of the one held (a window that switches to another save). A browser that refuses the lock leaves the window the owner.
export const claimRecording = ({ database = '', onOwner = () => {} } = {}) => {
  if (claim && claim.database === database) {
    return
  }

  if (claim) {
    claim.release()
  }

  // `elsewhere` is whether another window has said that it holds the lock, `end` tells the passes that wait that this claim is over.
  const mine = { database, released: false, elsewhere: false, free: () => {}, end: () => {}, release: () => {} }

  mine.release = () => {
    mine.released = true
    mine.free()
    mine.end()
  }
  claim = mine

  if (!hasLocks()) {
    state = 'owner'
    granted = Promise.resolve(true)

    return
  }

  state = 'waiting'
  granted = new Promise((resolve) => {
    mine.end = () => resolve(false)

    const own = () => {
      if (claim === mine) {
        state = 'owner'
        mine.elsewhere = false
      }

      resolve(true)
    }

    try {
      navigator.locks.request(`${OWNER_PREFIX}${database}`, async () => {
        if (mine.released) {
          return
        }

        own()

        if (claim === mine) {
          onOwner()
        }

        // While it holds the lock, and only then, the window says so to any other that asks.
        const channel = channelOf(database)

        if (channel) {
          channel.onmessage = ({ data }) => {
            if (data.asks) {
              channel.postMessage({ holds: data.asks })
            }
          }
        }

        // Held until the window closes, or claims another database.
        await new Promise((resolve) => {
          mine.free = () => {
            if (channel) {
              channel.close()
            }

            resolve()
          }
        })
      }).catch(own)
    } catch (error) {
      own()
    }
  })
}

// Gives up the recording lock held or waited for, at once: a window that moves to another save no longer records the first, and another window of that database may take over. The next `claimRecording` asks for the new database's.
export const releaseRecording = () => {
  if (claim) {
    claim.release()
    claim = null
  }

  state = 'owner'
  granted = null
}

export const ownsRecording = () => state === 'owner'

// Every writer of the registry, the history files and the migration record asks this first (the stores `utilities/history.js` opens do it on every write, and the player's answers and the recorder before they read what they will write).
export const requireRecording = () => {
  if (state !== 'owner') {
    throw new ReadOnly(claim)
  }
}

// Whether this window records. It waits for the lock and answers false when another window says that it holds it, when its claim is given up or when `isCurrent()` says that nobody waits for the answer any more. After `grace` ms, since a reloaded window asks for the lock while the page it replaces is still releasing its own, and again after each further `grace` ms, it asks the other windows who holds the lock. The browser's list of locks cannot tell: it can name a closed page for seconds. A closed page does not answer, so without an answer nobody is blamed and the wait goes on. The answer of a busy window counts whenever it comes, since the window was there to give it.
export const recordingOwner = async (grace = GRACE, isCurrent = () => true) => {
  if (state === 'owner') {
    return true
  }

  const mine = claim
  const ended = granted.then(() => false)
  const channel = channelOf(mine.database)
  const question = String(Math.random())
  const answered = new Promise((resolve) => {
    if (channel) {
      channel.onmessage = ({ data }) => {
        if (data.holds === question) {
          resolve(true)
        }
      }
    }
  })

  try {
    for (;;) {
      let timer
      const late = new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), grace)
      })
      const elsewhere = await Promise.race([ended, answered, late])

      clearTimeout(timer)

      // The lock counts, whatever was answered.
      if (claim !== mine || state === 'owner') {
        return claim === mine
      }

      mine.elsewhere = elsewhere

      if (elsewhere || !isCurrent()) {
        return false
      }

      if (channel) {
        channel.postMessage({ asks: question })
      }
    }
  } finally {
    if (channel) {
      channel.close()
    }
  }
}

// Runs `work` as the only step of any window on the registry: every read-decide-write of it (a recorder pass, a player's answer, clearing a history) goes through here, so a window of another database cannot change what `work` has read before it writes. The callback is async so that a throw rejects the request, which releases the lock.
export const withRegistry = async (work) => (hasLocks() ? navigator.locks.request(REGISTRY_LOCK, async () => work()) : work())
