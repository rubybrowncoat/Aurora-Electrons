import { MAPPED_COLOURS, SETTING_FIELDS, UNSUPPORTED_COLOURS } from './aurora-palette'

const sample = {
  author: 'Steve Walmsley',
  license: 'No redistribution licence assumed',
  copied: 'Only colour values are used. No screenshot, configuration file, artwork or game code is included.',
}

const vb6 = (light, bunk) => ({
  ...light,
  id: 'aurora-vb6',
  name: 'Aurora VB6 Classic',
  version: 1,
  reference: {
    experimental: true,
    title: 'Game Details in Aurora VB6',
    summary: 'Black text on grey forms, with white fields. These are the Windows colours in the capture, not a fixed palette for every desktop.',
    source: {
      ...sample,
      author: 'Ugrok archive, linked by Terran Imperium',
      name: 'Game Details screenshot',
      repository: 'https://forums.sufficientvelocity.com/threads/aurora-the-dwarf-fortress-of-4x-games.44387/#post-9884929',
      revision: '3be93b41513e0de2315693f1da57ce9da4e4a881929c64682a927803b6834427',
      revisionDate: '2010-12-20',
      inspected: 'The date comes from the image filename. The forum post dates from 2017.',
      note: 'The title bar and window controls belong to Windows.',
    },
    roles: [
      { role: 'Form', value: '#F0F0F0', maps: 'Page, rail and footer' },
      { role: 'Fields', value: '#FFFFFF', maps: 'Tables and cards' },
      { role: 'Labels', value: '#000000', maps: 'Body and field text' },
      { role: 'Selection', value: '#3399FF', maps: 'Darkened for links, focus and selected text' },
    ],
    modifications: ['The focus blue is dark enough to read on white and grey. Chart series and planner colours come from Browncoat’s Bunk. The system view keeps its dark sky.'],
  },
  surfaces: { ...light.surfaces, background: '#f0f0f0', chrome: '#f0f0f0', border: '#808080' },
  inks: { ...light.inks, body: '#000000', text: '#000000', muted: '#575757', textMuted: '#575757', onSnackbar: '#ffffff' },
  severity: { ...bunk.severity, info: '#006862' },
  status: { inactive: '#606060' },
  plan: bunk.plan,
  charts: { ...light.charts, categorical: bunk.charts.categorical },
  sections: { ...light.sections, accents: bunk.sections.accents },
})

const csharp = (classic) => ({
  ...classic,
  id: 'aurora-csharp',
  name: 'Aurora C# Classic',
  version: 1,
  reference: {
    experimental: true,
    title: 'Galactic map before the graphics overhaul',
    summary: 'The navy sky and pale yellow names match Aurora Classic. The survey marks here also use the green and red of the captured map.',
    source: {
      ...sample,
      name: 'Display Improvement for Tactical and Galactic Maps',
      repository: 'https://aurora4x.com/t/49/33',
      revision: 'dc146d36f9ef10b859f20b17b2af23f2806cc6da',
      revisionDate: '2026-04-10',
      inspected: 'The developer’s map screenshot shows the old colours during work on smoother map lines.',
      note: 'It does not establish a release palette.',
    },
    roles: [
      { role: 'Map background', value: '#000040', maps: 'Page and system view sky' },
      { role: 'Names', value: '#FFFFC0', maps: 'Body text, system labels and chart tooltip text' },
      { role: 'System discs', value: '#008000', maps: 'Completed surveys' },
      { role: 'Red rings', value: '#FF0000', maps: 'Surveys remaining' },
      { role: 'Orange connections', value: '#FFA500', maps: 'Explored jump points in the system view' },
    ],
    modifications: ['The disc and ring colours mark survey progress here, not every state shown on the original map. Controls, selection and alerts keep the Aurora Classic colours.'],
  },
  survey: { done: '#008000', left: '#ff0000' },
})

const preview = (solaris) => ({
  ...solaris,
  id: 'aurora-3-preview',
  name: 'Aurora 3.0 Preview',
  version: 1,
  reference: {
    experimental: true,
    title: 'Tactical map in progress',
    summary: 'The page, control fill, icon ink and planet grey match the sampled Solaris reference (CIEDE2000: 0.0 for each). The Solaris inspired preset uses a darker grey for rail icons and secondary text. The screenshots show lighter form text, green body names and tan fleet names.',
    source: {
      ...sample,
      name: 'Graphics Overhaul screenshot',
      repository: 'https://aurora4x.com/t/49/45',
      revision: '20db5cc30c35ad4410e940abd12b82ab5ea1f93ebb218752b31f2b71a5fed7fc',
      revisionDate: '2026-05-10',
      inspected: 'The developer described the screenshot as a work in progress, darker than the game. The body names come from the next day’s colony cost screenshots.',
      note: 'This preview preserves that experiment, not the released palette.',
    },
    roles: [
      { role: 'Page', value: '#0C0C0C', maps: 'Page and system view sky' },
      { role: 'Control fill', value: '#171A27', maps: 'Cards, rail and footer' },
      { role: 'Icon ink', value: '#D2D2D2', maps: 'Rail icons and secondary text' },
      { role: 'Planet', value: '#808080', maps: 'Body markers and orbits' },
      { role: 'Form text', value: '#DCDCDC', maps: 'Body and field text' },
      { role: 'Fleet names', value: '#C8C896', maps: 'Chart tooltip text' },
      { role: 'Body names', value: '#509650', maps: 'System view labels' },
    ],
    modifications: ['The system view uses one colour for all names. Chart tooltips use the fleet colour instead. Selection, alerts and chart series keep their Solaris inspired colours.'],
  },
  inks: { ...solaris.inks, body: '#dcdcdc', text: '#dcdcdc', muted: '#d2d2d2', textMuted: '#d2d2d2', onTooltip: '#c8c896' },
  space: { ...solaris.space, label: '#509650' },
})

// Values from one installed file, not the defaults the game uses when that file is missing. Keep its original orbit alpha alongside the opaque adaptation.
const NATIVE = {
  Background: '#0c0c0c',
  StandardTextColour: '#dcdcdc',
  IconColour: '#dcdcdc',
  ToolbarButtonColour: '#171a27',
  HostileColour: '#dc0000',
  NeutralColour: '#90ee90',
  FriendlyColour: '#98fb98',
  AlliedColour: '#228b22',
  GalMapGroundSurveyColour: '#b0c4de',
  WarningColour: '#eb8c00',
  CriticalColour: '#dc0000',
  PositiveColour: '#5ac85a',
  JumpPointColour: '#eb8c00',
  TacMapOrbitColour: '#80808080',
  TacMapBodyNameColour: '#509650',
  TacMapSurveyedColour: '#b4b4b4',
  GalMapSurveyIncompleteColour: '#c80000',
  TacMapCivilianColour: '#64b4b4',
  ColonyCostLessThanTwoColour: '#3c5aff',
  ColonyCostLessThanThreeColour: '#00c8ff',
  ColonyCostLessThanFiveColour: '#aa5519',
  MiningColonyColour: '#3cb371',
  CMCPurchaseColonyColour: '#00dcdc',
  TextHighlightColour: '#00e6e6',
  TacMapSystemBodyColour: '#808080',
}

const READABLE = { CriticalColour: '#ff6b6b', TacMapOrbitColour: '#808080', ColonyCostLessThanTwoColour: '#809aff', ColonyCostLessThanFiveColour: '#e48b49' }

const released = (solaris) => {
  const preset = {
    ...solaris,
    id: 'aurora-331',
    name: 'Aurora 3.3.1',
    version: 1,
    reference: {
      experimental: false,
      title: 'AuroraConfig.xml installation sample',
      summary: 'The page and body labels match the earlier preview. The installed file uses lighter icons, orange jump points and its own contact and survey colours.',
      source: {
        ...sample,
        name: 'Aurora 3.3.1 installation',
        repository: 'https://aurora4x.com/t/full-installation/9',
        revision: 'ab16268c4e2bfdc57fe949ec8889fbe4dedb78621bf3992919b7d8cfdbc79f66',
        revisionDate: '2026-11-03',
        inspected: 'The date is the modification date of AuroraConfig.xml, not the release date. The file itself declares no version.',
        note: 'A different installation can have different colours.',
      },
      roles: [
        { role: 'Background', value: NATIVE.Background, maps: 'Page and system view sky' },
        { role: 'Toolbar', value: NATIVE.ToolbarButtonColour, maps: 'Rail and footer' },
        { role: 'Text and icons', value: NATIVE.StandardTextColour, maps: 'Body text, controls and secondary text' },
        { role: 'Body names', value: NATIVE.TacMapBodyNameColour, maps: 'System view labels' },
        { role: 'Jump points', value: NATIVE.JumpPointColour, maps: 'Explored jumps in the system view and unexplored jumps on the Galaxy Map' },
      ],
      modifications: ['Orbit lines use opaque grey. Critical alerts and two colony cost bands use lighter colours for contrast. Selection, chart series and other roles without a match keep their Solaris inspired colours.'],
      fields: [],
      unsupported: [...UNSUPPORTED_COLOURS, ...Object.keys(SETTING_FIELDS)].sort(),
    },
  }

  for (const [field, value] of Object.entries(NATIVE)) {
    const { roles, fit, why } = MAPPED_COLOURS[field]
    const color = READABLE[field] || value

    for (const path of roles) {
      const [group, key] = path.split('.')

      if (preset[group] === solaris[group]) {
        preset[group] = { ...solaris[group] }
      }

      preset[group][key] = color
    }

    preset.reference.fields.push({ field, value, roles, fit, why, color })
  }

  return preset
}

// Keep the sample date and status in the portable name too: an exported preview must still be identifiable when it is opened as a custom appearance.
export const nativePresets = (light, bunk, classic, solaris) => {
  const presets = [vb6(light, bunk), csharp(classic), preview(solaris), released(solaris)]

  for (const preset of presets) {
    const { reference } = preset
    const caption = `${reference.experimental ? 'Experimental' : 'Installation sample'} · ${reference.source.revisionDate}`

    reference.sample = { name: preset.name, caption }
    preset.name = `${preset.name} · ${caption}`
  }

  return presets
}
