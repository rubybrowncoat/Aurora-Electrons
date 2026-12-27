import { convertImage, extension, isImage, makePlaceholder } from './images-codec'

export const imageFolders = {
  Flags: { title: 'Flags', prefix: 'flag', digits: 4, format: '.jpg', player: 'flag0000.jpg' },
  Races: { title: 'Races', prefix: 'race', digits: 3, format: '.bmp', player: 'race327.bmp', fixed: ['race087.bmp', 'race156.bmp', 'race356.bmp', 'race028.bmp'] },
  Medals: { title: 'Medals', prefix: '', digits: 0, format: '.png' },
  ShipIcons: { title: 'Ships', prefix: 'ship', digits: 3, format: '.png' },
  StationIcons: { title: 'Stations', prefix: 'spacestation', digits: 3, format: '.png' },
}

const lower = (name) => name.toLowerCase()
const stem = (name) => name.slice(0, name.lastIndexOf('.'))
const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
const numbered = (name) => /^(.*?)(\d+)$/.exec(lower(stem(name)))
const numberedMedal = (name) => /^\d+$/.test(stem(name))
const compare = (a, b) => Number(numberedMedal(b)) - Number(numberedMedal(a)) || order.compare(a, b)
const sizeLimit = 32 * 1024 * 1024

function mostCommon (values, tie) {
  const counts = new Map()
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1)
  return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || tie(a, b))[0]
}

// Follow the folder's dominant numbering convention, but retain stock padding even if all existing numbers happen to be large.
export function importNames (area, names, open, sources) {
  const spec = imageFolders[area]
  const matches = names.map(numbered).filter(Boolean)
  const medals = area === 'Medals'
  const prefix = medals ? '' : mostCommon(matches.map((m) => m[1]), (a, b) => Number(b === spec.prefix) - Number(a === spec.prefix)) ?? spec.prefix
  const numbers = matches.filter((m) => m[1] === prefix).map((m) => m[2])
  const digits = !medals && numbers.some((num) => /^0\d/.test(num)) ? Math.max(spec.digits, mostCommon(numbers.map((num) => num.length), (a, b) => b - a)) : spec.digits
  const used = new Set(numbers.map(Number))
  const claimed = new Set()
  const taken = new Set(names.map(lower))
  if (medals) {
    for (const name of sources.filter(numberedMedal)) {
      claimed.add(`${stem(name)}.png`)
      used.add(Number(stem(name)))
    }
  }
  const slots = new Map([...open].sort(compare).map((name) => [lower(name), name]))
  const queue = [...slots.keys()].filter((name) => !claimed.has(name))
  let slot = 0
  let next = 1
  return {
    target (name) {
      const own = `${stem(name)}.png`
      if (claimed.has(own) && numberedMedal(name)) {
        if (slots.has(own)) return slots.get(own)
        if (!taken.has(own)) return own
      }
      if (slot < queue.length) return slots.get(queue[slot])
      while (used.has(next)) next++
      return `${prefix}${String(next).padStart(digits, '0')}${spec.format}`
    },
    commit (name) {
      const key = lower(name)
      if (queue[slot] === key) slot++
      slots.delete(key)
      taken.add(key)
      const match = numbered(name)
      if (match && match[1] === prefix) used.add(Number(match[2]))
    },
  }
}

export async function listImages (workspace, area) {
  return (await workspace.list(area)).filter(isImage).sort(compare)
}

async function requiredNames (workspace, area) {
  const spec = imageFolders[area]
  const names = new Set([...(spec.player ? [spec.player] : []), ...(spec.fixed || [])])
  for (const name of await workspace.references(area)) {
    if (!isImage(name) || /[/\\:]/.test(name)) throw new Error('Unsupported file name in the save.')
    names.add(lower(name))
  }
  return names
}

async function readExisting (workspace, area, name) {
  const bytes = await workspace.read(area, name)
  if (!bytes) throw new Error(`${name} is no longer available. Refresh the folder.`)
  return bytes
}

export async function digest (bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

// Keep historical hashes: restoring a backup can bring an old placeholder back. A changed image at the same path is never a placeholder by name alone.
async function placeholders (workspace, area, names) {
  const file = `placeholders-${area}.json`
  let previous = await workspace.read('Meta', file)
  const hashes = previous ? JSON.parse(new TextDecoder().decode(previous)) : {}
  const legacy = new Set((await workspace.placeholders(area)).map(lower))
  const open = new Map()
  for (const name of names) {
    const key = lower(name)
    if (!hashes[key] && !legacy.has(key)) continue
    const bytes = await readExisting(workspace, area, name)
    if (legacy.has(key) || hashes[key].includes(await digest(bytes))) open.set(name, bytes)
  }
  async function remember (name, bytes) {
    const key = lower(name)
    const hash = await digest(bytes)
    if (!hashes[key]) hashes[key] = []
    if (hashes[key].includes(hash)) return
    hashes[key].push(hash)
    const data = new TextEncoder().encode(JSON.stringify(hashes))
    await workspace.write('Meta', file, data, { previous })
    previous = data
  }
  return { open, remember }
}

export async function importImages (workspace, area, files) {
  const images = files.filter((file) => isImage(file.name) && (!file.webkitRelativePath || file.webkitRelativePath.split('/').length === 2))
  if (!images.length) throw new Error('No supported images in the selection. Subfolders are excluded.')
  if (images[0].webkitRelativePath) images.sort((a, b) => order.compare(a.name, b.name))
  await requiredNames(workspace, area)
  const names = await listImages(workspace, area)
  const { open } = await placeholders(workspace, area, names)
  const plan = importNames(area, names, open.keys(), images.map((file) => file.name))
  const added = []
  const failed = []
  for (const file of images) {
    const target = plan.target(file.name)
    try {
      if (file.size > sizeLimit) throw new Error('The image exceeds 32 MiB.')
      const bytes = await convertImage(new Uint8Array(await file.arrayBuffer()), target)
      await workspace.write(area, target, bytes, { previous: open.get(target) || null })
      plan.commit(target)
      added.push(target)
    } catch (error) {
      failed.push(`${file.name}: ${error.message}`)
    }
  }
  return { added, failed }
}

// Automatic repairs may borrow an image, not remove it: an unopened campaign may still refer to the original name. Only an explicit deletion consumes a spare.
export async function repairImages (workspace, area, theme, deleting = [], repaired) {
  const required = await requiredNames(workspace, area)
  const names = await listImages(workspace, area)
  const present = new Set(names.map(lower))
  const selected = new Set(deleting)
  const missing = [...required].filter((name) => !present.has(name))
  for (const name of selected) {
    if (!names.includes(name)) throw new Error(`${name} is no longer available. Refresh the folder.`)
    if (required.has(lower(name))) missing.push(name)
  }
  if (missing.length) {
    const { open, remember } = await placeholders(workspace, area, names)
    const spare = names.filter((name) => !selected.has(name) && !required.has(lower(name)) && !open.has(name))
    for (const name of missing) {
      const previous = selected.has(name) ? await readExisting(workspace, area, name) : null
      const index = spare.findLastIndex((source) => extension(source) === extension(name))
      if (index >= 0) {
        const source = spare.splice(index, 1)[0]
        const bytes = await readExisting(workspace, area, source)
        await workspace.write(area, name, bytes, { previous })
        await repaired?.(area, name, bytes, source)
        await workspace.log(`${area}: ${source} replaced ${name}.`)
        if (selected.has(name)) await workspace.remove(area, source, { previous: bytes })
      } else {
        const bytes = await makePlaceholder(area, name, theme)
        if (area !== 'Medals') await remember(name, bytes)
        await workspace.write(area, name, bytes, { previous })
        await repaired?.(area, name, bytes)
        await workspace.log(`${area}: generated ${area === 'Medals' ? 'ribbon' : 'placeholder'} for ${name}.`)
      }
    }
  }
  for (const name of selected) {
    if (!required.has(lower(name))) await workspace.remove(area, name, { previous: await readExisting(workspace, area, name) })
  }
  return missing.length
}

// Match the native backup budget. Keep references to unchanged bytes, not a second copy of the folder.
const snapshotLimit = 256 * 1024 * 1024

async function permute (workspace, area, names, renamed = new Map()) {
  const originals = new Map()
  const changes = []
  let inputSize = 0
  let outputSize = 0
  for (const name of names) {
    const bytes = await readExisting(workspace, area, name)
    inputSize += bytes.length
    if (inputSize > snapshotLimit) throw new Error('The images exceed the 256 MiB backup limit.')
    originals.set(name, bytes)
  }
  // Prepare all conversions before writing. Rotate directly into final formats so an image is never recompressed twice.
  for (let i = 0; i < names.length; i++) {
    const target = renamed.get(names[i]) || names[i]
    const source = names[(i + 1) % names.length]
    const input = originals.get(source)
    const bytes = extension(source) === extension(target) ? input : await convertImage(input, target)
    outputSize += bytes.length
    if (bytes.length > sizeLimit || outputSize > snapshotLimit) throw new Error('Converted images exceed the 32 MiB file or 256 MiB backup limit.')
    changes.push({ name: target, previous: originals.get(target) || null, bytes })
  }
  // Keep the nonstandard originals until every replacement exists. Undo removals before undoing replacements.
  for (const name of renamed.keys()) changes.push({ name, previous: originals.get(name), bytes: null })

  const apply = (name, bytes, previous) => bytes ? workspace.write(area, name, bytes, { previous }) : workspace.remove(area, name, { previous })
  let applied = 0
  try {
    for (const { name, bytes, previous } of changes) {
      await apply(name, bytes, previous)
      applied++
    }
  } catch (error) {
    const failures = []
    while (applied) {
      const { name, bytes, previous } = changes[--applied]
      try {
        await apply(name, previous, bytes)
      } catch {
        failures.push(name)
      }
    }
    if (failures.length) throw new Error(`Could not undo changes to ${failures.join(', ')}. Check the backup. ${error.message}`)
    throw error
  }
}

export async function playerDefault (workspace, area, name) {
  const spec = imageFolders[area]
  await requiredNames(workspace, area)
  const names = await listImages(workspace, area)
  const player = names.find((file) => lower(file) === spec.player)
  if (!player || player === name || !names.includes(name) || extension(name) !== spec.format) throw new Error('Select a different image of the same type as the player default.')
  const { open, remember } = await placeholders(workspace, area, [player, name])
  if (open.has(name)) throw new Error('Select a picture rather than a placeholder.')
  if (open.has(player)) await remember(name, open.get(player))
  await permute(workspace, area, [name, player])
  return player
}

export async function shuffleImages (workspace, area) {
  const spec = imageFolders[area]
  const required = await requiredNames(workspace, area)
  const names = await listImages(workspace, area)
  const { open } = await placeholders(workspace, area, names)
  const movable = names.filter((name) => lower(name) !== spec.player && !open.has(name))
  if (movable.length < 2) return 0
  const renamed = new Map()
  const plan = importNames(area, names, [], [])
  const taken = new Set(names.map(lower))
  for (const name of movable) {
    if (required.has(lower(name)) || extension(name) === spec.format) continue
    const converted = `${lower(stem(name))}${spec.format}`
    const target = taken.has(converted) ? plan.target(name) : converted
    renamed.set(name, target)
    taken.add(target)
    plan.commit(target)
  }
  // Randomise a cycle, then rotate its contents once: no eligible name keeps its own picture.
  for (let i = movable.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const item = movable[i]
    movable[i] = movable[j]
    movable[j] = item
  }
  await permute(workspace, area, movable, renamed)
  return movable.length
}

export async function restoreImages (workspace, area, theme, repaired) {
  const areas = area ? [area] : Object.keys(imageFolders)
  for (const folder of areas) await requiredNames(workspace, folder)
  if (area) await workspace.restore(area)
  else await workspace.restoreOriginals()
  for (const folder of areas) await repairImages(workspace, folder, theme, [], repaired)
}
