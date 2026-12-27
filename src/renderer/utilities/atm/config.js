import { colourOf } from '../aurora-palette'
import { MAX_CONFIG_BYTES, readTree } from '../aurora-xml'

// Aurora Default palette from Aurora Theme Manager (Scott Carter, MIT). Where different, the second value is the game's fallback for a field missing from an existing file.
const general = {
  'Windows and controls': {
    Background: ['#0c0c0c', '#000040'],
    ButtonColour: ['#0c0c0c', '#000040'],
    StandardTextColour: ['#dcdcdc', '#d2d2d2'],
    TextEditColour: ['#5ac85a', '#80d280'],
    TextHighlightColour: ['#00e6e6', '#00ffff'],
    IconColour: ['#dcdcdc', '#d2d2d2'],
    ToolbarButtonColour: ['#171a27'],
  },
  'Status and colonies': {
    PositiveColour: ['#5ac85a', '#80ff80'],
    WarningColour: ['#eb8c00', '#ffa500'],
    CriticalColour: ['#dc0000', '#ff0000'],
    NoResearchColour: ['#eb8c00', '#ffa500'],
    PopulatedColonyColour: ['#64dc64', '#80ff80'],
    MiningColonyColour: ['#3cb371'],
    OtherColonyColour: ['#00dcdc', '#00ffff'],
    PrisonerColour: ['#dc00dc', '#ff00ff'],
  },
  'Non-player races': {
    NeutralColour: ['#90ee90'],
    FriendlyColour: ['#98fb98'],
    AlliedColour: ['#228b22'],
    HostileColour: ['#dc0000', '#ff0000'],
  },
  Civilians: {
    TacMapCivilianColour: ['#64b4b4', '#00ced1'],
    CivilianShippingLineColour: ['#5ac85a', '#80ff80'],
    CMCPurchaseColonyColour: ['#00dcdc', '#00ffff'],
  },
  'Class design': {
    ObsoleteColour: ['#eb8c00', '#ffa500'],
    MatchingComponentColour: ['#eb8c00', '#ff8c00'],
    AlienComponentColour: ['#dc0000', '#ff0000'],
    PrototypeComponentColour: ['#00dcdc', '#00ffff'],
    ComponentTechDataColour: ['#5ac85a', '#80ff80'],
    ComponentResearchColour: ['#00dcdc', '#00ffff'],
    OrdnanceSeriesColour: ['#5ac85a', '#80ff80'],
  },
  'Ship damage report': {
    ArmourColour: ['#f5f5f5'],
    ArmourDamagedColour: ['#dc0000', '#ff0000'],
  },
  'Order of battle': {
    NavalAdminCommandColour: ['#5ac85a', '#80ff80'],
    NavalSubFleetColour: ['#00dcdc', '#00ffff'],
    NavalSquadronColour: ['#00dcdc', '#00ffff'],
    NavalFleetBoxColour: ['#00ffff'],
    NavalSubFleetBoxColour: ['#50a0c8'],
    GroundForcesOrganisationColour: ['#5ac85a', '#80ff80'],
    SupportingFormationColour: ['#87cefa'],
    SupportedFormationColour: ['#eb8c00', '#ffa500'],
    OrgChartInfantryColour: ['#46a046'],
    OrgChartMechanisedColour: ['#3c875f'],
    OrgChartArmourColour: ['#f0dc00'],
    OrgChartReconnaissanceColour: ['#3ca0aa'],
    OrgChartArtilleryColour: ['#d21e1e'],
    OrgChartAirDefenceColour: ['#d25a1e'],
    OrgChartOrbitalColour: ['#5a78c8'],
    OrgChartEngineerColour: ['#787878'],
    OrgChartSpecialistColour: ['#8c64be'],
    OrgChartSupportColour: ['#c8c8c8'],
    OrgChartSupplyColour: ['#965a1e'],
    OrgChartGenericColour: ['#b4b4b4'],
    OrgChartIconColour: ['#000000'],
  },
}

const maps = {
  'Tactical map: bodies': {
    TacMapSystemBodyColour: ['#808080', '#0000ff'],
    TacMapBodyNameColour: ['#509650', '#32cd32'],
    GasGiantColour: ['#b464c8', '#9678b4'],
    CometColour: ['#c8d2eb', '#b4dcff'],
    TacMapOrbitColour: ['#80808080', '#32cd32'],
    ColonyCostLessThanTwoColour: ['#3c5aff', '#1e90ff'],
    ColonyCostLessThanThreeColour: ['#00c8ff', '#00ffff'],
    ColonyCostLessThanFiveColour: ['#aa5519', '#d2691e'],
    TacMapCometOutlineColour: ['#64b4b4', '#00ffff'],
  },
  'Tactical map: navigation': {
    JumpPointColour: ['#eb8c00', '#ffa500'],
    JumpPointAlienColour: ['#dc0000', '#ff0000'],
    TacMapLagrangePointColour: ['#e18200', '#ffa500'],
    TacMapSurveyLocationColour: ['#f5deb3'],
    TacMapAetherGateColour: ['#dc143c'],
    TacMapRiftOutlineColour: ['#4b0082'],
    TacMapRiftCentreColour: ['#000000'],
  },
  'Tactical map: fleets and objects': {
    TacMapDeepSpacePopColour: ['#ffff00'],
    TacMapFleetColour: ['#c8c896', '#ffffc0'],
    TacMapSalvoColour: ['#a4c8e1', '#00ffff'],
    WreckColour: ['#e18200', '#ff8c00'],
    TacMapWaypointColour: ['#ee82ee'],
    TacMapMDPacketColour: ['#dcdcdc', '#d2d2d2'],
    TacMapLifepodColour: ['#ffd700'],
  },
  'Tactical map: range circles': {
    TacMapActiveSensorColour: ['#b0e2ff'],
    TacMapThermalSensorColour: ['#f08080'],
    TacMapEMSensorColour: ['#d8bfd8'],
    TacMapELINTSensorColour: ['#f0f8ff'],
    TacMapFireControlColour: ['#eedc82'],
    TacMapWeaponRangeColour: ['#ffb90f'],
    TacMapAlienSensorColour: ['#ff0000'],
  },
  'Tactical map: circles and lines': {
    TacMapSurveyedColour: ['#b4b4b4', '#ffffff'],
    TacMapMineralsColour: ['#ffff00'],
    TacMapColonyColour: ['#509650', '#32cd32'],
    TacMapDistanceLineColour: ['#008000'],
    TacticalScaleColour: ['#509650', '#32cd32'],
  },
  'Galactic map: system icons': {
    GalMapSystemIconColour: ['#006400', '#008000'],
    GalMapSystemOutlineColour: ['#00c800', '#00ff00'],
    GalMapSystemSelectedColour: ['#00c800', '#00ff00'],
    GalMapSupernovaColour: ['#dcdcdc', '#ffffff'],
    GalMapBlackHoleColour: ['#800080'],
    GalMapCometsColour: ['#c8d2eb', '#fff8dc'],
  },
  'Galactic map: circles': {
    GalMapNavalHQColour: ['#dcdc00', '#ffff00'],
    GalMapSurveyIncompleteColour: ['#c80000', '#ff0000'],
    GalMapMaintenanceLocationColour: ['#00bfff'],
    GalMapRestrictedColour: ['#c800b4', '#ff00ff'],
    GalMapGroundSurveyColour: ['#b0c4de'],
    GalMapMineralSearchColour: ['#8fbc8f'],
    GalMapDormantJPColour: ['#dcdc00', '#ffff00'],
  },
  'Galactic map: lines': {
    GalMapJumpPointConnectionsColour: ['#00b40060', '#00ff00'],
    GalMapStabilisedConnectionsColour: ['#d27800', '#ffa500'],
    GalMapMultiSystemSelectColour: ['#c80000', '#ff0000'],
  },
  '3D galaxy map': { Map3DSystemIconColour: ['#dcdcff'] },
}

const groups = (sections) => Object.entries(sections).map(([title, entries]) => ({ title, keys: Object.keys(entries) }))
export const colorGroups = [groups(general), groups(maps)]
const entries = Object.values({ ...general, ...maps }).flatMap(Object.entries)
const defaults = Object.fromEntries(entries.map(([name, [color]]) => [name, color]))
const fallbacks = Object.fromEntries(entries.map(([name, [color, fallback]]) => [name, fallback || color]))
const labels = {
  ObsoleteColour: 'Obsolete component',
  TacMapCivilianColour: 'Civilian fleet',
  TacMapDeepSpacePopColour: 'Deep space population',
  Map3DSystemIconColour: '3D system icon',
  JumpPointAlienColour: 'Alien jump point',
  ArmourDamagedColour: 'Damaged armour',
  TacMapMDPacketColour: 'Mass driver packet',
  GalMapDormantJPColour: 'Dormant jump point',
  GalMapCometsColour: 'Galactic comets',
  OrgChartIconColour: 'Unit icon',
  OrgChartArmourColour: 'Armour units',
}

export const colorLabel = (name) => labels[name] || name.replace(/^(TacMap|GalMap|OrgChart)|Colour$/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/ [A-Z](?=[a-z])/g, (letter) => letter.toLowerCase())
export const defaultTheme = () => ({ colors: { ...defaults }, font: 'Microsoft Sans Serif', buttons: { ButtonStyle: { style: 'Standard', border: 0 }, ToolbarButtonStyle: { style: 'Flat', border: 2 } }, days: 90 })
export const buttonStyles = ['Flat', 'Popup', 'Standard', 'System']
export const alphaOf = (value) => value.length === 9 ? parseInt(value.slice(7), 16) : 255
export const channelHex = (value) => value.toString(16).padStart(2, '0')
export const validFont = (name) => Boolean(name && name.trim() && name.length <= 128 && !/^standard symbols ps$/i.test(name.trim()) && !/[\p{Cc}\p{Cs}]/u.test(name))
export const equalTheme = (a, b) => a.font === b.font && a.days === b.days && Object.keys(a.buttons).every((key) => a.buttons[key].style === b.buttons[key].style && a.buttons[key].border === b.buttons[key].border) && Object.keys(a.colors).length === Object.keys(b.colors).length && Object.keys(a.colors).every((key) => a.colors[key] === b.colors[key])

// A library entry has no known ancestry. Its differences need explicit choices, not a merge against the last installed theme.
export const compareConfig = (draft, disk, base = null) => {
  const rows = []
  const add = (key, label, path) => {
    const read = (theme) => path.reduce((value, part) => value[part], theme)
    const local = read(draft)
    const remote = read(disk)
    if (local === remote) return
    const original = base ? read(base) : undefined
    // An extension absent from a preset is not a request to delete it from Aurora.
    const choice = local === undefined || (base && local === original) ? 'disk' : base && remote === original ? 'draft' : null
    rows.push({ id: path.join('.'), path, key, label, draft: local, disk: remote, base: original, choice })
  }
  for (const key of new Set([...Object.keys(draft.colors), ...Object.keys(disk.colors)])) add(key, colorLabel(key), ['colors', key])
  for (const [name, label] of [['ButtonStyle', 'Window button'], ['ToolbarButtonStyle', 'Toolbar button']]) {
    add(`${name}.style`, `${label} style`, ['buttons', name, 'style'])
    add(`${name}.border`, `${label} border (px)`, ['buttons', name, 'border'])
  }
  add('font', 'Map font', ['font'])
  add('days', 'Minimum days to save', ['days'])
  return rows
}

export const resolveConfig = (disk, rows) => {
  const theme = { ...disk, colors: { ...disk.colors }, buttons: { ButtonStyle: { ...disk.buttons.ButtonStyle }, ToolbarButtonStyle: { ...disk.buttons.ToolbarButtonStyle } } }
  for (const { path, draft, choice } of rows) {
    if (choice === 'disk') continue
    if (choice !== 'draft' || draft === undefined) throw new Error('Choose a value for each difference.')
    let parent = theme
    for (let i = 0; i < path.length - 1; i++) parent = parent[path[i]]
    parent[path[path.length - 1]] = draft
  }
  return theme
}

const decoder = new TextDecoder('utf-8', { fatal: true })
const encoder = new TextEncoder()
export const configBytes = (text) => {
  const bytes = encoder.encode(text)
  if (bytes.length > MAX_CONFIG_BYTES) {
    throw new Error('The theme exceeds 256 KiB.')
  }
  return bytes
}

export const readNumber = (value, max = 2147483647) => {
  if (!/^\+?\d+$/.test(value) || Number(value) > max) {
    throw new Error(`Enter a whole number between 0 and ${max}.`)
  }
  return Number(value)
}

const unique = (parent, name) => {
  const fields = parent.children.filter((node) => node.name === name)
  if (fields.length > 1) {
    throw new Error(`Duplicate ${name} in ${parent.name}.`)
  }
  return fields[0]
}

const setting = (parent, name, fallback) => {
  const node = parent && unique(parent, name)
  if (!node) {
    return fallback
  }
  if (node.children.length) {
    throw new Error(`Unexpected elements inside ${name}.`)
  }
  return node.text.trim()
}

// Bound depth, attributes and entities before handing a document to the browser. The detached XML document is only a template; it never enters the live page.
export const parseConfig = (bytes) => {
  if (bytes.length > MAX_CONFIG_BYTES) {
    throw new Error('The theme exceeds 256 KiB.')
  }
  const text = decoder.decode(bytes)
  const root = readTree(text)
  if (root.name !== 'AuroraConfig') {
    throw new Error('Choose an AuroraConfig XML file.')
  }
  const versions = [root.attributes.get('version'), root.attributes.get('Version'), setting(root, 'Version', undefined)].filter((value) => value !== undefined)
  if (versions.length > 1) throw new Error('Duplicate configuration version.')
  if (versions.length && !/^3(\.\d+){0,3}$/.test(versions[0].trim())) {
    throw new Error('Unrecognised configuration version.')
  }
  const document = new DOMParser().parseFromString(text, 'application/xml')
  if (document.querySelector('parsererror') || document.documentElement.namespaceURI) {
    throw new Error('Invalid AuroraConfig XML.')
  }
  for (const section of document.querySelectorAll('Colours, MapDisplay, EventLog, ButtonStyle, ToolbarButtonStyle')) {
    if (section.parentElement !== document.documentElement || section.namespaceURI) {
      throw new Error(`Unexpected location for ${section.tagName}.`)
    }
  }
  const theme = defaultTheme()
  const colors = unique(root, 'Colours')
  const seen = new Set()
  if (colors) {
    for (const field of colors.children) {
      const { name, attributes } = field
      if (!Object.hasOwn(defaults, name) && (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || !['R', 'G', 'B'].every((key) => attributes.has(key)) || name in Object.prototype)) {
        continue
      }
      if (seen.has(name)) {
        throw new Error(`Duplicate colour: ${name}.`)
      }
      seen.add(name)
      const { rgba, problem } = colourOf(field)
      if (problem) {
        throw new Error(`${name} ${problem}.`)
      }
      const { r, g, b, a } = rgba
      theme.colors[name] = `#${channelHex(r)}${channelHex(g)}${channelHex(b)}${name !== 'Background' && a !== 255 ? channelHex(a) : ''}`
    }
  }
  const blank = !root.children.length || (root.children.length === 1 && colors?.children.length === 0)
  if (!blank) {
    for (const name in fallbacks) {
      if (!seen.has(name)) {
        theme.colors[name] = fallbacks[name]
      }
    }
  }
  for (const [name, button] of Object.entries(theme.buttons)) {
    const node = unique(root, name)
    const style = setting(node, 'FlatStyle', button.style)
    button.style = /^[0-3]$/.test(style) ? buttonStyles[Number(style)] : buttonStyles.find((item) => item.toLowerCase() === style.toLowerCase())
    if (typeof button.style !== 'string') {
      throw new TypeError(`Unknown style in ${name}.`)
    }
    button.border = readNumber(setting(node, 'BorderSize', button.border))
  }
  theme.font = setting(unique(root, 'MapDisplay'), 'FontFamily', theme.font)
  if (!validFont(theme.font)) {
    throw new Error('Unsupported map font. Choose another installed family.')
  }
  theme.days = readNumber(setting(unique(root, 'EventLog'), 'MinimumSaveDays', theme.days))
  return { theme, document, blank, crlf: text.includes('\r\n') }
}

const child = (parent, name, depth, fields) => {
  const found = fields ? fields.get(name) : Array.from(parent.children).find((element) => element.tagName === name)
  if (found) {
    return found
  }
  const node = parent.ownerDocument.createElement(name)
  const indent = '\n' + '  '.repeat(depth)
  if (parent.lastChild?.nodeType === 3 && !parent.lastChild.textContent.trim()) {
    parent.lastChild.before(indent, node)
  } else {
    parent.append(indent, node, indent.slice(0, -2))
  }
  return node
}

// Keep comments, extension fields, explicit A=255 and the file's line endings. A preset can only change the values, never replace unrelated XML in the active file.
export const serializeConfig = (theme, template) => {
  const document = template ? template.document.cloneNode(true) : new DOMParser().parseFromString('<AuroraConfig/>', 'application/xml')
  const root = document.documentElement
  const colors = child(root, 'Colours', 1)
  const fields = new Map(Array.from(colors.children, (node) => [node.tagName, node]))
  for (const [name, value] of Object.entries(theme.colors)) {
    const node = child(colors, name, 2, fields)
    node.setAttribute('R', parseInt(value.slice(1, 3), 16))
    node.setAttribute('G', parseInt(value.slice(3, 5), 16))
    node.setAttribute('B', parseInt(value.slice(5, 7), 16))
    if (name === 'Background') {
      node.removeAttribute('A')
    } else if (node.hasAttribute('A') || alphaOf(value) !== 255) {
      node.setAttribute('A', alphaOf(value))
    }
  }
  const set = (parent, name, value) => {
    const node = child(parent, name, 2)
    if (node.textContent.trim() !== String(value)) {
      // Replace only the setting text. Comments inside a changed setting belong to the disk template too.
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === 3 || child.nodeType === 4) child.remove()
      }
      node.append(String(value))
    }
  }
  for (const [name, button] of Object.entries(theme.buttons)) {
    const node = child(root, name, 1)
    set(node, 'FlatStyle', button.style)
    set(node, 'BorderSize', button.border)
  }
  set(child(root, 'MapDisplay', 1), 'FontFamily', theme.font)
  set(child(root, 'EventLog', 1), 'MinimumSaveDays', theme.days)
  const body = new XMLSerializer().serializeToString(document)
  const text = `<?xml version="1.0" encoding="utf-8"?>\n${body}\n`
  return template && !template.crlf ? text : text.replace(/\n/g, '\r\n')
}
