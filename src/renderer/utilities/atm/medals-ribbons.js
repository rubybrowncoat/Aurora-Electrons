import { generateRibbon, readRibbonPNG, recolourRibbon, rerollRibbon, ribbonFits, ribbonOrigin, ribbonPNG, ribbonSeed } from './ribbons'
import { ribbonBytes, ribbonKey, ribbonSlots, ribbonSwap, sameRibbon } from './medals-files'
import { medalFile, readMedals } from './medals'
import { copyImage } from './images-codec'

export const openDesign = (source) => readRibbonPNG(source) || { ...generateRibbon(), base: 'image', devices: [] }

// Staged theme designs belong to the saved source. Only installed assignments or the active offline preview belong to the working tool.
export async function workingRibbons ({ workspace, awards, preview, previewFile }) {
  if (!workspace) {
    return preview?.base === 'generated' ? [{ file: previewFile, seed: ribbonSeed(preview) }] : []
  }
  const designs = []
  const seen = new Set()
  for (const { file } of Object.values(awards)) {
    if (!medalFile(file) || !/\.png$/i.test(file) || seen.has(ribbonKey(file))) { continue }
    seen.add(ribbonKey(file))
    const design = readRibbonPNG(await workspace.read('Medals', file))
    if (design?.base === 'generated') { designs.push({ file, seed: ribbonSeed(design) }) }
  }
  return designs
}

export async function favoriteCopies (workspace, targets) {
  const files = new Set((await workspace.list('Favorites')).map(ribbonKey))
  const art = []
  for (const file of new Set(targets.map((t) => t.file))) {
    const bytes = await copyImage(await ribbonBytes(workspace, file), file)
    let name = file
    let index = 1
    while (files.has(ribbonKey(name))) {
      if (sameRibbon(bytes, await workspace.read('Favorites', name))) { break }
      name = `${file.slice(0, -4)}-${++index}.png`
    }
    if (!files.has(ribbonKey(name))) {
      art.push({ file: name, after: bytes, origin: { kind: 'move', originalName: file, originalArea: 'Medals' } })
      files.add(ribbonKey(name))
    }
  }
  return art
}

export async function ribbonLibrary (workspace, awards) {
  const [files, references, favorites, saved] = await Promise.all([workspace.list('Medals'), workspace.references('Medals'), workspace.list('Favorites'), workspace.read('Working', 'Medals.csv')])
  const assigned = Object.values(awards).map((award) => award.file)
  if (saved) {
    const conditions = Object.keys(awards).map((id) => ({ id: +id }))
    const existing = readMedals(new TextDecoder().decode(saved), conditions)
    assigned.push(...Object.values(existing.awards).map((award) => award.file))
  }
  assigned.push(...favorites)
  const slots = ribbonSlots(files, references, assigned)
  const used = new Set(references.map(ribbonKey))
  return { slots, used, assigned: new Set(assigned.map(ribbonKey)), saved }
}

export async function assignRibbon (workspace, awards, ids, linked, { file, area }) {
  if (!/\.png$/i.test(file)) {
    throw new Error('Choose a PNG ribbon. Copied ribbon files are stored as PNGs.')
  }
  const { slots, used, assigned } = await ribbonLibrary(workspace, awards)
  const picture = await ribbonBytes(workspace, file, area)
  const native = area === 'Medals'
  const origin = { kind: 'move', originalArea: area, originalName: file }
  const source = { area, file, bytes: picture, direct: false }
  const targets = ids.filter((id) => linked?.awards[id]).map((id) => awards[id].file)
  const unlinked = ids.filter((id) => !linked?.awards[id])
  const swap = native && !targets.some((target) => ribbonKey(target) === ribbonKey(file))
  const swaps = await ribbonSwap(workspace, targets, swap ? file : null, picture, slots)
  const displaced = swaps.some((change) => ribbonKey(change.file) === ribbonKey(file))
  const changes = []
  const edits = {}
  let replacement = swaps.find((change) => change.shared)?.after
  let free = native && !targets.length && !assigned.has(ribbonKey(file)) && !used.has(ribbonKey(file))
  for (const id of unlinked) {
    if (native && !displaced && ribbonKey(awards[id].file) === ribbonKey(file)) {
      continue
    }
    if (free) {
      edits[id] = file
      source.direct = true
      free = false
    } else {
      const copy = slots.allocate()
      replacement ||= await copyImage(picture, copy)
      changes.push({ file: copy, before: null, after: replacement, unused: true, notFavorite: true, origin })
      edits[id] = copy
    }
  }
  // Save independent copies before a linked swap can replace the source picture.
  for (const change of swaps) {
    if (change.shared) {
      change.origin = origin
    } else {
      change.unused = !change.before
      change.notFavorite = !change.before
    }
    changes.push(change)
  }
  return { changes, edits, swap: targets.length > 0, sources: [source] }
}

// A working copy must not change another award or a saved game as a side effect. Only linked medals and explicit library edits change a shared file in place.
export async function editRibbons (workspace, awards, linked, targets, operation, editor, embed = false) {
  const { slots, used } = await ribbonLibrary(workspace, awards)
  const files = Object.values(awards).map((award) => ribbonKey(award.file))
  const changes = []
  const edits = {}
  const done = new Set()
  const sources = []
  for (const { id, file } of targets) {
    const key = ribbonKey(file)
    const copy = id != null && !linked?.awards[id] && (used.has(key) || files.indexOf(key) !== files.lastIndexOf(key))
    if (!copy && done.has(key)) {
      continue
    }
    if (!copy) {
      done.add(key)
    }
    const bytes = await ribbonBytes(workspace, file)
    const design = openDesign(bytes)
    let next
    if (operation === 'recolour') {
      next = recolourRibbon(design)
    } else if (operation === 'reroll') {
      next = rerollRibbon(design)
    } else {
      if (key === ribbonKey(editor.file) && !sameRibbon(bytes, editor.source)) {
        throw new Error(`${file} changed while the editor was open. Reopen the ribbon.`)
      }
      if (targets.length === 1) {
        next = editor.design
        if (next.base === 'image' && next.hue === design.hue && JSON.stringify(next.devices) === JSON.stringify(design.devices)) {
          continue
        }
      } else {
        const devices = [...design.devices, ...editor.design.devices]
        if (!ribbonFits(devices) || devices.filter((device) => device.kind === 'frame').length > 1) {
          throw new Error(`The devices do not fit on ${file}.`)
        }
        next = { ...design, devices }
      }
    }
    const origin = ribbonOrigin(next)
    const after = await ribbonPNG(next, bytes, embed && origin)
    if (copy) {
      edits[id] = slots.allocate()
      sources.push({ area: 'Medals', file, bytes })
      // Undo on a new private name is a copy, not a byte-for-byte restoration of the shared file.
      changes.push({ file: edits[id], before: null, original: await copyImage(bytes, edits[id]), after, origin, unused: true, notFavorite: true })
    } else {
      const unused = id != null && !linked?.awards[id]
      changes.push({ file, before: bytes, after, origin, unused })
    }
  }
  return { edits, changes, sources }
}

export async function planMedals (workspace, awards, design, count, replace) {
  if (!Number.isInteger(count) || count < 1 || count > 500) {
    throw new Error('Enter a whole number from 1 to 500.')
  }
  const { slots } = await ribbonLibrary(workspace, awards)
  const changes = []
  let size = 0
  for (let i = 0; i < count; i++) {
    const spare = replace && slots.spare[i]
    const file = spare || slots.allocate()
    const before = spare ? await ribbonBytes(workspace, file) : null
    size += before?.length || 0
    if (size > 256 * 1024 * 1024) {
      throw new Error('The previous pictures exceed 256 MiB. Review fewer replacements at a time.')
    }
    const ribbon = i === 0 ? design : { ...generateRibbon(undefined, design.options), devices: design.devices }
    changes.push({ file, before, ribbon, origin: ribbonOrigin(ribbon), unused: true, notFavorite: true })
  }
  return changes
}

export function ribbonUsers (usage) {
  const entries = new Map()
  for (const { name, users } of usage.files) {
    entries.set(ribbonKey(name), users.map(({ save, game, race }) => [save, game, race].filter(Boolean).join(' · ')).sort())
  }
  return entries
}

export async function recheckRibbons (workspace, awards, changes, sources, usage) {
  const [latest, library] = await Promise.all([workspace.usage('Medals'), ribbonLibrary(workspace, awards)])
  if (latest.unavailable.length || usage.unavailable.length) {
    throw new Error('Some saves could not be checked. Refresh the folder before writing ribbons.')
  }
  for (const { file, area, bytes, direct } of sources) {
    const key = ribbonKey(file)
    if ((direct && (library.used.has(key) || library.assigned.has(key))) || !sameRibbon(bytes, await workspace.read(area, file))) {
      throw new Error(`${file} changed. Review the assignment again.`)
    }
  }
  const reviewed = ribbonUsers(usage)
  const current = ribbonUsers(latest)
  for (const { file, before, unused, notFavorite } of changes) {
    const key = ribbonKey(file)
    const reserved = (unused && library.used.has(key)) || (notFavorite && library.assigned.has(key))
    if (reserved || JSON.stringify(reviewed.get(key)) !== JSON.stringify(current.get(key)) || !sameRibbon(before, await workspace.read('Medals', file))) {
      throw new Error(`${file} or its use changed. Review the ribbons again.`)
    }
  }
  return library.saved
}
