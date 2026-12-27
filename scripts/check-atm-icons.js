const { catalogue, catalogueBytes, filterIcons, replaceIcon, restoreIcons, toolbarFiles } = require('../src/renderer/utilities/atm/icons')
const { iconUrl, validateIcon } = require('../src/renderer/utilities/atm/icons-svg')
const assert = require('./lib/bounded-assert')

const bytes = (text) => new TextEncoder().encode(text)
const shape = (drawing) => bytes(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${drawing}</svg>`)
const triangle = shape('<path fill="#fff" d="M0 0L32 32H0Z"/>')
const circle = shape('<circle cx="16" cy="16" r="8"/>')
const square = shape('<rect width="32" height="32"/>')
const unsafe = shape('<g onload="x()"><path d="M1 2L3 4"/></g>')

// A revisioned folder fixture. Mutating a file between selection and confirmation must leave the later edit untouched.
function folders () {
  const data = { Icons: { 'Class.svg': triangle, 'Fleet.svg': circle }, IconBackups: { 'Class.svg': square, 'Lost.svg': circle } }
  const writes = []

  return {
    data,
    writes,
    list: (area) => Object.keys(data[area]),
    read: (area, name) => data[area][name] ?? null,
    write (area, name, value, options) {
      writes.push([area, name])
      if (area !== 'Icons' || (data[area][name] ?? null) !== options.previous) {
        throw new Error('conflict')
      }
      data[area][name] = value
    },
  }
}

const cases = {
  async 'catalogue retains both artists for duplicate names, with attribution on disk' () {
    const icons = await catalogue(Bun.file('src/renderer/utilities/atm/icons-catalogue.bin'))

    // game-icons/icons 82d9488: 4,180 full icons + 59 badges. licence.txt exempts two artists from BY.
    assert.equal(icons.length, 4239)
    assert.deepEqual(filterIcons(icons, 'crosshair').filter((x) => x.name === 'Crosshair').map((x) => x.key), ['badges/crosshair', 'delapouite/crosshair'])
    assert.deepEqual(filterIcons(icons, 'ROCKET_flight, Lorc').map((x) => x.key), ['lorc/rocket-flight'])
    for (const icon of icons) {
      const text = validateIcon(catalogueBytes(icon))

      assert.ok(icon.author && text.includes(icon.author) && text.includes(icon.key))
      assert.equal(icon.license, /^(zeromancer|viscious-speed)\//.test(icon.key) ? 'CC0' : 'CC BY 3.0')
      assert.ok(text.includes(icon.licenseUrl))
    }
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

    await replaceIcon(workspace, files[1], triangle)
    await replaceIcon(workspace, files[0], circle)
    assert.deepEqual(workspace.data.Icons, { 'Fleet.svg': triangle, 'Class.svg': circle })
    assert.deepEqual(workspace.data.IconBackups['Class.svg'], square)
  },
  async 'invalid replacement and stale preview prevent overwrites' () {
    const workspace = folders()
    const file = (await toolbarFiles(workspace))[1]

    await assert.rejects(replaceIcon(workspace, file, unsafe))
    assert.deepEqual(workspace.writes, [])
    workspace.data.Icons['Fleet.svg'] = square
    await assert.rejects(replaceIcon(workspace, file, triangle))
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
    await assert.rejects(replaceIcon(workspace, files[0], square))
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
