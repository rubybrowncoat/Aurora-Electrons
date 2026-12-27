import { iconUrl, validateIcon } from './icons-svg'

// icons-catalogue.bin is gzip JSON: author/slug -> last path d (empty on badges/blank), sorted by slug. Source: https://github.com/game-icons/icons/tree/82d948812bfe3f269ef8f731dcdb07b08160edc4. Omit the opaque backdrop and rebuild the common badge ring on transparency.
const artists = {
  andymeneely: 'Andy Meneely', aussiesim: 'Aussiesim', badges: 'Game-icons.net (badges)', 'carl-olsen': 'Carl Olsen', 'caro-asercion': 'Caro Asercion', cathelineau: 'Cathelineau', catsu: 'Catsu', darkzaitzev: 'DarkZaitzev', delapouite: 'Delapouite', faithtoken: 'Faithtoken', felbrigg: 'Felbrigg', generalace135: 'GeneralAce135', guard13007: 'Guard13007', 'heavenly-dog': 'HeavenlyDog', irongamer: 'Irongamer', 'john-colburn': 'John Colburn', 'john-redman': 'John Redman', 'kier-heyl': 'Kier Heyl', lorc: 'Lorc', 'lord-berandas': 'Lord Berandas', lucasms: 'Lucas', 'pepijn-poolman': 'Pepijn Poolman', 'pierre-leducq': 'Pierre Leducq', priorblue: 'PriorBlue', quoting: 'Quoting', rihlsul: 'Rihlsul', sbed: 'Sbed', seregacthtuf: 'SeregaCthtuf', skoll: 'Skoll', sparker: 'Sparker', spencerdub: 'SpencerDub', starseeker: 'Starseeker', 'various-artists': 'Various Artists', 'viscious-speed': 'Viscious Speed', willdabeast: 'Willdabeast', zajkonur: 'Zajkonur', zeromancer: 'Zeromancer',
}
const encoder = new TextEncoder()

export async function catalogue (blob) {
  const paths = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json()

  return Object.freeze(Object.keys(paths).map((key) => {
    const [group, slug] = key.split('/')
    const author = artists[group]
    const name = (slug[0].toUpperCase() + slug.slice(1)).replace(/-/g, ' ')
    const cc0 = group === 'viscious-speed' || group === 'zeromancer'
    const license = cc0 ? 'CC0' : 'CC BY 3.0'
    const licenseUrl = `https://creativecommons.org/${cc0 ? 'publicdomain/zero/1.0' : 'licenses/by/3.0'}/`

    return { key, name, author, license, licenseUrl, path: paths[key], badge: group === 'badges', search: `${key} ${author.toLowerCase()}` }
  }))
}

export function filterIcons (icons, query) {
  const words = (query || '').toLowerCase().split(/[\s,_-]+/).filter(Boolean)

  return words.length ? icons.filter((icon) => words.every((word) => icon.search.includes(word))) : icons
}

export function catalogueBytes ({ key, name, author, path, license, licenseUrl, badge }) {
  const size = badge ? 256 : 512
  const ring = badge ? '<circle stroke="#ffffff" stroke-width="18" fill="none" cx="128" cy="128" r="101"/>' : ''
  const figure = path ? `<path fill="#ffffff" d="${path}"/>` : ''
  const credit = `<!-- ${name} by ${author}, https://game-icons.net/ (${key}), ${license} ${licenseUrl} Transparent background. -->`

  return encoder.encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${credit}${ring}${figure}</svg>`)
}

export async function toolbarFiles (workspace) {
  const [files, backups] = await Promise.all(['Icons', 'IconBackups'].map((area) => workspace.list(area)))
  const originals = new Map(backups.map((name) => [name.toLowerCase(), name]))
  const names = new Map([...backups, ...files].map((name) => [name.toLowerCase(), name]))
  const result = []

  for (const name of [...names.values()].sort((a, b) => a.localeCompare(b))) {
    const backup = originals.get(name.toLowerCase())
    const file = { name, backup }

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
        file.original = Boolean(file.url && original.length === file.bytes.length && original.every((byte, i) => byte === file.bytes[i]))
        if (!file.original) {
          file.backupUrl = iconUrl(original)
        }
      } catch (error) {
        file.backupError = error.message
      }
    }
    result.push(file)
  }

  return Object.freeze(result)
}

export async function replaceIcon (workspace, file, bytes) {
  validateIcon(bytes)
  // Storage preserves the original inside the same guarded operation as the replacement.
  await workspace.write('Icons', file.name, bytes, { previous: file.bytes })
}

export async function restoreIcons (workspace, files) {
  const failures = []
  let restored = 0

  for (const file of files) {
    if (!file.backup || file.original) {
      continue
    }
    try {
      if (file.bytes === undefined) {
        throw new Error(file.error)
      }
      const original = await workspace.read('IconBackups', file.backup)

      if (!original) {
        throw new Error('Backup missing.')
      }
      validateIcon(original)
      await workspace.write('Icons', file.name, original, { previous: file.bytes })
      restored++
    } catch (error) {
      failures.push(`${file.name}: ${error.message}`)
    }
  }

  return { restored, failures }
}
