import { hex, linear, over } from './appearance-contrast'
import { LIMITS } from './appearance-file'

// The game's own palette file, AuroraConfig.xml, read into an Electrons appearance file (utilities/appearance-file.js) that the import of an appearance file previews and keeps. The game reads the file once at its start from beside its executable: each colour is an element `//Colours/<Name>` with whole attributes R, G and B and an optional A (255 when absent), the first element of a name in document order counts, a missing element keeps the game's default and one that cannot be read keeps it too and is listed as a warning; `ButtonStyle`, `ToolbarButtonStyle`, `MapDisplay/FontFamily` and `EventLog/MinimumSaveDays` set what is not a colour. The save holds no palette, so this file is the only source of the player's colours.
//
// The file is only read, as text the caller hands over: nothing here opens, writes or keeps it, and what is kept is the appearance document built from the values checked. The reading is bounded and data-only: the text (MAX_CONFIG_BYTES), the depth of the elements, their count and their attributes are capped, a document type declaration (and so every entity it could declare) is refused, and only the five predefined entities and character references are expanded.
//
// What the result says of every field (`fits`): `imported` the same meaning as an app role, `lossy` a role that is broader or narrower than the field, `ignored` a field of the game the app has a role for but does not take from it (another field already gives that role, or the role means more than the field), `unsupported` a field of the game nothing of the app draws, `unknown` a field the game does not read, `invalid` a field the game would refuse (its default is used, as the game does), `duplicate` a later element of a name the game reads only once.

export const CONFIG_NAME = 'AuroraConfig.xml'
export const MAX_CONFIG_BYTES = 256 * 1024
const MAX_DEPTH = 16
const MAX_ELEMENTS = 4096
const MAX_ATTRIBUTES = 16
const MAX_NAME = 80
const MAX_FIELDS = 400
const ROOT = 'AuroraConfig'

// A file of the game declares no version; the colour fields here are those of the 3.x line. A file that does declare one (an attribute `version` of the root, or a `Version` element under it) is read only when it names that line, because a field of another line can mean something else.
const SUPPORTED_VERSION = /^3(\.\d+){0,3}$/

export const FITS = ['imported', 'lossy', 'ignored', 'unsupported', 'unknown', 'invalid', 'duplicate']

// The colours the game reads that an app role takes, each with the game's default (what it draws when the file leaves the field out), how well it fits and the roles it fills; `why` says what differs for a lossy or ignored one.
export const MAPPED_COLOURS = {
  Background: { color: '#000040', fit: 'lossy', roles: ['surfaces.background', 'space.background', 'inks.onFill', 'inks.onColor', 'inks.onSnackbar'], why: 'Also the ink on filled chips, toolbars and snackbars, so that the bright colours of the game carry readable text.' },
  StandardTextColour: { color: '#d2d2d2', fit: 'imported', roles: ['inks.body', 'inks.text'] },
  HostileColour: { color: '#ff0000', fit: 'imported', roles: ['contacts.hostile'] },
  NeutralColour: { color: '#90ee90', fit: 'imported', roles: ['contacts.neutral'] },
  FriendlyColour: { color: '#98fb98', fit: 'imported', roles: ['contacts.friendly'] },
  AlliedColour: { color: '#228b22', fit: 'imported', roles: ['contacts.allied'] },
  GalMapGroundSurveyColour: { color: '#b0c4de', fit: 'imported', roles: ['survey.ground'] },
  IconColour: { color: '#d2d2d2', fit: 'lossy', roles: ['inks.muted', 'inks.textMuted'], why: 'The app draws secondary text in the same ink as its icons.' },
  ToolbarButtonColour: { color: '#171a27', fit: 'lossy', roles: ['surfaces.chrome'], why: 'A button fill in the game; the rail and the footer in the app.' },
  WarningColour: { color: '#ffa500', fit: 'lossy', roles: ['severity.attention'], why: 'The app also fills chips and marks with it.' },
  CriticalColour: { color: '#ff0000', fit: 'lossy', roles: ['severity.action'], why: 'The app also fills chips and marks with it.' },
  PositiveColour: { color: '#80ff80', fit: 'lossy', roles: ['severity.success'], why: 'The app also fills chips and marks with it.' },
  JumpPointColour: { color: '#ffa500', fit: 'lossy', roles: ['space.jumpExplored', 'survey.unexplored'], why: 'One colour for every jump point; the system view keeps its own colour for an unexplored one.' },
  TacMapOrbitColour: { color: '#32cd32', fit: 'lossy', roles: ['space.bodyOrbit'], why: 'The system view draws the markers of the bodies in the orbit colour too.' },
  TacMapBodyNameColour: { color: '#32cd32', fit: 'lossy', roles: ['space.label'], why: 'The game names bodies with it; the system view every name in the sky.' },
  TacMapSurveyedColour: { color: '#ffffff', fit: 'lossy', roles: ['survey.done'], why: 'A ring round a surveyed body in the game; a surveyed system on the Galaxy Map.' },
  GalMapSurveyIncompleteColour: { color: '#ff0000', fit: 'lossy', roles: ['survey.left'], why: 'A jump survey left in the game; any survey left on the Galaxy Map.' },
  TacMapCivilianColour: { color: '#00ced1', fit: 'lossy', roles: ['contacts.civilian'], why: 'The marker of a civilian fleet in the game, not a contact status.' },
  ColonyCostLessThanTwoColour: { color: '#1e90ff', fit: 'lossy', roles: ['plan.cheap'], why: 'A colony cost band of the maps; a tone of the planner.' },
  ColonyCostLessThanThreeColour: { color: '#00ffff', fit: 'lossy', roles: ['plan.moderate'], why: 'A colony cost band of the maps; a tone of the planner.' },
  ColonyCostLessThanFiveColour: { color: '#d2691e', fit: 'lossy', roles: ['plan.costly'], why: 'The band ends at a cost of 5 in the game and at 6 in the planner.' },
  MiningColonyColour: { color: '#3cb371', fit: 'lossy', roles: ['plan.mining'], why: 'A mining colony in the game; a body worth mining in the planner.' },
  CMCPurchaseColonyColour: { color: '#00ffff', fit: 'lossy', roles: ['plan.cmc'], why: 'A purchasable civilian mining colony in the game; a complex in the planner.' },
  TextHighlightColour: { color: '#00ffff', fit: 'ignored', roles: [], why: 'The focus colour of the app also fills buttons and chips, which the highlighted text of the game never does.' },
  TacMapSystemBodyColour: { color: '#0000ff', fit: 'ignored', roles: [], why: 'The orbit colour already gives the one role the system view draws bodies and orbits with.' },
}

// The colours the game reads that nothing of the app draws.
export const UNSUPPORTED_COLOURS = ['TextEditColour', 'ButtonColour', 'TacticalScaleColour', 'WreckColour', 'JumpPointAlienColour', 'PrisonerColour', 'Map3DSystemIconColour', 'GalMapJumpPointConnectionsColour', 'GalMapStabilisedConnectionsColour', 'GalMapRestrictedColour', 'GalMapNavalHQColour', 'GalMapMaintenanceLocationColour', 'GalMapSystemIconColour', 'GalMapSystemOutlineColour', 'GalMapBlackHoleColour', 'GalMapSupernovaColour', 'GalMapSystemSelectedColour', 'GalMapMultiSystemSelectColour', 'GalMapCometsColour', 'GalMapDormantJPColour', 'GalMapMineralSearchColour', 'TacMapActiveSensorColour', 'TacMapThermalSensorColour', 'TacMapEMSensorColour', 'TacMapELINTSensorColour', 'TacMapAlienSensorColour', 'TacMapFireControlColour', 'TacMapWeaponRangeColour', 'TacMapColonyColour', 'TacMapMineralsColour', 'TacMapCometOutlineColour', 'TacMapDeepSpacePopColour', 'TacMapAetherGateColour', 'TacMapRiftOutlineColour', 'TacMapRiftCentreColour', 'TacMapLagrangePointColour', 'TacMapSurveyLocationColour', 'TacMapWaypointColour', 'TacMapMDPacketColour', 'TacMapDistanceLineColour', 'TacMapFleetColour', 'TacMapLifepodColour', 'TacMapSalvoColour', 'GasGiantColour', 'CometColour', 'NoResearchColour', 'ObsoleteColour', 'MatchingComponentColour', 'ComponentTechDataColour', 'ComponentResearchColour', 'AlienComponentColour', 'PrototypeComponentColour', 'ArmourColour', 'ArmourDamagedColour', 'PopulatedColonyColour', 'OtherColonyColour', 'NavalAdminCommandColour', 'NavalSubFleetColour', 'NavalSquadronColour', 'NavalFleetBoxColour', 'NavalSubFleetBoxColour', 'GroundForcesOrganisationColour', 'CivilianShippingLineColour', 'OrdnanceSeriesColour', 'SupportingFormationColour', 'SupportedFormationColour', 'OrgChartInfantryColour', 'OrgChartMechanisedColour', 'OrgChartArmourColour', 'OrgChartReconnaissanceColour', 'OrgChartArtilleryColour', 'OrgChartAirDefenceColour', 'OrgChartOrbitalColour', 'OrgChartEngineerColour', 'OrgChartSpecialistColour', 'OrgChartSupportColour', 'OrgChartSupplyColour', 'OrgChartGenericColour', 'OrgChartIconColour']

// The settings the game reads that are not colours, by `Parent/Child`: the map's font family is offered as the file's font (lossy: the game draws its maps in it, the app offers it as its typeface when it is one of its own), the others draw nothing of the app.
export const SETTING_FIELDS = { 'MapDisplay/FontFamily': 'lossy', 'ButtonStyle/FlatStyle': 'unsupported', 'ButtonStyle/BorderSize': 'unsupported', 'ToolbarButtonStyle/FlatStyle': 'unsupported', 'ToolbarButtonStyle/BorderSize': 'unsupported', 'EventLog/MinimumSaveDays': 'unsupported' }
const FONT_FIELD = 'MapDisplay/FontFamily'
const CONTAINERS = ['Colours', ...new Set(Object.keys(SETTING_FIELDS).map((field) => field.split('/')[0]))]
const CHANNELS = ['R', 'G', 'B', 'A']
const FAMILY = /^[A-Za-z0-9 -]+$/

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
const isColourName = (name) => hasOwn(MAPPED_COLOURS, name) || UNSUPPORTED_COLOURS.includes(name)
const shown = (value) => JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}…` : value)
const plainText = (value, maximum) => [...value].filter((character) => character.codePointAt(0) >= 0x20 && character.codePointAt(0) !== 0x7f).join('').trim().slice(0, maximum)

// ---- The reading of the text ----------------------------------------------------------------------------------------------

const NAME = /^[A-Za-z_][A-Za-z0-9_.:-]*/
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }

class Malformed extends Error {}

// The text with its references expanded: the five predefined entities and character references, nothing else.
const decoded = (text, line) => text.replace(/&([^;&\s]{0,12});?/g, (whole, name) => {
  if (!whole.endsWith(';')) {
    throw new Malformed(`line ${line}: an ampersand starts no reference`)
  }

  if (hasOwn(ENTITIES, name)) {
    return ENTITIES[name]
  }

  const number = /^#(?:x([0-9a-f]{1,6})|([0-9]{1,7}))$/i.exec(name)
  const code = number ? (number[1] !== undefined ? parseInt(number[1], 16) : Number(number[2])) : NaN

  if (Number.isInteger(code) && code > 0 && code <= 0x10ffff) {
    return String.fromCodePoint(code)
  }

  throw new Malformed(`line ${line}: the reference &${name.slice(0, 12)}; is not one of the predefined ones`)
})

// The tree of the elements of the text: `{ name, attributes (a Map), children, text, line, parent }`, or a Malformed error that says where it went wrong.
export const readTree = (source) => {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  let index = 0
  let line = 1
  let root = null
  let elements = 0
  const stack = []

  const advance = (to) => {
    for (let at = index; at < to; at++) {
      if (text.charCodeAt(at) === 10) {
        line++
      }
    }

    index = to
  }
  const until = (marker, what) => {
    const end = text.indexOf(marker, index)

    if (end < 0) {
      throw new Malformed(`line ${line}: ${what} is not closed`)
    }

    return end
  }

  while (index < text.length) {
    const open = text.indexOf('<', index)
    const run = open < 0 ? text.slice(index) : text.slice(index, open)

    if (run) {
      if (stack.length) {
        stack[stack.length - 1].text += decoded(run, line)
      } else if (run.trim()) {
        throw new Malformed(`line ${line}: text stands outside the root element`)
      }

      advance(open < 0 ? text.length : open)
    }

    if (open < 0) {
      break
    }

    if (text.startsWith('<!--', index)) {
      advance(until('-->', 'a comment') + 3)
    } else if (text.startsWith('<![CDATA[', index)) {
      const end = until(']]>', 'a CDATA section')

      if (!stack.length) {
        throw new Malformed(`line ${line}: text stands outside the root element`)
      }

      stack[stack.length - 1].text += text.slice(index + 9, end)
      advance(end + 3)
    } else if (text.startsWith('<!', index)) {
      throw new Malformed(`line ${line}: a document type declaration is not read`)
    } else if (text.startsWith('<?', index)) {
      advance(until('?>', 'a processing instruction') + 2)
    } else if (text.startsWith('</', index)) {
      const end = until('>', 'an end tag')
      const name = text.slice(index + 2, end).trim()
      const element = stack.pop()

      if (!element || element.name !== name) {
        throw new Malformed(`line ${line}: the end tag ${shown(name)} closes ${element ? `the element ${shown(element.name)}` : 'no element'}`)
      }

      advance(end + 1)
    } else {
      const startLine = line
      const named = NAME.exec(text.slice(index + 1, index + 1 + MAX_NAME + 1))

      if (!named || named[0].length > MAX_NAME) {
        throw new Malformed(`line ${line}: a tag has no name the format allows`)
      }

      if (root && !stack.length) {
        throw new Malformed(`line ${line}: a second root element ${shown(named[0])} follows the first`)
      }

      if (stack.length >= MAX_DEPTH) {
        throw new Malformed(`line ${line}: the elements nest deeper than ${MAX_DEPTH}`)
      }

      if (++elements > MAX_ELEMENTS) {
        throw new Malformed(`line ${line}: the file holds more than ${MAX_ELEMENTS} elements`)
      }

      const element = { name: named[0], attributes: new Map(), children: [], text: '', line: startLine, parent: stack.length ? stack[stack.length - 1] : null }
      let at = index + 1 + named[0].length
      let closed = false

      for (;;) {
        const space = /^\s*/.exec(text.slice(at, at + 4096))[0].length

        at += space

        if (text.startsWith('/>', at)) {
          closed = true
          at += 2
          break
        }

        if (text[at] === '>') {
          at += 1
          break
        }

        const attribute = /^([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*("([^"<]*)"|'([^'<]*)')/.exec(text.slice(at, at + MAX_NAME + 16 + 4096))

        if (!space || !attribute || attribute[1].length > MAX_NAME) {
          throw new Malformed(`line ${line}: the tag ${shown(element.name)} is not well formed`)
        }

        if (element.attributes.has(attribute[1])) {
          throw new Malformed(`line ${line}: the attribute ${shown(attribute[1])} is given twice`)
        }

        if (element.attributes.size >= MAX_ATTRIBUTES) {
          throw new Malformed(`line ${line}: the tag ${shown(element.name)} has more than ${MAX_ATTRIBUTES} attributes`)
        }

        element.attributes.set(attribute[1], decoded(attribute[3] !== undefined ? attribute[3] : attribute[4], line))
        at += attribute[0].length
      }

      if (element.parent) {
        element.parent.children.push(element)
      } else {
        root = element
      }

      if (!closed) {
        stack.push(element)
      }

      advance(at)
    }
  }

  if (stack.length) {
    throw new Malformed(`line ${line}: the element ${shown(stack[stack.length - 1].name)} is not closed`)
  }

  if (!root) {
    throw new Malformed('holds no element')
  }

  return root
}

// Every element under `element`, in document order.
const descendants = (element) => element.children.flatMap((child) => [child, ...descendants(child)])

// ---- The conversion -------------------------------------------------------------------------------------------------------

const rgbOf = (color) => ({ r: parseInt(color.slice(1, 3), 16), g: parseInt(color.slice(3, 5), 16), b: parseInt(color.slice(5, 7), 16), a: 1 })

const luminance = ({ r, g, b }) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)

// A channel as the game reads it: a whole number, signs and surrounding spaces allowed, from 0 to 255.
const channelOf = (value) => (value !== undefined && /^\s*[+-]?\d{1,9}\s*$/.test(value) && Number(value) >= 0 && Number(value) <= 255 ? Number(value) : null)

// Reads a colour element: `{ rgba }` (channels 0 to 255) or `{ problem }`.
export const colourOf = (element) => {
  const read = Object.fromEntries(CHANNELS.map((channel) => [channel, element.attributes.get(channel)]))
  const missing = CHANNELS.slice(0, 3).filter((channel) => read[channel] === undefined)

  if (missing.length) {
    return { problem: `has no ${missing.join(', ')}` }
  }

  const bad = CHANNELS.filter((channel) => read[channel] !== undefined && channelOf(read[channel]) === null)

  if (bad.length) {
    return { problem: `${bad.map((channel) => `${channel} is ${shown(read[channel])}`).join(', ')}; a channel is a whole number from 0 to 255` }
  }

  return { rgba: { r: channelOf(read.R), g: channelOf(read.G), b: channelOf(read.B), a: read.A === undefined ? 255 : channelOf(read.A) } }
}

const fieldOf = (element) => (element.parent && element.parent.parent ? `${element.parent.name}/${element.name}` : element.name)

const setRole = (roles, path, value) => {
  const [group, key] = path.split('.')

  roles[group] = roles[group] || {}
  roles[group][key] = value
}

// Reads the text of an AuroraConfig.xml (`fileName` is the name it was chosen under, kept as its provenance) and builds the appearance document of its colours. A file that cannot be used changes nothing and gives `{ ok: false, errors, omitted }`, each failure `{ kind, field, message }` with the kinds of utilities/appearance-file.js: `version` (a version this app does not read, returned alone) or `field` (the text is not a well-formed AuroraConfig.xml). A usable one gives `{ ok: true, document, report }`: `document` is an Electrons appearance file of version 1 (its roles are the mapped colours, every other role is the baseline's of its mode), `report` is `{ version, mode, fields, defaults }`, `fields` one entry `{ field, fit, roles, value, note }` per field of the file and `defaults` one `{ field, roles, value }` per mapped colour the file left out or the game would refuse, with the game's default it takes instead. The text is only read.
export const convertAuroraConfig = (text, { fileName = CONFIG_NAME } = {}) => {
  const failed = (kind, field, message) => ({ ok: false, errors: [{ kind, field, message }], omitted: 0 })

  if (typeof text !== 'string') {
    return failed('field', 'file', 'could not be read as text')
  }

  if (text.length > MAX_CONFIG_BYTES) {
    return failed('field', 'file', `is ${text.length} characters long; the limit is ${MAX_CONFIG_BYTES}`)
  }

  let root

  try {
    root = readTree(text)
  } catch (error) {
    if (error instanceof Malformed) {
      return failed('field', 'file', `is not well-formed XML (${error.message})`)
    }

    throw error
  }

  if (root.name !== ROOT) {
    return failed('field', 'file', `has the root element ${shown(root.name)}, not ${ROOT}; it is not an ${CONFIG_NAME}`)
  }

  const versionElement = root.children.find((child) => child.name === 'Version')
  const declared = ['version', 'Version'].map((name) => root.attributes.get(name)).find((value) => value !== undefined) ?? (versionElement ? versionElement.text : undefined)
  const version = declared === undefined ? null : declared.trim()

  if (version !== null && !SUPPORTED_VERSION.test(version)) {
    return failed('version', 'version', `${shown(version)} names a version of the game whose colour fields this app does not read; a file of the game declares no version, or one of the line this app reads`)
  }

  const fields = []
  let omitted = 0
  const note = (field, fit, { roles = [], value = null, why = null } = {}) => {
    const entry = { field, fit, roles: [...roles], value, note: why }

    if (fields.length < MAX_FIELDS) {
      fields.push(entry)
    } else {
      omitted++
    }

    return entry
  }
  const unknownAttributes = (element, known) => [...element.attributes.keys()].filter((name) => !known.includes(name)).forEach((name) => note(`${fieldOf(element)}/@${name}`, 'unknown'))
  const seen = new Set()
  const values = {}
  let font = null

  unknownAttributes(root, ['version', 'Version'])

  // The game reads `//Colours/<Name>` and `//<Parent>/<Child>` wherever they stand, the first in document order. Every other element is reported once, at its top: one under an element already reported is not.
  descendants(root).forEach((element) => {
    const { parent } = element
    const field = fieldOf(element)
    const read = parent.name === 'Colours' ? isColourName(element.name) : CONTAINERS.includes(parent.name) && hasOwn(SETTING_FIELDS, field)

    if (element === versionElement) {
      return
    }

    if (CONTAINERS.includes(element.name)) {
      unknownAttributes(element, [])

      return
    }

    if (!read) {
      if (parent === root || CONTAINERS.includes(parent.name) || (parent.parent && CONTAINERS.includes(parent.parent.name))) {
        note(field, 'unknown')
      }

      return
    }

    if (seen.has(field)) {
      note(field, 'duplicate')

      return
    }

    seen.add(field)

    if (parent.name !== 'Colours') {
      const value = element.text.trim()

      if (field !== FONT_FIELD) {
        note(field, SETTING_FIELDS[field], { value: plainText(value, 40) })
      } else if (value && value.length <= LIMITS.family && FAMILY.test(value)) {
        font = value
        note(field, 'lossy', { roles: ['font.family'], value, why: 'The game draws its maps in this family; the app offers it as the typeface when it is one of its own.' })
      } else {
        note(field, 'invalid', { roles: ['font.family'], why: `${shown(value)} is not a font family name of letters, digits, spaces and hyphens of at most ${LIMITS.family} characters` })
      }

      return
    }

    unknownAttributes(element, CHANNELS)

    const mapped = MAPPED_COLOURS[element.name]
    const { rgba, problem } = colourOf(element)

    if (problem) {
      note(field, 'invalid', { roles: mapped ? mapped.roles : [], why: problem })
    } else if (!mapped) {
      note(field, 'unsupported', { value: hex(rgba) })
    } else {
      values[element.name] = { rgba, entry: note(field, mapped.fit, { roles: mapped.roles, why: mapped.why || null }) }
    }
  })

  // The background first: a colour with an alpha below 255 is drawn over it, and the background itself over black.
  const defaults = []
  const resolved = {}
  const colourValue = (name, under) => {
    const { rgba } = values[name]
    const color = rgba.a === 255 ? hex(rgba) : hex(over({ r: rgba.r, g: rgba.g, b: rgba.b, a: rgba.a / 255 }, under))

    if (rgba.a !== 255) {
      values[name].entry.fit = values[name].entry.fit === 'imported' ? 'lossy' : values[name].entry.fit
      values[name].entry.note = `A is ${rgba.a}: drawn over ${name === 'Background' ? 'black' : 'the background'}, as the app takes opaque colours only.`
    }

    values[name].entry.value = color

    return color
  }
  const take = (name, under) => {
    const mapped = MAPPED_COLOURS[name]
    const color = values[name] ? colourValue(name, under) : mapped.color

    if (!values[name] && mapped.roles.length) {
      defaults.push({ field: `Colours/${name}`, roles: [...mapped.roles], value: mapped.color })
    }

    resolved[name] = color

    return color
  }
  const background = take('Background', { r: 0, g: 0, b: 0, a: 1 })

  Object.keys(MAPPED_COLOURS).filter((name) => name !== 'Background').forEach((name) => take(name, rgbOf(background)))

  const mode = luminance(rgbOf(background)) > luminance(rgbOf(resolved.StandardTextColour)) ? 'light' : 'dark'
  const roles = {}

  Object.entries(MAPPED_COLOURS).forEach(([name, { roles: paths }]) => paths.forEach((path) => setRole(roles, path, resolved[name])))

  const source = plainText(String(fileName), LIMITS.title) || CONFIG_NAME
  const document = {
    format: 'aurora-electrons-appearance',
    version: 1,
    name: 'Aurora palette',
    description: plainText(`The colours of the game's ${CONFIG_NAME}, read from ${source}.`, LIMITS.description),
    mode,
    provenance: { origin: { kind: 'imported', name: CONFIG_NAME }, reference: { title: source, source: version === null ? { name: 'Aurora' } : { name: 'Aurora', revision: plainText(version, LIMITS.source) } } },
    roles,
  }

  if (font !== null) {
    document.font = { family: font }
  }

  return { ok: true, document, report: { version, mode, fields, defaults, omitted } }
}
