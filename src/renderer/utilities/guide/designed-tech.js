import { admitTopics, freezeContent } from './registration'

export const DESIGNED_TECH_TOPICS = admitTopics('designed-tech', [
  {
    id: 'designed-tech.toolbar',
    title: 'Category, search, and filters',
    subtitle: 'Pick a component category, filter by status or usage, and toggle per-hull-space columns.',
    cards: [
      {
        title: 'Category, search, and column toggles',
        body: 'Choose a Category, narrow by name or type in Search, or open Filters to hide obsolete, commercial, or civilian designs, keep only Unused designs, or add Per hull space figures.',
        detail: 'Unused means mounted on no class of the race (missiles and species are never mounted on classes). One hull space equals 50 tons; for missiles and missile engines, normalized figures are per MSP instead of hull space.',
        anchor: 'designed-tech.toolbar.controls',
      },
    ],
    terms: ['component-design', 'hull-space', 'build-points'],
  },
  {
    id: 'designed-tech.table',
    title: 'Component designs',
    subtitle: 'Inspect known researched and starting designs, class usage, and active ship counts.',
    cards: [
      {
        title: 'Comparison picks',
        body: 'Check up to three designs in the table to open the side-by-side comparison below, or click Clear to drop saved picks for this category and race.',
        anchor: 'designed-tech.table.selection',
      },
      {
        title: 'Design specs and class expansion',
        body: 'Sort designs, inspect column help markers for definitions, hover cells for breakdowns, or expand a design to see every mounting class (obsolete classes included) and ships in service.',
        detail: 'Commercial covers non-military systems plus jump drives built as commercial drives; Civilian covers shipping-line designs; Baseline marks base game components. Obsolete flags only hide designs from game design pickers while existing classes keep them.',
        anchor: 'designed-tech.table.rows',
      },
    ],
    terms: ['component-design', 'hull-space', 'build-points', 'estimated-output'],
  },
  {
    id: 'designed-tech.compare',
    title: 'Compare designs',
    subtitle: 'Weigh differences across selected designs with best/worst and highest/lowest indicators.',
    cards: [
      {
        title: 'Legend and picks',
        body: 'Tinted rows mark attributes that differ across the picked designs; green Best and red Worst arrows highlight winners when all picked designs share one component type and the attribute has a better side.',
        detail: 'Uncoloured arrows mark highest and lowest values when an attribute has no better side (such as sensor resolution) or when comparing mixed component types. Click Clear or individual close icons to adjust picks.',
        anchor: 'designed-tech.compare.legend',
      },
      {
        title: 'Attribute rows and normalized rates',
        body: 'Check per-hull-space and per-build-point rows alongside raw totals to compare efficiency across designs of different sizes, and inspect row help markers for attribute notes.',
        anchor: 'designed-tech.compare.table',
      },
    ],
    terms: ['component-design', 'hull-space', 'build-points'],
  },
  {
    id: 'designed-tech.hit-chance',
    title: 'Missile hit chance',
    subtitle: 'Test saved and proposed missiles against target speed, missile jammer strength, and tactical modifier.',
    cards: [
      {
        title: 'Target scenario and proposed missile',
        body: 'Enter Target speed, Target missile jammer, and launching ship Tactical modifier, plus optional Proposed missile fields (joining the table once Speed is entered).',
        detail: 'Tactical modifier defaults to 1 because launching ship crew, morale, and commander bonuses are not read from the save.',
        anchor: 'designed-tech.hit-chance.inputs',
      },
      {
        title: 'Hit chance table',
        body: 'Raw chance equals missile speed divided by target speed times 10, tactical modifier (at least 1 terminal guidance), and jammer effect; Capped chance limits it to 100%, and a stationary target hits at 100% before jammer.',
        detail: 'A target missile jammer applies only when stronger than the missile\'s ECCM, multiplying hit chance by 0.75 raised to the whole jammer strength. Roll rounds capped chance down to a whole percent on a 1 to 100 roll; Expected hits multiply warheads by hit chance without point-defence or fuel limits.',
        anchor: 'designed-tech.hit-chance.table',
      },
      {
        title: 'Speed and jammer curves',
        body: 'Select any missile row (or pick one in Missile to chart) to inspect how hit chance and expected hits vary across target speeds and jammer levels.',
        anchor: 'designed-tech.hit-chance.focus',
      },
    ],
    terms: ['speed', 'sensor-jammer', 'electronic-hardening', 'estimated-output'],
  },
])

export const DESIGNED_TECH_ANCHORS = freezeContent({
  'designed-tech.toolbar.controls': { component: 'pages/designed-tech.vue', reason: 'Shown at the top of Designed Tech once design inputs finish loading.' },
  'designed-tech.table.selection': { component: 'pages/designed-tech.vue', reason: 'Shown once at least one design checkbox is ticked in the current category.' },
  'designed-tech.table.rows': { component: 'pages/designed-tech.vue', reason: 'Shown in the designs panel once design inputs finish loading.' },
  'designed-tech.compare.legend': { component: 'pages/designed-tech.vue', reason: 'Shown when two or more designs are selected for comparison.' },
  'designed-tech.compare.table': { component: 'pages/designed-tech.vue', reason: 'Shown when two or more designs are selected for comparison.' },
  'designed-tech.hit-chance.inputs': { component: 'components/missiles/MissileHitScenarios.vue', reason: 'Shown when the selected category is Missiles.' },
  'designed-tech.hit-chance.table': { component: 'components/missiles/MissileHitScenarios.vue', reason: 'Shown when the selected category is Missiles.' },
  'designed-tech.hit-chance.focus': { component: 'components/missiles/MissileHitScenarios.vue', reason: 'Shown when the selected category is Missiles and at least one saved or proposed missile is listed.' },
})
