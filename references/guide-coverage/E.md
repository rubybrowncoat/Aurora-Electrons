# Guide coverage — slice E (Design): `/propulsion`, `/missile-designer`, `/sensors`, `/shipyards`

**Status (AE-GUIDE-08):** Migrated to `<section-guide>` + `<PAGE>_TOPICS` / `<PAGE>_ANCHORS` (`utilities/guide/{propulsion,missile-designer,sensors,shipyards}.js`), unified `<help-tooltip>` / `<help-marker>`, retained operational notices where figures depend on them, corrected `DEL` items and utility rule prose, and drained `legacy-debt/E.json` to `[]` (`0` remaining across all slices). The Stage 1 read-only inventory below is kept as the provenance record.

## 0. Status, scope and method

- **Base:** `feature/contextual-guide` at `94e45b0489bbccee70e982995e23a6546d9aeebb`, detached worktree. At this base `src/renderer/utilities/guide/` and `legacy-debt/E.json` do not exist and the foundation repair (coverage gate, mixin, `store/guide.js`, `layouts/default.vue`, `ProvenanceMark`, the state-copy resolver) has not landed. Stage 2 depends on it landing first.
- **Scope:** every explanatory string, every tooltip surface (including generated ones) and the data states of the four routes. 36 panels with a footer, plus three blocks of page chrome that belong to no panel: the `/propulsion` search controls (PR0), the `/sensors` toolbar (SE0) and the `/shipyards` view toggle and stat tiles (SH0).
- **Panel-scoped, per the owner direction (AE-163: panels become composable sections of custom pages).** Every destination below belongs to one panel. This inventory proposes no page overview, page tour or page-intro copy. Where a panel needs page context, or where the right home depends on the final design, the row is marked `PD` (pending design) or listed as a question; no home is forced into guide, tooltip or other help form. A design review decides the final help form.
- **Method:** every page template and every component it renders was read in full; each claim in a footer sentence was checked against the generator code (`design-rules.js`, `design-search.js`, `pareto.js`, `sweep-domain.js`, `sensor-planner.js`, `signatures.js`, `planner-links.js`, `shipyard-growth.js`, `refits.js`, `platform-paths.js`, `production.js`, `mission-briefs.js`, `missile-designer.js`, `missile-optimizer.js`, `launcher-coverage.js`, `race-tech.js`, `tech-scenarios.js`) and, for the missile and shipyard tables, against the read-only export copy in `P:/Projects/aurora-electrons/.github/exports/` (not present in the worktree): `FCT_MissileType.csv` has `Lurker`, `Retargeting` and `NumDecoys` and no size-limit column; `FCT_Shipyard.csv` has `ParentShipID`, `CapacityTarget` and `RetoolClassID`; `FCT_ShipyardTask.csv` has `NumShips`. Footer wording was not taken as evidence.
- **Frozen rules applied** (`council/ae-f4-trio-freeze.md` §1–§3, `briefs/slices.md`): ids are `<pageKey>.<name>` with page keys `propulsion`, `missile-designer`, `sensors`, `shipyards`; one `v-guide-anchor` site per id, a string literal, in the page or a component it renders; copy is plain string literals; data-dependent wording goes in a card `state` over `guideState`, with no figure interpolated; a conditional area keeps its id; `data-guide-anchor` is never written; no other page's anchor is re-keyed. Copy rules: impersonal voice (no first or second person; the game noun "mine" at a phrase end trips the guard); no backticks, `FCT_`, `DIM_` or `VIR_` identifiers, CamelCase symbols, `*.js` names or release numbers; code paths are cited here only, never in card text.
- **Citation format:** full repo-root paths in backticks, `src/renderer/...:line`. A `#symbol` in a source path was resolved to its definition line by script. Line numbers refer to the base commit.

## 1. How to read this file

- **Row ids:** `PR1.3` is sentence 3 of the footer of panel PR1; `PR0.o4` is the fourth other string of PR0. Panel keys: PR = `/propulsion`, MD = `/missile-designer`, SE = `/sensors`, SH = `/shipyards`, PP1 = Platform production paths (rendered inside `/shipyards`). Block 0 of a page (PR0, SE0, SH0) is page chrome.
- **Dispositions (footer rule applied per sentence):** `CB` card body (purpose or instruction); `CD` card detail (derivation or provenance); `SV` stays visible (limitation, unknown-versus-never-0, cap, hypothetical or estimate label, data-quality or unsupported-state notice, anything that governs a figure); `DEL` wrong, to be deleted or rewritten. A mixed sentence is split: `CB+SV` means the purpose part goes to the card body and the limitation stays visible. `SV-duplicate` means the content is already visible in a dynamic string, so the footer sentence moves to card detail and the visible form is kept.
- **`DEL` severity** is written in the destination text: *wrong* (the whole sentence, `DEL` alone), *partly wrong* (`DEL` with another token: the false clause is named and a rewrite given) or *imprecise* (wording only; a rewrite is given, nothing is deleted).
- **Markers:** `PD` pending design (shared across panels, or the help-surface form depends on the final design); `SHARED:<id>` the explanation is repeated or relied on by several panels (section 4 names them). `PD` and `SHARED` do not change the disposition; they say the destination panel is not final.
- **Evidence** after each disposition is the code path that proves the claim. A claim marked `UNVERIFIED` has no code or export that settles it (section 8).
- **Tooltip discoverability** (section 7): *visible* means readable on screen and by keyboard without a pointer; *hover-only* means a native `title` or `v-tooltip` on a non-focusable element, so a sighted keyboard user never reads it; *canvas readout* is a Chart.js tooltip; a screen reader may still read an `aria-label`.

## 2. Counts

| Item | Count |
|---|---|
| Panels with a footer | 36 (`propulsion` 7, `missile-designer` 8, `sensors` 14, `shipyards` 7) |
| Blocks of page chrome with no panel (PR0, SE0, SH0) | 3 |
| Footer sentences (each one row, with disposition and evidence) | 262 (`propulsion` 54, `missile-designer` 62, `sensors` 88, `shipyards` 58). The seed counted about 251: SE6 holds two footer divs with 9 sentences against the seed's 4. |
| Other explanatory string entries outside footers (a row quotes one string or one tight group) | 110 (`propulsion` 48, `missile-designer` 14, `sensors` 28, `shipyards` 20); 35 of them sit in the three chrome blocks |
| `data-summary` strings (SectionNav flyout) | 37 (36 panels; the Yards panel SH5 sets it dynamically from `yardsSummary`, giving 2 values). Counted, not dispositioned (question 12) |
| Missile row hint strings (tooltips) | 33 (20 input rows, 13 figure rows), plus 13 visible `precision` lines |
| Dispositions over the footer sentences | CB 123, CD 98, SV 78, DEL 16, SV-duplicate 4 (a split sentence counts once per token; 55 sentences are split) |
| Footer sentences marked `PD` | 74 (of which `SHARED` 65) |
| Footer sentences judged wrong | 16: 3 wrong, 11 partly wrong, 2 imprecise |
| Extra strings judged wrong, imprecise or unverified outside the footers | 5 (section 8.2) |
| Tooltip surface definitions (T1–T31, section 7) | 31: 19 invisible without hover, 5 duplicates of visible text, 3 names of icon-only controls, 3 canvas readouts, 1 visible |
| Template sites of those surfaces in the four routes | native `title` 22 (`/propulsion` 1, MissionBriefPanel 2, `/sensors` 4, SensorTechLevels 1, `/shipyards` 14); `v-tooltip` 2 (carrying the 33 hints); Chart.js tooltip configurations 3; `page-link` 22; `provenance-mark` 146; `stat-tiles` 5. The shared components add their own sites: StatTiles 2 `title`, PageLink 1, ProvenanceMark 1 |
| Open questions the code could not settle | 14 (section 9) |

- `/propulsion`: 7 panels, 54 footer sentences (CB 22, CD 29, SV 10, DEL 4, SV-duplicate 3), 48 other string entries.
- `/missile-designer`: 8 panels, 62 footer sentences (CB 30, CD 15, SV 24, DEL 2, SV-duplicate 0), 14 other string entries.
- `/sensors`: 14 panels, 88 footer sentences (CB 46, CD 31, SV 26, DEL 4, SV-duplicate 1), 28 other string entries.
- `/shipyards`: 7 panels, 58 footer sentences (CB 25, CD 23, SV 18, DEL 6, SV-duplicate 0), 20 other string entries.

## 3. Anchor catalogue (panel anchors) and ownership

Every anchor below sits inside its panel and names only that panel. The ids follow `<pageKey>.<name>`; `anchor-ids-frozen.md` freezes no id for these four pages, so each id here is a proposal for stage 2. "Conditional" means the area can be absent on a screen; it keeps its id and the guide reports it as not on this screen.

### `/propulsion` (page key `propulsion`)

- **PR0 Propulsion search controls (page chrome).** `propulsion.toolbar` on the `div.toolbar` (`src/renderer/pages/propulsion.vue:7`); `propulsion.engine-options` on the Engines button (`src/renderer/pages/propulsion.vue:39`); `propulsion.tech-levels` on the Tech button (`src/renderer/pages/propulsion.vue:74`). The two menus render their body only while open, so the anchors sit on the activator buttons, which always exist once the page is ready.
- **PR1 Propulsion sets.** `propulsion.sets` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:124`); `propulsion.basis` on `div.provenance-basis` (`src/renderer/pages/propulsion.vue:226`), conditional on a selected row, keeps its id and the guide reports it as not on this screen when no row exists.
- **PR2 Trade-off.** `propulsion.trade-off` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:240`).
- **PR3 Efficient sets.** `propulsion.efficient` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:276`).
- **PR4 Fuel tanks.** `propulsion.fuel-tanks` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:325`), inside `v-col` that renders with the table.
- **PR5 Burn and endurance.** `propulsion.burn` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:364`).
- **PR6 Jump drive.** `propulsion.jump-drive` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:395`).
- **PR7 Mission brief.** `propulsion.mission-brief` on the `v-card` root of `MissionBriefPanel` (`src/renderer/components/planner/MissionBriefPanel.vue:2`), rendered at `src/renderer/pages/propulsion.vue:238`. Ownership: `MissionBriefPanel` is listed under slice A in briefs/slices.md and under slice E in dispatch/E.md; the only route that renders it is /propulsion, so its anchor takes the key `propulsion` (see questions).

### `/missile-designer` (page key `missile-designer`)

- **MD1 Baseline and scenario.** `missile-designer.scenario` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:14`). Page-level notices (no designs, excluded designs, hypothetical, unresolved, scenario notice, link notice) stay where they are, `src/renderer/pages/missile-designer.vue:7-12`.
- **MD2 Tech levels.** `missile-designer.tech` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:64`).
- **MD3 Comparison.** `missile-designer.comparison` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:86`); the table `missile-compare` (`src/renderer/components/missiles/MissileCompareTable.vue:2`) sits inside. Row-level hints stay on the row header through the marker, never an anchor.
- **MD4 Alternatives.** `missile-designer.alternatives` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:101`).
- **MD5 Missile optimiser.** `missile-designer.optimiser` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:116`).
- **MD6 Launcher coverage.** `missile-designer.launcher` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:154`).
- **MD7 Sensor sizing for the target.** `missile-designer.sensor-sizing` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:166`). The table is the shared `ActiveSizingPanel` (`src/renderer/components/sensors/ActiveSizingPanel.vue`), rendered by this page and by /sensors: the component holds no anchor; each page puts its own id on its own container (`missile-designer.sensor-sizing` here, `sensors.active-sizing` on /sensors).
- **MD8 Saved comparisons.** `missile-designer.records` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:196`).

### `/sensors` (page key `sensors`)

- **SE0 Sensors toolbar and Tech menu (page chrome).** `sensors.toolbar` on `div.toolbar` (`src/renderer/pages/sensors.vue:7`); `sensors.tech-levels` on the Tech button inside `SensorTechLevels` (`src/renderer/components/sensors/SensorTechLevels.vue:4`, the component holds no anchor; the page wraps it at `src/renderer/pages/sensors.vue:92-94` and puts the id on that `div.tool`). The Tech menu body renders only while open, so the anchor sits on the activator.
- **SE1 Missile from the Missile Designer.** `sensors.handoff` on the `v-card.panel` (`src/renderer/pages/sensors.vue:104`); the panel exists only while a handover is in the link (`v-if="handoffResolution"`), so the id is conditional and keeps its identity.
- **SE2 Signatures.** `sensors.signatures` on the `v-card.panel` (`src/renderer/pages/sensors.vue:138`); the status legend sits at `src/renderer/pages/sensors.vue:145-148` inside it.
- **SE3 Speed and detection.** `sensors.speed` on the `v-card.panel` (`src/renderer/pages/sensors.vue:194`).
- **SE4 Passive range.** `sensors.passive-range` on the `v-card.panel` (`src/renderer/pages/sensors.vue:232`).
- **SE5 Thermal reduction.** `sensors.thermal-reduction` on the `v-card.panel` (`src/renderer/pages/sensors.vue:275`).
- **SE6 Sizing.** `sensors.active-sizing` on the `v-card.panel` (`src/renderer/pages/sensors.vue:313`); the table is the shared `ActiveSizingPanel` (`src/renderer/components/sensors/ActiveSizingPanel.vue`), rendered also on /missile-designer (`missile-designer.sensor-sizing`) and inside the Saved pair panel of this page. The component stays anchor-free; each page puts its own container id.
- **SE7 Range curve.** `sensors.range-curve` on the `v-card.panel` (`src/renderer/pages/sensors.vue:325`).
- **SE8 Saved pair.** `sensors.saved-pair` on the `v-card.panel` (`src/renderer/pages/sensors.vue:363`); it renders a nested `ActiveSizingPanel` for the alternative (anchor-free component).
- **SE9 Hardening and ECCM.** `sensors.hardening-eccm` on the `v-card.panel` (`src/renderer/pages/sensors.vue:409`).
- **SE10 Existing designs.** `sensors.existing-designs` on the `v-card.panel` (`src/renderer/pages/sensors.vue:443`).
- **SE11 Classes against the proposed pair.** `sensors.class-reach` on the `v-card.panel` (`src/renderer/pages/sensors.vue:467`).
- **SE12 Requirement (beam).** `sensors.beam-requirement` on the `v-card.panel` (`src/renderer/pages/sensors.vue:502`).
- **SE13 Multipliers (beam).** `sensors.beam-multipliers` on the `v-card.panel` (`src/renderer/pages/sensors.vue:531`).
- **SE14 Existing beam fire controls.** `sensors.beam-existing` on the `v-card.panel` (`src/renderer/pages/sensors.vue:569`).

### `/shipyards` (page key `shipyards`)

- **SH0 Shipyards view toggle and tiles (page chrome).** `shipyards.views` on the view toggle `v-btn-toggle` (`src/renderer/pages/shipyards.vue:11`); no other anchor. The four views (Yards, Growth, Refits, Class to yards) switch which panels exist, so every panel anchor below is conditional on the view and keeps its id.
- **SH1 Shipyards.** `shipyards.yards` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:18`), rendered only when `view === 'yards'`.
- **SH2 Yard growth.** `shipyards.growth` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:136`), rendered only when `view === 'growth'`.
- **SH3 Refit matrix.** `shipyards.refit-matrix` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:182`), rendered only when `view === 'refits'`.
- **SH4 Selected refit.** `shipyards.selected-refit` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:240`), rendered only when `view === 'refits'`.
- **SH5 Yards for a class or refit.** `shipyards.class-yards` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:344`), rendered when `view === 'refits' || view === 'classes'`. The title and the `data-summary` change with the view; the id stays one.
- **SH6 Running refits and retools.** `shipyards.running` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:407`), rendered only while there is running work and the view is Refits or Class to yards (`runningRows.length`); conditional, id kept.
- **PP1 Platform production paths.** `shipyards.platform-paths` on the `v-card` root of `PlatformPaths` (`src/renderer/components/shipyards/PlatformPaths.vue:2`), rendered at `src/renderer/pages/shipyards.vue:405` when `view === 'classes'`; the component is rendered only on this page.

### Candidate task groupings (`pending design`)

Groupings that span several panels were considered and are recorded only as candidates. None is proposed as a card, topic or tour, because AE-163 makes panels composable and the owner direction is panel-scoped guidance.

- `propulsion.search` — toolbar, engine-options, tech-levels.
- `propulsion.results` — sets, basis, trade-off, efficient.
- `propulsion.fit` — fuel-tanks, burn, jump-drive, mission-brief.
- `missile-designer.compare` — scenario, tech, comparison, alternatives.
- `missile-designer.search` — optimiser, launcher, sensor-sizing, records.
- `sensors.passive` — signatures, speed, passive-range, thermal-reduction.
- `sensors.active` — handoff, active-sizing, range-curve, saved-pair, hardening-eccm, existing-designs, class-reach.
- `sensors.beam` — beam-requirement, beam-multipliers, beam-existing.
- `shipyards.upgrades` — yards, growth.
- `shipyards.refits` — refit-matrix, selected-refit, running.
- `shipyards.placement` — class-yards, platform-paths.

### Ownership of components shared across routes

- `src/renderer/components/planner/MissionBriefPanel.vue` is rendered only by `/propulsion` (`src/renderer/pages/propulsion.vue:238`). `briefs/slices.md` lists it under slice A and `dispatch/E.md` under slice E: question 1.
- `src/renderer/components/sensors/ActiveSizingPanel.vue` is rendered by `/missile-designer` (`src/renderer/pages/missile-designer.vue:188`) and twice by `/sensors` (`src/renderer/pages/sensors.vue:318`, nested in Saved pair at `:401`). The plan: no anchor inside the component, one container id per page (`missile-designer.sensor-sizing`, `sensors.active-sizing`), none for the nested copy: question 2.
- `src/renderer/components/missiles/MissileHitScenarios.vue` is rendered only by `/designed-tech` (slice A, out of this inventory). The three scenario fields of the Baseline panel share its persisted keys (`src/renderer/pages/missile-designer.vue:315-317`; `src/renderer/components/missiles/MissileHitScenarios.vue:203-205`).
- `ColonyWorksheet` and `BodyDetail` (`src/renderer/components/planner/`) are rendered only by `src/renderer/pages/habitability.vue`; `seed/E.md` lists `ColonyWorksheet` and `MissileHitScenarios` as E panels, but no E route renders them.
- `src/renderer/components/shipyards/PlatformPaths.vue` is rendered only by `/shipyards` (`src/renderer/pages/shipyards.vue:405`, view Class to yards).

## 4. Shared explanations (one explanation, several panels)

Where one explanation is relied on by several panels, each panel is named. Under panel scoping the explanation needs one authoritative home or an agreed repeat; that is `pending design` for every entry. A column semantic used in three tables is listed once here and tagged `SHARED:<id>` in each row.

- **`SHARED:tech-levels` — Tech-level choice text.** The explanation of the Tech levels (each line starts at the level the game designs with, a lower level shows earlier research, the next level is hypothetical and marks every result built on it, a missing prerequisite is stated). The same sentences sit in the /propulsion Tech menu and the /sensors Tech menu; /missile-designer shows the same behaviour in its Tech levels panel and has the idea in its footer. Three pages, three copies.
  - Panels: PR0 Propulsion search controls (page chrome); MD2 Tech levels; SE0 Sensors toolbar and Tech menu (page chrome); SE6 Sizing.
  - Footer rows: `MD2.2`, `SE6.9`; other strings: PR0 (propulsion.vue:77-78), SE0 (SensorTechLevels.vue:8).
- **`SHARED:missile-no-jammer` — A missile target takes no jammer.** One fact repeated in seven panels of /sensors (handover, sizing, saved pair, hardening and ECCM, existing designs) and in the Jammer field title. Each panel states it because the Jammer toolbar field affects ship targets only.
  - Panels: SE0 Sensors toolbar and Tech menu (page chrome); SE1 Missile from the Missile Designer; SE6 Sizing; SE8 Saved pair; SE9 Hardening and ECCM; SE10 Existing designs.
  - Footer rows: `SE1.6`, `SE1.7`, `SE6.7`, `SE8.3`, `SE9.7`, `SE10.4`; other strings: SE0 (sensors.vue:42-43).
- **`SHARED:cross-section` — Cross-section is the size over 50 t per HS (or the cloak rating), never under 0.3 HS.** Defined in four panels of /sensors for the same figure: Signatures (class from the save or rebuilt), Sizing (typed size), Range curve (typed size), Classes against the proposed pair (class).
  - Panels: SE2 Signatures; SE6 Sizing; SE7 Range curve; SE11 Classes against the proposed pair.
  - Footer rows: `SE2.4`, `SE6.5`, `SE7.3`, `SE11.2`.
- **`SHARED:speed-shares` — Speed shares are percentages of top speed, with idle and full always shown.** The toolbar field defines the shares; three panels read the columns (Signatures, Speed and detection, Thermal reduction).
  - Panels: SE2 Signatures; SE3 Speed and detection; SE5 Thermal reduction.
  - Footer rows: `SE2.8`, `SE3.2`, `SE5.4`.
- **`SHARED:typed-enemy-figures` — Enemy and target figures are typed, assumed, and a blank is unknown never 0.** Three panels of /sensors consume typed figures (Signatures, Speed and detection, Passive range) and each states the rule.
  - Panels: SE2 Signatures; SE4 Passive range.
  - Footer rows: `SE2.6`, `SE4.6`.
- **`SHARED:chart-table-parity` — The chart and the table list the same points.** Said in two panels of /sensors that offer a Chart or Table toggle.
  - Panels: SE3 Speed and detection; SE7 Range curve.
  - Footer rows: `SE3.6`, `SE7.6`.
- **`SHARED:active-sizing-table` — The pair-sizing table (ActiveSizingPanel).** One component draws the search sensor and missile fire control sizing table in /sensors Sizing, nested in /sensors Saved pair, and in /missile-designer Sensor sizing. Its columns, the "best" flag and the cloak scenario are explained only in the /sensors Sizing footer.
  - Panels: MD7 Sensor sizing for the target; SE6 Sizing.
  - Footer rows: `MD7.2`; other strings: SE6 (ActiveSizingPanel.vue).
- **`SHARED:jammer-factor` — The jammer cuts range by 0.75 for each point above the ECCM.** Stated for /sensors Hardening and ECCM and, as a launcher coverage rule, in /missile-designer Launcher coverage.
  - Panels: MD6 Launcher coverage; MD7 Sensor sizing for the target; SE9 Hardening and ECCM.
  - Footer rows: `MD6.3`, `MD7.6`, `SE9.6`.
- **`SHARED:beam-cap` — Beam fire control range cap of 1,400,000 km.** Three beam-mode panels of /sensors (Requirement, Multipliers, Existing beam fire controls).
  - Panels: SE12 Requirement (beam); SE14 Existing beam fire controls.
  - Footer rows: `SE12.2`, `SE14.3`.
- **`SHARED:proposed-pair` — The proposed pair (the best or chosen resolution of the Sizing panel).** Defined in /sensors Sizing; used by Range curve, Saved pair (the alternative), Hardening and ECCM and Classes against the proposed pair, which each say "proposed pair" without defining it. Under panel scoping a panel mounted alone has no Sizing beside it.
  - Panels: SE6 Sizing; SE7 Range curve; SE8 Saved pair; SE9 Hardening and ECCM; SE11 Classes against the proposed pair.
  - Footer rows: `SE6.2`, `SE7.5`, `SE8.7`, `SE9.2`, `SE11.1`, `SE11.3`.
- **`SHARED:proposed-sensor` — The proposed sensor of the typed size.** The Proposed sensor size toolbar field feeds the Passive range panel; its meaning is stated only there.
  - Panels: SE4 Passive range.
  - Footer rows: `SE4.3`.
- **`SHARED:status-marks` — What the four marks mean (Confirmed, Estimated, Assumed, Unavailable).** Shown as a legend in /sensors Signatures and as the basis block of /propulsion Propulsion sets; every other panel shows the marks without a legend, and each mark carries its own native title and aria-label.
  - Panels: PR1 Propulsion sets; SE2 Signatures.
  - Footer rows: `PR1.3`; other strings: SE2 (sensors.vue:147).
- **`SHARED:set-figures` — Speed, range, burn and endurance of a propulsion set.** The columns are defined in the Propulsion sets footer and reused by Trade-off, Efficient sets (axes), Fuel tanks (range request), Burn and endurance, and the Mission brief (Found column).
  - Panels: PR1 Propulsion sets; PR2 Trade-off; PR3 Efficient sets; PR4 Fuel tanks; PR5 Burn and endurance; PR7 Mission brief.
  - Footer rows: `PR1.5`, `PR2.3`, `PR3.2`, `PR4.9`, `PR5.2`, `PR7.9`.
- **`SHARED:front-limit` — The comparison holds at most 2,000 sets.** The Pareto front cap and the Provisional label appear in /propulsion Efficient sets and /missile-designer Missile optimiser (same module).
  - Panels: PR3 Efficient sets; MD5 Missile optimiser.
  - Footer rows: `PR3.7`, `MD5.9`.
- **`SHARED:incomplete-search` — Incomplete search label and the search budget.** /propulsion (all panels fed by the search) and /missile-designer Missile optimiser state that a stopped search is incomplete and never conclude "none".
  - Panels: PR0 Propulsion search controls (page chrome).
  - Footer rows: none; other strings: PR0 (propulsion.vue:103-104), PR0 (propulsion.vue:101).
- **`SHARED:hit-scenario` — Target speed, jammer and modifier of the hit-chance scenario.** The three fields are shared by persisted-view key with the Designed Tech panel (outside slice E); the /missile-designer Baseline panel and the Missile optimiser read them.
  - Panels: MD1 Baseline and scenario; MD5 Missile optimiser; MD6 Launcher coverage.
  - Footer rows: `MD1.4`, `MD5.5`, `MD6.4`.
- **`SHARED:planner-figure` — The point-defence planner figure is a planner figure, not a game statistic.** Stated beside the PD field (Baseline), the figure row (Comparison) and the optimiser goal (Missile optimiser).
  - Panels: MD1 Baseline and scenario; MD3 Comparison; MD5 Missile optimiser.
  - Footer rows: `MD1.5`, `MD1.6`, `MD3.8`, `MD5.6`.
- **`SHARED:shipyard-operations` — The race's shipyard operations factor.** A multiplier on every upgrade and retool: its derivation and use appear in the Yards tile note, Yard growth, Yards for a class (retool) and Platform production paths (retool days); the Yards panel uses it in the add-slipway price.
  - Panels: SH0 Shipyards view toggle and tiles (page chrome); SH1 Shipyards; SH2 Yard growth; SH5 Yards for a class or refit; SH6 Running refits and retools.
  - Footer rows: `SH1.7`, `SH2.5`, `SH5.5`, `SH6.2`; other strings: SH0 (shipyards.vue:1074-1077).
- **`SHARED:slipway-price` — Add-slipway price: capacity over 500 t times 120 times the operations, a tenth at commercial and repair yards.** Stated in Shipyards and again in Yard growth.
  - Panels: SH1 Shipyards; SH2 Yard growth.
  - Footer rows: `SH1.7`, `SH2.2`, `SH2.3`.
- **`SHARED:light-yard` — A light yard: slipway only, no tooling, no retool, no capacity step.** Stated in Shipyards, Yard growth and Yards for a class; the "Not needed" title repeats it.
  - Panels: SH1 Shipyards; SH2 Yard growth; SH5 Yards for a class or refit.
  - Footer rows: `SH1.8`, `SH2.4`, `SH5.7`.
- **`SHARED:yard-states` — The yard states Can take it, Busy, Retool first, Cannot, Not covered, Not known.** The same six words appear in the class tiles, the Yards-for-a-class status column, the Refit matrix cell ("Retool first") and the Platform paths status chip (a seventh, "Makes no progress").
  - Panels: SH0 Shipyards view toggle and tiles (page chrome); SH3 Refit matrix; SH5 Yards for a class or refit.
  - Footer rows: `SH3.6`, `SH5.8`; other strings: SH0 (shipyards.vue:1128-1139).
- **`SHARED:refit-cost` — Refit cost arithmetic: added components, times 1.2, plus a size share; removed parts give no credit.** Refit matrix and Selected refit state it; Running refits compares the stored cost with it.
  - Panels: SH3 Refit matrix; SH4 Selected refit.
  - Footer rows: `SH3.12`, `SH4.2`.
- **`SHARED:refit-shares` — S and T: the refit cost as a share of the source and the target class cost.** Refit matrix (cells) and Selected refit (rows).
  - Panels: SH3 Refit matrix; SH4 Selected refit.
  - Footer rows: `SH3.7`, `SH4.3`.
- **`SHARED:retool-cost` — Retool cost: the lesser of the refit and the target cost, scaled by slipways and operations.** Yards for a class (Retool column), Running refits and retools (Rule cost) and Platform production paths (retool days).
  - Panels: SH6 Running refits and retools; PP1 Platform production paths.
  - Footer rows: `SH6.3`, `PP1.12`.

## 5. Pending design (`PD`)

Nothing here is decided. Each group says why the right home depends on the final design.

### 5.1 Page chrome with no panel (PR0, SE0, SH0)

The controls of these blocks serve several panels and are not a panel, so a panel-scoped guide has no home for their explanations yet. Strings that are `SV` stay where they are today; the rows below carry a card-body or card-detail disposition whose home is open.

- `PR0.o1` `src/renderer/pages/propulsion.vue:51` — "The share is the most of the finished ship the engines and their fuel tanks may take." → **CB+tooltip: card Engine options; short tooltip on the Share field** . `searchPropulsion` stops a count once `engineHS > share…
- `PR0.o2` `src/renderer/pages/propulsion.vue:53` — "An engine of the race's own fixes the size, thrust and fuel of the set, and only its count is searched." → **CB: card Engine options** . with `engine` given `sizes` and `thrusts` stay empty and `counts` alone is swept…
- `PR0.o4` `src/renderer/pages/propulsion.vue:68` — "Sizes step by 0.1 HS to 10 HS, by 0.25 HS to 20 HS and by 1 HS above; thrust steps by 0.05. A researched least or greatest limit that falls between two steps is left out. With this on it is tried once, as the first or…
- `PR0.o5` `src/renderer/pages/propulsion.vue:77-78` — "Each line starts at the level the game designs with. A lower level shows what an engine built before the latest research would be. The next tech choice is a hypothetical level the race has not researched: every res…
- `SE0.o1` `src/renderer/components/sensors/SensorTechLevels.vue:8` — "Each line starts at the level the game designs with. A lower level shows what a sensor built before the latest research would be. The next tech choice is a hypothetical level the race has not researc…
- `SE0.o9` `src/renderer/pages/sensors.vue:42-43` — Jammer chip "Not applied" and the field title → **SV (chip), CB (title text, SHARED:missile-no-jammer)** `SHARED:missile-no-jammer` . `jammerIdle` is `targetKind === 'missile'` (`src/renderer/pages/sensors.vue:1015`);…

### 5.2 Explanations shared across panels

65 footer sentences and 9 other strings are tagged `SHARED`; each is `PD` because a panel mounted alone would either repeat the explanation or lose it. Section 4 names the panels per shared explanation.

### 5.3 Help-surface form depends on the final design

- `PR1.4` `CD` "An engine of 25 HS or more at thrust 0.5 or less is commercial; any other is military." — card detail + short tooltip on the Type header
- `PR1.5` `CD` "Speed is the total power over the ship's size in HS, times 1,000, cut to a whole number and capped at 270,000 km/s, and the fuel tanks are part of th…" — card detail + short tooltips on Speed header
- `PR1.7` `CD` "Sets rank by the least HS the engines and tanks take, then the least cost, then the higher speed." — card detail + short tooltip on the # header
- `PR3.9` `CD` "Payload is the hull, the same for every set of one search, so it never tells two sets apart." — card detail + short tooltip on the Payload axis
- `MD7.6` `SV` "The jammer is the target's sensor jammer, not the missile jammer of the hit chance." — stays visible as the field label "Target sensor jammer" with the tooltip; the sentence moves to card body
- `SE2.3` `CD+SV` "The sum is compared with the signature the save stores for the class, and a warning icon names a stored figure the rule does not reproduce." — CD: how the sum is compared; SV: the mismatch statement itself, now hover-only on the icon
- `SE9.5` `SV` "The tinted row is the level the tech lines are set to." — stays visible: the tint is the only marker of the current level; add a text marker
- `SH1.4` `CD+SV` "A repeating task shows how many ships it still has to build, the current one included, because the save stores that count and not the total the task…" — CD: why the count is the stored one; SV: the "(1 of N left)" text is visible, its explanation is hover-only
- `SH1.9` `SV` "Obsolete marks a yard tooled for a class that is marked obsolete." — stays visible: the chip word "Obsolete" has no visible meaning; the title is hover-only
- `SH3.8` `CB` "The wrench is the number of yards that take the target class now or when a slipway frees." — card Refit matrix, pending design (icon legend)
- `SH3.9` `CB` "The tools are the yards that would take it after a retool." — card Refit matrix, pending design (icon legend)
- `PR7.o2` `src/renderer/components/planner/MissionBriefPanel.vue:54` — 8 persistent field hints: "The finished ship may be this big, hull and propulsion included." / "The top speed at full power." / "The distance the fuel carries the ship,…
- `PR7.o3` `src/renderer/components/planner/MissionBriefPanel.vue:61` — hint "The power the endurance is measured at." → **short tooltip** . `brief.cruiseEndurance` (`src/renderer/utilities/mission-briefs.js:55`). Correct.
- `PR7.o4` `src/renderer/components/planner/MissionBriefPanel.vue:64` — classification hint "Whether the class is military or commercial." → **short tooltip** . `src/renderer/utilities/mission-briefs.js:75`. Correct. Not stated anywhere: a…
- `MD3.o1` `src/renderer/utilities/missile-designer.js:193-213` — 20 input-row hints (see the hint table in the tooltip ledger): Engines, Engine size each, Missile thrust modifier, Greatest thrust modifier, Overboost fuel multiplier, Fuel,…
- `MD3.o2` `src/renderer/utilities/missile-designer.js:216-230` — 13 figure-row hints and 13 `precision` lines → **hint: short tooltip; precision: card detail, with the caps and floors kept visible** . verified in the ledger.

### 5.4 Questions whose answer is a design decision

- Question 2: The shared pair-sizing table.
- Question 4: The Trade-off panel with a range metric and no fuel target.
- Question 6: Hypothetical sensor tech shared across pages.
- Question 8: The speed-mismatch warning on Propulsion sets.
- Question 14: The Refits matrix cell cost.

## 6. Cross-panel dependencies

Recorded only. Where a panel mounted alone would lack the input it explains, no home is chosen here (question 11).

| Panels that depend | On | What the dependency is |
|---|---|---|
| PR2 Trade-off, PR3 Efficient sets | PR1 Propulsion sets | Both lists are built from the same search; Efficient sets also needs its own axis toggles. Trade-off needs no selected row. |
| PR1 basis block, PR4 Fuel tanks, PR5 Burn and endurance, PR6 Jump drive | PR1 Propulsion sets (selected row) | These four read "the selected set" chosen by clicking a row of Propulsion sets; each says "selected set" without saying where it is chosen. |
| PR7 Mission brief | PR1 results and the saved class | Judges every alternative of the search plus the saved class; unusable without the search. |
| PR1 to PR7 | PR0 toolbar (hull, targets, engine options, tech) | Every figure depends on the toolbar fields, which are page chrome and own no explanation. |
| MD3 Comparison, MD4 Alternatives, MD5 optimiser, MD6 Launcher coverage, MD7 Sensor sizing | MD1 Baseline and scenario, MD2 Tech levels | The scenario fields (target speed, jammer, modifier, signature, PD) and the tech lines are set in MD1 and MD2; the others say "the scenario above" and "the tech levels above". |
| SE6 to SE11 | SE0 toolbar (target, wanted range, resolution, jammer) and SE6 Sizing | The target, range, resolution and jammer are toolbar fields; Range curve, Saved pair, Hardening and ECCM and Classes against the proposed pair also read the proposed pair of Sizing (SHARED:proposed-pair). |
| SE2, SE3, SE4, SE5 | SE0 toolbar (speed shares, enemy sensor fields, class) | The passive panels read the shares, the enemy figures, the proposed sensor size and the class picked in the toolbar. |
| SE12 to SE14 | SE0 toolbar (wanted range, tracking speed, single weapon) | The beam panels read the three toolbar fields. |
| SE1 Handover | arrival from `/missile-designer` | Exists only when the link carries a missile; it explains the sizing below it, which is SE6. |
| SH2 Yard growth | SH1 Shipyards (the picked yard) or its own picker | Growth has its own yard picker; a Growth view button in SH1 sets it. |
| SH3 Refit matrix, SH4 Selected refit, SH5 Yards (Refits view), SH6 Running refits | SH4 From and To pickers, SH3 cells | The pair is chosen in SH4 or by a cell of SH3; SH5 in the Refits view and the "Show this refit above" button of SH6 depend on it and have no picker of their own there. |
| SH5 Yards for a class, PP1 Platform paths | SH0 view toggle | SH5 is the same panel in two views (Refits and Class to yards) with a different title, scope and picker; PP1 exists only in Class to yards. |

## 7. Tooltip ledger

### 7.1 Counts by template site

| Kind | Sites in the four routes | Notes |
|---|---|---|
| Native `title` | 22 | `/propulsion` 1 (`src/renderer/pages/propulsion.vue:153`), MissionBriefPanel 2 (`src/renderer/components/planner/MissionBriefPanel.vue:74-75`), `/sensors` 4 (`src/renderer/pages/sensors.vue:43,161,167,171`), SensorTechLevels 1 (`src/renderer/components/sensors/SensorTechLevels.vue:4`), `/shipyards` 14 (`src/renderer/pages/shipyards.vue:33,45,50,59,94,172,200,209,214,215,228,245,374,428`) |
| `v-tooltip` | 2 | `src/renderer/components/missiles/MissileCompareTable.vue:33-38` (20 input-row hints) and `:57-62` (13 figure-row hints) |
| Chart.js tooltip configuration | 3 | `src/renderer/pages/propulsion.vue:1351` (Trade-off), `src/renderer/pages/sensors.vue:1195` (Range curve) and `:1698` (Passive range, one per kind) |
| `page-link` (icon link with `title` and `aria-label`) | 22 | shared component `src/renderer/components/page/PageLink.vue:3` |
| `provenance-mark` (status mark with `title` and `aria-label`) | 146 | shared component `src/renderer/components/page/ProvenanceMark.vue:2` |
| `stat-tiles` (value and note `title`) | 5 | shared component `src/renderer/components/page/StatTiles.vue:7-8`; `/propulsion` also sets a custom tile `title` (`src/renderer/pages/propulsion.vue:1253`) |
| Generated and dynamic text surfaces | `title` strings built from data: `cellTitle` (`src/renderer/pages/shipyards.vue:215`), `describeResult` (`:228`), `hullsNote` (`:59,94`), `activeEmText` (`src/renderer/pages/sensors.vue:171`), the disagreement text (`:161,167`), the tile `title` of the cheapest set (`src/renderer/pages/propulsion.vue:1253`) | each is listed as its own surface below |

### 7.2 Surfaces and what is discoverable without hover

Class: **invisible** (content only on hover), **duplicate** (repeats visible text), **name** (names an icon-only control that also has an `aria-label`), **canvas** (chart readout), **visible**.

| Id | Class | Where | Surface | Content | Panel | Visible without hover? | Note |
|---|---|---|---|---|---|---|---|
| T1 | invisible | `src/renderer/pages/propulsion.vue:153` | native `title` on a warning icon | "The save stores N km/s for this class." | PR1 | no | non-focusable icon; the only statement of a stored-versus-rule speed difference; operational |
| T2 | invisible | `src/renderer/pages/propulsion.vue:1253` | tile `title` (rendered by shared `StatTiles`) | "<cheapest value>. <full rule text of the cost mark>" | PR0 tiles | no | the visible note says "cost estimated"; the rule text is hover-only |
| T3 | duplicate | `src/renderer/components/page/StatTiles.vue:7-8` | tile value `title` default (`tile.title || tile.value`) and compact note `title` | repeats the visible value or note | all pages with tiles (5 mount sites in E) | yes (duplicate) | no new content except T2 |
| T4 | canvas | `src/renderer/pages/propulsion.vue:1351` | Chart.js tooltip callback | point label of the Trade-off chart | PR2 | no (canvas readout, documented exception) | the Table view is the keyboard route to the same figures |
| T5 | invisible | `src/renderer/components/planner/MissionBriefPanel.vue:74` | native `title` on the Min and Max toggle buttons | "Smaller first" and "Larger first" | PR7 | no | visible text is only "Min" and "Max"; the direction word is hover-only |
| T6 | visible | `src/renderer/components/planner/MissionBriefPanel.vue:54` | persistent field hints (8 requirement hints and 3 more) | e.g. "The finished ship may be this big …" | PR7 | yes | visible `hint` text under the fields; counted under the panel, not as hover surfaces |
| T7 | invisible | `src/renderer/components/missiles/MissileCompareTable.vue:33-38` | `v-tooltip` on an info icon beside each input row label | 20 input-row hints (`INPUT_ROWS`) | MD3 | no | activator is a non-focusable span: no keyboard route |
| T8 | invisible | `src/renderer/components/missiles/MissileCompareTable.vue:57-62` | `v-tooltip` on an info icon beside each figure row label | 13 figure-row hints (`FIGURE_ROWS`) | MD3 | no | same; the 13 `precision` lines under the labels are visible |
| T9 | invisible | `src/renderer/pages/sensors.vue:43` | native `title` on the Jammer field (missile target only) | "A missile target takes no jammer, for the search sensor or the missile fire control. The figure is kept for a ship target." | SE0 (toolbar) | no | the chip "Not applied" is the visible part; the reason is hover-only |
| T10 | invisible | `src/renderer/components/sensors/SensorTechLevels.vue:4` | native `title` on the Tech button icon | "A hypothetical level is in use" | SE0 (Tech menu) | no | the only own indicator of the button; operational |
| T11 | invisible | `src/renderer/pages/sensors.vue:161` | native `title` on a warning icon (cross-section) | "The save stores X for the cross-section of this class and the rule gives Y." | SE2 | no | non-focusable icon; operational data-quality notice |
| T12 | invisible | `src/renderer/pages/sensors.vue:167` | native `title` on a warning icon (thermal at full speed) | "The save stores X for the thermal signature of this class and the rule gives Y." | SE2 | no | same; shown for the full-speed column only |
| T13 | invisible | `src/renderer/pages/sensors.vue:171` | native `title` on the EM active figure (plain span, no icon) | "<sensor>: <value>; …" or "The class has no active sensor." | SE2 | no | not even an icon; the per-sensor figures are invisible without a pointer |
| T14 | canvas | `src/renderer/pages/sensors.vue:1195` | Chart.js tooltip callback | series label and range in million km (range curve chart) | SE7 | no (canvas readout) | the Table view lists the same points |
| T15 | canvas | `src/renderer/pages/sensors.vue:1698` | Chart.js tooltip callback | series label and range in million km (passive range charts, one per kind) | SE4 | no (canvas readout) | the Table view lists the same points |
| T16 | invisible | `src/renderer/pages/shipyards.vue:33` | native `title` on the "Ship-based" chip | "The yard belongs to a ship and cannot be modified" | SH1 | no | the same fact is visible only inside the expanded row |
| T17 | invisible | `src/renderer/pages/shipyards.vue:45` | native `title` on "Not needed" (Yards) | "A light yard lists the classes that fit it, with no tooling" | SH1 | no | plain text, no icon; asserted by `scripts/check-shipyard-growth.js` |
| T18 | invisible | `src/renderer/pages/shipyards.vue:374` | native `title` on "Not needed" (Yards for a class) | same text | SH5 | no | duplicate site |
| T19 | invisible | `src/renderer/pages/shipyards.vue:50` | native `title` on the "Obsolete" chip | "The class is marked obsolete" | SH1 | no | the chip word has no visible meaning |
| T20 | invisible | `src/renderer/pages/shipyards.vue:59` | `:title` on the "(1 of N left)" span | "The count is the N ships the task still builds, this one included: …" | SH1 (table) | no | plain span, no icon |
| T21 | invisible | `src/renderer/pages/shipyards.vue:94` | `:title` on the "1 of N left" caption | same text | SH1 (expanded Tasks) | no | duplicate site |
| T22 | duplicate | `src/renderer/pages/shipyards.vue:172` | `:title` on the time bar | repeats the Time cell text | SH2 | yes (duplicate) | no new content |
| T23 | duplicate | `src/renderer/pages/shipyards.vue:200` | `:title` on column heads of the matrix | the full class name | SH3 | yes (duplicate) | clipped label |
| T24 | duplicate | `src/renderer/pages/shipyards.vue:209` | `:title` on row heads of the matrix | the full class name | SH3 | yes (duplicate) | clipped label |
| T25 | invisible | `src/renderer/pages/shipyards.vue:214` | native `title` on the "·" cell | "Outside the size window: clear the filter to price it, or pick the two classes above." | SH3 | no | the dot has no other explanation |
| T26 | invisible | `src/renderer/pages/shipyards.vue:215` | `:title` and `:aria-label` on every priced cell button | "<source> to <target>: N BP, N% of …'s cost, …; N yards take …, N would take it after a retool" | SH3 | no (aria-label gives it to screen readers) | the only place the refit cost in BP appears in the matrix |
| T27 | duplicate | `src/renderer/pages/shipyards.vue:228` | `:title="describeResult(...)"` on an unpriced cell | the Unavailable mark text | SH3 | no | the dash also carries a mark |
| T28 | name | `src/renderer/pages/shipyards.vue:245` | `title` and `aria-label` on the Swap button | "Swap the two classes" | SH4 | no (aria-label gives the name) | icon-only control |
| T29 | name | `src/renderer/pages/shipyards.vue:428` | `title` and `aria-label` on the eye button | "Show this refit above" | SH6 | no (aria-label gives the name) | icon-only control |
| T30 | name | `src/renderer/components/page/PageLink.vue:3` | `title` and `aria-label` of every `page-link` (22 mount sites in E) | "<page>: <name>" | all panels with links | no (aria-label gives the name) | shared icon-only link component |
| T31 | invisible | `src/renderer/components/page/ProvenanceMark.vue:2` | native `title` and `aria-label` on a non-focusable `role="img"` span, one per `provenance-mark` (146 mount sites in E) | status, rule note and assumptions of the figure | all panels | no (hover only for a sighted keyboard user; aria-label gives it to screen readers) | shared; the foundation repair changes the component; carries the reversed `production.shipyardUpgradeRate` note (wrong strings) |

### 7.3 Surfaces invisible without hover (named)

- **T1** native `title` on a warning icon — `src/renderer/pages/propulsion.vue:153` — "The save stores N km/s for this class.". Panel: PR1. Non-focusable icon; the only statement of a stored-versus-rule speed difference; operational.
- **T2** tile `title` (rendered by shared `StatTiles`) — `src/renderer/pages/propulsion.vue:1253` — "<cheapest value>. <full rule text of the cost mark>". Panel: PR0 tiles. The visible note says "cost estimated"; the rule text is hover-only.
- **T5** native `title` on the Min and Max toggle buttons — `src/renderer/components/planner/MissionBriefPanel.vue:74` — "Smaller first" and "Larger first". Panel: PR7. Visible text is only "Min" and "Max"; the direction word is hover-only.
- **T7** `v-tooltip` on an info icon beside each input row label — `src/renderer/components/missiles/MissileCompareTable.vue:33-38` — 20 input-row hints (`INPUT_ROWS`). Panel: MD3. Activator is a non-focusable span: no keyboard route.
- **T8** `v-tooltip` on an info icon beside each figure row label — `src/renderer/components/missiles/MissileCompareTable.vue:57-62` — 13 figure-row hints (`FIGURE_ROWS`). Panel: MD3. Same; the 13 `precision` lines under the labels are visible.
- **T9** native `title` on the Jammer field (missile target only) — `src/renderer/pages/sensors.vue:43` — "A missile target takes no jammer, for the search sensor or the missile fire control. The figure is kept for a ship target.". Panel: SE0 (toolbar). The chip "Not applied" is the visible part; the reason is hover-only.
- **T10** native `title` on the Tech button icon — `src/renderer/components/sensors/SensorTechLevels.vue:4` — "A hypothetical level is in use". Panel: SE0 (Tech menu). The only own indicator of the button; operational.
- **T11** native `title` on a warning icon (cross-section) — `src/renderer/pages/sensors.vue:161` — "The save stores X for the cross-section of this class and the rule gives Y.". Panel: SE2. Non-focusable icon; operational data-quality notice.
- **T12** native `title` on a warning icon (thermal at full speed) — `src/renderer/pages/sensors.vue:167` — "The save stores X for the thermal signature of this class and the rule gives Y.". Panel: SE2. Same; shown for the full-speed column only.
- **T13** native `title` on the EM active figure (plain span, no icon) — `src/renderer/pages/sensors.vue:171` — "<sensor>: <value>; …" or "The class has no active sensor.". Panel: SE2. Not even an icon; the per-sensor figures are invisible without a pointer.
- **T16** native `title` on the "Ship-based" chip — `src/renderer/pages/shipyards.vue:33` — "The yard belongs to a ship and cannot be modified". Panel: SH1. The same fact is visible only inside the expanded row.
- **T17** native `title` on "Not needed" (Yards) — `src/renderer/pages/shipyards.vue:45` — "A light yard lists the classes that fit it, with no tooling". Panel: SH1. Plain text, no icon; asserted by `scripts/check-shipyard-growth.js`.
- **T18** native `title` on "Not needed" (Yards for a class) — `src/renderer/pages/shipyards.vue:374` — same text. Panel: SH5. Duplicate site.
- **T19** native `title` on the "Obsolete" chip — `src/renderer/pages/shipyards.vue:50` — "The class is marked obsolete". Panel: SH1. The chip word has no visible meaning.
- **T20** `:title` on the "(1 of N left)" span — `src/renderer/pages/shipyards.vue:59` — "The count is the N ships the task still builds, this one included: …". Panel: SH1 (table). Plain span, no icon.
- **T21** `:title` on the "1 of N left" caption — `src/renderer/pages/shipyards.vue:94` — same text. Panel: SH1 (expanded Tasks). Duplicate site.
- **T25** native `title` on the "·" cell — `src/renderer/pages/shipyards.vue:214` — "Outside the size window: clear the filter to price it, or pick the two classes above.". Panel: SH3. The dot has no other explanation.
- **T26** `:title` and `:aria-label` on every priced cell button — `src/renderer/pages/shipyards.vue:215` — "<source> to <target>: N BP, N% of …'s cost, …; N yards take …, N would take it after a retool". Panel: SH3. The only place the refit cost in BP appears in the matrix.
- **T31** native `title` and `aria-label` on a non-focusable `role="img"` span, one per `provenance-mark` (146 mount sites in E) — `src/renderer/components/page/ProvenanceMark.vue:2` — status, rule note and assumptions of the figure. Panel: all panels. Shared; the foundation repair changes the component; carries the reversed `production.shipyardUpgradeRate` note (wrong strings).

Two further gaps are not a `title`: the passive-range chart draws only the strongest 8 sensors of each kind (`MAX_SENSOR_SERIES`, `src/renderer/pages/sensors.vue:662`) and the panel renders no cue for the ones left out (the computed `hidden` count is never shown there; the Range curve renders its own note at `src/renderer/pages/sensors.vue:342`); and the row tint `is-current-level` is colour only in Thermal reduction (`src/renderer/pages/sensors.vue:295`, with a "Current" chip at `:296`), Hardening and ECCM (`:428`) and Multipliers (`:552`, with a "Sized" chip at `:553`).

### 7.4 The 33 missile row hints (`v-tooltip`, hover-only)

Both activators are a non-focusable `span` with an info icon (`src/renderer/components/missiles/MissileCompareTable.vue:35,59`), so no keyboard route exists. The strings are generated in `INPUT_ROWS` and `FIGURE_ROWS` (`src/renderer/utilities/missile-designer.js:193-230`). Verdict is the check against code; the 13 `precision` lines under the figure labels are visible text.

| Row | Line | Label | Hint | Precision line (visible) | Verdict and evidence |
|---|---|---|---|---|---|
| input `engines` | `src/renderer/utilities/missile-designer.js:194` | Engines | The number of engines of the missile. A missile with none has no speed. | — | Correct as a rule. The "no speed" case displays as 0 km/s and 1 s, not as unavailable (question 3). (`src/renderer/utilities/design-rules.js:641`) |
| input `engineMsp` | `src/renderer/utilities/missile-designer.js:195` | Engine size, each | The size of one engine. The engines together are counted to 4 decimals. | — | Correct: the engine MSP is summed over the count and rounded to 4 decimals. (`src/renderer/utilities/design-rules.js:641`) |
| input `thrust` | `src/renderer/utilities/missile-designer.js:196` | Missile thrust modifier | The thrust modifier the missile engine is designed at. A ship engine's thrust limits do not apply to it. | — | Correct: the missile engine takes the thrust modifier freely; the page offers no ship thrust line. (`src/renderer/utilities/design-rules.js:534`) |
| input `maxThrust` | `src/renderer/utilities/missile-designer.js:197` | Greatest thrust modifier | The race's greatest thrust modifier (tech type 130): above it the fuel use of a missile engine is boosted. For a saved design it is the level that reproduces its stored fuel use. | — | WRONG FORM: names an internal tech type id ("tech type 130"); the rest is correct (boost slope 4, a saved design takes the level that reproduces its stored fuel use). (`src/renderer/utilities/design-rules.js:534`) |
| input `overboost` | `src/renderer/utilities/missile-designer.js:198` | Overboost fuel multiplier | The fuel use at the thrust over the fuel use with no overboost: 1 at or below the greatest thrust modifier. | — | Correct: 1 at or below the greatest thrust modifier. (`src/renderer/utilities/design-rules.js:534`) |
| input `fuelMsp` | `src/renderer/utilities/missile-designer.js:199` | Fuel | The size allotted to fuel: 2,500 litres to the MSP, the litres cut to a whole number. | — | Correct: 2,500 litres to the MSP, the litres cut to a whole number. (`src/renderer/utilities/design-rules.js:482`) |
| input `warheadMsp` | `src/renderer/utilities/missile-designer.js:200` | Warhead | The size allotted to the warhead. | — | Correct (label only). (`src/renderer/utilities/design-rules.js:546`) |
| input `warheads` | `src/renderer/utilities/missile-designer.js:201` | Warheads | Each warhead after the first adds 0.1 MSP to the size and cost. | — | Correct: each extra warhead adds 0.1 MSP, 0.1 BP and 0.1 Tritanium. (`src/renderer/utilities/design-rules.js:498`) |
| input `decoys` | `src/renderer/utilities/missile-designer.js:202` | ECM decoys | Each decoy adds 0.5 MSP. | — | Correct for the size (0.5 MSP each); the cost (1 BP and 1 Corbomite each) is not stated. (`src/renderer/utilities/design-rules.js:499`) |
| input `activeMsp` | `src/renderer/utilities/missile-designer.js:203` | Active sensor | The size allotted to an active sensor. Under 0.25 MSP a sensor has no strength. | — | Correct: under 0.25 MSP a sensor has no strength. (`src/renderer/utilities/design-rules.js:486`) |
| input `thermalMsp` | `src/renderer/utilities/missile-designer.js:204` | Thermal sensor | The size allotted to a thermal sensor. | — | Correct (label only). (`src/renderer/utilities/design-rules.js:486`) |
| input `emMsp` | `src/renderer/utilities/missile-designer.js:205` | EM sensor | The size allotted to an EM sensor. | — | Correct (label only). (`src/renderer/utilities/design-rules.js:486`) |
| input `geoMsp` | `src/renderer/utilities/missile-designer.js:206` | Geo sensor | The size allotted to a geo sensor. | — | Correct (label only). (`src/renderer/utilities/design-rules.js:486`) |
| input `resolution` | `src/renderer/utilities/missile-designer.js:207` | Sensor resolution | The resolution of the active sensor, which sets its range. | — | Correct (label only). (`src/renderer/utilities/design-rules.js:641`) |
| input `sizeLimit` | `src/renderer/utilities/missile-designer.js:208` | Size limit | The designer's limit on the missile's size, 0 for none. A save does not store it. | — | Correct: no size-limit column exists in the missile table of the save export (`.github/exports/FCT_MissileType.csv` header). (`src/renderer/utilities/design-rules.js:614`) |
| input `eccm` | `src/renderer/utilities/missile-designer.js:209` | ECCM | The ECCM level of the missile, 0.25 MSP. | — | Correct: 0.25 MSP once the level is above 0. (`src/renderer/utilities/design-rules.js:491`) |
| input `terminal` | `src/renderer/utilities/missile-designer.js:210` | Terminal guidance | The multiplier on the hit chance, 0.25 MSP; 1 for none. | — | Correct: 0.25 MSP once the multiplier is above 1. (`src/renderer/utilities/design-rules.js:492`) |
| input `retarget` | `src/renderer/utilities/missile-designer.js:211` | Retargeting | Retargeting, 0.5 MSP at level 1. A higher level has no saved design to check its size and cost against. | — | IMPRECISE: 0.5 MSP is charged at every level above 0; the 0.5 BP and 0.5 Uridium are set only at level 1 and are 0 above it, because no saved design validates a higher level (`VALIDATED_RETARGETING` 1). (`src/renderer/utilities/design-rules.js:493`) |
| input `lurker` | `src/renderer/utilities/missile-designer.js:212` | Lurker | A lurking missile holds its place until a sensor sees a target. It adds 0.5 MSP, 0.5 BP and 0.5 Boronide. | — | UNVERIFIED claim: 0.5 MSP, 0.5 BP and 0.5 Boronide are correct; "holds its place until a sensor sees a target" is game behaviour the code does not model (the code comment says a lurker "stays dormant where it is launched or deployed"). Question 5. (`src/renderer/utilities/design-rules.js:495`) |
| input `laser` | `src/renderer/utilities/missile-designer.js:213` | Laser warhead | A laser warhead keeps the share of the strength its efficiency gives, 0.25 MSP. | — | Correct: 0.25 MSP and the efficiency share of the strength. (`src/renderer/utilities/design-rules.js:497`) |
| figure `sizeSum` | `src/renderer/utilities/missile-designer.js:217` | Size sum | The full sum of the sizes of every part. The stored size is this sum, raised to the floor or cut to the limit. | The contributions added up, each to 4 decimals, before the size floor of 1 MSP and the size limit. | Correct: the stored size is this sum clamped to the floor and the limit. (`src/renderer/utilities/design-rules.js:614`) |
| figure `size` | `src/renderer/utilities/missile-designer.js:218` | Size | The missile's size in MSP, HS and tons. | The sum, not below 1 MSP (5 for a ship decoy) and not above the size limit. | Correct (label only). (`src/renderer/utilities/design-rules.js:614`) |
| figure `speed` | `src/renderer/utilities/missile-designer.js:219` | Speed | The speed of the missile at full power. | Engine power over the size in HS, times 1,000, to 0.1 km/s (half to even), never over 270,000. | Correct: precision line matches 0.1 km/s half to even and the 270,000 cap. (`src/renderer/utilities/design-rules.js:483`) |
| figure `maxRange` | `src/renderer/utilities/missile-designer.js:220` | Range | The distance the fuel carries the missile. | The speed times the endurance, not rounded. | Correct: speed times endurance, not rounded. With no engine the figure is 0 (question 3). (`src/renderer/utilities/design-rules.js:641`) |
| figure `endurance` | `src/renderer/utilities/missile-designer.js:221` | Endurance | The seconds the fuel lasts at full power. | The fuel over the burn per hour, in seconds, to 0.1 s (half to even). | Correct: fuel over burn per hour, in seconds, 0.1 s half to even. With no engine the figure is 1 s (question 3). (`src/renderer/utilities/design-rules.js:641`) |
| figure `fuelRequired` | `src/renderer/utilities/missile-designer.js:222` | Fuel | The litres of fuel the missile carries. | 2,500 litres to the MSP, cut down to a whole litre. | Correct for the first stage; the code adds the fuel of every second stage (`stage.fuelRequired * stages`), which neither the hint nor the precision line states. (`src/renderer/utilities/design-rules.js:641`) |
| figure `damage` | `src/renderer/utilities/missile-designer.js:223` | Warhead damage | The strength of the warhead. | The warhead MSP times the warhead tech, to 3 decimals (a laser warhead keeps its efficiency share). | Correct; the radiation multiplier that divides the strength is not named. (`src/renderer/utilities/design-rules.js:546`) |
| figure `sensorRange` | `src/renderer/utilities/missile-designer.js:224` | Active sensor range | How far the missile's own active sensor sees. | From the sensor strength, the EM sensitivity and the resolution, to a whole km. | Correct (label only). (`src/renderer/utilities/design-rules.js:572`) |
| figure `signature` | `src/renderer/utilities/missile-designer.js:225` | Signature | The size another active sensor sees the missile by. | The size over 20 MSP, never below 0.3 HS. | Correct: size over 20 MSP, floor 0.3 HS. (`src/renderer/utilities/design-rules.js:1191`) |
| figure `reach` | `src/renderer/utilities/missile-designer.js:226` | Sensor reach against the target | The range at which the missile's own active sensor sees a target of the signature entered above. | The sensor range cut by the square of the target's signature over the sensor's resolution when the target is under it. | Correct: the resolution factor applies when the target is under the resolution. (`src/renderer/utilities/design-rules.js:1185`) |
| figure `cost` | `src/renderer/utilities/missile-designer.js:227` | Cost | The build cost of the missile. | The contributions added up, each to 3 or 4 decimals. | Rounding wording ("3 or 4 decimals") not re-read. (`src/renderer/utilities/design-rules.js:641`) |
| figure `hitChance` | `src/renderer/utilities/missile-designer.js:228` | Hit chance | The shared combat hit chance, limited to 100. | The capped chance of one warhead against the target speed, jammer and modifier of the scenario. | Cap of 100 not re-read in the hit-chance module. (`src/renderer/utilities/missile-hit.js`) |
| figure `planner` | `src/renderer/utilities/missile-designer.js:229` | PLANNER_FIGURE | PLANNER_FIGURE_HINT | PLANNER_FIGURE_FORMULA | Correct and required to stay visible: it labels the figure a planner figure, not a game statistic (rule `missileDesigner.plannerFigure`, assumed). (`src/renderer/utilities/missile-designer.js:29`) |

## 8. Strings judged wrong, imprecise or unverified

### 8.1 Footer sentences

3 wrong, 11 partly wrong, 2 imprecise. Each entry gives the sentence, what the code does and the rewrite the evidence supports. "Partly wrong" entries keep their other dispositions for the sentence parts that are right.

#### Wrong (the whole sentence)

- **`MD7.5`** `DEL` Sensor sizing for the target — "Each row sizes the search sensor and the missile fire control at one resolution, from the sensor tech levels the Tech menu above holds."
  - Verdict: delete as wrong: this page has no Tech menu
  - Evidence: The Tech menu belongs to the Sensors page (`SensorTechLevels`, `src/renderer/components/sensors/SensorTechLevels.vue`); this page's tech is the Tech levels panel above and carries no sensor lines (see sentence 3). Replace with the visible "Tech in effect" line.
- **`SH3.11`** `DEL` Refit matrix (view: Refits) — "A check mark means a yard tooled for the source builds or refits to the target without retooling."
  - Verdict: delete as wrong: no check mark exists in the matrix
  - Evidence: the cell template holds only the wrench and tools icons (`src/renderer/pages/shipyards.vue:224-225`); `mdi-check-circle` appears only for the status "Can take it" in the yards table (`src/renderer/pages/shipyards.vue:510`) and for "Agrees" in the running table (`src/renderer/pages/shipyards.vue:437`). The related fact (a yard tooled for the source builds or refits to the target without retooling) is stated by the Status column of the Yards panel. Correct as a rule (`noRetoolCheck`, `src/renderer/utilities/refits.js:359`), wrong as a description of the matrix.
- **`SH5.4`** `DEL` Yards for the selected refit or for a class (views: Refits and Class to yards) — "A yard with no tooled class takes the class it is tooled for at once and free."
  - Verdict: delete as wrong: a yard with no tooled class is not tooled for any class
  - Evidence: the code puts such a yard in state `retool` with "The yard has no tooled class: assigning one is free and immediate" (`src/renderer/utilities/refits.js:558`), and the Retool column shows "At once". Rewrite: a yard with no tooled class can be given any class at once and free (the Status column reads Retool first, the Retool column At once).

#### Partly wrong

- **`PR2.3`** `CB+SV+DEL` Trade-off — "Every set already meets the speed and range targets, so the range column mostly shows the rounding of whole tanks."
  - Verdict: CB: purpose of range column; DEL partly wrong: "the range column mostly shows the rounding of whole tanks" is true only for a Range goal; SV-class caveat only when range is the goal
  - Evidence: Correct only for a Range goal: with an Endurance goal the range is a by-product of burn, not tank rounding (`src/renderer/utilities/design-search.js:426-441` for an Endurance goal, 442-481 for a Range goal), and with no goal no tanks are sized and range is unavailable (`src/renderer/utilities/design-search.js:423,501` range 0 km, provenance unavailable, `src/renderer/pages/propulsion.vue:565-584`). Reword to say it holds for a Range goal; stage 2 selector on `rangeMode`.
- **`PR2.4`** `CD+DEL` Trade-off — "The table lists the same sets for reading off exact figures, with the saved class first, and the mark beside each figure keeps its status: a saved class's figures are observed, a designed set's BP is an estimate."
  - Verdict: CD: table lists same sets; DEL partly wrong: "a saved class's figures are observed" holds only for the figures marked Confirmed
  - Evidence: Confirmed is defined as "Observed in the save, or reproduced exactly by a rule checked against saved data" (`src/renderer/utilities/provenance.js:20`), so "observed" is a vocabulary term and the sentence is right only where the mark is Confirmed; the saved row's endurance is Assumed (`src/renderer/pages/propulsion.vue:565-584`) and its speed Estimated when the save stores another speed (`src/renderer/pages/propulsion.vue:552-563`); the BP is Confirmed (`src/renderer/utilities/design-rules.js:1601-1606`); a designed set's BP is Estimated (`src/renderer/utilities/design-rules.js:1610-1617`). Rewrite as: the saved class's speed, range and BP are marked Confirmed when the save and the rule agree; a designed set's BP is marked Estimated.
- **`PR6.4`** `CD+DEL` Jump drive — "Its cost is S over the efficiency, times the squadron size and radius cost multipliers, times 5; its crew is twice its size, rounded; its HTK is the square root of its size, cut to a whole number."
  - Verdict: CD: cost; DEL partly wrong: crew and HTK
  - Evidence: Cost is `S / efficiency × sizeCost × radiusCost × 5` with S the size designed for (`src/renderer/utilities/design-rules.js:204`). Crew and HTK are computed from the military-equivalent size before the commercial fivefold (`crew: roundHalfEven(sizeHS * 2)`, `htk: floorExact(sqrt(sizeHS))`, `src/renderer/utilities/design-rules.js:205-206` against the commercial `sizeHS` at :202), so for a commercial drive they are not twice and not the root of the displayed size. Rewrite per drive kind.
- **`PR6.7`** `CD+DEL` Jump drive — "It uses the race's highest efficiency tech and the default squadron size and radius techs, whatever else the race has researched, and it leaves the armour as it is."
  - Verdict: CD: default squadron techs and armour; DEL partly wrong: "highest efficiency tech"
  - Evidence: Squadron size and radius use the fixed techs 819 and 827 (`src/renderer/utilities/design-rules.js:18-19`; `src/renderer/pages/propulsion.vue:1175-1176`). The efficiency level is the Tech-menu line's level: by default the game's pick, the researched level that cost the most to develop, which is not defined as the highest efficiency (`src/renderer/utilities/race-tech.js:143-144`), and the player can pick a lower or a hypothetical level (`src/renderer/pages/propulsion.vue:822-824`). Armour left as it is: rule note (`src/renderer/utilities/design-rules.js:1573-1579`). Rewrite as: the efficiency level chosen in the Tech menu.
- **`MD7.3`** `CB+DEL` Sensor sizing for the target — "The range and the jammer start from the baseline and the launcher card and can be changed here without changing them there, and the tech levels in effect are those chosen above."
  - Verdict: CB: range and jammer prefill; DEL: "the tech levels in effect are those chosen above"
  - Evidence: `embedSizing` takes the baseline's range and the launcher's jammer when the fields are blank (`src/renderer/pages/missile-designer.vue:422-427`). The tech is `sensorTechOf(tech, techResolution)` (`src/renderer/pages/missile-designer.vue:399,439-441`): it reads the sensor tech lines (strength, EM, ECCM, hardening; `src/renderer/utilities/sensor-planner.js:63-74`), none of which this page's Tech levels panel offers (`DESIGN_LINES`, `src/renderer/utilities/missile-designer.js:82`). The level is the game's pick, or a hypothetical level kept in the scenario record. Rewrite per the "Tech in effect" line.
- **`SE1.4`** `CD+DEL` Missile from the Missile Designer (handover) — "A candidate, a hypothetical or typed tech level, or a saved missile that changed since is marked assumed in every figure the target feeds."
  - Verdict: CD: the statuses; DEL partly wrong: "A candidate … is marked assumed"
  - Evidence: Only a hypothetical or typed (manual) source, a changed saved missile, an unusable tech level or a researched-tech candidate with no named tech level is Assumed (`weakened`, `src/renderer/utilities/planner-links.js:191`). A candidate on researched tech whose link names usable levels keeps the detection rule's own status with its note. Rewrite as: figures are Assumed for a candidate on hypothetical or typed tech, for a saved missile that changed since the link was made, and for a tech level that cannot be used.
- **`SE1.8`** `CB+DEL` Missile from the Missile Designer (handover) — "Editing a sizing input ends the handover."
  - Verdict: CB: what ends the handover; DEL partly wrong: "Editing a sizing input ends the handover" is overbroad
  - Evidence: `handoffHeld` compares the mode, the target kind, the missile size, the wanted range and the resolution only when the link carried one (`src/renderer/pages/sensors.vue:1279`); the jammer and the tech levels are not compared. Rewrite: editing the mode, target kind, missile size, wanted range or a carried resolution ends it.
- **`SE10.6`** `CB+DEL` Existing designs — "The links open the design in Designed Tech and its research in the Tech Tree."
  - Verdict: CB: the Designed Tech link; DEL partly wrong: "and its research in the Tech Tree"
  - Evidence: the panel renders `linkTo.designedTech({ design })` alone (`src/renderer/pages/sensors.vue:451`); there is no Tech Tree link in this panel (`linkTo.techTree` appears only in the handover and Thermal reduction panels). Keep "The link opens the design in Designed Tech" as card body.
- **`SE13.3`** `CD+DEL+SV` Multipliers (beam mode) — "A row whose range multiplier takes the range past the cap of 1,400,000 km is flagged: the range stays at the cap and the rest of the multiplier only adds size and cost."
  - Verdict: CD: derivation; DEL partly wrong: "the rest of the multiplier only adds size and cost"; SV: the Capped caption stays
  - Evidence: `beamFireControlDesign`: uridium and cost use the capped `rangeKm`, so a wasted multiplier adds no cost or minerals; size (`roundedSizeHS = rangeMultiplier × trackingMultiplier / 2 × weaponNumber`) and crew do grow (`src/renderer/utilities/design-rules.js:1231`). Rewrite: the range stays at the cap and the extra multiplier only adds size and crew.
- **`SH3.2`** `CB+DEL` Refit matrix (view: Refits) — "Each cell shows the time and cost of refitting a ship of the row's class into the column's class, and how many yards can take it or be retooled for it."
  - Verdict: CB: what a cell is; DEL partly wrong: "the time and cost"
  - Evidence: the cell shows time, S and T percentages and the two yard counts; the cost in BP is only in the hover title (`src/renderer/pages/shipyards.vue:215`). Rewrite: each cell shows the time, the refit's cost as a share of each class's cost, and how many yards can take it or be retooled for it; the cost in BP appears in the cell's label.
- **`SH5.3`** `CB+DEL` Yards for the selected refit or for a class (views: Refits and Class to yards) — "A yard takes the class it is tooled for without a retool; another class needs one, and a class that is obsolete, a shipping line's, has prototype components or is larger than the capacity cannot be taken at all (a commercial yard takes a commercial class only)."
  - Verdict: CB: tooled class needs no retool, another class needs one; DEL partly wrong: "cannot be taken at all"
  - Evidence: for the class a yard is tooled for the obsolete, shipping-line, size and commercial blockers become a note ("The class is offered because the yard is tooled for it, whatever its other flags", `hard` becomes `notes`), while a prototype component still blocks (`src/renderer/utilities/refits.js:515-517,549`). Only another class is refused by those flags. Rewrite: another class needs a retool, and a class that is obsolete, a shipping line's, larger than the capacity (or not commercial at a commercial yard) is refused; a yard tooled for such a class keeps it with a note; a class with prototype components is always refused.

#### Imprecise (wording only)

- **`SH4.2`** `CD+DEL` Selected refit (view: Refits) — "The cost is the added components' cost times 1.2 plus the size change (the difference in size over the source class's size)."
  - Verdict: CD: arithmetic; DEL partly imprecise: "times 1.2 plus the size change"
  - Evidence: `total = added × (1 + 0.2 + |target size − source size| / source size)` (`src/renderer/utilities/refits.js:320`); the size change is a share of the added cost, as the visible row label says, and a smaller target also pays it (absolute difference). Rewrite: the cost is the added components' cost times 1.2 plus a further share of it equal to the size difference over the source class's size. SHARED:refit-cost.
- **`SH6.2`** `CB+DEL` Running refits and retools (views: Refits and Class to yards) — "The time left is the one the Production Recap shows: the stored cost not yet done over the colony's shipyard rate for the task."
  - Verdict: CB: time source; DEL imprecise for a retool
  - Evidence: `taskFinish` (refits: build points over every hull, `src/renderer/utilities/shipyard-growth.js:261`) and `shipyardFinish` (a retool's remaining points are shared among the yard's slipways, `divisor: Slipways`, `src/renderer/utilities/production.js:1113`). Rewrite: a refit's time left is the Recap's over every ship the task still builds; a retool's is shared among the yard's slipways.

### 8.2 Other strings

1. **Missile row hint, Greatest thrust modifier** (wrong form) — `src/renderer/utilities/missile-designer.js:197`: names an internal tech type id ("tech type 130"), which the identifier policy forbids in reader copy. Rewrite without the id; the boost rule itself is right.
2. **Missile row hint, Retargeting** (imprecise) — `src/renderer/utilities/missile-designer.js:211`: "0.5 MSP at level 1" understates: 0.5 MSP is charged at every level above 0, while the 0.5 BP and 0.5 Uridium are set only at level 1 and are 0 above it because no saved design validates a higher level (`VALIDATED_RETARGETING` 1, `src/renderer/utilities/design-rules.js:506`).
3. **Missile row hint, Lurker** (unverified) — `src/renderer/utilities/missile-designer.js:212`: "holds its place until a sensor sees a target" is game behaviour no code or export settles (question 5); the 0.5 MSP, 0.5 BP and 0.5 Boronide are right.
4. **Registry note of rule `production.shipyardUpgradeRate`, shown by every mark in Yard growth and Shipyards** (wrong) — `src/renderer/utilities/production.js:110`: says "a tenth of it at a military yard"; the code applies the tenth to every yard that is not naval or light, that is commercial and repair yards (`isFullCapacityYard`, `src/renderer/utilities/production.js:1074`; `src/renderer/utilities/shipyard-types.js:8`). The note is the reverse of the rule. It is not under slice E files, so it needs an owner.
5. **data-summary of Propulsion sets** (imprecise) — `src/renderer/pages/propulsion.vue:124`: calls the table a ranking by share where the order is share, then cost, then speed (`ranksAhead`, `src/renderer/utilities/design-search.js:138-148`).

### 8.3 Claims no code settles (`UNVERIFIED`)

- `SE2.7` "The EM figure assumes shields at full strength and the thermal figure comes from the class's engines at the chosen share, so shields below full strength, damaged engines, overhaul, towing and nebulae change the real figures; a hypothetical cloak is not sized here." — The assumption list names shields at full strength, damaged engines, towing (`src/renderer/utilities/design-rules.js:1550` and the thermal note at :1509); nothing in the app models overhaul or nebulae, so those two are game-rule claims no code settles (question). A hypothetical cloak is not sized here: `crossSectionOf` reads only the class's cloaks. Correct for the rest. (question 13)
- Missile hint Lurker — see 8.2 item 3 (question 5).

## 9. Questions the code could not settle

1. **Ownership of the Mission brief panel.** `src/renderer/components/planner/MissionBriefPanel.vue` is listed under slice A in `briefs/slices.md` and under slice E in `dispatch/E.md`. Only `/propulsion` renders it (`src/renderer/pages/propulsion.vue:238`), so this inventory treats it as `propulsion.mission-brief` and E would own the anchor and the cards. Confirm E, or hand the block PR7 to A.
2. **The shared pair-sizing table.** `ActiveSizingPanel` is rendered on `/missile-designer` (panel MD7), on `/sensors` in Sizing (SE6) and again nested in Saved pair (SE8). The plan here is no anchor in the component and a container id per page (`missile-designer.sensor-sizing`, `sensors.active-sizing`); the nested copy in Saved pair gets none. Under panel scoping the column and flag explanations (SHARED:active-sizing-table) have one authoritative home only on `/sensors`. Which panel carries it, and does `/missile-designer` link to it or repeat it? `pending design`.
3. **A missile with no engine.** `missileAccounting` returns an endurance of 1 s when the engine power is 0 and a speed of 0 (`src/renderer/utilities/design-rules.js:730`, `enginePower > 0 ? … : 1`), and the Comparison shows both as figures, with a range of 0. The Engines hint says "A missile with none has no speed". The never-0 rule is for unknown figures; is a displayed 1 s endurance for an engineless missile intended, or should these cells read unavailable?
4. **The Trade-off panel with a range metric and no fuel target.** With the Range metric chosen and no range or endurance target, no set carries fuel, so range is unavailable for every set: the chart draws no points and the table shows dashes with their Unavailable marks, and the panel says nothing (it prints "No sets to compare yet." only when there are no rows and no saved class, `src/renderer/pages/propulsion.vue:255`). Does the Trade-off need its own empty state for this case, and what should it say? `pending design`.
5. **The Lurker hint.** "A lurking missile holds its place until a sensor sees a target" is a claim about game behaviour. The code comment says only that a lurker "stays dormant where it is launched or deployed" (`src/renderer/utilities/design-rules.js:494`); the export has a `Lurker` column but no behaviour. No code or export settles the wording.
6. **Hypothetical sensor tech shared across pages.** MD7 sentences 3 and 5 are wrong because `/missile-designer` has no Tech menu, yet its Sensor sizing reads `sensorTechOf(tech, techResolution)` (`src/renderer/pages/missile-designer.vue:399`). Both pages save a chosen level to one scenario record of kind `planner.techChoice`, scoped by campaign, branch, race and game time and not by page (`src/renderer/utilities/tech-scenarios.js:14,355`; `src/renderer/mixins/tech-levels.js:146`; read by the designer at `src/renderer/pages/missile-designer.vue:377-383`). A hypothetical sensor level chosen on `/sensors` can therefore change the `/missile-designer` sizing, and neither page says so. Is that intended, and which panel carries the explanation? `pending design`.
7. **A visible Estimated mark on the jump drive panel.** `design.selfJumpDrive` is Estimated but the Jump drive table renders no mark for it. Is the missing mark a defect (a visible estimate label that never renders) or intended?
8. **The speed-mismatch warning on Propulsion sets.** A native `title` on a non-focusable icon (`src/renderer/pages/propulsion.vue:153`) is the only place a stored-versus-rule speed difference is stated. Must it become visible text beside the figure or a focusable marker? `pending design`.
9. **The hypothetical indicator on the Tech button of /sensors.** The icon with `title="A hypothetical level is in use"` is the button's only own hypothetical cue; the page alert covers only the lines of the open mode (`hypotheticalNotice`). A hypothetical level in another mode's lines is therefore invisible on the button when the user is in a different mode. Is that acceptable?
10. **Two sources for the shipyard operations factor.** Yard growth and the add-slipway price read the lowest multiplier among the Shipyard Operations levels the race holds (`shipyardOperations`, `src/renderer/utilities/shipyard-growth.js:110`); the retool cost, the running-retool check and Platform paths read the colony's production modifier `ShipyardOperations`, loaded from `FCT_Race.ShipyardOperations` (`src/renderer/pages/shipyards.vue:1421`, `src/renderer/mixins/production-modifiers.js:79`). The footers call both "the race's shipyard operations". Do the stored column and the lowest held level always agree? The code does not settle it.
11. **Panels that need page or neighbour context.** The cross-panel dependencies table in section 6 lists every panel whose explanation cannot stand alone (a selected set, a proposed pair, a picked refit pair, a toolbar field). Where a panel mounted alone would lack its inputs, this inventory only records the dependency; it does not choose a home (the owner's panel-scoped direction). The decision belongs to the design review.
12. **The section navigator summaries.** The 37 `data-summary` strings feed the SectionNav flyout (`src/renderer/components/page/SectionNav.vue:83`). Do they stay as the panel description once sections are composable (AE-163), or do they move into the guide? They are counted here, not dispositioned.
13. **"Overhaul" and "nebulae" in Signatures.** Sentence SE2.7 names overhaul and nebulae as changes to the real thermal and EM figures. The assumption lists in the rules name damaged engines, towing and shields below full strength (`src/renderer/utilities/design-rules.js:1509-1550`); nothing in the application models overhaul or nebulae, so those two are game-rule claims no code settles.
14. **The Refits matrix cell cost.** The footer says each cell shows the cost; the cell shows only time, S and T shares and yard counts, and the BP figure is in the hover title. Should the BP figure become visible in the cell (it is the primary figure of the matrix) or stay in a per-cell label? `pending design`.

## 10. Check scripts that read the legacy copy (stage 2 retargets)

Scripts that assert on footer text, `title` strings or `data-summary` and would fail when the copy moves. `scripts/check-glossary.js` and `scripts/check-help-coverage.js` were not run in this stage.

- `scripts/check-shipyard-growth.js` — reads `.panel-foot` text (`:252`); asserts the Growth foot contains "A commercial or repair yard pays a tenth." (`:1027-1030`); mutation tests replace template text, including the "Not needed" title (`:1607-1608,1656`); about 13 `title` lines and 15 `includes(...)` checks. The reversed registry note (section 8.2 item 4) and this sentence are asserted together.
- `scripts/check-platform-paths.js` — reads the footer by regex (`:963`) and requires phrases such as "one task for each" and "station project" (about `:971`); voice check on the footer.
- `scripts/check-sensor-modes.js` — reads the Jammer input `title` attribute (`:705`); reads the sensors `data-summary` through SectionNav (`VOICE_PAGE` and `VOICE_SUMMARY`, about `:974`).
- `scripts/check-race-tech.js` — reads the propulsion tile `title` and requires the hypothetical prefix (`:667`).
- `scripts/check-planner-links.js` — reads the `/sensors`, `/missile-designer` and `MissileCompareTable` templates as text (`:203-206`).
- `scripts/check-mission-briefs.js` — compiles `MissionBriefPanel.vue` (`:1170-1189`).
- `scripts/check-missile-designer.js` — checks each row `hint` is a non-empty string (`:242`); the planner row hint must contain "planner figure" and "not a game statistic" (`:492-497`).

## 11. Shared-component change requests for root

These sit outside the four routes' own files, so they are requests, not edits.

- **`ProvenanceMark`** (`src/renderer/components/page/ProvenanceMark.vue:2`): a non-focusable `span` with `role="img"`, a native `title` and an `aria-label`, so the status and rule note are hover-only for a sighted keyboard user. The foundation repair changes this component; 146 template sites in the four routes depend on it.
- **Inline marks inside shipyard footers.** Six footers end with or contain a `provenance-mark rule="…"` that follows a sentence without belonging to it (the mark follows the sentence named below, and `SH1.9`'s mark follows the Obsolete sentence while naming the add-slipway price rule that `SH1.7` states). The footer text moves with its dispositions, so each mark must be re-homed beside the figure it qualifies: `shipyardGrowth.slipwayPrice` (SH1.9), `shipyardGrowth.operations` (SH2.8), `refit.cost` (SH4.4), `refit.yardEligibility` (SH5.9), `refit.retool` (SH6.3), and `platformPaths.recipe`, `platformPaths.stationClass`, `platformPaths.spaceport` (PP1.12).
- **`StatTiles`** (`src/renderer/components/page/StatTiles.vue:7-8`): the value `title` repeats the value; a tile can override it (`src/renderer/pages/propulsion.vue:1253` sets the cheapest tile to the value plus the full rule text, hover-only). Five mount sites in these routes.
- **`PageLink`** (`src/renderer/components/page/PageLink.vue:3`): `title` and `aria-label` carry the same "<page>: <name>" text; 22 mount sites.
- **`SectionNav`** (`src/renderer/components/page/SectionNav.vue:83`): reads `data-summary` into the flyout; question 12 decides whether it stays.
- **`STATUS_MARKS`** (`src/renderer/utilities/provenance.js:19-24`): the shared copy of the four status meanings, also the legend of Propulsion sets and Signatures; the Unavailable sentence is a never-0 statement and stays visible.
- **Reversed registry note** `production.shipyardUpgradeRate` (`src/renderer/utilities/production.js:110`): says "a tenth of it at a military yard"; the code gives the tenth to commercial and repair yards (`src/renderer/utilities/production.js:1074`). Every mark in Yard growth and Shipyards shows it. It needs an owner (section 8.2 item 4).

## 12. Per-panel inventory

One block per panel, in page order. Each gives the route and source, the `data-summary`, the anchor, the intended use (footer sentence 1), controls, inputs and prerequisites, data states, tooltip surfaces with what is discoverable without hover, other explanatory strings, and every footer sentence with its disposition and evidence.

### Page `/propulsion`

### PR0 — Search controls (toolbar, Engines menu, Tech menu, notices) [page chrome]

- **Route / source:** `/propulsion`, `src/renderer/pages/propulsion.vue:7`
- **Anchor:** `propulsion.toolbar` on the `div.toolbar` (`src/renderer/pages/propulsion.vue:7`); `propulsion.engine-options` on the Engines button (`src/renderer/pages/propulsion.vue:39`); `propulsion.tech-levels` on the Tech button (`src/renderer/pages/propulsion.vue:74`). The two menus render their body only while open, so the anchors sit on the activator buttons, which always exist once the page is ready.
- **Scope:** page chrome, not a panel. Cards that would sit here: Hull and targets (toolbar), Engine options (menu button), Tech levels (menu button). Every destination in this block is `pending design`: the controls serve the panels named in each row, so a panel-scoped guide has no home for them yet.
- **Controls (as named in the interface):** Hull without engines and fuel (tons field, disabled while a class is chosen), Saved class (autocomplete, clearable), Speed at least (km/s), Goal (Range | Endurance toggle), Range at least (bn km) or Endurance at least (days), Cruise power (%), Engines (menu: engine kind, Fewest, Most, Share, Engine, Sweep unit HS/Tons, "Try a researched limit between two steps"), Tech (menu: one autocomplete per tech line plus a "next tech (hypothetical)" autocomplete and "Forget the choice"), Stop (while searching).
- **Inputs, data sources and prerequisites:** race tech lines and researched levels (`loadTechChoices`, `tech-scenarios.js`), ship classes and their parts (`loadClasses`, `loadClassParts`), race engines (`loadRaceEngines`), stock fuel tanks (`loadStockTanks`) in `src/renderer/pages/propulsion.vue:2019,2045,2055,2065`; scenario record for hypothetical tech and the campaign branch (`readScenario`, `scopeOf`, `src/renderer/pages/propulsion.vue:793-798`); persisted target, speed, range, cruise, engine options (`persistedView`, race scope, `src/renderer/pages/propulsion.vue:658`).
- **Data states:**
- loading / error: `load-state` row (`src/renderer/pages/propulsion.vue:4`) with the failed input names and a Retry; every panel below it is inside `v-if="ready"`.
- no hull: info alert "Enter a hull size, or pick a saved class, to search propulsion sets." (`src/renderer/pages/propulsion.vue:106`).
- no engine tech: warning "The race has no engine or fuel consumption tech to design engines with. A saved class and the race's own engines can still be shown." (`src/renderer/pages/propulsion.vue:107`).
- invalid speed: info "Enter a speed between 1 and N km/s." (`src/renderer/pages/propulsion.vue:108`).
- sweep invalid: error "The search does not run: …" (`src/renderer/pages/propulsion.vue:104`); search failure error (`src/renderer/pages/propulsion.vue:105`).
- searching: linear progress bar with Stop (`src/renderer/pages/propulsion.vue:101-102`); tile notes "Searching…"; tables show "Searching…".
- empty, no tank package / unreachable / stopped early: warnings and info at `src/renderer/pages/propulsion.vue:109-112` (see the notice list below).
- incomplete: warning "Incomplete search. …" and chip "Incomplete" (`src/renderer/pages/propulsion.vue:113,126`).
- hypothetical tech in use: warning notice, chip "Hypothetical tech" (`src/renderer/pages/propulsion.vue:118,126`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `aria-label` on every control (`src/renderer/pages/propulsion.vue:10,14,18,29,33,39,47-49,58-59,74,101-102,130,249-250`): names only, no tooltip.
- Engines button and Tech button show a count in brackets when options differ from the default; the Tech button has no hypothetical indicator of its own (the page chip `Hypothetical tech` carries it): discoverable without hover.
- **Other explanatory strings (22):**
  - `PR0.o1` `src/renderer/pages/propulsion.vue:51` — "The share is the most of the finished ship the engines and their fuel tanks may take." → **CB+tooltip: card Engine options; short tooltip on the Share field** `PD`. `searchPropulsion` stops a count once `engineHS > share × bareHS` and rejects a set whose `propulsionHS / totalHS` exceeds the share (`src/renderer/utilities/design-search.js:389-391,411-412,484-489`). Correct.
  - `PR0.o2` `src/renderer/pages/propulsion.vue:53` — "An engine of the race's own fixes the size, thrust and fuel of the set, and only its count is searched." → **CB: card Engine options** `PD`. with `engine` given `sizes` and `thrusts` stay empty and `counts` alone is swept (`src/renderer/utilities/design-search.js:53-56,66`). Correct.
  - `PR0.o3` `src/renderer/pages/propulsion.vue:63-64` — Sweep block: per-domain lines, "Combinations up to N, before the counts that cannot reach the speed or fit the share are dropped." → **SV (the "up to" qualifier governs the figure)**. `combinations` is `combinationCount` of the grid and counts before `pruned` (`src/renderer/utilities/design-search.js:66,384-387`). Correct.
  - `PR0.o4` `src/renderer/pages/propulsion.vue:68` — "Sizes step by 0.1 HS to 10 HS, by 0.25 HS to 20 HS and by 1 HS above; thrust steps by 0.05. A researched least or greatest limit that falls between two steps is left out. With this on it is tried once, as the first or last value." → **CD: card Engine options detail; the dynamic form of the limitation already stays visible in `sweepPreview.notes` (`src/renderer/pages/propulsion.vue:97-100`)** `PD`. `ENGINE_SIZE_BANDS` (`src/renderer/utilities/design-search.js:36`), `THRUST_STEP` 0.05 (`src/renderer/utilities/design-search.js:11`), `ENDPOINT_POLICIES` (`src/renderer/utilities/design-search.js:39`), `describeBound` (`src/renderer/utilities/sweep-domain.js:484-495`). Correct.
  - `PR0.o5` `src/renderer/pages/propulsion.vue:77-78` — "Each line starts at the level the game designs with. A lower level shows what an engine built before the latest research would be. The next tech choice is a hypothetical level the race has not researched: every result built on it is marked hypothetical, and a level with a missing prerequisite says so." → **CB: card Tech levels; the labels it describes stay visible (`…: next tech (hypothetical)` label `src/renderer/pages/propulsion.vue:82`, line "Hypothetical: the results use a level the race has not researched." `src/renderer/pages/propulsion.vue:83`)** `SHARED:tech-levels` `PD`. `gamePick` is the researched level that cost the most to develop (`src/renderer/utilities/race-tech.js:144`), default of each line (`src/renderer/pages/propulsion.vue:906-930`). The sentence "a lower level shows what an engine built before the latest research would be" is correct. Correct.
  - `PR0.o6` `src/renderer/pages/propulsion.vue:79` — `scenarioNotice` (record unreadable, write failed, later-game-time notes) → **SV**. assembled at `src/renderer/pages/propulsion.vue:850-855` from `scenarioMessage`, `records.error`, `scenario.error`, `scenario.notes`. Operational.
  - `PR0.o7` `src/renderer/pages/propulsion.vue:83` — "Hypothetical: the results use a level the race has not researched." → **SV**. label of a hypothetical line; the status travels with every figure (`markAllHypothetical`, `src/renderer/pages/propulsion.vue:586-597`).
  - `PR0.o8` `src/renderer/pages/propulsion.vue:84` — `line.unresolvedText` ("<line>: <level> is not used. <reason> The line uses …") → **SV**. built at `src/renderer/pages/propulsion.vue:906-930`. Operational (a stored choice the save cannot honour).
  - `PR0.o9` `src/renderer/pages/propulsion.vue:86-87` — "Next: <tech>" with a link, "No further level is researchable now.", "Not researched" → **SV**. state text of a line (`line.next`, `line.candidates`, `line.items`).
  - `PR0.o10` `src/renderer/pages/propulsion.vue:95-98` — Sweep summary line and notes ("Sweep: N engine sizes (a to b) × … = up to N combinations", bound notes) → **SV**. `sweepSummaryText` `src/renderer/pages/propulsion.vue:1015-1019`; notes from `describeSweep` (`src/renderer/utilities/sweep-domain.js:466-505`). Operational: states what was and was not tried.
  - `PR0.o11` `src/renderer/pages/propulsion.vue:104` — "The search does not run: <problems>" → **SV**. `sweepErrorText` `src/renderer/pages/propulsion.vue:1022-1030`.
  - `PR0.o12` `src/renderer/pages/propulsion.vue:105` — "The search failed: <error>" → **SV**. `searchError`.
  - `PR0.o13` `src/renderer/pages/propulsion.vue:106` — "Enter a hull size, or pick a saved class, to search propulsion sets." → **SV (empty-state prompt, states what is missing)**. `hullReady` `src/renderer/pages/propulsion.vue:760`.
  - `PR0.o14` `src/renderer/pages/propulsion.vue:107` — "The race has no engine or fuel consumption tech to design engines with. A saved class and the race's own engines can still be shown." → **SV**. `engineTechMissing` `src/renderer/pages/propulsion.vue:936,957` (`designTech` null). Operational. Correct: a saved class row and the engine picker still work (`pinnedRow`, `existingEngine`).
  - `PR0.o15` `src/renderer/pages/propulsion.vue:108` — "Enter a speed between 1 and N km/s." → **SV**. `speedReady` `src/renderer/pages/propulsion.vue:769`; N is `MAX_SPEED` 270,000 (`src/renderer/utilities/design-rules.js:12`).
  - `PR0.o16` `src/renderer/pages/propulsion.vue:109` — "No tank package can hold the fuel of the targets: the race holds no fuel tank with known litres, size and cost, or a target asks for more fuel than the planner can size. Lower the range or endurance target, or research a fuel tank." → **SV**. `emptyNotice` 'no-package' `src/renderer/pages/propulsion.vue:1222-1236`; reasons `PACKAGE_MISSING` and `request-too-large` (`src/renderer/utilities/design-rules.js:168-179`). Correct.
  - `PR0.o17` `src/renderer/pages/propulsion.vue:110` — "No engine set reaches N km/s with … within N% of the ship. Raise the share or the most engines, lower the targets, allow both kinds of engine, or pick a higher tech level." → **SV**. `emptyNotice` 'unreachable'; stated only after a complete search (`result.run.incomplete` false). Correct.
  - `PR0.o18` `src/renderer/pages/propulsion.vue:111` — "No matching set found so far. The search stopped before it explored the whole domain, so a set that meets the targets may still exist." → **SV (an absent result is never described as none)**. `emptyNotice` 'so-far'.
  - `PR0.o19` `src/renderer/pages/propulsion.vue:112` — "N of the M sets that meet the targets carry fuel tanks that hold the litres but are not proved the lightest. The mark beside the tanks of a set says so." → **SV**. `packages.boundExhausted` (`src/renderer/utilities/design-search.js:496-498`).
  - `PR0.o20` `src/renderer/pages/propulsion.vue:113-114` — "Incomplete search. <text>", outcome line, "The best N are listed; M more meet the targets." → **SV**. `result.run.text` from `describeOutcome` (`src/renderer/utilities/search-run.js`); `output.omitted` is `matched - sets.length` with `KEPT_SETS` 50 (`src/renderer/utilities/design-search.js:13,310`).
  - `PR0.o21` `src/renderer/pages/propulsion.vue:118-120` — `hypotheticalNotice` "Hypothetical results: … Each figure built on it is marked assumed.", unresolved choices, scenario notice → **SV**. `hypotheticalNotice` `src/renderer/pages/propulsion.vue:843-848`. Operational: hypothetical labels must stay visible.
  - `PR0.o22` `src/renderer/pages/propulsion.vue:122` — StatTiles (four tiles: Fastest set within the share, Lightest set for the targets, Cheapest set, Engine and fuel tech) with notes "No set found so far", "No set meets the targets", "Searching…", "· best so far", "· hypothetical level", "· cost estimated", "None researched" → **SV**. `tiles` `src/renderer/pages/propulsion.vue:1241-1262`. Operational (state and estimate labels).

### PR1 — Propulsion sets

- **Route / source:** `/propulsion`, `src/renderer/pages/propulsion.vue:124` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare propulsion sets meeting the hull's speed and range targets, ranked by the share of the ship they occupy." Stays; counted, not dispositioned (question 12).
- **Anchor:** `propulsion.sets` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:124`); `propulsion.basis` on `div.provenance-basis` (`src/renderer/pages/propulsion.vue:226`), conditional on a selected row, keeps its id and the guide reports it as not on this screen when no row exists.
- **Scope and cards:** panel-scoped. Cards: Propulsion sets, Basis of the figures (conditional region), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `propulsion.results` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to pick the set that suits the hull and to open a row for the engine and tanks behind it."
- **Controls (as named in the interface):** table "Propulsion sets" (sortable columns #, Engine, Count, Thrust, Power (EP), L / EP hour, Propulsion HS, Share, Speed (km/s), Burn (L/h), Range (bn km), Endurance (d), BP, Crew, Type), row click selects the set for the three panels below, expand chevron opens engine and tank detail, "CSV" button, Engine chip with close (when a race engine is chosen), page-size menu (15, 30, All).
- **Inputs, data sources and prerequisites:** the search result (`searchPropulsion`, `src/renderer/utilities/design-search.js:236`) over the hull, speed, goal, kind, count range, share and tech lines of the toolbar; the saved class row (`src/renderer/utilities/design-data.js:86-110`); stock tanks. Prerequisites: a hull above 0 (`src/renderer/pages/propulsion.vue:760`), a speed in 1 to 270,000 (`src/renderer/pages/propulsion.vue:769`), an engine and fuel consumption tech or a chosen race engine (`src/renderer/pages/propulsion.vue:936-960`).
- **Data states:**
- loading / error: `load-state` (`src/renderer/pages/propulsion.vue:4`); panel absent until ready.
- no hull, no tech, bad speed, sweep error: notices listed under the toolbar block; the table shows no-data-text "No set yet." (`src/renderer/pages/propulsion.vue:133`).
- searching: no-data-text "Searching…", table `loading` bar, tiles "Searching…".
- populated: ranked sets (at most 50, `KEPT_SETS`), with the saved class pinned first when a class is chosen.
- saved class only: pinned row with no ranked sets after a complete search that found none (notices 'unreachable' or 'no-package').
- incomplete: header chip "Incomplete" and the "Incomplete search." warning; rows are best so far.
- unavailable figure: cell shows a dash and the mark reads unavailable (never 0).
- filtered-empty: not applicable, the table has no filter.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 5 `provenance-mark` in the row cells (speed `src/renderer/pages/propulsion.vue:152`, burn :155, range :156, endurance :157, BP :158); the shared mark is a `role="img"` span with a native `title` and `aria-label` and no tab stop (`src/renderer/components/page/ProvenanceMark.vue:2`), so the status and rule note are hover-only for a sighted keyboard user (the foundation repair changes this component).
- Native `:title` on the warning icon beside the speed (`src/renderer/pages/propulsion.vue:153`): "The save stores N km/s for this class." Hover-only: the icon is not focusable, so a keyboard user never reads it. The figure it qualifies (speed marked Estimated because the save stores another speed) is operational, so the difference must become visible text.
- Legend and basis block (`src/renderer/pages/propulsion.vue:226-232`): 4 `provenance-mark` labelled with `statusMeaning`, and one per basis line with `basisText`. Visible without hover once a row is selected; no affordance announces that selecting a row fills it.
- Column headers: 16 plain `text:` headers (`src/renderer/pages/propulsion.vue:1264-1281`) with no hint. Unexplained abbreviations: Thrust (×), L / EP hour, Propulsion HS, Share, Type; the expanded engine table adds Explosion, Max explosion, HTK, Thermal (`src/renderer/pages/propulsion.vue:168-185`).
- Page-size menu and row-expand chevron come from Vuetify with their own accessible names.
- **Other explanatory strings (5):**
  - `PR1.o1` `src/renderer/pages/propulsion.vue:133` — no-data-text "Searching…" / "No set yet." → **SV**. empty states of the table.
  - `PR1.o2` `src/renderer/pages/propulsion.vue:162` — "The engines as the game designed them" (saved class) / "The engine as the game would design it" (set) → **SV**. names the basis of the expanded rows (`item.pinned`); the wording separates stored from calculated.
  - `PR1.o3` `src/renderer/pages/propulsion.vue:201-204` — "Fuel tanks", "None: the set carries no fuel." → **SV**. never-0 wording for a set with no tanks (`item.tanks.length`).
  - `PR1.o4` `src/renderer/pages/propulsion.vue:230-231` — "Basis of the figures of <set>:" and per-line `basisText` (rule note · "assumes …" · "missing …") → **SV (visible provenance detail)**. `basisText` `src/renderer/pages/propulsion.vue:1738-1751`.
  - `PR1.o5` `src/renderer/pages/propulsion.vue:228` — Legend: Confirmed "Observed in the save, or reproduced exactly by a rule checked against saved data." Estimated "Worked out by a rule that is approximate or not yet checked against saved data." Assumed "Rests on a figure entered or chosen here rather than one the save holds." Unavailable "A needed input is missing, so no value is given. Unknown is not zero." → **SV**. `STATUS_MARKS` (`src/renderer/utilities/provenance.js:19-24`), shared copy owned by slice I; the Unavailable sentence is a never-0 statement and stays visible.
- **Footer (`src/renderer/pages/propulsion.vue:233`), 9 sentences, one row each:**
  - `PR1.1` `CB` "Use it to pick the set that suits the hull and to open a row for the engine and tanks behind it." → card Propulsion sets (purpose). *Evidence:* Instruction; no code claim.
  - `PR1.2` `CB` "A row opens to the engine as the game would build it and the tanks that hold its fuel." → card Propulsion sets. *Evidence:* Expanded row = engine table + tank table (`src/renderer/pages/propulsion.vue:160-211`). Correct.
  - `PR1.3` `CB+CD` `SHARED:status-marks` `PD` "A mark beside speed, burn, range, endurance and BP says whether the figure is confirmed, estimated, assumed or unavailable, and the CSV keeps it." → CB: what the mark means (card, plus the legend that stays visible); CD: the CSV keeps the status. *Evidence:* `downloadCsv` writes `<label> status` columns (`src/renderer/pages/propulsion.vue:1753-1769`). Correct. *PD:* shared across panels.
  - `PR1.4` `CD` `PD` "An engine of 25 HS or more at thrust 0.5 or less is commercial; any other is military." → card detail + short tooltip on the Type header. *Evidence:* `COMMERCIAL_ENGINE_MIN_HS` 25 and `COMMERCIAL_ENGINE_MAX_THRUST` 0.5 (`src/renderer/utilities/design-rules.js:15-16`), flag at `src/renderer/utilities/design-rules.js:51`. Correct. *PD:* help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `PR1.5` `CD` `SHARED:set-figures` `PD` "Speed is the total power over the ship's size in HS, times 1,000, cut to a whole number and capped at 270,000 km/s, and the fuel tanks are part of that size." → card detail + short tooltips on Speed header. *Evidence:* `classSpeed` (`src/renderer/utilities/design-rules.js:64-67`); tanks counted in the size: `finalSpeed = classSpeed(bareHS + pack.sizeHS)` (`src/renderer/utilities/design-search.js:415,437,463`). Correct. *PD:* shared across panels; help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `PR1.6` `CD+SV` "The engines are tried over a grid of sizes, thrusts and counts that fit the share, with steps that widen with the size, so a size or thrust between two steps is not tried; a researched limit that falls between two steps is not tried unless the Engines menu says so." → CD: grid and steps; SV: one compact visible clause "A size or thrust between two steps is not tried." beside the sweep summary (`src/renderer/pages/propulsion.vue:96`). *Evidence:* Steps: `ENGINE_SIZE_BANDS`, `THRUST_STEP` (`src/renderer/utilities/design-search.js:11,36`); fit-the-share pruning (`src/renderer/utilities/design-search.js:389-391,411-412`); between-step bounds `ENDPOINT_POLICIES` and the Engines-menu checkbox (`src/renderer/pages/propulsion.vue:63`). The limitation is real and only the dynamic notes state it today. Correct.
  - `PR1.7` `CD` `PD` "Sets rank by the least HS the engines and tanks take, then the least cost, then the higher speed." → card detail + short tooltip on the # header. *Evidence:* `ranksAhead`: `propulsionHS`, then `cost`, then `speed` higher (`src/renderer/utilities/design-search.js:138-148`). Correct; the panel's `data-summary` calls it a ranking by share, which is the same order only when hull is fixed (share = propulsionHS / (hull + propulsionHS), monotone in propulsionHS). *PD:* help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `PR1.8` `CD+SV` "The saved class is worked out from the engines it mounts, and its speed is confirmed when the save stores the same speed." → CD: derivation of the saved row; SV: the Estimated reading when the save stores a different speed (see the title above). *Evidence:* Engine power is the count-weighted sum of the mounted engines (`src/renderer/utilities/design-data.js:101`); `classSpeedResult` is Confirmed when `check.matches`, Estimated otherwise (`src/renderer/pages/propulsion.vue:552-563`). Correct.
  - `PR1.9` `SV` "A figure with nothing to work from, such as the range of a class without engines, shows a dash and is unavailable, never 0." → stays visible, wording kept. *Evidence:* Unavailable never 0: `fuelFigures` returns `unavailable` for no engines or no burn (`src/renderer/pages/propulsion.vue:565-584`) and cells print a dash for `null` (`src/renderer/pages/propulsion.vue:152-158`). Correct. The rule note of `design.classSpeed` adds that a class with no engines keeps the game's starting speed of 1, which the formula does not give (`src/renderer/utilities/design-rules.js:1467-1473`).

### PR2 — Trade-off

- **Route / source:** `/propulsion`, `src/renderer/pages/propulsion.vue:240` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare efficient trade-offs between propulsion's share of the finished ship and speed or range." Stays; counted, not dispositioned (question 12).
- **Anchor:** `propulsion.trade-off` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:240`).
- **Scope and cards:** panel-scoped. Cards: Trade-off, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `propulsion.results` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to see what extra speed or range costs in hull."
- **Controls (as named in the interface):** Speed | Range toggle (`tradeMetric`), Chart | Table toggle (`tradeView`, icon-only buttons with aria-labels), legend (Military, Commercial, Saved class), chart canvas, or the table (Engine, Count, Type, Share, Propulsion HS, Speed, Range, BP).
- **Inputs, data sources and prerequisites:** `result.pareto.speed` or `result.pareto.range`, the frontier the search keeps by share against speed or range (`src/renderer/utilities/design-search.js:168-183,244,538-559`); the saved class row. Prerequisite: a completed or partial search with at least one set.
- **Data states:**
- no sets: "No sets to compare yet." (`src/renderer/pages/propulsion.vue:255`) when there are no rows and no saved class.
- chart or table populated; incomplete search: the frontier is of the sets found so far (the panel carries no incomplete label of its own; the sets panel header chip does).
- range metric with no fuel target: every set has no fuel, range unavailable, so the chart has no points and the table shows dashes; no explicit message (insufficient data, see questions).
- unavailable figure: cell dash plus mark.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 4 `provenance-mark` in the table view (speed `src/renderer/pages/propulsion.vue:267`, range :268, BP :270; chart view has none).
- chart.js tooltip callback (`src/renderer/pages/propulsion.vue:1351`): canvas data readout, the documented exception; the Table view is the keyboard route to the same figures.
- Axis titles "Share of the ship the propulsion takes (%)", "Speed (km/s)", "Range (bn km)" (`src/renderer/pages/propulsion.vue:1346-1347`): visible.
- **Other explanatory strings (2):**
  - `PR2.o1` `src/renderer/pages/propulsion.vue:255` — "No sets to compare yet." → **SV**. empty state.
  - `PR2.o2` `src/renderer/pages/propulsion.vue:265` — " · saved class" (table name suffix) → **SV**. row label.
- **Footer (`src/renderer/pages/propulsion.vue:273`), 4 sentences, one row each:**
  - `PR2.1` `CB` "Use it to see what extra speed or range costs in hull." → card Trade-off. *Evidence:* Purpose.
  - `PR2.2` `CB+CD` "A set is listed when no other set takes a smaller share of the finished ship and also goes faster (or farther)." → CB: what a listed set is; CD: strictness. *Evidence:* `frontierWants` keeps a set only if it beats the best figure at an equal or smaller share (`src/renderer/utilities/design-search.js:168-172`). Correct.
  - `PR2.3` `CB+SV+DEL` **PARTLY WRONG** `SHARED:set-figures` `PD` "Every set already meets the speed and range targets, so the range column mostly shows the rounding of whole tanks." → CB: purpose of range column; DEL partly wrong: "the range column mostly shows the rounding of whole tanks" is true only for a Range goal; SV-class caveat only when range is the goal. *Evidence:* Correct only for a Range goal: with an Endurance goal the range is a by-product of burn, not tank rounding (`src/renderer/utilities/design-search.js:426-441` for an Endurance goal, 442-481 for a Range goal), and with no goal no tanks are sized and range is unavailable (`src/renderer/utilities/design-search.js:423,501` range 0 km, provenance unavailable, `src/renderer/pages/propulsion.vue:565-584`). Reword to say it holds for a Range goal; stage 2 selector on `rangeMode`. *PD:* shared across panels.
  - `PR2.4` `CD+DEL` **PARTLY WRONG** "The table lists the same sets for reading off exact figures, with the saved class first, and the mark beside each figure keeps its status: a saved class's figures are observed, a designed set's BP is an estimate." → CD: table lists same sets; DEL partly wrong: "a saved class's figures are observed" holds only for the figures marked Confirmed. *Evidence:* Confirmed is defined as "Observed in the save, or reproduced exactly by a rule checked against saved data" (`src/renderer/utilities/provenance.js:20`), so "observed" is a vocabulary term and the sentence is right only where the mark is Confirmed; the saved row's endurance is Assumed (`src/renderer/pages/propulsion.vue:565-584`) and its speed Estimated when the save stores another speed (`src/renderer/pages/propulsion.vue:552-563`); the BP is Confirmed (`src/renderer/utilities/design-rules.js:1601-1606`); a designed set's BP is Estimated (`src/renderer/utilities/design-rules.js:1610-1617`). Rewrite as: the saved class's speed, range and BP are marked Confirmed when the save and the rule agree; a designed set's BP is marked Estimated.

### PR3 — Efficient sets

- **Route / source:** `/propulsion`, `src/renderer/pages/propulsion.vue:276` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare propulsion sets that meet the targets and that no other set beats on every selected axis." Stays; counted, not dispositioned (question 12).
- **Anchor:** `propulsion.efficient` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:276`).
- **Scope and cards:** panel-scoped. Cards: Efficient sets, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `propulsion.results` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to choose the axes that matter and read off the sets worth considering."
- **Controls (as named in the interface):** per axis Off | Least | Most toggles for BP, Propulsion tonnage, Speed, Range, Endurance, Payload (`src/renderer/pages/propulsion.vue:285-297`); the table (Engine, Count, Type, one column per picked axis, "Same figures", expand chevron); chip "Provisional".
- **Inputs, data sources and prerequisites:** `result.efficient` front built in the search over every set that meets the targets (`src/renderer/utilities/design-search.js:244,538-539`; `src/renderer/utilities/pareto.js:5-12,87-170`); axis list `axesOf(paretoAxes)` (`src/renderer/pages/propulsion.vue:1358-1363`). Prerequisite: two or more axes picked; one axis compares nothing (`src/renderer/pages/propulsion.vue:1358`).
- **Data states:**
- fewer than two axes: "Pick two or more axes to list the sets no other set beats on all of them." (`src/renderer/pages/propulsion.vue:291`).
- searching: "Searching…" (`src/renderer/pages/propulsion.vue:292`).
- no result: "No sets to compare yet." (`src/renderer/pages/propulsion.vue:293`).
- populated and complete: note "Efficient among every set that meets the targets: …".
- provisional: warning alert with `efficientNote` and header chip "Provisional" (`src/renderer/pages/propulsion.vue:295,278`).
- empty table: `describeEmpty` text (`src/renderer/utilities/pareto.js:295-307`) as the table's no-data-text.
- a set with an unknown figure on a picked axis takes no part: counted in the note (`src/renderer/utilities/pareto.js:261-290`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 6 `provenance-mark` in the table cells (BP `src/renderer/pages/propulsion.vue:302`, speed :304, range :305, endurance :306).
- Alternatives are in the expanded row (`data-pareto="alike"`), reachable by row click: no visible affordance beyond the chevron column.
- No title or tooltip; column headers are built from `PARETO_COLUMNS` (`src/renderer/pages/propulsion.vue:520`) with no hints.
- **Other explanatory strings (3):**
  - `PR3.o1` `src/renderer/pages/propulsion.vue:291` — "Pick two or more axes to list the sets no other set beats on all of them." → **SV (empty-state prompt that says why nothing is listed)**. `efficientAxes` requires two axes (`src/renderer/pages/propulsion.vue:1358-1363`).
  - `PR3.o2` `src/renderer/pages/propulsion.vue:293-297` — `efficientNote` (the `describeFront` sentences: "Efficient among every set that meets the targets…", "Provisional: …", "The search stopped before it explored the whole domain…", "The comparison holds at most N sets; …", "N sets with the same figures … are counted but not named …", "N of the M sets that meet the targets were compared.", "N had no <axis> to compare and took no part.") → **SV**. `describeFront` `src/renderer/utilities/pareto.js:261-290`. Operational: provisional and counts.
  - `PR3.o3` `src/renderer/pages/propulsion.vue:310-317` — Expanded row: "No other set meeting the targets has these figures on every axis picked.", "N other sets have these figures on every axis picked:", "and N more: <ids>" → **SV**. `alternatives`, `identities` (`src/renderer/utilities/pareto.js:5-12`).
- **Footer (`src/renderer/pages/propulsion.vue:320`), 10 sentences, one row each:**
  - `PR3.1` `CB` "Use it to choose the axes that matter and read off the sets worth considering." → card Efficient sets. *Evidence:* Purpose.
  - `PR3.2` `CB` `SHARED:set-figures` `PD` "The axes are BP, propulsion tonnage, speed, range, endurance and payload." → card Efficient sets. *Evidence:* `PARETO_AXES` keys cost, tons, speed, range, endurance, payload with labels BP, Propulsion tonnage, Speed, Range, Endurance, Payload (`src/renderer/utilities/pareto.js:42-49`). Correct. *PD:* shared across panels.
  - `PR3.3` `CB` "Each axis is taken as least or most as picked, and no score is added up." → card Efficient sets. *Evidence:* Off, Least, Most toggles (`src/renderer/pages/propulsion.vue:284-288`); nothing summed (`src/renderer/utilities/pareto.js:1`). Correct.
  - `PR3.4` `CD` "A set is listed when no other set that meets the targets is as good on every axis picked and better on one." → card detail. *Evidence:* Dominance: as good on every axis, better on one (`src/renderer/utilities/pareto.js:1,3`). Correct.
  - `PR3.5` `CD+SV` "A set with a figure that is not known on a picked axis takes no part and is counted above." → CD: rule; SV: the count already shown in the visible note. *Evidence:* Unknown-figure sets are counted and named (`src/renderer/utilities/pareto.js:261-290`,"had no … to compare and took no part"). Correct; "counted above" refers to the note, which is the Visible form.
  - `PR3.6` `CD` "The comparison covers every set the search evaluated that meets the targets, not only the sets the table above lists." → card detail. *Evidence:* The front is offered every set that meets the targets, not only the 50 listed (`src/renderer/utilities/design-search.js:508,538`). Correct.
  - `PR3.7` `SV` `SHARED:front-limit` `PD` "It stays provisional while the search has stopped early or when more sets are efficient than the comparison holds." → keep visible: the Provisional chip and note already carry it; the sentence adds the two reasons and moves to detail. *Evidence:* `reasons` 'stopped' and 'limit' with `FRONT_LIMIT` 2,000 (`src/renderer/utilities/pareto.js:7,261-275`). Correct. *PD:* shared across panels.
  - `PR3.8` `CD` "Sets with the same figures on every axis picked are kept under the first found, and a row opens to show them." → card detail. *Evidence:* Alike sets kept under the first found (`src/renderer/utilities/pareto.js:5-12`); expanded row lists them (`src/renderer/pages/propulsion.vue:309-318`). Correct.
  - `PR3.9` `CD` `PD` "Payload is the hull, the same for every set of one search, so it never tells two sets apart." → card detail + short tooltip on the Payload axis. *Evidence:* `PARETO_AXES.payload.read` is `hullHS` (`src/renderer/utilities/pareto.js:48`). Correct. *PD:* help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `PR3.10` `CB` "Changing an axis runs the search again." → card Efficient sets. *Evidence:* `searchInput.axes = efficientAxes` re-runs the search when the axes change (`src/renderer/pages/propulsion.vue:1052-1075`). Correct.

### PR4 — Fuel tanks

- **Route / source:** `/propulsion`, `src/renderer/pages/propulsion.vue:325` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Review the stock fuel tanks that hold the selected set's fuel in the fewest HS." Stays; counted, not dispositioned (question 12).
- **Anchor:** `propulsion.fuel-tanks` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:325`), inside `v-col` that renders with the table.
- **Scope and cards:** panel-scoped. Cards: Fuel tanks, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `propulsion.fit` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to fit the fuel a range or endurance target needs."
- **Controls (as named in the interface):** none of its own; it follows the row selected in the sets table (selected set chip), the tank table (Tank, Count, HS, Litres, BP with a Total row).
- **Inputs, data sources and prerequisites:** the selected row's `tanks` and `tankPackage` from the packer (`src/renderer/utilities/tank-packing.js:417-492`); stock tanks the race holds (`src/renderer/utilities/design-data.js`, `loadStockTanks`, `src/renderer/pages/propulsion.vue:2065`). Prerequisite: a selected row with fuel.
- **Data states:**
- no row: "No set to show yet. Click a row of the table to choose the set shown here." (`src/renderer/pages/propulsion.vue:330`).
- no fuel: "The set carries no fuel." (`src/renderer/pages/propulsion.vue:331`).
- populated: tank table and package line.
- not proved: package line "A package that holds … but not proved the lightest, so the mark reads estimated." and the page-level info alert (`src/renderer/pages/propulsion.vue:112`).
- the saved class: its stored tanks, no package line (`tankPackage` null).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 1 `provenance-mark` with label in the package line (`src/renderer/pages/propulsion.vue:359`).
- no title or tooltip; headers plain (Tank, Count, HS, Litres, BP).
- **Other explanatory strings (2):**
  - `PR4.o1` `src/renderer/pages/propulsion.vue:331-332` — "No set to show yet. Click a row of the table to choose the set shown here." / "The set carries no fuel." → **SV**. empty states; the first sentence is instructional but it is the empty-state prompt.
  - `PR4.o2` `src/renderer/pages/propulsion.vue:359` — `tankPackageText`: "The lightest package that holds the N L this set needs, proved against every other combination of the tanks; M L of it is spare. The mark reads assumed because the game has no packing rule." / "A package that holds the N L this set needs, but not proved the lightest, so the mark reads estimated. The basis above names why." → **SV**. `tankPackageText` `src/renderer/pages/propulsion.vue:1730-1736`; status per `tankPackageResult` (`src/renderer/utilities/design-rules.js:181-194`). Operational (proved or not).
- **Footer (`src/renderer/pages/propulsion.vue:360`), 9 sentences, one row each:**
  - `PR4.1` `CB` "Use it to fit the fuel a range or endurance target needs." → card Fuel tanks. *Evidence:* Purpose.
  - `PR4.2` `CB` "Each pick shows its litres and cost." → card Fuel tanks. *Evidence:* Columns Litres and BP (`src/renderer/pages/propulsion.vue:340-342`). Correct.
  - `PR4.3` `CB+CD` "Tanks are picked from the stock tanks the race holds: the package with the fewest HS that holds the litres the set needs, then the fewest BP, then the fewest tanks." → CB: tanks come from the race's stock tanks; CD: the order of objectives. *Evidence:* `packTanks` doc: fewest HS, then fewest BP, then fewest tanks (`src/renderer/utilities/design-rules.js:166`); registered rule note (`src/renderer/utilities/design-rules.js:1553-1561`). Correct.
  - `PR4.4` `CD` "Two tanks of a smaller size can beat one of a larger size, so the choice is never greedy by size." → card detail. *Evidence:* The packer is an exact table solver, not greedy (`src/renderer/utilities/design-rules.js:1557-1560`). Correct.
  - `PR4.5` `CD` "A package meets the litres within a relative 1e-9." → card detail. *Evidence:* `REQUEST_TOLERANCE` 1e-9, `meetsRequest` (`src/renderer/utilities/tank-packing.js:7,27`). Correct, as a relative tolerance.
  - `PR4.6` `SV-duplicate` "The spare litres are what the whole tanks add." → already visible in `tankPackageText`; move the definition to detail. *Evidence:* `excessLitres` (`src/renderer/pages/propulsion.vue:1730-1736`). Correct.
  - `PR4.7` `SV-duplicate` "When the table behind the search runs out on a very large request, the package is marked not proved." → already visible in `tankPackageText` and the page info alert (`src/renderer/pages/propulsion.vue:112`); detail keeps the cause. *Evidence:* `table-cap` and the other reasons (`src/renderer/utilities/design-rules.js:169,1559`). Correct.
  - `PR4.8` `SV-duplicate` "The game has no packing rule, so this is the planner's own." → already visible ("The mark reads assumed because the game has no packing rule"); detail keeps it. *Evidence:* `src/renderer/utilities/design-rules.js:1557-1560`. Correct.
  - `PR4.9` `CD` `SHARED:set-figures` `PD` "A range target is met at the speed the finished ship reaches with the tanks aboard." → card detail. *Evidence:* `finalSpeed` with tanks aboard decides the range request (`src/renderer/utilities/design-search.js:429-445`). Correct. *PD:* shared across panels.

### PR5 — Burn and endurance

- **Route / source:** `/propulsion`, `src/renderer/pages/propulsion.vue:364` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare the selected set's fuel burn and endurance at full power, half power and the cruise share." Stays; counted, not dispositioned (question 12).
- **Anchor:** `propulsion.burn` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:364`).
- **Scope and cards:** panel-scoped. Cards: Burn and endurance, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `propulsion.fit` (grouping `pending design`).
- **Intended use (footer sentence 1):** "See what a slower cruise buys."
- **Controls (as named in the interface):** none of its own; follows the selected row. Table rows: full power, 50%, and the Cruise power from the toolbar when different (`src/renderer/pages/propulsion.vue:1199-1217`); columns Power, Speed (km/s), Burn (L/h), Endurance (days), Range (bn km).
- **Inputs, data sources and prerequisites:** selected row's engine power, fuel per engine power hour, litres; the toolbar's cruise share.
- **Data states:**
- no row: "No set to show yet. Click a row of the table to choose the set shown here." (`src/renderer/pages/propulsion.vue:369`).
- populated; unavailable figure: dash plus mark.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 3 `provenance-mark` per level row (burn `src/renderer/pages/propulsion.vue:384`, endurance :385, range :386); the legend text is on the sets panel.
- No title or tooltip.
- **Other explanatory strings (2):**
  - `PR5.o1` `src/renderer/pages/propulsion.vue:369` — "No set to show yet. Click a row of the table to choose the set shown here." → **SV**. empty state.
  - `PR5.o2` `src/renderer/pages/propulsion.vue:382` — row label "<share>% (cruise)" → **SV**. marks the cruise row.
- **Footer (`src/renderer/pages/propulsion.vue:390`), 3 sentences, one row each:**
  - `PR5.1` `CB` "See what a slower cruise buys." → card Burn and endurance. *Evidence:* Purpose.
  - `PR5.2` `CB+CD` `SHARED:set-figures` `PD` "The engines burn their power times the fuel per engine power hour every hour, scaled by the share of power in use, so a slower cruise lengthens the endurance and leaves the range as it is." → CB: slower cruise lengthens endurance and leaves range as it is; CD: burn formula. *Evidence:* `burnPerHour` (`src/renderer/utilities/design-rules.js:69-72`), `enduranceHours` (`src/renderer/utilities/design-rules.js:81-86`), range per level equals the row's range (`src/renderer/pages/propulsion.vue:1199-1217`, `rangeBn: row.rangeBn`). Correct. *PD:* shared across panels.
  - `PR5.3` `CD` "The range is the fuel over the burn at full power, times the speed, times 3,600." → card detail. *Evidence:* `fullPowerRangeKm` (`src/renderer/utilities/design-rules.js:74-79`) and the rule note "the same at any speed" (`src/renderer/utilities/design-rules.js:1485-1491`). Correct.

### PR6 — Jump drive

- **Route / source:** `/propulsion`, `src/renderer/pages/propulsion.vue:395` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare military and commercial jump drives the game would add to the finished hull." Stays; counted, not dispositioned (question 12).
- **Anchor:** `propulsion.jump-drive` on the `v-card.panel` (`src/renderer/pages/propulsion.vue:395`).
- **Scope and cards:** panel-scoped. Cards: Jump drive, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `propulsion.fit` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to decide which drive to put on the hull and how many ships it moves through a jump."
- **Controls (as named in the interface):** none of its own; follows the selected row; the jump drive efficiency line of the Tech menu sets the tech.
- **Inputs, data sources and prerequisites:** `selfJumpDrive` for a military and a commercial drive (`src/renderer/utilities/design-rules.js:213-229`), hull without the drives the saved class mounts (`src/renderer/pages/propulsion.vue:1164-1166`), jump drive efficiency level (Tech menu), the squadron size and radius techs `819` and `827` read as fixed techs (`src/renderer/utilities/design-rules.js:18-19`, `src/renderer/pages/propulsion.vue:1168-1181`). Prerequisite: a selected row and a jump efficiency level.
- **Data states:**
- no row: "No set to show yet. Click a row of the table to choose the set shown here." (`src/renderer/pages/propulsion.vue:400`).
- no efficiency tech: "The race has no jump drive efficiency tech researched." (`src/renderer/pages/propulsion.vue:401`).
- populated: drive table plus notes; with a hypothetical efficiency or hypothetical set the warning "…The figures above rest on it and are not the race's today." (`src/renderer/pages/propulsion.vue:432`).
- saved class with drives: note that the figures are for the hull without them (`src/renderer/pages/propulsion.vue:431`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- No title, tooltip or mark inside the drive table (the figures are marked by the rule registry as Estimated, `design.selfJumpDrive`, but no mark is rendered): the Estimated status is not shown to the reader anywhere on this panel. Gap: a mark or visible label is needed.
- Headers plain: Drive, Drive size (HS), Designed for (HS), Moves up to (HS), Ship with the drive (HS), BP, Crew, HTK.
- **Other explanatory strings (3):**
  - `PR6.o1` `src/renderer/pages/propulsion.vue:401-402` — "No set to show yet…" / "The race has no jump drive efficiency tech researched." → **SV**. empty and unavailable states.
  - `PR6.o2` `src/renderer/pages/propulsion.vue:428-431` — "Squadron limits of the automatic design: <names>." / "The race's own techs, as reference: <names>." / "The saved class already mounts <drives>; the figures above are for the hull without them." → **SV**. `jumpSquadron`, `jumpReference`, `driveList` (`src/renderer/pages/propulsion.vue:1182-1197`); "not in the save" and "none researched" are never-0 fallbacks.
  - `PR6.o3` `src/renderer/pages/propulsion.vue:432` — `jumpAssumptions` + "The figures above rest on it and are not the race's today." → **SV**. hypothetical label.
- **Footer (`src/renderer/pages/propulsion.vue:436`), 7 sentences, one row each:**
  - `PR6.1` `CB` "Use it to decide which drive to put on the hull and how many ships it moves through a jump." → card Jump drive. *Evidence:* Purpose.
  - `PR6.2` `CB` "Each drive shows its size, cost, crew and the ships it moves." → card Jump drive. *Evidence:* Table columns (`src/renderer/pages/propulsion.vue:408-416`). Correct.
  - `PR6.3` `CD` "A drive for a ship of S HS is S over (efficiency × the larger of 1 and (S / 20) to the power 0.25) HS." → card detail. *Evidence:* `jumpDriveDesign`: `scaling = max(1, (S/20)^0.25)`, `sizeHS = S / (efficiency × scaling)` (`src/renderer/utilities/design-rules.js:196-201`). Correct for a military drive.
  - `PR6.4` `CD+DEL` **PARTLY WRONG** "Its cost is S over the efficiency, times the squadron size and radius cost multipliers, times 5; its crew is twice its size, rounded; its HTK is the square root of its size, cut to a whole number." → CD: cost; DEL partly wrong: crew and HTK. *Evidence:* Cost is `S / efficiency × sizeCost × radiusCost × 5` with S the size designed for (`src/renderer/utilities/design-rules.js:204`). Crew and HTK are computed from the military-equivalent size before the commercial fivefold (`crew: roundHalfEven(sizeHS * 2)`, `htk: floorExact(sqrt(sizeHS))`, `src/renderer/utilities/design-rules.js:205-206` against the commercial `sizeHS` at :202), so for a commercial drive they are not twice and not the root of the displayed size. Rewrite per drive kind.
  - `PR6.5` `CD` "A commercial drive is five times the size and moves five times the ships." → card detail. *Evidence:* `COMMERCIAL_JUMP_MULTIPLIER` 5 on size and capacity (`src/renderer/utilities/design-rules.js:13,203-204`). Correct for a drive designed for the same ship size.
  - `PR6.6` `CD` "The game's automatic design starts from the hull's size, rounded up (a fifth of it for a commercial drive), and grows the drive by 1 HS until it moves the hull with the drive aboard." → card detail. *Evidence:* `selfJumpDrive` starts at `ceil(hullHS)` (a fifth for commercial) and adds 1 HS until `hullHS + sizeHS <= capacityHS` (`src/renderer/utilities/design-rules.js:213-229`). Correct.
  - `PR6.7` `CD+DEL` **PARTLY WRONG** "It uses the race's highest efficiency tech and the default squadron size and radius techs, whatever else the race has researched, and it leaves the armour as it is." → CD: default squadron techs and armour; DEL partly wrong: "highest efficiency tech". *Evidence:* Squadron size and radius use the fixed techs 819 and 827 (`src/renderer/utilities/design-rules.js:18-19`; `src/renderer/pages/propulsion.vue:1175-1176`). The efficiency level is the Tech-menu line's level: by default the game's pick, the researched level that cost the most to develop, which is not defined as the highest efficiency (`src/renderer/utilities/race-tech.js:143-144`), and the player can pick a lower or a hypothetical level (`src/renderer/pages/propulsion.vue:822-824`). Armour left as it is: rule note (`src/renderer/utilities/design-rules.js:1573-1579`). Rewrite as: the efficiency level chosen in the Tech menu.

### PR7 — Mission brief (component rendered by /propulsion only)

- **Route / source:** `/propulsion`, `src/renderer/components/planner/MissionBriefPanel.vue:2` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Define the ship's requirements and the preferences used to rank alternatives." Stays; counted, not dispositioned (question 12).
- **Anchor:** `propulsion.mission-brief` on the `v-card` root of `MissionBriefPanel` (`src/renderer/components/planner/MissionBriefPanel.vue:2`), rendered at `src/renderer/pages/propulsion.vue:238`. Ownership: `MissionBriefPanel` is listed under slice A in briefs/slices.md and under slice E in dispatch/E.md; the only route that renders it is /propulsion, so its anchor takes the key `propulsion` (see questions).
- **Scope and cards:** panel-scoped. Cards: Mission brief (component rendered by /propulsion only), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `propulsion.fit` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to read why an alternative meets, stays open or fails the brief."
- **Controls (as named in the interface):** Preset menu (Survey ship, Fighter), New, Save / Save as new, Delete, Saved brief picker, Name, requirement fields (Ship size with HS | Tons toggle, Speed, Range, Endurance, Space beside the engines and tanks, Cargo capacity, Hangar space, Planned deployment), Cruise power, Classification, Preference 1 to 3 selectors with Min | Max toggles, preset preview table with Apply and Cancel, result table with per-alternative expand.
- **Inputs, data sources and prerequisites:** the sets table rows as alternatives (`propulsionAlternative`, `evaluateBrief`; `src/renderer/pages/propulsion.vue:890-899`); the saved class's cargo, hangar and deployment (`loadClassFigures`); the scenario record store for briefs (`src/renderer/utilities/mission-briefs.js` `readBriefs`, `saveBrief`). Prerequisite: rows from the search; saving needs a name and a valid draft (`problemsOf`).
- **Data states:**
- no alternative: "No alternative to judge yet." (`src/renderer/utilities/mission-briefs.js:626-638`, `src/renderer/components/planner/MissionBriefPanel.vue:117`; the results table is absent, `src/renderer/components/planner/MissionBriefPanel.vue:118`).
- brief requires nothing: "The brief requires nothing, so all N alternatives are ordered by its preferences alone."
- populated: "N of M meet every requirement, K stay open (none fails, at least one requirement is unknown), L fail."
- unsaved changes chip; discard question; conflict ("The saved brief changed since it was opened … Nothing was written."); later-game-time brief ("… was made at a later game time than this save, so it is not applied."); records unavailable ("The scenario records are not available (…), so a brief cannot be kept.") (`src/renderer/pages/propulsion.vue:900-904`).
- no saved brief: autocomplete no-data text "No brief saved for the race yet."
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 2 native `title` on the Min and Max toggle buttons ("Smaller first", "Larger first", `src/renderer/components/planner/MissionBriefPanel.vue:74-75`): hover-only, the same words are not visible; the toggles have visible text "Min" and "Max" only.
- 10 persistent field hints (9 requirement hints and the Cruise power hint, from `REQUIREMENTS[].hint`, `src/renderer/utilities/mission-briefs.js:66-75`, shown at `src/renderer/components/planner/MissionBriefPanel.vue:54,61,64`): visible without hover, they stay in the field area.
- 1 `provenance-mark` on the Found column (`src/renderer/components/planner/MissionBriefPanel.vue:157`).
- Verdict chips (Meets, Open, Fails, No requirement) and per-requirement chips: visible text.
- **Other explanatory strings (9):**
  - `PR7.o1` `src/renderer/components/planner/MissionBriefPanel.vue:51` — "A requirement left empty is not required. A figure an alternative does not give counts as unknown, never as a pass." → **CB+SV: first sentence CB; second sentence stays visible (an unknown figure is never a pass)**. `rule('brief.notModelled')` and the `open` verdict (`src/renderer/utilities/mission-briefs.js:61,3`). Correct.
  - `PR7.o2` `src/renderer/components/planner/MissionBriefPanel.vue:54` — 8 persistent field hints: "The finished ship may be this big, hull and propulsion included." / "The top speed at full power." / "The distance the fuel carries the ship, the same at any speed." / "The days the fuel lasts at the cruise power below." / "The hull left for everything but the engines and fuel tanks." / "The tons the cargo holds carry. A hold stores 50 tons for each HS of its size." / "The HS of ships the hangars hold. A deck holds a little less than its own size." / "The months of deployment the class is planned for." → **short tooltip on each label (one clause each); the 50-ton and deck clauses go to card detail** `PD`. `src/renderer/utilities/mission-briefs.js:66-74`. Correct: `CARGO_POINTS_PER_HS` 50 (`src/renderer/utilities/mission-briefs.js:21`), a deck of 21 HS holds 20 (`src/renderer/utilities/mission-briefs.js:5` comment).
  - `PR7.o3` `src/renderer/components/planner/MissionBriefPanel.vue:61` — hint "The power the endurance is measured at." → **short tooltip** `PD`. `brief.cruiseEndurance` (`src/renderer/utilities/mission-briefs.js:55`). Correct.
  - `PR7.o4` `src/renderer/components/planner/MissionBriefPanel.vue:64` — classification hint "Whether the class is military or commercial." → **short tooltip** `PD`. `src/renderer/utilities/mission-briefs.js:75`. Correct. Not stated anywhere: a propulsion set answers classification only when an engine is military (`src/renderer/utilities/mission-briefs.js:7` comment, `brief.engineClassification` rule at :60). Add to card detail.
  - `PR7.o5` `src/renderer/components/planner/MissionBriefPanel.vue:69` — "A preference only orders the alternatives that reach the same verdict, in the order given. It never lets an alternative past a requirement." → **CB+SV: second sentence stays visible**. `src/renderer/utilities/mission-briefs.js:3` (a preference never changes a verdict). Correct.
  - `PR7.o6` `src/renderer/components/planner/MissionBriefPanel.vue:85-88` — preview: `preview.summary`, `preview.basis` ("Guidance, not a game rule. …"), "Fields that are empty now are ticked; a field that has a value is changed only when ticked. … The saved brief stays as it is until Save." → **SV for `basis` (guidance label); CB for the tick rule**. `src/renderer/utilities/mission-briefs.js:279-300` (PRESETS), `previewPreset` and `applyPreview` (`src/renderer/utilities/mission-briefs.js:315,347`). Correct.
  - `PR7.o7` `src/renderer/components/planner/MissionBriefPanel.vue:117` — counts text (`describeCounts`) → **SV**. `src/renderer/utilities/mission-briefs.js:626-638`. Operational.
  - `PR7.o8` `src/renderer/components/planner/MissionBriefPanel.vue:31-41` — alerts: discard question, conflict ("The saved brief changed since it was opened … Nothing was written."), message, ahead ("… was made at a later game time than this save, so it is not applied.") → **SV**. operational; states what a write changed.
  - `PR7.o9` `src/renderer/components/planner/MissionBriefPanel.vue:80-83` — "Not modelled" notes from the preset (`draft.unmodelled`) with chip "Unknown" → **SV**. PRESETS `unmodelled` (`src/renderer/utilities/mission-briefs.js:288-291,298-301`). Operational: the figure is unknown, never counted.
- **Footer (`src/renderer/components/planner/MissionBriefPanel.vue:170`), 12 sentences, one row each:**
  - `PR7.1` `CB` "Use it to read why an alternative meets, stays open or fails the brief." → card Mission brief. *Evidence:* Purpose.
  - `PR7.2` `CB` "Every alternative is judged against the limits." → card Mission brief. *Evidence:* `evaluateBrief` judges every alternative, including the saved class (`src/renderer/pages/propulsion.vue:890-899`). Correct.
  - `PR7.3` `CB` "Each limit shows pass, fail or unknown, with the figure found, the figure required and the reason." → card Mission brief. *Evidence:* Detail table columns Required, Found, Reason, Verdict (`src/renderer/components/planner/MissionBriefPanel.vue:127-165`). Correct.
  - `PR7.4` `CB+SV` "Requirements decide the verdict: meets if every one passes, open if none fails and one is unknown, or fails if one fails." → CB: meaning of the verdicts; SV: the counts line already visible. *Evidence:* `meets`, `fails`, `open`; `none` (No requirement) is a fourth verdict the sentence omits (`src/renderer/utilities/mission-briefs.js:3`). Correct but incomplete.
  - `PR7.5` `SV` "Preferences rank the alternatives within a verdict and are never added up." → stays visible beside the Preferences heading (second sentence of the caption at :69). *Evidence:* `src/renderer/utilities/mission-briefs.js:3`. Correct.
  - `PR7.6` `CB` "A preset fills the fields with a starting point to edit." → card Mission brief. *Evidence:* `previewPreset` and `applyPreview`: nothing is written until the player accepts fields (`src/renderer/utilities/mission-briefs.js:315,347`). Correct.
  - `PR7.7` `CD` "A ship size of 50 tons is 1 HS." → card detail. *Evidence:* `TONS_PER_HS` 50 (`src/renderer/utilities/design-rules.js:10`). Correct.
  - `PR7.8` `CD` "A cargo hold stores 50 tons for each HS of its size, and a hangar holds ships by their HS." → card detail. *Evidence:* `CARGO_POINTS_PER_HS` 50, a point is a ton; hangar capacity is HS of ships held (`src/renderer/utilities/mission-briefs.js:5,21,38,41`). Correct.
  - `PR7.9` `CD+SV` `SHARED:set-figures` `PD` "A propulsion set is engines and tanks over a hull, so its cargo, hangar and deployment are unknown." → CD: derivation; SV: unknown is shown as Unknown in the Found column. *Evidence:* a propulsion set answers size, speed, range, endurance, space beside the propulsion and cost, and is unknown for cargo, hangar and deployment (`src/renderer/utilities/mission-briefs.js:7` comment); cell prints "Unknown" (`src/renderer/components/planner/MissionBriefPanel.vue:157`). Correct. *PD:* shared across panels.
  - `PR7.10` `CD` "A saved class gives them as the save stores them." → card detail. *Evidence:* rules `brief.classCargo`, `brief.classHangar`, `brief.classDeployment` read the save's stored figures (`src/renderer/utilities/mission-briefs.js:56-58`). Correct.
  - `PR7.11` `SV` "The presets are guidance, not game rules." → stays visible, shorter: the preview basis line already carries "Guidance, not a game rule.". *Evidence:* PRESETS `basis` (`src/renderer/utilities/mission-briefs.js:284,298`). Correct.
  - `PR7.12` `CD` "A brief is kept for the race on every branch of the campaign." → card detail: where a brief lives. *Evidence:* A brief is a record of the campaign and the race, not of a branch (`src/renderer/utilities/mission-briefs.js:11` comment); a record from a later game time is flagged and not applied (`src/renderer/utilities/mission-briefs.js:11`; the visible "ahead" alert). Correct: it states the app-side scope; nothing is written to the Aurora save.

### Page `/missile-designer`

### MD1 — Baseline and scenario

- **Route / source:** `/missile-designer`, `src/renderer/pages/missile-designer.vue:14` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Set the saved missile baseline and the scenario used to compare every design." Stays; counted, not dispositioned (question 12).
- **Anchor:** `missile-designer.scenario` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:14`). Page-level notices (no designs, excluded designs, hypothetical, unresolved, scenario notice, link notice) stay where they are, `src/renderer/pages/missile-designer.vue:7-12`.
- **Scope and cards:** panel-scoped. Cards: Baseline and scenario, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `missile-designer.compare` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to change the target's speed and jammer and see how each design's hit chance responds."
- **Controls (as named in the interface):** "Baseline, a saved missile" (autocomplete, clearable), "Add a saved missile as an alternative" (autocomplete, disabled at 3), "Seed from baseline", "Blank design", Target speed (km/s), Target missile jammer, Tactical modifier, Point-defence figure (planner) (km/s), Target signature (HS).
- **Inputs, data sources and prerequisites:** saved missile designs of the race that the race has researched and owns (`loadDesigns`, `src/renderer/pages/missile-designer.vue:272`); scenario fields kept per browser, not per race: target speed, jammer and modifier shared with the Designed Tech hit chance panel (`missileHitTargetSpeed`, `missileHitJammer`, `missileHitModifier`, `src/renderer/pages/missile-designer.vue:315-317` and `src/renderer/components/missiles/MissileHitScenarios.vue:203-205`), PD (`missileDesignerPd`), target signature (`missileDesignerTargetSignature`).
- **Data states:**
- loading / error: `load-state` (`src/renderer/pages/missile-designer.vue:4`).
- no saved design: "The race has no researched and owned missile design in this save, so there is no baseline to pin. Designs can still be made here from the tech the race holds." (`src/renderer/pages/missile-designer.vue:7`).
- excluded designs: "N designs are owned by the race but not researched by it, and are not imported." (`src/renderer/pages/missile-designer.vue:8`).
- invalid field: per-field error messages (`scenarioErrors`, `pdError`).
- alternative limit: warning "At most 3 alternatives are compared beside the baseline: remove one first." (`addAlternative`, `src/renderer/utilities/missile-designer.js:797-801` shown at `src/renderer/pages/missile-designer.vue:35`).
- linked missile problems: dismissible warning (`src/renderer/pages/missile-designer.vue:12`, `linkNotice`).
- filtered-empty: not applicable.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- none: no v-tooltip, no title, no hint prop; every field has an `aria-label` (`src/renderer/pages/missile-designer.vue:21-55`). Unexplained labels: "Tactical modifier", "Point-defence figure (planner)", "Target missile jammer", "Target signature". The `page-link` beside the baseline label opens Designed Tech.
- field `placeholder="Unknown"` on the wanted range of the sizing panel is a state hint, visible.
- **Other explanatory strings (1):**
  - `MD1.o1` `src/renderer/pages/missile-designer.vue:35` — `alternativeMessage` → **SV**. operational (limit reached or duplicate).
- **Footer (`src/renderer/pages/missile-designer.vue:59`), 8 sentences, one row each:**
  - `MD1.1` `CB` "Use it to change the target's speed and jammer and see how each design's hit chance responds." → card Baseline and scenario. *Evidence:* Purpose.
  - `MD1.2` `CB` "The scenario sets the target's speed and missile jammer, the launcher's tactical modifier, the point-defence figure and the target's signature." → card Baseline and scenario. *Evidence:* `SCENARIO_FIELDS` hold target speed, jammer, modifier, PD and signature (`src/renderer/utilities/missile-designer.js:1205`). Correct.
  - `MD1.3` `CB` "A baseline keeps the figures the save stored, and a design made here starts from a copy of it or from nothing." → card Baseline and scenario. *Evidence:* `savedColumn` carries the stored figures beside the rebuilt ones (`src/renderer/utilities/missile-designer.js:571`); a draft is seeded by `seedAlternative` (`src/renderer/utilities/missile-designer.js:815`) or `emptyDraft` (`src/renderer/utilities/missile-designer.js:268`). Correct.
  - `MD1.4` `CD` `SHARED:hit-scenario` `PD` "The target speed, jammer and modifier are those of the missile hit chance panel on the Designed Tech page and move together." → card detail. *Evidence:* The three scenario fields use the same persisted keys as the Designed Tech panel (`src/renderer/pages/missile-designer.vue:315-317`, `src/renderer/components/missiles/MissileHitScenarios.vue:203-205`). Correct. *PD:* shared across panels.
  - `MD1.5` `CB+CD` `SHARED:planner-figure` `PD` "The point-defence figure feeds the planner figure only, warhead × hit chance × (1 − PD / speed)." → CB: PD feeds only the planner figure; CD: formula. *Evidence:* `plannerFigure` (`src/renderer/utilities/missile-designer.js:114`), `PLANNER_FIGURE_FORMULA` (`src/renderer/utilities/missile-designer.js:28`). Correct. *PD:* shared across panels.
  - `MD1.6` `SV` `SHARED:planner-figure` `PD` "That is a planner figure, not a game statistic, and the figure is a point-defence attenuation in km/s with no verified model of interception." → stays visible beside the PD field and on the planner figure row. *Evidence:* `PLANNER_FIGURE_HINT` and rule `missileDesigner.plannerFigure` assumptions (`src/renderer/utilities/missile-designer.js:29,33-43`). Correct. It is a label of what the figure is not: a "not a game statistic" label governs the figure and must not be removed. *PD:* shared across panels.
  - `MD1.7` `SV` "It must be 0 or more and not above the missile speed." → stays visible (the field error and the row error state it). *Evidence:* `pdProblem` requires a finite number of 0 or more (`src/renderer/utilities/missile-designer.js:101-112`); a PD above the missile speed makes the planner figure unavailable with the row error "The point-defence figure N is above the missile speed M km/s: the figure would be negative" (`src/renderer/utilities/missile-designer.js:114-140`). Correct. The two checks live in different places: the field error covers 0 or more, the column covers the speed bound.
  - `MD1.8` `CB` "The target signature sets the reach of a missile's own active sensor against it and is left blank when not wanted." → card Baseline and scenario. *Evidence:* `embedTarget` and the launcher coverage read the typed signature (`src/renderer/pages/missile-designer.vue:415`); blank is unavailable, not 0. Correct. The reach row is `reach` in `FIGURE_ROWS` (`src/renderer/utilities/missile-designer.js:216-229`).

### MD2 — Tech levels

- **Route / source:** `/missile-designer`, `src/renderer/pages/missile-designer.vue:64` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Set the tech levels used to design missiles." Stays; counted, not dispositioned (question 12).
- **Anchor:** `missile-designer.tech` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:64`).
- **Scope and cards:** panel-scoped. Cards: Tech levels, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `missile-designer.compare` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to test what a missile would be with research the race has not finished."
- **Controls (as named in the interface):** one autocomplete for each missile tech line (Warhead strength, Laser warhead efficiency, Terminal guidance, Retargeting, ECCM, Sensor reactor and the sensor, engine, fuel and thrust lines; `DESIGN_LINES`, `src/renderer/utilities/missile-designer.js:82`) with a "next tech (hypothetical)" autocomplete, "Forget the choice", chip "N changed".
- **Inputs, data sources and prerequisites:** race tech lines, researched levels and the research graph (`loadRaceTech`); scenario record for hypothetical choices (`readScenario`, `scopeOf`); persisted choices (`missileDesignerTech`, race scope, `src/renderer/pages/missile-designer.vue:314`).
- **Data states:**
- loading / error: `load-state`.
- hypothetical line: "Hypothetical: the results use a level the race has not researched." (`src/renderer/pages/missile-designer.vue:74`).
- unresolved line: `unresolvedText` plus "Forget the choice" (`src/renderer/pages/missile-designer.vue:75`, `src/renderer/pages/missile-designer.vue:447`).
- no level researched: "Not researched" and the line's autocomplete disabled (`src/renderer/pages/missile-designer.vue:77`).
- no next tech: nothing is shown (the Propulsion page shows "No further level is researchable now."); inconsistent copy between the two pages.
- scenario notice: `scenarioNotice` (`src/renderer/pages/missile-designer.vue:475`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- none; labels only.
- **Other explanatory strings (1):**
  - `MD2.o1` `src/renderer/pages/missile-designer.vue:7-11` — `hypotheticalNotice` ("Hypothetical results: …. Each figure built on it is marked assumed.") → **SV**. `src/renderer/pages/missile-designer.vue:598`. Operational.
- **Footer (`src/renderer/pages/missile-designer.vue:81`), 6 sentences, one row each:**
  - `MD2.1` `CB` "Use it to test what a missile would be with research the race has not finished." → card Tech levels. *Evidence:* Purpose.
  - `MD2.2` `CB+SV` `SHARED:tech-levels` `PD` "Each line starts at the level the race holds and can be set to another level it has researched or to a next level it has not, which marks every result built on it as hypothetical." → CB: how a line is changed; SV: "marks every result built on it as hypothetical" is carried visibly by the line label "next tech (hypothetical)", the chip "Hypothetical tech" on the optimiser and the page notice. *Evidence:* `markHypothetical` (`src/renderer/utilities/tech-scenarios.js:279`), `hypotheticalNotice` (`src/renderer/pages/missile-designer.vue:598`). Correct; "starts at the level the race holds" is the game's pick, the researched level that cost the most to develop (`src/renderer/utilities/race-tech.js:144`), not necessarily the highest figure. *PD:* shared across panels.
  - `MD2.3` `CB` "Ship thrust limits are not among them." → card Tech levels. *Evidence:* The ship lines (least and greatest thrust modifier, engine size) are not in `DESIGN_LINES` (`src/renderer/utilities/missile-designer.js:82`); only the greatest thrust modifier of the missile rule is. Wording "Ship thrust limits are not among them" is correct for the ship's least thrust modifier and engine size cap, but the greatest thrust modifier line IS in the list and is used (see sentence 5).
  - `MD2.4` `CB` "A missile engine is designed at the thrust modifier of the missile itself." → card Tech levels. *Evidence:* Draft field "Thrust modifier" is a per-missile input (`src/renderer/components/missiles/MissileDraftEditor.vue:44` and `src/renderer/utilities/design-rules.js:534`). Correct.
  - `MD2.5` `CD` "Above the race's greatest thrust modifier its fuel use is boosted by the missile rule; a ship's least thrust modifier and largest engine size are never read here." → card detail. *Evidence:* Above the greatest thrust modifier the fuel use is boosted: `(thrust − maxThrust) / maxThrust × 4 + 1` (`src/renderer/utilities/design-rules.js:534`, `THRUST_BOOST_SLOPE`); the ship's least thrust modifier and engine size cap are never read (`src/renderer/utilities/missile-designer.js:7` header comment). Correct.
  - `MD2.6` `CB` "Typed tech figures on an alternative replace these lines for that alternative." → card Tech levels. *Evidence:* A draft with `techMode: 'manual'` uses its typed figures instead of the page lines (`src/renderer/components/missiles/MissileDraftEditor.vue:5-8,26-33`). Correct.

### MD3 — Comparison

- **Route / source:** `/missile-designer`, `src/renderer/pages/missile-designer.vue:86` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare the baseline missile with its alternatives side by side." Stays; counted, not dispositioned (question 12).
- **Anchor:** `missile-designer.comparison` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:86`); the table `missile-compare` (`src/renderer/components/missiles/MissileCompareTable.vue:2`) sits inside. Row-level hints stay on the row header through the marker, never an anchor.
- **Scope and cards:** panel-scoped. Cards: Comparison, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `missile-designer.compare` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to judge which alternative beats the baseline and to check a saved missile's stored figures against the rules."
- **Controls (as named in the interface):** "Copy summary" button, per-column "Remove <name>" icon button (alternatives only), column chips (Baseline, pinned / Alternative; source chip Saved design / Researched tech / Hypothetical tech / Manual figures; Obsolete; Capped at its size limit), links "Row in Designed Tech" and "Size sensors for this missile".
- **Inputs, data sources and prerequisites:** `compareDesigns` over the baseline, up to 3 alternatives, scenario and tech (`src/renderer/utilities/missile-designer.js:772`); saved-design rows (`loadMissileFixture`). Prerequisite: a pinned baseline or at least one alternative.
- **Data states:**
- no column: "Pin a saved missile as the baseline, or add an alternative, to compare." (`src/renderer/pages/missile-designer.vue:94`).
- populated; per-column invalid inputs (errors shown in the column head), blocked options ("Not applied: <reason>"), withheld figures ("No figure is shown for this column: the option asked for is not applied, so any figure would be that of another missile.", `src/renderer/components/missiles/MissileCompareTable.vue:25`), refused alternatives ("Not compared: <name>. <reason>", `src/renderer/components/missiles/MissileCompareTable.vue:96`).
- saved column figure verdicts: Agrees, Differs, Unknown, Unsupported, No active sensor chips beside "Saved N".
- unavailable figure: dash plus the reason in the cell (`src/renderer/components/missiles/MissileCompareTable.vue:72-73`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 2 `v-tooltip`s (`src/renderer/components/missiles/MissileCompareTable.vue:33-38` for 20 input rows, :57-62 for 13 figure rows) on a non-focusable `span` with an info icon: hover-only, no keyboard route. The hint strings are generated by `INPUT_ROWS` and `FIGURE_ROWS` (`src/renderer/utilities/missile-designer.js:193-230`), 33 hints, none surfaced elsewhere.
- Visible per figure row: `precision` line under the label (13 strings, `FIGURE_ROWS`, `src/renderer/utilities/missile-designer.js:216-230`), gated-option reasons (7, `GATED_OPTIONS`, `src/renderer/utilities/missile-designer.js:237-245`), source chips (`SOURCE_LABELS`, `src/renderer/utilities/missile-designer.js:25`), cell `basis` lines ("stored in the save", "the stored size the design was capped at", …).
- 3 `provenance-mark` uses in the table (input cell `src/renderer/components/missiles/MissileCompareTable.vue:46`, figure cells :68,:72) plus the optimiser results table (`src/renderer/components/missiles/MissileOptimiserResults.vue:12,28`).
- Column headers are plain row labels (`<th scope="row">`), so the marker belongs beside the row label, not in the cell.
- **Other explanatory strings (2):**
  - `MD3.o1` `src/renderer/utilities/missile-designer.js:193-213` — 20 input-row hints (see the hint table in the tooltip ledger): Engines, Engine size each, Missile thrust modifier, Greatest thrust modifier, Overboost fuel multiplier, Fuel, Warhead, Warheads, ECM decoys, Active sensor, Thermal sensor, EM sensor, Geo sensor, Sensor resolution, Size limit, ECCM, Terminal guidance, Retargeting, Lurker, Laser warhead → **short tooltip via marker beside the row label, except the ones flagged below for correction** `PD`. verified in the ledger.
  - `MD3.o2` `src/renderer/utilities/missile-designer.js:216-230` — 13 figure-row hints and 13 `precision` lines → **hint: short tooltip; precision: card detail, with the caps and floors kept visible** `PD`. verified in the ledger.
- **Footer (`src/renderer/pages/missile-designer.vue:96`), 10 sentences, one row each:**
  - `MD3.1` `CB` "Use it to judge which alternative beats the baseline and to check a saved missile's stored figures against the rules." → card Comparison. *Evidence:* Purpose.
  - `MD3.2` `CB` "Alternatives are saved missiles, designs made from the tech the race holds, from a hypothetical next level or from typed figures." → card Comparison. *Evidence:* Draft sources `researched`, `hypothetical`, `manual`; saved designs (`src/renderer/utilities/missile-designer.js:3` header comment). Correct.
  - `MD3.3` `CB` "Every column carries the same inputs, figures and gated options, each figure with its provenance mark, and sizes in MSP, HS and tons." → card Comparison. *Evidence:* Rows come from `INPUT_ROWS`, `FIGURE_ROWS`, `GATED_OPTIONS` for every column (`src/renderer/utilities/missile-designer.js:557`); size in MSP, HS and tons (`src/renderer/components/missiles/MissileCompareTable.vue:134`). Correct.
  - `MD3.4` `CB+CD` "For a saved missile, the column shows the stored figures beside figures the rules rebuild from the levels the race holds that reproduce them." → CB: what the saved column shows; CD: how the rebuild works. *Evidence:* `savedColumn` compares stored against rebuilt (`src/renderer/utilities/missile-designer.js:571`). Correct.
  - `MD3.5` `CD` "Agreement means that some held level gives the figure." → card detail. *Evidence:* `matchLevels` takes a held level that reproduces the figure (`src/renderer/utilities/design-data.js:827`) and `judgeFigure` gives the verdict. Correct.
  - `MD3.6` `SV` "A figure the save lacks is unknown, never 0, and unknown or unsupported is never agreement." → stays visible: the Unknown and Unsupported verdict chips and the cell reason already carry it; the sentence moves to card body. *Evidence:* `judgeFigure` never returns agree for unknown or unsupported (`src/renderer/utilities/missile-designer.js:3` comment and `verdictText`). Correct.
  - `MD3.7` `CD+SV` "Size is the full MSP sum of every part, raised to the floor of 1 MSP (5 MSP for a ship decoy) and cut to the size limit." → CD: derivation; SV: the floor and the limit stay visible in the Size row precision line. *Evidence:* `clampSize` (`src/renderer/utilities/design-rules.js:614`), `MIN_MISSILE_SIZE` 1, `MIN_SHIP_DECOY_SIZE` 5 (`src/renderer/utilities/design-rules.js:484-485`). Correct.
  - `MD3.8` `SV` `SHARED:planner-figure` `PD` "The planner figure is the planner's own heuristic, not a game statistic, and is per warhead." → stays visible beside the planner figure (label, not a game statistic, per warhead). *Evidence:* `PLANNER_FIGURE_HINT` (`src/renderer/utilities/missile-designer.js:29`), rule `missileDesigner.plannerFigure` (`src/renderer/utilities/missile-designer.js:33-43`). Correct. *PD:* shared across panels.
  - `MD3.9` `SV` "The strength and the hit chance are those of one warhead, and neither is multiplied by the number of warheads." → stays visible (it limits the planner figure and the hit chance row). *Evidence:* same rule assumptions (`src/renderer/utilities/missile-designer.js:41`). Correct.
  - `MD3.10` `CD` "A saved missile's hit chance and planner figure use its recomputed speed and warhead." → card detail. *Evidence:* `savedColumn` builds `figures` from the evaluation of the rebuilt candidate, so the hit chance and the planner figure read the recomputed speed and warhead (`src/renderer/utilities/missile-designer.js:571`, `derived`). Correct.

### MD4 — Alternatives

- **Route / source:** `/missile-designer`, `src/renderer/pages/missile-designer.vue:101` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Edit each alternative missile's components, options and tech levels." Stays; counted, not dispositioned (question 12).
- **Anchor:** `missile-designer.alternatives` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:101`).
- **Scope and cards:** panel-scoped. Cards: Alternatives, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `missile-designer.compare` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to try another engine, warhead or option and to read why an option cannot be applied."
- **Controls (as named in the interface):** per draft: Name, "Tech of the page" | "Typed tech" toggle, "Remove", numeric fields (Engines, Engine size each, Thrust modifier, Fuel, Warhead, Warheads, ECM decoys, Active sensor, Thermal sensor, EM sensor, Geo sensor, Sensor resolution, Size limit), option checkboxes (ECCM, Terminal guidance, Retargeting, Lurker, Laser warhead), typed tech figures (one field for each tech line).
- **Inputs, data sources and prerequisites:** the typed text of each draft (`alternatives`, persisted `missileDesignerAlternatives`, race scope); the page's tech lines; saved-design seeds. At most 3 alternatives (`src/renderer/utilities/missile-designer.js:15`).
- **Data states:**
- no draft: "No design is made here yet. Seed one from the baseline or start from a blank design." (`src/renderer/pages/missile-designer.vue:106`).
- per-field error: message stays on the field (`errors`).
- blocked option: "Not applied: <reason>" under the option (`src/renderer/components/missiles/MissileDraftEditor.vue:22`).
- seeded: "Seeded from design N. The baseline keeps the figures the save stored." (`src/renderer/components/missiles/MissileDraftEditor.vue:11`).
- carried options: "Carried from the saved design and kept as it was: a second stage (design N), a ship decoy warhead, an enhanced radiation warhead." (`src/renderer/components/missiles/MissileDraftEditor.vue:25`).
- manual tech: "The tech figures typed here stand in for the race's levels: a figure left blank is unknown, and every result built on them is assumed." (`src/renderer/components/missiles/MissileDraftEditor.vue:27`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- none: no v-tooltip, title or hint prop; size fields add a caption "N HS · M tons" (`sizeNote`, `src/renderer/components/missiles/MissileDraftEditor.vue:112`).
- Field labels repeat the comparison row labels, whose hints exist only in the comparison table: the same definitions are needed beside the draft fields (marker plus the shared row hint, one source).
- **Other explanatory strings (4):**
  - `MD4.o1` `src/renderer/pages/missile-designer.vue:106` — "No design is made here yet. Seed one from the baseline or start from a blank design." → **SV**. empty state; instruction inside the empty state.
  - `MD4.o2` `src/renderer/components/missiles/MissileDraftEditor.vue:12` — "Seeded from design N. The baseline keeps the figures the save stored." → **SV**. states what the draft is a copy of; the second sentence is instructional (CB).
  - `MD4.o3` `src/renderer/components/missiles/MissileDraftEditor.vue:25` — "Carried from the saved design and kept as it was: …" → **SV**. limitation of the draft.
  - `MD4.o4` `src/renderer/components/missiles/MissileDraftEditor.vue:27` — "The tech figures typed here stand in for the race's levels: a figure left blank is unknown, and every result built on them is assumed." → **SV**. label that governs every figure (assumed).
- **Footer (`src/renderer/pages/missile-designer.vue:111`), 6 sentences, one row each:**
  - `MD4.1` `CB` "Use it to try another engine, warhead or option and to read why an option cannot be applied." → card Alternatives. *Evidence:* Purpose.
  - `MD4.2` `SV` "Text that is not a figure stays on its field with its error, and no number replaces it." → stays visible: the field error is the visible form; the sentence itself moves to card body. *Evidence:* `problemsOf` and `draftErrors` keep text on the field (`src/renderer/pages/missile-designer.vue:588`, `src/renderer/utilities/missile-designer.js:967`). Correct.
  - `MD4.3` `CB` "An option that needs a tech line with no level is not applied." → card Alternatives. *Evidence:* `blocked` options (`src/renderer/utilities/missile-designer.js:663`). Correct.
  - `MD4.4` `SV` "It is marked with its reason beside the option and on the column, and no figure of that column is shown, because any figure would be that of a missile without the option." → stays visible: "Not applied: <reason>" beside the option, the column's blocked line and the withheld notice already carry it. *Evidence:* `src/renderer/components/missiles/MissileCompareTable.vue:24-25`. Correct.
  - `MD4.5` `SV` "A second stage, a ship decoy and an enhanced radiation warhead are carried from a seeded design and not built." → stays visible: gated options show "Carried unchanged" or "Recorded, not modelled" with the reason. *Evidence:* `GATED_OPTIONS`, `gatedStateText` (`src/renderer/utilities/missile-designer.js:237-253`). Correct.
  - `MD4.6` `SV` "The game no longer designs a ground pod, so none is offered: a saved design that stores one is shown as it was saved, and a design seeded from it has none." → stays visible: the "Ground attack pod" gated row with its reason; the card keeps one clause. *Evidence:* `GATED_OPTIONS.groundPod` (`src/renderer/utilities/missile-designer.js:240`). Correct.

### MD5 — Missile optimiser

- **Route / source:** `/missile-designer`, `src/renderer/pages/missile-designer.vue:116` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Run a bounded search of missile engine, fuel, warhead and option sizes for one goal." Stays; counted, not dispositioned (question 12).
- **Anchor:** `missile-designer.optimiser` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:116`).
- **Scope and cards:** panel-scoped. Cards: Missile optimiser, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `missile-designer.search` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to take the best result of a search as an alternative to set beside the baseline."
- **Controls (as named in the interface):** Goal, Size limit (MSP), BP limit, Least range (km), Least speed (km/s), Hit chance (%), Results to keep; swept-figure table (engine size, thrust modifier, engine count, fuel, warhead size, warhead count × Least, Greatest, Step); option selects (ECCM, Terminal guidance, Laser warhead: Off, On, Both ways); buttons Optimise, Cancel, Match the baseline, Nominate the best, Copy, CSV.
- **Inputs, data sources and prerequisites:** the page's tech levels, scenario (target speed, jammer, modifier) and baseline; `missileRun` with `MISSILE_BUDGET` (`src/renderer/utilities/missile-optimizer.js:23`); `GOALS` (`src/renderer/utilities/missile-optimizer.js:59-105`).
- **Data states:**
- not run: no result block.
- running: progress bar "Optimising"; Cancel enabled.
- invalid input: "The optimisation does not run: <problems>" (`src/renderer/pages/missile-designer.vue:137`); failure "The optimisation failed: <error>" (`src/renderer/pages/missile-designer.vue:136`).
- stale: "The inputs changed after this result was found. Run the optimisation again to refresh it." (`src/renderer/pages/missile-designer.vue:142`).
- incomplete: warning "Incomplete search. <status>" and chip "Incomplete" (`src/renderer/pages/missile-designer.vue:143,118`).
- complete: status line and "The best N are listed; M more meet the limits." (`src/renderer/pages/missile-designer.vue:144-145`).
- empty: "None found so far." or "None meets the limits." (`optimiserEmptyText`, `src/renderer/pages/missile-designer.vue:746-749`).
- hypothetical: chip "Hypothetical tech" (`src/renderer/pages/missile-designer.vue:118`).
- hit chance unknown for a staged or decoy base: the `HIT_UNKNOWN` text (`src/renderer/utilities/missile-optimizer.js:1051`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- none: no tooltip or title; all fields have `aria-label`. The Goal select has no hint; the selected goal's objective and tie order appear as a visible caption (`optimiserGoalText`, `src/renderer/pages/missile-designer.vue:643-647`).
- 2 `provenance-mark` in the results tables (`src/renderer/components/missiles/MissileOptimiserResults.vue:11,28`).
- **Other explanatory strings (2):**
  - `MD5.o1` `src/renderer/components/missiles/MissileOptimiser.vue:13` — goal caption (objective plus ties), e.g. "The most damage per warhead among the missiles that reach the requested hit chance. Ties go to the higher hit chance, then the lower BP, then the smaller size." → **SV (always shown; names ranking)**. `GOALS` (`src/renderer/utilities/missile-optimizer.js:59-105`). Correct.
  - `MD5.o2` `src/renderer/components/missiles/MissileOptimiserResults.vue:16` — front caption (`describeMissileFront`) and "The first N of M efficient candidates are listed." (`src/renderer/components/missiles/MissileOptimiserResults.vue:33`) → **SV**. `src/renderer/utilities/missile-optimizer.js:1208`. Operational.
- **Footer (`src/renderer/pages/missile-designer.vue:149`), 10 sentences, one row each:**
  - `MD5.1` `CB` "Use it to take the best result of a search as an alternative to set beside the baseline." → card Missile optimiser. *Evidence:* Purpose; Nominate the best sets up to 3 alternatives (`nominations`, `src/renderer/utilities/missile-optimizer.js:953`).
  - `MD5.2` `CB` "The goals are the greatest warhead at a hit chance, the fastest, the longest range, the cheapest per warhead and the match of the baseline." → card Missile optimiser. *Evidence:* Five goals (`GOALS`, `src/renderer/utilities/missile-optimizer.js:59-105`): "Greatest warhead at a hit chance", "Fastest", "Longest range", "Cheapest per warhead", "Match a reference missile" (the page pins the baseline as the reference). Correct.
  - `MD5.3` `CB` "The best results are listed beside the efficient front and can be set beside the baseline as alternatives." → card Missile optimiser. *Evidence:* `optimiserFront` and `nominations`. Correct.
  - `MD5.4` `CD` "Every candidate of the domain must meet the size, cost, range and speed limits and the hit chance asked for, when one is set, and the missile is designed with the tech levels above." → card detail. *Evidence:* Hard limits: size, BP, speed, range, hit chance (`src/renderer/utilities/missile-optimizer.js:7` header comment); tech levels from the page (`optimiserTech`, `src/renderer/pages/missile-designer.vue:658`). Correct.
  - `MD5.5` `CD` `SHARED:hit-scenario` `PD` "The hit chance is the combat model's, against the scenario's target speed, jammer and tactical modifier." → card detail. *Evidence:* Hit chance via `missile-hit.js` with the scenario (`src/renderer/utilities/missile-optimizer.js:14`; `src/renderer/utilities/missile-hit.js`). Correct. *PD:* shared across panels.
  - `MD5.6` `SV` `SHARED:planner-figure` `PD` "The point-defence figure feeds the planner figure only, which is not a game statistic." → stays visible: planner figure label. *Evidence:* same as MD1 sentence 6. Correct. *PD:* shared across panels.
  - `MD5.7` `SV` "A missile on a second stage or a ship decoy has no hit chance, so a goal that needs one finds none." → stays visible: the `HIT_UNKNOWN` message appears when a goal needs a hit chance the base cannot give. *Evidence:* `hitBlocked = base.shipDecoy || base.stages > 0` (`src/renderer/utilities/missile-optimizer.js:637`), `HIT_UNKNOWN` (`src/renderer/utilities/missile-optimizer.js:1051`). Correct.
  - `MD5.8` `SV` "Cheapest per warhead leaves out a missile with no warhead." → stays visible: the goal text carries it ("the goal is undefined for it and it is rejected"). *Evidence:* `GOALS.cheapest.objective` (`src/renderer/utilities/missile-optimizer.js:90`). Correct.
  - `MD5.9` `CD+SV` `SHARED:front-limit` `PD` "The efficient front holds every candidate within the limits that no other beats on all the compared figures, however many results are kept, up to 2,000 sets." → CD: front derivation; SV: "up to 2,000 sets" is a cap and stays visible in the front caption. *Evidence:* `FRONT_LIMIT` 2,000 (`src/renderer/utilities/pareto.js:7`), caption via `describeFront` "The comparison holds at most N sets". Correct. *PD:* shared across panels.
  - `MD5.10` `SV` "A run stops at 200,000 candidates or 30 seconds and is then marked incomplete, never given as an answer for the whole domain." → stays visible: the budget is a cap and the incomplete label governs the result. *Evidence:* `MISSILE_BUDGET` 200,000 candidates and 30,000 ms (`src/renderer/utilities/missile-optimizer.js:23`). Correct; the page shows "Incomplete search. <status>" when a budget ends the run.

### MD6 — Launcher coverage

- **Route / source:** `/missile-designer`, `src/renderer/pages/missile-designer.vue:154` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare the launching ship's missile fire control and search sensor with the missile's own sensor and range." Stays; counted, not dispositioned (question 12).
- **Anchor:** `missile-designer.launcher` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:154`).
- **Scope and cards:** panel-scoped. Cards: Launcher coverage, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `missile-designer.search` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to decide whether the launching ship needs a better sensor or fire control for the missile's range."
- **Controls (as named in the interface):** Target sensor jammer, then for each role (Missile fire control, Search sensor) a saved-sensor picker ("Typed figures" placeholder, clearable) and three typed fields Maximum range (km), Resolution (HS), ECCM, then the missile table (Missile, Its own sensor's reach, Greatest range, Fire control against its range, Fire control against its own sensor's reach).
- **Inputs, data sources and prerequisites:** saved sensors and fire controls of the race (`loadSensorFixture`, `SENSOR_COMPONENT_TYPES`), the scenario's target signature, the pinned baseline and the optimiser result as missiles (`launcherView`, `src/renderer/utilities/launcher-coverage.js:110-127`). Persisted: `missileLauncherSensors` (race), `missileLauncherJammer`.
- **Data states:**
- no missile: "No baseline is pinned and no optimisation has been run for the current inputs, so no missile is set beside the sensors yet." (`src/renderer/components/missiles/LauncherCoverage.vue:14`).
- unknown coverage: each sensor row text "unknown: <reason>" (`describeLink`, `src/renderer/utilities/launcher-coverage.js:106`).
- typed figure error: field message.
- saved sensor missing: coverage unknown, never replaced by typed figures (`launchSensorMissing`, `src/renderer/utilities/launcher-coverage.js:32`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- none; field `aria-label`s only.
- **Other explanatory strings (1):**
  - `MD6.o1` `src/renderer/components/missiles/LauncherCoverage.vue:14` — empty-state sentence → **SV**. operational prompt.
- **Footer (`src/renderer/pages/missile-designer.vue:161`), 6 sentences, one row each:**
  - `MD6.1` `CB` "Use it to decide whether the launching ship needs a better sensor or fire control for the missile's range." → card Launcher coverage. *Evidence:* Purpose.
  - `MD6.2` `CB+SV` "Each sensor is a saved one of the race or typed figures, and the coverage of the target comes from the same detection rule as the Sensor Planner; a figure that is missing is unknown and never 0." → CB: what the sensors are; SV: "a figure that is missing is unknown and never 0" stays visible, as the row text "unknown: <reason>". *Evidence:* `src/renderer/utilities/launcher-coverage.js:3` header comment, `describeLink` (`src/renderer/utilities/launcher-coverage.js:106`). Correct. "The same detection rule as the Sensor Planner": `sensorEffectiveRange` (`src/renderer/utilities/design-rules.js:1276`) is the rule the sensors page uses. Correct.
  - `MD6.3` `CD` `SHARED:jammer-factor` `PD` "A sensor reaches a target at its maximum range, cut by the square of the target's signature over the sensor's resolution when the target is under it, and by 0.75 for each point the target's sensor jammer is above the sensor's ECCM." → card detail. *Evidence:* `sensorResolutionFactor` is (signature / resolution)² when the signature is under the resolution (`src/renderer/utilities/design-rules.js:1185`); `sensorJammerFactor` is 0.75^(jammer − ECCM) above the ECCM (`src/renderer/utilities/design-rules.js:1188`, `SENSOR_JAMMER_BASE` 0.75). Correct; the sentence says "by 0.75 for each point", the multiplication is geometric. *PD:* shared across panels.
  - `MD6.4` `CB` `SHARED:hit-scenario` `PD` "The target signature is that of the scenario above, and the sensor jammer is its own figure, a blank one meaning none, not the missile jammer of the hit chance." → card Launcher coverage. *Evidence:* `launcherJammer` is separate from `hitJammer` (`src/renderer/pages/missile-designer.vue:316,316`). Correct. *PD:* shared across panels.
  - `MD6.5` `SV` "A saved sensor that is not in this save has no figures: its coverage is unknown and the typed figures are not used in its place." → stays visible: the row text states the missing figure. *Evidence:* `launchSensorMissing` (`src/renderer/utilities/launcher-coverage.js:32`). Correct.
  - `MD6.6` `CD` "The missile's own sensor and the launching ship's are never added: a fire control that reaches the whole range of a missile can guide it with no sensor of its own, and a missile whose own sensor reaches less than the shot is guided from the ship." → card detail. *Evidence:* `launcherView` compares each member separately (`src/renderer/utilities/launcher-coverage.js:83-104,110-127`). Correct: the coverage columns judge "fire control against its range" and "against its own sensor's reach" and never sum.

### MD7 — Sensor sizing for the target

- **Route / source:** `/missile-designer`, `src/renderer/pages/missile-designer.vue:166` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Find the smallest search sensor and missile fire control that detect the scenario's target at the missile's range." Stays; counted, not dispositioned (question 12).
- **Anchor:** `missile-designer.sensor-sizing` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:166`). The table is the shared `ActiveSizingPanel` (`src/renderer/components/sensors/ActiveSizingPanel.vue`), rendered by this page and by /sensors: the component holds no anchor; each page puts its own id on its own container (`missile-designer.sensor-sizing` here, `sensors.active-sizing` on /sensors).
- **Scope and cards:** panel-scoped. Cards: Sensor sizing for the target, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `missile-designer.search` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to choose the resolution whose sensor and fire control fit the space the ship can spare."
- **Controls (as named in the interface):** Wanted range (km, blank takes the baseline's range), Target sensor jammer (blank takes the launcher card's figure), Resolution (Best or a legal resolution), page link "Active mode" to /sensors.
- **Inputs, data sources and prerequisites:** `activeSizing` (`src/renderer/utilities/sensor-planner.js:284`), the scenario's target signature, the baseline's range, the launcher jammer, the sensor tech lines (`sensorTechOf`, `src/renderer/pages/missile-designer.vue:420-436`).
- **Data states:**
- no wanted range or signature: sizing request empty (`sizingEmpty`, `src/renderer/utilities/sensor-view.js`) with the reason shown in place of the table.
- populated: rows per resolution with Best chip and verdict.
- infeasible resolution: the row text names which member has no legal size; unavailable cells read "Unknown".
- hypothetical tech: warning "Hypothetical tech is in use: …" (`src/renderer/pages/missile-designer.vue:186`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 10 `provenance-mark` in the sizing table (`src/renderer/components/sensors/ActiveSizingPanel.vue:24-34`); headers plain.
- no title or tooltip.
- **Other explanatory strings (2):**
  - `MD7.o1` `src/renderer/pages/missile-designer.vue:185` — "Tech in effect: <lines>." → **SV**. `embedTechText` (`src/renderer/pages/missile-designer.vue:403-407`): names the sensor tech lines in use, "not researched" where absent.
  - `MD7.o2` `src/renderer/pages/missile-designer.vue:186` — "Hypothetical tech is in use: <assumptions>." → **SV**. hypothetical label.
- **Footer (`src/renderer/pages/missile-designer.vue:191`), 7 sentences, one row each:**
  - `MD7.1` `CB` "Use it to choose the resolution whose sensor and fire control fit the space the ship can spare." → card Sensor sizing. *Evidence:* Purpose.
  - `MD7.2` `CD` `SHARED:active-sizing-table` `PD` "Sizes come from the race's tech at each legal resolution." → card detail. *Evidence:* `SENSOR_RESOLUTIONS_HS` (`src/renderer/utilities/design-rules.js:1179`) and `sensorSizeForRange` (`src/renderer/utilities/design-rules.js:1364`). Correct. *PD:* shared across panels.
  - `MD7.3` `CB+DEL` **PARTLY WRONG** "The range and the jammer start from the baseline and the launcher card and can be changed here without changing them there, and the tech levels in effect are those chosen above." → CB: range and jammer prefill; DEL: "the tech levels in effect are those chosen above". *Evidence:* `embedSizing` takes the baseline's range and the launcher's jammer when the fields are blank (`src/renderer/pages/missile-designer.vue:422-427`). The tech is `sensorTechOf(tech, techResolution)` (`src/renderer/pages/missile-designer.vue:399,439-441`): it reads the sensor tech lines (strength, EM, ECCM, hardening; `src/renderer/utilities/sensor-planner.js:63-74`), none of which this page's Tech levels panel offers (`DESIGN_LINES`, `src/renderer/utilities/missile-designer.js:82`). The level is the game's pick, or a hypothetical level kept in the scenario record. Rewrite per the "Tech in effect" line.
  - `MD7.4` `CB+SV` "The target is the signature typed in the scenario above, and the wanted range starts at the range of the pinned baseline missile; a blank range or signature leaves the sizing unknown, never 0." → CB: where the values start; SV: blank range or signature gives an unknown sizing, never 0. *Evidence:* `embedTarget` returns `unavailable` for a blank or non-positive signature (`src/renderer/pages/missile-designer.vue:414-419`); `sizingEmpty`. Correct.
  - `MD7.5` `DEL` **WRONG** "Each row sizes the search sensor and the missile fire control at one resolution, from the sensor tech levels the Tech menu above holds." → delete as wrong: this page has no Tech menu. *Evidence:* The Tech menu belongs to the Sensors page (`SensorTechLevels`, `src/renderer/components/sensors/SensorTechLevels.vue`); this page's tech is the Tech levels panel above and carries no sensor lines (see sentence 3). Replace with the visible "Tech in effect" line.
  - `MD7.6` `SV` `SHARED:jammer-factor` `PD` "The jammer is the target's sensor jammer, not the missile jammer of the hit chance." → stays visible as the field label "Target sensor jammer" with the tooltip; the sentence moves to card body. *Evidence:* `sensorJammerFactor` takes the sensor jammer only (`src/renderer/utilities/design-rules.js:1188`); the hit chance has its own missile jammer. Correct. *PD:* shared across panels; help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `MD7.7` `CB` "The Sensor Planner shows the same sizing with the target by size or class, the saved pair and the hardening and ECCM levels." → card Sensor sizing. *Evidence:* Sensors page modes (`active`, `passive`, `beam`) and the hardening and ECCM tech levels (`src/renderer/utilities/sensor-planner.js:63-74`). Correct.

### MD8 — Saved comparisons

- **Route / source:** `/missile-designer`, `src/renderer/pages/missile-designer.vue:196` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Save and reopen missile comparisons for this campaign branch." Stays; counted, not dispositioned (question 12).
- **Anchor:** `missile-designer.records` on the `v-card.panel` (`src/renderer/pages/missile-designer.vue:196`).
- **Scope and cards:** panel-scoped. Cards: Saved comparisons, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `missile-designer.search` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to see how the same designs fare once the save moves on, by reopening a comparison against it."
- **Controls (as named in the interface):** "Name of this comparison", "Save" / "Save new", "Save as new", "New", per entry "Open" / "Move to this save" and "Delete", "Write over it" on conflict.
- **Inputs, data sources and prerequisites:** the scenario repository (campaign and branch scope, `readDesigns`, `src/renderer/utilities/missile-designer.js:1050`) and the page state; `DESIGNER_KIND` records, `policy: 'branch'` (`src/renderer/utilities/missile-designer.js:1145`). Prerequisite: a settled campaign and branch (`scope`, `src/renderer/pages/missile-designer.vue:372-374`).
- **Data states:**
- no record: "No comparison is kept for the race on this branch." (`src/renderer/pages/missile-designer.vue:216`).
- records unavailable: `recordNotice` (`src/renderer/pages/missile-designer.vue:629`).
- name missing: field error (`recordNameError`).
- conflict: "The comparison <name> was changed elsewhere since it was opened. Write over it" (`src/renderer/pages/missile-designer.vue:215`).
- entry flags: chip "Saved at a later game time"; chip "N saved design(s) changed or gone".
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- none; buttons carry `aria-label`s.
- **Other explanatory strings (1):**
  - `MD8.o1` `src/renderer/pages/missile-designer.vue:1062` — entry summary `recordSummary`: "Baseline design N · K saved and M designed alternatives · target N km/s, PD N km/s · N tech levels chosen / the tech of the save" → **SV**. derived from the payload only.
- **Footer (`src/renderer/pages/missile-designer.vue:231`), 9 sentences, one row each:**
  - `MD8.1` `CB` "Use it to see how the same designs fare once the save moves on, by reopening a comparison against it." → card Saved comparisons. *Evidence:* Purpose.
  - `MD8.2` `CB+CD` "A comparison holds the baseline, the alternatives as typed, the scenario and the tech levels chosen on this page, never a figure of the save." → CB: what is stored; CD: payload. *Evidence:* `payloadOf` stores name, baselineId, alternatives, scenario fields as text and tech choices (`src/renderer/utilities/missile-designer.js:1205`). Correct.
  - `MD8.3` `CB` "It is kept on this branch of the campaign." → card Saved comparisons. *Evidence:* `policy: 'branch'` (`src/renderer/utilities/missile-designer.js:1145`). Correct.
  - `MD8.4` `CD` "Inputs are stored as text, and tech levels by tech ID and name." → card detail. *Evidence:* `payloadOf` (`src/renderer/utilities/missile-designer.js:1205`): scenario as text, `tech: copyOf(tech)`; linked designs fingerprinted by name and figures (`src/renderer/utilities/missile-designer.js:1015`). Correct.
  - `MD8.5` `CB` "Opening a comparison works every figure out again from the save." → card Saved comparisons. *Evidence:* The record holds inputs; every figure is `compareDesigns` over the open save. Correct.
  - `MD8.6` `SV` "One made at a later game time is listed but not applied until moved to this save." → stays visible: chip "Saved at a later game time" and the "Move to this save" button. *Evidence:* `ahead` flag (`src/renderer/utilities/missile-designer.js:1049`). Correct.
  - `MD8.7` `SV` "A level that is no longer a level the race has, or whose tech changed, reads as unresolved and named, and that line designs with the game's pick." → stays visible: the column of `missingLinks` and the line notices from `techScenario.notes`. *Evidence:* `savedChoices` and `resolveChoices` (`src/renderer/utilities/tech-scenarios.js:181`). Correct.
  - `MD8.8` `SV` "A saved missile that a comparison names and that has changed or is gone is flagged and never re-pointed." → stays visible: chip "N saved designs changed or gone". *Evidence:* links `status !== 'linked'` (`src/renderer/pages/missile-designer.vue:1058`); never rebound (`src/renderer/utilities/missile-designer.js:1015`). Correct.
  - `MD8.9` `SV` "Nothing is written into the Aurora save." → stays visible: the guarantee "Nothing is written into the Aurora save" is a safety statement. Keep a compact visible line near Save, or state it in the Save button's help. *Evidence:* the repository writes app-side records (`registerDesigner`, scenario repository); `saveDesign` creates a record (`src/renderer/utilities/missile-designer.js:1123-1145`). Correct.

### Page `/sensors`

### SE0 — Mode toolbar, Tech menu, notices and stat tiles (page chrome, not a panel) [page chrome]

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:7`
- **Anchor:** `sensors.toolbar` on `div.toolbar` (`src/renderer/pages/sensors.vue:7`); `sensors.tech-levels` on the Tech button inside `SensorTechLevels` (`src/renderer/components/sensors/SensorTechLevels.vue:4`, the component holds no anchor; the page wraps it at `src/renderer/pages/sensors.vue:92-94` and puts the id on that `div.tool`). The Tech menu body renders only while open, so the anchor sits on the activator.
- **Scope:** page chrome, not a panel. Cards that would sit here: Mode and target fields (toolbar), Tech levels (menu button). Every destination in this block is `pending design`: the controls serve the panels named in each row, so a panel-scoped guide has no home for them yet.
- **Controls (as named in the interface):** Mode toggle (Passive | Active | Beam, `src/renderer/pages/sensors.vue:11`). Active: Target kind toggle, Target size (t) or Target class or Missile size (MSP), Wanted range (km), Resolution select, Jammer. Beam: Wanted range, Wanted tracking speed, Single weapon switch (only when the race offers it, `src/renderer/pages/sensors.vue:55`). Passive: Speed shares (%), Enemy thermal sensitivity, Enemy EM sensitivity, Enemy active range, Enemy resolution, Proposed sensor size (HS), Class for the speed and reduction panels. All modes: Hide obsolete, Tech menu.
- **Inputs, data sources and prerequisites:** ship classes, researched sensor designs, race tech (`loadRaceTech`), scenario record for hypothetical tech choices (`readScenario`); persisted field values (`persistedView`); a handed-over missile target (`handoff` from the link, `resolveMissileTarget`).
- **Data states:**
- loading / error: `load-state` (`src/renderer/pages/sensors.vue:4`); everything below is inside `v-if="ready"`.
- field problems: warning alerts `input-problem` (`src/renderer/pages/sensors.vue:97`) from `figureProblem`; a blank field is unknown, never 0 (placeholders read "Unknown" or "None").
- hypothetical tech: warning alert `hypotheticalNotice` (`src/renderer/pages/sensors.vue:98`) and, per tech line, "Hypothetical: the results use a level the race has not researched." in the menu.
- unresolved tech choice: warning alert per choice (`src/renderer/pages/sensors.vue:99`).
- no classes: info alert (`src/renderer/pages/sensors.vue:101`), passive mode only.
- link problems: dismissible alerts for an unreadable handover (`src/renderer/pages/sensors.vue:102`) and a design the link names but the mode does not list (`src/renderer/pages/sensors.vue:103`); focus chip "Focused design" (`src/renderer/pages/sensors.vue:100`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- Jammer field native `:title` (`src/renderer/pages/sensors.vue:43`), set only for a missile target: "A missile target takes no jammer, for the search sensor or the missile fire control. The figure is kept for a ship target." Hover-only on a text field. The visible chip "Not applied" (`src/renderer/pages/sensors.vue:42`) carries the state; the reason is invisible. Becomes visible text or a field hint.
- Tech button icon `title="A hypothetical level is in use"` (`src/renderer/components/sensors/SensorTechLevels.vue:4`): the hypothetical state shows only through that icon, hover-only. The page alert (`src/renderer/pages/sensors.vue:98`) carries it, but only when a line of the open mode has a hypothetical assumption. The state is operational and must be visible on the button itself.
- every field has an `aria-label` (`src/renderer/pages/sensors.vue:10-85`): names only, no tooltip.
- `page-link` icon buttons (shared component, `src/renderer/components/page/PageLink.vue:3`): native `title` and `aria-label` of "<page>: <name>", hover-only for sighted keyboard users; used here in the Tech menu (`src/renderer/components/sensors/SensorTechLevels.vue:15`).
- **Other explanatory strings (10):**
  - `SE0.o1` `src/renderer/components/sensors/SensorTechLevels.vue:8` — "Each line starts at the level the game designs with. A lower level shows what a sensor built before the latest research would be. The next tech choice is a hypothetical level the race has not researched: every result built on it is marked hypothetical, and a level with a missing prerequisite says so. The three modes use these lines together." → **CB, SHARED:tech-levels** `SHARED:tech-levels` `PD`. `gamePick` default (`src/renderer/utilities/race-tech.js:144`); hypothetical marks (`src/renderer/utilities/sensor-planner.js:114`). The sentence is word for word the one on /propulsion (Tech menu) and the idea of /missile-designer (Tech levels panel). Last sentence: lines shared by the three modes (`SENSOR_MODE_LINES`, `src/renderer/utilities/sensor-planner.js:74`).
  - `SE0.o2` `src/renderer/components/sensors/SensorTechLevels.vue:9` — `scenarioNotice` (record unreadable, write failed, later-game-time) → **SV**. operational.
  - `SE0.o3` `src/renderer/components/sensors/SensorTechLevels.vue:13` — "Hypothetical: the results use a level the race has not researched." → **SV**. state label of a line.
  - `SE0.o4` `src/renderer/components/sensors/SensorTechLevels.vue:14` — `line.unresolvedText` with a "Forget the choice" button → **SV**. operational (a stored choice the save cannot honour).
  - `SE0.o5` `src/renderer/components/sensors/SensorTechLevels.vue:15-17` — "Next: <tech>", "No further level is researchable now.", "Not researched" → **SV**. state of a line.
  - `SE0.o6` `src/renderer/pages/sensors.vue:98` — `hypotheticalNotice` "Hypothetical tech is in use, so the figures built on it carry the assumption in their marks: …" → **SV**. `SENSOR_MODE_LINES[mode]` assumptions (`src/renderer/pages/sensors.vue:974`). Correct: lists only the lines of the open mode.
  - `SE0.o7` `src/renderer/pages/sensors.vue:97` — `input-problem` alerts from `figureProblem` → **SV**. operational.
  - `SE0.o8` `src/renderer/pages/sensors.vue:101` — "The race has no ship classes." → **SV**. state notice.
  - `SE0.o9` `src/renderer/pages/sensors.vue:42-43` — Jammer chip "Not applied" and the field title → **SV (chip), CB (title text, SHARED:missile-no-jammer)** `SHARED:missile-no-jammer` `PD`. `jammerIdle` is `targetKind === 'missile'` (`src/renderer/pages/sensors.vue:1015`); `targetOf` marks `searchJammer` and `fireControlJammer` false for a missile (`src/renderer/utilities/sensor-planner.js:177`).
  - `SE0.o10` `src/renderer/pages/sensors.vue:311,500` — Stat tiles of the open mode (`activeTiles`, `beamTileList`) → **SV**. tiles carry range reached, size needed, best resolution, cost (`src/renderer/utilities/sensor-planner.js:284` `tiles`) and range, tracking, size, cost for beam (`src/renderer/utilities/sensor-planner.js:541` `tiles`); the shared `StatTiles` renders `note` and `title` (see the ledger).

### SE1 — Missile from the Missile Designer (handover)

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:104` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Review the missile imported from Missile Designer, including the scenario and tech used to evaluate it." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.handoff` on the `v-card.panel` (`src/renderer/pages/sensors.vue:104`); the panel exists only while a handover is in the link (`v-if="handoffResolution"`), so the id is conditional and keeps its identity.
- **Scope and cards:** panel-scoped. Cards: Missile from the Missile Designer (handover), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.active` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to check that the sizing below starts from the missile and scenario intended."
- **Controls (as named in the interface):** none besides two links (back to the Missile Designer, row in Designed Tech); chips "In the sizing" or "Edited since".
- **Inputs, data sources and prerequisites:** the link's missile target (`handoff`), the open save's standing of a saved missile (`loadMissileStanding`), the race's tech (`resolveMissileTarget`, `src/renderer/utilities/planner-links.js:191`). Prerequisite: arrival from the Missile Designer.
- **Data states:**
- absent: no handover in the link (panel not rendered).
- pending: a saved missile whose standing is not read yet (no figures).
- not applied: warning alert with the reason (`src/renderer/pages/sensors.vue:110`).
- held: chip "In the sizing"; figure table with marks.
- edited: chip "Edited since" and an info alert (`src/renderer/pages/sensors.vue:106`) saying the target is now the typed one.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 5 `provenance-mark` in the figure rows (`src/renderer/pages/sensors.vue:117`), visible mark; the rule note is hover-only.
- `data-planner-link` attributes are test hooks, not copy.
- **Other explanatory strings (3):**
  - `SE1.o1` `src/renderer/pages/sensors.vue:112` — "The sizing inputs were edited after the handover, so the target is the one typed above and no longer carries the missile's provenance. Entering the figures below again restores it." → **SV**. operational state of the panel; `handoffHeld` (`src/renderer/pages/sensors.vue:1279`). Correct for the inputs it compares (see sentence 8 below).
  - `SE1.o2` `src/renderer/pages/sensors.vue:113-120` — Figure table rows "Size", "Wanted range", "Target signature evaluated under", "Resolution", "Jammer" (unit "not applied" or "Not carried") → **SV**. `handoffFigures` (`src/renderer/pages/sensors.vue:1316`).
  - `SE1.o3` `src/renderer/pages/sensors.vue:121-125` — Notes (`handoffResolution.notes`) and the "Tech the missile is built on" list with per-level state text → **SV**. `resolveMissileTarget` notes (`src/renderer/utilities/planner-links.js:191`). Operational.
- **Footer (`src/renderer/pages/sensors.vue:134`), 8 sentences, one row each:**
  - `SE1.1` `CB` "Use it to check that the sizing below starts from the missile and scenario intended." → card Handed-over missile (purpose). *Evidence:* Instruction; no code claim.
  - `SE1.2` `CB` "The size and the range are those the Missile Designer evaluated, with the range being the wanted range of the sizing." → card Handed-over missile. *Evidence:* Size and range come from the link; the range is put in the wanted range (`applyHandoff` sets `wantedRange` and `targetMsp`, `src/renderer/pages/sensors.vue:1279` compares them). Correct.
  - `SE1.3` `CD` "A saved missile is checked against the save and keeps the detection rule's own status while its stored size and range are the ones handed over." → card detail. *Evidence:* A saved missile "as the save stores it" has the detection rule's own status (`src/renderer/utilities/planner-links.js:191`, `status = … getRule(SENSOR_RULES.detection).verification`). Correct.
  - `SE1.4` `CD+DEL` **PARTLY WRONG** "A candidate, a hypothetical or typed tech level, or a saved missile that changed since is marked assumed in every figure the target feeds." → CD: the statuses; DEL partly wrong: "A candidate … is marked assumed". *Evidence:* Only a hypothetical or typed (manual) source, a changed saved missile, an unusable tech level or a researched-tech candidate with no named tech level is Assumed (`weakened`, `src/renderer/utilities/planner-links.js:191`). A candidate on researched tech whose link names usable levels keeps the detection rule's own status with its note. Rewrite as: figures are Assumed for a candidate on hypothetical or typed tech, for a saved missile that changed since the link was made, and for a tech level that cannot be used.
  - `SE1.5` `CB` "The signature and resolution are the scenario of the Missile Designer." → card Handed-over missile. *Evidence:* Signature and resolution are the scenario carried in the link and are marked Assumed, or Unavailable ("the link carries none", `src/renderer/utilities/planner-links.js`; `src/renderer/pages/sensors.vue:1316`). Correct.
  - `SE1.6` `SV` `SHARED:missile-no-jammer` `PD` "The jammer is listed as carried but is not applied." → stays visible: the Jammer row already shows "not applied" as its unit; the sentence is the reason. *Evidence:* `scenario(target.jammer, …, ['a missile target takes no jammer, so the figure is not applied to the sizing'])` (`src/renderer/pages/sensors.vue:1316`). Correct. SHARED:missile-no-jammer. *PD:* shared across panels.
  - `SE1.7` `CB` `SHARED:missile-no-jammer` `PD` "A missile target takes no jammer, so the sizing does not read it, and the jammer typed in the toolbar is left as it was." → card Handed-over missile, SHARED:missile-no-jammer. *Evidence:* `targetOf` sets `searchJammer` false for a missile (`src/renderer/utilities/sensor-planner.js:177`); the toolbar jammer value is left (`jammerIdle`). Correct. *PD:* shared across panels.
  - `SE1.8` `CB+DEL` **PARTLY WRONG** "Editing a sizing input ends the handover." → CB: what ends the handover; DEL partly wrong: "Editing a sizing input ends the handover" is overbroad. *Evidence:* `handoffHeld` compares the mode, the target kind, the missile size, the wanted range and the resolution only when the link carried one (`src/renderer/pages/sensors.vue:1279`); the jammer and the tech levels are not compared. Rewrite: editing the mode, target kind, missile size, wanted range or a carried resolution ends it.

### SE2 — Signatures

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:138` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare class thermal and EM signatures and cloaked cross-sections with the detection ranges of entered enemy sensors." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.signatures` on the `v-card.panel` (`src/renderer/pages/sensors.vue:138`); the status legend sits at `src/renderer/pages/sensors.vue:145-148` inside it.
- **Scope and cards:** panel-scoped. Cards: Signatures, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.passive` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to decide which class to hide with a cloak, a quieter engine or a slower cruise."
- **Controls (as named in the interface):** two sortable tables with page-size menus (`src/renderer/pages/sensors.vue:151,179`): "Signatures of the classes" and "Reach of the enemy sensors (million km)"; Speed shares, Enemy sensor fields and Hide obsolete come from the toolbar (page chrome); a chip "N of M classes".
- **Inputs, data sources and prerequisites:** ship classes with engines, cloaks, shields, active sensors and the stored thermal, cross-section and sensor reduction (`classSignatures`, `src/renderer/utilities/signatures.js:169`); enemy figures typed in the toolbar (`enemy`, `src/renderer/pages/sensors.vue:799`). Prerequisite: passive mode; classes with known size.
- **Data states:**
- no classes: table text "No class to show." and the info alert (SE0).
- unknown figure: cell "Unknown" and an Unavailable mark (`shown`, `src/renderer/pages/sensors.vue:1488`); never 0.
- stored figure disagrees with the rule: warning icon beside the cross-section or the full-speed thermal figure (`src/renderer/pages/sensors.vue:161,167`).
- cloaked: caption "Cloaked", and a separate uncloaked cross-section column.
- several active sensors: caption "N sensors, each alone" (`src/renderer/pages/sensors.vue:172`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- warning icon `:title` (`src/renderer/pages/sensors.vue:161` and :167) holds `disagreement(...)`: "The save stores X for the cross-section of this class and the rule gives Y." Hover-only on a non-focusable icon: the only place a stored-versus-rule mismatch is stated. Must become visible text or a focusable marker.
- EM active cell `:title="activeEmText(item)"` (`src/renderer/pages/sensors.vue:171`): lists each active sensor's EM figure ("name: value; …") or "The class has no active sensor." Hover-only on a plain span, no icon; the figures behind the caption "N sensors, each alone" are invisible without a pointer.
- status legend (`src/renderer/pages/sensors.vue:145-148`): 4 marks with `statusMeaning`, visible; SHARED:status-marks (also the basis block of /propulsion and every mark title).
- many `provenance-mark` in cells (`src/renderer/pages/sensors.vue:152-205`).
- **Other explanatory strings (2):**
  - `SE2.o1` `src/renderer/pages/sensors.vue:147` — Legend "Confirmed / Estimated / Assumed / Unavailable" with meaning text (`STATUS_MARKS[status].meaning`, `src/renderer/utilities/provenance.js:19-24`) → **SV, SHARED:status-marks** `SHARED:status-marks`. The Confirmed meaning reads "Observed in the save, or reproduced exactly by a rule checked against saved data." Operational vocabulary.
  - `SE2.o2` `src/renderer/pages/sensors.vue:149,177` — Sub-headings "Signatures of the classes", "Reach of the enemy sensors (million km)" → **SV**. labels.
- **Footer (`src/renderer/pages/sensors.vue:189`), 8 sentences, one row each:**
  - `SE2.1` `CB` "Use it to decide which class to hide with a cloak, a quieter engine or a slower cruise." → card Signatures (purpose). *Evidence:* Instruction; no code claim.
  - `SE2.2` `CD` "At rest a class shows a twentieth of its size in HS as thermal signature; moving, it shows the larger of that and the engines' summed power times thermal rating times the share of top speed, unless the mounted power gives a top speed of 0, when it shows nothing." → card detail. *Evidence:* `thermalSignature`: a twentieth of the size with no move orders; with move orders the larger of that floor and engine power times thermal rating times share; a top speed of 0 leaves nothing (`src/renderer/utilities/design-rules.js:136`). Correct.
  - `SE2.3` `CD+SV` `PD` "The sum is compared with the signature the save stores for the class, and a warning icon names a stored figure the rule does not reproduce." → CD: how the sum is compared; SV: the mismatch statement itself, now hover-only on the icon. *Evidence:* `agrees` (`src/renderer/utilities/signatures.js:169`) sets the icon; the icon names the figure only through its `title` (`src/renderer/pages/sensors.vue:161,167`). The icon shows for the cross-section too, which the sentence does not say; it covers the full-speed thermal column only, not the other shares. Correct but incomplete. *PD:* help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `SE2.4` `CD` `SHARED:cross-section` `PD` "The cross-section is the one the save stores; where the save stores none, it is the class size times the rating of the last cloak that fits the class, never under 0.3, and an active sensor sees the size instead when the cloak is damaged." → card detail, SHARED:cross-section. *Evidence:* `crossSectionOf`: the stored value is used; otherwise the size times the last fitting cloak's rating, never under 0.3 (`src/renderer/utilities/signatures.js:123`, `src/renderer/utilities/design-rules.js:1318`, #classCrossSection, `CROSS_SECTION_MIN` 0.3); uncloaked is the size alone. Correct. *PD:* shared across panels.
  - `SE2.5` `CD+SV` "EM is estimated from the shield strength and the active sensors switched on, since the saves store no emission." → CD: the arithmetic; SV: the Estimated label of EM (design.emEmission is `estimated`, `src/renderer/utilities/design-rules.js:1544-1551`). *Evidence:* Shield EM is strength times 30 (`SHIELD_EM_MULTIPLIER`); an active sensor's is strength times resolution, each cut to a whole number, never under 1, each design seen alone (`src/renderer/utilities/design-rules.js:1334`, #shieldEmission). Correct.
  - `SE2.6` `SV` `SHARED:typed-enemy-figures` `PD` "The enemy figures are typed assumptions: a blank one is unknown and never 0, and nothing of another empire is read from the save." → stays visible beside the enemy fields: assumed, blank is unknown never 0. *Evidence:* `typedFigure` (`src/renderer/pages/sensors.vue:799-806`) returns Assumed or unavailable. Correct. SHARED:typed-enemy-figures (also Speed and detection, Passive range). *PD:* shared across panels.
  - `SE2.7` `SV` "The EM figure assumes shields at full strength and the thermal figure comes from the class's engines at the chosen share, so shields below full strength, damaged engines, overhaul, towing and nebulae change the real figures; a hypothetical cloak is not sized here." → stays visible: limitation of the EM and thermal figures; `overhaul` and `nebulae` have no code evidence. *Evidence:* The assumption list names shields at full strength, damaged engines, towing (`src/renderer/utilities/design-rules.js:1550` and the thermal note at :1509); nothing in the app models overhaul or nebulae, so those two are game-rule claims no code settles (question). A hypothetical cloak is not sized here: `crossSectionOf` reads only the class's cloaks. Correct for the rest.
  - `SE2.8` `CB` `SHARED:speed-shares` `PD` "The speed shares are percentages of top speed typed in the toolbar, separated by commas; idle and full speed are always shown beside them." → card Signatures. *Evidence:* `readSpeedShares` (`src/renderer/utilities/signatures.js:31-32`): percentages above 0 and at most 100, 0 and 1 always present, sorted, no duplicates. Correct. SHARED:speed-shares (also Speed and detection, Thermal reduction). *PD:* shared across panels.

### SE3 — Speed and detection

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:194` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare the selected class's thermal signature and enemy detection range from rest to full speed." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.speed` on the `v-card.panel` (`src/renderer/pages/sensors.vue:194`).
- **Scope and cards:** panel-scoped. Cards: Speed and detection, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.passive` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to pick a cruise speed that keeps the class out of an enemy sensor's reach."
- **Controls (as named in the interface):** Chart or Table toggle (`src/renderer/pages/sensors.vue:197-199`); the class and shares come from the toolbar.
- **Inputs, data sources and prerequisites:** the selected class (`selectedClass`), the speed shares, the enemy thermal sensitivity (`speedCurve`, `src/renderer/utilities/signatures.js:213`). Prerequisite: a class.
- **Data states:**
- no class: "No class to show." (`src/renderer/pages/sensors.vue:203`).
- reach unknown: "The reach of the enemy thermal sensor is unknown: type its sensitivity to chart it." (`src/renderer/pages/sensors.vue:209`).
- chart or table; both list the same points.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- Chart.js tooltip on the chart (canvas readout, documented exception).
- legend entries are visible text.
- **Other explanatory strings (1):**
  - `SE3.o1` `src/renderer/pages/sensors.vue:209` — "The reach of the enemy thermal sensor is unknown: type its sensitivity to chart it." → **SV**. `speedChart.hasReach`. Operational, never 0.
- **Footer (`src/renderer/pages/sensors.vue:229`), 6 sentences, one row each:**
  - `SE3.1` `CB` "Use it to pick a cruise speed that keeps the class out of an enemy sensor's reach." → card Speed and detection (purpose). *Evidence:* Instruction.
  - `SE3.2` `CB` `SHARED:speed-shares` `PD` "The share is the part of top speed the fleet moves at." → card Speed and detection. *Evidence:* `fraction` is the share of top speed (`src/renderer/utilities/signatures.js:95`). Correct. SHARED:speed-shares. *PD:* shared across panels.
  - `SE3.3` `CD` "Idle, with no move orders, is the floor of a twentieth of the class size, and a share too low to rise above the floor shows the floor." → card detail. *Evidence:* `thermalAt`: no move orders (0) gives size / 20; a share too low shows the floor (`src/renderer/utilities/design-rules.js:136` `Math.max(sizeHS / 20, …)`). Correct.
  - `SE3.4` `CD+SV` "A class with no engine shows the floor at rest and 0 when it moves, and a class whose mounted power gives a top speed of 0 shows nothing even with move orders." → CD: rule; SV: the "0 when it moves" and "shows nothing" cases are limitations of the figure. *Evidence:* no engine with move orders gives 0 (`hasEngine` false), top speed 0 gives 0 (`topSpeedLeavesNoSignature`, `src/renderer/utilities/design-rules.js:136`; `src/renderer/utilities/signatures.js:95` note "the class has no engine, so with move orders it gives no thermal signature"). The 0 shown is a stated result of the rule, not an unknown, and the mark carries the assumption. Correct.
  - `SE3.5` `CD+SV` "The reach is that of a passive thermal sensor of the typed sensitivity against each signature; with no sensitivity typed the reach is unknown, and the table says so." → CD: formula; SV: with no sensitivity typed the reach is unknown (already visible as the notice). *Evidence:* `passiveRange` (`src/renderer/utilities/design-rules.js:1300`); notice `src/renderer/pages/sensors.vue:209`. Correct.
  - `SE3.6` `CD` `SHARED:chart-table-parity` `PD` "The chart and the table list the same points." → card detail, SHARED:chart-table-parity. *Evidence:* same series in `speedChart` and `speedRows` (`src/renderer/pages/sensors.vue:895`). Correct. *PD:* shared across panels.

### SE4 — Passive range

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:232` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare passive thermal and EM detection ranges for the entered target signatures." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.passive-range` on the `v-card.panel` (`src/renderer/pages/sensors.vue:232`).
- **Scope and cards:** panel-scoped. Cards: Passive range, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.passive` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to decide what size of passive sensor a target of a given signature calls for."
- **Controls (as named in the interface):** Chart or Table toggle, "Target thermal signatures" and "Target EM signatures" fields (comma-separated), plus Proposed sensor size, Enemy thermal and Enemy EM from the toolbar.
- **Inputs, data sources and prerequisites:** researched thermal and EM sensor designs (`sensorsOf`, `src/renderer/pages/sensors.vue:1505`), the proposed sensor of the typed size (`proposalSensors`), enemy sensitivities (typed), target signatures (typed) (`rangeCurve`-style `passiveSet`, `src/renderer/pages/sensors.vue:1676`).
- **Data states:**
- no sensors and no enemy sensitivity: "No <sensor> is researched by the race and no enemy sensitivity is typed." (`src/renderer/pages/sensors.vue:247`).
- no signature typed: "No target signature is typed." (`src/renderer/pages/sensors.vue:248`).
- a signature of 0: "A signature of 0 is listed in the table only: a logarithmic axis has no 0." (`src/renderer/pages/sensors.vue:253`).
- hidden series: the chart draws only the strongest 8 of each kind (`MAX_SENSOR_SERIES`, `src/renderer/pages/sensors.vue:662`) and the computed `hidden` count is never rendered in this panel, so the chart gives no visible cue of the sensors it leaves out; only the table lists all.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- Chart.js tooltip on the chart (canvas readout).
- provenance marks in every table cell.
- **Other explanatory strings (1):**
  - `SE4.o1` `src/renderer/pages/sensors.vue:247-248,253` — the three state notices above → **SV**. operational.
- **Footer (`src/renderer/pages/sensors.vue:272`), 7 sentences, one row each:**
  - `SE4.1` `CB` "Use it to decide what size of passive sensor a target of a given signature calls for." → card Passive range (purpose). *Evidence:* Instruction.
  - `SE4.2` `CD` "A passive sensor detects a target out to 250,000 km times the square root of its sensitivity times the target's signature, so four times the sensitivity doubles the range." → card detail. *Evidence:* `passiveDetectionRange = sqrt(sensitivity × signature) × 250,000` (`src/renderer/utilities/design-rules.js:1260`); four times the sensitivity doubles the range. Correct.
  - `SE4.3` `CB` `SHARED:proposed-sensor` `PD` "A sensor size typed in the toolbar adds a proposed thermal and an EM sensor of that size at the levels in use, ahead of the rest, and a hypothetical level marks its ranges." → card Passive range, SHARED:proposed-sensor. *Evidence:* `passiveProposals` and `proposalSensors` add a proposed thermal and EM sensor ahead of the others (`src/renderer/pages/sensors.vue:1516`); the hypothetical mark travels with the figure (`passiveProposal`, `src/renderer/utilities/sensor-planner.js:460`). Correct. *PD:* shared across panels.
  - `SE4.4` `SV` "The sensors are the thermal and EM designs the race has researched, strongest first; the chart draws the strongest eight of each kind and the typed enemy sensor, and the table holds the rest." → stays visible: the "strongest eight" cap limits what the chart shows and no visible text states it. *Evidence:* `MAX_SENSOR_SERIES` 8 and `charted` (`src/renderer/pages/sensors.vue:1676`); the `hidden` count is computed and not rendered here (the Range curve panel renders its own at `src/renderer/pages/sensors.vue:342`). Add a visible chart note; card keeps the strongest-first order. Correct.
  - `SE4.5` `CD` "The number fitted to a ship does not add, and a target's cloak and jammer do not change a passive range." → card detail. *Evidence:* `passiveRange` assumptions: "the sensor's sensitivity is that of its design, whatever the number of sensors", "a target sensor jammer and a cloak do not change a passive range" (`src/renderer/utilities/design-rules.js:1300`). Correct.
  - `SE4.6` `CB+SV` `SHARED:typed-enemy-figures` `PD` "The target signatures and the enemy sensitivity are typed, in the game's thermal or EM figures, and are assumed." → CB: the figures are typed in the game's units; SV: assumed. *Evidence:* `typedSignature` (`src/renderer/pages/sensors.vue:1475`) marks Assumed. Correct. SHARED:typed-enemy-figures. *PD:* shared across panels.
  - `SE4.7` `CD` "The axes are logarithmic." → card detail. *Evidence:* `type: 'logarithmic'` on both axes (`src/renderer/pages/sensors.vue:1700`). Correct. The tick labels read "(log)" in the axis title, which is visible.

### SE5 — Thermal reduction

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:275` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare engine cost and thermal signature when the selected class is redesigned at each researched thermal reduction level." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.thermal-reduction` on the `v-card.panel` (`src/renderer/pages/sensors.vue:275`).
- **Scope and cards:** panel-scoped. Cards: Thermal reduction, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.passive` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to weigh the cost of a quieter engine against the signature it saves."
- **Controls (as named in the interface):** none in the panel; the class, shares and Hide obsolete come from the toolbar. Row link to the Tech Tree for each level.
- **Inputs, data sources and prerequisites:** the selected class's engines and the race's researched thermal reduction levels (`thermalReductionOptions`, `src/renderer/utilities/signatures.js:256`). Prerequisite: a class that mounts an engine and a researched level.
- **Data states:**
- no class: "No class to show."; no engine: "The class mounts no engine."; no level: "The race has researched no thermal reduction level." (`src/renderer/pages/sensors.vue:280-282`).
- "Current" chip on the row of the level the class was designed at (`src/renderer/pages/sensors.vue:295-296`); row tint `is-current-level` is colour only.
- cost factor "not applied" caption when the multiplier is not under 1 (`src/renderer/pages/sensors.vue:298`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `page-link` titles on the level links (PageLink title, hover-only).
- **Other explanatory strings (2):**
  - `SE5.o1` `src/renderer/pages/sensors.vue:280-282` — the three notices → **SV**. operational.
  - `SE5.o2` `src/renderer/pages/sensors.vue:298` — caption "not applied" under the cost factor → **SV**. `row.costApplied`; carries the rule of sentence 3.
- **Footer (`src/renderer/pages/sensors.vue:306`), 6 sentences, one row each:**
  - `SE5.1` `CB` "Use it to weigh the cost of a quieter engine against the signature it saves." → card Thermal reduction (purpose). *Evidence:* Instruction.
  - `SE5.2` `CB+CD` "Each engine of the class is designed again from its own engine and fuel techs at the level's multiplier, which is the share of the engine's power that shows as heat." → CB: what a level does; CD: the redesign. *Evidence:* `thermalReductionOptions` redesigns each engine at the level's multiplier (`src/renderer/utilities/signatures.js:256` comment); "the share of the engine's power that shows as heat" is the thermal rating. Correct.
  - `SE5.3` `CD+SV` "The cost factor is read from the level's tech and multiplies the engine's BP only when the multiplier is under 1." → CD: rule; SV: the "not applied" caption already carries it. *Evidence:* The cost factor multiplies the engine's BP only when the multiplier is under 1 (`src/renderer/pages/sensors.vue:298` `costApplied`). Correct.
  - `SE5.4` `CD` `SHARED:speed-shares` `PD` "The thermal signature at a share is worked out as in the signatures panel from the engines at that level." → card detail. *Evidence:* the thermal columns use `thermalAt` as in Signatures (`src/renderer/utilities/signatures.js:95`). Correct. SHARED:speed-shares. *PD:* shared across panels.
  - `SE5.5` `CB` "The current level is the one every engine of the class was designed at." → card Thermal reduction. *Evidence:* the "Current" chip marks it. Correct.
  - `SE5.6` `SV` "An engine whose tech rows are missing leaves the level unavailable, naming them." → stays visible: an unavailable level names the missing rows. *Evidence:* `unavailable` results name the missing figure (`src/renderer/utilities/signatures.js:256`). Correct.

### SE6 — Sizing (active mode)

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:313` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Find the smallest search sensor and missile fire control that reach the target at the required range, at each legal resolution." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.active-sizing` on the `v-card.panel` (`src/renderer/pages/sensors.vue:313`); the table is the shared `ActiveSizingPanel` (`src/renderer/components/sensors/ActiveSizingPanel.vue`), rendered also on /missile-designer (`missile-designer.sensor-sizing`) and inside the Saved pair panel of this page. The component stays anchor-free; each page puts its own container id.
- **Scope and cards:** panel-scoped. Cards: Sizing (active mode), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.active` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to decide whether to build at the best resolution or at another that suits the hull."
- **Controls (as named in the interface):** from the toolbar (page chrome): target kind and figure, Wanted range, Resolution, Jammer. A chip shows the target label.
- **Inputs, data sources and prerequisites:** `activeSizing` (`src/renderer/utilities/sensor-planner.js:284`) over the target (`targetOf`), the wanted range, the resolution, the jammer and the sensor tech (`sensorTechOf`). Prerequisites: a target size, class or missile size above 0 and a wanted range above 0.
- **Data states:**
- target missing: the tiles read Unavailable naming the missing figure (never 0); `ActiveSizingPanel` shows the reason (`src/renderer/components/sensors/ActiveSizingPanel.vue`).
- beyond the largest legal size: stated as such, not 0 (`beyond`).
- cloak: a second table for the cloak damaged.
- chosen resolution not offered: `problems` lists it.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- 10 `provenance-mark` in `ActiveSizingPanel`; the rows of the table are visible text.
- **Other explanatory strings (1):**
  - `SE6.o1` `src/renderer/components/sensors/ActiveSizingPanel.vue` (whole) — table columns and the "best" flag → **SV, SHARED:active-sizing-table** `SHARED:active-sizing-table`. read earlier in this inventory; same table on three panels (SE6, SE8, MD7).
- **Footer (`src/renderer/pages/sensors.vue:320`), 9 sentences, one row each:**
  - `SE6.1` `CB` "Use it to decide whether to build at the best resolution or at another that suits the hull." → card Sizing (purpose). *Evidence:* Instruction.
  - `SE6.2` `CB` `SHARED:proposed-pair` `PD` "The best resolution is the pair with the lowest BP, then the smaller HS." → card Sizing. *Evidence:* `compareRows` sorts by total cost, then total size, then the higher resolution (`src/renderer/utilities/sensor-planner.js:268`; `BEST_OBJECTIVE`). Correct; the third tie-break (higher resolution) is not stated. *PD:* shared across panels.
  - `SE6.3` `SV` "When no cost is known, the smallest pair is best." → stays visible: states what "best" means when no cost is known. *Evidence:* `bestBasis` is 'size' when no row is priced (`src/renderer/utilities/sensor-planner.js:284`). Correct. The tile "Best resolution" carries the objective as an assumption in its mark.
  - `SE6.4` `SV` "A size beyond the largest legal one is reported as such, never as 0." → stays visible: never 0. *Evidence:* beyond the largest legal size gives `status 'beyond'` and a null size (`src/renderer/utilities/design-rules.js:1364`). Correct.
  - `SE6.5` `CD` `SHARED:cross-section` `PD` "The cross-section of a typed size is the size over 50 t per HS, never under 0.3 HS." → card detail, SHARED:cross-section. *Evidence:* `typedSignature` with `classCrossSection({ sizeHS: size / TONS_PER_HS })`, floor 0.3 (`src/renderer/utilities/sensor-planner.js:177`). Correct. *PD:* shared across panels.
  - `SE6.6` `CD` "A missile is seen by its size over 20 MSP per HS, never under 0.3 HS, by the search sensor, and by its size in MSP, never under 0.33, by the missile fire control." → card detail. *Evidence:* `missileSignature` is MSP over 20 (`MSP_PER_HS`), floor 0.3; `missileFireControlSignature` is MSP, floor 0.33 (`src/renderer/utilities/design-rules.js:1191`, #missileFireControlSignature). Correct.
  - `SE6.7` `CB` `SHARED:missile-no-jammer` `PD` "No jammer applies to a missile, so the Jammer figure is not applied to a missile target." → card Sizing, SHARED:missile-no-jammer. *Evidence:* `inputsOf` gives 0 jammer to both members for a missile (`src/renderer/utilities/sensor-planner.js:227`). Correct. *PD:* shared across panels.
  - `SE6.8` `CB` "A class with a working cloak has a second table with the cloak damaged." → card Sizing. *Evidence:* `targetOf` pushes the 'Cloak damaged' scenario for a cloaked class (`src/renderer/utilities/sensor-planner.js:177`). Correct.
  - `SE6.9` `SV` `SHARED:tech-levels` `PD` "A hypothetical tech level is marked assumed in every figure that reads it." → stays visible: hypothetical labels. *Evidence:* `marked(...)` carries `marksOf` (`src/renderer/utilities/sensor-planner.js:155-157`). Correct. SHARED:tech-levels. *PD:* shared across panels.

### SE7 — Range curve

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:325` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare the proposed pair's and saved sensors' detection ranges against targets of different sizes." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.range-curve` on the `v-card.panel` (`src/renderer/pages/sensors.vue:325`).
- **Scope and cards:** panel-scoped. Cards: Range curve, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.active` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to find how small a target each sensor can still pick up."
- **Controls (as named in the interface):** Chart or Table toggle; "Target sizes" field (comma-separated tons, default 50 to 50,000, `DEFAULT_CURVE_TONS`, `src/renderer/utilities/sensor-planner.js:31`).
- **Inputs, data sources and prerequisites:** the proposed pair and the researched active sensors (`rangeCurve`, `src/renderer/utilities/sensor-planner.js:387`), the typed sizes, the jammer typed in the toolbar.
- **Data states:**
- no sensors: "The race has no active sensor and no pair is proposed." (`src/renderer/pages/sensors.vue:337`).
- hidden series: "The chart draws the first N sensors; the table lists the other M." (`src/renderer/pages/sensors.vue:342`).
- bad sizes text: alert "Sizes of the curve: …; the defaults are shown." (`src/renderer/pages/sensors.vue:988`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- Chart.js tooltip (canvas readout).
- **Other explanatory strings (1):**
  - `SE7.o1` `src/renderer/pages/sensors.vue:342` — "The chart draws the first N sensors; the table lists the other M." → **SV**. `curveChart.hidden`.
- **Footer (`src/renderer/pages/sensors.vue:360`), 6 sentences, one row each:**
  - `SE7.1` `CB` "Use it to find how small a target each sensor can still pick up." → card Range curve (purpose). *Evidence:* Instruction.
  - `SE7.2` `CD` "The curve is the effective range of each sensor against a target of each size, at the sensor's own resolution and ECCM and against the jammer typed in the toolbar." → card detail. *Evidence:* `rangeCurve` computes `sensorEffectiveRange` per sensor and size at each sensor's own resolution and ECCM against the jammer (`src/renderer/utilities/sensor-planner.js:387`). Correct.
  - `SE7.3` `CD, SHARED:cross-section` `SHARED:cross-section` `PD` "A target size is typed and assumed; the cross-section is the size over 50 t per HS, never under 0.3 HS." → card detail. *Evidence:* `classCrossSection({ sizeHS: tons / TONS_PER_HS })` and `typedSize(tons)` marks Assumed (`src/renderer/utilities/sensor-planner.js:387`). Correct. *PD:* shared across panels.
  - `SE7.4` `SV` "A sensor with no stored range or resolution has no point, never 0." → stays visible: never 0. *Evidence:* the series drops a point whose result is unavailable ("so a curve never has a 0 for an unknown sensor", `src/renderer/utilities/sensor-planner.js:387` comment). Correct.
  - `SE7.5` `SV-duplicate` `SHARED:proposed-pair` `PD` "The proposed pair comes first, then the saved sensors; the chart draws the first eight and the table lists all." → the "first eight" is stated by the visible note; "proposed pair first" moves to card body. *Evidence:* `slice(0, MAX_SENSOR_SERIES)` (`src/renderer/pages/sensors.vue:1186`). Correct. *PD:* shared across panels.
  - `SE7.6` `CD, SHARED:chart-table-parity` `SHARED:chart-table-parity` `PD` "The chart and the table hold the same points." → card detail. *Evidence:* same `curve` feeds both. Correct. *PD:* shared across panels.

### SE8 — Saved pair

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:363` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare a saved search sensor and missile fire control against the target with the best replacement pair to design." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.saved-pair` on the `v-card.panel` (`src/renderer/pages/sensors.vue:363`); it renders a nested `ActiveSizingPanel` for the alternative (anchor-free component).
- **Scope and cards:** panel-scoped. Cards: Saved pair, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.active` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to judge whether a saved pair is worth keeping and which member falls short."
- **Controls (as named in the interface):** "Search sensor" and "Missile fire control" autocompletes.
- **Inputs, data sources and prerequisites:** `savedPairCheck` (`src/renderer/utilities/sensor-planner.js:350`) over the two saved designs, the target, the wanted range and jammer and the sensor tech.
- **Data states:**
- none picked: "Pick a search sensor and a missile fire control to check them against the target." (`src/renderer/pages/sensors.vue:372`).
- "Limits the pair" chip on the limiting member (`src/renderer/pages/sensors.vue:386`).
- no alternative: "No pair of legal sizes reaches the range, so none is proposed." (`src/renderer/pages/sensors.vue:403`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `provenance-mark` on each reach.
- **Other explanatory strings (1):**
  - `SE8.o1` `src/renderer/pages/sensors.vue:400` — "Pair to design instead: the best one at <basis>." → **SV**. `entry.basis` ('saved resolution' or 'best overall').
- **Footer (`src/renderer/pages/sensors.vue:406`), 7 sentences, one row each:**
  - `SE8.1` `CB` "Use it to judge whether a saved pair is worth keeping and which member falls short." → card Saved pair (purpose). *Evidence:* Instruction.
  - `SE8.2` `CB` "Each member is measured at its stored range, resolution and ECCM against the target and the jammer." → card Saved pair. *Evidence:* `memberCheck` uses `row.rangeKm`, `row.resolution`, `row.eccm` and the target signature and jammer (`src/renderer/utilities/sensor-planner.js:329`). Correct.
  - `SE8.3` `CB, SHARED:missile-no-jammer` `SHARED:missile-no-jammer` `PD` "A missile target takes no jammer." → card Saved pair. *Evidence:* `inputsOf` (`src/renderer/utilities/sensor-planner.js:227`). Correct. *PD:* shared across panels.
  - `SE8.4` `CD` "The pair reaches as far as the shorter member." → card detail. *Evidence:* `shorterOf(search.reach, fireControl.reach)` (`src/renderer/utilities/sensor-planner.js:350`). Correct.
  - `SE8.5` `CB` "A search sensor that falls short limits the pair whatever the fire control reaches, and the reverse." → card Saved pair. *Evidence:* `limitingOf` names a failing member (`src/renderer/utilities/sensor-planner.js:339`). Correct.
  - `SE8.6` `CB` "When both fall short, the member that reaches less is named." → card Saved pair. *Evidence:* `limitingOf` names the shorter reach when both fall short. Correct.
  - `SE8.7` `CB` `SHARED:proposed-pair` `PD` "The pair to design instead is the best one at the saved resolution of the search sensor when one reaches the range, else the best overall." → card Saved pair. *Evidence:* `alternative` is the best row at the saved resolution when feasible, else the best overall (`src/renderer/utilities/sensor-planner.js:350`). Correct. The basis is also visible beside the alternative. *PD:* shared across panels.

### SE9 — Hardening and ECCM

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:409` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare the proposed pair's cost and ability to reach the target range against the jammer at each hardening and ECCM level." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.hardening-eccm` on the `v-card.panel` (`src/renderer/pages/sensors.vue:409`).
- **Scope and cards:** panel-scoped. Cards: Hardening and ECCM, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.active` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to choose the hardening and ECCM levels a jammed target calls for."
- **Controls (as named in the interface):** none; the levels listed are the researched ones plus the hypothetical choice.
- **Inputs, data sources and prerequisites:** `hardeningEccmTradeoff` (`src/renderer/utilities/sensor-planner.js:431`) over the sizing's selected row and the tech levels.
- **Data states:**
- no pair: "No pair reaches the range at the chosen resolution, so there is nothing to price." (`src/renderer/pages/sensors.vue:414`).
- "Hypothetical" chip per hypothetical level (`src/renderer/pages/sensors.vue:430-431`).
- row tint `is-current-level` marks the current levels: colour only, no text.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `provenance-mark` on each figure.
- **Other explanatory strings (1):**
  - `SE9.o1` `src/renderer/pages/sensors.vue:414` — no-pair notice → **SV**. operational.
- **Footer (`src/renderer/pages/sensors.vue:440`), 7 sentences, one row each:**
  - `SE9.1` `CB` "Use it to choose the hardening and ECCM levels a jammed target calls for." → card Hardening and ECCM (purpose). *Evidence:* Instruction.
  - `SE9.2` `CB` `SHARED:proposed-pair` `PD` "The sizes stay those of the proposed pair at the chosen resolution." → card Hardening and ECCM. *Evidence:* sizes come from `pair.search` and `pair.fireControl` (`src/renderer/utilities/sensor-planner.js:402`). Correct. *PD:* shared across panels.
  - `SE9.3` `CB+CD` "The ECCM level changes the cost and the ECCM the pair meets the jammer with: it sets the Corbomite on top of the sensor's Uridium." → CB: what the levels change; CD: the Corbomite arithmetic. *Evidence:* `cost = uridium × eccmCost`, `corbomite = cost − uridium` (`src/renderer/utilities/design-rules.js:1197`). Correct.
  - `SE9.4` `CD+SV` "Under the current design rule hardening does not change the cost; it sets the chance the pair's electronics are destroyed by electronic damage." → CD: rule; SV: "does not change the cost" limits the cost figures. *Evidence:* `ctd` from hardening, no cost term (`src/renderer/utilities/design-rules.js:1197`, #passiveSensorDesign "does not change the cost"). Correct. The phrase "under the current design rule" is a version label with no code anchor beyond the rule note.
  - `SE9.5` `SV` `PD` "The tinted row is the level the tech lines are set to." → stays visible: the tint is the only marker of the current level; add a text marker. *Evidence:* `row.current` (`src/renderer/utilities/sensor-planner.js:431`). Correct, but colour-only. *PD:* help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `SE9.6` `CD` `SHARED:jammer-factor` `PD` "The jammer is the target's sensor jamming, lowered by the ECCM of the pair." → card detail. *Evidence:* `sensorJammerFactor` is 0.75^(jammer − ECCM) above the ECCM (`src/renderer/utilities/design-rules.js:1276`). Correct. SHARED:jammer-factor. *PD:* shared across panels.
  - `SE9.7` `CB, SHARED:missile-no-jammer` `SHARED:missile-no-jammer` `PD` "A missile target takes no jammer, so the ECCM changes no reach against it." → card Hardening and ECCM. *Evidence:* `searchJammer` and `fireControlJammer` are 0 for a missile (`src/renderer/utilities/sensor-planner.js:227`). Correct. *PD:* shared across panels.

### SE10 — Existing designs

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:443` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Review researched active sensors and missile fire controls, with their stored figures and detection ranges." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.existing-designs` on the `v-card.panel` (`src/renderer/pages/sensors.vue:443`).
- **Scope and cards:** panel-scoped. Cards: Existing designs, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.active` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to find an existing design that already reaches the target."
- **Controls (as named in the interface):** sortable table with page-size menu; a chip "N designs"; row link to Designed Tech.
- **Inputs, data sources and prerequisites:** researched active sensors and missile fire controls and their stored figures (`existingDesigns`, `src/renderer/utilities/sensor-planner.js:374`), the target and jammer.
- **Data states:**
- no active sensor: "The race has no active sensor." (`src/renderer/pages/sensors.vue:448` no-data-text).
- unknown reach: cell "Unknown" and an Unavailable mark.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `page-link` title on the row link (hover-only).
- **Other explanatory strings (1):**
  - `SE10.o1` `src/renderer/pages/sensors.vue:452` — row caption "Obsolete" → **SV**. state.
- **Footer (`src/renderer/pages/sensors.vue:464`), 6 sentences, one row each:**
  - `SE10.1` `CB` "Use it to find an existing design that already reaches the target." → card Existing designs (purpose). *Evidence:* Instruction.
  - `SE10.2` `CB` "The figures are as the save stores them." → card Existing designs. *Evidence:* `sensorOf` copies the stored range, resolution and ECCM (`src/renderer/utilities/sensor-planner.js:241`). Correct.
  - `SE10.3` `CD+SV` "The reach is the stored range cut by the resolution against the target and, for a ship, shortened by the jammer over the ECCM, so a design the stored figures do not give a reach for shows Unknown." → CD: formula; SV: Unknown when the stored figures do not give a reach. *Evidence:* `sensorEffectiveRange`: range × resolution factor × jammer factor; unavailable names the missing figure (`src/renderer/utilities/design-rules.js:1276`). Correct.
  - `SE10.4` `CB, SHARED:missile-no-jammer` `SHARED:missile-no-jammer` `PD` "A missile target takes no jammer." → card Existing designs. *Evidence:* `existingDesigns` zeroes the jammer for a missile (`src/renderer/utilities/sensor-planner.js:374`). Correct. *PD:* shared across panels.
  - `SE10.5` `CB` "A missile fire control reaches as far as its own stored range." → card Existing designs. *Evidence:* `MISSILE_FIRE_CONTROL_RANGE_FACTOR` applies only to a designed pair; a stored fire control's reach is its stored range cut by the target (`src/renderer/utilities/sensor-planner.js:374`). Correct as worded.
  - `SE10.6` `CB+DEL` **PARTLY WRONG** "The links open the design in Designed Tech and its research in the Tech Tree." → CB: the Designed Tech link; DEL partly wrong: "and its research in the Tech Tree". *Evidence:* the panel renders `linkTo.designedTech({ design })` alone (`src/renderer/pages/sensors.vue:451`); there is no Tech Tree link in this panel (`linkTo.techTree` appears only in the handover and Thermal reduction panels). Keep "The link opens the design in Designed Tech" as card body.

### SE11 — Classes against the proposed pair

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:467` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare the proposed pair's detection range against each class with its cloak working and damaged." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.class-reach` on the `v-card.panel` (`src/renderer/pages/sensors.vue:467`).
- **Scope and cards:** panel-scoped. Cards: Classes against the proposed pair, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.active` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to judge which classes rely on a working cloak to stay out of the proposed pair's reach."
- **Controls (as named in the interface):** none in the panel; chip "N of M classes" and the toolbar's Hide obsolete.
- **Inputs, data sources and prerequisites:** `classReachRows` (`src/renderer/pages/sensors.vue:1158`) over the classes' cross-sections (`classSignatures`), the proposed pair and the jammer.
- **Data states:**
- empty: "No pair is proposed, or the race has no class to show." (`src/renderer/pages/sensors.vue:473`).
- unknown: "Unknown" with an Unavailable mark.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `provenance-mark` on each cell.
- **Other explanatory strings (1):**
  - `SE11.o1` `src/renderer/pages/sensors.vue:473` — empty notice → **SV**. operational.
- **Footer (`src/renderer/pages/sensors.vue:495`), 4 sentences, one row each:**
  - `SE11.1` `CB` `SHARED:proposed-pair` `PD` "Use it to judge which classes rely on a working cloak to stay out of the proposed pair's reach." → card Classes against the proposed pair (purpose). *Evidence:* Instruction. *PD:* shared across panels.
  - `SE11.2` `CD, SHARED:cross-section` `SHARED:cross-section` `PD` "Each class is seen at its cross-section: the class size times the rating of the last cloak that fits, never under 0.3 HS, and the size alone where the cloak is damaged." → card detail. *Evidence:* same as Signatures sentence 4 (`src/renderer/utilities/signatures.js:123`). Correct. *PD:* shared across panels.
  - `SE11.3` `CB` `SHARED:proposed-pair` `PD` "The reach is that of the proposed search sensor and missile fire control at the chosen resolution, against the jammer typed in the toolbar." → card Classes against the proposed pair. *Evidence:* search reach and fire control reach use `reachOf` with the target's jammer (`src/renderer/utilities/sensor-planner.js:232`). The sentence says "against the jammer typed in the toolbar"; the missile-target exception does not apply here because the scenarios are ship classes. Correct. *PD:* shared across panels.
  - `SE11.4` `SV` "A class with no known cross-section shows Unknown." → stays visible: Unknown, never 0. *Evidence:* `shown` prints Unknown for an unavailable result. Correct.

### SE12 — Requirement (beam mode)

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:502` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Find beam fire control sizes for the required range and tracking speed, calculated independently." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.beam-requirement` on the `v-card.panel` (`src/renderer/pages/sensors.vue:502`).
- **Scope and cards:** panel-scoped. Cards: Requirement (beam mode), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.beam` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to see whether a wanted range and tracking speed are within reach of a beam fire control, and at what multipliers."
- **Controls (as named in the interface):** Wanted range, Wanted tracking speed, Single weapon switch (toolbar); a chip with the restriction label ("Special function: single weapon" or "Unrestricted control", `src/renderer/pages/sensors.vue:504`).
- **Inputs, data sources and prerequisites:** `beamSizing` (`src/renderer/utilities/sensor-planner.js:541`) over the distance and speed rating techs, the weapon number, hardening and ECCM.
- **Data states:**
- an axis unavailable: tile Unavailable naming the missing tech or figure; a range above the cap: "a range within 1400000 km, which no fire control exceeds" (`src/renderer/utilities/sensor-planner.js:518`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `provenance-mark` on each figure.
- **Other explanatory strings (1):**
  - `SE12.o1` `src/renderer/pages/sensors.vue:504` — restriction chip → **SV**. `beam.restriction.label`.
- **Footer (`src/renderer/pages/sensors.vue:528`), 4 sentences, one row each:**
  - `SE12.1` `CB` "Use it to see whether a wanted range and tracking speed are within reach of a beam fire control, and at what multipliers." → card Beam requirement (purpose). *Evidence:* Instruction.
  - `SE12.2` `CD+SV` `SHARED:beam-cap` `PD` "The range of a beam fire control is its range multiplier times the distance rating, never above 1,400,000 km, and its tracking speed is its tracking multiplier times the speed rating." → CD: formulas; SV: the cap stays visible. *Evidence:* `BEAM_FIRE_CONTROL_MAX_RANGE_KM` 1,400,000 (`src/renderer/utilities/design-rules.js:1161`); `beamFireControlDesign` range is the multiplier times the distance rating, capped; tracking is `fireControlTracking` (`src/renderer/utilities/design-rules.js:1228`). Correct. SHARED:beam-cap. *PD:* shared across panels.
  - `SE12.3` `CB+SV` "The two are sized separately, each at the smallest legal multiplier that reaches what is wanted; a range above the cap is reported as beyond it, not as met." → CB: axes sized separately; SV: beyond the cap is reported as beyond. *Evidence:* `axisOf` sizes one axis at a time with neutral figures for the others; `beyondCap` gives status 'beyond-largest' (`src/renderer/utilities/sensor-planner.js:497`). Correct.
  - `SE12.4` `CB+SV` "A single weapon control is offered only where the race has researched or hypothetically chose the single weapon tech, and the restriction in the heading says which kind is sized: an unrestricted control is never taken for a single weapon one." → CB: when single weapon is offered; SV: the restriction chip already says which kind. *Evidence:* `offersSingle = weapons.single !== null` (`src/renderer/utilities/sensor-planner.js:121`); `restriction.label` chip (`src/renderer/pages/sensors.vue:504`). Correct.

### SE13 — Multipliers (beam mode)

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:531` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare beam fire controls at each combination of range and tracking multipliers." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.beam-multipliers` on the `v-card.panel` (`src/renderer/pages/sensors.vue:531`).
- **Scope and cards:** panel-scoped. Cards: Multipliers (beam mode), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.beam` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to choose the multipliers that give the range and tracking speed wanted without more size and cost than needed."
- **Controls (as named in the interface):** none; the table is a fixed grid of range and tracking multipliers (`DEFAULT_BEAM_MULTIPLIERS`, `src/renderer/utilities/sensor-planner.js:33`) plus the sized pair.
- **Inputs, data sources and prerequisites:** `beamSizing` rows (`tableDesign`, `src/renderer/utilities/sensor-planner.js:530`).
- **Data states:**
- "Sized" chip on the proposed row (`src/renderer/pages/sensors.vue:553`).
- caption "Capped: part of the multiplier is wasted" under the range (`src/renderer/pages/sensors.vue:555`).
- unknown figure: "Unknown" and a mark naming the missing tech line.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `provenance-mark` on each figure; row tint `is-current-level` on the sized row also has the "Sized" chip.
- **Other explanatory strings (1):**
  - `SE13.o1` `src/renderer/pages/sensors.vue:555` — caption "Capped: part of the multiplier is wasted" → **SV**. `row.wasted`.
- **Footer (`src/renderer/pages/sensors.vue:566`), 4 sentences, one row each:**
  - `SE13.1` `CB` "Use it to choose the multipliers that give the range and tracking speed wanted without more size and cost than needed." → card Beam multipliers (purpose). *Evidence:* Instruction.
  - `SE13.2` `CB+CD` "Each row designs the fire control at the two multipliers from the distance and speed ratings, the weapon number of the restriction and the hardening and ECCM levels in use." → CB: which techs feed a row; CD: the levels. *Evidence:* `tableDesign` (`src/renderer/utilities/sensor-planner.js:530`) reads distance, speed, weapon number, hardening and ECCM. Correct.
  - `SE13.3` `CD+DEL+SV` **PARTLY WRONG** "A row whose range multiplier takes the range past the cap of 1,400,000 km is flagged: the range stays at the cap and the rest of the multiplier only adds size and cost." → CD: derivation; DEL partly wrong: "the rest of the multiplier only adds size and cost"; SV: the Capped caption stays. *Evidence:* `beamFireControlDesign`: uridium and cost use the capped `rangeKm`, so a wasted multiplier adds no cost or minerals; size (`roundedSizeHS = rangeMultiplier × trackingMultiplier / 2 × weaponNumber`) and crew do grow (`src/renderer/utilities/design-rules.js:1231`). Rewrite: the range stays at the cap and the extra multiplier only adds size and crew.
  - `SE13.4` `SV` "A figure the tech lines do not give shows Unknown, naming the line." → stays visible: never 0, names the line. *Evidence:* `missingLines` (`src/renderer/utilities/sensor-planner.js:160`). Correct.

### SE14 — Existing beam fire controls

- **Route / source:** `/sensors`, `src/renderer/pages/sensors.vue:569` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare researched beam fire controls' stored range and tracking speed with the requirements." Stays; counted, not dispositioned (question 12).
- **Anchor:** `sensors.beam-existing` on the `v-card.panel` (`src/renderer/pages/sensors.vue:569`).
- **Scope and cards:** panel-scoped. Cards: Existing beam fire controls, each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `sensors.beam` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to find a researched beam fire control that already meets the requirement and to see which axis limits one that does not."
- **Controls (as named in the interface):** sortable table with page-size menu; chip "N designs"; row link to Designed Tech.
- **Inputs, data sources and prerequisites:** researched beam fire controls and their stored figures (`existingBeamControls`, `src/renderer/utilities/sensor-planner.js:590`), the wanted range and tracking speed.
- **Data states:**
- no beam fire control: "The race has no beam fire control." (no-data-text, `src/renderer/pages/sensors.vue:574`).
- above cap: chip "Above cap" (`src/renderer/pages/sensors.vue:583`).
- unknown: "Unknown".
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `page-link` title (hover-only); `provenance-mark` on each figure.
- **Other explanatory strings (1):**
  - `SE14.o1` `src/renderer/pages/sensors.vue:583` — chip "Above cap" → **SV**. `item.aboveCap`.
- **Footer (`src/renderer/pages/sensors.vue:588`), 6 sentences, one row each:**
  - `SE14.1` `CB` "Use it to find a researched beam fire control that already meets the requirement and to see which axis limits one that does not." → card Existing beam fire controls (purpose). *Evidence:* Instruction.
  - `SE14.2` `CB` "The range and the tracking speed are as the save stores them, each held to the wanted one on its own." → card Existing beam fire controls. *Evidence:* `axisCheck` holds each axis to the wanted figure alone (`src/renderer/utilities/sensor-planner.js:580`). Correct.
  - `SE14.3` `CD+SV` `SHARED:beam-cap` `PD` "A stored range above the cap of 1,400,000 km that designing allows (a control made outside the game's design window) is marked Above cap and kept as stored, not cut to the cap: a shot is held to the stored range, so the verdict uses it as it is." → CD: why stored figures above the cap are kept; SV: the Above cap chip and the cap value are limitations of the figure. *Evidence:* `aboveCap` and its assumption text (`src/renderer/utilities/sensor-planner.js:580`). Correct. SHARED:beam-cap. *PD:* shared across panels.
  - `SE14.4` `CB` "A control that meets both is marked as meeting; one that falls short names the axis that limits it, range, tracking speed or both." → card Existing beam fire controls. *Evidence:* `limiting` is range, tracking or both (`src/renderer/utilities/sensor-planner.js:590`). Correct.
  - `SE14.5` `SV` "With no range or tracking speed typed the answer is Unknown." → stays visible: Unknown, never 0. *Evidence:* `meetsText(null)` prints Unknown; `positiveOf` for a blank wanted figure. Correct.
  - `SE14.6` `CB` "The links open the design in Designed Tech." → card Existing beam fire controls. *Evidence:* link to Designed Tech only (`src/renderer/pages/sensors.vue:577`). Correct.

### Page `/shipyards`

### SH0 — View toggle and stat tiles (page chrome, not a panel) [page chrome]

- **Route / source:** `/shipyards`, `src/renderer/pages/shipyards.vue:7`
- **Anchor:** `shipyards.views` on the view toggle `v-btn-toggle` (`src/renderer/pages/shipyards.vue:11`); no other anchor. The four views (Yards, Growth, Refits, Class to yards) switch which panels exist, so every panel anchor below is conditional on the view and keeps its id.
- **Scope:** page chrome, not a panel. Cards that would sit here: Views (toggle). Every destination in this block is `pending design`: the controls serve the panels named in each row, so a panel-scoped guide has no home for them yet.
- **Controls (as named in the interface):** View toggle (Yards | Growth | Refits | Class to yards), persisted (`view`). The tiles row (`stat-tiles :tiles`, `src/renderer/pages/shipyards.vue:16`).
- **Inputs, data sources and prerequisites:** yards, classes, ship counts, refit and retool tasks, shipyard operations, the colonies' production modifiers (`INPUT_LABELS`, `src/renderer/pages/shipyards.vue:482-492`).
- **Data states:**
- loading / error: `load-state` (`src/renderer/pages/shipyards.vue:4`) names the failed input and offers Retry.
- each view has its own empty hint inside the panel (see panels).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- tiles per view (`yardTiles`, `refitTiles`, `classTiles`, `src/renderer/pages/shipyards.vue:1083`): StatTiles renders `note` visibly and a native `title` on some tiles (shared component, see the ledger).
- **Other explanatory strings (3):**
  - `SH0.o1` `src/renderer/pages/shipyards.vue:1074-1077` — Yards-view tile notes: "N naval, N light, N commercial …", "N yards not known" , "N yard activities (upgrades and retools)", "Multiplier on the price of every upgrade and retool" → **SV** `SHARED:shipyard-operations`. `yardTiles` (`src/renderer/pages/shipyards.vue:1062`). The last note defines the operations factor beside the figure; the footers of Growth and Yards repeat the derivation (SHARED:shipyard-operations).
  - `SH0.o2` `src/renderer/pages/shipyards.vue:1115-1118` — Refits-view tile notes ("N source classes into N target classes", "…not covered…", the running-work balance notes) → **SV**. `refitTiles`.
  - `SH0.o3` `src/renderer/pages/shipyards.vue:1128-1139` — Class-view tile labels "Can take it now", "Busy", "After a retool", "Cannot take it" with notes "Compatible, every slipway working", "A retool, or a class assigned to a yard with none", "A repair needs no tooling", "By capacity, type or the class's flags", "Pick a class" → **SV, SHARED:yard-states** `SHARED:yard-states`. `classTiles` (`src/renderer/pages/shipyards.vue:1123`). The four states are the meanings the Yards-for-a-class table and the Platform paths panel reuse.

### SH1 — Shipyards (view: Yards)

- **Route / source:** `/shipyards`, `src/renderer/pages/shipyards.vue:18` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Review each shipyard's tasks, upgrade or retool and price for adding a slipway." Stays; counted, not dispositioned (question 12).
- **Anchor:** `shipyards.yards` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:18`), rendered only when `view === 'yards'`.
- **Scope and cards:** panel-scoped. Cards: Shipyards (view: Yards), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `shipyards.upgrades` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to find idle yards and to see what keeps each one busy."
- **Controls (as named in the interface):** Free slipway only switch, Search field, colony chip with close (a linked colony), sortable table with expand chevron (Tasks and Upgrade prices), "Growth view" button per expanded row, link to Production per colony and to Propulsion per tooled class.
- **Inputs, data sources and prerequisites:** yards with type, capacity, slipways, tasks, tooled class, activity (`loadYards`, `src/renderer/utilities/refits.js:197`), shipyard tasks with `hulls` and `remaining` (`taskFinish`, `src/renderer/utilities/shipyard-growth.js:261`), the colonies' production modifiers, the race's shipyard operations (`shipyardOperations`, `src/renderer/utilities/shipyard-growth.js:110`).
- **Data states:**
- empty: "The race has no shipyard." or "The colony named by the link has no shipyard of the race." (`src/renderer/pages/shipyards.vue:1049`, :1049).
- unknown slipways: cell "—" with an Unavailable mark naming the yard's slipways or tasks (`slipwaysGap`).
- unknown tooled class: "—" with a mark (`tooledGap`); light yard: "Not needed"; no class: "None".
- ship-based yard: chip "Ship-based" (title carries the reason) and, expanded, the visible caption "The yard belongs to a ship, which the game does not let be modified: no upgrade is priced." (`src/renderer/pages/shipyards.vue:109`).
- retooling: "A retool holds no slipway" caption (`src/renderer/pages/shipyards.vue:41`).
- paused task or activity: "Paused"; no capacity: "No capacity".
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- native `title` on the "Ship-based" chip (`src/renderer/pages/shipyards.vue:33`): "The yard belongs to a ship and cannot be modified". Hover-only; the same fact is visible only after expanding the row, so the collapsed table hides why a yard has no Add slipway price.
- native `title` on "Not needed" (`src/renderer/pages/shipyards.vue:45`): "A light yard lists the classes that fit it, with no tooling". Hover-only, no icon, the only explanation of the word.
- native `title` on the "Obsolete" chip (`src/renderer/pages/shipyards.vue:50`): "The class is marked obsolete". Hover-only; the footer sentence 9 repeats it.
- `:title="line.hullsNote"` on the "(1 of N left)" span (`src/renderer/pages/shipyards.vue:59`) and on the same text in the expanded Tasks table (`src/renderer/pages/shipyards.vue:94`): "The count is the N ships the task still builds, this one included: the save does not store the total the task was given. The time left covers them all; Left (BP) is this ship's." Hover-only, on a span, no icon. The footer sentence 4 repeats it.
- `page-link` (shared component, PageLink title and aria-label) on the colony and the tooled class (`src/renderer/pages/shipyards.vue:35,51`).
- provenance marks in cells (`src/renderer/pages/shipyards.vue:40,44,56,58,67,71,98,101,122-123`).
- **Other explanatory strings (4):**
  - `SH1.o1` `src/renderer/pages/shipyards.vue:109` — "The yard belongs to a ship, which the game does not let be modified: no upgrade is priced." → **SV**. `SHIP_BASED_GAP` (`src/renderer/utilities/shipyard-growth.js:129`), `priced` returns unavailable for `shipBased === true` (`src/renderer/utilities/shipyard-growth.js:135`). Correct.
  - `SH1.o2` `src/renderer/pages/shipyards.vue:41` — "A retool holds no slipway" → **SV**. the footer's sentence 6 is the reason; `yard.tasks` counts shipyard tasks only and a retool is the yard's own activity (`src/renderer/utilities/shipyard-growth.js:27,33` `RETOOL_ACTIVITY`).
  - `SH1.o3` `src/renderer/pages/shipyards.vue:60` — "and N more" → **SV**. `item.taskLines.length > 3`.
  - `SH1.o4` `src/renderer/pages/shipyards.vue:18` — `data-summary` "Review each shipyard's tasks, upgrade or retool and price for adding a slipway." → **SV**. SectionNav flyout text (`src/renderer/components/page/SectionNav.vue:83`).
- **Footer (`src/renderer/pages/shipyards.vue:131`), 9 sentences, one row each:**
  - `SH1.1` `CB` "Use it to find idle yards and to see what keeps each one busy." → card Shipyards (purpose). *Evidence:* Instruction.
  - `SH1.2` `CB` "A yard appears once, with every task it works." → card Shipyards. *Evidence:* `loadYards` returns one row per yard; `taskLines` lists every task (`src/renderer/pages/shipyards.vue:1007`). Correct.
  - `SH1.3` `CD` "A task's time left is the Production Recap's: the build points not yet done, with the whole cost of each later ship of a repeating task, over the colony's shipyard rate for the task's class." → card detail. *Evidence:* `shipTaskLeft = |remaining| + max(hulls − 1, 0) × |totalBP|` over `shipRate` (`src/renderer/utilities/production.js:1042`, #shipTaskFinish, #shipRate). Correct.
  - `SH1.4` `CD+SV` `PD` "A repeating task shows how many ships it still has to build, the current one included, because the save stores that count and not the total the task was given; Left (BP) is the current ship's." → CD: why the count is the stored one; SV: the "(1 of N left)" text is visible, its explanation is hover-only. *Evidence:* `taskLineOf` `hullsNote` (`src/renderer/pages/shipyards.vue:1292`). Correct. Becomes visible text or a focusable note (pending design). *PD:* help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `SH1.5` `CB+SV` "The activity is the yard's own upgrade or retool; a continual upgrade's time is approximate." → CB: what the Activity column is; SV: "approximate" label for a continual upgrade is the `~` prefix (visible). *Evidence:* `activityOf` and `daysText(approx)` (`src/renderer/pages/shipyards.vue:1319`); `shipyardContinualDays` steps by period (`src/renderer/utilities/production.js:1080`). Correct.
  - `SH1.6` `CD+SV` "A retool holds no slipway, so the free slipways are the slipways less the tasks." → CD: derivation; SV: the visible caption "A retool holds no slipway". *Evidence:* free = slipways − tasks (`slipways.free`, `src/renderer/utilities/refits.js:433`); retool is `taskType 7` of the yard itself, not a task. Correct.
  - `SH1.7` `CD, SHARED:shipyard-operations, SHARED:slipway-price` `SHARED:shipyard-operations,slipway-price` `PD` "The add-slipway price is the yard's capacity over 500 tons times 120 times the race's shipyard operations, a tenth of it at a commercial or repair yard." → card detail. *Evidence:* `slipwayPrice = capacity / 500 × 120 × operations × factor`, factor 1 at naval and light, 0.1 at commercial and repair (`src/renderer/utilities/shipyard-growth.js:172`, #factorOf, `UPGRADE_UNIT_COST` 120, `UPGRADE_UNIT_TONS` 500, `COMMERCIAL_UPGRADE_FACTOR` 0.1). Correct. The mark beside the price (`shipyardGrowth.slipwayPrice`) states it too; the inline `provenance-mark` at the end of the footer is re-homed beside the figure. *PD:* shared across panels.
  - `SH1.8` `CD, SHARED:light-yard` `SHARED:light-yard` `PD` "A light yard lists the classes that fit it, so it is tooled for none and has no retool or capacity step." → card detail. *Evidence:* `growsInCapacity(LIGHT)` is false (`src/renderer/utilities/shipyard-types.js:14`); the light yard shows "Not needed" in Tooled for. Correct. *PD:* shared across panels.
  - `SH1.9` `SV` `PD` "Obsolete marks a yard tooled for a class that is marked obsolete." (inline mark `provenance-mark rule="shipyardGrowth.slipwayPrice"` follows this sentence; re-home it beside the figure) → stays visible: the chip word "Obsolete" has no visible meaning; the title is hover-only. *Evidence:* `item.tooled.obsolete === true` (`src/renderer/pages/shipyards.vue:50`). Correct. Becomes a visible label or note (pending design). *PD:* help-surface form (card, tooltip, mark note or visible text) depends on the final design.

### SH2 — Yard growth (view: Growth)

- **Route / source:** `/shipyards`, `src/renderer/pages/shipyards.vue:136` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare build-point costs and time to add a slipway or capacity to a shipyard." Stays; counted, not dispositioned (question 12).
- **Anchor:** `shipyards.growth` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:136`), rendered only when `view === 'growth'`.
- **Scope and cards:** panel-scoped. Cards: Yard growth (view: Growth), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `shipyards.upgrades` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to compare the upgrades and to size a continual target."
- **Controls (as named in the interface):** Shipyard autocomplete, Continual target (t) field (disabled for a light yard).
- **Inputs, data sources and prerequisites:** the picked yard, `upgradePrices`, `continualPrice`, `modificationRate`, the race's shipyard operations, the colony's production modifiers (`src/renderer/utilities/shipyard-growth.js`).
- **Data states:**
- empty: "The race has no shipyard." or "The yard named by the link is not one of the race's yards." or "Pick a shipyard to price its growth." (`src/renderer/pages/shipyards.vue:978`, :978).
- ship-based yard: caption (`src/renderer/pages/shipyards.vue:154`); light yard: caption "A light yard is offered the slipway alone: its capacity cannot grow, so no capacity step or continual target is priced." (`src/renderer/pages/shipyards.vue:155`).
- no capacity: "No capacity" in Time; approximate continual time shows a `~`.
- unknown operations: price cells "—" with an Unavailable mark naming "a Shipyard Operations level the race holds".
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- `:title="growthTime(step)"` on the time bar (`src/renderer/pages/shipyards.vue:172`): repeats the Time cell's text; the bar has no accessible name beyond that. Hover-only duplicate, no new content.
- provenance marks on rate, operations, price and time (`src/renderer/pages/shipyards.vue:152-171`).
- **Other explanatory strings (2):**
  - `SH2.o1` `src/renderer/pages/shipyards.vue:154-155` — the ship-based and light-yard captions → **SV**. operational; `growthLight` (`src/renderer/pages/shipyards.vue:995`).
  - `SH2.o2` `src/renderer/pages/shipyards.vue:152` — "Modification rate N BP a year · Shipyard operations N" → **SV**. `modificationRate` (`src/renderer/utilities/shipyard-growth.js:229`), `operations`.
- **Footer (`src/renderer/pages/shipyards.vue:177`), 8 sentences, one row each:**
  - `SH2.1` `CB` "Use it to compare the upgrades and to size a continual target." → card Yard growth (purpose). *Evidence:* Instruction.
  - `SH2.2` `CD, SHARED:slipway-price` `SHARED:slipway-price` `PD` "A slipway costs the yard's capacity over 500 tons times 120 times the race's shipyard operations; a capacity step costs the yard's slipways times 120 times the operations times its multiple of 500 tons (1, 2, 4, 10 or 20)." → card detail. *Evidence:* `slipwayPrice` and `capacityStepPrice = slipways × 120 × operations × units × factor`, `CAPACITY_STEPS` units 1, 2, 4, 10, 20 (`src/renderer/utilities/shipyard-growth.js:183`, #CAPACITY_STEPS). Correct. *PD:* shared across panels.
  - `SH2.3` `CD, SHARED:slipway-price` `SHARED:slipway-price` `PD` "A commercial or repair yard pays a tenth." → card detail. *Evidence:* `factorOf` gives 0.1 at commercial and repair. Correct. *PD:* shared across panels.
  - `SH2.4` `CB+SV` `SHARED:light-yard` `PD` "A light yard pays in full but is offered the slipway alone: its capacity cannot grow, so it has no step and no continual target." → CB: light yards; SV: the visible light-yard caption carries the limitation. *Evidence:* `upgradePrices` returns the slipway alone for `SHIPYARD_TYPE.LIGHT`; `capacityGrowth` blocks the rest (`src/renderer/utilities/shipyard-growth.js:220`, #priced). The sentence also says "a light yard pays in full": `isFullCapacityYard` (`src/renderer/utilities/shipyard-types.js:8`). Correct. SHARED:light-yard. *PD:* shared across panels.
  - `SH2.5` `CD, SHARED:shipyard-operations` `SHARED:shipyard-operations` `PD` "The operations factor is the lowest multiplier among the Shipyard Operations levels the race holds." → card detail. *Evidence:* `shipyardOperations` is `Math.min` of the held levels' multipliers (`src/renderer/utilities/shipyard-growth.js:110`); no level held gives unavailable, not 1. The sentence omits that case: "a race holding no level has no factor" (rule note, `src/renderer/utilities/shipyard-growth.js:66`). Correct but incomplete. *PD:* shared across panels.
  - `SH2.6` `CD` "The time is the price over the yard's modification rate, which rises with its capacity." → card detail. *Evidence:* `shipyardUpgradeRate = (1 + (capacity × modifier / 5000 − 1) / 2) × build rate`, modifier 1 at naval and light, 0.1 otherwise (`src/renderer/utilities/production.js:1066`). Correct. The registry note for the same rule says "a tenth of it at a military yard" (`src/renderer/utilities/production.js:110`), the reverse of the code; the mark title shows that note (see the wrong-strings list).
  - `SH2.7` `SV` "The 500 and 2,000 ton steps are marked estimated: no save checked stores one, so their price follows the pattern of the others." → stays visible: estimate label on two steps. *Evidence:* `CAPACITY_STEPS[…].pattern` for 500 and 2,000 t selects `capacityStepPattern`, verification 'estimated', assumption `UNVERIFIED_STEPS` (`src/renderer/utilities/shipyard-growth.js:46`, :91-94). Correct. The mark on the price states it; the panel body gives no visible word. Keep a visible "Estimated" label (marks do this) and the cause in detail.
  - `SH2.8` `CD+SV` "A continual upgrade is priced per ton at the steps' rate and stepped each construction period, so its time is approximate and the last period may overshoot the target; the game stores no price for it to compare with." (inline mark `provenance-mark rule="shipyardGrowth.operations"` follows this sentence; re-home it beside the figure) → CD: how the continual price and time are built; SV: "approximate" and "may overshoot" are estimate labels. *Evidence:* `continualPrice` per ton at the steps' rate; `shipyardContinualDays` loops by period until the target is passed (`src/renderer/utilities/shipyard-growth.js:196`; `src/renderer/utilities/production.js:1080`); `MAX_CONTINUAL_PERIODS` 100,000. The `~` prefix is the only visible cue. Correct.

### SH3 — Refit matrix (view: Refits)

- **Route / source:** `/shipyards`, `src/renderer/pages/shipyards.vue:182` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare refits between ship classes in each direction." Stays; counted, not dispositioned (question 12).
- **Anchor:** `shipyards.refit-matrix` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:182`), rendered only when `view === 'refits'`.
- **Scope and cards:** panel-scoped. Cards: Refit matrix (view: Refits), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `shipyards.refits` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Find upgrades worth refitting and avoid needless tooling changes."
- **Controls (as named in the interface):** switches "Within 20% of the size", "Classes with ships", "Hide obsolete"; Search field; every priced cell is a button that selects the pair for the Selected refit and Yards panels; link to Propulsion per row class.
- **Inputs, data sources and prerequisites:** classes (`loadRefitClasses`, `src/renderer/utilities/refits.js:137`), components catalogue, `refitTotal` (`src/renderer/utilities/refits.js:320`), yards and their eligibility for the pair (`yardSummaryOf`, `src/renderer/pages/shipyards.vue:686`), the colonies' modifiers.
- **Data states:**
- too many pairs: "The filters leave N pairs, more than the matrix draws at once (4,000). Narrow them: …" (`src/renderer/pages/shipyards.vue:193`, `MATRIX_PAIR_LIMIT` `src/renderer/pages/shipyards.vue:518`).
- no match: "No class matches the filters." (`src/renderer/pages/shipyards.vue:194`).
- cell states: same class (blank), `outside` (·), `priced`, `unpriced` (— with a mark).
- time states in a priced cell: a duration, "No yard", "Retool first", or "—" with a mark.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- priced cell `:title` and `:aria-label` = `cellTitle` (`src/renderer/pages/shipyards.vue:215`): "<source> to <target>: N BP, N% of <source>'s cost, N% of <target>'s cost; N yards take the target class now or when a slipway frees, N would take it after a retool". This is the only place the refit cost in BP appears in the matrix: the cell shows time, S and T shares and the yard counts, not the BP figure. Keyboard and screen-reader users get it through the label; a sighted user needs a pointer.
- `outside` cell `title` (`src/renderer/pages/shipyards.vue:214`): "Outside the size window: clear the filter to price it, or pick the two classes above." on a "·" cell. Hover-only, the only explanation of the dot.
- `unpriced` cell `:title="describeResult(...)"` (`src/renderer/pages/shipyards.vue:228`): the Unavailable mark's text on a bare dash.
- column-head and row-head `:title` (`src/renderer/pages/shipyards.vue:200,209`): the full class name when the label is clipped. Hover-only duplicate.
- wrench and tools icons (`src/renderer/pages/shipyards.vue:224-225`): no title and no text; their meaning is the footer's sentences 8 and 9 only.
- `page-link` per row (`src/renderer/pages/shipyards.vue:210`).
- **Other explanatory strings (2):**
  - `SH3.o1` `src/renderer/pages/shipyards.vue:218` — "No yard" in a cell → **SV**. `cell.info.none`: no yard can take the class even after a retool and none is unknown (`src/renderer/pages/shipyards.vue:727`). The footer explains "Retool first" and the dash but not "No yard".
  - `SH3.o2` `src/renderer/pages/shipyards.vue:224-225` — "≥N" before a count → **SV**. `yardsText` (`src/renderer/pages/shipyards.vue:1382`).
- **Footer (`src/renderer/pages/shipyards.vue:235`), 13 sentences, one row each:**
  - `SH3.1` `CB` "Find upgrades worth refitting and avoid needless tooling changes." → card Refit matrix (purpose). *Evidence:* Instruction.
  - `SH3.2` `CB+DEL` **PARTLY WRONG** "Each cell shows the time and cost of refitting a ship of the row's class into the column's class, and how many yards can take it or be retooled for it." → CB: what a cell is; DEL partly wrong: "the time and cost". *Evidence:* the cell shows time, S and T percentages and the two yard counts; the cost in BP is only in the hover title (`src/renderer/pages/shipyards.vue:215`). Rewrite: each cell shows the time, the refit's cost as a share of each class's cost, and how many yards can take it or be retooled for it; the cost in BP appears in the cell's label.
  - `SH3.3` `CB` "The opposite cell is a separate figure." → card Refit matrix. *Evidence:* `refit.cost` note: "A to B and B to A are two figures" (`src/renderer/utilities/refits.js:28-34`). Correct.
  - `SH3.4` `CD+SV` "The time is at the quickest yard that can take the column's class now or once a slipway is free, one slipway working." → CD: how the time is built; SV: "one slipway working" is an assumption label of the time. *Evidence:* `refit.time` assumptions "one slipway works on the refit", "the minerals are in stock" (`src/renderer/utilities/refits.js:81-89`); `best` is the highest `refitRate` among capable and busy yards (`src/renderer/pages/shipyards.vue:686-727`). Correct.
  - `SH3.5` `SV` "A dash means a yard's eligibility or rate is not known, so the quickest is not known either." → stays visible: never 0, an unknown is a dash. *Evidence:* `gap` collects missing eligibility and rates (`src/renderer/pages/shipyards.vue:686-727`). Correct.
  - `SH3.6` `CB+SV` `SHARED:yard-states` `PD` ""Retool first" means only a retooled yard could take it." → CB: meaning; SV: the cell word itself. *Evidence:* `retoolFirst = refitYards === 0 && retoolYards > 0 && !gap` (`src/renderer/pages/shipyards.vue:726`). Correct. SHARED:yard-states. *PD:* shared across panels.
  - `SH3.7` `CB` `SHARED:refit-shares` `PD` "S and T are the refit's cost as a share of the source (row) class's cost and of the target (column) class's cost." → card Refit matrix. *Evidence:* `costShare(total, source)` and `(total, target)` (`src/renderer/pages/shipyards.vue:786`). Correct. SHARED:refit-shares (the Selected refit panel repeats the shares). *PD:* shared across panels.
  - `SH3.8` `CB` `PD` "The wrench is the number of yards that take the target class now or when a slipway frees." → card Refit matrix, pending design (icon legend). *Evidence:* `refitYards` counts `capable` and `busy` (`src/renderer/pages/shipyards.vue:703-713`). Correct. The icon has no visible text. *PD:* help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `SH3.9` `CB` `PD` "The tools are the yards that would take it after a retool." → card Refit matrix, pending design (icon legend). *Evidence:* `retoolYards` counts `retool` (`src/renderer/pages/shipyards.vue:716`). Correct. *PD:* help-surface form (card, tooltip, mark note or visible text) depends on the final design.
  - `SH3.10` `CB+SV` "A ≥ marks a count that has yards not known either way." → CB: meaning; SV: the ≥ sign is visible, this is its key. *Evidence:* `yardsText` prints `≥N` when `unknownYards` (`src/renderer/pages/shipyards.vue:1382-1384`). Correct.
  - `SH3.11` `DEL` **WRONG** "A check mark means a yard tooled for the source builds or refits to the target without retooling." → delete as wrong: no check mark exists in the matrix. *Evidence:* the cell template holds only the wrench and tools icons (`src/renderer/pages/shipyards.vue:224-225`); `mdi-check-circle` appears only for the status "Can take it" in the yards table (`src/renderer/pages/shipyards.vue:510`) and for "Agrees" in the running table (`src/renderer/pages/shipyards.vue:437`). The related fact (a yard tooled for the source builds or refits to the target without retooling) is stated by the Status column of the Yards panel. Correct as a rule (`noRetoolCheck`, `src/renderer/utilities/refits.js:359`), wrong as a description of the matrix.
  - `SH3.12` `CB` `SHARED:refit-cost` `PD` "Components the target drops earn no credit." → card Refit matrix, SHARED:refit-cost. *Evidence:* `classChanges`: removed components give no credit (`src/renderer/utilities/refits.js:251`, #refitTotal). Correct. *PD:* shared across panels.
  - `SH3.13` `CB` "With the size window on, a class with no partner inside the window leaves the matrix." → card Refit matrix. *Evidence:* `columns` and `rowClasses` drop a class with no partner in the window, except the picked pair (`src/renderer/pages/shipyards.vue:754-757`). Correct.

### SH4 — Selected refit (view: Refits)

- **Route / source:** `/shipyards`, `src/renderer/pages/shipyards.vue:240` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Review the selected refit's costs by part, minerals, component changes and ships that could take it." Stays; counted, not dispositioned (question 12).
- **Anchor:** `shipyards.selected-refit` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:240`), rendered only when `view === 'refits'`.
- **Scope and cards:** panel-scoped. Cards: Selected refit (view: Refits), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `shipyards.refits` (grouping `pending design`).
- **Intended use (footer sentence 1):** "See why a refit is dear and whether the reverse refit is cheaper."
- **Controls (as named in the interface):** From class, To class autocompletes, a Swap button (icon only), linked classes.
- **Inputs, data sources and prerequisites:** the picked pair (`refitCost`, `src/renderer/utilities/refits.js:340`), the pair's yard summary and ship counts and running refits of the pair.
- **Data states:**
- empty: `pairHint` (same class twice, an unknown class from a link, or the select prompt; `src/renderer/pages/shipyards.vue:601`).
- unpriced: breakdown rows show "—" with a mark naming the missing figure.
- time states: "No yard takes the target class", "Only after a yard is retooled", or a duration.
- minerals: chips, "No minerals: nothing is added." or "—".
- same components: "The two classes mount the same components." (`src/renderer/pages/shipyards.vue:332`).
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- native `title` and `aria-label` on the Swap button (`src/renderer/pages/shipyards.vue:245`): "Swap the two classes". Icon-only control named by its title and aria-label.
- `page-link` titles.
- **Other explanatory strings (2):**
  - `SH4.o1` `src/renderer/pages/shipyards.vue:262-265` — breakdown labels "Added components", "Yard overhead (20% of the added cost)", "Size change (share of the added cost)", "Refit cost" → **SV**. `detail.lines` (`src/renderer/pages/shipyards.vue:810-813`). The two middle labels define the arithmetic beside the figures, so the derivation is already visible.
  - `SH4.o2` `src/renderer/pages/shipyards.vue:267-269` — "Share of the source class's cost (<name>, N BP)" and the target counterpart → **SV**. the denominator is named in the row, which makes sentence 3 partly redundant.
- **Footer (`src/renderer/pages/shipyards.vue:339`), 4 sentences, one row each:**
  - `SH4.1` `CB` "See why a refit is dear and whether the reverse refit is cheaper." → card Selected refit (purpose). *Evidence:* Instruction.
  - `SH4.2` `CD+DEL` **IMPRECISE** `SHARED:refit-cost` `PD` "The cost is the added components' cost times 1.2 plus the size change (the difference in size over the source class's size)." → CD: arithmetic; DEL partly imprecise: "times 1.2 plus the size change". *Evidence:* `total = added × (1 + 0.2 + |target size − source size| / source size)` (`src/renderer/utilities/refits.js:320`); the size change is a share of the added cost, as the visible row label says, and a smaller target also pays it (absolute difference). Rewrite: the cost is the added components' cost times 1.2 plus a further share of it equal to the size difference over the source class's size. SHARED:refit-cost. *PD:* shared across panels.
  - `SH4.3` `CB` `SHARED:refit-shares` `PD` "Percentages name their denominator: the source class is what the ship is worth as it stands, and the target class is what a new one costs." → card Selected refit, SHARED:refit-shares. *Evidence:* `costShare` (`src/renderer/utilities/refits.js:347`), rule `refit.share` note (`src/renderer/utilities/refits.js:45-52`). "What the ship is worth as it stands" is the registry's gloss, not a code fact. Correct as arithmetic. *PD:* shared across panels.
  - `SH4.4` `CD+SV` "A removed component refunds nothing, so the minerals count the added parts only, each count at one decimal." (inline mark `provenance-mark rule="refit.cost"` follows this sentence; re-home it beside the figure) → CD: rounding; SV: "refunds nothing" governs the cost. *Evidence:* `refitMinerals` rounds each added count half-even to one decimal and ignores removed parts (`src/renderer/utilities/refits.js:295`); the table shows "−N (no credit)" (`src/renderer/pages/shipyards.vue:324`). Correct.

### SH5 — Yards for the selected refit or for a class (views: Refits and Class to yards)

- **Route / source:** `/shipyards`, `src/renderer/pages/shipyards.vue:344` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** dynamic, `:data-summary="yardsSummary"`: Refits view "Compare shipyards for the selected refit by time and retooling cost."; Class to yards view "Compare shipyards for the selected class and work type, with the reasons each can or cannot take it." (`src/renderer/pages/shipyards.vue:649-651`). Stays.
- **Anchor:** `shipyards.class-yards` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:344`), rendered when `view === 'refits' || view === 'classes'`. The title and the `data-summary` change with the view; the id stays one.
- **Scope and cards:** panel-scoped. Cards: Yards for the selected refit or for a class (views: Refits and Class to yards), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `shipyards.placement` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to pick a yard for a class and to see why a yard cannot take it or needs a retool."
- **Controls (as named in the interface):** 
- **Inputs, data sources and prerequisites:** `yardEligibility` per yard (`src/renderer/utilities/refits.js:433`), `retoolCost`, `retoolTime`, the colonies' modifiers, the race's shipyard operations (the colony's `ShipyardOperations` modifier, see questions).
- **Data states:**
- empty: `yardsHint` ("Pick the class to see which yards can build it", the pair hint, or a link naming an unknown class; `src/renderer/pages/shipyards.vue:653`).
- scope note: "No source class is picked: only the class refitted to is checked. Pick the class to refit from to check the ship side too and to see the refit time." (`src/renderer/pages/shipyards.vue:666`).
- per-row status chip with icon, label, reasons and notes (`statusOf`, `src/renderer/pages/shipyards.vue:1396`): Can take it, Busy: every slipway working, Retool first, Cannot, Not covered, Not known.
- retool cell: "At once", "Tooled for the class", "No retool needed", "Cannot", "Not covered", a cost and time with the line "From <class>".
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- native title on "Not needed" (`src/renderer/pages/shipyards.vue:374`), hover-only (see SH1).
- provenance marks on status, refit time and retool cost and time.
- **Other explanatory strings (2):**
  - `SH5.o1` `src/renderer/pages/shipyards.vue:1396-1397` — reasons and notes text assembled by `yardEligibility` (the "Not known: …" lines, "All N slipways are working", "The yard is being retooled for …", "The class is offered because the yard is tooled for it, whatever its other flags: …") → **SV**. operational reasons (`src/renderer/utilities/refits.js:433-640`).
  - `SH5.o2` `src/renderer/pages/shipyards.vue:1139` — "By capacity, type or the class's flags" and the other class tiles → **SV**. see SH0.
- **Footer (`src/renderer/pages/shipyards.vue:400`), 9 sentences, one row each:**
  - `SH5.1` `CB` "Use it to pick a yard for a class and to see why a yard cannot take it or needs a retool." → card Yards for a class (purpose). *Evidence:* Instruction.
  - `SH5.2` `CB` "A yard is judged on its type, its capacity, its slipways less the tasks working at it and the class's flags." → card Yards for a class. *Evidence:* `yardEligibility` reads type, capacity, `slipways.free` and the class flags (`src/renderer/utilities/refits.js:433-640`). Correct.
  - `SH5.3` `CB+DEL` **PARTLY WRONG** "A yard takes the class it is tooled for without a retool; another class needs one, and a class that is obsolete, a shipping line's, has prototype components or is larger than the capacity cannot be taken at all (a commercial yard takes a commercial class only)." → CB: tooled class needs no retool, another class needs one; DEL partly wrong: "cannot be taken at all". *Evidence:* for the class a yard is tooled for the obsolete, shipping-line, size and commercial blockers become a note ("The class is offered because the yard is tooled for it, whatever its other flags", `hard` becomes `notes`), while a prototype component still blocks (`src/renderer/utilities/refits.js:515-517,549`). Only another class is refused by those flags. Rewrite: another class needs a retool, and a class that is obsolete, a shipping line's, larger than the capacity (or not commercial at a commercial yard) is refused; a yard tooled for such a class keeps it with a note; a class with prototype components is always refused.
  - `SH5.4` `DEL` **WRONG** "A yard with no tooled class takes the class it is tooled for at once and free." → delete as wrong: a yard with no tooled class is not tooled for any class. *Evidence:* the code puts such a yard in state `retool` with "The yard has no tooled class: assigning one is free and immediate" (`src/renderer/utilities/refits.js:558`), and the Retool column shows "At once". Rewrite: a yard with no tooled class can be given any class at once and free (the Status column reads Retool first, the Retool column At once).
  - `SH5.5` `CD, SHARED:shipyard-operations` `SHARED:shipyard-operations` `PD` "A retool costs the lesser of the refit from the tooled class to the target and the target's cost, scaled by the slipways and the race's shipyard operations, and a refit that costs nothing retools at once." → card detail. *Evidence:* `retoolCost = min(refit, target cost) × (0.5 + 0.25 × slipways) × operations`; immediate at no class or a zero refit (`src/renderer/utilities/refits.js:377`). Correct. The operations here come from the colony's production modifiers (`modifiers.ShipyardOperations`, `src/renderer/pages/shipyards.vue:1421`), not from the held levels the Growth view uses (question). *PD:* shared across panels.
  - `SH5.6` `CD` "A refit also needs its source class within the capacity, and at a yard tooled for a class its source is listed only when the class tooled at the time of the refit has a size between 80% and 120% of the source's, the class it is tooled for now or the target it would be retooled for first, so a source the target's band leaves out is refused after the retool too; a commercial yard takes commercial classes only, while a repair yard repairs only." → card detail. *Evidence:* `sourceWithinBand` 80%-120% asked of the tooled class or, after a retool, of the target (`src/renderer/utilities/refits.js:15-16,96-99,593`; `SOURCE_BAND_LOW` 0.8, `SOURCE_BAND_HIGH` 1.2); capacity, commercial and repair rules (`src/renderer/utilities/refits.js:491-500`). Correct.
  - `SH5.7` `CD, SHARED:light-yard` `SHARED:light-yard` `PD` "A light yard is tooled for no class: it takes any class of the race that is not obsolete, not a shipping line's, without prototype components and within its capacity, with no retool, asks no size band of a refit's source, and it can be neither retooled nor given more capacity, so a class over its capacity is ruled out." → card detail. *Evidence:* `listedNoRetool`, no source band for a light yard, `overCapacity` blocker text "A light yard can be neither retooled nor given more capacity" (`src/renderer/utilities/refits.js:530-537`). The code also excludes another race's class (`otherRace`), which the sentence omits. Correct but incomplete. *PD:* shared across panels.
  - `SH5.8` `SV` `SHARED:yard-states` `PD` "A yard type the rules do not cover shows as not covered and a figure the save lacks as not known." → stays visible: the labels "Not covered" and "Not known" are the visible form. *Evidence:* `STATE_VIEW` (`src/renderer/pages/shipyards.vue:509-516`); `unsupported` and `unknown` (`src/renderer/utilities/refits.js:433`). Correct. SHARED:yard-states. *PD:* shared across panels.
  - `SH5.9` `SV` "Not checked: whether ships of the source class are at the yard's colony, and whether a damaged ship is there to repair." (inline mark `provenance-mark rule="refit.yardEligibility"` follows this sentence; re-home it beside the figure) → stays visible: a limit on what the verdict covers. *Evidence:* no ship location or damage test exists in `yardEligibility` (`src/renderer/utilities/refits.js:433-640`). Correct.

### SH6 — Running refits and retools (views: Refits and Class to yards)

- **Route / source:** `/shipyards`, `src/renderer/pages/shipyards.vue:407` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare stored and rule-calculated costs for refits and retools currently under way." Stays; counted, not dispositioned (question 12).
- **Anchor:** `shipyards.running` on the `v-card.panel` (`src/renderer/pages/shipyards.vue:407`), rendered only while there is running work and the view is Refits or Class to yards (`runningRows.length`); conditional, id kept.
- **Scope and cards:** panel-scoped. Cards: Running refits and retools (views: Refits and Class to yards), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `shipyards.refits` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Use it to check the rules against the game and to see when the work ends."
- **Controls (as named in the interface):** sortable table; an eye icon button per row (title "Show this refit above") that selects the pair in the Selected refit panel; links to Propulsion per class.
- **Inputs, data sources and prerequisites:** running refit tasks and retool activities (`loadRefitTasks`, `loadRetoolTasks`, `src/renderer/utilities/refits.js:235-250`), `checkRefitTask`, `checkRetoolTask` (`src/renderer/utilities/refits.js:671`).
- **Data states:**
- no running work: panel absent.
- agree or differ: "Agrees" with a check icon, "Differs by N" with a warning icon, "—" when either figure is missing.
- status: "Paused" or the stored status label; days "—" with a mark for an unknown finish.
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- native `title` and `aria-label` "Show this refit above" on the eye button (`src/renderer/pages/shipyards.vue:428`): icon-only control named by its title.
- the status icons are inside text ("Agrees", "Differs by N").
- **Other explanatory strings (1):**
  - `SH6.o1` `src/renderer/pages/shipyards.vue:1163-1170` — the column heads "Stored cost (BP)", "Rule cost (BP)", "Rule" → **SV**. `runningHeaders` (`src/renderer/pages/shipyards.vue:1163-1170`): visible labels; the footer does not explain the Rule column.
- **Footer (`src/renderer/pages/shipyards.vue:448`), 3 sentences, one row each:**
  - `SH6.1` `CB` "Use it to check the rules against the game and to see when the work ends." → card Running refits and retools (purpose). *Evidence:* Instruction.
  - `SH6.2` `CB+DEL` **IMPRECISE** `SHARED:shipyard-operations` `PD` "The time left is the one the Production Recap shows: the stored cost not yet done over the colony's shipyard rate for the task." → CB: time source; DEL imprecise for a retool. *Evidence:* `taskFinish` (refits: build points over every hull, `src/renderer/utilities/shipyard-growth.js:261`) and `shipyardFinish` (a retool's remaining points are shared among the yard's slipways, `divisor: Slipways`, `src/renderer/utilities/production.js:1113`). Rewrite: a refit's time left is the Recap's over every ship the task still builds; a retool's is shared among the yard's slipways. *PD:* shared across panels.
  - `SH6.3` `CD` `SHARED:retool-cost` `PD` "A retool's cost is the rules' figure from the yard's tooled class to the class it is retooled to." (inline mark `provenance-mark rule="refit.retool"` follows this sentence; re-home it beside the figure) → card detail, SHARED:retool-cost. *Evidence:* `checkRetoolTask` prices the retool from `SourceClassID` (the tooled class, or none) to `TargetClassID` with `retoolCost` (`src/renderer/utilities/refits.js:682`). Correct. *PD:* shared across panels.

### PP1 — Platform production paths (view: Class to yards)

- **Route / source:** `/shipyards`, `src/renderer/components/shipyards/PlatformPaths.vue:2` (the `v-card` of the panel)
- **`data-summary` (SectionNav flyout):** "Compare shipyard construction with industrial station projects for a mining platform class." Stays; counted, not dispositioned (question 12).
- **Anchor:** `shipyards.platform-paths` on the `v-card` root of `PlatformPaths` (`src/renderer/components/shipyards/PlatformPaths.vue:2`), rendered at `src/renderer/pages/shipyards.vue:405` when `view === 'classes'`; the component is rendered only on this page.
- **Scope and cards:** panel-scoped. Cards: Platform production paths (view: Class to yards), each anchored inside this panel and explaining only it; no page-level card. Candidate task grouping: `shipyards.placement` (grouping `pending design`).
- **Intended use (footer sentence 1):** "Compare the paths colony by colony."
- **Controls (as named in the interface):** Class autocomplete (marks mining platforms), Platforms quantity field (1 to `MAX_PLATFORMS`), sortable table of paths.
- **Inputs, data sources and prerequisites:** the chosen class and quantity, yards, colonies' stock, industrial projects and installations, production modifiers (`comparePaths`, `src/renderer/utilities/platform-paths.js:461`).
- **Data states:**
- no class in the race: "The race has no ship class to produce." (`src/renderer/components/shipyards/PlatformPaths.vue:10`); none chosen: "Pick a class to compare the paths that produce it. A class with mining modules is a mining platform." (`src/renderer/components/shipyards/PlatformPaths.vue:11`).
- verdict lines with a tone and an icon: invalid quantity, closed industry route with the blocker, unknown figures.
- per-path status chip: Can build it, Busy: no free capacity, Retool first, Makes no progress, Cannot, Not covered, Not known (`STATE_VIEW`, `src/renderer/components/shipyards/PlatformPaths.vue:90-98`).
- minerals line "Short …" in warning tone; "Not known: <reason>".
- **Tooltip surfaces in this panel and what is discoverable without hover:**
- no native `title` in the component; every figure has a `provenance-mark`.
- stat tiles (`tiles`, compact) with notes.
- **Other explanatory strings (4):**
  - `PP1.o1` `src/renderer/components/shipyards/PlatformPaths.vue:11` — "Pick a class to compare the paths that produce it. A class with mining modules is a mining platform." → **SV**. empty-state prompt.
  - `PP1.o2` `src/renderer/components/shipyards/PlatformPaths.vue:22` — "Per colony, on the colony's rates and stock now" with a mark → **SV**. `comparison` (`src/renderer/components/shipyards/PlatformPaths.vue:277`): states the time basis next to the figures.
  - `PP1.o3` `src/renderer/components/shipyards/PlatformPaths.vue:233-236` — tile notes: "Armourless, the race's own and not obsolete", "No quantity entered", "For N platforms: …, before any stored components", "Of N paths; N not known, not counted" → **SV**. `tiles`.
  - `PP1.o4` `src/renderer/components/shipyards/PlatformPaths.vue:2` — `data-summary` "Compare shipyard construction with industrial station projects for a mining platform class." → **SV**. SectionNav flyout.
- **Footer (`src/renderer/components/shipyards/PlatformPaths.vue:64`), 12 sentences, one row each:**
  - `PP1.1` `CB` "Compare the paths colony by colony." → card Platform production paths (purpose). *Evidence:* Instruction.
  - `PP1.2` `CB` "Each path shows its time, build points, minerals, labour, the capacity it occupies, the minerals the colony lacks and the blocker for a class that cannot be built." → card Platform production paths. *Evidence:* HEADERS Path, Status, Time, Build points, Minerals, Labour held, Capacity (`src/renderer/components/shipyards/PlatformPaths.vue:79-87`). Correct. The "minerals the colony lacks" are the `shortText` line, the blocker is the status reasons.
  - `PP1.3` `CD` "A shipyard builds one platform for each task, with one task for each free slipway at a time." → card detail. *Evidence:* `platformPaths.yard` note: one task per platform, one task per free slipway at a time (`src/renderer/utilities/platform-paths.js:48-56`). Correct.
  - `PP1.4` `CD` "Each task runs at the yard's full rate and takes the colony's stored components first." → card detail. *Evidence:* same note: "each at the yard's full rate for the class", the colony's stored components credit the first tasks. Correct.
  - `PP1.5` `CD` "A colony's industry builds the class as a station project, which takes a share of the construction capacity and no shipyard slipway." → card detail. *Evidence:* `platformPaths.industry` note: a share of construction capacity, no slipway (`src/renderer/utilities/platform-paths.js:59-67`). Correct.
  - `PP1.6` `CB+CD` "It needs a spaceport and a class that is the race's own, not obsolete, and without armour or a prototype component." → CB: what the industry route needs; CD: the exact rule. *Evidence:* `stationEligibility` (armour, obsolete, prototype, `src/renderer/utilities/platform-paths.js:79`) and the `platformPaths.spaceport` rule (`src/renderer/utilities/platform-paths.js:38-46`). Correct; "the race's own" is by scoping: the class list is already the race's (rule note at `src/renderer/utilities/platform-paths.js:34`).
  - `PP1.7` `CD` "Making the project takes the stored components the whole batch needs from the colony's stock, as the game's own project creation does: a component the race has not researched must be in the colony's own stock for every platform of the batch or the project is refused, and one it has researched is taken only where the stock holds the whole batch of it and Use Components is ticked, which the forecast assumes." → card detail. *Evidence:* `platformPaths.industry` note and `admissionOf` (`src/renderer/utilities/platform-paths.js:98`); "Use Components is ticked" is an assumption in the rule (`src/renderer/utilities/platform-paths.js:66`). Correct. The assumption must stay visible beside the industry figure (the mark states it).
  - `PP1.8` `CD` "A component the race has not researched must be in the colony's own stock for every platform asked of a yard too." → card detail. *Evidence:* `admissionOf` is shared by both paths ("whatever the way of making", `src/renderer/utilities/platform-paths.js:98`). Correct.
  - `PP1.9` `SV` "A yard with no free slipway and a colony whose other projects hold the whole capacity have no time, and neither does a path that makes no progress." → stays visible: no-time conditions are state notices. *Evidence:* the `platformPaths.yard` note ("a yard with no free slipway has no time") and the industry note (the free share of capacity); the row reasons already state each. Correct.
  - `PP1.10` `SV` "A rate, capacity or stock the save does not give leaves the figure not known, never 0." → stays visible: never 0. *Evidence:* rows show "—" with a mark and "Not known: <reason>" (`src/renderer/components/shipyards/PlatformPaths.vue:56-57`). Correct.
  - `PP1.11` `SV` "The comparison is for one colony at its rates and stock today." → stays visible: scope of the comparison. *Evidence:* the visible heading "Per colony, on the colony's rates and stock now" carries it; sentence moves to card body.
  - `PP1.12` `SV` `SHARED:retool-cost` `PD` "It names no path as cheaper or quicker in general and does not count the retool's own minerals." (inline mark `provenance-mark rule="platformPaths.recipe", rule="platformPaths.stationClass", rule="platformPaths.spaceport"` follows this sentence; re-home it beside the figure) → stays visible: limitation. *Evidence:* `platformPaths.yard` assumption "The retool's own mineral draw is not counted" (`src/renderer/utilities/platform-paths.js:55`). Correct; "names no path as cheaper or quicker in general" holds for the verdict lines, which name a quicker path per colony (`QUICKER_TEXT`, `src/renderer/components/shipyards/PlatformPaths.vue:102`). *PD:* shared across panels.

