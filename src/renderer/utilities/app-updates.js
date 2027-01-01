// The published releases of Aurora Electrons as the app reads them: what GitHub's answer holds, which release is newer than the running one, has a file for the system and reads the save now open, and the release notes as text. The main process (src/main/app-updates.js) asks and keeps the answer; the store (store/appUpdates.js) and the pages choose from it. Everything here is pure.
//
// `files` lists the systems the release has a file for. `packages` holds only files with a size and SHA-256. No addresses from the answer are kept.

import { READ_SAVES } from './capabilities'

export const REPO_URL = 'https://github.com/rubybrowncoat/Aurora-Electrons'
// The newest hundred, so that one request reaches the older line's releases too. A longer list is not the answer to this request.
const LIST_LIMIT = 100
export const RELEASES_API = `https://api.github.com/repos/rubybrowncoat/Aurora-Electrons/releases?per_page=${LIST_LIMIT}`

const TAG = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-[0-9A-Za-z][0-9A-Za-z.-]{0,40})?$/

// The systems a release is built for, as `<platform>-<arch>` of the running process, with the file each one runs.
const SYSTEM_FILES = {
  'win32-x64': '.exe',
  'darwin-arm64': '.dmg',
  'linux-x64': '-amd64.deb',
}

const packageName = (tag, system) => `aurora-electrons-${tag.replace(/^v/, '')}${SYSTEM_FILES[system]}`

// A release can be announced without a digest, but the app cannot verify its file. Check kept records against the same rules as new answers.
const packagesOf = (tag, files, assets) => files.flatMap((system) => {
  const name = packageName(tag, system)
  const matches = assets.filter((asset) => asset?.name === name)
  const { size, digest } = matches[0] || {}

  return matches.length === 1 && Number.isSafeInteger(size) && size > 0 && size <= 512 * 1024 * 1024 && typeof digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(digest) ? [{ name, size, digest }] : []
})

export const packageFor = (release, system) => release.packages?.find(({ name }) => name === packageName(release.tag, system))

// As GitHub writes a time.
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/

const NOTES_LIMIT = 20000
const TITLE_LIMIT = 200

// The last 2.7 release known when this version was built, for a refused save while no answer has been kept. It was published with a Windows file alone (aurora-electrons-2.7.11.exe).
const OLDER_LINE = [2, 7]
const OLDER_RELEASE = Object.freeze({ tag: 'v2.7.11', title: 'Shipyards aboard ships', notes: '', publishedAt: '2026-10-31T09:43:03Z', files: ['win32-x64'] })

const numbersOf = (tag) => TAG.exec(tag).slice(1, 4).map(Number)

// Below 0 when `a` is older than `b`, by the three numbers alone. A label (3.3.1-compliant) decides nothing, so two releases of the same numbers are never newer than each other.
export const compareVersions = (a, b) => {
  const left = numbersOf(a)
  const right = numbersOf(b)
  const at = left.findIndex((number, index) => number !== right[index])

  return at === -1 ? 0 : left[at] - right[at]
}

export const versionOf = ({ tag }) => tag.replace(/^v/, '')

// The release's page. A tag that is no version leads to the list of releases, so the address always stays in the repository.
export const releaseUrl = (tag) => (TAG.test(tag) ? `${REPO_URL}/releases/tag/${tag}` : `${REPO_URL}/releases`)

export const isTag = (value) => typeof value === 'string' && TAG.test(value)

const timeOf = (value) => (typeof value === 'string' && TIME.test(value) && !Number.isNaN(Date.parse(value)) ? value : null)

// The sound releases of a kept list, each time that is none left out.
export const readKept = (list) => (Array.isArray(list) ? list : []).filter((value) => value && isTag(value.tag) && [value.title, value.notes].every((text) => typeof text === 'string') && Array.isArray(value.files)).map(({ tag, title, notes, publishedAt, files: systems, packages }) => {
  const files = Object.keys(SYSTEM_FILES).filter((system) => systems.includes(system))

  return { tag, title, notes, publishedAt: timeOf(publishedAt), files, packages: packagesOf(tag, files, Array.isArray(packages) ? packages : []) }
})

// Without the control characters and the marks that reorder text, which could make a line read as something else.
// eslint-disable-next-line no-control-regex
const plain = (text, limit) => (typeof text === 'string' ? text : '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').slice(0, limit)

const toRelease = ({ tag_name: tag, name, body, published_at: publishedAt, assets }) => {
  const uploaded = assets.filter((asset) => asset?.state === 'uploaded')
  const files = Object.keys(SYSTEM_FILES).filter((system) => uploaded.some((asset) => asset.name === packageName(tag, system)))

  return {
    tag,
    // The titles repeat the tag ("v3.3.9 - Ship design assistants").
    title: plain(name, TITLE_LIMIT).replace(/\s+/g, ' ').trim().replace(/^v?\d+\.\d+\.\d+\S*\s*[-:–]?\s*/, ''),
    notes: plain(body, NOTES_LIMIT).trim(),
    publishedAt: timeOf(publishedAt),
    files,
    packages: packagesOf(tag, files, uploaded),
  }
}

const isEntry = (entry) => Boolean(entry) && typeof entry.tag_name === 'string' && typeof entry.draft === 'boolean' && typeof entry.prerelease === 'boolean' && Array.isArray(entry.assets)

// The releases of GitHub's answer (its text), without drafts and pre-releases, or null when the answer is not a list of at most a hundred releases. An entry of another shape, or whose tag is no version, is left out.
export const parseReleases = (text) => {
  let list

  try {
    list = JSON.parse(text)
  } catch (error) {
    return null
  }

  if (!Array.isArray(list) || list.length > LIST_LIMIT) {
    return null
  }

  const entries = list.filter(isEntry)

  return list.length && !entries.length ? null : entries.filter(({ draft, prerelease, tag_name: tag }) => !draft && !prerelease && TAG.test(tag)).map(toRelease)
}

const newestOf = (releases) => releases.reduce((best, release) => (best && compareVersions(best.tag, release.tag) >= 0 ? best : release), null)

const majorOf = ({ tag }) => numbersOf(tag)[0]

// The newest release for saves of Aurora 2.7, with a file for the system where one has it.
export const olderLineRelease = (releases, system) => {
  const line = [...releases, OLDER_RELEASE].filter(({ tag }) => numbersOf(tag).slice(0, 2).every((number, index) => number === OLDER_LINE[index]))

  return newestOf(line.filter(({ files }) => files.includes(system))) || newestOf(line)
}

// What is worth keeping of an answer: the newest release of each major version with a file for the system, and the one for Aurora 2.7 saves.
export const keptReleases = (releases, system) => {
  const usable = releases.filter(({ files }) => files.includes(system))
  const majors = [...new Set(usable.map(majorOf))].map((major) => newestOf(usable.filter((release) => majorOf(release) === major)))

  return [...new Set([...majors, olderLineRelease(releases, system)])]
}

const APP_LINE = Number.parseInt(READ_SAVES, 10)

// The major Aurora version a release has to read: that of the open save, by the line check's result (utilities/capabilities.js). Null for a refused save, which no newer release of this line reads either. Without a result (no save, or a check that failed) it is the line this version reads.
export const lineToRead = (result) => (result ? (result.status === 'accepted' ? Number.parseInt(result.line, 10) : null) : APP_LINE)

// The newest release that is newer than `running`, has a file for the system and reads saves of the major version `line`, or null. A release reads the saves of its own major version, as READ_SAVES states for this one.
export const newerRelease = ({ releases, running, system, line }) => newestOf(releases.filter((release) => majorOf(release) === line && release.files.includes(system) && compareVersions(release.tag, running) > 0))

// `dismissed` holds the tags the player dismissed. Each covers its own version and those before it, within its major version alone.
export const isDismissed = ({ tag }, dismissed) => dismissed.some((other) => numbersOf(other)[0] === numbersOf(tag)[0] && compareVersions(tag, other) <= 0)

const INLINE = /!?\[([^\]\n]{0,300})\]\([^)\n]{0,500}\)|\*\*([^*\n]{1,500})\*\*|`([^`\n]{1,500})`/g

const runsOf = (line) => {
  const runs = []
  let from = 0

  for (const match of line.matchAll(INLINE)) {
    const [whole, link, strong, code] = match

    runs.push({ kind: 'text', text: line.slice(from, match.index) }, strong !== undefined ? { kind: 'strong', text: strong } : code !== undefined ? { kind: 'code', text: code } : { kind: 'text', text: link })
    from = match.index + whole.length
  }

  return [...runs, { kind: 'text', text: line.slice(from) }].filter(({ text }) => text)
}

// The notes as lines to draw through text interpolation: [{ kind: 'heading' | 'item' | 'text', runs: [{ kind: 'text' | 'strong' | 'code', text }] }]. A link keeps its words and loses its address, and markup of any other kind stays the text it is.
export const noteLines = (notes) => notes.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
  const heading = /^#{1,6}\s+(.+)$/.exec(line) || /^\*\*([^*]+)\*\*$/.exec(line)
  const item = heading ? null : /^[-*+]\s+(.+)$/.exec(line)

  return { kind: heading ? 'heading' : item ? 'item' : 'text', runs: runsOf(heading ? heading[1] : item ? item[1] : line) }
})

// What came of a request, by the { ok, reason, status } the main process keeps; null while no answer was recorded (the app closed before it).
export const outcomeText = (result) => {
  if (!result) {
    return 'no answer was recorded.'
  } else if (result.ok) {
    return 'GitHub answered.'
  }

  switch (result.reason) {
    case 'timeout':
      return 'GitHub did not answer in time.'
    case 'limited':
      return 'GitHub is refusing requests from this network for now.'
    case 'status':
      return `GitHub answered with error ${result.status}.`
    case 'malformed':
      return 'the answer from GitHub could not be read.'
    default:
      return 'GitHub could not be reached.'
  }
}
