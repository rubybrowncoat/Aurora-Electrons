// The third-party material the app credits, one entry per source: what it covers, who made it, where it comes from, its terms, what was changed and the notices those terms ask for, and how it is used (`reuse`: `Bundled files` are shipped as they are, `Visual inspiration` is not copied at all, only learned from). The About page lists them and shows each notice. The notice texts are imported here, so they are bundled into the renderer and every packaged build carries them. Code libraries keep their licenses in their own packages; About lists them under Built with. An asset whose reuse terms aren't established is not shipped and has no entry. An entry may also carry `compatibility`, what the source offers beside its look and the app leaves out (`title`, `status`, `text`), which About shows apart from the colours.

import mdiLicense from '@mdi/font/LICENSE?raw'
import { version as mdiVersion } from '@mdi/font/package.json'
import apacheLicense from 'roboto-fontface/LICENSE?raw'
import { version as robotoVersion } from 'roboto-fontface/package.json'
import { PRESETS, resolveAppearance } from './appearance'
import solarisLicense from './notices/solaris-theme-license.txt?raw'
import t2dLicense from './notices/t2d-theme-license.txt?raw'
import themeManagerLicense from './notices/aurora-theme-manager-license.txt?raw'
import iconAuthors from './notices/game-icons-license.txt?raw'
import courierLicense from './atm/ribbons-CourierPrime-OFL.txt?raw'
import tiffLicense from './notices/utif-license.txt?raw'
import zipLicense from './notices/fflate-license.txt?raw'

const APACHE = { title: 'Apache License 2.0', text: apacheLicense }

// The community themes the colour presets take their reference colours from (the Aurora Classic and Solaris inspired presets from the first, the DeepBlue inspired preset from the second, the T2D inspired preset from the third, the Cristo inspired preset from the fourth); the provenance is each preset's own metadata, so an entry and its preset cannot differ.
const { source: SOLARIS } = resolveAppearance('solaris').reference
const { source: DEEPBLUE } = resolveAppearance('deepblue').reference
const { source: T2D } = resolveAppearance('t2d').reference
const { source: CRISTO, compatibility: CRISTO_COMPATIBILITY } = resolveAppearance('cristo').reference
const BUNDLED = { kind: 'Bundled files', detail: 'The files ship inside the app.' }

export const CREDITS = [
  {
    id: 'aurora-theme-manager',
    name: 'Aurora Theme Manager',
    kind: 'Game appearance',
    covers: 'The theme editor, map previews, event colours, artwork tools and medal generator adapt Aurora Theme Manager for Electrons.',
    reuse: BUNDLED,
    author: 'Scott Carter',
    source: { label: 'Aurora Theme Manager 3c20362', href: 'https://github.com/TheAdminFitzgerald/Aurora-Theme-Manager/tree/3c2036259aab8047b0c503204fc5ce65fc3855b0' },
    license: { label: 'MIT', href: 'https://github.com/TheAdminFitzgerald/Aurora-Theme-Manager/blob/3c2036259aab8047b0c503204fc5ce65fc3855b0/LICENSE' },
    modifications: 'The controls and previews use Electrons’ own interface. The ribbon patterns include MIL-DTL-11589 data from ross-code/us-military-insignia (CC0).',
    notices: [
      { title: 'Aurora Theme Manager', text: themeManagerLicense },
      { title: 'Courier Prime Bold, SIL Open Font License 1.1', text: courierLicense },
      { title: 'UTIF.js, MIT', text: tiffLicense },
      { title: 'fflate, MIT', text: zipLicense },
    ],
  },
  {
    id: 'game-icons',
    name: 'Game-icons.net',
    kind: 'Toolbar icons',
    covers: 'Provides replacement icons for the Aurora toolbar. The catalogue names the artist for each icon.',
    reuse: BUNDLED,
    author: 'Game-icons.net and contributing artists',
    source: { label: 'Game-icons.net 82d9488', href: 'https://github.com/game-icons/icons/tree/82d948812bfe3f269ef8f731dcdb07b08160edc4' },
    license: { label: 'CC BY 3.0, with CC0 exceptions listed in the credits', href: 'https://creativecommons.org/licenses/by/3.0/' },
    modifications: 'The backgrounds are transparent.',
    notices: [{ title: 'Artists and licences', text: iconAuthors }],
  },
  {
    id: 'roboto',
    name: 'Roboto',
    kind: 'Font',
    covers: 'Provides the bundled Roboto and Roboto Condensed interface fonts.',
    reuse: BUNDLED,
    author: 'Christian Robertson for Google; packaged by Christian Hoffmeister',
    source: { label: `roboto-fontface ${robotoVersion}`, href: 'https://github.com/choffmeister/roboto-fontface-bower' },
    license: { label: 'Apache License 2.0', href: 'https://www.apache.org/licenses/LICENSE-2.0' },
    modifications: 'None. The files ship as published; the build only renames them with a content hash.',
    notices: [APACHE],
  },
  {
    id: 'mdi',
    name: 'Material Design Icons',
    kind: 'Icons',
    covers: 'Provides the interface icons and their stylesheet.',
    reuse: BUNDLED,
    author: 'Pictogrammers (Austin Andrews and contributors)',
    source: { label: `@mdi/font ${mdiVersion}`, href: 'https://github.com/Templarian/MaterialDesign-Webfont' },
    license: { label: 'Pictogrammers Free License: icons and fonts under the Apache License 2.0, the stylesheet under MIT', href: 'https://pictogrammers.com/docs/general/license/' },
    modifications: 'None. The files ship as published; the build only renames them with a content hash.',
    notices: [{ title: 'Pictogrammers Free License', text: mdiLicense }, APACHE],
  },
  {
    id: 'horsehead',
    name: 'Horsehead and Flame Nebula in Orion',
    kind: 'Photograph',
    covers: 'Optional background for the Galaxy Map and its PNG export.',
    reuse: BUNDLED,
    author: 'Taavi Niittee',
    source: { label: 'Wikimedia Commons, 2 February 2022', href: 'https://commons.wikimedia.org/wiki/File:Horsehead_flame_nebula_logoga.jpg' },
    license: { label: 'CC0 1.0 Universal', href: 'https://creativecommons.org/publicdomain/zero/1.0/' },
    modifications: 'Cropped to a wide field and resized to 1920 × 1080 pixels.',
    notices: [{ title: 'CC0 1.0 Universal', text: 'Taavi Niittee dedicated this photograph to the public domain under CC0 1.0 Universal. It may be copied, modified and distributed without permission.' }],
  },
  {
    id: 'solaris-theme',
    name: SOLARIS.name,
    kind: 'Colour reference',
    covers: 'Provides colour references for the Aurora Classic and Solaris inspired presets.',
    reuse: { kind: 'Visual inspiration', detail: SOLARIS.copied },
    author: SOLARIS.author,
    source: { label: `SolarisTheme ${SOLARIS.revision.slice(0, 7)}, ${SOLARIS.revisionDate}`, href: `${SOLARIS.repository}/tree/${SOLARIS.revision}` },
    license: { label: SOLARIS.license, href: `${SOLARIS.repository}/blob/${SOLARIS.revision}/LICENSE` },
    modifications: 'The two presets adapt the reference colours with surfaces, text, selection and state colours of their own; Settings lists each preset\'s changes.',
    notices: [{ title: 'MIT License (Solaris theme)', text: solarisLicense }],
  },
  {
    id: 'deepblue-theme',
    name: DEEPBLUE.name,
    kind: 'Colour reference',
    covers: 'Provides the colour reference for the DeepBlue inspired preset.',
    reuse: { kind: 'Visual inspiration', detail: DEEPBLUE.copied },
    author: DEEPBLUE.author,
    source: { label: `DeepBlue theme archive ${DEEPBLUE.revision.slice(0, 7)}, ${DEEPBLUE.revisionDate}`, href: 'https://web.archive.org/web/20240106201103/http://aurora2.pentarch.org/index.php?topic=12593.0' },
    license: { label: DEEPBLUE.license, href: 'https://github.com/CountCristo/Cristotheme/blob/4b30899b984c1dd1bb75d2bd7c17a994a1227bdb/Unaltered%20base%20files/Deepblue/Resource/LICENSE' },
    modifications: 'The preset adapts the reference colours with surfaces, text, selection and state colours of its own, a lighter green in place of the planet green and lighter chart colours; Settings lists its changes. No license covers the colours that DeepBlue added to the Solaris theme, and none is claimed: the notice is the one the archive keeps.',
    notices: [{ title: 'MIT License (Solaris theme, kept in the DeepBlue theme)', text: solarisLicense }],
  },
  {
    id: 't2d-theme',
    name: T2D.name,
    kind: 'Colour reference',
    covers: 'Provides the black, white and grey colour reference for the T2D inspired preset.',
    reuse: { kind: 'Visual inspiration', detail: T2D.copied },
    author: T2D.author,
    source: { label: `T2DTheme ${T2D.revision.slice(0, 7)}, ${T2D.revisionDate}`, href: `${T2D.repository}/tree/${T2D.revision}` },
    license: { label: T2D.license, href: `${T2D.repository}/blob/${T2D.revision}/LICENSE` },
    modifications: 'The preset adapts the reference colours with outlines, states, chart greys and a link underline of its own; Settings lists its changes.',
    notices: [{ title: 'MIT License (T2D theme)', text: t2dLicense }],
  },
  {
    id: 'cristo-theme',
    name: CRISTO.name,
    kind: 'Colour reference',
    covers: 'Provides the colour reference for the Cristo inspired preset.',
    reuse: { kind: 'Visual inspiration', detail: CRISTO.copied },
    compatibility: CRISTO_COMPATIBILITY,
    author: CRISTO.author,
    source: { label: `Cristotheme ${CRISTO.revision.slice(0, 7)}, ${CRISTO.revisionDate}`, href: `${CRISTO.repository}/tree/${CRISTO.revision}` },
    license: { label: CRISTO.license, href: `${CRISTO.repository}/blob/${CRISTO.revision}/CristoTheme/LICENSE` },
    modifications: 'The preset adapts the reference colours with surfaces, text, selection and state colours of its own, a lighter green in place of the planet green and an orbit colour of its own; Settings lists its changes. No license covers the colours that Cristotheme and DeepBlue added to the Solaris theme, and none is claimed: the notice is the one the repository keeps.',
    notices: [{ title: 'MIT License (Solaris theme, kept in Cristotheme)', text: solarisLicense }],
  },
  ...Object.values(PRESETS).filter(({ reference }) => reference?.sample).map(({ id, reference }) => {
    const { source } = reference

    return {
      id: `${id}-theme`,
      name: source.name,
      kind: 'Colour reference',
      covers: `${reference.sample.name} colour preset`,
      reuse: { kind: 'Visual inspiration', detail: source.copied },
      author: source.author,
      source: { label: `${source.revision.slice(0, 7)}, ${source.revisionDate}`, href: source.repository },
      license: { label: source.license },
      modifications: reference.modifications.join(' '),
      notices: [],
    }
  }),
]
