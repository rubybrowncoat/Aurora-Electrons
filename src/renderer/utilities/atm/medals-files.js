import { copyImage } from './images-codec'

const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
export const ribbonOrder = (a, b) => natural.compare(a, b)
export const sameRibbon = (a, b) => a === b || (a != null && b != null && a.length === b.length && a.every((byte, i) => byte === b[i]))
export const ribbonKey = (file) => file.toLowerCase()

// Reserve even missing references: another tab may repair them during this operation.
export function ribbonSlots (files, references, assignments) {
  const used = new Set([...references, ...assignments].map(ribbonKey))
  const taken = new Set([...files.map(ribbonKey), ...used])
  const spare = files.filter((file) => /\.png$/i.test(file) && !used.has(ribbonKey(file))).sort(ribbonOrder)
  let next = 1
  return {
    spare,
    allocate () {
      while (taken.has(`${next}.png`)) {
        next++
      }
      return `${next++}.png`
    },
  }
}

export async function ribbonBytes (workspace, file, area = 'Medals') {
  const bytes = await workspace.read(area, file)
  if (!bytes) {
    throw new Error(`${area}/${file} is missing.`)
  }
  return bytes
}

export async function writeRibbons (workspace, changes, { working, progress } = {}) {
  if (!workspace.writable) {
    throw new Error('Enable changes before writing ribbons.')
  }
  const written = []
  try {
    for (const change of changes) {
      if (!sameRibbon(change.before, change.after)) {
        const options = { previous: change.before }
        if (working !== undefined) { options.working = working }
        if (change.unused) { options.unused = true }
        if (change.notFavorite) { options.notFavorite = true }
        if (change.origin) { options.origin = change.origin }
        await workspace.write('Medals', change.file, change.after, options)
        written.push(change)
        progress?.(written.length)
      }
    }
  } catch (error) {
    // Never delete files on rollback: another process may have started using a newly created name.
    const remaining = []
    for (const { file, before, after } of written.reverse()) {
      if (!before) {
        remaining.push(file)
        continue
      }
      try {
        await workspace.write('Medals', file, before, { previous: after, origin: { kind: 'rollback' } })
      } catch {
        remaining.push(file)
      }
    }
    const rollback = written.length - remaining.length
    const detail = remaining.length ? ` Check the files left in Medals: ${remaining.join(', ')}.` : ''
    throw new Error(`${error.message} ${written.length} written, ${rollback} rolled back.${detail}`)
  }
  return written
}

// A linked game's filenames stay fixed. Preserve the first displaced picture at the source, then keep the other displaced pictures under new numbers.
export async function ribbonSwap (workspace, targets, source, picture, slots) {
  if ((source && !/\.png$/i.test(source)) || targets.some((file) => !/\.png$/i.test(file))) {
    throw new Error('Only PNG files can trade ribbon images. Unlink the game to change filenames in the working set.')
  }
  const changes = []
  const seen = new Set()
  let replacement
  for (const file of targets) {
    const key = ribbonKey(file)
    if (seen.has(key) || (source && key === ribbonKey(source))) {
      continue
    }
    seen.add(key)
    const before = await workspace.read('Medals', file)
    if (sameRibbon(before, picture)) {
      continue
    }
    if (before) {
      const destination = source || slots.allocate()
      changes.push({ file: destination, before: source ? picture : null, after: await copyImage(before, destination), origin: { kind: 'move', originalName: file } })
      source = null
    }
    replacement ||= await copyImage(picture, file)
    changes.push({ file, before, after: replacement, shared: true })
  }
  return changes
}

// Each picture has its own stack. Both ends of a swap must still be at the top to undo either.
export function ribbonHistory () {
  const stacks = new Map()
  const top = (file) => {
    const stack = stacks.get(ribbonKey(file))
    return stack && stack[stack.length - 1]
  }
  return {
    record (changes, swap = false) {
      const undo = changes.filter((change) => change.before || change.original).map(({ file, before, after, original }) => ({ file, before: after, after: before || original, origin: { kind: 'rollback' } }))
      for (const change of undo) {
        const key = ribbonKey(change.file)
        if (!stacks.has(key)) {
          stacks.set(key, [])
        }
        stacks.get(key).push(swap ? undo : [change])
      }
    },
    canUndo (file) {
      return !!top(file)
    },
    async undo (files, apply) {
      const changes = [...new Set(files.map(top).filter(Boolean))].flat()
      if (changes.some((change) => !top(change.file).includes(change))) {
        throw new Error('Undo the later edit to the other ribbon first.')
      }
      if (changes.length && await apply(changes)) {
        for (const { file } of changes) {
          stacks.get(ribbonKey(file)).pop()
        }
      }
    },
  }
}
