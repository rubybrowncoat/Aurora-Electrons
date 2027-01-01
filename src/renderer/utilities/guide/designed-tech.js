import { admitTopics, freezeContent } from './registration'

export const DESIGNED_TECH_TOPICS = admitTopics('designed-tech', [
  {
    id: 'designed-tech.toolbar',
    title: 'Category, search, and filters',
    subtitle: 'Pick a component category, filter by status or usage, and toggle per-hull-space columns.',
    cards: [
      {
        title: 'Category, search, and column toggles',
        body: 'Choose a [[ui:Category]], use [[ui:Search]] to narrow by name or type, or open [[ui:Filters]] to hide obsolete, commercial, or civilian designs, show [[ui:Unused only]], or add [[ui:Per hull space figures]].',
        detail: 'Unused means mounted on no class of the race (missiles and species are never mounted on classes). One hull space equals 50 tons; for missiles and missile engines, the figures are per MSP instead.',
        anchor: 'designed-tech.toolbar.controls',
      },
    ],
    terms: ['component-design', 'hull-space', 'build-points'],
  },
  {
    id: 'designed-tech.table',
    title: 'Component designs',
    subtitle: 'Inspect the designs the race knows, the classes that mount them and the ships in service.',
    cards: [
      {
        title: 'Comparison picks',
        body: 'Check two or three designs in the table to open the side-by-side comparison; picks are remembered per category and race.',
        anchor: 'designed-tech.table.selection',
      },
      {
        title: 'Design specs and class expansion',
        body: 'Sort designs, check column help markers for definitions, inspect cells for breakdowns, or expand a design to see every class that mounts it (obsolete classes included) and [[ui:Ships in service]].',
        detail: '[[ui:Commercial]] covers non-military systems plus jump drives built as commercial drives; [[ui:Civilian]] covers shipping-line designs; [[ui:Baseline]] marks base game components. An obsolete design is hidden from the game\'s design lists, and classes that already mount it keep it.',
        anchor: 'designed-tech.table.rows',
      },
    ],
    terms: ['component-design', 'hull-space', 'build-points', 'estimated-output'],
  },
  {
    id: 'designed-tech.compare',
    title: 'Compare designs',
    subtitle: 'See how the picked designs differ, with the best and worst or the highest and lowest value of each row marked.',
    cards: [
      {
        title: 'Legend and picks',
        body: 'Tinted rows mark attributes that differ across the picked designs; a green [[ui:Best]] arrow and a red [[ui:Worst]] arrow are shown when all picked designs share one component type and the attribute has a better side.',
        detail: 'Uncoloured arrows mark highest and lowest values when an attribute has no better side (such as sensor resolution) or when comparing mixed component types.',
        anchor: 'designed-tech.compare.legend',
      },
      {
        title: 'Attribute rows and normalised rates',
        body: 'Check per-hull-space and per-build-point rows alongside raw totals to compare efficiency across designs of different sizes, and open a row\'s help marker for a note on its attribute.',
        anchor: 'designed-tech.compare.table',
      },
    ],
    terms: ['component-design', 'hull-space', 'build-points'],
  },
  {
    id: 'designed-tech.class',
    title: 'Class',
    subtitle: 'Pick a class of the race and read its components with the marks the class design gives them.',
    cards: [
      {
        title: 'Class picker',
        body: 'Pick a class in [[ui:Class]], or press the arrow beside a class in an expanded design in [[ui:Component designs]] to open it here; obsolete classes are listed too.',
        anchor: 'designed-tech.class.picker',
      },
      {
        title: 'Components and their marks',
        body: 'Components are grouped as the class design groups them, each as its count and name, with a prototype\'s name followed by (P), (FP) or (RP). A mark names what the class design marks by colour: a design the race has not researched, a prototype by kind, a design the race has marked obsolete, and Crew Quarters above the racial crew design.',
        detail: 'Crew Quarters are marked when the design is no prototype, not obsolete and researched by the race, and the class keeps a crew design factor above the factor of the race\'s most advanced Crew Quarter Design technology, the one of highest research cost among those it holds. Such a class was designed before that technology and carries larger crew quarters than a class designed now. A flag the save does not hold reads as not stored, never as clear.',
        anchor: 'designed-tech.class.components',
      },
      {
        title: 'Class summary text',
        body: 'A class design summary in the game\'s text format, rebuilt from the save by the game\'s rules; it is not text the game wrote. [[ui:Narrow]] switches to the narrow text form; [[ui:Copy]] puts the text as shown on the clipboard.',
        detail: 'The text relies on the class\'s stored Size, Cost, Crew, armour thickness and width, BaseFailureChance, MaintSupplies, PlannedDeployment, CrewDesignEfficiency, SeniorCO and MainFunction, and on the figures they feed: the tons, TCS and speed, the MSP, AFR and IFR, the maintenance life and the 1YR and 5YR repair costs, the deployment and CDE line, the rank of the commander and the classed-as lines. The game recalculates the hull of a class when its class design opens, so a class designed under older crew quarters or armour technology can read differently there. An empty cell reads unknown, never 0. Show Bands figures are not part of the text.',
        anchor: 'designed-tech.class.summary',
      },
      {
        title: 'Ships in service',
        body: 'Each ship of the class reads as the game names it: the hull abbreviation, a dash and the hull number before the name where the race uses hull numbers and the class numbers its hulls; a shipping line\'s ship has no number. [[ui:Hull number]] is the number the save stores. [[ui:Assigned mothership]] names the ship each one is assigned to, with that ship\'s fleet alongside; the map button beside a system opens the Galaxy Map centred on the system of the ship\'s fleet.',
        detail: 'The assigned mothership is named as the game displays a ship\'s name; a dash means the ship is assigned to none. Unknown with its mark means the save holds no assigned mothership column, the cell is empty, or the stored mothership is not a ship of the race in service (gone, another race\'s, or marked destroyed); the mark names which. A hull number the save does not hold reads as a dash with its mark, never as 0.',
        anchor: 'designed-tech.class.ships',
      },
    ],
    terms: ['component-design', 'hull-space'],
  },
  {
    id: 'designed-tech.manual',
    title: 'Manual components',
    subtitle: 'Estimate the space and cost of fittings that are missing from the save.',
    cards: [
      {
        title: 'Local scenarios',
        body: 'Choose a [[ui:Saved scenario]] or enter a [[ui:Scenario name]] for a new one. [[ui:Save]] keeps the list for this race across branches of the campaign.',
        detail: '[[ui:Export JSON]] downloads the saved version. [[ui:Import JSON]] previews one scenario before adding a separate copy. In [[ui:Compare results]], the selected scenario stays at the top while the other fits and unsaved edits are compared with it. Files exported from the comparison open there with [[ui:Open JSON]], without adding any scenarios.',
        anchor: 'designed-tech.manual.scenario',
      },
      {
        title: 'Fittings and totals',
        body: 'Choose [[ui:Add component]] and enter the figures for one unit. The table multiplies them by the count. Leave an unknown figure blank, or enter 0 when a part needs none.',
        detail: 'Only missile engines use MSP for size. The totals convert 20 MSP to 1 HS. Power per shot is the recharge debt, not the rate of recharge. A manual classification does not establish whether the whole ship is commercial.',
        anchor: 'designed-tech.manual.fittings',
      },
    ],
    terms: ['component-design', 'hull-space', 'build-points', 'estimated-output'],
  },
  {
    id: 'designed-tech.hit-chance',
    title: 'Missile hit chance',
    subtitle: 'Test saved and proposed missiles against target speed, missile jammer strength, and tactical modifier.',
    cards: [
      {
        title: 'Target scenario and proposed missile',
        body: 'Enter the [[ui:Target speed]], the [[ui:Target missile jammer]] and the [[ui:Tactical modifier]] of the launching ship. The [[ui:Proposed missile]] fields are optional, and the missile joins the table once its [[ui:Speed]] is entered.',
        detail: '[[ui:Tactical modifier]] defaults to 1 because launching ship crew, morale, and commander bonuses are not read from the save.',
        anchor: 'designed-tech.hit-chance.inputs',
      },
      {
        title: 'Hit chance table',
        body: '[[ui:Raw chance]] is (missile speed ÷ target speed) × 10, multiplied by terminal guidance (at least 1), the tactical modifier and the jammer effect. [[ui:Capped chance]] is the raw chance limited to 100%, and a stationary target is hit at 100% before any jammer counts.',
        detail: 'A target missile jammer applies only when stronger than the missile\'s ECCM, multiplying hit chance by 0.75 raised to the whole jammer strength. [[ui:Roll]] rounds capped chance down to a whole percent on a 1 to 100 roll; Expected hits multiply warheads by hit chance without point-defence or fuel limits.',
        anchor: 'designed-tech.hit-chance.table',
      },
      {
        title: 'Speed and jammer curves',
        body: 'Select a missile to see how its hit chance and expected hits vary with target speed and jammer strength. A class observation gives a speed seen so far, not a confirmed maximum. An unobserved jammer needs an assumption.',
        anchor: 'designed-tech.hit-chance.focus',
      },
      {
        title: 'Missile ECM and decoys',
        body: 'Compare the chance of selecting the missile after a defensive hit with the share of successful strikes diverted by ship decoys. The two tables describe different stages of the engagement.',
        detail: 'Missile ECM affects discrimination between the missile and its own decoys. Ship decoys compete with the target only after a strike hits. Neither calculation gives the chance of surviving point defence or of making a second attack.',
        anchor: 'designed-tech.hit-chance.sensitivity',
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
  'designed-tech.class.picker': { component: 'pages/designed-tech.vue', reason: 'Shown at the class panel once design inputs finish loading.' },
  'designed-tech.class.components': { component: 'pages/designed-tech.vue', reason: 'Shown when a class is picked and its components are read.' },
  'designed-tech.class.summary': { component: 'pages/designed-tech.vue', reason: 'Shown when a class is picked and its components are read.' },
  'designed-tech.class.ships': { component: 'pages/designed-tech.vue', reason: 'Shown when a class is picked and its components are read.' },
  'designed-tech.manual.scenario': { component: 'components/planner/ManualComponents.vue', reason: 'Shown in the manual component section.' },
  'designed-tech.manual.fittings': { component: 'components/planner/ManualComponents.vue', reason: 'Shown in the manual component section.' },
  'designed-tech.hit-chance.inputs': { component: 'components/missiles/MissileHitScenarios.vue', reason: 'Shown when the selected category is Missiles.' },
  'designed-tech.hit-chance.table': { component: 'components/missiles/MissileHitScenarios.vue', reason: 'Shown when the selected category is Missiles.' },
  'designed-tech.hit-chance.focus': { component: 'components/missiles/MissileHitScenarios.vue', reason: 'Shown when the selected category is Missiles and at least one saved or proposed missile is listed.' },
  'designed-tech.hit-chance.sensitivity': { component: 'components/missiles/MissileHitScenarios.vue', reason: 'Shown for the selected missile.' },
})
