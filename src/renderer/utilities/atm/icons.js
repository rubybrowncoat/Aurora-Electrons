import { iconUrl, validateIcon } from './icons-svg'

// icons-catalogue.bin is gzip JSON: author/slug -> last path d (empty on badges/blank), sorted by slug. Source: https://github.com/game-icons/icons/tree/82d948812bfe3f269ef8f731dcdb07b08160edc4. Omit the opaque backdrop and rebuild the common badge ring on transparency.
const artists = {
  andymeneely: 'Andy Meneely', aussiesim: 'Aussiesim', badges: 'Game-icons.net (badges)', 'carl-olsen': 'Carl Olsen', 'caro-asercion': 'Caro Asercion', cathelineau: 'Cathelineau', catsu: 'Catsu', darkzaitzev: 'DarkZaitzev', delapouite: 'Delapouite', faithtoken: 'Faithtoken', felbrigg: 'Felbrigg', generalace135: 'GeneralAce135', guard13007: 'Guard13007', 'heavenly-dog': 'HeavenlyDog', irongamer: 'Irongamer', 'john-colburn': 'John Colburn', 'john-redman': 'John Redman', 'kier-heyl': 'Kier Heyl', lorc: 'Lorc', 'lord-berandas': 'Lord Berandas', lucasms: 'Lucas', 'pepijn-poolman': 'Pepijn Poolman', 'pierre-leducq': 'Pierre Leducq', priorblue: 'PriorBlue', quoting: 'Quoting', rihlsul: 'Rihlsul', sbed: 'Sbed', seregacthtuf: 'SeregaCthtuf', skoll: 'Skoll', sparker: 'Sparker', spencerdub: 'SpencerDub', starseeker: 'Starseeker', 'various-artists': 'Various Artists', 'viscious-speed': 'Viscious Speed', willdabeast: 'Willdabeast', zajkonur: 'Zajkonur', zeromancer: 'Zeromancer',
}
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i])
const favouriteKey = 'toolbarIconFavourites'

export const iconStates = Object.freeze({ all: 'All files', original: 'Original', modified: 'Modified', missing: 'Missing', unavailable: 'Unavailable', unverified: 'No baseline' })

export function readFavourites (config) {
  return new Set(config.get(favouriteKey))
}

export function setFavourite (config, key, keep) {
  let keys
  config.update((store) => {
    keys = new Set(store[favouriteKey])
    if (keep) keys.add(key)
    else keys.delete(key)
    return { ...store, [favouriteKey]: [...keys] }
  })
  return keys
}

export async function catalogue (blob) {
  const paths = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json()

  return Object.freeze(Object.keys(paths).map((key) => {
    const [group, slug] = key.split('/')
    const author = artists[group]
    const name = (slug[0].toUpperCase() + slug.slice(1)).replace(/-/g, ' ')
    const cc0 = group === 'viscious-speed' || group === 'zeromancer'
    const license = cc0 ? 'CC0' : 'CC BY 3.0'
    const licenseUrl = `https://creativecommons.org/${cc0 ? 'publicdomain/zero/1.0' : 'licenses/by/3.0'}/`

    return { key, name, author, license, licenseUrl, path: paths[key], badge: group === 'badges', search: `${key} ${author.toLowerCase()} ${license.toLowerCase()}` }
  }))
}

export function filterIcons (icons, query, license, favourites) {
  const words = (query || '').toLowerCase().split(/[\s,_-]+/).filter(Boolean)

  return words.length || license || favourites ? icons.filter((icon) => (!license || icon.license === license) && (!favourites || favourites.has(icon.key)) && words.every((word) => icon.search.includes(word))) : icons
}

export function catalogueBytes ({ key, name, author, path, license, licenseUrl, badge }) {
  const size = badge ? 256 : 512
  const ring = badge ? '<circle stroke="#ffffff" stroke-width="18" fill="none" cx="128" cy="128" r="101"/>' : ''
  const figure = path ? `<path fill="#ffffff" d="${path}"/>` : ''
  const credit = `<!-- ${name} by ${author}, https://game-icons.net/ (${key}), ${license} ${licenseUrl} Transparent background. -->`

  return encoder.encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${credit}${ring}${figure}</svg>`)
}

// A comment narrows the lookup, but only a unique, byte-for-byte match identifies a catalogue export.
export function matchIcon (icons, bytes) {
  if (!bytes || !icons.length) return null
  const key = decoder.decode(bytes.subarray(0, 512)).match(/https:\/\/game-icons\.net\/ \(([\w-]+\/[\w-]+)\),/)?.[1]
  if (!key) return null
  let match = null
  for (const icon of icons) {
    if (icon.key !== key || !sameBytes(bytes, catalogueBytes(icon))) continue
    if (match) return null
    match = icon
  }
  return match
}

export function iconOrigin (icon) {
  if (!icon.key) {
    const origin = { kind: 'imported', originalName: icon.name }
    for (const field of ['author', 'licence']) {
      const value = icon[field]?.trim()
      if (!value) continue
      if (value.length > 2048 || /\p{Cc}/u.test(value)) throw new Error(`Use a single line of up to 2,048 characters for the ${field}.`)
      origin[field] = value
    }
    return origin
  }
  return {
    kind: 'catalogue',
    key: icon.key,
    artist: icon.author,
    source: `https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/${icon.key}.svg`,
    licence: `${icon.license} ${icon.licenseUrl}`,
    modifications: icon.badge ? 'Transparent background, badge ring redrawn, white artwork.' : 'Transparent background, white artwork.',
  }
}

export function iconCredit (icon) {
  const origin = iconOrigin(icon)
  if (origin.kind !== 'catalogue') return null
  return `${icon.name} by ${origin.artist} (Game-icons.net)\n${origin.source}\n${origin.licence}\n${origin.modifications}`
}

export function iconState ({ available, missing, hasBackup, original }) {
  if (!available) return 'unavailable'
  if (missing) return 'missing'
  if (!hasBackup) return 'unverified'
  return original ? 'original' : 'modified'
}

export function filterToolbar (files, state) {
  return state === 'all' ? files : files.filter((file) => file.state === state)
}

export async function toolbarFiles (workspace) {
  const [files, backups] = await Promise.all(['Icons', 'IconBackups'].map((area) => workspace.list(area)))
  const originals = new Map(backups.map((name) => [name.toLowerCase(), name]))
  const names = new Map([...backups, ...files].map((name) => [name.toLowerCase(), name]))
  const result = []

  for (const name of [...names.values()].sort((a, b) => a.localeCompare(b))) {
    const backup = originals.get(name.toLowerCase())
    const file = { name, backup, backupBytes: null }

    try {
      file.bytes = await workspace.read('Icons', name)
      file.url = file.bytes ? iconUrl(file.bytes) : null
    } catch (error) {
      file.error = error.message
    }
    if (backup) {
      try {
        const original = await workspace.read('IconBackups', backup)

        if (!original) {
          throw new Error('Backup missing.')
        }
        file.original = Boolean(file.url && sameBytes(original, file.bytes))
        file.backupUrl = file.original ? file.url : iconUrl(original)
        file.backupBytes = original
      } catch (error) {
        file.backupError = error.message
      }
    }
    file.state = iconState({ available: !file.error && !file.backupError, missing: !file.bytes, hasBackup: !!backup, original: file.original })
    file.restorable = Boolean(file.backupUrl && !file.original && file.bytes !== undefined)
    result.push(file)
  }

  return Object.freeze(result)
}

export async function replaceIcon (workspace, file, candidate) {
  if (!workspace.writable || !file.url || file.backupError) throw new Error('Cannot replace this toolbar icon.')
  validateIcon(candidate.bytes)
  if (sameBytes(candidate.bytes, file.bytes)) return false
  // Storage preserves the original inside the same guarded operation as the replacement.
  await workspace.write('Icons', file.name, candidate.bytes, { previous: file.bytes, backup: file.backupBytes, origin: iconOrigin(candidate) })
  return true
}

export async function restoreIcons (workspace, files) {
  const failures = []
  let restored = 0

  for (const file of files) {
    if (!file.backup || file.original) {
      continue
    }
    try {
      if (!workspace.writable || !file.restorable) throw new Error(file.error || file.backupError || 'Cannot restore this toolbar icon.')
      const original = await workspace.read('IconBackups', file.backup)

      if (!original) {
        throw new Error('Backup missing.')
      }
      validateIcon(original)
      if (!sameBytes(original, file.backupBytes)) throw new Error('The backup changed. Refresh the toolbar files.')
      await workspace.write('Icons', file.name, original, { previous: file.bytes, backup: original, origin: { kind: 'restore' } })
      restored++
    } catch (error) {
      failures.push(`${file.name}: ${error.message}`)
    }
  }

  return { restored, failures }
}
