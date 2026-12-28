import { extension, imageFormat } from './image-format'
import { convertImage, copyImage, isImage, makePlaceholder } from './images-codec'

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

const preference = 'atmAutomaticRepairs'

export function automaticRepairs (config, path) {
  const paths = config.get(preference)
  return Array.isArray(paths) && paths.includes(path)
}

export function setAutomaticRepairs (config, path, enabled) {
  config.update((store) => {
    const paths = new Set(Array.isArray(store[preference]) ? store[preference] : [])
    if (enabled) paths.add(path)
    else paths.delete(path)
    return { ...store, [preference]: [...paths] }
  })
}

export const completeUsage = (usage) => !!usage?.scanned.length && !usage.unavailable.length

function references (area, usage) {
  const spec = imageFolders[area]
  const required = new Set([...(spec.player ? [spec.player] : []), ...(spec.fixed || [])])
  const users = new Map()
  for (const { name, users: known } of usage.files) {
    if (!isImage(name) || /[/\\:]/.test(name)) throw new Error('Unsupported file name in the save.')
    const key = lower(name)
    required.add(key)
    if (!users.has(key)) users.set(key, [])
    users.get(key).push(...known)
  }
  return { required, users, usage }
}

async function checkedUsage (workspace, area) {
  const usage = await workspace.usage(area)
  if (!completeUsage(usage)) throw new Error('The saved picture references are incomplete. Check the saves again.')
  return references(area, usage)
}

function requireGrant (workspace, current) {
  if (!workspace.writable || (current && !current())) throw new Error('Image changes are no longer enabled for this operation.')
}

function sameUsers (left, right) {
  return JSON.stringify(left || []) === JSON.stringify(right || [])
}

// Both the audit and the contact sheet count only live, same-folder duplicates. A partial archive proves individual matches, not absence.
export function inspectImages (folder, archive) {
  const { area, files, usage } = folder
  const { required, users } = references(area, usage)
  const pending = new Set(required)
  const counts = new Map()
  for (const { name, hash, unavailable } of files) {
    if (hash || unavailable) pending.delete(lower(name))
    if (hash && !unavailable && isImage(name)) counts.set(hash, (counts.get(hash) || 0) + 1)
  }
  const complete = completeUsage(usage)
  const baseline = archive.status === 'valid'
  const result = []
  function add (file, missing) {
    const key = lower(file.name)
    const used = users.has(key)
    const known = baseline && !!file.originalHash
    const readable = !!file.hash && !file.unavailable
    const added = readable && baseline && !!archive.complete && !known
    const repaired = !!file.placeholder || file.origin?.kind === 'repair' || (file.origin?.kind === 'generated' && !!file.origin.reason)
    result.push({
      ...file,
      users: users.get(key) || [],
      used,
      required: required.has(key),
      unreferenced: readable && complete && !used,
      modified: readable && known && file.hash !== file.originalHash,
      added,
      placeholder: !!file.placeholder,
      repaired,
      player: key === imageFolders[area].player,
      duplicate: readable && counts.get(file.hash) > 1,
      missing,
      unknown: !!file.unavailable || !complete || (!known && !added),
    })
  }
  for (const file of files) {
    if (!isImage(file.name)) continue
    if (file.hash || file.unavailable) add(file, false)
    else if (pending.delete(lower(file.name))) add(file, true)
  }
  for (const name of pending) add({ name, hash: null }, true)
  return result
}

export function selectionRange (selected, names, name, anchor, extend, additive) {
  const start = extend ? names.indexOf(anchor) : -1
  if (start >= 0) {
    const end = names.indexOf(name)
    const range = names.slice(Math.min(start, end), Math.max(start, end) + 1)
    if (additive) return [...new Set([...selected, ...range])]
    const visible = new Set(names)
    return selected.filter((item) => !visible.has(item)).concat(range)
  }
  return selected.includes(name) ? selected.filter((item) => item !== name) : [...selected, name]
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
    const hash = await digest(bytes)
    if (legacy.has(key) || hashes[key].includes(hash)) open.set(name, hash)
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

export function planImports (scan, files) {
  const { area, names, placeholders, inventory, required, users } = scan
  const images = files.filter((file) => isImage(file.name) && (!file.webkitRelativePath || file.webkitRelativePath.split('/').length === 2))
  if (!images.length) throw new Error('No supported images in the selection. Subfolders are excluded.')
  if (images[0].webkitRelativePath) images.sort((a, b) => order.compare(a.name, b.name))
  const plan = importNames(area, names, placeholders, images.map((file) => file.name))
  return images.map((file) => {
    const name = plan.target(file.name)
    plan.commit(name)
    const key = lower(name)
    return { area, file, name, hash: inventory.get(name)?.hash || null, required: required.has(key), referenced: users.has(key), users: users.get(key) || [] }
  })
}

export async function importImages (workspace, area, steps, { author, licence }) {
  requireGrant(workspace)
  await validateBatch(workspace, area, steps)
  let added = 0
  let replaced = 0
  let unchanged = 0
  const failed = []
  for (const step of steps) {
    const { file, name } = step
    try {
      if (file.size > sizeLimit) throw new Error('The image exceeds 32 MiB.')
      const bytes = await convertImage(new Uint8Array(await file.arrayBuffer()), name)
      const previous = step.hash ? await checkedFile(workspace, area, step) : null
      if (previous && await digest(bytes) === step.hash) {
        unchanged++
        continue
      }
      requireGrant(workspace)
      await workspace.write(area, name, bytes, { previous, origin: { kind: 'imported', originalName: file.name, author: author || undefined, licence: licence || undefined } })
      if (previous) replaced++
      else added++
    } catch (error) {
      failed.push(`${file.name}: ${error.message}`)
      if (!workspace.writable) break
    }
  }
  return { added, replaced, unchanged, failed }
}

// Watchers use the small inventory. An open contact sheet can reuse the audit's hashes and scan instead.
export async function scanImages (workspace, area, usage, rows) {
  const refs = references(area, usage || await workspace.usage(area))
  const names = rows ? rows.filter((row) => !row.missing).map((row) => row.name).sort(compare) : await listImages(workspace, area)
  const present = new Set(names.map(lower))
  const missing = [...refs.required].filter((name) => !present.has(name))
  const open = rows ? rows.filter((row) => row.placeholder).map((row) => row.name) : (await placeholders(workspace, area, names)).open.keys()
  return { ...refs, area, names, missing, placeholders: new Set(open), inventory: rows && new Map(rows.map((row) => [row.name, row])) }
}

export async function planImages (workspace, scan, deleting = []) {
  const { area, required, names, users, missing, usage, inventory } = scan
  if (!deleting.length && !missing.length) return []
  const targets = new Map(deleting.map((file) => [file.name, file]))
  const spares = new Map()
  for (const name of names) {
    if (targets.has(name) || required.has(lower(name)) || scan.placeholders.has(name) || (inventory && !inventory.get(name).hash)) continue
    const format = extension(name)
    if (!spares.has(format)) spares.set(format, [])
    spares.get(format).push(name)
  }
  const steps = []
  for (const name of targets.size ? targets.keys() : missing) {
    const key = lower(name)
    const file = targets.get(name)
    const action = !file ? 'add' : required.has(key) ? 'replace' : 'remove'
    const candidates = action !== 'remove' && completeUsage(usage) && spares.get(extension(name))
    let spare = null
    while (candidates?.length) {
      const source = candidates.pop()
      // Repairs must copy the exact spare. Watcher scans have no audit, so read only candidates actually considered.
      const row = inventory?.get(source)
      const bytes = row?.format ? null : await readExisting(workspace, area, source)
      if ((row?.format || imageFormat(bytes)) !== extension(name)) continue
      const hash = row?.hash || await digest(bytes)
      if (file?.hash === hash) continue
      spare = { name: source, hash }
      break
    }
    steps.push({ area, name, action, hash: file?.hash || null, users: file?.users || users.get(key) || [], referenced: file?.used ?? users.has(key), spare })
  }
  return steps
}

async function checkedFile (workspace, area, { name, hash }) {
  const bytes = await readExisting(workspace, area, name)
  if (await digest(bytes) !== hash) throw new Error(`${name} changed. Review the folder again.`)
  return bytes
}

async function validateBatch (workspace, area, steps) {
  const { required, users } = await checkedUsage(workspace, area)
  for (const step of steps) {
    const key = lower(step.name)
    const needed = step.required ?? (step.action !== 'remove')
    if (needed !== required.has(key) || (step.referenced ?? step.used) !== users.has(key) || !sameUsers(step.users, users.get(key))) throw new Error(`References to ${step.name} changed. Review the folder again.`)
    if (step.spare && required.has(lower(step.spare.name))) throw new Error(`${step.spare.name} is now required.`)
    if (step.hash) await checkedFile(workspace, area, step)
    if (step.spare) await checkedFile(workspace, area, step.spare)
  }
  return required
}

export async function executeImages (workspace, area, steps, theme, current) {
  const result = { add: 0, replace: 0, remove: 0, skipped: 0, failed: [] }
  if (!steps.length) return result
  requireGrant(workspace, current)
  await validateBatch(workspace, area, steps)
  let metadata
  for (const step of steps) {
    const { name, spare, action } = step
    try {
      requireGrant(workspace, current)
      if (action === 'add' && await workspace.read(area, name)) {
        result.skipped++
        continue
      }
      const previous = step.hash ? await checkedFile(workspace, area, step) : null
      if (action === 'remove') {
        requireGrant(workspace, current)
        await workspace.remove(area, name, { previous })
        result.remove++
        continue
      }
      const reason = previous ? 'Required picture selected for deletion' : 'Missing required picture'
      const { bytes, origin } = spare ? { bytes: await checkedFile(workspace, area, spare), origin: { kind: 'repair', originalName: spare.name } } : await makePlaceholder(area, name, theme)
      if (previous && !spare && await digest(bytes) === step.hash) {
        result.skipped++
        continue
      }
      requireGrant(workspace, current)
      await workspace.write(area, name, bytes, { previous, origin: { ...origin, reason }, ...(step.referenced ? { required: true } : {}), ...(spare ? { spare } : {}) })
      result[action]++
      if (origin.kind === 'placeholder') {
        if (!metadata) metadata = await placeholders(workspace, area, [])
        await metadata.remember(name, bytes)
      }
      await workspace.log(`${area}: ${action === 'add' ? 'added' : 'replaced'} ${name} (${spare ? `copy of ${spare.name}` : origin.kind}).`)
    } catch (error) {
      result.failed.push(`${name}: ${error.message}`)
      if (!workspace.writable || (current && !current())) break
    }
  }
  return result
}

// Match the native backup budget. Keep references to unchanged bytes, not a second copy of the folder.
const snapshotLimit = 256 * 1024 * 1024

async function permute (workspace, area, names, renamed, reviewed) {
  const originals = new Map()
  const changes = []
  let inputSize = 0
  let outputSize = 0
  const files = reviewed && new Map(reviewed.map((file) => [file.name, file]))
  for (const name of names) {
    const bytes = files ? await checkedFile(workspace, area, files.get(name)) : await readExisting(workspace, area, name)
    inputSize += bytes.length
    if (inputSize > snapshotLimit) throw new Error('The images exceed the 256 MiB backup limit.')
    originals.set(name, bytes)
  }
  // Prepare all conversions before writing. Rotate directly into final formats so an image is never recompressed twice.
  for (let i = 0; i < names.length; i++) {
    const target = renamed.get(names[i]) || names[i]
    const source = names[(i + 1) % names.length]
    const input = originals.get(source)
    const bytes = await copyImage(input, target)
    outputSize += bytes.length
    if (bytes.length > sizeLimit || outputSize > snapshotLimit) throw new Error('Converted images exceed the 32 MiB file or 256 MiB backup limit.')
    changes.push({ name: target, previous: originals.get(target) || null, bytes, origin: { kind: 'move', originalName: source } })
  }
  // Keep the nonstandard originals until every replacement exists. Undo removals before undoing replacements.
  for (const name of renamed.keys()) changes.push({ name, previous: originals.get(name), bytes: null })

  const apply = (name, bytes, previous, origin) => bytes ? workspace.write(area, name, bytes, { previous, origin }) : workspace.remove(area, name, { previous })
  let applied = 0
  try {
    for (const { name, bytes, previous, origin } of changes) {
      await apply(name, bytes, previous, origin)
      applied++
    }
  } catch (error) {
    const failures = []
    while (applied) {
      const { name, bytes, previous } = changes[--applied]
      try {
        await apply(name, previous, bytes, { kind: 'rollback' })
      } catch {
        failures.push(name)
      }
    }
    if (failures.length) throw new Error(`Could not undo changes to ${failures.join(', ')}. Check the backup. ${error.message}`)
    throw error
  }
}

export async function playerDefault (workspace, area, name, reviewed) {
  requireGrant(workspace)
  const spec = imageFolders[area]
  if (reviewed) await validateBatch(workspace, area, reviewed)
  else await checkedUsage(workspace, area)
  const names = await listImages(workspace, area)
  const player = names.find((file) => lower(file) === spec.player)
  if (!player || player === name || !names.includes(name) || extension(name) !== spec.format) throw new Error('Select a different image of the same type as the player default.')
  const { open, remember } = await placeholders(workspace, area, [player, name])
  if (open.has(name)) throw new Error('Select a picture rather than a placeholder.')
  if (open.has(player)) await remember(name, await checkedFile(workspace, area, { name: player, hash: open.get(player) }))
  await permute(workspace, area, [name, player], new Map(), reviewed)
  return player
}

export async function shuffleImages (workspace, area, reviewed) {
  const spec = imageFolders[area]
  requireGrant(workspace)
  const required = reviewed ? await validateBatch(workspace, area, reviewed) : (await checkedUsage(workspace, area)).required
  const names = await listImages(workspace, area)
  const { open } = await placeholders(workspace, area, names)
  const movable = names.filter((name) => lower(name) !== spec.player && !open.has(name))
  if (reviewed && (movable.length !== reviewed.length || reviewed.some((file, i) => file.name !== movable[i]))) throw new Error('The shuffle list changed. Review the folder again.')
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
  await permute(workspace, area, movable, renamed, reviewed)
  return movable.length
}

export async function restoreImages (workspace, area, token) {
  requireGrant(workspace)
  const areas = area ? [area] : Object.keys(imageFolders)
  for (const folder of areas) await checkedUsage(workspace, folder)
  return area ? workspace.restore(area, token) : workspace.restoreOriginals(token)
}
