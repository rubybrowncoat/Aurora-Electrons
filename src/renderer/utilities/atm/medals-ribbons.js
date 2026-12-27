import { generateRibbon, readRibbonPNG, recolourRibbon, rerollRibbon, ribbonFits, ribbonPNG } from './ribbons'
import { ribbonBytes, ribbonKey, ribbonSlots, ribbonSwap, sameRibbon, writeRibbons } from './medals-files'

export const openDesign = (source) => readRibbonPNG(source) || { ...generateRibbon(), base: 'image', devices: [] }

export async function ribbonLibrary (workspace, awards) {
  const [files, references] = await Promise.all([workspace.list('Medals'), workspace.references('Medals')])
  const assigned = Object.values(awards).map((award) => award.file)
  const slots = ribbonSlots(files, references, assigned)
  const used = new Set(references.map(ribbonKey))
  return { slots, used, assigned: new Set(assigned.map(ribbonKey)) }
}

export async function assignRibbon (workspace, awards, ids, linked, { file, area }) {
  if (!/\.png$/i.test(file)) {
    throw new Error('Choose a PNG ribbon. Copied ribbon files are stored as PNGs.')
  }
  const { slots, used, assigned } = await ribbonLibrary(workspace, awards)
  const picture = await ribbonBytes(workspace, file, area)
  const native = area === 'Medals'
  const targets = ids.filter((id) => linked?.awards[id]).map((id) => awards[id].file)
  const unlinked = ids.filter((id) => !linked?.awards[id])
  const swap = native && !targets.some((target) => ribbonKey(target) === ribbonKey(file))
  const swaps = await ribbonSwap(workspace, targets, swap ? file : null, picture, slots)
  const displaced = swaps.some((change) => ribbonKey(change.file) === ribbonKey(file))
  const changes = []
  const edits = {}
  let free = native && !targets.length && !assigned.has(ribbonKey(file)) && !used.has(ribbonKey(file))
  for (const id of unlinked) {
    if (native && !displaced && ribbonKey(awards[id].file) === ribbonKey(file)) {
      continue
    }
    if (free) {
      edits[id] = file
      free = false
    } else {
      const copy = slots.allocate()
      changes.push({ file: copy, before: null, after: picture })
      edits[id] = copy
    }
  }
  // Save independent copies before a linked swap can replace the source picture.
  changes.push(...swaps)
  return { changes, edits, swap: targets.length > 0 }
}

// A working copy must not change another award or a saved game as a side effect. Only linked medals and explicit library edits change a shared file in place.
export async function editRibbons (workspace, awards, linked, targets, operation, editor) {
  const { slots, used } = await ribbonLibrary(workspace, awards)
  const files = Object.values(awards).map((award) => ribbonKey(award.file))
  const changes = []
  const edits = {}
  const done = new Set()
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
      } else {
        const devices = [...design.devices, ...editor.design.devices]
        if (!ribbonFits(devices) || devices.filter((device) => device.kind === 'frame').length > 1) {
          throw new Error(`The devices do not fit on ${file}.`)
        }
        next = { ...design, devices }
      }
    }
    const after = await ribbonPNG(next, bytes)
    if (copy) {
      edits[id] = slots.allocate()
      changes.push({ file: edits[id], before: null, original: bytes, after })
    } else {
      changes.push({ file, before: bytes, after })
    }
  }
  return { edits, changes }
}

export async function generateMedals (workspace, awards, design, count, replace, history, progress) {
  const { slots } = await ribbonLibrary(workspace, awards)
  let replaced = 0
  let first
  for (let i = 0; i < count; i++) {
    const spare = replace && slots.spare[i]
    const file = spare || slots.allocate()
    const before = spare ? await ribbonBytes(workspace, file) : null
    const ribbon = i === 0 ? design : { ...generateRibbon(undefined, design.options), devices: design.devices }
    const after = await ribbonPNG(ribbon)
    history.record(await writeRibbons(workspace, [{ file, before, after, unused: true }]))
    first ||= file
    if (spare) {
      replaced++
    }
    progress(i + 1, replaced)
  }
  return first
}
