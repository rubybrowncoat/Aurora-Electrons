const { catalogue, catalogueBytes, filterIcons, filterToolbar, iconCredit, iconOrigin, matchIcon, readFavourites, replaceIcon, restoreIcons, setFavourite, toolbarFiles } = require('../src/renderer/utilities/atm/icons')
const { iconUrl, validateIcon } = require('../src/renderer/utilities/atm/icons-svg')
const assert = require('./lib/bounded-assert')

const bytes = (text) => new TextEncoder().encode(text)
const shape = (drawing) => bytes(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${drawing}</svg>`)
const triangle = shape('<path fill="#fff" d="M0 0L32 32H0Z"/>')
const circle = shape('<circle cx="16" cy="16" r="8"/>')
const square = shape('<rect width="32" height="32"/>')
const unsafe = shape('<g onload="x()"><path d="M1 2L3 4"/></g>')
const imported = (bytes) => ({ name: 'rocket-flight.svg', bytes })
const icons = catalogue(Bun.file('src/renderer/utilities/atm/icons-catalogue.bin'))

// A revisioned folder fixture. Mutating a file between selection and confirmation must leave the later edit untouched.
function folders () {
  const data = { Icons: { 'Class.svg': triangle, 'Fleet.svg': circle }, IconBackups: { 'Class.svg': square, 'Lost.svg': circle } }
  const writes = []

  return {
    writable: true,
    data,
    writes,
    origins: [],
    list: (area) => Object.keys(data[area]),
    read: (area, name) => data[area][name] ?? null,
    write (area, name, value, options) {
      writes.push([area, name])
      if (area !== 'Icons' || (data[area][name] ?? null) !== options.previous || (data.IconBackups[name] ?? null) !== options.backup) {
        throw new Error('conflict')
      }
      this.origins.push(options.origin)
      data[area][name] = value
    },
  }
}

const cases = {
  async 'catalogue retains both artists for duplicate names, with attribution on disk' () {
    const entries = await icons

    // game-icons/icons 82d9488: 4,180 full icons + 59 badges. licence.txt exempts two artists from BY.
    assert.equal(entries.length, 4239)
    assert.deepEqual(filterIcons(entries, 'crosshair').filter((x) => x.name === 'Crosshair').map((x) => x.key), ['badges/crosshair', 'delapouite/crosshair'])
    assert.deepEqual(filterIcons(entries, 'ROCKET_flight, Lorc').map((x) => x.key), ['lorc/rocket-flight'])
    for (const icon of entries) {
      const exported = catalogueBytes(icon)
      const text = validateIcon(exported)

      assert.ok(icon.author && text.includes(icon.author) && text.includes(icon.key))
      assert.equal(icon.license, /^(zeromancer|viscious-speed)\//.test(icon.key) ? 'CC0' : 'CC BY 3.0')
      assert.ok(text.includes(icon.licenseUrl))
      assert.equal(matchIcon([icon], exported)?.key, icon.key)
    }
  },
  async 'favourites survive a new settings reader and distinguish equal names across artists and licences' () {
    const entries = await icons
    let store = { existing: 1 }
    const reader = () => ({ get: (key) => JSON.parse(JSON.stringify(store))[key], update: (write) => { store = write(store) } })
    const key = 'badges/crosshair'

    setFavourite(reader(), key, true)
    setFavourite(reader(), 'lorc/rocket-flight', true)
    assert.deepEqual(filterIcons(entries, 'crosshair', 'CC BY 3.0', readFavourites(reader())).map((icon) => icon.key), [key])
    assert.deepEqual(filterIcons(entries, 'lorc', 'CC0', readFavourites(reader())), [])
    setFavourite(reader(), key, false)
    assert.deepEqual([...readFavourites(reader())], ['lorc/rocket-flight'])
    assert.equal(store.existing, 1)
  },
  async 'attribution follows exact catalogue bytes, not a slug, comment or similar artwork' () {
    const entries = await icons
    const by = entries.find((entry) => entry.key === 'lorc/rocket-flight')
    const zero = filterIcons(entries, 'zeromancer', 'CC0')[0]
    const exported = catalogueBytes(by)
    const changed = bytes(validateIcon(exported).replace('#ffffff', '#FFFFFE'))

    validateIcon(changed)
    assert.equal(matchIcon(entries, changed), null)
    assert.equal(matchIcon([by, { ...by }], exported), null)
    assert.equal(matchIcon(entries, circle), null)
    assert.equal(iconCredit(imported(circle)), null)
    assert.equal(iconOrigin(imported(circle)).kind, 'imported')
    assert.ok(zero.key.startsWith('zeromancer/'))
    for (const [design, author, licence] of [[by, 'Lorc', 'licenses/by/3.0/'], [zero, 'Zeromancer', 'publicdomain/zero/1.0/']]) {
      const origin = iconOrigin(design)
      const credit = iconCredit(matchIcon(entries, catalogueBytes(design)))

      assert.equal(origin.artist, author)
      assert.ok(credit.includes(author))
      assert.ok(credit.includes(`/${design.key}.svg`))
      assert.ok(credit.includes(`https://creativecommons.org/${licence}`))
      assert.ok(origin.modifications && credit.includes(origin.modifications))
    }
  },
  async 'a read-only inspection distinguishes missing, changed, unreadable and unverified files without writing' () {
    const workspace = folders()
    workspace.writable = false
    workspace.data.Icons['Same.svg'] = square.slice()
    workspace.data.IconBackups['Same.svg'] = square
    workspace.data.Icons['Bad.svg'] = unsafe
    workspace.data.Icons['Broken.svg'] = triangle
    workspace.data.IconBackups['Broken.svg'] = unsafe
    const files = await toolbarFiles(workspace)
    const names = (state) => filterToolbar(files, state).map((file) => file.name)

    assert.deepEqual(names('unverified'), ['Fleet.svg'])
    assert.deepEqual(names('original'), ['Same.svg'])
    assert.deepEqual(names('modified'), ['Class.svg'])
    assert.deepEqual(names('missing'), ['Lost.svg'])
    assert.deepEqual(names('unavailable'), ['Bad.svg', 'Broken.svg'])
    await assert.rejects(replaceIcon(workspace, filterToolbar(files, 'modified')[0], imported(square)))
    assert.equal((await restoreIcons(workspace, files)).restored, 0)
    assert.deepEqual(workspace.writes, [])
  },
  async 'a changed valid backup blocks both a replacement and a restore of unseen art' () {
    const workspace = folders()
    const files = await toolbarFiles(workspace)

    workspace.data.IconBackups['Class.svg'] = circle
    await assert.rejects(replaceIcon(workspace, files[0], imported(square)))
    assert.equal((await restoreIcons(workspace, [files[0]])).restored, 0)
    assert.deepEqual(workspace.data.Icons['Class.svg'], triangle)
  },
  async 'catalogue selection records the contributor and exact design, restore clears that association' () {
    const workspace = folders()
    const files = await toolbarFiles(workspace)
    const by = (await icons).find((entry) => entry.key === 'lorc/rocket-flight')

    await replaceIcon(workspace, files[0], { ...by, bytes: catalogueBytes(by) })
    assert.equal(workspace.origins[0].artist, 'Lorc')
    assert.equal(workspace.origins[0].key, 'lorc/rocket-flight')
    await restoreIcons(workspace, [(await toolbarFiles(workspace))[0]])
    assert.deepEqual(workspace.origins[1], { kind: 'restore' })
  },
  'static transforms, styles and compact arcs retain original bytes in previews' () {
    const source = shape('<g class="" style="height: 512px; width: 512px;" transform="translate(0, 512) scale(1,-1) rotate(90, 256, 256)"><path d="M0 0a10 10 0 0112 2Z" fill="#ffffff" fill-opacity="1"></path></g>')

    assert.equal(decodeURIComponent(iconUrl(source).split(',')[1]), new TextDecoder().decode(source))
  },
  'active content, external resources and malformed vectors cannot enter the workspace' () {
    for (const markup of ['<script/>', '<style/>', '<image href="file:///x"/>', '<use xlink:href="#x"/>', '<foreignObject/>', '<animate/>', '<g onclick="x()"/>', '<g style="fill:url(http://outside)"/>', '<g style="fill:&#x75;rl(x)"/>', '<g stroke="url(#x)"/>', '<g></path>', '<path d="M0 1L4"/>', '<path d="M0 0" d="M1 1"/>', '</svg><svg>', '<?xml-stylesheet href="test"?>', '<!DOCTYPE svg>']) {
      assert.throws(() => validateIcon(shape(`<circle r="10"/>${markup}`)), Error, markup)
    }
    assert.throws(() => validateIcon(new Uint8Array([0xff])))
    assert.throws(() => validateIcon(shape(`<circle r="1"/>${' '.repeat(262144)}`)))
  },
  async 'swap changes the selected toolbar file and leaves stored originals alone' () {
    const workspace = folders()
    const files = await toolbarFiles(workspace)

    await replaceIcon(workspace, files[1], imported(triangle))
    const custom = { ...imported(circle), author: ' A. Artist ', licence: 'Personal use' }
    await replaceIcon(workspace, files[0], custom)
    assert.deepEqual(workspace.origins[0], { kind: 'imported', originalName: 'rocket-flight.svg' })
    assert.deepEqual(workspace.origins[1], { kind: 'imported', originalName: 'rocket-flight.svg', author: 'A. Artist', licence: 'Personal use' })
    assert.equal(iconCredit(custom), null)
    assert.throws(() => iconOrigin({ ...custom, author: 'A.\tArtist' }))
    assert.deepEqual(workspace.data.Icons, { 'Fleet.svg': triangle, 'Class.svg': circle })
    assert.deepEqual(workspace.data.IconBackups['Class.svg'], square)
  },
  async 'invalid replacement and stale preview prevent overwrites' () {
    const workspace = folders()
    const file = (await toolbarFiles(workspace))[1]

    await assert.rejects(replaceIcon(workspace, file, imported(unsafe)))
    assert.equal(await replaceIcon(workspace, file, imported(circle.slice())), false)
    assert.deepEqual(workspace.writes, [])
    workspace.data.Icons['Fleet.svg'] = square
    await assert.rejects(replaceIcon(workspace, file, imported(triangle)))
    assert.deepEqual(workspace.data.Icons['Fleet.svg'], square)
  },
  async 'existing original restores only its file; restore all recovers missing files' () {
    const workspace = folders()
    const files = await toolbarFiles(workspace)

    await restoreIcons(workspace, [files[0]])
    assert.deepEqual(workspace.data.Icons, { 'Class.svg': square, 'Fleet.svg': circle })
    const remaining = await toolbarFiles(workspace)

    assert.equal(remaining[0].original, true)
    assert.equal(remaining[2].original, false)
    assert.deepEqual(await restoreIcons(workspace, remaining), { restored: 1, failures: [] })
    assert.deepEqual(workspace.data.Icons['Lost.svg'], circle)
    assert.deepEqual(workspace.writes, [['Icons', 'Class.svg'], ['Icons', 'Lost.svg']])
    assert.equal((await toolbarFiles(workspace)).filter((file) => file.original).length, 2)
  },
  async 'stale selection and unsafe backup fail independently without replacing either file' () {
    const workspace = folders()
    const files = await toolbarFiles(workspace)

    workspace.data.Icons['Class.svg'] = circle
    workspace.data.IconBackups['Lost.svg'] = unsafe
    await assert.rejects(replaceIcon(workspace, files[0], imported(square)))
    const { failures, restored } = await restoreIcons(workspace, files)

    assert.equal(failures.length, 2)
    assert.equal(restored, 0)
    assert.deepEqual(workspace.data.Icons, { 'Class.svg': circle, 'Fleet.svg': circle })
  },
}

async function run () {
  let passed = 0

  for (const [name, check] of Object.entries(cases)) {
    try {
      await check()
      passed++
    } catch (error) {
      console.error(name, error)
      process.exitCode = 1
    }
  }
  console.log(`${passed} of ${Object.keys(cases).length} checks passed`)
}

run()
